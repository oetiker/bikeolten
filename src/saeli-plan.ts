/**
 * The playground of the Saelischulhaus: which ground lies where, how high it is, what is solid. The numbers in src/saeli-numbers.ts are read off the aerial image
 * and photos. The world's tile knows the hill only on 2 m and the place as grey paving: in the whole cells of 2 m around the four areas (`inPlay`) the
 * ground of src/ground.ts is left out and the finer surface of src/saeli.ts lies in its place, with the same height at the border. Everybody who asks for the
 * height there gets it from `playFloor`, wheels and feet as well as the picture. Nothing in public/world had to change.
 */
import { curve } from './pumptrack-plan';
import { BED, BENCHES, CHIPS, DECKS, HAMMOCKS, LOGS, MAST, NET, POSTS, RIM, SWAYS, YELLOW } from './saeli-numbers';
import { SHRUB_KIND, TILE, type Tile } from './tile';

type P2 = [x: number, z: number];
const { abs, floor, hypot, max, min } = Math, closed = (p: P2[], n = 4) => curve(p.flat(), true, n) as P2[];
/** Bare earth between hill and yellow area, around the round deck; grey path from the wall to the wood chips. Both traced from the aerial image. */
const EARTH: P2[] = [[890.2, 545.4], [893.5, 543.9], [897.2, 543], [898.6, 543.6], [897.4, 545.6], [895.8, 548.4], [895.2, 551.6], [894, 550.8], [892.4, 548.4], [890.6, 547.2]];
const PATH: P2[] = [[885.2, 520.1], [889, 520.8], [891.2, 522], [893.6, 523], [897.4, 526.2], [900.8, 529.6], [904.6, 533.8], [906.4, 537], [907.4, 541.4], [910, 544.8], [911.5, 548], [913.2, 550.2], [917, 552], [917, 556], [912, 555.4], [910.4, 554.2], [907.4, 553.8], [907.2, 550.4], [908.8, 549.4], [908.7, 547.4], [907.6, 545], [906.2, 542.6], [904.4, 541], [902.4, 540.3], [900.6, 540], [900.4, 536.6], [899.6, 534], [898, 531.8], [896, 530.2], [894.6, 528.4], [893, 526], [891.6, 524.8], [889.6, 523.6], [886.6, 523.8], [885, 523.4]];
/** Chips, hill, yellow, the long bed and the earth as smooth lines. */
export const RINGS = [CHIPS, RIM, YELLOW, BED, EARTH].map(p => closed(p)); const WAY = closed(PATH, 3);

export function within(p: P2[], x: number, z: number): boolean {
  let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit;
}
/** Distance to an outline, positive inside. */
function depth(p: P2[], x: number, z: number): number {
  let best = Infinity; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ax = p[j][0], az = p[j][1], dx = p[i][0] - ax, dz = p[i][1] - az, u = x - ax, v = z - az, t = max(0, min(1, (u * dx + v * dz) / (dx * dx + dz * dz || 1))), a = u - dx * t, b = v - dz * t; best = min(best, a * a + b * b); }
  return Math.sqrt(best) * (within(p, x, z) ? 1 : -1);
}
const box = (p: P2[]) => [min(...p.map(q => q[0])), min(...p.map(q => q[1])), max(...p.map(q => q[0])), max(...p.map(q => q[1]))], BOXES = RINGS.map(box);
/** Distance into the nearest of the four areas; -9 where all of them are far. */
function area(x: number, z: number): number { let best = -9; for (let n = 0; n < 4; n++) { const b = BOXES[n]; if (x > b[0] - 2.5 && z > b[1] - 2.5 && x < b[2] + 2.5 && z < b[3] + 2.5) best = max(best, depth(RINGS[n], x, z)); } return best; }

/** Cells of 2 m, whose corners are samples of the tile's heights: first corner and number. */
const X0 = 869, Z0 = 513, COLS = 30, ROWS = 26, cell = (x: number, z: number) => floor((z - Z0) / 2) * COLS + floor((x - X0) / 2);
let cells: Uint8Array | undefined;
/** Cells within 1.2 m of an area or beside the bare earth. */
function own(): Uint8Array {
  if (cells) return cells; const out = new Uint8Array(COLS * ROWS);
  for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) out[r * COLS + c] = [0, 1, 2].some(i => [0, 1, 2].some(j => max(area(X0 + c * 2 + i, Z0 + r * 2 + j), depth(RINGS[4], X0 + c * 2 + i, Z0 + r * 2 + j) - 0.4) > -1.2)) ? 1 : 0;
  return cells = out;
}
export const nearPlay = (x0: number, z0: number, x1: number, z1: number): boolean => x0 < X0 + COLS * 2 && x1 > X0 && z0 < Z0 + ROWS * 2 && z1 > Z0;
/** Whether the playground has its own surface at a point. */
export const inPlay = (x: number, z: number): boolean => x > X0 && x < X0 + COLS * 2 && z > Z0 && z < Z0 + ROWS * 2 && own()[cell(x, z)] === 1;

/** Heights above sea at the corners of the cells and two beyond, taken from the tile when it comes. */
const WIDE = COLS + 5; let samples: Float32Array | undefined;
const spline = (a: number, b: number, c: number, d: number, t: number) => b + t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d))) / 2;
/** Height of the ground there, or null beside it. Smooth through the samples; at the border straight from one to the next like the ground beside. */
export function playFloor(x: number, z: number): number | null {
  if (!inPlay(x, z) || !samples) return null;
  const u = (x - X0) / 2, v = (z - Z0) / 2, c = floor(u), r = floor(v), f = u - c, g = v - r, k = (r + 2) * WIDE + c + 2, s = samples, map = own(), at = r * COLS + c;
  const line = (e: number) => spline(s[e - 1], s[e], s[e + 1], s[e + 2], f), round = spline(line(k - WIDE), line(k), line(k + WIDE), line(k + 2 * WIDE), g), flat = (s[k] * (1 - f) + s[k + 1] * f) * (1 - g) + (s[k + WIDE] * (1 - f) + s[k + WIDE + 1] * f) * g;
  let edge = 1; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!map[at + j * COLS + i]) edge = min(edge, hypot(i < 0 ? f : i ? 1 - f : 0, j < 0 ? g : j ? 1 - g : 0));
  return flat + (round - flat) * min(1, edge * 1.6);
}

/** The own surface: corners and triangles. Each cell in `n` x `n` parts; along the border a skirt closes hair-thin gaps. */
export function playMesh(n: number): { points: [number, number, number][]; index: number[] } {
  const points: [number, number, number][] = [], index: number[] = [], known = new Map<number, number>(), map = own(), y = (x: number, z: number) => { for (const [a, b] of [[1e-4, 1e-4], [-1e-4, 1e-4], [1e-4, -1e-4], [-1e-4, -1e-4]]) { const h = playFloor(x + a, z + b); if (h !== null) return h; } return 0; };
  const corner = (i: number, j: number) => { const key = j * 4096 + i; let k = known.get(key); if (k === undefined) { const x = X0 + i * 2 / n, z = Z0 + j * 2 / n; known.set(key, k = points.length); points.push([x, y(x, z), z]); } return k; };
  const flap = (a: number, b: number) => { const k = points.length; for (const e of [a, b]) points.push([points[e][0], points[e][1] - 0.25, points[e][2]]); index.push(a, b, k, b, k + 1, k); };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (map[r * COLS + c]) {
    for (let j = r * n; j < r * n + n; j++) for (let i = c * n; i < c * n + n; i++) { const a = corner(i, j), b = corner(i, j + 1), d = corner(i + 1, j + 1), e = corner(i + 1, j); if (i + j & 1) index.push(a, b, d, a, d, e); else index.push(a, b, e, b, d, e); }
    const [i, j] = [c * n, r * n]; if (!map[r * COLS + c - 1]) flap(corner(i, j + n), corner(i, j)); if (!map[r * COLS + c + 1]) flap(corner(i + n, j), corner(i + n, j + n)); if (!map[(r - 1) * COLS + c]) flap(corner(i, j), corner(i + n, j)); if (!map[(r + 1) * COLS + c]) flap(corner(i + n, j + n), corner(i, j + n));
  }
  return { points, index };
}

/** Metres at which a distance in `playPicture` ends; corner and size of the picture. */
export const REACH = 1.6, FRAME = [X0, Z0, COLS * 2, ROWS * 2];
/** A picture of the plan, `fine` metres to a point: distances to the edge of the wood chips, of the hill, of the yellow area and of the bare earth, more than half inside. */
export function playPicture(fine: number): { data: Uint8Array<ArrayBuffer>; width: number; height: number } {
  const width = Math.round(FRAME[2] / fine), height = Math.round(FRAME[3] / fine), data = new Uint8Array(width * height * 4);
  RINGS.forEach((ring, n) => {
    const e = [0, 1, 2, 0, 3][n], [x0, z0, x1, z1] = BOXES[n].map((v, i) => floor((v + (i < 2 ? -REACH : REACH) - (i & 1 ? Z0 : X0)) / fine));
    for (let r = max(0, z0); r <= min(height - 1, z1); r++) for (let c = max(0, x0); c <= min(width - 1, x1); c++) { const k = (r * width + c) * 4 + e; data[k] = max(data[k], Math.round(127.5 + max(-1, min(1, depth(ring, X0 + (c + 0.5) * fine, Z0 + (r + 0.5) * fine) / REACH)) * 127.5)); }
  });
  return { data, width, height };
}

/** The big plane trees behind the path (trunks from photos 2 and 3, crowns from the air), and the bushes: x, z, height, kind as in src/plants.ts. */
const TREES: number[][] = [[895.5, 512.9, 14, 1], [900.6, 520, 14.5, 1], [905.4, 527.4, 15, 1], [910.7, 534.7, 14.5, 1], [916, 542, 14.5, 1], [921.5, 549, 13.5, 1], [876.7, 533.4, 1.3, SHRUB_KIND], [878.6, 535.6, 1.6, SHRUB_KIND], [886.3, 524, 1.8, SHRUB_KIND], [891.3, 525.8, 1.9, SHRUB_KIND], [888.8, 547.4, 1.4, SHRUB_KIND], [908.4, 556.6, 2.1, SHRUB_KIND], [902.4, 541.6, 1.2, SHRUB_KIND]];

/** The wall between the path and the school ground 3 m above: its face runs along the foot of the bank in the terrain model. From south-west to north-east. */
export const WALL: P2[] = [[904, 574.1], [901.3, 571], [926.9, 548.7], [931.4, 548.4]], WALL_TOP = 422.75;
/** The school behind has three storeys of glass towards the playground. */
const SCHOOL = [932, 583];

/** Grass and path in the pictures of the ground of a tile, before they are painted; phones unpack them anew each time. */
export function paintPlay(t: Tile) {
  const { maskA: A, maskB: B } = t; if (!A || !B || !nearPlay(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE)) return;
  const side = Math.sqrt(A.length / 4), scale = side / 264;
  for (let r = max(0, floor((Z0 + 1 - t.z0 + 4) * scale)); r < min(side, (Z0 + ROWS * 2 - t.z0 + 4) * scale); r++) for (let c = max(0, floor((X0 - t.x0 + 4) * scale)); c < min(side, (X0 + COLS * 2 - t.x0 + 4) * scale); c++) {
    const x = (c + 0.5) / scale - 4 + t.x0, z = (r + 0.5) / scale - 4 + t.z0, k = (r * side + c) * 4;
    if (within(WAY, x, z)) { A[k] = A[k + 2] = 0; A[k + 1] = 255; } else if (area(x, z) > -2.2) { A[k] = A[k + 1] = 0; A[k + 2] = 255; B[k] = B[k + 1] = B[k + 2] = 0; }
  }
}

/** The pavement of the street is raised, and the ground behind it with it, as far as the long bed: the noted heights follow. */
export function liftPlay(t: Tile) {
  if (!t.pavement || !samples || !nearPlay(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE)) return; const i0 = (X0 - t.x0 + 1) / 2, j0 = (Z0 - t.z0 + 1) / 2;
  for (let r = 0; r < ROWS + 5; r++) for (let c = 0; c < WIDE; c++) samples[r * WIDE + c] += t.pavement.corner(max(0, j0 + r - 2) * (TILE / 2 + 3) + i0 + c - 2);
}

/** Prepares the tile: heights are noted, posts and logs are solid, trees that are none go. Before the pavements are raised. */
export function guardPlay(t: Tile, base: number) {
  if (!nearPlay(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE)) return;
  const grid = TILE / 2 + 3, i0 = (X0 - t.x0 + 1) / 2, j0 = (Z0 - t.z0 + 1) / 2, h = samples = new Float32Array(WIDE * (ROWS + 5));
  // The place lies near the upper border of its tile, where the rim is one sample deep: beyond it the last one counts.
  for (let r = 0; r < ROWS + 5; r++) for (let c = 0; c < WIDE; c++) h[r * WIDE + c] = base + t.height[max(0, j0 + r - 2) * grid + i0 + c - 2] / 100;
  // The bank behind the wall, a gentle slope in the terrain model, stands up to where the wall hides it.
  { const [, [ax, az], [bx, bz]] = WALL, l = hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, top = Math.round((WALL_TOP - 0.1 - base) * 100);
    for (let r = 17; r < 34; r++) for (let c = 64; c < 84; c++) { const x = t.x0 + c * 2 - 1 - ax, z = t.z0 + r * 2 - 1 - az, along = x * dx + z * dz, behind = z * dx - x * dz; if (along > -1 && along < l + 3 && behind > 2.2 && behind < 7) t.height[r * grid + c] = max(t.height[r * grid + c], top); } }
  for (let i = 0; i < t.roofId.length; i++) if (hypot(t.roofPos[i * 3] / 20 + t.cx - SCHOOL[0], t.roofPos[i * 3 + 2] / 20 + t.cz - SCHOOL[1]) < 18) { const b = t.buildings[t.roofId[i] & 0x7fff]; if (b[4]) break; b[0] = 0x97a3a9; b[4] = [3, 1.7, 1.6, 0, -1, 0xdfe4e6, -1]; break; }
  const row = TILE / 4, set = (x: number, z: number, on: boolean) => { const c = floor((x - t.x0) * 2), r = floor((z - t.z0) * 2); if (c < 0 || r < 0 || c >= TILE * 2 || r >= TILE * 2) return; const k = r * row + (c >> 3), bit = 1 << (c & 7); if (on) t.solid[k] |= bit; else t.solid[k] &= ~bit; };
  const wall = (ax: number, az: number, bx: number, bz: number) => { const m = Math.ceil(hypot(bx - ax, bz - az) / 0.25) || 1; for (let i = 0; i <= m; i++) set(ax + (bx - ax) * i / m, az + (bz - az) * i / m, true); };
  const n = 4, gone = (x: number, z: number) => x > 879 && x < 929 && z > 511.5 && z < 552 && !(x > 924 && z > 545) || area(x, z) > -1.5 || hypot(x - 875, z - 535) < 1 || abs(x - 885) < 13 && z > 541 && z < 567;
  const keep = [...t.treeKind.keys()].filter(i => { const x = t.trees[i * n] / 20 + t.cx, z = t.trees[i * n + 2] / 20 + t.cz, go = gone(x, z); if (go) for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) set(x + a, z + b, false); return !go; });
  const land = (x: number, z: number) => t.height[Math.round((z - t.z0) / 2 + 0.5) * grid + Math.round((x - t.x0) / 2 + 0.5)];
  t.trees = Int16Array.from([...keep.flatMap(i => [...t.trees.subarray(i * n, i * n + n)]), ...TREES.flatMap(([x, z, high]) => [(x - t.cx) * 20, land(x, z) / 5, (z - t.cz) * 20, high * 100].map(Math.round))]);
  t.treeKind = Uint8Array.from([...keep.map(i => t.treeKind[i]), ...TREES.map(p => p[3])]);
  for (let x = X0; x < X0 + COLS * 2; x += 0.5) for (let z = Z0; z < Z0 + ROWS * 2; z += 0.5) if (area(x + 0.25, z + 0.25) > 0) set(x + 0.25, z + 0.25, false);
  for (const [x, z,, kind] of TREES) if (kind !== SHRUB_KIND) set(x, z, true);
  for (const [x, z] of POSTS) set(x, z, true); for (const [x, z] of LOGS) set(x, z, true);
  for (const [a, b, c, d] of HAMMOCKS) { set(a, b, true); set(c, d, true); } for (const [a, b, c, d] of SWAYS) wall(a, b, c, d);
  for (const [ring] of DECKS) for (let x = 889; x < 896; x += 0.25) for (let z = 523; z < 551; z += 0.25) if (within(ring, x, z)) set(x, z, true);
  for (const [x, z, a] of BENCHES) wall(x - 0.8 * Math.cos(a), z - 0.8 * Math.sin(a), x + 0.8 * Math.cos(a), z + 0.8 * Math.sin(a));
  WALL.forEach((p, i) => { if (i) wall(...WALL[i - 1], ...p); }); wall(903.9, 574, 929.4, 551.8); wall(931.4, 548.4, 931.6, 551.8); wall(929.4, 551.8, 931.6, 551.8); // face, and the edge of the school ground
  wall(...NET[0], ...NET[1]); set(...MAST, true);
}
