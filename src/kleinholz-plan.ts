/**
 * The grounds of the school Kleinholz: where paving, lawns, gravel, court, basin and all that stands there lie, how high the ground is and what stops a
 * bicycle. Outlines come from the official survey (tools/kleinholz_plan.py), the other places were measured in a picture from the air whose camera was fitted
 * to corners of the survey, to about half a metre. The house itself is not drawn here. The pictures are in src/kleinholz.ts.
 */
import raw from './kleinholz.json';
import { SHRUB_KIND, TILE, type Tile } from './tile';

export type P2 = [x: number, z: number];
const { floor, hypot, max, min, sin, cos, exp } = Math;
export const pairs = (p: number[]): P2[] => Array.from({ length: p.length / 2 }, (_, i): P2 => [p[i * 2], p[i * 2 + 1]]);
export function inside(p: P2[], x: number, z: number): boolean {
  let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit;
}

/** Top of the paving at the house, and of the sports court. */
export const LEVEL = 418.05, COURT_TOP = 418.17;
export const LAWNS = raw.lawns.map(pairs), HEDGES = raw.hedges.map(pairs), GRAVEL = raw.gravel.map(pairs), POND = pairs(raw.pond), SLAB = pairs(raw.slab), PATHS = raw.paths.map(pairs);
/** Rims of concrete, seen from above: two rows of the round bench, a round of stone in the north-east, basins with a sail in the south and east, a small round one. */
export const WALLS = raw.walls.map(pairs), BENCH = [0, 1, 3, 4], RINGS = [1, 2, 4, 5];
/** Round basins: middle, radius, what fills them. */
export const ROUNDS: [x: number, z: number, r: number][] = [[-136.92, 921.2, 1.9], [-213.92, 959.38, 3], [-152.75, 955.1, 1.9], [-174.84, 959.22, 3]];
export const COURT: P2[] = [[-293.5, 914.3], [-282, 896.2], [-258.9, 910.9], [-270.4, 929]];
/** Light paving beside the court, and in front of the doors to the gardens. */
export const PADS: P2[][] = [pairs(raw.side), [[-244.6, 934], [-239.6, 937.1], [-234.9, 940.1], [-235.9, 941.6], [-240.6, 938.7], [-244.5, 944.9], [-246.6, 943.6], [-242.3, 936.9]],
  ...([[-181.7, 952.9, 4.6, 4], [-187, 961.3, 4.6, 4], [-225.5, 947.8, 4.6, 4.2], [-216.9, 953.4, 4.6, 4.2]] as const).map(([x, z, l, w], i): P2[] => { const [a, b] = i < 2 ? [0.535, -0.845] : [0.845, 0.535]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]): P2 => [x + s * l / 2 * a - t * w / 2 * b, z + s * l / 2 * b + t * w / 2 * a]); })];
/** Walls of the house on the ground: nothing here changes what lies within them. */
const HOUSE: P2[] = [[-239.56, 937.17], [-230.98, 923.59], [-226.82, 926.23], [-206.51, 894.13], [-218.76, 886.34], [-191.64, 843.46], [-165.81, 859.8], [-197.5, 909.9], [-164.32, 930.91], [-172.9, 944.48], [-177.05, 941.85], [-196.18, 972.07], [-209.75, 963.49], [-206.38, 958.18]];
/** Gravel with low plants between the gymnasium and its paving. */
const STRIP: P2[] = [[-192.63, 902.19], [-165.81, 859.8], [-161.94, 857.07], [-191.11, 903.14]];

/** The long basin: its south corner, u along it to the north-west, v away from the house. */
export const BASIN = { long: 19.6, wide: 4.88, rim: 0.24, high: 0.5, water: LEVEL + 0.37 };
const O: P2 = [-160.17, 929.95], U: P2 = [-0.844, -0.537], V: P2 = [0.537, -0.844];
export const at = (u: number, v: number): P2 => [O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1]];
export const local = (x: number, z: number): P2 => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * V[0] + (z - O[1]) * V[1]];
/** Places in it, [u, v]: the duck near the end towards the gardens, the stack of stones near the other. */
export const DUCK: P2 = [2.4, 0.95], STACK: P2 = [15.4, 2.1], CLOCK: P2 = [-185.6, 897.8];
/** Round lids in the paving [x, z, radius]. */
export const LIDS: [number, number, number][] = [[...at(18.2, -0.6), 0.45], [...at(20.9, 0.8), 0.5], [...at(22.6, 2.6), 0.5], [...at(21.6, 3.9), 0.5], [...at(-2.6, 0.5), 0.45], [...at(-3.1, -1.6), 0.5], [...at(-3.2, 4.2), 0.5]];

/** Posts of the climbing place [x, z, x of the top, z of the top, height, colour: 0 wood, 1 orange, 2 red]. */
export const CLIMB: number[][] = [[-161.51, 900.15, -161.88, 900.1, 3.1, 1], [-161.7, 897.4, -162.08, 897.36, 2.65, 0], [-160.97, 897.22, -161.1, 897.23, 3.15, 0], [-159.39, 899.37, -159.48, 899.43, 3.85, 0], [-158.99, 896.99, -159.31, 897.03, 3.05, 0],
  [-159.01, 905.95, -158.56, 905.93, 5, 2], [-157.48, 898.54, -157.58, 898.52, 2.7, 0], [-156.82, 901.99, -157.02, 901.94, 2.55, 2], [-155.79, 896.96, -155.68, 896.92, 2.95, 1], [-156.3, 898.59, -156.14, 898.63, 2.5, 0], [-154.79, 901.86, -155.43, 901.86, 4.05, 1],
  [-155.24, 897.83, -155.02, 897.83, 2.9, 0], [-154.29, 906.11, -154.58, 906.04, 4, 2], [-153.26, 898.58, -152.68, 898.56, 4.1, 0], [-153.25, 899.07, -152.72, 899.12, 2.95, 2], [-153.23, 906.51, -153.42, 906.49, 3.75, 1], [-153.02, 903.29, -152.83, 903.33, 2.5, 2],
  [-152.23, 905.9, -151.49, 905.94, 4.9, 1], [-151.61, 904.31, -151.92, 904.29, 3.5, 2], [-158.64, 909.19, -158.72, 909.15, 2.05, 0], [-160.71, 901.18, -160.86, 901.18, 2.35, 1], [-154.9, 908.67, -154.22, 907.6, 2.65, 0], [-154.44, 908.56, -153.6, 907.4, 2.9, 0]];
/** Frame of the swings, post by post, from the south-west; and the posts beside the sail and the small bridge. */
export const SWING: number[][] = [[-185.57, 974, -185.49, 973.94, 3.15], [-184.97, 974, -185.02, 974.03, 3.6], [-183.08, 970.73, -183.06, 970.73, 2.95], [-182.72, 970.75, -182.69, 970.75, 3.2], [-182.4, 970.55, -182.41, 970.57, 2.8], [-179.62, 968.84, -179.89, 968.89, 3.55], [-179.56, 968.46, -179.57, 968.48, 2.9], [-179.12, 968.71, -179.09, 968.7, 3.05]];
export const POSTS: number[][] = [[-170.43, 948.8, -170.25, 948.75, 1.9], [-168.83, 953.39, -168.68, 953.36, 2.2], [-168.02, 956.49, -167.87, 956.51, 1.7], [-170.77, 958.62, -170.69, 958.62, 2.45], [-178.2, 961.3, -178.4, 961.4, 2.4], [-175, 955.4, -174.9, 955.2, 4.2],
  [-210.2, 958.4, -210, 958.2, 3.9], [-217.4, 957.4, -217.6, 957.3, 2.4], [-214.8, 963, -214.8, 963.2, 2.4]];
/** Sails: three corners each, the first one high. */
export const SAILS: number[][][] = [[[-175, 955.5, 4.1], [-178.1, 961.2, 2.35], [-170.9, 958.8, 2.4]], [[-210.1, 958.3, 3.8], [-217.5, 957.4, 2.35], [-214.8, 963, 2.35]]];
/** Boulders [x, z, radius]. Those round the pond stand on its gravel bank. */
export const BOULDERS: [number, number, number][] = [[-161.5, 905.1, 0.75], [-160.8, 902.7, 0.6], [-159.7, 903.3, 0.65], [-159, 906, 0.6], [-159.1, 911.5, 0.7], [-172.4, 947.9, 0.6], [-169.5, 962.2, 0.6], [-168.6, 959.6, 0.55], [-147.2, 941.5, 0.6], [-146.1, 943.9, 0.55], [-142.6, 949.5, 0.7], [-161.2, 966.1, 0.65], [-160.3, 966.6, 0.45],
  [-173.4, 975.8, 0.75], [-170.4, 974.6, 0.55], [-166.6, 975.6, 0.7], [-161.8, 974.4, 0.8], [-157.2, 974.3, 0.6], [-152.8, 977.2, 0.75], [-153.4, 982.4, 0.9], [-160.4, 983.6, 0.7], [-167.6, 982.6, 0.8], [-173.9, 980.4, 0.65], [-164, 977.6, 0.5], [-177.4, 978.1, 0.6], [-150.8, 973, 0.6]];
/** Young trees with stakes, [x, z, height]. */
export const YOUNG: [number, number, number][] = [[-162.9, 913.2, 5.4], [-165.2, 908.9, 4.8], [-162.8, 890.9, 4.4], [-150.6, 889.6, 4.2], [-148.2, 906.8, 4.4], [-154.5, 914.5, 4.2], [-142.5, 867.2, 4.6], [-130.7, 890.1, 4.4], [-129.4, 880.7, 4.4], [-161.7, 954.8, 5], [-166.4, 952.9, 4.3], [-189.1, 971.5, 5], [-175.8, 944.8, 4], [-170.9, 961.5, 3.4]];
/** Other plants of the grounds as trees of the world: x, z, height, kind as in src/plants.ts. */
const PLANTS: number[][] = [[-161.9, 944.5, 5.6, 3], ...[[-148.3, 938.6], [-149, 940.6], [-147.6, 939.4], [-143.9, 942.9], [-144.9, 942], [-141.4, 946.3], [-142.4, 945.2]].map(([x, z], i) => [x, z, 1.5 + i % 3 * 0.35, SHRUB_KIND]), [-178, 979.6, 4.6, 0]];
export const HUT = { x: -139.8, z: 933.9, long: 2.7, wide: 2.9, high: 2.45, turn: 0.55 }, BEDS: [number, number][] = [[-142.9, 927.2], [-141.3, 924.7], [-139.8, 922.6], [-145.6, 931]];
export const SHELTER = { ring: [[-267.4, 928], [-264.7, 923.9], [-245.4, 936.1], [-248, 940.3]] as P2[] };
/** Baskets and goals of the court [x, z, direction in which they look]. */
export const HOOPS: P2[] = [[-271.6, 902.2], [-281, 922.8]], GOALS: P2[] = [[-287.4, 904.9], [-264.9, 920.3]];
/** Heap of branches to climb on, south garden. */
export const LOGS: P2 = [-235.1, 946.8];
/** Grass mound between the gymnasium and the climbing place: middle, half length and half width, height. Its shape is a guess after a photo from the ground. */
const MOUND = { x: -172.2, z: 893.4, long: 6.5, wide: 3.2, high: 1.15 };

// --- heights ---------------------------------------------------------------------------------

const { at: [X0, Z0, COLS, ROWS], low: LOW, unit: UNIT, h: CODE } = raw.ground;
/** Finished height at a sample of the tiles, or null where the world's own counts. */
function sample(c: number, r: number): number | null {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return null; const v = CODE.charCodeAt(r * COLS + c); if (v === 32) return null;
  return LOW + (v >= 0xa1 ? v - 0xa1 : v > 92 ? v - 36 : v - 35) * UNIT;
}
/** The ground of the plan at any point of the site. */
export function groundAt(x: number, z: number): number {
  const u = (x - X0) / 2, v = (z - Z0) / 2, c = floor(u), r = floor(v), a = u - c, b = v - r; let sum = 0, all = 0;
  for (const [i, j, w] of [[c, r, (1 - a) * (1 - b)], [c + 1, r, a * (1 - b)], [c, r + 1, (1 - a) * b], [c + 1, r + 1, a * b]]) { const h = sample(i, j); if (h !== null) { sum += h * w; all += w; } }
  return (all > 0.01 ? sum / all : LEVEL) + swell(x, z);
}
function swell(x: number, z: number): number {
  const dx = x - MOUND.x, dz = z - MOUND.z, a = dx * 0.534 - dz * 0.8455, b = dx * 0.8455 + dz * 0.534, d = (a / MOUND.long) ** 2 + (b / MOUND.wide) ** 2; if (d < 4) return MOUND.high * max(0, exp(-d * 0.9) - exp(-3.6));
  return x > -176 && x < -150 && z > 973 && z < 986 && inside(POND, x, z) ? -0.35 : 0;
}
/** Paving that has a surface of its own, a little above the ground of the tiles: its height, or null. */
export function groundsFloor(x: number, z: number): number | null {
  if (x < -294 || x > -154 || z < 857 || z > 966) return null;
  if (x < -258) return inside(COURT, x, z) ? COURT_TOP : null;
  return inside(SLAB, x, z) || PADS.some(p => inside(p, x, z)) ? LEVEL + 0.03 : null;
}

// --- preparing a tile --------------------------------------------------------------------------

const near = (t: Tile) => t.x0 < -120 && t.x0 + TILE > -296 && t.z0 < 992 && t.z0 + TILE > 853;
const onGrounds = (x: number, z: number) => sample(Math.round((x - X0) / 2), Math.round((z - Z0) / 2)) !== null && !inside(HOUSE, x, z);
/** Lawns, gravel, paths and paving in the picture of the ground; phones unpack that picture anew each time the tile is drawn. */
export function paintGrounds(t: Tile) {
  const { maskA: A, maskB: B } = t; if (!near(t) || !A || !B) return;
  const side = Math.sqrt(A.length / 4), scale = side / 264, soft = [...LAWNS, ...HEDGES], stone = [...GRAVEL, STRIP];
  for (let r = max(0, floor((853 - t.z0 + 4) * scale)); r < min(side, (994 - t.z0 + 4) * scale); r++) for (let c = max(0, floor((-296 - t.x0 + 4) * scale)); c < min(side, (-122 - t.x0 + 4) * scale); c++) {
    const x = (c + 0.5) / scale - 4 + t.x0, z = (r + 0.5) / scale - 4 + t.z0, k = (r * side + c) * 4; if (!onGrounds(x, z)) continue;
    const bank = x > -178 && x < -148 && z > 972 && z < 987 && POND.some(([a, b]) => hypot(a - x, b - z) < 1.6) || inside(POND, x, z);
    const beside = [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]].some(([a, b]) => soft.some(p => inside(p, x + a, z + b))) || inside(SLAB, x, z); // own surfaces cover the edge
    const what = bank || stone.some(p => inside(p, x, z)) ? 3 : soft.some(p => inside(p, x, z)) || beside && x > -200 || x > -236 && x < -205 && z < 925 ? 2 : 1; // beds and lawn along the north-west side
    A[k] = 0; A[k + 1] = what === 1 ? 255 : 0; A[k + 2] = what === 2 ? 255 : 0; B[k] = B[k + 1] = B[k + 2] = 0;
  }
}

/** Whether something firm stands at a place of the grounds. The two small round places are open: only their wall is firm, and the path leads in. */
export function firm(x: number, z: number): boolean {
  const [u, v] = local(x, z); if (u > -0.1 && u < BASIN.long + 0.1 && v > -0.1 && v < BASIN.wide + 0.1) return true;
  if (ROUNDS.some(([a, b, r]) => r > 2 && hypot(a - x, b - z) < r + 0.05) || BENCH.some(i => WALLS[i].some(([a, b]) => hypot(a - x, b - z) < 0.45))) return true;
  if (BOULDERS.some(([a, b, r]) => hypot(a - x, b - z) < r) || [...CLIMB, ...SWING, ...POSTS].some(p => hypot(p[0] - x, p[1] - z) < 0.3) || YOUNG.some(([a, b]) => hypot(a - x, b - z) < 0.45)) return true;
  if (hypot(x - LOGS[0], z - LOGS[1]) < 1.7 || hypot(x - CLOCK[0], z - CLOCK[1]) < 0.3 || BEDS.some(([a, b]) => hypot(a - x, b - z) < 1)) return true;
  const c = cos(HUT.turn), s = sin(HUT.turn), dx = x - HUT.x, dz = z - HUT.z; if (Math.abs(dx * c + dz * s) < HUT.long / 2 && Math.abs(dz * c - dx * s) < HUT.wide / 2) return true;
  if (HOOPS.some(([a, b]) => hypot(a - x, b - z) < 0.3) || GOALS.some(([a, b]) => Math.abs((x - a) * 0.535 - (z - b) * 0.845) < 1.7 && Math.abs((x - a) * 0.845 + (z - b) * 0.535) < 0.6)) return true;
  const [a, b] = SHELTER.ring[3], l = hypot(SHELTER.ring[0][0] - a, SHELTER.ring[0][1] - b), e = [(SHELTER.ring[0][0] - a) / l, (SHELTER.ring[0][1] - b) / l], p = (x - a) * e[0] + (z - b) * e[1], q = (x - a) * -e[1] + (z - b) * e[0];
  return p > 0.8 && p < 11.4 && q > 0.4 && q < 2.3 || p > 0 && p < l && q > 0.3 && q < 0.75 && p % 5.4 < 0.5;
}

/** Prepares a tile: heights, what is solid, lamps, trees. What the world has from the time before the school goes. */
export function guardGrounds(t: Tile, base: number) {
  if (!near(t)) return;
  const grid = TILE / 2 + 3, row = TILE / 4, paved = (x: number, z: number, m = 0.4) => [[m, m], [-m, m], [m, -m], [-m, -m]].every(([a, b]) => groundsFloor(x + a, z + b) !== null);
  for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
    const x = t.x0 + c * 2 - 1, z = t.z0 + r * 2 - 1, h = sample((x - X0) / 2, (z - Z0) / 2); if (h === null) continue;
    t.height[r * grid + c] = Math.round((h + swell(x, z) - (paved(x, z) ? 0.08 : 0) - base) * 100);
  }
  for (let r = max(0, (853 - t.z0) * 2); r < min(TILE * 2, (992 - t.z0) * 2); r++) for (let c = max(0, (-296 - t.x0) * 2); c < min(TILE * 2, (-122 - t.x0) * 2); c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, k = r * row + (c >> 3), bit = 1 << (c & 7); if (!onGrounds(x, z)) continue;
    if (firm(x, z)) t.solid[k] |= bit; else if ([[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].every(([a, b]) => !inside(HOUSE, x + a, z + b))) t.solid[k] &= ~bit;
    t.road[k] &= ~bit; const w = (r >> 1) * row + (c >> 3); if (!((r | c) & 1)) t.wet[w] &= ~(3 << ((c >> 1 & 3) * 2));
  }
  for (const key of ['bench', 'bin', 'rack', 'boulder', 'stake']) if (t.objects[key]) t.objects[key] = t.objects[key].filter(q => !onGrounds(q[0], q[2]));
  const own = (x: number, z: number) => floor(x / TILE) === t.i && floor(z / TILE) === t.j;
  (t.objects.lamp ??= []).push(...[[-177.3, 892.5], [-170.2, 880.3]].filter(([x, z]) => own(x, z)).map(([x, z]) => [x, groundAt(x, z), z, 2.58]));
  const shrubs: number[][] = []; HEDGES.forEach((p, n) => { for (let x = -248; x < -126; x += 2.1) for (let z = 908; z < 988; z += 2.1) { const a = x + sin(x * 7 + z * 3) * 0.7, b = z + sin(z * 5 + x) * 0.7; if (inside(p, a, b) && (n || (floor(x * 3 + z) & 1))) shrubs.push([a, b, 1.7 + (sin(a * 9 + b * 4) + 1) * 0.6, SHRUB_KIND]); } });
  const n = 4, world = (i: number): P2 => [t.trees[i * n] / 20 + t.cx, t.trees[i * n + 2] / 20 + t.cz];
  // Only the two old trees in the north-east and what grows in the hedges were there before the school and still are.
  const keep = [...t.treeKind.keys()].filter(i => { const [x, z] = world(i); return !onGrounds(x, z) || hypot(x + 154.2, z - 867.9) < 1 || HEDGES.some(p => inside(p, x, z)); });
  const more = [...YOUNG.map(([x, z, h]) => [x, z, h * 0.8, 2]), ...PLANTS, [-134.6, 879.4, 8, 3], ...shrubs].filter(([x, z]) => own(x, z));
  t.trees = Int16Array.from([...keep.flatMap(i => { const q = [...t.trees.subarray(i * n, i * n + n)], [x, z] = world(i); if (onGrounds(x, z)) q[1] = Math.round((groundAt(x, z) - base) * 20); return q; }), ...more.flatMap(([x, z, h]) => [(x - t.cx) * 20, (groundAt(x, z) - base) * 20, (z - t.cz) * 20, h * 100].map(Math.round))]);
  t.treeKind = Uint8Array.from([...keep.map(i => t.treeKind[i]), ...more.map(m => m[3])]); paintGrounds(t);
}
