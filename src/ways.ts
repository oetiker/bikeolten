import { STEEP, WALL, WATER, type Streets } from './net';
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
export const PEDESTRIAN = NAMES.indexOf('pedestrian');

/** The streets for bicycles as a net of crossings, without dead ends, and the routes through it. */
export class Ways {
  readonly nodes: { x: number; y: number; z: number; out: Edge[] }[] = [];
  /** The node at the first point of every piece of street, -1 where nobody cycles. */
  private at: Int32Array; private into: number[][];
  private world: World;

  constructor(private streets: Streets, private rnd: () => number) {
    const world = this.world = streets.world; this.at = new Int32Array(streets.count).fill(-1);
    const bins = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / 4) * 65536 + Math.floor(z / 4);
    const near = (x: number, y: number, z: number, reach: number) => { let best = reach, hit = -1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of bins.get(key(x + a * 4, z + b * 4)) ?? []) { const n = this.nodes[i], d = Math.hypot(n.x - x, n.z - z); if (d < best && Math.abs(n.y - y) < 1.2) { best = d; hit = i; } } return hit; };
    const node = (x: number, y: number, z: number) => { let i = near(x, y, z, 0.6); if (i < 0) { i = this.nodes.push({ x, y, z, out: [] }) - 1; const k = key(x, z); (bins.get(k) ?? bins.set(k, []).get(k)!).push(i); } return i; };
    const link = (a: number, b: number, kind: number, w: number, both: boolean, seg = -1) => {
      const p = this.nodes[a], q = this.nodes[b], len = Math.hypot(q.x - p.x, q.z - p.z); if (a === b || len < 0.05) return;
      p.out.push({ to: b, kind, w, len, dx: (q.x - p.x) / len, dz: (q.z - p.z) / len, seg }); if (both) q.out.push({ to: a, kind, w, len, dx: (p.x - q.x) / len, dz: (p.z - q.z) / len, seg });
    };
    const roads = world.data.roads.filter(r => KINDS[r.k] && !r.t), ends: [number, number, number][] = [];
    for (const r of roads) {
      const kind = NAMES.indexOf(r.k), n = r.p.length / 3, first = streets.seg(r, 0, 1); let last = -1;
      for (let i = 0; i < n; i++) {
        const x = r.p[i * 3], y = r.p[i * 3 + 1], z = r.p[i * 3 + 2];
        const here = node(x, y, z); if (last >= 0) link(last, here, kind, Math.min(r.wide[i - 1], r.wide[i]), !r.o, first + i - 1); if (i < n - 1) this.at[first + i] = here; last = here;
        if (!i || i === n - 1) ends.push([here, kind, r.w]);
      }
    }
    // Ends that miss the next street by a little are joined to it.
    for (const [i, kind, w] of ends) {
      const p = this.nodes[i]; if (p.out.length > 1) continue; let best = 3.2, hit = -1;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of bins.get(key(p.x + a * 4, p.z + b * 4)) ?? []) { const q = this.nodes[j], d = Math.hypot(q.x - p.x, q.z - p.z); if (j !== i && d < best && Math.abs(q.y - p.y) < 1 && !p.out.some(e => e.to === j)) { best = d; hit = j; } }
      if (hit >= 0) link(i, hit, kind, w, true);
    }
    this.into = this.nodes.map(() => []); this.nodes.forEach((n, i) => { for (const e of n.out) this.into[e.to].push(i); });
    this.prune(this.nodes.map((_, i) => i));
    // Pieces that turn out to be closed are taken away as soon as somebody has looked at them; until then nobody rides there.
    streets.onClosed.push((seg, flag) => {
      const i = this.at[seg]; if (i < 0 || !(flag & CLOSED)) return; const { r, i: k } = streets.at(seg), j = near(r.p[k * 3 + 3], r.p[k * 3 + 4], r.p[k * 3 + 5], 0.6), todo: number[] = [];
      for (const q of [i, j]) if (q >= 0) { const n = this.nodes[q], keep = n.out.filter(e => e.seg !== seg); if (keep.length < n.out.length) { n.out = keep; todo.push(q, ...this.into[q]); } }
      if (todo.length) this.prune(todo);
    });
  }

  /** Dead ends are taken away until none is left: whoever turns into a street gets out at its other end. */
  private prune(todo: number[]) {
    while (todo.length) {
      const next = new Set<number>();
      for (const i of todo) { const n = this.nodes[i]; if (!n.out.length) continue; const keep = n.out.filter(e => this.nodes[e.to].out.some(o => o.to !== i)); if (keep.length < n.out.length) { n.out = keep; for (const j of this.into[i]) next.add(j); } }
      todo = [...next];
    }
  }

  /** The node where a ride on a piece of street may start, or -1. */
  start(seg: number) { const i = this.at[seg]; return i >= 0 && this.nodes[i].out.some(e => this.free(e)) ? i : -1; }
  private free(e: Edge) { return e.seg < 0 || this.streets.good(e.seg, CLOSED); }

  /** Where to go from a node, coming with a direction; mostly straight on, along pleasant streets and rather towards (tx, tz). */
  pick(at: number, dx: number, dz: number, from: number, tx: number, tz: number): Edge | undefined {
    const n = this.nodes[at], pull = Math.hypot(tx - n.x, tz - n.z), options = n.out.filter(e => e.to !== from && this.free(e)); let sum = 0;
    const weights = options.map(e => {
      const straight = e.dx * dx + e.dz * dz, home = pull > 70 ? (e.dx * (tx - n.x) + e.dz * (tz - n.z)) / pull : 0;
      const w = KINDS[NAMES[e.kind]][1] * Math.max(0.004, (straight + 0.75) * (options.length > 2 ? 1 : 3)) * (1 + 0.8 * home); sum += w; return w;
    });
    let r = this.rnd() * sum; return options[weights.findIndex(w => (r -= w) < 0)] ?? options[0];
  }

  /** Adds an edge to a route: marks every two metres, shifted to the right as far as the walls allow. */
  extend(route: Mark[], from: number, e: Edge, habit: number, junction: boolean) {
    const { world } = this, a = this.nodes[from], b = this.nodes[e.to], [speed, , right] = KINDS[NAMES[e.kind]], n = Math.max(1, Math.round(e.len / 2)), last = route[route.length - 1];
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
