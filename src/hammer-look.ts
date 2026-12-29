/** What one sees of the Stadtteilverbindung Hammer: shell, floors, stairs, rails, lamps, lift towers, the walls around its mouths. Where things are: src/hammer.ts. */
import * as THREE from 'three';
import plan from './hammer-plan.json';
import { followTime } from './clock';
import { device, once } from './device';
import { ALONG, ARC, BANKS, CEILING, COVER, END, LAMPS, LANDING, ORIGIN, REACH, SHARE, UNDER, WELLS, dip, left, level, mid, right, wing } from './hammer';
import { four, random } from './kit';
import { grain } from './surface';
import type { World } from './world';

type P = [u: number, y: number, v: number];
const enum Kind { Board, Ceiling, Cycle, Walk, Plain, Lamp, Iron, Stone, Metal, Leaf, Earth }
const Y0 = 398, ROOF = plan.wing.roof, T = plan.wall, THICK = plan.bridges.thick, [, N1] = plan.bridges.north, [S0] = plan.bridges.south, { one, two, middle } = plan.stairs, { front, v: WIDE } = plan.landing;
const col = (hex: number) => new THREE.Color(hex), PALE = col(0xc4c0b8), CAP = col(0xcfccc5), GREY = col(0x9a9893), RED = col(0x722939), WALK = col(0x6f7075), GROOVE = col(0x3c3d42), IRON = col(0x2b2f33), STEP = col(0xbab7b0), STONE = col(0x8d877a), STEEL = col(0x9aa0a3), DOOR = col(0x3a4147), LIGHT = col(0xfff4e2), SOIL = col(0x5a5a3c);

/** Faces in the axes of the plan; every one is turned to the side `to` points to. `round`: middle of something round. */
class Shape {
  private pos: number[] = []; private col: number[] = []; private nor: number[] = [];
  face(p: P[], to: P, color: THREE.Color, kind: Kind, round?: P) {
    const [a, b, c] = p, d = p[p.length - 1], x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; let y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    if (Math.hypot(...n) < 1e-7) { y = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; }
    const l = Math.hypot(...n); if (l < 1e-7) return; const s = n[0] * to[0] + n[1] * to[1] + n[2] * to[2] < 0 ? -1 : 1, q = s < 0 ? [...p].reverse() : p;
    for (let i = 1; i + 1 < q.length; i++) for (const v of [q[0], q[i], q[i + 1]]) { this.pos.push(v[0], v[1] - Y0, v[2]); const m = round ? v.map((e, k) => e - round[k]) : n.map(e => e * s), o = Math.hypot(...m); this.nor.push(...m.map(e => Math.round(e / o * 127))); this.col.push(...[color.r, color.g, color.b].map(e => Math.round(Math.sqrt(e) * 255)), kind); }
  }
  box(u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, color: THREE.Color, kind: Kind) {
    const c = (u: number, y: number, v: number): P => [u, y, v];
    for (const [u, s] of [[u0, -1], [u1, 1]]) this.face([c(u, y0, v0), c(u, y0, v1), c(u, y1, v1), c(u, y1, v0)], [s, 0, 0], color, kind);
    for (const [v, s] of [[v0, -1], [v1, 1]]) this.face([c(u0, y0, v), c(u1, y0, v), c(u1, y1, v), c(u0, y1, v)], [0, 0, s], color, kind);
    for (const [y, s] of [[y0, -1], [y1, 1]]) this.face([c(u0, y, v0), c(u1, y, v0), c(u1, y, v1), c(u0, y, v1)], [0, s, 0], color, kind);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(four(new Int8Array(this.nor)), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true)); return g;
  }
}
const steps = (a: number, b: number, d: number, also: number[] = []) => { const n = Math.max(1, Math.ceil((b - a) / d)); return [...new Set([...Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), ...also.filter(q => q > a && q < b)])].sort((p, q) => p - q); };

/** Rail of upright bars along points at the height of their feet. */
function bars(s: Shape, p: P[], gap: number, high = 1.02) {
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1], du = b[0] - a[0], dv = b[2] - a[2], l = Math.hypot(du, dv), n = Math.max(1, Math.round(l / gap)), nu = -dv / l, nv = du / l, at = (k: number, h: number, e = 0): P => [a[0] + du * k + nu * e, a[1] + (b[1] - a[1]) * k + h, a[2] + dv * k + nv * e];
    for (const [y, h, w] of [[high, 0.05, 0.035], [0.08, 0.03, 0.015]]) for (const e of [-1, 1]) { s.face([at(0, y - h, w * e), at(1, y - h, w * e), at(1, y, w * e), at(0, y, w * e)], [nu * e, 0, nv * e], IRON, Kind.Iron); if (e > 0) s.face([at(0, y, -w), at(1, y, -w), at(1, y, w), at(0, y, w)], [0, 1, 0], IRON, Kind.Iron); }
    for (let k = 0; k < n; k++) { const m = k / n, w = (k % 12 ? 0.008 : 0.022) / l; s.face([at(m - w, 0.05), at(m + w, 0.05), at(m + w, high), at(m - w, high)], [nu, 0, nv], IRON, Kind.Iron); const o = at(m, 0.05, -0.02), q = at(m, 0.05, 0.02); s.face([o, q, [q[0], q[1] + high - 0.05, q[2]], [o[0], o[1] + high - 0.05, o[2]]], [du, 0, dv], IRON, Kind.Iron); }
  }
}
/** Rail with posts and two thin bars, between the bikes and the walkers. */
function rail(s: Shape, u0: number, u1: number) {
  const us = steps(u0, u1, 1.55);
  us.forEach((u, i) => { const v = mid(u), y = level(u); s.box(u - 0.025, u + 0.025, y - 0.05, y + 1, v - 0.02, v + 0.02, IRON, Kind.Iron); const w = us[i + 1]; if (!w) return; for (const h of [0.98, 0.52]) { const a = mid(u), b = mid(w), p = level(u) + h, q = level(w) + h; for (const e of [-0.02, 0.02]) s.face([[u, p - 0.035, a + e], [w, q - 0.035, b + e], [w, q, b + e], [u, p, a + e]], [0, 0, e], IRON, Kind.Iron); s.face([[u, p, a - 0.02], [w, q, b - 0.02], [w, q, b + 0.02], [u, p, a + 0.02]], [0, 1, 0], IRON, Kind.Iron); } });
}
/** Steps from a to b (the axis along `along`), `c0` to `c1` wide; `body`: how thick the flight is, or solid down to there. */
function flight(s: Shape, along: 0 | 2, a: number, b: number, y0: number, y1: number, c0: number, c1: number, foot: number | null) {
  const n = Math.round((y1 - y0) / 0.165), at = (t: number, y: number, c: number): P => along ? [c, y, t] : [t, y, c], back = Math.sign(a - b), face: P = along ? [0, 0, back] : [back, 0, 0], side = (e: number): P => along ? [e, 0, 0] : [0, 0, e];
  for (let i = 0; i < n; i++) {
    const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n, y = y0 + (y1 - y0) * i / n, z = y0 + (y1 - y0) * (i + 1) / n;
    s.face([at(p, y, c0), at(p, y, c1), at(p, z, c1), at(p, z, c0)], face, GREY, Kind.Plain); s.face([at(p, z, c0), at(p, z, c1), at(q, z, c1), at(q, z, c0)], [0, 1, 0], STEP, Kind.Plain);
    if (foot !== null) for (const [c, e] of [[c0, -1], [c1, 1]]) s.face([at(p, foot, c), at(q, foot, c), at(q, z, c), at(p, z, c)], side(e), PALE, Kind.Plain);
  }
  if (foot !== null) return;
  for (const [c, e] of [[c0, -1], [c1, 1]]) for (const f of [-1, 1]) s.face([at(a, y0 - UNDER, c + e * 0.05), at(b, y1 - UNDER, c + e * 0.05), at(b, y1 + 0.12, c + e * 0.05), at(a, y0 + 0.12, c + e * 0.05)], side(e * f), IRON, Kind.Iron);
  s.face([at(a, y0 - UNDER, c0), at(b, y1 - UNDER, c0), at(b, y1 - UNDER, c1), at(a, y0 - UNDER, c1)], [0, -1, 0], GREY, Kind.Plain);
}

/** Bridges, floors, walls and ceiling: what also throws the shadows. */
function shell(): Shape {
  const s = new Shape(), us = steps(0, END, 1.5, [N1, S0, ...COVER, 56.1, 73.9, 84.5, 96.6, 106.7, one.room[0], one.room[1], two.room[0], two.room[1]]), open = (u: number) => u < COVER[0] || u > COVER[1];
  const top = (u: number) => open(u) ? wing(u) : CEILING, thick = (u: number) => u < N1 || u > S0 ? 0.3 : T;
  for (let i = 0; i + 1 < us.length; i++) {
    const a = us[i], b = us[i + 1], m = (a + b) / 2, strip = (v0: (u: number) => number, v1: (u: number) => number, y: (u: number) => number, to: P, c: THREE.Color, k: Kind) => s.face([[a, y(a), v0(a)], [b, y(b), v0(b)], [b, y(b), v1(b)], [a, y(a), v1(a)]], to, c, k);
    const low = (u: number) => level(u) - dip(u), g = 0.09;
    strip(left, u => mid(u) - g, low, [0, 1, 0], RED, Kind.Cycle); strip(u => mid(u) - g, u => mid(u) + g, level, [0, 1, 0], GROOVE, Kind.Cycle); strip(u => mid(u) + g, right, level, [0, 1, 0], WALK, Kind.Walk);
    if (dip(m) > 0.003) s.face([[a, low(a), mid(a) - g], [b, low(b), mid(b) - g], [b, level(b), mid(b) - g], [a, level(a), mid(a) - g]], [0, 0, -1], PALE, Kind.Plain);
    const eps = 1e-4, h0 = open(m) ? top(a + eps) : CEILING, h1 = open(m) ? top(b - eps) : CEILING;
    for (const [e, f] of [[-1, left], [1, right]] as const) {
      const door = e > 0 && ((m > one.room[0] && m < one.room[1]) || (m > two.room[0] && m < two.room[1])), y = e < 0 ? low : level;
      if (!door) s.face([[a, y(a), f(a)], [b, y(b), f(b)], [b, h1, f(b)], [a, h0, f(a)]], [0, 0, -e], PALE, Kind.Board);
      if (!open(m)) continue; const w = thick(m), foot = (u: number) => u < N1 || u > S0 ? level(u) - THICK : 392.6;
      s.face([[a, h0, f(a)], [b, h1, f(b)], [b, h1, f(b) + e * w], [a, h0, f(a) + e * w]], [0, 1, 0], CAP, Kind.Plain);
      s.face([[a, foot(a), f(a) + e * w], [b, foot(b), f(b) + e * w], [b, h1, f(b) + e * w], [a, h0, f(a) + e * w]], [0, 0, e], PALE, Kind.Board);
    }
    if (m < N1 || m > S0) s.face([[a, level(a) - THICK, left(a) - 0.3], [b, level(b) - THICK, left(b) - 0.3], [b, level(b) - THICK, right(b) + 0.3], [a, level(a) - THICK, right(a) + 0.3]], [0, -1, 0], GREY, Kind.Plain);
  }
  // Ends of the troughs under the bridges, and of the thick walls where the thin ones of the bridges begin.
  for (const [u, e] of [[N1, -1], [S0, 1]]) { s.face([[u, 390, left(u) - T], [u, 390, right(u) + T], [u, level(u) - THICK, right(u) + T], [u, level(u) - THICK, left(u) - T]], [e, 0, 0], GREY, Kind.Plain); for (const [v, w] of [[left(u) - T, left(u) - 0.3], [right(u) + 0.3, right(u) + T]]) s.face([[u, 390, v], [u, 390, w], [u, wing(u), w], [u, wing(u), v]], [e, 0, 0], PALE, Kind.Plain); }
  // Ceiling: pieces beside the openings, a round edge at the town end.
  const [F0, F1, G0, G1] = WELLS[1], cuts = steps(COVER[0], COVER[1], 3, [COVER[0] + ARC, 56.1, 73.9, F0, F1, 84.5]), under = (a: number, b: number, v0: (u: number) => number, v1: (u: number) => number) => s.face([[a, CEILING, v0(a)], [b, CEILING, v0(b)], [b, CEILING, v1(b)], [a, CEILING, v1(a)]], [0, -1, 0], PALE, Kind.Ceiling);
  for (let i = 0; i + 1 < cuts.length; i++) { const a = cuts[i], b = cuts[i + 1]; if (a < COVER[0] + ARC - 0.01) continue; if (a > F0 - 0.01 && b < F1 + 0.01) under(a, b, () => G1, right); else under(a, b, left, right); }
  const edge = Array.from({ length: 17 }, (_, i) => { const k = i / 8 - 1, u = COVER[0]; return [u + ARC * Math.sqrt(1 - k * k), (left(u) + right(u)) / 2 + k * (right(u) - left(u)) / 2]; });
  edge.slice(1).forEach(([u, v], i) => {
    const [a, w] = edge[i], e = COVER[0] + ARC; s.face([[a, CEILING, w], [u, CEILING, v], [e, CEILING, v], [e, CEILING, w]], [0, -1, 0], PALE, Kind.Ceiling);
    s.face([[a, CEILING, w], [u, CEILING, v], [u, ROOF + 0.12, v], [a, ROOF + 0.12, w]], [-1, 0, 0], CAP, Kind.Plain); s.face([[a, ROOF + 0.12, w], [u, ROOF + 0.12, v], [u + 0.45, ROOF + 0.12, v], [a + 0.45, ROOF + 0.12, w]], [0, 1, 0], CAP, Kind.Plain); s.face([[a + 0.45, ROOF - 0.4, w], [u + 0.45, ROOF - 0.4, v], [u + 0.45, ROOF + 0.12, v], [a + 0.45, ROOF + 0.12, w]], [1, 0, 0], CAP, Kind.Plain);
  });
  // The ground is cut out up to the outside of the walls (tools/hammer.py, `holes`): a ledge covers what lies between that line and the round edge.
  const wideEdge = edge.map(([u, v], i) => { const m = (left(u) + right(u)) / 2, h = (right(u) - left(u)) / 2; return [i % 16 ? u + 0.2 : u - 0.05, m + (v - m) * (h + T + 0.2) / h]; }), ledge = ROOF + 0.1;
  edge.slice(1).forEach(([u, v], i) => { const [a, w] = edge[i], [b, x] = wideEdge[i], [d, y] = wideEdge[i + 1]; s.face([[a, ledge, w], [u, ledge, v], [d, ledge, y], [b, ledge, x]], [0, 1, 0], CAP, Kind.Plain); s.face([[b, ledge - 0.7, x], [d, ledge - 0.7, y], [d, ledge, y], [b, ledge, x]], [1, 0, Math.sign(x + y)], CAP, Kind.Plain); });
  const c = COVER[1], l = left(c) - T, r = right(c) + T; s.face([[c, CEILING, l], [c, CEILING, r], [c, ROOF + 0.12, r], [c, ROOF + 0.12, l]], [1, 0, 0], CAP, Kind.Plain); s.face([[c - 0.6, ROOF + 0.12, l], [c, ROOF + 0.12, l], [c, ROOF + 0.12, r], [c - 0.6, ROOF + 0.12, r]], [0, 1, 0], CAP, Kind.Plain); s.face([[c - 0.6, ROOF - 0.7, l], [c - 0.6, ROOF - 0.7, r], [c - 0.6, ROOF + 0.12, r], [c - 0.6, ROOF + 0.12, l]], [-1, 0, 0], CAP, Kind.Plain);
  // The two rooms at the side with their shafts up to forecourt and platform.
  const wall = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, to: P) => s.face([[u0, y0, v0], [u1, y0, v1], [u1, y1, v1], [u0, y1, v0]], to, PALE, Kind.Board), plate = (u0: number, u1: number, v0: number, v1: number, y: number, up: number, c: THREE.Color, k: Kind) => s.face([[u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1]], [0, up, 0], c, k);
  const y = level(62) - 0.02, [a, b, v0] = one.room, high = one.top + 0.18, wide = v0 + 0.3;
  s.face([[a, level(a), v0], [b, level(b), v0], [b, level(b), one.end], [a, level(a), one.end]], [0, 1, 0], WALK, Kind.Walk);
  wall(a, v0, a, one.end, y, high, [1, 0, 0]); wall(b, v0, b, one.end, y, high, [-1, 0, 0]); wall(a, one.end, b, one.end, y, high, [0, 0, -1]); wall(a, wide, b, wide, CEILING, high, [0, 0, 1]); plate(a, b, v0, wide, CEILING, -1, PALE, Kind.Ceiling);
  const [p, q, , far] = two.room, z = level(80) - 0.02, w0 = two.at[0] - 1.2, w1 = two.at[1] + 1.2, [t0, t1] = two.up, h2 = two.top + 0.18, well = WELLS[2][2];
  s.face([[p, level(p), v0], [q, level(q), v0], [w1, level(q), far], [w1, level(q), t0], [w0, level(p), t0], [w0, level(p), far]], [0, 1, 0], WALK, Kind.Walk);
  wall(p, v0, w0, far, z, CEILING, [1, 0, 0]); wall(q, v0, w1, far, z, CEILING, [-1, 0, 0]); wall(w0, far, w0, t1, z, h2, [1, 0, 0]); wall(w1, far, w1, t1, z, h2, [-1, 0, 0]); wall(w0, well, w1, well, CEILING, h2, [0, 0, 1]); wall(w0, t1, w1, t1, two.top - 1, two.top, [0, 0, -1]);
  s.face([[p, CEILING, v0], [q, CEILING, v0], [w1, CEILING, far], [w1, CEILING, well], [w0, CEILING, well], [w0, CEILING, far]], [0, -1, 0], PALE, Kind.Ceiling);
  // Shaft above the middle stairs.
  const h3 = middle.top + 0.18; wall(F0, G0, F0, G1, CEILING, h3, [1, 0, 0]); wall(F1, G0, F1, G1, CEILING, h3, [-1, 0, 0]); wall(F0, G1, F1, G1, CEILING, h3, [0, 0, -1]); wall(F0, G0, F1, G0, CEILING - 0.4, middle.top, [0, 0, 1]); plate(F0, F1, G0, left(79.5), CEILING - 0.42, 1, PALE, Kind.Plain);
  for (const [u0, u1, w2, w3, h] of [[a, b, wide, one.end, high], [w0, w1, well, t1, h2], [F0, F1, G0, G1, h3]]) { const o = 0.3; for (const [d0, d1, e0, e1] of [[u0 - o, u0, w2 - o, w3 + o], [u1, u1 + o, w2 - o, w3 + o], [u0, u1, w2 - o, w2]]) s.box(d0, d1, h - 0.9, h, e0, e1, CAP, Kind.Plain); }
  // The filled ground behind the south bridge ends in a wall across.
  const turn = (v: number) => (v - 4) * -0.13; for (const [p0, p1] of [[WIDE[0] - 5, left(front) - 0.3], [left(front) - 0.3, right(front) + 0.3], [right(front) + 0.3, WIDE[1] + 5]]) { const yt = level(front), mm = p0 > -6 && p1 < 12; const h = (v: number) => v < WIDE[0] ? yt - 3 : v > WIDE[1] ? yt - 3 : yt + (mm ? -THICK : 0.1); const vs = steps(p0, p1, 20, WIDE); vs.slice(1).forEach((w, i) => { const u = vs[i]; s.face([[front + turn(u), 392.4, u], [front + turn(w), 392.4, w], [front + turn(w), h(w), w], [front + turn(u), h(u), u]], [-1, 0, 0], PALE, Kind.Board); if (!mm) s.face([[front + turn(u), h(u), u], [front + turn(w), h(w), w], [front + 0.4 + turn(w), h(w), w], [front + 0.4 + turn(u), h(u), u]], [0, 1, 0], CAP, Kind.Plain); }); }
  return s;
}

/** Stairs, rails, lamps, lifts, and what stands around the mouth on the side of the town. */
function things(): Shape {
  const s = new Shape(), gap = device.level ? 0.14 : 0.28, [F0, F1, G0, G1] = WELLS[1], [b0, b1, v0, v1] = middle.box, [l0, l1] = middle.landing, y0 = level(b0), y1 = level(b1);
  // The stairs in the middle: up from both sides, then over the bikes.
  flight(s, 0, b0, l0, y0, LANDING, v0, v1, null); flight(s, 0, b1, l1, y1, LANDING, v0, v1, null); s.box(l0, l1, LANDING - UNDER, LANDING, v0, v1, STEP, Kind.Plain); flight(s, 2, middle.up[0], middle.up[1], LANDING, middle.top, l0, l1, null);
  for (const v of [v0, v1]) { bars(s, [[b0, y0 + 0.05, v], [l0, LANDING, v]], gap); bars(s, [[b1, y1 + 0.05, v], [l1, LANDING, v]], gap); } bars(s, [[l0, LANDING, v1], [l1, LANDING, v1]], gap);
  for (const u of [l0, l1]) bars(s, [[u, LANDING, v0], [u, middle.top, middle.up[1]]], gap); for (const u of [l0 + 0.1, l1 - 0.1]) s.box(u - 0.06, u + 0.06, level(u) - 0.05, LANDING - UNDER, v0 + 0.08, v0 + 0.2, IRON, Kind.Iron);
  for (const [a, b] of plan.rail) rail(s, a, b); rail(s, b0 - 0.2, b0 + 0.05); rail(s, b1 - 0.05, b1 + 0.2);
  // Platform 1: one short flight away from the passage, a second one along the wall. Platform 2/3: one long flight.
  const [p0, p1, , ] = one.first, y = level(62), mid1 = y + one.rise; flight(s, 2, one.first[2], one.first[3], y, mid1, p0, p1, y - 0.1); s.box(p0, p1, y - 0.1, mid1, one.first[3], one.end, STEP, Kind.Plain); flight(s, 0, one.second[1], one.second[0], mid1, one.top, one.second[2], one.second[3], y - 0.1);
  bars(s, [[p0, y + 0.05, one.first[2]], [p0, mid1, one.first[3]], [p0, mid1, one.second[2]], [one.second[0], one.top, one.second[2]]], gap);
  const w0 = two.at[0] - two.half, w1 = two.at[1] + two.half - 0.6, [t0, t1] = two.up, y2 = level(80), third = (t1 - t0 - 2.4) / 3, up = (two.top - y2) / 3; for (let i = 0; i < 3; i++) { const a = t0 + i * (third + 1.2), h = y2 + up * i; flight(s, 2, a, a + third, h, h + up, w0, w1, y2 - 0.1); if (i < 2) s.box(w0, w1, y2 - 0.1, h + up, a + third, a + third + 1.2, STEP, Kind.Plain); }
  for (const u of [w0 + 0.08, w1 - 0.08]) bars(s, [[u, y2 + 0.05, t0], [u, y2 + up, t0 + third], [u, y2 + up, t0 + third + 1.2], [u, y2 + 2 * up, t0 + 2 * third + 1.2], [u, y2 + 2 * up, t0 + 2 * third + 2.4], [u, two.top, t1]], gap * 2);
  // Rails around the openings, above the mouths and on the kerbs of bridges and wings.
  const ring = (u0: number, u1: number, w2: number, w3: number, h: number, side: number) => bars(s, [[u0, h, side > 0 ? w3 : w2], [u0, h, side > 0 ? w2 : w3], [u1, h, side > 0 ? w2 : w3], [u1, h, side > 0 ? w3 : w2]], gap);
  ring(two.at[0] - 1.35, two.at[1] + 1.35, WELLS[2][2] - 0.15, t1 - 0.4, two.top + 0.18, 1); ring(F0 - 0.15, F1 + 0.15, G0 + 0.4, G1 + 0.15, middle.top + 0.18, -1);
  bars(s, [[one.room[1] + 0.15, one.top + 0.18, one.room[2] + 0.15], [one.room[1] + 0.15, one.top + 0.18, one.end + 0.15], [one.room[0] + 2.6, one.top + 0.18, one.end + 0.15]], gap); bars(s, [[one.room[0] + 2.2, one.top + 0.18, one.room[2] + 0.15], [one.room[1] + 0.15, one.top + 0.18, one.room[2] + 0.15]], gap);
  const arc = Array.from({ length: 9 }, (_, i): P => { const k = i / 4 - 1; return [COVER[0] + 0.2 + ARC * Math.sqrt(1 - k * k), ROOF + 0.12, k * (right(40) + 0.6)]; }); bars(s, arc, gap); bars(s, [[COVER[1] - 0.2, ROOF + 0.12, left(COVER[1]) - T], [COVER[1] - 0.2, ROOF + 0.12, right(COVER[1]) + T]], gap);
  for (const [a, b] of [[0, plan.wing.north[1] + 3.6], [plan.wing.south[1] - 4.4, front]]) for (const [f, e] of [[left, -1], [right, 1]] as const) { const us = steps(a, b, 2); bars(s, us.map((u): P => [u, wing(u), f(u) + e * 0.12]), gap, 0.85); }
  for (const [a, b] of [[WIDE[0], left(front) - 0.2], [right(front) + 0.2, WIDE[1]]]) bars(s, [[front + 0.2 - (a - 4) * 0.13, level(front) + 0.1, a], [front + 0.2 - (b - 4) * 0.13, level(front) + 0.1, b]], gap);
  // Lamps: a bright disc in a pale ring.
  LAMPS.rows.forEach((v, r) => { for (let u = LAMPS.from + r * LAMPS.shift; u < LAMPS.to; u += LAMPS.gap) { if (u > F0 - 0.4 && u < F1 + 0.4 && v < G1 + 0.4) continue; const c = (rad: number, h: number) => Array.from({ length: 14 }, (_, i): P => [u + Math.cos(i / 7 * Math.PI) * rad, h, v + Math.sin(i / 7 * Math.PI) * rad]); s.face(c(0.27, CEILING - 0.012), [0, -1, 0], CAP, Kind.Plain); s.face(c(0.17, CEILING - 0.02), [0, -1, 0], LIGHT, Kind.Lamp); } });
  // Lifts: slim towers of metal and dark glass, a door below and one above.
  for (const [q, h, side] of [[one.lift, one.top, 1], [two.lift, two.top, 1]] as [number[], number, number][]) {
    const [u0, u1, w2, w3] = q, foot = level(u0) - 0.05, roof = h + 3.1, m = (u0 + u1) / 2; s.box(u0, u1, foot, h - 0.1, w2, w3, PALE, Kind.Plain); s.box(u0, u1, h - 0.1, roof, w2, w3, STEEL, Kind.Metal); s.box(u0 - 0.12, u1 + 0.12, roof, roof + 0.14, w2 - 0.12, w3 + 0.12, IRON, Kind.Iron);
    for (const base of [foot + 0.05, h]) { s.box(m - 0.62, m + 0.62, base, base + 2.25, w2 - 0.03 * side, w2, STEEL, Kind.Metal); s.box(m - 0.5, m + 0.5, base, base + 2.12, w2 - 0.045 * side, w2, DOOR, Kind.Metal); } for (const [u, e] of [[u0, -1], [u1, 1]]) s.box(Math.min(u, u + e * 0.02), Math.max(u, u + e * 0.02), h + 0.5, roof - 0.35, w2 + 0.3, w3 - 0.3, DOOR, Kind.Metal);
  }
  // The clock on the tower of the station, towards the town: twelve strokes on the bare wall; the two hands are in `hands`.
  const { u: cu, y: cy, v: cv, r: cr } = plan.clock, stroke = (turn: number, r0: number, r1: number, w: number, out: number) => {
    const a = turn * Math.PI * 2, at = (r: number, q: number, d: number): P => [cu - d, cy + Math.cos(a) * r - Math.sin(a) * q, cv + Math.sin(a) * r + Math.cos(a) * q], ring = [[r0, -w], [r1, -w], [r1, w], [r0, w]];
    s.face(ring.map(([r, q]) => at(r, q, out)), [-1, 0, 0], IRON, Kind.Iron); const c = at((r0 + r1) / 2, 0, 0);
    ring.forEach(([r, q], i) => { const [t, o] = ring[(i + 1) % 4], m = at((r + t) / 2, (q + o) / 2, 0); s.face([at(r, q, -0.05), at(t, o, -0.05), at(t, o, out), at(r, q, out)], [0, m[1] - c[1], m[2] - c[2]], IRON, Kind.Iron); });
  };
  for (let i = 0; i < 12; i++) stroke(i / 12, cr * 0.72, cr, 0.045, 0.05);
  // Beside the way from the town: retaining wall with a hedge, planted foot, and the face of the old stone bridge.
  const tall = 402.35; s.box(-15, 0.4, 400, tall, -4.95, -4.6, PALE, Kind.Board); s.box(-15, 0.4, tall, tall + 0.08, -5, -4.55, CAP, Kind.Plain); s.box(0.1, 0.45, 398, 402.7, -6.2, -4.55, PALE, Kind.Plain);
  const rnd = random(208), bush = (u: number, y: number, v: number, r: number, h: number, c: THREE.Color) => { const g = new THREE.IcosahedronGeometry(1, 2), a = g.getAttribute('position'), n = new Map<string, number>(); const at = (i: number): P => { const k = [a.getX(i), a.getY(i), a.getZ(i)], id = k.map(e => e.toFixed(2)).join(), f = n.get(id) ?? n.set(id, 0.82 + rnd() * 0.36).get(id)!; return [u + k[0] * r * f, y + k[1] * h * f, v + k[2] * r * f]; }; for (let i = 0; i < a.count; i += 3) { const p = [at(i), at(i + 1), at(i + 2)]; if (p[0][1] > y - h * 0.6) s.face(p, [p[0][0] - u, p[0][1] - y, p[0][2] - v], c, Kind.Leaf, [u, y - h * 0.4, v]); } g.dispose(); };
  for (let u = -14.4; u < 0; u += 0.8) bush(u, tall + 0.4, -5.7 + rnd() * 0.25, 0.7 + rnd() * 0.2, 0.8 + rnd() * 0.3, col([0x4d5f33, 0x56683a, 0x465a35][Math.floor(rnd() * 3)]));
  for (let u = -14; u < -0.8; u += 0.5) bush(u, 400.55, -4.3, 0.24 + rnd() * 0.08, 0.3 + rnd() * 0.2, col([0x5f7040, 0x55663a, 0x6e6072][Math.floor(rnd() * 3)])); s.box(-14.6, -0.3, 400.3, 400.46, -4.6, -4.05, SOIL, Kind.Earth);
  const [near, far] = BANKS, fall = [[near[0], 399.2], [7, 398.7], [12, 396.6], [near[1], 391.2]], GRASS = col(0x4f5f35); fall.slice(1).forEach(([u, h], i) => s.face([[fall[i][0], fall[i][1], near[2] - 0.05], [u, h, near[2] - 0.05], [u, h, near[3] + 0.1], [fall[i][0], fall[i][1], near[3] + 0.1]], [0, 1, 0], GRASS, Kind.Leaf));
  const V = -6.35, [a0, a1] = [13.6, 27.4], ma = (a0 + a1) / 2, ra = (a1 - a0) / 2, foot = 394.6, rise = 5.2, topY = (u: number) => 402.25 + 0.012 * u, vault = Array.from({ length: 17 }, (_, i) => { const f = i / 16 * Math.PI; return [ma - Math.cos(f) * ra, foot + Math.sin(f) * rise]; });
  const plain = (u0: number, u1: number) => s.face([[u0, 390, V], [u1, 390, V], [u1, topY(u1), V], [u0, topY(u0), V]], [0, 0, 1], STONE, Kind.Stone); plain(0.4, a0); plain(a1, far[1]);
  // The far bank: grass between the wing and the wall of the Hammerallee.
  const wide = left(30) - T, bed = steps(far[0], far[1], 1.2); bed.slice(1).forEach((u, i) => { const o = bed[i], y = (q: number, up: number) => Math.min(wing(q) - 0.06 + up, 402.6); s.face([[o, y(o, 0), wide], [u, y(u, 0), wide], [u, y(u, 0.35), V], [o, y(o, 0.35), V]], [0, 1, 0], GRASS, Kind.Leaf); });
  s.face([[far[0], 390, V], [far[0], 390, wide], [far[0], wing(far[0]) + 0.1, wide], [far[0], wing(far[0]) + 0.3, V]], [-1, 0, 0], STONE, Kind.Stone); s.box(far[1] - 0.05, far[1] + 0.3, 400, 402.98, V - 0.26, wide + 0.02, CAP, Kind.Plain);
  // Along the Hammerallee the walls end in a coping with a rail.
  for (const line of [[[0.42, 402.32], [3, 402.42], [10, 402.68], [16.1, 402.76]], [[far[0] + 0.1, 402.8], [far[1], 402.84]]]) {
    line.slice(1).forEach(([u, y], i) => { const [o, h] = line[i], v = [V - 0.26, V + 0.05]; s.face([[o, h, v[0]], [u, y, v[0]], [u, y, v[1]], [o, h, v[1]]], [0, 1, 0], CAP, Kind.Plain); v.forEach((q, k) => s.face([[o, h - 0.6, q], [u, y - 0.6, q], [u, y, q], [o, h, q]], [0, 0, k * 2 - 1], CAP, Kind.Plain)); });
    for (const [[u, y], e] of [[line[0], -1], [line[line.length - 1], 1]] as [number[], number][]) s.face([[u, y - 0.6, V - 0.26], [u, y - 0.6, V + 0.05], [u, y, V + 0.05], [u, y, V - 0.26]], [e, 0, 0], CAP, Kind.Plain);
    bars(s, line.map(([u, y]): P => [u, y, V - 0.1]), gap, 0.95);
  }
  bars(s, [[far[1], 402.84, V - 0.1], [COVER[0] + 0.2, ROOF + 0.12, -right(40) - 0.6]], gap);
  vault.slice(1).forEach(([u, h], i) => { const [p, q] = vault[i]; s.face([[p, q, V], [u, h, V], [u, topY(u), V], [p, topY(p), V]], [0, 0, 1], STONE, Kind.Stone); s.face([[p, q, V], [u, h, V], [u, h, V - 7], [p, q, V - 7]], [ma - u, foot - h - 0.1, 0], STONE, Kind.Stone); const o = (x: number, z: number): P => { const d = Math.hypot(x - ma, (z - foot) * ra / rise); return [ma + (x - ma) * (1 + 0.55 / d), foot + (z - foot) * (1 + 0.55 / d), V + 0.04]; }; s.face([[p, q, V + 0.04], [u, h, V + 0.04], o(u, h), o(p, q)], [0, 0, 1], CAP, Kind.Stone); });
  for (const [u, e] of [[a0, 1], [a1, -1]]) s.face([[u, 390, V], [u, 390, V - 7], [u, foot, V - 7], [u, foot, V]], [e, 0, 0], STONE, Kind.Stone);
  return s;
}

const f = (n: number) => n.toFixed(3), LIT = /* glsl */`
varying vec3 vAt, vFrom; uniform sampler2D grainMap;
/** How much of the daylight comes to a place (u, v), and the light of the lamps on a surface that faces n. */
float dayAt(vec3 p){
  if (p.y > ${f(CEILING - Y0 + 0.35)}) return 1.; float d = (1. - exp(-max(0., p.x - ${f(COVER[0] + 2)}) / ${f(REACH)})) * (1. - exp(-max(0., ${f(COVER[1])} - p.x) / ${f(REACH)}));
  ${WELLS.map((q, i) => `d *= 1. - ${f(SHARE[i][1])} * exp(-length(max(vec2(0.), max(vec2(${f(q[0])}, ${f(q[2])}) - p.xz, p.xz - vec2(${f(q[1])}, ${f(q[3])})))) / ${f(SHARE[i][0])});`).join(' ')}
  return mix(1. - d * .93, 1., smoothstep(${f(CEILING - Y0 - 0.1)}, ${f(CEILING - Y0 + 0.35)}, p.y)); }
float lampU(float u, float r){ return clamp(floor((u - r) / ${f(LAMPS.gap)} + .5), 0., ${f(Math.floor((LAMPS.to - LAMPS.from) / LAMPS.gap))}) * ${f(LAMPS.gap)} + r; }
float lampsAt(vec3 p, vec3 n){
  float e = 0.; for (int i = 0; i < 2; i++) { float r = ${f(LAMPS.from)} + float(i) * ${f(LAMPS.shift)}, v = i == 0 ? ${f(LAMPS.rows[0])} : ${f(LAMPS.rows[1])}, u0 = lampU(p.x, r);
    for (float k = -1.; k < 2.; k++) { float u = u0 + k * ${f(LAMPS.gap)}; if (u < ${f(LAMPS.from - 1)} || u > ${f(LAMPS.to)}) continue; vec3 d = vec3(u, ${f(CEILING - Y0)}, v) - p; float l = dot(d, d) + .15; e += max(0., dot(n, d) + .25 * sqrt(l)) * max(0., d.y + .1) / (l * l); } }
  return e; }
`;

/** One material for all of it; what a face is made of stands in the fourth part of its colour. */
function material(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }); m.defines = { ...m.defines, SNOW: 'snowHere' }; // src/snow.ts asks for it
  m.onBeforeCompile = s => {
    s.uniforms.grainMap = { value: grain() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vFrom;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vFrom = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LIT}\nfloat snowHere = 0.;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec3 P = vAt; float kind = floor(vColor.a * 255. + .5); vec3 flatN = normalize(cross(dFdx(P), dFdy(P))); if (dot(flatN, vFrom - P) < 0.) flatN = -flatN;
        vec3 base = vColor.rgb * vColor.rgb, glow = vec3(0.); float shine = .92, down = length(vFrom - P);
        vec2 q = abs(flatN.y) > .6 ? P.xz : abs(flatN.x) > .7 ? P.zy : P.xy; float px = max(length(fwidth(q)), .001);
        float cloud = texture2D(grainMap, q / 6.1).b, fine = texture2D(grainMap, q / 1.3).a, soft = texture2D(grainMap, q / 2.7 + .4).b;
        bool out_ = P.x < ${f(COVER[0])} || P.x > ${f(COVER[1])} || P.y > ${f(CEILING - Y0 + 0.5)}; snowHere = out_ && kind > 3.5 && flatN.y > .5 && kind != 6. ? 1. : 0.;
        if (kind < 1.5) { // boards: upright on the walls, across below the ceiling; joints, pores and runs
          float w = kind < .5 ? .86 : 1.18, t = kind < .5 ? q.x : P.x + P.z * .12, id = floor(t / w), j = abs(fract(t / w) - .5) * w;
          float tone = fract(sin(id * 91.7) * 437.5), run = kind < .5 ? texture2D(grainMap, vec2(q.x / .9 + tone, q.y / 9.)).b : texture2D(grainMap, vec2(P.x / .9 + tone, P.z / 9.)).b;
          float pores = smoothstep(.62, .86, texture2D(grainMap, (kind < .5 ? q : P.xz) * vec2(1.3, .55)).a) * smoothstep(.35, .75, soft) * smoothstep(.06, .01, px);
          base *= (.86 + .2 * cloud) * (.95 + .09 * tone) * (.93 + .12 * fine) * (1. - .16 * smoothstep(.5, .9, run)); base *= 1. - .42 * pores;
          base *= 1. - .5 * smoothstep(w * .5 - .011 - px, w * .5, j) * min(1., .018 / px); shine = .8;
        } else if (kind < 2.5) { base *= (.84 + .3 * cloud) * (.8 + .4 * fine); base *= 1. - .1 * smoothstep(.5, .9, soft); shine = .62; }
        else if (kind < 3.5) { base *= (.76 + .42 * cloud) * (.96 + .08 * fine) * (.9 + .2 * soft); vec2 g = abs(fract(P.xz / vec2(6., 99.)) - .5) * vec2(6., 99.); base *= 1. - .45 * smoothstep(2.99 - px, 3., g.x) * min(1., .014 / px); shine = .34 + .2 * soft; }
        else if (kind < 4.5) { base *= (.86 + .24 * cloud) * (.92 + .16 * fine); }
        else if (kind < 5.5) { glow = vec3(5.4, 4.9, 4.1); }
        else if (kind < 6.5) shine = .55;
        else if (kind < 7.5) { float row = floor(q.y / .42), x = q.x / .78 + mod(row, 2.) * .5 + sin(row * 7.) * .2; vec2 c = abs(vec2(fract(x) - .5, fract(q.y / .42) - .5)); float hue = fract(sin(floor(x) * 12.9 + row * 78.2) * 437.5);
          base *= (.72 + .45 * hue) * (.7 + .5 * cloud) * (.86 + .28 * fine); base *= 1. - .5 * max(smoothstep(.47 - px, .5, c.x), smoothstep(.45 - px * 2., .5, c.y)) * min(1., .03 / px); }
        else if (kind < 8.5) shine = .32;
        else if (kind < 9.5) { base *= .35 + 1.1 * smoothstep(.3, .75, texture2D(grainMap, q * 1.1).a) * (.6 + .8 * soft); }
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = shine;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;')
      // The few lamps that follow the bike hang above the ground: they would shine through the ceiling.
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 )', '( 0 > 1 )'))
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        float day = dayAt(P); reflectedLight.indirectDiffuse *= day; reflectedLight.indirectSpecular *= day;
        if (P.x > 14. && P.x < 128. && P.y < ${f(CEILING - Y0 + 0.02)}) {
          float roofed = smoothstep(${f(COVER[0] - 6)}, ${f(COVER[0] + 5)}, P.x) * smoothstep(${f(COVER[1] + 6)}, ${f(COVER[1] - 4)}, P.x); const vec3 warm = vec3(1., .88, .73);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * warm * (lampsAt(P, flatN) * 2.7 + roofed * (flatN.y < -.5 ? .4 : flatN.y > .5 ? .16 : .3));
          if (flatN.y > .5 && (kind == 2. || kind == 3.)) { // smooth concrete mirrors the lamps and the bright mouths, softly
            vec3 r = P - vFrom; float len = length(r); r /= len; float graze = pow(1. - abs(r.y), 4.), up = (${f(CEILING - Y0)} - P.y) / max(.02, abs(r.y)); vec3 h = P + vec3(r.x, abs(r.y), r.z) * up; float w = .3 + up * (kind == 3. ? .1 : .22), sum = 0.;
            for (int i = 0; i < 2; i++) { float o = ${f(LAMPS.from)} + float(i) * ${f(LAMPS.shift)}; vec2 d = h.xz - vec2(lampU(h.x, o), i == 0 ? ${f(LAMPS.rows[0])} : ${f(LAMPS.rows[1])}); d.x *= .55; sum += exp(-dot(d, d) / (w * w)) * .05 / (w * w); }
            float free = smoothstep(${f(COVER[1] - 2)}, ${f(COVER[1] + 5)}, h.x) + smoothstep(${f(COVER[0] + 4)}, ${f(COVER[0] - 3)}, h.x);
            reflectedLight.indirectSpecular += (.04 + .5 * graze) * (kind == 3. ? 1. : .35) * (warm * sum * 9. * roofed + irradiance * RECIPROCAL_PI * free * 1.1 * roofed * (.7 + .5 * cloud)); }
        }`);
  };
  return m;
}

/** Blue signs with the numbers of the platforms: [u, height of the middle, v, width, which part of the picture, turned to the walls]. */
function signs(): THREE.Mesh {
  const c = document.createElement('canvas'), k = 2; c.width = 256 * k; c.height = 64 * k; const g = c.getContext('2d')!; g.scale(k, k); g.fillStyle = '#17367f'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#fff'; g.font = '700 46px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['1', '2', '3'].forEach((t, i) => { g.fillText(t, 32 + i * 64, 35); g.strokeStyle = '#ffffffb0'; g.lineWidth = 2; g.strokeRect(5 + i * 64, 5, 54, 54); });
  const map = once(new THREE.CanvasTexture(c)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const pos: number[] = [], uv: number[] = [], h = 0.27, put = (u: number, y: number, v: number, from: number, n: number) => { for (const e of [-1, 1]) { const w = n * h, a = (x: number, z: number) => { pos.push(u + e * 0.04, y - Y0 + z * h, v - e * x * w); uv.push((from + (x + 1) / 2 * n) / 4, (z + 1) / 2); }; a(-1, -1); a(1, -1); a(1, 1); a(-1, -1); a(1, 1); a(-1, 1); } };
  const y = CEILING - 0.42; put(54.6, y, 1.6, 0, 3); put(68.6, y, 1.7, 1, 2); put(74.8, LANDING + 0.65, -0.8, 1, 2); put(84.9, LANDING + 0.65, -0.8, 1, 2); put(86.6, y, 1.9, 0, 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
}

/** Hands of the clock on the tower of the station, in the axes of the plan. */
function hands(): THREE.Mesh[] {
  const { u, y, v, r } = plan.clock, iron = new THREE.MeshStandardMaterial({ color: IRON, roughness: 0.7 });
  return ([[-0.14, r * 0.5, 0.11, 0.07], [-0.18, r * 0.8, 0.08, 0.1]] as const).map(([r0, r1, w, out], i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, r1 - r0, 0.03).translate(0, (r0 + r1) / 2, 0), iron); m.position.set(u - out, y - Y0, v); m.rotation.y = -Math.PI / 2; followTime(m, i as 0 | 1, -Math.PI / 2); return m;
  });
}

/** The whole link, or nothing in a world without it. */
export function hammer(world: World): THREE.Group {
  const all = new THREE.Group(); if (!world.bores.link) return all;
  all.matrix.set(ALONG[0], 0, -ALONG[1], ORIGIN[0], 0, 1, 0, Y0, ALONG[1], 0, ALONG[0], ORIGIN[1], 0, 0, 0, 1); all.matrixAutoUpdate = false;
  const look = material(), body = new THREE.Mesh(shell().build(), look), rest = new THREE.Mesh(things().build(), look), board = signs(); for (const m of [body, rest]) { m.castShadow = m.receiveShadow = true; }
  all.add(body, rest, board, ...hands()); for (const m of [body, rest, board]) { m.matrixAutoUpdate = false; m.geometry.computeBoundingSphere(); } all.updateMatrixWorld(true); return all;
}
