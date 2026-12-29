import * as THREE from 'three';
import { Pace } from './kit';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';

const CELL = 64, SIDE = TILE / CELL, SEEN = 150;
const WIDE = 0.14, SLOPE = 0.4; // granite on top, then the pavement falls back to the ground, which is flat in the terrain
/** Across the kerb, from the carriageway inwards: [offset, share of the lift, above the ground, normal inwards, normal up, colour]. */
const STONE = [0.33, 0.325, 0.31], PAVING = [0.27, 0.262, 0.248];
const RIM: [number, number, number, number, number, number[]][] = [
  [0, 0, -0.05, -1, 0, STONE], [0, 1, 0.004, -1, 0, STONE], [0, 1, 0.004, 0, 1, STONE], [WIDE, 1, 0.004, 0, 1, STONE], [WIDE, 1, 0.004, 0.1, 1, PAVING], [WIDE + SLOPE, 0, -0.004, 0.1, 1, PAVING],
];

interface Cell { mesh: THREE.Mesh; x: number; y: number; z: number }

/** Kerb stones along the surveyed borders of the carriageways. For the eye only: the bike rolls over them. */
export class Kerbs implements Layer {
  readonly group = new THREE.Group();
  private cells = new Map<Tile, Cell[]>();
  private material = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 0.45);

  constructor(private world: World) {}

  *attach(tile: Tile): Generator<void> {
    const { world } = this, { kerb: k, cx, cz } = tile, { base } = world.data, pace = new Pace(), made: Cell[] = []; this.cells.set(tile, made);
    const cells = new Map<number, { pos: number[]; nor: number[]; col: number[]; index: number[] }>(), inCell = (v: number) => Math.max(0, Math.min(SIDE - 1, Math.floor((v + TILE / 2) / CELL)));
    const at = (i: number) => [k[i * 4] / 32, base + (k[i * 4 + 2] & 0xffff) / 100, k[i * 4 + 1] / 32, k[i * 4 + 3] % 1000 / 1000];
    const starts = (i: number) => i * 4 >= k.length || (k[i * 4 + 3] / 1000 & 1) === 1;
    const only = (i: number) => k[i * 4 + 3] >= 2000; // a point next door, for the angle
    const side = (i: number, j: number) => { const a = at(i), b = at(j), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; }; // the raised side is on the left
    for (let i = 0; i * 4 < k.length; i++) {
      if (starts(i + 1) || only(i) || only(i + 1)) continue;
      const a = at(i), key = inCell(a[2]) * SIDE + inCell(a[0]), cell = cells.get(key) ?? cells.set(key, { pos: [], nor: [], col: [], index: [] }).get(key)!;
      const own = side(i, i + 1), first = cell.pos.length / 3;
      for (const [j, other] of [[i, starts(i) ? own : side(i - 1, i)], [i + 1, starts(i + 2) ? own : side(i + 1, i + 2)]] as [number, number[]][]) {
        const [x, y, z, lift] = at(j); let nx = own[0] + other[0], nz = own[1] + other[1]; const l = Math.max(0.7, nx * nx + nz * nz) / 2; nx /= l; nz /= l;
        const back = WIDE + SLOPE, here = world.terrain(cx + x, cz + z), fall = world.terrain(cx + x + nx * back, cz + z + nz * back) - here, lean = Math.abs(here - y) < 0.3 && Math.abs(fall) < 1 ? fall / back : 0; // not up a wall
        for (const [off, share, up, inward, high, c] of RIM) {
          cell.pos.push(x + nx * off, y + lift * share + up + lean * off, z + nz * off);
          const n = Math.hypot(inward, high); cell.nor.push(own[0] * inward / n, high / n, own[1] * inward / n); cell.col.push(...c);
        }
      }
      for (const r of [0, 2, 4]) { const p = first + r, q = p + RIM.length; cell.index.push(p, q, p + 1, q, q + 1, p + 1); }
      if (!(i & 15)) yield* pace.rest();
    }
    for (const [key, c] of cells) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3)); g.setIndex(c.index); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.material); mesh.receiveShadow = true; mesh.position.set(cx, 0, cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      made.push({ mesh, x: tile.x0 + (key % SIDE + 0.5) * CELL, y: c.pos[1], z: tile.z0 + (Math.floor(key / SIDE) + 0.5) * CELL }); this.group.add(mesh); show(mesh);
      yield* pace.rest();
    }
  }

  detach(tile: Tile) {
    for (const { mesh } of this.cells.get(tile) ?? []) { this.group.remove(mesh); mesh.geometry.dispose(); }
    this.cells.delete(tile);
  }

  update(camera: THREE.Vector3) {
    for (const list of this.cells.values()) for (const c of list) c.mesh.visible = Math.hypot(c.x - camera.x, c.z - camera.z) < SEEN && camera.y < c.y + 130;
  }
}
