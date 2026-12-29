/**
 * Pauluskirche of Olten (left bank, Schöngrund), after a photo of the user from the west; drawn by src/churches.ts.
 * Outline and heights from swissBUILDINGS3D, openings read in the photo set upright (camera with an error of 1.1 px, so about 0.15 m).
 * Seen in the photo: north-west side, south-west side towards the street, bell frame. Guessed: north-east and south-east side, everything
 * under the terrace further in than the first row of slabs, what stands on the terrace. No lettering.
 *
 * All numbers count from the west corner of the terrace: `a` along the street to the south-east, `b` along the drive to the north-east.
 */
import { Skin, type Frame } from './facade';
import { Builder, paint, side, type P2 } from './town-buildings';
import type { Step } from './churches';

const C: P2 = [-555.4, -202.4], U: P2 = [0.5016, 0.8651], V: P2 = [0.8651, -0.5016];
const at = (a: number, b: number): P2 => [C[0] + U[0] * a + V[0] * b, C[1] + U[1] * a + V[1] * b];
/** Ground at the street, metres above sea; heights below are given above sea and turned by `h`. */
const G = 408, h = (y: number) => y - G, LOW = h(406);
const concrete = paint(0xd3d2cd), shade = paint(0xcdccc7), cap = paint(0xb9bab7, Skin.Metal), black = paint(0x26282a, Skin.Paint), gravel = paint(0xa29d93, Skin.Stone), beige = paint(0xb9ad99, Skin.Smooth);
const bronze = paint(0x5f7468, Skin.Metal), steel = paint(0x8e9294, Skin.Metal), relief = paint(0x33322f, Skin.Stone), edge = paint(0x9a968c, Skin.Stone), leaf = paint(0x5f6a40, Skin.Rubble), leaf2 = paint(0x4c5a3a, Skin.Rubble), frame = paint(0xaab52c, Skin.Paint), sheet = paint(0xe6e4d6, Skin.Paint);

/** Everything square lies in one frame: s runs with `a`, depth against `b`. */
const F = side(at(0, 0), at(32.1, 0), G);
type Mesh = Builder['main'];
const box = (m: Mesh, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, p = concrete, open = '') => m.box(F, a0, a1, h(y0), h(y1), -b1, -b0, p, open);
const NW = (a: number, b0: number, b1: number) => side(at(a, b1), at(a, b0), G), SW = (b: number, a0: number, a1: number) => side(at(a0, b), at(a1, b), G);
const NE = (b: number, a0: number, a1: number) => side(at(a1, b), at(a0, b), G), SE = (a: number, b0: number, b1: number) => side(at(a, b0), at(a, b1), G);

const TOP = 412.1, SOFFIT = 410.5, DECK = 411.75;
const HALL = { a0: 4.15, a1: 19.75, b0: 16.15, b1: 39.35, top: 420 };

/** Milky panes in a dark grid (kind -3 in src/glass.ts): all lit from inside in the evening. */
const hall: Step = b => {
  const { a0, a1, b0, b1, top } = HALL, ROW = 1.2, head = 419.75;
  for (const [f, l, n, low] of [[NW(a0, b0, b1), b1 - b0, 9, 408], [SW(b0, a0, a1), a1 - a0, 6, 413.8], [NE(b1, a0, a1), a1 - a0, 6, 408], [SE(a1, b0, b1), b1 - b0, 9, 414.95]] as const) {
    const w = l / n, thin = n === 9 ? 0.12 : 0.085; // deep posts on the long sides only
    for (let i = 0; i < n; i++) for (let y = head; y > low + 0.3; y -= ROW) {
      const y0 = Math.max(low, y - ROW), q: P2[] = [[i * w, h(y0)], [(i + 1) * w, h(y0)], [(i + 1) * w, h(y)], [i * w, h(y)]];
      if (low === 408 && y < 412) continue;
      b.panes.add(f, q, 0, [(i + 0.5) * w, h((y0 + y) / 2), w / 2, (y - y0) / 2], [w, y - y0, 4, 1], i * 7.1 + y, -3, 22);
      b.fine.box(f, i * w, (i + 1) * w, h(y0) - 0.045, h(y0) + 0.045, 0, 0.09, black, 'lr');
    }
    for (let i = 0; i <= n; i++) b.main.box(f, i * w - thin, i * w + thin, h(low), h(head), 0, n === 9 ? 0.34 : 0.14, black, 'tb');
    b.main.box(f, -0.36, l + 0.36, h(head), h(top), -0.1, 0.36, black);
  }
  box(b.main, a0, a1, b0, b1, top - 0.1, top - 0.06, gravel, 'bflr');
  // Low part in front of the hall, under a dark edge.
  box(b.main, a0 + 0.1, a1 + 0.1, 11.35, b0, 414.3, 414.7, black, ''); box(b.main, a0 + 0.3, a1 - 0.1, 11.55, b0, 414.7, 414.74, gravel, 'bflr');
  box(b.main, 6.9, 17.1, 12, b0, DECK, 414.3, beige, 'tb'); box(b.main, a0, 6.9, b0 - 0.1, b0, DECK, 414.3, beige, 'tb');
  const front = SW(11.98, 7.4, 16.6); b.pane(front, [[0, h(412)], [9.2, h(412)], [9.2, h(414.1)], [0, h(414.1)]], 0.02, { room: [9.2, 2.6, 4, 1.2] }); for (let i = 0; i <= 6; i++) b.fine.box(front, i * 9.2 / 6 - 0.05, i * 9.2 / 6 + 0.05, h(DECK), h(414.3), 0, 0.09, black, 'tb');
};

/** Terrace with its deep parapet, open below: pillars along the drive, entrance towards the street. */
const terrace: Step = b => {
  const m = b.main, T = 0.28, bar = (f: Frame, l: number) => { m.box(f, 0, l, h(SOFFIT), h(TOP), -T, 0, concrete); m.box(f, -0.03, l + 0.03, h(TOP), h(TOP) + 0.05, -T - 0.03, 0.03, cap); };
  bar(SW(0, 0, 32.1), 32.1); bar(NW(0, 0, 33.35), 33.35); bar(SE(32.1, 0, 30.4), 30.4); bar(NE(33.35, 0, 4.1), 4.1); bar(NE(30.4, 21.2, 32.1), 10.9);
  for (const [a0, a1, b0, b1] of [[0, 32.1, 0, 16.15], [0, 4.15, 16.15, 33.35], [19.75, 32.1, 16.15, 30.4]]) { box(m, a0 + 0.1, a1 - 0.1, b0 + 0.1, b1, SOFFIT + 0.02, SOFFIT + 0.3, shade, 'tlrf'); box(m, a0 + 0.1, a1 - 0.1, b0 + 0.1, b1, DECK - 0.1, DECK, gravel, 'blrf'); }
  // Spouts of the terrace.
  for (const s of [1.8, 7.5, 12.7, 23]) b.fine.box(NW(0, 0, 33.35), 33.35 - s - 0.11, 33.35 - s + 0.11, h(411.05), h(TOP), 0, 0.12, concrete); for (const s of [5.4, 17.8, 22, 29]) b.fine.box(SW(0, 0, 32.1), s - 0.11, s + 0.11, h(411.05), h(TOP), 0, 0.12, concrete);
  for (const s of SLABS) for (const a of [0.55, 3.5]) box(m, a, a + 0.45, s - 0.17, s + 0.17, 406, SOFFIT, concrete, 'tb');
  // Glazed rooms under the hall behind the drive, dark frames; the bay for cars before them has plain walls.
  const glazed = (f: Frame, l: number, n: number, y0 = 408.35) => { b.panes.add(f, [[0, h(y0)], [l, h(y0)], [l, h(SOFFIT)], [0, h(SOFFIT)]], 0, [l / 2, h((y0 + SOFFIT) / 2), l / 2, (SOFFIT - y0) / 2], [l, 2.5, 7, 1.2], 3, 0, 22); for (let i = 0; i <= n; i++) b.main.box(f, i * l / n - 0.05, i * l / n + 0.05, h(y0) - 0.1, h(SOFFIT), 0, 0.1, black, 'tb'); b.main.box(f, 0, l, LOW, h(y0), 0, 0.06, shade, 'b'); };
  glazed(NW(4.15, 14, 39.35), 25.35, 10); m.box(NE(39.35, 4.15, 19.75), 0, 15.6, LOW, h(412), 0, 0.02, concrete, 'b'); m.box(SE(19.75, 30.4, 39.35), 0, 8.95, LOW, h(415), 0, 0.02, concrete, 'b'); m.box(NW(4.15, 14, 39.35), 0, 25.35, h(SOFFIT), h(412), -0.05, 0.02, concrete, '');
  m.box(NW(11, 3.6, 14), 0, 10.4, LOW, h(SOFFIT), -0.1, 0, shade, 'tb'); m.box(SW(14, 4.15, 11), 0, 6.85, LOW, h(SOFFIT), -0.1, 0, shade, 'tb'); m.box(NE(3.6, 7.2, 11), 0, 3.8, LOW, h(SOFFIT), -0.1, 0, shade, 'tb');
  // Side towards the street: glazed entrance, wall slab with its dark relief, stairs behind it, wall with a strip of windows.
  glazed(SW(3.6, 7.2, 19.2), 12, 9, 408.15); m.box(NW(7.2, 3.5, 3.6), -0.1, 0.1, LOW, h(SOFFIT), -0.1, 0.05, shade, 'tb');
  box(m, 8.2, 11.3, 0.9, 1.2, 406, SOFFIT, concrete, 'tb');
  b.prism(F, [[9.55, h(408.75)], [11, h(408.7)], [11.12, h(409)], [11.05, h(409.8)], [10.9, h(410)], [9.7, h(410.02)], [9.5, h(409.85)], [9.45, h(409)]], -0.9, -0.62, relief, relief, false); b.prism(F, [[9.95, h(409.1)], [10.65, h(409.1)], [10.65, h(409.6)], [9.95, h(409.6)]], -0.62, -0.55, { ...relief, ao: 0.6 }, relief, false);
  // Stairs up to the terrace: a white string on each side, rising to the north-west behind the wall slab.
  for (const d of [1.45, 2.75]) b.prism(F, [[13.6, h(408)], [13.6, h(408.5)], [8.9, h(411.1)], [8.0, h(411.1)], [8.0, h(410.75)], [12.9, h(408)]], -d - 0.12, -d, concrete);
  for (let i = 0; i < 13; i++) box(m, 13 - i * 0.36, 13.36 - i * 0.36, 1.57, 2.75, 407.8 + i * 0.2, 408.2 + i * 0.2, edge, '');
  m.box(SW(2, 19.2, 32.1), 0, 12.9, LOW, h(409.95), -0.2, 0, concrete, 'b'); m.box(NW(19.2, 0.3, 3.6), 0, 3.3, LOW, h(SOFFIT), -0.25, 0, concrete, 'tb'); m.box(SE(32.1, 0, 30.4), 0, 30.4, LOW, h(SOFFIT), -0.3, -0.05, concrete, 'tb'); m.box(NE(30.4, 19.75, 32.1), 0, 12.35, LOW, h(SOFFIT), -0.3, -0.05, concrete, 'tb');
  const strip = SW(2.05, 19.2, 32.1); b.panes.add(strip, [[0, h(409.95)], [12.9, h(409.95)], [12.9, h(410.4)], [0, h(410.4)]], 0, [6.45, h(410.2), 6.45, 0.22], [12.9, 2.6, 5, 2.2], 3, 0, 22); m.box(strip, 0, 12.9, h(410.4), h(SOFFIT), 0, 0.05, black, 'lr'); for (let i = 0; i <= 8; i++) b.fine.box(strip, i * 12.9 / 8 - 0.04, i * 12.9 / 8 + 0.04, h(409.95), h(410.4), 0, 0.06, black, 'tb');
};
/** Middle of the pillars along the drive, two rows; the same numbers stand in dev/solids.py. */
const SLABS = [1.6, 6.35, 11.1, 15.85, 20.6, 25.35, 30.1];

/** The flat block on the terrace: closed fascia, band of windows, open corner towards the street. */
const block: Step = b => {
  const m = b.main, a0 = 22.6, a1 = 31.1, b0 = 2.4, b1 = 28, fascia = 413.85, top = 414.7;
  box(m, a0, a1, b0, b1, fascia, top - 0.08, concrete); box(m, a0 - 0.04, a1 + 0.04, b0 - 0.04, b1 + 0.04, top - 0.08, top, cap); box(m, a0 + 0.3, a1 - 0.3, b0 + 0.3, b1 - 0.3, top, top + 0.03, gravel, 'bflr');
  for (const [f, l] of [[NW(a0 + 0.4, b0 + 3.4, b1), b1 - b0 - 3.4], [SW(b0 + 3.4, a0 + 0.4, a1 - 0.4), a1 - a0 - 0.8], [NE(b1 - 0.1, a0 + 0.4, a1 - 0.4), a1 - a0 - 0.8], [SE(a1 - 0.4, b0 + 3.4, b1), b1 - b0 - 3.4]] as const) {
    m.box(f, 0, l, h(DECK), h(412.75), -0.2, 0, concrete, 'b'); const n = Math.round(l / 1.7); for (let i = 0; i < n; i++) b.pane(f, [[i * l / n, h(412.75)], [(i + 1) * l / n, h(412.75)], [(i + 1) * l / n, h(fascia)], [i * l / n, h(fascia)]], -0.08);
    for (let i = 0; i <= n; i++) b.fine.box(f, i * l / n - 0.05, i * l / n + 0.05, h(412.75), h(fascia), -0.08, 0.02, black, 'tb');
  }
  for (const a of [a0 + 0.2, a1 - 0.2]) box(m, a - 0.2, a + 0.2, b0 + 0.05, b0 + 0.45, DECK, fascia, concrete, 'tb');
};

const bells: Step = b => {
  const m = b.main, A = [[6.1, 6.7], [17.45, 18.1]], B = [[1.3, 2.35], [7.85, 8.9]], top = 424.45;
  // Four posts from the ground, with the joints of the formwork.
  for (const [a0, a1] of A) for (const [b0, b1] of B) { box(m, a0, a1, b0, b1, 406, top, concrete, 'b'); box(b.fine, a0 - 0.03, a1 + 0.03, b0 - 0.03, b1 + 0.03, top, top + 0.05, cap); for (const y of [414.1, 417.4, 420.75]) box(b.fine, a0 - 0.004, a1 + 0.004, b0 - 0.004, b1 + 0.004, y, y + 0.035, { ...shade, ao: 0.55 }, 'tb'); }
  // Short sides: a beam above, an opening, a deeper beam below, flush with the posts. Long sides: one deep beam, set back behind them.
  for (const [a0, a1] of A) { box(m, a0, a1, 2.35, 7.85, 423.7, top, concrete, ''); box(b.fine, a0 - 0.03, a1 + 0.03, 2.35, 7.85, top, top + 0.05, cap); box(m, a0, a1, 2.35, 7.85, 420.8, 422.3); }
  for (const b0 of [2.35, 7.55]) { box(m, 6.7, 17.45, b0, b0 + 0.3, 421.85, 423.7); box(b.fine, 6.7, 17.45, b0 - 0.03, b0 + 0.33, 423.7, 423.75, cap); }
  // Slab with ribs below; the ribs go up at its edges, past the beams, and carry the bells.
  box(m, 6.7, 17.45, 2.35, 7.85, 420.95, 421.15, concrete); const ribs = [9.25, 12.1, 14.95];
  for (const a of ribs) { box(m, a - 0.12, a + 0.12, 2.2, 8, 420.5, 420.95); for (const b0 of [2.2, 7.86]) box(m, a - 0.12, a + 0.12, b0, b0 + 0.14, 420.95, 424.2, concrete, 'b'); box(m, a - 0.12, a + 0.12, 2.34, 7.86, 423.75, 424.2); }
  // Four bells above the slab, between the ribs, the largest second from the drive; each hangs from a timber with its iron straps.
  for (const [a, r] of [[7.95, 0.55], [10.65, 0.66], [13.5, 0.5], [16.2, 0.42]]) {
    const [x, z] = at(a, 3.3), y = 421.5, k = r / 0.72;
    b.lathe(x, z, [[r, y], [r * 0.97, y + 0.08 * k], [r * 0.78, y + 0.35 * k], [r * 0.62, y + 0.75 * k], [r * 0.55, y + 1.02 * k], [r * 0.4, y + 1.14 * k], [0, y + 1.2 * k]], 18, bronze, 0, true); b.lathe(x, z, [[0, y + 0.1], [r * 0.93, y + 0.03]], 18, { ...relief, ao: 0.6 }, 0, false);
    b.lathe(x, z, [[0, y - 0.12], [0.09, y - 0.04], [0, y + 0.08]], 8, steel, 0, true, b.fine); const t = 421.5 + 1.2 * k; box(m, a - 0.13, a + 0.13, 2.65, 7.55, t + 0.08, t + 0.34, steel); box(b.fine, a - 0.05, a + 0.05, 3.15, 3.45, t - 0.05, t + 0.1, steel);
  }
  // Ladder with hoops on the post at the street, on its side towards the drive.
  const l = NW(17.45, 1.3, 2.35), s = 0.55; for (const e of [-0.2, 0.2]) b.fine.box(l, s + e - 0.025, s + e + 0.025, h(DECK), h(422.2), 0.14, 0.19, steel); for (let y = 412.1; y < 422; y += 0.3) b.fine.box(l, s - 0.2, s + 0.2, h(y), h(y) + 0.03, 0.15, 0.18, steel);
  for (let y = 414.2; y < 422; y += 0.9) for (const [p, q] of [[[-0.2, 0.16], [-0.36, 0.5]], [[-0.36, 0.5], [-0.16, 0.82]], [[-0.16, 0.82], [0.16, 0.82]], [[0.16, 0.82], [0.36, 0.5]], [[0.36, 0.5], [0.2, 0.16]]]) b.fine.beam(l.at(s + p[0], h(y), p[1]), l.at(s + q[0], h(y), q[1]), 0.03, 0.04, [0, 1, 0], steel);
};

/** Troughs with their plants, notice board without lettering, shrubs on the terrace. */
const court: Step = b => {
  const wall = (a0: number, a1: number, b0: number, b1: number) => { const y = Math.max(...[[a0, b0], [a1, b0], [a0, b1], [a1, b1]].map(([p, q]) => b.ground(...at(p, q)))) + 0.42, d = 0.16;
    for (const [p, q, r, s] of [[a0, a1, b0, b0 + d], [a0, a1, b1 - d, b1], [a0, a0 + d, b0 + d, b1 - d], [a1 - d, a1, b0 + d, b1 - d]]) box(b.main, p, q, r, s, 406, y, edge, 'b'); box(b.main, a0 + d, a1 - d, b0 + d, b1 - d, y - 0.12, y - 0.06, paint(0x5a5040, Skin.Stone), 'bflr'); return y; };
  const bush = (a: number, q: number, y: number, r: number, tall = r, p = leaf) => { const [x, z] = at(a, q); b.lathe(x, z, [[r * 0.55, y - 0.15], [r * 0.98, y + tall * 0.25], [r * 0.9, y + tall * 0.6], [r * 0.5, y + tall * 0.9], [0, y + tall]], 9, p, a, true); };
  for (const [a0, a1, b0, b1, n] of TROUGHS) { const y = wall(a0, a1, b0, b1); for (let i = 0; i < n; i++) bush(a0 + (i + 0.5) * (a1 - a0) / n + 0.12 * Math.sin(i * 5.1), (b0 + b1) / 2, y - 0.1, 0.36 + 0.12 * Math.sin(i * 3.7), 0.55 + 0.2 * Math.sin(i * 2.3), i % 3 ? leaf : leaf2); }
  for (const [a, q, r] of [[2.6, 8, 0.8], [3.4, 9.4, 0.6], [9, 1.2, 0.7], [10.6, 1.3, 0.55], [13.4, 1.2, 0.9], [15, 1.3, 0.6], [20.4, 1.5, 0.8], [24.5, 1.2, 0.6], [26, 1.3, 0.75], [28.2, 1.2, 0.6], [20.9, 6, 0.7], [20.8, 11, 0.9]]) bush(a, q, DECK, r, r * 1.05, r > 0.75 ? leaf2 : leaf);
  const f = SW(BOARD[1], BOARD[0], BOARD[0] + 1), y = b.ground(...at(BOARD[0] + 0.9, BOARD[1])) - G; for (const s of [0.05, 1.75]) b.main.box(f, s - 0.05, s + 0.05, y - 0.3, y + 2.05, -0.06, 0.06, steel); b.main.box(f, 0, 1.8, y + 0.75, y + 2.05, -0.07, 0.05, frame); b.main.box(f, 0.09, 1.71, y + 0.84, y + 1.96, 0.05, 0.06, paint(0xc9cc58, Skin.Paint), 'b');
  for (const [s, v, w, t] of [[0.25, 1.35, 0.3, 0.42], [0.65, 1.3, 0.3, 0.42], [1.05, 1.5, 0.45, 0.32], [1.1, 1, 0.3, 0.4], [0.3, 0.92, 0.55, 0.3]]) b.fine.box(f, s, s + w, y + v, y + v + t, 0.06, 0.065, sheet);
};
/** Troughs: a0, a1, b0, b1, number of plants. */
const TROUGHS = [[-1.4, 4.4, -2.5, -0.9, 9], [6, 14.6, -1.5, -0.6, 10]] as const, BOARD = [1.7, -2.75] as const;

export const paulus: Step[] = [hall, terrace, court];
export const paulusBlock: Step[] = [block];
export const paulusBells: Step[] = [bells];
