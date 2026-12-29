/**
 * Who goes first where the ways of two cars meet, and how far each may go before somebody stands in its way. The ways are planned ahead (see
 * lane.ts), so the place where two of them come too close is known exactly, and also that oncoming cars in their own lanes never meet.
 */
import type { Lane, Place } from './lane';
import type { Road } from './world';

/** `held`: it waits for a bike; `on`: it is in the streets at all. */
export interface Mover { on: boolean; lane: Lane; held: number; speed: number; x: number; y: number; z: number; dx: number; dz: number }
interface Size { L: number; W: number; axles: [number, number] }

const N = 64, VIEW = 45; // one point per metre of way, kept in rings; how far ahead ways are compared
const SIDE = 0.1, ACROSS = 0.4; // room between cars that drive side by side, and what is added where one crosses in front of the other
const SWING = 1.1; // so much more room at most for the ends of a long vehicle in a bend
const TAIL = 4; // metres of a bus behind its last axle, and one more
const BRAKE = 3, GAP = 2; // comfortable braking, m/s², and the distance in a queue
const RANK: Record<string, number> = { primary: 3, secondary: 2, tertiary: 1 };

/** The way of a car, in points a metre apart from `lo` to `hi`, metres along its lane; `w` is half the width it needs there. */
class Path {
  readonly x = new Float32Array(N); readonly y = new Float32Array(N); readonly z = new Float32Array(N); readonly u = new Float32Array(N); readonly v = new Float32Array(N); readonly w = new Float32Array(N);
  lo = 0; hi = NaN; box = [0, 0, 0, 0]; readonly half: number; readonly widest: number; private swing: number;
  constructor(size: Size) { this.half = size.L / 2; const a = (size.axles[0] - size.axles[1]) / 2; this.swing = Math.max(0, this.half * this.half - a * a) / 2; this.widest = size.W + SWING; this.wide = size.W; }
  readonly wide: number;
  extend(lane: Lane, out: Place) {
    const { x, y, z, u, v, w } = this, end = Math.floor(Math.min(lane.s + VIEW, lane.end)); this.lo = Math.ceil(lane.s - this.half);
    if (Number.isNaN(this.hi)) this.hi = this.lo - 3; if (this.hi >= end) return;
    while (this.hi < end) {
      const s = ++this.hi, i = s & N - 1, h = s - 1 & N - 1, g = s - 3 & N - 1; lane.point(s - lane.s, out); x[i] = out.x; y[i] = out.y; z[i] = out.z;
      const dx = out.x - x[h], dz = out.z - z[h], l = Math.hypot(dx, dz) || 1; u[i] = dx / l; v[i] = dz / l;
      // The ends of a long bus swing out in a bend.
      w[i] = this.wide + Math.min(SWING, this.swing * Math.abs(u[i] * v[g] - v[i] * u[g]) / 3);
      // Its tail is still beside the straight piece before the bend when it swings out: whoever stands there needs the room too.
      if (this.half > 3.5) for (let k = 1; k <= TAIL; k++) { const j = s - k & N - 1; if (w[j] < w[i]) w[j] = w[i]; }
    }
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let s = this.lo; s <= end; s++) { const i = s & N - 1; if (x[i] < a) a = x[i]; if (x[i] > c) c = x[i]; if (z[i] < b) b = z[i]; if (z[i] > d) d = z[i]; }
    const { box } = this; box[0] = a; box[1] = b; box[2] = c; box[3] = d;
  }
}

/**
 * Two cars whose ways come too close: from a0 to a1 on the way of the first, b0 to b1 on that of the second. `merge`: 1 if both go on
 * the same way from there, 2 if they already do, 0 if one crosses or comes towards the other; `first`: which of them goes first (0 or 1, -1: open); `keep`: seconds for which that stays so; `past`: seconds for which the car `ghost` looks past the other.
 */
interface Pair { i: number; j: number; on: boolean; merge: number; a0: number; a1: number; b0: number; b1: number; first: number; keep: number; ghost: number; past: number }

export class GiveWay {
  /** How fast each car may go for the sake of the others. */
  readonly cap: Float32Array;
  /** Where a car has to wait before a red light, metres along its lane: nobody lets it go first at what comes after that. */
  readonly halt: Float32Array;
  private paths: Path[]; private pairs: Pair[] = []; private frame = 0; private spot: Place = { x: 0, y: 0, z: 0 };
  // For whom each car waits, in which pair, and whether that one stands in its way or only goes first; how long it has stood; where its front has to stop.
  private by: Int32Array; private pair: (Pair | null)[]; private body: Uint8Array; private stood: Float32Array; private stop: Float32Array; private next: Float32Array;

  constructor(private cars: Mover[], sizes: Size[]) {
    const n = cars.length; this.paths = sizes.map(s => new Path(s)); this.cap = new Float32Array(n); this.halt = new Float32Array(n).fill(1e9); this.by = new Int32Array(n); this.pair = Array(n).fill(null); this.body = new Uint8Array(n);
    this.stood = new Float32Array(n); this.stop = new Float32Array(n).fill(1e9); this.next = new Float32Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) this.pairs.push({ i, j, on: false, merge: 0, a0: 0, a1: 0, b0: 0, b1: 0, first: -1, keep: 0, ghost: -1, past: 0 });
  }

  /** Forgets everything about a car that was taken away or begins somewhere else. */
  reset(i: number) {
    this.paths[i].hi = NaN; this.by[i] = -1; this.stood[i] = 0; this.stop[i] = this.next[i] = 1e9; this.cap[i] = 99;
    for (const p of this.pairs) if (p.i === i || p.j === i) { p.on = false; p.first = -1; p.keep = p.past = 0; p.ghost = -1; }
  }

  update(dt: number) {
    const { cars, paths, cap, by, stood, stop, next } = this; this.frame++; cap.fill(99); by.fill(-1); next.fill(1e9);
    cars.forEach((c, i) => { if (c.on) paths[i].extend(c.lane, this.spot); });
    for (let n = 0; n < this.pairs.length; n++) {
      const p = this.pairs[n], a = cars[p.i], b = cars[p.j]; if (!a.on || !b.on) continue; const dx = a.x - b.x, dz = a.z - b.z;
      if (dx * dx + dz * dz > 8100) { p.on = false; p.first = -1; continue; }
      // The ways stay as they are planned, only their far ends grow: now and then is enough.
      if ((this.frame + n) % 8 === 0) { this.meet(p); if (!p.on) { p.first = -1; p.past = 0; } }
      if (!p.on) continue;
      p.keep -= dt; p.past -= dt;
      if (a.lane.s - paths[p.i].half > p.a1 || b.lane.s - paths[p.j].half > p.b1) { p.on = false; p.first = -1; p.past = 0; continue; }
      this.settle(p);
      this.follow(p, p.i, p.j); this.follow(p, p.j, p.i); this.yield(p);
    }
    stop.set(next);
    cars.forEach((c, i) => { stood[i] = c.speed < 0.3 && by[i] >= 0 && !this.bike(i) ? stood[i] + dt : 0; });
    if (this.frame % 8 === 0) this.untie();
  }

  /** Whether somebody at a point is in the way of a car within so many metres from its middle, also round a bend. */
  meets(i: number, x: number, z: number, reach: number) {
    const c = this.cars[i], P = this.paths[i]; if (Math.abs(x - c.x) > reach || Math.abs(z - c.z) > reach) return false;
    for (let s = Math.ceil(c.lane.s + P.half * 0.7); s <= Math.min(P.hi, c.lane.s + reach); s++) { const k = s & N - 1; if (Math.hypot(P.x[k] - x, P.z[k] - z) < P.w[k] + 0.5) return true; }
    return false;
  }

  /** Metres of way between the front of a car and the line from (ax, az) to (bx, bz); -1 if the car stands on that line, Infinity if it does not come there within `reach`. */
  before(i: number, ax: number, az: number, bx: number, bz: number, reach: number) {
    const P = this.paths[i], c = this.cars[i], front = c.lane.s + P.half, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    for (let s = Math.ceil(c.lane.s - P.half); s <= Math.min(P.hi, front + reach); s++) {
      const k = s & N - 1, x = P.x[k], z = P.z[k], t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < P.w[k] + 0.4) return s < front ? -1 : s - front;
    }
    return Infinity;
  }

  /** Whether the row of cars in which this one waits ends at a bike: then nobody may lose patience. */
  private bike(i: number) { for (let n = 0; n < 24 && i >= 0; n++) { if (this.cars[i].held) return true; i = this.by[i]; } return false; }

  /** Finds the first place where the two ways come too close to each other. */
  private meet(p: Pair) {
    const P = this.paths[p.i], Q = this.paths[p.j], far = P.widest + Q.widest + SIDE + ACROSS, A = P.box, B = Q.box; p.on = false;
    if (A[0] > B[2] + far || B[0] > A[2] + far || A[1] > B[3] + far || B[1] > A[3] + far) return;
    let first = 0, last = 0, against = false;
    for (let a = P.lo; a <= P.hi; a++) {
      const i = a & N - 1, x = P.x[i], z = P.z[i]; if (x < B[0] - far || x > B[2] + far || z < B[1] - far || z > B[3] + far) { if (p.on && a > p.a1 + 2) break; continue; }
      let best = 99, dot = 0;
      for (let b = Q.lo; b <= Q.hi;) {
        const j = b & N - 1, d = Math.hypot(x - Q.x[j], z - Q.z[j]); if (d > far + 1) { b += Math.floor(d - far); continue; } // the points are a metre apart
        if (d < P.w[i] + Q.w[j] + SIDE + ACROSS * Math.abs(P.u[i] * Q.v[j] - P.v[i] * Q.u[j]) && Math.abs(P.y[i] - Q.y[j]) < 2.5) {
          if (!p.on) { p.on = true; p.a0 = p.a1 = a; p.b0 = p.b1 = b; } if (b < p.b0) p.b0 = b; if (b > p.b1) p.b1 = b; p.a1 = a;
          const same = P.u[i] * Q.u[j] + P.v[i] * Q.v[j]; if (same < -0.5) against = true; if (d < best) { best = d; dot = same; }
        }
        b++;
      }
      if (best < 99) { if (a === p.a0) first = dot; last = dot; } else if (p.on && a > p.a1 + 2) break;
    }
    // Someone who turns round in a dead end comes back on the same narrow street: that is no merging.
    // Two lanes beside each other that become one further on: they merge there, however small the angle.
    const beside = p.on && p.a0 > P.lo + 1 && p.b0 > Q.lo + 1 && last > 0.5;
    p.merge = first > 0.5 && !beside ? 2 : last > 0.5 && !against ? 1 : 0;
  }

  /** Seconds to drive so far. */
  private time(d: number, v: number, top: number) { if (d <= 0) return 0; const up = Math.max(0, top - v) / BRAKE, way = (v + top) / 2 * up; return d < way ? (Math.sqrt(v * v + 2 * BRAKE * d) - v) / BRAKE : up + (d - way) / Math.max(top, v); }

  /** Decides who goes first, and stays with it unless there is a good reason. */
  private settle(p: Pair) {
    const { cars, paths, stood, stop } = this, a = cars[p.i], b = cars[p.j], ha = paths[p.i].half, hb = paths[p.j].half;
    const da = p.a0 - a.lane.s - ha, db = p.b0 - b.lane.s - hb, ina = da < -0.7, inb = db < -0.7; // how far to the place, and who is there already
    const ra = this.halt[p.i] < p.a0 + 1 && !ina, rb = this.halt[p.j] < p.b0 + 1 && !inb; if (ra !== rb) { p.first = ra ? 1 : 0; return; }
    if (p.keep > 0 && p.first >= 0) return;
    if (ina && inb) { if (p.first < 0) p.first = da < db ? 0 : 1; return; }
    if (ina || inb) { p.first = ina ? 0 : 1; return; }
    const late = (d: number, v: number) => d < v * v / 14, la = late(da, a.speed), lb = late(db, b.speed); // too late to stop
    if (la !== lb) { p.first = la ? 0 : 1; return; }
    const ta = this.time(da, a.speed, 10), tb = this.time(db, b.speed, 10);
    if (p.first < 0) { const r = this.rank(a.lane.road) - this.rank(b.lane.road); p.first = r ? (r > 0 ? 0 : 1) : Math.abs(ta - tb) > 0.3 ? (ta < tb ? 0 : 1) : 0; }
    if (la) return;
    // The other one may go before if there is clearly time, if the first cannot go or would come to stand in the way, or if it has waited long enough.
    const f = p.first, w = 1 - f, F = f ? p.j : p.i, O = f ? p.i : p.j, way = f ? p.a1 - a.lane.s + ha : p.b1 - b.lane.s + hb, stuck = (k: number, end: number) => stop[k] < end + 2 * paths[k].half;
    const clear = this.time(p.merge ? (f ? da : db) + 2 * paths[O].half + 3 : way, cars[O].speed, 7) + (p.merge ? 2.5 : 1.2), blocked = (cars[F].speed < 0.5 && (cars[F].held > 0 || (this.by[F] >= 0 && this.by[F] !== O)));
    const full = !p.merge && stuck(F, f ? p.b1 : p.a1) && !stuck(O, f ? p.a1 : p.b1);
    if (clear < (f ? tb : ta) || blocked || full || stood[O] > 8 + stood[F]) { p.first = w; p.keep = 1.5; }
  }
  private rank(r: Road) { return RANK[r.k] ?? 0; }

  /** The car that does not go first stops before the place, until the other has left it, or drives ahead of it on the same way. */
  private yield(p: Pair) {
    const w = 1 - p.first, O = w ? p.j : p.i, F = w ? p.i : p.j, c = this.cars[O], s = c.lane.s + this.paths[O].half, start = w ? p.b0 : p.a0, d = start - s; if (d < -0.7 || (p.past > 0 && p.ghost === O)) return;
    if (p.merge && this.cars[F].lane.s > (w ? p.a0 : p.b0) + (p.merge > 1 ? 0 : this.paths[F].half)) return;
    this.limit(O, Math.sqrt(2 * BRAKE * Math.max(0, d)), F, p, 0);
  }

  private limit(i: number, v: number, by: number, p: Pair, body: number) { if (v >= this.cap[i]) return; this.cap[i] = v; this.by[i] = by; this.pair[i] = p; this.body[i] = body; }

  /** Car `i` stops behind car `j` where that one is now, if it is in the way of `i`, or follows it. */
  private follow(p: Pair, i: number, j: number) {
    if (p.past > 0 && p.ghost === i) return;
    const c = this.cars[i], o = this.cars[j], P = this.paths[i], Q = this.paths[j], front = c.lane.s + P.half, reach = c.speed * c.speed / (2 * BRAKE) + 8;
    const rx = o.x - c.x, rz = o.z - c.z, most = reach + P.half + Q.half + 2; if (rx * rx + rz * rz > most * most) return;
    let old = 9;
    for (let s = Math.ceil(front - P.wide); s <= Math.min(P.hi, front + reach); s++) {
      const k = s & N - 1, x = P.x[k] - o.x, z = P.z[k] - o.z, f = Math.max(0, Math.abs(x * o.dx + z * o.dz) - Q.half), r = Math.max(0, Math.abs(x * o.dz - z * o.dx) - Q.wide), d = Math.hypot(f, r) - P.w[k] - SIDE;
      if (d > 0) { old = d; continue; }
      const at = old < 9 ? s - 1 + old / (old - d) : s, gap = at + P.wide - front, u = Math.max(0, o.speed * (o.dx * P.u[k] + o.dz * P.v[k]));
      if (o.speed < 1) this.next[i] = Math.min(this.next[i], at + P.wide - GAP);
      this.limit(i, gap > GAP ? Math.sqrt(u * u + 2 * BRAKE * (gap - GAP)) : u * Math.max(0, gap / GAP), j, p, 1); return;
    }
  }

  /** Cars that wait for each other in a ring would do so forever: one of them goes. */
  private untie() {
    const { cars, by, stood, body, pair } = this;
    for (let i = 0; i < cars.length; i++) {
      if (stood[i] < 0.6) continue;
      let k = by[i], n = 0, pick = body[i] ? -1 : i; while (k >= 0 && k !== i && stood[k] >= 0.6 && n++ < 12) { if (!body[k] && pick < 0) pick = k; k = by[k]; }
      if (k === i) { // rather one that only lets somebody go first than one that has to look past somebody
        const c = pick < 0 ? i : pick, p = pair[c]!; stood[c] = 0;
        if (pick < 0) { p.ghost = c; p.past = 4; } else for (const q of this.pairs) if (q.on && (q.i === c || q.j === c)) { q.first = q.i === c ? 0 : 1; q.keep = 4; }
      } else if (stood[i] > 20 && body[i]) { pair[i]!.ghost = i; pair[i]!.past = 4; }
    }
  }
}
