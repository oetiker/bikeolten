/**
 * The two landmarks at the river, drawn piece by piece: the Alte Brücke, a covered timber bridge, and the Stadtturm.
 * Outline, deck height, piers and roof of the bridge and plan and heights of the tower are surveyed (swisstopo). What stands between them is
 * read from photos: boarding, trestles, frames inside, windows, cornices and clocks of the tower, spire (heights to about 0.3 m).
 */
import * as THREE from 'three';
import { light } from './glass';
import { Strips, random, type Pace } from './kit';
import { TILE, type Tile } from './tile';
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

const BITS = TILE * 2;
/** Café on the square: tubs with bushes, folded parasols. */
const TUBS = [[-39.7, 88.9], [-37.9, 85.3]] as const, SHADES = [[-41.2, 90.4], [-38.8, 87.1]] as const;
const flat = (p: P): [number, number] => [p[0], p[2]];
/** Half circle, open below. */
const arc2 = (a: number, y: number, r: number) => Array.from({ length: 9 }, (_, i) => [a + Math.cos(i / 8 * Math.PI) * r, y + Math.sin(i / 8 * Math.PI) * r]);

/** Marks the whole plinth, the fountain and the café things as solid; the survey stops half a metre short of the edge. */
export function guard(t: Tile) {
  if (Math.abs(t.x0 + TILE / 2 - TOWER.x) > TILE / 2 + 20 || Math.abs(t.z0 + TILE / 2 - TOWER.z) > TILE / 2 + 20) return;
  // The fountain of the town data stands where the trough of the tower is drawn.
  if (t.objects.fountain) t.objects.fountain = t.objects.fountain.filter(([x, , z]) => Math.hypot(x - TOWER.x, z - TOWER.z) > 8);
  const cos = Math.cos(TOWER.turn), sin = Math.sin(TOWER.turn), near = (x: number, z: number, list: readonly (readonly [number, number])[], r: number) => list.some(([a, b]) => Math.hypot(a - x, b - z) < r);
  for (let r = 0; r < BITS; r++) for (let c = 0; c < BITS; c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, dx = x - TOWER.x, dz = z - TOWER.z; if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
    const u = dx * cos + dz * sin, v = dz * cos - dx * sin, within = (a: number, b: number, e: number, f: number) => u > a - 0.15 && u < b + 0.15 && v > e - 0.15 && v < f + 0.15;
    if (within(-4.6, 4.6, -4.6, 4.6) || within(4.5, 5.45, -1.6, 1.4) || within(4.5, 5.3, -3.1, -2.4) || within(4.5, 5.3, 2.2, 2.9) || within(-4.95, -4.5, -1.05, 1.25) || near(x, z, TUBS, 0.45) || near(x, z, SHADES, 0.36)) t.solid[r * (BITS / 8) + (c >> 3)] |= 1 << (c & 7);
  }
}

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

  constructor(private world: World) {
    const s = new Strips(TOWER.x, TOWER.z), solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    // Floodlight of the tower at night: cool white from below, strongest above the stone part, gone at the dome. Only a glow in the material, no lamp.
    solid.onBeforeCompile = m => {
      m.uniforms.night = light.night;
      m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFlood;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vFlood = step(length(position.xz), 7.) * smoothstep(400.6, 402., position.y) * mix(.3, 1., smoothstep(404., 412.5, position.y)) * mix(1., .42, smoothstep(414., 422., position.y)) * mix(1., .07, smoothstep(424., 429., position.y)) * (.7 + .3 * dot(normal, normalize(vec3(-1., 0., .35))));`);
      m.fragmentShader = m.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFlood; uniform float night;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.88, .96, 1.) * vFlood * night * night * .4;');
    };
    this.tower(s); this.turret(s);
    const mesh = new THREE.Mesh(s.build(), solid); mesh.position.set(TOWER.x, 0, TOWER.z); mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh, ...this.clocks());
  }

  private tower(s: Strips) {
    const cos = Math.cos(TOWER.turn), sin = Math.sin(TOWER.turn), axis: P = [TOWER.x, 0, TOWER.z];
    const at = (x: number, y: number, z: number): P => [TOWER.x + x * cos - z * sin, y, TOWER.z + x * sin + z * cos];
    const white = paint(0xeeebe4), stone = paint(0xb7b0a2), frame = paint(0xc9c6bc), dark = paint(0x24262b), edge = paint(0x6e6a63), joint = paint(0x9a9588), rnd = random(3);
    /** Point on side `k` (south, east, north, west): metres to the right of its middle, height, distance from the axis. */
    const on = (k: number, a: number, y: number, out: number): P => { const [x, z] = [[a, out], [out, -a], [-a, -out], [-out, a]][k]; return at(x, y, z); };
    const axisAt = (y: number): P => [axis[0], y, axis[2]];
    const panel = (k: number, pts: number[][], out: number, c: THREE.Color) => { for (let i = 1; i + 1 < pts.length; i += 2) { const e = pts[Math.min(i + 2, pts.length - 1)]; face(s, axisAt(pts[0][1]), on(k, pts[0][0], pts[0][1], out), on(k, pts[i][0], pts[i][1], out), on(k, pts[i + 1][0], pts[i + 1][1], out), on(k, e[0], e[1], out), c); } };
    /** Flat strip along points on a side, for tracery and frames. */
    const strip = (k: number, pts: number[][], w: number, out: number, c: THREE.Color) => { for (let i = 0; i + 1 < pts.length; i++) { const [p, q] = [pts[i], pts[i + 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = (q[1] - p[1]) / l * w / 2, v = -(q[0] - p[0]) / l * w / 2; face(s, axisAt(p[1]), on(k, p[0] - u, p[1] - v, out), on(k, q[0] - u, q[1] - v, out), on(k, q[0] + u, q[1] + v, out), on(k, p[0] + u, p[1] + v, out), c); } };
    const ledge = (k: number, y: number, r: number, h: number, back: number, c = edge) => {
      face(s, axisAt(y), on(k, -r, y, r), on(k, r, y, r), on(k, r, y + h, r), on(k, -r, y + h, r), c);
      face(s, axisAt(y - 9), on(k, -r, y + h, r), on(k, r, y + h, r), on(k, back, y + h + 0.05, back), on(k, -back, y + h + 0.05, back), c); face(s, axisAt(y + 99), on(k, -r, y, r), on(k, r, y, r), on(k, back, y, back), on(k, -back, y, back), c);
      for (const e of [-1, 1]) face(s, on(k, 0, y, back), on(k, e * r, y, r), on(k, e * r, y + h, r), on(k, e * back, y + h, back), on(k, e * back, y, back), c);
    };
    /** An opening `w` wide between y0 and y1; with `spring` it ends in a pointed arch. */
    interface Hole { a: number; w: number; y0: number; y1: number; spring?: number }
    const half = (o: Hole, y: number, more = 0) => { const w = o.w / 2 + more; if (o.spring === undefined || y <= o.spring) return w; const q = (y - o.spring) / (o.y1 + more * 1.6 - o.spring) * w * Math.sqrt(3); return Math.max(0, Math.sqrt(Math.max(0, 4 * w * w - q * q)) - w); };
    const levels = (o: Hole, more = 0) => [o.y0, ...(o.spring === undefined ? [o.y1] : [0, 0.3, 0.55, 0.78, 0.92, 1].map(t => o.spring! + (o.y1 + more * 1.6 - o.spring!) * t))];
    const outline = (o: Hole, more = 0) => { const l = levels(o, more), r = l.map(y => [o.a + half(o, y, more), y]), q = l.map(y => [o.a - half(o, y, more), y]).reverse(); return o.spring === undefined ? [...r, ...q] : [...r, ...q.slice(1)]; };
    /** A wall between two heights that leaves its openings free. */
    const wall = (k: number, y0: number, y1: number, r: (y: number) => number, wide: (y: number) => number, holes: Hole[], c: THREE.Color) => {
      const ys = [y0, y1, ...holes.flatMap(o => levels(o))].filter(y => y >= y0 && y <= y1).sort((p, q) => p - q);
      for (let i = 0; i + 1 < ys.length; i++) {
        const [p, q] = [ys[i], ys[i + 1]]; if (q - p < 0.005) continue;
        const o = holes.find(h => h.y0 < (p + q) / 2 && h.y1 > (p + q) / 2), part = (a: number, b: number, d: number, e: number) => face(s, axisAt(p), on(k, a, p, r(p)), on(k, b, p, r(p)), on(k, d, q, r(q)), on(k, e, q, r(q)), c);
        if (!o) part(-wide(p), wide(p), wide(q), -wide(q)); else { part(-wide(p), o.a - half(o, p), o.a - half(o, q), -wide(q)); part(o.a + half(o, p), wide(p), wide(q), o.a + half(o, q)); }
      }
    };
    /** The sides of an opening from the wall at `r0` inwards to `r1`, where it may be narrower. */
    const reveal = (k: number, o: Hole, i: Hole, r0: number | ((y: number) => number), r1: number, c: THREE.Color) => {
      const p = outline(o), q = outline(i), y = (o.y0 + o.y1) / 2, front = typeof r0 === 'number' ? () => r0 : r0; for (let j = 0; j < p.length; j++) { const n = (j + 1) % p.length, m = [(p[j][0] + p[n][0]) / 2, (p[j][1] + p[n][1]) / 2]; face(s, on(k, m[0] * 3 - o.a * 2, m[1] * 3 - y * 2, r1 - 0.5), on(k, p[j][0], p[j][1], front(p[j][1])), on(k, p[n][0], p[n][1], front(p[n][1])), on(k, q[n][0], q[n][1], r1), on(k, q[j][0], q[j][1], r1), c); }
    };
    /** Blue and white waves in the colours of the town, behind an opening. */
    const waves = (k: number, a0: number, a1: number, y0: number, y1: number, out: number, step = 0.46) => {
      const blue = paint(0x2f5f92), pale = paint(0xe4e8ec), n = 4; panel(k, [[a0, y0], [a1, y0], [a1, y1], [a0, y1]], out, pale);
      const w = a1 - a0, rise = (t: number) => t * step * 0.9 + Math.sin(t * Math.PI * 2) * step * 0.14, fit = (y: number) => Math.min(y1, Math.max(y0, y));
      for (let y = y0 - step; y < y1; y += step) for (let i = 0; i < n; i++) { const t = i / n, u = (i + 1) / n, b = step / 2; if (fit(y + rise(u) + b) - fit(y + rise(t)) > 0.01) face(s, axisAt(y), on(k, a0 + t * w, fit(y + rise(t)), out + 0.012), on(k, a0 + u * w, fit(y + rise(u)), out + 0.012), on(k, a0 + u * w, fit(y + rise(u) + b), out + 0.012), on(k, a0 + t * w, fit(y + rise(t) + b), out + 0.012), blue); }
    };
    // Heights and widths from both street photos, solved together with the surveyed ones: ledges at 407.3 and 412.0, sill 416.7, cornice 421.4.
    const shaft = (y: number) => y > 407.36 ? 3.32 : y > 402.1 ? 3.38 + (407.36 - y) * 0.022 : 3.5 + (402.1 - y) * 0.2, foot = 401.35, top = 412;
    const niche: Hole = { a: 0.05, w: 1.8, y0: 401.45, y1: 405.08, spring: 403.7 }, portal: Hole = { a: 0.1, w: 2.1, y0: foot, y1: 405.25, spring: 403.6 }, flag: Hole = { a: 0.05, w: 0.8, y0: 407, y1: 408.85 }, slit: Hole = { a: -0.15, w: 0.34, y0: 408.2, y1: 409.7 };
    const low: Hole[][] = [[], [niche, flag], [slit], [portal]];
    for (let k = 0; k < 4; k++) {
      // Blocks of light grey limestone: rows of even height, on the east side smaller and rougher. Behind them the mortar.
      wall(k, foot, 402.1, shaft, shaft, low[k], joint); wall(k, 402.1, 407.36, shaft, shaft, low[k], joint); wall(k, 407.37, top, shaft, shaft, low[k], joint);
      const rows: number[] = [foot, 401.72, 402.1]; for (let y = 402.1; y < top - 0.05;) { const goal = y < 407.3 ? 407.36 : top, n = Math.max(1, Math.round((goal - y) / (k === 1 ? 0.4 : 0.52))); y += (goal - y) / n * (n > 1 ? 0.86 + rnd() * 0.28 : 1); rows.push(y); }
      for (let i = 0; i + 1 < rows.length; i++) {
        const y0 = rows[i] + 0.018, y1 = rows[i + 1] - 0.018, mid = (y0 + y1) / 2, w = shaft(mid), o = low[k].find(h => h.y1 + (h.spring ? 0.3 : 0.05) > y0 && h.y0 < y1);
        // The arches have a ring of their own, so the blocks may end a little beside the opening.
        const gap = (y: number) => o ? Math.max(half(o, Math.min(y, o.y1 + 0.3), o.spring ? 0.2 : 0.02), 0) : 0;
        for (let a = -w; a < w - 0.05;) {
          let b = Math.min(w, a + (k === 1 ? 0.35 + rnd() * 0.6 : 0.6 + rnd() * 0.8)); if (w - b < 0.3) b = w;
          const low_ = y0 < 403.4, wet = Math.max(0, 1 - Math.abs(mid - 404.6) / 1.8) * (k === 2 ? 0.55 : 0.25), tone = mix(mix(paint(0xdedace), paint(0xbab4a5), rnd()), paint(rnd() > 0.88 ? 0xc0a684 : 0x89857a), rnd() * 0.2 + wet * rnd(), low_ ? 0.96 : 1);
          if (Math.abs(a) > w - 1.2 && low_) tone.lerp(paint(0xa9bfa8), 0.3);
          const l = a === -w ? a : a + 0.016, r = b === w ? b : b - 0.016, put = (p: number, q: number, t: number, u: number) => { if (q - p > 0.03 || t - u > 0.03) face(s, axisAt(y0), on(k, p, y0, shaft(y0) + 0.02), on(k, Math.max(p, q), y0, shaft(y0) + 0.02), on(k, Math.max(u, t), y1, shaft(y1) + 0.02), on(k, u, y1, shaft(y1) + 0.02), tone); };
          const lean = (x: number, y: number) => Math.abs(x) === w ? Math.sign(x) * (shaft(y) + 0.02) : x;
          if (!o) put(lean(l, y0), lean(r, y0), lean(r, y1), lean(l, y1));
          else { const g0 = gap(y0), g1 = gap(y1); if (l < o.a) put(lean(l, y0), Math.min(lean(r, y0), o.a - g0), Math.min(lean(r, y1), o.a - g1), lean(l, y1)); if (r > o.a) put(Math.max(lean(l, y0), o.a + g0), lean(r, y0), lean(r, y1), Math.max(lean(l, y1), o.a + g1)); }
          a = b;
        }
      }
      if (k !== 1) ledge(k, 407.24, 3.46, 0.11, 3.32); ledge(k, 411.93, 3.44, 0.12, 3.26);
      // Rendered walls: the slit of the east side, the small window of the north side, a Gothic window on each.
      const small: Hole[] = k === 1 ? [{ a: 0.05, w: 0.2, y0: 414.2, y1: 414.68 }] : k === 2 ? [{ a: -0.1, w: 0.52, y0: 412.75, y1: 414.45 }] : [], gothic: Hole = { a: 0, w: 1.76, y0: 417.05, y1: 420.5, spring: 419.15 }, light_: Hole = { a: 0, w: 1.2, y0: 417.25, y1: 420.05, spring: 419 };
      wall(k, 412.05, 416.72, () => 3.26, () => 3.26, small, white); ledge(k, 416.7, 3.38, 0.13, 3.2); wall(k, 416.8, 421.45, () => 3.2, () => 3.2, [gothic], white);
      for (const o of small) { const i = { ...o, w: o.w * 0.7 }; reveal(k, o, i, 3.26, 3.08, frame); panel(k, outline(i), 3.08, dark); strip(k, [...outline(o, 0.05), outline(o, 0.05)[0]], 0.1, 3.27, frame); }
      reveal(k, gothic, light_, 3.2, 2.88, frame); panel(k, outline(light_), 2.8, dark); strip(k, outline(gothic, 0.05), 0.12, 3.212, frame);
      if (k) for (const e of [-1, 1]) waves(k, e < 0 ? -0.56 : 0.07, e < 0 ? -0.07 : 0.56, 417.27, 418.95, 2.82);
      const rib = paint(0xd6d3c9), arc = (a: number, y: number, r: number, from: number, to: number, n = 4) => Array.from({ length: n + 1 }, (_, i) => { const t = (from + (to - from) * i / n) * Math.PI; return [a + Math.cos(t) * r, y + Math.sin(t) * r]; });
      strip(k, [[0, 417.25], [0, 419.35]], 0.11, 2.9, rib); for (const e of [-1, 1]) { strip(k, [[e * 0.57, 417.25], [e * 0.57, 419]], 0.08, 2.9, rib); strip(k, [[e * 0.57, 418.85], [e * 0.48, 419.12], [e * 0.3, 419.32], [e * 0.1, 419.1], [0, 418.85]], 0.09, 2.9, rib); strip(k, arc(e * 0.17, 419.48, 0.15, 0, 2, 6), 0.07, 2.9, rib); }
      strip(k, arc(0, 419.76, 0.14, 0, 2, 6), 0.07, 2.9, rib);
      // Cornice, and the bell chamber whose corners are cut off; corbels bring them back under the eaves.
      ledge(k, 421.42, 3.34, 0.12, 3.1, stone); ledge(k, 421.54, 3.46, 0.12, 3, edge);
      const cut = 2.2, bell: Hole = { a: 0, w: 1.14, y0: 422.4, y1: 424.6 }, back: Hole = { ...bell };
      wall(k, 421.6, 425.3, () => 3.1, () => cut, [bell], white); wall(k, 425.3, 425.85, () => 3.1, y => cut + (y - 425.3) / 0.55 * 0.9, [], white); wall(k, 425.85, 426.35, () => 3.1, () => 3.1, [], white);
      const next = (k + 1) % 4; face(s, axisAt(423), on(k, cut, 421.6, 3.1), on(next, -cut, 421.6, 3.1), on(next, -cut, 425.3, 3.1), on(k, cut, 425.3, 3.1), white); face(s, axisAt(428), on(k, cut, 425.3, 3.1), on(next, -cut, 425.3, 3.1), on(k, 3.1, 425.85, 3.1), on(k, 3.1, 425.85, 3.1), white);
      // Dark blue louvres in a stone frame with an ear on each side.
      reveal(k, bell, back, 3.1, 2.95, frame); panel(k, outline(back), 2.95, paint(0x10131f)); const slat = paint(0x27376b);
      for (let y = 422.44; y < 424.45; y += 0.24) face(s, axisAt(y - 1), on(k, -0.57, y, 3.08), on(k, 0.57, y, 3.08), on(k, 0.57, y + 0.15, 2.97), on(k, -0.57, y + 0.15, 2.97), slat);
      for (const e of [-1, 1]) { strip(k, [[e * 0.68, 422.2], [e * 0.68, 424.75]], 0.2, 3.115, frame); strip(k, arc(e * 0.78, 423.55, 0.34, e > 0 ? -0.5 : 0.5, e > 0 ? 0.5 : 1.5), 0.13, 3.115, frame); } strip(k, [[-0.9, 422.3], [0.9, 422.3]], 0.18, 3.12, frame);
      // Gable with the clock, its roof running back into the dome.
      panel(k, [[-3.1, 426.3], [3.1, 426.3], [0, 428.05]], 3.1, white);
      for (const e of [-1, 1]) {
        const c = paint(0x59665f), from = [e * 3.55, 426.12], to = [0, 428.2];
        face(s, axisAt(420), on(k, from[0], from[1], 3.42), on(k, to[0], to[1], 3.42), on(k, to[0], to[1], 0.4), on(k, from[0], from[1], 2.6), c);
        face(s, axisAt(440), on(k, from[0], from[1] - 0.03, 3.42), on(k, to[0], to[1] - 0.03, 3.42), on(k, to[0], to[1] - 0.03, 3), on(k, from[0], from[1] - 0.03, 3), edge);
        face(s, axisAt(426), on(k, from[0], from[1] - 0.17, 3.42), on(k, to[0], to[1] - 0.17, 3.42), on(k, to[0], to[1], 3.42), on(k, from[0], from[1], 3.42), edge);
        // Small stone balls at the ends of the cornice.
        const b = new THREE.IcosahedronGeometry(0.2, 1).getAttribute('position'), o = on(k, e * 3.15, 421.95, 3.15);
        if (e > 0) for (let i = 0; i < b.count; i += 3) { const v = [0, 1, 2].map(j => [o[0] + b.getX(i + j), o[1] + b.getY(i + j), o[2] + b.getZ(i + j)]); s.quad(v[0], v[1], v[2], v[2], stone); }
      }
      // Upturned copper spout at the corner of the eaves.
      const spout = paint(0x4f7a6c), lip = (d: number, a: number, y: number): P => { const [x, z] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k]; return at(x * d + z * a, y, z * d - x * a); };
      face(s, axisAt(420), lip(2.95, 0.3, 426.12), lip(3.72, 0.13, 426.24), lip(3.72, -0.13, 426.24), lip(2.95, -0.3, 426.12), spout); face(s, axisAt(440), lip(2.95, 0.3, 425.95), lip(3.72, 0.13, 426.1), lip(3.72, -0.13, 426.1), lip(2.95, -0.3, 425.95), spout);
      for (const e of [-1, 1]) face(s, lip(3, 0, 426), lip(2.95, e * 0.3, 425.95), lip(3.72, e * 0.13, 426.1), lip(3.72, e * 0.13, 426.24), lip(2.95, e * 0.3, 426.12), spout); face(s, axisAt(426), lip(3.72, 0.13, 426.1), lip(3.72, -0.13, 426.1), lip(3.72, -0.13, 426.24), lip(3.72, 0.13, 426.24), spout);
    }

    // Openings of the stone part. East: niche with light render and a plate, window with the town colours. North: slit. West: portal.
    const ring = (k: number, o: Hole, out: number, c: THREE.Color) => { const p = outline(o), q = outline(o, 0.24); for (let i = 0; i + 1 < p.length; i++) if (p[i][1] > o.y0 || p[i + 1][1] > o.y0) face(s, axisAt(p[i][1]), on(k, p[i][0], p[i][1], out + shaft(p[i][1])), on(k, p[i + 1][0], p[i + 1][1], out + shaft(p[i + 1][1])), on(k, q[i + 1][0], q[i + 1][1], out + shaft(q[i + 1][1])), on(k, q[i][0], q[i][1], out + shaft(q[i][1])), mix(c, joint, rnd() * 0.35)); };
    const cream = paint(0xe9e3d6), jamb = paint(0xb4aea0); ring(1, niche, 0.035, jamb); reveal(1, niche, niche, shaft, 3.22, jamb); panel(1, outline(niche), 3.22, cream);
    panel(1, [[-0.5, 402.02], [0.6, 402.02], [0.6, 402.78], [-0.5, 402.78]], 3.25, paint(0xc3ab94)); strip(1, [[-0.55, 402.82], [0.65, 402.82]], 0.07, 3.27, jamb);
    reveal(1, flag, flag, shaft, 3.02, jamb); waves(1, -0.35, 0.45, 407, 408.85, 3.02, 0.62); reveal(2, slit, { ...slit, w: 0.16 }, shaft, 3.05, jamb); panel(2, outline({ ...slit, w: 0.16 }), 3.05, dark);
    const inner: Hole = { ...portal, w: 1.74, y1: 405, spring: 403.6 }, door: Hole = { ...portal, w: 1.5, y1: 404.8, spring: 403.55 }, wood = paint(0x3f2f25);
    ring(3, portal, 0.05, stone); reveal(3, portal, inner, shaft, 3.3, frame); reveal(3, inner, { ...inner, w: 1.72 }, 3.3, 3.12, joint); reveal(3, { ...inner, w: 1.72 }, door, 3.12, 3.02, frame); reveal(3, door, door, 3.02, 2.45, joint); panel(3, outline(door), 2.45, wood);
    strip(3, [[-0.65, 403.5], [0.85, 403.5]], 0.12, 2.5, dark); strip(3, [[0.1, foot], [0.1, 403.5]], 0.05, 2.47, dark);

    // Plinth: a low wall of blocks under a slope of greenish copper. On the west side steps lead through it to the portal.
    const R = 4.55, rim = 401, gapw = 1.15, green = paint(0xa9bba6), base = 398;
    for (let k = 0; k < 4; k++) {
      const parts = k === 3 ? [[-R, portal.a - gapw], [portal.a + gapw, R]] : [[-R, R]];
      for (const [a, b] of parts) {
        face(s, axisAt(400), on(k, a, base, R - 0.02), on(k, b, base, R - 0.02), on(k, b, rim, R - 0.02), on(k, a, rim, R - 0.02), joint);
        for (let i = 0, y = 398.9; y < rim - 0.05; i++, y += 0.525) for (let u = a; u < b - 0.05;) { let e = Math.min(b, u + 0.5 + rnd() * 0.9); if (b - e < 0.3) e = b; face(s, axisAt(400), on(k, u === a ? u : u + 0.015, y + 0.015, R), on(k, e === b ? e : e - 0.015, y + 0.015, R), on(k, e === b ? e : e - 0.015, y + 0.51, R), on(k, u === a ? u : u + 0.015, y + 0.51, R), mix(mix(paint(0xcfcabb), paint(0xa09b8a), rnd() * 0.8), green, 0.15 + rnd() * 0.2)); u = e; }
        const n = Math.round((b - a) / 1.3), q = (u: number, r: number) => Math.abs(u) === R ? Math.sign(u) * r : u;
        for (let i = 0; i < n; i++) { const u = a + (b - a) * i / n, v = i === n - 1 ? b : a + (b - a) * (i + 1) / n, c = mix(green, paint(0xc6c3b2), rnd() * 0.7, 0.92 + rnd() * 0.1); face(s, axisAt(380), on(k, q(u, 4.63), rim, 4.63), on(k, q(v, 4.63), rim, 4.63), on(k, q(v, 3.6), 401.42, 3.6), on(k, q(u, 3.6), 401.42, 3.6), c); face(s, axisAt(400), on(k, q(u, 4.63), rim - 0.1, 4.63), on(k, q(v, 4.63), rim - 0.1, 4.63), on(k, q(v, 4.63), rim, 4.63), on(k, q(u, 4.63), rim, 4.63), mix(c, edge, 0.35)); }
        face(s, axisAt(420), on(k, q(a, 4.63), rim - 0.1, 4.63), on(k, q(b, 4.63), rim - 0.1, 4.63), on(k, q(b, R), rim - 0.1, R), on(k, q(a, R), rim - 0.1, R), edge);
      }
    }
    for (const e of [-1, 1]) { const a = portal.a + e * gapw; face(s, on(3, a + e, 400, 4), on(3, a, base, R), on(3, a, rim, 4.63), on(3, a, 401.42, 3.6), on(3, a, base, 3.4), mix(stone, joint, 0.4)); }
    for (let i = 0; i < 7; i++) { const y = 400.05 + i * 0.217, r = 4.95 - i * 0.24, w = r > 3.6 ? gapw : portal.w / 2, c = mix(stone, joint, 0.15 + rnd() * 0.25), p = portal.a; face(s, axisAt(y), on(3, p - w, i ? y - 0.22 : base, r), on(3, p + w, i ? y - 0.22 : base, r), on(3, p + w, y, r), on(3, p - w, y, r), c); face(s, axisAt(300), on(3, p - w, y, r), on(3, p + w, y, r), on(3, p + w, y, i === 6 ? 2.4 : r - 0.25), on(3, p - w, y, i === 6 ? 2.4 : r - 0.25), c); if (r > R) for (const e of [-1, 1]) face(s, on(3, p, y, r), on(3, p + e * w, base, r), on(3, p + e * w, y, r), on(3, p + e * w, y, R - 0.1), on(3, p + e * w, base, R - 0.1), c); }

    // Fountain on the east side: a round-headed stone with a spout over a long trough, flowers on both sides.
    const F = 0.1, grey = paint(0xb3ada0), box = (a: number, w: number, y0: number, y1: number, r0: number, r1: number, c: THREE.Color) => { const m = on(1, a, (y0 + y1) / 2, (r0 + r1) / 2), p = (e: number, y: number, r: number) => on(1, a + e * w / 2, y, r); face(s, m, p(-1, y0, r1), p(1, y0, r1), p(1, y1, r1), p(-1, y1, r1), c); face(s, m, p(-1, y1, r0), p(1, y1, r0), p(1, y1, r1), p(-1, y1, r1), c); for (const e of [-1, 1]) face(s, m, p(e, y0, r0), p(e, y0, r1), p(e, y1, r1), p(e, y1, r0), c); };
    box(F, 0.86, 398.8, 400.5, R, 4.85, grey); const head = arc2(F, 400.5, 0.43); panel(1, head, 4.85, grey); for (let i = 0; i + 1 < head.length; i++) face(s, on(1, F, 400.4, 4.7), on(1, head[i][0], head[i][1], R), on(1, head[i + 1][0], head[i + 1][1], R), on(1, head[i + 1][0], head[i + 1][1], 4.85), on(1, head[i][0], head[i][1], 4.85), grey);
    panel(1, arc2(F, 400.5, 0.26), 4.86, joint); box(F, 0.07, 400.38, 400.45, 4.85, 5.08, dark);
    { const t = [[-1.5, 4.6], [1.5, 4.6], [1.5, 5.5], [-1.5, 5.5]], d = [[-1.2, 4.7], [1.2, 4.7], [1.2, 5.3], [-1.2, 5.3]], w = [[-1.38, 4.7], [1.38, 4.7], [1.38, 5.38], [-1.38, 5.38]], mid = on(1, F, 399.4, 5.05), q = (p: number[], y: number) => on(1, F + p[0], y, p[1]), basin = mix(grey, green, 0.2);
      for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; face(s, mid, q(d[i], 398.7), q(d[n], 398.7), q(t[n], 399.88), q(t[i], 399.88), basin); face(s, on(1, F, 390, 5), q(t[i], 399.88), q(t[n], 399.88), q(w[n], 399.88), q(w[i], 399.88), grey); face(s, on(1, F + (w[i][0] + w[n][0]), 399.8, (w[i][1] + w[n][1]) - 5.04), q(w[i], 399.88), q(w[n], 399.88), q(w[n], 399.74), q(w[i], 399.74), joint); }
      face(s, on(1, F, 390, 5), q(w[0], 399.74), q(w[1], 399.74), q(w[2], 399.74), q(w[3], 399.74), paint(0x3d4c4c)); }
    const bush = (p: P, w: number, h: number, colors: number[]) => { const b = new THREE.IcosahedronGeometry(1, 2).getAttribute('position'), bump = (x: number, y: number, z: number) => 0.88 + 0.2 * Math.sin(x * 11 + p[0]) * Math.cos(y * 13 + z * 9); for (let i = 0; i < b.count; i += 3) { const v = [0, 1, 2].map(j => { const [x, y, z] = [b.getX(i + j), b.getY(i + j), b.getZ(i + j)], k = bump(x, y, z); return [p[0] + x * w * k, p[1] + (y + 1) * h / 2 * k, p[2] + z * w * k]; }); s.quad(v[0], v[1], v[2], v[2], mix(paint(colors[Math.floor(rnd() * colors.length)]), dark, rnd() * 0.25)); } };
    const pot = (p: P, r: number, h: number, c: THREE.Color) => { for (let i = 0; i < 6; i++) { const q = (j: number, f: number, y: number): P => [p[0] + Math.sin(j * Math.PI / 3) * r * f, p[1] + y, p[2] + Math.cos(j * Math.PI / 3) * r * f]; face(s, p, q(i, 0.75, -0.3), q(i + 1, 0.75, -0.3), q(i + 1, 1, h), q(i, 1, h), c); face(s, [p[0], p[1] - 9, p[2]], q(i, 1, h), q(i + 1, 1, h), [p[0], p[1] + h, p[2]], [p[0], p[1] + h, p[2]], dark); } };
    for (const a of [-2.55, 2.75]) { const p = on(1, a, this.world.terrain(...flat(on(1, a, 0, 4.95))), 4.95); pot(p, 0.36, 0.35, grey); bush([p[0], p[1] + 0.25, p[2]], 0.42, 1.05, [0x4d7a35, 0x5f8f3f, 0x3f6a30, 0x5f8f3f, 0x56843a, 0xc9437e, 0xc25a78, 0xb8463f]); }
    // Two tubs and two folded parasols of the café on the square.
    for (const [x, z] of TUBS) { const y = this.world.terrain(x, z); pot([x, y, z], 0.36, 0.5, dark); bush([x, y + 0.42, z], 0.5, 1.15, [0x2f4f2a, 0x3a5c30, 0x44683a]); }
    for (const [x, z] of SHADES) { const y = this.world.terrain(x, z), cloth = paint(0xe2dccd); pot([x, y, z], 0.3, 0.08, dark); beam(s, [x, y, z], [x, y + 2.75, z], [1, 0], 0.05, 0.05, dark); for (let i = 0; i < 8; i++) { const q = (j: number, r: number, h: number): P => [x + Math.sin(j * Math.PI / 4) * r * (j % 2 ? 0.72 : 1), y + h, z + Math.cos(j * Math.PI / 4) * r * (j % 2 ? 0.72 : 1)], c = mix(cloth, dark, i % 2 ? 0.12 : 0); face(s, [x, y + 1.5, z], q(i, 0.24, 1), q(i + 1, 0.24, 1), q(i + 1, 0.13, 2), q(i, 0.13, 2), c); face(s, [x, y + 1.5, z], q(i, 0.13, 2), q(i + 1, 0.13, 2), q(i + 1, 0.03, 2.8), q(i, 0.03, 2.8), c); } }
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
    disc(127, '#b9933f'); disc(121, '#262b33'); disc(72, '#b9933f'); disc(69, '#d3d6d8'); g.translate(128, 128); g.fillStyle = '#7f8da3'; for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -42, 11, 21, 0, 0, 7); g.fill(); } g.fillStyle = '#d8b45a'; g.font = '600 38px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { g.save(); g.rotate(i * Math.PI / 6); g.scale(0.72, 1); g.fillText(t, 0, -95); g.restore(); });
    for (const [a, l, w] of [[10.15 / 12, 66, 13], [9 / 60, 104, 9]]) { g.save(); g.rotate(a * Math.PI * 2); g.fillStyle = '#1b1d20'; g.fillRect(-w / 2 - 2, -l - 2, w + 4, l + 16); g.fillStyle = '#d8b45a'; g.fillRect(-w / 2, -l, w, l + 12); g.restore(); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffe2a8, emissiveIntensity: 0, roughness: 0.6 }), disk = new THREE.CircleGeometry(1.38, 32);
    return [0, 1, 2, 3].map(k => { const a = k * Math.PI / 2 - TOWER.turn, mesh = new THREE.Mesh(disk, m); mesh.position.set(TOWER.x + Math.sin(a) * 3.16, 426.15, TOWER.z + Math.cos(a) * 3.16); mesh.rotation.y = a; mesh.onBeforeRender = () => { m.emissiveIntensity = light.night.value * 0.55; }; return mesh; });
  }
}
