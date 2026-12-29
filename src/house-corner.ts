/**
 * Corner house at the City-Kreuzung (Baslerstrasse / Ringstrasse), after a photo of the user from the south-east; drawn by src/churches.ts with its tile.
 * Outline of the upper storeys and roof from swissBUILDINGS3D, everything else measured in the photo set upright (error of the camera 5 px, about 0.1 m).
 * Seen: the south front from its fifth metre on, the rounded corner, the east front. Guessed: the first metres of the south front, attic windows of the south side,
 * doors (none is in the photo). The survey does not know the rounded base; its line follows the band in the photo.
 */
import { Skin, flat, type Frame, type Paint, type V3 } from './facade';
import { type Builder, type Hole, type P2, type Tri, paint, rect, side, span } from './town-buildings';
import type { Step } from './churches';

/** Pavement, metres above sea; heights below are given above sea and turned by `h`. */
const G = 398.4, h = (y: number) => y - G;
/** Corners of the upper storeys from west to north, as seen from the street from left to right: three flat bays that step back round the corner. */
const A: P2[] = [[-167.7, -184.3], [-157.4, -184.7], [-157.5, -186.7], [-153.6, -186.9], [-153.7, -190.8], [-151.6, -190.9], [-152.1, -201.3]];
/** The attic behind the ledge, from the survey. */
const ATTIC: P2[] = [[-167.6, -185.1], [-158.3, -185.4], [-158.3, -187.6], [-154.2, -187.7], [-154.3, -191.8], [-152.3, -191.9], [-152.7, -201.3]];
const pink = paint(0xddc9d0), sky = paint(0x8db3d2), cream = paint(0xecebe5), band = paint(0x9fc3e0), grey = paint(0xb3b6b8, Skin.Smooth), under = paint(0xe0e2e3, Skin.Smooth), base = paint(0xe2e3e1), white = paint(0xf1f1ee, Skin.Paint);
const blind = paint(0xb7b5ae, Skin.Paint), dark = paint(0x2b2e31, Skin.Metal), cloth = paint(0xcbc3ad, Skin.Paint), valance = paint(0x4b4f53, Skin.Paint), steel = paint(0x8e9294, Skin.Metal), tin = paint(0x77797b, Skin.Metal), tiles = paint(0x5d5651, Skin.Roof);
/** Sills of the four upper storeys, and the grey bands between them. */
const SILLS = [405.9, 409, 412.15, 415.3], BANDS = [407.8, 410.95, 414.1, 417.2], TALL = 1.5, LEDGE = 418.5, EAVES = 420.4;

/** The curved line of the base: along the south front, round the corner, along the east front. `out`: metres before the walls above, `r`: radius of the corner. */
class Bend {
  readonly length: number;
  private a: P2; private r1: P2; private r2: P2; private n1: P2; private k: P2; private c: P2; private s1: number; private s2: number; private t: number;
  constructor(private r: number, out: number) {
    const dir = (p: P2, q: P2): P2 => [(q[0] - p[0]) / span(p, q), (q[1] - p[1]) / span(p, q)], r1 = dir(A[0], A[1]), r2 = dir(A[5], A[6]), n1: P2 = [-r1[1], r1[0]], n2: P2 = [-r2[1], r2[0]];
    const a: P2 = [A[0][0] + n1[0] * out, A[0][1] + n1[1] * out], b: P2 = [A[6][0] + n2[0] * out, A[6][1] + n2[1] * out], u = ((b[0] - a[0]) * r2[1] - (b[1] - a[1]) * r2[0]) / (r1[0] * r2[1] - r1[1] * r2[0]);
    const k: P2 = [a[0] + r1[0] * u, a[1] + r1[1] * u], phi = Math.acos(r1[0] * r2[0] + r1[1] * r2[1]), t = r * Math.tan(phi / 2);
    this.a = a; this.r1 = r1; this.r2 = r2; this.n1 = n1; this.k = k; this.t = t; this.c = [k[0] - r1[0] * t - n1[0] * r, k[1] - r1[1] * t - n1[1] * r]; this.s1 = u - t; this.s2 = this.s1 + r * phi; this.length = this.s2 + span(k, b) - t;
  }
  at(s: number): { p: P2; n: P2 } {
    const { a, r1, r2, n1, k, c, r, s1, s2 } = this;
    if (s <= s1) return { p: [a[0] + r1[0] * s, a[1] + r1[1] * s], n: n1 };
    if (s >= s2) { const q = this.t + s - s2; return { p: [k[0] + r2[0] * q, k[1] + r2[1] * q], n: [-r2[1], r2[0]] }; }
    const w = (s - s1) / r, n: P2 = [n1[0] * Math.cos(w) + r1[0] * Math.sin(w), n1[1] * Math.cos(w) + r1[1] * Math.sin(w)]; return { p: [c[0] + n[0] * r, c[1] + n[1] * r], n };
  }
  /** Places between two others, close enough for a round look. */
  cuts(s0: number, s1: number): number[] {
    const { s1: b, s2: e } = this, out = [s0], n = Math.ceil((Math.min(e, s1) - Math.max(b, s0)) / 0.45);
    if (b > s0 && b < s1) out.push(b); if (n > 0) for (let i = 1; i < n; i++) out.push(Math.max(b, s0) + (Math.min(e, s1) - Math.max(b, s0)) * i / n); if (e > s0 && e < s1) out.push(e);
    return [...out, s1];
  }
  /** Upright strip; `out` metres before the line. Flat pieces: the grain of the wall material follows the normal and would be drawn out into stripes on a smooth one. */
  strip(b: Builder, s0: number, s1: number, y0: number, y1: number, p: Paint, out = 0, m = b.main) {
    const q = this.cuts(s0, s1).map(s => this.at(s)), at = (i: number, y: number): V3 => [q[i].p[0] + q[i].n[0] * out, y, q[i].p[1] + q[i].n[1] * out];
    for (let i = 1; i < q.length; i++) { const o = [at(i - 1, y0), at(i, y0), at(i, y1), at(i - 1, y1)]; m.face(o, flat(o), p); }
  }
  /** Flat strip between two distances from the line, seen from above or from below. */
  shelf(b: Builder, s0: number, s1: number, y: number, d0: number, d1: number, p: Paint, up = true, m = b.main) {
    const q = this.cuts(s0, s1).map(s => this.at(s)), at = (i: number, d: number): V3 => [q[i].p[0] + q[i].n[0] * d, y, q[i].p[1] + q[i].n[1] * d];
    for (let i = 1; i < q.length; i++) m.face(up ? [at(i - 1, d1), at(i, d1), at(i, d0), at(i - 1, d0)] : [at(i - 1, d0), at(i, d0), at(i, d1), at(i - 1, d1)], [0, up ? 1 : -1, 0], p);
  }
  /** Moulding that runs along the whole line. */
  rib(b: Builder, y0: number, y1: number, out: number, p: Paint) { this.strip(b, 0, this.length, y0, y1, p, out); this.shelf(b, 0, this.length, y1, 0, out, p); this.shelf(b, 0, this.length, y0, 0, out, under, false); }
}
const LOW = new Bend(9.6, 0), HIGH = new Bend(7, 0.22);

/** White window of several lights with four rows of panes; `down`: share that the blind covers. */
function window_(b: Builder, f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, lights: number, down: number) {
  const low = v1 - (v1 - v0) * down, face = (a: number, e: number, y0: number, y1: number, k: number, p: Paint) => b.main.quad(f, [a, y0, k], [e, y0, k], [e, y1, k], [a, y1, k], p);
  if (down > 0) face(s0, s1, low, v1, d + 0.09, blind);
  if (down < 1) {
    b.pane(f, rect(s0, s1, v0, low), d, { room: [s1 - s0 + 1.4, 2.7, 4, 1.65] });
    for (let i = 0; i <= lights; i++) { const s = s0 + (s1 - s0) * i / lights, w = i % lights ? 0.05 : 0.08; b.main.box(f, Math.max(s0, s - w), Math.min(s1, s + w), v0, low, d, d + 0.07, white, 'tb'); }
    for (const y of [v0, v1 - 0.09]) if (y < low) face(s0, s1, y, y + 0.09, d + 0.06, white);
    for (let i = 1; i < 4; i++) { const y = v0 + (v1 - v0) * i / 4; if (y < low - 0.05) b.fine.quad(f, [s0, y - 0.018, d + 0.05], [s1, y - 0.018, d + 0.05], [s1, y + 0.018, d + 0.05], [s0, y + 0.018, d + 0.05], white); }
  }
}

/** One flat front of the upper storeys: colours, windows [from, to, lights], small ribs beside them [from, to], sills [from, to]. */
interface Bay { wall: Paint; frieze: Paint; windows: [number, number, number][]; ribs: [number, number][]; sills: [number, number][] }
const L = A.slice(1).map((p, i) => span(A[i], p));
const BAYS: Bay[] = [
  { wall: pink, frieze: sky, windows: [[2.5, 4.6, 3], [L[0] - 2.55, L[0] - 0.24, 3]], ribs: [[L[0] - 3.6, L[0] - 2.72]], sills: [[2.35, 4.75], [L[0] - 3.7, L[0]]] },
  { wall: cream, frieze: cream, windows: [[0.24, 1.4, 2]], ribs: [], sills: [[0, L[1]]] },
  { wall: sky, frieze: sky, windows: [[2.2, L[2] - 0.24, 2]], ribs: [[1.22, 2.06]], sills: [[1.12, L[2]]] },
  { wall: sky, frieze: sky, windows: [[0.24, 1.55, 2]], ribs: [[1.75, 2.55]], sills: [[0, 2.65]] },
  { wall: cream, frieze: cream, windows: [[0.42, L[4] - 0.24, 2]], ribs: [], sills: [[0, L[4]]] },
  { wall: cream, frieze: cream, windows: [[0.24, 1.95, 2], [5.75, 7.75, 2]], ribs: [[2.4, 3.2]], sills: [[0, 3.3], [5.55, 7.95]] }];
/** Blinds of the photo: storey from below, then bay; the rest are up. */
const DOWN: Record<string, number> = { '2,0': 1, '2,1': 1, '2,2': 1, '2,3': 1, '2,4': 1, '2,5': 1, '3,1': 1, '3,4': 0.78, '3,5': 0.8, '0,5': 0.62, '0,4': 0.45 };

const upper: Step = b => {
  BAYS.forEach((bay, i) => {
    const f = side(A[i], A[i + 1], G), l = L[i], m = b.main, holes: Hole[] = [];
    for (const v of SILLS) for (const [s0, s1] of bay.windows) holes.push({ at: rect(s0, s1, h(v), h(v) + TALL), deep: 0.17, edge: { ...bay.wall, color: 0xe6e6e2, ao: 0.85 } });
    b.wall(f, rect(0, l, h(405.8), h(417.29)), holes, 0, bay.wall, 99); m.quad(f, [0, h(417.29), 0], [l, h(417.29), 0], [l, h(LEDGE), 0], [0, h(LEDGE), 0], bay.frieze);
    // Mouldings end in a mitre where the wall turns outwards (even fronts end at such a corner) and against the next wall where it turns inwards.
    const rib = (y0: number, y1: number, d: number) => { const a = i % 2 ? d : 0, z = i % 2 ? 0 : d; // the turned sides meet at the same edge
      m.quad(f, [-a, h(y0), d], [l + z, h(y0), d], [l + z, h(y1), d], [-a, h(y1), d], grey); m.quad(f, [-a, h(y1), d], [l + z, h(y1), d], [l, h(y1), 0], [0, h(y1), 0], grey); m.quad(f, [0, h(y0), 0], [l, h(y0), 0], [l + z, h(y0), d], [-a, h(y0), d], under); };
    for (const y of BANDS) { rib(y - 0.09, y + 0.02, 0.05); rib(y + 0.02, y + 0.09, 0.1); }
    rib(418.02, 418.18, 0.12); rib(418.18, 418.34, 0.24); rib(418.34, LEDGE, 0.36);
    /** Grey bar whose underside is light: it gets light from the street only. */
    const bar = (s0: number, s1: number, y0: number, y1: number, d0: number, d: number, open = '') => { m.box(f, s0, s1, y0, y1, d0, d, grey, open + 'b'); m.quad(f, [s0, y0, d0], [s1, y0, d0], [s1, y0, d], [s0, y0, d], under); };
    SILLS.forEach((v, k) => {
      for (const [s0, s1, n] of bay.windows) window_(b, f, s0, s1, h(v), h(v) + TALL, -0.17, n, s0 > 3 && i === 5 ? (k === 1 ? 0 : k ? 1 : 0.7) : i === 0 && s0 < 3 ? (k === 1 ? 0.4 : 0) : DOWN[`${k},${i}`] ?? 0);
      for (const [s0, s1] of bay.ribs) for (let j = 0; j < 5; j++) bar(s0, s1, h(v) + 0.08 + j * 0.3, h(v) + 0.22 + j * 0.3, 0, 0.16);
      if (k) for (const [s0, s1] of bay.sills) { const e = s1 === l && i % 2 === 0 ? 0.14 : 0, a = s0 === 0 && i % 2 ? 0.14 : 0; bar(s0 - a, s1 + e, h(v) - 0.17, h(v), 0, 0.14, `${s0 ? '' : 'l'}${s1 === l ? 'r' : ''}`); }
    });
  });
};

/** Middle of the windows and shop windows along the base; read from the photo from the second on. */
const AXES = [2.35, 5.75, 9.1, 12.36, 15.5, 18.7, 22.15, 25.95];

const podium: Step = b => {
  const m = b.main, end = LOW.length, foot = G - 0.6;
  /** Curved wall with straight windows in it: the pieces above and below, the piers, the reveals. */
  const storey = (y0: number, y1: number, v0: number, v1: number, half: number, deep: number, p: Paint, edge: Paint, fill: (f: Frame, w: number, i: number) => void) => {
    LOW.strip(b, 0, end, y0, v0, p); LOW.strip(b, 0, end, v1, y1, p); let from = 0;
    AXES.forEach((mid, i) => {
      const s0 = mid - half, s1 = mid + half, a = LOW.at(s0), z = LOW.at(s1), f = side(a.p, z.p, G), w = span(a.p, z.p), q = LOW.cuts(s0, s1).map(s => LOW.at(s).p); LOW.strip(b, from, s0, v0, v1, p); from = s1;
      const along = q.map(c => { const x = c[0] - a.p[0], y = c[1] - a.p[1]; return [x * f.r[0] + y * f.r[1], x * f.n[0] + y * f.n[1]] as P2; });
      for (let k = 1; k < along.length; k++) { const [s, d] = along[k - 1], [t, e] = along[k]; m.quad(f, [s, h(v0), d], [t, h(v0), e], [t, h(v0), -deep], [s, h(v0), -deep], edge); m.quad(f, [s, h(v1), -deep], [t, h(v1), -deep], [t, h(v1), e], [s, h(v1), d], { ...edge, ao: 0.6 }); }
      m.quad(f, [0, h(v0), -deep], [0, h(v0), 0], [0, h(v1), 0], [0, h(v1), -deep], edge); m.quad(f, [w, h(v0), 0], [w, h(v0), -deep], [w, h(v1), -deep], [w, h(v1), 0], edge);
      fill(f, w, i);
    });
    LOW.strip(b, from, end, v0, v1, p);
  };
  // Shops: dark frames, small awnings; the third from the left has its grille down.
  storey(foot, 401.25, 398.72, 400.95, 1.29, 0.2, base, { ...base, ao: 0.7 }, (f, w, i) => {
    const v0 = h(398.72), v1 = h(400.95), d = -0.2; b.pane(f, rect(0.09, w - 0.09, v0 + 0.09, v1 - 0.3), d, { kind: 1, room: [w + 0.6, 3, 5, 1.2] });
    for (const [s0, s1] of [[0, 0.09], [w - 0.09, w]]) m.box(f, s0, s1, v0, v1, d, d + 0.08, dark, 'tb'); m.box(f, 0, w, v0, v0 + 0.09, d, d + 0.08, dark, 'lrb'); m.box(f, 0, w, v1 - 0.3, v1, d, d + 0.1, dark, 'lrt');
    if (i === 2) { for (let k = 1; k < 12; k++) { const y = v0 + k * 0.165; b.fine.box(f, 0.09, w - 0.09, y, y + 0.03, d + 0.03, d + 0.05, steel, 'lrtb'); } for (let k = 1; k < 16; k++) b.fine.box(f, k * w / 16 - 0.012, k * w / 16 + 0.012, v0 + 0.09, v1 - 0.3, d + 0.03, d + 0.05, steel, 'lrtb'); return; }
    const top: V3 = [0.02, v1 - 0.06, 0.02], low: V3 = [0.02, v1 - 0.42, 0.85], t2: V3 = [w - 0.02, top[1], top[2]], l2: V3 = [w - 0.02, low[1], low[2]];
    m.quad(f, low, l2, t2, top, cloth); m.quad(f, [top[0], top[1] - 0.02, top[2]], [t2[0], t2[1] - 0.02, t2[2]], [l2[0], l2[1] - 0.02, l2[2]], [low[0], low[1] - 0.02, low[2]], { ...cloth, ao: 0.6 }); m.box(f, 0.02, w - 0.02, low[1] - 0.14, low[1] + 0.02, 0.83, 0.87, valance, ''); m.quad(f, [w - 0.02, low[1] - 0.14, 0.83], [0.02, low[1] - 0.14, 0.83], [0.02, low[1], 0.83], [w - 0.02, low[1], 0.83], valance);
  });
  // Row of windows between the two light blue bands.
  storey(402.6, 404.9, 402.72, 404.12, 1.22, 0.24, base, { ...base, ao: 0.78 }, (f, w, i) => window_(b, f, 0, w, h(402.72), h(404.12), -0.24, 4, [0.2, 0, 0.24, 0, 0, 0.1, 0, 0][i]));
  LOW.strip(b, 0, end, 401.25, 402.6, band); LOW.rib(b, 401.22, 401.36, 0.08, grey); LOW.rib(b, 402.5, 402.68, 0.12, grey); LOW.rib(b, foot, 398.6, 0.03, { ...grey, ao: 0.85 });
  // The upper band hangs out over the corner; below it one sees the underside.
  HIGH.strip(b, 0, HIGH.length, 404.62, 405.8, band); HIGH.rib(b, 405.78, 405.94, 0.07, grey);
  const fan = (y: number, p: Paint, up: boolean) => { const q = HIGH.cuts(0, HIGH.length).map(s => HIGH.at(s).p), c: V3 = [-161, y, -195]; for (let i = 1; i < q.length; i++) { const a: V3 = [q[i - 1][0], y, q[i - 1][1]], z: V3 = [q[i][0], y, q[i][1]]; m.face(up ? [c, a, z] : [c, z, a], [0, up ? 1 : -1, 0], p); } };
  fan(405.93, tin, true); fan(404.62, { ...base, ao: 0.5 }, false);
  // The ends of the band and of the base where the neighbours begin.
  for (const [bend, y0, y1, p] of [[HIGH, 404.62, 405.94, band], [LOW, foot, 404.9, base]] as const) for (const s of [0, bend.length]) { const { p: q, n } = bend.at(s), i: P2 = [q[0] - n[0] * 0.5, q[1] - n[1] * 0.5], f = s ? side(q, i, G) : side(i, q, G); m.quad(f, [0, h(y0), 0], [0.5, h(y0), 0], [0.5, h(y1), 0], [0, h(y1), 0], p); }
};

const attic: Step = (b, model) => {
  const m = b.main, y3 = (p: P2, y: number): V3 => [p[0], y, p[1]];
  ATTIC.slice(1).forEach((q, i) => {
    const f = side(ATTIC[i], q, G), l = span(ATTIC[i], q), v0 = h(LEDGE), v1 = h(EAVES), n = l > 6 ? Math.round(l / 1.75) : l > 3 ? 2 : 0, holes: Hole[] = Array.from({ length: n }, (_, k) => { const s = (k + 0.5) * l / n; return { at: rect(s - 0.35, s + 0.35, v0 + 0.55, v0 + 1.35), deep: 0.14, glass: { bars: 2 } }; });
    b.wall(f, rect(0, l, v0 - 0.1, v1), holes, 0, i < 5 ? pink : cream, 99); m.box(f, i % 2 ? -0.2 : 0, l + (i % 2 ? 0 : 0.2), v1 - 0.12, v1 + 0.06, 0, 0.2, grey, 'lr');
  });
  // Ledge in front of the attic.
  for (let i = 0; i < 6; i++) { const q = [y3(A[i], LEDGE), y3(A[i + 1], LEDGE), y3(ATTIC[i + 1], LEDGE), y3(ATTIC[i], LEDGE)]; m.face(q, [0, 1, 0], tin); }
  // Roof, courtyard side and side walls stay as surveyed; walls right behind the new fronts go.
  const near = (p: V3) => Math.min(...A.slice(1).map((z, i) => { const a = A[i], l = span(a, z), rx = (z[0] - a[0]) / l, rz = (z[1] - a[1]) / l, s = Math.max(0, Math.min(l, (p[0] - a[0]) * rx + (p[2] - a[1]) * rz)); return Math.hypot(p[0] - a[0] - rx * s, p[2] - a[1] - rz * s); }));
  const behind = (t: Tri) => t.every(p => near(p) < 1.7);
  b.keep(model.walls, cream, t => !behind(t)); b.keep(model.roofs, tin, t => Math.max(...t.map(p => p[1])) - Math.min(...t.map(p => p[1])) < 0.05 && t[0][1] !== LEDGE && t[0][1] > 419 || Math.max(...t.map(p => p[1])) < 418); b.keep(model.roofs, tiles, t => Math.max(...t.map(p => p[1])) - Math.min(...t.map(p => p[1])) >= 0.05 && t[0][1] > 418);
};

export const cityCorner: Step[] = [upper, podium, attic];
