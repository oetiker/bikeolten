/**
 * Schoolhouse Kleinholz: four arms of the same kind turned round a square of two storeys, and a long gymnasium; weathered boards in bands, white sills and frames,
 * louvres between the windows, blinds, awnings, green roofs with skylights and solar panels. Drawn by src/churches.ts with its tile; measures in src/kleinholz-house-plan.ts.
 */
import * as THREE from 'three';
import type { Step } from './churches';
import { type Frame, Mesher, Skin, type V3, solidMaterial } from './facade';
import { DEEP, DOMES, type Front, FRONTS, GYM, HATCHES, MAIN, OPEN, PILLARS, RAISED, SOLAR, SOLAR_GYM, Y, at } from './kleinholz-house-plan';
import { type Builder, type P2, paint, rect, round, side, span } from './town-buildings';

/** Added to a skin: below a roof, no snow. */
const DRY = 16;
const BOARDS = paint(0xacb1b7, Skin.Boards), SHADED = paint(0x74736f, Skin.Boards + DRY), JOINT = paint(0x2c2e30, Skin.Paint), WHITE = paint(0xe2e3e2, Skin.Paint), EDGE = paint(0xe9eaea, Skin.Smooth), REVEAL = paint(0xcfd1d1, Skin.Paint, 0.8), BLIND = paint(0xd8d6d1, Skin.Smooth), CLOTH = paint(0xe6e4de, Skin.Paint);
const VOID = paint(0x3a3f42, Skin.Paint, 0.7), SLAT = paint(0x70767a, Skin.Smooth), LIP = paint(0x9aa0a3, Skin.Smooth), LEAF = paint(0xd6d9da, Skin.Paint), STEEL = paint(0x8d9092, Skin.Paint), CONCRETE = paint(0xb7b3a9, Skin.Stone), PILLAR = paint(0xb2afa8, Skin.Stone + DRY), SOFFIT = paint(0xb9b7b1, Skin.Plaster + DRY, 0.8), FLOOR = paint(0xb4b0a6, Skin.Stone + DRY);
const SEDUM = paint(0x7e7a52, Skin.Sedum), RUST = paint(0xa07b58, Skin.Sedum), GRAVEL = paint(0xa5a198, Skin.Plaster), DOME = paint(0xf0f1f1, Skin.Smooth), LENS = paint(0xb9c1c8, Skin.Smooth), SUNNY = paint(0x2d3239, Skin.Smooth), AWAY = paint(0x80868a, Skin.Smooth), ZINC = paint(0xb6babb, Skin.Metal);
/** Kinds of panes in src/glass.ts: dark by day, lit at night; milky. */
const LIT = -2.45, MILK = -3;

/** Wide even faces: they cast no shadow, or the coarse pixels of the shadow map would draw stripes on them. Something behind them casts it. */
let calm = new Mesher();

const front = (a: P2, b: P2): [Frame, number] => { const p = at(...a), q = at(...b); return [side(p, q, 0), span(p, q)]; };
/** Level piece from u0 to u1 and v0 to v1. */
function level(b: Builder, [u0, u1, v0, v1]: number[], y: number, p = GRAVEL, down = false, m = b.main) {
  const q = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]].map(([u, v]): V3 => { const [x, z] = at(u, v); return [x, y, z]; }); if (down) q.reverse(); m.face(q, [0, down ? -1 : 1, 0], p);
}
const plate = (b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, p = WHITE) => b.main.quad(f, [s0, v0, d], [s1, v0, d], [s1, v1, d], [s0, v1, d], p);
/** The four sides of an opening, from depth d1 back to d0. */
function reveal(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d0: number, d1: number, p = REVEAL) {
  b.main.quad(f, [s0, v0, d1], [s0, v0, d0], [s0, v1, d0], [s0, v1, d1], p); b.main.quad(f, [s1, v0, d0], [s1, v0, d1], [s1, v1, d1], [s1, v1, d0], p);
  b.main.quad(f, [s0, v0, d1], [s1, v0, d1], [s1, v0, d0], [s0, v0, d0], WHITE); b.main.quad(f, [s0, v1, d0], [s1, v1, d0], [s1, v1, d1], [s0, v1, d1], { ...p, ao: 0.55 });
}

/** Panels of boards between joints; the joints are gaps before a dark ground. */
function boards(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, joints: number[], p = BOARDS) {
  plate(b, f, s0, s1, v0, v1, -0.02, JOINT); const cuts = [s0, ...joints.filter(j => j > s0 + 0.05 && j < s1 - 0.05), s1];
  for (let i = 1; i < cuts.length; i++) plate(b, f, cuts[i - 1] + (i > 1 ? 0.011 : 0), cuts[i] - (i < cuts.length - 1 ? 0.011 : 0), v0, v1, 0, p);
}

interface Cell { kind: string; s0: number; s1: number }
const cells = (text: string): Cell[] => { let s = 0; return text.trim().split(' ').map(c => ({ kind: c[0], s0: s, s1: s = Number(c.slice(1)) })); };

function glass(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, floor = v0 - 0.8) { b.pane(f, rect(s0, s1, v0, v1), d, { kind: LIT, room: [s1 - s0 + 0.8, 3, 6.5, (v0 + v1) / 2 - floor] }); }
function louvres(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number) {
  const a = s0 + 0.06, e = s1 - 0.06, n = Math.round((v1 - v0) / 0.145), h = (v1 - v0) / n; for (const [p, q] of [[s0, a], [e, s1]]) plate(b, f, p, q, v0, v1, -0.02);
  plate(b, f, a, e, v0, v1, -0.24, VOID); reveal(b, f, a, e, v0, v1, -0.24, -0.02, VOID);
  for (let i = 0; i < n; i++) { const y = v0 + i * h + 0.02; b.fine.quad(f, [a, y, -0.015], [e, y, -0.015], [e, y + 0.075, -0.15], [a, y + 0.075, -0.15], SLAT); b.fine.quad(f, [a, y - 0.018, -0.015], [e, y - 0.018, -0.015], [e, y, -0.015], [a, y, -0.015], LIP); }
}
function window(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, blind: number) {
  const a = s0 + 0.09, e = s1 - 0.09, m = 0.06, low = v1 - (v1 - v0) * blind; plate(b, f, s0, a, v0, v1, -0.02); plate(b, f, e, s1, v0, v1, -0.02);
  if (blind === 1) { reveal(b, f, a, e, v0, v1, -0.09, -0.02); plate(b, f, a, e, v0, v1, -0.5, VOID); calm.quad(f, [a, v0, -0.09], [e, v0, -0.09], [e, v0 + 0.06, -0.09], [a, v0 + 0.06, -0.09], WHITE); calm.quad(f, [a, v0 + 0.06, -0.08], [e, v0 + 0.06, -0.08], [e, v1, -0.08], [a, v1, -0.08], BLIND); return; }
  reveal(b, f, a, e, v0, v1, -0.14, -0.02); // a step in the frame, then the pane
  plate(b, f, a, a + m, v0, v1, -0.14); plate(b, f, e - m, e, v0, v1, -0.14); plate(b, f, a + m, e - m, v0, v0 + 0.1, -0.14); reveal(b, f, a + m, e - m, v0 + 0.1, v1, -DEEP, -0.14);
  glass(b, f, a + m, e - m, v0 + 0.1, v1, -DEEP); if (blind) b.main.box(f, a + 0.02, e - 0.02, low, v1, -0.1, -0.07, BLIND, 't');
}
/** Glass door of two leaves with a light above it, set back; an awning may be folded out over it. */
function glassDoor(b: Builder, f: Frame, s0: number, s1: number, top: number, awning: boolean, frame = WHITE, d = -0.35) {
  const a = s0 + 0.1, e = s1 - 0.1, foot = Y.base - 0.05, bar = 420.12, mid = (a + e) / 2; for (const [p, q] of [[s0, a], [e, s1]]) plate(b, f, p, q, foot, top, -0.02, frame);
  reveal(b, f, a, e, foot, top, d, -0.02, { ...frame, ao: 0.8 }); glass(b, f, a, e, bar, top, d, foot);
  for (const [p, q] of [[a, mid], [mid, e]]) { glass(b, f, p, q, foot + 0.06, bar, d, foot); for (const s of [p, q - 0.07]) b.main.box(f, s, s + 0.07, foot, bar, d, d + 0.05, frame, 'tb'); b.main.box(f, p, q, foot, foot + 0.12, d, d + 0.05, frame, 'lrb'); }
  b.main.box(f, a, e, bar - 0.06, bar + 0.08, d, d + 0.07, frame, 'lr'); for (const s of [mid - 0.13, mid + 0.1]) b.fine.box(f, s, s + 0.03, 418.85, 419.2, d + 0.05, d + 0.1, ZINC);
  if (!awning) return; const y0 = 420.95, y1 = 420.17, o = 1.6;
  b.main.quad(f, [s0, y1, o], [s1, y1, o], [s1, y0, 0.03], [s0, y0, 0.03], CLOTH); b.main.quad(f, [s0, y0 - 0.03, 0.03], [s1, y0 - 0.03, 0.03], [s1, y1 - 0.03, o], [s0, y1 - 0.03, o], { ...CLOTH, ao: 0.75 }); b.main.box(f, s0, s1, y1 - 0.06, y1 + 0.03, o - 0.03, o + 0.02, WHITE);
  for (const s of [s0 + 0.05, s1 - 0.05]) b.fine.beam(f.at(s, 419.75, -0.02), f.at(s, y1 - 0.02, o - 0.05), 0.035, 0.035, [0, 1, 0], WHITE);
}
function smallDoor(b: Builder, f: Frame, s0: number, s1: number, top: number) {
  const a = s0 + 0.08, e = s1 - 0.08, foot = Y.base - 0.05, bar = 420.25, d = -0.26, mid = (a + e) / 2; for (const [p, q] of [[s0, a], [e, s1]]) plate(b, f, p, q, foot, top, -0.02); reveal(b, f, a, e, foot, top, d, -0.02);
  plate(b, f, a, e, foot, bar, d, LEAF); glass(b, f, a + 0.05, e - 0.05, bar + 0.06, top, d, foot); b.main.box(f, a, e, bar, bar + 0.06, d, d + 0.04, WHITE, 'lr');
  b.plate(f, round(mid, 419.52, 0.31, 20), d + 0.012, WHITE, b.fine); b.pane(f, round(mid, 419.52, 0.27, 20), d + 0.024, { kind: LIT }); b.fine.box(f, e - 0.16, e - 0.05, 418.95, 418.99, d, d + 0.06, ZINC);
}
/** Where two fronts meet the glass lies back from both; s runs from the corner inwards, `turn` mirrors it. */
function corner(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number) {
  const k = 0.33, first = s0 < 0.01, a = first ? k : s0, e = first ? s1 : s1 - k, post = first ? a : e - 0.07, edge = first ? e - 0.12 : a;
  b.main.box(f, post, post + 0.07, v0, v1, -k, -k + 0.05, WHITE, 'tb'); b.main.box(f, edge, edge + 0.12, v0, v1, -k, -0.03, WHITE, 'tb'); glass(b, f, first ? a + 0.07 : edge + 0.12, first ? edge : post, v0, v1, -k);
}

function row(b: Builder, f: Frame, list: Cell[], v0: number, v1: number) {
  for (const { kind, s0, s1 } of list) {
    if (kind === 'l') louvres(b, f, s0, s1, v0, v1); else if (kind === 'w' || kind === 'b' || kind === 'h') window(b, f, s0, s1, v0, v1, kind === 'b' ? 1 : kind === 'h' ? 0.56 : 0);
    else if (kind === 'd') smallDoor(b, f, s0, s1, v1); else if (kind === 'D' || kind === 'A') glassDoor(b, f, s0, s1, v1, kind === 'A'); else if (kind === 'c') corner(b, f, s0, s1, v0, v1);
  }
}
/** Runs of cells of which none is of one of the kinds. */
function runs(list: Cell[], without: string): P2[] { const out: P2[] = []; for (const c of list) { if (without.includes(c.kind)) continue; const last = out[out.length - 1]; if (last && Math.abs(last[1] - c.s0) < 0.01) last[1] = c.s1; else out.push([c.s0, c.s1]); } return out; }

function school(b: Builder, { from, to, up, low, high }: Front) {
  const [f, L] = front(from, to), above = cells(up), below = cells(low), joints = above.map(c => c.s1), IN = -0.42; for (const list of [above, below]) list[list.length - 1].s1 = L;
  row(b, f, above, Y.high, Y.highTop); row(b, f, below, Y.low, Y.lowTop);
  // Boards that go through from the sill to the band.
  for (const [list, v0, v1] of [[above, Y.high - 0.16, Y.highTop + 0.03], [below, Y.low - 0.16, Y.lowTop + 0.03]] as const) for (const [s0, s1] of runs(list, 'cwbhldDAo')) boards(b, f, s0, s1, v0, v1, list.map(c => c.s1));
  // Band between the storeys, with its underside and the sill above it.
  boards(b, f, 0, L, Y.band, Y.band1, joints); b.main.box(f, 0, L, Y.lowTop, Y.band, IN, 0.03, WHITE);
  for (const [s0, s1] of runs(above, 'p')) b.main.box(f, s0, s1, Y.band1, Y.high, IN, 0.05, WHITE, 'b'); for (const [s0, s1] of runs(above, 'cwbhl')) b.main.box(f, s0, s1, Y.band1, Y.band1 + 0.04, -0.02, 0.03, WHITE);
  // Foot, broken by the doors.
  for (const [s0, s1] of runs(below, 'dDAo')) {
    boards(b, f, s0, s1, Y.base, Y.sill, joints); b.main.box(f, s0, s1, Y.foot, Y.base, -0.36, 0.03, WHITE, 'b'); for (const [s, n] of [[s0, 0], [s1, 1]]) b.main.quad(f, ...([[s, Y.base, n ? 0 : IN], [s, Y.base, n ? IN : 0], [s, Y.sill, n ? IN : 0], [s, Y.sill, n ? 0 : IN]] as [V3, V3, V3, V3]), BOARDS);
  }
  for (const [s0, s1] of runs(below, 'dDAop')) b.main.box(f, s0, s1, Y.sill, Y.low, IN, 0.05, WHITE, 'b'); for (const [s0, s1] of runs(below, 'dDAocwbhl')) b.main.box(f, s0, s1, Y.sill, Y.sill + 0.04, -0.02, 0.03, WHITE);
  for (const [s0, s1] of runs(below, 'dDApcwbhl')) b.main.box(f, s0, s1, Y.soffit, Y.lowTop, -0.3, 0, WHITE, 't');
  for (const { s0, s1 } of below.filter(c => 'dDA'.includes(c.kind))) b.main.box(f, s0, s1, Y.foot, Y.base - 0.04, -0.36, 0.02, CONCRETE, 'b');
  // Upper band and the white edge of the roof.
  b.main.box(f, 0, L, Y.highTop, Y.top, IN, 0.03, WHITE, 't'); const parts: [number, number, number][] = high ? [[high[0], high[1], Y.raised], ...(high[1] < L - 0.1 ? [[high[1], L, Y.roof] as [number, number, number]] : [])] : [[0, L, Y.roof]];
  for (const [s0, s1, y] of parts) { boards(b, f, s0, s1, Y.top, y - 0.26, joints); }
  for (let s = 3.4; s < L - 1; s += 7.35) { const y = (high && s < high[1] ? Y.raised : Y.roof) - 0.36; b.fine.box(f, s - 0.17, s + 0.17, y - 0.07, y + 0.04, 0, 0.2, STEEL); }
}

/** White edge round a roof on the sides that are given as [from, to] in the plan, left to right from outside; behind it the wall down to the roof. */
function coping(b: Builder, from: P2, to: P2, y: number, down: number, ends = 0.05) {
  const [f, L] = front(from, to), e = -0.42; b.main.box(f, -ends, L + ends, y - 0.26, y - 0.02, e, 0.05, EDGE, 'tb'); b.main.quad(f, [-ends, y - 0.02, 0.05], [L + ends, y - 0.02, 0.05], [L + ends, y - 0.05, e], [-ends, y - 0.05, e], EDGE);
  b.main.quad(f, [L + ends, y - 0.26, 0], [-ends, y - 0.26, 0], [-ends, y - 0.26, 0.05], [L + ends, y - 0.26, 0.05], EDGE); b.main.quad(f, [L + ends, down, e], [-ends, down, e], [-ends, y - 0.05, e], [L + ends, y - 0.05, e], EDGE);
}

/** Rows of panels in pairs like low roofs, along v. */
function solar(b: Builder, fields: number[][], y: number, light = AWAY, dark = SUNNY) {
  for (const [u0, u1, v0, v1] of fields) { const n = Math.max(2, Math.round((u1 - u0) / 1.22)), w = (u1 - u0) / n; for (let i = 0; i < n; i++) {
    const a = u0 + i * w + 0.02, e = a + w - 0.05, lo = y + 0.16, hi = y + 0.38, p = (u: number, v: number, h: number): V3 => { const [x, z] = at(u, v); return [x, h, z]; }, [h0, h1] = i % 2 ? [hi, lo] : [lo, hi], paintIt = i % 2 ? dark : light;
    const m = Math.round((v1 - v0) / 1.75); for (let k = 0; k < m; k++) { const c = v0 + (v1 - v0) * k / m, d = v0 + (v1 - v0) * (k + 1) / m - 0.03; b.face([p(a, c, h0), p(a, d, h0), p(e, d, h1), p(e, c, h1)], paintIt); }
  } }
}

function roofs(b: Builder) {
  const flat = Y.roof - 0.28, top = Y.raised - 0.3, gym = Y.gym - 0.3; for (const [list, y, p] of [[MAIN, flat, SEDUM], [RAISED, top, SEDUM], [[GYM], gym, RUST]] as const) for (const r of list) { level(b, r, y, p, false, calm); level(b, r, y - 0.7, JOINT); }
  const edge = (pts: P2[], y: number, down: number) => { for (let i = 1; i < pts.length; i++) coping(b, pts[i - 1], pts[i], y, down); }, R = Y.roof, H = Y.raised;
  edge([[49.07, 8.53], [16.04, 8.53], [16.04, -1.4], [0, -1.4], [0, 37.98]], R, flat); edge([[1.32, 54.05], [34.35, 54.05], [34.35, 60.35], [50.4, 60.35], [50.4, 24.58]], R, flat);
  edge([[49.07, 24.58], [55.32, 24.58], [55.32, 8.53], [49.07, 8.53], [49.07, 24.58]], H, top); edge([[1.32, 37.98], [-4.93, 37.98], [-4.93, 54.05], [1.32, 54.05], [1.32, 37.98]], H, top);
  edge([[16.04, -1.4], [16.04, -50.77], [-14.52, -50.77], [-14.52, 0], [0, 0]], Y.gym, gym);
  // Walls that stand on a lower roof.
  for (const [p, q, y0, y1] of [[[49.07, 8.53], [49.07, 24.58], flat, H], [[49.07, 24.58], [50.4, 24.58], flat, H], [[1.32, 54.05], [1.32, 37.98], flat, H], [[1.32, 37.98], [0, 37.98], flat, H], [[16.04, -1.4], [0, -1.4], gym, R], [[0, -1.4], [0, 0], gym, R], [[16.04, -0.55], [16.04, -1.4], Y.gym - 0.25, R]] as [P2, P2, number, number][]) { const [f, l] = front(p, q); boards(b, f, 0, l, y0, y1 - 0.26, [2.45, 4.9, 7.35, 9.8, 12.25, 14.7]); }
  // Skylights on beds of gravel.
  for (const p of DOMES) { const [x, z] = at(...p), y = flat; b.lathe(x, z, [[1.42, y + 0.05], [0, y + 0.06]], 12, GRAVEL); b.lathe(x, z, [[1.1, y], [1.08, y + 0.3], [0.98, y + 0.42], [0.82, y + 0.46]], 18, DOME, 0, true); b.lathe(x, z, [[0.82, y + 0.46], [0.5, y + 0.54], [0, y + 0.57]], 18, LENS, 0, true); }
  level(b, [20.2, 29.8, 25.6, 36.6], flat + 0.03, GRAVEL, false, calm);
  for (const [u, v] of HATCHES) { const f = side(at(u - 1.1, v + 1.1), at(u + 1.1, v + 1.1), gym); level(b, [u - 1.4, u + 1.4, v - 1.4, v + 1.4], gym + 0.05, GRAVEL, false, calm); b.main.box(f, 0, 2.2, 0, 0.42, -2.2, 0, DOME, 'b'); b.main.quad(f, [2.2, 0, -2.2], [0, 0, -2.2], [0, 0.42, -2.2], [2.2, 0.42, -2.2], DOME); level(b, [u - 0.85, u + 0.85, v - 0.85, v + 0.85], gym + 0.46, LENS); }
  solar(b, SOLAR, flat); solar(b, SOLAR_GYM, gym, paint(0x979692, Skin.Smooth), paint(0x6d6e6e, Skin.Smooth));
  // Chimney, ladder and the three boxes of the ventilation at the step to the gymnasium.
  const [x, z] = at(-0.95, -2.1); b.lathe(x, z, [[0.6, gym], [0.6, 428.2]], 18, ZINC, 0, true); b.lathe(x, z, [[0.6, 428.2], [0, 428.2]], 18, STEEL); for (const y of [426.2, 427.2]) b.lathe(x, z, [[0.615, y], [0.615, y + 0.05]], 18, STEEL, 0, true, b.fine);
  const [f] = front([16.04, -1.4], [0, -1.4]); for (const s of [2.6, 3.7, 4.8]) b.main.box(f, s, s + 0.75, 424.85, 425.75, 0.1, 0.55, WHITE); b.main.box(f, 2.4, 5.8, 425.85, 425.92, 0, 0.7, WHITE); for (const s of [1.2, 1.6]) b.fine.box(f, s, s + 0.04, gym, 426.5, 0.12, 0.16, ZINC); for (let y = gym + 0.3; y < 426.4; y += 0.3) b.fine.box(f, 1.2, 1.64, y, y + 0.03, 0.12, 0.15, ZINC);
}

/** Two rows of glass fields between white uprights on a foot of concrete. `bars`: lower fields in three parts, `shut`: upper ones with the blind down, `half`: lower ones. */
function glazed(b: Builder, from: P2, to: P2, n: number, bars: number[], shut: number[], half: number[]) {
  const [f, L] = front(from, to), w = (L - 0.35) / n, joints = Array.from({ length: n - 1 }, (_, i) => (i + 1) * w), v = [418.76, 420.98, 421.36, 423.2];
  plate(b, f, 0, L, Y.foot, 418.56, 0, CONCRETE); b.main.box(f, 0, L, 418.56, v[0], -0.2, 0.06, WHITE, 'b'); b.main.box(f, 0, L, v[3], 423.3, -0.2, 0.05, WHITE); boards(b, f, 0, L, 423.3, Y.gym - 0.26, joints); plate(b, f, 0, L, v[1], v[2], 0, WHITE); plate(b, f, n * w, L, v[0], v[3], 0, WHITE);
  for (let i = 0; i < n; i++) { const s0 = i * w, a = s0 + 0.26, e = s0 + w - 0.26; for (const [y0, y1, up] of [[v[0], v[1], 0], [v[2], v[3], 1]]) {
    plate(b, f, s0, a, y0, y1, 0); plate(b, f, e, s0 + w, y0, y1, 0); reveal(b, f, a, e, y0, y1, -0.18, 0); const list = up ? shut : half;
    b.pane(f, rect(a, e, y0, y1), -0.18, { kind: LIT, room: [9, 5.6, 14, (y0 + y1) / 2 - 418] }); if (list.includes(i)) b.main.box(f, a, e, up ? y0 + 0.04 : (y0 + y1) / 2 - 0.1, y1, -0.1, -0.06, BLIND, 't');
    if (!up && bars.includes(i)) for (const t of [1, 2]) { const y = y0 + (y1 - y0) * t / 3; b.main.box(f, a, e, y - 0.07, y + 0.07, -0.18, -0.03, WHITE, 'lr'); }
  } }
  for (let s = 4 * w; s < L; s += 4 * w) b.fine.box(f, s - 0.15, s + 0.15, 423.8, 423.92, 0, 0.2, STEEL);
}
function gymnasium(b: Builder) {
  glazed(b, [16.04, -0.55], [16.04, -50.77], 24, [1, 6, 9, 14, 17, 22], [17], [19, 20]);
  glazed(b, [16.04, -50.77], [-14.52, -50.77], 14, [2, 7, 11], [5, 6], [9]);
  // Towards the Stadthalle and the yard behind it: boards, above them a strip of windows on the long side.
  for (const [p, q, strip] of [[[-14.52, -50.77], [-14.52, 0], 1], [[-14.52, 0], [0, 0], 0]] as [P2, P2, number][]) {
    const [f, L] = front(p, q), n = Math.round(L / 2.09), joints = Array.from({ length: n - 1 }, (_, i) => (i + 1) * L / n); plate(b, f, 0, L, Y.foot, 418.56, 0, CONCRETE); b.main.box(f, 0, L, 418.56, 418.62, -0.05, 0.04, WHITE);
    if (!strip) { boards(b, f, 0, L, 418.62, Y.gym - 0.26, joints); continue; }
    boards(b, f, 0, L, 418.62, 421.3, joints); boards(b, f, 0, L, 423.3, Y.gym - 0.26, joints); b.main.box(f, 0, L, 421.3, 421.4, -0.2, 0.05, WHITE); b.main.box(f, 0, L, 423.2, 423.3, -0.2, 0.05, WHITE);
    for (let i = 0; i < n; i++) { const s = i * L / n, a = s + 0.26, e = s + L / n - 0.26; plate(b, f, s, a, 421.4, 423.2, 0); plate(b, f, e, s + L / n, 421.4, 423.2, 0); reveal(b, f, a, e, 421.4, 423.2, -0.18, 0); b.pane(f, rect(a, e, 421.4, 423.2), -0.18, { kind: LIT, room: [9, 5.6, 14, 4.3] }); }
  }
}

/** The covered ways at the ground: floor, ceiling with its tubes of light, pillars, the walls with doors. */
function covered(b: Builder) {
  const top = Y.soffit, wall = (p: P2, q: P2, doors: [kind: string, s0: number, s1: number][], back = SHADED) => {
    const [f, L] = front(p, q); let s = 0; const foot = Y.foot;
    for (const [kind, s0, s1] of [...doors, ['', L, L]] as typeof doors) {
      if (s0 > s + 0.02) boards(b, f, s, s0, foot, top, Array.from({ length: 12 }, (_, i) => i * 2.45), back); s = s1; if (!kind) continue;
      if (kind === 'D') glassDoor(b, f, s0, s1, top, false, STEEL, -0.16); else if (kind === 'g') { b.main.box(f, s0, s1, foot, 418.15, -0.1, 0.05, WHITE); reveal(b, f, s0, s1, 418.15, top, -0.12, 0); const n = Math.max(1, Math.round((s1 - s0) / 2.4)); for (let i = 0; i < n; i++) glass(b, f, s0 + (s1 - s0) * i / n + 0.05, s0 + (s1 - s0) * (i + 1) / n - 0.05, 418.15, top, -0.12, 418); plate(b, f, s0, s1, 418.15, top, -0.125, WHITE); }
      else { plate(b, f, s0, s1, foot, top, -0.05, STEEL); plate(b, f, s0 + 0.08, s1 - 0.08, 418.02, 420.1, -0.04, paint(0x7d7b77, Skin.Paint + DRY)); b.fine.box(f, s0 + 0.16, s0 + 0.28, 418.98, 419.02, -0.04, 0.03, ZINC); }
    }
  };
  wall([34.64, 8.53], [34.64, 16.19], [['g', 0.12, 0.62], ['D', 0.7, 2.75], ['t', 2.75, 3.85]]);
  wall([34.64, 16.19], [15.84, 16.19], [['g', 0.35, 5.1], ['D', 8.4, 10.5], ['t', 11.4, 12.5], ['g', 14.2, 16.6]]);
  wall([15.84, 16.19], [15.84, 11.24], []); wall([15.84, 11.24], [0, 11.24], [['t', 1.2, 2.3], ['D', 4.6, 6.8]], paint(0x8b8985, Skin.Boards + DRY)); wall([0, 4.64], [16.04, 4.64], [['t', 9.5, 10.6]], paint(0x8b8985, Skin.Boards + DRY));
  wall([-1.28, 43.92], [-1.28, 54.05], [['D', 1.2, 3.4], ['g', 4.4, 6.8]]); wall([-4.93, 43.92], [-1.28, 43.92], [['g', 0.9, 3.2]]);
  for (const r of OPEN) level(b, r, top, SOFFIT, true);
  // The floor follows the ground, so that wheels stand on it.
  for (const [u0, u1, v0, v1] of [[0, 15.84, 4.64, 11.24], [15.84, 34.64, 8.53, 16.19], [15.84, 16.04, 4.64, 8.53], [-4.93, -1.28, 43.92, 54.05]]) {
    const n = Math.max(1, Math.round((u1 - u0) / 2.45)), m = Math.max(1, Math.round((v1 - v0) / 2.45)); for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
      const p = ([[0, 0], [0, 1], [1, 1], [1, 0]] as P2[]).map(([a, c]): V3 => { const [x, z] = at(u0 + (u1 - u0) * (i + a) / n, v0 + (v1 - v0) * (k + c) / m); return [x, b.ground(x, z) + 0.03, z]; }); b.main.face(p, [0, 1, 0], FLOOR);
    }
  }
  for (const [u, v] of PILLARS) { const [f] = front([u - 0.16, v + 0.16], [u + 0.16, v + 0.16]); b.main.box(f, 0, 0.32, Y.foot, top, -0.32, 0, PILLAR, 'tb'); b.main.quad(f, [0.32, Y.foot, -0.32], [0, Y.foot, -0.32], [0, top, -0.32], [0.32, top, -0.32], PILLAR); }
  for (const [u, v] of [[31, 11], [25.5, 11], [20, 11], [31, 14.2], [25.5, 14.2], [20, 14.2], [13, 8], [8, 8], [3, 8], [-3.1, 46], [-3.1, 50]] as P2[]) for (const [p, q] of [[[u - 0.7, v + 0.04], [u + 0.7, v + 0.04]], [[u + 0.7, v - 0.04], [u - 0.7, v - 0.04]]] as [P2, P2][]) { const [f] = front(p, q); b.pane(f, rect(0, 1.4, top - 0.13, top - 0.05), 0, { kind: MILK }); b.fine.box(f, 0, 1.4, top - 0.05, top, -0.04, 0.02, STEEL, 't'); }
}

/** The even faces as a mesh of their own, once all steps are done. */
export function kleinholzExtras(): THREE.Object3D[] { const g = calm.build(); g.deleteAttribute('cell'); calm = new Mesher(); const m = new THREE.Mesh(g, solidMaterial()); m.receiveShadow = true; return [m]; }

export const kleinholz: Step[] = [() => { calm = new Mesher(); }, ...FRONTS.map((f): Step => b => school(b, f)), roofs, gymnasium, covered];
