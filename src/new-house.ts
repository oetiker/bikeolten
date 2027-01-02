/**
 * New house on the Von Roll-Strasse beside Arkadis: grey-white rough plaster, rows of windows in bronze frames, set-back top storey, loggias of steel and wood at
 * the back; with it the lot behind: yard, garage ramp between its walls, garden. Drawn by src/churches.ts with its tile; measures in src/new-house-plan.ts.
 */
import * as THREE from 'three';
import type { Step } from './churches';
import { type Frame, Mesher, Skin, type V3, solidMaterial } from './facade';
import { A, B, C, D0, D1, E0, E1, F0, F1, FENCE, G1, G2, G3, GARDEN, NORTH, POSTS, PROPS, S, SETBACK, SHED, SOUTH, TREES, Y, YARD, level, rampAt, triangles } from './new-house-plan';
import { type Builder, type Hole, type P2, paint, rect, round, side, span } from './town-buildings';

/** Added to a skin: below a roof, no snow. */
export const DRY = 16;
const PLASTER = paint(0xd2d2c9), SHADY = paint(0xc2c0b6, Skin.Plaster + DRY), LEDGE = paint(0xe2e2dc, Skin.Smooth), BRONZE = paint(0x81786b, Skin.Smooth), RIB = paint(0x6c6459, Skin.Smooth), DARK = paint(0x34352f, Skin.Smooth), SASH = paint(0xc9c0a8, Skin.Smooth);
const STONE = paint(0xbdbcb4, Skin.Stone), GRAVEL = paint(0x7d7a72, Skin.Plaster), STEEL = paint(0xd6d5cc, Skin.Smooth), WOOD = paint(0xa87d4b, Skin.Paint + DRY), LARCH = paint(0x9a6a40, Skin.Paint), VOID = paint(0x26272a, Skin.Paint + DRY, 0.7), ZINC = paint(0xb9bdbf, Skin.Smooth);
const WALL = paint(0x85878a, Skin.Smooth), RIM = paint(0xb3b5b6, Skin.Smooth), ASPHALT = paint(0x484a4d, Skin.Stone), RAMP = paint(0x5c5c5b, Skin.Stone), YELLOW = paint(0xe9bd0c, Skin.Paint), RED = paint(0xc4202a, Skin.Paint), WHITE = paint(0xeeeeea, Skin.Paint), LAMP = paint(0xffe6a8, Skin.Smooth);
const SOIL = paint(0x66603f, Skin.Sedum), FLAGS = paint(0xbfbbb0, Skin.Stone), CHIPS = paint(0x77787c, Skin.Stone), BLOCKS = paint(0x6a6a69, Skin.Stone), OLD = paint(0x6d6259, Skin.Paint), PEBBLE = paint(0xa9a69d, Skin.Stone);
/** Panes as at the schoolhouse Kleinholz: dark by day, lit at night. */
const LIT = -2.45;

/** Floors, roofs and the ramp with the faces of its walls: without a shadow of their own, or low sun draws stripes of them on themselves. */
let calm = new Mesher();

export const front = (a: P2, b: P2): [Frame, number] => [side(a, b, 0), span(a, b)];
/** Even floor or roof over a ring. */
export function sheet(b: Builder, ring: P2[], y: (x: number, z: number) => number, p = GRAVEL, down = false) {
  for (const t of triangles(ring)) { const q = t.map((i): V3 => [ring[i][0], y(...ring[i]), ring[i][1]]), up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0; if (up === down) q.reverse(); (down ? b.main : calm).face(q, [0, down ? -1 : 1, 0], p); }
}
const quad = (b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, p: typeof PLASTER, m = b.main) => m.quad(f, [s0, v0, d], [s1, v0, d], [s1, v1, d], [s0, v1, d], p);

/** A row of windows in one opening: s from, to, heights from, to, number. */
type Row = [s0: number, s1: number, v0: number, v1: number, n: number];
const hole = ([s0, s1, v0, v1]: Row, frame = BRONZE, deep = 0.34): Hole => ({ at: rect(s0, s1, v0, v1), deep, back: VOID, edge: frame });
/** Posts between the windows, folded blind above, pale sashes, the glass and the sill. */
function row(b: Builder, f: Frame, [s0, s1, v0, v1, n]: Row, frame = BRONZE, d = 0) {
  const post = 0.3, w = (s1 - s0 - post * (n + 1)) / n, sash = frame === BRONZE ? SASH : DARK, top = v1 - 0.42;
  for (let i = 0; i <= n; i++) b.main.box(f, s0 + i * (w + post), s0 + i * (w + post) + post, v0, v1, d - 0.34, d + 0.02, frame, 'tb');
  for (let i = 0; i < n; i++) {
    const a = s0 + post + i * (w + post), e = a + w; b.main.box(f, a, e, top, v1 - 0.06, d - 0.3, d - 0.12, frame === BRONZE ? RIB : frame, 't'); if (frame === BRONZE) for (let s = a + 0.07; s < e - 0.05; s += 0.15) b.fine.box(f, s, s + 0.05, top + 0.02, v1 - 0.07, d - 0.12, d - 0.09, BRONZE, 'tb');
    b.pane(f, rect(a + 0.07, e - 0.07, v0 + 0.08, top), d - 0.3, { kind: LIT, room: [w + 0.8, 3, 6, (v1 - v0) / 2 + 0.9] });
    for (const s of [a, e - 0.07]) quad(b, f, s, s + 0.07, v0, top, d - 0.26, sash); quad(b, f, a, e, v0, v0 + 0.08, d - 0.26, sash); b.fine.box(f, a, e, v0 + 0.3, v0 + 0.34, d - 0.26, d - 0.22, sash, 'lr');
  }
  b.main.box(f, s0 - 0.12, s1 + 0.12, v0 - 0.1, v0, d - 0.3, d + 0.1, LEDGE);
}
/** A wall with its rows of windows. */
function wall(b: Builder, p: P2, q: P2, v0: number, v1: number, rows: Row[], more: Hole[] = []) { const [f, l] = front(p, q); b.wall(f, rect(0, l, v0, v1), [...rows.map(r => hole(r)), ...more], 0, PLASTER, 999); for (const r of rows) row(b, f, r); return f; }
/** Thin edge of the roof with the wall behind it. */
function edge(b: Builder, pts: P2[], y: number, drop: number) { for (let i = 1; i < pts.length; i++) { const [f, l] = front(pts[i - 1], pts[i]); b.main.box(f, -0.08, l + 0.08, y - 0.1, y, -0.4, 0.1, LEDGE); quad(b, side(pts[i], pts[i - 1], 0), 0, l, y - drop, y - 0.1, 0.35, PLASTER); } }

/** Painted line on the ground, in pieces of half a metre. */
function stripe(b: Builder, p: P2, q: P2, w: number, y: (x: number, z: number) => number) {
  const l = span(p, q), u = (q[0] - p[0]) / l, v = (q[1] - p[1]) / l, n = Math.ceil(l / 0.5), at = (t: number, e: number): V3 => { const x = p[0] + u * t - v * e, z = p[1] + v * t + u * e; return [x, y(x, z), z]; };
  for (let i = 0; i < n; i++) { const a = l * i / n, c = l * (i + 1) / n; b.fine.face([at(a, w / 2), at(c, w / 2), at(c, -w / 2), at(a, -w / 2)], [0, 1, 0], YELLOW); }
}
/** Zigzag lines of the bus stop before the house, one for each direction, kept cleanly on the asphalt between the kerbs (x 284.5..290.5). */
const ZIGZAG: P2[][] = [[[290.35, 223.1], [287.9, 223.4], [290.35, 225.4], [287.9, 227.1], [290.35, 228.9], [287.9, 231], [290.35, 233.8], [287.9, 236.4]], [[284.75, 225.9], [287.0, 227.1], [284.75, 229.2], [287.0, 230.9], [284.75, 232.6], [287.0, 234.3], [284.75, 236], [287.0, 237]]];
const bus: Step = b => { for (const line of ZIGZAG) line.slice(1).forEach((q, i) => stripe(b, line[i], q, 0.18, (x, z) => b.ground(x, z) + 0.03)); };

const street: Step = b => {
  const five = (v0: number, v1: number): Row[] => [[1.2, 8.55, v0, v1, 5], [9.9, 15.85, v0, v1, 4]], foot = 401.1;
  wall(b, F0, F1, foot, Y.terrace, [...five(402.45, 404.45), [1.2, 5.65, 405.65, 408.35, 3], [7, 15.75, 405.65, 408.35, 6], ...five(409.65, 411.75)]);
  // Ground floor: light concrete with a dark glazed front; the entrance lies far back.
  const [f, l] = front(F0, F1), low: Row[] = [[1.2, 5.9, 398.75, 401.02, 3], [9.95, 15.9, 398.95, 401.02, 4]];
  b.wall(f, [[0, Y.low], [l, Y.low], [l, foot], [0, foot]], [...low.map(r => hole(r, DARK, 0.45)), { at: rect(6.15, 9.7, 397.9, 401.0), deep: 2.2, edge: DARK, back: DARK }], 0, STONE, 999); for (const r of low) row(b, f, r, DARK, -0.1);
  for (const [s0, s1] of [[6.5, 7.45], [7.5, 8.6], [8.65, 9.4]]) b.pane(f, rect(s0, s1, 398.1, 400.75), -2.1, { kind: LIT, room: [4, 3, 8, 1.5] }); b.main.box(f, 7.42, 7.5, 398, 400.8, -2.1, -2.05, BRONZE); b.fine.box(f, 7.62, 7.65, 398.9, 400.2, -2.05, -2, ZINC);
  b.main.box(f, 6.15, 9.7, 397.3, 398.12, -2.2, -0.05, STONE, 'b'); b.fine.box(f, 7.7, 8.1, 400.92, 401, -1.1, -0.7, LAMP, 't');
  for (const s of [1.1, 15.4]) b.fine.box(f, s - 0.04, s + 0.04, 412.2, 412.5, 0, 0.22, BRONZE);
  // Set-back storey with the open terrace in its middle.
  const back: P2[] = [[F0[0] + SETBACK, F0[1]], [F1[0] + SETBACK, F1[1]]], rows: Row[] = [[1.1, 5.75, 416.45, 418.5, 3], [9.7, 15.5, 416.45, 418.5, 4]], g = wall(b, back[0], back[1], 412.5, Y.top, rows, [{ at: rect(6, 9.4, 416.45, 418.5), deep: 2.4, edge: SHADY, back: SHADY }]);
  b.pane(g, rect(6.3, 9.1, 416.6, 418.4), -2.35, { kind: LIT }); b.main.box(g, 5.9, 9.5, 416.35, 416.45, -2.4, 0.1, LEDGE, 'b');
  sheet(b, [F0, F1, back[1], back[0]], () => 412.75); edge(b, [F0, F1], Y.terrace, 0.35); for (const [p, q] of [[F1, back[1]], [back[0], F0]]) edge(b, [p, q], Y.terrace, 0.35);
};

const sides: Step = b => {
  const s: P2 = [F1[0] + SETBACK, F1[1]], n: P2 = [F0[0] + SETBACK, F0[1]];
  for (const [p, q, y] of [[F1, s, Y.terrace], [s, D0, Y.top], [D0, D1, Y.top], [D1, E1, Y.top], [E1, E0, Y.top], [E0, S, Y.top], [C, n, Y.top], [n, F0, Y.terrace]] as [P2, P2, number][]) { const [f, l] = front(p, q); b.wall(f, rect(0, l, Y.low, y), [], 0, PLASTER, 999); }
  const AB: Row[] = [[3.4, 6.3, 409.75, 411.85, 2], [3.4, 6.3, 413.1, 415.25, 2], [3.4, 6.3, 416.45, 418.55, 2]], BC: Row[] = [[0.5, 3.45, 402.7, 404.55, 2], [0.5, 3.45, 405.9, 408.45, 2], ...AB.map(([, , v0, v1]): Row => [0.5, 3.45, v0, v1, 2])];
  wall(b, A, B, Y.over, Y.top, AB); wall(b, B, C, Y.over, Y.top, BC);
  edge(b, [s, D0, D1, E1, E0, S, A, B, C, n, s], Y.top, 0.5); sheet(b, [n, s, D0, D1, E1, E0, S, A, B, C], () => Y.top - 0.45);
  // Under the overhang.
  sheet(b, [G1, A, B, C, G3, G2], () => Y.over, SHADY, true); for (const [p, q] of [[G1, G2], [G2, G3]]) { const [f, l] = front(p, q); b.wall(f, rect(0, l, Y.low, Y.over), [], 0, SHADY, 999); }
  const [f] = front(G1, G2); b.main.box(f, 6, 7, 398.6, 400.8, 0, 0.04, BRONZE); for (const [x, z] of PROPS) b.lathe(x, z, [[0.07, 395.5], [0.07, Y.over]], 10, ZINC, 0, true);
  // Flue on the side to the pink house, rain pipes.
  const [e] = front(E1, E0); b.lathe(...e0(e, 1.2), [[0.16, 407], [0.16, 421.6], [0.24, 421.65], [0.24, 421.9]], 12, ZINC, 0, true); const [w] = front(S, A); for (const s of [0.45, 11.7]) b.fine.pipe([w.at(s, Y.top - 0.5, 0.09), w.at(s, 398.5, 0.09)], 0.055, ZINC);
};
const e0 = (f: Frame, s: number): P2 => { const [x, , z] = f.at(s, 0, 0.35); return [x, z]; };

const loggias: Step = b => {
  const storey = (v: number): Row => [1.05, 11.15, v, v + 2.1, 7], f = wall(b, S, A, Y.over, Y.top, [[1.05, 11.2, 402.45, 404.45, 7], [1.05, 11.2, 405.8, 408.4, 7], storey(409.35), storey(412.7), storey(416.05)]), L = span(S, A), deep = 1.35;
  const [g] = front(S, A), low: Row = [0.9, 9.9, 398.85, 400.8, 6]; b.wall(g, rect(0, 10.9, Y.low, Y.over), [hole(low)], 0, PLASTER, 999); row(b, g, low); b.main.box(f, 0.3, 11, 401.05, 401.2, 0, 1.7, BRONZE); // awning box over the garden
  sheet(b, [S, G1, G2], () => Y.over, SHADY, true); quad(b, f, 10.9, L, Y.over, Y.over + 0.01, 0, PLASTER);
  const s0 = -0.05, s1 = 11.2, posts = [s0 + 0.05, 3.8, 8.1, s1 - 0.05], decks = [409, 412.35, 415.7, 419.15];
  decks.forEach((y, i) => {
    b.main.box(f, s0, s1, y - 0.1, y, 0, deep, i < 3 ? paint(0x6a5138, Skin.Paint + DRY) : ZINC); b.main.quad(f, [s0, y - 0.11, 0], [s1, y - 0.11, 0], [s1, y - 0.11, deep], [s0, y - 0.11, deep], WOOD); b.main.box(f, s0, s1, y - 0.24, y + 0.03, deep, deep + 0.08, STEEL);
    for (const s of posts) b.main.box(f, s - 0.04, s + 0.04, y - 0.24, y - 0.1, 0, deep, STEEL, 't'); for (const s of [s0, s1 - 0.06]) b.main.box(f, s, s + 0.06, y - 0.24, y + 0.03, 0, deep, STEEL);
    if (i === 3) return; for (const d of [deep + 0.04]) { b.main.box(f, s0, s1, y + 1.0, y + 1.05, d - 0.03, d + 0.03, STEEL); b.fine.box(f, s0, s1, y + 0.1, y + 0.13, d - 0.02, d + 0.02, STEEL); for (let s = s0 + 0.1; s < s1; s += 0.14) b.fine.box(f, s, s + 0.022, y + 0.13, y + 1, d - 0.011, d + 0.011, STEEL, 'tb'); }
    for (const s of [s0, s1 - 0.04]) { b.main.box(f, s, s + 0.04, y + 1, y + 1.05, 0, deep, STEEL); for (let d = 0.12; d < deep; d += 0.14) b.fine.box(f, s + 0.01, s + 0.03, y, y + 1, d, d + 0.022, STEEL, 'tb'); }
  });
  for (const s of posts) b.main.box(f, s - 0.045, s + 0.045, decks[0] - 0.24, decks[3], deep, deep + 0.09, STEEL, 'tb'); b.main.box(f, 8.05, 8.15, decks[2], decks[3] - 0.1, 0, deep, WOOD); // wooden screen on the top storey
};

/** Wall along a line, open to both sides, with a pale cap. */
function wallOn(b: Builder, line: P2[], low: (x: number, z: number) => number, top: number, out: number, thick = 0.25) {
  for (let i = 1; i < line.length; i++) { const [f, l] = front(line[i - 1], line[i]), y0 = Math.min(low(...line[i - 1]), low(...line[i])) - 0.5, d0 = out > 0 ? 0 : -thick, d1 = d0 + thick; calm.box(f, -0.02, l + 0.02, y0, top - 0.05, d0, d1, WALL, 'tb'); calm.box(f, -0.03, l + 0.03, top - 0.05, top, d0 - 0.01, d1 + 0.01, RIM); b.main.box(f, 0.05, l - 0.05, y0, top - 0.04, d0 + 0.08, d1 - 0.08, WALL, 'b'); /* the core casts the shadow */ }
}
const lot: Step = b => {
  const over = (x: number, z: number) => level(z) + 0.03 + x * 0, m = b.main; sheet(b, YARD, over, ASPHALT);
  // Ramp, in strips so that its slope is drawn as it is ridden.
  const cut = (line: P2[], x: number): P2 => { for (let i = 1; i < line.length; i++) { const [p, q] = [line[i - 1], line[i]]; if (x <= p[0] && x >= q[0]) { const t = (p[0] - x) / (p[0] - q[0]); return [x, p[1] + (q[1] - p[1]) * t]; } } return line[line.length - 1]; };
  const stops = [332.95, 331.5, 329, 326.5, 324, 321.5, 319, 317, 315, 313.2, 311.4, 310.4], y = (p: P2): V3 => [p[0], rampAt(...p) + 0.01 + (p[0] > 331 ? 0.02 : 0), p[1]], n = (x: number): P2 => x > 332.6 ? [x, 221.5] : cut(NORTH, x), s = (x: number): P2 => x > 332.6 ? [x, 225.8] : cut(SOUTH, x);
  for (let i = 1; i < stops.length; i++) calm.face([y(n(stops[i - 1])), y(n(stops[i])), y(s(stops[i])), y(s(stops[i - 1]))], [0, 1, 0], RAMP);
  wallOn(b, NORTH, rampAt, 399.75, 1); wallOn(b, [...SOUTH].reverse(), rampAt, 399.9, 1); const [door, l] = front(SOUTH[5], NORTH[3]); m.box(door, 0, l, 395.3, 399.75, -0.3, 0, WALL, 'b'); quad(b, door, 0.5, l - 0.5, 395.5, 398.0, 0.02, VOID); // the garage door, in shadow
  const c = span(SOUTH[1], SOUTH[0]), spots: [Frame, number][] = [[side(NORTH[0], NORTH[1], 0), 2], [side(NORTH[0], NORTH[1], 0), 5], [side(NORTH[0], NORTH[1], 0), 8], [side(SOUTH[1], SOUTH[0], 0), c - 1.2], [side(SOUTH[1], SOUTH[0], 0), c - 6]];
  for (const [f, s] of spots) for (const e of [1, -1]) b.plate(e > 0 ? f : new (f.constructor as new (o: V3, r: P2, n: P2) => Frame)(f.at(2 * s, 0, 0), [-f.r[0], -f.r[1]], [-f.n[0], -f.n[1]]), round(s, 399.3, 0.13, 14), 0.265, LAMP, b.fine);
  // Yellow lines and crosses, red and white posts.
  const mark = (p: P2, q: P2, w = 0.14) => stripe(b, p, q, w, (_, z) => level(z) + 0.05);
  mark([332.85, 221.15], [332.95, 219.1], 0.16); mark([332.95, 219.1], [322.6, 217.9], 0.16); for (const x of [331.6, 329.3, 327.2, 325.6, 324.2]) { const z = 219.9 + (x - 331.6) * 0.13; mark([x - 0.65, z - 0.3], [x + 0.65, z + 0.3]); mark([x - 0.6, z + 0.35], [x + 0.6, z - 0.35]); }
  for (const [x, z] of POSTS) for (let i = 0; i < 5; i++) b.lathe(x, z, [[0.045, level(z) + i * 0.18], [0.045, level(z) + i * 0.18 + 0.18], ...(i === 4 ? [[0, level(z) + 0.9] as P2] : [])], 8, i % 2 ? RED : WHITE, 0, true, b.fine);
};

const garden: Step = b => {
  const over = (e: number) => (_: number, z: number) => level(z) + 0.03 + e, disc = (x: number, z: number, r: number, e: number, p: typeof SOIL) => sheet(b, Array.from({ length: 20 }, (_, i): P2 => [x + r * Math.cos(i / 20 * 2 * Math.PI), z + r * 0.85 * Math.sin(i / 20 * 2 * Math.PI)]), over(e), p);
  sheet(b, GARDEN, over(0), SOIL); sheet(b, [[325, 239.4], [325.15, 243.3], [333, 243.3], [333, 240.2], [328, 239.1]], over(0.02), BLOCKS); sheet(b, [[332.6, 226.3], [332.6, 227.9], [326, 229.4], [322.6, 232], [320.6, 235.6], [319.0, 235.5], [319.6, 229], [324.5, 228.6]], over(0.02), FLAGS); disc(327.2, 233.6, 2.3, 0.03, CHIPS);
  // River stones along the lane and around the paving, laid by a fixed rule.
  let k = 7; const any = () => (k = k * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 130; i++) { const x = 329.2 + any() * 3.5, z = 229.6 + any() * 9.4, r = 0.07 + any() * any() * 0.26; b.lathe(x, z, [[r, level(z)], [r * 0.85, level(z) + r * 0.5], [0, level(z) + r * 0.75]], 6, i % 3 ? PEBBLE : STONE, any(), true, b.fine); }
  const [x0, x1, z0, z1] = SHED, [f] = front([x0, z1], [x1, z1]), g = level(z1); b.main.box(f, 0, x1 - x0, g - 0.3, g + 2.45, z0 - z1, 0, LARCH, 'b'); b.main.box(f, -0.08, x1 - x0 + 0.08, g + 2.45, g + 2.53, z0 - z1 - 0.08, 0.08, paint(0x4a4038, Skin.Paint));
  for (const [p, q] of [[[x0, z1], [x1, z1]], [[x1, z1], [x1, z0]], [[x1, z0], [x0, z0]], [[x0, z0], [x0, z1]]] as [P2, P2][]) { const [e, l] = front(p, q); for (let y = g + 0.06; y < g + 2.4; y += 0.115) b.fine.box(e, 0, l, y, y + 0.02, 0, 0.012, paint(0x5d4028, Skin.Paint), 'lr'); }
  // Old boards to the neighbours, a new fence of slats where it meets the house.
  FENCE.slice(1).forEach((q, i) => { const p = FENCE[i], [f, l] = front(p, q), y = level(p[1]), fresh = i === 1; for (let s = 0, n = 0; s < l; s += fresh ? 0.16 : 0.24, n++) b.main.box(f, s, Math.min(l, s + (fresh ? 0.1 : 0.225)), y - 0.1, y + (fresh ? 1.75 : 1.8 + (n * 37 % 7) * 0.02), -0.03, 0.02 + (n % 2) * 0.015, fresh ? LARCH : OLD, 'b'); });
  for (const [x, z] of TREES) for (const e of [-0.45, 0.45]) { b.lathe(x + e, z, [[0.05, level(z)], [0.05, level(z) + 1.7]], 7, LARCH, 0, true, b.fine); b.fine.beam([x - 0.5, level(z) + 1.6, z], [x + 0.5, level(z) + 1.6, z], 0.06, 0.08, [0, 1, 0], LARCH); }
};

/** What belongs to the house or to Arkadis and casts no shadow. */
export function lotExtras(): THREE.Object3D[] { const g = calm.build(); g.deleteAttribute('cell'); calm = new Mesher(); const m = new THREE.Mesh(g, solidMaterial()); m.receiveShadow = true; return [m]; }
export const begin: Step = () => { calm = new Mesher(); };

export const newHouse: Step[] = [begin, street, sides, loggias, lot, garden, bus];
