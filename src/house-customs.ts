/**
 * Small old house at the Postkreuzung (Aarburgerstrasse), after a photo of the user from the north and street pictures of 2026; drawn by src/churches.ts with its tile.
 * Outline and heights from swissBUILDINGS3D, windows, shutters and the half-round gable measured in the photo (about 0.2 m). A plain coloured shield stands for the coat of arms.
 * Guessed: south and east front.
 */
import { Skin, type Frame, type V3 } from './facade';
import { type Builder, type Hole, type P2, paint, rect, side, span } from './town-buildings';
import type { Step } from './churches';

/** Pavement, metres above sea; heights below are given above sea and turned by `h`. */
const G = 393.5, h = (y: number) => y - G, LOW = -1.2;
/** Ground floor: north, west, south, east corner. */
const A: P2[] = [[139.1, 164.8], [130.9, 168.3], [135.9, 179.9], [144.1, 175]];
/** Edge of the lower roof, foot and head of its steep part, edge of the upper roof; the same corners. */
const EDGE: P2[] = [[139.3, 163.6], [129.9, 167.8], [135.6, 180.5], [145, 174.8]], FOOT: P2[] = [[138.9, 164.9], [131, 168.4], [135.4, 178], [143.2, 174.3]], HEAD: P2[] = [[138.6, 165.2], [131.2, 168.5], [135.5, 177.8], [142.9, 174.2]], EAVES: P2[] = [[138.8, 164.2], [130.4, 168.1], [135.2, 178.4], [143.6, 174.5]];
const RIDGE: [P2, P2] = [[136, 169.3], [137.9, 173.3]];
const cream = paint(0xece6da), stone = paint(0xc3b594, Skin.Stone), tiles = paint(0x7d4a36, Skin.Roof), roof = paint(0x6d5140, Skin.Roof), red = paint(0x9c3a33, Skin.Paint), flame = paint(0x9a2f3a, Skin.Shutter), white = paint(0xf2efe8, Skin.Paint), sash = paint(0xeeece6, Skin.Paint), door = paint(0x6e3d28, Skin.Door), pipe = paint(0x6b4038, Skin.Metal), grey = paint(0x5c6165, Skin.Metal);
const up = (p: P2, y: number): V3 => [p[0], y, p[1]];

/** Wooden shutter with waved red stripes, which rise towards the window; `turn` mirrors them. */
function shutter(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, turn: boolean) {
  b.main.box(f, s0, s1, v0, v1, d, d + 0.05, white); const n = Math.round((v1 - v0) / 0.27), step = (v1 - v0) / n, w = s1 - s0, at = (t: number, v: number): V3 => [turn ? s1 - w * t : s0 + w * t, Math.max(v0, Math.min(v1, v)), d + 0.056];
  // Two pieces per stripe: steep, then flatter.
  const wave: P2[] = [[0, 0], [0.45, 0.33], [1, 0.52]];
  for (let k = -2; k < n; k++) for (let i = 1; i < wave.length; i++) {
    const [t0, y0] = wave[i - 1], [t1, y1] = wave[i], v = v0 + k * step, q = [at(t0, v + y0), at(t1, v + y1), at(t1, v + y1 + step * 0.5), at(t0, v + y0 + step * 0.5)];
    if (q[2][1] - q[1][1] + q[3][1] - q[0][1] > 0.02) b.fine.quad(f, ...(turn ? [q[1], q[0], q[3], q[2]] : q) as [V3, V3, V3, V3], flame);
  }
}
/** Casement with four panes a side and, if wanted, its pair of shutters. */
function casement(b: Builder, f: Frame, s: number, half: number, v0: number, v1: number, d: number, wide: number) {
  const k = d + 0.05; b.pane(f, rect(s - half, s + half, v0, v1), d);
  for (const x of [s - half + 0.035, s, s + half - 0.035]) b.main.quad(f, [x - 0.04, v0, k], [x + 0.04, v0, k], [x + 0.04, v1, k], [x - 0.04, v1, k], sash); for (const y of [v0 + 0.04, v1 - 0.04]) b.main.quad(f, [s - half, y - 0.04, k], [s + half, y - 0.04, k], [s + half, y + 0.04, k], [s - half, y + 0.04, k], sash);
  for (let i = 1; i < 4; i++) { const y = v0 + (v1 - v0) * i / 4; b.fine.quad(f, [s - half, y - 0.015, k], [s + half, y - 0.015, k], [s + half, y + 0.015, k], [s - half, y + 0.015, k], sash); }
  if (wide) { shutter(b, f, s - half - wide - 0.04, s - half - 0.04, v0 - 0.05, v1 + 0.05, 0.02, false); shutter(b, f, s + half + 0.04, s + half + wide + 0.04, v0 - 0.05, v1 + 0.05, 0.02, true); }
}

const ground: Step = b => {
  const V0 = h(394.85), V1 = h(396.05), T = h(397.15), N = 0.47;
  // Middle of the windows; the west front also has its door.
  const rows: number[][] = [[1.75, 4.1, 6.6], [2.1, 8.6, 11.3], [2.2, 6.6], [2.6, 7.2]];
  A.forEach((a, i) => {
    const z = A[(i + 1) % 4], f = side(a, z, G), l = span(a, z), holes: Hole[] = rows[i].map(s => ({ at: rect(s - N, s + N, V0, V1), deep: 0.16, edge: { ...cream, ao: 0.85 } }));
    if (i === 1) holes.push({ at: rect(5.8, 6.85, h(393.75), h(396)), deep: 0.22, back: door, edge: cream });
    b.wall(f, rect(0, l, LOW, T), holes, 0, cream, 99); for (const s of rows[i]) { casement(b, f, s, N, V0, V1, -0.16, i === 1 && s === 8.6 ? 0 : 0.55); b.main.box(f, s - N - 0.04, s + N + 0.04, V0 - 0.1, V0, 0, 0.1, stone, 'lr'); }
    b.main.box(f, 0, l, LOW, h(393.85), 0, 0.05, stone, 'lrb');
    // Corner stones, long and short in turns.
    for (const [e, at] of [[1, 0], [-1, l]] as const) if (i < 2 && !(i === 0 && e === 1)) for (let k = 0; k < 8; k++) { const y = h(393.85) + k * 0.36, w = k % 2 ? 0.62 : 0.42; b.main.quad(f, [Math.min(at, at + e * w), y, 0.03], [Math.max(at, at + e * w), y, 0.03], [Math.max(at, at + e * w), y + 0.35, 0.03], [Math.min(at, at + e * w), y + 0.35, 0.03], stone); }
  });
  b.main.box(side(A[1], A[2], G), 5.5, 7.15, LOW, h(393.72), 0, 0.7, stone, 'b');
  const [x, z] = [A[1][0] - 0.12, A[1][1] - 0.05]; b.fine.pipe([[EAVES[1][0] + 0.1, 399.6, EAVES[1][1] + 0.1], [FOOT[1][0] - 0.1, 399, FOOT[1][1] - 0.05]], 0.05, pipe); b.fine.pipe([[EDGE[1][0] + 0.15, 396.8, EDGE[1][1] + 0.05], [x, 396.2, z], [x, 393.6, z]], 0.05, pipe);
};

/** Middle and shape of the gable in the steep roof of the north front: half width and height of its red edge. */
const M = 4.2, GABLE: P2[] = [[-1.35, 396.75], [-1.02, 397.25], [-0.88, 398], [-0.62, 398.6], [0, 398.95], [0.62, 398.6], [0.88, 398], [1.02, 397.25], [1.35, 396.75]];

const mansard: Step = b => {
  const m = b.main;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, e0 = EDGE[i], e1 = EDGE[j], f0 = FOOT[i], f1 = FOOT[j], h0 = HEAD[i], h1 = HEAD[j];
    const cut = i === 0 ? [[0, 0.27], [0.68, 1]] : [[0, 1]]; // the lowest part leaves room for the gable
    const mix = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (const [t0, t1] of cut) { const q = [up(mix(e0, e1, t0), 396.8), up(mix(e0, e1, t1), 396.8), up(mix(f0, f1, t1), 397.65), up(mix(f0, f1, t0), 397.65)]; b.face(q, tiles); b.face([up(mix(A[i], A[j], t0), 397), up(mix(A[i], A[j], t1), 397), up(mix(e0, e1, t1), 396.72), up(mix(e0, e1, t0), 396.72)], { ...red, ao: 0.6 }); const f = side(mix(e0, e1, t0), mix(e0, e1, t1), G); m.box(f, 0, span(mix(e0, e1, t0), mix(e0, e1, t1)), h(396.62), h(396.84), -0.05, 0.05, red); }
    b.face([up(f0, 397.65), up(f1, 397.65), up(h1, 399.75), up(h0, 399.75)], tiles);
    // Upper roof: red boards below its edge.
    const a = EAVES[i], z = EAVES[j]; b.face([up(h0, 399.45), up(h1, 399.45), up(z, 399.62), up(a, 399.62)], { ...red, ao: 0.65 }); m.box(side(a, z, G), 0, span(a, z), h(399.55), h(399.8), -0.05, 0.03, red);
  }
  const [n, w, s, e] = EAVES.map(p => up(p, 399.76)), [r0, r1] = RIDGE.map(p => up(p, 403.2)); b.face([n, w, r0], roof); b.face([w, s, r1, r0], roof); b.face([s, e, r1], roof); b.face([e, n, r0, r1], roof);
  for (const [p, q] of [[n, r0], [w, r0], [s, r1], [e, r1], [r0, r1]]) m.beam(p, q, 0.22, 0.08, [0, 1, 0], roof);
  // Two small windows in the northern slope.
  const f = side(EAVES[0], EAVES[1], G); for (const x of [2.7, 6]) { const y = h(401), d = -1.18; b.prism(f, [[x - 0.28, y - 0.32], [x + 0.28, y - 0.32], [x + 0.28, y + 0.32], [x - 0.28, y + 0.32]], d - 0.5, d + 0.42, grey, grey, false); b.pane(f, rect(x - 0.2, x + 0.2, y - 0.24, y + 0.24), d + 0.44); }
  b.prism(side([138.6, 172], [137.6, 172.4], G), rect(0, 0.7, h(401.5), h(404)), -0.7, 0, paint(0x7c5a4a, Skin.Stone), grey);
};

const front: Step = b => {
  const f = side(A[0], A[1], G), m = b.main, at = GABLE.map(([s, y]): P2 => [M + s, h(y)]), D = 0.35;
  // White wall under a round red roof that runs back into the steep tiles.
  b.plate(f, [...at].reverse(), D - 0.12, cream); m.quad(f, [M - 1.35, h(396.75), 0.01], [M + 1.35, h(396.75), 0.01], [M + 1.35, h(396.75), D - 0.12], [M - 1.35, h(396.75), D - 0.12], { ...cream, ao: 0.6 });
  for (let i = 1; i < at.length; i++) {
    const [p, q] = [at[i - 1], at[i]], out = ([s, v]: P2): P2 => { const x = s - M, y = v - h(397.2), l = Math.hypot(x, y) || 1; return [s + x / l * 0.24, v + Math.max(0, y) / l * 0.24]; }, a = out(p), z = out(q);
    m.quad(f, [a[0], a[1], D], [p[0], p[1], D], [q[0], q[1], D], [z[0], z[1], D], red); m.quad(f, [a[0], a[1], -0.7], [a[0], a[1], D], [z[0], z[1], D], [z[0], z[1], -0.7], tiles); m.quad(f, [p[0], p[1], D], [p[0], p[1], D - 0.12], [q[0], q[1], D - 0.12], [q[0], q[1], D], { ...red, ao: 0.7 });
  }
  // Plain shield.
  const k = D - 0.12, gold = paint(0xc9a24a, Skin.Paint), blue = paint(0x3f5a82, Skin.Paint), S: P2[] = [[-0.34, 398.05], [-0.34, 397.45], [-0.2, 397.15], [0, 397], [0.2, 397.15], [0.34, 397.45], [0.34, 398.05]]; const shape = (g: number): P2[] => S.map(([s, y]) => [M + s * g, h(397.55 + (y - 397.55) * g)]);
  b.prism(f, shape(1.12), k, k + 0.05, gold, gold, false, b.fine); b.prism(f, shape(0.92), k, k + 0.08, blue, blue, false, b.fine); b.fine.quad(f, [M - 0.31, h(397.5), k + 0.085], [M + 0.31, h(397.5), k + 0.085], [M + 0.31, h(397.72), k + 0.085], [M - 0.31, h(397.72), k + 0.085], gold);
  // Windows of the upper storey stand upright in the steep roof.
  const upper = (g: Frame, s: number, wide: number) => { const v0 = h(397.95), v1 = h(399.3), n = 0.42; m.box(g, s - n - 0.09, s + n + 0.09, v0 - 0.1, v1 + 0.12, -0.5, 0.06, sash, 'b'); b.pane(g, rect(s - n, s + n, v0, v1), 0.07); for (const x of [-n + 0.03, 0, n - 0.03]) b.main.box(g, s + x - 0.03, s + x + 0.03, v0, v1, 0.07, 0.1, sash, 'tb'); if (wide) { shutter(b, g, s - n - 0.6, s - n - 0.1, v0, v1, 0.07, false); shutter(b, g, s + n + 0.1, s + n + 0.6, v0, v1, 0.07, true); } };
  const north = side(FOOT[0], FOOT[1], G), west = side(FOOT[1], FOOT[2], G), south = side(FOOT[2], FOOT[3], G), east = side(FOOT[3], FOOT[0], G); upper(north, 1.65, 0.5); upper(north, 6.65, 0.5); upper(west, 6.2, 0); upper(south, 4.3, 0.5); upper(east, 5, 0);
};

export const customs: Step[] = [ground, mansard, front];
