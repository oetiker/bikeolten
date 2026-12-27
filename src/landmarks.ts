/**
 * The two landmarks at the river, drawn piece by piece: the Alte Brücke, a covered timber bridge, and the Stadtturm.
 * Outline, deck height, piers and roof of the bridge and plan and heights of the tower are surveyed (swisstopo). What stands between them is
 * read from photos: boarding, trestles, frames inside, windows, cornices and clocks of the tower, spire (heights to about 0.3 m).
 */
import * as THREE from 'three';
import { light } from './glass';
import { Strips, random, type Pace } from './kit';
import type { Tile } from './tile';
import type { Deck, World } from './world';

type P = readonly [x: number, y: number, z: number];
const paint = (hex: number) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, k: number, bright = 1) => a.clone().lerp(b, k).multiplyScalar(bright);

/** Four-sided face that looks away from `inner`. */
function face(s: Strips, inner: P, a: P, b: P, c: P, d: P, color: THREE.Color) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const out = n[0] * (a[0] - inner[0]) + n[1] * (a[1] - inner[1]) + n[2] * (a[2] - inner[2]) > 0;
  if (out) s.quad([...a], [...b], [...c], [...d], color); else s.quad([...a], [...d], [...c], [...b], color);
}

/** Beam from `a` to `b`; `side` is the horizontal direction in which it is `w` wide, across that it is `h` high. */
function beam(s: Strips, a: P, b: P, side: readonly [number, number], w: number, h: number, color: THREE.Color, ends = false) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = [side[0], 0, side[1]];
  const v = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]], l = Math.hypot(...v) || 1;
  const at = (p: P, i: number, k: number): P => [0, 1, 2].map(q => p[q] + u[q] * w / 2 * i + v[q] / l * h / 2 * k) as unknown as P;
  const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  ring.forEach(([i, k], n) => { const [j, m] = ring[(n + 1) % 4]; face(s, mid, at(a, i, k), at(a, j, m), at(b, j, m), at(b, i, k), color); });
  if (ends) for (const p of [a, b]) face(s, mid, at(p, -1, -1), at(p, 1, -1), at(p, 1, 1), at(p, -1, 1), color);
}

const OLD = paint(0x6f675d), DARK = paint(0x4a4038), RED = paint(0x74503a), INNER = paint(0x7c6650), STONE = paint(0xb0a691);

/** Everything of the covered bridge except its roof, which comes with the houses. */
export function* coveredBridge(world: World, d: Deck, s: Strips, pace: Pace): Generator<void> {
  const [ox, oz, dx, dz] = d.o, roof = d.roof!, rnd = random(7), ring = [...d.ring, d.ring[0], d.ring[1]];
  const along = [dx, dz] as const, over = [-dz, dx] as const;
  const at = (u: number, v: number, y: number): P => [ox + dx * u - dz * v, y, oz + dz * u + dx * v];
  const level = (u: number, v = 0) => { const p = at(u, v, 0); return world.level(d, p[0], p[2]); };
  const local = (x: number, z: number) => [(x - ox) * dx + (z - oz) * dz, (z - oz) * dx - (x - ox) * dz];
  /** Both edges of the deck at `u`, to the left and to the right. */
  const edges = (u: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const [a, v] = local(ring[i], ring[i + 1]), [b, w] = local(ring[i + 2], ring[i + 3]);
      if (a > u === b > u) continue;
      const q = v + (w - v) * (u - a) / (b - a); lo = Math.min(lo, q); hi = Math.max(hi, q);
    }
    return [lo, hi];
  };
  const us = d.ring.filter((_, i) => i % 2 === 0).map((x, i) => local(x, d.ring[i * 2 + 1])[0]), first = Math.max(roof[0], Math.min(...us) + 0.05), last = Math.min(roof[1], Math.max(...us)) - 0.4;

  // Planks from edge to edge, and the dark underside.
  const wood = paint(0x85705a), gap = paint(0x4d4034), n = Math.round((roof[1] - first) / 0.32), step = (roof[1] - first) / n;
  for (let i = 0; i < n; i++) {
    const u = first + i * step, a = edges(u + 0.001), b = edges(u + step - 0.001); if (![...a, ...b].every(isFinite)) continue;
    const y = (q: number) => level(q), g = u + 0.025, c = mix(wood, OLD, rnd() * 0.5, 0.88 + rnd() * 0.2);
    s.quad([...at(u, a[1], y(u))], [...at(g, a[1], y(g))], [...at(g, a[0], y(g))], [...at(u, a[0], y(u))], gap);
    s.quad([...at(g, a[1], y(g))], [...at(u + step, b[1], y(u + step))], [...at(u + step, b[0], y(u + step))], [...at(g, a[0], y(g))], c);
    s.quad([...at(u, a[0], y(u) - d.thick)], [...at(u + step, b[0], y(u) - d.thick)], [...at(u + step, b[1], y(u) - d.thick)], [...at(u, a[1], y(u) - d.thick)], DARK);
    yield* pace.rest();
  }

  // The boarding: rough boards of uneven length, red-brown where the eaves keep them dry, grey below.
  const top = 1.12, below = 1.32;
  for (const side of [-1, 1]) for (let u = first, from = first, count = 0; u < last;) {
    const w = 0.15 + rnd() * 0.1, e = Math.min(last, u + w), v = edges((u + e) / 2)[side < 0 ? 0 : 1]; u = e; if (!isFinite(v)) continue;
    const y = level(e), q = at(e, v, 0), low = Math.max(y - below - rnd() * 0.07, world.terrain(q[0], q[2]) - 0.1), out = v + side * (0.09 + rnd() * 0.02);
    const tone = 0.68 + rnd() * 0.34, warm = 0.55 + rnd() * 0.45, mid = y - 0.25 - rnd() * 0.5, a = e - w + 0.012, inner = at(e, 0, y);
    face(s, inner, at(a, out, y + top), at(e, out, y + top), at(e, out, Math.max(low, mid)), at(a, out, Math.max(low, mid)), mix(OLD, RED, warm, tone));
    if (mid > low) face(s, inner, at(a, out, mid), at(e, out, mid), at(e, out, low), at(a, out, low), mix(OLD, RED, warm * 0.35, tone * 0.92));
    // From inside, every fourth joint is enough.
    if (++count % 4 && u < last) continue;
    const far = at(e, v + side * 9, y), b = from; from = e;
    face(s, far, at(b, v + side * 0.06, y + top), at(e, v + side * 0.06, y + top), at(e, v + side * 0.06, low), at(b, v + side * 0.06, low), mix(INNER, DARK, 0.25 + rnd() * 0.3));
    yield* pace.rest();
  }

  // Frames. The roof is that of the survey: ridge 401.31, eaves 396.54, 5.5 m out.
  const middle = (u: number) => 0.34 - 0.81 * (u + 45.7) / 79.9; // the ridge runs a little askew
  // At the old town end the roof is hipped: there only posts and wall beams.
  const hipped = -45.4, under = (v: number) => 401.31 - Math.abs(v) * 0.867 - 0.22, bays = Math.round((last - first - 0.6) / 3.7), bay = (last - first - 0.6) / bays;
  const water = d.piers.map(p => { const q = p.reduce<number[][]>((o, x, i) => (i % 2 ? o.push(local(p[i - 1], x)) : 0, o), []), a = q.map(v => v[0]); return { p, u: (Math.min(...a) + Math.max(...a)) / 2, wide: Math.max(...a) - Math.min(...a) }; });
  for (let k = 0; k <= bays; k++) {
    const u = first + 0.3 + k * bay, y = level(u), e = edges(u), m = middle(u); if (!isFinite(e[0])) continue;
    yield* pace.rest();
    for (const side of [-1, 1]) {
      const v = e[side < 0 ? 0 : 1] - side * 0.3, c = mix(INNER, OLD, rnd() * 0.6, 0.9 + rnd() * 0.15);
      beam(s, at(u, v, y - 0.02), at(u, v, u < hipped ? y + 1.9 : under(v - m)), along, 0.3, 0.3, c);
      // Bent brace from the post to the rafter.
      const foot = y + 1.75, knee = v - side * 0.28, high = v - side * 1.35;
      if (u > hipped) beam(s, at(u, v - side * 0.08, foot), at(u, knee, foot + 0.7), along, 0.2, 0.2, c);
      if (u > hipped) beam(s, at(u, knee, foot + 0.68), at(u, high, under(high - m) - 0.12), along, 0.2, 0.2, c);
      // Stub of the cross beam below the boarding, and a cover board on every second one.
      const o = e[side < 0 ? 0 : 1] + side * 0.2;
      beam(s, at(u, m, y - below - 0.02), at(u, o, y - below - 0.02), along, 0.26, 0.34, DARK, true);
      if (k % 2 && k < bays) beam(s, at(u, o - side * 0.04, y - below - 0.3), at(u, o - side * 0.04, y + top), along, 0.3, 0.07, mix(OLD, RED, 0.2, 0.9));
      if (k === bays) continue;
      // Between the posts: a long wall beam and three slanted struts that lead the load to the nearest pier.
      const w = u + bay, f = edges(w)[side < 0 ? 0 : 1] - side * 0.3; if (!isFinite(f)) continue;
      beam(s, at(u, v + side * 0.06, y + 1.98), at(w, f + side * 0.06, level(w) + 1.98), over, 0.2, 0.36, c);
      if (u > hipped) beam(s, at(u, v, under(v - m) - 0.1), at(w, f, under(f - middle(w)) - 0.1), over, 0.24, 0.26, c);
      const near = water.reduce((a, b) => Math.abs(b.u - u - bay / 2) < Math.abs(a.u - u - bay / 2) ? b : a), up = near.u < u + bay / 2;
      for (let i = 0; i < 3; i++) {
        const h = 1.75 - i * 0.55, [p, q] = up ? [u, w] : [w, u], [pv, qv] = up ? [v, f] : [f, v];
        beam(s, at(p + (q - p) * (i * 0.12), pv + side * 0.02, level(p) + 0.1), at(q, qv + side * 0.02, level(q) + h), over, 0.17, 0.2, mix(INNER, RED, rnd() * 0.35, 0.9 + rnd() * 0.15));
      }
    }
    // Collar beam high above the riders, rafters, and flags on every second frame.
    if (u < hipped) continue;
    const h = under(1.9);
    beam(s, at(u, m - 1.95, h), at(u, m + 1.95, h), along, 0.2, 0.24, INNER);
    beam(s, at(u, m - 0.9, h), at(u, m, under(0) - 0.1), along, 0.14, 0.14, INNER); beam(s, at(u, m + 0.9, h), at(u, m, under(0) - 0.1), along, 0.14, 0.14, INNER);
    for (const half of k < bays ? [0, 0.5] : [0]) for (const side of [-1, 1]) beam(s, at(u + half * bay, m, under(0)), at(u + half * bay, m + side * 5.35, under(5.35) + 0.04), along, half ? 0.13 : 0.2, half ? 0.16 : 0.22, half ? DARK : INNER);
    if (k % 2 && k < bays - 1) for (const v of [-1.2, 0, 1.2]) flag(s, (q, z, f) => at(u + f, m + v + q, h - 0.15 - z));
  }
  for (const v of [-3, -1, 1, 3]) for (let u = first; u < last - 1; u += 4) { const w = Math.min(last, u + 4); beam(s, at(u, v, level(u) - d.thick - 0.2), at(w, v, level(w) - d.thick - 0.2), over, 0.3, 0.42, DARK); }
  yield* pace.rest();

  for (const { p, u, wide } of water) {
    if (wide > 2.4) { trestle(u); yield* pace.rest(); continue; }
    // At the station end the pier is of stone.
    const xz = Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2], p[i * 2 + 1]]), c = xz.reduce((a, b) => [a[0] + b[0] / xz.length, a[1] + b[1] / xz.length], [0, 0]), y = level(u) - d.thick, foot = 387;
    xz.forEach(([x, z], i) => { const [q, r] = xz[(i + 1) % xz.length]; for (let h = foot; h < y; h += 0.5) face(s, [c[0], h, c[1]], [x, h, z], [q, h, r], [q, Math.min(y, h + 0.5), r], [x, Math.min(y, h + 0.5), z], mix(STONE, OLD, rnd() * 0.35)); });
  }
  masonry(s, at, first - 1.5, first + 3.2, -4.3, 4.5, 387, u => level(u) - d.thick - 0.02, rnd);

  /** Two rows of posts across the bridge, held by beams and crosses, with struts to both sides that carry the deck. */
  function trestle(u: number) {
    const foot = 387.2, head = level(u) - below - 0.15, low = 390.6, high = 392.1, tone = () => mix(OLD, INNER, rnd() * 0.5, 0.75 + rnd() * 0.35);
    for (const r of [-1.35, 1.35]) {
      const out = Math.sign(r), lean = (v: number, y: number) => v * (1 - 0.14 * (y - foot) / (head - foot));
      for (const v of [5.5, 4.5, 3.4, 2.3, -1.9, -3, -4.1, -5.1]) beam(s, at(u + r * 1.12, v, foot), at(u + r, lean(v, head), head), along, 0.29, 0.29, tone());
      // Outermost posts lean against the boarding and go up nearly to the eaves.
      for (const v of [6.4, -6]) { const e = edges(u)[v < 0 ? 0 : 1] + Math.sign(v) * 0.24; beam(s, at(u + r * 1.12, v, foot), at(u + r, e, level(u) + (r < 0 ? 0.95 : -0.6)), along, 0.24, 0.24, tone()); }
      for (const y of [low, high]) beam(s, at(u + r + out * 0.2, lean(6.1, y), y), at(u + r + out * 0.2, lean(-5.7, y), y), along, 0.16, 0.26, tone(), true);
      for (const [a, b] of [[5.7, 2.2], [-5.4, -1.8]]) { beam(s, at(u + r + out * 0.3, a, low - 0.1), at(u + r + out * 0.3, b, 388.3), along, 0.12, 0.22, tone()); beam(s, at(u + r + out * 0.22, a * 0.9, low), at(u + r + out * 0.22, b, high + 0.7), along, 0.12, 0.2, tone()); }
      beam(s, at(u + r, 4.4, head), at(u + r, -4.4, head), along, 0.3, 0.34, DARK, true);
      for (const v of [3.4, 0.2, -3.2]) for (const [reach, start] of [[3.2, high], [4.8, 391.4], [6.4, low]]) beam(s, at(u + r, v, start), at(u + out * reach, v, level(u + out * reach) - d.thick - 0.45), over, 0.22, 0.24, tone());
    }
    for (const y of [low, high]) for (const v of [4.6, 2.2, -1.9, -4.2]) beam(s, at(u - 1.7, v, y + 0.24), at(u + 1.7, v, y + 0.24), over, 0.2, 0.22, tone(), true);
  }
}

/** Swiss flag of 80 cm, seen from both sides. `at` takes metres to the right, down and forward. */
function flag(s: Strips, at: (across: number, down: number, forward: number) => P) {
  const red = paint(0xc8202a), white = paint(0xf2f0ea), rect = (x0: number, x1: number, y0: number, y1: number, f: number, c: THREE.Color) => { for (const k of [-1, 1]) face(s, at((x0 + x1) / 2, (y0 + y1) / 2, 0), at(x0, y0, f * k), at(x1, y0, f * k), at(x1, y1, f * k), at(x0, y1, f * k), c); };
  rect(-0.4, 0.4, 0, 0.8, 0.004, red); rect(-0.25, 0.25, 0.32, 0.48, 0.012, white); rect(-0.08, 0.08, 0.15, 0.65, 0.012, white);
}

/** Abutment of large, uneven blocks of light stone. */
function masonry(s: Strips, at: (u: number, v: number, y: number) => P, u0: number, u1: number, v0: number, v1: number, foot: number, top: (u: number) => number, rnd: () => number) {
  const mid = at((u0 + u1) / 2, (v0 + v1) / 2, foot + 3), sides: [number, number, number, number][] = [[u0, v1, u1, v1], [u1, v1, u1, v0], [u1, v0, u0, v0]], joint = paint(0x8a8069);
  for (const [a, b, c, d] of sides) {
    const long = Math.hypot(c - a, d - b), p = (k: number, y: number) => { const u = a + (c - a) * k; return at(u, b + (d - b) * k, Math.min(y, top(u))); };
    for (let y = foot, row = 0; y < top(a); y += 0.48, row++) for (let k = row % 2 ? -0.4 / long : 0; k < 1;) {
      const e = Math.min(1, k + (0.7 + rnd() * 0.7) / long), f = Math.max(0, k), g = 0.03 / long; k = e;
      face(s, mid, p(f, y), p(e, y), p(e, y + 0.48), p(f, y + 0.48), joint);
      const q = (h: number, z: number): P => { const [x, yy, zz] = p(h, z), l = Math.hypot(x - mid[0], zz - mid[2]); return [x + (x - mid[0]) / l * 0.03, yy, zz + (zz - mid[2]) / l * 0.03]; };
      face(s, mid, q(f + g, y + 0.03), q(e - g, y + 0.03), q(e - g, y + 0.45), q(f + g, y + 0.45), mix(STONE, OLD, rnd() * 0.3, 0.92 + rnd() * 0.16));
    }
  }
}

/** Tiles of the bridge; the aerial photo has them washed out. */
export const OLD_TILES = 0x655248;

/** Middle of the Stadtturm; its sides point nearly to the four winds. */
const TOWER = { x: -49.25, z: 97.13, turn: -0.0177 };

/** Numbers within `tile.buildings` of the houses that this file draws instead. */
export function taken(tile: Tile): Set<number> {
  const out = new Set<number>(), look = (ids: Uint16Array, pos: Int16Array) => {
    for (let i = 0; i < ids.length; i += 3) {
      const id = ids[i] & 0x7fff; if (out.has(id) || tile.buildings[id][2] !== 6) continue;
      if (Math.hypot(tile.cx + pos[i * 3] * 0.05 - TOWER.x, tile.cz + pos[i * 3 + 2] * 0.05 - TOWER.z) < 8) out.add(id);
    }
  };
  if (Math.abs(tile.cx - TOWER.x) < 140 && Math.abs(tile.cz - TOWER.z) < 140) { look(tile.wallId, tile.wallPos); look(tile.roofId, tile.roofPos); }
  return out;
}

/** The Stadtturm and the turret at the bridge head: always there, like the houses of the old town. */
export class Landmarks {
  readonly group = new THREE.Group();

  constructor(world: World) {
    const s = new Strips(TOWER.x, TOWER.z), solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.tower(s, world.terrain(TOWER.x + 6, TOWER.z + 6)); this.turret(s);
    const mesh = new THREE.Mesh(s.build(), solid); mesh.position.set(TOWER.x, 0, TOWER.z); mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh, ...this.clocks());
  }

  private tower(s: Strips, ground: number) {
    const cos = Math.cos(TOWER.turn), sin = Math.sin(TOWER.turn), axis: P = [TOWER.x, 0, TOWER.z];
    const at = (x: number, y: number, z: number): P => [TOWER.x + x * cos - z * sin, y, TOWER.z + x * sin + z * cos];
    const white = paint(0xece8df), stone = paint(0xb7b0a2), dark = paint(0x2b2d30), edge = paint(0x6e6a63), rnd = random(3);
    /** Point on side `k`: metres to the right of its middle, height, distance from the axis. */
    const on = (k: number, a: number, y: number, out: number): P => { const [x, z] = [[a, out], [out, -a], [-a, -out], [-out, a]][k]; return at(x, y, z); };
    const sides = (r0: number, y0: number, r1: number, y1: number, c: THREE.Color) => { for (let k = 0; k < 4; k++) face(s, [axis[0], (y0 + y1) / 2 - (r0 - r1) * 9, axis[2]], on(k, -r0, y0, r0), on(k, r0, y0, r0), on(k, r1, y1, r1), on(k, -r1, y1, r1), c); };
    const band = (y: number, r: number, h: number, c: THREE.Color) => { sides(r, y, r, y + h, c); for (const [q, f] of [[y, 1], [y + h, -1]]) for (let k = 0; k < 4; k++) face(s, [axis[0], y + h / 2, axis[2]], on(k, -r, q, r), on(k, r, q, r), on(k, 0, q + f * 0, 0), on(k, 0, q, 0), c); };
    // The survey has a low block around the foot; no photo shows it, so it stays a plain plinth.
    sides(4.55, ground - 3, 4.55, 401.3, stone); band(401.28, 4.63, 0.12, edge); sides(4.63, 401.4, 3.28, 401.48, stone);
    sides(3.28, 401.3, 3.28, 416.7, white); band(416.68, 3.38, 0.16, stone); sides(3.2, 416.8, 3.2, 421.45, white);
    band(421.42, 3.34, 0.12, stone); band(421.54, 3.46, 0.12, edge); sides(3.1, 421.6, 3.1, 426.35, white);
    for (let k = 0; k < 4; k++) {
      const panel = (pts: number[][], out: number, c: THREE.Color) => { for (let i = 1; i + 1 < pts.length; i++) face(s, axisAt(pts[0][1]), on(k, pts[0][0], pts[0][1], out), on(k, pts[i][0], pts[i][1], out), on(k, pts[i + 1][0], pts[i + 1][1], out), on(k, pts[i + 1][0], pts[i + 1][1], out), c); };
      const axisAt = (y: number): P => [axis[0], y, axis[2]];
      const pointed = (w: number, y0: number, y1: number) => { const spring = y1 - w * 0.95, out = [[-w / 2, y0], [w / 2, y0]]; for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 3; out.push([w * (Math.cos(a) - 0.5), spring + w * Math.sin(a) * 1.09]); } for (let i = 4; i >= 0; i--) { const a = i / 5 * Math.PI / 3; out.push([-w * (Math.cos(a) - 0.5), spring + w * Math.sin(a) * 1.09]); } return out; };
      // Gothic window with lead glass, a slit further down.
      panel(pointed(1.62, 417.2, 420.75), 3.225, stone); panel(pointed(1.14, 417.45, 420.42), 3.245, dark);
      const lead = paint(0x5f7480); for (const x of [-0.28, 0.28]) panel([[x - 0.17, 417.6], [x + 0.17, 417.6], [x + 0.17, 419.2], [x, 419.55], [x - 0.17, 419.2]], 3.255, lead); panel([[0, 419.45], [0.17, 419.7], [0, 420], [-0.17, 419.7]], 3.255, lead);
      panel([[-0.35, 409.9], [0.35, 409.9], [0.35, 411.5], [-0.35, 411.5]], 3.3, stone); panel([[-0.2, 410.05], [0.2, 410.05], [0.2, 411.35], [-0.2, 411.35]], 3.31, dark);
      // Louvres of the bell chamber.
      panel([[-0.78, 422.3], [0.78, 422.3], [0.78, 424.75], [-0.78, 424.75]], 3.125, stone); panel([[-0.55, 422.45], [0.55, 422.45], [0.55, 424.62], [-0.55, 424.62]], 3.14, dark);
      for (let y = 422.6; y < 424.5; y += 0.27) { const c = paint(0x9a958a); face(s, axisAt(y - 1), on(k, -0.55, y, 3.22), on(k, 0.55, y, 3.22), on(k, 0.55, y + 0.13, 3.14), on(k, -0.55, y + 0.13, 3.14), c); }
      // Gable with the clock, its roof running back into the dome.
      panel([[-3.1, 426.3], [3.1, 426.3], [0, 428.05]], 3.1, white);
      for (const e of [-1, 1]) {
        const c = paint(0x59665f), from = [e * 3.55, 426.12], to = [0, 428.2];
        face(s, axisAt(420), on(k, from[0], from[1], 3.42), on(k, to[0], to[1], 3.42), on(k, to[0], to[1], 0.4), on(k, from[0], from[1], 2.6), c);
        face(s, axisAt(440), on(k, from[0], from[1] - 0.03, 3.42), on(k, to[0], to[1] - 0.03, 3.42), on(k, to[0], to[1] - 0.03, 3), on(k, from[0], from[1] - 0.03, 3), edge);
        face(s, axisAt(426), on(k, from[0], from[1] - 0.17, 3.42), on(k, to[0], to[1] - 0.17, 3.42), on(k, to[0], to[1], 3.42), on(k, from[0], from[1], 3.42), edge);
        // Small stone balls at the ends of the cornice.
        const b = new THREE.IcosahedronGeometry(0.2, 1).getAttribute('position'), o = on(k, e * 3.15, 421.95, 3.15);
        if (e > 0) for (let i = 0; i < b.count; i += 3) { const v = [0, 1, 2].map(j => [o[0] + b.getX(i + j), o[1] + b.getY(i + j), o[2] + b.getZ(i + j)]); s.quad(v[0], v[1], v[2], v[2], stone); }
      }
    }
    const turn = (profile: [r: number, y: number][], n: number, color: (i: number, j: number) => THREE.Color) => {
      for (let j = 0; j + 1 < profile.length; j++) for (let i = 0; i < n; i++) {
        const [r, y] = profile[j], [q, z] = profile[j + 1], a = (i + 0.5) / n * Math.PI * 2, b = (i + 1.5) / n * Math.PI * 2;
        face(s, [axis[0], y - (r - q) * 2, axis[2]], at(Math.sin(a) * r, y, Math.cos(a) * r), at(Math.sin(b) * r, y, Math.cos(b) * r), at(Math.sin(b) * q, z, Math.cos(b) * q), at(Math.sin(a) * q, z, Math.cos(a) * q), color(i, j));
      }
    };
    // Copper: green with brown and dark streaks from top to bottom.
    const streaks = Array.from({ length: 48 }, () => rnd()), copper = (i: number, j: number) => mix(paint(0x769b8e), paint(streaks[i % 48] > 0.8 ? 0x75644e : 0x4c6a62), streaks[i * 7 % 48] * 0.5 + (streaks[i % 48] > 0.8 ? 0.25 : 0) + (j < 3 ? 0.1 : 0), i % 3 ? 1 : 0.86);
    turn([[2.8, 426], [3, 427.5], [3.09, 428.15], [2.98, 428.85], [2.62, 429.65], [2.08, 430.4], [1.58, 430.9], [1.46, 431.06]], 24, copper);
    const post = paint(0x565049);
    turn([[1.46, 431], [1.4, 433.6]], 8, () => post); turn([[1.4, 433.42], [1.78, 433.5], [1.78, 433.64]], 16, () => edge);
    for (let i = 0; i < 8; i++) {
      const a = (i + 1) / 8 * Math.PI * 2, r = 1.34, p = (w: number, y: number): P => at(Math.sin(a) * r + Math.cos(a) * w, y, Math.cos(a) * r - Math.sin(a) * w), inner: P = [axis[0], 432, axis[2]];
      face(s, inner, p(-0.31, 431.5), p(0.31, 431.5), p(0.31, 432.75), p(-0.31, 432.75), dark); face(s, inner, p(-0.31, 432.75), p(0.31, 432.75), p(0.17, 433.08), p(-0.17, 433.08), dark);
    }
    turn([[1.8, 433.62], [1.52, 434.1], [1.36, 434.7], [1.16, 435.3], [0.82, 435.95], [0.46, 436.6], [0.26, 437.5], [0.13, 438.7], [0.09, 439.5]], 16, copper);
    turn([[0.05, 439.35], [0.24, 439.5], [0.31, 439.68], [0.24, 439.88], [0.04, 440]], 10, () => paint(0xa88a4a));
    // Wrought iron cross with scrolls, weathercock on top.
    const iron = paint(0x33352f), bar = (a: [number, number], b: [number, number], w = 0.08) => beam(s, at(a[0], a[1], 0), at(b[0], b[1], 0), [-sin, cos], w, w, iron);
    bar([0, 439.9], [0, 444.3], 0.09); bar([-1.15, 441.65], [1.15, 441.65]);
    for (const e of [-1, 1]) { for (const x of [0.55, 0.95]) bar([e * x, 441.35], [e * x, 441.95], 0.12); bar([e * 0.12, 441.1], [e * 0.5, 441.6]); bar([e * 0.12, 442.2], [e * 0.5, 441.7]); bar([-0.28, 441.65 + e * 0.85], [0.28, 441.65 + e * 0.85], 0.12); bar([-0.2, 441.65 + e * 1.25], [0.2, 441.65 + e * 1.25], 0.1); }
    bar([0, 443.85], [0.5, 444.05], 0.14); bar([0.45, 443.95], [0.6, 444.3], 0.1);
  }

  /** White round turret beside the bridge head; its pointed roof is in the survey. */
  private turret(s: Strips) {
    const x = 5.95, z = 94.92, white = paint(0xe9e5dc), n = 14, rnd = random(5), ring = (r: number, y0: number, y1: number, c: () => THREE.Color, r1 = r) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; face(s, [x, y0 - (r - r1), z], [x + Math.sin(a) * r, y0, z + Math.cos(a) * r], [x + Math.sin(b) * r, y0, z + Math.cos(b) * r], [x + Math.sin(b) * r1, y1, z + Math.cos(b) * r1], [x + Math.sin(a) * r1, y1, z + Math.cos(a) * r1], c()); } };
    for (let y = 387; y < 394.6; y += 0.5) ring(1.2, y, y + 0.5, () => mix(STONE, OLD, rnd() * 0.3, 0.92 + rnd() * 0.16));
    ring(1.27, 394.5, 394.75, () => STONE); ring(1.1, 394.7, 397.8, () => white);
    ring(0.05, 400.2, 400.55, () => paint(0x6f8f83)); ring(0.05, 400.5, 400.66, () => paint(0x7fa596), 0.14); ring(0.14, 400.66, 400.85, () => paint(0x7fa596), 0.02);
    for (const a of [0.55, 2.4]) { const p = (w: number, y: number, r = 1.13): P => [x + Math.sin(a) * r + Math.cos(a) * w, y, z + Math.cos(a) * r - Math.sin(a) * w]; face(s, [x, 396.8, z], p(-0.28, 396.45), p(0.28, 396.45), p(0.28, 397.15), p(-0.28, 397.15), STONE); face(s, [x, 396.8, z], p(-0.19, 396.54, 1.15), p(0.19, 396.54, 1.15), p(0.19, 397.06, 1.15), p(-0.19, 397.06, 1.15), paint(0x2a2d31)); }
  }

  /** Dials: black with golden numerals, lit at night. */
  private clocks(): THREE.Mesh[] {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, disc = (r: number, f: string) => { g.fillStyle = f; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); };
    disc(127, '#b9933f'); disc(121, '#1b1d20'); disc(72, '#b9933f'); disc(69, '#8f8a7c'); g.translate(128, 128); g.fillStyle = '#2b2d30'; for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -42, 11, 21, 0, 0, 7); g.fill(); } g.fillStyle = '#d8b45a'; g.font = '600 38px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { g.save(); g.rotate(i * Math.PI / 6); g.scale(0.72, 1); g.fillText(t, 0, -95); g.restore(); });
    for (const [a, l, w] of [[10.15 / 12, 66, 13], [9 / 60, 104, 9]]) { g.save(); g.rotate(a * Math.PI * 2); g.fillStyle = '#1b1d20'; g.fillRect(-w / 2 - 2, -l - 2, w + 4, l + 16); g.fillStyle = '#d8b45a'; g.fillRect(-w / 2, -l, w, l + 12); g.restore(); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffe2a8, emissiveIntensity: 0, roughness: 0.6 }), disk = new THREE.CircleGeometry(1.38, 32);
    return [0, 1, 2, 3].map(k => { const a = k * Math.PI / 2 - TOWER.turn, mesh = new THREE.Mesh(disk, m); mesh.position.set(TOWER.x + Math.sin(a) * 3.16, 426.15, TOWER.z + Math.cos(a) * 3.16); mesh.rotation.y = a; mesh.onBeforeRender = () => { m.emissiveIntensity = light.night.value * 0.9; }; return mesh; });
  }
}
