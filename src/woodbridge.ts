/**
 * The Alte Brücke: a covered timber bridge from the old town to a stone pier in the Aare, and from there a stone approach on two arches to the right bank.
 * Outline, deck height, pier outlines and roof are surveyed (swisstopo). Boarding, trestles, frames, arches, buttresses and parapets are read from
 * photos of the south side (upstream) and of the inside; the north side of the masonry is assumed to mirror the south side.
 *
 * All places in this file are metres along the bridge from the town to the right bank (`u`) and across it, positive to the south (`v`).
 */
import * as THREE from 'three';
import { device } from './device';
import { Strips, random, type Pace } from './kit';
import { NORTH, SOUTH, slabX } from './laendiweg-slab';
import { TILE, type Tile } from './tile';
import { cut, type Point } from './tunnels';
import type { Deck, World } from './world';

export type P = readonly [x: number, y: number, z: number];
const paint = (hex: number) => new THREE.Color(hex);
export const mix = (a: THREE.Color, b: THREE.Color, k: number, bright = 1) => a.clone().lerp(b, k).multiplyScalar(bright);

/** Four-sided face that looks away from `inner`. */
export function face(s: Strips, inner: P, a: P, b: P, c: P, d: P, color: THREE.Color) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const out = n[0] * (a[0] - inner[0]) + n[1] * (a[1] - inner[1]) + n[2] * (a[2] - inner[2]) > 0;
  if (out) s.quad([...a], [...b], [...c], [...d], color); else s.quad([...a], [...d], [...c], [...b], color);
}

/** Beam from `a` to `b`; `side` is the horizontal direction in which it is `w` wide, across that it is `h` high. */
export function beam(s: Strips, a: P, b: P, side: readonly [number, number], w: number, h: number, color: THREE.Color, ends = false) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = [side[0], 0, side[1]];
  const v = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]], l = Math.hypot(...v) || 1;
  const at = (p: P, i: number, k: number): P => [0, 1, 2].map(q => p[q] + u[q] * w / 2 * i + v[q] / l * h / 2 * k) as unknown as P;
  const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  ring.forEach(([i, k], n) => { const [j, m] = ring[(n + 1) % 4]; face(s, mid, at(a, i, k), at(a, j, m), at(b, j, m), at(b, i, k), color); });
  if (ends) for (const p of [a, b]) face(s, mid, at(p, -1, -1), at(p, 1, -1), at(p, 1, 1), at(p, -1, 1), color);
}

export const OLD = paint(0x6f675d);
const DARK = paint(0x4a4038), RED = paint(0x5a4d41), INNER = paint(0x7c6650);
export const STONE = paint(0xb0a691);

/** Phones get wider boards and larger stones: the bridge may not cost them more memory than before. */
const LARGE = device.kind === 'full' ? 1 : 1.7;

/** Origin and direction of the surveyed deck, for what is asked without it. */
const AXIS = [53.87, 102.65, 0.95696, 0.29022] as const;
const frame = (x: number, z: number) => { const a = x - AXIS[0], b = z - AXIS[1]; return [a * AXIS[2] + b * AXIS[3], b * AXIS[2] - a * AXIS[3]]; };
/** The timber part begins where the oblique end of the surveyed outline is over, and ends on the first stone pier. */
const TOWN = -47.05, TIMBER = 32.3;
/** Edges of the walkway: of the timber part and of the masonry. */
const south = (u: number) => u < TIMBER ? 4.25 - 0.008 * (u + 44.1) : 3.38 - 0.0232 * (u - TIMBER), north = (u: number) => u < TIMBER ? -3.52 - 0.008 * (u + 44.5) : -3.85 - 0.0172 * (u - TIMBER);
/** Parapets: from the end of the boarding to the bank; thickness. */
const PARAPET = [32.75, 45.9], THICK = 0.42;
/** The wall of the bank goes on beside the bridge, with a railing, from here to there. */
const RAIL = [-10.2, 6.8] as const;
/** An arch of the approach: jambs on the south and on the north side, where the curve begins, its highest point. The first pier stands askew in the river. */
interface Arch { s: [number, number]; n: [number, number]; spring: number; crown: number }
const ARCHES: Arch[] = [{ s: [33.5, 39.66], n: [32.6, 39.82], spring: 390.5, crown: 393.02 }, { s: [41.6, 45.5], n: [41.67, 45.4], spring: 392.2, crown: 393.66 }];
/** Buttresses in front of the two piers: corners from the wall around, foot of their sloping cap. */
const BLOCKS: { plan: [number, number][]; cap: number }[] = [
  { plan: [[31.98, 3.36], [32.02, 4.12], [33.15, 4.15], [33.5, 3.36]], cap: 393.2 }, { plan: [[31.12, -3.84], [31.16, -4.62], [32.28, -4.62], [32.6, -3.84]], cap: 393.2 },
  { plan: [[39.86, 3.2], [39.9, 4.12], [41.36, 4.1], [41.4, 3.17]], cap: 393.45 }, { plan: [[39.96, -3.97], [40, -4.84], [41.46, -4.86], [41.5, -4]], cap: 393.45 }];

/** Walls for somebody at height y: on the deck posts and parapets, below it piers and the wall of the bank with its railing. Null where the bridge has no say. */
export function bridgeWall(x: number, z: number, y: number): boolean | null {
  if (y === Infinity || x < 6 || x > 107 || z < 82 || z > 130) return null;
  const [u, v] = frame(x, z); if (u < TOWN || v > RAIL[1]) return null;
  // The open place at the Ländiweg: its wall, and the block beside the bridge head, with railings on top.
  if (z > 101 && v > -17.4 && u > 44.85 && u < YARD + 1.2 && v < RAIL[0] + 0.3) return v > RAIL[0] - 0.25 && u < YARD + 0.3 || u > YARD - 0.25 && (u < YARD + 0.3 || y < 393.2) ? true : null;
  if (u > 47.6 || v < RAIL[0]) return null;
  if (v > south(u) + 0.3 || v < north(u) - 0.3) { // beside the bridge
    if (u > 39.6 && u < 41.7 || u > 31 && u < 33.6) { if (v < 4.3 && v > -5) return y < 393.6 ? true : null; }
    const bank = v < PARTS[1].v[1] ? PARTS[1].at[3] : BANK; return u > bank - 0.25 && (u < bank + 0.3 || y < 391.7) ? true : null;
  }
  if (y > 393.8) {
    const rim = u < TIMBER ? 0.5 : u < PARAPET[1] ? THICK : 0;
    return rim > 0 && (v > south(u) - rim || v < north(u) + rim) ? true : null;
  }
  return u > 31 && u < 33.6 || u > 39.6 && u < 41.7 || u > BANK - 0.05 ? true : null;
}

/** The highest point of the arches above somebody below them. */
export function archCeiling(x: number, z: number, y: number): number {
  if (y > 392.4 || x < 82 || x > 100 || z < 105 || z > 122) return Infinity;
  const [u, v] = frame(x, z); return u > 32.5 && u < 45.5 && v < 3.5 && v > -4.1 ? u < 40.7 ? ARCHES[0].crown : ARCHES[1].crown : Infinity;
}

/**
 * The ground at the right bank. The surveyed heights lie 2 m apart, so the upright wall of the bank came out as a slope through the second arch, and the river
 * climbed its bank below the first one. In four strips along the river the height is taken from beside the slope instead: river, quay, foot and top of the bank
 * wall. Between them the ground has steps, which `approach` closes with stone. At both ends the strips pass into the ground as it was surveyed.
 */
const KERB = 39.75, BANK = 45.5;
/** Three parts from north to south, each from `v` to `v`, with borders of the strips and where each takes its height: the open place before the wall of the Ländiweg (outline: src/laendiweg-slab.ts), the block beside the bridge head, the bridge. */
interface Part { v: readonly [number, number]; at: readonly number[]; from: readonly number[] }
/** Border of the planted strip at the water; the wall of the open place; a point in the frame of the bridge. */
export const PLANTED = 41.2, YARD = 49.2, spot = (u: number, v: number) => [AXIS[0] + AXIS[2] * u - AXIS[3] * v, AXIS[1] + AXIS[3] * u + AXIS[2] * v];
const PARTS: Part[] = [{ v: [-17.4, -10.2], at: [36.5, PLANTED, 43.1, YARD, 51.5], from: [36.5, 43.1, 43.1, 51.5] }, { v: [-10.2, -6.67], at: [36.5, PLANTED, 43.1, 45.1, 49], from: [36.5, 43.1, 43.1, 49] }, { v: [-6.67, 15.5], at: [36.5, KERB, 43.1, BANK, 47.4], from: [36.5, 43.1, 43.1, 47.4] }];
/** How far the strips at the bridge count: 1 at the bridge, 0 at the ends. */
const strength = (i: number, v: number) => Math.max(0, Math.min(1, i === 0 ? v < 0 ? (v + 6.6) / 1.7 : (15.5 - v) / 2.5 : i === 1 ? (15.5 - v) / 2.5 : (7.9 - v) / 1.7));
/** The path between the promenade and the bridge falls evenly (surveyed); the ground of the world file has a hump there. */
const path = (z: number) => z < 101 ? 390.76 : Math.max(390.36, 390.76 - (z - 101) * 0.036);
/** Height of the ground in strip `i` of a part; `land` is the surveyed height. */
function strip(p: Part, i: number, u: number, v: number, land: (x: number, z: number) => number): number {
  const z = (u: number) => AXIS[1] + AXIS[3] * u + AXIS[2] * v, at = (u: number) => land(AXIS[0] + AXIS[2] * u - AXIS[3] * v, z(u)), soft = (k: number) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };
  if (p !== PARTS[2]) {
    if (i === 1 || i === 2) return path(z(u));
    if (i === 0) return at(u) + (path(z(PLANTED)) - at(PLANTED)) * (u - p.at[0]) / (PLANTED - p.at[0]) * soft((v + 17.4) / 3); // the planted strip falls from the path to the water
    const k = p === PARTS[0] ? soft((-10.2 - v) / 1.5) : 1; return at(u) * (1 - k) + at(p.from[3]) * k;
  }
  const k = strength(i, v), high = k === 1 ? at(p.from[i]) : k === 0 ? at(u) : at(u) * (1 - k) + at(p.from[i]) * k; if (i !== 1 && i !== 2) return high;
  const even = 1 - soft((v + 3.2) / 3.2); return even ? high * (1 - even) + path(z(u)) * even : high;
}
const partAt = (u: number, v: number) => PARTS.find(p => v > p.v[0] && v <= p.v[1] && u > p.at[0] && u < p.at[4]);
/** The corrected height of the ground, or null away from the bridge. */
export function bankLevel(x: number, z: number, land: (x: number, z: number) => number): number | null {
  if (x < 84 || x > 109 || z < 95 || z > 132) return null;
  const [u, v] = frame(x, z), p = partAt(u, v); return p ? strip(p, u < p.at[1] ? 0 : u < p.at[2] ? 1 : u < p.at[3] ? 2 : 3, u, v, land) : null;
}
/** Whether a rectangle of ground may reach into the strips. */
export const nearBank = (x0: number, z0: number, x1: number, z1: number) => x0 < 109 && x1 > 84 && z0 < 132 && z1 > 95;
/** Cuts a piece of ground at the strips: what lies beside them, and small pieces within them as [x, y, z]; null if it does not touch them. */
export function bankPieces(piece: Point[], land: (x: number, z: number) => number): { beside: Point[][]; within: P[][] } | null {
  const on = piece.map(([x, z]) => frame(x, z)), us = on.map(q => q[0]), vs = on.map(q => q[1]), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  if (!PARTS.some(p => u1 > p.at[0] && u0 < p.at[4] && v1 > p.v[0] && v0 < p.v[1])) return null;
  const [ox, oz, dx, dz] = AXIS, along = ox * dx + oz * dz, over = oz * dx - ox * dz, beside: Point[][] = [], within: P[][] = [];
  const split = (p: Point[], u: number) => cut(p, dx, dz, along + u), slit = (p: Point[], v: number) => cut(p, -dz, dx, over + v), keep = (p: Point[]) => { if (p.length) beside.push(p); };
  let [out, left] = slit(piece, PARTS[0].v[0]); keep(out);
  for (const p of PARTS) {
    let rest: Point[]; [rest, left] = slit(left, p.v[1]);
    [out, rest] = split(rest, p.at[0]); keep(out); [rest, out] = split(rest, p.at[4]); keep(out);
    for (let i = 0; i < 4; i++) {
      let part: Point[]; [part, rest] = split(rest, p.at[i + 1]);
      for (let v = Math.floor(v0 / 0.8) * 0.8; part.length; v += 0.8) { let q: Point[]; [q, part] = slit(part, v + 0.8); if (q.length) within.push(q.map(([x, z]) => { const [u, w] = frame(x, z); return [x, strip(p, i, u, w, land), z]; })); }
    }
  }
  keep(left); return { beside, within };
}

const corrected = new WeakSet<Tile['kerb']>();
/** What a new tile brings along at the bridge: a tree less, and kerbs and bins that stand on the corrected ground. */
export function bridgeTile(t: Tile, land: (x: number, z: number) => number) {
  if (Math.abs(t.cx - 60) > TILE / 2 + 60 || Math.abs(t.cz - 105) > TILE / 2 + 30) return;
  // A tree guessed from the aerial picture stood under the eaves of the town end, within the poplar that src/riverfront.ts draws after a photo.
  // Another one hides the Ländiweg from the arch, where the photo has only bushes.
  const gone = Array.from({ length: t.trees.length / 4 }, (_, i) => i).filter(i => [[11, 83], [97, 97]].some(([x, z]) => Math.hypot(t.trees[i * 4] / 20 + t.cx - x, t.trees[i * 4 + 2] / 20 + t.cz - z) < 0.3));
  if (gone.length) { t.trees = t.trees.filter((_, k) => !gone.includes(k >> 2)); t.treeKind = t.treeKind.filter((_, k) => !gone.includes(k)); }
  // Kerbs: [x, z, height, rise and mark of a new line]. A line that runs over a step of the ground ends there and begins anew.
  if (t.objects.bench) t.objects.bench = t.objects.bench.filter(b => Math.hypot(b[0] - 100.5, b[2] - 94.2) > 0.5); // src/laendiweg.ts draws this one
  if (corrected.has(t.kerb)) return;
  const k = t.kerb.slice(), corner = PARTS[1].v[1]; let was = -1, before = false, touched = false;
  for (let i = 0; i < k.length; i += 4) {
    const x = t.cx + k[i] / 32, z = t.cz + k[i + 1] / 32, y = bankLevel(x, z, land), [u, v] = frame(x, z), now = y === null ? -1 : partAt(u, v)!.at.findLastIndex(q => u >= q);
    if (y !== null) { k[i + 2] += Math.round((y - land(x, z)) * 100); touched = true; }
    // The slope they ran on is gone; below the slab at the Ländiweg the path has no kerb any more.
    const lost = z > NORTH - 0.5 && z < SOUTH && x > slabX(z) - 1.7 && x < slabX(z) + 0.4 || y !== null && now > 1 && (now === 2 && v < corner || v > 3 && v < 8.2 || Math.abs(y - land(x, z)) > 0.1), step = was >= 0 && now >= 0 && was === 0 !== (now === 0);
    if ((lost || before || step) && !(k[i + 3] / 1000 & 1)) { k[i + 3] += 1000; touched = true; }
    before = lost;
    was = now;
  }
  if (!touched) return;
  t.kerb = k; corrected.add(k);
  for (const p of t.objects.bin ?? []) { const y = bankLevel(p[0], p[2], land); if (y !== null) p[1] += y - land(p[0], p[2]); }
}

/** Everything of the covered bridge except its roof, which comes with the houses. */
export function* coveredBridge(world: World, d: Deck, s: Strips, pace: Pace): Generator<void> {
  const [ox, oz, dx, dz] = d.o, roof = d.roof!, rnd = random(7), ring = [...d.ring, d.ring[0], d.ring[1]];
  const along = [dx, dz] as const, over = [-dz, dx] as const;
  const at = (u: number, v: number, y: number): P => [ox + dx * u - dz * v, y, oz + dz * u + dx * v];
  const level = (u: number, v = 0) => { const p = at(u, v, 0); return world.level(d, p[0], p[2]); };
  const local = (x: number, z: number) => [(x - ox) * dx + (z - oz) * dz, (z - oz) * dx - (x - ox) * dz];
  /** Both edges of the deck at `u`, to the left and to the right. */
  const edges = (u: number) => {
    if (u < TIMBER) return [north(u), south(u)]; // the surveyed outline is cut obliquely at the town end
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const [a, v] = local(ring[i], ring[i + 1]), [b, w] = local(ring[i + 2], ring[i + 3]);
      if (a > u === b > u) continue;
      const q = v + (w - v) * (u - a) / (b - a); lo = Math.min(lo, q); hi = Math.max(hi, q);
    }
    return [lo, hi];
  };
    const first = TOWN, last = TIMBER - 0.1, end = roof[1] - 0.05;

  // Planks from edge to edge, and the dark underside. A sill lies between them and the cobbles.
  const wood = paint(0x85705a), gap = paint(0x4d4034), n = Math.round((end - first) / 0.32 / Math.sqrt(LARGE)), step = (end - first) / n;
  for (let i = 0; i < n; i++) {
    const u = first + i * step, a = edges(u + 0.001), b = edges(u + step - 0.001); if (![...a, ...b].every(isFinite)) continue;
    const y = (q: number) => level(q), g = u + 0.025, c = mix(wood, OLD, rnd() * 0.5, 0.88 + rnd() * 0.2);
    s.quad([...at(u, a[1], y(u))], [...at(g, a[1], y(g))], [...at(g, a[0], y(g))], [...at(u, a[0], y(u))], gap);
    s.quad([...at(g, a[1], y(g))], [...at(u + step, b[1], y(u + step))], [...at(u + step, b[0], y(u + step))], [...at(g, a[0], y(g))], c);
    s.quad([...at(u, a[0], y(u) - d.thick)], [...at(u + step, b[0], y(u) - d.thick)], [...at(u + step, b[1], y(u) - d.thick)], [...at(u, a[1], y(u) - d.thick)], DARK);
    yield* pace.rest();
  }
  { const y = level(first) - 0.012, a = [first - 0.34, first + 0.01]; beam(s, at((a[0] + a[1]) / 2, -3.72, y - 0.15), at((a[0] + a[1]) / 2, 4, y - 0.15), along, a[1] - a[0], 0.3, mix(OLD, STONE, 0.35, 0.8), true); }

  // The boarding: rough boards of uneven length, brown where the eaves keep them dry, grey below. The south side is boarded up to the rafters, with one small
  // window; the north side is open above the breast. The lower edge hangs deeper where the bridge rests on something.
  const middle = (u: number) => 0.34 - 0.81 * (u + 45.7) / 79.9; // the ridge runs a little askew
  const under = (v: number) => 401.31 - Math.abs(v) * 0.867 - 0.22, below = 1.32, WINDOW = [-19.1, -18.1], GREY = paint(0x7d776d);
  const water = d.piers.map(p => { const q = p.reduce<number[][]>((o, x, i) => (i % 2 ? o.push(local(p[i - 1], x)) : 0, o), []), a = q.map(v => v[0]); return { p, u: (Math.min(...a) + Math.max(...a)) / 2, wide: Math.max(...a) - Math.min(...a) }; });
  const rests = [...water.filter(w => w.wide > 2.4).map(w => w.u), TIMBER, first - 1], skirt = (u: number) => 1.15 + 0.45 * Math.max(0, Math.min(1, (4.8 - Math.min(...rests.map(r => Math.abs(r - u)))) / 3.2));
  for (const side of [-1, 1]) for (let u = first, from = first, count = 0; u < last;) {
    const w = (0.15 + rnd() * 0.1) * LARGE, e = Math.min(last, u + w), v = edges((u + e) / 2)[side < 0 ? 0 : 1]; u = e; if (!isFinite(v)) continue;
    const y = level(e), q = at(e, v, 0), low = Math.max(y - skirt(e) - rnd() * 0.05, world.terrain(q[0], q[2]) - 0.1), out = v + side * (0.09 + rnd() * 0.02), top = side < 0 ? y + 1.12 : under(v - middle(e)) - 0.22;
    const tone = 0.62 + rnd() * 0.3, mid = y - 0.25 - rnd() * 0.5, a = e - w + 0.012, inner = at(e, 0, y), high = mix(OLD, RED, rnd() * 0.5, tone), pale = mix(OLD, GREY, 0.3 + rnd() * 0.7, tone * 1.15);
    const spans = side > 0 && e > WINDOW[0] && e < WINDOW[1] ? [[low, y + 1], [y + 1.9, top]] : [[low, top]];
    for (const [p, r] of spans) for (const [g, h, c] of [[p, Math.min(mid, r), pale], [Math.max(p, mid), r, high]] as const) if (h > g) face(s, inner, at(a, out, h), at(e, out, h), at(e, out, g), at(a, out, g), c);
    // From inside, every fourth joint is enough, except beside the window.
    if (++count % 4 && u < last && (side < 0 || e < WINDOW[0] - 1 || e > WINDOW[1] + 1)) continue;
    const far = at(e, v + side * 9, y), b = from; from = e;
    for (const [p, r] of spans) face(s, far, at(b, v + side * 0.06, r), at(e, v + side * 0.06, r), at(e, v + side * 0.06, p), at(b, v + side * 0.06, p), mix(INNER, DARK, 0.25 + rnd() * 0.3));
    yield* pace.rest();
  }
  for (const o of [0.05, 0.14]) { // frame of the window
    const [a, b] = WINDOW, v = edges(a)[1] + o, y = level(a), c = mix(INNER, OLD, 0.4);
    for (const h of [y + 0.98, y + 1.92]) beam(s, at(a - 0.06, v, h), at(b + 0.06, v, h), over, 0.06, 0.1, c); for (const u of [a, b]) beam(s, at(u, v, y + 0.95), at(u, v, y + 1.95), along, 0.1, 0.06, c);
  }

  // Frames. The roof is that of the survey: ridge 401.31, eaves 396.54, 5.5 m out.
  // At the old town end the roof is hipped: there only posts, wall beams and plates.
  const hipped = -45.4, bays = Math.round((last - first - 0.6) / 3.7), bay = (last - first - 0.6) / bays;
  for (let k = 0; k <= bays; k++) {
    const u = first + 0.3 + k * bay, y = level(u), e = edges(u), m = middle(u); if (!isFinite(e[0])) continue;
    yield* pace.rest();
    for (const side of [-1, 1]) {
      const v = e[side < 0 ? 0 : 1] - side * 0.3, c = mix(INNER, OLD, rnd() * 0.6, 0.9 + rnd() * 0.15);
      beam(s, at(u, v, y - 0.02), at(u, v, under(v - m)), along, 0.3, 0.3, c);
      // Bent brace from the post to the rafter.
      const foot = y + 1.75, knee = v - side * 0.28, high = v - side * 1.35;
      if (u > hipped) beam(s, at(u, v - side * 0.08, foot), at(u, knee, foot + 0.7), along, 0.2, 0.2, c);
      if (u > hipped) beam(s, at(u, knee, foot + 0.68), at(u, high, under(high - m) - 0.12), along, 0.2, 0.2, c);
      // Stub of the cross beam below the boarding, and a cover board on every second one.
      const o = e[side < 0 ? 0 : 1] + side * 0.2;
      beam(s, at(u, m, y - below - 0.02), at(u, o, y - below - 0.02), along, 0.26, 0.34, DARK, true);
      if (k % 2 && k < bays) beam(s, at(u, o - side * 0.04, y - below - 0.3), at(u, o - side * 0.04, side < 0 ? y + 1.12 : under(e[1] - m) - 0.22), along, 0.3, 0.07, mix(OLD, RED, 0.2, 0.9));
      if (k === bays) continue;
      // Between the posts: a long wall beam and three slanted struts that lead the load to the nearest pier.
      const w = u + bay, f = edges(w)[side < 0 ? 0 : 1] - side * 0.3; if (!isFinite(f)) continue;
      beam(s, at(u, v + side * 0.06, y + 1.98), at(w, f + side * 0.06, level(w) + 1.98), over, 0.2, 0.36, c);
      beam(s, at(u, v, under(v - m) - 0.1), at(w, f, under(f - middle(w)) - 0.1), over, 0.24, 0.26, c);
      const near = water.reduce((a, b) => Math.abs(b.u - u - bay / 2) < Math.abs(a.u - u - bay / 2) ? b : a), up = near.u < u + bay / 2;
      for (let i = 0; i < 3; i++) {
        const h = 1.75 - i * 0.55, [p, q] = up ? [u, w] : [w, u], [pv, qv] = up ? [v, f] : [f, v];
        beam(s, at(p + (q - p) * (i * 0.12), pv + side * 0.02, level(p) + 0.1), at(q, qv + side * 0.02, level(q) + h), over, 0.17, 0.2, mix(INNER, RED, rnd() * 0.35, 0.9 + rnd() * 0.15));
      }
    }
    // Collar beam high above the riders, and rafters.
    if (u < hipped) continue;
    const h = under(1.9);
    beam(s, at(u, m - 1.95, h), at(u, m + 1.95, h), along, 0.2, 0.24, INNER);
    beam(s, at(u, m - 0.9, h), at(u, m, under(0) - 0.1), along, 0.14, 0.14, INNER); beam(s, at(u, m + 0.9, h), at(u, m, under(0) - 0.1), along, 0.14, 0.14, INNER);
    for (const half of k < bays ? [0, 0.5] : [0]) for (const side of [-1, 1]) beam(s, at(u + half * bay, m, under(0)), at(u + half * bay, m + side * 5.35, under(5.35) + 0.04), along, half ? 0.13 : 0.2, half ? 0.16 : 0.22, half ? DARK : INNER);
  }
  for (const v of [-3, -1, 1, 3]) for (let u = first; u < last - 0.1; u += 4) { const w = Math.min(last, u + 4); beam(s, at(u, v, level(u) - d.thick - 0.2), at(w, v, level(w) - d.thick - 0.2), over, 0.3, 0.42, DARK); }
  yield* pace.rest();

  // The roof goes on over the stone pier: plates and two more pairs of rafters, the last one with a collar.
  for (const side of [-1, 1]) for (const o of [0.3, -1.35]) { const v = (u: number) => edges(TIMBER - 0.1)[side < 0 ? 0 : 1] - side * o - middle(TIMBER) + middle(u), y = (u: number) => under(v(u) - middle(u)) - 0.16; beam(s, at(last - 0.4, v(last - 0.4), y(last - 0.4)), at(end - 0.6, v(end - 0.6), y(end - 0.6)), over, 0.22, 0.24, INNER, true); }
  for (const u of [33.2, end - 0.12]) { const m = middle(u); for (const side of [-1, 1]) beam(s, at(u, m, under(0)), at(u, m + side * 5.35, under(5.35) + 0.04), along, 0.18, 0.2, INNER, true); if (u > 34) beam(s, at(u, m - 1.95, under(1.9)), at(u, m + 1.95, under(1.9)), along, 0.16, 0.22, INNER); }
  // The boards of the roof reach the last rafters, or daylight would show between them.
  for (const side of [-1, 1]) beam(s, at(end - 0.45, middle(end), under(0) + 0.15), at(end - 0.45, middle(end) + side * 5.35, under(5.35) + 0.19), along, 0.86, 0.03, mix(INNER, DARK, 0.5));
  // Struts from the stone pier to the beams.
  for (const v of [3, 1, -1, -3]) { const wall = 32 - (3.36 - v) * 0.1176, y = (u: number) => level(u) - 1.2; for (const [foot, reach, w] of [[390.3, 4.4, 0.32], [391.9, 2.9, 0.22], [392.1, 1.5, 0.18]]) beam(s, at(wall + 0.1, v, foot), at(wall - reach, v, y(wall - reach)), over, w * 0.9, w, mix(OLD, INNER, rnd() * 0.4, 0.8 + rnd() * 0.2)); }
  for (const v of [2.9, 1, -1, -2.9]) for (const [foot, reach, w] of [[390.7, 4.2, 0.32], [392, 2.7, 0.22]]) beam(s, at(-44.7, v, foot), at(-44.6 + reach, v, level(-44.6 + reach) - 1.2), over, w * 0.9, w, mix(OLD, INNER, rnd() * 0.4, 0.8 + rnd() * 0.2)); // the same at the town end
  for (const { u, wide } of water) if (wide > 2.4) { trestle(u); yield* pace.rest(); }
  masonry(s, at, -49.27, -44.57, -4.3, 4.5, 387, u => level(u) - d.thick - 0.02, rnd);
  yield* approach(s, at, u => level(u), (x, z) => world.surveyed(x, z), rnd, pace);

  /** Two rows of posts across the bridge, held by beams and crosses, with struts to both sides that carry the deck. */
  function trestle(u: number) {
    const foot = 387.2, head = level(u) - below - 0.15, low = 390.6, high = 392.1, tone = () => mix(OLD, INNER, rnd() * 0.5, 0.75 + rnd() * 0.35);
    for (const r of [-1.35, 1.35]) {
      const out = Math.sign(r), lean = (v: number, y: number) => v * (1 - 0.14 * (y - foot) / (head - foot));
      for (const v of [5.5, 4.5, 3.4, 2.3, -1.9, -3, -4.1, -5.1]) beam(s, at(u + r * 1.12, v, foot), at(u + r, lean(v, head), head), along, 0.29, 0.29, tone());
      // Outermost posts lean against the boarding.
      for (const v of [6.4, -6]) { const e = edges(u)[v < 0 ? 0 : 1] + Math.sign(v) * 0.24; beam(s, at(u + r * 1.12, v, foot), at(u + r, e, level(u) - 0.6), along, 0.24, 0.24, tone()); }
      for (const y of [low, high]) beam(s, at(u + r + out * 0.2, lean(6.1, y), y), at(u + r + out * 0.2, lean(-5.7, y), y), along, 0.16, 0.26, tone(), true);
      for (const [a, b] of [[5.7, 2.2], [-5.4, -1.8]]) { beam(s, at(u + r + out * 0.3, a, low - 0.1), at(u + r + out * 0.3, b, 388.3), along, 0.12, 0.22, tone()); beam(s, at(u + r + out * 0.22, a * 0.9, low), at(u + r + out * 0.22, b, high + 0.7), along, 0.12, 0.2, tone()); }
      beam(s, at(u + r, 4.4, head), at(u + r, -4.4, head), along, 0.3, 0.34, DARK, true);
      for (const v of [3.4, 0.2, -3.2]) for (const [reach, start] of [[3.2, high], [4.8, 391.4], [6.4, low]]) beam(s, at(u + r, v, start), at(u + out * reach, v, level(u + out * reach) - d.thick - 0.45), over, 0.22, 0.24, tone());
    }
    // In front of them one long heavy post, against ice and driftwood: up to the eaves.
    for (const [v, h] of [[7, 1.95], [-6.8, 1.9]]) { const e = edges(u)[v < 0 ? 0 : 1] + Math.sign(v) * 0.3; beam(s, at(u, v, foot - 0.4), at(u, e, level(u) + h), along, 0.36, 0.36, mix(OLD, GREY, 0.7, 0.95), true); beam(s, at(u + 0.05, v + Math.sign(v) * 0.34, foot - 0.4), at(u + 0.05, v * 0.93 + Math.sign(v) * 0.3, 391.3), along, 0.32, 0.3, mix(OLD, GREY, 0.9, 1.05), true); }
    for (const y of [low, high]) for (const v of [4.6, 2.2, -1.9, -4.2]) beam(s, at(u - 1.7, v, y + 0.24), at(u + 1.7, v, y + 0.24), over, 0.2, 0.22, tone(), true);
  }
}

/** Abutment of large, uneven blocks of light stone. */
function masonry(s: Strips, at: (u: number, v: number, y: number) => P, u0: number, u1: number, v0: number, v1: number, foot: number, top: (u: number) => number, rnd: () => number) {
  const mid = at((u0 + u1) / 2, (v0 + v1) / 2, foot + 3), sides: [number, number, number, number][] = [[u0, v1, u1, v1], [u1, v1, u1, v0], [u1, v0, u0, v0]], joint = paint(0x8a8069);
  for (const [a, b, c, d] of sides) {
    const long = Math.hypot(c - a, d - b), p = (k: number, y: number) => { const u = a + (c - a) * k; return at(u, b + (d - b) * k, Math.min(y, top(u))); };
    for (let y = foot, row = 0; y < top(a); y += 0.48, row++) for (let k = row % 2 ? -0.4 / long : 0; k < 1;) {
      const e = Math.min(1, k + (0.7 + rnd() * 0.7) / long), f = Math.max(0, k), g = 0.03 / long; k = e;
      face(s, mid, p(f, y), p(e, y), p(e, y + 0.48), p(f, y + 0.48), joint);
      const q = (h: number, z: number): P => { const [x, yy, zz] = p(h, z), l = Math.hypot(x - mid[0], zz - mid[2]); return [x + (x - mid[0]) / l * 0.03, yy, zz + (zz - mid[2]) / l * 0.03]; };
      face(s, mid, q(f + g, y + 0.03), q(e - g, y + 0.03), q(e - g, y + 0.45), q(f + g, y + 0.45), mix(STONE, OLD, rnd() * 0.3, 0.92 + rnd() * 0.16));
    }
  }
}

/** The stone approach: outer walls of field stones with a ring of wedge stones around each arch, barrels, piers with buttresses, parapets on both sides. */
function* approach(s: Strips, at: (u: number, v: number, y: number) => P, level: (u: number) => number, land: (x: number, z: number) => number, rnd: () => number, pace: Pace): Generator<void> {
  const FOOT = 387, RING = 0.42, joint = paint(0x85827a), LICHEN = paint(0x84827a), PALE = paint(0xc8c6be), STONE = paint(0xb2afa5), WARM = paint(0xa09a8d), DAMP = paint(0x7f7a70), stone = () => mix(STONE, rnd() < 0.3 ? WARM : PALE, 0.1 + rnd() * 0.5, 0.95 + rnd() * 0.09);
  const shape = (jambs: [number, number], a: Arch, more = 0) => { const c = (jambs[0] + jambs[1]) / 2, r = (jambs[1] - jambs[0]) / 2 + more, h = a.crown - a.spring + more; return { c, r, at: (k: number) => [c - r * Math.cos(k * Math.PI), a.spring + h * Math.sin(k * Math.PI)], over: (u: number) => Math.abs(u - c) < r ? a.spring + h * Math.sqrt(1 - ((u - c) / r) ** 2) : -Infinity }; };
  /** Ashlar between two corners seen from above, from `y0` to `y1`; `lean`: how far the foot stands out, away from `mid`. */
  const ashlar = (p: [number, number], q: [number, number], mid: P, y0: number, y1: number, size = 0.9) => {
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / size)), rows = Math.max(1, Math.round((y1 - y0) / 0.46)), on = (k: number, y: number): P => at(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, y);
    face(s, mid, on(0, y0), on(1, y0), on(1, y1), on(0, y1), joint);
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), g = 0.012 / l, [e, f] = [on(0, y0), on(1, y0)], nx = (f[2] - e[2]) / l, nz = (e[0] - f[0]) / l, k = 0.02 * Math.sign(nx * (e[0] - mid[0]) + nz * (e[2] - mid[2])), out = (t: number, y: number): P => { const [x, yy, z] = on(t, y); return [x + nx * k, yy, z + nz * k]; };
    for (let r = 0; r < rows; r++) for (let i = 0; i < n + r % 2; i++) { const o = r % 2 ? 0.5 : 0, a = Math.max(0, (i - o + (rnd() - 0.5) * 0.2) / n) + g, b = Math.min(1, (i + 1 - o) / n) - g, y = y0 + (y1 - y0) * r / rows + 0.012, h = y0 + (y1 - y0) * (r + 1) / rows - 0.012; face(s, mid, out(a, y), out(b, y), out(b, h), out(a, h), stone()); }
  };
  for (const side of [1, -1]) {
    const wall = side > 0 ? south : north, last = side > 0 ? 46.9 : 45.4, jambs = ARCHES.map(a => side > 0 ? a.s : a.n), arches = ARCHES.map((a, i) => shape(jambs[i], a)), rings = ARCHES.map((a, i) => shape(jambs[i], a, RING));
    const top = (u: number) => level(u) + (u < PARAPET[0] || u > PARAPET[1] ? 0 : 1.1 - 0.0025 * (u - 39.3) ** 2), v = (u: number, out = 0) => wall(u) + side * out, inside = (u: number, y: number) => at(u, 0, y);
    // The wall itself, in the colour of the joints, in upright strips down to the arches; above the deck it is the parapet.
    const cuts = [TIMBER, ...PARAPET, last, ...arches.flatMap(a => Array.from({ length: 13 }, (_, k) => a.at(k / 12)[0])), 34.6, 40.3, 41, 43.6].filter(u => u <= last).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i] + 1e-4, b = cuts[i + 1] - 1e-4, m = (a + b) / 2; if (b - a < 0.01) continue;
      const open = arches.findIndex(q => Math.abs(m - q.c) < q.r), low = (u: number) => open < 0 ? FOOT : Math.max(ARCHES[open].spring, arches[open].over(u)), brim = m > PARAPET[0] && m < PARAPET[1];
      face(s, inside(m, 392), at(a, v(a), low(a)), at(b, v(b), low(b)), at(b, v(b), level(b)), at(a, v(a), level(a)), joint);
      if (!brim) continue;
      const tone = mix(LICHEN, STONE, 0.25 + rnd() * 0.35, 0.9 + rnd() * 0.12);
      const cut = [0, 0.3 + rnd() * 0.12, 0.64 + rnd() * 0.1, 1], h = (u: number, k: number) => level(u) - 0.05 + (top(u) - level(u) + 0.05) * k;
      for (let k = 0; k < 3; k++) {
        const dull = 0.9 + rnd() * 0.18;
        face(s, inside(m, 392), at(a, v(a, 0.012), h(a, cut[k])), at(b, v(b, 0.012), h(b, cut[k])), at(b, v(b, 0.012), h(b, cut[k + 1])), at(a, v(a, 0.012), h(a, cut[k + 1])), mix(tone, k ? tone : STONE, 0.5, dull));
        face(s, at(m, v(m, 9), 392), at(a, v(a, -THICK), h(a, cut[k])), at(b, v(b, -THICK), h(b, cut[k])), at(b, v(b, -THICK), h(b, cut[k + 1])), at(a, v(a, -THICK), h(a, cut[k + 1])), mix(tone, STONE, 0.4, dull));
      }
      face(s, at(m, v(m), 380), at(a, v(a), top(a)), at(b, v(b), top(b)), at(b, v(b, -THICK), top(b)), at(a, v(a, -THICK), top(a)), mix(tone, PALE, 0.35));
    }
    for (const u of PARAPET) if (u <= last || side < 0) { const e = Math.min(u, last - 1e-3); face(s, at(39, v(39), 395), at(e, v(e), level(e) - 0.05), at(e, v(e, -THICK), level(e) - 0.05), at(e, v(e, -THICK), top(e)), at(e, v(e), top(e)), mix(STONE, PALE, 0.4)); }
    yield* pace.rest();
    // Field stones in rough courses, a little proud of the joints; they stop at the ring of the arches.
    for (let y = 388.2; y < 394.3;) {
      const h = Math.min(y + (0.17 + rnd() * 0.15) * LARGE, level(40) - 0.04), out = 0.02 + rnd() * 0.02; let free = [[TIMBER, last]];
      arches.forEach((q, i) => { if ((y + h) / 2 < ARCHES[i].spring) free = free.flatMap(([a, b]) => b < q.c - q.r || a > q.c + q.r ? [[a, b]] : [[a, q.c - q.r], [q.c + q.r, b]]); });
      for (const [a, b] of free) for (let u = a; u < b - 0.05;) {
        const e = Math.min(b, u + (0.3 + rnd() * 0.55) * LARGE), f = u + 0.02, g = e - 0.015, low = (w: number) => Math.min(h, Math.max(y, ...rings.map((q, i) => h > ARCHES[i].spring ? q.over(w) : -Infinity))), p = low(f), q = low(g); u = e;
        if (g > f && (p < h - 0.02 || q < h - 0.02)) face(s, inside((f + g) / 2, y), at(f, v(f, out), p + 0.015), at(g, v(g, out), q + 0.015), at(g, v(g, out), h - 0.012), at(f, v(f, out), h - 0.012), stone());
      }
      y = h + 0.004; if (h >= level(40) - 0.05) break; yield* pace.rest();
    }
    // Wedge stones around the arches.
    ARCHES.forEach((_, i) => { const n = i ? 19 : 29; for (let k = 0; k < n; k++) {
      const a = (k + 0.04) / n, b = (k + 0.96) / n, far = 1 + (rnd() - 0.5) * 0.25, pt = (t: number, w: number) => { const p = arches[i].at(t), q = rings[i].at(t); return at(p[0] + (q[0] - p[0]) * w, v(p[0], 0.045), p[1] + (q[1] - p[1]) * w); };
      face(s, inside(arches[i].c, 392), pt(a, 0), pt(b, 0), pt(b, far), pt(a, far), stone());
    } });
  }
  yield* pace.rest();
  // The barrels: from one outer wall to the other, with the sides of the piers below them.
  for (const a of ARCHES) {
    const S = shape(a.s, a), N = shape(a.n, a), rows = 16, across = 7;
    const on = (p: number[], q: number[], k: number): P => { const v0 = south(p[0]) + 0.045, v1 = north(q[0]) - 0.045; return at(p[0] + (q[0] - p[0]) * k, v0 + (v1 - v0) * k, p[1]); };
    for (let i = 0; i < rows; i++) for (let k = 0; k < across; k++) { const o = i % 2 ? 0.5 : 0, k0 = Math.max(0, (k - o) / across), k1 = k === across - 1 ? 1 : (k + 1 - o) / across, p = [S.at(i / rows), S.at((i + 1) / rows)], q = [N.at(i / rows), N.at((i + 1) / rows)]; face(s, at((S.c + N.c) / 2, 0, 399), on(p[0], q[0], k0), on(p[0], q[0], k1), on(p[1], q[1], k1), on(p[1], q[1], k0), mix(stone(), DAMP, 0.45)); }
    for (const e of [0, 1]) ashlar([a.s[e], south(a.s[e]) + 0.045], [a.n[e], north(a.n[e]) - 0.045], at(a.s[e] + (e ? 5 : -5), 0, 390), FOOT, a.spring, 1);
    yield* pace.rest();
  }
  // The first pier below the timber: face to the river, top, north side; above it the end of the masonry.
  const beams = level(TIMBER) - 1.12, river: P = at(33, 0, 390);
  ashlar([32, 3.36], [31.14, -3.84], river, FOOT, beams); ashlar([31.14, -3.84], [TIMBER, -3.85], river, FOOT, beams); ashlar([32, 3.37], [TIMBER, 3.37], river, FOOT, beams);
  face(s, at(32, 0, 380), at(32, 3.36, beams), at(31.14, -3.84, beams), at(TIMBER, -3.85, beams), at(TIMBER, 3.37, beams), STONE);
  ashlar([TIMBER, 3.38], [TIMBER, -3.85], at(40, 0, 393), beams, level(TIMBER) - 0.03);
  // Buttresses of large blocks, wider at the foot, with a sloping cap.
  for (const { plan, cap } of BLOCKS) {
    const side = Math.sign(plan[0][1]), c = [(plan[0][0] + plan[3][0]) / 2, (plan[0][1] + plan[3][1]) / 2], mid = at(c[0], c[1], cap - 2), rows = 11;
    const on = ([u, v]: number[], y: number) => { const k = 1 + 0.12 * Math.max(0, (390.6 - y) / 3.6); return [c[0] + (u - c[0]) * k, c[1] + (v - c[1]) * k]; };
    for (let r = 0; r < rows; r++) { const y0 = FOOT + (cap - FOOT) * r / rows, y1 = FOOT + (cap - FOOT) * (r + 1) / rows; for (let i = 0; i < 3; i++) {
      const parts = i === 1 ? r % 2 ? [0, 0.5, 1] : [0, 0.32, 1] : [0, 1], [a0, b0, a1, b1] = [on(plan[i], y0), on(plan[i + 1], y0), on(plan[i], y1), on(plan[i + 1], y1)];
      for (let k = 0; k + 1 < parts.length; k++) { const p = (a: number[], b: number[], t: number, y: number) => at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, y), [f, g] = [parts[k], parts[k + 1]]; face(s, mid, p(a0, b0, f, y0), p(a0, b0, g, y0), p(a1, b1, g, y1), p(a1, b1, f, y1), mix(PALE, STONE, rnd() * 0.8, 0.95 + rnd() * 0.08)); }
    } }
    const [a, b, d, e] = plan, up = (p: number[]) => at(p[0], p[1] + side * 0.03, cap + 0.32), flat = (p: number[]) => at(p[0], p[1], cap), light = mix(PALE, STONE, 0.3);
    face(s, mid, flat(b), flat(d), up(e), up(a), light); face(s, mid, flat(a), flat(b), up(a), up(a), light); face(s, mid, flat(d), flat(e), up(e), up(e), light);
    yield* pace.rest();
  }
  // On both sides of the bridge the bank goes on as a wall, with a railing where it is high; a low one stands at the river. Both sink into the ground at their ends.
  const iron = paint(0x59646a), side = [AXIS[2], AXIS[3]] as const;
  const wall = (part: Part, i: number, from: number, to: number, foot: number) => {
    const u = part.at[i + 1], n = Math.round((to - from) / 0.8), top = (v: number) => Math.max(strip(part, i, u, v, land), strip(part, i + 1, u, v, land)) + (i ? 0.05 : 0.08), mid = at(u + 5, (from + to) / 2, 391);
    for (let k = 0; k < n; k++) {
      const a = from + (to - from) * k / n, b = from + (to - from) * (k + 1) / n, p = top(a), q = top(b), rows = Math.max(1, Math.round((Math.max(p, q) - foot) / 0.44));
      for (let r = 0; r < rows; r++) { const m = r % 2 ? 0.5 : 0.98, h = (t: number, j: number) => foot + (p + (q - p) * t - foot) * j / rows; for (const [f, g] of [[0, m], [m, 1]]) if (g - f > 0.05) face(s, mid, at(u - 0.02, a + (b - a) * f + 0.012, h(f, r) + 0.012), at(u - 0.02, a + (b - a) * g - 0.012, h(g, r) + 0.012), at(u - 0.02, a + (b - a) * g - 0.012, h(g, r + 1) - 0.012), at(u - 0.02, a + (b - a) * f + 0.012, h(f, r + 1) - 0.012), stone()); }
      face(s, mid, at(u, a, foot), at(u, b, foot), at(u, b, q), at(u, a, p), joint);
      const light = mix(PALE, STONE, 0.35); // the coping
      face(s, at(u + 0.2, (a + b) / 2, 380), at(u - 0.04, a, p), at(u - 0.04, b, q), at(u + 0.36, b, q), at(u + 0.36, a, p), light); face(s, mid, at(u - 0.04, a, p - 0.16), at(u - 0.04, b, q - 0.16), at(u - 0.04, b, q), at(u - 0.04, a, p), light);
    }
    return top;
  };
  const [, up, down] = PARTS, corner = up.v[1], far = wall(up, 2, up.v[0], corner, 389.6), top = wall(down, 2, corner, 8.2, 389.6); wall(down, 0, -6.6, 15.5, 388);
  ashlar([BANK, corner], [up.at[3], corner], at(46, -3, 392), 389.6, level(BANK) - 0.03); // the corner of the surveyed deck
  for (const [a, b, u, high] of [[RAIL[0], corner, up.at[3], far], [corner, -4.3, BANK, top], [3.4, RAIL[1], BANK, top]] as [number, number, number, typeof top][]) {
    const n = Math.round((b - a) / 1.3), w0 = u + 0.14;
    for (let k = 0; k <= n; k++) { const v = a + (b - a) * k / n; beam(s, at(w0, v, high(v) - 0.05), at(w0, v, high(v) + 1.05), side, 0.05, 0.05, iron); if (k < n) { const w = a + (b - a) * (k + 1) / n; for (const h of [1.05, 0.72, 0.4, 0.1]) beam(s, at(w0, v, high(v) + h), at(w0, w, high(w) + h), side, h > 1 ? 0.08 : 0.03, 0.04, iron, true); } }
  }
}
