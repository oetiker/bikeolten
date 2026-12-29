/**
 * The way of a car or bus through the town: right of the middle of the street, between kerb and traffic islands, round the corners in a
 * curve. It is worked out some way ahead, so that both axles can follow it exactly.
 */
import { parked } from './bays';
import { entering, fitting, middle, pick, smooth, turning, type Guide } from './lanes';
import type { Deck, Road, World } from './world';

const REACH = 11, FINE = 0.25; // how far a cross-section looks to each side, and in which steps
const SOFT = 9; // metres before and after a corner in which the middle line is rounded
const AHEAD = 45, OPEN = 20, PIECE = 60; // planned at least so far ahead; the last metres of a plan may still change; metres planned at once
const SCAN = 45; // so much further the streets are chosen, so that a car knows its turn before the lanes begin
const BACK = 3, TURN = 24; // a turn in a dead end begins so far before it, or up to so far where an island is in the way
/** Steeper than any street: there the terrain falls down a wall, and the street is cut. */
const CLIFF = 0.35;

/** Whether the street is cut between two neighbouring points. */
export function cut(p: number[], i: number, j: number) { return Math.abs(p[j * 3 + 1] - p[i * 3 + 1]) > 0.2 + CLIFF * Math.hypot(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]); }

/**
 * Height of the ground below somebody who stood at `was` before (NaN: just arrived), on a street or path at height `guide`. Below the end of
 * a bridge the bank rises until the deck is within reach: there one stays on the level of the path, and rather where one is.
 */
export function footing(world: World, x: number, z: number, was: number, guide: number) {
  const t = world.terrain(x, z), d = world.surface(x, z, guide + 0.5); if (d <= t) return d;
  if (!(Math.abs(was - guide) < 2)) was = guide;
  const far = (h: number) => Math.abs(h - guide) + Math.abs(h - was) / 2; return far(d) <= far(t) ? d : t;
}

/** Where the asphalt is, from the picture of the ground and the surfaces of the bridges. */
export class Asphalt {
  private decks: { d: Deck; box: number[] }[];
  constructor(private world: World) {
    this.decks = world.data.decks.map(d => { const x = d.ring.filter((_, i) => !(i & 1)), z = d.ring.filter((_, i) => i & 1); return { d, box: [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)] }; });
  }

  /** Whether one can drive at a point `off` metres beside a street at height `y`: on asphalt, not where the ground falls down a wall, and not where a car is parked. */
  at(x: number, z: number, y: number, off = 0): boolean {
    const { world } = this;
    const q = world.bores.find(x, z); if (q && q.s > -1 && q.s < q.t.s[q.t.s.length - 1] + 1 && Math.abs(q.y - y) < 1) return q.v > -q.kl && q.v < q.kr; // in a tunnel the picture shows the hill above
    for (const { d, box } of this.decks) if (x > box[0] && x < box[2] && z > box[1] && z < box[3] && Math.abs(world.level(d, x, z) - y) < 1.2) for (const [kind, t] of d.top) for (let i = 0; i < t.length; i += 6) {
      const u = (t[i + 2] - t[i]) * (z - t[i + 1]) - (t[i + 3] - t[i + 1]) * (x - t[i]), v = (t[i + 4] - t[i + 2]) * (z - t[i + 3]) - (t[i + 5] - t[i + 3]) * (x - t[i + 2]), w = (t[i] - t[i + 4]) * (z - t[i + 5]) - (t[i + 1] - t[i + 5]) * (x - t[i + 4]);
      if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) return kind === 0 || kind === 4;
    }
    return (world.asphalt(x, z) || world.cobbled(x, z)) && Math.abs(world.terrain(x, z) - y) < 0.3 + 0.12 * Math.abs(off) && !parked(world, x, z, 0.15);
  }
}

/** Runs along the streets, point by point; `next` picks a new street at an end or before a closed piece, or turns it round. */
export interface Scout { road: Road; i: number; dir: number }
export interface Way { next(s: Scout): void; shut(r: Road, i: number, j: number): boolean }
interface Raw { x: number; y: number; z: number; s: number; side: number; road: Road; i: number; dir: number }
interface Mark { x: number; y: number; z: number; s: number; top: number; road: Road }
interface Section { x: number; y: number; z: number; nx: number; nz: number; want: number; road: Road; runs: number[][]; lo: number; hi: number; o: number; tie: boolean }
export interface Place { x: number; y: number; z: number }

export class Lane {
  /** Distance along the way, at the middle of the vehicle. */
  s = 0;
  private marks: Mark[] = []; private raw: Raw[] = []; private k = 0; private last = NaN; private ended = false; private from = 0; private at = 0; private back = BACK;
  private guides: (Guide & { o: number })[] = []; private gates: Guide[] = []; private seen = 0;

  /** `half` is half the width of the vehicle, `rear` how far behind its middle the last axle is. */
  constructor(private asphalt: Asphalt, private scout: Scout, private net: Way, private half: number, private rear: number) {
    this.plan(); this.s = this.marks[0].s + rear + 0.1;
  }

  get road() { return this.marks[this.find(this.s)].road; }
  /** How far the way is planned. */
  get end() { return this.marks[this.marks.length - 1].s; }

  move(d: number) {
    this.s += d; if (this.marks[this.marks.length - 1].s - this.s < AHEAD) this.plan();
    const old = this.find(this.s - this.rear - 2); if (old > 60) { this.marks.splice(0, old); this.at -= old; }
  }

  private find(s: number) { let i = Math.min(Math.max(0, this.at), this.marks.length - 2); while (i > 0 && this.marks[i].s > s) i--; while (i < this.marks.length - 2 && this.marks[i + 1].s < s) i++; return this.at = i; }

  /** The point of the way `d` metres before the middle of the vehicle. */
  point(d: number, out: Place) {
    const i = this.find(this.s + d), a = this.marks[i], b = this.marks[i + 1], k = Math.min(1, Math.max(0, (this.s + d - a.s) / (b.s - a.s)));
    out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
  }

  /** Whether the way, as far as it is planned, comes to one of these points ([x, y, z, ...]). */
  visits(points: number[]) {
    const { marks, raw } = this, near = (m: Place) => { for (let k = 0; k < points.length; k += 3) if (Math.abs(points[k] - m.x) < 4 && Math.abs(points[k + 2] - m.z) < 4 && Math.abs(points[k + 1] - m.y) < 2) return true; return false; };
    for (let i = this.find(this.s - this.rear - 3); i < marks.length; i += 3) if (near(marks[i])) return true;
    return raw.some(r => r.s > this.k && near(r));
  }

  /** The lane chosen for the junction with a stop line at (x, z) of signals.json; undefined where there are no lanes to choose from. */
  gate(x: number, z: number): Guide | undefined { return this.gates.find(g => g.at.x === x && g.at.z === z); }

  /** How fast the bends ahead let it go. */
  limit() {
    let v = 99; for (let i = this.find(this.s); i < this.marks.length && this.marks[i].s < this.s + 24; i++) { const m = this.marks[i]; v = Math.min(v, Math.sqrt(m.top * m.top + 2 * 2.5 * Math.max(0, m.s - this.s))); }
    return v;
  }

  /** Adds the next point of the streets; false where the vehicle has to turn round. */
  private pull(): boolean {
    const f = this.scout, { raw } = this;
    const add = () => {
      const p = f.road.p, i = f.i, l = raw[raw.length - 1], x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], d = l ? Math.hypot(x - l.x, z - l.z) : 0; if (l && d < 0.3) return;
      // In the middle of a one-way street, right of the middle of others, and also where a one-way street ends and one has to go back.
      raw.push({ x, y, z, s: l ? l.s + d : 0, side: f.road.o && f.dir > 0 ? 0 : Math.min(2.6, f.road.wide[i] / 4 + 0.1), road: f.road, i, dir: f.dir });
    };
    if (!raw.length) add();
    const j = f.i + f.dir;
    if (j >= 0 && j < f.road.p.length / 3) { if (!this.net.shut(f.road, f.i, j)) { f.i = j; add(); return true; } }
    const { road, dir } = f; this.net.next(f); if (f.road === road && f.dir === -dir) return false;
    add(); return true;
  }

  /** Adds a point and looks for stop lines on the new piece. */
  private grow() {
    this.ended = !this.pull(); const { raw } = this;
    while (this.seen < raw.length - 1) { const a = raw[this.seen], b = raw[++this.seen], e = entering(a.x, a.z, b.x, b.z); if (e) this.enter(e.at, this.seen, a.s + (b.s - a.s) * e.k); }
  }

  /** Follows the streets through a junction and picks the lane for the turn; `n` is the first point after the stop line, `s` the line. A turn that no arrow allows is chosen anew, if there is another. */
  private enter(at: Guide['at'], n: number, s: number) {
    const { raw, scout } = this, gone = (p: Raw) => p.s > s + 4 && Math.hypot(p.x - at.cx, p.z - at.cz) > at.r + 2;
    for (let tries = 5; ; tries--) {
      let k = n; while (!gone(raw[k]) && raw[k].s < s + 3 * at.r + 20) { if (k === raw.length - 1) { for (let i = 0; i < 9 && !this.ended && k === raw.length - 1; i++) this.ended = !this.pull(); if (k === raw.length - 1) break; } k++; }
      const a = raw[k - 1], b = raw[k], turn = turning(at.dx, at.dz, b.x - a.x, b.z - a.z);
      if (tries && !this.ended && !fitting(at, turn)) { const p = raw[n]; raw.length = n + 1; scout.road = p.road; scout.i = p.i; scout.dir = p.dir; continue; }
      // The piece on which it leaves may be long: from where on is it outside?
      let out = b.s; for (let u = 0; u < 1; u += 0.1) if (a.s + (b.s - a.s) * u > s + 4 && Math.hypot(a.x + (b.x - a.x) * u - at.cx, a.z + (b.z - a.z) * u - at.cz) > at.r + 2) { out = a.s + (b.s - a.s) * u; break; }
      const g = { at, turn, s, out, o: NaN, ...pick(at, turn) }; this.guides.push(g); this.gates = [...this.gates.filter(q => q.at !== at).slice(-3), g]; return;
    }
  }

  /** Where the lane lies that the car has chosen, metres to the right of the middle line at `q`; also through the junction and, where there are two lanes for the same turn, a little way after it. */
  private steer(s: number, q: Section, round: (s: number) => { x: number; z: number }) {
    let g: (typeof this.guides)[0] | undefined; for (const o of this.guides) if (s > o.s - o.at.long && s < o.out + 25) g = o; if (!g) return;
    const d = g.s - s, t = g.at.tracks[g.track], m = { x: 0, z: 0 };
    if (d > -1) { middle(t, d, m); q.want = (m.x - q.x) * q.nx + (m.z - q.z) * q.nz; q.tie = d < g.at.long * 0.6; return; }
    if (Number.isNaN(g.o)) { const c = round(g.s); middle(t, 0, m); g.o = (m.z - c.z) * g.at.dx - (m.x - c.x) * g.at.dz; }
    let end = q.want; const run = g.of > 1 && q.runs.find(([a, b]) => a < end && b > end);
    if (run) { const a = end > 0.5 ? Math.max(0, run[0]) : run[0]; if (run[1] - a > 5.4) end = a + (run[1] - a) * (g.rank ? 0.75 : 0.25); }
    // Beside each other as long as they can: only the second half of the junction leads over to the street behind it.
    q.want = s < g.out ? g.o + (end - g.o) * smooth(1.6 * (-1 - d) / Math.max(1, g.out - g.s - 1) - 0.6) : end;
  }

  private plan() {
    for (let guard = 0; guard < 40 && (this.marks.length < 2 || this.marks[this.marks.length - 1].s < this.s + AHEAD + 15); guard++) this.stretch();
  }

  /** The point at a distance along the streets as they are drawn. */
  private along(s: number, out: Raw) {
    const { raw } = this; let i = Math.min(this.from, raw.length - 2); while (i > 0 && raw[i].s > s) i--; while (i < raw.length - 2 && raw[i + 1].s < s) i++; this.from = i;
    const a = raw[i], b = raw[i + 1], k = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s)));
    out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k; out.side = a.side + (b.side - a.side) * k; out.road = k < 0.5 ? a.road : b.road;
  }

  /** Plans one more piece, up to where the vehicle has to turn round. */
  private stretch() {
    const need = this.k + PIECE + SOFT + SCAN; while (!this.ended && (this.raw.length < 2 || this.raw[this.raw.length - 1].s < need)) this.grow();
    if (this.raw.length < 2) { this.fresh(); return; }
    const end = this.raw[this.raw.length - 1].s, start = this.k || Math.min(this.back, end * 0.3), list: Section[] = [], p = { ...this.raw[0] };
    // The middle line, rounded: every point is an average over the metres before and after it.
    const round = (s: number) => {
      const w = Math.min(SOFT, s, end - s), n = Math.ceil(w); let x = 0, z = 0, side = 0, sum = 0;
      for (let i = -n; i <= n; i++) { const u = n ? i / (n + 1) : 0, g = 1 + Math.cos(Math.PI * u); this.along(s + u * w, p); x += p.x * g; z += p.z * g; side += p.side * g; sum += g; }
      this.along(s, p); return { x: x / sum, z: z / sum, side: side / sum, y: p.y, road: p.road };
    };
    if (this.ended && end <= start + PIECE + OPEN + TURN) { // the place for the loop with the fewest kerbs in it
      let best = Infinity; const first = this.back;
      for (let b = BACK; b <= TURN && (b === BACK || end - b > start); b += 1.5) {
        const q = round(Math.max(0, end - b)), a = round(Math.max(0, end - b - 0.5)), l = Math.hypot(q.x - a.x, q.z - a.z) || 1, ux = (q.x - a.x) / l, uz = (q.z - a.z) / l, r = Math.max(1.3, q.side); let cost = b * 0.05;
        for (let t = 0; t <= Math.PI; t += Math.PI / 8) for (const w of [r - this.half, r + this.half]) { const c = Math.cos(t) * w, f = Math.sin(t) * w; if (!this.asphalt.at(q.x - uz * c + ux * f, q.z + ux * c + uz * f, q.y, w)) cost++; }
        if (cost < best) { best = cost; this.back = b; }
      }
      if (end * 0.3 < this.back && !this.k) this.back = Math.min(first, end * 0.3);
    }
    const done = this.ended && end - this.back <= start + PIECE + OPEN, stop = done ? end - this.back : Math.min(end - SOFT - 1, start + PIECE);
    for (let s = start; s <= stop; s++) {
      const q = round(s), a = round(Math.max(0, s - 0.5)), b = round(Math.min(end, s + 0.5)), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; // to the right
      const c: Section = { x: q.x, y: q.y, z: q.z, nx, nz, want: q.side, road: q.road, runs: this.section(q.x, q.y, q.z, nx, nz), lo: -REACH, hi: REACH, o: q.side, tie: false }; if (this.guides.length) this.steer(s, c, round); list.push(c);
    }
    if (list.length) { this.choose(list); this.relax(list); }
    const keep = done ? list.length : Math.max(1, list.length - OPEN);
    for (let i = 0; i < Math.min(keep, list.length); i++) { const q = list[i]; this.add(q.x + q.nx * q.o, q.y, q.z + q.nz * q.o, q.nz, -q.nx, q.road, !this.k && !i); this.last = q.o; }
    this.k = start + keep;
    if (done) { this.fresh(); return; }
    const old = this.raw.findIndex(r => r.s > this.k - SOFT - 6) - 1; if (old > 0) { const s = Math.floor(this.raw[old].s); this.raw.splice(0, old); for (const r of this.raw) r.s -= s; this.k -= s; this.from = 0; this.seen -= old; this.guides = this.guides.filter(g => g.out + 25 > this.k); for (const g of this.guides) { g.s -= s; g.out -= s; } }
  }

  private fresh() { this.raw = []; this.k = 0; this.last = NaN; this.ended = false; this.from = this.seen = 0; this.guides = []; }

  /** Where one can drive across the street: [from, to], metres to the right. */
  private section(x: number, y: number, z: number, nx: number, nz: number) {
    const runs: number[][] = []; let on = false;
    for (let o = -REACH; o <= REACH; o += FINE) { const free = this.asphalt.at(x + nx * o, z + nz * o, y, o); if (free && !on) runs.push([o - FINE / 2, o]); if (free) runs[runs.length - 1][1] = o + FINE / 2; on = free; }
    return runs.filter(r => r[1] - r[0] > 1.2);
  }

  /** On which side of the islands to pass: the way as a whole counts, so that nobody changes sides in the middle of one. */
  private choose(list: Section[]) {
    const room = this.half + 0.25; let before: { cost: number; o: number; a: number; b: number }[] = Number.isNaN(this.last) ? [{ cost: 0, o: list[0].want, a: -REACH, b: REACH }] : [{ cost: 0, o: this.last, a: this.last - 0.7, b: this.last + 0.7 }];
    const steps = list.map(q => {
      let options = q.runs.map(([a, b]) => { const lo = a + room, hi = b - room, tight = lo > hi, mid = (a + b) / 2, o = tight ? mid : Math.min(hi, Math.max(lo, q.want));
        // Not enough room is bad, and so is the half of those who come the other way: an island in the middle is passed on the right.
        return { a, b, lo: tight ? mid : lo, hi: tight ? mid : hi, o, pain: (tight ? (lo - hi) * 4 : 0) + (q.want > 0.5 ? 4 * Math.max(0, room - o) : 0), cost: 0, from: 0 }; }).filter(r => Math.abs(r.o - q.want) < 7);
      if (!options.length) options = [{ a: -REACH, b: REACH, lo: -REACH, hi: REACH, o: q.want, pain: 0, cost: 0, from: 0 }]; // no asphalt drawn: the line has to do
      // Nobody can cross over from one side of an island to the other.
      for (const r of options) { r.cost = Infinity; before.forEach((b, i) => { const c = b.cost + 2 * Math.max(0, Math.abs(r.o - b.o) - 0.6) + (Math.min(r.b, b.b) - Math.max(r.a, b.a) < 1 ? 60 : 0); if (c < r.cost) { r.cost = c; r.from = i; } }); r.cost += Math.abs(r.o - q.want) + r.pain; }
      before = options; return options;
    });
    let i = 0; before.forEach((b, j) => { if (b.cost < before[i].cost) i = j; });
    for (let k = list.length - 1; k >= 0; k--) { const r = steps[k][i]; Object.assign(list[k], { lo: r.lo, hi: r.hi, o: r.o }); i = r.from; }
  }

  /** Makes one smooth line of it that keeps off the kerbs. */
  private relax(list: Section[]) {
    const n = list.length, at = (i: number) => list[Math.min(n - 1, Math.max(0, i))];
    const lo = list.map((_, i) => Math.max(at(i - 1).lo, at(i).lo, at(i + 1).lo)), hi = list.map((_, i) => Math.min(at(i - 1).hi, at(i).hi, at(i + 1).hi));
    list.forEach((q, i) => { if (lo[i] > hi[i]) { lo[i] = q.lo; hi[i] = q.hi; } if (q.tie && q.want + 0.3 > lo[i] && q.want - 0.3 < hi[i]) { lo[i] = Math.max(lo[i], q.want - 0.3); hi[i] = Math.min(hi[i], q.want + 0.3); } }); // near a stop line exactly in the lane
    for (let round = 0; round < 100; round++) for (let i = 0; i < n; i++) {
      const q = list[i], a = i ? list[i - 1].o : Number.isNaN(this.last) ? q.o : this.last, b = i < n - 1 ? list[i + 1].o : q.o;
      q.o = Math.min(hi[i], Math.max(lo[i], q.o + 0.8 * ((a + b) / 2 - q.o) + 0.012 * (q.want - q.o)));
    }
  }

  /** Adds a point with its direction; after a turn in a dead end the gap is closed by a loop. */
  private add(x: number, y: number, z: number, dx: number, dz: number, road: Road, turn: boolean) {
    const { marks } = this, l = marks[marks.length - 1]; if (!l) { marks.push({ x, y, z, s: 0, top: 99, road }); return; }
    if (turn && marks.length > 1) {
      const b = marks[marks.length - 2], e = Math.hypot(l.x - b.x, l.z - b.z) || 1, ux = (l.x - b.x) / e, uz = (l.z - b.z) / e, h = Math.max(2, Math.hypot(x - l.x, z - l.z) * 0.67), n = 10;
      for (let i = 1; i < n; i++) { const t = i / n, r = 1 - t, A = r * r * r, B = 3 * r * r * t, C = 3 * r * t * t, D = t * t * t; this.put(A * l.x + B * (l.x + ux * h) + C * (x - dx * h) + D * x, l.y + (y - l.y) * t, A * l.z + B * (l.z + uz * h) + C * (z - dz * h) + D * z, road); }
    } else if ((x - l.x) * dx + (z - l.z) * dz < 0.2) return; // on the inside of a sharp corner the points would run backwards
    this.put(x, y, z, road);
  }

  private put(x: number, y: number, z: number, road: Road) {
    const { marks } = this, l = marks[marks.length - 1], d = Math.hypot(x - l.x, z - l.z); if (d < 0.05) return;
    const n = marks.push({ x, y, z, s: l.s + d, top: 99, road }), b = marks[n - 3], a = marks[n - 5]; if (!a) return;
    let turn = Math.atan2(x - b.x, z - b.z) - Math.atan2(b.x - a.x, b.z - a.z); turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    b.top = Math.max(2.2, Math.sqrt(2.6 * (l.s + d - a.s) / 2 / Math.max(0.01, turn)));
  }
}
