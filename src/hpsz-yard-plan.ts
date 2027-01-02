/**
 * The yard of the HPSZ: where water, walls, bridges, soft ground, court, steps and platform lie, how high the floor is and what stops a bicycle. Outlines come
 * from the official survey, heights from the surface and terrain models (2 m and 0.5 m), the small things from aerial image and photos. The water, the sunken
 * strip beside it and the space below the bridges are closed: every place has one floor only. The pictures are in src/hpsz-yard.ts.
 */
import { FLAT_KIND, TILE, type Tile } from './tile';

export type P2 = [x: number, z: number];
const { floor, hypot, max, min } = Math;
export function inside(p: P2[], x: number, z: number): boolean {
  let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit;
}
/** Distance to a piece of line. */
export function off([ax, az]: P2, [bx, bz]: P2, x: number, z: number): number {
  const dx = bx - ax, dz = bz - az, t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return hypot(x - ax - dx * t, z - az - dz * t);
}

/** Metres above sea. */
export const YARD = 399.52, COURT_Y = 399.22, WATER = 397.45, STRIP_Y = 397.55, RAMP_LOW = 397.62, PLATFORM = 404.2, STEP_FOOT = 400.15, LANDING = 403, RIM = 404.95, WALL_TOP = 400.45;
/** Outlines on the map. */
export const YARD_AT: P2[] = [[360.45, 215.75], [376.4, 217.95], [379, 218.7], [378.85, 220.7], [374.6, 250.95], [373.9, 252.2], [370.4, 251.68], [361.75, 250.52], [366.21, 219.03], [360.35, 218.2]];
/** The way down to the ramp and into the court, as wide as it is up to the platform; a light roof covers its eastern half. */
export const GATE: P2[] = [[368.45, 251.42], [374.5, 252.2], [373.5, 259.6], [367.35, 258.78]];
export const CANOPY: P2[] = [[370.75, 252.15], [374.42, 252.65], [373.5, 259.3], [369.95, 258.8]], CANOPY_Y = 401.95;
export const COURT_AT: P2[] = [[343.53, 266.07], [346.57, 261.04], [349.33, 255.86], [367.31, 258.48], [369.45, 258.8], [368.05, 269.39]];
export const WATER_AT: P2[] = [[349.33, 255.86], [351.35, 251.61], [353.51, 246.44], [355.09, 242.12], [356.47, 237.75], [357.88, 232.47], [358.85, 228.04], [359.5, 224.48], [360.41, 218.23], [362.8, 218.55], [357.44, 257.04]];
export const STRIP_AT: P2[] = [[362.8, 218.55], [366.21, 219.03], [361.75, 250.52], [358.32, 250.05]];
/** Small square in the east. */
export const SQUARE_AT: P2[] = [[379.5, 205.6], [387, 206.6], [386.3, 225.7], [384.6, 240.4], [377.7, 239.45], [379.1, 220.7], [378.3, 217.9]];
/** Red ground with its kerbs. */
export const SOFT: P2[] = [[370.11, 223.94], [378.11, 225.08], [374.89, 247.89], [366.85, 246.81]];

/** The ramp with its rails: corner at the north-west, u to the east, v to the south. */
export const RAMP = { long: 10.35, deep: 7 };
const RO: P2 = [358.32, 250.05], RU: P2 = [0.991, 0.1326], RV: P2 = [-0.1326, 0.991];
export const rampAt = (u: number, v: number): P2 => [RO[0] + u * RU[0] + v * RV[0], RO[1] + u * RU[1] + v * RV[1]];
/** Rails between its runs: u, and whether they start at the northern wall. */
export const RAILS: [u: number, north: boolean][] = [[9.75, true], [8.25, false], [6.85, true], [5.4, false], [4.1, true], [2.55, false]];
const rampY = (x: number, z: number) => { const u = (x - RO[0]) * RU[0] + (z - RO[1]) * RU[1]; return RAMP_LOW + (YARD - RAMP_LOW) * max(0, min(1, (u - 1) / (RAMP.long - 1.2))); };

/** Bridges from the yard to the wing, 1.4 m wide; they end at the edge of its gallery. */
export const BRIDGES: [P2, P2][] = [[[362.05, 249.5], [354.06, 248.58]], [[364.75, 230.95], [359.66, 230.28]], [[366.1, 221.45], [361.3, 220.81]]];
export const BRIDGE_Y = 399.47, BRIDGE_HALF = 0.7;
const onBridge = (x: number, z: number, m = 0) => BRIDGES.some(([a, b]) => off(a, b, x, z) < BRIDGE_HALF + m);

/** The wide steps: corner at their foot, s along them to the south, w across to the east. */
export const STAIR = { wide: 6.93, first: 4.48, land: 7.33, end: 9.44 };
const SO: P2 = [377.67, 239.69], SU: P2 = [-0.1305, 0.9914], SW: P2 = [0.9908, 0.1356];
export const stairAt = (s: number, w: number): P2 => [SO[0] + s * SU[0] + w * SW[0], SO[1] + s * SU[1] + w * SW[1]];
const along = (x: number, z: number) => (x - SO[0]) * SU[0] + (z - SO[1]) * SU[1], across = (x: number, z: number) => (x - SO[0]) * SW[0] + (z - SO[1]) * SW[1];
export const stairY = (s: number) => s < 0 ? STEP_FOOT : s < STAIR.first ? STEP_FOOT + (LANDING - STEP_FOOT) * s / STAIR.first : s < STAIR.land ? LANDING : s < STAIR.end ? LANDING + (PLATFORM - LANDING) * (s - STAIR.land) / (STAIR.end - STAIR.land) : PLATFORM;
const STAIR_AT: P2[] = [[0, -0.1], [0, STAIR.wide + 0.1], [13, STAIR.wide + 0.1], [13, -0.1]].map(([s, w]) => stairAt(s, w));
/** The part of the platform one can walk on. */
export const PLATFORM_AT: P2[] = [[375.9, 250.6], [383.3, 251.5], [383.9, 254.6], [386.5, 256.1], [389.2, 254.2], [397.6, 255.6], [395.3, 276.8], [388.5, 275.8], [368.4, 273], [369.9, 260.2], [374, 260], [375.6, 252.2]];

/** Walls: from, to, thickness, foot, top. */
export const WALLS: [P2, P2, number, number, number][] = [];
const cut = (a: P2, b: P2, gaps: P2[], half: number, t: number, y0: number, y1: number) => {
  const l = hypot(b[0] - a[0], b[1] - a[1]), d: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], at = (s: number): P2 => [a[0] + d[0] * s, a[1] + d[1] * s]; let s = 0;
  for (const g of gaps.map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]).sort((p, q) => p - q)) { WALLS.push([at(s), at(g - half), t, y0, y1], [at(g - half), at(g + half), t, y0, YARD - 0.1]); s = g + half; }
  if (l - s > 0.1) WALLS.push([at(s), at(l), t, y0, y1]);
};
export const YARD_WALL: [P2, P2] = [[366.21, 219.03], [361.75, 250.52]];
cut(...YARD_WALL, BRIDGES.map(b => b[0]), BRIDGE_HALF + 0.08, 0.25, 397.2, WALL_TOP);
WALLS.push([[360.9, 218.3], [366.21, 219.03], 0.25, 397.2, WALL_TOP], [[361.75, 250.52], [368, 251.36], 0.25, 397.2, WALL_TOP], [[358.32, 250.05], [361.75, 250.52], 0.25, 397.2, 398.75], [[358.32, 250.05], [357.44, 257.04], 0.25, 397.2, 398.75],
  [[349.33, 255.86], [367.31, 258.48], 0.28, 397.2, 399.32], [[344.38, 266.1], [368.05, 269.3], 0.22, 399, 400.6], [[369.55, 259.4], [368.05, 269.3], 0.22, 396.8, 400.6]);
/** Yellow fence: its foot, from the entrance to the steps. */
export const FENCE: [P2, P2] = [[378.82, 222.5], [374.72, 250.7]];
WALLS.push([...FENCE, 0.22, 399.2, 400.2]);
/** Blue walls at the entrance. */
export const BLUE: [P2, P2, number, number, number][] = [[[376.75, 217.95], [378.15, 218.13], 0.16, 399.4, 402.3], [[378.15, 218.13], [379.35, 218.3], 0.12, 399.4, 400.75], [[379.35, 218.3], [378.95, 222.4], 0.12, 399.4, 400.75]];
/** Parapets of the platform and where the way on it ends. */
export const PARAPETS: [P2, P2, number, number, number][] = [[[374.8, 251], [373.72, 259.1], 0.7, 399.3, RIM], [[373.9, 259.3], [369.8, 259.3], 0.5, 403.6, RIM], [[369.8, 259.3], [368.1, 273.6], 0.5, 403.6, RIM], [[388.6, 276.2], [395.3, 277], 0.3, 404, RIM], [[397.9, 255.6], [395.6, 276.9], 0.3, 404, RIM], [[389.2, 253.6], [397.9, 255.2], 0.3, 404, RIM]];
/** Curved wall east of the steps. */
export const CURVE: P2[] = [stairAt(13.05, STAIR.wide + 0.35), [383.7, 254.5], [384.9, 255.65], [386.5, 255.95], [388, 255.3], [388.8, 254]];

const rnd = (i: number) => { const v = Math.sin(i * 91.7 + 3.1) * 43758.5; return v - floor(v); };
/** Hedge of ivy on the square's side of the fence, from the steps to where the neck of the creature begins: [x, z, half width, height]; src/gardens-plan.ts takes it over. */
export const HEDGE: [number, number, number, number][] = Array.from({ length: 24 }, (_, i) => { const t = 0.27 + i / 23 * 0.69; return [378.82 - 4.1 * t + 0.52, 222.5 + 28.2 * t + 0.07, 0.36 + 0.2 * rnd(i + 7) * min(1, i / 4), 0.62 + 0.62 * rnd(i + 31) * min(1, (i + 1) / 5)]; });
/** Trees cut flat [x, z, height]: a kind of their own among the trees of the world (FLAT_TREE in src/plants.ts), which get and lose their leaves with the season. */
export const TREES: [number, number, number][] = [[371.3, 226, 5.3], [375.9, 226.6, 5.1], [370.3, 231, 5.4], [375.3, 231.4, 5.2], [370, 235.9, 5.2], [374.9, 236.3, 5.5], [369.3, 240.5, 5.1], [368.7, 245.3, 5.5], [372.9, 245.7, 5.3]];
/** Woven huts [x, z, radius, height]. */
export const HUTS: [number, number, number, number][] = [[374.3, 227.3, 0.95, 2.05], [371.9, 229.4, 0.75, 1.75], [373, 231.3, 0.95, 2.05]];
/** Frame of the swings: two pillars, and the posts and benches beside the soft ground. */
export const FRAME: P2[] = [[371.7, 232.6], [374.1, 238.6]], BENCHES: P2[] = [[368, 229.5], [367.2, 235.3]], POLE: P2[] = [[368.15, 231.5], [367.35, 237.3]];
/** Painted posts in the court [x, z, height]. */
export const POSTS: [number, number, number][] = Array.from({ length: 48 }, (_, i): [number, number, number] => { const k = i % 12, r = floor(i / 12), u = 1.5 + k * 1.15 + (rnd(i) - 0.5) * 0.9, v = 1.9 + r * 1.25 + (rnd(i + 60) - 0.5) * 0.9; return [350.6 + u * 0.99 - v * 0.14, 256.6 + u * 0.143 + v * 0.99, 1.3 + rnd(i + 130) * 1.9]; });
/** Posts of the net round the court. */
export const NET: P2[][] = [[[349.5, 256.1], [367.2, 258.68]], [[344.4, 266], [368, 269.2]]];

/** Floor of the plan, or null where the world's own counts. */
export function yardFloor(x: number, z: number): number | null {
  if (x < 343 || x > 398 || z < 216 || z > 277.5) return null;
  if (x > 375 && inside(STAIR_AT, x, z)) return stairY(along(x, z));
  if (z > 250 && (inside(PLATFORM_AT, x, z) || z > 272 && inside(PLATFORM_AT, x, z - 1))) return PLATFORM; // also in the wall behind it
  if (x > 379.2) return null;
  if (onBridge(x, z)) return BRIDGE_Y;
  if (inside(GATE, x, z)) return YARD + (COURT_Y - YARD) * max(0, min(1, (z - 255) / 3));
  if (inside(YARD_AT, x, z)) return YARD;
  if (inside(COURT_AT, x, z)) return COURT_Y;
  const u = (x - RO[0]) * RU[0] + (z - RO[1]) * RU[1], v = (x - RO[0]) * RV[0] + (z - RO[1]) * RV[1]; if (u > 0 && u < RAMP.long && v > 0 && v < RAMP.deep + 0.2) return rampY(x, z);
  return inside(WATER_AT, x, z) || inside(STRIP_AT, x, z) ? STRIP_Y : null;
}
/** Corrugated canopy over the eastern half of the gate, for whoever flies: one lands on it and cannot pass through. */
export const canopyRoof = (x: number, z: number): number | undefined => x > 369.5 && x < 375 && z > 251.5 && z < 260 && inside(CANOPY, x, z) ? CANOPY_Y : undefined;
const deep = (x: number, z: number) => inside(WATER_AT, x, z) || inside(STRIP_AT, x, z);
const ramp = [rampAt(0, 0), rampAt(RAMP.long, 0), rampAt(RAMP.long, RAMP.deep + 0.2), rampAt(0, RAMP.deep + 0.2)], sunk: P2[][] = [WATER_AT, STRIP_AT, ramp], near = (p: P2[], x: number, z: number, d: number) => inside(p, x, z) || p.some((a, i) => off(a, p[(i + 1) % p.length], x, z) < d);

/** Whether something firm stands at a place. */
export function firm(x: number, z: number): boolean {
  if (onBridge(x, z, 0.1)) return !onBridge(x, z) && deep(x, z);
  if (!inside(COURT_AT, x, z) && x < 350 && [0, 1].some(i => off(COURT_AT[i], COURT_AT[i + 1], x, z) < 0.8) || x > 359.7 && x < 360.5 && z > 217.9 && z < 219.5) return true; // foot of the wing; north of it lies the alley to the white building
  if (deep(x, z) || x < 361 && z > 219.5 && z < 256 && WATER_AT.slice(0, 8).some((a, i) => i && off(WATER_AT[i - 1], a, x, z) < 0.8)) return true;
  if ([...WALLS, ...BLUE, ...PARAPETS].some(([a, b, t, , y]) => (y > YARD || y < 399) && off(a, b, x, z) < max(t / 2 + 0.1, 0.36))) return true;
  if (CURVE.some((a, i) => i && off(CURVE[i - 1], a, x, z) < 0.45)) return true;
  const s = along(x, z), w = across(x, z); if (s > -0.6 && s < 13.1 && (w > -0.75 && w < 0.1 || w > STAIR.wide - 0.1 && w < STAIR.wide + 0.75)) return true;
  if (off(rampAt(-0.1, 0), rampAt(-0.1, RAMP.deep), x, z) < 0.36 || off(rampAt(0, RAMP.deep), rampAt(RAMP.long - 1, RAMP.deep), x, z) < 0.36) return true;
  if (RAILS.some(([u, north]) => off(rampAt(u, north ? 0 : 1.5), rampAt(u, north ? RAMP.deep - 1.5 : RAMP.deep), x, z) < 0.3)) return true;
  return TREES.some(([a, b]) => hypot(a - x, b - z) < 0.35) || HUTS.some(([a, b, r]) => hypot(a - x, b - z) < r) || FRAME.some(([a, b]) => hypot(a - x, b - z) < 0.5) || POLE.some(([a, b]) => hypot(a - x, b - z) < 0.3) || BENCHES.some(([a, b]) => off([a, b - 0.8], [a - 0.2, b + 0.8], x, z) < 0.4) || POSTS.some(([a, b]) => hypot(a - x, b - z) < 0.25) || hypot(x - 377.35, z - 239.1) < 0.3;
}
const open = (x: number, z: number) => inside(YARD_AT, x, z) || inside(GATE, x, z) || inside(COURT_AT, x, z) || inside(ramp, x, z) || inside(SQUARE_AT, x, z) || inside(PLATFORM_AT, x, z) || inside(STAIR_AT, x, z);
const touches = (t: Tile) => t.x0 < 400 && t.x0 + TILE > 341 && t.z0 < 279 && t.z0 + TILE > 204;
const site = (x: number, z: number) => deep(x, z) || inside(YARD_AT, x, z) || inside(COURT_AT, x, z) || inside(ramp, x, z) || inside(GATE, x, z) || inside(SQUARE_AT, x, z);

/** Paving in the picture of the ground instead of lawn and water; most of it lies below surfaces of our own. */
export function paintSchoolYard(t: Tile) {
  const { maskA: A, maskB: B } = t; if (!touches(t) || !A || !B) return; const side = Math.sqrt(A.length / 4), scale = side / 264;
  for (let r = max(0, floor((204 - t.z0 + 4) * scale)); r < min(side, (272 - t.z0 + 4) * scale); r++) for (let c = max(0, floor((341 - t.x0 + 4) * scale)); c < min(side, (389 - t.x0 + 4) * scale); c++) {
    const x = (c + 0.5) / scale - 4 + t.x0, z = (r + 0.5) / scale - 4 + t.z0, k = (r * side + c) * 4; if (!site(x, z) && !(z > 218 && x < 379 && near(WATER_AT, x, z, 1))) continue;
    A[k] = 0; A[k + 1] = 255; A[k + 2] = 0; B[k] = B[k + 1] = B[k + 2] = 0;
  }
}

/** Lowers the ground of the world, whose heights lie 2 m apart, just so far that it stays below a floor everywhere inside a box. */
export function keepBelow(t: Tile, base: number, top: (x: number, z: number) => number | null, x0: number, x1: number, z0: number, z1: number) {
  const grid = TILE / 2 + 3, h = t.height, left = max(x0, t.x0), up = max(z0, t.z0); x1 = min(x1, t.x0 + TILE - 0.1); z1 = min(z1, t.z0 + TILE - 0.1);
  for (let pass = 0; pass < 4; pass++) for (let z = up; z < z1; z += 0.5) for (let x = left; x < x1; x += 0.5) {
    const y = top(x, z); if (y === null) continue; const u = (x - t.x0 + 1) / 2, v = (z - t.z0 + 1) / 2, c = floor(u), r = floor(v), p = u - c, q = v - r, k = r * grid + c, w = [(1 - p) * (1 - q), p * (1 - q), (1 - p) * q, p * q], at = [k, k + 1, k + grid, k + grid + 1];
    const over = w.reduce((m, e, i) => m + e * h[at[i]], 0) - (y - base - 0.06) * 100; if (over > 0) { const f = over / w.reduce((m, e) => m + e * e, 0); at.forEach((n, i) => { h[n] = floor(h[n] - f * w[i]); }); }
  }
}

/** Prepares a tile: heights, what is solid, trees. */
export function guardSchoolYard(t: Tile, base: number) {
  if (!touches(t)) return; const grid = TILE / 2 + 3, row = TILE / 4, own = (x: number, z: number) => floor(x / TILE) === t.i && floor(z / TILE) === t.j;
  for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
    const x = t.x0 + c * 2 - 1, z = t.z0 + r * 2 - 1; if (x < 341 || x > 381 || z < 214 || z > 274) continue;
    const y = z > 218 && x < 370 && sunk.some(p => near(p, x, z, 2.9)) ? 396.9 : inside(YARD_AT, x, z) || inside(GATE, x, z) ? YARD - 0.2 : inside(COURT_AT, x, z) ? COURT_Y - 0.25 : null; if (y !== null) t.height[r * grid + c] = Math.round((y - base) * 100);
  }
  keepBelow(t, base, yardFloor, 343, 384, 216, 272);
  for (let r = max(0, (204 - t.z0) * 2); r < min(TILE * 2, (279 - t.z0) * 2); r++) for (let c = max(0, (341 - t.x0) * 2); c < min(TILE * 2, (400 - t.x0) * 2); c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, k = r * row + (c >> 3), bit = 1 << (c & 7), stop = z > 216.5 && firm(x, z), free = open(x, z) || onBridge(x, z);
    if (stop) t.solid[k] |= bit; else if (free) t.solid[k] &= ~bit;
    if (!free && !stop) continue; if (!inside(SQUARE_AT, x, z)) t.road[k] &= ~bit;
    if (!((r | c) & 1)) t.wet[(r >> 1) * row + (c >> 3)] &= ~(3 << ((c >> 1 & 3) * 2));
  }
  for (const key of Object.keys(t.objects)) t.objects[key] = t.objects[key].filter(q => !(site(q[0], q[2]) && !inside(SQUARE_AT, q[0], q[2])));
  if (own(377.35, 239.1)) (t.objects.disclamp ??= []).push([377.35, 399.9, 239.1, 1.57]);
  const n = 4, gone = (i: number) => { const x = t.trees[i * n] / 20 + t.cx, z = t.trees[i * n + 2] / 20 + t.cz; return site(x, z) || x > 379 && x < 387.6 && z > 220 && z < 239 || off(...FENCE, x, z) < 1.2; };
  const keep = [...t.treeKind.keys()].filter(i => !gone(i)), more = TREES.filter(([x, z]) => own(x, z));
  t.trees = Int16Array.from([...keep.flatMap(i => [...t.trees.subarray(i * n, i * n + n)]), ...more.flatMap(([x, z, h]) => [(x - t.cx) * 20, (YARD + 0.05 - base) * 20, (z - t.cz) * 20, h * 100].map(Math.round))]);
  t.treeKind = Uint8Array.from([...keep.map(i => t.treeKind[i]), ...more.map(() => FLAT_KIND)]); paintSchoolYard(t);
}
