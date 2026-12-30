/**
 * The public bath on the left bank: where its pools, paving and solid pieces lie. Pools are from the survey, the rest was read from two pictures from
 * the air. The world's tiles know the pools only as river water: `guardBath` levels the ground of a tile as it comes, and the questions of
 * src/world.ts about height and water are answered from here. Nothing in public/world had to change.
 */
import { TILE, type Tile } from './tile';

type P2 = [x: number, z: number];
/** Height of the paving. */
export const LEVEL = 391.08;
/** Below the paving: the water, the floor of the shallow pools (a step the bike takes both ways), and where the bike is stopped in the deep ones. */
export const WATER = 0.04, SHALLOW = 0.21, DEEP = 0.75;
export const PLAZA = 1, SWIM = 2, DIVE = 3, WADE = 4;

const pairs = (s: string): P2[] => s.split(' ').map(p => p.split(',').map(Number) as P2);
export const POOLS: { kind: number; ring: P2[] }[] = [
  { kind: SWIM, ring: pairs('-43.61,207.15 -42.61,207.05 -42.84,204.72 -20.77,202.52 -15.75,253.44 -37.82,255.67 -41.78,215.51 -42.77,215.61') },
  { kind: DIVE, ring: pairs('-66.2,245.2 -64.9,258.4 -62.3,258.1 -62.4,257.5 -46.4,255.9 -46.3,256.5 -43.8,256.3 -45.1,243.1') },
  { kind: WADE, ring: pairs('-64,267.3 -62.7,280.9 -42.2,278.9 -43,270.8 -39.4,270.4 -40,264.9') },
  { kind: WADE, ring: pairs('-41,271.8 -40.7,275.3 -35.4,274.7 -35,278.2 -32.5,277.9 -30.4,280.8 -32,282.3 -33.4,284.1 -29.9,293.3 -29.3,294.4 -28.4,295.5 -27.3,296.4 -26.2,297 -24.9,297.5 -23.4,297.7 -21.7,297.5 -20.6,297.2 -19.3,296.5 -18.1,295.6 -16.8,293.9 -16.1,292.4 -14.5,282.2 -16.4,280.5 -18.1,279.5 -16.7,276.3 -13.5,276 -14.9,262.4 -36.4,264.5 -35.7,271.5 -36,272.7 -36.8,273.3 -37.8,273.4 -38.8,272.9 -39.1,272.3 -39.3,271.6') },
  { kind: WADE, ring: pairs('-24.6,321.8 -22,326.4 -20.8,327.2 -19.6,327.3 -18.2,326.8 -17.3,325.8 -15.7,320.9 -17,320.5 -17.4,321.4 -18.1,322.1 -18.9,322.6 -20,322.9 -21,322.9 -21.9,322.6 -22.8,321.9 -23.4,321.2') },
  { kind: WADE, ring: pairs('-31,316 -29.5,316.4 -29.9,318.7 -23.7,315.4 -23.4,315.9 -25.2,316.8 -22.6,321.4 -21.4,322.1 -20.1,322.3 -18.8,321.9 -17.8,320.9 -16.2,315.9 -18.1,315.3 -17.9,314.7 -10.8,316.8 -11.7,314.6 -10.4,313.8 -12.4,311.3 -15,309.4 -18.1,308.3 -19.6,308.1 -21.4,308.2 -22.8,308.4 -24.8,309.1 -27.3,310.6 -29.5,313.1') },
];
export const PAVING: P2[][] = [
  pairs('-49,202.4 -16.2,199.4 -9.6,286 -11.6,286 -13.6,296 -18,300 -24,301.3 -30,299 -34,294 -36.2,289.6 -43,289.6 -57,290.6 -66.3,290 -70.3,240.8 -66.5,239.2 -45.6,238.6'),
  Array.from({ length: 28 }, (_, i): P2 => [-20.5 + 13.6 * Math.sin(i * Math.PI / 14), 318 + 12.8 * Math.cos(i * Math.PI / 14)]),
];

/** Everything stands square to the big pool: metres to the east and to the south of its corner, seen from above. */
const E: P2 = [0.9951, -0.0992], O: P2 = [-42.84, 204.72];
export const TURN = Math.atan2(-E[1], E[0]);
export const at = (u: number, v: number): P2 => [O[0] + u * E[0] - v * E[1], O[1] + u * E[1] + v * E[0]];
export const local = (x: number, z: number): P2 => [(x - O[0]) * E[0] + (z - O[1]) * E[1], (z - O[1]) * E[0] - (x - O[0]) * E[1]];

/** Boxes of concrete: from u to u, from v to v, foot and top above the paving. */
export const CONCRETE: [u0: number, u1: number, v0: number, v1: number, foot: number, top: number][] = [
  [0.4, 22.2, 54.8, 55.7, 0, 0.5], [0.4, 22.2, 55.7, 56.5, 0, 1], // bench below the big pool
  [-28.9, -28.4, 36.8, 52.4, 0, 0.9], [-26.9, -26.3, 55, 58, 0, 1], [-26.9, -24, 57.4, 58, 0, 1], [-7.6, -7, 55, 58, 0, 1], [-9.5, -7, 57.4, 58, 0, 1], // walls about the diving pool
  [-22, -10.8, 51.6, 57, 0, 1.1], [-22, -18.6, 52.6, 56, 1.1, 3.4], [-14.8, -11.4, 52.6, 56, 1.1, 3], [-18.6, -14.8, 53.4, 56.4, 1.1, 4.8], [-17.8, -15.8, 53.8, 56.2, 4.8, 6.1], // diving tower
  [-22, -18.6, 50.2, 56, 3.4, 3.65], [-14.8, -11.4, 50.6, 56, 3, 3.25], [-18, -15.6, 49.2, 56.2, 6.1, 6.35],
  [-22, -21.7, 51.6, 56, 3.65, 4.5], [-18.9, -18.6, 51.6, 56, 3.65, 4.5], [-14.8, -14.5, 51.6, 56, 3.25, 4.1], [-11.7, -11.4, 51.6, 56, 3.25, 4.1],
  [-25.4, -24.7, 49.4, 53.8, 0.9, 1.05], [-24, -23.3, 49.4, 53.8, 1.5, 1.65], [-10.2, -9.5, 49.4, 53.8, 0.9, 1.05], [-25.4, -23.3, 53, 53.8, 0, 1.5], [-10.2, -9.5, 53, 53.8, 0, 0.9], // low boards
];
/** Middle of the slide tower and of the tub with the palm. */
export const TOWER: P2 = [-25.5, 277.5], ISLAND: P2 = [-38.2, 273.4];
export const POSTS: P2[] = [[-29.8, 284.3], [-26.6, 288.6], [-18, 288.7], [-9.4, 285.2], [-21.8, 292.4]];
export const MASTS: P2[] = [[-40.1, 249], [-13.7, 226.1], [-11.7, 246.3], [-46.5, 209.4], [-44.8, 230.6], [-15.4, 207.6]];
export const TUBS: P2[] = [[-41, 201], [-36.4, 200.5], [-30, 199.9], [-24.6, 199.4], [-45.6, 263.6]];
/** Bamboo: two long beds, u and v. */
export const BAMBOO: [number, number, number, number][] = [[-27, -6.6, 30.2, 33.6], [-26.7, -6.4, 78, 82]];
export const PARASOLS: [x: number, z: number, color: number][] = [[-36.8, 257.4, 0x1d7fd0], [-43.7, 242.2, 0xd8232e], [-33.6, 306, 0xd8232e], [-52, 309, 0x1d7fd0], [-62, 299, 0x1f8f86], [-46, 313, 0x1d7fd0], [-64, 311, 0xd8232e]];

/** The bath in cells of a quarter metre. */
const X0 = -72, Z0 = 198, FINE = 4, COLS = 64 * FINE, ROWS = 134 * FINE, plan = new Uint8Array(COLS * ROWS);
function fill(ring: P2[], value: number) {
  for (let r = 0; r < ROWS; r++) {
    const z = Z0 + (r + 0.5) / FINE, cuts: number[] = [];
    ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; if (az > z !== bz > z) cuts.push(ax + (bx - ax) * (z - az) / (bz - az)); });
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let c = Math.max(0, Math.ceil((cuts[i] - X0) * FINE - 0.5)), end = Math.min(COLS - 1, (cuts[i + 1] - X0) * FINE - 0.5); c <= end; c++) plan[r * COLS + c] = value;
  }
}
for (const p of PAVING) fill(p, PLAZA);
for (const p of POOLS) fill(p.ring, p.kind);

/** What the bath has at a point: 0 nothing, PLAZA, SWIM, DIVE or WADE. */
export function bath(x: number, z: number): number {
  const c = Math.floor((x - X0) * FINE), r = Math.floor((z - Z0) * FINE);
  return c < 0 || r < 0 || c >= COLS || r >= ROWS ? 0 : plan[r * COLS + c];
}
/** Height of the ground in the bath, or null outside. */
export function bathFloor(x: number, z: number): number | null {
  const k = bath(x, z); return k === 0 ? null : LEVEL - (k === PLAZA ? 0 : k === WADE ? SHALLOW : DEEP);
}

const solid = (x: number, z: number): boolean => {
  const [u, v] = local(x, z), near = (list: P2[], r: number) => list.some(([a, b]) => Math.hypot(a - x, b - z) < r);
  return CONCRETE.some(([a, b, c, d, foot]) => foot < 1.3 && u > a - 0.05 && u < b + 0.05 && v > c - 0.05 && v < d + 0.05) || BAMBOO.some(([a, b, c, d]) => u > a && u < b && v > c && v < d)
    || Math.hypot(x - TOWER[0], z - TOWER[1]) < 2.1 || Math.hypot(x - ISLAND[0], z - ISLAND[1]) < 1.4 || near(POSTS, 0.35) || near(MASTS, 0.35) || near(TUBS, 0.6) || PARASOLS.some(([a, b]) => Math.hypot(a - x, b - z) < 0.25)
    || onStairs(x, z);
};
/** The curved stairs up the slide tower, in steps: middle, direction and height. */
export const STAIRS = Array.from({ length: 18 }, (_, i) => { const t = i / 17, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; return { x: -32.9 * a - 31.6 * b - 27.2 * c, z: 280.9 * a + 277.3 * b + 277.3 * c, turn: Math.atan2(1.3 * (1 - t) + 4.4 * t, -3.6 * (1 - t)), top: 0.31 * (i + 1) }; });
const onStairs = (x: number, z: number) => STAIRS.some(s => Math.hypot(s.x - x, s.z - z) < 0.95);

/** Everything `solid` knows (what is added there belongs here, too): the points it lies between, and how far it reaches beyond them, a little more than there. */
const things = (): { ring: P2[]; room: number }[] => [
  ...[...CONCRETE, ...BAMBOO].map(([a, b, c, d]) => ({ ring: [at(a, c), at(b, c), at(b, d), at(a, d)], room: 0.1 })),
  ...([[[TOWER], 2.1], [[ISLAND], 1.4], [POSTS, 0.35], [MASTS, 0.35], [TUBS, 0.6], [PARASOLS.map(([x, z]): P2 => [x, z]), 0.25], [STAIRS.map((s): P2 => [s.x, s.z]), 0.95]] as [P2[], number][]).flatMap(([list, r]) => list.map(p => ({ ring: [p], room: r + 0.1 }))),
];

/** What `solid` of a tile gets, in its cells of half a metre: 1 free, 2 solid, 0 as it was. Worked out once: a tile may come again many times. */
let cells: Uint8Array | undefined;
function pieces(): Uint8Array {
  if (cells) return cells; cells = new Uint8Array(COLS * ROWS / 4);
  const wide = COLS / 2, high = ROWS / 2;
  for (let r = 0; r < high; r++) for (let c = 0; c < wide; c++) cells[r * wide + c] = bath(X0 + (c + 0.5) / 2, Z0 + (r + 0.5) / 2) ? 1 : 0;
  // `solid` goes through all the lists, so it is asked only in the cells around each thing, 4,183 instead of 34,304.
  for (const { ring, room } of things()) {
    const from = (k: 0 | 1, zero: number) => Math.max(0, Math.floor((Math.min(...ring.map(p => p[k])) - room - zero) * 2)), to = (k: 0 | 1, zero: number, n: number) => Math.min(n - 1, Math.floor((Math.max(...ring.map(p => p[k])) + room - zero) * 2));
    for (let r = from(1, Z0); r <= to(1, Z0, high); r++) for (let c = from(0, X0); c <= to(0, X0, wide); c++) if (solid(X0 + (c + 0.5) / 2, Z0 + (r + 0.5) / 2)) cells[r * wide + c] = 2;
  }
  return cells;
}

/** Prepares a tile: level ground below the paving, a hollow below the pools, solid pieces, and no trees where the survey of heights took bamboo or slides for some. */
export function guardBath(t: Tile, base: number) {
  if (t.x0 > X0 + 64 || t.x0 + TILE < X0 || t.z0 > Z0 + 134 || t.z0 + TILE < Z0) return;
  const grid = TILE / 2 + 3;
  for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
    const x = t.x0 + (c - 0.5) * 2, z = t.z0 + (r - 0.5) * 2, k = r * grid + c;
    if (x < X0 - 3 || x > X0 + 67 || z < Z0 - 3 || z > Z0 + 137) continue;
    let pool = false, all = true, some = false;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const v = bath(x + a, z + b); if (v > PLAZA) pool = true; if (v) some = true; else all = false; }
    if (some) t.height[k] = Math.min(t.height[k], Math.round((LEVEL - (pool ? 1 : all ? 0.25 : 0.05) - base) * 100));
  }
  const bits = TILE * 2, from = pieces(), u = (t.x0 - X0) * 2, v = (t.z0 - Z0) * 2;
  for (let r = Math.max(0, -v); r < Math.min(bits, ROWS / 2 - v); r++) for (let c = Math.max(0, -u); c < Math.min(bits, COLS / 2 - u); c++) {
    const what = from[(r + v) * COLS / 2 + c + u], k = r * (bits / 8) + (c >> 3), bit = 1 << (c & 7); if (what === 1) t.solid[k] &= ~bit; else if (what) t.solid[k] |= bit;
  }
  const n = t.trees.length / t.treeKind.length, keep = [...t.treeKind.keys()].filter(i => { const x = t.trees[i * n] * 0.05 + t.cx, z = t.trees[i * n + 2] * 0.05 + t.cz; return !bath(x, z) && !solid(x, z); });
  if (keep.length < t.treeKind.length) { t.trees = Int16Array.from(keep.flatMap(i => [...t.trees.subarray(i * n, i * n + n)])); t.treeKind = Uint8Array.from(keep, i => t.treeKind[i]); }
}
