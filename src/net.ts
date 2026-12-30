/** The streets for everybody who moves through them: what each piece is good for, where somebody may turn up, and how it goes on at an end. */
import { cut } from './lane';
import { TILE, type Tile } from './tile';
import type { Road, World } from './world';

const { hypot, floor, min, max, abs, ceil } = Math;

/** What is wrong with a piece of street: open water without a bridge, a house in the way, too steep for a bike, the edge of the map. */
export const WATER = 2, WALL = 4, STEEP = 8;
const KNOWN = 1;

/** Numbers in lists by place, in plain memory: for a whole town the arrays of a Map would take many times as much. Every list keeps the order in which its numbers came. */
export class Hash {
  private head: Int32Array; private tail: Int32Array; private after: Int32Array;
  constructor(room: number) { const n = 2 ** Math.ceil(Math.log2(max(16, room / 2))); this.head = new Int32Array(n).fill(-1); this.tail = new Int32Array(n); this.after = new Int32Array(room); }
  private slot(i: number, j: number) { return (Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b)) >>> 7 & this.head.length - 1; }
  put(i: number, j: number, n: number) { const s = this.slot(i, j); if (this.head[s] < 0) this.head[s] = n; else this.after[this.tail[s]] = n; this.tail[s] = n; this.after[n] = -1; }
  /** The first number of a cell or -1, and the one after another; some may belong to other cells. */
  first(i: number, j: number) { return this.head[this.slot(i, j)]; }
  next(n: number) { return this.after[n]; }
  /** Nothing more will be put in; `n` numbers are there. */
  close(n: number) { this.tail = new Int32Array(0); this.after = this.after.slice(0, n); }
}

/**
 * All pieces of street between two points, numbered through. Each one is looked at once, when the squares it lies in are loaded: that is done
 * in small steps while the squares come in, see `check`.
 */
export class Streets {
  /** Number of the first piece of every road. */
  private first = new Map<Road, number>(); readonly count: number;
  readonly road: Int32Array; private flag: Uint8Array;
  /** All points of all streets by cells of 5 m; point i of road q has the number from[q] + i. */
  private places: Hash; private from: Int32Array; private owner: Uint16Array;
  /** Pieces by the squares of their two ends. */
  private tiles = new Map<number, number[]>(); private later = new Set<number>();
  /** Somebody may want to know at once that a piece is closed. */
  onClosed: ((seg: number, flag: number) => void)[] = [];

  constructor(readonly world: World) {
    const { roads } = world.data; let n = 0; for (const r of roads) { this.first.set(r, n); n += max(0, r.p.length / 3 - 1); }
    this.count = n; this.road = new Int32Array(n); this.flag = new Uint8Array(n); let s = 0;
    const put = (k: number) => { let l = this.tiles.get(k); if (!l) this.tiles.set(k, l = []); l.push(s); };
    roads.forEach((r, q) => { const { p } = r; for (let i = 0; i + 5 < p.length; i += 3) { this.road[s] = q; const a = this.key(p[i], p[i + 2]), b = this.key(p[i + 3], p[i + 5]); put(a); if (b !== a) put(b); s++; } });
    const all = roads.reduce((n, r) => n + r.p.length / 3, 0); this.places = new Hash(all); this.from = new Int32Array(roads.length); this.owner = new Uint16Array(all); let m = 0;
    roads.forEach(({ p }, q) => { this.from[q] = m; for (let i = 0; i < p.length; i += 3) { this.owner[m] = q; this.places.put(floor(p[i] / 5), floor(p[i + 2] / 5), m++); } }); this.places.close(all);
  }
  private key(x: number, z: number) { return (floor(x / TILE) + 512) * 1024 + floor(z / TILE) + 512; }

  /** Points of streets in the cell that lies di, dj cells beside a place, in the order of the streets. */
  points(x: number, z: number, di: number, dj: number, take: (r: Road, i: number) => void) {
    const { roads } = this.world.data, a = floor(x / 5) + di, b = floor(z / 5) + dj;
    for (let n = this.places.first(a, b); n >= 0; n = this.places.next(n)) { const q = this.owner[n], r = roads[q], i = n - this.from[q]; if (floor(r.p[i * 3] / 5) === a && floor(r.p[i * 3 + 2] / 5) === b) take(r, i); }
  }

  /** The piece between the points i and j = i ± 1 of a road. */
  seg(r: Road, i: number, j: number) { return this.first.get(r)! + min(i, j); }
  at(seg: number) { const r = this.world.data.roads[this.road[seg]]; return { r, i: seg - this.first.get(r)! }; }
  /** Looked at, and with nothing of what `mask` names in the way. */
  good(seg: number, mask: number) { const f = this.flag[seg]; return (f & KNOWN) !== 0 && (f & mask) === 0; }
  bad(seg: number, mask: number) { return (this.flag[seg] & mask) !== 0; }

  /** Looks at the streets of a square that has just been loaded. */
  *check(tile: Tile): Generator<void> {
    const list = this.tiles.get((tile.i + 512) * 1024 + tile.j + 512) ?? []; let n = 0;
    for (const s of list) if (!this.flag[s]) { if (!this.look(s)) this.later.add(s); if (++n % 60 === 0) yield; }
    for (const s of [...this.later]) if (this.look(s)) { this.later.delete(s); if (++n % 60 === 0) yield; }
  }

  private look(s: number): boolean {
    const { world } = this, { r, i } = this.at(s), { p } = r, k = i * 3, ax = p[k], ay = p[k + 1], az = p[k + 2], ex = p[k + 3] - ax, ey = p[k + 4] - ay, ez = p[k + 5] - az, len = hypot(ex, ez), n = max(1, ceil(len / 0.8)); let f = KNOWN;
    if (!world.ready(ax, az) || !world.ready(p[k + 3], p[k + 5])) return false;
    if (r.t) { this.flag[s] = f; return true; } // the ground above a tunnel says nothing
    if (abs(ey) > 0.6 + len * 0.17) f |= STEEP;
    for (let j = 0; j <= n; j++) {
      const x = ax + ex * j / n, z = az + ez * j / n;
      if (world.blocked(x, z, world.depth(x, z, ay + ey * j / n)) || !world.inside(x, z, 40)) f |= WALL; if (world.soaked(x, z) && world.deck(x, z, ay + ey * j / n + 1) === null) f |= WATER;
    }
    this.flag[s] = f; if (f > KNOWN) for (const call of this.onClosed) call(s, f); return true;
  }

  /** The pieces of the squares around a place. */
  around(x: number, z: number, reach: number): number[][] {
    const out: number[][] = [];
    for (let i = floor((x - reach) / TILE); i <= floor((x + reach) / TILE); i++) for (let j = floor((z - reach) / TILE); j <= floor((z + reach) / TILE); j++) { const l = this.tiles.get((i + 512) * 1024 + j + 512); if (l) out.push(l); }
    return out;
  }

  /** Whether a place keeps so many metres from the middle of all streets but `own`; paths do not count. */
  clear(x: number, z: number, y: number, reach: number, own: Road) {
    for (const list of this.around(x, z, reach)) for (const s of list) {
      const { r, i } = this.at(s), { p } = r, k = i * 3; if (r === own || r.t || r.k === 'path' || r.k === 'footway' || abs(p[k] - x) > 12 || abs(p[k + 2] - z) > 12 || abs(p[k + 1] - y) > 2.5) continue;
      const dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], t = max(0, min(1, ((x - p[k]) * dx + (z - p[k + 2]) * dz) / (dx * dx + dz * dz || 1))); if (hypot(p[k] + dx * t - x, p[k + 2] + dz * t - z) < reach) return false;
    }
    return true;
  }

  /** Whether a place at height `y` lies in one of the streets that `kind` names, or up to `more` metres beside it. */
  within(x: number, z: number, y: number, kind: (r: Road) => boolean, more: number) {
    for (const list of this.around(x, z, 24)) for (const s of list) {
      const { r, i } = this.at(s), { p } = r, k = i * 3; if (r.t || !kind(r) || min(p[k], p[k + 3]) - 14 > x || max(p[k], p[k + 3]) + 14 < x || min(p[k + 2], p[k + 5]) - 14 > z || max(p[k + 2], p[k + 5]) + 14 < z || abs(p[k + 1] - y) > 2.5) continue;
      const dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], t = max(0, min(1, ((x - p[k]) * dx + (z - p[k + 2]) * dz) / (dx * dx + dz * dz || 1))); if (hypot(p[k] + dx * t - x, p[k + 2] + dz * t - z) < (r.wide[i] * (1 - t) + r.wide[i + 1] * t) / 2 + more) return true;
    }
    return false;
  }

  /** How much of a town it is there, 0 to 1: 40 houses or more in a square count as town. */
  urban(x: number, z: number) { return min(1, (this.world.tile(x, z)?.buildings.length ?? 0) / 40); }
}

/** The same number for the same piece of street, 0 to 1, so that a corner has its people again when one comes back. */
export function hash(n: number) { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return ((n ^ n >>> 15) >>> 0) / 4294967296; }

/** Where one kind of road users belongs around the rider, and how many of them. */
export class Stock {
  /** How many there should be within the reach. */
  total = 0;
  private segs: number[] = []; private sums: number[] = []; private share: Float32Array; private mask: number; private x = 1e9; private z = 0; private age = 0;

  /** `per`: how many to a metre of a street (in a town and outside may differ, see `urban`); with `fixed` some pieces have one, always the same, the others none. */
  constructor(private streets: Streets, private per: (r: Road, urban: number) => number, private reach: number, mask: number, private fixed = 0) { this.share = new Float32Array(streets.count).fill(-1); this.mask = mask; }

  /** Counts again after some way or time. */
  look(x: number, z: number, dt: number, now = false) {
    this.age += dt; if (!now && this.age < 1.5 && hypot(x - this.x, z - this.z) < 25) return; this.age = 0; this.x = x; this.z = z; this.segs.length = this.sums.length = 0; let sum = 0;
    const { streets, share, reach } = this;
    for (const list of streets.around(x, z, reach)) for (const s of list) {
      let v = share[s];
      if (v < 0) { // worked out once, as soon as the square is there
        if (!streets.good(s, 0)) continue; const { r, i } = streets.at(s), { p } = r, k = i * 3, per = streets.good(s, this.mask) && !r.t ? this.per(r, streets.urban(p[k], p[k + 2])) * hypot(p[k + 3] - p[k], p[k + 5] - p[k + 2]) : 0;
        v = share[s] = this.fixed ? +(hash(s * 8 + this.fixed) < per) : per;
      }
      if (!v) continue; const { r, i } = streets.at(s), dx = r.p[i * 3] - x, dz = r.p[i * 3 + 2] - z; if (dx * dx + dz * dz > reach * reach) continue;
      this.segs.push(s); this.sums.push(sum += v);
    }
    this.total = sum;
  }

  /** How many belong there now, of at most so many: a part of them, rounded up. */
  room(most: number, part: number) { return Math.ceil(part * min(most, Math.round(this.total))); }

  /** A piece by chance, the busier the likelier; -1 where there is none. */
  pick(rnd: () => number): number {
    const { sums } = this, r = rnd() * this.total; let a = 0, b = sums.length - 1; if (b < 0) return -1;
    while (a < b) { const m = a + b >> 1; if (sums[m] > r) b = m; else a = m + 1; } return this.segs[a];
  }
  /** Forgets what belongs to a piece, because it turned out to be closed. */
  close(seg: number) { this.share[seg] = 0; }
}

/** Whether a place where people meet has its people when only a part of the usual ones is there: always the same places, so that they do not wander. */
export const kept = (seg: number, part: number) => hash(seg + 4e6) < part;
/** Who has to go when only `keep` may stay: as many of those near a place as of those further away, so that it shows at once. */
export function surplus<T>(list: T[], keep: number, from: { x: number; z: number }, at: (one: T) => { x: number; z: number }): T[] {
  const away = (one: T) => { const { x, z } = at(one); return hypot(x - from.x, z - from.z); }; const { length } = list, step = (i: number) => Math.floor(i * keep / length + 0.5); // half a step in, or the nearest one would always go
  return keep < length ? list.sort((a, b) => away(a) - away(b)).filter((_, i) => step(i) === step(i + 1)) : [];
}

export interface Scout { road: Road; i: number; dir: number }

/** A street or two with one way in only: its points from there on ([x, y, z, ...]), and how many cars have room in it. */
export interface Pocket { points: number[]; room: number; x: number; z: number; r: number }
/** Longest such place that is watched, in metres of street; at its mouth cars on the main street do not count as inside. */
const POCKET = 400, MOUTH = 8, NARROW = 4.6;
const MAIN = new Set(['primary', 'secondary', 'tertiary']); // these end only at the edge of the map

/** The streets of one kind of road users, joined at their ends. */
export class Net {
  private on = new Set<Road>(); private closed = new Set<number>(); private pockets = new Map<number, Pocket | null>();
  /** Whether there is no room for one more car in a dead end. Two that meet in a narrow one, or three in a short one, would never get past each other. */
  full: (p: Pocket) => boolean = () => false;
  /** `like`: how much a street is preferred at a crossing; in the long run the traffic on it grows in proportion, 0 for never. `wheels`: for cars, which do not take sharp corners if there is another way. */
  constructor(private streets: Streets, private like: (r: Road) => number, private rnd: () => number, private wheels = false) {
    for (const r of streets.world.data.roads) if (like(r)) this.on.add(r);
    // A street over water without a bridge is closed from the last crossing on, so that nobody drives onto half a bridge to turn there.
    streets.onClosed.push((seg, flag) => { if (!(flag & WATER)) return; const { r, i } = streets.at(seg); if (!this.on.has(r)) return; this.pockets.clear(); this.closed.add(seg); this.onClosed(seg); if (wheels) { this.spread(r, i, -1, 60); this.spread(r, i + 1, 1, 60); } });
  }
  onClosed: (seg: number) => void = () => {};
  has(r: Road) { return this.on.has(r); }

  /** Whether one cannot go from point i to the next one, j. */
  shut(r: Road, i: number, j: number) { return this.gap(r, i, j) || (this.wheels && this.taken(r, i, j)); }
  private gap(r: Road, i: number, j: number) { return this.closed.has(this.streets.seg(r, i, j)) || (this.wheels && cut(r.p, i, j)); }
  private taken(r: Road, i: number, j: number) { const p = this.pocket(r, i, j, false); return p !== null && this.full(p); }
  /** Whether a piece lies in a dead end or in a street that is joined to no other: nobody begins there. */
  blind(r: Road, i: number) { return this.pocket(r, i, i + 1, true) !== null || this.pocket(r, i + 1, i, true) !== null; }

  /** What lies beyond point i of a street on the way to j, if one can come back only the same way. Without `any` only where there is another way to go at i. */
  private pocket(r: Road, i: number, j: number, any: boolean): Pocket | null {
    const key = (this.streets.seg(r, i, j) * 2 + +(j > i)) * 2 + +any, known = this.pockets.get(key); if (known !== undefined) return known;
    const found = this.explore(r, i, j, any); this.pockets.set(key, found); return found;
  }
  private explore(r: Road, i: number, j: number, any: boolean): Pocket | null {
    const { streets } = this, last = (o: Road) => o.p.length / 3 - 1, id = (o: Road, k: number) => streets.seg(o, 0, 0) * 4096 + k;
    const here: [Road, number][] = [[r, i], ...this.others(r, i)], sides = here.reduce((n, [o, k]) => n + +(k > 0) + +(k < last(o)), 0); if (!any && sides < 3) return null;
    const home = new Set(here.map(([o, k]) => id(o, k))), seen = new Set<number>(), been = new Set<number>(), open: [Road, number][] = [], points: number[] = [], x = r.p[i * 3], z = r.p[i * 3 + 2]; let long = 0, wide = 99, far = 0;
    const go = (o: Road, a: number, b: number) => { const s = streets.seg(o, a, b); if (seen.has(s) || this.gap(o, a, b)) return; seen.add(s); long += hypot(o.p[b * 3] - o.p[a * 3], o.p[b * 3 + 2] - o.p[a * 3 + 2]); open.push([o, b]); };
    go(r, i, j);
    while (open.length) {
      const [o, k] = open.pop()!, at = id(o, k); if (been.has(at)) continue; been.add(at);
      if (MAIN.has(o.k) || long > POCKET || home.has(at)) return null; // it goes on, or round and back
      const px = o.p[k * 3], pz = o.p[k * 3 + 2], d = hypot(px - x, pz - z); wide = min(wide, o.wide[k]); if (d > MOUTH) { points.push(px, o.p[k * 3 + 1], pz); far = max(far, d); }
      if (k > 0) go(o, k, k - 1); if (k < last(o)) go(o, k, k + 1); for (const n of this.others(o, k)) open.push(n);
    }
    return { points, room: long < 15 ? 0 : wide < NARROW ? 1 : max(1, floor(long / 50)), x, z, r: far };
  }

  /** Other streets at a point: [road, point, road, point, ...]. */
  private others(r: Road, i: number): [Road, number][] {
    const { on, streets } = this, x = r.p[i * 3], y = r.p[i * 3 + 1], z = r.p[i * 3 + 2], out: [Road, number][] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) streets.points(x, z, a, b, (o, j) => { if (o !== r && hypot(o.p[j * 3] - x, o.p[j * 3 + 2] - z) <= 3 && abs(o.p[j * 3 + 1] - y) <= 1.5 && on.has(o)) out.push([o, j]); });
    return out;
  }

  private spread(r: Road, i: number, dir: number, steps: number) {
    for (; steps > 0; steps--) {
      const others = this.others(r, i), last = r.p.length / 3 - 1, end = i + dir < 0 || i + dir > last;
      if (new Set(others.map(o => o[0])).size > (end ? 1 : 0)) return;
      if (end) { const next = others.find(([o, j]) => j === 0 || j === o.p.length / 3 - 1); if (!next) return; r = next[0]; i = next[1]; dir = i ? -1 : 1; continue; }
      const s = this.streets.seg(r, i, i + dir); if (this.closed.has(s)) return; this.closed.add(s); this.onClosed(s); i += dir;
    }
  }

  /** Direction of a road at a point, over a few metres. */
  private toward(p: number[], i: number, dir: number) { let j = i; do j += dir; while (p[(j + dir) * 3] !== undefined && hypot(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]) < 4); return Math.atan2(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]); }

  /** Picks the street after an end, or before a closed piece; turns round where there is none. */
  next(f: Scout) {
    const old = f.road, i = min(old.p.length / 3 - 1, max(0, f.i)); let options: [Road, number, number][] = [];
    for (const [r, j] of this.others(old, i)) { if (j < r.p.length / 3 - 1 && !this.shut(r, j, j + 1)) options.push([r, j, 1]); if (j > 0 && !r.o && !this.shut(r, j, j - 1)) options.push([r, j, -1]); }
    if (this.wheels) {
      const back = this.toward(old.p, i, old.p[(i - f.dir) * 3] === undefined ? f.dir : -f.dir), easy = options.filter(([r, j, d]) => Math.cos(this.toward(r.p, j, d) - back) < 0.4);
      if (easy.length) options = easy;
    }
    let r = 0; for (const [o] of options) r += this.like(o); r *= this.rnd();
    const pick = options.find(([o]) => (r -= this.like(o)) < 0) ?? options[0];
    if (pick) [f.road, f.i, f.dir] = pick; else { f.i = i; f.dir = -f.dir; }
  }
}

/** Lets something follow road polylines and pick a new road at every end. */
export class Follower {
  i = 0; dir = 1; t = 0;
  constructor(public road: Road, private net: Net) {}
  /** Advance and return position and direction. */
  step(d: number): { x: number; y: number; z: number; dx: number; dz: number; w: number } {
    for (let guard = 0; guard < 20; guard++) {
      const p = this.road.p, a = this.i * 3, b = (this.i + this.dir) * 3;
      if (b < 0 || b >= p.length || (this.t === 0 && this.net.shut(this.road, this.i, this.i + this.dir))) { this.net.next(this); this.t = 0; continue; }
      const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], len = hypot(dx, dz) || 1e-3;
      if (this.t + d < len) {
        this.t += d;
        const k = this.t / len;
        return { x: p[a] + dx * k, y: p[a + 1] + (p[b + 1] - p[a + 1]) * k, z: p[a + 2] + dz * k, dx: dx / len, dz: dz / len, w: this.road.wide[a / 3] * (1 - k) + this.road.wide[b / 3] * k };
      }
      d -= len - this.t; this.t = 0; this.i += this.dir;
    }
    const p = this.road.p, a = min(max(0, this.i * 3), p.length - 3);
    return { x: p[a], y: p[a + 1], z: p[a + 2], dx: 0, dz: 1, w: this.road.w };
  }
}
