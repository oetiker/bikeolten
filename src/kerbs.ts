import * as THREE from 'three';
import { Pace } from './kit';
import { drawn } from './pavement';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';

const CELL = 128, SIDE = TILE / CELL, SEEN = 150;
/** Metres: width of the stone, how far it goes into the street, and how far it stands out of the pavement; less lift than BARE is no kerb. */
const WIDE = 0.14, DEEP = 0.05, PROUD = 0.004, BARE = 0.004;
/** Corners across the stone: foot and edge of its front, edge and back of its top. */
const ACROSS = 4;

interface Cell { mesh: THREE.Mesh; x: number; y: number; z: number }
interface Shape { pos: number[]; nor: number[]; index: number[] }

/** Kerb stones along the surveyed borders of the carriageways: the front and the top of the edge at which the pavement (src/pavement.ts) begins. */
export class Kerbs implements Layer {
  readonly group = new THREE.Group();
  private cells = new Map<Tile, Cell[]>();
  private material = less(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.33, 0.325, 0.31), roughness: 0.95 }), 0.45);

  constructor(private world: World) {}

  *attach(tile: Tile): Generator<void> {
    const { world } = this, { kerb: k, cx, cz, pavement, decking } = tile, { base } = world.data, pace = new Pace(), made: Cell[] = []; this.cells.set(tile, made); if (!pavement) return;
    const cells = new Map<number, Shape>(), inCell = (v: number) => Math.max(0, Math.min(SIDE - 1, Math.floor((v + TILE / 2) / CELL)));
    const at = (i: number) => [k[i * 4] / 32, (k[i * 4 + 2] & 0xffff) / 100, k[i * 4 + 1] / 32];
    const starts = (i: number) => i * 4 >= k.length || (k[i * 4 + 3] / 1000 & 1) === 1;
    const only = (i: number) => k[i * 4 + 3] >= 2000; // a point next door, for the angle
    const side = (i: number, j: number) => { const a = at(i), b = at(j), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; }; // the raised side is on the left
    for (let i = 0; i * 4 < k.length; i++) {
      if (starts(i + 1) || only(i) || only(i + 1)) continue;
      const a = at(i), b = at(i + 1), dx = b[0] - a[0], dz = b[2] - a[2], own = side(i, i + 1), before = starts(i) ? own : side(i - 1, i), after = starts(i + 2) ? own : side(i + 1, i + 2);
      const land = Math.abs(drawn(tile, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2) - (a[1] + b[1]) / 2) < 0.35, sheet = land ? pavement : decking; if (!sheet) continue; // not up a wall
      const foot = (x: number, z: number, t: number) => base + (land ? drawn(tile, x, z) : a[1] + (b[1] - a[1]) * t);
      // New points where the triangles of the ground change, as far as that shows.
      const cuts = [0, 1], u = (v: number) => (v + TILE / 2) / 2 + 0.5;
      for (const [p, q] of [[u(a[0]), u(b[0])], [u(a[2]), u(b[2])], [u(a[0]) + u(a[2]), u(b[0]) + u(b[2])]]) for (let n = Math.ceil(Math.min(p, q)); n <= Math.max(p, q); n++) { const t = (n - p) / (q - p); if (t > 0.001 && t < 0.999) cuts.push(t); }
      const all = cuts.sort((p, q) => p - q).map(t => { const x = a[0] + dx * t, z = a[2] + dz * t; return [t, foot(x, z, t), sheet.sheet(x, z)]; }), points = [all[0]];
      for (let n = 1; n < all.length; n++) { const p = points[points.length - 1], q = all[n], r = all[n + 1]; if (!r) { points.push(q); break; } const f = (q[0] - p[0]) / (r[0] - p[0] || 1); if ([1, 2].some(e => Math.abs(p[e] + (r[e] - p[e]) * f - q[e]) > 0.0015)) points.push(q); }
      if (points.every(p => p[2] < BARE)) continue;
      const key = inCell(a[2]) * SIDE + inCell(a[0]), cell = cells.get(key) ?? cells.set(key, { pos: [], nor: [], index: [] }).get(key)!, first = cell.pos.length / 3;
      for (const [t, y, lift] of points) {
        const other = t === 0 ? before : t === 1 ? after : own; let nx = own[0] + other[0], nz = own[1] + other[1]; const l = Math.max(0.7, nx * nx + nz * nz) / 2; nx /= l; nz /= l;
        const x = a[0] + dx * t, z = a[2] + dz * t, bx = x + nx * WIDE, bz = z + nz * WIDE, back = Math.max(y - DEEP, Math.min(y + lift + 0.03, foot(bx, bz, t) + sheet.sheet(bx, bz)));
        cell.pos.push(x, y - DEEP, z, x, y + lift + PROUD, z, x, y + lift + PROUD, z, bx, back + PROUD, bz);
        const f = Math.hypot(nx, nz) || 1, front = [-nx / f * 127, 0, -nz / f * 127, 0].map(Math.round); cell.nor.push(...front, ...front, 0, 127, 0, 0, 0, 127, 0, 0);
      }
      for (let n = 0; n + 1 < points.length; n++) for (const r of [0, 2]) { const p = first + n * ACROSS + r, q = p + ACROSS; cell.index.push(p, q, p + 1, q, q + 1, p + 1); }
      if (!(i & 15)) yield* pace.rest();
    }
    for (const [key, c] of cells) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.Int8BufferAttribute(c.nor, 4, true)); g.setIndex(c.index); g.computeBoundingSphere();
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
    for (const list of this.cells.values()) for (const c of list) c.mesh.visible = Math.hypot(Math.max(0, Math.abs(c.x - camera.x) - CELL / 2), Math.max(0, Math.abs(c.z - camera.z) - CELL / 2)) < SEEN - 32 && camera.y < c.y + 130;
  }
}
