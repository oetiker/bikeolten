/**
 * Stadthalle Olten, the green hall in the Kleinholz: trapezoid roof, long sides with two rows of panels round a slanted band of windows above a low annex,
 * glazed front, entrance wing with its concrete porch. Outline and heights come from swissBUILDINGS3D; joints, bands and porch were measured in three photos
 * whose cameras were solved against it. No photo shows the south-west and the south-east: there the same system goes on, a guess.
 * Drawn by src/churches.ts with its tile; src/stadthalle-plan.ts marks the house. What stands around it is in src/stadthalle-grounds.ts.
 */
import type { Step } from './churches';
import { type Frame, Skin, type V3 } from './facade';
import { grounds, lay } from './stadthalle-grounds';
import { DOOR, HALL, TERRACE, WINGS, YARD, at } from './stadthalle-plan';
import { type Builder, type P2, paint, rect, side, span } from './town-buildings';

const GREEN = paint(0x3a9558, Skin.Stone), TRIM = paint(0x6cc48b, Skin.Paint), BAR = paint(0x1f8a45, Skin.Paint), SLOPE = paint(0x3a8a63, Skin.Stone), JOINT = paint(0x14301f, Skin.Paint, 0.6), DARK = paint(0x33434f, Skin.Stone), FRAME = paint(0x161b1c, Skin.Paint),
  ROOF = paint(0x4e5f5b, Skin.Plaster), GRAVEL = paint(0x77736c, Skin.Plaster), CONCRETE = paint(0xa7a49c, Skin.Stone), ZINC = paint(0xb4b8b8, Skin.Metal), LETTER = paint(0xe9dc8e, Skin.Paint);
const { EAVES, RIDGE, SLOPES, LONG, WIDE } = HALL, GAP = 0.022,
  /** Kinds of panes in src/glass.ts: nearly black by day; the entrance is lit at night. */
  DIM = -2.2, UPPER = -2.3, LIT = -2.4;

/** Panel with dark joints round it; its corners from below on the left, seen from outside. */
function panel(b: Builder, f: Frame, q: P2[], d: number, p = GREEN) {
  const [a, c, e, g] = q; b.main.quad(f, [a[0] + GAP, a[1] + GAP, d], [c[0] - GAP, c[1] + GAP, d], [e[0] - GAP, e[1] - GAP, d], [g[0] + GAP, g[1] - GAP, d], p);
}
const quad = (b: Builder, f: Frame, a: V3, c: V3, e: V3, g: V3, p = GREEN) => b.main.quad(f, a, c, e, g, p);

function roof(b: Builder) {
  const p = (u: number, v: number, y: number): V3 => { const [x, z] = at(u, v); return [x, y, z]; }, up = (q: V3[], c = ROOF) => lay(b, q, c), O = 0.12, [r0, r1] = SLOPES;
  for (const [v0, y0, v1, y1] of [[-O, EAVES, r0, RIDGE], [r0, RIDGE, r1, RIDGE], [r1, RIDGE, LONG + O, EAVES]]) up([p(0.12, v0, y0), p(0.12, v1, y1), p(WIDE - 0.12, v1, y1), p(WIDE - 0.12, v0, y0)]);
  // Light edge all round, a hand high.
  for (const [u0, u1] of [[-0.12, 0.16], [WIDE - 0.16, WIDE + 0.12]]) for (const [v0, y0, v1, y1] of [[-O, EAVES, r0, RIDGE], [r0, RIDGE, r1, RIDGE], [r1, RIDGE, LONG + O, EAVES]]) {
    const q = (u: number, v: number, y: number, h: number) => p(u, v, y + h); up([q(u0, v0, y0, 0.07), q(u0, v1, y1, 0.07), q(u1, v1, y1, 0.07), q(u1, v0, y0, 0.07)], TRIM);
    const outer = u0 < 0 ? u0 : u1, o = [q(outer, v0, y0, -0.1), q(outer, v1, y1, -0.1), q(outer, v1, y1, 0.07), q(outer, v0, y0, 0.07)]; b.face(u0 < 0 ? o.reverse() : o, TRIM);
  }
  // Roof lights and vents on the middle, in two rows as in the aerial image.
  for (let i = 0; i < 7; i++) for (const v of [r0 + 3.2, r1 - 3]) { const f = side(at(4 + i * 7.3, v), at(5 + i * 7.3, v), RIDGE); b.fine.box(f, 0, 0.7, 0, 0.16, -0.7, 0, ZINC); }
}

/** A long side: s runs from one front to the other, both ends are the same. `foot`: height above sea to which the annex reaches down. */
function gable(b: Builder, f: Frame, flatTo: number, out: number, brim: number, foot: number, windows: number[]) {
  const L = LONG, R = SLOPES[0], k = (RIDGE - EAVES) / R, mirror = (s: number) => Math.min(s, L - s), T = (s: number) => Math.min(RIDGE, EAVES + mirror(s) * k), SHELF = HALL.shelf;
  const M = (s: number) => T(s) - 1.7, open = (s: number) => mirror(s) >= 3 - 1e-6, B = (s: number) => open(s) ? 425.5 - Math.max(0, (R - mirror(s)) * 0.595) : SHELF;
  const joints = [0, 0.35, 3, 5.3, R]; const n = 14; for (let i = 1; i < n; i++) joints.push(R + (L - 2 * R) * i / n); joints.push(L - R, L - 5.3, L - 3, L - 0.35, L);
  for (let i = 1; i < joints.length; i++) {
    const a = joints[i - 1], c = joints[i], low = (s: number) => open(a) && open(c) ? B(s) : SHELF;
    quad(b, f, [a, low(a), -0.03], [c, low(c), -0.03], [c, T(c), -0.03], [a, T(a), -0.03], JOINT);
    panel(b, f, [[a, M(a)], [c, M(c)], [c, T(c)], [a, T(a)]], 0); panel(b, f, [[a, low(a)], [c, low(c)], [c, M(c)], [a, M(a)]], 0);
    if (open(a) && open(c)) quad(b, f, [a, B(a), -0.45], [c, B(c), -0.45], [c, B(c), 0], [a, B(a), 0], paint(0x2c4a38, Skin.Paint, 0.7)); // soffit
  }
  for (const s of [3, L - 3]) quad(b, f, [s, SHELF, -0.45], [s, SHELF, 0], [s, B(s), 0], [s, B(s), -0.45], FRAME);
  // The band: a strip of windows below the edge, under it dark panels that lean outwards down to the annex.
  const HIGH = 0.95, TOE = 0.85, S0 = 3, S1 = L - S0, cols = Math.round((S1 - S0) / 1.775), w = (S1 - S0) / cols, head = (s: number) => Math.max(SHELF, B(s) - HIGH), lean = (y: number) => -0.25 + (TOE + 0.25) * (425.5 - HIGH - y) / (425.5 - HIGH - SHELF);
  const cuts = new Set([S0, S1, R, L - R, S0 + 1.58, L - S0 - 1.58]); for (let i = 1; i < cols; i++) cuts.add(S0 + w * i); const c = [...cuts].sort((x, y) => x - y);
  for (let i = 1; i < c.length; i++) {
    const [a, e] = [c[i - 1], c[i]]; if (e - a < 0.02) continue; const ha = head(a), he = head(e);
    b.pane(f, [[a, ha - 0.05], [e, he - 0.05], [e, B(e)], [a, B(a)]], -0.32, { kind: UPPER });
    if (ha > SHELF + 0.01 || he > SHELF + 0.01) { quad(b, f, [a, SHELF, TOE], [e, SHELF, TOE], [e, he, lean(he)], [a, ha, lean(ha)], DARK); quad(b, f, [a, ha, lean(ha)], [e, he, lean(he)], [e, he, -0.35], [a, ha, -0.35], FRAME); }
  }
  for (let i = 1; i < cols; i++) { const s = S0 + w * i; b.main.box(f, s - 0.06, s + 0.06, head(s) - 0.05, B(s), -0.32, -0.2, FRAME, 'tb'); const y = head(s); if (y > SHELF + 0.1) quad(b, f, [s - 0.02, SHELF, TOE + 0.012], [s + 0.02, SHELF, TOE + 0.012], [s + 0.02, y, lean(y) + 0.012], [s - 0.02, y, lean(y) + 0.012], JOINT); }
  // Annex: flat along the wall, then a sloping roof, then a low wall; the ends are cut off at a slant.
  const c0 = out - flatTo, m = Math.round((L - 2 * c0) / 1.775), wide = (L - 2 * c0) / m, cut = (d: number) => Math.max(0, d - flatTo);
  quad(b, f, [0, SHELF, flatTo], [L, SHELF, flatTo], [L, SHELF, 0], [0, SHELF, 0], SLOPE);
  quad(b, f, [cut(out), brim - 0.01, out - 0.02], [L - cut(out), brim - 0.01, out - 0.02], [L, SHELF - 0.01, flatTo - 0.02], [0, SHELF - 0.01, flatTo - 0.02], JOINT);
  quad(b, f, [c0, foot, out - 0.03], [L - c0, foot, out - 0.03], [L - c0, brim, out - 0.03], [c0, brim, out - 0.03], JOINT);
  for (let i = 0; i < m; i++) {
    const a = c0 + i * wide, e = a + wide, up0 = i ? a : 0, up1 = i < m - 1 ? e : L;
    quad(b, f, [a + GAP, brim, out], [e - GAP, brim, out], [up1 - GAP, SHELF, flatTo], [up0 + GAP, SHELF, flatTo], SLOPE); panel(b, f, [[a, foot], [e, foot], [e, brim], [a, brim]], out);
  }
  for (const [x, z, turn] of [[0, c0, 0], [L, L - c0, 1]] as const) {
    const wall = side(...([[x, flatTo], [z, out]].map(([s, d]): P2 => { const q = f.at(s, 0, d); return [q[0], q[2]]; }) as [P2, P2]).slice()[turn ? 'reverse' : 'slice']() as [P2, P2], 0), l = Math.hypot(c0, c0), h = turn ? [brim, SHELF] : [SHELF, brim];
    quad(b, wall, [0, foot, 0], [l, foot, 0], [l, h[1], 0], [0, h[0], 0], GREEN); b.main.box(wall, turn ? l - 0.05 : -0.01, turn ? l + 0.01 : 0.05, foot, SHELF, -0.02, 0.02, JOINT, 'tb');
    const end = side(...([[x, 0], [x, flatTo]].map(([s, d]): P2 => { const q = f.at(s, 0, d); return [q[0], q[2]]; }) as [P2, P2]).slice()[turn ? 'reverse' : 'slice']() as [P2, P2], 0); quad(b, end, [0, foot, 0], [flatTo, foot, 0], [flatTo, SHELF, 0], [0, SHELF, 0], GREEN);
  }
  for (const s of windows) { b.main.box(f, s - 0.4, s + 0.4, brim - 1.25, brim - 0.4, out, out + 0.05, FRAME); b.pane(f, rect(s - 0.33, s + 0.33, brim - 1.18, brim - 0.47), out + 0.06, { kind: DIM }); }
}

/** Upright green panels above dark glass in a grid of green bars, from s0 to s1. */
function glazed(b: Builder, f: Frame, joints: number[], y: { foot: number; sill: number; bars: number[]; head: number; top: number }, doors: number[] = [], kind = DIM) {
  const s0 = joints[0], s1 = joints[joints.length - 1];
  quad(b, f, [s0, y.head, 0.09], [s1, y.head, 0.09], [s1, y.top, 0.09], [s0, y.top, 0.09], JOINT); quad(b, f, [s0, y.head, -0.12], [s1, y.head, -0.12], [s1, y.head, 0.12], [s0, y.head, 0.12], JOINT);
  if (y.foot < y.sill) b.main.quad(f, [s0, y.foot, 0], [s1, y.foot, 0], [s1, y.sill, 0], [s0, y.sill, 0], CONCRETE);
  b.main.box(f, s0, s1, y.sill, y.sill + 0.1, -0.12, 0.06, BAR);
  for (let i = 1; i < joints.length; i++) {
    const [a, c] = [joints[i - 1], joints[i]]; panel(b, f, [[a, y.head], [c, y.head], [c, y.top], [a, y.top]], 0.12); if (c - a < 0.6) { quad(b, f, [a, y.sill, 0], [c, y.sill, 0], [c, y.head, 0], [a, y.head, 0], GREEN); continue; }
    b.pane(f, rect(a, c, y.sill + 0.1, y.head), -0.1, { kind, room: [c - a, y.head - y.sill + 0.4, 9, (y.head - y.sill) / 2 + 0.2] });
    b.main.box(f, a - 0.055, a + 0.055, y.sill, y.head, -0.12, 0.04, BAR, 'tb'); for (const v of y.bars) b.main.box(f, a + 0.05, c - 0.05, v - 0.05, v + 0.05, -0.12, 0.02, BAR, 'lr');
    if (doors.includes(i)) { b.main.box(f, (a + c) / 2 - 0.05, (a + c) / 2 + 0.05, y.sill, y.bars[y.bars.length - 1], -0.1, 0.05, BAR, 'b'); for (const e of [-0.16, 0.16]) b.fine.box(f, (a + c) / 2 + e - 0.02, (a + c) / 2 + e + 0.02, y.sill + 0.7, y.sill + 1.4, 0.05, 0.1, ZINC); }
  }
}

const PITCH = 1.85, run = (l: number, first = 0.25, last = 0) => { const n = Math.round((l - first - last) / PITCH), j = [0]; for (let i = 0; i <= n; i++) j.push(first + (l - first - last) * i / n); if (last) j.push(l); return j.filter((v, i) => !i || v > j[i - 1] + 0.01); };
function fronts(b: Builder) {
  const y = { foot: 417.3, sill: 418.45, bars: [419.65, 420.8], head: 421.65, top: EAVES };
  glazed(b, side(at(0, 0), at(WIDE, 0), 0), run(WIDE, 0.25, 0.25), y, [2]); glazed(b, side(at(WIDE, LONG), at(0, LONG), 0), run(WIDE, 0.25, 0.25), y);
}
/** Low wings with flat gravel roofs. */
function wings(b: Builder) {
  for (const { ring, open, foot } of WINGS) {
    lay(b, ring.map(([x, z]): V3 => [x, 423, z]), GRAVEL); if (b.main && ring.length) for (let i = 0; i < open; i++) {
      const p = ring[i], q = ring[i + 1], f = side(p, q, 0), l = span(p, q);
      glazed(b, f, run(l, 0), { foot, sill: 418.62, bars: [420.95, 421.45], head: 421.95, top: 423.06 }, ring === WINGS[0].ring && i === 0 ? [3, 4, 5] : [], ring === WINGS[0].ring ? LIT : DIM); b.main.box(f, -0.05, l + 0.05, 423.03, 423.14, -0.16, 0.16, TRIM);
    }
  }
  for (const [x, z] of [[-273, 830.5], [-271.6, 831.1], [-277.6, 840.2], [-207.6, 846], [-211.4, 849]] as P2[]) b.fine.box(side([x, z], [x + 0.84, z + 0.54], 423), 0, 1, 0, 0.55, -0.7, 0, ZINC);
}
/** Porch: a frame of concrete with the name on its front edge. */
function porch(b: Builder) {
  const [p, q] = WINGS[0].ring, f = side(p, q, 0), { s0, s1, d0, d1, top, lintel } = DOOR, W = 0.42;
  b.main.box(f, s0, s1, lintel, top, d0, d1, CONCRETE); for (const s of [s0, s1 - W]) b.main.box(f, s, s + W, TERRACE - 0.2, lintel, d0, d1, CONCRETE, 'b');
  b.main.quad(f, [s0 + 0.2, top + 0.012, d1 - 0.2], [s1 - 0.2, top + 0.012, d1 - 0.2], [s1 - 0.2, top + 0.012, d0 + 0.2], [s0 + 0.2, top + 0.012, d0 + 0.2], GRAVEL);
  letters(b, f, 4.9, top + 0.02, d1 - 0.32, 0.4);
}
/** The name in upright letters, cut from strokes: x and y in units of the height. */
const STROKES: Record<string, number[][]> = {
  S: [[0.62, 0.86, 0.5, 0.97, 0.16, 0.97, 0.04, 0.84, 0.04, 0.64, 0.16, 0.54, 0.48, 0.46, 0.6, 0.36, 0.6, 0.16, 0.48, 0.03, 0.14, 0.03, 0.02, 0.14]], T: [[0, 0.96, 0.62, 0.96], [0.31, 0.96, 0.31, 0]], A: [[0, 0, 0.32, 1, 0.64, 0], [0.12, 0.33, 0.52, 0.33]],
  D: [[0.05, 0.03, 0.05, 0.97, 0.34, 0.97, 0.56, 0.8, 0.6, 0.5, 0.56, 0.2, 0.34, 0.03, 0.05, 0.03]], H: [[0.05, 0, 0.05, 1], [0.6, 0, 0.6, 1], [0.05, 0.5, 0.6, 0.5]], L: [[0.05, 1, 0.05, 0.04, 0.52, 0.04]], E: [[0.54, 0.04, 0.05, 0.04, 0.05, 0.96, 0.54, 0.96], [0.05, 0.51, 0.46, 0.51]],
};
function letters(b: Builder, f: Frame, s: number, y: number, d: number, high: number) {
  for (const c of 'STADTHALLE') {
    for (const line of STROKES[c]) for (let i = 2; i < line.length; i += 2) {
      const [x0, y0, x1, y1] = [line[i - 2], line[i - 1], line[i], line[i + 1]].map((v, k) => v * high * (k % 2 ? 1 : 1)), l = Math.hypot(x1 - x0, y1 - y0), t = 0.055 * high / l, ex = (x1 - x0) * t, ey = (y1 - y0) * t, nx = -ey, ny = ex;
      b.prism(f, [[s + x0 - ex - nx, y + y0 - ey - ny], [s + x1 + ex - nx, y + y1 + ey - ny], [s + x1 + ex + nx, y + y1 + ey + ny], [s + x0 - ex + nx, y + y0 - ey + ny]], d, d + 0.06, LETTER);
    }
    s += (c === 'L' || c === 'E' ? 0.72 : 0.82) * high;
  }
}
/** Deck above the lower yard in the south-west. */
function yard(b: Builder) {
  for (const t of [[0, 1, 3], [1, 2, 3], [0, 3, 5], [3, 4, 5]]) lay(b, t.map((i): V3 => [YARD[i][0], 418.72, YARD[i][1]]), GRAVEL); YARD.forEach((p, i) => { const q = YARD[(i + 1) % YARD.length], f = side(p, q, 0), l = span(p, q); b.main.quad(f, [0, 414.8, 0], [l, 414.8, 0], [l, 419, 0], [0, 419, 0], CONCRETE); b.main.box(f, 0, l, 418.7, 419, -0.25, 0, CONCRETE); });
}

export const stadthalle: Step[] = [
  b => { roof(b); fronts(b); },
  b => gable(b, side(at(0, LONG), at(0, 0), 0), 1.35, 2.7, 420.65, 417.2, [46.9, 45.5, 44, 40.9, 39.4, 10.6, 8.9, 5.3].map(v => LONG - v)),
  b => gable(b, side(at(WIDE, 0), at(WIDE, LONG), 0), 0.4, 1.7, 421, 415.2, []),
  b => { wings(b); porch(b); yard(b); }, ...grounds,
];
