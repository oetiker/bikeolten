/**
 * Arkadis on the corner of Aarauerstrasse and Von Roll-Strasse: brown boards between pale vertical joints, bands of three panes with blinds, an aluminium ledge over a dark
 * ground floor, covered parking below the wing. Outline and heights of swissBUILDINGS3D, windows measured in straightened photos; the north side is in none and follows the others.
 */
import type { Step } from './churches';
import { type Frame, Skin, type V3 } from './facade';
import { DRY, begin, front, sheet } from './new-house';
import { K, PARK, T, W, Y, level, wing } from './new-house-plan';
import { type Builder, type Hole, type P2, paint, rect } from './town-buildings';

const EAST = paint(0x67472f, Skin.Smooth), WEST = paint(0x554538, Skin.Smooth), JOINT = paint(0x93806f, Skin.Smooth), ALU = paint(0xb9bcbd, Skin.Smooth), FRAME = paint(0xcfd3d5, Skin.Smooth), BLIND = paint(0xc3c8cc, Skin.Smooth), SLIT = paint(0x8f969b, Skin.Smooth), VOID = paint(0x26282b, Skin.Paint + DRY, 0.7);
const DARK = paint(0x55575a, Skin.Stone), INNER = paint(0x807f7e, Skin.Paint + DRY), CEIL = paint(0x3d3d3f, Skin.Paint + DRY), GREEN = paint(0x7c7551, Skin.Sedum), POST = paint(0x9a9da0, Skin.Smooth), STRIPE = paint(0x3a3b3d, Skin.Paint), BOX = paint(0xe6e7e4, Skin.Smooth), SPOT = paint(0xf3ead2, Skin.Smooth), YELLOW = paint(0xd9ac2a, Skin.Paint + DRY);
const LIT = -2.45, DEEP = 0.22;

/** A band of panes: along, heights, number of panes and how many of them have the blind down (from the left). */
type Band = [s0: number, s1: number, v0: number, v1: number, n: number, shut: number];
/** Storeys from below: the lower ones are lower. */
const FLOORS: [number, number][] = [[402.7, 404.3], [405.9, 407.45], [409, 411.05], [412.95, 415], [416.5, 419.2]];
function band(b: Builder, f: Frame, [s0, s1, v0, v1, n, shut]: Band) {
  const w = (s1 - s0) / n; b.main.box(f, s0 - 0.04, s1 + 0.04, v0 - 0.06, v0, -DEEP, 0.05, ALU);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + 0.04, e = a + w - 0.08; for (const s of [a - 0.04, e]) b.main.box(f, s, s + 0.04, v0, v1, -DEEP, -0.04, FRAME, 'tb');
    if (i < shut) { b.main.quad(f, [a, v0, -0.1], [e, v0, -0.1], [e, v1, -0.1], [a, v1, -0.1], BLIND); for (let v = v0 + 0.09; v < v1; v += 0.1) b.fine.quad(f, [a, v, -0.095], [e, v, -0.095], [e, v + 0.025, -0.095], [a, v + 0.025, -0.095], SLIT); } else b.pane(f, rect(a, e, v0, v1), -DEEP + 0.03, { kind: LIT, room: [w + 0.5, 2.8, 6, 1.7] });
  }
}
/** A front of boards above the ledge: joints every 0.62 m, boards of 0.2 m told apart by thin lines near by. */
function boards(b: Builder, p: P2, q: P2, v0: number, v1: number, bands: Band[], skin = EAST) {
  const [f, l] = front(p, q); b.wall(f, rect(0, l, v0, v1), bands.map(([a, c, d, e]): Hole => ({ at: rect(a, c, d, e), deep: DEEP, back: VOID, edge: FRAME })), 0, skin, 999); for (const w of bands) band(b, f, w);
  const free = (s: number, cut: [number, number][]) => { let at = v0; for (const [a, e] of [...cut.sort((x, y) => x[0] - y[0]), [v1, v1]]) { if (a > at) b.fine.quad(f, [s - 0.014, at, 0.008], [s + 0.014, at, 0.008], [s + 0.014, a, 0.008], [s - 0.014, a, 0.008], JOINT); at = Math.max(at, e); } };
  for (let s = 0.31; s < l; s += 0.62) free(s, bands.filter(w => s > w[0] - 0.02 && s < w[1] + 0.02).map(w => [w[2] - 0.06, w[3]]));
  const line = { ...skin, ao: 0.62 }; for (let v = v0 + 0.3; v < v1 - 0.3; v += 0.3) { let at = 0; for (const w of [...bands.filter(w => v > w[2] - 0.1 && v < w[3] + 0.02).sort((x, y) => x[0] - y[0]), [l, l]]) { if (w[0] > at) b.fine.quad(f, [at, v, 0.005], [w[0], v, 0.005], [w[0], v + 0.014, 0.005], [at, v + 0.014, 0.005], line); at = w[1]; } }
  return f;
}
const cap = (b: Builder, ring: P2[], y: number, sides: number[]) => { sheet(b, ring, () => y - 0.25, GREEN); for (const i of sides) { const [f, l] = front(ring[i], ring[(i + 1) % ring.length]); b.main.box(f, -0.04, l + 0.04, y - 0.3, y, -0.25, 0.05, ALU); } };
const many = (columns: [number, number][], floors: number[], n = 3, shut: (c: number, f: number) => number = () => 0): Band[] => columns.flatMap(([a, e], c) => floors.map((k): Band => [a, e, ...FLOORS[k], n, shut(c, k)]));

const high: Step = b => {
  const [sw, nw, ne, se] = T, lower = Y.ledgeTop;
  boards(b, nw, sw, lower, Y.tall, [...many([[3.2, 8.7]], [0, 1, 2, 3]), ...many([[10.3, 15.8]], [0, 1, 2]), [0.05, 8.2, ...FLOORS[4], 4, 0]], WEST);
  boards(b, ne, nw, lower, Y.tall, [...many([[1.2, 5.7], [7, 11.5]], [0, 1, 2, 3]), ...many([[12.6, 16.6]], [0, 1, 2, 3, 4])], WEST);
  boards(b, sw, se, Y.link, Y.tall, [[9.6, 13.9, 413.9, 416, 3, 3], [2.5, 7.4, ...FLOORS[4], 3, 3]]); boards(b, se, ne, Y.wing, Y.tall, []); cap(b, [sw, se, ne, nw], Y.tall, [0, 1, 2, 3]);
  const top: P2[] = [[302.6, 207.8], [309.2, 208.6], [309.9, 203.1], [303.4, 202.2]]; for (let i = 0; i < 4; i++) { const [f, l] = front(top[i], top[(i + 1) % 4]); b.wall(f, rect(0, l, Y.tall - 0.3, 422.9), [], 0, ALU, 999); } cap(b, top, 422.95, [0, 1, 2, 3]);
};
const link: Step = b => {
  const [nw, sw, se, ne] = [K[1], K[0], K[3], K[2]]; boards(b, nw, sw, Y.ledgeTop, Y.link, many([[2.1, 6.25]], [0, 1, 2]), WEST); boards(b, se, ne, Y.ledgeTop, Y.link, many([[1.35, 5.5]], [0, 1, 2], 3, () => 3));
  cap(b, [nw, sw, se, ne], Y.link, [0, 2]);
};
const wings: Step = b => {
  const shut = (c: number, k: number) => c === 1 && k === 0 ? 2 : 3, f = boards(b, W[0], W[1], Y.ledgeTop, Y.wing, [...many([[3.0, 7.1], [8.4, 12.5], [13.9, 18]], [0, 1, 2, 3], 3, shut), ...many([[19.4, 23.5]], [2, 3], 3, () => 3)]);
  b.main.box(f, 20.75, 21.7, 406.7, 407.7, 0, 0.03, ALU); for (const s of [11.4, 12.7]) b.main.box(f, s, s + 1.05, Y.ledgeTop, 402.3, 0.05, 0.38, BOX);
  const e = boards(b, W[1], W[2], Y.ledgeTop, Y.wing, [[5.65, 8.35, 401.9, 404.3, 1, 0], [5.65, 8.35, 405, 407.4, 1, 0], [5.65, 8.35, 408.1, 411, 1, 0], [5.65, 8.35, 412.1, 415, 1, 0], [0.85, 1.8, 403.3, 407, 1, 0]]); b.main.box(e, 2.2, 4.8, 407.2, 407.75, 0, 0.03, ALU);
  boards(b, W[2], W[3], Y.ledgeTop, Y.wing, many([[1.5, 5.6], [7, 11.1], [12.5, 16.6]], [0, 1, 2, 3]), WEST); cap(b, [W[0], W[1], W[2], W[3]], Y.wing, [0, 1, 2]);
  const top: P2[] = [[312, 206], [324.8, 207.6], [325.5, 202.2], [312.8, 200.5]]; for (let i = 0; i < 4; i++) { const [g, l] = front(top[i], top[(i + 1) % 4]); b.wall(g, rect(0, l, Y.wing - 0.3, 418.9), [], 0, ALU, 999); } cap(b, top, 418.95, [0, 1, 2, 3]);
};
/** Dark ground floor with its ledge; open parking and passage at the back. */
const ground: Step = b => {
  const low = 395.5, y = Y.ledge, ledge = (p: P2, q: P2, out = 0.35) => { const [f, l] = front(p, q); b.main.box(f, -0.3, l + 0.3, y, Y.ledgeTop, -0.3, out, ALU); return f; };
  const plain = (p: P2, q: P2, glazed: [number, number, number, number][] = []) => { const [f, l] = front(p, q); b.wall(f, rect(0, l, low, y), glazed.map(([a, e, v0, v1]): Hole => ({ at: rect(a, e, v0, v1), deep: 0.25, edge: ALU, glass: { kind: LIT, bars: Math.max(1, Math.round((e - a) / 1.3)), room: [e - a + 1, 3, 8, 1.6] } })), 0, DARK, 999); return f; };
  ledge(T[1], K[0], 0.9); plain(T[1], T[0], [[7.6, 13.6, 398, 400.9]]); plain(K[1], K[0]); ledge(T[2], T[1]); plain(T[2], T[1], [[1.5, 6.5, 398, 400.8], [8, 14.5, 398, 400.8]]);
  ledge(W[2], W[3]); plain(W[2], W[3], [[2, 8, 399, 400.7], [10, 18, 399, 400.7]]); ledge(W[1], W[2], 0.12); plain(W[1], W[2]);
  // Passage below the link: ends at a glazed hall. Then the covered parking on its pillars.
  ledge(K[3], K[2], 0.3); ledge(W[0], W[1]); const [hall, h] = front([302.9, 217.9], [303.7, 211]); b.wall(hall, rect(0, h, low, y), [{ at: rect(0.4, h - 0.3, level(214) + 0.05, 400.95), deep: 0.1, edge: ALU, glass: { kind: LIT, bars: 5, room: [7, 3, 8, 1.6] } }], 0, DARK, 999);
  const a = wing(PARK.from, 0), c = wing(PARK.from, PARK.deep), d = wing(PARK.to, PARK.deep), e = wing(PARK.to, 0); for (const [p, q] of [[[303.7, 211], a], [a, c], [c, d], [d, e]] as [P2, P2][]) { const [g, l] = front(p, q); b.wall(g, rect(0, l, low, y), [], 0, INNER, 999); }
  sheet(b, [K[0], K[3], K[2], K[1]], () => y, CEIL, true); sheet(b, [a, c, d, e], () => y, CEIL, true);
  for (const s of PARK.pillars) { const [x, z] = wing(s, 0.55), g = level(z); b.lathe(x, z, [[0.16, g], [0.16, y]], 14, POST, 0, true); for (const v of [0, 0.75]) b.lathe(x, z, [[0.17, g + v], [0.17, g + v + 0.5]], 14, STRIPE, 0, true); }
  for (let s = 5; s < 18; s += 2.6) for (const t of [1.2, 3.6]) { const [x, z] = wing(s, t); b.lathe(x, z, [[0, y - 0.05], [0.09, y - 0.05], [0.09, y]], 10, SPOT, 0, false, b.fine); }
  const park = (s: number): V3[] => [[s - 0.05, 0.9], [s - 0.05, 5], [s + 0.05, 5], [s + 0.05, 0.9]].map(([u, v]): V3 => { const [x, z] = wing(u, v); return [x, level(z) + 0.05, z]; }); for (const s of [6.2, 8.5, 10.9, 13.3, 15.8]) b.main.face(park(s), [0, 1, 0], YELLOW);
  const [g, l] = front(e, W[1]); b.wall(g, rect(0, l, low, y), [{ at: rect(3.1, 5.9, 398.7, 400.9), deep: 0.2, edge: ALU, glass: { kind: LIT, bars: 3, room: [3.5, 3, 6, 1.6] } }], 0, DARK, 999); b.main.box(g, 1.3, 2.9, 399.3, 400.6, 0, 0.03, BOX);
};
export const arkadis: Step[] = [begin, high, link, wings, ground];
