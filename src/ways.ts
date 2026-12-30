import { Hash, STEEP, WALL, WATER, type Streets } from './net';
import type { Road, World } from './world';

/** A point of a route: where to ride, how fast at most, how far along, and what comes there. */
export interface Mark { x: number; y: number; z: number; s: number; top: number; max: number; room: number; kind: number; turn: number; dx: number; dz: number;
  /** Metres to the right of the middle of the street. */
  out: number }
/** `seg`: the piece of street, see net.ts; -1 for a short link between two of them. */
export interface Edge { to: number; kind: number; w: number; len: number; dx: number; dz: number; seg: number }

/** Where people cycle, how fast (m/s), how much they like it, how far right of the middle. */
const KINDS: Record<string, [speed: number, like: number, right: (w: number) => number]> = {
  primary: [5.4, 0.7, w => w / 2 - 0.8], secondary: [5.4, 0.8, w => w / 2 - 0.8], tertiary: [5.2, 1, w => w / 2 - 0.8], unclassified: [5, 0.9, w => w / 2 - 0.8],
  residential: [4.6, 0.9, w => w / 2 - 0.8], living_street: [3.8, 1.5, () => 1.5], pedestrian: [3.1, 2.2, () => 1.1], cycleway: [5.4, 2, () => 0.75], track: [4.2, 0.6, () => 0.7], service: [3.4, 0.3, () => 0.9],
};
const NAMES = Object.keys(KINDS);
/** Not through houses, not over the edge of the map, not up stairs, not into the Aare. */
export const CLOSED = STEEP | WALL | WATER;
/** How many cyclists there are to a metre: more in a town, more where it is pleasant. */
export const riders = (r: Road, urban: number) => KINDS[r.k] && !r.t ? (r.k === 'track' ? 0.00012 : 0.0006 + 0.004 * urban * KINDS[r.k][1]) : 0;
const cell = (v: number) => Math.floor(v / 4);
export const PEDESTRIAN = NAMES.indexOf('pedestrian');

/** The streets for bicycles as a net of crossings, without dead ends, and the routes through it. */
export class Ways {
  // Nodes and edges stand in plain arrays: as objects those of the whole town took 30 MB. An edge goes one way; those that leave node i are
  // out[first[i]] to out[first[i] + count[i] - 1], and enter[enters[i]] ... are the nodes from which one came to it at the beginning.
  // Once everything is joined the places are kept in 32 bits, right to half a millimetre.
  private nx: Float64Array | Float32Array; private ny: Float64Array | Float32Array; private nz: Float64Array | Float32Array;
  private to: Int32Array; private kind: Uint8Array; private wide: Float32Array; private piece: Int32Array;
  private first: Int32Array; private out: Int32Array; private count: Int32Array; private enters: Int32Array; private enter: Int32Array;
  /** The node at the first point of every piece of street, -1 where nobody cycles. */
  private at: Int32Array;
  /** Nodes by cells of 4 m. */
  private bins: Hash;
  private world: World; private rnd: () => number = Math.random;

  constructor(private streets: Streets) {
    const world = this.world = streets.world; this.at = new Int32Array(streets.count).fill(-1);
    const roads = world.data.roads.filter(r => KINDS[r.k] && !r.t), room = roads.reduce((n, r) => n + r.p.length / 3, 0), ends: [number, number, number][] = [];
    const nx = this.nx = new Float64Array(room), ny = this.ny = new Float64Array(room), nz = this.nz = new Float64Array(room), bins = this.bins = new Hash(room); let nodes = 0, edges = 0;
    const node = (x: number, y: number, z: number) => { let i = this.near(x, y, z, 0.6); if (i < 0) { i = nodes++; nx[i] = x; ny[i] = y; nz[i] = z; bins.put(cell(x), cell(z), i); } return i; };
    // Both ways one after the other; a single one leaves the second half empty.
    const most = 2 * (room + 2 * roads.length), a = new Int32Array(most), to = new Int32Array(most), kinds = new Uint8Array(most), wide = new Float64Array(most), piece = new Int32Array(most), degree = new Int32Array(room);
    const half = (p: number, q: number, kind: number, w: number, seg: number) => { a[edges] = p; to[edges] = q; kinds[edges] = kind; wide[edges] = w; piece[edges++] = seg; degree[p]++; };
    const link = (p: number, q: number, kind: number, w: number, both: boolean, seg = -1) => {
      if (p === q || Math.hypot(nx[q] - nx[p], nz[q] - nz[p]) < 0.05) return;
      half(p, q, kind, w, seg); if (both) half(q, p, kind, w, seg);
    };
    for (const r of roads) {
      const kind = NAMES.indexOf(r.k), n = r.p.length / 3, first = streets.seg(r, 0, 1); let last = -1;
      for (let i = 0; i < n; i++) {
        const here = node(r.p[i * 3], r.p[i * 3 + 1], r.p[i * 3 + 2]); if (last >= 0) link(last, here, kind, Math.min(r.wide[i - 1], r.wide[i]), !r.o, first + i - 1); if (i < n - 1) this.at[first + i] = here; last = here;
        if (!i || i === n - 1) ends.push([here, kind, r.w]);
      }
    }
    // Ends that miss the next street by a little are joined to it. Such an end has one edge at most, and what has been joined here meanwhile.
    const only = new Map<number, number[]>(); for (const [i] of ends) only.set(i, []); for (let e = 0; e < edges; e++) only.get(a[e])?.push(to[e]);
    for (const [i, kind, w] of ends) {
      if (degree[i] > 1) continue; const hit = this.near(nx[i], ny[i], nz[i], 3.2, j => j === i || only.get(i)!.includes(j)), before = edges;
      if (hit >= 0) { link(i, hit, kind, w, true); if (edges > before) { only.get(i)!.push(hit); only.get(hit)?.push(i); } }
    }
    this.nx = Float32Array.from(nx.subarray(0, nodes)); this.ny = Float32Array.from(ny.subarray(0, nodes)); this.nz = Float32Array.from(nz.subarray(0, nodes)); bins.close(nodes);
    this.to = to.slice(0, edges); this.kind = kinds.slice(0, edges); this.wide = Float32Array.from(wide.subarray(0, edges)); this.piece = piece.slice(0, edges);
    const sorted = (by: Int32Array, value: (e: number) => number, order?: Int32Array) => {
      const first = new Int32Array(nodes + 1), list = new Int32Array(edges); for (let e = 0; e < edges; e++) first[by[e] + 1]++; for (let i = 0; i < nodes; i++) first[i + 1] += first[i];
      const next = first.slice(); for (let k = 0; k < edges; k++) { const e = order ? order[k] : k; list[next[by[e]]++] = value(e); } return [first, list] as const;
    };
    [this.first, this.out] = sorted(a, e => e); [this.enters, this.enter] = sorted(this.to, e => a[e], this.out); this.count = degree.slice(0, nodes);
    this.prune(Int32Array.from({ length: nodes }, (_, i) => i));
  }

  /** For whoever rides here: takes their random numbers, and from now on hears of pieces that are closed. */
  open(rnd: () => number): this { this.rnd = rnd; this.listen(); return this; }

  /** The nearest node in reach. */
  private near(x: number, y: number, z: number, reach: number, not?: (n: number) => boolean): number {
    const { nx, ny, nz, bins } = this; let best = reach, hit = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let i = bins.first(cell(x) + a, cell(z) + b); i >= 0; i = bins.next(i)) { const d = Math.hypot(nx[i] - x, nz[i] - z); if (d < best && Math.abs(ny[i] - y) < (not ? 1 : 1.2) && !not?.(i)) { best = d; hit = i; } }
    return hit;
  }

  /** Pieces that turn out to be closed are taken away as soon as somebody has looked at them; until then nobody rides there. Not in the constructor: a function made there keeps all its lists. */
  private listen() {
    this.streets.onClosed.push((seg, flag) => {
      const i = this.at[seg]; if (i < 0 || !(flag & CLOSED)) return; const { r, i: k } = this.streets.at(seg), j = this.near(r.p[k * 3 + 3], r.p[k * 3 + 4], r.p[k * 3 + 5], 0.6), todo: number[] = [];
      for (const q of [i, j]) if (q >= 0 && this.keep(q, e => this.piece[e] !== seg)) { todo.push(q); this.before(q, n => todo.push(n)); }
      if (todo.length) this.prune(todo);
    });
  }

  /** Leaves only some of the edges of a node; whether any went. */
  private keep(i: number, good: (e: number) => boolean): boolean {
    const { out, first, count } = this, a = first[i], n = count[i]; let m = 0;
    for (let k = 0; k < n; k++) { const e = out[a + k]; if (good(e)) out[a + m++] = e; }
    count[i] = m; return m < n;
  }
  private before(i: number, take: (n: number) => void) { for (let k = this.enters[i]; k < this.enters[i + 1]; k++) take(this.enter[k]); }

  /** Dead ends are taken away until none is left: whoever turns into a street gets out at its other end. */
  private prune(todo: Iterable<number>) {
    const { out, first, count, to } = this;
    const on = (n: number, i: number) => { for (let k = first[n]; k < first[n] + count[n]; k++) if (to[out[k]] !== i) return true; return false; };
    for (let next = new Set<number>(); ; next = new Set<number>()) {
      for (const i of todo) if (count[i] && this.keep(i, e => on(to[e], i))) this.before(i, j => next.add(j));
      if (!next.size) return; todo = next;
    }
  }

  node(i: number) { return { x: this.nx[i], y: this.ny[i], z: this.nz[i] }; }
  /** In how many directions one can leave a node. */
  exits(i: number) { return this.count[i]; }
  private edges(i: number): Edge[] {
    return Array.from({ length: this.count[i] }, (_, k) => {
      const e = this.out[this.first[i] + k], to = this.to[e], x = this.nx[to] - this.nx[i], z = this.nz[to] - this.nz[i], len = Math.hypot(x, z);
      return { to, kind: this.kind[e], w: this.wide[e], len, dx: x / len, dz: z / len, seg: this.piece[e] };
    });
  }

  /** The node where a ride on a piece of street may start, or -1. */
  start(seg: number) { const i = this.at[seg]; return i >= 0 && this.edges(i).some(e => this.free(e)) ? i : -1; }
  private free(e: Edge) { return e.seg < 0 || this.streets.good(e.seg, CLOSED); }

  /** Where to go from a node, coming with a direction; mostly straight on, along pleasant streets and rather towards (tx, tz). */
  pick(at: number, dx: number, dz: number, from: number, tx: number, tz: number): Edge | undefined {
    const n = this.node(at), pull = Math.hypot(tx - n.x, tz - n.z), options = this.edges(at).filter(e => e.to !== from && this.free(e)); let sum = 0;
    const weights = options.map(e => {
      const straight = e.dx * dx + e.dz * dz, home = pull > 70 ? (e.dx * (tx - n.x) + e.dz * (tz - n.z)) / pull : 0;
      const w = KINDS[NAMES[e.kind]][1] * Math.max(0.004, (straight + 0.75) * (options.length > 2 ? 1 : 3)) * (1 + 0.8 * home); sum += w; return w;
    });
    let r = this.rnd() * sum; return options[weights.findIndex(w => (r -= w) < 0)] ?? options[0];
  }

  /** Adds an edge to a route: marks every two metres, shifted to the right as far as the walls allow. */
  extend(route: Mark[], from: number, e: Edge, habit: number, junction: boolean) {
    const { world } = this, a = this.node(from), b = this.node(e.to), [speed, , right] = KINDS[NAMES[e.kind]], n = Math.max(1, Math.round(e.len / 2)), last = route[route.length - 1];
    const slope = (b.y - a.y) / Math.max(1, e.len);
    if (last && junction) { const cross = last.dx * e.dz - last.dz * e.dx, along = last.dx * e.dx + last.dz * e.dz; if (Math.abs(cross) > 0.6 || along < -0.3) last.turn = cross > 0 ? 1 : -1; }
    for (let i = last ? 1 : 0; i <= n; i++) {
      const k = i / n, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, y = a.y + (b.y - a.y) * k; let shift = right(e.w) + habit * 0.25, far = 0;
      // Only as far as the ground goes on from the middle of the street: beyond the edge of a bridge the bank below may be just as flat.
      const floor = (q: number) => world.surface(x - e.dz * q, z + e.dx * q, y + 0.5), first = floor(0);
      for (let q = 0.4, h = first; q < shift + 0.8; q += 0.4) { const g = floor(q); if (Math.abs(g - h) > 0.2 || Math.abs(g - first) > 0.3 + 0.06 * q) { shift = Math.min(shift, far - 1.1); break; } h = g; far = q; } // riders cut the curves a little
      const clear = (s: number) => [s - 0.4, s, s + 0.55].every(q => !world.blocked(x - e.dz * q, z + e.dx * q, world.depth(x - e.dz * q, z + e.dx * q, y)));
      while (shift > 0 && !clear(shift)) shift -= 0.3;
      shift = Math.max(0, shift); const before = route[route.length - 1]; if (before && before.dx * e.dx + before.dz * e.dz > 0.8) shift = this.taper(route, x, z, shift);
      const px = x - e.dz * shift, pz = z + e.dx * shift;
      if (before) { const d = Math.hypot(px - before.x, pz - before.z); if (d < 0.5 || (px - before.x) * e.dx + (pz - before.z) * e.dz < 0.2) { before.dx = e.dx; before.dz = e.dz; continue; } }
      route.push({ x: px, y, z: pz, s: before ? before.s + Math.hypot(px - before.x, pz - before.z) : 0, top: speed * Math.min(1.25, Math.max(0.5, 1 - slope * 5.5)), max: 99, room: right(e.w), kind: e.kind, turn: 0, dx: e.dx, dz: e.dz, out: shift });
    }
  }

  /** Where a street gets narrower the marks before it move over in time, at half a metre per metre; where it gets wider the shift grows as slowly. */
  private taper(route: Mark[], x: number, z: number, shift: number) {
    const { world } = this, last = route[route.length - 1]; shift = Math.min(shift, last.out + 0.3 + 0.5 * Math.hypot(x - last.dz * last.out - last.x, z + last.dx * last.out - last.z));
    for (let i = route.length - 1; i >= 0; i--) {
      const m = route[i], most = shift + 0.3 + 0.5 * Math.hypot(x - m.dz * m.out - m.x, z + m.dx * m.out - m.z), d = m.out - most; if (d <= 0) break;
      const mx = m.x + m.dz * d, mz = m.z - m.dx * d; if (world.blocked(mx, mz, world.depth(mx, mz, m.y)) || Math.abs(world.surface(mx, mz, m.y + 0.5) - world.surface(m.x, m.z, m.y + 0.5)) > 0.4) break;
      m.x = mx; m.z = mz; m.out = most;
    }
    return shift;
  }

  /** Rounds the corners from mark `from` on and says how fast they can be ridden. */
  smooth(route: Mark[], from: number) {
    for (let round = 0; round < 3; round++) for (let i = Math.max(1, from); i < route.length - 1; i++) {
      const p = route[i], a = route[i - 1], b = route[i + 1], x = p.x * 0.5 + (a.x + b.x) * 0.25, z = p.z * 0.5 + (a.z + b.z) * 0.25; if (!this.world.blocked(x, z, this.world.depth(x, z, p.y)) && Math.abs(this.world.surface(x, z, p.y + 0.5) - this.world.surface(p.x, p.z, p.y + 0.5)) < 0.2) { p.x = x; p.z = z; }
    }
    for (let i = Math.max(1, from); i < route.length; i++) { const p = route[i], a = route[i - 1]; p.s = a.s + Math.hypot(p.x - a.x, p.z - a.z); }
    for (let i = Math.max(2, from); i < route.length - 2; i++) {
      const a = route[i - 2], p = route[i], b = route[i + 2], h = Math.atan2(p.x - a.x, p.z - a.z), k = Math.atan2(b.x - p.x, b.z - p.z), bend = Math.abs(Math.atan2(Math.sin(k - h), Math.cos(k - h))) / Math.max(1, (b.s - a.s) / 2);
      p.max = Math.max(1.7, Math.sqrt(1.7 / Math.max(0.02, bend)));
    }
  }
}
