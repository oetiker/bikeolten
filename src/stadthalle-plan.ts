/**
 * Plan of the Stadthalle and its forecourt: frame of the hall, wings, terrace with steps, beds, fountain; the height of the ground on it and what stops a bicycle.
 * Hall from swissBUILDINGS3D, everything on the ground from the aerial image of 2024 (10 cm).
 */
import { device } from './device';
import type { P2 } from './town-buildings';
import { TILE, type Tile } from './tile';

/** Name by which src/churches.ts finds the house. */
export const NAME = 'house-stadthalle';
/** Sizes of the hall, metres; heights above sea. SLOPES: where the roof bends. shelf: top of the annex. */
export const HALL = { WIDE: 53.25, LONG: 52.5, EAVES: 424.55, RIDGE: 428.9, SLOPES: [7.7, 44.8], shelf: 422.2 };
/** The frame: from the north corner u runs along the glazed front to the south-west, v along the gable side to the south-east. */
const O: P2 = [-249.8, 802.9], U: P2 = [-0.5373, 0.8434], V: P2 = [0.8434, 0.5373];
export const at = (u: number, v: number): P2 => [O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1]];
export const local = (x: number, z: number): P2 => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * V[0] + (z - O[1]) * V[1]];

/** Flat-roofed wings: outline, seen from outside from left to right, how many of its sides are free, foot of the walls. */
export const WINGS: { ring: P2[]; open: number; foot: number }[] = [
  { ring: [[-264, 825.1], [-274.4, 818.5], [-281.4, 829.4], [-278.9, 847.4]], open: 3, foot: 416.2 },
  { ring: [[-224.5, 861.1], [-214.4, 867.6], [-199.9, 845], [-210.1, 838.5]], open: 3, foot: 417.2 },
];
export const YARD: P2[] = [[-246.3, 870.8], [-278.7, 850.4], [-278.4, 859.5], [-258.4, 872.3], [-264.1, 881.4], [-256.2, 886.4]];
/** Height of the terrace before the entrance, and of the asphalt around it. */
export const TERRACE = 418.6;
/** Porch in the frame of the front of the wing. */
export const DOOR = { s0: 3.4, s1: 10.2, d0: 0.3, d1: 1.75, top: 420.95, lintel: 420.42 };

const inside = (ring: P2[], x: number, z: number) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [d, e] = ring[j]; if (b > z !== e > z && x < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };
export { inside };

// --- fountain -----------------------------------------------------------------------------

/** Middle of the dome; heights of the fountain count from its water. */
export const FOUNTAIN = { x: -269.9, y: 417.75, z: 798.9, dome: 3.05, high: 0.95 };
/** Edge of the small paving stones, and edge of the water, seen from above. */
export const SETTS: P2[] = [[-271, 790.7], [-268, 790.9], [-264, 791.8], [-260.2, 793], [-262.5, 797], [-265.5, 801.2], [-267.6, 803.6], [-270, 804.6], [-276.4, 805.6], [-276.9, 802], [-277.1, 798.5], [-276.5, 796.6], [-274.7, 794.5]];
export const POOL: P2[] = [[-274.2, 798.3], [-274, 800.5], [-272.9, 801.9], [-271, 802.6], [-269, 802.4], [-267.4, 801.3], [-266.5, 799.8], [-266.4, 798], [-267, 796], [-267.9, 794.6], [-269.8, 794.4], [-271.5, 795.1], [-273.1, 796.6]];
/** Beds of flowers beside it and pale boulders [x, z, size]. */
export const PATCHES: P2[][] = [[[-272.6, 792.9], [-271.9, 793.4], [-273.8, 795.6], [-274.6, 795]], [[-266.2, 795.4], [-264.6, 795.6], [-263.4, 796.9], [-264.6, 799.2], [-265.1, 798.5], [-265.5, 797]], [[-275.9, 802], [-275.2, 801.9], [-273, 803.8], [-273.4, 804.6], [-275.2, 803.7]]];
export const BOULDERS: [number, number, number][] = [[-271.3, 792.8, 0.45], [-262.5, 793.9, 0.6], [-264, 795, 0.4], [-263.1, 795.6, 0.45], [-265.2, 800.2, 0.65], [-274.6, 801.3, 0.5]];
/** The two horns: corners of their cross-sections from the foot to the cut end, [x, y, z] four times, from the middle of the dome. Measured in the photo from the north-west; the side away from it is a guess. */
export const TALL: number[][] = [
  [1.06, 0.72, 0.35, 1.03, 0.71, 1.02, 0.55, 0.73, 1.2, 0.58, 0.74, 0.54],
  [0.87, 1.56, 0.3, 0.8, 1.55, 0.99, 0.4, 1.39, 1.21, 0.47, 1.41, 0.53],
  [0.64, 2.37, 0.23, 0.5, 2.37, 0.96, 0.17, 2.04, 1.22, 0.31, 2.06, 0.52],
  [0.4, 3.17, 0.16, 0.18, 3.17, 0.95, -0.16, 2.64, 1.24, 0.05, 2.68, 0.5],
  [0.06, 3.93, 0.06, -0.19, 3.94, 0.94, -0.61, 3.16, 1.27, -0.37, 3.23, 0.49],
  [-0.32, 4.66, -0.05, -0.61, 4.67, 0.93, -1.11, 3.62, 1.3, -0.82, 3.73, 0.47],
  [-0.78, 5.33, -0.19, -1.07, 5.37, 0.91, -1.68, 3.99, 1.33, -1.38, 4.13, 0.43],
  [-1.29, 5.95, -0.36, -1.63, 5.97, 0.88, -2.3, 4.27, 1.35, -1.96, 4.49, 0.39],
  [-1.87, 6.49, -0.56, -2.25, 6.48, 0.84, -2.95, 4.45, 1.37, -2.57, 4.78, 0.33],
];
export const SMALL: number[][] = [
  [-4.92, 0.21, -2.42, -5.12, 0.21, -1.43, -4.05, 0.2, -1.21, -3.85, 0.2, -2.2],
  [-4.88, 0.55, -2.41, -5.1, 0.55, -1.36, -4.16, 0.4, -1.17, -3.94, 0.4, -2.22],
  [-4.81, 0.87, -2.4, -5.04, 0.87, -1.25, -4.24, 0.6, -1.09, -4, 0.6, -2.23],
  [-4.69, 1.2, -2.38, -4.94, 1.2, -1.13, -4.25, 0.8, -0.98, -3.99, 0.8, -2.23],
  [-4.49, 1.5, -2.33, -4.77, 1.5, -0.96, -4.19, 0.99, -0.84, -3.91, 0.99, -2.22],
  [-4.19, 1.74, -2.27, -4.51, 1.74, -0.69, -4.05, 1.12, -0.6, -3.73, 1.12, -2.18],
  [-3.81, 1.94, -2.2, -4.19, 1.94, -0.35, -3.84, 1.15, -0.28, -3.46, 1.15, -2.12],
];

/** Asphalt around the fountain rises to the south-east. */
const lie = (x: number, z: number) => 417.7 + 0.024 * (x + 276 + z - 796);
/** Distance from the middle of the fountain to an outline, in the direction (dx, dz). */
export function reach(ring: P2[], dx: number, dz: number): number {
  const { x, z } = FOUNTAIN; let far = 0;
  ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], ex = bx - ax, ez = bz - az, d = dx * ez - dz * ex; if (Math.abs(d) < 1e-9) return; const t = ((ax - x) * ez - (az - z) * ex) / d, s = ((ax - x) * dz - (az - z) * dx) / d; if (t > far && s >= 0 && s <= 1) far = t; });
  return far;
}
/** Height of the paving round the pool: a low mound between the asphalt and the rim. */
export function mound(x: number, z: number): number {
  const dx = x - FOUNTAIN.x, dz = z - FOUNTAIN.z, l = Math.hypot(dx, dz) || 1, a = reach(POOL, dx / l, dz / l), b = reach(SETTS, dx / l, dz / l), t = Math.max(0, Math.min(1, (b - l) / Math.max(0.5, b - a - 0.5)));
  return lie(x, z) + 0.03 + 0.3 * t * (2 - t);
}

// --- terrace, steps, beds -----------------------------------------------------------------

/** The four steps with their bent corners: lower and upper line. */
export const LOWER: P2[] = [[-261.7, 809], [-264.9, 806.7], [-271.1, 807.9], [-274.2, 812.4]], UPPER: P2[] = [[-262, 810.3], [-265, 808], [-270.4, 809.1], [-273, 813]], RISERS = 4, ASPHALT = 417.9;
export const FLOOR: P2[] = [...UPPER, [-276.5, 815.8], [-274.4, 818.5], [-264, 825.1], [-256.6, 813.7], [-260.4, 811.2]];
/** Beds and boulders along the front in the frame of the hall: from u to u, from v to v. */
export const ROSES = [-1.7, 10.6, -6.3, -4.7], BORDER = [2.7, 11, -3.1, -1.75], STONES = [0.5, 26, -1.75, -0.1];
/** Tubs with red flowers and a globe lamp. */
export const TUBS: P2[] = [[-260.9, 809.8], [-274, 813.2]];
export const POLES: P2[] = [[-255, 800.9], [-256.6, 803.7], [-258.2, 806.4]];
/** Globe lamps [x, z, foot]. */
export const LAMPS: [number, number, number][] = [[-260.9, 809.8, 419], [-274, 813.2, 419], [-276, 817.3, 418.3], [-253.9, 786.6, 417.9]];
export const SIGN: [P2, P2] = [[-248.2, 800.0], [-249.7, 800.4]];
/** Shrubs along the annex, conifers beside the terrace, as trees of the world: x, z, height, kind as in src/plants.ts. */
const PLANTS: number[][] = [[-276.2, 811.6, 8.4, 3], [-278.6, 812.6, 9.6, 3], [-279.4, 816, 8.8, 3], ...([[-3.9, 1.6, 2.6], [-4.2, -1.2, 1.9], [-3.8, 5.2, 1.7], [-3.9, 14.5, 1.8], [-4.1, 18, 2.6], [-4, 21, 2.4], [-3.8, 24.5, 1.6], [-4, 29, 2.1], [-3.9, 33, 1.5], [-4.1, 37.5, 2.4], [-4, 41, 2], [-3.9, 46, 1.7]] as const).map(([u, v, h]) => [...at(u, v), h, 4])];

/** Bicycle stand beside the car park: its edge along the road, how deep it is, underside of the roof; and the hedge behind it. */
export const STAND = { road: [[-239.35, 797.55], [-221, 809]] as [P2, P2], long: 21.64, deep: 5.15, under: 419.8 }, HEDGE: [P2, P2] = [[-236.35, 792.35], [-218.9, 803.25]];
/** Its posts [along the road, away from it]. */
export const PROPS: P2[] = [0, 1, 2, 3, 4, 5].flatMap(i => [0.25, 4.85].map((d): P2 => [0.3 + i * (STAND.long - 0.6) / 5, d]));
const [[SX, SZ], [TX, TZ]] = STAND.road, stand = (x: number, z: number): P2 => [((x - SX) * (TX - SX) + (z - SZ) * (TZ - SZ)) / STAND.long, ((x - SX) * (TZ - SZ) - (z - SZ) * (TX - SX)) / STAND.long];

/** Six rows of five bicycles below its roof, seen along the road and back from it; the ground rises a little along the stand. Their fronts point to the hedge, a covered way stays free before them. */
export const ROWS = { first: 3.07, step: 3.1, count: 6, back: 3.75, ground: 417.668, rise: 0.0088 };
/** Device `safe` keeps the house of the survey and the ground as it was: nothing may be solid that is not drawn. */
const PLAIN = device.kind === 'safe';
const { min, max, hypot, floor, abs } = Math, BOX = [-282, 786, -199, 881];
const toLine = (line: P2[], x: number, z: number) => { let d = 99; for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], ex = line[i][0] - a, ez = line[i][1] - b, t = max(0, min(1, ((x - a) * ex + (z - b) * ez) / (ex * ex + ez * ez))); d = min(d, hypot(x - a - ex * t, z - b - ez * t)); } return d; };
const STEPS: P2[] = [...LOWER, ...[...UPPER].reverse()];
/** Height of what wheels stand on before the hall, or null elsewhere. */
export function hallFloor(x: number, z: number): number | null {
  if (PLAIN || x > -256 || x < -277.5 || z < 790 || z > 826) return null;
  if (inside(FLOOR, x, z)) return TERRACE;
  if (inside(STEPS, x, z)) { const a = toLine(LOWER, x, z), b = toLine(UPPER, x, z), rise = (TERRACE - ASPHALT) / RISERS; return ASPHALT + rise + (TERRACE - ASPHALT - rise) * a / (a + b || 1); }
  return inside(SETTS, x, z) ? mound(x, z) : null;
}

const HOUSE: P2[] = [at(-1.35, 0), at(-2.75, 1.4), at(-2.75, HALL.LONG - 1.4), at(-1.35, HALL.LONG), at(HALL.WIDE + 0.4, HALL.LONG), at(HALL.WIDE + 1.7, HALL.LONG - 1.3), at(HALL.WIDE + 1.7, 1.3), at(HALL.WIDE + 0.4, 0)];
const foot = (list: number[][]): P2[] => [0, 3, 6, 9].map(k => [FOUNTAIN.x + list[0][k], FOUNTAIN.z + list[0][k + 2]]);
const DOORWAY: P2 = [-0.846, -0.533];
/** What stops a bicycle. */
export function solidAt(x: number, z: number): boolean {
  const [u, v] = local(x, z), box = ([a, b, c, d]: number[], e = 0.1) => u > a - e && u < b + e && v > c - e && v < d + e;
  if (inside(HOUSE, x, z) || WINGS.some(w => inside(w.ring, x, z)) || box(ROSES) || box(BORDER) || box(STONES)) return true;
  const px = x + 264, pz = z - 825.1, s = px * DOORWAY[0] + pz * DOORWAY[1], d = -px * DOORWAY[1] + pz * DOORWAY[0]; if (d > DOOR.d0 - 0.1 && d < DOOR.d1 + 0.1 && (s > DOOR.s0 - 0.1 && s < DOOR.s0 + 0.5 || s > DOOR.s1 - 0.5 && s < DOOR.s1 + 0.1)) return true;
  const [along, back] = stand(x, z), end = ROWS.first + ROWS.step * (ROWS.count - 0.5); if (along > ROWS.first - ROWS.step / 2 && along < end && abs(back - ROWS.back) < 0.85) return true;
  if (along > -2 && along < STAND.long + 2 && back > -1 && back < 7 && (toLine(HEDGE, x, z) < 0.6 || PROPS.some(([a, b]) => hypot(a - along, b - back) < 0.3))) return true;
  const dx = x - FOUNTAIN.x, dz = z - FOUNTAIN.z, l = hypot(dx, dz) || 1;
  return l < reach(POOL, dx / l, dz / l) + 0.45 || inside(foot(SMALL), x, z) || hypot(x + 274.6, z - 796.6) < 0.8 || PATCHES.some(p => inside(p, x, z)) || BOULDERS.some(([a, b, r]) => hypot(a - x, b - z) < r) || TUBS.some(([a, b]) => hypot(a - x, b - z) < 0.95) || LAMPS.some(([a, b]) => hypot(a - x, b - z) < 0.3) || toLine(SIGN, x, z) < 0.25;
}

/** The footway of the map along the front lies 1.4 m too far to the south-east, in the bed: moved to where the aerial image shows it. */
export function moveFootway(roads: { k: string; p: number[] }[]) {
  if (PLAIN) return;
  for (const { k, p } of roads) if (k === 'footway' && hypot(p[0] + 247.65, p[2] - 795.4) < 1) for (let i = 0; i < p.length; i += 3) { const [u, v] = local(p[i], p[i + 2]); if (u > 2 && u < 11.5 && v > -3.5) [p[i], p[i + 2]] = at(u, -3.95); }
}

/** Prepares a tile: the house of the survey gets its name, by which it is drawn by hand; ground below the paving, what is solid, plants. */
export function guardHall(t: Tile, base: number, land: (x: number, z: number) => number) {
  if (PLAIN || t.x0 > BOX[2] || t.x0 + TILE < BOX[0] || t.z0 > BOX[3] || t.z0 + TILE < BOX[1]) return;
  for (const [near, name] of [[at(0, HALL.SLOPES[0]), NAME], [STAND.road[1], NAME + '-stand']] as const) for (let i = 0; i < t.roofId.length; i++) if (hypot(t.roofPos[i * 3] / 20 + t.cx - near[0], t.roofPos[i * 3 + 2] / 20 + t.cz - near[1]) < 0.6) { t.buildings[t.roofId[i] & 0x7fff][5] = name; break; }
  const grid = TILE / 2 + 3;
  for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
    const x = t.x0 + (c - 0.5) * 2, z = t.z0 + (r - 0.5) * 2, k = r * grid + c; if (x < -280 || x > -254 || z < 788 || z > 828) continue;
    let low = 1e9; for (const a of [-2, -1, 0, 1, 2]) for (const b of [-2, -1, 0, 1, 2]) { const y = hallFloor(x + a, z + b); if (y !== null) low = min(low, y - 0.03); }
    const deep = [[-2, -2], [2, -2], [2, 2], [-2, 2], [0, 0]].every(([a, b]) => hallFloor(x + a, z + b) !== null); if (deep) low -= inside(SETTS, x, z) ? 0.7 : 0.15;
    if (low < 1e9) t.height[k] = min(t.height[k], Math.round((low - base) * 100));
  }
  for (let r = max(0, (BOX[1] - t.z0) * 2); r < min(TILE * 2, (BOX[3] - t.z0) * 2); r++) for (let c = max(0, (BOX[0] - t.x0) * 2); c < min(TILE * 2, (BOX[2] - t.x0) * 2); c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, k = r * TILE / 4 + (c >> 3), bit = 1 << (c & 7); if (solidAt(x, z)) t.solid[k] |= bit; else if (hallFloor(x, z) !== null || local(x, z)[1] < -0.1 && z > 797 && x > -262) t.solid[k] &= ~bit;
  }
  const n = 4, clear = (x: number, z: number) => stand(x, z)[0] > -2.5 && stand(x, z)[0] < STAND.long + 1 && stand(x, z)[1] > -1.5 && stand(x, z)[1] < 7 || hallFloor(x, z) !== null || solidAt(x, z) || inside([[-275.5, 808], [-274, 818], [-280.5, 822], [-281.5, 810]], x, z) || local(x, z)[0] > -5 && local(x, z)[1] > -7 && x > -262 && z < 850 && local(x, z)[0] < 40;
  const keep = [...t.treeKind.keys()].filter(i => !clear(t.trees[i * n] * 0.05 + t.cx, t.trees[i * n + 2] * 0.05 + t.cz)), more = PLANTS.filter(([x, z]) => floor(x / TILE) === t.i && floor(z / TILE) === t.j);
  t.trees = Int16Array.from([...keep.flatMap(i => [...t.trees.subarray(i * n, i * n + n)]), ...more.flatMap(([x, z, h]) => [(x - t.cx) * 20, (land(x, z) - base) * 20, (z - t.cz) * 20, h * 100].map(Math.round))]); t.treeKind = Uint8Array.from([...keep.map(i => t.treeKind[i]), ...more.map(m => m[3])]);
}
