/**
 * Marienkirche of Olten (right bank), after a photo of the user from the west; drawn by src/churches.ts.
 * Outlines and heights from swissBUILDINGS3D, openings read in the photo set upright (camera with an error of 4 px, so about 0.3 m).
 * Seen in the photo: front, north-west side, two sides of the tower, two sides of the parish house. Guessed: everything towards the south-east and
 * north-east, doors below the canopy, its posts, what lies behind the link. No lettering, no flags.
 *
 * Hall: `s` across the front from its north-west corner, `b` along the nave to the north-east. Parish house: `p` along its street front, `q` away from it.
 */
import { Skin, type Frame, type Paint, type V3 } from './facade';
import { Builder, paint, rect, side, top, type Hole, type P2, type Tri } from './town-buildings';
import { CLEAN, lift, slab, type Step } from './churches';

const O: P2 = [667.6, 272.3], U: P2 = [0.8331, 0.5531], V: P2 = [0.5547, -0.832], W = 15, L = 41.1;
const at = (s: number, b: number): P2 => [O[0] + U[0] * s + V[0] * b, O[1] + U[1] * s + V[1] * b];
/** Metres above sea are turned into heights of the fronts by `h`. */
const G = 409, h = (y: number) => y - G, LOW = h(406);
const white = paint(0xf0efea), reveal = paint(0xdedcd5), clad = paint(0xbfb5a7), cream = paint(0xd6cab7), grey = paint(0xa9a49a), dark = paint(0x35332f, Skin.Metal), roof = paint(0x6d6a64, Skin.Stone), wood = paint(0x7b4a2b, Skin.Door);
const bar = paint(0xd9dad4, Skin.Smooth), concrete = paint(0xe8e6e0), shade = paint(0xa7a6a1, Skin.Plaster), black = paint(0x191a1a, Skin.Paint, 0.7), bronze = paint(0x565d57, Skin.Metal), steel = paint(0x8e9294, Skin.Metal), plank = paint(0xa08c70);
const edge = paint(0xa5a096, Skin.Stone), tread = paint(0x77736c, Skin.Stone), earth = paint(0x5a5040, Skin.Stone), leaf = paint(0x66703f, Skin.Rubble), leaf2 = paint(0x7a6a45, Skin.Rubble), pale = paint(0x8f9a80, Skin.Rubble);

const F = side(at(0, 0), at(W, 0), G), NW = side(at(0, L), at(0, 0), G), SE = side(at(W, 0), at(W, L), G), NE = side(at(W, L), at(0, L), G);
type Mesh = Builder['main'];
const box = (m: Mesh, s0: number, s1: number, b0: number, b1: number, y0: number, y1: number, p = white, open = '') => m.box(F, s0, s1, h(y0), h(y1), -b1, -b0, p, open);

/** Dark milky panes (kind -4 of src/glass.ts) behind a light lattice. `head`: top of the panes at a place. */
function lattice(b: Builder, f: Frame, s0: number, s1: number, v0: number, head: (s: number) => number, cols: number, rows: number, d: number, post = 0.13, thin = 1) {
  const w = (s1 - s0) / cols, high = Math.max(head(s0), head(s1), head((s0 + s1) / 2)) - v0;
  for (let i = 0; i < cols; i++) {
    const a = s0 + i * w, z = a + w, m = (a + z) / 2, q: P2[] = [[a, v0], [z, v0], [z, head(z)], [m, head(m)], [a, head(a)]];
    b.panes.add(f, q, d, [m, v0 + high / 2, w / 2, high / 2], [w, high, 4, 1], i * 7.3 + s0, -4, 22);
    if (i) b.main.box(f, a - post, a + post, v0, head(a), d, d + 0.16, bar, 'tb');
    for (let k = 1; k <= thin; k++) { const x = a + w * k / (thin + 1); b.fine.box(f, x - 0.035, x + 0.035, v0, head(x), d, d + 0.07, bar, 'tb'); }
  }
  for (let r = 1; r < rows; r++) { const v = v0 + high * r / rows; let a = s0, z = s1; while (a < z && head(a) < v) { a += 0.2; z -= 0.2; } if (z - a > 0.5) b.fine.box(f, a, z, v - 0.05, v + 0.05, d, d + 0.08, bar, 'lr'); }
}

const EAVE = 423.1, RIDGE = 424.4, MID = 7.2, under = (s: number) => EAVE - 0.3 + (RIDGE - EAVE) * (1 - Math.abs(s - MID) / 8.8);

const hall: Step = b => {
  // Long sides: eight fields between white piers. Two at the far end are glazed over the full height, five have a band of windows, the first has none.
  const w = L / 8;
  for (const f of [NW, SE]) {
    const holes: Hole[] = []; let glass: (() => void)[] = [];
    for (let i = 0; i < 8; i++) {
      const k = f === NW ? 7 - i : i, a = i * w + 0.32, z = (i + 1) * w - 0.32; // k counts from the front
      if (k > 5) { holes.push({ at: rect(a, z, h(413.55), h(422.2)), deep: 0.3, edge: reveal }); glass.push(() => lattice(b, f, a, z, h(413.55), () => h(422.2), 3, 15, -0.3)); continue; }
      holes.push({ at: rect(a, z, h(414.6), h(k ? 420.45 : 422.2)), deep: 0.12, back: clad, edge: reveal });
      if (k) { holes.push({ at: rect(a, z, h(420.75), h(422.2)), deep: 0.25, edge: reveal }); glass.push(() => lattice(b, f, a, z, h(420.75), () => h(422.2), 3, 4, -0.25)); }
      else holes.push({ at: rect(a, z, h(407), h(413.9)), deep: 0.12, back: grey, edge: reveal });
    }
    b.wall(f, rect(0, L, LOW, h(EAVE - 0.05)), holes, 0, white, CLEAN); for (const g of glass) g();
    // Piers stand a little out of the wall; a moulding below the eaves; a downpipe at every second pier.
    for (let i = 0; i <= 8; i++) b.main.box(f, Math.max(0, i * w - 0.2), Math.min(L, i * w + 0.2), LOW, h(422.35), 0, 0.12, white, 'b');
    b.main.box(f, -0.3, L + 0.3, h(422.55), h(EAVE), 0, 0.35, white, 't');
    for (let i = 0; i <= 8; i += 2) { const s = f === NW ? Math.min(L - 0.12, Math.max(0.12, i * w)) : Math.min(L - 0.12, Math.max(0.12, i * w)); b.fine.pipe([f.at(s, h(EAVE - 0.05), 1.35), f.at(s, h(422.1), 0.24), f.at(s, h(413.2), 0.24)], 0.07, dark, 6); }
  }
  const small: P2 = [L - 2.7, L - 1.6]; b.main.box(NW, small[0] - 0.08, small[1] + 0.08, h(411.3), h(412.5), -0.12, 0.0, reveal, ''); b.pane(NW, rect(small[0], small[1], h(411.4), h(412.4)), 0.01, { kind: -2 });

  // Front with the tall window; the wall behind it is a guess with one plain field.
  const gable = (l: boolean): P2[] => [[0, LOW], [W, LOW], [W, h(under(l ? W : 0))], [l ? MID : W - MID, h(under(MID))], [0, h(under(l ? 0 : W))]];
  const S0 = 3.95, S1 = 11.05, sill = h(413.3), head = (s: number) => h(422.05) + 0.75 * (1 - ((s - 7.5) / 3.55) ** 2), curve: P2[] = Array.from({ length: 11 }, (_, i): P2 => { const s = S1 - i * (S1 - S0) / 10; return [s, head(s)]; });
  b.wall(F, gable(true), [{ at: [[S0, sill], [S1, sill], ...curve], deep: 0.45, edge: reveal }, { at: rect(4.4, 10.6, h(410.25), h(412.35)), deep: 0.6, edge: reveal, back: wood },
    { at: [[0.75, h(407)], [3.2, h(407)], [3.2, h(422.55)], [0.75, h(422.25)]], deep: 0.1, back: cream, edge: reveal }, { at: [[11.8, h(407)], [14.25, h(407)], [14.25, h(422.25)], [11.8, h(422.55)]], deep: 0.1, back: cream, edge: reveal }], 0, white, CLEAN);
  lattice(b, F, S0, S1, sill, head, 5, 16, -0.45, 0.17);
  for (const [s0, s1] of [[0, 0.4], [3.35, 3.75], [11.25, 11.65], [14.6, W]]) b.main.box(F, s0, s1, LOW, h(422.3), 0, 0.15, white, 'b');
  for (let i = 1; i < 10; i++) b.fine.quad(F, [...grow(curve[i - 1], 0), 0.06], [...grow(curve[i - 1], 0.3), 0.06], [...grow(curve[i], 0.3), 0.06], [...grow(curve[i], 0), 0.06], white);
  for (const s of [4.7, 6.7, 8.4]) for (const e of [0, 0.95]) { b.pane(F, rect(s + e, s + e + 0.75, h(410.6), h(412.2)), -0.58); }
  b.wall(NE, gable(false), [{ at: rect(1, W - 1, h(414.6), h(422.2)), deep: 0.12, back: clad, edge: reveal }], 0, white, CLEAN);

  // Very low roof: dark upper sheet, white soffit a little further in, as wide as in the survey.
  const s0 = -1.6, s1 = 16, b0 = -1.35, b1 = 42.55;
  const plane = (s: number, i: number, drop: number): V3[] => [lift(at(s + (s < MID ? i : -i), b0 + i), EAVE - drop), lift(at(MID, b0 + i), RIDGE - drop), lift(at(MID, b1 - i), RIDGE - drop), lift(at(s + (s < MID ? i : -i), b1 - i), EAVE - drop)];
  for (const s of [s0, s1]) { slab(b, plane(s, 0, 0), 0.12, roof, dark); slab(b, plane(s, 0.14, 0.12), 0.16, white, white); }
  wheel(b, at(MID, b0 + 0.6), RIDGE, 0.62, F);
};
/** Point of the window's head moved outwards by r. */
const grow = ([s, v]: P2, r: number): P2 => [7.5 + (s - 7.5) * (1 + r / 5), v + r];

/** Cross in a wheel on a short post. */
function wheel(b: Builder, [x, z]: P2, y: number, r: number, f: Frame) {
  const c: V3 = [x, y + r + 0.45, z], p = (a: number): V3 => [c[0] + f.r[0] * r * Math.cos(a), c[1] + r * Math.sin(a), c[2] + f.r[1] * r * Math.cos(a)], n: V3 = [f.n[0], 0, f.n[1]], m = b.main, t = 0.09;
  for (let i = 0; i < 20; i++) m.beam(p(i / 10 * Math.PI), p((i + 1) / 10 * Math.PI), t, t * 0.8, n, dark);
  m.beam([x, y - 0.2, z], [x, c[1] + r * 1.22, z], t * 1.3, t, n, dark); const o = r * 1.22; m.beam([x - f.r[0] * o, c[1], z - f.r[1] * o], [x + f.r[0] * o, c[1], z + f.r[1] * o], t, t * 1.3, n, dark);
}

const T: P2[] = [[669.6, 240.3], [672.9, 241.7], [674.3, 238.2], [671.0, 236.8]]; // west, south, east, north corner
const tower: Step = b => {
  const m = b.main, S = side(T[0], T[1], G), wide = 3.58, deep = 3.78, B = (s0: number, s1: number, d0: number, d1: number, y0: number, y1: number, p: Paint, open = '') => m.box(S, s0, s1, h(y0), h(y1), -d1, -d0, p, open);
  const N = side(T[2], T[3], G), sill = 434.7, topY = 448.6, peak = (s: number) => 449.5 - Math.abs(s / wide - 0.5) * 0.4;
  // Two slabs along the long sides, thicker at their ends, so that a strip of white frames both the panels and the opening.
  for (const s of [0, wide - 0.3]) { B(s, s + 0.3, 0, deep, 406, topY + 0.3, concrete, 'b'); }
  for (const s of [0.3, wide - 0.52]) for (const d of [0.12, deep - 0.34]) B(s, s + 0.22, d, d + 0.22, 406, topY, concrete, 'tb');
  for (const [f, sg] of [[S, 1], [N, -1]] as const) {
    // Panels with their joints and pairs of small holes, set back between the slabs; above them the beam with its lightly arched underside.
    m.box(f, 0.5, wide - 0.5, LOW, h(sill), -0.5, -0.3, concrete, 'b');
    for (let y = 419.0; y < sill - 1; y += 3.9) { b.fine.box(f, 0.52, wide - 0.52, h(y), h(y) + 0.05, -0.3, -0.285, black); if (y > 419) continue; }
    for (const y of [420.3, 424.2, 428.1]) for (const e of [0, 0.85]) b.fine.box(f, wide / 2 - 0.06, wide / 2 + 0.06, h(y) + e, h(y) + e + 0.12, -0.3, -0.28, black);
    b.prism(f, [[0.3, h(topY + 0.5)], [0.3, h(447.85)], [1.1, h(448.1)], [wide / 2, h(448.2)], [wide - 1.1, h(448.1)], [wide - 0.3, h(447.85)], [wide - 0.3, h(topY + 0.5)]].reverse() as P2[], -0.4, -0.06, concrete);
    if (sg > 0) { B(wide / 2 - 0.55, wide / 2 + 0.55, -0.35, 0.3, 433.5, 434.75, concrete); b.fine.box(f, wide / 2 - 0.55, wide / 2 - 0.42, h(433.6), h(434.7), 0.35, 0.36, black); }
  }
  // Long sides: grey panels between white edges.
  for (const f of [side(T[3], T[0], G), side(T[1], T[2], G)]) { b.plate(f, rect(0.42, deep - 0.42, h(410), h(448.4)), 0.012, shade); for (let y = 419.0; y < 435; y += 3.9) b.fine.box(f, 0.44, deep - 0.44, h(y), h(y) + 0.05, 0.012, 0.025, black); }
  // Inside of the open part, five floors of planks and as many bells, the heaviest at the bottom.
  for (const s of [0.302, wide - 0.302]) m.quad(S, ...(s < 1 ? [[s, h(sill), -deep + 0.3], [s, h(sill), -0.3], [s, h(topY), -0.3], [s, h(topY), -deep + 0.3]] : [[s, h(sill), -0.3], [s, h(sill), -deep + 0.3], [s, h(topY), -deep + 0.3], [s, h(topY), -0.3]]) as [V3, V3, V3, V3], { ...shade, ao: 0.62 });
  for (let i = 0; i < 5; i++) {
    const y = 435 + i * 2.62, r = 0.86 - i * 0.09, k = r / 0.72, c = S.at(wide / 2, 0, -deep / 2), v = y + 0.62;
    B(0.3, wide - 0.3, 0.55, deep - 0.55, y - 0.16, y, plank); B(0.3, wide - 0.3, 0.5, 0.6, y - 0.24, y + 0.03, steel); B(0.3, wide - 0.3, deep - 0.6, deep - 0.5, y - 0.24, y + 0.03, steel);
    b.lathe(c[0], c[2], [[r, v], [r * 0.97, v + 0.08 * k], [r * 0.78, v + 0.35 * k], [r * 0.62, v + 0.75 * k], [r * 0.55, v + 1.02 * k], [r * 0.4, v + 1.14 * k], [0, v + 1.2 * k]], 14, bronze, 0, true); b.lathe(c[0], c[2], [[0, v + 0.1], [r * 0.93, v + 0.03]], 14, black, 0, false);
    const t = v + 1.2 * k; B(0.3, wide - 0.3, deep / 2 - 0.12, deep / 2 + 0.12, t - 0.02, t + 0.2, steel); B(wide - 0.95, wide - 0.72, deep / 2 - 0.75, deep / 2 - 0.5, y, y + 0.95, bar);
  }
  // Thin roof plate, its ridge across the open sides, its rims a little raised.
  const R = (s: number, d: number): P2 => { const p = S.at(s, 0, -d); return [p[0], p[2]]; }, e = 0.65;
  for (const s of [-e, wide + e]) { const q = (i: number, drop: number) => { const x = s < 0 ? s + i : s - i; return [lift(R(x, -e + i), 449.5 - drop), lift(R(wide / 2, -e + i), 449.72 - drop), lift(R(wide / 2, deep + e - i), 449.72 - drop), lift(R(x, deep + e - i), 449.5 - drop)]; }; slab(b, q(0, 0), 0.09, roof, dark); slab(b, q(0.08, 0.09), 0.16, concrete, concrete); }
  for (const s of [-e, wide + e - 0.1]) B(s, s + 0.1, -e, deep + e, 449.45, 449.62, dark, 'b');
  B(0.2, wide - 0.2, 0.1, deep - 0.1, topY, peak(0.5), concrete, 'tb'); wheel(b, R(wide / 2, 0.4), 449.7, 0.62, S);
};

/** Low parts around the hall that the photo does not show: walls and roofs of the survey, with a dark edge along the roofs. */
const low = (house: 'hall' | 'tower'): Step => (b, model) => {
  const mid = (t: Tri): P2 => { const x = (t[0][0] + t[1][0] + t[2][0]) / 3 - O[0], z = (t[0][2] + t[1][2] + t[2][2]) / 3 - O[1]; return [x * U[0] + z * U[1], x * V[0] + z * V[1]]; };
  const mine = (t: Tri) => { if (top(t) > 414.6) return false; const [s, q] = mid(t); if (house === 'tower') return !inParish(t); return q > 1 && !(s < 0.4 && q < 25.6) && !(s > 0.1 && s < W - 0.1 && q < L - 0.1); };
  b.keep(model.walls, white, mine); b.keep(model.roofs, roof, mine);
  // Dark edge along the free ends of these roofs.
  const count = new Map<string, [V3, V3, number]>(), key = (p: V3) => p.map(a => a.toFixed(1)).join();
  for (const t of model.roofs) if (mine(t)) t.forEach((p, i) => { const q = t[(i + 1) % 3], k = [key(p), key(q)].sort().join('|'), o = count.get(k); if (o) o[2]++; else count.set(k, [p, q, 1]); });
  for (const [p, q, n] of count.values()) if (n === 1 && Math.hypot(p[0] - q[0], p[2] - q[2]) > 1.2) b.main.beam([p[0], p[1] - 0.12, p[2]], [q[0], q[1] - 0.12, q[2]], 0.1, 0.28, [0, 1, 0], dark);
};

// --- parish house ---------------------------------------------------------------------------

const P0: P2 = [643.5, 254.5], PU: P2 = [0.951, 0.308], PV: P2 = [0.308, -0.951], pq = (p: number, q: number): P2 => [P0[0] + PU[0] * p + PV[0] * q, P0[1] + PU[1] * p + PV[1] * q];
const inParish = (t: Tri) => { const x = (t[0][0] + t[1][0] + t[2][0]) / 3 - P0[0], z = (t[0][2] + t[1][2] + t[2][2]) / 3 - P0[1], p = x * PU[0] + z * PU[1], q = x * PV[0] + z * PV[1]; return p < 11.45 && q < 16.7 || p < 14.7 && q >= 16.7 && q < 25.8; };
const PF = side(pq(0, 0), pq(1, 0), G), TOP = 413.2;

const parish: Step = b => {
  const m = b.main, i = 0.9, Q = (p0: number, p1: number, q0: number, q1: number, y0: number, y1: number, p = white, open = '', n = m) => n.box(PF, p0, p1, h(y0), h(y1), -q1, -q0, p, open);
  const windows: [number, number, number, number][] = [[2.5, 3.9, 410.25, 411.65], ...[7.3, 9.35, 11.4, 13.45, 15.5].map((q): [number, number, number, number] => [q, q + 1.35, 410.5, 411.5])];
  const end = 25.6 - i, west = side(pq(i, end), pq(i, i), G), l = end - i;
  b.wall(west, rect(0, l, h(409.05), h(412.95)), [...windows.map(([a, z, y0, y1]): Hole => ({ at: rect(end - z, end - a, h(y0), h(y1)), deep: 0.22, edge: reveal, glass: { bars: 2, rows: 1 }, sill: true }))], 0, white, CLEAN);
  const south = side(pq(i, i), pq(11.35 - i, i), G), sl = 11.35 - 2 * i; b.wall(south, rect(0, sl, h(409.05), h(412.95)), [], 0, white, CLEAN);
  // Plinth set back a little, with a few cellar windows.
  b.main.box(west, 0, l - 0.2, LOW, h(409.05), -0.4, -0.2, grey, 'tb'); b.main.box(south, 0.2, sl, LOW, h(409.05), -0.4, -0.2, grey, 'tb'); b.face([lift(pq(i, i), 409.05), lift(pq(i, end), 409.05), lift(pq(i + 0.5, end), 409.05), lift(pq(i + 0.5, i), 409.05)], { ...white, ao: 0.6 }); b.face([lift(pq(i, i), 409.05), lift(pq(i, i + 0.5), 409.05), lift(pq(11.35 - i, i + 0.5), 409.05), lift(pq(11.35 - i, i), 409.05)], { ...white, ao: 0.6 });
  for (const s of [l - 1.4, l - 2.7, l - 4]) b.pane(west, rect(s, s + 1, h(408.3), h(408.85)), -0.18);
  // Long pale relief: a light rough panel, nothing more.
  b.main.box(south, 0.02, 3.8, h(410.3), h(411.12), 0, 0.13, paint(0xe2ded3, Skin.Stone));
  // Sides towards the forecourt and the north, a guess.
  b.wall(side(pq(11.35 - i, i), pq(11.35 - i, 16.8), G), rect(0, 15.9, LOW, h(412.95)), [3, 6.4, 9.8].map((s): Hole => ({ at: rect(s, s + 1.8, h(410.3), h(412)), deep: 0.2, edge: reveal, glass: { bars: 2 }, sill: true })), 0, white, CLEAN);
  b.wall(side(pq(14.6 - i, 16.8 + i), pq(14.6 - i, end), G), rect(0, end - 16.8 - i, LOW, h(412.95)), [], 0, white, CLEAN); b.wall(side(pq(14.6 - i, end), pq(i, end), G), rect(0, 14.6 - 2 * i, LOW, h(412.95)), [1.5, 5, 8.5].map((s): Hole => ({ at: rect(s, s + 1.6, h(410.3), h(411.8)), deep: 0.2, edge: reveal, glass: { bars: 2 }, sill: true })), 0, white, CLEAN);
  // Flat roof: grey sheet with a dark rim over a white fascia, light soffit.
  for (const [p1, q0, q1] of [[11.35, 0, 16.7], [14.6, 16.7, 25.6]]) { Q(0, p1, q0, q1, TOP - 0.1, TOP, dark, 't'); Q(0, p1, q0, q1, TOP - 0.02, TOP, roof, 'lrfb'); Q(0.08, p1 - 0.08, q0 + 0.08, q1 - 0.08, TOP - 0.32, TOP - 0.1, white, 't'); }
  b.fine.pipe([west.at(l - 4.75, h(412.9), 0.75), west.at(l - 4.75, h(412.55), 0.1), west.at(l - 4.75, h(408.6), 0.1)], 0.06, steel, 6);
};

// --- low parts seen in the photo ------------------------------------------------------------

/** Strip along the north-west side of the hall, canopy before the front, glazed doors of the link. */
const strip: Step = b => {
  const m = b.main, s0 = -3.4, b0 = 4.2, b1 = 25.3, y = 412.95;
  box(m, s0, 0, b0, b1, y - 0.24, y, dark, 'tr'); box(m, s0, 0, b0, b1, y - 0.03, y, roof, 'lrfb'); box(m, s0 + 0.1, 0, b0 + 0.1, b1, y - 0.36, y - 0.24, white, 't');
  const out = side(at(s0 + 0.6, b1), at(s0 + 0.6, b0 + 0.6), G), l = b1 - b0 - 0.6, end = side(at(s0 + 0.6, b0 + 0.6), at(0, b0 + 0.6), G), tall = (s: number, w = 0.75): Hole => ({ at: rect(s, s + w, h(410.7), h(412.4)), deep: 0.18, edge: reveal, glass: { bars: 2, rows: 5 } });
  b.wall(out, rect(0, l, LOW, h(y - 0.3)), [2.2, 6.6, 8, 12.2, 17.2].map(s => tall(s)), 0, white, CLEAN); b.wall(end, rect(0, 2.8, LOW, h(y - 0.3)), [], 0, white);
  // Canopy: white slab with a thin dark rim on slim posts.
  const [c0, c1, d0, d1] = CANOPY; box(m, c0, c1, d0, d1, 412.4, 412.94, white); box(m, c0 - 0.06, c1 + 0.06, d0 - 0.06, d1, 412.94, 413, dark); box(m, c0, c1, d0, d1, 413, 413.02, roof, 'blrf');
  for (const [s, q] of POSTS) { const [x, z] = at(s, q); b.lathe(x, z, [[0.11, 406], [0.11, 412.42]], 10, white, 0, true); }
  // Two steps before the doors.
  for (let i = 0; i < 2; i++) box(m, 4 - i * 0.35, 11 + i * 0.35, -1.5 - i * 0.35, 0, 406, 410.25 - i * 0.14, tread, 'b');
  // Link: brown doors between glass, set on the surveyed wall.
  const k = side([661.3, 242.6], [678.4, 251.2], G), d = -0.55, foot = h(b.foot([661.3, 242.6], [678.4, 251.2])); 
  m.box(k, 6.6, 14.2, foot - 0.4, foot + 2.75, d, d + 0.06, white, 'b'); for (let i = 0; i < 6; i++) { const a = 6.8 + i * 1.22, door = i === 2 || i === 3; b.pane(k, rect(a + 0.1, a + 1.12, foot + (door ? 0.25 : 0.1), foot + 2.05), d + 0.1); b.pane(k, rect(a + 0.06, a + 1.16, foot + 2.15, foot + 2.6), d + 0.1); m.box(k, a - 0.05, a + 0.05, foot, foot + 2.65, d, d + 0.16, wood, 'tb'); if (door) m.box(k, a, a + 1.22, foot, foot + 0.25, d, d + 0.14, wood, 'b'); }
  m.box(k, 6.75, 14.1, foot + 2.05, foot + 2.15, d, d + 0.16, wood); for (const s of [2.4, 3.7]) { b.pane(k, rect(s, s + 0.8, foot + 0.5, foot + 2.2), d + 0.03); b.fine.box(k, s - 0.08, s, foot + 0.4, foot + 2.3, d, d + 0.08, reveal); b.fine.box(k, s + 0.8, s + 0.88, foot + 0.4, foot + 2.3, d, d + 0.08, reveal); }
};
/** s0, s1, b0, b1 of the canopy, and its posts; the same numbers stand in dev/solids.py. */
const CANOPY = [2.4, 12.1, -9.6, 0] as const, POSTS: P2[] = [[3, -9], [11.5, -9], [3, -4.6], [11.5, -4.6]];

// --- forecourt ------------------------------------------------------------------------------

/** Front edge of the planted wall, from the street to the forecourt; it is BED deep. */
const A0: P2 = [646.9, 258.9], A1: P2 = [657.2, 263.5], BED = 1.5, POLES: P2[] = [[655.5, 259.2], [659.5, 259.6], [664, 260.3]], LAMPS: [number, number, number][] = [[662.7, 262.9, 4], [664.2, 269.6, 3]];
const court: Step = b => {
  const m = b.main, fine = b.fine, g = (p: P2) => b.ground(...p) - G;
  const bush = ([x, z]: P2, y: number, r: number, tall: number, p: Paint) => b.lathe(x, z, [[r * 0.6, y - 0.1], [r, y + tall * 0.35], [r * 0.7, y + tall * 0.8], [0, y + tall]], 8, p, x, true);
  /** Bed in a low wall: front from a to c, `deep` metres behind it, `up` above the highest ground. */
  const bed = (a: P2, c: P2, deep: number, up: number, n: number, r: number, plants: Paint[]) => {
    const f = side(a, c, G), l = Math.hypot(c[0] - a[0], c[1] - a[1]), t = 0.16, spot = (s: number, d: number): P2 => { const q = f.at(s, 0, d); return [q[0], q[2]]; };
    const y = Math.max(...[0, l / 2, l].flatMap(s => [0, -deep].map(d => g(spot(s, d))))) + up;
    for (const [s0, s1, d0, d1] of [[0, l, -t, 0], [0, l, -deep, t - deep], [0, t, t - deep, -t], [l - t, l, t - deep, -t]]) m.box(f, s0, s1, LOW, y, d0, d1, edge, 'b');
    m.quad(f, [l, LOW, -deep], [0, LOW, -deep], [0, y, -deep], [l, y, -deep], edge); m.quad(f, [t, y - 0.08, -t], [l - t, y - 0.08, -t], [l - t, y - 0.08, t - deep], [t, y - 0.08, t - deep], earth);
    for (let i = 0; i < n; i++) bush(spot((i + 0.5) * l / n, -deep / 2 + 0.22 * Math.sin(i * 5.1)), G + y - 0.05, Math.min(deep / 2, r * (1 + 0.2 * Math.sin(i * 3.7))), r * (1.15 + 0.3 * Math.sin(i * 2.3)), plants[i % plants.length]);
    return y;
  };
  const y = bed(A0, A1, BED, 0.35, 15, 0.46, [leaf, leaf2, leaf]);
  bed(pq(5.6, -1), pq(10.8, -1), 1.6, 0.3, 7, 0.45, [leaf2, leaf]); // before the parish house
  bed(at(-3.5, -6.8), at(1.9, -6.8), 3, 0.12, 0, 0, []); for (let i = 0; i < 16; i++) { const p = at(-3 + (i % 8) * 0.63, -6.1 + Math.floor(i / 8) * 1.6); bush(p, b.ground(...p) + 0.2, 0.42, 0.45, pale); }
  for (let i = 0; i < 9; i++) { const p = at(-3.75, 6 + i * 1.65); bush(p, b.ground(...p), 0.55 + 0.12 * Math.sin(i * 2.9), 0.85 + 0.2 * Math.sin(i * 1.7), i % 3 ? leaf : pale); }
  // Steps up beside the parish house, with a rail.
  const s0 = 2.4, foot = b.foot(pq(2.4, -0.3), pq(5.5, -0.3)); for (let i = 0; i < 4; i++) m.box(PF, s0 + i * 0.36, 5.4, LOW, foot - G + 0.17 * (i + 1), -0.6, 0.8, tread, 'b');
  fine.pipe([PF.at(s0, foot - G, 0.7), PF.at(s0, foot - G + 0.95, 0.7), PF.at(s0 + 1.4, foot - G + 1.6, 0.7), PF.at(5.3, foot - G + 1.6, 0.7), PF.at(5.3, foot - G + 0.6, 0.7)], 0.03, steel, 5);
  // Broad steps of the forecourt: flat treads that follow the ground, so that the bicycle rolls over them.
  const row = (p: P2, q: P2, n: number, wide: number) => { const f = side(p, q, G), l = Math.hypot(q[0] - p[0], q[1] - p[1]) / n; for (let i = 0; i < n; i++) { const c = f.at((i + 0.5) * l, 0, 0), v = b.ground(c[0], c[2]) - G; m.box(f, i * l, (i + 1) * l, v - 0.2, v + 0.07, -wide / 2, wide / 2, tread, 'b'); } };
  for (let i = 0; i < 3; i++) row([658.2 + i * 0.62, 263.6 - i * 0.27], [661.6 + i * 0.62, 271.6 - i * 0.27], 8, 0.36);
  for (let i = 0; i < 7; i++) row(at(-3.2 + i * 0.8, -3.2), at(-3.2 + i * 0.8, -0.9), 3, 0.4);
  // Three tall poles without flags, lamps.
  for (const p of POLES) { const v = b.ground(...p); b.lathe(...p, [[0.09, v - 0.2], [0.05, v + 9.4], [0.09, v + 9.42], [0.09, v + 9.52], [0, v + 9.55]], 8, white, 0, true); }
  for (const [x, z, high] of LAMPS) { const v = b.ground(x, z); b.lathe(x, z, [[0.05, v - 0.2], [0.04, v + high - 0.25]], 6, steel, 0, true); if (high > 3.5) b.lathe(x, z, [[0.1, v + high - 0.3], [0.12, v + high - 0.12], [0.42, v + high - 0.08], [0.1, v + high + 0.06], [0, v + high + 0.07]], 12, white, 0, true); else b.lathe(x, z, [[0.06, v + high - 0.3], [0.17, v + high - 0.18], [0.19, v + high - 0.06], [0.12, v + high + 0.08], [0, v + high + 0.12]], 10, white, 0, true); }
  // Notice boards with blank sheets, a blank white board in the bed, the hydrant.
  const n = side(BOARDS[0], BOARDS[1], G), v = g(BOARDS[0]);
  for (const s of [0, 1.3]) { m.box(n, s, s + 1.2, v + 0.85, v + 1.75, -0.05, 0.05, steel); m.quad(n, [s + 1.2, v + 0.85, -0.05], [s, v + 0.85, -0.05], [s, v + 1.75, -0.05], [s + 1.2, v + 1.75, -0.05], steel); fine.box(n, s + 0.06, s + 1.14, v + 0.91, v + 1.69, 0.05, 0.06, plank, 'b'); for (const [a, c, w, t] of [[0.12, 1.3, 0.24, 0.33], [0.42, 1.25, 0.24, 0.33], [0.75, 1.36, 0.32, 0.24], [0.2, 0.96, 0.32, 0.24], [0.68, 0.95, 0.24, 0.33]]) fine.box(n, s + a, s + a + w, v + c, v + c + t, 0.06, 0.065, white); }
  for (const s of [0.05, 1.25, 2.45]) m.box(n, s - 0.04, s + 0.04, v - 0.3, v + 1.8, -0.04, 0.04, steel, 'b');
  const w = side(A0, A1, G); m.box(w, 6.6, 7.7, y + 0.35, y + 1.3, -0.8, -0.76, white); m.quad(w, [7.7, y + 0.35, -0.8], [6.6, y + 0.35, -0.8], [6.6, y + 1.3, -0.8], [7.7, y + 1.3, -0.8], white); for (const s of [6.65, 7.65]) m.box(w, s - 0.04, s + 0.04, y - 0.2, y + 1.3, -0.85, -0.8, steel, 'b');
  const [hx, , hz] = w.at(1.2, 0, 0.45), k = b.ground(hx, hz); b.lathe(hx, hz, [[0.13, k - 0.1], [0.13, k + 0.55], [0.18, k + 0.57], [0.18, k + 0.75], [0.1, k + 0.9], [0, k + 0.93]], 10, paint(0x2f7fb8, Skin.Paint), 0, true);
};
/** Ends of the two notice boards. */
const BOARDS: P2[] = [[664.9, 266.2], [664.7, 268.7]];

export const marien: Step[] = [hall, low('hall'), strip, court];
export const marienTower: Step[] = [tower, parish, low('tower')];
