/**
 * HPSZ: the white building on pillars at the Aarauerstrasse with its glazed upper storey, and the wing behind it with slats in blue grey, long rows of windows
 * towards the yard, round windows and walls of glass blocks towards the Wartburgweg, terraces and five roofs like saw-teeth.
 * Drawn by src/churches.ts with its tile; measures in src/hpsz-house-plan.ts.
 */
import * as THREE from 'three';
import type { Step } from './churches';
import { type Frame, Mesher, type Paint, Skin, type V3, solidMaterial } from './facade';
import { BEAT, BRIDGES, CORE, CURVE, DEEP, DOORS, EDGE, GALLERY, GAP, GROUPS, HIGH, JOINTS, LONG, LOW, MEET, NORTH, OUT, PILLARS, RAMP, ROUND, ROUNDS, SOUTH, STAIR, TEETH, TERRACES, WEST, Y, at, curve, pillarAt, windowAt } from './hpsz-house-plan';
import { type Builder, type Hole, type P2, paint, rect, round, side, span } from './town-buildings';

/** The letters above the entrance (photo of January 2027). */
const LETTERS = true;
/** Added to a skin: below a roof, no snow. */
const DRY = 16;
const PLASTER = paint(0xe6e3dc), SHADY = paint(0xd9d7d0, Skin.Plaster + DRY), SOFFIT = paint(0xcfcdc6, Skin.Plaster + DRY, 0.75), PILLAR = paint(0xe2e0da, Skin.Plaster + DRY), REVEAL = paint(0xb9c6cb, Skin.Paint, 0.8), FRAME = paint(0xa9bcc4, Skin.Paint), WHITE = paint(0xe4e8ea, Skin.Paint), LIP = paint(0x3a3e40, Skin.Paint), UNDER = paint(0xa5a49e, Skin.Plaster + DRY, 0.8);
const SLATS = paint(0x8599a5, Skin.Slats), CROWN = paint(0x2b3f4a, Skin.Paint), POST = paint(0xb3c4d0, Skin.Paint), BLUE = paint(0x1d4659, Skin.Paint), SEAM = paint(0x55656f, Skin.Paint), ZINC = paint(0x9aa2a8, Skin.Metal), SHEET = paint(0x8f979c, Skin.Smooth), FASCIA = paint(0x93a4ae, Skin.Paint), COURT = paint(0xdcd9d0);
const CONCRETE = paint(0x9b978c, Skin.Stone), FLOOR = paint(0x9d9a92, Skin.Stone + DRY), ASPHALT = paint(0x77757a, Skin.Stone + DRY), YELLOW = paint(0xc9a227, Skin.Paint + DRY), STEP = paint(0x928f87, Skin.Stone), STEEL = paint(0xaab0b3, Skin.Metal), BARS = paint(0x868c90, Skin.Metal), PANEL = paint(0xb9c2c3, Skin.Paint + DRY), GRAVEL = paint(0x9c978c), SEDUM = paint(0x6d5c40, Skin.Sedum), SUNNY = paint(0x262b33, Skin.Smooth), DOME = paint(0xeef0f0, Skin.Smooth);
const BEIGE = paint(0x9c958f, Skin.Smooth), BLIND = paint(0x45484a, Skin.Smooth), SLAT = paint(0x6b6e70, Skin.Smooth), CLOTH = paint(0xddd6bd, Skin.Paint), GROUT = paint(0x8d918d, Skin.Paint), DOORS_BLUE = paint(0x9db4c4, Skin.Paint), INK = paint(0x23357f, Skin.Smooth), CANVAS = paint(0xd6cdb9, Skin.Paint), DECK = paint(0x8a8378, Skin.Stone);
/** Kinds of panes in src/glass.ts: dark by day, lit at night; a room with curtains. */
const LIT = -2.45, ROOM = 0;
/** Behind most windows towards the yard no curtain is drawn: the glass is dark by day. */
const open = (no: number) => { const q = Math.sin(no * 78.233 + 1.7) * 43758.5; return q - Math.floor(q) < 0.72 ? LIT : ROOM; };

/** Wide even roofs: they cast no shadow, or the coarse pixels of the shadow map would draw stripes on them. Something below them casts it. */
let calm = new Mesher();

const front = (a: P2, b: P2): [Frame, number] => { const p = at(...a), q = at(...b); return [side(p, q, 0), span(p, q)]; };
const plate = (b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, p: Paint, m = b.main) => m.quad(f, [s0, v0, d], [s1, v0, d], [s1, v1, d], [s0, v1, d], p);
const spot = (u: number, v: number, y: number): V3 => { const [x, z] = at(u, v); return [x, y, z]; };
/** Level or tilted piece over corners in the plan, [u, v, height]; it always looks up, or down. */
function sheet(m: Mesher, corners: V3[], p: Paint, down = false) {
  const q = corners.map(([u, v, y]) => spot(u, v, y)), [a, b, c] = q, n: V3 = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  const l = Math.hypot(...n) || 1, turn = n[1] < 0 !== down ? -1 : 1; if (turn < 0) q.reverse(); m.face(q, n.map(e => e / l * turn) as V3, p);
}
const level = (m: Mesher, [u0, u1, v0, v1]: number[], y: number, p: Paint, down = false) => sheet(m, [[u0, v0, y], [u1, v0, y], [u1, v1, y], [u0, v1, y]], p, down);
function reveal(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d0: number, d1: number, p: Paint, sill = p) {
  b.main.quad(f, [s0, v0, d1], [s0, v0, d0], [s0, v1, d0], [s0, v1, d1], p); b.main.quad(f, [s1, v0, d0], [s1, v0, d1], [s1, v1, d1], [s1, v1, d0], p);
  b.main.quad(f, [s0, v0, d1], [s1, v0, d1], [s1, v0, d0], [s0, v0, d0], sill); b.main.quad(f, [s0, v1, d0], [s1, v1, d0], [s1, v1, d1], [s0, v1, d1], { ...p, ao: 0.55 });
}
const glass = (b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, floor = v0 - 0.7, kind = LIT) => b.pane(f, rect(s0, s1, v0, v1), d, { kind, room: [s1 - s0 + 1.2, 3.1, 6.5, (v0 + v1) / 2 - floor] });

// --- white building -----------------------------------------------------------------------

/** One front with two rows of windows; `middles` along the front. */
function whiteWall(b: Builder, from: P2, to: P2, middles: number[], low = Y.soffit) {
  const [f, L] = front(from, to), holes: Hole[] = []; for (const s of middles) for (const [v0, v1] of [[Y.low, Y.low1], [Y.high, Y.high1]]) {
    const a = s - 0.5, e = s + 0.5, d = -0.34; holes.push({ at: rect(a, e, v0, v1), deep: -d, edge: REVEAL }); glass(b, f, a + 0.05, e - 0.05, v0 + 0.06, v1 - 0.05, d + 0.005, v0 - 0.85, ROOM);
    for (const [p, q, y0, y1] of [[a, a + 0.07, v0, v1], [e - 0.07, e, v0, v1], [s - 0.045, s + 0.045, v0, v1], [a, e, v0, v0 + 0.08], [a, e, v1 - 0.07, v1]]) b.main.box(f, p, q, y0, y1, d, d + 0.06, WHITE);
    for (const [p, q, y0, y1] of [[a - 0.07, a, v0 - 0.05, v1 + 0.07], [e, e + 0.07, v0 - 0.05, v1 + 0.07], [a, e, v1, v1 + 0.07]]) b.main.box(f, p, q, y0, y1, 0, 0.05, FRAME); b.main.box(f, a - 0.09, e + 0.09, v0 - 0.07, v0, 0, 0.12, FRAME);
  }
  b.wall(f, rect(0, L, low, Y.wall), holes, 0, PLASTER, 99); return f;
}

function whiteHouse(b: Builder) {
  const all = Array.from({ length: 12 }, (_, i) => windowAt(i)); whiteWall(b, [LONG, 0], [0, 0], all.map(u => LONG - u)); whiteWall(b, [LONG, DEEP], [LONG, 0], []);
  whiteWall(b, [12.5, DEEP], [LONG, DEEP], all.slice(4).map(u => u - 12.5)); const [w, W] = front([0, 0], [0, DEEP]), [s] = front([0, DEEP], [LONG, DEEP]);
  b.wall(w, [[0, Y.soffit], [CORE[2], Y.soffit], [CORE[2], Y.base], [W, Y.base], [W, Y.wall], [0, Y.wall]], [], 0, PLASTER, 99);
  // Side towards the gap: a door and two round lamps.
  const door = rect(1.52, 2.62, 399.25, 401.4); b.wall(s, [[0, Y.base], [1.52, Y.base], [1.52, 401.4], [2.62, 401.4], [2.62, Y.base], [12.5, Y.base], [12.5, Y.wall], [0, Y.wall]], [], 0, PLASTER, 99);
  reveal(b, s, 1.52, 2.62, 399.25, 401.4, -0.12, 0.02, FRAME); b.plate(s, door, -0.12, DOORS_BLUE); b.fine.box(s, 2.38, 2.5, 400.28, 400.31, -0.12, -0.04, STEEL); for (const q of [1.15, 3.7]) { const [x, z] = at(q, DEEP + 0.12); b.lathe(x, z, [[0, 401.3], [0.1, 401.34], [0.14, 401.45], [0.1, 401.56], [0, 401.6]], 10, DOME, 0, true, b.fine); }
  for (const [f, s0, s1] of [[w, CORE[2], W], [s, 0, 1.52], [s, 2.62, 12.5]] as [Frame, number, number][]) { plate(b, f, s0, s1, 397.9, Y.sill, 0.01, CONCRETE); b.main.box(f, s0, s1, Y.sill, Y.base, 0, 0.05, WHITE); } plate(b, s, 1.52, 2.62, 397.9, 399.25, 0.01, CONCRETE);
  // Projecting roof with its thin dark edge.
  const o = 0.6, ring: [P2, P2][] = [[[LONG, 0], [0, 0]], [[0, 0], [0, DEEP]], [[0, DEEP], [LONG, DEEP]], [[LONG, DEEP], [LONG, 0]]];
  for (const [p, q] of ring) {
    const [f, L] = front(p, q); b.main.quad(f, [-o, 410.52, o], [0, Y.wall, 0], [L, Y.wall, 0], [L + o, 410.52, o], UNDER); b.main.quad(f, [-o, 410.52, o], [L + o, 410.52, o], [L + o, Y.roof, o], [-o, Y.roof, o], LIP);
    b.main.quad(f, [-o, Y.roof, o], [L + o, Y.roof, o], [L, Y.roof + 0.03, 0], [0, Y.roof + 0.03, 0], { ...ZINC, color: 0x6e726f });
  }
  level(calm, [0, LONG, 0, DEEP], Y.roof + 0.02, GRAVEL); level(b.main, [0, LONG, 0, DEEP], 410.3, LIP);
}

/** Upper storey: glazed, set back, below a wide flat roof with long skylights; at its eastern end a terrace. */
function attic(b: Builder) {
  const [u0, u1, v0, v1] = [0.5, 31.4, 1.9, 10.8], foot = Y.roof, bar = 412.1, T = Y.attic;
  for (const [p, q, open] of [[[u1, v0], [u0, v0], 1], [[u0, v1], [u1, v1], 1], [[u1, v1], [u1, v0], 1], [[u0, v0], [u0, v1], 0]] as [P2, P2, number][]) {
    const [f, L] = front(p, q); if (!open) { plate(b, f, 0, L, foot, bar, 0, SHADY); continue; }
    plate(b, f, 0, L, foot, 410.95, 0, WHITE); const n = Math.round(L / 1.58); glass(b, f, 0, L / 2, 410.95, bar, -0.02, foot); glass(b, f, L / 2, L, 410.95, bar, -0.02, foot);
    for (let i = 0; i <= n; i++) b.main.box(f, Math.max(0, L * i / n - 0.05), Math.min(L, L * i / n + 0.05), 410.95, bar, -0.02, 0.04, FRAME, 'tb');
  }
  const R = [-0.26, 33.7, 0.8, 11.8]; for (const [p, q] of [[[R[1], R[2]], [R[0], R[2]]], [[R[0], R[2]], [R[0], R[3]]], [[R[0], R[3]], [R[1], R[3]]], [[R[1], R[3]], [R[1], R[2]]]] as [P2, P2][]) {
    const [f, L] = front(p, q); b.main.quad(f, [0, 412.15, 0], [L, 412.15, 0], [L, Y.attic - 0.06, 0], [0, Y.attic - 0.06, 0], FASCIA); b.main.box(f, -0.04, L + 0.04, Y.attic - 0.06, Y.attic, -0.3, 0.05, LIP);
  }
  sheet(b.main, [[R[0], R[2], 412.15], [u0, v0, bar], [u1, v0, bar], [R[1], R[2], 412.15]], UNDER, true); sheet(b.main, [[R[1], R[3], 412.15], [u1, v1, bar], [u0, v1, bar], [R[0], R[3], 412.15]], UNDER, true); sheet(b.main, [[R[1], R[2], 412.15], [u1, v0, bar], [u1, v1, bar], [R[1], R[3], 412.15]], UNDER, true); sheet(b.main, [[R[0], R[3], 412.15], [u0, v1, bar], [u0, v0, bar], [R[0], R[2], 412.15]], UNDER, true);
  level(calm, [R[0] + 0.2, R[1] - 0.2, R[2] + 0.2, R[3] - 0.2], T - 0.08, SEDUM); level(b.main, R, T - 0.35, LIP);
  // Two long rows of collectors, domes, the box of the lift, a chimney, closed sunshades on the terrace.
  level(calm, [6.4, 27.5, 2.9, 9.6], T - 0.06, GRAVEL);
  for (const v of [3.9, 7.2]) { for (let i = 0; i < 8; i++) { const a = 6.9 + i * 2.5; sheet(b.main, [[a, v + 1.25, T + 0.1], [a + 2.44, v + 1.25, T + 0.1], [a + 2.44, v, T + 0.8], [a, v, T + 0.8]], SUNNY); } const [f] = front([26.9, v], [6.9, v]); plate(b, f, 0, 20, T - 0.08, T + 0.8, 0, SHEET); for (const e of [6.9, 26.86]) { const [g] = front([e, v + 1.25], [e, v]); b.main.quad(g, [0, T - 0.08, 0], [1.25, T - 0.08, 0], [1.25, T + 0.8, 0], [0, T + 0.1, 0], SHEET); b.main.quad(g, [1.25, T - 0.08, 0], [0, T - 0.08, 0], [0, T + 0.1, 0], [1.25, T + 0.8, 0], SHEET); } }
  for (const [u, v] of [[0.9, 4.6], [0.9, 8.3], [5.1, 6.3], [8.1, 6.3], [14.4, 6.3], [20.8, 6.3]]) { const [x, z] = at(u, v); b.lathe(x, z, [[0.56, T - 0.15], [0.56, T + 0.15], [0.42, T + 0.3], [0, T + 0.4]], 14, DOME, 0, true); }
  const [f] = front([1.5, 8], [4.3, 8]); b.main.box(f, 0, 2.8, T - 0.1, T + 0.7, -2.9, 0, FASCIA, 'b'); const [k] = front([4.3, 5.1], [1.5, 5.1]); plate(b, k, 0, 2.8, T - 0.1, T + 0.7, 0, FASCIA);
  { const [x, z] = at(29.8, 9.2); b.lathe(x, z, [[0.17, T - 0.15], [0.17, T + 0.95], [0.24, T + 0.97], [0.24, T + 1.15], [0, T + 1.17]], 10, CROWN, 0, true); }
  for (const v of [2.9, 9.5]) { const [x, z] = at(36.3, v); b.lathe(x, z, [[0.3, 410.67], [0.3, 410.75], [0.04, 410.76], [0.035, 411.3]], 8, STEEL, 0, true, b.fine); b.lathe(x, z, [[0.06, 411.25], [0.27, 411.4], [0.2, 412.3], [0.07, 413.1], [0.05, 413.25], [0, 413.27]], 8, CANVAS, 0, true); }
}

/** Railing of steel pipes along a line; `floor` gives the height below it. */
function rail(b: Builder, p: P2, q: P2, floor: (u: number, v: number) => number, high = 1, bars = 3, m = b.fine) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / 1.7)), to = (t: number, h: number): V3 => { const u = p[0] + (q[0] - p[0]) * t, v = p[1] + (q[1] - p[1]) * t; return spot(u, v, floor(u, v) + h); };
  for (let i = 0; i <= n; i++) m.beam(to(i / n, -0.05), to(i / n, high), 0.04, 0.04, [1, 0, 0], STEEL);
  for (let i = 0; i < n; i++) for (let k = 0; k < bars; k++) m.beam(to(i / n, high * (1 - k / bars)), to((i + 1) / n, high * (1 - k / bars)), k ? 0.022 : 0.045, k ? 0.022 : 0.045, [0, 1, 0], STEEL);
}

function arcade(b: Builder) {
  const floor = (u: number, v: number) => b.ground(...at(u, v)), top = Y.soffit; level(b.main, [0, LONG, 0, DEEP], top, SOFFIT, true);
  // The floor follows what the wheels stand on.
  const tiles = ([u0, u1, v0, v1]: number[], p = FLOOR) => { const n = Math.max(1, Math.round((u1 - u0) / 2.4)), m = Math.max(1, Math.round((v1 - v0) / 1.8)); for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) sheet(b.main, ([[0, 0], [1, 0], [1, 1], [0, 1]] as P2[]).map(([a, c]): V3 => { const u = u0 + (u1 - u0) * (i + a) / n, v = v0 + (v1 - v0) * (k + c) / m; return [u, v, floor(Math.min(LONG - 0.02, Math.max(0.02, u)), Math.min(DEEP - 0.02, Math.max(EDGE + 0.02, v)))]; }), p); };
  const e = LONG - MEET, c = DEEP - MEET; for (const r of [[0, e, EDGE, CORE[2]], [e, LONG, EDGE, CORE[2]], [CORE[1], e, CORE[2], c], [e, LONG, CORE[2], c], [CORE[1], e, c, DEEP], [e, LONG, c, DEEP], [22.8, CORE[1], c, DEEP], [STAIR[0] - 0.6, STAIR[1] + 0.6, CORE[2], CORE[2] + 0.95]]) tiles(r, r[0] >= CORE[1] && r[2] >= CORE[2] ? ASPHALT : FLOOR);
  // Cars stand below the open end: asphalt with yellow lines.
  for (const [u0, u1, v0, v1] of [...[3.3, 5.7, 8.1, 10.5].map(v => [CORE[1] + 0.3, e, v, v + 0.1]), [CORE[1] + 0.3, CORE[1] + 0.4, 3.4, 10.5]]) sheet(b.fine, ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as P2[]).map(([u, v]): V3 => [u, v, floor(u, v) + 0.012]), YELLOW);
  // Edge of concrete towards the street, broken by the steps.
  for (const [u0, u1] of [[0, STAIR[0]], [STAIR[1], LONG]]) { const [f, L] = front([u1, EDGE], [u0, EDGE]), n = Math.round(L / 2.4); for (let i = 0; i < n; i++) { const s = L * i / n, e = L * (i + 1) / n, y = (q: number) => floor(Math.min(LONG - 0.02, u1 - q + 0.01), 0.02); b.main.quad(f, [s, 397.9, 0], [e, 397.9, 0], [e, y(e), 0], [s, y(s), 0], CONCRETE); } }
  { const [f] = front([0, EDGE], [0, CORE[2]]); plate(b, f, 0, CORE[2] - EDGE, 397.9, 399.45, 0, CONCRETE); }
  const [st, wide] = front([STAIR[1], EDGE], [STAIR[0], EDGE]), ground = b.ground(...at(10, STAIR[2] - 0.15)); for (let i = 0; i < 4; i++) { const y = ground + (399.45 - ground) * (i + 1) / 4, d = (3 - i) * 0.3 - 0.05; b.main.box(st, 0, wide, 397.9, y, -0.4, d, STEP, 'b'); b.fine.box(st, 0, wide, y, y + 0.004, d - 0.05, d, CONCRETE, 'b'); }
  for (const [a, e] of [[-0.42, 0], [wide, wide + 0.42]]) b.main.box(st, a, e, 397.9, 399.47, 0, 0.9, CONCRETE, 'b');
  for (const [u, v] of PILLARS) { const [x, z] = at(u, v), y = floor(u, v); b.lathe(x, z, [[0.335, y - 0.1], [0.335, y + 0.28]], 18, STEEL, 0, true); b.lathe(x, z, [[0.32, y + 0.28], [0.32, top]], 18, PILLAR, 0, true); }
  for (let i = 0; i < 12; i++) if (i !== 2 && i !== 3) { const u0 = pillarAt(i) + 0.45, u1 = pillarAt(i + 1) - 0.45; rail(b, [u0, -0.15], [u1, -0.15], floor, 0.95, 1); }
  rail(b, [pillarAt(3), -0.2], [pillarAt(3), -1.1], (_u, v) => 399.45 + (v + 0.2) * 0.6, 0.95, 1); rail(b, [0.15, 0.95], [0.15, 3], floor, 0.95, 3);
  // Glazed core: large panes between slender posts, in the middle the dark entrance.
  const [f, L] = front([CORE[1], CORE[2]], [CORE[0], CORE[2]]), d0 = CORE[1] - STAIR[1], d1 = CORE[1] - STAIR[0], y = 399.4, cuts: number[] = []; for (let u = 0; u < 11; u++) for (const t of [0, 0.34, 0.67]) cuts.push(CORE[1] - pillarAt(u) - t * 3.165);
  const marks = [0, ...cuts.filter(s => s > 0.4 && s < L - 1.9), L - 1.6].sort((a, c) => a - c); plate(b, f, L - 1.6, L, y, top, 0, SHADY);
  for (let i = 1; i < marks.length; i++) { const s0 = marks[i - 1], s1 = marks[i], mid = (s0 + s1) / 2, way = mid > d0 && mid < d1, d = way ? -0.9 : 0; glass(b, f, s0, s1, y + (way ? 0.02 : 0.25), top, d, y); if (!way) b.main.box(f, s0, s1, y, y + 0.25, -0.02, 0.03, FRAME, 'lrb'); b.main.box(f, s0 - 0.035, s0 + 0.035, y, top, d, d + 0.06, way ? BLUE : FRAME, 'tb'); if (way) b.main.box(f, s0, s1, 401.55, 401.75, d, d + 0.16, CROWN, 'lr'); }
  for (const s of [d0, d1]) { const k = marks.reduce((m, e) => Math.abs(e - s) < Math.abs(m - s) ? e : m), n: P2 = s === d0 ? [-0.9, 0] : [0, -0.9]; b.main.quad(f, [k, y, n[0]], [k, y, n[1]], [k, top, n[1]], [k, top, n[0]], FRAME); }
  { const [e, D] = front([CORE[1], CORE[3]], [CORE[1], CORE[2]]); for (let i = 0; i < 7; i++) plate(b, e, D * i / 7 + 0.008, D * (i + 1) / 7 - 0.008, y, top, 0.02, PANEL); plate(b, e, 0, D, y, top, 0, SEAM); }
  { const [e, S] = front([22.8, CORE[3]], [CORE[1], CORE[3]]); plate(b, e, 0, S, y, y + 0.4, 0, FRAME); for (let i = 0; i < 6; i++) { glass(b, e, S * i / 6, S * (i + 1) / 6, y + 0.4, top, 0, y); b.main.box(e, S * i / 6 - 0.04, S * i / 6 + 0.04, y, top, 0, 0.06, FRAME, 'tb'); } const [g] = front([22.8, DEEP], [22.8, CORE[3]]); plate(b, g, 0, DEEP - CORE[3], y, top, 0, SHADY); const [h, H] = front([12.5, DEEP], [22.8, DEEP]); plate(b, h, 0, H, 397.9, top + 0.01, 0, PLASTER); }
}

/** Plain letters of our own: strokes and arcs of even width. */
function letters(b: Builder) {
  const [f] = front([LONG, 0], [0, 0]), y = 402.86, w = 0.088, d = 0.05; let s = 29.5;
  const bar = (x0: number, x1: number, y0: number, y1: number) => b.fine.box(f, s + x0, s + x1, y + y0, y + y1, 0, d, INK);
  const arc = (x: number, v: number, r: number, a0: number, a1: number) => { const n = Math.max(6, Math.round(Math.abs(a1 - a0) / 20)), p = (k: number, q: number): V3 => { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; return [s + x + q * Math.cos(a), y + v + q * Math.sin(a), d]; }; for (let k = 0; k < n; k++) b.fine.quad(f, p(k, r - w), p(k, r), p(k + 1, r), p(k + 1, r - w), INK); };
  /** Pen of even width along a smooth line through points. */
  const stroke = (pts: P2[]) => { const line: P2[] = []; for (let i = 0; i + 1 < pts.length; i++) for (let k = i ? 1 : 0; k <= 4; k++) { const t = k / 4, q = [-1, 0, 1, 2].map(j => pts[Math.max(0, Math.min(pts.length - 1, i + j))]), c = (e: 0 | 1) => q[1][e] + t * (q[2][e] - q[0][e] + t * (2 * q[0][e] - 5 * q[1][e] + 4 * q[2][e] - q[3][e] + t * (3 * q[1][e] - q[0][e] - 3 * q[2][e] + q[3][e]))) / 2; line.push([c(0), c(1)]); }
    const to = (i: number, d0: number): V3 => { const a = line[Math.max(0, i - 1)], c = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [s + line[i][0] - (c[1] - a[1]) / l * d0, y + line[i][1] + (c[0] - a[0]) / l * d0, d]; }; for (let i = 0; i + 1 < line.length; i++) b.fine.quad(f, to(i, -w / 2), to(i + 1, -w / 2), to(i + 1, w / 2), to(i, w / 2), INK); };
  bar(0, w, 0, 0.58); arc(0.19, 0.21, 0.19, 0, 180); bar(0.38 - w, 0.38, 0, 0.21); s += 0.49;
  bar(0, w, -0.2, 0.4); arc(0.2, 0.2, 0.2, 0, 360); s += 0.5;
  stroke([[0.268, 0.296], [0.222, 0.345], [0.15, 0.357], [0.078, 0.335], [0.058, 0.277], [0.098, 0.231], [0.16, 0.207], [0.226, 0.175], [0.25, 0.117], [0.222, 0.063], [0.15, 0.043], [0.07, 0.057], [0.026, 0.112]]); s += 0.39;
  bar(0, 0.34, 0.4 - w, 0.4); bar(0, 0.34, 0, w); b.plate(f, [[s, y + w], [s + 0.12, y + w], [s + 0.34, y + 0.4 - w], [s + 0.22, y + 0.4 - w]], d, INK, b.fine);
}

// --- wing ---------------------------------------------------------------------------------

/** Towards the Wartburgweg: slats on a foot of concrete, round windows one above the other, walls of glass blocks in blue frames, openings of the terraces. */
function lane(b: Builder) {
  const [f, L] = front([WEST, NORTH], [WEST, SOUTH]), holes: Hole[] = [], r = 0.5, trim = paint(0xc3ced3, Skin.Paint);
  for (let k = 0; k < 5; k++) for (const y of ROUNDS) { const s = ROUND + k * BEAT; holes.push({ at: round(s, y, r, 24), deep: 0.3, edge: { ...BLUE, ao: 0.8 } }); b.pane(f, round(s, y, r, 24), -0.3, { kind: LIT, room: [3, 3, 5, 1.6] });
    const p = (q: number, i: number, d: number): V3 => [s + q * Math.cos(i / 24 * 2 * Math.PI), y + q * Math.sin(i / 24 * 2 * Math.PI), d]; for (let i = 0; i < 24; i++) { b.main.quad(f, p(r, i, 0.07), p(r + 0.12, i, 0.07), p(r + 0.12, i + 1, 0.07), p(r, i + 1, 0.07), BLUE); b.main.quad(f, p(r + 0.12, i, 0.07), p(r + 0.12, i, 0), p(r + 0.12, i + 1, 0), p(r + 0.12, i + 1, 0.07), BLUE); b.main.quad(f, p(r, i, 0), p(r, i, 0.07), p(r, i + 1, 0.07), p(r, i + 1, 0), BLUE); } }
  for (let k = 0; k < 4; k++) {
    const a = GAP[0] + k * BEAT, e = GAP[1] + k * BEAT; holes.push({ at: rect(a, e, 407.36, 408.84), deep: 0.4, edge: trim }, { at: rect(a, e, Y.base, 406.05), deep: 0.28, edge: trim }); b.main.box(f, a - 0.03, e + 0.03, 407.3, 407.36, -0.4, 0.08, WHITE);
    b.pane(f, rect(a, e, Y.base, 406.05), -0.28, { kind: LIT, room: [4, 6.5, 5, 3.2] }); for (let i = 1; i < 20; i++) plate(b, f, a + i * 0.2 - 0.028, a + i * 0.2 + 0.028, Y.base, 406.05, -0.27, GROUT); for (let y = Y.base + 0.2; y < 406; y += 0.2) plate(b, f, a, e, y - 0.028, y + 0.028, -0.268, GROUT);
    for (const s of [a + 0.52, a + 1.9, a + 3.28]) { if (k === 3 && s > a + 1) break; b.main.box(f, s - 0.2, s + 0.2, 400.85, 401.45, -0.27, -0.2, WHITE, 'b'); glass(b, f, s - 0.11, s + 0.11, 400.94, 401.36, -0.195); }
    if (k === 3) { b.main.box(f, a + 2.0, a + 3.3, 398.9, 401.6, -0.28, -0.1, DOORS_BLUE); glass(b, f, a + 2.25, a + 3.05, 399.9, 401.35, -0.095); }
    // Blue frame that stands before it, with the awning rolled up at the top.
    b.main.box(f, a - 0.12, e + 0.16, 406.05, 406.28, 0, 0.55, BLUE); plate(b, f, a, e, 405.7, 406.05, 0.3, CLOTH);
    for (const [i, s] of [a - 0.03, a + 1.36, a + 2.72, e + 0.07].entries()) { b.main.box(f, s - 0.035, s + 0.035, 399.35, 406.05, 0.3, 0.4, BLUE, 't'); if (i === 0 || i === 3) { b.main.box(f, s - 0.03, s + 0.03, 399.45, 406.05, 0.06, 0.11, BLUE, 't'); for (let y = 399.75; y < 406; y += 0.42) b.fine.box(f, s - 0.02, s + 0.02, y, y + 0.03, 0.11, 0.3, BLUE, 'f'); } }
    for (const y of [401.62, 403.88]) b.main.box(f, a - 0.06, e + 0.1, y - 0.03, y + 0.03, 0.31, 0.37, BLUE);
  }
  b.wall(f, rect(0, L, Y.base, Y.crown), holes, 0, SLATS); b.main.box(f, 0, L, Y.sill, Y.base, 0, 0.06, WHITE, 'lr'); plate(b, f, 0, L, 397.9, Y.sill, 0.015, CONCRETE);
  for (let k = 0; k < 5; k++) for (const s of [2.3, 4.6, 6.9, 8.9]) { const q = s + k * BEAT; if (q > L) break; const cut = s === 8.9; plate(b, f, q - 0.007, q + 0.007, cut ? 406.3 : Y.base, cut ? 407.3 : Y.crown, 0.004, SEAM, b.fine); }
  crown(b, [WEST, NORTH], [WEST, SOUTH]);
}
/** Dark edge at the top of the walls. */
function crown(b: Builder, p: P2, q: P2, ends = 0) { const [f, L] = front(p, q); b.main.box(f, -ends, L + ends, Y.crown, Y.edge, -0.5, 0.24, CROWN, 'lr'); if (ends) for (const [s, n] of [[-ends, 0], [L + ends, 1]]) b.main.quad(f, [s, Y.crown, n ? 0.24 : -0.5], [s, Y.crown, n ? -0.5 : 0.24], [s, Y.edge, n ? -0.5 : 0.24], [s, Y.edge, n ? 0.24 : -0.5], CROWN); }

/** Front between two places of the curve, seen from the yard: left is south. */
const bow = (v0: number, v1: number) => front([curve(v1), v1], [curve(v0), v0]);
const star = (s: number, y: number, r: number, turn: number): P2[] => Array.from({ length: 10 }, (_, i) => { const a = turn + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; return [s + q * Math.cos(a), y + q * Math.sin(a)]; });
const PAPER = [0xe8b32a, 0xd9662c, 0xf0f2f2, 0xe7a13a, 0xd94f5c, 0xf0f2f2, 0xcf4b86, 0x5d9ec4].map(c => paint(c, Skin.Paint));

/** One field of a long row: three panes between white bars; now and then paper stars and dots on the glass. */
function field(b: Builder, v0: number, v1: number, y0: number, y1: number, no: number, blind = false) {
  const [f, L] = bow(v0, v1), d = -0.16, w = L / 3; glass(b, f, 0, L, y0, y1, d, y0 - 0.65, open(no)); b.main.box(f, 0, L, y0, y0 + 0.07, d, -0.03, WHITE, 'lrb'); b.main.box(f, 0, L, y1 - 0.06, y1, d, -0.03, WHITE, 'lrt');
  for (const s of [w, 2 * w]) b.main.box(f, s - 0.06, s + 0.06, y0, y1, d, -0.05, WHITE, 'tb'); for (const [a, e] of [[0, 0.07], [L - 0.07, L]]) b.main.box(f, a, e, y0, y1, d, -0.01, WHITE, 'tb');
  if (blind) { shut(b, f, 0.06, L - 0.06, y0, y1); return; }
  const h = (k: number) => { const q = Math.sin((no * 7.3 + k) * 12.9898) * 43758.5; return q - Math.floor(q); }; if (h(0) < 0.4) return;
  for (let k = 0; k < 5; k++) { const s = (Math.floor(h(k + 1) * 3) + 0.25 + 0.5 * h(k + 9)) * w, y = y0 + (y1 - y0) * (0.3 + 0.6 * h(k + 17)), r = 0.06 + 0.06 * h(k + 25); b.plate(f, k % 2 ? round(s, y, r * 0.8, 10) : star(s, y, r, h(k)), d + 0.015, PAPER[Math.floor(h(no + 40) * 4) * 2 + k % 2], b.fine); }
}
/** Blind with its slats half open. */
function shut(b: Builder, f: Frame, s0: number, s1: number, y0: number, y1: number) { plate(b, f, s0, s1, y0, y1, -0.045, BLIND); for (let y = y0 + 0.05; y < y1; y += 0.1) plate(b, f, s0, s1, y, y + 0.045, -0.04, SLAT, b.fine); }

function yardFront(b: Builder) {
  // Bands of slats over the whole curve, with white ledges above and below the windows.
  for (let i = 2; i < CURVE.length; i++) {
    const [f, L] = front(CURVE[i], CURVE[i - 1]); for (const [y0, y1] of [[Y.door1, Y.mid], [Y.mid1, Y.top], [Y.top1, Y.crown]]) { plate(b, f, 0, L, y0, y1, 0, SLATS); b.main.box(f, 0, L, y0 - 0.05, y0 + 0.01, -0.2, 0.03, WHITE, 'lrt'); if (y1 < 409) b.main.box(f, 0, L, y1 - 0.01, y1 + 0.05, -0.2, 0.05, WHITE, 'lrb'); }
    b.main.box(f, 0, L, Y.crown, Y.edge, -0.5, 0.2, CROWN, 'lr'); plate(b, f, 0, L, 408.87, 409.9, -0.3, COURT); if (CURVE[i][1] > GALLERY[1]) plate(b, f, 0, L, 398.3, Y.gallery + 0.1, 0.02, CONCRETE);
  }
  // White strip beside the street building, slats beside the last window.
  { const [f, L] = front(CURVE[1], CURVE[0]); plate(b, f, 0, L, 396, Y.edge, 0, PLASTER); const [g, M] = bow(64.7, SOUTH); plate(b, g, 0, M, 399.5, Y.crown, -0.002, SLATS); const [h, N] = bow(15.37, 15.5); plate(b, h, 0, N, 396, Y.crown, -0.01, WHITE); }
  for (let i = 1; i < JOINTS.length; i++) {
    const a = JOINTS[i - 1], e = JOINTS[i]; field(b, a, e, Y.mid, Y.mid1, i, i === 20 || i === 21); const [f, L] = bow(a, e), kind = DOORS[i - 1], y0 = Y.gallery + 0.05, y1 = Y.door1, d = -0.16;
    for (const s of [0, L - 0.06]) b.main.box(f, s, s + 0.06, y0, y1, d, -0.01, WHITE, 'tb');
    if (kind === 'b') { plate(b, f, 0.06, L - 0.06, y0, y1, -0.05, BEIGE); for (let y = y0 + 0.1; y < y1; y += 0.1) plate(b, f, 0.06, L - 0.06, y, y + 0.014, -0.045, SLAT, b.fine); }
    else { glass(b, f, 0, L, y0, y1, d, Y.gallery, open(i + 80)); if (kind === 'B') shut(b, f, 0.06, L - 0.06, y0, y1); else { const w = kind === 'd' ? 0.55 : 0.36, m = L / 2; for (const s of [m - w, m + w - 0.1]) b.main.box(f, s, s + 0.1, y0, y1 - 0.3, d, -0.07, WHITE, 'b'); b.main.box(f, m - w, m + w, y1 - 0.42, y1 - 0.3, d, -0.07, WHITE); b.main.box(f, m - w, m + w, y0, y0 + 0.14, d, -0.07, WHITE, 'lrb'); if (kind === 'd') b.fine.box(f, m + w - 0.22, m + w - 0.12, 400.5, 400.53, d, -0.02, STEEL); } }
    // Lowest storey above the water.
    if (e < GALLERY[1] + 1) { glass(b, f, 0, L, 397.9, 399.2, d, 396.9); plate(b, f, 0, L, 396, 397.9, 0, CONCRETE); for (const s of [0, L / 3, L * 2 / 3]) b.main.box(f, s, s + 0.09, 397.9, 399.27, d, -0.02, WHITE, 'tb'); b.main.box(f, 0, L, 397.9, 397.98, d, 0.03, WHITE, 'lrb'); }
  }
  for (const [g, [a, e]] of GROUPS.entries()) for (let i = 0; i < 3; i++) field(b, a + (e - a) * i / 3, a + (e - a) * (i + 1) / 3, Y.top, Y.top1, g * 3 + i + 40, g === 3 && i !== 1);
  for (const [k, [a, e]] of TERRACES.entries()) for (const [v0, v1] of [[GROUPS[k][1], a], [e, GROUPS[k + 1][0]]]) { const [f, L] = bow(v0, v1); b.main.box(f, 0, L, Y.top, Y.top1, -0.5, -0.02, POST, 'tb'); plate(b, f, L, 0, Y.top, Y.top1, -0.5, POST); }
}

/** Gallery above the moat: slab, railing with gaps for the bridges. */
function gallery(b: Builder) {
  const line = CURVE.filter(p => p[1] > 15.2 && p[1] < GALLERY[1]); line.push([curve(GALLERY[1]), GALLERY[1]]); const edge = (v: number): P2 => { const [f] = bow(v, v + 0.1), p = at(curve(v), v), n = f.n, q: P2 = [n[0] * 0.9904 + n[1] * 0.13823, n[1] * 0.9904 - n[0] * 0.13823]; void p; return [curve(v) + q[0] * OUT, v + q[1] * OUT]; };
  for (let i = 1; i < line.length; i++) { const [p, q] = [line[i - 1], line[i]], [a, c] = [edge(p[1]), edge(q[1])], g = Y.gallery; sheet(b.main, [[...p, g], [...a, g], [...c, g], [...q, g]], DECK); sheet(b.main, [[...p, g - 0.18], [...a, g - 0.18], [...c, g - 0.18], [...q, g - 0.18]], UNDER, true); const [f, L] = front(c, a); plate(b, f, 0, L, g - 0.18, g, 0, STEEL); }
  { const [f] = front(edge(GALLERY[1]), line[line.length - 1]); plate(b, f, 0, OUT, 399.27, Y.gallery, 0, STEEL); }
  const gaps = BRIDGES.map(v => [v - 0.85, v + 0.85]), runs: number[][] = []; let v = 15.45; for (const [a, e] of [...gaps, [GALLERY[1], 0]]) { runs.push([v, a]); v = e; }
  for (const [a, e] of runs) { const n = Math.max(1, Math.round((e - a) / 2.14)); for (let i = 0; i < n; i++) { const p = edge(a + (e - a) * i / n), q = edge(a + (e - a) * (i + 1) / n), [f, L] = front(q, p), g = Y.gallery;
    b.main.box(f, 0, L, g + 0.96, g + 1.0, -0.08, -0.04, STEEL, 'lr'); b.main.box(f, 0, L, g + 0.8, g + 0.825, -0.07, -0.045, STEEL, 'lr'); b.fine.box(f, 0, L, g + 0.08, g + 0.105, -0.07, -0.045, STEEL, 'lr'); for (const s of [0, L - 0.05]) b.main.box(f, s, s + 0.05, g - 0.1, g + 0.97, -0.08, -0.03, STEEL, 't');
    for (let s = 0.17; s < L - 0.08; s += 0.17) b.fine.box(f, s - 0.012, s + 0.012, g + 0.1, g + 0.8, -0.066, -0.048, BARS, 'tb'); } }
}

/** Ends of the wing, the joint to the street building, the staircase in the south. */
function ends(b: Builder) {
  const [n, N] = front([curve(NORTH), NORTH], [WEST, NORTH]); plate(b, n, 0, N, Y.base, Y.crown, 0, SLATS); plate(b, n, 0, N, 396, Y.base, 0.01, CONCRETE); crown(b, [curve(NORTH), NORTH], [WEST, NORTH], 0.2);
  const [s, S] = front([WEST, SOUTH], [curve(SOUTH), SOUTH]); plate(b, s, 0, S, Y.base, Y.crown, 0, SLATS); plate(b, s, 0, S, 397.5, Y.base, 0.01, CONCRETE); crown(b, [WEST, SOUTH], [curve(SOUTH), SOUTH], 0.2);
  const bay: P2[] = [[3.9, SOUTH], [3.9, 65.85], [9.4, 68.1], [10.9, SOUTH]]; for (let i = 1; i < 4; i++) { const [f, L] = front(bay[i - 1], bay[i]); b.wall(f, rect(0, L, 397.5, 409.3), i === 2 ? [401.2, 404.6].map((y): Hole => ({ at: rect(L / 2 - 1, L / 2 + 1, y, y + 1.8), deep: 0.25, glass: { kind: LIT, bars: 2 } })) : [], 0, PLASTER); } sheet(b.main, bay.map(([u, v]): V3 => [u, v, 409.3]), ZINC);
  // Joint: glazed stairs between blue posts.
  for (const [p, q] of [[[6.65, DEEP], [6.65, NORTH]], [[12.5, NORTH], [12.5, DEEP]]] as [P2, P2][]) { const [f, L] = front(p, q); plate(b, f, 0, L, 397.9, 399.4, 0, CONCRETE); glass(b, f, 0, L, 399.4, 409.8, 0, 399.4); for (const e of [0.03, L / 2, L - 0.1]) b.main.box(f, e, e + 0.07, 399.4, 409.8, 0, 0.08, BLUE, 'tb'); for (const y of [402.5, 405.9, 409.6]) b.main.box(f, 0, L, y, y + 0.25, 0, 0.07, BLUE); }
  level(b.main, [6.4, 12.75, DEEP, NORTH + 0.3], 410.1, ZINC);
}

/** Five roofs like saw-teeth, between them courts open to the sky at both ends and a flat roof in the middle. */
function teeth(b: Builder) {
  const inner = (v: number) => curve(Math.max(NORTH, Math.min(SOUTH, v))), up = (k: number, v: number) => LOW + (HIGH - LOW) * (v - TEETH[k][0]) / (TEETH[k][1] - TEETH[k][0]);
  const wall = (p: P2, q: P2, y0: number, a: number, c: number, skin: Paint) => { const [f, L] = front(p, q); b.main.quad(f, [0, y0, 0], [L, y0, 0], [L, c, 0], [0, a, 0], skin); return f; };
  for (const [k, [lo, hi]] of TEETH.entries()) {
    const v0 = k ? TERRACES[k - 1][1] + 0.05 : NORTH, v1 = k < 4 ? TERRACES[k][0] - 0.02 : SOUTH, t = 0.2, n = 5, west = WEST + 0.1, cut = Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n), east = (v: number) => inner(v) - 0.25;
    for (let i = 0; i < n; i++) { const [a, c] = [cut[i], cut[i + 1]], q: V3[] = [[west, a, up(k, a)], [east(a), a, up(k, a)], [east(c), c, up(k, c)], [west, c, up(k, c)]]; sheet(calm, q, ZINC); sheet(b.main, q.map(([u, v, y]): V3 => [u, v, y - t]), UNDER, true);
      const [f, L] = front([east(c), c], [east(a), a]); b.main.quad(f, [0, up(k, c) - t, 0], [L, up(k, a) - t, 0], [L, up(k, a), 0], [0, up(k, c), 0], SHEET); }
    const [w, W] = front([west, lo], [west, hi]); b.main.quad(w, [0, LOW - t, 0], [W, HIGH - t, 0], [W, HIGH, 0], [0, LOW, 0], SHEET);
    const [nf, N] = front([east(lo), lo], [west, lo]); plate(b, nf, 0, N, LOW - t, LOW, 0, SHEET); b.main.box(nf, 0, N, LOW - 0.2, LOW - 0.06, 0, 0.13, ZINC); const [sf, S] = front([west, hi], [east(hi), hi]); plate(b, sf, 0, S, HIGH - t, HIGH, 0, SHEET);
    // Metal cheeks below the roof, white walls towards the courts.
    const lid = (v: number) => up(k, v) - t, wu = WEST + 0.4, eu = (v: number) => inner(v) - 0.55; wall([wu, v0], [wu, v1], Y.crown, lid(v0), lid(v1), ZINC); const m = (v0 + v1) / 2; wall([eu(v1), v1], [eu(m), m], Y.crown, lid(v1), lid(m), ZINC); wall([eu(m), m], [eu(v0), v0], Y.crown, lid(m), lid(v0), ZINC);
    wall([eu(v0), v0], [wu, v0], k ? 406.5 : Y.crown, lid(v0), lid(v0), COURT); wall([wu, v1], [eu(v1), v1], k < 4 ? 406.5 : Y.crown, lid(v1), lid(v1), k < 4 ? COURT : ZINC);
    sheet(b.main, [[WEST, v0, Y.edge - 0.01], [wu + 0.1, v0, Y.edge - 0.01], [wu + 0.1, v1, Y.edge - 0.01], [WEST, v1, Y.edge - 0.01]], CROWN); for (const [a, c] of [[v0, m], [m, v1]]) sheet(b.main, [[eu(a) - 0.1, a, Y.edge - 0.01], [inner(a), a, Y.edge - 0.01], [inner(c), c, Y.edge - 0.01], [eu(c) - 0.1, c, Y.edge - 0.01]], CROWN);
  }
  for (const [a, e] of TERRACES) {
    const v0 = a - 0.02, v1 = e + 0.05, ue = (v: number) => inner(v) - 0.3, back = inner(v0) - 5.6, floor = 406.55; level(b.main, [WEST + 0.3, 5.7, v0, v1], floor, DECK); sheet(b.main, [[back, v0, floor], [ue(v0), v0, floor], [ue(v1), v1, floor], [back, v1, floor]], DECK); level(b.main, [5.7, back, v0, v1], 409.65, GRAVEL);
    const [f, L] = front([back, v1], [back, v0]); plate(b, f, 0, L, floor, 409.65, 0, COURT); glass(b, f, 0.5, L - 0.3, 407.1, 408.5, 0.03, floor); for (const s of [0.5, L / 2, L - 0.38]) b.main.box(f, s, s + 0.08, 407.1, 408.5, 0.03, 0.09, WHITE, 'tb'); b.main.box(f, 0.5, L - 0.3, 407.02, 407.1, 0, 0.1, WHITE); b.main.box(f, -0.05, L + 0.05, 409.55, 409.75, 0, 0.1, ZINC);
    const [g, M] = front([5.7, v0], [5.7, v1]); plate(b, g, 0, M, floor, 409.65, 0, COURT); b.main.box(g, 0, M, 409.55, 409.75, 0, 0.1, ZINC);
    { const [w, W] = front([WEST + 0.4, v1], [WEST + 0.4, v0]); plate(b, w, 0, W, floor, 407.36, 0, COURT); plate(b, w, 0, W, 408.84, 409.9, 0, COURT); }
    { const [q, Q] = bow(v0, v1); plate(b, q, Q, 0, floor, Y.top, -0.3, COURT); for (const y of [407.33, 407.5, 408.1]) b.main.box(q, 0, Q, y, y + 0.03, -0.12, -0.09, STEEL, 'lr'); for (const s of [0.03, Q / 2, Q - 0.07]) b.fine.box(q, s, s + 0.04, Y.top, 408.1, -0.12, -0.08, STEEL, 'tb'); }
    { const [d] = front([ue(v1) - 1.6, v1 - 0.01], [ue(v1) - 2.5, v1 - 0.01]); b.main.box(d, 0, 0.9, floor, 408.6, 0, 0.04, FRAME); glass(b, d, 0.1, 0.8, floor + 0.15, 408.5, 0.05, floor); }
  }
}

/** Little ramp to the door in the gap. */
function ramp(b: Builder) {
  const [u0, u1, v0, v1] = RAMP, y = (v: number) => b.ground(...at((u0 + u1) / 2, Math.max(DEEP + 0.02, Math.min(v1 - 0.02, v)))), cuts = [DEEP, v0, ...Array.from({ length: 4 }, (_, i) => v0 + (v1 - v0) * (i + 1) / 4)];
  for (let i = 1; i < cuts.length; i++) { const [a, c] = [cuts[i - 1], cuts[i]]; sheet(b.main, [[u0, a, y(a)], [u1, a, y(a)], [u1, c, y(c)], [u0, c, y(c)]], STEP); const [f, L] = front([u0, a], [u0, c]); b.main.quad(f, [0, Math.min(y(a) - 0.16, 399.1), 0], [L, y(c) - 0.16, 0], [L, y(c), 0], [0, y(a), 0], STEP); b.main.quad(f, [0, 397.9, -0.35], [L, 397.9, -0.35], [L, y(c) - 0.1, -0.35], [0, y(a) - 0.1, -0.35], { ...CONCRETE, ao: 0.5 }); }
  level(b.main, [u1, 6.65, DEEP, NORTH], 399.25, STEP); rail(b, [u0 + 0.05, DEEP + 0.1], [u0 + 0.05, v0], () => 399.25, 1, 3); rail(b, [u0 + 0.05, v0], [u0 + 0.05, v1 - 0.3], (_u, v) => y(v), 1, 3);
}

/** The even faces as a mesh of their own, once all steps are done. */
export function hpszExtras(): THREE.Object3D[] { const g = calm.build(); g.deleteAttribute('cell'); calm = new Mesher(); const m = new THREE.Mesh(g, solidMaterial()); m.receiveShadow = true; return [m]; }

export const hpsz: Step[] = [() => { calm = new Mesher(); }, whiteHouse, attic, arcade, b => { if (LETTERS) letters(b); }, lane, yardFront, gallery, ends, teeth, ramp];
