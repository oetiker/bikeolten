/**
 * Friedenskirche of Olten (right bank) and the parish house beside it, after a drone photo of the user from the north; drawn by src/churches.ts.
 * Outline and heights from swissBUILDINGS3D, openings read in the photo set upright (about 0.1 m; camera with a median error of 1.5 px).
 * Seen in the photo: north-west and north-east side, two sides of the tower, two sides of the parish house. Guessed: the south-west side (seven windows
 * known from another photo), the south-east end, the back of the parish house, the doors in the porch. No lettering, by decision.
 */
import { Skin, flat, type Frame, type Paint, type V3 } from './facade';
import { Builder, arch, paint, rect, side, span, top, within, type Hole, type P2 } from './town-buildings';
import { CLEAN, band, lift, numerals, type Step } from './churches';

/** Forecourt, metres above sea; heights below are given above sea and turned by `h`. The walls reach far down: the east corner stands over the edge of the first area. */
const G = 414.4, h = (y: number) => y - G, LOW = h(405), BAND = h(418.6);
const plaster = paint(0xdde2da), reveal = paint(0xc9cec8), stone = paint(0xb0b4b3, Skin.Stone), sill = paint(0xc0c3c0, Skin.Smooth), frieze = paint(0xa3a49e, Skin.Smooth), copper = paint(0xa7b08c, Skin.Metal), tiles = paint(0x4f4540, Skin.Roof);
const metal = paint(0x565b5b, Skin.Metal), dark = paint(0x23262a, Skin.Paint, 0.7), door = paint(0x4a3a2e, Skin.Door), gold = paint(0xe3ad35, Skin.Smooth), white = paint(0xf1f1ec, Skin.Paint);

// Corners of the hall and of the tower's shaft: north, east, south, west.
const N: P2 = [763.9, 348.0], E: P2 = [791.8, 378.3], S: P2 = [777.1, 391.8], W: P2 = [749.1, 361.6];
const T: P2[] = [[752.35, 361.85], [756.45, 366.3], [751.95, 370.5], [747.85, 366.05]], MID: P2 = [752.15, 366.18];

const pane = (deep: number, bars = 2, rows = 1): Partial<Hole> => ({ deep, edge: reveal, glass: { bars, rows } });
/** Panes of the hall: all lit together, unlike flats (src/glass.ts takes the light from the number of the pane). */
const LIT = 3.0;
function hall(b: Builder, f: Frame, at: P2[], d: number) {
  const s = at.map(p => p[0]), v = at.map(p => p[1]), s0 = Math.min(...s), s1 = Math.max(...s), v0 = Math.min(...v), v1 = Math.max(...v), hx = (s1 - s0) / 2, hy = (v1 - v0) / 2;
  b.panes.add(f, at, d, [(s0 + s1) / 2, (v0 + v1) / 2, hx, hy], [2 * hx + 6, 2 * hy + 1.5, 9, hy + 4], LIT, 0, 22);
}

const tower: Step = (b, _m, clocks) => {
  const c = 3.02, y = h(457.6), slats: number[] = []; for (let v = 449.65; v < 456.1; v += 0.36) if (Math.abs(v - 452.75) > 0.33) slats.push(h(v));
  T.forEach((p, i) => {
    const q = T[(i + 3) % 4], f = side(p, q, G), l = span(p, q);
    b.wall(f, rect(0, l, LOW, y), [{ at: rect(c - 1.05, c + 1.05, h(449.5), h(456.25)), deep: 0.45, back: dark, edge: reveal }, { at: rect(c - 0.42, c + 0.42, h(432.45), h(447.05)), deep: 0.5, back: dark, edge: reveal }], 0, plaster, CLEAN);
    // Louvres in two lanes with a post between them, and the ledges below.
    b.main.box(f, c - 0.13, c + 0.13, h(449.5), h(456.6), -0.45, 0.06, plaster, 'b'); b.main.box(f, c - 1.05, c + 1.05, h(452.45), h(453.05), -0.45, -0.12, plaster);
    for (const v of slats) b.fine.quad(f, [c - 1.05, v, -0.1], [c + 1.05, v, -0.1], [c + 1.05, v + 0.2, -0.4], [c - 1.05, v + 0.2, -0.4], frieze);
    b.main.box(f, c - 1.7, c + 1.7, h(449.15), h(449.45), 0, 0.28, plaster); b.main.box(f, c - 1.45, c + 1.45, h(448.6), h(448.85), 0, 0.14, plaster);
    b.main.box(f, c - 1.1, c + 1.1, h(432.15), h(432.45), 0, 0.32, plaster); for (const e of [-0.8, 0.8]) b.fine.box(f, c + e - 0.12, c + e + 0.12, h(431.8), h(432.15), 0, 0.2, plaster);
    for (const e of [-1, 1]) {
      b.fine.box(f, c + e * 0.5 - 0.07, c + e * 0.5 + 0.07, h(432.45), h(447.4), 0, 0.07, plaster, 'b'); b.fine.box(f, c + e * 1.13 - 0.07, c + e * 1.13 + 0.07, h(449.45), h(456.5), 0, 0.07, plaster, 'b');
      b.fine.box(f, e < 0 ? 0 : c + 1.13, e < 0 ? c - 1.13 : l, h(456.42), h(456.54), 0, 0.07, plaster);
      for (const v of [456.85, 457.2]) b.fine.box(f, e < 0 ? -0.1 : l - 0.55, e < 0 ? 0.55 : l + 0.1, h(v), h(v) + 0.16, 0, 0.1, plaster);
    }
    for (const v0 of [432.7, 438.4, 444.2]) for (let k = 0; k < 8; k++) b.fine.box(f, c - 0.42, c + 0.1, h(v0) + k * 0.32, h(v0) + k * 0.32 + 0.1, -0.5, -0.3, frieze, 'lr');
    b.main.box(f, -0.2, l + 0.2, y, h(457.8), 0, 0.2, plaster); b.main.box(f, -0.34, l + 0.34, h(457.8), h(458.02), 0, 0.34, plaster);
    // Dial without a disc: golden strokes and hands before the louvres, two thin dark rings.
    const v = h(452.8); band(b, f, c, v, 2.57, 2.61, 0.1, metal, 48); band(b, f, c, v, 1.72, 1.76, 0.1, metal, 48); numerals(b, f, c, v, 1.8, 2.52, 0.14, gold, 0.085);
    clocks.push({ f, s: c, v, d: 0.22, hour: 1.65, minute: 2.4, gold: true });
  });
  /** The square of the shaft made larger or smaller: `r` metres from the middle to a side. */
  const square = (r: number) => T.map((p): P2 => [MID[0] + (p[0] - MID[0]) * r / 3.02, MID[1] + (p[1] - MID[1]) * r / 3.02]);
  up(b, square(3.36).map(p => lift(p, 458.02)), copper);
  // Crown: open ring of slim arches, above them a band with a toothed edge set back between the posts.
  const R = 2.45, ring = square(R);
  const base = h(458.02), spring = h(460.5), head = h(463.0), L = 2 * R, posts = [[0, 0.62], [1.62, 1.98], [2.92, 3.28], [L - 0.62, L]], gaps = [[0.62, 1.62], [1.98, 2.92], [3.28, L - 0.62]];
  ring.forEach((p, i) => {
    const f = side(p, ring[(i + 3) % 4], G);
    const inner = side([f.at(L, 0, -0.55)[0], f.at(L, 0, -0.55)[2]], [f.at(0, 0, -0.55)[0], f.at(0, 0, -0.55)[2]], G);
    const wall = (s0: number, s1: number, flip: boolean): P2[] => { const m = (s0 + s1) / 2, r = 0.34, at: P2[] = [[s0, spring - 0.6], [m - r, spring - 0.6], ...Array.from({ length: 9 }, (_, k): P2 => [m - r * Math.cos(k / 8 * Math.PI), spring - 0.34 + r * Math.sin(k / 8 * Math.PI)]), [m + r, spring - 0.6], [s1, spring - 0.6], [s1, head], [s0, head]]; return flip ? at.map(([s, v]): P2 => [L - s, v]).reverse() : at; };
    for (const [s0, s1] of gaps) {
      const m = (s0 + s1) / 2; b.plate(f, wall(s0, s1, false), -0.22, plaster); b.plate(inner, wall(s0, s1, true), 0, reveal);
      // The arch goes down to the cornice between slim jambs.
      for (const [a, c1] of [[s0, m - 0.34], [m + 0.34, s1]]) { b.main.box(f, a, c1, base, spring - 0.6, -0.55, -0.22, plaster, 'tb'); b.main.quad(inner, [L - c1, base, 0], [L - a, base, 0], [L - a, spring - 0.6, 0], [L - c1, spring - 0.6, 0], reveal); }
      const cut = Array.from({ length: 9 }, (_, k): P2 => [m - 0.34 * Math.cos(k / 8 * Math.PI), spring - 0.34 + 0.34 * Math.sin(k / 8 * Math.PI)]);
      cut.slice(1).forEach((e, k) => { const a = cut[k]; b.main.quad(f, [a[0], a[1], -0.22], [a[0], a[1], -0.55], [e[0], e[1], -0.55], [e[0], e[1], -0.22], { ...plaster, ao: 0.6 }); });
      b.main.quad(f, [s0, head, -0.22], [s1, head, -0.22], [s1, head, -0.55], [s0, head, -0.55], sill);
      for (let k = 0; k < 3; k++) b.fine.box(f, s0 + 0.1 + k * 0.31, s0 + 0.29 + k * 0.31, head, head + 0.16, -0.5, -0.22, plaster, 'b');
      for (const v of [461.1, 461.8]) b.fine.box(f, s0, s1, h(v), h(v) + 0.08, -0.22, -0.14, plaster);
    }
    for (const [s0, s1] of posts) { b.main.box(f, s0, s1, base, h(463.55), -0.55, 0, plaster, 'b'); b.main.quad(inner, [L - s1, base, 0], [L - s0, base, 0], [L - s0, h(463.55), 0], [L - s1, h(463.55), 0], reveal); }
  });
  // Ceiling above the open ring with a low cone, then ball and cross.
  up(b, square(1.92).map(p => lift(p, 462.7)), copper); const low = square(1.92).map(p => lift(p, 460.9)); b.face(flat(low)[1] > 0 ? low.reverse() : low, { ...reveal, ao: 0.6 });
  b.lathe(MID[0], MID[1], [[1.1, 462.7], [0.22, 464], [0.16, 464.85]], 12, copper, 0, true); b.lathe(MID[0], MID[1], Array.from({ length: 11 }, (_, i): P2 => [0.7 * Math.sin(i / 10 * Math.PI), 465.45 - 0.7 * Math.cos(i / 10 * Math.PI)]), 18, metal, 0, true);
  b.lathe(MID[0], MID[1], [[0.07, 466.1], [0.05, 469.5], [0, 469.55]], 6, metal);
  for (const [x, z] of [[0.74, 0.67], [-0.67, 0.74]]) b.main.beam([MID[0] - x, 468, MID[1] - z], [MID[0] + x, 468, MID[1] + z], 0.08, 0.1, [0, 1, 0], metal);
};

const PORCH = { s0: 4.4, s1: 14.85, deep: 2.6, floor: h(415.1), top: h(427.15), arches: [[4.4, 7.3], [8.1, 11.1], [11.9, 14.85]], piers: [[7.3, 8.1], [11.1, 11.9]], cap: h(425.5) };

const porch: Step = b => {
  const f = side(N, W, G), L = span(N, W), P = PORCH, Y = h(428), D = -P.deep, bow = ([a, c]: number[]) => { const r = (c - a) / 2; return Array.from({ length: 13 }, (_, k): P2 => [(a + c) / 2 - r * Math.cos(k / 12 * Math.PI), P.top - r + r * Math.sin(k / 12 * Math.PI)]); };
  // Front with three arches on two square piers.
  const line: P2[] = [[0, BAND], [P.s0, BAND]]; P.arches.forEach((a, i) => { line.push(...bow(a)); if (P.piers[i]) line.push([P.piers[i][0], P.cap], [P.piers[i][1], P.cap]); }); line.push([P.s1, BAND], [L, BAND], [L, Y], [0, Y]);
  b.wall(f, line, [], 0, plaster, CLEAN);
  for (const [a, c] of [[0, P.s0], [P.s1, L]]) {
    b.wall(f, rect(a, c, LOW, BAND), [], 0.08, stone, CLEAN); b.main.box(f, a - (a ? 0 : 0.14), c, BAND - 0.12, BAND + 0.1, 0, 0.16, sill);
    b.main.box(f, a, c, LOW, h(415.3), 0.08, 0.2, stone, 'b'); const [m, n] = a ? [a, a + 1.5] : [c - 1.6, c]; for (let v = 415.7; v < 418.3; v += 0.48) b.fine.box(f, m, n, h(v), h(v) + 0.4, 0.08, 0.13, stone);
  }
  for (const a of P.arches) { const q = bow(a); q.slice(1).forEach((e, k) => { const p = q[k]; b.main.quad(f, [p[0], p[1], 0], [p[0], p[1], D], [e[0], e[1], D], [e[0], e[1], 0], { ...plaster, ao: 0.62 }); }); }
  const back: P2[] = [[P.s0, BAND], [P.s1, BAND], ...[...P.arches].reverse().flatMap((a, i) => [...bow(a).reverse(), ...(P.piers[1 - i] ? [[P.piers[1 - i][1], P.cap], [P.piers[1 - i][0], P.cap]] as P2[] : [])])];
  b.plate(f, back, D, { ...plaster, ao: 0.8 });
  for (const [a, c] of P.piers) {
    b.main.quad(f, [a, P.cap, D], [c, P.cap, D], [c, P.cap, 0], [a, P.cap, 0], { ...plaster, ao: 0.6 }); for (const [s, e] of [[a, -1], [c, 1]]) { const q: V3[] = [[s, P.cap, D], [s, P.cap, 0], [s, P.top - 1.45, 0], [s, P.top - 1.45, D]]; b.main.quad(f, ...(e < 0 ? q : [q[1], q[0], q[3], q[2]]) as [V3, V3, V3, V3], { ...plaster, ao: 0.7 }); }
    b.main.box(f, a, c, P.floor, P.cap, -1, 0, stone, 'tb'); b.main.box(f, a - 0.1, c + 0.1, P.cap - 0.55, P.cap - 0.35, -1.1, 0.1, sill); b.main.box(f, a - 0.14, c + 0.14, P.cap - 0.2, P.cap, -1.14, 0.14, sill); b.main.box(f, a - 0.1, c + 0.1, P.floor, P.floor + 0.4, -1.1, 0.1, stone, 'b');
  }
  // Side walls of the porch with small windows, base and doors at the back.
  const at = (s: number, d: number): P2 => { const q = f.at(s, 0, d); return [q[0], q[2]]; }, jambL = side(at(P.s0, 0), at(P.s0, D), G), jambR = side(at(P.s1, D), at(P.s1, 0), G);
  for (const [j, m] of [[jambL, 0.9], [jambR, P.deep - 0.9]] as const) {
    b.wall(j, rect(0, P.deep, BAND, P.top - 1.45), [420.0, 423.2].map((v): Hole => ({ at: rect(m - 0.22, m + 0.22, h(v), h(v) + 1), ...pane(0.2, 1) as { deep: number } })), 0, { ...plaster, ao: 0.85 }, CLEAN);
    b.wall(j, rect(0, P.deep, P.floor, BAND), [], 0.06, { ...stone, ao: 0.85 }, CLEAN);
  }
  const doors = P.arches.map(([a, c]) => (a + c) / 2);
  b.wall(f, rect(P.s0, P.s1, P.floor, BAND), doors.map((s): Hole => ({ at: rect(s - 0.85, s + 0.85, P.floor + 0.02, h(417.9)), deep: 0.35, back: door, edge: stone })), D + 0.06, { ...stone, ao: 0.85 }, CLEAN);
  b.main.box(f, P.s0, P.s1, BAND - 0.12, BAND + 0.1, D, D + 0.16, sill, 'lr');
  for (const s of doors) { b.fine.box(f, s - 0.02, s + 0.02, P.floor, h(417.9), D - 0.29, D - 0.26, dark, 'tb'); for (const e of [-1.12, 1.12]) b.fine.box(f, s + e - 0.16, s + e + 0.16, P.floor, BAND - 0.12, D + 0.06, D + 0.2, stone, 'tb'); }
  b.main.quad(f, [P.s0, P.floor, 0.35], [P.s1, P.floor, 0.35], [P.s1, P.floor, D], [P.s0, P.floor, D], stone);
  for (let i = 0; i < 3; i++) b.main.box(f, P.s0 - 0.1 - i * 0.3, P.s1 + 0.1 + i * 0.3, h(413.9), P.floor - i * 0.235, 0, 0.45 + i * 0.4, stone, 'b');
};

const nave: Step = (b, model) => {
  const east = side(E, N, G), west = side(W, S, G), L = span(E, N), Y = h(428), mid = L / 2;
  const tall = [-3, -2, -1, 0, 1, 2, 3].map(k => mid + k * 2.53), pairs = (s: number): Hole[] => [420.0, 423.1].flatMap(v => [-0.62, 0.62].map((e): Hole => ({ at: rect(s + e - 0.38, s + e + 0.38, h(v), h(v) + 1.45), ...pane(0.3, 1) as { deep: number } })));
  for (const [f, low] of [[east, true], [west, false]] as const) {
    const ends = low ? [5.05, L - 5.3] : [L - 5.3];
    const windows = tall.map(s => arch(s, 0.78, h(419.05), h(427.4), 10));
    b.wall(f, rect(0, L, BAND, Y), [...windows.map((at): Hole => ({ at, deep: 0.6, edge: reveal })), ...ends.flatMap(pairs)], 0, plaster, CLEAN);
    windows.forEach((at, i) => {
      const s = tall[i]; hall(b, f, at, -0.6); for (const e of [-0.26, 0.26]) b.fine.box(f, s + e - 0.03, s + e + 0.03, h(419.05), h(427.1), -0.6, -0.53, metal, 'tb'); for (let v = 420; v < 427; v += 0.85) b.fine.box(f, s - 0.78, s + 0.78, h(v), h(v) + 0.05, -0.6, -0.54, metal, 'lr');
      b.main.quad(f, [s - 0.78, h(419.05), 0], [s + 0.78, h(419.05), 0], [s + 0.78, h(419.55), -0.58], [s - 0.78, h(419.55), -0.58], sill);
    });
    for (const s of ends) for (const v of [420.0, 423.1]) b.fine.box(f, s - 1.45, s + 1.45, h(v) - 0.2, h(v), 0, 0.18, sill);
    // Base of stone with a ledge above, low windows, and on the side of the street two doors with steps.
    const small = low ? [2.75, 4.75, L - 4.5, L - 2.5] : [3, L - 2.5].slice(1), doors = low ? [6.65, L - 6.8] : [];
    b.wall(f, rect(-0.08, L + 0.08, LOW, BAND), [...small.map((s): Hole => ({ at: rect(s - 0.62, s + 0.62, h(416.4), h(417.25)), ...pane(0.35, 2) as { deep: number } })), ...doors.map((s): Hole => ({ at: rect(s - 0.62, s + 0.62, h(415), h(417.7)), deep: 0.35, back: door, edge: stone }))], 0.08, stone, CLEAN);
    b.main.box(f, -0.14, L + 0.14, BAND - 0.12, BAND + 0.1, 0, 0.16, sill); b.main.box(f, -0.2, L + 0.2, LOW, h(415), 0.08, 0.2, stone, 'b');
    if (low) for (const [s0, s1] of [[1.9, 7.4], [L - 7.6, L - 1.7]]) b.fine.box(f, s0, s1, h(417.75), h(417.92), 0.08, 0.3, sill);
    doors.forEach(s => { for (let i = 0; i < 3; i++) b.main.box(f, s - 1.2 - i * 0.4, s + 1.2 + i * 0.4, h(409), h(415) - i * 0.2, 0, 1 + i * 0.36, sill, 'b'); });
    for (const s of low ? [mid - 10.95, mid + 10.85] : [mid + 10.85]) { b.main.pipe([f.at(s, h(414.6), 0.14), f.at(s, h(427.3), 0.14)], 0.07, metal); b.main.box(f, s - 0.32, s + 0.32, h(427.3), h(427.75), 0, 0.34, metal); }
  }
  const end = side(S, E, G); b.wall(end, rect(0, span(S, E), LOW, Y), [], 0, plaster, CLEAN);
  // Cornice in three steps, copper along its edge, then the hipped roof.
  const c: P2[] = [N, W, S, E]; c.forEach((p, i) => { const f = side(p, c[(i + 1) % 4], G), l = span(p, c[(i + 1) % 4]); b.main.box(f, -0.12, l + 0.12, h(427.85), h(428.4), 0, 0.12, frieze); b.main.box(f, -0.5, l + 0.5, h(428.4), h(428.65), 0, 0.5, plaster); b.main.box(f, -0.85, l + 0.85, h(428.65), h(428.92), 0, 0.85, copper); });
  const ring = (o: number, y: number) => c.map((p, i): V3 => { const q = side(p, c[(i + 1) % 4], G).at(-o, 0, o); return [q[0], y, q[2]]; }), [n1, w1, s1, e1] = ring(0.85, 428.92), [n, w, s, e] = ring(0.25, 429.12);
  const A: V3 = [763.2, 435.5, 362.1], B: V3 = [777.2, 435.5, 377.5];
  for (const q of [[n1, w1, w, n], [w1, s1, s, w], [s1, e1, e, s], [e1, n1, n, e]] as V3[][]) up(b, q, copper);
  for (const q of [[n, w, A], [w, s, B, A], [s, e, B], [e, n, A, B]] as V3[][]) up(b, q, tiles);
  for (const [p, q] of [[A, B], [A, n], [A, w], [B, s], [B, e]] as [V3, V3][]) b.fine.beam([p[0], p[1] + 0.04, p[2]], [q[0], q[1] + 0.04, q[2]], 0.28, 0.14, [0, 1, 0], tiles);
  // Four small skylights on the side of the street.
  const f = side(E, N, G); for (let i = 0; i < 4; i++) { const s = 8.6 + i * 4.3, d = -2.3, y = h(429.12) + 6.4 * 2.55 / 10.6; b.fine.box(f, s - 0.35, s + 0.35, y - 0.3, y + 0.28, d - 0.35, d + 0.25, metal); }
  // The choir behind the end wall stays as surveyed.
  const beyond = (p: V3) => (p[0] - S[0]) * end.n[0] + (p[2] - S[1]) * end.n[1] > -0.4;
  b.keep(model.walls, plaster, t => t.every(beyond) && !within(t, [[S, E]])); b.keep(model.roofs, copper, t => top(t) > 429.2 && top(t) < 431 && t.some(p => (p[0] - S[0]) * end.n[0] + (p[2] - S[1]) * end.n[1] > 0.9));
};

/** Polygon of a roof, turned so that it looks up. */
function up(b: Builder, at: V3[], p: Paint) { b.face(flat(at)[1] < 0 ? [...at].reverse() : at, p); }

export const frieden: Step[] = [tower, porch, nave];

// --- parish house -------------------------------------------------------------------------

const P0: P2 = [747.9, 357.7], PE: P2 = [729.5, 374.9], PC: P2 = [750.6, 360.6];
const ARCHES = [2.45, 6.35, 10.2];

const house: Step = (b, model) => {
  const f = side(P0, PE, G), L = span(P0, PE), e = side(PC, P0, G), K = span(PC, P0), Y = h(422.7), stripe = h(418.55), D = -3.4;
  const upper = [2.55, 6.4, 10.25, 14.1, 17.95, 21.85], window = (s: number, v0: number, v1: number, half = 0.78): Hole => ({ at: rect(s - half, s + half, h(v0), h(v1)), deep: 0.22, edge: reveal, glass: { bars: 1 } });
  const bow = (s: number, r: number, t: number): P2[] => Array.from({ length: 11 }, (_, k) => [s - r * Math.cos(k / 10 * Math.PI), h(t) - r + r * Math.sin(k / 10 * Math.PI)]);
  /** Frame, middle post and bar in white, as wooden windows have them. */
  const cross = (g: Frame, s: number, v0: number, v1: number, half: number, d = -0.22) => { const y0 = h(v0), y1 = h(v1), t = y0 + (y1 - y0) * 0.68; for (const [a, c, u, w] of [[-half, -half + 0.09, y0, y1], [half - 0.09, half, y0, y1], [-0.05, 0.05, y0, y1], [-half, half, y0, y0 + 0.09], [-half, half, y1 - 0.09, y1], [-half, half, t - 0.04, t + 0.04]]) b.fine.box(g, s + a, s + c, u, w, d, d + 0.06, white); };
  const low: P2[] = [[0, LOW]]; for (const s of ARCHES) low.push([s - 1.55, LOW], ...bow(s, 1.55, 418.2), [s + 1.55, LOW]); low.push([L, LOW], [L, Y], [0, Y]);
  b.wall(f, low, [...upper.map(s => window(s, 419.55, 421.4)), window(14.15, 417, 418.1, 1.05), window(18, 416.65, 418.1, 1.0), window(22, 416.45, 418, 1.0), window(22.3, 414.75, 415.15, 0.45)], 0, plaster, CLEAN);
  const side_: P2[] = [[0, LOW], [K / 2 - 1.1, LOW], ...bow(K / 2, 1.1, 418.2), [K / 2 + 1.1, LOW], [K, LOW], [K, Y], [0, Y]]; b.wall(e, side_, [window(K / 2, 419.7, 421.4, 0.45)], 0, plaster, CLEAN); cross(e, K / 2, 419.7, 421.4, 0.45);
  b.main.box(f, -0.06, L, stripe - 0.1, stripe + 0.06, 0, 0.07, sill); b.main.box(e, 0, K + 0.06, stripe - 0.1, stripe + 0.06, 0, 0.07, sill);
  for (const s of upper) { cross(f, s, 419.55, 421.4, 0.78); b.fine.box(f, s - 0.95, s + 0.95, h(419.4), h(419.55), 0, 0.14, sill); for (const m of [-1.24, 1.24]) b.main.box(f, s + m - 0.42, s + m + 0.42, h(419.5), h(421.45), 0, 0.06, { ...white, skin: Skin.Shutter }, 'b', true); }
  for (const k of [-0.35, 0.35]) b.fine.box(f, 14.15 + k - 0.1, 14.15 + k + 0.1, h(417), h(418.1), -0.22, 0, sill, 'tb'); b.fine.box(f, 13, 15.3, h(416.85), h(417), 0, 0.14, sill);
  for (const [s, v] of [[18, 416.65], [22, 416.45]]) { b.fine.box(f, s - 1, s + 1, h(417.1), h(418.1), -0.2, -0.1, white); b.fine.box(f, s - 1.15, s + 1.15, h(v) - 0.15, h(v), 0, 0.16, sill); }
  // Arcade: reveals, its ceiling, back wall with a door and a glazed screen, the way up beside the last arch.
  const thick = 0.55, soffit = (g: Frame, s: number, r: number) => { const q = [[s - r, LOW] as P2, ...bow(s, r, 418.2), [s + r, LOW] as P2]; q.slice(1).forEach((c, k) => { const a = q[k]; b.main.quad(g, [a[0], a[1], 0], [a[0], a[1], -thick], [c[0], c[1], -thick], [c[0], c[1], 0], { ...plaster, ao: 0.7 }); }); };
  for (const s of ARCHES) soffit(f, s, 1.55); soffit(e, K / 2, 1.1);
  const inside = side([f.at(12, 0, -thick)[0], f.at(12, 0, -thick)[2]], [f.at(thick, 0, -thick)[0], f.at(thick, 0, -thick)[2]], G), w = 12 - thick, back: P2[] = [[0, LOW]];
  for (const s of [...ARCHES].reverse()) back.push([12 - s - 1.55, LOW], ...bow(12 - s, 1.55, 418.2), [12 - s + 1.55, LOW]); back.push([w, LOW], [w, h(418.4)], [0, h(418.4)]); b.wall(inside, back, [], 0, { ...plaster, ao: 0.75 }, CLEAN);
  b.wall(f, rect(0, 12, LOW, h(418.4)), [{ at: rect(3.0, 4.3, h(414.5), h(417)), deep: 0.2, back: door, edge: reveal }, { at: rect(6.2, 9.6, h(415.2), h(417.4)), deep: 0.2, edge: reveal, glass: { bars: 4 } }], D, { ...plaster, ao: 0.5 }, CLEAN);
  const at = (s: number, d: number): P2 => { const q = f.at(s, 0, d); return [q[0], q[2]]; }; b.wall(side(at(12, D), at(12, 0), G), rect(0, -D, LOW, h(418.4)), [], 0, { ...plaster, ao: 0.75 }, CLEAN);
  b.main.quad(f, [0, h(418.4), 0], [12, h(418.4), 0], [12, h(418.4), D], [0, h(418.4), D], { ...plaster, ao: 0.6 });
  // Four dormers with flat metal roofs.
  for (const s of [6.05, 9.9, 13.75, 17.6]) {
    const v0 = h(422.95), v1 = h(424.55); b.main.box(f, s - 0.95, s + 0.95, v0, v1, -3.4, -0.75, metal, 'tb'); b.main.box(f, s - 1.15, s + 1.15, v1, v1 + 0.14, -3.9, -0.5, { ...metal, color: 0x6b6f6a });
    b.pane(f, rect(s - 0.52, s + 0.52, h(423.25), h(424.35)), -0.73); cross(f, s, 423.25, 424.35, 0.55, -0.74);
  }
  for (const s of [0.18, L - 0.25]) b.fine.pipe([f.at(s, h(414.4), 0.1), f.at(s, h(422), 0.1), f.at(s, h(422.35), 0.45)], 0.055, metal);
  b.fine.pipe([f.at(-0.35, h(422.42), 0.5), f.at(L + 0.35, h(422.42), 0.5)], 0.08, metal);
  // The other walls and the roof as surveyed; behind, two rows of windows (guess).
  const lines: [P2, P2][] = [[P0, PE], [PC, P0], [[738.7, 366.3], [741.2, 368.9]], [[741.2, 368.9], [746.8, 363.8]], [[746.8, 363.8], [748.7, 365.6]]]; b.keep(model.walls, plaster, t => !within(t, lines)); b.keep(model.roofs, { ...tiles, color: 0x443a37 }, () => true);
  const rear = side([751.2, 370.1], [740.6, 379.9], G), R = span([751.2, 370.1], [740.6, 379.9]); for (let i = 0; i < 4; i++) for (const v of [415.4, 419.55]) { const s = 1.9 + i * (R - 3.8) / 3; b.pane(rear, rect(s - 0.6, s + 0.6, h(v), h(v) + 1.6), 0.04); cross(rear, s, v, v + 1.6, 0.6, 0.03); }
  const gable = side(PE, [735.8, 381.7], G); for (const s of [2.4, 6.8]) for (const v of [415.4, 419.55]) { b.pane(gable, rect(s - 0.6, s + 0.6, h(v), h(v) + 1.6), 0.04); cross(gable, s, v, v + 1.6, 0.6, 0.03); }
};
export const friedenHouse: Step[] = [house];
