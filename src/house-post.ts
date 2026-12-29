/**
 * Office block of the post at the Postkreuzung with the tower beside it, after a photo of the user from the north-west; drawn by src/churches.ts with its tile.
 * Walls, eaves and roofs from swissBUILDINGS3D; the grid is measured in the photo on the southern third of the west front (about 0.1 m) and goes on in the same steps.
 * Guessed: the rest of that front, all other sides, the whole tower. The glazed cover over the stairs stands where its picture meets the ground (about 1 m).
 */
import { Skin, type Frame } from './facade';
import { type Builder, type P2, paint, rect, side, span } from './town-buildings';
import type { Step } from './churches';

const G = 393.5, h = (y: number) => y - G;
const white = paint(0xe6e5e0), rib = paint(0xeceae5, Skin.Smooth), concrete = paint(0x8f8b82), blind = paint(0x8d9092, Skin.Paint), slat = paint(0x5c5f61, Skin.Paint), lightBlind = paint(0xd9dadb, Skin.Paint), box = paint(0xa9c0d2, Skin.Paint), bronze = paint(0x4d443b, Skin.Metal), louvre = paint(0x35302d, Skin.Metal), eaves = paint(0x6a5751, Skin.Paint), tiles = paint(0x5d5048, Skin.Roof), zinc = paint(0x8f969b, Skin.Metal), frame = paint(0xb4b8ba, Skin.Metal), glass = paint(0x8b979b, Skin.Metal);
/** Height of a storey and distance of the uprights. */
const STOREY = 3.2, STEP = 1.83;

/** White grid laid before a wall of the survey: uprights, beams, and between them concrete sill, blind or glass, and the light box of the blind. */
function grid(b: Builder, f: Frame, l: number, first: number, low: number, storeys: number, seed: number) {
  const m = b.main, n = Math.floor((l - first - 0.3) / STEP), end = first + n * STEP, top = low + storeys * STOREY, q = (s0: number, s1: number, y0: number, y1: number, d: number, p = rib) => m.quad(f, [s0, h(y0), d], [s1, h(y0), d], [s1, h(y1), d], [s0, h(y1), d], p);
  for (let i = 0; i <= n; i++) { const s = first + i * STEP; m.box(f, s - 0.15, s + 0.15, h(low), h(top), 0, 0.36, rib, 'tb'); }
  q(0, first - 0.15, low, top, 0.36); q(end + 0.15, l, low, top, 0.36); m.quad(f, [l, h(low), 0.36], [l, h(low), 0], [l, h(top), 0], [l, h(top), 0.36], rib); m.quad(f, [0, h(low), 0], [0, h(low), 0.36], [0, h(top), 0.36], [0, h(top), 0], rib);
  for (let k = 0; k <= storeys; k++) m.box(f, first, end, h(low + k * STOREY) - 0.11, h(low + k * STOREY) + 0.11, 0, 0.3, rib, 'lr');
  for (let k = 0; k < storeys; k++) {
    const y = low + k * STOREY; q(first, end, y + 0.1, y + 0.62, 0.1, concrete); q(first, end, y + 2.78, y + 3.1, 0.12, box); let from = -1;
    // Windows with their blinds down in rows of one piece; here and there one is up.
    for (let i = 0; i <= n; i++) {
      const kind = i === n ? -1 : (i * 7 + k * 5 + seed) % 11 === 3 ? 1 : (i * 5 + k * 3 + seed) % 13 === 6 ? 2 : 0, s = first + i * STEP;
      if (kind === 0) { if (from < 0) from = s; continue; }
      if (from >= 0) { q(from, s, y + 0.62, y + 2.78, 0.06, blind); for (let j = 0; j < 6; j++) b.fine.quad(f, [from, h(y + 0.7 + j * 0.35), 0.08], [s, h(y + 0.7 + j * 0.35), 0.08], [s, h(y + 0.82 + j * 0.35), 0.08], [from, h(y + 0.82 + j * 0.35), 0.08], slat); from = -1; }
      if (kind === 1) b.pane(f, rect(s, s + STEP, h(y + 0.62), h(y + 2.78)), 0.05, { room: [STEP + 0.4, 2.8, 5, 1.4] }); if (kind === 2) q(s, s + STEP, y + 0.62, y + 2.78, 0.06, lightBlind);
    }
  }
}

/** Walls of the survey: west, south and east side of the wing, then the tower. */
const W0: P2 = [148, 41.4], W1: P2 = [147.2, 85.6], S1: P2 = [162.2, 85.9], T0: P2 = [136.8, 21.9], T1: P2 = [134.7, 34.8], T2: P2 = [161.3, 39.2], T3: P2 = [163, 29.2];
const body: Step = (b, model) => { b.keep(model.walls, white, () => true); b.keep(model.roofs, tiles, t => !t.every(p => Math.abs(p[1] - 398.9) < 0.3)); };

const wing: Step = b => {
  const m = b.main;
  for (const [a, z, first, shift] of [[W0, W1, 0.96, 0], [W1, S1, 1.2, 4]] as [P2, P2, number, number][]) {
    const f = side(a, z, G), l = span(a, z), n = Math.floor((l - first - 0.3) / STEP), end = first + n * STEP; grid(b, f, l, first, 400.35, 4, shift);
    // Below the grid a white band, dark slats, tall windows with bronze posts, and the plinth.
    m.box(f, 0, l, h(399.4), h(400.3), 0, 0.36, rib, 't'); m.quad(f, [0, h(399.4), 0], [l, h(399.4), 0], [l, h(399.4), 0.36], [0, h(399.4), 0.36], { ...rib, ao: 0.6 }); m.quad(f, [first, h(398.6), 0.1], [end, h(398.6), 0.1], [end, h(399.4), 0.1], [first, h(399.4), 0.1], louvre); for (let i = 0; i < 4; i++) b.fine.box(f, first, end, h(398.66 + i * 0.19), h(398.74 + i * 0.19), 0.1, 0.18, louvre, 'lr');
    for (let i = 0; i < n; i++) b.pane(f, rect(first + i * STEP, first + (i + 1) * STEP, h(395.25), h(398.6)), 0.06, { room: [STEP * 2, 3.6, 6, 2] }); for (let i = 0; i <= n; i++) m.box(f, first + i * STEP - 0.07, first + i * STEP + 0.07, h(395.2), h(398.6), 0.06, 0.2, bronze, 'tb'); m.box(f, first, end, h(396.55), h(396.62), 0.06, 0.12, bronze, 'lr');
    m.box(f, end + 0.1, l, -2.5, h(399.4), 0, 0.36, rib, 'tb'); m.box(f, 0, first - 0.1, -2.5, h(399.4), 0, 0.36, rib, 'tb'); m.box(f, first - 0.1, end + 0.1, -2.5, h(395.2), 0, 0.3, white, 'lrb');
    // Wall above the grid up to the eaves; the boards below them and the dark edge.
    m.quad(f, [0, h(413.1), 0.3], [l, h(413.1), 0.3], [l, h(414.2), 0.3], [0, h(414.2), 0.3], rib);
  }
  const E: P2[] = [[146.85, 40.2], [146.05, 86.65], [163.9, 86.85]], I: P2[] = [[147.95, 41.4], [147.2, 85.5], [163.9, 85.8]];
  for (let i = 0; i < 2; i++) { const f = side(E[i], E[i + 1], G); m.box(f, 0, span(E[i], E[i + 1]), h(413.75), h(414.2), -0.1, 0.05, eaves, 'b'); m.face([[I[i][0], 413.85, I[i][1]], [I[i + 1][0], 413.85, I[i + 1][1]], [E[i + 1][0], 413.76, E[i + 1][1]], [E[i][0], 413.76, E[i][1]]], [0, -1, 0], { ...eaves, ao: 0.75 }); }
  const w = side(W0, W1, G); b.main.pipe([w.at(37.6, h(413.8), 0.45), w.at(37.6, h(394.6), 0.45)], 0.07, zinc, 6);
};

const tower: Step = b => {
  grid(b, side(T0, T1, G), span(T0, T1), 1.1, 400.35, 7, 2); grid(b, side(T1, T2, G), span(T1, T2), 0.9, 400.35 + 4.4 * STOREY, 2.6 | 0, 5);
  const low = side(T1, [147.9, 37.05], G); grid(b, low, 13.3, 0.9, 400.35, 4, 7); grid(b, side(T3, [151, 27.2], G), 12, 0.75, 400.35 + 5 * STOREY, 2, 3);
};

/** Flat roof before the entrance and the glazed cover that slopes down with the stairs. */
const cover: Step = b => {
  const m = b.main, c: P2[] = [[140.2, 48.8], [139.7, 77.6], [147.5, 77.7], [148, 49]], y0 = 398.45, y1 = 399.2;
  m.face([...c].reverse().map(([x, z]) => [x, y1, z]), [0, 1, 0], zinc); m.face(c.map(([x, z]) => [x, y0, z]), [0, -1, 0], { ...rib, ao: 0.7 }); for (let i = 0; i < 4; i++) { if (i === 2) continue; const a = c[i], z = c[(i + 1) % 4]; m.box(side(a, z, G), 0, span(a, z), h(y0), h(y1), -0.05, 0.02, zinc); }
  for (const z of [52, 60, 68, 75]) b.lathe(141.5, z, [[0.16, 392.5], [0.16, y0]], 8, rib, 0, true);
  // Glass wall that comes down with the stairs; its roof ends where one still walks below it, and the stairs stay open for the bike.
  const f = side([142.6, 74.6], [142.5, 85.2], G), back = side([146.9, 74.6], [146.8, 85.2], G), line = (s: number) => s < 2.7 ? 396.4 : 396.4 - (s - 2.7) * 0.4, foot = 393.35, cuts = [0, 2.7, 6];
  m.box(f, 0, 10.6, -2.5, h(foot), -0.15, 0, concrete, 'b'); for (let i = 0; i <= 8; i++) { const s = i * 1.3; m.box(f, s - 0.03, s + 0.03, h(foot), h(line(s)), -0.06, 0, frame, 'tb'); } b.fine.box(f, 0, 7.6, h(394.6), h(394.66), -0.05, 0.01, frame, 'lr');
  const at: P2[] = [[0, h(foot)], [10.4, h(foot)], [10.4, h(line(10.4))], [2.7, h(line(2.7))], [0, h(line(0))]]; b.plate(f, at, -0.04, glass); b.plate(side([142.5, 85.2], [142.6, 74.6], G), at.map(([s, v]): P2 => [10.6 - s, v]).reverse(), -0.16, glass);
  for (let i = 1; i < 3; i++) { const [s0, s1] = [cuts[i - 1], cuts[i]], p = (s: number, g: Frame) => g.at(s, h(line(s)), 0), q = [p(s0, f), p(s1, f), p(s1, back), p(s0, back)]; b.face(q, frame); b.face([...q].reverse().map(([x, y, z]) => [x, y - 0.06, z]), { ...frame, ao: 0.8 }); }
};
export const postOffice: Step[] = [body, wing, tower, cover];
