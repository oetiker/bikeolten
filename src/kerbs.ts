import * as THREE from 'three';
import type { World } from './world';

const CELL = 64, SEEN = 150;
const WIDE = 0.14, SLOPE = 0.4; // granite on top, then the pavement falls back to the ground, which is flat in the terrain
/** Across the kerb, from the carriageway inwards: [offset, share of the lift, above the ground, normal inwards, normal up, colour]. */
const STONE = [0.33, 0.325, 0.31], PAVING = [0.27, 0.262, 0.248];
const RIM: [number, number, number, number, number, number[]][] = [
  [0, 0, -0.05, -1, 0, STONE], [0, 1, 0.004, -1, 0, STONE], [0, 1, 0.004, 0, 1, STONE], [WIDE, 1, 0.004, 0, 1, STONE], [WIDE, 1, 0.004, 0.1, 1, PAVING], [WIDE + SLOPE, 0, -0.004, 0.1, 1, PAVING],
];

/** Kerb stones along the surveyed borders of the carriageways. For the eye only: the bike rolls over them. */
export class Kerbs {
  readonly group = new THREE.Group();
  private cells: { mesh: THREE.Mesh; x: number; z: number }[] = [];

  constructor(world: World) {
    const k = world.array('kerb'), { base } = world.data, cells = new Map<string, { pos: number[]; nor: number[]; col: number[]; index: number[] }>();
    const at = (i: number) => [k[i * 4] / 32, base + k[i * 4 + 2] / 100, k[i * 4 + 1] / 32, k[i * 4 + 3] % 1000 / 1000];
    const starts = (i: number) => i * 4 >= k.length || k[i * 4 + 3] >= 1000;
    const side = (i: number, j: number) => { const a = at(i), b = at(j), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; }; // the raised side is on the left
    for (let i = 0; i * 4 < k.length; i++) {
      if (starts(i + 1)) continue;
      const a = at(i), key = Math.floor(a[0] / CELL) + ',' + Math.floor(a[2] / CELL), cell = cells.get(key) ?? cells.set(key, { pos: [], nor: [], col: [], index: [] }).get(key)!;
      const own = side(i, i + 1), first = cell.pos.length / 3;
      for (const [j, other] of [[i, starts(i) ? own : side(i - 1, i)], [i + 1, starts(i + 2) ? own : side(i + 1, i + 2)]] as [number, number[]][]) {
        const [x, y, z, lift] = at(j); let nx = own[0] + other[0], nz = own[1] + other[1]; const l = Math.max(0.7, nx * nx + nz * nz) / 2; nx /= l; nz /= l;
        const back = WIDE + SLOPE, fall = world.terrain(x + nx * back, z + nz * back) - world.terrain(x, z), lean = Math.abs(world.terrain(x, z) - y) < 0.3 ? fall / back : 0;
        for (const [off, share, up, inward, high, c] of RIM) {
          cell.pos.push(x + nx * off, y + lift * share + up + lean * off, z + nz * off);
          const n = Math.hypot(inward, high); cell.nor.push(own[0] * inward / n, high / n, own[1] * inward / n); cell.col.push(...c);
        }
      }
      for (const r of [0, 2, 4]) { const p = first + r, q = p + RIM.length; cell.index.push(p, q, p + 1, q, q + 1, p + 1); }
    }
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    for (const [key, c] of cells) {
      const g = new THREE.BufferGeometry(), [i, j] = key.split(',').map(Number);
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3)); g.setIndex(c.index);
      const mesh = new THREE.Mesh(g, material); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.cells.push({ mesh, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL }); this.group.add(mesh);
    }
  }

  update(camera: THREE.Vector3) {
    for (const c of this.cells) c.mesh.visible = Math.hypot(c.x - camera.x, c.z - camera.z) < SEEN && camera.y < 520;
  }
}
