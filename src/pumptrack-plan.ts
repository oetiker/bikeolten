/**
 * The pumptrack beside the Bornfeldstrasse: where its asphalt, grass, gravel and paint lie and how high they are. Outlines are traced from the aerial
 * image, heights are measured (terrain model and pictures from the air), see tools/pumptrack_plan.py; both stand in src/pumptrack.json. The world's tiles
 * know the waves only roughly, on 2 m: within `site` the ground of src/ground.ts is cut out and the surface of src/pumptrack.ts lies in its place.
 * Everything that asks for the height there gets it from `trackFloor`, the wheels as well as the picture. Nothing in public/world had to change.
 */
import { ShapeUtils, Vector2 } from 'three';
import raw from './pumptrack.json';
import { TILE, type Tile } from './tile';
import { cut, type Point } from './tunnels';

type P2 = Point;
const plan = raw as unknown as { x: number; z: number; cols: number; rows: number; step: number; low: number; unit: number; height: string; site: number[]; outline: number[]; islands: number[][]; verges: number[][]; gravel: number[]; lines: number[][]; stones: number[][]; kids: number[]; pump: number[]; jump: number[] };
const { floor, hypot, min, max } = Math, { x: X0, z: Z0, cols: COLS, rows: ROWS, step: STEP } = plan;
const pairs = (p: number[]): P2[] => Array.from({ length: p.length / 2 }, (_, i): P2 => [p[i * 2], p[i * 2 + 1]]);

/** A smooth line through points (Catmull-Rom), `n` pieces from one to the next. */
export function curve(flat: number[], closed: boolean, n = 6): P2[] {
  const p = pairs(flat), m = p.length, out: P2[] = [], at = (i: number): P2 => closed ? p[(i + m) % m] : i < 0 ? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]] : i >= m ? [2 * p[m - 1][0] - p[m - 2][0], 2 * p[m - 1][1] - p[m - 2][1]] : p[i];
  for (let i = 0; i < (closed ? m : m - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) { const t = k / n, f = (e: 0 | 1) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3); out.push([f(0), f(1)]); }
  }
  if (!closed) out.push(p[m - 1]); return out;
}

/** Where the place ends, corner to corner, and the box around it. */
const SITE = pairs(plan.site), BOX = [min(...SITE.map(p => p[0])), min(...SITE.map(p => p[1])), max(...SITE.map(p => p[0])), max(...SITE.map(p => p[1]))];
/** The three rides along their middle; `jump` is open and ends in `pump`. */
export const RIDES = { kids: curve(plan.kids, true), pump: curve(plan.pump, true), jump: curve(plan.jump, false) };
/** Heaps of round stones: x, z, radius. */
export const STONES = plan.stones as [number, number, number][];
/** The gravel place reaches to the walls of the houses. */
const GRAVEL = [curve(plan.gravel, true, 3), [[-704.6, 856.6], [-701, 856.6], [-701, 880.6], [-699, 883.2], [-704.6, 883.2]] as P2[]];

function within(p: P2[], x: number, z: number): boolean {
  let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit;
}
/** Whether a point belongs to the place. */
export const onSite = (x: number, z: number): boolean => x > BOX[0] && x < BOX[2] && z > BOX[1] && z < BOX[3] && within(SITE, x, z);

/** Coefficients of a cubic B-spline, one for each sample; unpacked when somebody comes near. */
let net: Int16Array | undefined;
function heights(): Int16Array {
  if (net) return net; const q = net = new Int16Array(COLS * ROWS), s = plan.height; let k = 0;
  const next = () => { const c = s.charCodeAt(k++); return c === 126 ? 92 : c; };
  // Each number is one character, large ones are three; differences to the neighbours above and on the left are added up again.
  for (let n = 0; n < q.length; n++) { const c = next(); q[n] = c === 33 ? (next() - 80) * 40 + next() - 40 : c - 80; }
  for (let i = COLS; i < q.length; i++) q[i] += q[i - COLS]; for (let r = 0; r < ROWS; r++) for (let c = 1; c < COLS; c++) q[r * COLS + c] += q[r * COLS + c - 1];
  plan.height = ''; return q;
}
/** The smooth surface at a point, with its slopes to the east and to the south in `lean` if given; also a little beyond the site. */
export function spline(x: number, z: number, lean?: [number, number]): number {
  const q = heights(), u = (x - X0) / STEP, v = (z - Z0) / STEP, i = max(1, min(COLS - 3, floor(u))), j = max(1, min(ROWS - 3, floor(v))), a = u - i, b = v - j, k = (j - 1) * COLS + i - 1;
  const a0 = (1 - a) ** 3 / 6, a3 = a ** 3 / 6, a1 = 2 / 3 - a * a * (1 - a / 2), a2 = 1 - a0 - a1 - a3, b0 = (1 - b) ** 3 / 6, b3 = b ** 3 / 6, b1 = 2 / 3 - b * b * (1 - b / 2), b2 = 1 - b0 - b1 - b3;
  const row = (r: number) => q[k + r * COLS] * a0 + q[k + r * COLS + 1] * a1 + q[k + r * COLS + 2] * a2 + q[k + r * COLS + 3] * a3, r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
  if (lean) {
    const d0 = -((1 - a) ** 2) / 2, d3 = a * a / 2, d1 = a * (1.5 * a - 2), d2 = -d0 - d1 - d3, e0 = -((1 - b) ** 2) / 2, e3 = b * b / 2, e1 = b * (1.5 * b - 2), e2 = -e0 - e1 - e3, side = (r: number) => q[k + r * COLS] * d0 + q[k + r * COLS + 1] * d1 + q[k + r * COLS + 2] * d2 + q[k + r * COLS + 3] * d3;
    lean[0] = (side(0) * b0 + side(1) * b1 + side(2) * b2 + side(3) * b3) * plan.unit / STEP; lean[1] = (r0 * e0 + r1 * e1 + r2 * e2 + r3 * e3) * plan.unit / STEP;
  }
  return plan.low + (r0 * b0 + r1 * b1 + r2 * b2 + r3 * b3) * plan.unit;
}
/** The metal start ramp in front of the first jumps: from x to x, z of its foot, of the edge of the platform and of its back, height of the platform above sea. */
export const RAMP = { x0: -711.7, x1: -709.3, foot: 846.8, edge: 852, back: 855.6, top: 416.5 };
/** What wheels stand on: the surface, or the ramp above it. */
export function rideOn(x: number, z: number): number {
  const y = spline(x, z), { x0, x1, foot, edge, back, top } = RAMP; if (x < x0 || x > x1 || z < foot || z > back) return y;
  const low = spline((x0 + x1) / 2, foot), t = min(1, (z - foot) / (edge - foot)); return max(y, low + (top - low) * t * t * (3 - 2 * t));
}
/** Height of the ground on the site, or null outside. */
export const trackFloor = (x: number, z: number): number | null => onSite(x, z) ? rideOn(x, z) : null;

/** What stands on the place, read from the aerial image: tables and benches [x, z, direction], parasols, sails, young trees with their stakes. */
export const FENCE: P2[] = [[-653, 842.6], [-692, 880]];
export const SEATS: [number, number, number][] = [[-688.4, 870.8, 0.76], [-694, 877.4, 0.76]], TABLES: [number, number, number][] = [[-693.6, 870.6, 0.35], [-697.4, 871.4, 0.35], [-699.4, 875.6, 0]];
export const PARASOLS: P2[] = [[-662.5, 846.9], [-665.9, 850.9], [-697.6, 867.2]], TUB: P2 = [-689.2, 869.4];
export const YOUNG: P2[] = [[-698.6, 863.4], [-690.6, 872.6], [-696, 873.6], [-700.6, 844.2], [-683.6, 836.8], [-674.2, 853.6], [-680.6, 867], [-657.2, 842.6], [-650.2, 832], [-664, 819.6]];
/** Big trees along the street, bushes and trees behind the jumps: x, z, height, kind as in src/plants.ts. */
const TREES: number[][] = [...Array.from({ length: 12 }, (_, i) => [-714.4 + (i % 3) * 0.2, 836 + i * 4.3, 7.4 + (i * 7 % 5) * 0.4, 0]),
  [-701.6, 818, 3, 4], [-699.6, 823.6, 2.6, 4], [-697.6, 827.2, 7.6, 0], [-693.4, 827.6, 2.8, 4], [-689.8, 826.8, 3.2, 4], [-685.4, 825.2, 8.4, 1], [-681.8, 823.6, 2.7, 4], [-677.8, 821.8, 3.1, 4], [-673.6, 819.6, 8.8, 0], [-669.6, 817.8, 2.8, 4], [-665.4, 817, 3.1, 4], [-660.6, 816.2, 7.2, 1], [-655.4, 816.6, 2.9, 4], [-647.4, 822, 2.6, 4], [-647, 829.4, 3, 4], [-648, 836.4, 2.8, 4]];

/** The site in triangles, once as it is and once a hand smaller: the world's ground reaches that far below the own surface, so that no joint opens. */
let shapes: { parts: P2[][]; boxes: number[][] }[] | undefined;
const split = (ring: P2[]) => {
  const v = ring.map(([x, z]) => new Vector2(x, z)), parts = ShapeUtils.triangulateShape(v, []).map(t => { const p = t.map(i => ring[i]), area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]); return area < 0 ? p.reverse() : p; });
  return { parts, boxes: parts.map(p => [min(...p.map(q => q[0])), min(...p.map(q => q[1])), max(...p.map(q => q[0])), max(...p.map(q => q[1]))]) };
};
function pieces() {
  return shapes ??= [SITE, SITE.map(([x, z], i): P2 => {
    const [a, b] = SITE[(i + SITE.length - 1) % SITE.length], [c, d] = SITE[(i + 1) % SITE.length], l = hypot(x - a, z - b), m = hypot(c - x, d - z), nx = (z - b) / l + (d - z) / m, nz = -((x - a) / l + (c - x) / m), k = 0.5 / max(0.8, nx * nx + nz * nz), s = within(SITE, x + nx * 0.01, z + nz * 0.01) ? k : -k;
    return [x + nx * s, z + nz * s];
  })].map(split);
}
/** Cuts a convex piece along the site: what lies in it and what is left; null where they do not touch. */
export function divide(piece: P2[], smaller: boolean): { within: P2[][]; beside: P2[][] } | null {
  const a = min(...piece.map(p => p[0])), b = min(...piece.map(p => p[1])), c = max(...piece.map(p => p[0])), d = max(...piece.map(p => p[1])); if (a > BOX[2] || c < BOX[0] || b > BOX[3] || d < BOX[1]) return null;
  const { parts, boxes } = pieces()[smaller ? 1 : 0], inside: P2[][] = []; let beside = [piece];
  parts.forEach((part, n) => {
    const e = boxes[n]; if (a > e[2] || c < e[0] || b > e[3] || d < e[1]) return;
    beside = beside.flatMap(whole => {
      const out: P2[][] = []; let rest = whole;
      for (let i = 0; i < 3 && rest.length; i++) { const p = part[i], q = part[(i + 1) % 3], nx = q[1] - p[1], nz = p[0] - q[0], l = hypot(nx, nz), [lo, hi] = cut(rest, nx / l, nz / l, (p[0] * nx + p[1] * nz) / l); if (hi.length) out.push(hi); rest = lo; }
      if (!rest.length) return [whole]; inside.push(rest); return out;
    });
  });
  return inside.length ? { within: inside, beside } : null;
}
/** Whether a rectangle of ground touches the site. */
export const nearTrack = (x0: number, z0: number, x1: number, z1: number): boolean => x0 < BOX[2] && x1 > BOX[0] && z0 < BOX[3] && z1 > BOX[1];

/** The own surface in pieces: whole cells of the grid of heights, and those at the border cut along it. */
export function surfaceMesh(): { points: P2[]; index: number[] } {
  const points: P2[] = [], index: number[] = [], number = new Int32Array(COLS * ROWS).fill(-1), inside = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) inside[r * COLS + c] = onSite(X0 + c * STEP, Z0 + r * STEP) ? 1 : 0;
  // Every edge of the site runs through cells whose corners do not all lie on the same side, or cuts off a corner of the site within one cell; both show in the cells around.
  const edge = new Uint8Array(COLS * ROWS); SITE.forEach(([x, z], i) => { const [a, b] = SITE[(i + 1) % SITE.length], n = Math.ceil(hypot(a - x, b - z) / 0.05); for (let k = 0; k <= n; k++) edge[floor((z + (b - z) * k / n - Z0) / STEP) * COLS + floor((x + (a - x) * k / n - X0) / STEP)] = 1; });
  const corner = (r: number, c: number) => { const k = r * COLS + c; if (number[k] < 0) { number[k] = points.length; points.push([X0 + c * STEP, Z0 + r * STEP]); } return number[k]; };
  for (let r = 0; r + 1 < ROWS; r++) for (let c = 0; c + 1 < COLS; c++) {
    const k = r * COLS + c;
    if (edge[k]) { const x = X0 + c * STEP, z = Z0 + r * STEP; for (const p of divide([[x, z], [x, z + STEP], [x + STEP, z + STEP], [x + STEP, z]], false)?.within ?? []) { const first = points.length; points.push(...p); for (let i = 1; i + 1 < p.length; i++) index.push(first, first + i, first + i + 1); } }
    else if (inside[k]) { const a = corner(r, c), b = corner(r + 1, c), d = corner(r + 1, c + 1), e = corner(r, c + 1); if (r + c & 1) index.push(a, b, d, a, d, e); else index.push(a, b, e, b, d, e); }
  }
  return { points, index };
}

/** Metres at which a distance in `field` ends, and those of the distance to paint. */
export const REACH = 2, NEAR = 1;
/** Corner and size of the picture `field` in metres. */
export const FRAME = [X0, Z0, 70, 72];
/**
 * A picture of the plan with `fine` metres to a point: distance to the edge of the asphalt (more than half: on it), of the gravel, to the middle of the
 * nearest painted line, and its colour (0 white, 1 red, 2 yellow). Edges read from distances stay sharp however near one looks.
 */
export function field(fine: number): { data: Uint8Array<ArrayBuffer>; width: number; height: number } {
  const w = Math.round(FRAME[2] / fine), h = Math.round(FRAME[3] / fine), far = [REACH, REACH, NEAR].map(v => new Float32Array(w * h).fill(v)), on = [0, 1, 2].map(() => new Uint8Array(w * h)), tone = new Uint8Array(w * h);
  const draw = (line: P2[], closed: boolean, layer: number, color = 0) => {
    const to = far[layer], reach = [REACH, REACH, NEAR][layer];
    for (let i = 0; i + (closed ? 0 : 1) < line.length; i++) {
      const [ax, az] = line[i], [bx, bz] = line[(i + 1) % line.length], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1;
      const c1 = min(w - 1, floor((max(ax, bx) + reach - X0) / fine)), r1 = min(h - 1, floor((max(az, bz) + reach - Z0) / fine));
      for (let r = max(0, floor((min(az, bz) - reach - Z0) / fine)); r <= r1; r++) for (let c = max(0, floor((min(ax, bx) - reach - X0) / fine)); c <= c1; c++) {
        const px = X0 + (c + 0.5) * fine - ax, pz = Z0 + (r + 0.5) * fine - az, t = max(0, min(1, (px * dx + pz * dz) / l)), d = hypot(px - dx * t, pz - dz * t), k = r * w + c;
        if (d < to[k]) { to[k] = d; if (layer === 2) tone[k] = color; }
      }
    }
  };
  const fill = (ring: P2[], layer: number, value: number) => {
    for (let r = 0; r < h; r++) {
      const z = Z0 + (r + 0.5) * fine, cuts: number[] = []; ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; if (az > z !== bz > z) cuts.push(ax + (bx - ax) * (z - az) / (bz - az)); }); cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) for (let c = max(0, Math.ceil((cuts[i] - X0) / fine - 0.5)), end = min(w - 1, (cuts[i + 1] - X0) / fine - 0.5); c <= end; c++) on[layer][r * w + c] = value;
    }
  };
  const outline = curve(plan.outline, true, 3); draw(outline, true, 0); fill(outline, 0, 1); for (const i of plan.islands) { const p = curve(i, true, 4); draw(p, true, 0); fill(p, 0, 0); }
  for (const p of GRAVEL) { draw(p, true, 1); fill(p, 1, 1); } for (const v of plan.verges) { const p = curve(v, true, 3); draw(p, true, 1); fill(p, 1, 0); }
  for (const i of plan.islands) fill(curve(i, true, 4), 2, 1);
  // Where two outlines of gravel overlap there is no edge.
  for (let k = 0; k < w * h; k++) { const x = X0 + (k % w + 0.5) * fine, z = Z0 + (floor(k / w) + 0.5) * fine; if (x < -700.6 && z > 857.2 && z < 880) far[1][k] = REACH; if (on[2][k]) { on[1][k] = 0; far[1][k] = REACH; } }
  for (const [color, ...p] of plan.lines) draw(curve(p, false, 5), false, 2, color);
  const data = new Uint8Array(w * h * 4);
  for (let k = 0; k < w * h; k++) { for (const e of [0, 1]) data[k * 4 + e] = Math.round(127.5 + (on[e][k] ? 1 : -1) * far[e][k] / REACH * 127.5); data[k * 4 + 2] = Math.round(far[2][k] / NEAR * 255); data[k * 4 + 3] = tone[k] * 100; }
  return { data, width: w, height: h };
}

export const ASPHALT = 1, GRASS = 2, STONE = 3;
/** What lies at a point: asphalt, gravel (`STONE`) or grass; 0 outside the site. */
let rings: { outline: P2[]; islands: P2[][]; verges: P2[][] } | undefined;
export function trackAt(x: number, z: number): number {
  if (!onSite(x, z)) return 0; const { outline, islands, verges } = rings ??= { outline: curve(plan.outline, true, 3), islands: plan.islands.map(i => curve(i, true, 3)), verges: plan.verges.map(v => curve(v, true, 3)) };
  if (within(outline, x, z)) return islands.some(i => within(i, x, z)) ? GRASS : ASPHALT;
  return GRAVEL.some(g => within(g, x, z)) && !verges.some(v => within(v, x, z)) ? STONE : GRASS;
}

/** Prepares a tile: what the world has in the way goes. */
export function guardTrack(t: Tile, base: number, land: (x: number, z: number) => number) {
  if (!nearTrack(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE)) return;
  const row = TILE / 4;
  // The site is free; at the houses the world keeps its walls.
  for (let r = max(0, floor((BOX[1] - t.z0) * 2)); r < min(TILE * 2, (BOX[3] - t.z0) * 2); r++) for (let c = max(0, floor((BOX[0] - t.x0) * 2)); c < min(TILE * 2, (BOX[2] - t.x0) * 2); c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, what = trackAt(x, z), k = r * row + (c >> 3), bit = 1 << (c & 7); if (!what || x < -703.4 && z > 856.6) continue;
    t.solid[k] &= ~bit; if (what === ASPHALT) t.road[k] |= bit; else t.road[k] &= ~bit;
  }
  const block = (x: number, z: number) => { const c = floor((x - t.x0) * 2), q = floor((z - t.z0) * 2); if (c >= 0 && q >= 0 && c < TILE * 2 && q < TILE * 2) t.solid[q * row + (c >> 3)] |= 1 << (c & 7); };
  const wall = (ax: number, az: number, bx: number, bz: number) => { const m = Math.ceil(hypot(bx - ax, bz - az) / 0.25); for (let i = 0; i <= m; i++) block(ax + (bx - ax) * i / m, az + (bz - az) * i / m); };
  const { x0, x1, foot, edge, back } = RAMP; wall(...FENCE[0], ...FENCE[1]); wall(x0 - 0.3, foot + 1.2, x0 - 0.3, back); wall(x1 + 0.3, foot + 1.2, x1 + 0.3, edge); wall(x0, back + 0.2, x1 + 3, back + 0.2); wall(x1 + 0.3, edge, x1 + 3, edge); wall(x1 + 3, edge, x1 + 3, back);
  for (const [x, z, a] of SEATS) wall(x - 0.8 * Math.sin(a), z - 0.8 * Math.cos(a), x + 0.8 * Math.sin(a), z + 0.8 * Math.cos(a));
  for (const [x, z, a] of TABLES) for (const e of [-0.5, 0, 0.5]) wall(x + e * Math.cos(a) - 0.9 * Math.sin(a), z - e * Math.sin(a) - 0.9 * Math.cos(a), x + e * Math.cos(a) + 0.9 * Math.sin(a), z - e * Math.sin(a) + 0.9 * Math.cos(a));
  for (const p of [...PARASOLS, ...YOUNG, TUB]) block(...p);
  // Where the world knew only bare ground round the site there is grass.
  if (t.maskA && t.maskB) { const side = Math.sqrt(t.maskA.length / 4), scale = side / 264; for (let r = max(0, floor((BOX[1] - 6 - t.z0 + 4) * scale)); r < min(side, (BOX[3] + 1 - t.z0 + 4) * scale); r++) for (let c = max(0, floor((BOX[0] - 5 - t.x0 + 4) * scale)); c < min(side, (BOX[2] + 5 - t.x0 + 4) * scale); c++) { const k = (r * side + c) * 4, A = t.maskA, x = c / scale - 4 + t.x0, z = r / scale - 4 + t.z0; if (x > -705.5 && x < -701 && z > 857 && z < 883.5) A[k + 1] = 255 - A[k]; else A[k + 2] = max(A[k + 2], 255 - A[k] - A[k + 1] - t.maskB[k + 1]); } }
  // The two houses are low, with flat roofs; their red edge is drawn with the other things.
  const low = new Set<number>(); for (let i = 0; i < t.roofId.length; i++) { const x = t.roofPos[i * 3] / 20 + t.cx, z = t.roofPos[i * 3 + 2] / 20 + t.cz; if (x > -711 && x < -703 && z > 857 && z < 883.5) low.add(t.roofId[i]); }
  const lid = Math.round((EAVES - base) * 20); for (const i of low) { const b = t.buildings[i]; b[0] = 0xb9bcbd; b[1] = 0xd3d3ce; b[2] = 7; }
  for (const [pos, id] of [[t.wallPos, t.wallId], [t.roofPos, t.roofId]] as const) for (let i = 0; i < id.length; i++) if (low.has(id[i] & 0x7fff)) pos[i * 3 + 1] = min(pos[i * 3 + 1], lid);
  const n = 4, clear = (x: number, z: number) => [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([a, b]) => { const w = trackAt(x + a, z + b); return w === ASPHALT || w === STONE; }) || inIsland(x, z) || x < -711 && z > 834 && z < 886 && x > -717 || onSite(x, z) && (z > 845 || x < -703 && z > 842);
  const keep = [...t.treeKind.keys()].filter(i => !clear(t.trees[i * n] * 0.05 + t.cx, t.trees[i * n + 2] * 0.05 + t.cz)), more = [...TREES, ...YOUNG.map(([x, z], i) => [x, z, 3.6 + i % 3 * 0.35, 2])].filter(([x, z]) => floor(x / TILE) === t.i && floor(z / TILE) === t.j);
  t.trees = Int16Array.from([...keep.flatMap(i => [...t.trees.subarray(i * n, i * n + n)]), ...more.flatMap(([x, z, h]) => [(x - t.cx) * 20, ((trackFloor(x, z) ?? land(x, z)) - base) * 20, (z - t.cz) * 20, h * 100].map(Math.round))]); t.treeKind = Uint8Array.from([...keep.map(i => t.treeKind[i]), ...more.map(m => m[3])]);
}
/** Height above sea of the edge of the two flat roofs. */
export const EAVES = 418.05;
const inIsland = (x: number, z: number) => trackAt(x, z) === GRASS && within(rings!.outline, x, z);

/** The find called Pumptrack stands beside the track in town.bin; here it comes onto it, to the crest between the white lines. */
export function moveFind(finds: [name: string, text: string, x: number, y: number, z: number, ...rest: unknown[]][]) {
  const f = finds.find(([name]) => name === 'Pumptrack'); if (f) { [f[2], f[4]] = FIND; f[3] = spline(...FIND); }
}
const FIND: P2 = [-675.5, 835.6];
