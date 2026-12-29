/**
 * The Zementi, schoolhouse at Zementweg 48, after three photos (see src/zementi-plan.ts); src/churches.ts draws it with its tile.
 * Measured on the walls: north gable, west side, east side with the entrance. Guessed: the south gable (as the north one), the upper windows behind the maple,
 * the windows of the west side at the ground that hide behind shrubs. The northern third and its gable are painted white, the rest is bare yellowish clinker.
 */
import { Skin, flat, type Frame, type Paint, type V3 } from './facade';
import { slab, type Step } from './churches';
import { type Builder, type Hole, type P2, paint, rect, side } from './town-buildings';
import { ASH, CONTAINERS, G, LETTERS, LONG, NE, NW, SE, STEPS, SW, TROUGHS, WIDE } from './zementi-plan';

const CLINKER = paint(0xc6bda9, Skin.Brick), WEATHERED = paint(0xc2baab, Skin.Brick), WHITEWASH = paint(0xd0ccc4, Skin.Brick), CONCRETE = paint(0xa7a59c, Skin.Stone), SLAB = paint(0xa8a396, Skin.Stone), SILL = paint(0xc3c1b9, Skin.Stone);
const FRAME = paint(0xeceeed, Skin.Paint), BOX = paint(0xb4b8ba, Skin.Smooth), SLAT = paint(0x5d5f62, Skin.Smooth), REVEAL = paint(0xb3aea2, Skin.Stone, 0.75), BOARD = paint(0xcac7bd, Skin.Paint), TILES = paint(0x594a41, Skin.Roof), EDGE = paint(0x4b423c, Skin.Stone);
const ZINC = paint(0x9da5a8, Skin.Metal), STEEL = paint(0xb4babc, Skin.Metal), DOOR = paint(0x9b9fa1, Skin.Smooth), BRICK_BLOCK = paint(0xa9a99f, Skin.Stone), GLASS_BLOCK = paint(0x8f9896, Skin.Smooth), TREAD = paint(0x7d7a72, Skin.Stone), NIGHTBLUE = paint(0x24333a, Skin.Paint);
/** The red of the entrance; the station takes it up. */
export const RED = 0xb4262c;
const LACQUER = paint(RED, Skin.Paint);

/** Edge of the painted third, from the north; height of the concrete base; the three storeys: sill and upper edge of the openings; the basement windows. */
const PART = 6.4, BASE = 1.12, SILLS = [2.13, 5.37, 8.6], HIGH = 1.63, LOW = [0.05, 0.64];
const EAVES = 11.02, PEAK = 14.42, OVER = 0.66, FRONT = 0.52, SLOPE = (PEAK - EAVES) / (WIDE / 2);
const NORTH = side(NE, NW, G), WEST = side(NW, SW, G), SOUTH = side(SW, SE, G), EAST = side(SE, NE, G);

/** Opening: from, to, sill, top, lights; `down`: share of the glass behind the lowered slats; `plain`: without box, slab and sill (basement). */
interface Window { s: [number, number]; v: [number, number]; lights: number; down?: number; plain?: boolean }
const rows = (s0: number, s1: number, lights: number, down = [0, 0, 0], which = [0, 1, 2]): Window[] => which.map(k => ({ s: [s0, s1], v: [SILLS[k], SILLS[k] + HIGH], lights, down: down[k] }));
const cellar = (s0: number, s1: number, lights: number): Window => ({ s: [s0, s1], v: [LOW[0], LOW[1]], lights, plain: true });

const DEEP = 0.17;
function window_(b: Builder, f: Frame, w: Window) {
  const [s0, s1] = w.s, [v0, v1] = w.v, m = b.main, d = -DEEP, box = w.plain ? 0 : v1 - v0 > 1.4 ? 0.29 : 0, top = v1 - box, open = w.down ?? 0;
  b.pane(f, rect(s0, s1, v0, top), d, { room: [s1 - s0 + 1.6, 2.8, 6, 1] });
  const bar = (a: number, c: number, y0: number, y1: number) => m.box(f, a, c, y0, y1, d, d + 0.055, FRAME, y1 - y0 > c - a ? 'tb' : 'lr');
  for (let i = 0; i <= w.lights; i++) { const s = s0 + (s1 - s0) * i / w.lights, e = i % w.lights ? 0.05 : 0.07; bar(Math.max(s0, s - e), Math.min(s1, s + e), v0, top); } bar(s0, s1, v0, v0 + 0.07); bar(s0, s1, top - 0.07, top);
  if (box) m.box(f, s0, s1, top, v1, d, -0.03, BOX, 'lrt');
  if (!w.plain) { const o = v1 - v0 > 1.4 ? 0.13 : 0.08; m.box(f, s0 - o, s1 + o, v1, v1 + 0.075, 0, 0.13, SLAB); m.box(f, s0 - o, s1 + o, v0 - 0.1, v0, -0.02, 0.1, SILL); }
  if (open) { const low = top - (top - v0) * open, n = Math.round((top - low) / 0.078); for (let i = 0; i < n; i++) { const y = low + (i + 0.5) * (top - low) / n; b.fine.quad(f, [s0 + 0.02, y - 0.026, d + 0.1], [s1 - 0.02, y - 0.026, d + 0.1], [s1 - 0.02, y + 0.026, d + 0.075], [s0 + 0.02, y + 0.026, d + 0.075], SLAT); }
    for (const e of [0.1, 0.9]) b.fine.box(f, s0 + (s1 - s0) * e - 0.008, s0 + (s1 - s0) * e + 0.008, low, top, d + 0.095, d + 0.11, SLAT, 'tb'); }
}

/** A wall: concrete base, brick above it up to `top`, both with their openings. */
function wall(b: Builder, f: Frame, s0: number, s1: number, top: P2[], brick: Paint, windows: Window[], extra: Hole[] = []) {
  const holes = windows.map((w): Hole => ({ at: rect(...w.s, ...w.v), deep: DEEP, edge: w.plain ? { ...CONCRETE, ao: 0.7 } : REVEAL }));
  b.wall(f, [[s0, BASE], [s1, BASE], ...top], [...holes.filter((_, i) => !windows[i].plain), ...extra], 0, brick, 99);
  b.wall(f, rect(s0, s1, -0.5, BASE), holes.filter((_, i) => windows[i].plain), 0, CONCRETE, 99); for (const w of windows) window_(b, f, w);
}

const gable: P2[] = [[WIDE, EAVES], [WIDE / 2, PEAK], [0, EAVES]], mirror = (a: number, c: number): [number, number] => [WIDE - c, WIDE - a];
const level = (s0: number, s1: number): P2[] => [[s1, EAVES], [s0, EAVES]];
const north: Step = b => wall(b, NORTH, 0, WIDE, gable, WHITEWASH, [...rows(...mirror(9.24, 12.06), 4, [0, 0, 0.93]), ...rows(...mirror(1.22, 4.1), 4), cellar(...mirror(2.75, 4.16), 2), cellar(...mirror(6.04, 7.3), 2)]);
const south: Step = b => wall(b, SOUTH, 0, WIDE, gable, CLINKER, [...rows(1.2, 4.05, 4, [0, 0.5, 0]), ...rows(9.2, 12.05, 4, [0.95, 0, 0]), cellar(2.7, 4.1, 2), cellar(9.2, 10.6, 2)]);
const west: Step = b => {
  wall(b, WEST, 0, PART, level(0, PART), WHITEWASH, rows(1.08, 4.03, 4));
  wall(b, WEST, PART, LONG, level(PART, LONG), WEATHERED, [...rows(7.38, 10.4, 4, undefined, [1, 2]), { s: [8.2, 11.18], v: [2.7, SILLS[0] + HIGH], lights: 4 }, ...rows(11.6, 12.98, 2, undefined, [1, 2]), ...rows(13.65, 16.72, 4, [0, 0, 1]), ...rows(17.25, 20.3, 4, [0, 0, 1]), cellar(8.2, 10.03, 2), cellar(13.5, 16.3, 4), cellar(17.08, 19.9, 4)]);
};

const eastWall: Step = b => {
  const cut = LONG - PART, small = [[0.66, 1.48], [2.92, 3.74]].flatMap(([s0, s1]) => SILLS.map((v): Window => ({ s: [s0, s1], v: [v + 0.43, v + HIGH], lights: 1 })));
  const blocks: [number, number, number, number, number][] = [[5.03, 6.37, 1.52, 7.0, 14], [5.03, 6.37, 7.97, 10.28, 6]], door: Hole = { at: rect(7.12, 9.46, BASE + 0.005, 3.68), deep: 0.42, edge: LACQUER };
  wall(b, EAST, 0, cut, level(0, cut), CLINKER, [...small, ...rows(10.76, 13.9, 4, [0.96, 0, 0.62]), cellar(0.6, 1.45, 1), cellar(10.88, 13.92, 4)], [...blocks.map(([s0, s1, v0, v1]): Hole => ({ at: rect(s0, s1, v0, v1), deep: 0.12, edge: REVEAL })), door]);
  wall(b, EAST, cut, LONG, level(cut, LONG), WHITEWASH, [...rows(17.28, 20.28, 4, [0, 0.4, 0]), cellar(17.38, 20.2, 4)]);
  // Staircase: grid of concrete with small panes, 4 to a row.
  const m = b.main; for (const [s0, s1, v0, v1, n] of blocks) {
    m.quad(EAST, [s0, v0, -0.12], [s1, v0, -0.12], [s1, v1, -0.12], [s0, v1, -0.12], GLASS_BLOCK); b.pane(EAST, rect(s0, s1, v0, v1), -0.115, { room: [3, v1 - v0 + 1, 2.4, 1] }); m.box(EAST, s0 - 0.08, s1 + 0.08, v1, v1 + 0.07, 0, 0.1, SLAB);
    for (let i = 0; i <= 4; i++) { const s = s0 + (s1 - s0) * i / 4, e = i % 4 ? 0.03 : 0.045; m.box(EAST, Math.max(s0, s - e), Math.min(s1, s + e), v0, v1, -0.11, -0.015, BRICK_BLOCK, 'tb'); } for (let i = 0; i <= n; i++) { const v = v0 + (v1 - v0) * i / n; m.box(EAST, s0, s1, Math.max(v0, v - 0.03), Math.min(v1, v + 0.03), -0.11, -0.02, BRICK_BLOCK, 'lr'); }
  }
};

/** Red frame, door with bars, fixed glass beside it, thin canopy with a curved edge, steps between low walls, plants in them. */
const entrance: Step = b => {
  const m = b.main, f = EAST, [s0, s1, land, foot] = STEPS as [number, number, number, number], d = -0.42;
  for (const [a, c, y0, y1] of [[6.86, 7.12, BASE, 3.94], [9.46, 9.72, BASE, 3.94], [7.12, 9.46, 3.68, 3.94]]) { m.box(f, a, c, y0, y1, 0, 0.05, LACQUER, 'b'); m.box(f, a + (c - a > 1 ? 0 : 0.08), c - (c - a > 1 ? 0 : 0.08), y0, y1 - 0.08, 0.05, 0.075, LACQUER, 'b'); }
  b.pane(f, rect(7.12, 9.46, BASE + 0.45, 3.68), d, { room: [3.4, 3, 6, 1.6] }); m.box(f, 7.12, 8.36, BASE, BASE + 0.45, d, d + 0.06, DOOR, 'lrb'); m.box(f, 8.36, 9.46, BASE, BASE + 0.45, d, d + 0.05, CONCRETE, 'lrb');
  for (const [a, c, y0, y1] of [[7.12, 7.22, BASE, 3.68], [8.26, 8.4, BASE, 3.68], [9.38, 9.46, BASE, 3.68], [7.12, 8.4, 3.58, 3.68], [8.4, 9.46, 3.6, 3.68]]) m.box(f, a, c, y0, y1, d, d + 0.07, DOOR, 'b'); for (let i = 1; i < 6; i++) b.fine.box(f, 7.22 + i * 0.173 - 0.012, 7.22 + i * 0.173 + 0.012, BASE + 0.45, 3.58, d + 0.03, d + 0.06, STEEL, 'tb'); b.fine.box(f, 8.17, 8.21, 2.0, 2.5, d + 0.07, d + 0.13, STEEL);
  // Canopy: straight at the wall, its front a flat arc.
  const arc = Array.from({ length: 13 }, (_, i): P2 => { const u = i / 12 * 2 - 1; return [8.2 + u * 2.0, 0.42 + 1.2 * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 3.2))]; }), v = 4.38, ring: P2[] = [[6.2, 0], ...arc, [10.2, 0]];
  const cap = (y: number, up: boolean, p: Paint) => { for (let i = 1; i < ring.length - 1; i++) { const t: V3[] = [f.at(8.2, y, 0), f.at(...[ring[i][0], y, ring[i][1]] as V3), f.at(...[ring[i + 1][0], y, ring[i + 1][1]] as V3)]; if (up !== flat(t)[1] > 0) t.reverse(); m.face(t, [0, up ? 1 : -1, 0], p); } const e: V3[] = [f.at(8.2, y, 0), f.at(6.2, y, 0), f.at(ring[1][0], y, ring[1][1])]; if (up !== flat(e)[1] > 0) e.reverse(); m.face(e, [0, up ? 1 : -1, 0], p); };
  cap(v + 0.1, true, SLAB); cap(v, false, { ...CONCRETE, ao: 0.6 }); for (let i = 1; i < ring.length; i++) { const [a, c] = ring[i - 1], [e, g] = ring[i], q = [f.at(a, v, c), f.at(e, v, g), f.at(e, v + 0.1, g), f.at(a, v + 0.1, c)]; m.face(q, flat(q), SLAB); }
  b.fine.box(f, 8.05, 8.35, v - 0.05, v, 0.55, 0.85, FRAME, 't');
  // Steps, landing, low walls with earth in them.
  const n = 6, rise = BASE / n, run = (foot - land) / (n - 1); for (let i = 0; i < n; i++) { const y = BASE - i * rise, out = land + i * run; m.box(f, s0, s1, -0.3, y - 0.05, 0, out - 0.04, CONCRETE, 'lrbt'); m.box(f, s0, s1, y - 0.05, y, i ? out - run : 0, out, TREAD, 'lr'); }
  for (const [a, c, out] of TROUGHS) { m.box(f, a, c, -0.3, BASE + 0.02, 0, out, CONCRETE, 'b'); b.fine.quad(f, [a + 0.12, BASE + 0.03, out - 0.12], [c - 0.12, BASE + 0.03, out - 0.12], [c - 0.12, BASE + 0.03, 0.05], [a + 0.12, BASE + 0.03, 0.05], paint(0x4a3f31, Skin.Stone)); climbers(b, f, a, c, out); }
  b.fine.pipe([f.at(s0 + 0.08, 0.05, foot + 0.1), f.at(s0 + 0.08, 0.95, foot + 0.1), f.at(s0 + 0.08, BASE + 0.95, land + 0.1), f.at(s0 + 0.08, BASE + 0.95, 0.35)], 0.022, STEEL); b.fine.pipe([f.at(s0 + 0.08, BASE, 0.9), f.at(s0 + 0.08, BASE + 0.95, 0.9)], 0.02, STEEL);
};

/** Green that climbs on wires: small leaves, the same every time. */
function climbers(b: Builder, f: Frame, s0: number, s1: number, out: number) {
  let k = Math.round(s0 * 100); const rnd = () => { k = (k * 16807 + 11) % 2147483647; return k / 2147483647; }, greens = [0x4d6b34, 0x5b7a3c, 0x40592c].map(c => paint(c, Skin.Stone));
  for (let i = 0; i < 150; i++) { const s = s0 + 0.15 + rnd() * (s1 - s0 - 0.3), v = BASE + 0.05 + rnd() * rnd() * 1.75, d = 0.12 + rnd() * (out - 0.4) * 0.6, a = 0.05 + rnd() * 0.06, t = (rnd() - 0.5) * 0.1; b.fine.quad(f, [s - a, v, d], [s + a * 0.3, v - a, d + t], [s + a, v + a * 0.4, d + 0.03], [s - a * 0.2, v + a, d - t], greens[i % 3]); }
}

const roof: Step = b => {
  const m = b.main, tilt = (d: number) => EAVES + SLOPE * d + 0.2, edge = tilt(-OVER), top = tilt(WIDE / 2);
  for (const [f, l] of [[WEST, LONG], [EAST, LONG]] as const) {
    slab(b, [f.at(-FRONT, edge, OVER), f.at(l + FRONT, edge, OVER), f.at(l + FRONT, top, -WIDE / 2), f.at(-FRONT, top, -WIDE / 2)], 0.13, TILES, BOARD);
    for (let i = 0, n = 24; i <= n; i++) { const s = -FRONT + 0.1 + i * (l + 2 * FRONT - 0.2) / n; m.beam(f.at(s, edge - 0.2, OVER - 0.05), f.at(s, tilt(0.1) - 0.2, -0.1), 0.09, 0.14, [0, 1, 0], BOARD); }
    b.fine.pipe([f.at(-FRONT, edge - 0.05, OVER + 0.07), f.at(l + FRONT, edge - 0.05, OVER + 0.07)], 0.075, ZINC);
  }
  // White verge boards, the dark ends of the tiles above them.
  for (const f of [NORTH, SOUTH]) for (const e of [-1, 1]) { const p = (d: number, y: number, out: number) => f.at(WIDE / 2 + e * (WIDE / 2 - d), y, out), a = -OVER, z = WIDE / 2; m.beam(p(a, tilt(a) - 0.17, FRONT), p(z, tilt(z) - 0.17, FRONT), 0.05, 0.2, [0, 1, 0], BOARD); m.beam(p(a, tilt(a) + 0.01, FRONT + 0.02), p(z, tilt(z) + 0.01, FRONT + 0.02), 0.09, 0.09, [0, 1, 0], EDGE); }
  m.beam(NORTH.at(WIDE / 2, top + 0.03, FRONT), SOUTH.at(WIDE / 2, top + 0.03, FRONT), 0.24, 0.1, [0, 1, 0], EDGE);
  // Rooflights, vents: aerial image, moved back by the lean of the picture.
  const on = (f: Frame, s: number, d: number, up = 0) => f.at(s, tilt(d) + up, -d);
  for (const [f, s, d, light] of [[WEST, 5.9, 2.6, 0], [WEST, 10.3, 2.7, 0], [WEST, 15.4, 3.0, 1], [EAST, 15.2, 4.6, 0], [EAST, 10.7, 4.4, 0]] as const) {
    const at = (a: number, c: number, u: number) => on(f, s + a, d + c, u), k = 0.42, h = 0.52, q = (u: number, e: number) => [at(-k - e, -h - e, u), at(k + e, -h - e, u), at(k + e, h + e, u), at(-k - e, h + e, u)]; const lid = q(0.1, 0.07), pane = q(0.12, 0); m.face(lid, flat(lid), ZINC); m.face(pane, flat(pane), paint(light ? 0xb9c6cc : 0x39434a, Skin.Smooth));
    const low = q(-0.02, 0.07); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, w = [low[i], low[j], lid[j], lid[i]]; m.face(w, flat(w), ZINC); }
  }
  for (const [f, s, d, r, h] of [[WEST, 1.6, 6.2, 0.11, 0.55], [EAST, 19.2, 6.1, 0.16, 0.6], [EAST, 6.6, 5.6, 0.09, 0.45], [EAST, 5.8, 5.6, 0.09, 0.45], [WEST, 17.3, 1.2, 0.09, 0.4], [WEST, 17.4, 2.4, 0.09, 0.4]] as const) { const [x, y, z] = on(f, s, d); b.lathe(x, z, [[r, y - 0.1], [r, y + h], [r * 1.5, y + h], [r * 1.5, y + h + 0.06], [0, y + h + 0.1]], 8, ZINC, 0, true); }
};

/** Rain pipes from the gutters. */
const pipes: Step = b => {
  for (const [f, s, foot] of [[EAST, 14.8, 0.1], [EAST, 0.12, 0.1], [WEST, 6.98, 0.1], [WEST, LONG - 0.1, 0.1]] as const) {
    const y = EAVES - 0.42; b.main.pipe([f.at(s, y + 0.1, OVER + 0.07), f.at(s, y - 0.05, OVER), f.at(s, y - 0.55, 0.12), f.at(s, y - 0.8, 0.09), f.at(s, foot, 0.09)], 0.05, ZINC, 6); for (let v = 1.2; v < 10; v += 2.9) b.fine.box(f, s - 0.07, s + 0.07, v, v + 0.04, 0, 0.15, ZINC);
  }
};

/** Strokes of the letters, one unit high without the risers, as four-cornered pieces; stencil gaps as on the house. */
const arcs = (x: number, y: number, r: number, thick: number, a0: number, a1: number, n: number, wide = 1): P2[][] => Array.from({ length: n }, (_, i) => { const p = (k: number, q: number): P2 => { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; return [x + Math.cos(a) * q * wide, y + Math.sin(a) * q]; }; return [p(i, r - thick), p(i, r), p(i + 1, r), p(i + 1, r - thick)]; });
const T = 0.27, Q = (a: number, b: number, c: number, d: number): P2[] => [[a, b], [c, b], [c, d], [a, d]];
const hook = (x: number, w: number): P2[][] => { const r = w / 2; return [...arcs(x + r, 1 - r, r, T, 128, 0, 8), Q(x + w - T, 0, x + w, 1 - r)]; };
const GLYPHS: Record<string, [P2[][], number]> = {
  z: [[Q(0, 0, 0.84, 0.25), Q(0, 0.75, 0.84, 1), [[0, 0.3], [0.3, 0.3], [0.84, 0.7], [0.5, 0.7]]], 0.84],
  e: [[...arcs(0.45, 0.5, 0.5, T, 14, 172, 10, 0.9), ...arcs(0.45, 0.5, 0.5, T, 188, 322, 9, 0.9), Q(0.24, 0.4, 0.9, 0.58)], 0.9],
  m: [[Q(0, 0, T, 1), ...hook(0.23, 0.6), ...hook(0.76, 0.6)], 1.36], n: [[Q(0, 0, T, 1), ...hook(0.2, 0.68)], 0.88],
  t: [[Q(0.16, 0.24, 0.16 + T, 0.72), Q(0, 0.76, 0.62, 1), Q(0.16, 1.04, 0.16 + T, 1.3), ...arcs(0.44, 0.28, 0.28, T, 180, 285, 5)], 0.62], i: [[Q(0, 0, T, 1), Q(0, 1.1, T, 1.36)], T] };
/** The name of the house, red, from the bottom up beside the staircase. */
const name: Step = b => {
  const word = [...'zementi'], gap = 0.16, long = word.reduce((l, c) => l + GLYPHS[c][1] + gap, -gap), v0 = 5.23, k = (8.8 - v0) / long, base = 7.86; let x = 0;
  for (const c of word) { const [parts, w] = GLYPHS[c]; for (const p of parts) { const q = p.map(([a, h]): V3 => EAST.at(base - h * k, v0 + (x + a) * k, 0.03)), n = flat(q); b.main.face(n[0] * EAST.n[0] + n[2] * EAST.n[1] < 0 ? q.reverse() : q, [EAST.n[0], 0, EAST.n[1]], LACQUER); } x += w + gap; }
};

/** Waste containers of galvanised steel, letter box, ash tray: what stands beside the steps. */
const beside: Step = b => {
  const m = b.main, f = EAST; for (const [s, d] of CONTAINERS) {
    const wide = 0.56, deep = 0.42, body = (y0: number, y1: number, e0: number, e1: number, p: Paint) => { const q = (e: number, y: number) => [[-wide + e, -deep + e], [wide - e, -deep + e], [wide - e, deep - e], [-wide + e, deep - e]].map(([a, c]) => f.at(s + a, y, d + c)), lo = q(e0, y0), hi = q(e1, y1); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, w = [lo[j], lo[i], hi[i], hi[j]]; m.face(w, flat(w), p); } const lid = [...hi].reverse(); m.face(lid, flat(lid), p); };
    body(0.2, 1.05, 0.08, 0, STEEL); body(1.05, 1.1, -0.03, -0.03, STEEL); body(1.1, 1.22, 0.02, 0.14, STEEL); for (const e of [-0.28, 0, 0.28]) b.fine.box(f, s + e - 0.03, s + e + 0.03, 0.3, 1.0, deep - 0.06, deep + 0.03, ZINC); for (const a of [-0.42, 0.42]) for (const c of [-0.3, 0.3]) b.fine.box(f, s + a - 0.03, s + a + 0.03, 0.02, 0.2, d + c - 0.07, d + c + 0.07, NIGHTBLUE);
  }
  { const [s, d] = LETTERS; for (const e of [-0.2, 0.2]) m.box(f, s + e - 0.025, s + e + 0.025, 0, 1.1, d - 0.025, d + 0.025, NIGHTBLUE, 'b'); m.box(f, s - 0.2, s + 0.2, 0.85, 1.4, d - 0.16, d + 0.16, NIGHTBLUE); b.fine.box(f, s - 0.15, s + 0.15, 1.28, 1.37, d + 0.16, d + 0.165, FRAME); }
  { const [x, , z] = f.at(ASH[0], 0, ASH[1]); b.lathe(x, z, [[0.16, G], [0.16, G + 1.02], [0, G + 1.04]], 10, STEEL, 0, true); b.fine.box(f, ASH[0] - 0.09, ASH[0] + 0.09, 0.78, 0.88, ASH[1] + 0.1, ASH[1] + 0.165, NIGHTBLUE); }
};

/** Walls inside, so that the sun does not shine through the house from window to window. */
const inner: Step = b => { const m = b.main, dark = paint(0x55524c), t = WIDE / 2; m.quad(NORTH, [t, 0, -1], [t, 0, -LONG + 1], [t, PEAK - 0.4, -LONG + 1], [t, PEAK - 0.4, -1], dark); for (const d of [-6.6, -LONG + 6.6]) m.quad(NORTH, [0.3, 0, d], [WIDE - 0.3, 0, d], [WIDE - 0.3, EAVES, d], [0.3, EAVES, d], dark); };

export const house: Step[] = [inner, north, south, west, eastWall, entrance, roof, pipes, name, beside];
