/**
 * House fronts as real geometry: walls with cut-out openings, reveals, stone frames, sills, joinery, shutters, doors,
 * shop fronts, arches, gutters. A building gets this treatment when its entry in tools/facades.json has "detail": true;
 * all measures come from the wall faces of the generated city and from the entry's `Look`.
 */
import { built } from './bays';
import * as THREE from 'three';
import { device, once } from './device';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLASS, SKY, light } from './glass';
import { four, halves, occlude } from './kit';
import { SURFACE, grain } from './surface';
import { textures } from './textures';
import type { House } from './tile';
import type { Detail, Look, World } from './world';

/** The houses of some tiles in one set of arrays, measured from ORIGIN and with their numbers in the whole town (`buildings` has gaps). */
export interface Town {
  buildings: House[]; signs: [trade: string, x: number, y: number, z: number, angle: number][];
  wallPos: Int32Array; wallInfo: Uint16Array; wallId: Uint16Array; roofPos: Int32Array; roofId: Uint16Array;
}

export const enum Skin { Plaster, Stone, Paint, Shutter, Metal, Door, Smooth, Roof, Rubble, Patchy, Brick, Boards, Sedum, Slats }
export type V3 = [number, number, number];

/** Local directions of a front: s to the right as seen from the street, v up, d out of the wall. */
export class Frame {
  constructor(readonly o: V3, readonly r: [number, number], readonly n: [number, number]) {}
  at(s: number, v: number, d: number): V3 { return [this.o[0] + this.r[0] * s + this.n[0] * d, this.o[1] + v, this.o[2] + this.r[1] * s + this.n[1] * d]; }
  /** The same front turned about a vertical axis at (s, d): a shutter or a door leaf on its hinge. */
  hinge(s: number, v: number, d: number, angle: number): Frame {
    const c = Math.cos(angle), q = Math.sin(angle), [rx, rz] = this.r, [nx, nz] = this.n;
    return new Frame(this.at(s, v, d), [rx * c + nx * q, rz * c + nz * q], [nx * c - rx * q, nz * c - rz * q]);
  }
}

export interface Paint { color: number; skin: Skin; ao?: number }

/** Corners of a growing mesh in typed arrays: number lists would cost more time than the geometry itself. */
export class Mesher {
  private n = 0; private used = 0; private room = 1 << 14;
  private pos = new Float32Array(this.room * 3); private nor = new Int8Array(this.room * 3); private tint = new Uint8Array(this.room * 4);
  private skin = new Float32Array(this.room * 3); private cell = new Float32Array(this.room * 4); private index = new Uint32Array(this.room * 3);

  /** Makes room for `corners` more, drawn as a fan, and returns the number of the first. */
  private fan(corners: number): number {
    if (this.n + corners > this.room || this.used + corners * 3 > this.index.length) this.grow();
    const first = this.n, { index } = this;
    for (let i = 2; i < corners; i++) { index[this.used++] = first; index[this.used++] = first + i - 1; index[this.used++] = first + i; }
    this.n += corners;
    return first;
  }
  private grow() {
    this.room *= 2;
    const more = <T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(a: T) => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
    this.pos = more(this.pos); this.nor = more(this.nor); this.tint = more(this.tint); this.skin = more(this.skin); this.cell = more(this.cell); this.index = more(this.index);
  }
  private corner(i: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, color: number, ao: number, skin: number, above: number, drop: number) {
    const { pos, nor, tint, skin: s, cell } = this, a = i * 3, b = i * 4;
    pos[a] = x; pos[a + 1] = y; pos[a + 2] = z;
    nor[a] = Math.round(nx * 127); nor[a + 1] = Math.round(ny * 127); nor[a + 2] = Math.round(nz * 127);
    tint[b] = color >> 16; tint[b + 1] = color >> 8 & 255; tint[b + 2] = color & 255; tint[b + 3] = Math.round(255 * ao);
    s[a] = skin; s[a + 1] = above; s[a + 2] = drop;
    cell[b] = cell[b + 1] = 0; cell[b + 2] = cell[b + 3] = 1;
  }
  /** Polygon in world coordinates, counter-clockwise from outside; ao and above per corner. */
  face(p: V3[], n: V3 | V3[], paint: Paint, ao?: number[], above?: number[]) {
    const first = this.fan(p.length), each = Array.isArray(n[0]);
    for (let i = 0; i < p.length; i++) {
      const [x, y, z] = p[i], q = each ? (n as V3[])[i] : n as V3;
      this.corner(first + i, x, y, z, q[0], q[1], q[2], paint.color, ao ? ao[i] : paint.ao ?? 1, paint.skin, above ? above[i] : 9, 9);
    }
  }
  /** Flat sheet in a front, already cut into triangles; `H`: height of its upper edge above the ground (v = 0). */
  sheet(f: Frame, points: ArrayLike<number>[], triangles: number[][], d: number, paint: Paint, H: number) {
    while (this.used + triangles.length * 3 > this.index.length || this.n + points.length > this.room) this.grow();
    const first = this.n; this.n += points.length;
    for (const t of triangles) for (const i of t) this.index[this.used++] = first + i;
    points.forEach((p, i) => { const [x, y, z] = f.at(p[0], p[1], d); this.corner(first + i, x, y, z, f.n[0], 0, f.n[1], paint.color, paint.ao ?? 1, paint.skin, p[1], H - p[1]); });
  }
  /** Piece of a wall in the frame of its front. */
  wall(f: Frame, p: Polygon, color: number, skin: Skin, shade: (s: number, v: number) => number, ground: (s: number) => number, H: number) {
    const first = this.fan(p.n), { o, r, n } = f, { at } = p;
    for (let i = 0; i < p.n; i++) {
      const s = at[i * 3], v = at[i * 3 + 1], d = at[i * 3 + 2];
      this.corner(first + i, o[0] + r[0] * s + n[0] * d, o[1] + v, o[2] + r[1] * s + n[1] * d, n[0], 0, n[1], color, shade(s, v), skin, v - ground(s), H - v);
    }
  }
  /** Flat quad from local corners; returns the number of its first corner. */
  private four(f: Frame, s0: number, v0: number, d0: number, s1: number, v1: number, d1: number, s2: number, v2: number, d2: number, s3: number, v3: number, d3: number, color: number, skin: number, a0: number, a1: number, a2: number, a3: number): number {
    const { o, r, n } = f, ox = o[0], oy = o[1], oz = o[2], rx = r[0], rz = r[1], nx = n[0], nz = n[1];
    const ax = ox + rx * s0 + nx * d0, ay = oy + v0, az = oz + rz * s0 + nz * d0, bx = ox + rx * s1 + nx * d1, by = oy + v1, bz = oz + rz * s1 + nz * d1;
    const cx = ox + rx * s2 + nx * d2, cy = oy + v2, cz = oz + rz * s2 + nz * d2, first = this.fan(4);
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const l = Math.sqrt(x * x + y * y + z * z) || 1;
    x /= l; y /= l; z /= l;
    this.corner(first, ax, ay, az, x, y, z, color, a0, skin, 9, 9); this.corner(first + 1, bx, by, bz, x, y, z, color, a1, skin, 9, 9); this.corner(first + 2, cx, cy, cz, x, y, z, color, a2, skin, 9, 9);
    this.corner(first + 3, ox + rx * s3 + nx * d3, oy + v3, oz + rz * s3 + nz * d3, x, y, z, color, a3, skin, 9, 9);
    return first;
  }
  quad(f: Frame, a: V3, b: V3, c: V3, d: V3, paint: Paint, ao?: number[]) {
    const k = paint.ao ?? 1;
    this.four(f, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], paint.color, paint.skin, ao ? ao[0] : k, ao ? ao[1] : k, ao ? ao[2] : k, ao ? ao[3] : k);
  }
  /** Box without a back; `open` leaves out faces: l, r, t, b, f. With `cells` the front knows its size, for boards and panels. */
  box(f: Frame, s0: number, s1: number, v0: number, v1: number, d0: number, d1: number, paint: Paint, open = '', cells = false) {
    const { color, skin } = paint, ao = paint.ao ?? 1, side = ao * 0.9, low = side * 0.7;
    if (!open.includes('f')) {
      const first = this.four(f, s0, v0, d1, s1, v0, d1, s1, v1, d1, s0, v1, d1, color, skin, ao, ao, ao, ao);
      if (cells) { const w = s1 - s0, h = v1 - v0; this.cell.set([0, 0, w, h, w, 0, w, h, w, h, w, h, 0, h, w, h], first * 4); }
    }
    if (!open.includes('l')) this.four(f, s0, v0, d0, s0, v0, d1, s0, v1, d1, s0, v1, d0, color, skin, side, side, side, side);
    if (!open.includes('r')) this.four(f, s1, v0, d1, s1, v0, d0, s1, v1, d0, s1, v1, d1, color, skin, side, side, side, side);
    if (!open.includes('t')) this.four(f, s0, v1, d1, s1, v1, d1, s1, v1, d0, s0, v1, d0, color, skin, ao, ao, ao, ao);
    if (!open.includes('b')) this.four(f, s0, v0, d0, s1, v0, d0, s1, v0, d1, s0, v0, d1, color, skin, low, low, low, low);
  }
  /** Beam between two points in world coordinates; `up` roughly the direction of its height. */
  beam(p: V3, q: V3, wide: number, high: number, up: V3, paint: Paint) {
    const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), z = b.clone().sub(a).normalize(), x = new THREE.Vector3(...up).cross(z).normalize(), y = z.clone().cross(x);
    const c = (e: THREE.Vector3, i: number, j: number) => e.clone().addScaledVector(x, i * wide / 2).addScaledVector(y, j * high / 2).toArray() as V3;
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [i, j] = ring[k], [m, n] = ring[(k + 1) % 4], face = [c(a, i, j), c(a, m, n), c(b, m, n), c(b, i, j)];
      const normal = flat(face), out = x.clone().multiplyScalar((i + m) / 2).addScaledVector(y, (j + n) / 2);
      if (normal[0] * out.x + normal[1] * out.y + normal[2] * out.z < 0) { face.reverse(); this.face(face, normal.map(v => -v) as V3, paint); } else this.face(face, normal, paint);
    }
    for (const [e, s] of [[a, -1], [b, 1]] as const) {
      const face = ring.map(([i, j]) => c(e, i, j)); if (s < 0) face.reverse();
      this.face(face, z.clone().multiplyScalar(s).toArray() as V3, paint);
    }
  }
  /** Round pipe along points in world coordinates. */
  pipe(points: V3[], radius: number, paint: Paint, sides = 7) {
    const p = points.map(q => new THREE.Vector3(...q)), rings: { c: V3; n: V3 }[][] = [];
    const side = new THREE.Vector3();
    for (let i = 0; i < p.length; i++) {
      const t = p[Math.min(i + 1, p.length - 1)].clone().sub(p[Math.max(0, i - 1)]).normalize();
      if (!i) side.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0);
      const x = side.clone().addScaledVector(t, -side.dot(t)).normalize(), y = t.clone().cross(x); side.copy(x);
      rings.push(Array.from({ length: sides + 1 }, (_, k) => {
        const n = x.clone().multiplyScalar(Math.cos(k / sides * 2 * Math.PI)).addScaledVector(y, Math.sin(k / sides * 2 * Math.PI));
        return { n: n.toArray() as V3, c: p[i].clone().addScaledVector(n, radius).toArray() as V3 };
      }));
    }
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) {
      const q = [rings[i - 1][k], rings[i - 1][k + 1], rings[i][k + 1], rings[i][k]];
      this.face(q.map(e => e.c), q.map(e => e.n), paint);
    }
  }
  /** Hands out what has been collected and starts again with an empty mesh. */
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), { n } = this;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(four(this.nor.subarray(0, n * 3)), 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint.slice(0, n * 4), 4, true));
    g.setAttribute('skin', halves(this.skin.subarray(0, n * 3), 3));
    g.setAttribute('cell', halves(this.cell.subarray(0, n * 4), 4));
    const index = this.index.subarray(0, this.used);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? index.slice() : new Uint16Array(index), 1));
    this.n = this.used = 0;
    return g;
  }
}

/** Panes with what the shader needs to draw the room behind them. */
export class Panes {
  private pos: number[] = []; private nor: number[] = []; private at: number[] = []; private room: number[] = []; private misc: number[] = []; private index: number[] = [];
  add(f: Frame, points: [number, number][], d: number, box: [number, number, number, number], room: [number, number, number, number], seed: number, kind: number, gap: number) {
    const first = this.pos.length / 3, [cx, cy, hx, hy] = box;
    for (const [s, v] of points) {
      this.pos.push(...f.at(s, v, d)); this.nor.push(f.n[0], 0, f.n[1]);
      this.at.push(s - cx, v - cy, hx, hy); this.room.push(...room); this.misc.push(seed, kind, gap, f.o[1]);
    }
    for (let i = 2; i < points.length; i++) this.index.push(first, first + i - 1, first + i);
  }
  /** Changes what the room behind the pane added last is used for, once its trade is known. */
  handle() { const from = this.misc.length - 4, seed = this.misc[from], { misc } = this; return (kind: number) => { for (let i = from; i >= 0 && misc[i] === seed; i -= 4) misc[i + 1] = kind; }; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['at', this.at, 4], ['room', this.room, 4], ['misc', this.misc, 4]] as const)
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
    g.setIndex(this.index);
    return g;
  }
}

export function flat(p: V3[]): V3 {
  const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = THREE.MathUtils.clamp;
const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
/** A colour made lighter or darker. */
const shade = (c: number, k: number) => [16, 8, 0].reduce((sum, s) => sum | Math.round(clamp((c >> s & 255) * k, 0, 255)) << s, 0);

interface Hole { s0: number; s1: number; v0: number; v1: number; arch: number }
interface Part { a: number; b: number; wall: number; look: Look }
interface Face { id: number; party: boolean; w: number; H: number; tris: Float64Array; f: Frame; key: string }
/** Convex polygon with room for the corners that cutting adds; s, v, d of each corner in a row. */
class Polygon { n = 0; readonly at = new Float64Array(96); }
interface Eave { a: THREE.Vector3; b: THREE.Vector3; out: THREE.Vector3; slope: number; id: number }
export interface Sign { trade: string; room?: (kind: number) => void; door?: boolean; f: Frame; s: number; v: number; d: number; wide: number; bracket: boolean; color: number }

const REVEAL = 0.2, IRON = 0x2b2d2e, PIPE = 0x4a4440;

export class Facades {
  readonly group = new THREE.Group();
  /** Buildings and single fronts drawn here; the painted walls leave them out. */
  readonly ids = new Set<number>();
  private readonly m = new Mesher(); private p = new Panes();
  private signs: Sign[] = [];
  private walls = new Map<string, { id: number; box: THREE.Box3; tris: Float32Array }>();
  private grid = new Map<number, { key: string; box: THREE.Box3; tris: Float32Array }[]>();
  private eaves: Eave[] = [];
  /** Kept for front() and look(), which would otherwise make them anew thousands of times. */
  private readonly cutting = { whole: new Polygon(), spare: [[new Polygon(), new Polygon()], [new Polygon(), new Polygon()]] };
  private readonly sight = { ray: new THREE.Ray(), hit: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), path: new THREE.Box3() };

  constructor(private world: World, private town: Town) { town.buildings.forEach((b, i) => { if (b[4]?.[7]) this.ids.add(i); }); }

  /** Builds everything, in slices. Half made it is of no use: the signs find their places only when all fronts stand. */
  *build(): Generator<void> {
    if (!this.ids.size) return;
    const faces = yield* this.faces(), solid = solidMaterial(), glass = glassMaterial();
    this.findEaves(); yield;
    const byId = new Map<number, Face[]>();
    for (const face of faces) (byId.get(face.id) ?? byId.set(face.id, []).get(face.id)!).push(face);
    const done: [THREE.BufferGeometry, Panes][] = [];
    for (const [, some] of byId) {
      this.p = new Panes();
      for (const face of some) { this.front(face); yield; }
      this.edges(some[0].id);
      done.push([this.m.build(), this.p]); yield;
    }
    this.lettering(); yield; // also tells the shops what they sell, so it comes before the panes are built
    const panes: THREE.BufferGeometry[] = [];
    for (const [m, p] of done) {
      const solidMesh = new THREE.Mesh(m, solid);
      solidMesh.castShadow = solidMesh.receiveShadow = true;
      occlude(solidMesh);
      this.group.add(solidMesh);
      panes.push(p.build()); if (panes.length % 40 === 0) yield;
    }
    // All the glass is a few thousand triangles: one draw call for the whole old town instead of one per house.
    const glassMesh = new THREE.Mesh(mergeGeometries(panes), glass); glassMesh.receiveShadow = true; this.group.add(glassMesh);
  }

  // --- reading the walls ----------------------------------------------------------------

  /** Regroups the wall triangles into faces with a frame of their own, and keeps all walls nearby for sight checks. */
  private *faces(): Generator<void, Face[]> {
    const { world } = this, { wallPos: pos, wallInfo: info, wallId } = this.town, base = world.data.base;
    const groups = new Map<string, number[]>(), reach = new THREE.Box3(), v = new THREE.Vector3();
    const point = (i: number): V3 => [pos[i * 3] * 0.05, base + pos[i * 3 + 1] * 0.05, pos[i * 3 + 2] * 0.05];
    let last = -1, text = '';
    /** Names the wall of a triangle; those of one wall mostly follow each other. */
    const name = (i: number) => {
      const a = i * 4, b = last * 4;
      if (last < 0 || wallId[i] !== wallId[last] || info[a + 1] !== info[b + 1] || info[a + 2] !== info[b + 2] || info[a + 3] !== info[b + 3]) text = `${wallId[i]}|${info[a + 1]}|${info[a + 2]}|${info[a + 3]}`;
      last = i; return text;
    };
    const often = 200 * 3; // a break after so many corners
    for (let i = 0; i < wallId.length; i += 3) {
      if (i % often === 0) yield; if (!this.ids.has(wallId[i] & 0x7fff)) continue;
      const key = name(i);
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(i);
      for (let k = 0; k < 3; k++) reach.expandByPoint(v.set(...point(i + k)));
    }
    reach.expandByScalar(3);
    const near = new Map<string, number[]>();
    for (let i = 0; i < wallId.length; i += 3) {
      if (i % often === 0) yield; if (!reach.containsPoint(v.set(pos[i * 3] * 0.05, base + pos[i * 3 + 1] * 0.05, pos[i * 3 + 2] * 0.05))) continue;
      const key = name(i), list = near.get(key) ?? near.set(key, []).get(key)!;
      for (let k = i * 3; k < i * 3 + 9; k += 3) list.push(pos[k] * 0.05, base + pos[k + 1] * 0.05, pos[k + 2] * 0.05);
    }
    for (const [key, tris] of near) {
      const box = new THREE.Box3().setFromArray(tris);
      this.walls.set(key, { id: Number(key.split('|')[0]) & 0x7fff, box, tris: new Float32Array(tris) });
    }
    // Walls by squares of 4 m, or every sight check would go through all of them.
    for (const [key, { box, tris }] of this.walls)
      for (let x = Math.floor(box.min.x / 4); x <= box.max.x / 4; x++) for (let z = Math.floor(box.min.z / 4); z <= box.max.z / 4; z++) {
        const at = x * 4096 + z; (this.grid.get(at) ?? this.grid.set(at, []).get(at)!).push({ key, box, tris });
      }
    const out: Face[] = [];
    for (const [key, list] of groups) {
      const [raw, w, foot, top] = key.split('|').map(Number), n = list.length * 3;
      // Fit the direction of the wall: position as a linear function of the distance along it.
      let mu = 0, mx = 0, mz = 0, uu = 0, ux = 0, uz = 0;
      const all: [number, V3][] = list.flatMap(i => [0, 1, 2].map(k => [info[(i + k) * 4] / 100, point(i + k)] as [number, V3]));
      for (const [u, p] of all) { mu += u / n; mx += p[0] / n; mz += p[2] / n; }
      for (const [u, p] of all) { uu += (u - mu) ** 2; ux += (u - mu) * (p[0] - mx); uz += (u - mu) * (p[2] - mz); }
      let dx = 1, dz = 0;
      if (uu > 1e-6) { const l = Math.hypot(ux, uz) || 1; dx = ux / l; dz = uz / l; }
      const width = w / 100, footY = base + foot / 100, cx = mx + dx * (width / 2 - mu), cz = mz + dz * (width / 2 - mu);
      // The outside is the side with more open air, as in tools/build_world.py.
      let score = 0;
      for (const d of [0.9, 1.7, 2.6]) for (const a of [-0.3, 0, 0.3]) for (const e of [1, -1])
        if (built(world, cx + dx * a * width - dz * d * e, cz + dz * a * width + dx * d * e)) score -= e;
      // Walls between houses are shut on both sides; there only the house itself can tell its inside.
      const own = Math.abs(score) < 5 && this.outside(raw & 0x7fff, key, cx, cz, dx, dz, width, footY, (top - foot) / 100);
      const e = own || (score >= 0 ? 1 : -1), nx = -dz * e, nz = dx * e, rx = nz, rz = -nx, same = rx * dx + rz * dz > 0;
      const o: V3 = same ? [mx - dx * mu, footY, mz - dz * mu] : [mx + dx * (width - mu), footY, mz + dz * (width - mu)];
      const f = new Frame(o, [rx, rz], [nx, nz]);
      const local = (p: V3): V3 => { const x = p[0] - o[0], z = p[2] - o[2]; return [x * rx + z * rz, p[1] - footY, x * nx + z * nz]; };
      const tris = new Float64Array(list.flatMap(i => {
        const t = [0, 1, 2].map(k => local(point(i + k)));
        const area = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
        return (area < 0 ? [t[0], t[2], t[1]] : t).flat();
      }));
      out.push({ id: raw & 0x7fff, party: (raw & 0x8000) !== 0 || uu < 1e-6, w: width, H: top / 100 - foot / 100, tris, f, key }); yield;
    }
    return out;
  }

  /**
   * Which side of a wall is outside its own house: 1 or -1 as in faces(), 0 if unclear. A line that starts inside a
   * closed outline crosses it an odd number of times.
   */
  private outside(id: number, skip: string, cx: number, cz: number, dx: number, dz: number, width: number, foot: number, H: number): number {
    const list = this.town.buildings, house = (i: number) => list[i][4]?.[7]?.of ?? i, home = house(id);
    const ray = new THREE.Ray(), hit = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const walls = [...this.walls].filter(([key, wall]) => key !== skip && house(wall.id) === home).map(([, wall]) => wall);
    let votes = 0;
    for (const s of [-0.31, 0.02, 0.33]) for (const v of [0.23, 0.52]) for (const e of [1, -1]) {
      ray.origin.set(cx + dx * s * width, foot + v * H, cz + dz * s * width); ray.direction.set(-dz * e, 0, dx * e);
      const at: number[] = [];
      for (const wall of walls) if (ray.intersectsBox(wall.box)) for (let i = 0; i < wall.tris.length; i += 9)
        if (ray.intersectTriangle(a.fromArray(wall.tris, i), b.fromArray(wall.tris, i + 3), c.fromArray(wall.tris, i + 6), false, hit)) at.push(hit.distanceTo(ray.origin));
      const count = at.sort((x, y) => x - y).filter((d, i) => d > 0.05 && (!i || d - at[i - 1] > 0.01)).length;
      votes += count % 2 ? -e : e;
    }
    return Math.abs(votes) >= 4 ? Math.sign(votes) : 0;
  }

  /** Distance to the next wall from a point, looking along a horizontal direction; walls of `skip` do not count. */
  private look(p: V3, dir: [number, number], far: number, skip: string): number {
    let best = far;
    const { ray, hit, a, b, c, path } = this.sight; ray.origin.set(p[0], p[1], p[2]); ray.direction.set(dir[0], 0, dir[1]);
    path.makeEmpty().expandByPoint(ray.origin).expandByPoint(ray.at(far, hit)).expandByScalar(0.05);
    for (let x = Math.floor(path.min.x / 4); x <= path.max.x / 4; x++) for (let z = Math.floor(path.min.z / 4); z <= path.max.z / 4; z++) for (const wall of this.grid.get(x * 4096 + z) ?? []) {
      if (wall.key === skip || !wall.box.intersectsBox(path)) continue;
      for (let i = 0; i < wall.tris.length; i += 9)
        if (ray.intersectTriangle(a.fromArray(wall.tris, i), b.fromArray(wall.tris, i + 3), c.fromArray(wall.tris, i + 6), false, hit)) best = Math.min(best, hit.distanceTo(ray.origin));
    }
    return best;
  }

  /** Depth of the wall surface at a point, or null outside the wall. */
  private depth(face: Face, s: number, v: number): number | null {
    let best: number | null = null;
    const { tris } = face;
    for (let t = 0; t < tris.length; t += 9) {
      const as = tris[t], av = tris[t + 1], bs = tris[t + 3], bv = tris[t + 4], cs = tris[t + 6], cv = tris[t + 7];
      const det = (bs - as) * (cv - av) - (bv - av) * (cs - as);
      if (Math.abs(det) < 1e-6) continue;
      const i = ((s - as) * (cv - av) - (v - av) * (cs - as)) / det, j = ((bs - as) * (v - av) - (bv - av) * (s - as)) / det;
      if (i < -0.001 || j < -0.001 || i + j > 1.001) continue;
      const ad = tris[t + 2], d = ad + i * (tris[t + 5] - ad) + j * (tris[t + 8] - ad);
      if (best === null || d > best) best = d;
    }
    return best;
  }

  /** An opening is only made where the wall is there and nothing stands in front of it. */
  private fits(face: Face, s0: number, s1: number, v0: number, v1: number, margin = 0.14): boolean {
    let low = Infinity, high = -Infinity;
    for (const [s, v] of [[s0 - margin, v0], [s1 + margin, v0], [s0 - margin, v1 + margin], [s1 + margin, v1 + margin], [(s0 + s1) / 2, (v0 + v1) / 2]]) {
      const d = this.depth(face, s, v);
      if (d === null) return false;
      low = Math.min(low, d); high = Math.max(high, d);
      if (this.look(face.f.at(s, v, d + 0.03), face.f.n, 1.2, face.key) < 1.2) return false;
    }
    return high - low < 0.22;
  }

  // --- one front ------------------------------------------------------------------------

  private front(face: Face) {
    const entry = this.town.buildings[face.id], look = entry[4]!, { f, w, H } = face, m = this.m;
    const holes: Hole[] = [], lines = { s: [] as number[], v: [] as number[] };
    // The corners of a wall lie on few lines, so the height for the last places asked for is kept.
    const asked = [NaN, NaN], heights = [0, 0]; let turn = 0;
    const ground = (s: number) => {
      if (s === asked[0]) return heights[0]; if (s === asked[1]) return heights[1];
      turn ^= 1; asked[turn] = s;
      return heights[turn] = this.world.terrain(f.o[0] + f.r[0] * s + f.n[0] * 0.35, f.o[2] + f.r[1] * s + f.n[1] * 0.35) - f.o[1];
    };
    let parts: Part[] = [{ a: 0, b: w, wall: entry[0], look }];
    if (look[7]!.parts) {
      const total = look[7]!.parts.reduce((sum, p) => sum + p[0], 0); let a = 0;
      parts = look[7]!.parts.map(([metres, wall, l]) => { const b = a + metres / total * w, part = { a, b, wall, look: l }; a = b; return part; });
    }
    const open = !face.party && w > 1.2 && H > 2.2, gaps = new Map<Part, number>();
    if (open) for (const part of parts) {
      // The stretch of wall that is not hidden behind a neighbour.
      let run: number[] = [], best: number[] = [];
      // A storey set back above a lower wing begins at the roof of that wing: there the first listed window tells the height to ask at.
      const listed = part.look[7]?.windows, mid_ = H * 0.45, at = listed && this.depth(face, w / 2, mid_) === null ? H - Number(listed.split(' ')[0].split('/')[1]) : mid_;
      for (let s = part.a + 0.15; s < part.b - 0.1; s += 0.25) {
        const d = this.depth(face, s, at);
        if (d !== null && this.look(f.at(s, at, d + 0.03), f.n, 1.2, face.key) >= 1.2) { run.push(s); if (run.length > best.length) best = [...run]; } else run = [];
      }
      if (best.length < 5) continue;
      const a = best[0] - part.a < 0.3 ? part.a : best[0], b = part.b - best[best.length - 1] < 0.45 ? part.b : best[best.length - 1];
      const mid = f.at((a + b) / 2, 0, 0); let gap = 3;
      while (gap < 40 && !built(this.world, mid[0] + f.n[0] * gap, mid[2] + f.n[1] * gap)) gap += 0.5;
      gaps.set(part, gap);
      this.openings(face, part, a, b, gap, holes, ground);
    }
    const gh = (l: Look) => storeys(l, H).gh;
    for (const h of holes) { lines.s.push(h.s0, h.s1); lines.v.push(h.v0, h.v1); if (h.arch) lines.s.push((h.s0 + h.s1) / 2); }
    for (const part of parts) { lines.s.push(part.a, part.b); lines.v.push(gh(part.look)); }
    if (open) { // finer pieces for the shade under the eaves and above the ground
      lines.v.push(H - 0.35, H - 1.1, H - 2.4);
      for (let s = 1.5; s < w; s += 1.5) lines.s.push(s);
      for (const v of [0.1, 0.6, 1.3]) lines.v.push(ground(w / 2) + v);
    }
    const over = open ? this.eaveAt(f, w / 2)?.d ?? 0 : 0;
    const ao = (s: number, v: number) => (1 - (over > 0.2 ? 0.5 * Math.exp(-Math.max(0, H - v) / (over * 0.8)) : 0.12)) * (open ? 1 - 0.3 * Math.exp(-Math.max(0, v - ground(s)) * 1.6) : 0.85);
    const S = tidy(lines.s), V = tidy(lines.v);
    const stretches = parts.map(p => ({ a: p.a, b: p.b, wall: p.wall, skin: [Skin.Plaster, Skin.Rubble, Skin.Patchy][p.look[7]?.rubble ?? 0], base: p.look[6], low: p.look[6] >= 0 && !face.party && H > 2.2 ? gh(p.look) : -Infinity }));
    const { whole, spare } = this.cutting;
    for (let t = 0; t < face.tris.length; t += 9) {
      whole.n = 3; for (let k = 0; k < 9; k++) whole.at[k] = face.tris[t + k];
      slice(whole, 0, S, spare[0], column => {
        const near = holes.filter(h => reaches(column, h.s0, h.s1));
        slice(column, 1, V, spare[1], piece => {
          let cs = 0, cv = 0;
          for (let i = 0; i < piece.n; i++) { cs += piece.at[i * 3]; cv += piece.at[i * 3 + 1]; }
          cs /= piece.n; cv /= piece.n;
          for (const h of near) if (cs > h.s0 && cs < h.s1 && cv > h.v0 && cv < h.v1) return;
          const part = stretches.find(q => cs >= q.a && cs <= q.b) ?? stretches[0], low = cv < part.low;
          m.wall(f, piece, low ? part.base : part.wall, low ? Skin.Stone : part.skin, ao, ground, H);
        });
      });
    }
    if (!open) return;
    for (const part of parts) if (gaps.has(part)) {
      this.plinth(face, part, holes, ground);
      const [, , , kind, , stone, base] = part.look, g = gh(part.look);
      // A string course between the ground floor and the rest, where the stone changes.
      if ((base >= 0 || kind === 2) && this.fits(face, part.a + 0.2, part.b - 0.2, g - 0.02, g + 0.02, 0)) {
        const d = this.depth(face, (part.a + part.b) / 2, g) ?? 0;
        m.box(f, part.a + 0.02, part.b - 0.02, g - 0.05, g + 0.08, d - 0.05, d + 0.07, { color: base >= 0 ? shade(base, 1.04) : stone, skin: Skin.Stone });
      }
    }
    if (w > 4 && look[0]) this.downpipe(face, ground);
  }

  /** Decides where windows, doors and shops go. */
  private openings(face: Face, part: Part, a: number, b: number, gap: number, holes: Hole[], ground: (s: number) => number) {
    const { look } = part, [, bay, glass, kind, shutter, frame, base, detail] = look, { H } = face, { floors, gh, sh } = storeys(look, H);
    const seed = face.id * 7.3 + part.a, edge = 0.18, width = b - a - 2 * edge;
    const n = Math.max(1, Math.floor(width / bay + 0.4)), bw = width / n, half = Math.min(glass / 2, bw * 0.42);
    const upper: [number, number][] = [];
    for (let r = 1; r < floors; r++) upper.push([r, gh + (r - 0.5) * sh + 0.1]);
    if (detail?.windows) this.listed(face, detail, frame, shutter, gap, seed, holes, part.wall);
    else for (const [r, cv] of upper) for (let i = 0; i < n; i++) {
      const tall = Math.min((detail?.height ?? 1.5) / 2, sh * 0.36), cs = a + edge + (i + 0.5) * bw;
      const leaf = shutter >= 0 ? Math.min(half, bw / 2 - half - 0.1) : 0;
      if (this.window(face, cs, cv, half, tall, { stone: frame, leaf: leaf > 0.14 ? leaf : 0, shutter, joinery: detail?.joinery ?? 0xeceae2, rail: detail?.rail === true && r === 1, room: bw, high: sh, gap, seed: seed + i * 3.1 + r * 17.7 }))
        holes.push({ s0: cs - half, s1: cs + half, v0: cv - tall, v1: cv + tall, arch: 0 });
    }
    if (floors < 2 && kind === 0) return;
    // Ground floor: as described, or regular bays with one door.
    let plan = (detail?.plan ?? '').split(' ').filter(Boolean).map(t => { const [what, m] = t.split(':'); return { what, m: Number(m ?? 0) }; });
    if (!plan.length) {
      const count = kind ? Math.max(1, Math.round(width / 3.4)) : n, at = Math.floor(hash(seed, 5) * count);
      const what = ['window', 'shop', 'arch'][kind], alone = width < 3 && kind === 0;
      plan = Array.from({ length: count }, (_, i) => ({ what: i === at && (kind !== 1) ? (kind ? 'archdoor' : 'door') : alone ? 'blank' : what, m: 0 }));
    }
    const fixed = plan.reduce((x, p) => x + p.m, 0), free = plan.filter(p => !p.m).length, share = free ? Math.max(1, (width - fixed) / free) : 0;
    const scale = width / plan.reduce((x, p) => x + (p.m || share), 0);
    let s = a + edge, doors = 0;
    plan.forEach((p, i) => {
      const room = (p.m || share) * scale, cs = s + room / 2; s += room;
      const g = Math.max(ground(cs - room * 0.35), ground(cs + room * 0.35), ground(cs)), style = { stone: base >= 0 ? shade(base, 1.03) : frame, joinery: detail?.joinery ?? 0xeceae2, room, high: gh, gap, seed: seed + i * 7.7 + 3 };
      if (p.what === 'window') {
        const tall = Math.min(0.75, gh * 0.29), v1 = Math.min(gh - 0.35, Math.max(gh * 0.5 + 0.12 + tall, g + 2.05)), v0 = Math.max(v1 - 2 * tall, g + 0.75), h = Math.min(half, room * 0.42);
        const leaf = shutter >= 0 ? Math.min(h, room / 2 - h - 0.1) : 0;
        if (v1 - v0 > 0.7 && this.window(face, cs, (v0 + v1) / 2, h, (v1 - v0) / 2, { ...style, stone: frame, leaf: leaf > 0.14 ? leaf : 0, shutter, rail: false, bars: hash(style.seed, 8) > 0.6 && shutter < 0 }))
          holes.push({ s0: cs - h, s1: cs + h, v0, v1, arch: 0 });
      } else if (p.what === 'door') this.door(face, cs, g, Math.min(gh - 0.3, g + 2.55), detail?.door ?? 0x5a4332, { ...style, stone: frame }, holes);
      else if (p.what === 'shop') this.shop(face, cs, room / 2 - (plan.length > 1 || room > 4 ? 0.2 : 0.1), g, gh, doors++ === 0, { ...style, base }, holes);
      else if (p.what === 'arch' || p.what === 'archdoor' || p.what === 'passage') this.arch(face, cs, room, g, gh, p.what, detail?.door ?? 0x5a4332, style, holes, base >= 0 ? { color: base, skin: Skin.Stone } : { color: part.wall, skin: Skin.Plaster });
    });
  }

  /** Windows and balconies whose places were read one by one. */
  private listed(face: Face, detail: Detail, stone: number, shutter: number, gap: number, seed: number, holes: Hole[], wall: number) {
    const { f, H } = face, m = this.m;
    detail.windows!.split(' ').forEach((text, i) => {
      const [cs, down, wide, high] = text.split('/').map(parseFloat), how = /[a-z]*$/.exec(text)![0], hx = wide / 2, hy = high / 2, cv = H - down;
      if (/[cg]/.test(how)) {
        if (!this.fits(face, cs - hx, cs + hx, cv - hy, cv + hy)) return;
        const d = this.depth(face, cs, cv)!, color = how === 'c' ? shutter : detail.door ?? 0x5a4332, half = how === 'c' ? hx : wide; // two leaves, or one door
        m.box(f, cs - hx - 0.1, cs + hx + 0.1, cv - hy - 0.1, cv + hy + 0.1, d - 0.03, d + 0.03, { color: stone, skin: Skin.Stone });
        for (let s = cs - hx; s < cs + hx - 0.01; s += half) m.box(f, s + 0.01, s + half - 0.01, cv - hy, cv + hy, d, d + 0.055, { color, skin: how === 'c' ? Skin.Shutter : Skin.Door }, '', true);
      } else if (this.window(face, cs, cv, hx, hy, { stone, leaf: shutter >= 0 && !how.includes('n') ? Math.min(hx, 0.6) : 0, only: how.includes('l') ? -1 : how.includes('r') ? 1 : 0, bow: how.includes('b'), shutter, joinery: detail.joinery ?? 0xeceae2, rail: false, room: wide + 1.6, high: 2.6, gap, seed: seed + i * 3.1 }))
        holes.push({ s0: cs - hx, s1: cs + hx, v0: cv - hy, v1: cv + hy, arch: 0 });
    });
    const iron = { color: 0x7d8184, skin: Skin.Metal }, slab = { color: 0xd6d4ce, skin: Skin.Smooth };
    for (const text of detail.posts?.split(' ') ?? []) {
      const [cs, top, foot, wide, deep] = text.split('/').map(Number), d = this.depth(face, cs, H - (top + foot) / 2); if (d === null) continue;
      m.box(f, cs - wide / 2, cs + wide / 2, H - foot, H - top, d - 0.05, d + deep, { color: stone, skin: Skin.Stone });
      m.box(f, cs - wide / 2 - 0.08, cs + wide / 2 + 0.08, H - top - 0.3, H - top, d - 0.05, d + deep + 0.08, { color: stone, skin: Skin.Stone });
    }
    for (const text of detail.balconies?.split(' ') ?? []) {
      const [s0, s1, down, deep] = text.split('/').map(Number), v = H - down, d = this.depth(face, (s0 + s1) / 2, v); if (d === null) continue;
      if (text.endsWith('/p')) { m.box(f, s0, s1, v - 0.16, v + 1, d - 0.05, d + deep, { color: wall, skin: Skin.Plaster }); m.box(f, s0 + 0.04, s1 - 0.04, v + 1.1, v + 1.14, d + deep - 0.1, d + deep - 0.06, iron); continue; }
      m.box(f, s0, s1, v - 0.16, v, d - 0.05, d + deep, slab);
      const e = d + deep - 0.04, bar = (a: number, b: number, low: number, high: number, near: number, far: number) => m.box(f, a, b, v + low, v + high, near, far, iron, low ? 'lr' : 'tb');
      bar(s0, s1, 1, 1.05, e - 0.025, e + 0.025); bar(s0, s1, 0.08, 0.11, e - 0.012, e + 0.012);
      for (let s = s0 + 0.02; s < s1; s += 0.14) bar(s - 0.009, s + 0.009, 0, 1, e - 0.009, e + 0.009);
      for (const s of [s0 + 0.03, s1 - 0.03]) {
        m.box(f, s - 0.02, s + 0.02, v + 1, v + 1.05, d, e, iron);
        for (let q = d + 0.12; q < e; q += 0.14) bar(s - 0.009, s + 0.009, 0, 1, q - 0.009, q + 0.009);
      }
    }
  }

  private window(face: Face, cs: number, cv: number, hx: number, hy: number, o: { stone: number; leaf: number; shutter: number; joinery: number; rail: boolean; room: number; high: number; gap: number; seed: number; bars?: boolean; only?: number; bow?: boolean }): boolean {
    const { f } = face, m = this.m, s0 = cs - hx, s1 = cs + hx, v0 = cv - hy, v1 = cv + hy;
    if (!this.fits(face, s0, s1, v0, v1)) return false;
    const d = this.depth(face, cs, cv)!, stone = { color: shade(o.stone, 0.96 + 0.08 * hash(o.seed)), skin: Skin.Stone }, ledge = 0.12;
    this.reveal(f, s0, s1, v0, v1, d, REVEAL, stone);
    // Stone frame: two posts, a lintel, and a sill that sheds the rain.
    m.box(f, s0 - ledge, s0, v0, v1, d - 0.03, d + 0.035, stone, 'rtb'); m.box(f, s1, s1 + ledge, v0, v1, d - 0.03, d + 0.035, stone, 'ltb');
    m.box(f, s0 - ledge, s1 + ledge, v1, v1 + ledge, d - 0.03, d + 0.035, stone);
    // A lintel that rises towards its middle.
    if (o.bow) for (let i = 0; i < 6; i++) { const at = (k: number) => [mix(s0 - ledge, s1 + ledge, k / 6), v1 + ledge + 0.13 * (1 - (k / 3 - 1) ** 2)], [a, p] = at(i), [b, q] = at(i + 1); m.quad(f, [a, v1 + ledge - 0.01, d + 0.035], [b, v1 + ledge - 0.01, d + 0.035], [b, q, d + 0.035], [a, p, d + 0.035], stone); }
    m.box(f, s0 - ledge - 0.05, s1 + ledge + 0.05, v0 - 0.1, v0, d - 0.03, d + 0.1, stone);
    this.joinery(f, s0, s1, v0, v1, d - REVEAL, o.joinery, Math.max(1, Math.round(2 * hx / 0.55)), hy > 0.6 ? 3 : 2);
    this.p.add(f, [[s0, v0], [s1, v0], [s1, v1], [s0, v1]], d - REVEAL + 0.012, [cs, cv, hx, hy], [Math.max(o.room, 2 * hx + 0.4), Math.max(2.4, o.high - 0.3), 3 + 2 * hash(o.seed, 2), 0.95 + hy], o.seed, 0, o.gap);
    if (o.leaf) for (const e of o.only ? [o.only] : [-1, 1]) {
      const r = hash(o.seed, e + 4), angle = r > 0.93 ? 0.5 : 0.03 + r * 0.09, wide = o.leaf, color = shade(o.shutter, 0.93 + 0.14 * hash(o.seed, e + 9));
      const h = f.hinge(cs + e * (hx + 0.02), v0 + 0.015, d + 0.05, e < 0 ? -angle : angle), a = e < 0 ? -wide : 0;
      const paint = { color, skin: Skin.Shutter };
      m.box(h, a, a + wide, 0, 2 * hy - 0.03, 0, 0.038, paint, '', true);
      m.quad(h, [a + wide, 0, 0], [a, 0, 0], [a, 2 * hy - 0.03, 0], [a + wide, 2 * hy - 0.03, 0], { color, skin: Skin.Paint, ao: 0.4 });
      for (const v of [0.22, 2 * hy - 0.28]) m.box(h, e < 0 ? -0.2 : 0, e < 0 ? 0 : 0.2, v, v + 0.03, 0.038, 0.045, { color: IRON, skin: Skin.Metal });
      // The iron catch that holds the leaf to the wall.
      m.box(f, cs + e * (hx + wide * 0.8) - 0.015, cs + e * (hx + wide * 0.8) + 0.015, v0 - 0.07, v0 + 0.05, d + 0.02, d + 0.1, { color: IRON, skin: Skin.Metal });
    }
    const iron = { color: IRON, skin: Skin.Metal };
    if (o.rail) {
      m.box(f, s0 - 0.02, s1 + 0.02, v0 + 0.5, v0 + 0.53, d + 0.03, d + 0.055, iron); m.box(f, s0 - 0.02, s1 + 0.02, v0 + 0.05, v0 + 0.075, d + 0.03, d + 0.055, iron);
      const n = Math.round(2 * hx / 0.115);
      for (let i = 0; i <= n; i++) { const s = mix(s0, s1, i / n); m.box(f, s - 0.007, s + 0.007, v0 + 0.07, v0 + 0.5, d + 0.035, d + 0.049, iron, 'tb'); }
    }
    if (o.bars) {
      const n = Math.round(2 * hx / 0.16), k = Math.round(2 * hy / 0.3);
      for (let i = 1; i < n; i++) { const s = mix(s0, s1, i / n); m.box(f, s - 0.009, s + 0.009, v0, v1, d - 0.07, d - 0.052, iron, 'tb'); }
      for (let i = 1; i < k; i++) { const v = mix(v0, v1, i / k); m.box(f, s0, s1, v - 0.008, v + 0.008, d - 0.074, d - 0.056, iron, 'lr'); }
    }
    return true;
  }

  /** The four sides of an opening, darker towards the pane. */
  private reveal(f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, deep: number, paint: Paint) {
    const m = this.m, b = d - deep, a = d + 0.03, o = 0.9, i = 0.5;
    m.quad(f, [s0, v0, a], [s0, v0, b], [s0, v1, b], [s0, v1, a], paint, [o, i, i * 0.8, o * 0.8]);
    m.quad(f, [s1, v0, b], [s1, v0, a], [s1, v1, a], [s1, v1, b], paint, [i, o, o * 0.8, i * 0.8]);
    m.quad(f, [s0, v0, a], [s1, v0, a], [s1, v0, b], [s0, v0, b], paint, [1, 1, 0.65, 0.65]);
    m.quad(f, [s0, v1, b], [s1, v1, b], [s1, v1, a], [s0, v1, a], paint, [i * 0.7, i * 0.7, o * 0.7, o * 0.7]);
  }

  /** Wooden window: an outer frame, one leaf per `leaves`, thin bars that divide the panes. */
  private joinery(f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, color: number, leaves: number, rows: number) {
    const m = this.m, paint = { color, skin: Skin.Paint, ao: 0.85 }, k = 0.055, front = d + 0.055;
    m.box(f, s0, s0 + k, v0, v1, d, front, paint, 'ltb'); m.box(f, s1 - k, s1, v0, v1, d, front, paint, 'rtb');
    m.box(f, s0, s1, v0, v0 + k + 0.02, d, front + 0.012, paint, 'lrb'); m.box(f, s0, s1, v1 - k, v1, d, front, { ...paint, ao: 0.7 }, 'lrt');
    for (let i = 1; i < leaves; i++) { const s = mix(s0, s1, i / leaves); m.box(f, s - 0.045, s + 0.045, v0 + k, v1 - k, d, front + 0.015, paint, 'tb'); }
    for (let i = 1; i < rows; i++) { const v = mix(v0, v1, i / rows); m.box(f, s0 + k, s1 - k, v - 0.013, v + 0.013, d, d + 0.035, paint, 'lr'); }
  }

  private door(face: Face, cs: number, g: number, v1: number, color: number, o: { stone: number; joinery: number; room: number; high: number; gap: number; seed: number }, holes: Hole[]) {
    const { f } = face, m = this.m, hx = 0.55, v0 = g + 0.14, s0 = cs - hx, s1 = cs + hx;
    if (v1 - v0 < 1.9 || !this.fits(face, s0, s1, v0, v1)) return;
    const d = this.depth(face, cs, v0 + 1)!, deep = 0.3, stone = { color: o.stone, skin: Skin.Stone };
    holes.push({ s0, s1, v0, v1, arch: 0 });
    this.reveal(f, s0, s1, v0, v1, d, deep, stone);
    for (const [a, b] of [[s0 - 0.18, s0], [s1, s1 + 0.18]]) m.box(f, a, b, g - 0.4, v1, d - 0.03, d + 0.05, stone, 'tb');
    m.box(f, s0 - 0.18, s1 + 0.18, v1, v1 + 0.2, d - 0.03, d + 0.05, stone);
    m.box(f, s0 - 0.26, s1 + 0.26, v1 + 0.2, v1 + 0.27, d - 0.03, d + 0.13, stone);
    m.box(f, s0 - 0.12, s1 + 0.12, g - 0.4, v0, d - deep, d + 0.24, { color: shade(o.stone, 0.88), skin: Skin.Stone });
    const top = v1 - v0 > 2.35 ? v0 + 2.05 : v1;
    // Beside the axis of the door, where no window is above it.
    this.signs.push({ trade: '', door: true, f, s: cs + Math.min(1.1, o.room / 2), v: o.high + 0.36, d: d + 0.05, wide: 2 * hx, bracket: true, color: 0x2e3230 });
    m.box(f, s0, s1, v0, top, d - deep - 0.05, d - deep + 0.02, { color, skin: Skin.Door, ao: 0.8 }, 'lrtb', true);
    m.box(f, s1 - 0.14, s1 - 0.11, v0 + 0.98, v0 + 1.14, d - deep + 0.02, d - deep + 0.07, { color: 0x8c7a4e, skin: Skin.Metal });
    if (top < v1) {
      m.box(f, s0, s1, top, top + 0.07, d - deep, d - deep + 0.06, { color, skin: Skin.Paint, ao: 0.8 }, 'lr');
      this.p.add(f, [[s0, top + 0.07], [s1, top + 0.07], [s1, v1], [s0, v1]], d - deep + 0.01, [cs, (top + v1) / 2, hx, (v1 - top) / 2], [1.8, 2.8, 5, 2.3], o.seed, 0, o.gap);
    }
  }

  private shop(face: Face, cs: number, hx: number, g: number, gh: number, entrance: boolean, o: { stone: number; joinery: number; room: number; high: number; gap: number; seed: number; base: number }, holes: Hole[]) {
    const { f } = face, m = this.m, v0 = g + 0.02, v1 = Math.min(gh - 0.72, g + 2.95), s0 = cs - hx, s1 = cs + hx;
    if (v1 - v0 < 1.8 || !this.fits(face, s0, s1, v0, v1, 0.05)) return;
    const d = this.depth(face, cs, v0 + 1)!, deep = 0.24, stone = { color: o.stone, skin: Skin.Stone }, back = d - deep;
    holes.push({ s0, s1, v0, v1, arch: 0 });
    this.reveal(f, s0, s1, v0, v1, d, deep, stone);
    // Dark metal or painted wood, depending on the house.
    const metal = o.base >= 0 && hash(o.seed, 3) > 0.35, color = metal ? 0x3a3c3d : [0x5b4334, 0x3d4a45, 0x6e685c, 0x4a4f55][Math.floor(hash(o.seed, 6) * 4)], paint = { color, skin: metal ? Skin.Metal : Skin.Paint, ao: 0.85 };
    const n = Math.max(2, Math.round(2 * hx / 1.25)), at = entrance ? Math.floor(hash(o.seed, 7) * n) : -1, bar = 0.035, front = back + 0.09, light_ = v1 - 0.62 > v0 + 2 ? v1 - 0.55 : 0;
    for (let i = 0; i <= n; i++) { const s = mix(s0 + bar, s1 - bar, i / n); m.box(f, s - bar, s + bar, v0, v1, back, front, paint, 'tb'); }
    m.box(f, s0, s1, v1 - 0.08, v1, back, front, paint, 'lrt');
    if (light_) m.box(f, s0, s1, light_ - 0.03, light_ + 0.03, back, front - 0.01, paint, 'lr');
    for (let i = 0; i < n; i++) {
      const a = mix(s0 + bar, s1 - bar, i / n), b = mix(s0 + bar, s1 - bar, (i + 1) / n), kick = v0 + 0.42;
      if (i !== at) { m.box(f, a, b, v0 - 0.3, kick, back, front - 0.015, { color: shade(color, 0.85), skin: paint.skin, ao: 0.8 }, 'lrb'); m.box(f, a, b, kick, kick + 0.05, back, front + 0.03, paint, 'lr'); }
      else {
        // Glazed door leaf, a little further back, with a long handle and a threshold.
        for (const [x, y] of [[a + bar, a + 0.12], [b - 0.12, b - bar]]) m.box(f, x, y, v0, light_ || v1, back, front - 0.03, paint, 'tb');
        m.box(f, a, b, v0, v0 + 0.16, back, front - 0.03, paint, 'lrb');
        m.box(f, b - 0.17, b - 0.145, v0 + 0.85, v0 + 1.45, front - 0.03, front + 0.03, { color: 0xb9b6ae, skin: Skin.Metal });
        m.box(f, a, b, g - 0.3, v0 + 0.01, back, d + 0.12, stone, 'lr');
      }
    }
    this.p.add(f, [[s0, v0], [s1, v0], [s1, v1], [s0, v1]], back + 0.02, [cs, (v0 + v1) / 2, hx, (v1 - v0) / 2], [2 * hx + 0.6, Math.max(2.9, v1 - v0 + 0.25), 6.5, (v1 - v0) / 2 + 0.05], o.seed, 1 + Number(hash(o.seed, 4) > 0.75), o.gap);
    // Fascia board with a small cornice; the trade is written on it.
    const top = Math.min(gh - 0.1, v1 + 0.58), board = metal ? 0x46484a : shade(color, 1.05);
    m.box(f, s0 - 0.06, s1 + 0.06, v1 + 0.05, top, d - 0.05, d + 0.075, { color: board, skin: metal ? Skin.Metal : Skin.Smooth });
    m.box(f, s0 - 0.12, s1 + 0.12, top, top + 0.06, d - 0.05, d + 0.15, { color: shade(board, 1.1), skin: Skin.Smooth });
    this.signs.push({ trade: '', room: this.p.handle(), f, s: cs, v: (v1 + 0.05 + top) / 2, d: d + 0.082, wide: 2 * hx, bracket: false, color: board });
  }

  private arch(face: Face, middle: number, room: number, g: number, gh: number, what: string, color: number, o: { stone: number; joinery: number; room: number; high: number; gap: number; seed: number }, holes: Hole[], wall: Paint) {
    const m = this.m, walk = what === 'passage', shop = what === 'arch';
    const hx = Math.min(room / 2 - 0.28, what === 'archdoor' ? 0.75 : 1.5), top = Math.min(gh - 0.42, g + (walk ? 3.1 : 3)), rise = Math.min(hx, 1) * (walk ? 0.95 : 0.8), spring = top - rise, v0 = g + 0.02;
    if (hx < 0.4 || spring - v0 < 0.8 || !this.fits(face, middle - hx, middle + hx, v0, top, 0.1)) return;
    // Walls are never quite straight: the arch gets a frame of its own that follows the wall from jamb to jamb.
    const [left, right] = [-1, 1].map(e => this.depth(face, middle + e * (hx + 0.1), v0 + 1)!), f = face.f.hinge(middle, 0, Math.max((left + right) / 2, this.depth(face, middle, v0 + 1)!), Math.atan2(right - left, 2 * hx + 0.2));
    const cs = 0, d = 0, s0 = -hx, s1 = hx, stone = { color: o.stone, skin: Skin.Stone }, deep = walk ? 5 : 0.34, back = d - deep, N = 14, wide = 0.26;
    holes.push({ s0: middle - hx, s1: middle + hx, v0, v1: top, arch: 1 });
    const arc = (i: number, more = 0): [number, number] => { const t = Math.PI * (1 - i / N); return [cs + Math.cos(t) * (hx + more), spring + Math.sin(t) * (rise + more)]; };
    // Fill the corners between the round opening and the square cut in the wall.
    for (let i = 0; i < N; i++) {
      const [a, b] = arc(i), [c, e] = arc(i + 1), corner: V3 = i < N / 2 ? [s0, top, d] : [s1, top, d];
      const p = [corner, [a, b, d], [c, e, d]].map(q => f.at(...q as V3)); m.face(p, [f.n[0], 0, f.n[1]], wall, [0.9, 0.9, 0.9], [2, 2, 2]);
    }
    // Inner side of the arch and its jambs; a passage gets dark towards its end.
    const far = walk ? 0.12 : 0.5, sides: [[number, number], [number, number], number, number][] = [[[s0, v0], [s0, spring], 1, 1], [[s1, spring], [s1, v0], 1, 1]];
    for (let i = 0; i < N; i++) sides.push([arc(i), arc(i + 1), 0.75, 0.75]);
    const steps = walk ? 5 : 1;
    for (const [p, q, k] of sides) for (let j = 0; j < steps; j++) {
      const d0 = mix(d + 0.03, back, j / steps), d1 = mix(d + 0.03, back, (j + 1) / steps), a0 = mix(0.9, far, Math.sqrt(j / steps)) * k, a1 = mix(0.9, far, Math.sqrt((j + 1) / steps)) * k;
      m.quad(f, [p[0], p[1], d0], [p[0], p[1], d1], [q[0], q[1], d1], [q[0], q[1], d0], { color: walk ? 0xcfc8b8 : o.stone, skin: walk ? Skin.Plaster : Skin.Stone }, [a0, a1, a1, a0]);
    }
    // Voussoirs, keystone and imposts stand a little proud of the wall.
    for (let i = 0; i < N; i++) {
      const key = i === N / 2 - 1 || i === N / 2, out = d + (key ? 0.075 : 0.045), more = key ? wide + 0.05 : wide, block = { color: shade(o.stone, 0.92 + 0.13 * hash(o.seed + Math.floor(key ? 90 : i / 1.0))), skin: Skin.Stone };
      const [a, b, c, e] = [arc(i), arc(i, more), arc(i + 1, more), arc(i + 1)];
      m.quad(f, [a[0], a[1], out], [e[0], e[1], out], [c[0], c[1], out], [b[0], b[1], out], block);
      m.quad(f, [b[0], b[1], out], [c[0], c[1], out], [c[0], c[1], d - 0.03], [b[0], b[1], d - 0.03], block, [1, 1, 0.8, 0.8]);
      m.quad(f, [a[0], a[1], d], [e[0], e[1], d], [e[0], e[1], out], [a[0], a[1], out], { ...block, ao: 0.7 });
    }
    for (const [x, y] of [[s0 - wide, s0], [s1, s1 + wide]]) {
      const low = Math.min(ground0(this.world, f, x), ground0(this.world, f, y)) - 0.3, blocks = 4;
      for (let i = 0; i < blocks; i++) m.box(f, x, y, mix(low, spring - 0.12, i / blocks) + (i ? 0.012 : 0), mix(low, spring - 0.12, (i + 1) / blocks), d - 0.03, d + 0.045, { color: shade(o.stone, 0.92 + 0.12 * hash(o.seed + x, i)), skin: Skin.Stone });
      m.box(f, x - 0.04, y + 0.04, spring - 0.12, spring + 0.03, d - 0.03, d + 0.085, stone);
    }
    if (walk) {
      m.quad(f, [s0, v0 - 0.2, back], [s1, v0 - 0.2, back], [s1, top, back], [s0, top, back], { color: 0x6b655a, skin: Skin.Plaster, ao: 0.08 });
      m.quad(f, [s0, v0 - 0.02, d], [s1, v0 - 0.02, d], [s1, v0 - 0.02, back], [s0, v0 - 0.02, back], { color: 0x8a8378, skin: Skin.Stone }, [0.8, 0.8, 0.12, 0.12]);
      return;
    }
    // Glazing: posts, a transom at the springing line and a fan of bars above it; the door has a panelled leaf below.
    const wood = { color: shop ? (o.joinery === 0xeceae2 ? 0x5f4635 : o.joinery) : color, skin: Skin.Paint, ao: 0.8 }, front = back + 0.08, k = 0.07;
    for (let i = 0; i < N; i++) {
      const a = arc(i), b = arc(i + 1), c = arc(i + 1, -k), e = arc(i, -k);
      m.quad(f, [e[0], e[1], front], [c[0], c[1], front], [b[0], b[1], front], [a[0], a[1], front], wood);
      m.quad(f, [e[0], e[1], back], [c[0], c[1], back], [c[0], c[1], front], [e[0], e[1], front], { ...wood, ao: 0.5 });
    }
    m.box(f, s0, s0 + k, v0, spring, back, front, wood, 'ltb'); m.box(f, s1 - k, s1, v0, spring, back, front, wood, 'rtb');
    m.box(f, s0, s1, spring - 0.05, spring + 0.05, back, front + 0.02, wood, 'lr');
    const bars = Math.max(2, Math.round(2 * hx / 0.34));
    for (let i = 1; i < bars; i++) { const x = mix(-1, 1, i / bars), h = Math.sqrt(1 - x * x) * rise; if (h > 0.2) m.box(f, cs + x * hx - 0.014, cs + x * hx + 0.014, spring + 0.04, spring + h - 0.03, back, front - 0.03, wood, 'tb'); }
    const outline: [number, number][] = [[s0, v0], [s1, v0], [s1, spring]];
    for (let i = N; i >= 0; i--) outline.push(arc(i));
    outline.push([s0, spring]);
    const box: [number, number, number, number] = [cs, (v0 + top) / 2, hx, (top - v0) / 2];
    this.p.add(f, outline, back + 0.02, box, [2 * hx + 0.8, top - v0 + 0.3, 5.5, (top - v0) / 2 + 0.05], o.seed, shop ? 1 : 0, o.gap);
    if (shop) {
      m.box(f, s0, s1, v0 - 0.3, v0 + 0.45, back - 0.02, d - 0.1, { color: shade(o.stone, 0.95), skin: Skin.Stone }, 'lrb');
      m.box(f, s0, s1, v0 + 0.45, v0 + 0.52, back - 0.02, d - 0.05, stone, 'lr');
      m.box(f, cs - 0.03, cs + 0.03, v0 + 0.5, spring, back, front, wood, 'tb');
    } else {
      m.box(f, s0 + k, s1 - k, v0, spring - 0.05, back, front - 0.02, { color, skin: Skin.Door, ao: 0.8 }, 'lrtb', true);
      m.box(f, cs + hx * 0.55, cs + hx * 0.55 + 0.03, v0 + 1, v0 + 1.16, front - 0.02, front + 0.035, { color: 0x8c7a4e, skin: Skin.Metal });
      m.box(f, s0 - 0.05, s1 + 0.05, g - 0.4, v0 + 0.08, back, d + 0.18, { color: shade(o.stone, 0.88), skin: Skin.Stone });
    }
    this.signs.push({ trade: '', room: shop ? this.p.handle() : undefined, f, s: cs, v: gh + 0.36, d: d + 0.05, wide: 2 * hx, bracket: true, color: 0x2e3230 });
  }

  /** A band of stone along the foot of the wall; it follows the slope of the street and stops at doors and shops. */
  private plinth(face: Face, part: Part, holes: Hole[], ground: (s: number) => number) {
    const { f } = face, m = this.m, stone = { color: shade(part.look[6] >= 0 ? part.look[6] : part.look[5], 0.86), skin: Skin.Stone };
    const cuts = tidy([part.a, part.b, ...holes.flatMap(h => [h.s0 - (h.arch ? 0.27 : 0.19), h.s1 + (h.arch ? 0.27 : 0.19)]), ...Array.from({ length: Math.ceil((part.b - part.a) / 1.2) }, (_, i) => part.a + i * 1.2)]);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i], c = (a + b) / 2;
      if (a < part.a - 0.01 || b > part.b + 0.01 || b - a < 0.03) continue;
      if (holes.some(h => c > h.s0 - 0.28 && c < h.s1 + 0.28 && h.v0 < ground(c) + 0.6)) continue;
      const d = this.depth(face, c, ground(c) + 0.3); if (d === null || this.look(f.at(c, ground(c) + 0.3, d + 0.05), f.n, 1, face.key) < 1) continue;
      const ta = ground(a) + 0.46, tb = ground(b) + 0.46, e = d + 0.045;
      m.quad(f, [a, ta - 1.2, e], [b, tb - 1.2, e], [b, tb, e], [a, ta, e], stone, [0.55, 0.55, 1, 1]);
      m.quad(f, [a, ta, e], [b, tb, e], [b, tb, d - 0.03], [a, ta, d - 0.03], stone);
      m.quad(f, [a, ta - 1.2, d], [a, ta - 1.2, e], [a, ta, e], [a, ta, d], stone); m.quad(f, [b, tb - 1.2, e], [b, tb - 1.2, d], [b, tb, d], [b, tb, e], stone);
    }
  }

  // --- roof edges -----------------------------------------------------------------------

  /** Open lower edges of the roofs: that is where gutters hang. */
  private findEaves() {
    const { roofPos: pos, roofId: id } = this.town, base = this.world.data.base;
    const edges = new Map<string, { a: number; b: number; c: number; count: number; id: number }>();
    const name = (i: number) => `${pos[i * 3]},${pos[i * 3 + 1]},${pos[i * 3 + 2]}`;
    for (let i = 0; i < id.length; i += 3) if (this.ids.has(id[i])) for (let k = 0; k < 3; k++) {
      const a = i + k, b = i + (k + 1) % 3, c = i + (k + 2) % 3, key = [name(a), name(b)].sort().join('|') + '|' + id[i], old = edges.get(key);
      if (old) old.count++; else edges.set(key, { a, b, c, count: 1, id: id[i] });
    }
    const at = (i: number) => new THREE.Vector3(pos[i * 3] * 0.05, base + pos[i * 3 + 1] * 0.05, pos[i * 3 + 2] * 0.05);
    for (const e of edges.values()) if (e.count === 1) {
      const a = at(e.a), b = at(e.b), c = at(e.c), along = b.clone().sub(a), length = Math.hypot(along.x, along.z);
      if (length < 0.4) continue;
      const out = new THREE.Vector3(along.z, 0, -along.x).divideScalar(length);
      const inward = c.clone().sub(a), t = (inward.x * along.x + inward.z * along.z) / length ** 2;
      const away = inward.x * out.x + inward.z * out.z; if (away > 0) out.negate();
      const run = Math.abs(away); if (run < 0.05) continue;
      this.eaves.push({ a, b, out, slope: (c.y - (a.y + along.y * t)) / run, id: e.id });
    }
  }

  /** Where the roof edge runs in front of a wall: distance from the wall and height in the frame of the front. */
  private eaveAt(f: Frame, s: number): { d: number; v: number } | null {
    let best: { d: number; v: number } | null = null;
    for (const { a, b, out, slope } of this.eaves) {
      if (out.x * f.n[0] + out.z * f.n[1] < 0.8 || slope < 0.05) continue;
      const loc = (p: THREE.Vector3) => { const x = p.x - f.o[0], z = p.z - f.o[2]; return [x * f.r[0] + z * f.r[1], p.y - f.o[1], x * f.n[0] + z * f.n[1]]; };
      const p = loc(a), q = loc(b), t = (s - p[0]) / (q[0] - p[0]);
      if (!(t >= -0.02 && t <= 1.02)) continue;
      const d = mix(p[2], q[2], t), v = mix(p[1], q[1], t);
      if (d > -0.1 && d < 3.6 && v > 4 && (!best || d > best.d)) best = { d, v };
    }
    return best;
  }

  /** Fascia boards, gutters and the rafter ends below the roof. */
  private edges(id: number) {
    const m = this.m, soffit = this.town.buildings[id][4]?.[7]?.soffit ?? 0xd8d0be;
    for (const { a, b, out, slope, id: owner } of this.eaves) {
      if (owner !== id) continue;
      const along = b.clone().sub(a), length = along.length(), level = Math.abs(along.y) / length < 0.12, dir = along.clone().divideScalar(length);
      const off = (t: number, o: number, y: number): V3 => { const p = a.clone().addScaledVector(dir, t).addScaledVector(out, o); return [p.x, p.y + y, p.z]; };
      if (slope < -0.05 && level) continue; // a ridge that is not joined, or the upper edge of a lean-to
      m.beam(off(0, -0.015, -0.085), off(length, -0.015, -0.085), 0.035, 0.2, [0, 1, 0], { color: shade(soffit, 0.8), skin: Skin.Paint, ao: 0.9 });
      if (!level || slope < 0.05) continue;
      m.pipe([off(-0.03, 0.075, -0.06), off(length + 0.03, 0.075, -0.06)], 0.075, { color: PIPE, skin: Skin.Metal }, 8);
      // Rafters run from the edge up to the wall.
      const count = Math.max(1, Math.round(length / 0.78)), rise = Math.min(slope, 1.6);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count * length, p = off(t, -0.08, -0.35), far = this.look(p, [-out.x, -out.z], 3.4, '');
        if (far >= 3.4 || far < 0.25) continue;
        m.beam(off(t, -0.06, 0.06 * rise - 0.09), off(t, -far - 0.12, (far + 0.12) * rise - 0.09), 0.1, 0.13, [0, 1, 0], { color: shade(soffit, 0.86), skin: Skin.Paint, ao: 0.62 });
      }
    }
  }

  /** From the gutter back to the wall in a swan neck and down to the pavement. */
  private downpipe(face: Face, ground: (s: number) => number) {
    const { f, w, H } = face, m = this.m, paint = { color: PIPE, skin: Skin.Metal };
    for (const s of [w - 0.1, 0.1]) {
      const e = this.eaveAt(f, s), d = this.depth(face, s, H * 0.5);
      if (!e || d === null || this.look(f.at(s, H * 0.5, d + 0.03), f.n, 1.2, face.key) < 1.2) continue;
      const r = 0.05, low = ground(s) + 0.02, near = d + r + 0.05, start = Math.max(near, e.d);
      const drop = Math.max(0.35, (start - near) * 0.75), path: V3[] = [[s, e.v - 0.08, start], [s, e.v - 0.28, start], [s, e.v - 0.4, start - 0.06], [s, e.v - 0.4 - drop, near + 0.06], [s, e.v - 0.55 - drop, near], [s, low + 0.12, near], [s, low, near + 0.06]];
      m.pipe(path.map(p => f.at(...p)), r, paint);
      for (let v = low + 0.6; v < e.v - drop - 0.8; v += 2.6) { m.box(f, s - 0.065, s + 0.065, v, v + 0.05, d, near + r + 0.012, paint); }
      return;
    }
  }

  // --- signs ----------------------------------------------------------------------------

  /** Signs on these fronts move onto the fascia or a wrought-iron arm; the rest stay with the street. */
  private lettering() {
    const all = this.town.signs, taken: Sign[] = [];
    this.town.signs = all.filter(([trade, x, , z, a]) => {
      let best: Sign | null = null, near = 5;
      for (const q of this.signs) {
        if (q.trade) continue;
        const p = q.f.at(q.s, 0, 0), facing = Math.sin(a) * q.f.n[0] + Math.cos(a) * q.f.n[1], dist = Math.hypot(p[0] - x, p[2] - z) + (q.door ? 1.5 : 0); // a house door only if no shop is as near
        if (facing > 0.7 && dist < near) { near = dist; best = q; }
      }
      if (best) { best.trade = trade; best.room?.(/^(Bar|Beiz|Café|Restaurant|Imbiss)$/.test(trade) ? 2 : 1); taken.push(best); return false; }
      return !this.onDetail(x, z, a);
    });
    if (!taken.length) return;
    const row = 128, wide = 1024, tall = THREE.MathUtils.ceilPowerOfTwo(row * taken.length), c = document.createElement('canvas'); c.width = wide * device.paint; c.height = tall * device.paint;
    const g = c.getContext('2d')!, pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [];
    g.scale(device.paint, device.paint); g.textAlign = 'center'; g.textBaseline = 'middle';
    const { m } = this, iron = { color: IRON, skin: Skin.Metal };
    taken.forEach((q, i) => {
      g.font = q.bracket ? '600 84px Georgia, serif' : '500 88px "Helvetica Neue", Helvetica, Arial, sans-serif';
      g.fillStyle = q.bracket ? '#e9c877' : '#f4efe2';
      g.fillText(q.bracket ? q.trade : q.trade.toUpperCase().split('').join('\u200a'), wide / 2, row * (i + 0.53), wide - 40);
      const h = q.bracket ? 0.2 : Math.min(0.3, (q.wide - 0.15) * row / Math.min(wide - 40, g.measureText(q.trade.toUpperCase().split('').join('\u200a')).width)), half = h * wide / row / 2;
      const put = (f: Frame, s: number, v: number, d: number) => {
        const first = pos.length / 3;
        for (const [x, y] of [[-half, -h / 2], [half, -h / 2], [half, h / 2], [-half, h / 2]]) { pos.push(...f.at(s + x, v + y, d)); nor.push(f.n[0], 0, f.n[1]); uv.push(0.5 + x / half / 2, 1 - (i + 0.5 - y / h) * row / tall); }
        index.push(first, first + 1, first + 2, first, first + 2, first + 3);
      };
      if (!q.bracket) { put(q.f, q.s, q.v, q.d + 0.004); return; }
      // A board on an iron arm, at right angles to the front.
      const { f } = q, v = Math.max(q.v, 3.5), arm = f.hinge(q.s, v, q.d - 0.05, Math.PI / 2), size = Math.min(1.25, g.measureText(q.trade).width / row * h + 0.3);
      m.box(arm, 0, size + 0.35, 0.44, 0.47, -0.012, 0.012, iron); m.beam(arm.at(0, 0.95, 0), arm.at(size + 0.1, 0.46, 0), 0.018, 0.018, [f.r[0], 0, f.r[1]], iron);
      for (const x of [0.2, size + 0.1]) m.box(arm, x - 0.008, x + 0.008, 0.36, 0.45, -0.008, 0.008, iron);
      const board = { color: q.color, skin: Skin.Smooth };
      m.box(arm, 0.12, size + 0.2, 0, 0.36, -0.018, 0.018, board);
      const other = f.hinge(q.s, v, q.d - 0.05, -Math.PI / 2);
      m.quad(other, [-size - 0.2, 0, 0.018], [-0.12, 0, 0.018], [-0.12, 0.36, 0.018], [-size - 0.2, 0.36, 0.018], board);
      put(arm, size / 2 + 0.16, 0.18, 0.022); put(other, -size / 2 - 0.16, 0.18, 0.022);
    });
    const texture = once(new THREE.CanvasTexture(c)); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(index);
    const letters = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    letters.receiveShadow = true;
    const arms = new THREE.Mesh(m.build(), solidMaterial()); arms.castShadow = arms.receiveShadow = true;
    this.group.add(letters, arms);
  }

  /** Signs without a fitting place on a detailed front are left out rather than hung across a window. */
  private onDetail(x: number, z: number, a: number): boolean {
    const p: V3 = [x + Math.sin(a) * 0.5, 0, z + Math.cos(a) * 0.5], reach = 2.6;
    for (const wall of this.walls.values()) if (this.ids.has(wall.id)) {
      p[1] = (wall.box.min.y + wall.box.max.y) / 2 - 1;
      const v = new THREE.Vector3(...p); if (!wall.box.clone().expandByScalar(reach).containsPoint(v)) continue;
      if (this.look(p, [-Math.sin(a), -Math.cos(a)], reach, '') < reach) return true;
    }
    return false;
  }
}

const ground0 = (world: World, f: Frame, s: number) => { const p = f.at(s, 0, 0.35); return world.terrain(p[0], p[2]) - f.o[1]; };

/** Heights of the floors; the same rules as the painted fronts in src/buildings.ts. */
function storeys(look: Look, H: number): { floors: number; gh: number; sh: number } {
  const floors = Math.min(look[0], Math.max(1, Math.floor(H / 2.2)));
  const gh = floors < 2 ? H : look[3] > 0 ? Math.min(3.9, H * 0.4) : (H - 0.5) / floors;
  return { floors, gh, sh: floors < 2 ? H : (H - 0.5 - gh) / (floors - 1) };
}

const tidy = (list: number[]) => list.sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > 1e-4);

/** Whether a polygon may lie between two places along the wall; a little generous, as the exact check follows. */
function reaches(p: Polygon, s0: number, s1: number): boolean {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < p.n; i++) { const s = p.at[i * 3]; if (s < low) low = s; if (s > high) high = s; }
  return high > s0 - 1e-6 && low < s1 + 1e-6;
}

/** Cuts a convex polygon along lines of constant s (axis 0) or v (axis 1), in rising order. It uses up the polygon and the two spare ones. */
function slice(rest: Polygon, axis: 0 | 1, lines: number[], [low, high]: Polygon[], each: (piece: Polygon) => void) {
  for (const c of lines) {
    let before = Infinity;
    for (let i = 0; i < rest.n; i++) before = Math.min(before, rest.at[i * 3 + axis]);
    if (before - c > 1e-6) continue; // the line lies wholly before what is left
    const from = rest.at, n = rest.n * 3; let l = 0, h = 0;
    for (let i = 0; i < n; i += 3) {
      const j = i + 3 === n ? 0 : i + 3, a = from[i + axis] - c, b = from[j + axis] - c;
      if (a <= 1e-6) { low.at[l++] = from[i]; low.at[l++] = from[i + 1]; low.at[l++] = from[i + 2]; }
      if (a >= -1e-6) { high.at[h++] = from[i]; high.at[h++] = from[i + 1]; high.at[h++] = from[i + 2]; }
      if ((a < -1e-6 && b > 1e-6) || (a > 1e-6 && b < -1e-6)) {
        const t = a / (a - b);
        for (let k = 0; k < 3; k++) low.at[l++] = high.at[h++] = k === axis ? c : mix(from[i + k], from[j + k], t);
      }
    }
    low.n = l / 3; high.n = h / 3;
    if (low.n > 2) each(low);
    [rest, high] = [high, rest];
    if (rest.n < 3) return;
  }
  if (rest.n > 2) each(rest);
}

let solid: THREE.Material | undefined, panes: THREE.Material | undefined;
/** One material each for all walls and all glass of the real fronts. */
export const solidMaterial = () => solid ??= makeSolid(), glassMaterial = () => panes ??= makeGlass();

function makeSolid(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, textures, { grainMap: { value: grain() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 tint, cell; attribute vec3 skin; varying vec4 vTint, vCell; varying vec3 vP, vN; flat varying float vSkin; varying vec2 vAbove;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint; vCell = cell; vSkin = skin.x; vAbove = skin.yz; vP = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vTint, vCell; varying vec3 vP, vN; flat varying float vSkin; varying vec2 vAbove; ${SURFACE} uniform sampler2D tileMap, asphaltMap;
        vec2 bend = vec2(0.); float rough = .9, metal = 0.;`)
      .replace('#include <color_fragment>', /* glsl */`
        int skin = int(vSkin + .5); if (skin > 15) { skin -= 16; snowFree = 1.; } // + 16: below a roof, no snow
        vec3 col = pow(vTint.rgb, vec3(2.2)), wn = normalize(vN) * (gl_FrontFacing ? 1. : -1.); vec2 m = onWall(vP, wn);
        float px = max(length(fwidth(m)), 1e-4), near = 1. - smoothstep(.004, .03, px);
        vec4 tex = texture2D(grainMap, m / 1.1);
        if (skin == ${Skin.Plaster}) { col = plaster(col, m, vAbove.x, vAbove.y, px); bend = (tex.rg - .5) * .35 * near + trowel(m) * 1.1; }
        else if (skin == ${Skin.Rubble} || skin == ${Skin.Patchy}) {
          // Field stones in pale mortar: Rubble shows them all over, Patchy only where the plaster has come off.
          vec2 at = m / vec2(.36, .27) + (texture2D(grainMap, m / 2.1).rg + texture2D(grainMap, m / 5.3).ba - 1.) * .5, id = floor(at), best = vec2(0.); float d1 = 9., r = 0., tone = 0.;
          for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) {
            vec2 c = id + vec2(i, j), h = fract(sin(vec2(dot(mod(c, 97.), vec2(12.7, 31.1)), dot(mod(c, 89.), vec2(26.9, 18.3)))) * 4375.5), k = c + .22 + .56 * h - at; float wide = .3 + .3 * fract(h.x * 7.3 + h.y * 3.1), d = length(k * vec2(.9 + .3 * h.y, 1.)) / wide;
            if (d < d1) { d1 = d; best = k; r = wide; tone = fract(h.x * 5.7 + h.y * 9.1); }
          }
          vec4 soft = texture2D(grainMap, m / 7.3 + .15); float bare = skin == ${Skin.Rubble} ? 1. : smoothstep(.5, .62, soft.b), clear = 1. - smoothstep(.05, .3, px);
          float stone = (1. - smoothstep(.72 - px, 1. + px, d1)) * bare, rim = smoothstep(.75, 1., d1) * (1. - smoothstep(1., 1.35, d1)) * bare;
          vec3 base = plaster(col, m, vAbove.x, vAbove.y, px), warm = mix(base, base * vec3(1.1, 1.05, .97), bare), rock = warm * mix(vec3(.4, .4, .41), vec3(.92, .85, .77), tone);
          col = mix(warm, rock, stone * mix(.45, .85, clear)); col *= 1. - .3 * rim * clear;
          bend = (tex.rg - .5) * .5 * near + trowel(m) * 1.4 - best / r * stone * smoothstep(.2, .9, d1) * .6 * clear; rough = .92;
        }
        else if (skin == ${Skin.Stone}) {
          vec4 soft = texture2D(grainMap, m / 4.1 + .2);
          col *= .82 + .22 * soft.b + .16 * tex.a; col = mix(col, col * vec3(1.05, .98, .88), soft.b); bend = (texture2D(grainMap, m / .55).rg - .5) * .8 * near; rough = .85;
          col = mix(col, col * vec3(.6, .57, .52), (1. - smoothstep(0., .5, vAbove.x)) * .4);
        } else if (skin == ${Skin.Brick}) {
          // Long clinker bricks in running bond with raked, dark joints; from afar their mean.
          vec2 b = m / vec2(.29, .096); b.x += .5 * mod(floor(b.y), 2.); vec2 id = floor(b), f = fract(b), e = min(f, 1. - f) * vec2(.29, .096); vec2 w = max(fwidth(m), vec2(1e-4)), clear = 1. - smoothstep(vec2(.05, .025), vec2(.13, .07), w);
          float tone = fract(sin(dot(mod(id, 91.), vec2(12.7, 31.1))) * 4375.5), jy = clear.y * (1. - smoothstep(.006 - w.y * .5, .0095 + w.y * .5, e.y)), jx = clear.x * clear.y * (1. - smoothstep(.006 - w.x * .5, .0095 + w.x * .5, e.x));
          col *= (.9 + .16 * tex.b) * (.95 + .1 * texture2D(grainMap, m / 6.1).b) * (1. + (tone - .5) * .16 * clear.y); col *= mix(.89, 1., clear.y) * (1. - .6 * max(jx, jy)); bend = (tex.rg - .5) * .25 * near; rough = .82;
        } else if (skin == ${Skin.Boards}) {
          // Weathered upright boards of changing tone with thin dark seams, long fibres and a few knots; from afar their mean.
          float at = m.x / .118, id = floor(at), e = abs(fract(at) - .5), tone = fract(sin(mod(id, 97.) * 12.7) * 4375.5), clear = 1. - smoothstep(.02, .09, px), w = px / .118; vec4 fibre = texture2D(grainMap, vec2(m.x / .16 + id * .37, m.y / 3.1 + tone)), knot = texture2D(grainMap, vec2(m.x / .3 + id * .61, m.y / .55 + tone * 7.));
          col *= 1. + (tone - .5) * .16 * clear + (fibre.b - .5) * .24 * clear + (texture2D(grainMap, m / 5.3).b - .5) * .18; col = mix(col, col * vec3(1.03, .99, .95), step(.7, fract(tone * 7.3)) * clear);
          col *= 1. - .3 * clear * smoothstep(.5 - .035 - w, .5 - .01, e) - .22 * near * smoothstep(.8, .88, knot.b); bend = vec2(fibre.r - .5, 0.) * .3 * near; rough = .85;
        } else if (skin == ${Skin.Slats}) {
          // Painted slats that lap like tiles, every 0.2 m a dark line below the edge of the next one; from afar their mean.
          float at = m.y / .2, t = fract(at), w = max(fwidth(m.y), 1e-4) / .2, clear = 1. - smoothstep(.12, .6, w), tone = fract(sin(mod(floor(at), 97.) * 12.7) * 4375.5);
          col *= (.95 + .1 * texture2D(grainMap, vec2(m.x / 3.1, m.y / 1.3)).b) * (1. + (tone - .5) * .05 * clear); col *= mix(.93, 1.02 - .62 * smoothstep(.9 - w, .93, t) * (1. - smoothstep(.985, 1. + w, t)) - .08 * t, clear); bend = vec2(0., -.12) * near; rough = .6;
        } else if (skin == ${Skin.Sedum}) {
          // Low plants on a flat roof: brownish green with fresher patches and bare spots.
          float a = texture2D(grainMap, m / 31.).b, b = texture2D(grainMap, mat2(.8, .6, -.6, .8) * m / 13.7 + .3).b, c = texture2D(grainMap, m / 1.7 + .6).b, clear = 1. - smoothstep(.05, .5, px); col *= .78 + .3 * a + .5 * (c - .5) * clear + .11;
          col = mix(col, vec3(.10, .16, .028), smoothstep(.56, .72, a * .5 + b * .5) * .75); col = mix(col, vec3(.17, .13, .095), smoothstep(.62, .78, b) * .45); bend = (tex.rg - .5) * 1.1 * near; rough = .95;
        } else if (skin == ${Skin.Paint} || skin == ${Skin.Smooth}) { col *= .94 + .12 * tex.b; rough = skin == ${Skin.Paint} ? .55 : .4; }
        else if (skin == ${Skin.Metal}) { col *= .85 + .3 * texture2D(grainMap, m / 2.3).b; rough = .42; metal = .55; }
        else if (skin == ${Skin.Shutter} && vCell.z > .001 && vCell.w > .1) {
          // Louvres: tilted slats inside a frame with a rail in the middle.
          vec2 q = vCell.xy, size = vCell.zw; float edge = min(min(q.x, size.x - q.x), min(q.y, size.y - q.y)), rail = abs(q.y - size.y * .47);
          float inner = smoothstep(.05 - px, .05 + px, edge) * smoothstep(.03 - px, .03 + px, rail), pitch = .046, t = fract(q.y / pitch), soft = 1. - smoothstep(.25, .8, px / pitch);
          col *= mix(1., mix(.72, mix(.30, 1.08, smoothstep(0., .4, t)), soft), inner);
          bend.y += -.5 * inner * soft; bend += vec2(0., 0.);
          float lip = (1. - smoothstep(0., .012 + px, abs(edge - .05))) * near; col *= 1. - .35 * lip;
          col *= .92 + .16 * tex.b; rough = .6;
        } else if (skin == ${Skin.Door}) {
          vec2 size = vCell.zw, cells = vec2(max(1., floor(size.x / .5 + .3)), 3.), q = fract(vCell.xy / size * cells), k = size / cells, r = min(q, 1. - q) * k;
          float edge = min(r.x, r.y), panel = smoothstep(.07 - px, .07 + px, edge), bevel = panel * (1. - smoothstep(.085, .1 + px, edge));
          vec2 side = r.x < r.y ? vec2(sign(.5 - q.x), 0.) : vec2(0., sign(.5 - q.y)); bend = -side * bevel * .8 * near;
          float seam = 1. - smoothstep(.003, .006 + px, abs(vCell.x - size.x * .5)); if (size.x > .9) col *= 1. - .6 * seam;
          col *= .86 + .3 * texture2D(grainMap, vec2(vP.y / 2.7, m.x / .23)).b; col *= 1. - .25 * bevel; rough = .5;
        }
        if (skin == ${Skin.Roof}) { // tiles as in src/buildings.ts, along the eaves and up the slope
          float steep = max(length(wn.xz), .05); vec3 T = vec3(wn.z, 0., -wn.x) / steep; vec2 at = vec2(dot(vP, T), vP.y / steep);
          vec3 k = texture2D(tileMap, at / 2.9).rgb; float wide = texture2D(asphaltMap, at / 11.).b * texture2D(tileMap, at / 17.3).b * 4.;
          col *= mix(1., k.b * 2., .85) * mix(1., clamp(wide, .5, 1.5), .3); wn = normalize(wn + ((k.r - .5) * T + (k.g - .5) * cross(wn, T)) * 1.7); rough = .8;
        }
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(roughen(wn, bend), 0.)).xyz);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vTint.a; reflectedLight.indirectSpecular *= vTint.a * vTint.a;`);
  };
  return m;
}

function makeGlass(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.12 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, light);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at, room, misc; varying vec4 vAt; flat varying vec4 vRoom, vMisc; varying vec3 vP, vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = at; vRoom = room; vMisc = misc; vP = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vAt; flat varying vec4 vRoom, vMisc; varying vec3 vP, vN; ${SKY} ${GLASS} Pane glass;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec3 wn = normalize(vN), eye = vP - cameraPosition;
        glass = pane(vec3(dot(eye, vec3(wn.z, 0., -wn.x)), eye.y, -dot(eye, wn)), vAt.xy, vAt.zw, vRoom, vMisc.x, vMisc.y, vP, wn, vMisc.z, vMisc.w);
        diffuseColor.rgb = glass.veil * glass.cover * .8;`)
      .replace('#include <opaque_fragment>', `outgoingLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + glass.inside) * (1. - glass.fresnel) + glass.mirror * glass.fresnel + min(reflectedLight.directSpecular, vec3(1.5));
        #include <opaque_fragment>`);
  };
  return m;
}
