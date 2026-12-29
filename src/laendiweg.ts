/**
 * The promenade below the Bahnhofquai: concrete wall with its joints, slab edge over the water, railings, beds, trees, lamps, the underpass below the
 * terrace and the lower square with its fountain. The plan (src/laendiweg-plan.json) comes from the survey, joints and lamps from one photo (about 1 m).
 * The ground itself is made by tools/quay.py; in a world without it nothing is drawn.
 */
import * as THREE from 'three';
import { LEAVES, POT, seasonal, seasonalDepth } from './greenery';
import plan from './laendiweg-plan.json';
import { device } from './device';
import { Strips, random } from './kit';
import { BED, BENCH, DOOR, INNER, NORTH, SLAB, SOUTH, innerX, slabX } from './laendiweg-slab';
import { less } from './snow';
import { PLANTED, YARD, spot } from './woodbridge';
import type { World } from './world';

type P = number[];
const { low: LOW, square: SQUARE, water: WATER } = plan, color = (hex: number) => new THREE.Color(hex);
const PALE = color(0xb9b5aa), BAND = color(0xc4c0b5), OLD = color(0x8b877d), DARK = color(0x23231f), PAVE = color(0xaaa59a), SEAT = color(0xbdb9ad), IRON = color(0x4a4f50), JOINT = color(0x8d897f), SOIL = color(0x4c4130);
const long = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** Points of a line at most `step` apart. */
const fine = (l: P[], step: number) => l.slice(1).flatMap((b, i) => { const a = l[i], n = Math.max(1, Math.ceil(long(a, b) / step)); return Array.from({ length: n }, (_, k) => mix(a, b, k / n)); }).concat([l[l.length - 1]]);
/** Moved to the left of the direction of a segment (seen from above, z to the south). */
const aside = (a: P, b: P, p: P, d: number): P => { const l = long(a, b) || 1; return [p[0] + (b[1] - a[1]) / l * d, p[1] - (b[0] - a[0]) / l * d]; };
/** Lamps of the promenade for the few lights that follow the bike: x, height of the foot of a street lamp with the same light, z. */
export const lights = (world: World): number[][] => made(world) ? plan.lamps.map(([x, z, , h = 4]) => [x, (z < -95 ? SQUARE : LOW) - 5.9 + h, z]) : [];
const made = (world: World) => world.data.tunnels?.some(t => t.n === 'Ländiweg') ?? false;

export class Laendiweg {
  readonly group = new THREE.Group();
  /** What lies below the slab and gets no snow. */
  private readonly dry = new Strips();
  private readonly s = new Strips(); private readonly lit = new Strips(); private readonly rnd = random(77);
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly col: number[] = [];

  constructor(private world: World, private lampGlow: THREE.MeshStandardMaterial) {
    this.group.name = 'laendiweg'; if (!made(world)) return;
    this.walls(); this.shore(); this.paving(); this.beds(); this.stairs(); this.underpass(); this.things(); this.plants(); this.slab(); this.way(); this.place();
    const add = (m: THREE.Mesh, shadow = true) => { m.castShadow = shadow; m.receiveShadow = shadow; m.matrixAutoUpdate = false; this.group.add(m); };
    add(new THREE.Mesh(this.s.build(), this.concrete(0.6))); add(new THREE.Mesh(this.dry.build(), this.concrete(0)));
    // By day the lining of the underpass looks dark from outside, at night it is the brightest thing.
    const lining = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), lit = new THREE.Mesh(this.lit.build(), lining); add(lit, false);
    const { n, s } = plan.tube, day = (d: number) => 0.05 + 0.6 * (1 - THREE.MathUtils.smoothstep(d, 14, 34));
    lit.onBeforeRender = (_, __, camera) => lining.color.setScalar(Math.max(Math.min(1, this.lampGlow.emissiveIntensity / 2), day(Math.hypot(camera.position.x - (n[0] + s[0]) / 2, camera.position.z - (n[1] + s[1]) / 2))));
    const g = new THREE.BufferGeometry();
    ([['position', this.pos], ['normal', this.nor], ['color', this.col]] as const).forEach(([k, a]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)));
    const leaves = new THREE.Mesh(g, seasonal(this.warm(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), false))); leaves.customDepthMaterial = seasonalDepth(); add(leaves);
  }

  /** Height of the street behind a point of the wall. */
  private street(a: P, b: P, p: P, inland: number) { const [x, z] = aside(a, b, p, inland); return this.world.terrain(x, z); }
  private upright(a: P, b: P, y0: number, ya: number, yb: number, c: THREE.Color, y1 = y0) { this.s.quad([a[0], y0, a[1]], [b[0], y1, b[1]], [b[0], yb, b[1]], [a[0], ya, a[1]], c); }

  /** One line of wall with coping and railing; the street lies `side` 1 left or -1 right of its direction. `line`: heights of the joint below the upper band. */
  private wall(points: P[], side: number, foot: number, c: THREE.Color, joint?: (s: number) => number) {
    let s = 0;
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]], n = Math.max(1, Math.round(long(a, b) / 2));
      for (let k = 0; k < n; k++) {
        const p = mix(a, b, k / n), q = mix(a, b, (k + 1) / n), yp = this.street(a, b, p, side * 0.7) + 0.12, yq = this.street(a, b, q, side * 0.7) + 0.12, o = (v: P, d: number) => aside(a, b, v, side * d);
        this.upright(p, q, foot, yp, yq, c);
        if (joint) { // the upper band stands a little in front, its lower edge throws the line of shadow
          const y = joint(s + long(a, b) / n / 2), u = o(p, -0.07), v = o(q, -0.07); this.upright(u, v, y, yp, yq, BAND); this.s.quad([p[0], y, p[1]], [q[0], y, q[1]], [v[0], y, v[1]], [u[0], y, u[1]], DARK); this.upright(o(p, -0.012), o(q, -0.012), y - 0.07, y, y, DARK);
        }
        const f = joint ? -0.07 : -0.03, [u, v, w, x] = [o(p, f), o(q, f), o(q, 0.34), o(p, 0.34)];
        this.s.quad([u[0], yp, u[1]], [v[0], yq, v[1]], [w[0], yq, w[1]], [x[0], yp, x[1]], BAND); this.upright(x, w, yp - 0.3, yp, yq, BAND, yq - 0.3);
        this.rail(o(p, 0.12), o(q, 0.12), yp, yq);
        s += long(a, b) / n;
      }
    }
  }
  /** Plain railing: a post and three bars. */
  private rail(a: P, b: P, ya: number, yb: number) {
    const l = long(a, b) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; this.s.box(a[0], ya - 0.05, ya + 1, a[1], dx, dz, 0.025, 0.025, IRON);
    for (const [h, t] of [[0.98, 0.05], [0.62, 0.025], [0.28, 0.025]]) { this.upright(a, b, ya + h, ya + h + t, yb + h + t, IRON, yb + h); const [u, v] = [aside(a, b, a, 0.04), aside(a, b, b, 0.04)]; this.s.quad([a[0], ya + h + t, a[1]], [b[0], yb + h + t, b[1]], [v[0], yb + h + t, v[1]], [u[0], ya + h + t, u[1]], IRON); }
  }

  private walls() {
    const w = plan.wall, t = plan.terrace, q = plan.squareWall, { n, s, half, high } = plan.tube, step = (v: number) => v < 48.7 ? 394.95 : v < 95 ? 394.35 : 393.65;
    this.wall(w.slice(0, plan.newWall), 1, LOW - 0.3, PALE, step); this.wall([...w.slice(plan.newWall - 1, 3), [...SLAB[0]]], 1, LOW - 0.3, OLD);
    this.joints(w[0], w[1], step);
    const dl = long(n, s), d = [(s[0] - n[0]) / dl, (s[1] - n[1]) / dl], at = (e: P, k: number): P => [e[0] - d[1] * k * half, e[1] + d[0] * k * half], cross = (a: P, b: P, p: P): P => { const ex = b[0] - a[0], ez = b[1] - a[1], f = ((p[0] - a[0]) * -ez + (p[1] - a[1]) * ex) / (d[0] * -ez + d[1] * ex); return [p[0] - d[0] * f, p[1] - d[1] * f]; };
    // The two faces of the terrace with the mouths of the underpass: beside them, above them, and the little room between face and tube.
    const face = (a: P, b: P, end: P, floor: number, side: number) => {
      const [u, v] = [cross(a, b, at(end, 1)), cross(a, b, at(end, -1))].sort((x, y) => long(a, x) - long(a, y)), [e, f] = [at(end, 1), at(end, -1)].sort((x, y) => long(u, x) - long(u, y)), top = floor + high;
      if (long(a, u) > 0.1) this.wall([a, u], side, floor - 0.3, PALE); if (long(a, v) < long(a, b)) this.wall([v, b], side, floor - 0.3, PALE); this.wall([u, v], side, top, PALE);
      const y = this.street(a, b, mix(u, v, 0.5), side * 2) + 0.005;
      this.upright(u, e, floor - 0.1, top, top, PALE); this.upright(v, f, floor - 0.1, top, top, PALE); for (const [h, c] of [[top, PALE], [y, PAVE]] as const) this.s.quad([u[0], h, u[1]], [v[0], h, v[1]], [f[0], h, f[1]], [e[0], h, e[1]], c);
    };
    const [st] = plan.stairs, back = [mix(t[1], t[2], 0.02), mix(t[1], t[2], 0.59)];
    this.wall([t[2], t[3]], 1, WATER - 0.3, PALE); this.wall([t[3], t[4]], 1, WATER - 0.3, PALE); face(t[4], t[5], s, LOW, 1);
    face(t[1], q[q.length - 1], n, SQUARE, -1); this.upright(back[0], back[1], SQUARE - 0.3, st.top, st.top, PALE); this.wall([back[1], t[2]], 1, SQUARE - 0.3, PALE);
    // Square: wall towards the station, and the end below the bridge head beside the stairs.
    this.wall(q.slice(1), 1, SQUARE - 0.3, PALE); const up = plan.stairs[1].ring; this.wall([up[up.length - 1], q[1]], 1, SQUARE - 0.3, PALE); this.upright(q[0], up[up.length - 1], SQUARE - 0.3, 396.4, 396.4, PALE);
    this.wall([[139.6, -163.5], q[0]], 1, WATER, OLD);
    // Closed openings, lit from inside: north below the bridge head and east to the station.
    const door = (a: P, b: P, f: number, g: number) => { const [u, v] = [aside(a, b, mix(a, b, f), -0.05), aside(a, b, mix(a, b, g), -0.05)], h = SQUARE; this.lit.quad([u[0], h, u[1]], [v[0], h, v[1]], [v[0], h + 2.5, v[1]], [u[0], h + 2.5, u[1]], color(0xd9d6c8)); this.lit.quad([u[0], h + 2.35, u[1]], [v[0], h + 2.35, v[1]], [v[0], h + 2.5, v[1]], [u[0], h + 2.5, u[1]], color(0xffffff)); for (const e of [u, v]) this.s.box(e[0], h, h + 2.6, e[1], 1, 0, 0.07, 0.07, OLD); };
    door(up[up.length - 1], q[1], 0.1, 0.92); door(q[2], q[3], 0.15, 0.25);
  }

  /** Large ashlar along a line (the street lies left of its direction), from `foot` to `top`, leaning back a little; `hole` is left free up to its height. */
  private ashlar(line: P[], foot: number, top: (p: P) => number, tones: THREE.Color[], lean = 0.035, hole?: { from: P; to: P; top: number }, size = 0.85) {
    const { dry: d, rnd } = this, at: number[] = [0], large = device.kind === 'full' ? 1 : 1.6; line.slice(1).forEach((p, i) => at.push(at[i] + long(line[i], p)));
    const end = at[at.length - 1], place = (s: number, y: number, out: number): P => { let i = 0; while (i < line.length - 2 && s > at[i + 1]) i++; const [x, z] = aside(line[i], line[i + 1], mix(line[i], line[i + 1], (s - at[i]) / (at[i + 1] - at[i])), lean * (y - foot) - out); return [x, y, z]; };
    const high = (s: number) => { let i = 0; while (i < line.length - 2 && s > at[i + 1]) i++; return top(mix(line[i], line[i + 1], (s - at[i]) / (at[i + 1] - at[i]))); }, index = (p: P) => at[line.findIndex(q => q[0] === p[0] && q[1] === p[1])];
    const free = hole ? [index(hole.from), index(hole.to)] : [-9, -9], turn = line.map((p, i) => i && i < line.length - 1 ? Math.abs(Math.sin(Math.atan2(p[1] - line[i - 1][1], p[0] - line[i - 1][0]) - Math.atan2(line[i + 1][1] - p[1], line[i + 1][0] - p[0]))) : 0);
    const stops = [...at.filter((_, i) => turn[i] > 0.3), end].sort((a, b) => a - b), joint = tones[0].clone().multiplyScalar(0.55);
    for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [at[i] + 1e-5, at[i + 1] - 1e-5], y = hole && a > free[0] - 0.01 && b < free[1] + 0.01 ? hole.top : foot; d.quad(place(a, y, 0), place(b, y, 0), place(b, high(b), 0), place(a, high(a), 0), joint); }
    line.forEach((p, i) => { if (turn[i] < 0.25) return; const [x, z] = aside(line[i], line[i + 1], p, 0.36); d.box(x, foot, top(p) - 0.02, z, 1, 0, 0.15, 0.15, joint); }); // behind an edge, where two pieces that lean apart leave a crack
    for (let y = foot; y < 399;) {
      const h = y + 0.38 + rnd() * 0.1; let s = 0, any = false;
      while (s < end - 0.02) {
        const stop = stops.find(e => e > s + 0.02)!, blocked = hole && (y + h) / 2 < hole.top; let e = s + size * (0.55 + rnd() * 0.75) * large; if (stop - e < 0.3) e = stop;
        if (blocked && s >= free[0] - 0.01 && s < free[1] - 0.01) { s = free[1]; continue; } if (blocked && s < free[0] && e > free[0] - 0.25) e = free[0];
        const [f, g] = [s + 0.008, e - 0.008], [p, q] = [Math.min(h - 0.014, high(f)), Math.min(h - 0.014, high(g))];
        if (p > y + 0.02 || q > y + 0.02) { any = true; const c = tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar((0.88 + rnd() * 0.2) * (y < foot + 0.7 ? 0.86 : 1)), o = 0.018 + rnd() * 0.016; d.quad(place(f, y, o), place(g, y, o), place(g, Math.max(y, q), o), place(f, Math.max(y, p), o), c); }
        s = e;
      }
      y = h; if (!any && y > foot + 1) break;
    }
    return { place, index };
  }

  /** The street above stands out over the path: wall of large ashlar with a door, slab with a chamfered edge that rests on it, and the railing on top. */
  private slab() {
    const { s, dry: d, rnd } = this, stone = [0xb9b2a3, 0xa9a599, 0xc6c0b1, 0xb3a992, 0x9d9a90].map(color), grey = color(0x8f8d86), under = color(0x9c9890), line: P[] = SLAB.map(p => [...p]), corner = spot(YARD, -10.2), wall: P[] = [...INNER.map(p => [...p]), spot(YARD, -12.4), corner, spot(45.1, -10.2)];
    const back = (z: number) => z < SOUTH ? innerX(z) : INNER[INNER.length - 1][0] + (corner[0] - INNER[INNER.length - 1][0]) * (z - SOUTH) / (corner[1] - SOUTH), top = (x: number, z: number) => this.world.terrain(x, z) + 0.12, over = (z: number) => top(Math.max(slabX(z) + 0.75, back(z) + 0.4), z), soffit = (z: number) => over(z) - 0.62;
    // The wall, up to the slab, and beyond its end up to the street.
    const door = { from: [...DOOR[0]], to: [...DOOR[1]], top: LOW + 2.2 }, last = SLAB[SLAB.length - 1][1], free = (x: number, z: number) => x < corner[0] ? top(x + 0.2, z + 0.7) : top(x + 0.7, z + 0.2);
    const { place, index } = this.ashlar(wall, LOW - 0.35, ([x, z]) => z < last ? soffit(z) + 0.02 : free(x, z), stone, 0.035, door);
    d.quad([line[0][0], LOW - 0.3, line[0][1]], [wall[0][0], LOW - 0.3, wall[0][1]], [wall[0][0] + 0.1, over(NORTH), wall[0][1]], [line[0][0], over(NORTH), line[0][1]], OLD);
    // Door: two leaves of upright boards below a flat arch, set back a little.
    const [e, f] = [index(door.from), index(door.to)], foot = LOW + 0.02, white = color(0xc3c7c5), n = 16, arch = (k: number) => door.top - 0.14 * (2 * k - 1) ** 2, deep = -0.12;
    for (const x of [e, f]) d.quad(place(x + (x === e ? 1e-4 : -1e-4), foot - 0.3, 0.03), place(x + (x === e ? 1e-4 : -1e-4), foot - 0.3, deep), place(x + (x === e ? 1e-4 : -1e-4), door.top, deep), place(x + (x === e ? 1e-4 : -1e-4), door.top, 0.03), stone[4]);
    for (let k = 0; k < n; k++) {
      const [a, b] = [e + (f - e) * k / n + 1e-4, e + (f - e) * (k + 1) / n - 1e-4], [p, q] = [arch(k / n), arch((k + 1) / n)], w = k === 7 ? 0.02 : 0.008;
      d.quad(place(a, foot - 0.3, deep), place(b, foot - 0.3, deep), place(b, door.top, deep), place(a, door.top, deep), color(0x55595a)); d.quad(place(a, foot, deep + 0.01), place(b - w, foot, deep + 0.01), place(b - w, q, deep + 0.01), place(a, p, deep + 0.01), white.clone().multiplyScalar(0.95 + rnd() * 0.07));
      d.quad(place(a, p, 0.03), place(b, q, 0.03), place(b, door.top + 0.01, 0.03), place(a, door.top + 0.01, 0.03), stone[1]); d.quad(place(a, p, 0.03), place(b, q, 0.03), place(b, q, deep), place(a, p, deep), stone[4]);
    }
    { const m = (e + f) / 2 + 0.09; d.quad(place(m, foot + 0.98, deep + 0.03), place(m + 0.05, foot + 0.98, deep + 0.03), place(m + 0.05, foot + 1.12, deep + 0.03), place(m, foot + 1.12, deep + 0.03), color(0x2c2e2f)); }
    for (const z of [69.6, 74.2]) { let k = 0; while (wall[k + 1][1] < z) k++; const x = index(wall[k]) + long(wall[k], wall[k + 1]) * (z - wall[k][1]) / (wall[k + 1][1] - wall[k][1]); d.quad(place(x, LOW + 2.55, 0.04), place(x + 0.16, LOW + 2.55, 0.04), place(x + 0.16, LOW + 3.12, 0.04), place(x, LOW + 3.12, 0.04), color(0x2a2a27)); }
    // The slab: upright edge with streaks of rain, chamfer, underside, coping, railing with solid panels between round posts.
    const blue = color(0x4d6073), post = color(0x5d6c78), p = fine(line, device.kind === 'full' ? 1.25 : 2.5); let run = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]], ya = over(a[1]), yb = over(b[1]), wide = (q: P) => Math.max(0, back(q[1]) - q[0]), o = (q: P, k: number) => aside(a, b, q, k), [ka, kb] = [a, b].map(q => Math.min(0.55, wide(q) * 0.45));
      const [u, v] = [o(a, -0.07), o(b, -0.07)], [g, h] = [o(a, ka), o(b, kb)], m = device.kind === 'full' ? 4 : 2;
      for (let k = 0; k < m; k++) { const [c, e] = [mix(u, v, k / m), mix(u, v, (k + 1) / m)], y = (t: number) => ya + (yb - ya) * t, t0 = k / m, t1 = (k + 1) / m, dark = 0.55 + rnd() * 0.4, mid = 0.1 + rnd() * 0.2;
        this.upright(c, e, y(t0) - mid, y(t0), y(t1), grey.clone().multiplyScalar(0.8 + rnd() * 0.12), y(t1) - mid); this.upright(c, e, y(t0) - 0.42, y(t0) - mid, y(t1) - mid, grey.clone().multiplyScalar(dark), y(t1) - 0.42);
        const [r, w] = [mix(g, h, t0), mix(g, h, t1)]; d.quad([c[0], y(t0) - 0.42, c[1]], [e[0], y(t1) - 0.42, e[1]], [w[0], y(t1) - 0.62, w[1]], [r[0], y(t0) - 0.62, r[1]], under.clone().multiplyScalar(0.8 + rnd() * 0.2)); }
      d.quad([g[0], ya - 0.62, g[1]], [h[0], yb - 0.62, h[1]], [Math.max(h[0], back(b[1]) + 0.3), yb - 0.62, b[1]], [Math.max(g[0], back(a[1]) + 0.3), ya - 0.62, a[1]], under.clone().multiplyScalar(0.94 + rnd() * 0.08));
      const [w, x] = [o(b, 0.34), o(a, 0.34)]; s.quad([u[0], ya, u[1]], [v[0], yb, v[1]], [w[0], yb, w[1]], [x[0], ya, x[1]], BAND); this.upright(x, w, ya - 0.3, ya, yb, BAND, yb - 0.3);
      if (a[1] >= SOUTH - 0.01) s.quad([x[0], ya - 0.1, x[1]], [w[0], yb - 0.1, w[1]], [Math.max(w[0], back(b[1]) + 0.1), yb - 0.1, b[1]], [Math.max(x[0], back(a[1]) + 0.1), ya - 0.1, a[1]], PAVE); // the last piece, where the world file has only the wall
      panel(o(a, 0.12), o(b, 0.12), ya, yb, run++);
    }
    /** One field of the railing. */
    function panel(a: P, b: P, ya: number, yb: number, n: number) {
      const l = long(a, b) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, ribs = device.kind === 'full' ? 8 : 3;
      if (n % 2 === 0 || device.kind !== 'full') s.box(a[0], ya - 0.05, ya + 1.1, a[1], dx, dz, 0.045, 0.045, post);
      for (let k = 0; k < ribs; k++) { const [e, f] = [mix(a, b, k / ribs), mix(a, b, (k + 0.94) / ribs)], y = (t: number, h: number) => ya + (yb - ya) * t + h; s.quad([e[0], y(k / ribs, 0.1), e[1]], [f[0], y(k / ribs, 0.1), f[1]], [f[0], y(k / ribs, 0.95), f[1]], [e[0], y(k / ribs, 0.95), e[1]], blue.clone().multiplyScalar(k % 2 ? 0.92 : 1.05)); }
      s.box((a[0] + b[0]) / 2, (ya + yb) / 2 + 1, (ya + yb) / 2 + 1.06, (a[1] + b[1]) / 2, dx, dz, l / 2, 0.04, post);
    }
    // Beyond the slab: coping and the same railing on the wall and on the block beside the bridge head.
    const rim = [SLAB[SLAB.length - 1] as unknown as P, corner, spot(45.1, -10.2)];
    for (let i = 0; i < 2; i++) { const q = fine([rim[i], rim[i + 1]], 1.4); for (let k = 0; k + 1 < q.length; k++) { const [a, b] = [q[k], q[k + 1]], o = (v: P, t: number) => aside(rim[i], rim[i + 1], v, t), y = (v: P) => top(...o(v, 0.7) as [number, number]), [ya, yb] = [y(a), y(b)], [u, v, w, x] = [o(a, -0.05), o(b, -0.05), o(b, 0.4), o(a, 0.4)]; s.quad([u[0], ya, u[1]], [v[0], yb, v[1]], [w[0], yb, w[1]], [x[0], ya, x[1]], BAND); this.upright(u, v, ya - 0.2, ya, yb, BAND, yb - 0.2); this.upright(x, w, ya - 0.4, ya, yb, BAND, yb - 0.4); panel(o(a, 0.15), o(b, 0.15), ya, yb, k); } }
  }

  /** The path from the end of the new promenade to the arch of the Alte Brücke: fine pale asphalt from the water to the wall. */
  private way() {
    const pale = color(0xaca598), y = (p: P) => { for (const d of [0, 0.3, 0.6, 1]) { const y = this.world.terrain(p[0] - d, p[1] - d * 0.6); if (y < 392.5) return y + 0.03; } return LOW; }, low = (p: P, z: number) => (this.world.bores.ground(p[0], Math.min(z, SOUTH - 0.01)) ?? LOW) + 0.03;
    const edge = plan.edge, water = (z: number) => { const i = edge.findIndex((_, k) => k === edge.length - 2 || z <= edge[k + 1][1]), [a, b] = [edge[i], edge[i + 1]]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); };
    const field = (s: Strips, a: P, b: P, c: P, d: P, n: number, h: (p: P) => number) => { for (let k = 0; k < n; k++) { const q = [mix(a, b, k / n), mix(a, b, (k + 1) / n), mix(d, c, (k + 1) / n), mix(d, c, k / n)].map(p => [p[0], h(p), p[1]]); s.quad(q[3], q[2], q[1], q[0], pale); } };
    const rows = [...new Set([...Array.from({ length: 58 }, (_, i) => 44 + i), NORTH, SOUTH, ...edge.map(p => p[1]), ...SLAB.map(p => p[1]), ...INNER.map(p => p[1])])].filter(z => z >= NORTH && z <= SOUTH).sort((a, b) => a - b);
    for (let i = 0; i + 1 < rows.length; i++) { const [p, q] = [rows[i], rows[i + 1]], g = (v: P) => low([Math.min(v[0], slabX(v[1]) - 0.05), v[1]], v[1]); if (q - p < 1e-3) continue; field(this.s, [water(p), p], [slabX(p), p], [slabX(q), q], [water(q), q], 7, g); field(this.dry, [slabX(p), p], [innerX(p) + 0.1, p], [innerX(q) + 0.1, q], [slabX(q), q], 1, g); }
    const [a, b, c, d] = [edge[edge.length - 1], [INNER[INNER.length - 1][0], SOUTH], spot(YARD, -10.2), spot(PLANTED, -10.2)], h = (p: P) => y([p[0], Math.max(p[1], SOUTH + 0.07)]);
    for (let i = 0; i < 8; i++) field(this.s, mix(a, d, i / 8), mix(b, c, i / 8), mix(b, c, (i + 1) / 8), mix(a, d, (i + 1) / 8), 8, h);
    for (let i = 0; i < 8; i++) { const v = (k: number) => -10.2 + 6.1 * k / 8; field(this.s, spot(PLANTED, v(i)), spot(v(i) < -6.67 ? 45.1 : 45.45, v(i)), spot(v(i) < -6.67 ? 45.1 : 45.45, v(i + 1)), spot(PLANTED, v(i + 1)), 4, h); }
    // Where the patch of the street above ends, a few centimetres of height differ from the ground beside it: a flap closes the crack.
    const rim = this.world.data.tunnels!.find(t => t.n === 'Ländiweg')!.pads.map(p => p.ring).find(r => r.some((x, i) => i % 2 === 0 && x === 109 && r[i + 1] === 91)) ?? [];
    for (let i = 0; i < rim.length; i += 2) { const [a, b] = [[rim[i], rim[i + 1]], [rim[(i + 2) % rim.length], rim[(i + 3) % rim.length]]]; if (Math.min(a[1], b[1]) < 30 || Math.max(a[0] - slabX(a[1]), b[0] - slabX(b[1])) < 0.9) continue;
      const q = fine([a, b], 1); for (let k = 0; k + 1 < q.length; k++) { const high = (p: P) => [0.02, -0.02].map(d => { const [x, z] = aside(a, b, p, d); return this.world.terrain(x, z); }), u = high(q[k]), v = high(q[k + 1]); const foot = (h: number[]) => Math.max(Math.min(...h), Math.max(...h) - 0.3) - 0.05; this.upright(q[k], q[k + 1], foot(u), Math.max(...u), Math.max(...v), color(0x9a978f), foot(v)); } }
    // A low kerb towards the planted strip.
    const kerb = fine([a, d, spot(PLANTED, -4.4)], 1.1); for (let i = 0; i + 1 < kerb.length; i++) { const [p, q] = [kerb[i], kerb[i + 1]], l = long(p, q), m = mix(p, q, 0.5); this.s.box(m[0], h(m) - 0.5, h(m) + 0.07, m[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l, l / 2 + 0.01, 0.16, SEAT); }
  }

  /** Bench, beds, and the wall of large blocks around the mouth of the underpass. */
  private place() {
    const seat = color(0xb4b2aa), solid = (ring: P[], y0: number, y1: number, c: THREE.Color) => { ring.forEach((p, i) => this.upright(p, ring[(i + 1) % ring.length], y0, y1, y1, c.clone().multiplyScalar(0.93 + (i % 3) * 0.03))); };
    const bench: P[] = BENCH.map(p => [...p]), bed: P[] = BED.map(p => [...p]); solid(bench, LOW - 0.2, LOW + 0.58, seat); this.sheet(bench, LOW + 0.58, seat);
    solid(bed, LOW - 0.3, LOW + 0.5, seat); this.sheet(bed, LOW + 0.46, SOIL);
    const weeds = (ring: P[], n: number, y: (x: number, z: number) => number, tall: number) => { const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], inside = (x: number, z: number) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > z !== ring[j][1] > z && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit; };
      for (let k = 0, t = 0; k < n && t < n * 9; t++) { const x = x0 + (x1 - x0) * this.rnd(), z = z0 + (z1 - z0) * this.rnd(); if (!inside(x, z)) continue; k++; const g = y(x, z), c = color([0x5d7a2f, 0x6f8a35, 0x7a7a3a, 0x4d6a2c][k % 4]); for (let q = 0; q < 7; q++) this.leaf(x + (this.rnd() - 0.5) * 0.6, g + 0.05 + this.rnd() * tall, z + (this.rnd() - 0.5) * 0.6, 0, 1, 0, 0.16, c, POT); } };
    const few = device.paint < 1 ? 0.5 : 1, land = (x: number, z: number) => this.world.terrain(x, z);
    weeds(bed, 14, () => LOW + 0.46, 0.5); const strip: P[] = [[93.6, 100.8], [94.4, 95], [98.3, 92.6], [99.8, 91.3], [100.2, 92.6], [98.4, 94.9], [96.8, 101], spot(40.9, -10.2), spot(40.9, -4.8), [94.6, 108.8]]; weeds(strip, 230 * few, land, 0.35);
    // The bank between railing and path: low growth and a few bushes.
    weeds([[95.4, 85.4], [98.9, 84.6], [100.3, 88.6], [98.9, 87.9]], 50 * few, land, 0.4);
    for (const [x, z] of [[95.3, 97.2], [95, 104.6], [98.3, 86.2]]) for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * Math.PI + this.rnd(); this.grow([x + Math.cos(a) * 0.1, land(x, z) - 0.05, z + Math.sin(a) * 0.1], [Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45], 0.9, 0.03, 1, color(0x6f665a), [0x6c7a38, 0x8a7a40, 0x5d6d34], 12); }
    // End of the promenade: grey blocks around the dark mouth.
    const t = plan.terrace, { s, n, half, high } = plan.tube, l = long(n, s), d = [(s[0] - n[0]) / l, (s[1] - n[1]) / l], [a, b] = [t[4], t[5]], ex = b[0] - a[0], ez = b[1] - a[1], on = (k: number): P => { const p = [s[0] - d[1] * k * half, s[1] + d[0] * k * half], f = ((p[0] - a[0]) * -ez + (p[1] - a[1]) * ex) / (d[0] * -ez + d[1] * ex); return [p[0] - d[0] * f, p[1] - d[1] * f]; };
    const [e, f] = [on(1), on(-1)].sort((p, q) => long(a, p) - long(a, q)), out = (p: P): P => aside(a, b, p, -0.02), blocks = [0x8f8d86, 0x9a978f, 0x858581, 0xa19c90].map(color), street = (p: P) => this.street(a, b, p, 0.7) - 0.02;
    this.ashlar([a, e, f, b].map(out), LOW - 0.1, street, blocks, 0, { from: out(e), to: out(f), top: LOW + high }, 1.1); this.ashlar([t[3], t[4]].map(p => aside(t[3], t[4], p, -0.02)), WATER - 0.2, p => this.street(t[3], t[4], p, 0.7) - 0.02, blocks, 0, undefined, 1.1);
  }

  /** Shallow joints and recesses of the new wall: groups of upright panels, and short lines in rows. */
  private joints(a: P, b: P, step: (s: number) => number) {
    const l = long(a, b), put = (s0: number, s1: number, y0: number, y1: number, d: number, c: THREE.Color) => this.upright(aside(a, b, mix(a, b, s0 / l), -d), aside(a, b, mix(a, b, s1 / l), -d), y0, y1, y1, c), shade = PALE.clone().multiplyScalar(0.86);
    for (let s = 3.5, k = 0; s < l - 5; s += 6.1 + (k % 3) * 1.3, k++) {
      const y = step(s) - 1.75, wide = k % 2 ? 0.55 : 0.36;
      for (let j = 0; j < 2 + (k % 3 === 0 ? 1 : 0); j++) { const u = s + j * 1.15; put(u, u + wide, y, y + 0.95, 0.008, shade); put(u, u + wide, y + 0.9, y + 0.95, 0.012, JOINT); put(u, u + 0.03, y, y + 0.95, 0.012, JOINT); }
      put(s - 0.6, s + 3.2, y + 1.04, y + 1.065, 0.01, JOINT);
      for (let j = 0; j < 5; j++) { const u = s - 1.5 + this.rnd() * 5.5, h = LOW + 0.35 + (j % 4) * 0.52; put(u, u + 0.7 + this.rnd() * 0.5, h, h + 0.022, 0.01, JOINT); }
    }
    for (let s = 5; s < l; s += 10) put(s, s + 0.025, LOW, step(s), 0.01, JOINT);
  }

  /** Edge of the slab over the water with the gap and the supports below, and the railing of upright bars. */
  private shore() {
    const run = (l: P[], y: number, deep: number, gap: (z: number) => boolean, rail = true) => {
      const p = fine(l, 1.98); let n = 0;
      for (let i = 0; i + 1 < p.length; i++) {
        const [a, b] = [p[i], p[i + 1]], o = (v: P, d: number) => aside(a, b, v, d), open = gap(a[1]);
        const [u, v, w, x] = [o(a, 0.06), o(b, 0.06), o(b, -0.45), o(a, -0.45)];
        this.upright(u, v, y - deep, y + 0.05, y + 0.05, OLD); this.s.quad([u[0], y + 0.05, u[1]], [v[0], y + 0.05, v[1]], [w[0], y + 0.05, w[1]], [x[0], y + 0.05, x[1]], SEAT); this.upright(x, w, y, y + 0.05, y + 0.05, SEAT);
        if (open) {
          const [c, d, e, f] = [o(a, 0), o(b, 0), o(b, -0.7), o(a, -0.7)]; this.upright(f, e, WATER - 0.2, y - deep, y - deep, DARK); this.s.quad([c[0], WATER + 0.02, c[1]], [d[0], WATER + 0.02, d[1]], [e[0], WATER + 0.02, e[1]], [f[0], WATER + 0.02, f[1]], DARK); this.s.quad([c[0], y - deep, c[1]], [d[0], y - deep, d[1]], [e[0], y - deep, e[1]], [f[0], y - deep, f[1]], DARK);
          if (n++ % 5 === 2) { const l = long(a, b), m = o(mix(a, b, 0.5), -0.35); this.s.box(m[0], WATER - 0.3, y - deep, m[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, 0.3, 0.22, OLD); }
        } else this.upright(a, b, WATER - 0.3, y - deep, y - deep, OLD);
        if (!rail) continue;
        const [r, q] = [o(a, -0.12), o(b, -0.12)], l = long(a, b), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, foot = y + 0.05;
        this.s.box(r[0], foot, foot + 1, r[1], dx, dz, 0.012, 0.03, IRON);
        for (const [h, t] of [[0.97, 0.035], [0.08, 0.025]]) { this.upright(r, q, foot + h, foot + h + t, foot + h + t, IRON); const [g, k] = [o(a, -0.16), o(b, -0.16)]; this.s.quad([r[0], foot + h + t, r[1]], [q[0], foot + h + t, q[1]], [k[0], foot + h + t, k[1]], [g[0], foot + h + t, g[1]], IRON); }
        const bars = Math.round(l / (device.paint < 1 ? 0.22 : 0.132)); for (let k = 1; k < bars; k++) this.upright(mix(r, q, k / bars), mix(r, q, k / bars + 0.014 / l), foot + 0.08, foot + 0.98, foot + 0.98, IRON);
      }
    };
    run([...plan.edge.slice(0, 6)].reverse(), LOW, 1.25, z => z < 56); run([...plan.edge.slice(5)].reverse(), LOW, 1.25, () => false, false); run(plan.squareEdge.slice(1, 4).reverse(), SQUARE, 1.7, () => true);
    this.rail(plan.squareEdge[0], plan.squareEdge[1], SQUARE, SQUARE);
    this.upright(plan.squareEdge[3], plan.squareEdge[4], WATER - 0.3, SQUARE + 0.05, SQUARE + 0.05, OLD); // the end of the slab beside the terrace
    this.rail(plan.squareEdge[3], plan.squareEdge[4], SQUARE, SQUARE);
  }

  /** The paving lies a centimetre above the ground one rides on. */
  private sheet(ring: P[], y: number | ((p: P) => number), c: THREE.Color, holes: P[][] = []) {
    const v = (r: P[]) => r.map(p => new THREE.Vector2(p[0], p[1])), all = [ring, ...holes].flat(), h = (p: P) => typeof y === 'number' ? y : y(p);
    for (const f of THREE.ShapeUtils.triangulateShape(v(ring), holes.map(v))) { const [a, b, d] = f.map(i => [all[i][0], h(all[i]), all[i][1]]), up = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]) > 0; if (up) this.s.quad(a, b, d, d, c); else this.s.quad(a, d, b, b, c); }
  }
  private paving() {
    const rect = ([x, z]: P, [w, l]: P): P[] => { const u = [0.1595, -0.9872], r = [0.9872, 0.1595]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + r[0] * a * w / 2 + u[0] * b * l / 2, z + r[1] * a * w / 2 + u[1] * b * l / 2]); };
    const pits = plan.pits.map(p => rect(p.at, p.size)), last = plan.edge[1], from = plan.edge[0], south = (SLAB[0][1] - from[1]) / (last[1] - from[1]), edge = [from, mix(from, last, south)], wall = [...plan.wall.slice(0, 3), [...SLAB[0]]];
    this.sheet([...edge, ...[...wall].reverse(), [129.1, -85.27]], LOW + 0.01, PAVE);
    for (const r of pits) this.sheet(r, LOW + 0.03, SOIL);
    const { ring } = { ring: [...plan.squareEdge.slice(1, 4), ...plan.squareEdge.slice(4)] }, [f0, f1, r] = plan.fountain;
    this.sheet([...ring, [128.5, -102.23], plan.stairs[0].ring[1], plan.stairs[0].ring[2], plan.stairs[0].ring[3], ...[...plan.squareWall.slice(2)].reverse(), plan.squareWall[1], plan.stairs[1].ring[13], ...plan.stairs[1].ring.slice(7, 13).reverse(), plan.stairs[1].ring[6]], SQUARE + 0.01, PAVE);
    // Fountain: round basin, dark water, a low stone in the middle.
    const n = 28, on = (k: number, d: number): P => [f0 + Math.cos(k / n * 2 * Math.PI) * d, f1 + Math.sin(k / n * 2 * Math.PI) * d], ringOf = (d: number) => Array.from({ length: n }, (_, k) => on(k, d));
    for (let k = 0; k < n; k++) { const [a, b, c, d] = [on(k, r), on(k + 1, r), on(k + 1, r - 0.3), on(k, r - 0.3)], h = SQUARE + 0.45; this.upright(a, b, SQUARE, h, h, SEAT); this.upright(c, d, SQUARE, h, h, SEAT); this.s.quad([a[0], h, a[1]], [d[0], h, d[1]], [c[0], h, c[1]], [b[0], h, b[1]], SEAT); }
    this.sheet(ringOf(r - 0.3), SQUARE + 0.33, color(0x26332f)); this.s.box(f0, SQUARE, SQUARE + 0.75, f1, 1, 0, 0.28, 0.28, SEAT);
  }

  private beds() {
    const [a, b] = plan.wall, c2 = plan.wall[2], off = (p: P) => { const d = (u: P, v: P) => { const l = long(u, v); return Math.abs((p[0] - u[0]) * (v[1] - u[1]) - (p[1] - u[1]) * (v[0] - u[0])) / l; }; return Math.min(d(a, b), p[1] > 25 ? d(b, c2) : 99, p[1] > 32 ? d(c2, plan.wall[3]) : 99); };
    for (const ring of plan.beds) {
      const y = LOW + 0.45, on = ring.map(p => off(p) < 0.35);
      ring.forEach((p, i) => { const j = (i + 1) % ring.length, q = ring[j]; if (on[i] && on[j]) return; const inner = (v: P): P => { const m = ring.reduce((s, r) => [s[0] + r[0] / ring.length, s[1] + r[1] / ring.length], [0, 0]), l = long(v, m); return mix(v, m, 0.42 / l); }, [u, v] = [inner(p), inner(q)]; this.upright(p, q, LOW - 0.05, y, y, SEAT); this.s.quad([p[0], y, p[1]], [q[0], y, q[1]], [v[0], y, v[1]], [u[0], y, u[1]], SEAT); this.upright(u, v, y - 0.2, y, y, SEAT); });
      const n = ring.length, tip = (i: number) => on[i] && !(on[(i + 1) % n] && on[(i + n - 1) % n]) && ring.length !== 6;
      this.sheet(ring, p => { const i = ring.indexOf(p); return LOW + (on[i] && !tip(i) ? 1.3 : 0.37); }, SOIL);
      // Low plants on the soil.
      for (let k = 0; k < 90; k++) { const [i, j, m] = [0, 1, 2].map(() => ring[Math.floor(this.rnd() * n)]), u = this.rnd(), v = this.rnd() * (1 - u), x = i[0] * u + j[0] * v + m[0] * (1 - u - v), z = i[1] * u + j[1] * v + m[1] * (1 - u - v); if (off([x, z]) > 0.4) for (let q = 0; q < 9; q++) this.leaf(x + (this.rnd() - 0.5) * 0.5, y + 0.1 + this.rnd() * 0.25, z + (this.rnd() - 0.5) * 0.5, 0, 1, 0, 0.12, color([0x5e6a35, 0x7d7440, 0x86603a][k % 3]), POT); }
    }
  }

  private stairs() {
    for (const s of plan.stairs) {
      const line = fine(s.line, 0.3), total = line.slice(1).reduce((n, p, i) => n + long(line[i], p), 0), n = Math.round((s.top - SQUARE) / 0.168), y = (k: number) => SQUARE + (s.top - SQUARE) * k; let at = 0;
      const half = s.ring.length > 4 ? 1.5 : 1.55, spot = (d: number) => { let r = d; for (let i = 0; i + 1 < line.length; i++) { const l = long(line[i], line[i + 1]); if (r <= l || i === line.length - 2) { const m = mix(line[i], line[i + 1], r / l), a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 3)]; return { m, a, b }; } r -= l; } throw 0; };
      const edge = (d: number, v: number) => { const { m, a, b } = spot(d); return aside(a, b, m, v); };
      for (let i = 0; i < n; i++, at += total / n) {
        const e = at + total / n, h = y((i + 0.5) / n) + 0.01, [a, b, c, d] = [edge(at, half), edge(at, -half), edge(e, -half), edge(e, half)];
        this.s.quad([a[0], h, a[1]], [d[0], h, d[1]], [c[0], h, c[1]], [b[0], h, b[1]], SEAT); this.upright(a, b, h - 0.2, h, h, OLD);
        for (const [p, q, side] of [[a, d, 1], [b, c, -1]] as const) { this.upright(p, q, SQUARE - 0.1, h + 0.04, h + 0.04, PALE); if (i % 6 === 0) { const f = Math.min(total, at + 6 * total / n), g = edge(f, half * side); this.rail(p, g, h, h + (f - at) / total * (s.top - SQUARE)); } }
      }
    }
  }

  /** Bright lining inside the tube that src/tunnels.ts draws. */
  private underpass() {
    const { n, s, half, high } = plan.tube, l = long(n, s), d = [(s[0] - n[0]) / l, (s[1] - n[1]) / l], at = (k: number, v: number, h: number) => [n[0] + d[0] * k - d[1] * v, SQUARE + (LOW - SQUARE) * k / l + h, n[1] + d[1] * k + d[0] * v], w = half - 0.025, t = high - 0.03, white = color(0xd2d0c4), lamp = color(0xffffff), N = 12;
    for (let i = 0; i < N; i++) {
      const [a, b] = [l * i / N, l * (i + 1) / N];
      for (const e of [-w, w]) { this.lit.quad(at(a, e, 0), at(b, e, 0), at(b, e, t), at(a, e, t), white); this.lit.quad(at(a + 0.02, e * 0.995, 0), at(a + 0.05, e * 0.995, 0), at(a + 0.05, e * 0.995, t), at(a + 0.02, e * 0.995, t), color(0x9c9a90)); }
      this.lit.quad(at(a, -w, t), at(b, -w, t), at(b, w, t), at(a, w, t), white); this.lit.quad(at(a + 0.2, -0.1, t - 0.02), at(b - 0.2, -0.1, t - 0.02), at(b - 0.2, 0.1, t - 0.02), at(a + 0.2, 0.1, t - 0.02), lamp);
      this.lit.quad(at(a, -w, 0.012), at(b, -w, 0.012), at(b, w, 0.012), at(a, w, 0.012), color(0x8f8c82));
    }
  }

  private things() {
    const glow = new Strips(), one = color(0xffffff), pole = color(0x55595a);
    for (const [x, z, turn, h = 4] of plan.lamps) { // a slim post with a flat head that reaches out over the path
      const y = z < -95 ? SQUARE : LOW, side = turn ? 1 : -1, dx = 0.987 * side, dz = 0.16 * side; this.s.box(x, y - 0.3, y + h, z, dx, dz, 0.045, 0.045, pole); this.s.box(x + dx * 0.27, y + h - 0.04, y + h + 0.04, z + dz * 0.27, dx, dz, 0.36, 0.09, pole);
      const c = (a: number, b: number) => [x + dx * a - dz * b, y + h - 0.05, z + dz * a + dx * b]; glow.quad(c(0.08, -0.07), c(0.6, -0.07), c(0.6, 0.07), c(0.08, 0.07), one);
    }
    this.lampGlow.side = THREE.DoubleSide; this.group.add(new THREE.Mesh(glow.build(), this.lampGlow));
    for (const [x, z] of plan.bins) { this.s.box(x, LOW, LOW + 1.02, z, 0.16, -0.987, 0.2, 0.16, color(0x8e9290)); this.s.box(x, LOW + 1.02, LOW + 1.07, z, 0.16, -0.987, 0.24, 0.2, color(0x6a6e6d)); }
    const [x, z] = plan.drink; this.s.box(x, LOW, LOW + 0.8, z, 0.16, -0.987, 0.42, 0.26, SEAT); this.s.box(x, LOW + 0.8, LOW + 0.83, z, 0.16, -0.987, 0.34, 0.18, color(0x3a4442));
  }

  private leaf(x: number, y: number, z: number, nx: number, ny: number, nz: number, size: number, c: THREE.Color, kind = LEAVES) {
    const a = this.rnd() * Math.PI, u = [Math.cos(a) * size, (this.rnd() - 0.5) * size, Math.sin(a) * size], v = [-u[2] * 0.5, size * 0.9, u[0] * 0.5], k = 0.75 + this.rnd() * 0.45;
    for (const [i, j] of [[-1, -1], [1, -1], [0, 1]]) { this.pos.push(x + (u[0] * i + v[0] * j) / 2, y + (u[1] * i + v[1] * j) / 2, z + (u[2] * i + v[2] * j) / 2); this.nor.push(nx, ny, nz); this.col.push(c.r * k + kind * 2, c.g * k, c.b * k); }
  }
  /** A bent stem from a point; returns its end. */
  private stem(p: P, d: P, l: number, r: number, c: THREE.Color): [P, P] {
    let a = p, dir = d, q = r; const v = new THREE.Vector3(), N = 3;
    for (let i = 0; i < N; i++) {
      const b = a.map((e, k) => e + dir[k] * l / N), t = q * 0.8, ring = (o: P, w: number) => Array.from({ length: 5 }, (_, k) => { const f = k / 5 * 2 * Math.PI; return [o[0] + Math.cos(f) * w, o[1], o[2] + Math.sin(f) * w]; }), [e, f] = [ring(a, q), ring(b, t)];
      for (let k = 0; k < 5; k++) { const j = (k + 1) % 5; this.s.quad(e[j], e[k], f[k], f[j], c); }
      v.set(dir[0] + (this.rnd() - 0.5) * 0.35, dir[1] + 0.12, dir[2] + (this.rnd() - 0.5) * 0.35).normalize(); a = b; dir = [v.x, v.y, v.z]; q = t;
    }
    return [a, dir];
  }
  /** Branches that fork a few times, and leaves at their ends. */
  private grow(p: P, d: P, l: number, r: number, forks: number, c: THREE.Color, leaves: number[], n: number) {
    const [e, dir] = this.stem(p, d, l, r, c);
    if (!forks) { for (let i = 0; i < n * (device.paint < 1 ? 0.5 : 1); i++) { const x = (this.rnd() - 0.5) * 1.3, y = (this.rnd() - 0.4) * 1.3, z = (this.rnd() - 0.5) * 1.3, w = Math.hypot(x, y, z) || 1; this.leaf(e[0] + x, e[1] + y, e[2] + z, x / w * 0.7, y / w * 0.7 + 0.5, z / w * 0.7, 0.13, color(leaves[i % leaves.length])); } return; }
    const v = new THREE.Vector3(), turn = this.rnd() * 6; for (let i = 0; i < 3; i++) { const a = turn + i * 2.1; v.set(dir[0] + Math.cos(a) * 0.55, dir[1] + 0.1, dir[2] + Math.sin(a) * 0.55).normalize(); this.grow(e, [v.x, v.y, v.z], l * 0.68, r * 0.55, forks - 1, c, leaves, n); }
  }
  private plants() {
    const birch = color(0xe3e0d7), bark = color(0x6f665a), grey = color(0xa39c90);
    for (const { at: [x, z], kind } of plan.pits) for (const e of kind === 'birch' ? [-0.7, 0.75] : [0]) {
      const lean = [(this.rnd() - 0.5) * 0.12, 1, (this.rnd() - 0.5) * 0.12]; if (kind === 'birch') this.grow([x + e * 0.16, LOW, z - e], lean, 2.6, 0.075, 3, birch, [0x9a8a3f, 0x8a6a35, 0x7d8440], 26); else this.grow([x, LOW, z], lean, 2.1, 0.1, 3, z > 0 ? birch : grey, [0x8d8a45, 0xa07a3a], 13);
    }
    for (const [x, z] of plan.shrubs) { const n = 6; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI + this.rnd(); this.grow([x + Math.cos(a) * 0.15, LOW + 0.5, z + Math.sin(a) * 0.15], [Math.cos(a) * 0.42, 1, Math.sin(a) * 0.42], 1.7, 0.05, 2, bark, [0x7c6a38, 0x8a7a40, 0x6f7a3c], 16); } }
  }

  /** Light of the promenade's lamps on what is drawn here: warm pools on paving and wall, as strong as the lamps glow. */
  private warm(m: THREE.MeshStandardMaterial, grain: boolean): THREE.MeshStandardMaterial {
    const glow = this.lampGlow, lamps = plan.lamps.map(([x, z, turn, h = 4]) => new THREE.Vector3(x + (turn ? 0.33 : -0.33), (z < -95 ? SQUARE : LOW) + h - 0.1, z + (turn ? 0.05 : -0.05))), shine = { get value() { return glow.emissiveIntensity / 4; } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { warmLamps: { value: lamps }, warmth: shine });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vQ = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP, vQ; uniform vec3 warmLamps[${lamps.length}]; uniform float warmth;
        float h2(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', grain ? `#include <color_fragment>
        if (vColor.r > .2) { float up = step(.7, abs(normalize(vQ).y)); vec2 q = up > .5 ? vec2(dot(vP.xz, vec2(.9872, .1595)), dot(vP.xz, vec2(.1595, -.9872))) : vec2(vP.x * .3 - vP.z, vP.y); float px = max(length(fwidth(q)), .001);
          diffuseColor.rgb *= .84 + .2 * n2(q * .45) + .12 * n2(q * vec2(3., up > .5 ? 3. : .5)) + .06 * n2(q * 23.) * (1. - smoothstep(.02, .1, px));
          vec2 g = abs(fract(q / vec2(.6, 1.2) + vec2(0., step(1., mod(q.x / .6, 2.)) * .5)) - .5) * vec2(.6, 1.2); float j = max(smoothstep(.3 - .008 - px, .3, g.x), smoothstep(.6 - .008 - px, .6, g.y));
          diffuseColor.rgb *= 1. - up * step(vP.y, 392.) * step(vP.z, 43.) * .25 * j * min(1., .016 / px); }` : '#include <color_fragment>')
        .replace('#include <opaque_fragment>', `if (warmth > 0.) { float e = 0.; vec3 w = normalize(vQ); if (!gl_FrontFacing) w = -w;
          for (int i = 0; i < ${lamps.length}; i++) { vec3 d = warmLamps[i] - vP; float l2 = dot(d, d); if (l2 < 190.) { vec3 u = d * inversesqrt(l2); e += (${grain ? 'max(0., dot(u, w))' : '.6'}) * smoothstep(.05, .7, u.y) / (l2 + 1.5) * smoothstep(190., 90., l2); } }
          outgoingLight += diffuseColor.rgb * vec3(1., .66, .34) * e * warmth * 4.5; }
        #include <opaque_fragment>`);
    };
    return m;
  }
  private concrete(snow: number) { return this.warm(less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), snow), true); }
}
