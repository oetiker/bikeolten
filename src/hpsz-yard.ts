/**
 * Pictures of the yard of the HPSZ: paving, red soft ground, court with its painted posts, water between concrete walls, bridges, yellow creature on the
 * fence, blue walls at the entrance, woven huts, ramp with rails, wide steps with their parapets. Places and heights are in src/hpsz-yard-plan.ts.
 * Three meshes in materials that other parts of the town have already: what is large, what is fine and goes from afar, still water.
 */
import * as THREE from 'three';
import { Frame, Mesher, Skin, flat, solidMaterial, type Paint, type V3 } from './facade';
import { BENCHES, BLUE, BRIDGES, BRIDGE_HALF, BRIDGE_Y, CANOPY, CANOPY_Y, COURT_AT, COURT_Y, CURVE, FENCE, FRAME, GATE, HUTS, LANDING, NET, PARAPETS, PLATFORM, POLE, POSTS, RAILS, RAMP, RAMP_LOW, RIM, SOFT, STAIR, STEP_FOOT, STRIP_AT, STRIP_Y, WALLS, WALL_TOP, WATER, WATER_AT, YARD, YARD_AT, YARD_WALL, rampAt, stairAt, stairY, type P2 } from './hpsz-yard-plan';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import { Builder, paint } from './town-buildings';
import type { World } from './world';

const { hypot, sin, cos, PI, max, min, floor, ceil } = Math, NEAR = 260;
const ASPHALT = paint(0x7b7b79, Skin.Stone), PALE = paint(0x9f9c94, Skin.Stone), KERB = paint(0xbab6ab, Skin.Stone), SAND = paint(0x847c70, Skin.Stone), RED = paint(0x80574f, Skin.Stone), PINK = paint(0xa8747a, Skin.Stone), ROSE = paint(0xb58a80, Skin.Stone), LINE = paint(0xd8cdc8, Skin.Stone);
const CONCRETE = paint(0x8f8f8b, Skin.Stone), DARK = paint(0x6a6862, Skin.Stone), ROUGH = paint(0xa19e95, Skin.Stone), TREAD = paint(0xa09b90, Skin.Stone), STEEL = paint(0x9aa3a8, Skin.Metal), WOOD = paint(0x9a8a70, Skin.Smooth), YELLOW = paint(0xcfa30c, Skin.Smooth), BLUEISH = paint(0x8fb2c4, Skin.Smooth), REED = paint(0x6e4a33, Skin.Smooth), REED2 = paint(0x58392a, Skin.Smooth);
const GREEN = paint(0x3d7a5e, Skin.Smooth), COLORS = { red: 0xb3263a, blue: 0x2c4fa3, green: 0x2f6e46, yellow: 0xe8c41c, orange: 0xe2571f, pink: 0xd0447a };

/** Front along a line: s from a to b, v above `y`, d to the right-hand side of the way. */
const line = (a: P2, b: P2, y: number): [Frame, number] => { const l = hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; return [new Frame([a[0], y, a[1]], [dx, dz], [-dz, dx]), l]; };
const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Yellow creature: height of back and belly along the fence, as [metres from its nose, metres above the foot of the wall], read from a photo. */
const BACK: P2[] = [[0.25, 1.52], [0.42, 1.75], [0.56, 1.64], [0.72, 1.75], [0.84, 1.95], [0.97, 2.2], [1.05, 1.9], [1.18, 1.83], [1.25, 1.92], [1.34, 1.76], [1.48, 1.78], [1.52, 1.56], [1.7, 1.35], [1.87, 1.53], [1.97, 1.27], [2.2, 1.22], [2.24, 1.5], [2.34, 1.25], [2.65, 1.48], [2.76, 1.7], [2.88, 1.53], [3.2, 1.85], [3.26, 2.02], [3.42, 1.87], [3.86, 2.05], [3.9, 2.29], [4.06, 2.08], [4.46, 2.08], [4.6, 2.32], [4.65, 2.04], [5.1, 1.76], [5.4, 1.93], [5.4, 1.4], [6.2, 1.23], [6.27, 1.53], [6.56, 1.21], [7.1, 1.35], [7.5, 1.54], [7.5, 1.85], [7.84, 1.65], [8.5, 1.74], [9.2, 1.71], [9.5, 1.95], [9.7, 1.53], [10.9, 1.26], [11.74, 1.17], [12.14, 1.53], [12.2, 1.22], [13.3, 1.22], [14.6, 1.47], [14.9, 1.76], [15.1, 1.58], [16, 1.6], [17.8, 1.47], [18.3, 1.42], [18.35, 1.63], [18.55, 1.58], [18.65, 1.35], [20, 1.05], [21.4, 1.0], [23, 1.45], [24.4, 1.62], [25.6, 1.72], [26.6, 1.95], [27.2, 2.3], [27.9, 2.55]];
const BELLY: P2[] = [[0.2, 1.3], [0.45, 1.36], [0.7, 1.24], [0.9, 1.18], [1.36, 0.88], [1.9, 0.7], [2.55, 0.72], [3.27, 1], [3.8, 1.27], [4.2, 1.32], [4.7, 1.2], [5.27, 0.8], [6, 0.56], [6.7, 0.58], [7.5, 0.85], [8.45, 0.9], [9.4, 0.85], [10.2, 0.65], [11, 0.55], [11.8, 0.48], [12.5, 0.47], [13.3, 0.57], [14.2, 0.77], [15.3, 0.9], [16.5, 0.9], [17.4, 0.82], [18.5, 0.6], [20, 0.5], [21.4, 0.48], [23, 0.8], [24.4, 1.0], [25.6, 1.15], [26.6, 1.45], [27.3, 1.9]];

function build(world: World) {
  // What lies flat casts no shadow (`calm`): in low sun a large floor would draw stripes of shadow on itself. Walls do it with a core a little inside.
  const b = new Builder(world), calm = new Mesher(), { main, fine } = b, topped = (f: Frame, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, p: Paint) => { main.box(f, s0, s1, y0, y1, d0, d1, p, 't'); calm.quad(f, [s0, y1, d1], [s1, y1, d1], [s1, y1, d0], [s0, y1, d0], p); };
  const seg = (a: P2, c: P2, wide: number, y0: number, y1: number, p: Paint) => { const [f, l] = line(a, c, 0); const e = min(0.08, wide / 3); calm.box(f, 0, l, y0, y1, -wide / 2, wide / 2, p); main.box(f, e, l - e, y0, y1 - 0.05, e - wide / 2, wide / 2 - e, p, 'b'); };
  /** Wall with an outline in the front `f`, its upper edges calm. */
  const block = (f: Frame, at: P2[], d0: number, d1: number, p: Paint) => { b.plate(f, at, d1, p); b.plate(f, at, d0, p); at.forEach((a, i) => { const c = at[(i + 1) % at.length]; (Math.abs(a[0] - c[0]) < 0.01 || a[1] + c[1] < 2 * 401 ? main : calm).quad(f, [a[0], a[1], d1], [a[0], a[1], d0], [c[0], c[1], d0], [c[0], c[1], d1], p); }); };
  const lay = (ring: P2[], y: number | ((x: number, z: number) => number), p: Paint, m = calm) => { const v = ring.map(q => new THREE.Vector2(...q)), up = THREE.ShapeUtils.area(v) > 0; for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { const q = t.map((i): V3 => [ring[i][0], typeof y === 'number' ? y : y(...ring[i]), ring[i][1]]); if (flat(q)[1] < 0) q.reverse(); m.face(q, flat(q), p); } void up; };
  const bar = (a: V3, c: V3, r: number, p: Paint, m = fine, n = 5) => { const d: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = hypot(...d) || 1, u = d.map(v => v / l) as V3, e: V3 = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s: V3 = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]], k = hypot(...s), t: V3 = [s[0] / k, s[1] / k, s[2] / k], w: V3 = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]];
    const at = (q: V3, i: number): [V3, V3] => { const g = i / n * 2 * PI, o = [0, 1, 2].map(j => t[j] * cos(g) + w[j] * sin(g)) as V3; return [[q[0] + o[0] * r, q[1] + o[1] * r, q[2] + o[2] * r], o]; };
    for (let i = 0; i < n; i++) { const [a0, n0] = at(a, i), [a1, n1] = at(a, i + 1), [c1] = at(c, i + 1), [c0] = at(c, i); m.face([a0, a1, c1, c0], [n0, n1, n1, n0], p); } };
  const rail = (at: V3[], levels: number[], r: number, step: number) => { for (let i = 1; i < at.length; i++) { const [a, c] = [at[i - 1], at[i]], l = hypot(c[0] - a[0], c[2] - a[2]), n = max(1, Math.round(l / step)); for (const h of levels) bar([a[0], a[1] + h, a[2]], [c[0], c[1] + h, c[2]], r, STEEL); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const q = [0, 1, 2].map(j => a[j] + (c[j] - a[j]) * k / n) as V3; bar(q, [q[0], q[1] + levels[0], q[2]], r, STEEL); } } };

  // Ground: asphalt, the way down, court with its lines, sunken strip.
  lay(YARD_AT, YARD, ASPHALT); lay(GATE, (_, z) => YARD - 0.02 + (COURT_Y - YARD) * max(0, min(1, (z - 255) / 3)), PALE); lay(COURT_AT, COURT_Y, ROSE);
  const c0: P2 = [350.9, 257.05], cu: P2 = [0.9895, 0.1442], cv: P2 = [-0.139, 0.9903], on = (u: number, v: number): P2 => [c0[0] + u * cu[0] + v * cv[0], c0[1] + u * cu[1] + v * cv[1]], sheet = (u0: number, u1: number, v0: number, v1: number, y: number, p: Paint, m = calm) => lay([on(u0, v0), on(u1, v0), on(u1, v1), on(u0, v1)], y, p, m);
  sheet(0, 16.2, 0, 9.9, COURT_Y + 0.012, PINK); for (const [u0, u1, v0, v1] of [[0.5, 15.7, 0.4, 0.48], [0.5, 15.7, 9.4, 9.48], [0.5, 0.58, 0.48, 9.4], [15.62, 15.7, 0.48, 9.4], [8.06, 8.14, 0.48, 9.4]]) sheet(u0, u1, v0, v1, COURT_Y + 0.024, LINE, fine);
  lay(STRIP_AT, STRIP_Y, DARK);

  // Soft ground: red in the north, then waves of red in grey; u across, v from north to south.
  const soft = (u: number, v: number): P2 => mix(mix(SOFT[0], SOFT[1], u), mix(SOFT[3], SOFT[2], u), v / 23.1), N = 20, edges = (u: number) => [0, 12.2 + 1.5 * sin(u * 4.2 + 0.6), 14.3 + 1.7 * sin(u * 3.4 + 0.3), 14.8 + 1.7 * sin(u * 3.4 + 0.4), 17 + 1.1 * sin(u * 5 + 1.2), 17.2 + 1.1 * sin(u * 5 + 1.2) + 2.9 * sin(min(1, max(0, u * 1.25)) * PI), 23.1];
  for (let i = 0; i < N; i++) { const a = edges(i / N), c = edges((i + 1) / N); for (let k = 0; k < 6; k++) lay([soft(i / N, a[k]), soft((i + 1) / N, c[k]), soft((i + 1) / N, c[k + 1]), soft(i / N, a[k + 1])], YARD + 0.018, k % 2 ? SAND : RED); }
  seg(SOFT[0], SOFT[3], 0.34, YARD - 0.1, YARD + 0.05, KERB); seg(SOFT[0], SOFT[1], 0.3, YARD - 0.1, YARD + 0.045, KERB); seg(SOFT[3], SOFT[2], 0.34, YARD - 0.1, YARD + 0.05, KERB);

  // Walls, and on the one along the yard panels with plain shapes of our own.
  for (const [a, c, t, y0, y1] of WALLS) seg(a, c, t, y0, y1, CONCRETE);
  const panel = (a: P2, c: P2, s: number, color: number, other: number, k: number, face: number) => { const [f] = line(a, c, YARD), d = face * 0.135, p = paint(color, Skin.Smooth), q = paint(other, Skin.Smooth); main.box(f, s - 0.5, s + 0.5, 0.05, 0.9, min(d, d + face * 0.02), max(d, d + face * 0.02), p); const e = d + face * 0.026, sh = (pts: P2[]) => b.plate(f, pts.map(([x, y]): P2 => [s + x, 0.47 + y]), e, q, fine);
    if (k % 3 === 0) { sh([[-0.05, 0.33], [0.3, -0.3], [-0.32, -0.12]]); sh([[0.15, 0.1], [0.36, 0.3], [0.2, 0.34]]); } else if (k % 3 === 1) sh(Array.from({ length: 14 }, (_, i): P2 => [(i % 2 ? 0.15 : 0.33) * cos(i / 7 * PI), (i % 2 ? 0.15 : 0.33) * sin(i / 7 * PI)])); else sh([[-0.34, -0.2], [-0.1, 0.05], [0.1, -0.15], [0.34, 0.25], [0.2, 0.3], [0.08, 0.08], [-0.12, 0.28], [-0.34, 0]]); };
  const C = COLORS; ([[14.2, C.red, C.yellow], [15.5, C.blue, C.red], [16.8, C.green, C.blue], [18.1, C.yellow, C.blue], [21.5, C.orange, C.blue], [22.8, C.yellow, C.blue], [24.1, C.green, C.orange], [25.4, C.blue, C.pink], [26.7, C.pink, C.yellow]] as const).forEach(([s, p, q], i) => panel(...YARD_WALL, s, p, q, i, -1)); panel([361.75, 250.52], [368.4, 251.41], 3.3, C.orange, C.blue, 2, -1);

  // Bridges: boards, pale threshold, railings with close bars.
  for (const [a, c] of BRIDGES) {
    const [f, l] = line(a, c, BRIDGE_Y); main.box(f, 0.1, l, -0.2, -0.03, -BRIDGE_HALF + 0.05, BRIDGE_HALF - 0.05, DARK); main.box(f, -0.25, 0.08, -0.1, 0.005, -BRIDGE_HALF, BRIDGE_HALF, KERB);
    for (let s = 0.1, i = 0; s < l; s += 0.15, i++) main.box(f, s, min(l, s + 0.135), -0.04, 0, -BRIDGE_HALF, BRIDGE_HALF, i % 3 ? WOOD : paint(0x8c7d65, Skin.Smooth));
    for (const d of [-BRIDGE_HALF, BRIDGE_HALF]) { rail([f.at(0, 0, d), f.at(l, 0, d)], [1.05, 0.1], 0.022, 1.3); for (let s = 0.12; s < l; s += 0.12) bar(f.at(s, 0.1, d), f.at(s, 1.0, d), 0.007, STEEL, fine, 3); }
  }

  // Ramp in runs to and fro, each a hand lower than the one before; rails between them.
  { const u = [RAMP.long, ...RAILS.map(r => r[0]), 0], runs = u.length - 1, drop = (YARD - RAMP_LOW) / runs, at = (a: number, v: number, y: number): V3 => { const [x, z] = rampAt(a, v); return [x, y, z]; };
    for (let i = 0; i < runs; i++) { const y = (a: number) => RAMP_LOW + (YARD - RAMP_LOW) * max(0, min(1, (a - 1) / (RAMP.long - 1.2))), q: V3[] = [at(u[i + 1], 0, y(u[i + 1])), at(u[i], 0, y(u[i])), at(u[i], RAMP.deep, y(u[i])), at(u[i + 1], RAMP.deep, y(u[i + 1]))]; if (flat(q)[1] < 0) q.reverse(); calm.face(q, [0, 1, 0], PALE);
      if (i < RAILS.length) { const [a, north] = RAILS[i], h = y(a); void drop; rail([at(a, north ? 0.15 : 1.5, h), at(a, north ? RAMP.deep - 1.5 : RAMP.deep - 0.2, h)], [0.9, 0.6, 0.3], 0.021, 2); seg(rampAt(a, north ? 0 : 1.4), rampAt(a, north ? RAMP.deep - 1.4 : RAMP.deep), 0.1, h - 0.3, h + 0.06, CONCRETE); } } }

  // Light roof of corrugated metal beside the platform; it hangs on the parapet, so that nothing stands in the way.
  { const [a, c, e, g] = CANOPY, n = 15, up = (q: P2, h: number): V3 => [q[0], CANOPY_Y + h, q[1]], TIN = paint(0xa9a8a2, Skin.Smooth), FOLD = paint(0x85847f, Skin.Smooth);
    for (let i = 0; i < n; i++) { const q = [mix(a, g, i / n), mix(c, e, i / n), mix(c, e, (i + 0.55) / n), mix(a, g, (i + 0.55) / n), mix(c, e, (i + 1) / n), mix(a, g, (i + 1) / n)]; for (const [ring, p, h0, h1] of [[[q[0], q[1], q[2], q[3]], TIN, 0, 0], [[q[3], q[2], q[4], q[5]], FOLD, 0, -0.05]] as [P2[], Paint, number, number][]) { const f = ring.map((r, k) => up(r, k > 1 ? h1 : h0)); if (flat(f)[1] < 0) f.reverse(); main.face(f, flat(f), p); main.face([...f].reverse().map(([x, y, z]): V3 => [x, y - 0.03, z]), [0, -1, 0], p); } }
    seg(a, g, 0.08, CANOPY_Y - 0.14, CANOPY_Y - 0.03, STEEL); seg(mix(a, c, 0.97), mix(g, e, 0.97), 0.08, CANOPY_Y - 0.14, CANOPY_Y - 0.03, STEEL); }

  // Wide steps between their side walls.
  const [side] = line(stairAt(0, 0), stairAt(1, 0), 0), n1 = 14, n2 = 6; // d points west
  for (const [n, s0, s1, y0, y1] of [[n1, 0, STAIR.first, STEP_FOOT, LANDING], [n2, STAIR.land, STAIR.end, LANDING, PLATFORM]]) for (let i = 0; i < n; i++) { const a = s0 + (s1 - s0) * i / n, y = y0 + (y1 - y0) * (i + 1) / n; topped(side, a, s1 + 0.05, y - (y1 - y0) / n - 0.02, y, -STAIR.wide, 0, TREAD); fine.box(side, a - 0.006, a + 0.02, y - 0.05, y + 0.003, -STAIR.wide, 0, PALE); }
  topped(side, STAIR.first, STAIR.land, LANDING - 0.3, LANDING, -STAIR.wide, 0, TREAD); topped(side, STAIR.end, 13.1, PLATFORM - 0.3, PLATFORM + 0.02, -STAIR.wide, 0, TREAD);
  const profile: P2[] = [[-0.2, 399.5], [13.1, 399.5], [13.1, RIM], [9.3, RIM], [7.1, 403.98], [4.6, 403.85], [-0.2, 401.15]];
  block(side, profile, 0, 0.69, ROUGH); block(side, profile, -STAIR.wide - 0.69, -STAIR.wide, ROUGH);
  for (const d of [-0.12, -STAIR.wide + 0.12]) { const p = [0, STAIR.first, STAIR.land, STAIR.end, 11].map(s => side.at(s, stairY(s) + 0.85, d)); for (let i = 1; i < p.length; i++) bar(p[i - 1], p[i], 0.03, STEEL); }
  CURVE.forEach((p, i) => i && seg(CURVE[i - 1], p, 0.68, 403.6, RIM, ROUGH)); for (const [a, c, t, y0, y1] of PARAPETS) seg(a, c, t, y0, y1, ROUGH);

  // Entrance, fence with the creature, its eye and teeth.
  for (const [a, c, t, y0, y1] of BLUE) seg(a, c, t, y0, y1, BLUEISH);
  const [creature, long] = line(...FENCE, 399.62); b.prism(creature, [...BACK, ...[...BELLY].reverse()], -0.03, 0.03, YELLOW);
  for (const d of [-0.034, 0.034]) { b.plate(creature, [[0.82, 1.62], [0.9, 1.62], [0.9, 1.7], [0.82, 1.7]], d, paint(0xf4f2e8, Skin.Smooth), fine); b.plate(creature, [[0.22, 1.42], [0.44, 1.46], [0.44, 1.56], [0.24, 1.53]], d, paint(0xf4f2e8, Skin.Smooth), fine); }
  for (let s = 0.1; s < long; s += 1.18) { const i = BACK.findIndex(p => p[0] > s), h = i < 0 ? 1.4 : (BACK[i][1] * 0.5 + 0.55); bar(creature.at(s, 0.5, -0.06), creature.at(s, h, -0.06), 0.03, STEEL, main, 4); }

  // Under the trees: woven huts on short legs, frame of the swings; beside them benches and posts.
  for (const [x, z, r, h] of HUTS) {
    const rings = Array.from({ length: 11 }, (_, i): P2 => { const t = i / 10; return [r * (1 - 0.18 * t) * Math.sqrt(max(0.004, 1 - t ** 3.2)), YARD + 0.28 + (h - 0.28) * t]; });
    for (let i = 1; i < rings.length; i++) b.lathe(x, z, [[rings[i - 1][0] + 0.02, rings[i - 1][1]], [rings[i][0] + 0.035, rings[i][1] - 0.02], [rings[i][0], rings[i][1]]], 14, i % 2 ? REED : REED2);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI; bar([x + cos(a) * (r + 0.05), YARD, z + sin(a) * (r + 0.05)], [x + cos(a) * r, YARD + 0.4, z + sin(a) * r], 0.025, REED2); }
    const t = 0.9, f = new Frame([x + sin(t) * (r - 0.02), YARD, z - cos(t) * (r - 0.02)], [cos(t), sin(t)], [sin(t), -cos(t)]); b.plate(f, [[-0.26, 0.3], [0.26, 0.3], [0.26, 0.75], [0.14, 0.95], [-0.14, 0.95], [-0.26, 0.75]], 0.07, paint(0x1d1713, Skin.Smooth));
  }
  { const [a, c] = FRAME, [f, l] = line(a, c, YARD); for (const s of [0, l]) main.box(f, s - 0.17, s + 0.17, -0.1, 2.75, -0.35, 0.35, CONCRETE); main.box(f, -0.35, l + 1.1, 2.75, 3.15, -0.2, 0.2, CONCRETE); for (const s of [1.3, 1.85, 3, 3.55, 4.7, 5.25]) bar(f.at(s, 0.5, 0), f.at(s, 2.75, 0), 0.016, GREEN); for (const s of [1.57, 3.27, 4.97]) fine.box(f, s - 0.28, s + 0.28, 0.45, 0.5, -0.1, 0.1, DARK); }
  for (const [x, z] of BENCHES) { const [f] = line([x, z - 1], [x - 0.28, z + 1], YARD); main.box(f, 0, 2, 0.34, 0.46, -0.22, 0.22, KERB); for (const s of [0.3, 1.5]) main.box(f, s, s + 0.2, 0, 0.34, -0.15, 0.15, CONCRETE); }
  for (const [x, z] of POLE) bar([x, YARD, z], [x, YARD + 3.6, z], 0.06, paint(0x4c5154, Skin.Metal), main, 7);

  // Painted posts in rings of two or three colours, and the net round the court.
  const tint = [0x1e1e22, 0xf0eee6, 0xe2b21c, 0xb52a30, 0x2b4f9c, 0xe07a24, 0x3f7c46, 0x77b7cf], rest = (i: number) => { const v = sin(i * 47.3 + 1.7) * 9731.3; return v - floor(v); };
  POSTS.forEach(([x, z, h], i) => { const k = [0, 1, 2].map(j => tint[floor(rest(i * 3 + j) * 8)]); if (k[0] === k[1]) k[1] = tint[(tint.indexOf(k[1]) + 1) % 8]; const n = ceil(h / (0.11 + rest(i + 500) * 0.12)); for (let j = 0; j < n; j++) bar([x, COURT_Y + h * j / n, z], [x, COURT_Y + h * (j + 1) / n, z], 0.05, paint(k[j % (i % 3 ? 2 : 3)], Skin.Smooth), fine, 6); });
  NET.forEach(([a, c], i) => { const foot = i ? 400.6 : 399.32, [f, l] = line(a, c, foot), high = i ? 1.6 : 2.9, n = Math.round(l / 2.6); for (let k = 0; k <= n; k++) bar(f.at(l * k / n, 0, 0), f.at(l * k / n, high, 0), 0.03, STEEL, main, 5); for (const h of [0.05, high * 0.5, high]) bar(f.at(0, h, 0), f.at(l, h, 0), h === high ? 0.022 : 0.01, STEEL); });
  void WALL_TOP; return { b, calm };
}

/** Still, dark water: the program of other smooth things in town, only the numbers differ. */
const pool = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, side: THREE.DoubleSide }));
function water(): THREE.BufferGeometry {
  const v = WATER_AT.map(p => new THREE.Vector2(...p)), pos: number[] = []; for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { const q = t.map((i): V3 => [WATER_AT[i][0], WATER, WATER_AT[i][1]]); if (flat(q)[1] < 0) q.reverse(); pos.push(...q.flat()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(pos.map((_, i) => [0.035, 0.04, 0.026][i % 3]), 3)); return g;
}

/** Comes and goes with the tile in which the yard lies. */
export class SchoolYard implements Layer {
  readonly group = new THREE.Group(); private own = new Map<Tile, THREE.Object3D[]>(); private solid?: THREE.Material;
  constructor(private world: World) { this.group.name = 'hpsz-yard'; }
  *attach(tile: Tile): Generator<void> {
    if (tile.x0 > 370 || tile.x0 + TILE <= 370 || tile.z0 > 235 || tile.z0 + TILE <= 235) return;
    const { b, calm } = build(this.world); yield; const main = b.main.build(), fine = b.fine.build(), floor = calm.build(); for (const g of [main, fine, floor]) g.deleteAttribute('cell'); yield;
    this.solid ??= solidMaterial(); const large = new THREE.Mesh(main, this.solid), flats = new THREE.Mesh(floor, this.solid), small = new THREE.Mesh(fine, this.solid), still = new THREE.Mesh(water(), pool), near = new THREE.Group(), lod = new THREE.LOD();
    large.castShadow = large.receiveShadow = flats.receiveShadow = small.receiveShadow = still.receiveShadow = true; main.computeBoundingSphere(); const { center, radius } = main.boundingSphere!;
    near.position.copy(center).negate(); near.add(small); lod.position.copy(center); lod.addLevel(near, 0); lod.addLevel(new THREE.Object3D(), NEAR + radius);
    const list = [large, flats, still, lod]; this.own.set(tile, list); this.group.add(...list); show(large); show(flats); show(still); yield;
  }
  detach(tile: Tile) { for (const o of this.own.get(tile) ?? []) { this.group.remove(o); o.traverse(m => { if (m instanceof THREE.Mesh) m.geometry.dispose(); }); } this.own.delete(tile); }
}
