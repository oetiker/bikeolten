/**
 * The old main building of the Kantonsspital: a long white house of three parts with brown hipped roofs. Roofs and outlines come from
 * swissBUILDINGS3D; axes and rows of windows, loggias, ledges, the curved gable, dormers and balconies were measured in one aerial photo from the south
 * whose camera was solved against the survey (dev/photo, letter y; median 0.5 pixels, about 6 cm). Guessed, because no photo shows them: all windows
 * towards the north, east and west, and the glazed terrace of the western part, which stands behind trees.
 */
import { type Paint, Skin } from './facade';
import { type Builder, type Hole, type Model, type P2, type Tri, rect, side, span, top, within } from './town-buildings';

/** Own copy: see src/hospital.ts. */
const paint = (color: number, skin = Skin.Plaster, ao = 1): Paint => ({ color, skin, ao });

/** Corner of the middle part; s runs along the south front to the east, d out of it to the south. */
const O: P2 = [-47.4, -576.4], at = (s: number, d: number): P2 => [O[0] + 0.991 * s - 0.1342 * d, O[1] + 0.1342 * s + 0.991 * d], SOUTH = side(at(0, 0), at(1, 0), 0);
/** Sill and head above sea: attic, upper floor, middle floor, ground floor, cellar. */
const A: P2 = [409.05, 411.15], B: P2 = [404.9, 407.05], C: P2 = [400.8, 403.3], CELLAR: P2 = [398.55, 399.5], ATTIC: P2 = [413.5, 414.45];
const WHITE = paint(0xeceae4), TRIM = paint(0xe2dfd7), TILES = paint(0x6b6059, Skin.Roof), MOSSY = paint(0x5b574d, Skin.Roof), SLATE = paint(0x48545a, Skin.Stone), GREY = paint(0x8f918d, Skin.Stone), DARK = paint(0x2c3032, Skin.Paint),
  STEEL = paint(0x9ba0a0, Skin.Metal), BLIND = paint(0x8d918f, Skin.Smooth);

/** Windows of two wings at the given axes; about every seventh has its shutter down. */
const windows = (axes: number[], [v0, v1]: P2, half = 0.52): Hole[] => axes.map((s): Hole => {
  const small = v1 - v0 < 1.5, shut = !small && Math.abs(Math.round(s * 7 + v0 * 3)) % 7 === 2;
  return { at: rect(s - half, s + half, v0, v1), deep: 0.22, sill: !small, ...(shut ? { back: BLIND } : { glass: { bars: 2, rows: small ? 1 : 2 } }) };
});
/** Band of roof tiles that runs round a wall between two storeys. */
function skirt(b: Builder, s0: number, s1: number, d: number, low = 412.45, high = 413.05) {
  const { main } = b;
  main.quad(SOUTH, [s0, low, d + 0.95], [s1, low, d + 0.95], [s1, high, d - 0.02], [s0, high, d - 0.02], TILES); main.box(SOUTH, s0, s1, low - 0.14, low, d, d + 0.97, TRIM);
}
/** Dormer with a small roof; face at depth d, from v0 to v1, ridge at `tip`, its roof runs back to `end`. */
function dormer(b: Builder, s: number, half: number, d: number, v0: number, v1: number, tip: number, end: number, roof: Paint, wall: Paint) {
  const { main } = b, w = half + 0.12, p = (x: number, v: number, q: number) => SOUTH.at(s + x, v, q);
  b.wall(SOUTH, [[s - half, v0], [s + half, v0], [s + half, v1], [s, tip - 0.12], [s - half, v1]], [{ at: rect(s - half + 0.2, s + half - 0.2, v0 + 0.12, v1 - 0.05), deep: 0.08, glass: { bars: 2 } }], d, wall);
  main.box(SOUTH, s - half, s + half, v0, v1, end, d - 0.01, wall, 'lr');
  b.face([p(-w, v1 - 0.06, d + 0.15), p(0, tip, d + 0.15), p(0, tip, end), p(-w, v1 - 0.06, end)].reverse(), roof); b.face([p(w, v1 - 0.06, d + 0.15), p(0, tip, d + 0.15), p(0, tip, end), p(w, v1 - 0.06, end)], roof);
}
/** Wide low dormer with a flat roof, on the parts between the main blocks. */
function box(b: Builder, s0: number, s1: number, d: number, axes: number[]) {
  b.wall(SOUTH, rect(s0, s1, 412.9, 414.35), windows(axes, [413.3, 414.15], 0.4), d, WHITE); b.main.box(SOUTH, s0, s1, 412.9, 414.35, d - 4.5, d - 0.01, WHITE, 'lr');
  b.main.quad(SOUTH, [s0 - 0.2, 414.35, d + 0.35], [s1 + 0.2, 414.35, d + 0.35], [s1 + 0.2, 415.7, d - 4.3], [s0 - 0.2, 415.7, d - 4.3], SLATE); b.main.box(SOUTH, s0 - 0.2, s1 + 0.2, 414.22, 414.35, d, d + 0.35, SLATE);
}
/** Balcony on slim steel posts with a rail of upright bars. */
function balcony(b: Builder, s0: number, s1: number, d0: number, d1: number, floor: number, foot: number, posts: number, head: number) {
  const { main, fine } = b;
  main.box(SOUTH, s0, s1, floor - 0.22, floor, d0, d1, GREY); main.box(SOUTH, s0, s1, floor + 0.95, floor + 1.02, d1 - 0.07, d1, STEEL);
  for (const s of [s0, s1 - 0.06]) main.box(SOUTH, s, s + 0.06, floor + 0.95, floor + 1.02, d0, d1, STEEL);
  const n = Math.round((s1 - s0) / 0.16); for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0 - 0.03) * i / n; fine.box(SOUTH, s, s + 0.03, floor, floor + 0.95, d1 - 0.05, d1 - 0.02, STEEL, 'lr'); }
  for (let i = 0; i <= posts; i++) { const s = s0 + (s1 - s0 - 0.12) * i / posts; main.box(SOUTH, s, s + 0.12, foot, head, d1 - 0.14, d1 - 0.02, STEEL, 'lr'); }
}
/** Windows laid on a wall of the survey that no photo shows. */
function plain(b: Builder, a: P2, c: P2, rows: P2[], step = 2.9) {
  const f = side(a, c, 0), l = span(a, c), n = Math.max(1, Math.floor((l - 0.6) / step)), low = b.foot(a, c) + 0.4;
  for (const [v0, v1] of rows) if (v0 > low) for (let i = 0; i < n; i++) { const s = (i + 0.5) * l / n; b.pane(f, rect(s - 0.5, s + 0.5, v0, v1), 0.035, {}); b.fine.box(f, s - 0.62, s + 0.62, v0 - 0.14, v0, 0, 0.12, TRIM); b.fine.box(f, s - 0.035, s + 0.035, v0, v1, 0.035, 0.07, TRIM, 'lr'); }
}
const ledges = (b: Builder, s0: number, s1: number, d: number, vs: number[]) => { for (const v of vs) b.main.box(SOUTH, s0, s1, v - 0.12, v + 0.06, d, d + 0.12, TRIM); };
const low = (t: Tri) => top(t) < 408.5;

export function oldMiddle(b: Builder, model: Model) {
  const { main, fine } = b, D = -0.25, axes = [3, 5.7, 8.35, 20.1, 22.7, 25.35], g = b.foot(at(0, 0), at(36, 0)) - 0.6;
  const wall = (s0: number, s1: number, d: number, v1: number, holes: Hole[]) => b.wall(SOUTH, rect(s0, s1, g, v1), holes, d, WHITE, v1);
  wall(0.5, 27.6, D, 415.4, [...windows(axes, ATTIC, 0.42), ...[A, B, C].flatMap(r => windows([...axes.slice(0, 3), 12.45, 15.75, ...axes.slice(3)], r)), ...windows(axes, CELLAR, 0.4)]);
  ledges(b, 0.4, 27.7, D, [403.95, 407.9, 411.75]); main.box(SOUTH, 0.2, 27.9, 415.2, 415.42, D, 0.22, TRIM); skirt(b, -0.3, 28.5, D);
  // Curved gable with its barrel roof of slate.
  const c = 14.15, half = 4.05, arc = Array.from({ length: 11 }, (_, i): P2 => { const t = 1 - i / 5; return [c + half * t, 415.45 + 1.8 * (1 - t * t)]; });
  b.wall(SOUTH, [[c - half, 413], [c + half, 413], ...arc], [-1.95, -0.65, 0.65, 1.95].map((k): Hole => ({ at: rect(c + k - 0.4, c + k + 0.4, 413.6, 415.3), deep: 0.12, back: TRIM })), 0.02, WHITE);
  for (let i = 0; i < 10; i++) { const [p, q] = [arc[i], arc[i + 1]], k = 1.06; const e = (o: P2, d: number, up = 0.12) => SOUTH.at(c + (o[0] - c) * k, o[1] + up, d); b.face([e(p, 0.45), e(p, -3), e(q, -3), e(q, 0.45)], SLATE); b.face([e(p, 0.45, -0.1), e(p, 0.45), e(q, 0.45), e(q, 0.45, -0.1)], TRIM); }
  // Balcony in front of the middle axes with its own roof, stairs to the garden below.
  balcony(b, 10.4, 18, D, 3, 403.75, g, 2, 407.8); main.quad(SOUTH, [10.1, 407.8, 3.3], [18.3, 407.8, 3.3], [18.3, 408.75, D], [10.1, 408.75, D], GREY); main.quad(SOUTH, [10.1, 408.7, D], [18.3, 408.7, D], [18.3, 407.74, 3.3], [10.1, 407.74, 3.3], paint(0xb9bab4, Skin.Smooth, 0.7));
  // Sides of the middle part that stand out beside its neighbours, and the neighbours themselves.
  b.wall(side(at(0.5, -2.4), at(0.5, D), 0), rect(0, 2.15, g, 415.4), [], 0, WHITE); b.wall(side(at(27.6, D), at(27.6, -2.4), 0), rect(0, 2.15, g, 415.4), [], 0, WHITE);
  wall(-10.1, 0.5, -2.4, 412.6, [A, B, C, CELLAR].flatMap(r => windows([-7.7, -4.4], r))); ledges(b, -10.1, 0.5, -2.4, [403.95, 407.9]); skirt(b, -10, 0.45, -2.4); box(b, -8.7, -0.9, -2.5, [-4.3, -7.2]);
  wall(27.6, 36.6, -2.35, 412.6, [A, B, C, CELLAR].flatMap(r => windows([29.5, 32.3, 35], r))); ledges(b, 27.6, 36.6, -2.35, [403.95, 407.9]); skirt(b, 27.65, 36.9, -2.35); box(b, 28.5, 35.8, -2.45, [29.8, 32.3, 34.8]);
  // The north side.
  const high = [B, C, A], done: [P2, P2][] = [[at(0.5, -0.25), at(27.6, -0.25)], [at(-10.1, -2.4), at(36.6, -2.4)], [at(0.5, -2.4), at(0.5, 0)], [at(27.6, -2.4), at(27.6, 0)]];
  plain(b, at(8.4, -12), at(-10.1, -12), [A, B]); plain(b, at(19.4, -21.5), at(8.9, -21.5), high); plain(b, at(8.4, -20.8), at(8.4, -12.2), [A]); plain(b, at(36.6, -12), at(19.6, -12), [A, B]);
  b.keep(model.walls, WHITE, t => !within(t, done)); b.keep(model.roofs, GREY, low); b.keep(model.roofs, TILES, t => !low(t) && !(top(t) < 413.2)); b.keep(model.roofs, GREY, t => !low(t) && top(t) < 413.2);
  for (const [s, d] of [[4.6, -3.6], [21.5, -3.4], [8.2, -4.9]]) { const y = 415.4 - d * 0.776; fine.box(SOUTH, s - 0.35, s + 0.35, y - 0.3, y + 0.16, d - 0.3, d + 0.35, DARK); }
}

export function oldWest(b: Builder, model: Model) {
  const { main } = b, g = b.foot(at(-38, 2), at(-10, 2)) - 0.6, D = -0.1, axes = [-36, -32.8, -29.6, -25.3, -22.4, -17.9, -14.75, -11.4], holes: Hole[] = [...windows(axes, B), ...windows(axes, [401, 403.4])];
  // Open loggias below the eaves, their doors in the shade behind.
  const bays: P2[] = [[-37.4, -34.45], [-34, -31.05], [-30.6, -28.1], [-26.9, -24.1], [-23.6, -20.8], [-19.4, -16.6], [-16.1, -13.3], [-12.8, -10.2]];
  for (const [s0, s1] of bays) { holes.push({ at: rect(s0, s1, 409.4, 411.4), deep: 1.8, back: paint(0xc9c4b9, Skin.Plaster, 0.55) }); b.pane(SOUTH, rect(s0 + 0.7, s1 - 0.7, 409.4, 411.15), D - 1.76, {}); }
  b.wall(SOUTH, rect(-38.1, -9.7, g, 412.6), holes, D, WHITE, 412.6); ledges(b, -38.1, -9.7, D, [404.5, 407.95]); main.box(SOUTH, -38.3, -9.5, 412.42, 412.62, D, 0.35, TRIM);
  // Raised middle with its own pyramid roof.
  b.wall(SOUTH, rect(-27.6, -20.2, 412.6, 415.4), windows([-24.7, -21.6], [413.4, 414.4], 0.4), -0.35, WHITE); main.box(SOUTH, -27.6, -20.2, 412.6, 415.4, -5, -0.36, WHITE, 'lr'); skirt(b, -28, -19.8, -0.35);
  for (const s of [-34.9, -31.5, -17.25, -13.9]) dormer(b, s, 0.72, -0.95, 413.1, 414.25, 414.75, -2.9, SLATE, paint(0x4e5654, Skin.Paint));
  // Glazed terrace along the garden, two storeys high in the middle.
  const glazed = (s0: number, s1: number, d: number, v1: number, rows: P2[]) => { const n = Math.round((s1 - s0) / 2.5), w = (s1 - s0) / n; b.wall(SOUTH, rect(s0, s1, g, v1), rows.flatMap(r => Array.from({ length: n }, (_, i): Hole => ({ at: rect(s0 + i * w + 0.2, s0 + (i + 1) * w - 0.2, ...r), deep: 0.15, glass: { bars: 2 } }))), d, WHITE, v1); };
  glazed(-38.1, -27.6, 2.3, 400.3, [[397.7, 399.6]]); glazed(-20.2, -9.7, 2.3, 400.3, [[397.7, 399.6]]); glazed(-27.6, -20.2, 2.8, 404.4, [[397.7, 399.6], [401.2, 403.6]]);
  for (const [s0, s1] of [[-38.1, -27.6], [-20.2, -9.7]]) { main.box(SOUTH, s0, s1, 401.2, 401.27, 2.2, 2.28, STEEL); const n = Math.round((s1 - s0) / 0.16); for (let i = 0; i < n; i++) b.fine.box(SOUTH, s0 + i * 0.16, s0 + i * 0.16 + 0.03, 400.3, 401.2, 2.23, 2.26, STEEL, 'lr'); }
  const done: [P2, P2][] = [[at(-38.1, -0.1), at(-9.7, -0.1)], [at(-38.1, 2.3), at(-9.7, 2.3)], [at(-27.6, 2.8), at(-20.2, 2.8)]];
  plain(b, at(-38.1, -11.2), at(-38.1, -1.5), [A]); plain(b, at(-29.6, -11.9), at(-38.4, -11.9), [A, B, C]); plain(b, at(-18.2, -18.5), at(-29.5, -18.5), [A, B, C]); plain(b, at(-10.1, -12.6), at(-17.6, -12.6), [A, B]);
  b.keep(model.walls, WHITE, t => !within(t, done)); b.keep(model.roofs, GREY, low); b.keep(model.roofs, TILES, t => !low(t));
}

export function oldEast(b: Builder, model: Model) {
  const { main } = b, g = b.foot(at(37, 0), at(66, 0)) - 0.6, wall = (s0: number, s1: number, axes: number[]) => { b.wall(SOUTH, rect(s0, s1, g, 409.4), [[404.85, 407.1] as P2, C, CELLAR].flatMap(r => windows(axes, r)), -0.5, WHITE, 409.4); ledges(b, s0, s1, -0.5, [403.95]); main.box(SOUTH, s0, s1, 409.2, 409.42, -0.5, 0.1, TRIM); };
  wall(36.6, 47.2, [39.1, 42.5, 45.95]); wall(55, 65.6, [56.55, 60, 63.4]);
  // Gabled middle with two balconies.
  b.wall(SOUTH, [[47.2, g], [55, g], [55, 410.9], [51.1, 412.75], [47.2, 410.9]], [...windows([49.7, 52.8], [408.9, 410.25], 0.42), ...windows([49.7, 52.8], [404.0, 407.05], 0.6), ...windows([49.7, 52.8], [400, 403], 0.6)], 0.05, WHITE, 411);
  main.box(SOUTH, 47.2, 55, g, 410.9, -3.2, 0.04, WHITE, 'lr'); for (const k of [-1, 1]) main.quad(SOUTH, [51.1 + k * 4.2, 410.68, 0.4], [51.1, 412.68, 0.4], [51.1, 412.9, 0.4], [51.1 + k * 4.2, 410.9, 0.4], TRIM);
  balcony(b, 47.3, 55, 0.05, 3.2, 403.8, g, 2, 403.7); main.box(SOUTH, 47.3, 55, g, 399.65, 0.05, 3.3, paint(0xd4d1c8, Skin.Stone));
  for (const s of [41.9, 59.95]) dormer(b, s, 0.55, -1, 409.7, 410.75, 412.3, -4.2, MOSSY, WHITE);
  for (const [s, d] of [[44.2, -10.6], [61.4, -10.2]]) main.box(SOUTH, s - 0.35, s + 0.35, 409.5, 413.4, d - 0.9, d + 0.9, paint(0x8b7263, Skin.Stone));
  const done: [P2, P2][] = [[at(36.6, -0.5), at(65.6, -0.5)], [at(47.2, 0.05), at(55, 0.05)]];
  plain(b, at(44.9, -11.8), at(36.8, -11.8), [B]); plain(b, at(56.9, -18.1), at(44.9, -18.1), [B, C]); plain(b, at(69.2, -17.7), at(57, -17.7), [C]); plain(b, at(69.3, -1.2), at(69.3, -11), [B, C]);
  b.keep(model.walls, WHITE, t => !within(t, done)); b.keep(model.roofs, GREY, t => top(t) < 409); b.keep(model.roofs, MOSSY, t => top(t) >= 409);
}
