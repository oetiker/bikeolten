import { slabCeiling, slabFloor, slabWall } from './laendiweg-slab';
import * as THREE from 'three';
import type { Bike } from './bike';
import { light } from './glass';
import { BANK_RINGS, linkCave, linkCeiling, linkFloor, linkKeep, linkRoof, linkWall } from './hammer';
import { Strips } from './kit';
import { mouths } from './mouths';
import { portalCeiling } from './portals';
import { archCeiling } from './woodbridge';
import { foldedMouth, underpass } from './portals-west';
import { grain } from './surface';
import { textures } from './textures';
import type { World } from './world';

/** A height grid that replaces the terrain inside `ring`; node (i, j) lies at o + step * (i along (dx, dz), j to the right of it). `top`: kinds as in src/ground.ts. */
export interface Patch { ring: number[]; o: [number, number, number, number]; step: number; nu: number; nv: number; h: number[]; top: [kind: number, triangles: number[]][] }
/**
 * A road tunnel: `p` [x, y, z, ...] on the carriageway from face to face, `s` its running length, `w` and `kerb` the distances of walls and
 * kerbs per point, left and right of the direction of p. `h` is the clear height at the walls, `crown` that of the vault between the
 * lengths `vault`; `under` the lower side of the slab where the box stands free. Walls: front on p, body to the right for side 1; `q`: outer edge
 * of the coping of a wall that leans back. `level`: height above sea where a level vault begins, whatever the road does; h is the clear height at its first end.
 */
export interface Tunnel {
  n: string; k: string; l: number; c: number; p: number[]; s: number[]; w: [number[], number[]]; kerb: [number[], number[]]; up: number;
  h: number; vault: [number, number] | null; crown: number; under: number | null;
  pads: Patch[]; hole: number[][]; roof: Patch | null; walls: { k: string; p: number[]; lo: number[]; hi: number[]; t: number; side: number; q?: number[] }[];
  level?: number;
  /** Only for the link below the station Hammer: from where to where it has a roof. Floor, walls and look of it are in src/hammer.ts. */
  open?: [number, number];
}

/** Lamps: rows across, spacing in metres; every second one is left out more than 40 m inside. */
const LAMPS = { primary: { rows: [-2.2, 2.2], gap: 5, thin: true }, other: { rows: [-4, 4], gap: 6.5, thin: false } };
const lampsOf = (t: Tunnel) => t.k === 'primary' ? LAMPS.primary : LAMPS.other;
const CELL = 8, LAMP = new THREE.Color(1, 0.93, 0.8), POWER = 4.6;

function within(p: number[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  return hit;
}

export type Point = [x: number, z: number];
const area = (p: Point[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
/** Cuts a convex shape along nx * x + nz * z = d; first what lies below d, then what lies above. */
export function cut(p: Point[], nx: number, nz: number, d: number): [Point[], Point[]] {
  const lo: Point[] = [], hi: Point[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], da = a[0] * nx + a[1] * nz - d, db = b[0] * nx + b[1] * nz - d;
    if (da <= 1e-6) lo.push(a); if (da >= -1e-6) hi.push(a);
    if (da < -1e-6 && db > 1e-6 || da > 1e-6 && db < -1e-6) { const k = da / (da - db), q: Point = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; lo.push(q); hi.push(q); }
  });
  const real = (q: Point[]) => q.length > 2 && Math.abs(area(q)) > 1e-5 ? q : [];
  return [real(lo), real(hi)];
}

interface Spot { t: Tunnel; s: number; v: number; y: number; left: number; right: number; kl: number; kr: number }

/** Where the tunnels are: floor, walls and ceiling, and the ground around their portals. Everything starts with one look into a coarse grid. */
export class Bores {
  private zone: Uint8Array; private wide: number; private spot = {} as Spot;
  /** How far in the box stands free. */
  private free = 0;
  /** Whether the link below the station Hammer is there. */
  readonly link: boolean;
  private holes: { parts: Point[][]; ring: number[]; box: number[] }[] = [];

  constructor(readonly all: Tunnel[], private x0: number, private z0: number, private land: (x: number, z: number) => number) {
    // The grid covers only the tunnels; its cells lie as those of the whole world would.
    const box = [Infinity, Infinity, -Infinity, -Infinity], add = (x: number, z: number, r: number) => { box[0] = Math.min(box[0], x - r); box[1] = Math.min(box[1], z - r); box[2] = Math.max(box[2], x + r); box[3] = Math.max(box[3], z + r); };
    for (const t of all) { for (let i = 0; i < t.p.length; i += 3) add(t.p[i], t.p[i + 2], Math.max(t.w[0][i / 3], t.w[1][i / 3]) + 3); for (const g of [...t.pads, ...(t.roof ? [t.roof] : [])]) { const [a, b, c, d] = bounds(g.ring); add(a, b, 1); add(c, d, 1); } }
    if (!all.length) box.fill(0);
    x0 = this.x0 = x0 + Math.floor((box[0] - x0) / CELL) * CELL; z0 = this.z0 = z0 + Math.floor((box[1] - z0) / CELL) * CELL;
    this.wide = Math.floor((box[2] - x0) / CELL) + 1; this.zone = new Uint8Array(this.wide * (Math.floor((box[3] - z0) / CELL) + 1)); this.link = all.some(t => t.open);
    all.forEach((t, k) => {
      if (t.roof) for (let i = 0; i < t.s.length; i++) if (within(t.roof.ring, t.p[i * 3], t.p[i * 3 + 2])) this.free = t.s[i];
      const mark = (x: number, z: number, r: number) => { for (let i = Math.floor((x - r - x0) / CELL); i <= (x + r - x0) / CELL; i++) for (let j = Math.floor((z - r - z0) / CELL); j <= (z + r - z0) / CELL; j++) this.zone[j * this.wide + i] = k + 1; };
      for (let i = 0; i < t.p.length; i += 3) mark(t.p[i], t.p[i + 2], Math.max(t.w[0][i / 3], t.w[1][i / 3]) + 3);
      for (const g of [...t.pads, ...(t.roof ? [t.roof] : [])]) { const [a, b, c, d] = bounds(g.ring); for (let x = a; x < c + CELL; x += CELL) for (let z = b; z < d + CELL; z += CELL) mark(Math.min(x, c), Math.min(z, d), 0.1); }
      for (const ring of [...t.pads.map(g => g.ring), ...t.hole, ...(t.open ? BANK_RINGS : [])]) {
        const v = Array.from({ length: ring.length / 2 }, (_, i) => new THREE.Vector2(ring[i * 2], ring[i * 2 + 1]));
        if (v[0].distanceTo(v[v.length - 1]) < 1e-6) v.pop();
        const parts = THREE.ShapeUtils.triangulateShape(v, []).map(f => { const q = f.map(i => [v[i].x, v[i].y] as Point); return area(q) < 0 ? q.reverse() : q; }).filter(q => area(q) > 1e-6);
        this.holes.push({ parts, ring, box: bounds(ring) });
      }
    });
  }

  /** The tunnel near a point; nearly everywhere there is none, and one look into the grid must do. */
  near(x: number, z: number): Tunnel | undefined { const i = Math.floor((x - this.x0) / CELL); if (i < 0 || i >= this.wide) return undefined; const k = this.zone[Math.floor((z - this.z0) / CELL) * this.wide + i]; return k ? this.all[k - 1] : undefined; }

  /** Place along and across the tunnel nearby, also beside it and in front of it; the result is reused by the next call. */
  find(x: number, z: number): Spot | null {
    const t = this.near(x, z); if (!t) return null;
    const { p, s } = t, n = s.length; let best = Infinity, at = 0, raw = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = i * 3, dx = p[a + 3] - p[a], dz = p[a + 5] - p[a + 2], k = ((x - p[a]) * dx + (z - p[a + 2]) * dz) / (dx * dx + dz * dz), c = k < 0 ? 0 : k > 1 ? 1 : k;
      const d = (x - p[a] - dx * c) ** 2 + (z - p[a + 2] - dz * c) ** 2; if (d < best) { best = d; at = i; raw = k; }
    }
    const a = at * 3, dx = p[a + 3] - p[a], dz = p[a + 5] - p[a + 2], k = Math.max(0, Math.min(1, raw)), o = this.spot, mix = (q: number[]) => q[at] + (q[at + 1] - q[at]) * k;
    o.t = t; o.s = s[at] + (s[at + 1] - s[at]) * ((at === 0 && raw < 0) || (at === n - 2 && raw > 1) ? raw : k);
    o.v = ((x - p[a]) * -dz + (z - p[a + 2]) * dx) / Math.hypot(dx, dz); o.y = p[a + 1] + (p[a + 4] - p[a + 1]) * k;
    o.left = mix(t.w[0]); o.right = mix(t.w[1]); o.kl = mix(t.kerb[0]); o.kr = mix(t.kerb[1]);
    return o;
  }

  /** The tube around a point at height y, up to `more` metres behind its walls and in front of its mouths. */
  private inside(x: number, z: number, y: number, side: number, ends: number): Spot | null {
    if (!this.near(x, z)) return null;
    const q = this.find(x, z)!, { t, s, v } = q; if (t.open) return null;
    return s >= -ends && s <= t.s[t.s.length - 1] + ends && v >= -q.left - side && v <= q.right + side && y > q.y - 1.2 && y < q.y + clear(t, s, v, q.left, q.right, q.y) + 0.2 ? q : null;
  }

  /** Floor under something at height y, or null outside. The kerb is a short ramp for wheels. */
  floor(x: number, z: number, y: number): number | null {
    if (this.link) { const h = linkFloor(x, z, y); if (h !== null) return h; }
    const path = slabFloor(x, z, y, (a, b) => this.ground(a, b)); if (path !== null) return path;
    const q = this.inside(x, z, y, 1.2, 0.3); if (!q) return null;
    // Between the end of the tube and the ground in front a few centimetres may belong to neither.
    if ((q.s < 0 || q.s > q.t.s[q.t.s.length - 1]) && this.ground(x, z) !== null) return null;
    return q.y + rise(q.t, q.s) * Math.max(q.right > q.kr + 0.05 ? Math.min(1, Math.max(0, (q.v - q.kr) / 0.14 + 0.5)) : 0, q.left > q.kl + 0.05 ? Math.min(1, Math.max(0, (-q.v - q.kl) / 0.14 + 0.5)) : 0);
  }

  /** Whether a wall is there, or null where the tunnel has no say; what stands above a tunnel does not count inside. */
  wall(x: number, z: number, y: number): boolean | null {
    if (this.link) { const w = linkWall(x, z, y); if (w !== null) return w; }
    const path = slabWall(x, z, y); if (path !== null) return path;
    const t = this.near(x, z); if (!t) return null;
    if (t.roof && t.under !== null && y < Infinity) {
      // Below the free box one gets through where there is headroom, on top of it up to the railings.
      const { s, v, y: road, left, right } = this.find(x, z)!;
      if (y < t.under) { if (s > -1 && s < this.free && v > -left - 3.2 && v < right + 3.2) return this.land(x, z) <= t.under - 1.8 ? false : v > -left - 2 && v < right + 2 ? true : null; }
      else if (y > road + t.h && within(t.roof.ring, x, z)) return s < 1.2 || v < -left - 0.6 || v > right + 0.6;
    }
    if (this.inside(x, z, y, 0, 1)) return false;
    return this.inside(x, z, y, 1.2, 0) ? true : null;
  }

  /** The lowest ceiling above a point at height y. */
  ceiling(x: number, z: number, y: number): number {
    const under = Math.min(portalCeiling(x, z, y), archCeiling(x, z, y)); if (under < Infinity) return under;
    const slab = slabCeiling(x, z, y, this.land); if (slab !== null) return slab;
    if (this.link) { const h = linkCeiling(x, z, y); if (h !== null) return h; }
    if (!this.near(x, z)) return Infinity;
    const q = this.inside(x, z, y, 1.2, 0); if (q) return q.y + clear(q.t, q.s, Math.max(-q.left, Math.min(q.right, q.v)), q.left, q.right, q.y);
    const { t } = this.find(x, z)!; return t.under !== null && y < t.under && t.roof && within(t.roof.ring, x, z) ? t.under : Infinity;
  }

  /** The parts of an outline [x, z, ...] that do not lie within a tunnel. */
  beside(l: number[]): number[][] {
    const out: number[][] = [], free = (x: number, z: number) => { if (!this.near(x, z)) return true; const q = this.find(x, z)!; return q.s < -0.01 || q.s > q.t.s[q.t.s.length - 1] + 0.01 || q.v < -q.left - 3 || q.v > q.right + 3; };
    let run: number[] = [];
    for (let i = 0; i + 3 < l.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]) / 0.1)); let was = free(l[i], l[i + 1]);
      if (was) run.length || run.push(l[i], l[i + 1]);
      for (let k = 1; k <= n; k++) { const x = l[i] + (l[i + 2] - l[i]) * k / n, z = l[i + 1] + (l[i + 3] - l[i + 1]) * k / n, now = free(x, z); if (now !== was || (now && k === n)) run.push(x, z); if (was && !now) { out.push(run); run = []; } was = now; }
    }
    if (run.length > 2) out.push(run);
    return out;
  }

  /** House walls reach some metres into the ground; above a tunnel they must end over its ceiling. `pos` holds whole steps of `unit` metres. */
  lift(pos: ArrayLike<number> & { [i: number]: number }, unit: number, base: number, terrain: (x: number, z: number) => number) {
    for (const t of this.all) {
      const reach = 24, b = bounds(t.p.filter((_, i) => i % 3 !== 1));
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i] * unit, z = pos[i + 2] * unit; if (x < b[0] - reach || z < b[1] - reach || x > b[2] + reach || z > b[3] + reach) continue;
        if (t.open) { const low = linkRoof(x, z); if (pos[i + 1] * unit + base < low) pos[i + 1] = Math.ceil((low - base) / unit); continue; }
        let best = reach * reach, y = -Infinity; for (let k = 0; k < t.p.length; k += 3) { const d = (t.p[k] - x) ** 2 + (t.p[k + 2] - z) ** 2; if (d < best) { best = d; const s = t.s[k / 3]; y = t.p[k + 1] + (t.vault && s > t.vault[0] - 3 && s < t.vault[1] + 3 ? t.crown : t.h); } }
        const low = y + 0.15; if (pos[i + 1] * unit + base < low && low < terrain(x, z) + 0.1) pos[i + 1] = Math.ceil((low - base) / unit);
      }
    }
  }

  /** Moves a camera away from the walls of the tube it is in. */
  keep(at: THREE.Vector3, room: number) {
    if (this.link) linkKeep(at, room);
    const q = this.inside(at.x, at.z, at.y - 1, 1.2, 0); if (!q) return;
    const v = Math.max(-q.left + room, Math.min(q.right - room, q.v)), d = v - q.v;
    at.y = Math.min(at.y, q.y + clear(q.t, q.s, v, q.left, q.right, q.y) - room);
    if (d) { const e = 0.05, s = q.v, dx = (this.find(at.x + e, at.z)!.v - s) / e, dz = (this.find(at.x, at.z + e)!.v - s) / e; at.x += dx * d; at.z += dz * d; }
  }

  /** Terrain in front of a portal, or null. */
  ground(x: number, z: number): number | null {
    if (!this.near(x, z)) return null;
    for (const t of this.all) for (const g of t.pads) if (within(g.ring, x, z)) return height(g, x, z); // where the pads of two tunnels meet, a cell knows only one of them
    return null;
  }
  roof(x: number, z: number): number | null { const g = this.near(x, z)?.roof; return g && within(g.ring, x, z) ? height(g, x, z) : null; }

  /** How dark it is there compared with outside (0..1), and how strong the light of the lamps is; for things that move through. */
  cave(x: number, z: number, y: number): [dark: number, lamp: number] {
    if (this.link) { const c = linkCave(x, z, y); if (c) return c; }
    const q = this.inside(x, z, y, 0.5, 3); if (!q) return NONE;
    const { t, s, v } = q, deep = Math.min(s, t.s[t.s.length - 1] - s);
    return [1 - (deep < 0 ? THREE.MathUtils.lerp(1, 0.55, 1 + deep / 3) : 0.55 * Math.exp(-deep / 7)), (deep < 0 ? 1 + deep / 3 : 1) * (0.07 + lampsAt(t, s, v, 1))];
  }

  /** Whether a rectangle of ground may have to be trimmed. */
  touches(x0: number, z0: number, x1: number, z1: number): boolean {
    if (this.holes.some(({ box: b }) => b[0] <= x1 && b[2] >= x0 && b[1] <= z1 && b[3] >= z0)) return true;
    for (let x = x0; x < x1 + CELL; x += CELL) for (let z = z0; z < z1 + CELL; z += CELL) if (this.near(Math.min(x, x1), Math.min(z, z1))) return true;
    return false;
  }

  /** What is left of a ground triangle beside pads and holes: null for all of it, else convex pieces. */
  trim(tri: Point[]): Point[][] | null {
    const [a, b, c, d] = bounds(tri.flat()); let pieces: Point[][] = [tri], touched = false;
    // The pulled down edges of the chunks would hang into a tube from above.
    if (this.all.length && Math.abs(area(tri)) < 1e-6 && tri.some(([x, z]) => { if (!this.near(x, z)) return false; const q = this.find(x, z)!; return q.s > -2 && q.s < q.t.s[q.t.s.length - 1] + 2 && q.v > -q.left - 2 && q.v < q.right + 2; })) return [];
    for (const h of this.holes) {
      if (a > h.box[2] || c < h.box[0] || b > h.box[3] || d < h.box[1]) continue;
      if (Math.abs(area(tri)) < 1e-6) { if (tri.some(q => within(h.ring, q[0], q[1]))) return []; continue; } // the pulled down edge of a chunk
      for (const part of h.parts) pieces = pieces.flatMap(piece => {
        const out: Point[][] = []; let rest = piece;
        for (let i = 0; i < 3 && rest.length; i++) { const p = part[i], q = part[(i + 1) % 3], nx = q[1] - p[1], nz = p[0] - q[0], l = Math.hypot(nx, nz), [lo, hi] = cut(rest, nx / l, nz / l, (p[0] * nx + p[1] * nz) / l); if (hi.length) out.push(hi); rest = lo; }
        if (!rest.length) return [piece];
        touched = true; return out;
      });
    }
    return touched ? pieces : null;
  }
}

const NONE: [number, number] = [0, 0];
/** Height of the kerb: it sinks to the street within the last two metres. */
const rise = (t: Tunnel, s: number) => t.up * Math.max(0, Math.min(1, s / 2, (t.s[t.s.length - 1] - s) / 2));
const bounds = (r: number[]) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); } return b; };

/** Clear height at the walls above a road at height `road`. */
const low = (t: Tunnel, road: number) => t.level === undefined ? t.h : t.level - road;
/** Clear height at length s, v metres to the right of the line. */
function clear(t: Tunnel, s: number, v: number, left: number, right: number, road: number): number {
  const h = low(t, road); if (!t.vault || s < t.vault[0] || s > t.vault[1]) return h;
  const u = Math.min(1, Math.abs(2 * v - right + left) / (left + right)); return h + (t.crown - t.h) * Math.sqrt(1 - u * u);
}
/** Height of the lamps above the road. */
const hang = (t: Tunnel, s: number) => t.level !== undefined ? 3.1 : (t.vault && s > t.vault[0] && s < t.vault[1] ? t.h + (t.crown - t.h) * 0.8 : t.h) - 0.12;
const burns = (t: Tunnel, i: number) => { const { gap, thin } = lampsOf(t), s = (i + 0.5) * gap, len = t.s[t.s.length - 1]; return s > 1 && s < len - 1 && (!thin || !(i & 1) || Math.min(s, len - s) < 40); };
/** The same sum as in the shader, for a surface that faces up. */
function lampsAt(t: Tunnel, s: number, v: number, y: number): number {
  const { rows, gap } = lampsOf(t), i0 = Math.floor(s / gap); let e = 0;
  for (let i = i0 - 1; i <= i0 + 1; i++) if (burns(t, i)) for (const r of rows) { const S = (i + 0.5) * gap, h = hang(t, S) - y, d2 = (S - s) ** 2 + (r - v) ** 2 + h * h; e += h * h / (d2 * d2); }
  return e * POWER;
}

/** Height on the grid, folded along the same diagonal as the drawn terrain, so that both meet without a gap. */
export function height(g: Patch, x: number, z: number): number {
  const rx = x - g.o[0], rz = z - g.o[1], u = (rx * g.o[2] + rz * g.o[3]) / g.step, v = (rz * g.o[2] - rx * g.o[3]) / g.step;
  const i = Math.max(0, Math.min(g.nu - 2, Math.floor(u))), j = Math.max(0, Math.min(g.nv - 2, Math.floor(v))), f = u - i, k = v - j, at = (a: number, b: number) => g.h[(j + b) * g.nu + i + a];
  return f + k < 1 ? at(0, 0) + (at(1, 0) - at(0, 0)) * f + (at(0, 1) - at(0, 0)) * k : at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - f) + (at(1, 0) - at(1, 1)) * (1 - k);
}

/** The surfaces of a patch, split along the folds of its grid: calls back with the kind and [x, y, z] of three corners. */
export function patchFaces(g: Patch, face: (kind: number, corners: number[][]) => void) {
  const [ox, oz, dx, dz] = g.o, st = g.step;
  for (const [kind, t] of g.top) for (let i = 0; i < t.length; i += 6) {
    let parts: Point[][] = [[[t[i], t[i + 1]], [t[i + 2], t[i + 3]], [t[i + 4], t[i + 5]]]];
    for (const [nx, nz] of [[dx, dz], [-dz, dx], [dx - dz, dz + dx]]) {
      const o = ox * nx + oz * nz, on = parts[0] ? parts.flat().map(q => (q[0] * nx + q[1] * nz - o) / st) : [];
      for (let k = Math.ceil(Math.min(...on) + 1e-4); k < Math.max(...on) - 1e-4; k++) parts = parts.flatMap(q => cut(q, nx, nz, o + k * st).filter(r => r.length));
    }
    for (const q of parts) { const up = area(q) < 0 ? q : [...q].reverse(), c = up.map(([x, z]) => { // on a fold both sides give the same height
      return [x, height(g, x, z), z]; }); for (let k = 1; k + 1 < c.length; k++) face(kind, [c[0], c[k], c[k + 1]]); }
  }
}

/**
 * For materials of things that move through: `vCave` holds how dark it is and the light of the lamps. Daylight, sun and reflections fade,
 * lamps of the thing itself stay.
 */
export const CAVE = 'outgoingLight = mix(outgoingLight, totalEmissiveRadiance, vCave.x) + diffuseColor.rgb * vec3(1., .93, .8) * vCave.y * (.62 + .38 * dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)));\n';

const enum Part { Road, Walk, Kerb, Wall, Ceiling, Lamp, Sign }

export class Tunnels {
  readonly group = new THREE.Group();
  private tubes: { t: Tunnel; mesh: THREE.Mesh; mist: { value: number }; sun: { value: THREE.Vector4 }[]; ends: { at: THREE.Vector3; out: THREE.Vector3 }[]; unsure?: boolean }[] = [];
  private beam = { beamAt: { value: new THREE.Vector3() }, beamDir: { value: new THREE.Vector3(0, 0, 1) }, beamPower: { value: 0 } };
  private sunAt = new THREE.Vector3();

  constructor(private world: World) {
    this.group.add(mouths(world.data.mouths ?? [], concrete));
    const s = new Strips();
    for (const t of world.data.tunnels ?? []) if (!t.open) { this.tube(t); this.outside(t, s); this.lid(t); }
    if (!this.tubes.length) return;
    const g = s.build(), mesh = new THREE.Mesh(g, concrete()); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh);
  }

  /** Directions along and to the right at a point of the line. */
  private frame(t: Tunnel, i: number) { const n = t.s.length, a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, dx = t.p[b] - t.p[a], dz = t.p[b + 2] - t.p[a + 2], l = Math.hypot(dx, dz); return [dx / l, dz / l]; }

  private tube(t: Tunnel) {
    const pos: number[] = [], nor: number[] = [], at: number[] = [], turn: number[] = [], info: number[] = [], len = t.s[t.s.length - 1], n = t.s.length;
    // The middle of the two lanes. Where the tube is wider it runs on evenly to the middle of the road outside, whatever the kerbs do.
    const usual = Math.min(...t.s.map((_, i) => t.kerb[0][i] + t.kerb[1][i])), mids = t.s.map((_, i) => (t.kerb[1][i] - t.kerb[0][i] - (t.c ? t.c * 1.5 : 0)) / 2);
    const from = t.s.findIndex((_, i) => t.kerb[0][i] + t.kerb[1][i] < usual + 0.4); for (let i = 0; i < from; i++) mids[i] = mids[from] * THREE.MathUtils.smoothstep(t.s[i], 0, t.s[from]);
    interface V { x: number[]; q: number[]; n: number[]; m: number[]; i: number[] }
    const vertex = (i: number, v: number, y: number, nv: number, ny: number, part: number): V => {
      const [dx, dz] = this.frame(t, i), a = i * 3; return { x: [t.p[a] - dz * v, t.p[a + 1] + y, t.p[a + 2] + dx * v], q: [t.s[i], v, y], n: [-dz * nv, ny, dx * nv], m: [0, nv, ny], i: [part, -t.kerb[0][i], t.kerb[1][i], mids[i]] };
    };
    const quad = (a: V, b: V, c: V, d: V) => { for (const p of [a, b, c, a, c, d]) { pos.push(...p.x); at.push(...p.q); nor.push(...p.n); turn.push(...p.m); info.push(...p.i); } };
    // The outline of the tube from the left kerb over floor, right wall and ceiling back to the left; the same number of edges everywhere.
    const outline = (i: number, vault: boolean) => {
      const L = -t.w[0][i], R = t.w[1][i], kl = -t.kerb[0][i], kr = t.kerb[1][i], e: V[][] = [], h = low(t, t.p[i * 3 + 1]), u = rise(t, t.s[i]), c = (L + R) / 2, r = (R - L) / 2, b = 0.02;
      e.push([vertex(i, kl, 0, 0, 1, Part.Road), vertex(i, kr, 0, 0, 1, Part.Road)], [vertex(i, kr, 0, -1, 0, Part.Kerb), vertex(i, kr + (R > kr + 0.05 ? b : 0), R > kr + 0.05 ? u : 0, -1, 0, Part.Kerb)], [vertex(i, kr, R > kr + 0.05 ? u : 0, 0, 1, Part.Walk), vertex(i, R, R > kr + 0.05 ? u : 0, 0, 1, Part.Walk)],
        [vertex(i, R, 0, -1, 0, Part.Wall), vertex(i, R, h, -1, 0, Part.Wall)]);
      for (let k = 0; k < 14; k++) e.push([k, k + 1].map(j => { const a = j / 14 * Math.PI, cs = Math.cos(a), sn = Math.sin(a), f = t.crown - t.h; if (!vault) return vertex(i, c + r * cs, h, 0, -1, Part.Ceiling); const l = Math.hypot(cs / r, sn / f); return vertex(i, c + r * cs, h + f * sn, -cs / r / l, -sn / f / l, Part.Ceiling); }));
      const left = L < kl - 0.05;
      e.push([vertex(i, L, h, 1, 0, Part.Wall), vertex(i, L, 0, 1, 0, Part.Wall)], [vertex(i, L, left ? u : 0, 0, 1, Part.Walk), vertex(i, kl, left ? u : 0, 0, 1, Part.Walk)], [vertex(i, kl - (left ? b : 0), left ? u : 0, 1, 0, Part.Kerb), vertex(i, kl, 0, 1, 0, Part.Kerb)]);
      return e;
    };
    const vaulted = (i: number) => { const m = (t.s[i] + t.s[i + 1]) / 2; return t.vault !== null && m > t.vault[0] && m < t.vault[1]; };
    for (let i = 0; i + 1 < n; i++) {
      const a = outline(i, vaulted(i)), b = outline(i + 1, vaulted(i));
      a.forEach((e, k) => { const f = b[k]; if (Math.hypot(e[0].q[1] - e[1].q[1], e[0].q[2] - e[1].q[2]) + Math.hypot(f[0].q[1] - f[1].q[1], f[0].q[2] - f[1].q[2]) > 0.005) quad(e[0], f[0], f[1], e[1]); });
      if (i && vaulted(i) !== vaulted(i - 1)) { // where the box becomes a vault: the wall above the lower ceiling
        const c = (t.w[1][i] - t.w[0][i]) / 2, high = outline(i, true).slice(4, 18); for (const [p, q] of high) quad(p, q, vertex(i, q.q[1] + (c - q.q[1]) * 0.001, t.h, 0, 0, Part.Ceiling), vertex(i, p.q[1], t.h, 0, 0, Part.Ceiling));
      }
    }
    // Lamps on the ceiling and signs on the walls.
    const { rows, gap } = lampsOf(t), spot = (s: number) => { let i = 0; while (i < n - 2 && t.s[i + 1] < s) i++; const [dx, dz] = [t.p[i * 3 + 3] - t.p[i * 3], t.p[i * 3 + 5] - t.p[i * 3 + 2]], l = Math.hypot(dx, dz), k = (s - t.s[i]) / (t.s[i + 1] - t.s[i]); return { i, dx: dx / l, dz: dz / l, x: t.p[i * 3] + dx * k, y: t.p[i * 3 + 1] + (t.p[i * 3 + 4] - t.p[i * 3 + 1]) * k, z: t.p[i * 3 + 2] + dz * k }; };
    const block = (s: number, v: number, y: number, half: [number, number, number], part: Part) => {
      const o = spot(s), c = (a: number, b: number, h: number, m: number[], uv: number[]): V => { const S = s + a * half[0], w = v + b * half[1], e = a * half[0]; return { x: [o.x + o.dx * e - o.dz * w, o.y + y + h * half[2], o.z + o.dz * e + o.dx * w], q: [S, w, y + h * half[2]], n: [o.dx * m[0] - o.dz * m[1], m[2], o.dz * m[0] + o.dx * m[1]], m, i: [part, uv[0], uv[1], half[0]] }; };
      for (const e of [-1, 1]) {
        const f = (m: number[], g: (a: number, b: number) => [number, number, number]) => { const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c(...g(a, b), m, [a, b])); if (e > 0) p.reverse(); quad(p[0], p[1], p[2], p[3]); };
        f([0, 0, e], (a, b) => [a, b, e]); f([0, e, 0], (a, b) => [-a, e, b]); f([e, 0, 0], (a, b) => [e, a, b]);
      }
    };
    for (let i = 0; i < len / gap; i++) if (burns(t, i)) for (const r of rows) block((i + 0.5) * gap, r, hang(t, (i + 0.5) * gap) + 0.06, [t.k === 'primary' ? 0.62 : 0.75, t.k === 'primary' ? 0.15 : 0.09, 0.06], Part.Lamp);
    if (t.k === 'primary') for (let s = 12.5; s < len - 5; s += 25) { const i = spot(s).i; for (const v of [-t.w[0][i] + 0.03, t.w[1][i] - 0.03]) block(s, v, 1.35, [0.3, 0.03, 0.15], Part.Sign); }

    const g = new THREE.BufferGeometry();
    ([['position', pos, 3], ['normal', nor, 3], ['at', at, 3], ['turn', turn, 3], ['info', info, 4]] as const).forEach(([k, a, size]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, size)));
    const mist = { value: 0 }, sun = [{ value: new THREE.Vector4() }, { value: new THREE.Vector4() }], L = lampsOf(t);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {
      ...textures, ...this.beam, grainMap: { value: grain() }, wallSoft: light.wallSoft, wallSun: light.wallSun, haze: light.skyLow, mist, sunA: sun[0], sunB: sun[1],
      size: { value: new THREE.Vector4(len, t.h, t.w[0][0], t.w[1][0]) }, sizeB: { value: new THREE.Vector2(t.w[0][n - 1], t.w[1][n - 1]) }, vault: { value: new THREE.Vector4(...(t.vault ?? [1e5, 1e5]), hang(t, 0), t.vault ? hang(t, (t.vault[0] + t.vault[1]) / 2) : 0) },
      lamps: { value: new THREE.Vector4(L.rows[0], L.rows[1], L.gap, L.thin ? 1 : 0) }, power: { value: POWER }, lampColor: { value: LAMP }, arch: { value: t.level === undefined ? 0 : t.crown - t.h }, cycle: { value: t.c }, wide: { value: from > 0 ? t.s[from] : 0 }, mainRoad: { value: t.k === 'primary' ? 1 : 0 } } }));
    mesh.matrixAutoUpdate = false; this.group.add(mesh);
    const end = (i: number, sign: number) => { const [dx, dz] = this.frame(t, i); return { at: new THREE.Vector3(...t.p.slice(i * 3, i * 3 + 3)), out: new THREE.Vector3(dx * sign, 0, dz * sign) }; };
    this.tubes.push({ t, mesh, mist, sun, ends: [end(0, -1), end(n - 1, 1)] });
  }

  /** Head, wing and retaining walls, sides and slab of the free box, with coping and railing. */
  private outside(t: Tunnel, s: Strips) {
    const grey = new THREE.Color(0x9b978e), cap = new THREE.Color(0xaaa69c), shade = new THREE.Color(0x827f79), iron = new THREE.Color(0x59646a);
    if (t.level !== undefined) { this.group.add(underpass(t)); return; }
    if (t.k === 'primary') foldedMouth(t, s);
    for (const w of t.walls) {
      const n = w.p.length / 2, front = Array.from({ length: n }, (_, i) => [w.p[i * 2], w.p[i * 2 + 1]]);
      const back = front.map((_, i) => {
        const e = [i - 1, i].filter(k => k >= 0 && k < n - 1).map(k => { const dx = front[k + 1][0] - front[k][0], dz = front[k + 1][1] - front[k][1], l = Math.hypot(dx, dz) || 1; return [-dz / l * w.side, dx / l * w.side]; });
        const mx = e.reduce((a, q) => a + q[0], 0) / e.length, mz = e.reduce((a, q) => a + q[1], 0) / e.length, k = 1 / Math.max(0.4, mx * mx + mz * mz); return [mx * k, mz * k];
      });
      const at = (i: number, d: number, y: number) => [front[i][0] + back[i][0] * d, y, front[i][1] + back[i][1] * d], { lo, hi, t: T } = w, o = 0.07, c = 0.22, over = w.k === 'head' && Math.min(...lo) > t.p[1] + 3;
      // Outsides have to be turned outwards, or the shadow map draws stripes on them.
      const face = (a: number[], b: number[], c: number[], d: number[], color: THREE.Color) => w.side > 0 ? s.quad(d, c, b, a, color) : s.quad(a, b, c, d, color);
      for (let i = 0; i + 1 < n; i++) {
        const j = i + 1, body = (a: number, b: number, y0: number[], y1: number[], color: THREE.Color) => {
          face(at(i, a, y0[i]), at(j, a, y0[j]), at(j, a, y1[j]), at(i, a, y1[i]), color); if (w.k !== 'side') face(at(j, b, y0[j]), at(i, b, y0[i]), at(i, b, y1[i]), at(j, b, y1[j]), color);
          face(at(i, a, y1[i]), at(j, a, y1[j]), at(j, b, y1[j]), at(i, b, y1[i]), color); face(at(i, a, y0[i]), at(i, b, y0[i]), at(j, b, y0[j]), at(j, a, y0[j]), shade);
          if (!i && w.k !== 'side') face(at(i, a, y0[i]), at(i, a, y1[i]), at(i, b, y1[i]), at(i, b, y0[i]), color); if (j === n - 1 && w.k !== 'side') face(at(j, a, y0[j]), at(j, b, y0[j]), at(j, b, y1[j]), at(j, a, y1[j]), color);
        };
        // The foot goes a little into the ground. Of the box only the outside shows, its inside is the tube.
        body(0, T, over ? lo : lo.map(y => y - 0.4), hi, grey); body(-o, T + (w.k === 'side' ? 0 : o), hi, hi.map(y => y + c), cap);
        const [a, b] = [at(i, T * 0.5, hi[i] + c), at(j, T * 0.5, hi[j] + c)], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.05 || Math.max(hi[i] - lo[i], hi[j] - lo[j]) < 1.5 && !over) continue;
        const line = [...a, ...b], dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l, m = Math.max(1, Math.round(l / 2));
        s.ribbon(line, 0.03, 0, 0.92, iron, 0.05); for (const h of [0.12, 0.5]) s.ribbon(line, 0.012, 0, h, iron, 0.025);
        for (let k = 0; k <= m; k++) { const q = a.map((v, e) => v + (b[e] - v) * k / m); s.box(q[0], q[1], q[1] + 0.9, q[2], dx, dz, 0.025, 0.025, iron); }
        for (let k = 0.25; k < l; k += 0.25) { const q = a.map((v, e) => v + (b[e] - v) * k / l); s.box(q[0], q[1] + 0.1, q[1] + 0.9, q[2], dx, dz, 0.008, 0.008, iron); }
      }
    }
    if (t.under === null || !t.roof) return;
    // The slab below the road where the box stands free, and its front under the end of the bridge.
    const T = Math.max(0.4, ...t.walls.filter(w => w.k === 'side').map(w => w.t)), side = (i: number, e: number, y: number) => { const [dx, dz] = this.frame(t, i), v = e < 0 ? -t.w[0][i] - T : t.w[1][i] + T, a = i * 3; return [t.p[a] - dz * v, y, t.p[a + 2] + dx * v]; };
    const box = bounds(t.roof.ring), x0 = box[0], x1 = box[2];
    for (let i = 0; i + 1 < t.s.length; i++) {
      if (t.p[i * 3 + 3] < x0 || t.p[i * 3] > x1 + 3) continue;
      s.quad(side(i, -1, t.under), side(i + 1, -1, t.under), side(i + 1, 1, t.under), side(i, 1, t.under), shade);
    }
    s.quad(side(0, 1, t.under), side(0, 1, t.p[1] - 0.03), side(0, -1, t.p[1] - 0.03), side(0, -1, t.under), grey);
  }

  /** Terrain throws no shadow; this unseen cover keeps the sun from shining out of a mouth from behind. */
  private lid(t: Tunnel) {
    const high = (t.level === undefined ? t.h : t.crown) + 0.2, s = new Strips(), c = new THREE.Color(), n = t.s.length, len = t.s[n - 1];
    for (const back of [false, true]) {
      const order = t.s.map((_, i) => back ? n - 1 - i : i).filter(i => { const d = back ? len - t.s[i] : t.s[i]; return d < 16; });
      const at = (i: number, e: number, y: number) => { const [dx, dz] = this.frame(t, i), v = e < 0 ? -t.w[0][i] - 0.3 : t.w[1][i] + 0.3, in_ = i === 0 ? 0.3 : i === n - 1 ? -0.3 : 0; return [t.p[i * 3] - dz * v + dx * in_, t.p[i * 3 + 1] + y, t.p[i * 3 + 2] + dx * v + dz * in_]; };
      order.slice(1).forEach((j, k) => { const i = order[k]; s.quad(at(i, -1, high), at(j, -1, high), at(j, 1, high), at(i, 1, high), c); for (const e of [-1, 1]) s.quad(at(i, e, 0.1), at(j, e, 0.1), at(j, e, high), at(i, e, high), c); });
      const z = order[order.length - 1]; s.quad(at(z, -1, 0), at(z, 1, 0), at(z, 1, high), at(z, -1, high), c);
    }
    const mesh = new THREE.Mesh(s.build(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); mesh.castShadow = true; this.group.add(mesh);
  }

  /** `lit`: strength of the bike's lamp, 0..1. */
  update(camera: THREE.Vector3, bike: Bike, lit: number) {
    if (!this.tubes.length) return;
    const { x, y, z } = bike.position, s = Math.sin(bike.heading), c = Math.cos(bike.heading), b = this.beam;
    b.beamAt.value.set(x + s * 0.8, y + 1.1, z + c * 0.8); b.beamDir.value.set(s * 11.2, -1.7, c * 11.2).normalize(); b.beamPower.value = lit * 19;
    const moved = !this.sunAt.equals(light.skyDir.value); this.sunAt.copy(light.skyDir.value);
    for (const q of this.tubes) {
      const inside = this.world.bores.ceiling(camera.x, camera.z, camera.y) < Infinity;
      let near = Infinity; for (const e of q.ends) { const ahead = (camera.x - e.at.x) * e.out.x + (camera.z - e.at.z) * e.out.z; if (ahead > -0.5) near = Math.min(near, Math.hypot(camera.x - e.at.x, camera.y - e.at.y, camera.z - e.at.z)); }
      q.mesh.visible = inside || near < 700; if (moved) q.unsure = true;
      if (q.unsure && q.mesh.visible) q.unsure = !q.ends.map((e, i) => this.shine(e, q.sun[i].value)).every(Boolean); // again as long as tiles in front are still on their way
      q.mist.value = inside ? 0 : 1 - Math.exp(-((this.density() * near) ** 2));
    }
  }
  density = () => 0;

  /** Direction to the sun as seen from a mouth: outwards, to the right of the tunnel's direction, up; w: how low it may shine in over what stands in front. False if a tile there is missing. */
  private shine(e: { at: THREE.Vector3; out: THREE.Vector3 }, to: THREE.Vector4): boolean {
    const d = this.sunAt, w = this.world, first = to === this.tubes.find(q => q.sun[0].value === to)?.sun[0].value, sign = first ? -1 : 1, rx = -e.out.z * sign, rz = e.out.x * sign;
    let whole = true; to.set(d.x * e.out.x + d.z * e.out.z, d.x * rx + d.z * rz, d.y, 0);
    for (let r = 1.5; r < 160; r *= 1.12) { const x = e.at.x + d.x * r, z = e.at.z + d.z * r, there = w.ready(x, z), high = there && w.blocked(x, z) ? w.surface(x, z) + 7 : w.surface(x, z); to.w = Math.max(to.w, high - e.at.y - d.y * r); whole &&= there; }
    return whole;
  }
}

/** Fair-faced concrete: clouds, runs of water, joints of the formwork. */
export function concrete(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { grainMap: { value: grain() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vN; uniform sampler2D grainMap;').replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      if (vColor.r < .3) { } else { vec3 n = normalize(vN); vec2 q = abs(n.y) > .7 ? vP.xz : vec2(dot(vP.xz, normalize(vec2(n.z, -n.x))), vP.y); float px = max(length(fwidth(q)), .001);
      float cloud = texture2D(grainMap, q / 7.3).b, fine = texture2D(grainMap, q / 1.3).a, run = texture2D(grainMap, vec2(q.x / 3.1, q.y / 31.)).b;
      diffuseColor.rgb *= (.78 + .34 * cloud) * (.92 + .16 * fine) * (1. - .28 * smoothstep(.55, .85, run));
      vec2 g = abs(fract(q / vec2(2.5, 1.25)) - .5) * vec2(2.5, 1.25); float j = max(smoothstep(1.25 - .012 - px, 1.25, g.x), abs(n.y) > .7 ? 0. : smoothstep(.625 - .01 - px, .625, g.y));
      diffuseColor.rgb *= 1. - .22 * j * min(1., .02 / px); }`);
  };
  return m;
}

const VERTEX = /* glsl */`attribute vec3 at, turn; attribute vec4 info; varying vec3 vQ, vT, vN, vP; varying vec3 vI; flat varying float vPart;
void main(){ vQ = at; vT = turn; vN = normal; vP = position; vPart = info.x; vI = info.yzw; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;

/** The tube has its own light: lamps, daylight through the mouths, the sun as far as it reaches in, and the rider's lamp. No shadow map, no sky. */
const FRAGMENT = /* glsl */`#include <common>
varying vec3 vQ, vT, vN, vP, vI; flat varying float vPart;
uniform sampler2D grainMap, asphaltMap; uniform vec3 wallSoft, wallSun, haze, lampColor, beamAt, beamDir; uniform float mist, power, beamPower, cycle, wide, main_, arch;
uniform vec4 sunA, sunB, size, vault, lamps; uniform vec2 sizeB;
/** Sun through a mouth, d metres inside. */
float sunny(vec4 sun, float d, float left, float right){
  if (sun.x < .02) return 0.; float k = d / sun.x, e = .03 + k * .006, v = vQ.y + sun.y * k, y = vQ.z + sun.z * k, c = v - (right - left) * .5, top = size.y + sqrt(max(0., arch * arch - c * c)); // under a round arch or a flat ceiling
  return smoothstep(-left - e, -left + e, v) * smoothstep(right + e, right - e, v) * smoothstep(top + e, top - e, y) * smoothstep(sun.w - .3, sun.w + .3, y); }
float lampLight(vec3 q, vec3 n){
  float sum = 0., i0 = floor(q.x / lamps.z);
  for (float i = -2.; i <= 2.; i++) { float k = i0 + i, s = (k + .5) * lamps.z; if (s < 1. || s > size.x - 1. || (lamps.w > .5 && mod(k, 2.) > .5 && min(s, size.x - s) >= 40.)) continue;
    float h = s > vault.x && s < vault.y ? vault.w : vault.z;
    for (int r = 0; r < 2; r++) { vec3 d = vec3(s, r == 0 ? lamps.x : lamps.y, h) - q; float l2 = dot(d, d) + (arch > 0. ? 1.8 : .06), l = sqrt(l2); sum += max(0., dot(n, d) / l) * max(.05, d.z / l) / l2; } }
  return sum * power; }
void main(){
  float d0 = max(0., vQ.x), d1 = max(0., size.x - vQ.x), deep = min(d0, d1), dist = length(vP - cameraPosition), rough = 0.; vec3 n = normalize(vT + vec3(1e-5, 0., 0.)), wn = normalize(vN + vec3(0., 1e-5, 0.)), col;
  if (vPart > 4.5) {
    vec2 q = vI.xy; if (vPart > 5.5 && vQ.x < size.x * .5) q.x = -q.x; // the arrow shows the nearer way out
    if (vPart < 5.5) col = n.z < -.5 ? mix(vec3(.5), lampColor * 5.5, smoothstep(1., .9, max(abs(q.x), abs(q.y)))) : vec3(.16) + lampColor * .25;
    else { // escape sign: a door and an arrow, white on green
      float door = step(abs(q.x - .45), .2) * step(abs(q.y), .62), a = abs(q.y), arrow = step(abs(q.x + .35), .3) * step(a, .13) + step(-.78, q.x) * step(q.x, -.45) * step(a, (q.x + .78) * 1.5);
      col = abs(n.y) > .5 ? mix(vec3(.0, .42, .16), vec3(.85, 1., .9), min(1., door + arrow)) * .9 : vec3(.1); }
    gl_FragColor = vec4(mix(col, haze, mist), 1.);
  } else {
    vec2 m = vPart > 1.5 && abs(n.z) < .5 ? vQ.xz : vQ.xy; float px = max(length(fwidth(m)), 1e-4), fine = 1. - smoothstep(.02, .2, px);
    float cloud = texture2D(grainMap, m / 9.1).b, soft = texture2D(grainMap, m / 2.3 + .3).b, dots = texture2D(grainMap, m / 1.1).a, tyre = 0.;
    if (vPart < 1.5) {
      vec3 tar = texture2D(asphaltMap, m / 2.1).rgb; float tar2 = texture2D(asphaltMap, m.yx / 9.7).b * 2.;
      col = vec3(.092, .093, .097) * mix(1., tar.b * 2., .8) * mix(1., tar2, .45) * (vPart > .5 ? mix(1.9, 2.6, main_) : 1.);
      wn = normalize(wn + vec3(tar.r - .5, 0., .5 - tar.g) * .5 * fine); rough = 1.;
      if (vPart < .5) {
        float v = vQ.y, s = vQ.x, e = max(fwidth(v), .004), line = 0., worn = .78 + .22 * tar.b * 2.;
        #define LINE(at, half_) smoothstep(half_ + e, half_ - e, abs(v - (at))) * min(1., half_ * 2. / e)
        float dash = main_ > .5 ? 1. : smoothstep(0., .04, mod(s, 6.)) * smoothstep(3.04, 3., mod(s, 6.));
        line = LINE(vI.z, .075) * dash;
        if (main_ > .5) { // lanes of 3.6 m; the widening at the first mouth is hatched, and its last metres are open to the lane that begins outside
          line += LINE(vI.z + 3.6, .075) + LINE(vI.z - 3.6, .075) * max(step(5., s), smoothstep(0., .04, mod(s, 2.)) * smoothstep(1.04, 1., mod(s, 2.)));
          float to = mix(vI.z - 3.6, vI.x + .3, smoothstep(5., 17., s)), slant = mod(s - v * 1.2, 3.), es = max(fwidth(s) + e * 1.2, .01);
          if (s > 5. && s < wide - .4) line += LINE(to, .075) + smoothstep(vI.z - 3.6, vI.z - 3.6 - e, v) * smoothstep(to, to + e, v) * smoothstep(0., es, slant) * smoothstep(.6 + es, .6, slant) * min(1., .6 / es); }
        // Tyres polish two tracks in each lane, oil darkens the middle between them.
        float lane = abs(abs(v - vI.z) - (main_ > .5 ? 1.8 : 1.45)); col *= 1. - .13 * smoothstep(.45, .1, lane) + .07 * smoothstep(.35, .1, abs(lane - .8));
        col = mix(col, vec3(.72, .72, .69) * worn, min(1., line));
        if (cycle != 0.) { float at = cycle < 0. ? vI.x + 1.5 : vI.y - 1.5; col = mix(col, vec3(.86, .47, .012) * worn, LINE(at, .06) * smoothstep(0., .04, mod(s, 2.4)) * smoothstep(1.24, 1.2, mod(s, 2.4))); }
        // Water and dirt collect at the kerb.
        col *= 1. - .35 * smoothstep(.35, .0, min(v - vI.x, vI.y - v)) * (.5 + soft);
      } else col *= 1. - .5 * smoothstep(.45, .5, abs(fract(vQ.x / 3.) - .5) * (1. - .01 / 3.)) * step(.4985, abs(fract(vQ.x / 3.) - .5)) * fine;
    } else if (vPart < 2.5) { col = vec3(.36, .355, .34) * (.8 + .3 * soft); col *= 1. - .5 * step(.494, abs(fract(vQ.x) - .5)) * fine; }
    else {
      float up = vPart < 3.5 ? vQ.z : 99., ring = abs(fract(vQ.x / 10.) - .5) * 10., j = smoothstep(4.985 - px, 5., ring) * min(1., .03 / px);
      vec3 raw = vec3(.31, .3, .28) * (.78 + .36 * cloud) * (.92 + .16 * dots);
      // Painted light up to three metres, so that drivers see the wall; splashes from the road below.
      float edge = 3. + .0 * soft, coat = arch > 0. ? 0. : smoothstep(edge + px + .01, edge - px - .01, up); vec3 paint = vec3(.6, .605, .57) * (.93 + .1 * cloud);
      paint *= 1. - .5 * smoothstep(1.1, .0, up + (soft - .5) * .8) - .16 * smoothstep(.55, .8, texture2D(grainMap, vec2(vQ.x / 4.3, vQ.z / 37.)).b) * smoothstep(0., 2.5, up);
      if (vPart > 3.5) { float board = abs(fract(vQ.x / 2.5) - .5) * 2.5; raw *= .82 - .14 * smoothstep(1.24 - px, 1.25, board) * min(1., .02 / px); }
      col = mix(raw, paint, coat) * (1. - .55 * j);
      if (arch > 0.) col = mix(raw * mix(.28, .5, smoothstep(.45, .75, soft)), vec3(.27, .265, .24) * (.8 + .4 * dots), smoothstep(.75, .7, deep)); // soot, and the stones of the arch
      col = mix(col, vec3(.13, .135, .14), smoothstep(edge + .1 + px, edge + .1 - px, up) * (1. - smoothstep(edge + px, edge - px, up)) * .0);
    }
    // Daylight fades within some twenty metres; what lies near the mouth also gets light that the street outside throws back.
    float face = n.z > .5 ? 1. : n.z < -.5 ? .5 : .78; vec3 lit = wallSoft * .72 * face * (exp(-d0 / 7.) + exp(-d1 / 7.)) + wallSun * .1 * (exp(-d0 / 5.) + exp(-d1 / 5.)) * (n.z > .5 ? .4 : 1.);
    lit += lampColor * (lampLight(vQ, n) + .085 * (1.4 - .4 * n.z) * smoothstep(-2., 6., deep));
    lit += wallSun * (sunny(sunA, d0, size.z, size.w) * max(0., dot(n, vec3(-sunA.x, sunA.y, sunA.z))) + sunny(sunB, d1, sizeB.x, sizeB.y) * max(0., dot(n, vec3(sunB.x, sunB.y, sunB.z))));
    vec3 to = vP - beamAt; float bl = max(.4, length(to)); lit += vec3(1., .76, .45) * beamPower * smoothstep(.877, .96, dot(to / bl, beamDir)) * max(0., -dot(wn, to / bl)) * pow(bl, -1.4) * smoothstep(45., 30., bl);
    // Corners get less light.
    if (vPart > 2.5 && vPart < 3.5) lit *= mix(.62, 1., smoothstep(0., .5, vQ.z));
    col *= lit;
    // Low lamps mirror in the polished road.
    if (vPart < .5) { vec3 look = normalize(vP - cameraPosition), up = vec3(look.x, -look.y, look.z); float f = pow(1. - abs(look.y), 7.); col += lampColor * f * .16 * smoothstep(.5, 2., power) * exp(-pow(abs(vQ.y - vI.z) - 2.2, 2.) * .8) * step(.5, main_) + lampColor * f * .02; }
    gl_FragColor = vec4(mix(col, haze, mist), 1.);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace(/main_/g, 'mainRoad');
