/**
 * Group of four white gabled houses of about 1980 at the Postkreuzung, after a photo of the user from the north-west and street pictures of 2026; drawn by src/churches.ts with their tile.
 * Outlines, gables and roofs from swissBUILDINGS3D, openings measured in the photo (about 0.2 m), those of the south gables in street pictures (about 0.3 m).
 * Guessed: all sides away from the street (east, courtyard). The arcade on the west side is open and has its piers in tools/junctions_solid.json. No lettering in the shop windows.
 */
import { Skin, type Frame, type V3 } from './facade';
import { type Builder, type Hole, type P2, paint, rect, side, span } from './town-buildings';
import { slab, type Step } from './churches';

/** Pavement, metres above sea; heights below are given above sea and turned by `h`. */
const G = 393.5, h = (y: number) => y - G, LOW = -2;
const white = paint(0xf1f0ee), reveal = paint(0xe4e4e2, Skin.Smooth, 0.85), dark = paint(0x33342f, Skin.Metal), steel = paint(0x3b464d, Skin.Metal), copper = paint(0x5b5140, Skin.Metal), seam = paint(0x494134, Skin.Metal), tiles = paint(0x54443a, Skin.Roof), board = paint(0x4a332b, Skin.Paint), red = paint(0x6d232c, Skin.Paint), rail = paint(0x8d9498, Skin.Metal), skirt = paint(0x56585a, Skin.Smooth), cloth = paint(0xdfe1e2, Skin.Paint), green = paint(0x55693a, Skin.Rubble);

/** Window: from, to, sill, top, and if wanted 1 for a wine red blind; a sixth number is the top at its right end where a window follows the slope of the roof. */
type Win = [number, number, number, number, number?, number?];
const two = (cols: P2[], reds: number[] = []): Win[] => [[397.7, 399.7], [401.1, 402.8]].flatMap(([v0, v1], r) => cols.map(([a, z], i): Win => [a, z, v0, v1, reds.includes(r * 10 + i) ? 1 : 0]));
const shape = ([a, z, v0, v1, , v2]: Win): P2[] => [[a, h(v0)], [z, h(v0)], [z, h(v2 ?? v1)], [a, h(v1)]];

/** Dark frame with a post in the middle and a rail, flat before the glass at `d`. */
function sash(b: Builder, f: Frame, w: Win, d: number) {
  const m = b.main, [a, z, y0, , blind] = w, at = shape(w), v0 = h(y0), l = at[3][1], r = at[2][1], k = d + 0.05, e = 0.075, mid = (a + z) / 2, q = (s0: number, s1: number, y: number, t0: number, t1: number) => m.quad(f, [s0, y, k], [s1, y, k], [s1, t1, k], [s0, t0, k], dark);
  if (blind) m.quad(f, [a, v0, d], [z, v0, d], [z, r, d], [a, l, d], red); else b.pane(f, at, d, { room: [z - a + 1.6, 2.6, 4, 1.4] });
  q(a, a + e, v0, l, l); q(z - e, z, v0, r, r); q(a, z, v0, v0 + e, v0 + e); m.quad(f, [a, l - e, k], [z, r - e, k], [z, r, k], [a, l, k], dark);
  if (!blind) { q(mid - 0.035, mid + 0.035, v0, (l + r) / 2, (l + r) / 2); if (l - v0 > 1.2) b.fine.quad(f, [a, v0 + 0.42, k + 0.03], [z, v0 + 0.42, k + 0.03], [z, v0 + 0.46, k + 0.03], [a, v0 + 0.46, k + 0.03], rail); }
}
/** Window that is only laid onto a wall of the survey. */
const laid = (b: Builder, f: Frame, wins: Win[]) => { for (const w of wins) sash(b, f, w, 0.12); };

/** Opening with cut upper corners. */
const eight = (a: number, z: number, v0: number, v1: number, c = 0.45): P2[] => [[a, v0], [z, v0], [z, v1 - c], [z - c, v1], [a + c, v1], [a, v1 - c]];
/** Shop window: thin dark bars with a lozenge in the middle. */
function shop(b: Builder, f: Frame, a: number, z: number, v0: number, v1: number, d: number, panel = 0) {
  const at = eight(a, z, v0, v1), k = d + 0.05, bar = (s0: number, s1: number, y0: number, y1: number) => b.main.quad(f, [s0, y0, k], [s1, y0, k], [s1, y1, k], [s0, y1, k], dark), mid = (a + z) / 2, y = v1 - 0.85, r = 0.36;
  b.pane(f, at, d, { kind: 1, room: [z - a + 0.8, v1 - v0 + 0.4, 5, 1.5] }); if (panel) bar(a, z, v0, v0 + panel);
  bar(a, a + 0.07, v0, v1 - 0.45); bar(z - 0.07, z, v0, v1 - 0.45); bar(a, z, v0, v0 + 0.08); bar(a + 0.45, z - 0.45, v1 - 0.07, v1); bar(a, mid - r, y - 0.03, y + 0.03); bar(mid + r, z, y - 0.03, y + 0.03); bar(mid - 0.03, mid + 0.03, v0, y - r); bar(mid - 0.03, mid + 0.03, y + r, v1);
  const c: P2[] = [[mid - r, y], [mid, y - r], [mid + r, y], [mid, y + r]]; c.forEach((p, i) => { const q = c[(i + 1) % 4], g = 0.8, w = (t: P2): V3 => [mid + (t[0] - mid) * g, y + (t[1] - y) * g, k]; b.fine.quad(f, [...p, k], [...q, k], w(q), w(p), dark); });
}
/** A front with its windows and shop windows let into the wall. */
function front(b: Builder, f: Frame, outline: P2[], wins: Win[], shops: [number, number, number, number, number?][] = [], more: Hole[] = []) {
  b.wall(f, outline, [...wins.map((w): Hole => ({ at: shape(w), deep: 0.17, edge: reveal })), ...shops.map(([a, z, v0, v1]): Hole => ({ at: eight(a, z, h(v0), h(v1)), deep: 0.25, edge: reveal })), ...more], 0, white, 99);
  for (const w of wins) { sash(b, f, w, -0.17); b.fine.quad(f, [w[0] - 0.04, h(w[2]) - 0.08, 0.02], [w[1] + 0.04, h(w[2]) - 0.08, 0.02], [w[1] + 0.04, h(w[2]), 0.02], [w[0] - 0.04, h(w[2]), 0.02], dark); } for (const [a, z, v0, v1, p] of shops) shop(b, f, a, z, h(v0), h(v1), -0.25, p);
}
/** Pointed bay window of dark metal: glass before the wall, slanting cheeks, a point above and below. */
function bay(b: Builder, f: Frame, s: number, half: number, v0: number, v1: number, tip: number, out: number, rows = 4, p = steel) {
  const w = half * 0.62, a = h(v0), z = h(v1), m = b.main, face = (...q: V3[]) => { const o = q.map(c => f.at(...c)); b.face(o, p); };
  b.pane(f, rect(s - w, s + w, a, z), out, { room: [2 * w + 1, z - a + 0.6, 4, 1.2] });
  face([s - half, a, 0], [s - w, a, out], [s - w, z, out], [s - half, z, 0]); face([s + w, a, out], [s + half, a, 0], [s + half, z, 0], [s + w, z, out]);
  for (const [v, t, up] of [[z, z + tip, 1], [a, a - tip, -1]] as const) { const q: V3[][] = [[[s - half, v, 0], [s - w, v, out], [s, t, 0]], [[s - w, v, out], [s + w, v, out], [s, t, 0]], [[s + w, v, out], [s + half, v, 0], [s, t, 0]]]; for (const c of q) face(...(up > 0 ? c : [c[1], c[0], c[2]])); }
  for (const x of [s - w + 0.04, s, s + w - 0.04]) m.box(f, x - 0.04, x + 0.04, a, z, out, out + 0.05, p, 'tb'); for (let i = 0; i <= rows; i++) { const y = a + (z - a) * i / rows; b.fine.quad(f, [s - w, y - 0.03, out + 0.05], [s + w, y - 0.03, out + 0.05], [s + w, y + 0.03, out + 0.05], [s - w, y + 0.03, out + 0.05], p); }
}
/** Narrow window with a point above and below, in a frame that stands out a little. */
function lancet(b: Builder, f: Frame, s: number, half: number, v0: number, v1: number) {
  const at = (g: number): P2[] => [[s - half + g, h(v0) + 0.38], [s, h(v0) + g * 1.4], [s + half - g, h(v0) + 0.38], [s + half - g, h(v1) - 0.38], [s, h(v1) - g * 1.4], [s - half + g, h(v1) - 0.38]];
  b.prism(f, at(0), 0, 0.1, steel, steel, false); b.pane(f, at(0.13), 0.11, { kind: 1, room: [1.4, 3.6, 4, 1.5] }); b.fine.box(f, s - half + 0.1, s + half - 0.1, h((v0 + v1) / 2) - 0.03, h((v0 + v1) / 2) + 0.03, 0.1, 0.14, steel, 'lr');
}
/** Dormer in metal with a gable that is glass up to its point; `d`: its front before the wall, `back`: how far it runs into the roof. */
function dormer(b: Builder, f: Frame, s: number, half: number, y0: number, y1: number, peak: number, d: number, back: number, blind = false) {
  const m = b.main, v0 = h(y0), v1 = h(y1), t = h(peak), w = half + 0.2, low = v1 - 0.2 * (t - v1) / half, e = d - back, o = d + 0.3, k = d + 0.05;
  m.quad(f, [s - half, v0, e], [s - half, v0, d], [s - half, v1, d], [s - half, v1, e], copper); m.quad(f, [s + half, v0, d], [s + half, v0, e], [s + half, v1, e], [s + half, v1, d], copper);
  m.quad(f, [s - w, low, o], [s, t, o], [s, t, e], [s - w, low, e], copper); m.quad(f, [s, t, o], [s + w, low, o], [s + w, low, e], [s, t, e], copper);
  m.quad(f, [s - w, low - 0.16, o], [s, t - 0.18, o], [s, t, o], [s - w, low, o], seam); m.quad(f, [s, t - 0.18, o], [s + w, low - 0.16, o], [s + w, low, o], [s, t, o], seam); m.quad(f, [s - w, low - 0.16, d], [s, t - 0.18, d], [s, t - 0.18, o], [s - w, low - 0.16, o], { ...seam, ao: 0.6 }); m.quad(f, [s, t - 0.18, d], [s + w, low - 0.16, d], [s + w, low - 0.16, o], [s, t - 0.18, o], { ...seam, ao: 0.6 });
  for (const x of [-1, 1]) for (let i = 1; i < 3; i++) { const u = i / 3, y = t + (low - t) * u; b.fine.quad(f, [s + x * w * u - 0.02, y + 0.04, o], [s + x * w * u + 0.02, y + 0.04, o], [s + x * w * u + 0.02, y + 0.04, e], [s + x * w * u - 0.02, y + 0.04, e], seam); }
  b.pane(f, [[s - half, v0], [s + half, v0], [s + half, v1], [s, t - 0.1], [s - half, v1]], d, { room: [2 * half + 1, 2.8, 4, 1.2] }); if (blind) m.quad(f, [s - half, v0, d + 0.02], [s + half, v0, d + 0.02], [s + half, v1, d + 0.02], [s - half, v1, d + 0.02], red);
  for (const x of [-half + 0.06, -half / 3, half / 3, half - 0.06]) { const y = x * x < half * half / 4 ? v1 + (t - v1) * 0.6 : v1; m.quad(f, [s + x - 0.05, v0, k], [s + x + 0.05, v0, k], [s + x + 0.05, y, k], [s + x - 0.05, y, k], steel); } m.box(f, s - half, s + half, v1 - 0.08, v1 + 0.08, d, k + 0.04, rail, 'lr'); m.box(f, s - half, s + half, v0 - 0.12, v0 + 0.06, d, k + 0.05, steel, 'lr');
}
/** Room built out of the roof, with a terrace and plants on top and a dormer behind it. */
function terrace(b: Builder, f: Frame, s: number, half: number, y0: number, y1: number, d: number, back: number) {
  const m = b.main, v0 = h(y0), v1 = h(y1), e = d - back; m.box(f, s - half, s + half, v0, v1, e, d, copper, 'b'); sash(b, f, [s - half + 0.45, s + half - 0.45, y0 + 0.15, y1 - 0.75], d + 0.01);
  m.box(f, s - half - 0.1, s + half + 0.1, v1 - 0.3, v1 + 0.25, d - 0.25, d + 0.4, steel); m.quad(f, [s - half - 0.1, v1 - 0.3, d], [s + half + 0.1, v1 - 0.3, d], [s + half + 0.1, v1 - 0.3, d + 0.4], [s - half - 0.1, v1 - 0.3, d + 0.4], { ...steel, ao: 0.5 });
  for (let i = 0; i < 4; i++) { const x = s - half + 0.1 + i * (2 * half - 0.4) / 4, u = 0.25 + 0.22 * ((i * 7) % 5) / 4; b.prism(f, [[x, v1 + 0.2], [x + half / 3, v1 + 0.2], [x + half / 4, v1 + 0.2 + u], [x + 0.08, v1 + 0.15 + u]], d - 0.1, d + 0.3, green, green, false, b.fine); }
  for (const x of [s - half, s + half]) for (const y of [0.55, 0.95]) b.fine.pipe([f.at(x, v1 + y, d - 0.2), f.at(x, v1 + y, e + 0.6)], 0.025, rail, 4);
}
/** Gutter along an edge, ends of the rafters below it, and a pipe down the corner. */
function gutter(b: Builder, p: P2, q: P2, y: number, wall: P2, wallEnd: P2) {
  const f = side(wall, wallEnd, G), l = span(wall, wallEnd); b.main.pipe([[p[0], y, p[1]], [q[0], y, q[1]]], 0.08, dark, 5); for (let s = 0.5; s < l; s += 1.1) b.fine.box(f, s, s + 0.12, h(y) - 0.12, h(y) + 0.1, 0, 0.55, white, 'lrt');
  const c = f.at(0.25, h(y) - 0.8, 0.07); b.fine.pipe([f.at(0.25, h(y) - 0.05, 0.95), c, [c[0], 393.4, c[2]]], 0.055, dark, 5);
}
const up = (p: P2, y: number): V3 => [p[0], y, p[1]];
/** Roof plane between two points of the eaves and two of the ridge. */
const plane = (b: Builder, a: P2, z: P2, y: number, r1: P2, r0: P2, top: number) => slab(b, [up(a, y), up(z, y), up(r1, top), up(r0, top)], 0.2, tiles, board);
const box = (b: Builder, x: number, z: number, half: number, y0: number, y1: number, p = seam) => b.prism(side([x - half, z], [x + half, z], G), rect(0, 2 * half, h(y0), h(y1)), -half, half, p);

// --- three houses with the arcade ------------------------------------------------------------

/** Corners of the walls, from the north-east round by the west to the south-east. */
const N1: P2 = [150.4, 115.1], N0: P2 = [139.9, 114.5], C1: P2 = [139.2, 124.4], C2: P2 = [134.2, 124.1], C3: P2 = [133.1, 139.4], C4: P2 = [138.1, 139.7], S0: P2 = [137.5, 149.7], S1: P2 = [153, 150.7], E1: P2 = [154.4, 130.4], E0: P2 = [149.4, 130.1];
const PAIRS: P2[] = [[2.9, 3.75], [4.15, 5], [6.2, 7.05], [9, 9.85], [10.9, 11.75], [12.3, 13.15]];

const northHouse: Step = b => {
  const n = side(N1, N0, G), l = span(N1, N0), w = side(N0, C1, G), k = span(N0, C1);
  front(b, n, [[0, LOW], [l, LOW], [l, h(404.6)], [5.2, h(409.7)], [0, h(404.6)]], [[2.6, 3.45, 404.1, 405.9, 1], [3.95, 4.8, 404.1, 405.9, 1], [7.2, 8.1, 404.1, 405.9], [2.6, 3.45, 401.2, 402.9], [3.95, 4.8, 401.2, 402.9], [1.2, 2.1, 397.8, 399.8], [2.6, 3.45, 397.8, 399.8]]);
  b.prism(n, [[5.35, h(407.5)], [6, h(408.15)], [5.35, h(408.8)], [4.7, h(408.15)]], 0, 0.07, steel, steel, false); b.pane(n, [[5.35, h(407.65)], [5.85, h(408.15)], [5.35, h(408.65)], [4.85, h(408.15)]], 0.08); b.fine.box(n, 4.85, 5.85, h(408.12), h(408.18), 0.08, 0.12, steel); b.fine.box(n, 5.32, 5.38, h(407.65), h(408.65), 0.08, 0.12, steel);
  bay(b, n, 8.15, 0.72, 397.9, 400.3, 0.7, 0.5); for (const s of [2.95, 4.3, 5.6]) lancet(b, n, s, 0.46, 393.6, 397);
  front(b, w, rect(0, k, LOW, h(404.8)), two([[2.7, 3.65], [4, 4.95], [5.9, 6.85], [7.2, 8.1]], [3, 1]), [[1.2, 4.2, 393.75, 396.5], [5.8, 8.6, 393.75, 396.5]]); dormer(b, w, 6.8, 0.95, 404.7, 406.1, 407.4, -0.25, 2.4);
  // Awnings: the left one is let down.
  for (const [a, z, out, y] of [[1, 5.9, 1.3, 395.3], [5.95, 8.75, 0.45, 396.25]]) { const m = b.main, t = h(396.65), v = h(y); m.quad(w, [a, v, out], [z, v, out], [z, t, 0.03], [a, t, 0.03], cloth); m.quad(w, [a, t - 0.03, 0.03], [z, t - 0.03, 0.03], [z, v - 0.03, out], [a, v - 0.03, out], { ...cloth, ao: 0.6 }); m.box(w, a, z, v - 0.18, v + 0.01, out - 0.03, out, cloth, 'lrtb'); }
  const e = side(E0, N1, G); front(b, e, rect(0, span(E0, N1), LOW, h(404.8)), two([[1.6, 2.5], [4.6, 5.5], [8.2, 9.1], [11.8, 12.7]]), [[1.2, 4.6, 393.9, 396.5], [6.2, 9.6, 393.9, 396.5]]);
  plane(b, [138.6, 113.9], [137.9, 124.4], 403.55, [144.4, 124.7], [145.2, 114.4], 409.9); plane(b, [150.5, 130.2], [151.6, 114.9], 403.55, [145.2, 114.4], [144, 130.7], 409.9);
  gutter(b, [138.55, 113.9], [137.85, 124.1], 403.5, N0, C1); for (const f of [n, w, e]) b.main.box(f, 0, f === n ? l : 9.9, LOW, h(393.72), 0, 0.03, skirt, 'lrb'); box(b, 146.6, 122, 0.3, 407.6, 409.6);
};

/** Wall over openings with cut corners: the wall itself, its underside, and the same seen from the arcade. */
function arches(b: Builder, a: P2, z: P2, holes: P2[], top: number, wins: Win[], thick = 0.55, gable: P2[] = []) {
  const f = side(a, z, G), l = span(a, z), y = h(396.6), c = 0.5, low: P2[] = [[0, LOW]], m = b.main;
  for (const [s0, s1] of holes) { const q: P2[] = [[s0, LOW], [s0, y - c], [s0 + c, y], [s1 - c, y], [s1, y - c], [s1, LOW]]; low.push(...q); for (let i = 1; i < 6; i++) { const [p, r] = [q[i - 1], q[i]]; m.quad(f, [p[0], p[1], 0], [r[0], r[1], 0], [r[0], r[1], -thick], [p[0], p[1], -thick], { ...reveal, ao: i === 3 ? 0.6 : 0.85 }); } }
  low.push([l, LOW]); front(b, f, [...low, [l, h(top)], ...gable, [0, h(top)]], wins);
  const g = side(f.at(l, 0, -thick).filter((_, i) => i !== 1) as P2, f.at(0, 0, -thick).filter((_, i) => i !== 1) as P2, G); b.plate(g, [...low.map(([s, v]): P2 => [l - s, v]).reverse(), [l, h(397)], [0, h(397)]], 0, { ...white, ao: 0.75 });
  let s = 0; for (const [s0, s1] of [...holes, [l, l]]) { m.box(f, s, s0, LOW, h(393.75), 0, 0.03, skirt, 'lrb'); s = s1; }
}

const arcade: Step = b => {
  const w = side(C2, C3, G), m = b.main; arches(b, C2, C3, [[1.5, 5], [6, 9.8], [10.9, 14.4]], 404.6, two(PAIRS, [10, 11, 4]));
  for (const s of [3.95, 11.9]) dormer(b, w, s, 0.95, 404.7, 406.2, 407.6, -0.25, 2.6);
  // North: the gable goes on above the roof of the first house; at the inner corner a slit of glass in dark metal.
  arches(b, C1, C2, [[1.3, 4.4]], 404.5, []); const n = side([144.4, 124.7], C2, G), L = span([144.4, 124.7], C2); b.plate(n, [[0, h(403)], [5.2, h(403)], [5.2, h(404.4)], [L, h(404.4)], [2.4, h(412.2)], [0, h(409.8)]], 0.005, white);
  bay(b, side(C1, C2, G), 0.75, 0.6, 397.7, 400, 0.35, 0.35, 3);
  const s = side(C3, [143.3, 140.4], G); arches(b, C3, C4, [[0.7, 4]], 404.5, []); front(b, s, [[0, h(404.4)], [2.05, h(404.4)], [2.1, h(404.4)], [10.2, h(404.4)], [10.2, h(409.8)], [7.9, h(412.2)]], [[2.2, 2.9, 404.7, 406.2], [3.2, 3.9, 404.7, 406.2], [4, 4.75, 407, 408.6], [5.1, 5.85, 407, 408.6], [7, 7.6, 409.6, 410.6], [8, 8.6, 409.6, 410.6]]);
  // Inside: ceiling, shop fronts, floor stays the ground.
  const p: P2 = [137.9, 124.35], q: P2 = [137.1, 139.65], i = side(p, q, G), l = span(p, q); front(b, i, rect(0, l, LOW, h(397)), [], [[1.4, 4.8, 393.7, 396.4], [6.2, 9.4, 393.7, 396.4], [10.8, 14, 393.7, 396.4]]);
  m.quad(i, [0, h(396.95), 0], [l, h(396.95), 0], [l, h(396.95), 3.9], [0, h(396.95), 3.9], { ...white, ao: 0.6 });
  plane(b, [133.1, 123.8], [132, 139.9], 403.5, [140.95, 140.7], [142.1, 124.1], 412.3); plane(b, [143.5, 140.8], [144.6, 124.3], 409.6, [142.1, 124.1], [140.95, 140.7], 412.3);
  gutter(b, [133.05, 123.8], [131.95, 139.9], 403.45, C2, C3); box(b, 141.6, 130.6, 0.95, 410.5, 413.4); box(b, 140.9, 137.8, 0.3, 411, 413.2); box(b, 143, 126, 0.35, 410, 412.9);
};

const southHouse: Step = b => {
  const w = side(C4, S0, G), l = span(C4, S0), s = side(S0, S1, G), k = span(S0, S1), e = side(S1, E1, G), n = side(E1, E0, G), c = [1.2, 3.65, 6.1, 8.6], roof = (x: number) => 411.8 - Math.abs(x - 7.85) * 0.965;
  front(b, w, rect(0, l, LOW, h(404.3)), two(c.map(x => [x - 0.43, x + 0.43]), [13]), c.map((_, i): [number, number, number, number, number] => [0.25 + i * 2.42, 2.45 + i * 2.42, 393.7, 396.7, 0.95])); dormer(b, w, 5.6, 0.95, 404.5, 406, 407.3, -0.25, 2.6, true);
  const top = (a: number, z: number): Win => [a, z, 407.5, roof(a) - 0.5, 0, roof(z) - 0.5];
  front(b, s, [[0, LOW], [k, LOW], [k, h(404.3)], [7.85, h(411.8)], [0, h(404.3)]], [top(5.2, 6.05), top(6.5, 7.35), top(8.4, 9.2), top(9.65, 10.45), [3.95, 4.85, 404.5, 406.3], [5.3, 6.2, 404.5, 406.3], [6.55, 7.4, 404.5, 406.3], [8.4, 9.25, 404.5, 406.3], [9.7, 10.5, 404.5, 406.3], [12.1, 12.95, 404.3, 406.1], [5.3, 6.15, 401.4, 403.3], [6.7, 7.55, 401.4, 403.3], [8.5, 9.3, 401.4, 403.3], [9.7, 10.55, 401.4, 403.3], [7.65, 8.4, 397.5, 400.3]]);
  for (const x of [10.3, 11.35, 12.4]) lancet(b, s, x, 0.44, 393.9, 397); b.main.box(s, 0, k, LOW, h(393.9), 0, 0.03, skirt, 'lrb');
  front(b, e, rect(0, span(S1, E1), LOW, h(404.4)), two([2, 6.6, 11.2, 15.8].map(x => [x, x + 0.9])), [8].map((x): [number, number, number, number] => [x, x + 3.4, 394.4, 396.6]));
  front(b, n, [[0, LOW], [5, LOW], [5, h(409.2)], [0, h(404.4)]], two([[2, 2.9]])); b.plate(side([149.4, 129.6], [144.4, 129.2], G), [[0, h(404)], [5, h(404)], [5, h(409.6)], [2.7, h(411.9)], [0, h(409.3)]], 0, white);
  plane(b, [137.1, 139.75], [136.4, 150.1], 403.3, [145.2, 150.7], [145.9, 140.35], 412); slab(b, [up([143.3, 140.3], 409.2), up([145.9, 140.4], 412), up([146.7, 129.2], 412), up([144.2, 129], 409.5)], 0.2, tiles, board); plane(b, [154, 151.3], [155.5, 129.9], 403.3, [146.7, 129.2], [145.2, 150.7], 412);
  gutter(b, [137.05, 139.9], [136.35, 150.1], 403.25, C4, S0); box(b, 145.7, 145.5, 0.3, 411, 413.2); box(b, 142.6, 141.8, 0.2, 408, 410.6);
};
export const arcadeHouses: Step[] = [northHouse, arcade, southHouse];

// --- house with the roof terraces ----------------------------------------------------------------

const terraces: Step = (b, model) => {
  const a: P2 = [170.1, 112.2], z: P2 = [155.2, 111.1], s: P2 = [154.3, 123.7], n = side(a, z, G), l = span(a, z), w = side(z, s, G), k = span(z, s), wide = (x: number): Win[] => [[x, x + 0.85, 398.6, 401.1]];
  front(b, n, rect(0, l, -4, h(402.9)), [7.8, 9.9, 11.25, 12.6].flatMap(wide), [[5.4, 8.7, 393.9, 396.7], [10.1, 13.4, 393.9, 396.7]]); bay(b, n, 2.2, 1.55, 398.5, 401, 0.35, 0.75, 2);
  const roof = (x: number) => x < 9 ? 402.9 + x * 0.967 : 411.6 - (x - 9) * 0.85;
  front(b, w, [[0, -1.4], [k, -1.4], [k, h(roof(k))], [9, h(411.6)], [0, h(402.9)]], [[4.9, 5.8, 405.1, 406.9], [6.2, 7.1, 405.1, 406.9], [3, 3.9, 402.2, 404], [4.85, 5.75, 402.2, 404], [9.35, 10.2, 408, roof(9.35) - 0.45, 0, roof(10.2) - 0.45], [10.65, 11.5, 408, roof(10.65) - 0.45, 0, roof(11.5) - 0.45]], [[0.7, 5.6, 393.9, 396.7], [7, 11.6, 393.9, 396.7]]);
  bay(b, w, 3.4, 0.42, 398.3, 401.3, 0.3, 0.25, 4);
  for (const x of [3.9, 8.4]) { terrace(b, n, x, 1.35, 402.95, 405.3, -0.15, 2.6); dormer(b, n, x, 1, 405.4, 407.1, 408.7, -2.75, 2.2); }
  const y = side(s, [169.3, 124.7], G); laid(b, y, [401.5, 404.7].flatMap(v => [2, 5, 8, 11].map((x): Win => [x, x + 0.9, v, v + 1.7]))); b.keep(model.walls, white, t => t.every(p => p[2] > 123.4) || t.every(p => p[0] > 168.9));
  plane(b, [170.95, 111.1], [155.3, 110], 401.8, [154.6, 120.1], [170.1, 121.3], 411.7); plane(b, [154.2, 124.6], [169.8, 125.8], 407.8, [170.1, 121.3], [154.6, 120.1], 411.7); gutter(b, [170.9, 111.05], [155.3, 109.95], 401.75, a, z); const c = w.at(0.2, h(401), 0.06); b.fine.pipe([c, [c[0], 393.4, c[2]]], 0.055, dark, 5);
  for (const f of [n, w]) b.main.box(f, 0, f === n ? l : k, -3, h(393.45), 0, 0.03, skirt, 'lrb'); box(b, 157.2, 117.6, 0.3, 408, 411.4, steel); box(b, 160.5, 118.6, 0.35, 409, 411.6);
};
export const terraceHouse: Step[] = [terraces];

// --- the two houses behind: walls and roofs of the survey with windows laid onto them --------------------

const rows = (from: number, step: number, n: number, levels: number[]): Win[] => levels.flatMap(v => Array.from({ length: n }, (_, i): Win => [from + i * step, from + i * step + 0.85, v, v + 1.75]));
const court: Step = (b, model) => {
  b.keep(model.walls, white, () => true); b.keep(model.roofs, tiles, () => true);
  const n = side([180.6, 111.9], [170.2, 111.2], G); laid(b, n, [2.4, 4.5].flatMap((x): Win[] => [[x, x + 0.8, 402.4, 404.3], [x, x + 0.8, 399.2, 401.2]])); for (const [a, z] of [[0.1, 3.2], [4.7, 8.1]]) shop(b, n, a, z, h(393), h(395.6), 0.12);
  bay(b, n, 7.6, 0.5, 397.6, 404.4, 0.45, 0.35, 8); terrace(b, n, 4, 1.35, 405.6, 408.3, -0.2, 2.6); dormer(b, n, 4, 1, 408.4, 410.1, 411.7, -2.8, 2.2);
  laid(b, side([196.7, 113.9], [180.5, 112.9], G), rows(1.3, 2.35, 6, [396.2, 399.3, 402.4, 405.5, 408.6])); laid(b, side([194.5, 138.3], [196.7, 113.9], G), rows(2.2, 4.6, 5, [396.2, 399.3, 402.4, 405.2])); laid(b, side([182.8, 152.8], [193.5, 153.5], G), rows(1.2, 2.6, 4, [398, 401.2, 404.4, 407.6]));
};
const south: Step = (b, model) => {
  b.keep(model.walls, white, () => true); b.keep(model.roofs, tiles, () => true);
  // Gable: two tall strips of glass that run up to the roof, with dark boxes as balconies.
  const w = side([163, 143.4], [162.3, 154.9], G); laid(b, w, [[3.7, 4.6, 402.4, 411.2, 0, 411.6], [5.2, 6.1, 402.4, 410.6, 0, 409.8], [7.2, 8.05, 401.2, 407.2], [8.6, 9.5, 402.4, 404.3], [1.8, 2.6, 405.9, 407.4], [1.8, 2.6, 402.4, 404.3], [8.3, 9.8, 394.4, 396.8]]);
  const tray = (f: Frame, s0: number, s1: number, y: number) => { b.main.box(f, s0 - 0.12, s1 + 0.12, h(y), h(y) + 0.62, 0.05, 0.42, steel); b.main.quad(f, [s0 - 0.12, h(y), 0.05], [s1 + 0.12, h(y), 0.05], [s1 + 0.12, h(y), 0.42], [s0 - 0.12, h(y), 0.42], { ...steel, ao: 0.5 }); };
  for (const y of [404.7, 407.9]) for (const [a, z] of [[3.7, 4.6], [5.2, 6.1]]) tray(w, a, z, y); tray(w, 7.2, 8.05, 404.2); bay(b, w, 2.5, 0.8, 398, 400.8, 0.4, 0.5, 3);
  for (const [p, q] of [[[162.3, 154.9], [172.3, 155.6]], [[172.2, 157.1], [182.5, 157.8]]] as [P2, P2][]) { const f = side(p, q, G); for (const x of [1.3, 3.6, 6, 8.3]) { laid(b, f, [[x, x + 0.95, 395.2, 397.4], [x, x + 0.95, 398.3, 400.6], [x, x + 0.95, 401.6, 403.9]]); for (const y of [397.9, 401.2]) if ((x > 5) === (y > 400) || x < 2) tray(f, x, x + 0.95, y); } }
};
export const courtHouse: Step[] = [court], southernHouse: Step[] = [south];
