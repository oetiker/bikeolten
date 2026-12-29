/**
 * People on foot and the streets with cars: where the pavement is, and how somebody gets to the other side. Walkers follow the lines of the
 * map (life.ts); a few metres before their way would lead onto a carriageway it is taken over here: along the kerb to the best place, stop,
 * look, wait until it is free, straight across. Nothing is stored for the streets but an index of their pieces; the kerbs are read from the
 * picture of the ground where somebody walks, so it works wherever tiles are loaded.
 */
import type { GiveWay, Mover } from './giveway';
import { Follower, type Net, type Scout, type Streets } from './net';
import type { People } from './people';
import type { Signals, Walk } from './signals';
import type { Road, World } from './world';

const { hypot, abs, min, max, floor, ceil, sqrt, sign } = Math;
type Person = People['all'][number];
type Way = ReturnType<Follower['step']>;
/** A bicycle: of the game (heading `h`, speed `v`), as in cyclists.ts. */
interface Bike { x: number; y: number; z: number; h: number; v: number; still?: unknown }

const CELL = 32, STEP = 0.6, AHEAD = 15, ACT = 8; // metres: index of the streets, samples of the way ahead, how far they go, and from where on one goes to the kerb
const ZEBRA = 50, PATIENCE = 15; // metres of detour to a zebra, seconds before one gives up and turns round
const EASE = 1.5; // m/s²: a second from walking to standing
const LOOKS = [1.15, -1.15, 0.9, 0]; // left, right, left again, ahead

/** A street that was chosen at an end before the walker gets there, and the side to walk on. */
interface Turn { from: Road; at: number; way: number; road: Road; i: number; dir: number; side: number }
/** What a piece of a way is: beside the carriageway (0), over it (1), over it at a zebra (2). */
type Hop = 0 | 1 | 2;
/** A way off the line: points [x, y, z, ...]; `hop` says which pieces lie on the carriageway, `zebra` whether one of them is at a zebra. Afterwards the walker goes on at `after` on the side `side`; whoever gives up goes back to `before`. */
interface Act { path: number[]; hop: Hop[]; k: number; wait: number; going: boolean; zebra: boolean; after: Follower; side: number; before: Follower;
  /** The lights of the crossing, looked up for piece `at`. */
  lamp?: { at: number; w: Walk | null } }

/** What a walker intends. It stands between the walker and the net of streets, so that a turn is known before it comes. */
export class Plan {
  turns: Turn[] = []; act: Act | null = null;
  /** Metres until the way ahead is looked at again; seconds during which nobody changes sides just so, and since when it turned round for want of a way. */
  left = 0; rest = 0; failed = 0;
  /** Metres a second. It changes by a stride or two, never at once: the legs follow it. */
  pace = 0;
  /** The same along the line, to catch up or wait, and across it. */
  along = 0; across = 0;
  ease(was: number, want: number, dt: number) { return was + max(-2 * dt, min(2 * dt, want - was)); }
  /** Comes to a stand first, then goes back. */
  turning = false;
  speed(want: number, dt: number) { this.pace += max(-EASE * dt, min(EASE * dt, want - this.pace)); return this.pace; }
  constructor(private net: Net) {}
  shut(r: Road, i: number, j: number) { return this.net.shut(r, i, j); }
  next(f: Scout) {
    const { road, dir } = f, at = min(road.p.length / 3 - 1, max(0, f.i)), t = this.turns.find(t => t.from === road && t.at === at && t.way === dir);
    if (t) { f.road = t.road; f.i = t.i; f.dir = t.dir; return; }
    this.net.next(f); this.turns.push({ from: road, at, way: dir, road: f.road, i: f.i, dir: f.dir, side: 0 }); if (this.turns.length > 16) this.turns.shift();
  }
  /** The walker has got onto a road; the side it wants there, 0 if that is open. */
  passed(road: Road, dir: number) { let n = this.turns.length - 1; while (n >= 0 && (this.turns[n].road !== road || this.turns[n].dir !== dir)) n--; const s = n < 0 ? 0 : this.turns[n].side; this.turns.splice(0, n + 1); return s; }
  reset() { this.turns.length = 0; this.act = null; this.left = this.rest = this.failed = this.pace = this.along = this.across = 0; this.turning = false; }
}
export interface Walker { on: boolean; f: Follower; pace: number; side: number; plan: Plan }

const copy = (f: Follower, plan: Plan) => { const g = new Follower(f.road, plan as unknown as Net); g.i = f.i; g.dir = f.dir; g.t = f.t; return g; };
/** Turned round on the spot. */
const flip = (f: Follower) => { const p = f.road.p, a = f.i * 3, b = (f.i + f.dir) * 3; f.t = p[b] === undefined ? 0 : max(0, hypot(p[b] - p[a], p[b + 2] - p[a + 2]) - f.t); if (p[b] !== undefined) f.i += f.dir; f.dir = -f.dir; return f; };
/** Distance from a point to a line between two others. */
const gap = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return hypot(ax + dx * t - x, az + dz * t - z); };

export class Crossing {
  /** Metres beside the line where one walks (0 or more), whether that is beside the carriageway, and whether there is no kerb because another street comes in. */
  readonly edge = { off: 0, kerb: 0, pave: false, mouth: false };
  /** What happened, for the tests. */
  readonly count = { hops: 0, zebra: 0, links: 0, gaveUp: 0, turned: 0, detours: 0 };
  private x0 = 1e9; private z0 = 1e9; private nx = 0; private first: Int32Array; private list: Int32Array;
  signals: Signals | null = null;
  private active: { act: Act; w: Person }[] = []; private bikes: readonly Bike[] = [];
  private me = { x: 1e9, y: 0, z: 0, dx: 0, dz: 0, v: 0 };

  constructor(private world: World, private streets: Streets, private people: People, private cars: (Mover & { calm: number })[], private giveway: GiveWay, readonly isCar: (r: Road) => boolean, private rnd: () => number) {
    let x1 = -1e9, z1 = -1e9; const { roads } = world.data;
    for (const { p } of roads) for (let i = 0; i < p.length; i += 3) { this.x0 = min(this.x0, p[i]); this.z0 = min(this.z0, p[i + 2]); x1 = max(x1, p[i]); z1 = max(z1, p[i + 2]); }
    this.x0 -= 16; this.z0 -= 16; this.nx = ceil((x1 + 16 - this.x0) / CELL); const nz = ceil((z1 + 16 - this.z0) / CELL), first = this.first = new Int32Array(this.nx * nz + 1);
    const each = (f: (cell: number, seg: number) => void) => { for (const r of roads) if (isCar(r) && !r.t) for (let i = 0, s = r.p.length > 3 ? streets.seg(r, 0, 1) : 0; i + 5 < r.p.length; i += 3, s++) {
      const { p } = r, a = floor((min(p[i], p[i + 3]) - 10 - this.x0) / CELL), b = floor((max(p[i], p[i + 3]) + 10 - this.x0) / CELL), c = floor((min(p[i + 2], p[i + 5]) - 10 - this.z0) / CELL), d = floor((max(p[i + 2], p[i + 5]) + 10 - this.z0) / CELL);
      for (let v = max(0, c); v <= min(nz - 1, d); v++) for (let u = max(0, a); u <= min(this.nx - 1, b); u++) f(v * this.nx + u, s);
    } };
    each(c => first[c + 1]++); for (let i = 1; i < first.length; i++) first[i] += first[i - 1]; const fill = first.slice(); this.list = new Int32Array(first[first.length - 1]); each((c, s) => { this.list[fill[c]++] = s; });
  }

  /** The piece of a street with cars within whose width (and `more` metres) a place lies, -1 for none. */
  private street(x: number, y: number, z: number, more: number): number {
    const u = floor((x - this.x0) / CELL), c = floor((z - this.z0) / CELL) * this.nx + u; if (u < 0 || u >= this.nx || !(c >= 0 && c < this.first.length - 1)) return -1; let best = more, hit = -1;
    for (let n = this.first[c]; n < this.first[c + 1]; n++) {
      const s = this.list[n], { r, i } = this.streets.at(s), { p } = r, k = i * 3, dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], t = max(0, min(1, ((x - p[k]) * dx + (z - p[k + 2]) * dz) / (dx * dx + dz * dz || 1)));
      const d = hypot(p[k] + dx * t - x, p[k + 2] + dz * t - z) - (r.wide[i] * (1 - t) + r.wide[i + 1] * t) / 2; if (d < best && abs(p[k + 1] + (p[k + 4] - p[k + 1]) * t - y) < 1.6) { best = d; hit = s; }
    }
    return hit;
  }

  /** Whether a place is part of a carriageway. The cobbled lanes of the old town have no kerb: there everybody walks as they like. */
  lane(x: number, y: number, z: number) {
    const d = this.world.deck(x, z, y + 0.5), deck = d !== null && abs(d - y) < 1.2; // the picture of the ground shows what is below a bridge
    return (deck || (this.world.asphalt(x, z) && !this.world.cobbled(x, z))) && this.street(x, y, z, deck ? 0 : 2.6) >= 0;
  }

  /** Whether one can stand at a place next to a street at height `y`. */
  private firm(x: number, y: number, z: number, off = 0) { return !this.world.blocked(x, z) && abs(this.people.ground({ x, y, z } as Way) - y) < 0.35 + 0.08 * off; }

  /** Finds where to walk at one side (1 right, -1 left) of a street; `spread`, 0 to 0.5, keeps people apart. The result is in `edge`. */
  beside(p: Way, side: number, spread: number) {
    const e = this.edge, nx = -p.dz * side, nz = p.dx * side, h = p.w / 2, at = (o: number) => this.lane(p.x + nx * o, p.y, p.z + nz * o); let k = max(0.4, h - 1.5); e.mouth = false; e.pave = false;
    while (k < h + 3.4 && (at(k) || at(k + 1))) k += 0.25; // a strip between two carriageways is no pavement
    if (k >= h + 3.4) { e.mouth = true; e.kerb = h; e.off = h + 0.5 + spread; return e; }
    let best = 0; for (const o of [0.35, 0.65, 1, 1.35]) { if (o > 0.7 + spread * 1.3) break; if (!this.firm(p.x + nx * (k + o), p.y, p.z + nz * (k + o), k)) break; best = o; }
    e.kerb = k; e.pave = best > 0; e.off = best ? k + best : max(0.4, k - 0.35);
    if (!best) while (e.off > 0.6 && this.world.blocked(p.x + nx * e.off, p.z + nz * e.off)) e.off -= 0.25;
    return e;
  }

  /** Whether one can walk straight from one place to another without a carriageway, wall or step in between. */
  private open(ax: number, ay: number, az: number, bx: number, by: number, bz: number, lanes = false) {
    const n = ceil(hypot(bx - ax, bz - az) / 0.6); let h = this.people.ground({ x: ax, y: ay, z: az } as Way);
    for (let i = 1; i <= n; i++) { const k = i / n, x = ax + (bx - ax) * k, z = az + (bz - az) * k, g = this.people.ground({ x, y: ay + (by - ay) * k, z } as Way); if (abs(g - h) > 0.25 || this.world.blocked(x, z) || (!lanes && i < n && this.lane(x, g, z))) return false; h = g; }
    return true;
  }

  /** The street whose middle line one passes on the way from one place to another, -1 for none. */
  private between(ax: number, y: number, az: number, bx: number, bz: number) {
    for (const [x, z] of [[(ax + bx) / 2, (az + bz) / 2], [ax, az], [bx, bz]]) {
      const c = floor((z - this.z0) / CELL) * this.nx + floor((x - this.x0) / CELL); if (!(c >= 0 && c < this.first.length - 1)) continue;
      for (let n = this.first[c]; n < this.first[c + 1]; n++) {
        const s = this.list[n], { r, i } = this.streets.at(s), { p } = r, k = i * 3, cx = p[k], cz = p[k + 2], dx = p[k + 3] - cx, dz = p[k + 5] - cz; if (abs(p[k + 1] - y) > 2.5) continue;
        const side = (u: number, v: number) => (u - cx) * dz - (v - cz) * dx, a = side(ax, az), b = side(bx, bz); if (a * b >= 0) continue;
        const q = (u: number, v: number) => (u - ax) * (bz - az) - (v - az) * (bx - ax); if (q(cx, cz) * q(p[k + 3], p[k + 5]) <= 0) return s;
      }
    }
    return -1;
  }

  /** Straight across from the kerb at (x, z) in the direction (ux, uz): the points where one waits, stands on an island, and arrives; empty where that does not work. */
  private across(x: number, y: number, z: number, ux: number, uz: number, seg: number): number[] {
    const { r, i } = this.streets.at(seg), { p } = r, k = i * 3, dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], l = hypot(dx, dz) || 1, half = r.wide[i] / 2, c = (o: number) => ((x + ux * o - p[k]) * dz - (z + uz * o - p[k + 2]) * dx) / l;
    const from = c(0), out = [x, y, z], d = 0.4; let h = y, dry = -1, wet = false, end = 0;
    for (let o = d; o < half * 2 + 9; o += d) {
      const px = x + ux * o, pz = z + uz * o, g = this.people.ground({ x: px, y: h, z: pz } as Way); if (this.world.blocked(px, pz) || abs(g - h) > 0.25) break; h = g;
      if (this.lane(px, h, pz)) { if (dry >= 0 && wet && o - dry >= 1.8) out.push(x + ux * (dry + 0.4), h, z + uz * (dry + 0.4), x + ux * (o - 0.6), h, z + uz * (o - 0.6)); dry = -1; wet = true; continue; }
      if (dry < 0) dry = o; const now = c(o);
      if (wet && now * from < 0 && (abs(now) > half - 0.7 || o - dry > 3)) { end = o; if (o - dry >= 0.4) break; }
    }
    if (!end) return []; out.push(x + ux * end, h, z + uz * end); return out;
  }

  /** Along the kerb of a street from one place to another, over the mouths of side streets as well: the points in between and what the pieces are, null where it is not free. */
  private kerbway(a: number[], b: number[], seg: number): { p: number[]; hop: Hop[] } | null {
    if (hypot(a[0] - b[0], a[2] - b[2]) < 0.8 || this.open(a[0], a[1], a[2], b[0], b[1], b[2])) return { p: [], hop: [0] };
    const { r, i } = this.streets.at(seg), { p } = r, on = (q: number[]) => { let best = 1e9, n = 0, t = 0; for (let j = max(0, i - 12); j < min(p.length / 3 - 1, i + 13); j++) { const k = j * 3, dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], u = max(0, min(1, ((q[0] - p[k]) * dx + (q[2] - p[k + 2]) * dz) / (dx * dx + dz * dz || 1))), d = hypot(p[k] + dx * u - q[0], p[k + 2] + dz * u - q[2]); if (d < best) { best = d; n = j; t = u; } } return n + t; };
    const s = on(a), e = on(b), n = ceil(hypot(a[0] - b[0], a[2] - b[2]) / 3), out: number[] = [], hop: Hop[] = []; let last = a, side = 0;
    for (let j = 1; j <= n; j++) {
      let q = b; if (j < n) {
        const u = s + (e - s) * j / n, m = min(p.length / 3 - 2, floor(u)), t = u - m, k = m * 3, dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], l = hypot(dx, dz) || 1, w = { x: p[k] + dx * t, y: p[k + 1] + (p[k + 4] - p[k + 1]) * t, z: p[k + 2] + dz * t, dx: dx / l, dz: dz / l, w: r.wide[m] * (1 - t) + r.wide[m + 1] * t };
        side ||= (a[0] - w.x) * -w.dz + (a[2] - w.z) * w.dx > 0 ? 1 : -1; const g = this.beside(w, side, 0.1); if (g.mouth) continue; if (!g.pave) return null; q = [w.x - w.dz * g.off * side, w.y, w.z + w.dx * g.off * side];
      }
      const dry = this.open(last[0], last[1], last[2], q[0], q[1], q[2]); if (!dry && (hypot(q[0] - last[0], q[2] - last[2]) > 16 || !this.open(last[0], last[1], last[2], q[0], q[1], q[2], true))) return null;
      hop.push(dry ? 0 : 1); if (q !== b) out.push(...q); last = q;
    }
    return { p: out, hop };
  }

  /** Zebras near a place: calls back with the middle and the direction of the street there. */
  private zebras(x: number, y: number, z: number, reach: number, call: (x: number, y: number, z: number, dx: number, dz: number) => void) {
    const seen = new Set<unknown>(); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const t = this.world.tile(x + a * reach, z + b * reach); if (!t || seen.has(t)) continue; seen.add(t);
      for (const [u, h, v, angle] of t.objects.zebra ?? []) if (abs(u - x) < reach + 8 && abs(v - z) < reach + 8 && abs(h - y) < 3) call(u, h, v, Math.cos(angle), Math.sin(angle)); }
  }

  /** From the pavement at `k` over the street `seg`: at a zebra if there is one near, else straight from here. `to`: where the way goes on. */
  private build(k: number[], seg: number, to: number[], reach: number): { path: number[]; hop: Hop[]; zebra: boolean; cost: number } | null {
    const { r, i } = this.streets.at(seg), { p } = r, n = i * 3, dx = p[n + 3] - p[n], dz = p[n + 5] - p[n + 2], l = hypot(dx, dz) || 1, c = ((k[0] - p[n]) * -dz + (k[2] - p[n + 2]) * dx) / l, s = abs(c) > 0.3 ? -sign(c) : sign((to[0] - k[0]) * -dz + (to[2] - k[2]) * dx) || 1, ux = -dz / l * s, uz = dx / l * s;
    let best: { path: number[]; hop: Hop[]; zebra: boolean; cost: number } | null = null; type Kerb = { p: number[]; hop: Hop[] };
    const join = (a: Kerb, over: number[], b: Kerb, zebra: boolean, cost: number) => {
      const path = [...k], hop: Hop[] = []; if (hypot(over[0] - k[0], over[2] - k[2]) > 0.05) { path.push(...a.p, over[0], over[1], over[2]); hop.push(...a.hop); }
      for (let j = 3; j < over.length; j += 3) { hop.push(j / 3 % 2 ? (zebra ? 2 : 1) : 0); path.push(over[j], over[j + 1], over[j + 2]); }
      hop.push(...b.hop); path.push(...b.p, ...to); if (!best || cost < best.cost) best = { path, hop, zebra, cost };
    };
    this.zebras(k[0], k[1], k[2], reach, (x, y, z, ex, ez) => {
      const own = this.street(x, y, z, 1); if (own < 0) return; const o = this.streets.at(own).r; if (o !== r && !(o.n && o.n === r.n)) return;
      if (abs(ex * dx + ez * dz) / l < 0.6) return; const slot = (this.rnd() - 0.5) * 2.4, sx = x + ex * slot, sz = z + ez * slot, side = -ez * ux + ex * uz > 0 ? 1 : -1, vx = -ez * side, vz = ex * side;
      let b = 0; while (b < 14 && (this.lane(sx - vx * b, y, sz - vz * b) || this.lane(sx - vx * (b + 0.8), y, sz - vz * (b + 0.8)))) b += 0.3; if (b >= 14) return; b += 0.4;
      const a = [sx - vx * b, y, sz - vz * b]; if (hypot(a[0] - k[0], a[2] - k[2]) > reach || !this.firm(a[0], y, a[2], 4)) return;
      const over = this.across(a[0], y, a[2], vx, vz, own); if (!over.length) return; const e = over.slice(-3), detour = hypot(a[0] - k[0], a[2] - k[2]) + hypot(e[0] - to[0], e[2] - to[2]); if (best && best.zebra && detour >= best.cost) return;
      const there = this.kerbway(k, a, seg); if (!there) return; const back = this.kerbway(e, to, seg); if (!back) return; join(there, over, back, true, detour);
    });
    if (best) return best;
    const over = this.across(k[0], k[1], k[2], ux, uz, seg); if (!over.length) return null; const e = over.slice(-3), back = this.kerbway(e, to, seg); if (!back) return null;
    join({ p: [], hop: [0] }, over, back, false, hypot(e[0] - k[0], e[2] - k[2]) + 0.6 * hypot(e[0] - to[0], e[2] - to[2])); return best;
  }

  /** Where a walker belongs at a point of its line: [x, y, z], and whether that is on a carriageway. */
  private place(p: Way, road: Road, side: number, out: number[]) {
    const car = this.isCar(road); let own = side * max(0.6, p.w - 2), busy = false;
    if (car) { const e = this.beside(p, sign(side) || 1, abs(side)); own = e.off * (sign(side) || 1); busy = e.mouth; }
    out[0] = p.x - p.dz * own; out[1] = p.y; out[2] = p.z + p.dx * own; return car ? busy : this.lane(out[0], p.y, out[2]);
  }

  /** Looks at the way ahead of a walker and, where it leads over a street with cars, plans how to get there. */
  look(w: Person, walker: Walker) {
    const { plan } = walker, f = copy(walker.f, plan), free: { at: number[]; f: Follower; s: number }[] = []; let { side } = walker, run = false, narrow = 0, better = 0, n = 0; plan.left = 3;
    for (let s = 0; s < (run ? AHEAD * 2.4 : AHEAD); s += STEP, n++) {
      const { road, dir } = f, p = f.step(s ? STEP : 0);
      if (f.road === road && f.dir !== dir) { // a dead end: to a stand before it
        if (s < 1.4 && s > 0) { plan.turning = true; plan.left = 9; } else plan.left = min(3, max(0.3, s - 1.2)); return;
      }
      if (f.road !== road) {
        const t = [...plan.turns].reverse().find(t => t.road === f.road && t.dir === f.dir);
        if (t && !t.side) { // on the side that can be reached without crossing, if there is one
          t.side = side; if (this.isCar(f.road) && free.length) { let least = 1e9; const from = free[free.length - 1].at; for (const o of [side, -side]) { const c = this.toward(from, f, o, plan); if (c < least - 0.5) { least = c; t.side = o; } } }
        }
        if (t) side = t.side;
      }
      const at = [0, 0, 0], busy = this.place(p, f.road, side, at);
      if (busy) { if (!free.length) { run = true; continue; } if (s > ACT && !run) { plan.left = max(0.6, s - ACT); return; } run = true; continue; }
      const last = free[free.length - 1];
      if (!last && run) { this.off(w, walker, { at, f: copy(f, plan) }, side); return; }
      if (last && (run || hypot(at[0] - last.at[0], at[2] - last.at[2]) > 1.8)) { // a gap or a jump to another line
        const seg = this.between(last.at[0], at[1], last.at[2], at[0], at[2]);
        if (seg >= 0 || run || !this.open(last.at[0], last.at[1], last.at[2], at[0], at[1], at[2])) { if (s > ACT + 6 && !run) { plan.left = s - ACT - 6; return; } this.begin(w, walker, free, { at, f: copy(f, plan), s }, side, seg); return; }
      }
      run = false; free.push({ at, f: copy(f, plan), s });
      // Without a pavement on this side, or just because there is a zebra: over to the other one.
      if (this.isCar(f.road) && f.road === walker.f.road && plan.rest <= 0) { const paved = this.edge.pave; if (!paved) { narrow++; if (this.beside(p, -sign(side) || 1, 0.2).pave) better++; } }
    }
    if (plan.rest > 0 || !this.isCar(walker.f.road) || !free.length || free[0].f.road !== walker.f.road) return;
    if (narrow > 10 && better > narrow * 0.8 && (walker.f.road.k !== 'residential' || better > 18)) { this.change(w, walker, free, side); return; }
    const [x, y, z] = free[0].at; let zebra = false; this.zebras(x, y, z, 6, (u, _, v) => { if (hypot(u - x, v - z) < 10) zebra = true; });
    if (zebra) { if (this.rnd() < 0.35) this.change(w, walker, free, side); else plan.rest = 12; }
  }

  /** How much street lies between a place and the first metres of a road on one side. */
  private toward(from: number[], f: Follower, side: number, plan: Plan) {
    const g = copy(f, plan), at = [0, 0, 0]; let cost = 0;
    for (let s = 0; s < 14; s += 1) { const p = g.step(s ? 1 : 0); if (this.place(p, g.road, side, at)) { cost += 0.3; continue; } const pave = !this.isCar(g.road) || this.edge.pave; return cost + (this.between(from[0], from[1], from[2], at[0], at[2]) >= 0 ? 10 : 0) + (pave ? 0 : 3); }
    return cost + 20;
  }

  /** Over to the other side of the same street. */
  private change(w: Person, walker: Walker, free: { at: number[]; f: Follower; s: number }[], side: number) {
    const { plan } = walker; plan.rest = 10;
    for (const n of [4, 1, 9]) {
      const q = free[min(n, free.length - 1)], f = copy(q.f, plan), p = f.step(0), to = [0, 0, 0]; if (f.road !== walker.f.road || this.place(p, f.road, -side, to) || !this.edge.pave) continue;
      const seg = this.between(q.at[0], q.at[1], q.at[2], to[0], to[2]); if (seg < 0) continue; const b = this.build(q.at, seg, to, 9); if (!b) continue;
      // Not back along the other side: from there on where one arrives.
      let hops = b.hop.length - 1; while (!b.hop[hops]) hops--; const e = b.path.slice(hops * 3 + 3, hops * 3 + 6); for (let i = 0; i < 12; i++) { const p = f.step(0); if ((e[0] - p.x) * p.dx + (e[2] - p.z) * p.dz < 0.3) break; f.step(1); if (f.road !== walker.f.road) break; }
      if (f.road !== walker.f.road || this.place(f.step(0), f.road, -side, to) || !this.open(e[0], e[1], e[2], to[0], to[1], to[2])) continue;
      b.path.length = hops * 3 + 6; b.hop.length = hops + 1; b.path.push(...to); b.hop.push(0); plan.rest = 40; this.set(w, walker, free, min(n, free.length - 1), b, f, -side); return;
    }
  }

  /** The way leads over a carriageway or jumps to another line: finds the best kerb to start from. */
  private begin(w: Person, walker: Walker, free: { at: number[]; f: Follower; s: number }[], to: { at: number[]; f: Follower; s: number }, side: number, seg: number) {
    const { plan } = walker, end = free.length - 1, a = free[end].at, b = to.at;
    if (seg < 0) {
      if (this.open(a[0], a[1], a[2], b[0], b[1], b[2], true) && hypot(a[0] - b[0], a[2] - b[2]) < 12) { this.set(w, walker, free, end, { path: [...a, ...b], hop: [this.open(a[0], a[1], a[2], b[0], b[1], b[2]) ? 0 : 1], zebra: false }, to.f, side); return; }
    } else {
      let best: ReturnType<Crossing['build']> = null, from = end;
      for (const back of [0, 3, 6, 10]) { const n = end - back; if (n < 0 || (best && best.zebra)) break; const o = this.build(free[n].at, seg, b, back ? 0 : ZEBRA); if (o && (!best || o.zebra || o.cost + back * 0.3 < best.cost)) { best = o; from = n; best.cost += back * 0.3; } }
      if (best) { if (best.zebra && best.path.length > 18) this.count.detours++; this.set(w, walker, free, from, best, to.f, side); return; }
      // The corner is awkward, but a straight line leads there.
      if (this.open(a[0], a[1], a[2], b[0], b[1], b[2], true) && hypot(a[0] - b[0], a[2] - b[2]) < 14) { this.set(w, walker, free, end, { path: [...a, ...b], hop: [1], zebra: false }, to.f, side); return; }
    }
    if (seg < 0 || plan.failed > 0) { plan.left = 5; plan.failed = 0; return; } // nothing to cross, or it has just turned round before: rather on along the line than to and fro on one spot
    plan.failed = 30;
    this.count.turned++; plan.turning = true; plan.left = 9; // no way over: turn round
  }
  /** For somebody whose line begins on a carriageway: straight to where it is beside it again. Whoever is in the middle of the street does not stop there. */
  private off(w: Person, walker: Walker, to: { at: number[]; f: Follower }, side: number) {
    const { plan } = walker, { at } = to, y = w.level, wet = this.lane(w.x, y, w.z), d = hypot(at[0] - w.x, at[2] - w.z); plan.left = 1;
    if (d < 0.8 || d > 24 || !this.open(w.x, y, w.z, at[0], at[1], at[2], true)) return; const hop: Hop = wet || !this.open(w.x, y, w.z, at[0], at[1], at[2]) ? 1 : 0;
    if (hop) this.count.hops++; else this.count.links++; plan.act = { path: [w.x, y, w.z, ...at], hop: [hop], k: 0, wait: 0, going: wet, zebra: false, after: to.f, side, before: copy(walker.f, plan) };
  }
  /** Turns round, once somebody has come to a stand. */
  back(walker: Walker) { const { plan } = walker; plan.turning = false; plan.pace = 0; flip(walker.f); walker.side = -walker.side; plan.turns.length = 0; plan.left = 4; plan.rest = 20; }

  private set(w: Person, walker: Walker, free: { at: number[]; f: Follower }[], n: number, b: { path: number[]; hop: Hop[]; zebra: boolean }, after: Follower, side: number) {
    const path = [w.x, w.level === w.level ? w.level : w.y, w.z], hop: Hop[] = []; for (let i = 3; i < n - 1; i += 3) { path.push(...free[i].at); hop.push(0); }
    walker.plan.act = { path: [...path, ...b.path], hop: [...hop, 0, ...b.hop], k: 0, wait: 0, going: false, zebra: b.zebra, after, side, before: copy(walker.f, walker.plan) };
    if (b.hop.some(h => h)) { this.count.hops++; if (b.zebra) this.count.zebra++; } else this.count.links++;
  }

  /** At the start of a frame: how the rider moves, and who else is on the street. */
  begins(dt: number, rider: { x: number; y: number; z: number }, bikes: readonly Bike[]) {
    const { me } = this, k = min(1, dt * 6), dx = (rider.x - me.x) / max(dt, 1e-4), dz = (rider.z - me.z) / max(dt, 1e-4); if (hypot(dx, dz) < 30) { me.dx += (dx - me.dx) * k; me.dz += (dz - me.dz) * k; } else me.dx = me.dz = 0;
    me.x = rider.x; me.y = rider.y; me.z = rider.z; me.v = hypot(me.dx, me.dz); this.bikes = bikes;
  }
  /** Before the walkers move. */
  gather() { this.active.length = 0; }

  /** Moves somebody who is on the way to a kerb, waits there or crosses. */
  go(w: Person, walker: Walker, dt: number) {
    const { plan, pace } = walker, act = plan.act!, { path, hop, k } = act, { me } = this, n = k * 3 + 3, tx = path[n], ty = path[n + 1], tz = path[n + 2], over = hop[k]; w.seek = 0;
    const dx = tx - w.x, dz = tz - w.z, d = hypot(dx, dz), near = abs(me.y - w.y) < 2 ? hypot(me.x - w.x, me.z - w.z) : 99;
    if (over && !act.going) {
      plan.pace = 0;
      // Stop, look left and right, and wait until it is free.
      act.wait += dt; if (act.lamp?.at !== k) act.lamp = { at: k, w: this.signals?.walk(w.x, w.z, tx, tz) ?? null }; const lamp = act.lamp.w; w.face = Math.atan2(dx, dz); w.seek = LOOKS[floor(act.wait / 0.55) % 4] || 0.01; const old = w.old || w.child || w.pram;
      this.active.push({ act, w }); const kx = path[n - 3], kz = path[n - 1], away = hypot(kx - w.x, kz - w.z);
      if (near < 1.7) this.aside(w, dt); else if (away > 0.05) { const g = min(1, 0.9 * dt / away); w.x += (kx - w.x) * g; w.z += (kz - w.z) * g; }
      if (act.wait > (old ? 1.7 : 1.1) && (!lamp || this.signals!.free(lamp, hypot(tx - w.x, tz - w.z) / this.brisk(pace), k > 0 && hop[k - 1] === 0 && hop.some((h, i) => h && i < k))) && this.clear(w, act, pace, tx, tz)) { act.going = true; act.wait = 0; }
      else if (act.wait > PATIENCE + (w.seed * 6) + (lamp ? lamp.at.cycle : 0) && !hop.some((h, i) => h && i < k)) { // back to where it came from, and along the street
        this.count.gaveUp++; const back: number[] = []; for (let i = k * 3; i >= 3; i -= 3) back.push(path[i], path[i + 1], path[i + 2]); const p = path.slice(0, 3);
        plan.act = { path: [w.x, w.level, w.z, ...back, ...p], hop: Array(back.length / 3 + 1).fill(0), k: 0, wait: 0, going: false, zebra: false, after: flip(act.before), side: -walker.side, before: act.before }; plan.rest = 25;
      }
    } else {
      // Brisk on the street, and brisker when a bike comes: whoever is on it goes on.
      const stop = !over && hop[k + 1] ? max(0.12, sqrt(2 * EASE * 0.9 * max(0, d - 0.02))) : 99; // to a stand at the kerb
      let step = plan.speed(min(stop, over ? this.brisk(pace) * (near < 10 && me.v > 1.5 ? 1.35 : 1) : pace), dt) * dt; if (over) { this.active.push({ act, w }); w.seek = floor(this.active.length + w.x * 2) & 1 ? 0.5 : -0.5; }
      if (!over && near < 1.7) this.aside(w, dt);
      if (d > 0.02) w.face = Math.atan2(dx, dz); if (d <= step) { w.x = tx; w.z = tz; step = 0; act.k++; act.going = false; act.wait = 0; } else { w.x += dx / d * step; w.z += dz / d * step; }
      if (act.k >= hop.length) { plan.act = null; walker.f = act.after; walker.side = act.side; plan.passed(walker.f.road, walker.f.dir); plan.left = 1.5; w.check = 0; w.behind = 0; }
    }
    w.jump = max(0, w.jump - dt); this.people.settle(w, dt, d > 6 ? w.level : ty);
  }
  private brisk(pace: number) { return max(1.05, pace) * 1.2; }

  /** Out of the way of the bike, but not onto the street. */
  private aside(w: Person, dt: number) {
    const x = w.x - this.me.x, z = w.z - this.me.z, l = hypot(x, z) || 1, k = 2.4 * dt / l, nx = w.x + x * k, nz = w.z + z * k; if (this.people.level(nx, nz, w.level) && !this.world.blocked(nx, nz) && !this.lane(nx, w.level, nz)) { w.x = nx; w.z = nz; }
  }

  /** Metres until somebody who moves from (x, z) in the direction (dx, dz), length 1, meets the line between two points; Infinity if never. */
  private meets(x: number, z: number, dx: number, dz: number, ax: number, az: number, bx: number, bz: number, room: number) {
    const f = (u: number, v: number) => (u - x) * dx + (v - z) * dz, s = (u: number, v: number) => (u - x) * dz - (v - z) * dx, sa = s(ax, az), sb = s(bx, bz); if (min(sa, sb) > room || max(sa, sb) < -room) return Infinity;
    const fa = f(ax, az), fb = f(bx, bz), t = abs(sa - sb) < 0.01 ? 0 : max(0, min(1, sa / (sa - sb))), d = fa + (fb - fa) * t; return d < -0.8 ? Infinity : max(0, d);
  }

  /** Whether the street is free as long as somebody needs to cross. At a zebra it is enough that everybody can stop. */
  private clear(w: Person, act: Act, pace: number, bx: number, bz: number) {
    const { me, giveway, cars } = this, ax = w.x, az = w.z, T = hypot(bx - ax, bz - az) / this.brisk(pace) + 1.1, y = w.level, zebra = act.hop[act.k] === 2;
    if (abs(me.y - y) < 2.5 && me.v > 1.2 && this.meets(me.x, me.z, me.dx / me.v, me.dz / me.v, ax, az, bx, bz, 1.6) < me.v * (T + 1.2)) return false;
    if (abs(me.y - y) < 2.5 && gap(me.x, me.z, ax, az, bx, bz) < 1.1) return false;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (!c.on || abs(c.x - ax) > 85 || abs(c.z - az) > 85 || abs(c.y - y) > 3) continue; const d = giveway.before(i, ax, az, bx, bz, 45);
      if (d < 0) return false; if (d === Infinity) { if (c.speed < 2) continue; const f = this.meets(c.x, c.z, c.dx, c.dz, ax, az, bx, bz, 4); if (!zebra && f > 38 && f < c.speed * (T + 1)) return false; continue; }
      if (zebra && c.calm >= 0 ? c.speed > 0.8 ? d < c.speed * c.speed / 7 + 2.5 : d < 0.6 : c.speed < 0.2 ? d < 1.2 || (c.calm < 0 && d < 12) : d < max(2.5, c.speed) * (T + 1)) return false;
    }
    for (const c of this.bikes) {
      if (c.still || c.x > 5e3 || c.v < 0.5 || abs(c.x - ax) > 50 || abs(c.z - az) > 50 || abs(c.y - y) > 2.5) continue;
      const f = this.meets(c.x, c.z, Math.sin(c.h), Math.cos(c.h), ax, az, bx, bz, 1); if (f < (zebra ? c.v * c.v / 3.4 + 1.8 : c.v * (T + 0.6))) return false;
    }
    return true;
  }

  /** How fast car `i` may go for the sake of people at zebras and on the street; one that has waited long (`calm` below 0) goes before those who only wait. */
  brake(i: number): number {
    const c = this.cars[i]; let v = 99;
    for (const { act, w } of this.active) {
      if (!act.hop[act.k] || abs(w.x - c.x) > 45 || abs(w.z - c.z) > 45 || abs(w.level - c.y) > 2.5 || (!act.going && (act.hop[act.k] !== 2 || c.calm < 0 || act.lamp?.w))) continue;
      const n = act.k * 3 + 3, d = this.giveway.before(i, w.x, w.z, act.path[n], act.path[n + 2], 40); if (d < 0 || d === Infinity) continue;
      if (!act.going && d < c.speed * c.speed / 9) continue; // too late to stop for somebody who only waits
      v = min(v, sqrt(2 * 3 * max(0, d - 1.6)));
    }
    return v;
  }

  /** Metres until a cyclist comes to somebody who crosses, or waits at a zebra. */
  readonly ahead = (x: number, y: number, z: number, dx: number, dz: number): number => {
    let d = Infinity;
    for (const { act, w } of this.active) if ((act.going || (act.hop[act.k] === 2 && !act.lamp?.w)) && abs(w.x - x) < 22 && abs(w.z - z) < 22 && abs(w.level - y) < 2.5) { const n = act.k * 3 + 3; if (act.hop[act.k]) d = min(d, this.meets(x, z, dx, dz, w.x, w.z, act.path[n], act.path[n + 2], 0.7)); }
    return d;
  };
}
