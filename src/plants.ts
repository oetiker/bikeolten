import * as THREE from 'three';
import { light } from './glass';
import { random } from './kit';
import { BARK, DENSE, FLAKY, HORNBEAM, LIME, NEEDLES, PLANE, SPRUCE, plantTexture } from './leaves';
import { SEASON, current, onSeason, type Season } from './season';
import { atOnce } from './slices';

/**
 * Shapes and shader of trees and shrubs. Every shape is one unit high.
 *
 * A shape is a list of pieces (leaf cards, branches, trunk, a closed core), each with the distance at which it has shrunk to
 * nothing. The pieces are sorted by that distance, so a level of detail is just the front part of the same list, and because the
 * shrinking is done smoothly in the shader while the remaining cards grow, nobody sees a change of level.
 */
export type Vec = [number, number, number];
/** Not a layer of the texture: the leaves on the ground, whose shape is the alpha of DENSE. */
const LITTER = 8;
const FULL = 16; // metres up to which all leaf cards are there

interface Piece { last: number; layer: number; shade: number; at: Vec[]; off: Vec[]; normal: Vec[]; uv: [number, number][]; index: number[] }
interface Lobe { c: Vec; r: number; flat: number }

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec, b: Vec): Vec => add(a, b, -1);
const size = (a: Vec) => Math.hypot(...a);
const unit = (a: Vec): Vec => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: Vec, b: Vec, t: number): Vec => add(a, sub(b, a), t);

class Shape {
  readonly pieces: Piece[] = [];
  private leaves: { p: Piece; at: Vec; inner: boolean }[] = [];
  readonly rnd: () => number;
  constructor(seed: number) { this.rnd = random(seed); }

  /** Round wood along a bent line from a over b to c. It shrinks towards its axis. */
  wood(a: Vec, b: Vec, c: Vec, r0: number, r1: number, sides: number, rings: number, last: number, layer: number, flare = 0) {
    const p: Piece = { last, layer, shade: 1, at: [], off: [], normal: [], uv: [], index: [] };
    const turns = Math.max(1, Math.round(r0 * 36)), long = (size(sub(b, a)) + size(sub(c, b))) * 7;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings, m = mix(mix(a, b, t), mix(b, c, t), t), dir = unit(sub(mix(b, c, t), mix(a, b, t)));
      const u = unit(cross(dir, Math.abs(dir[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1])), v = cross(dir, u), r = r0 + (r1 - r0) * t + flare * Math.max(0, 1 - t * rings * 0.55) ** 2;
      for (let k = 0; k <= sides; k++) {
        const w = k / sides * Math.PI * 2, n = add([u[0] * Math.cos(w), u[1] * Math.cos(w), u[2] * Math.cos(w)], v, Math.sin(w));
        const root = flare && i === 0 ? 1 + 0.28 * Math.sin(w * 5) : 1; // the roots start at the foot
        p.at.push(m); p.off.push([n[0] * r * root, n[1] * r * root, n[2] * r * root]); p.normal.push(n); p.uv.push([k / sides * turns, t * long]);
        if (i && k) { const q = p.at.length - 1, s = sides + 1; p.index.push(q - s - 1, q - s, q - 1, q - 1, q - s, q); }
      }
    }
    this.pieces.push(p);
  }

  /** A card with leaves; `up` is the direction of the twig on it, `round` the outside of the crown there. */
  card(at: Vec, face: Vec, up: Vec, half: number, layer: number, round: Vec, shade: number, inner: boolean, long = 1) {
    const u = unit(cross(up, face)), v = unit(cross(face, u)), p: Piece = { last: 0, layer, shade, at: [], off: [], normal: [], uv: [], index: [0, 1, 2, 0, 2, 3] };
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const off = add([u[0] * x * half, u[1] * x * half, u[2] * x * half], v, y * half * long);
      p.at.push(at); p.off.push(off); p.uv.push([x / 2 + 0.5, 0.5 - y / 2]);
      p.normal.push(unit(add(round, unit(off), 0.55)));
    }
    this.pieces.push(p); this.leaves.push({ p, at, inner });
  }

  /** Closed body that replaces the inner leaves far away. */
  core(c: Vec, rx: number, ry: number, layer: number, cone = false) {
    const p: Piece = { last: -1, layer, shade: 0.86, at: [], off: [], normal: [], uv: [], index: [] }, n = 6, rows = cone ? 2 : 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2 + j * 0.45, t = j / rows * Math.PI, k = cone ? 1 - j / rows : Math.sin(t), bump = 1 + 0.13 * Math.sin(i % n * 2.3 + j * 1.7);
      const o: Vec = [Math.cos(a) * rx * k * bump, cone ? (j / rows * 2 - 1) * ry : -Math.cos(t) * ry, Math.sin(a) * rx * k * bump];
      p.at.push(c); p.off.push(o); p.normal.push(cone ? unit([Math.cos(a), 0.45, Math.sin(a)]) : unit([o[0] / rx, o[1] / ry, o[2] / rx])); p.uv.push([i / n * 3, j / rows * 2]);
      if (i && j) { const q = p.at.length - 1, s = n + 1; p.index.push(q - s - 1, q - 1, q - s, q - 1, q, q - s); }
    }
    this.pieces.push(p);
  }

  /** Fallen leaves around the foot, only seen in autumn. */
  litter(r: number) {
    const p: Piece = { last: 70, layer: LITTER, shade: 1, at: [], off: [], normal: [], uv: [], index: [0, 2, 1, 0, 3, 2] };
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.at.push([0, 0, 0]); p.off.push([x * r, 0, z * r]); p.normal.push([0, 1, 0]); p.uv.push([x, z]); }
    this.pieces.push(p);
  }

  /** Leaves on the outside of round lobes, and some darker ones between them. */
  crown(lobes: Lobe[], count: number, half: number, layer: number, centre: Vec, reach: Vec) {
    const { rnd } = this, total = lobes.reduce((s, l) => s + l.r * l.r, 0);
    for (const l of lobes) {
      const n = Math.round(count * l.r * l.r / total);
      for (let i = 0; i < n; i++) {
        const y = 1 - (i + 0.5) / n * 2, a = i * 2.39996 + rnd() * 0.6, k = Math.sqrt(1 - y * y), dir = unit([Math.cos(a) * k + (rnd() - 0.5) * 0.4, y + (rnd() - 0.5) * 0.4, Math.sin(a) * k + (rnd() - 0.5) * 0.4]);
        const r = l.r * (0.78 + rnd() * 0.24), at: Vec = [l.c[0] + dir[0] * r, l.c[1] + dir[1] * r * l.flat, l.c[2] + dir[2] * r];
        const inner = lobes.some(o => o !== l && Math.hypot(at[0] - o.c[0], (at[1] - o.c[1]) / o.flat, at[2] - o.c[2]) < o.r * 0.78);
        if (inner && rnd() < 0.45) continue;
        const out = unit([(at[0] - centre[0]) / reach[0], (at[1] - centre[1]) / reach[1], (at[2] - centre[2]) / reach[2]]), deep = Math.hypot((at[0] - centre[0]) / reach[0], (at[1] - centre[1]) / reach[1], (at[2] - centre[2]) / reach[2]);
        const face = unit([dir[0] + (rnd() - 0.5) * 1.5, dir[1] * 0.7 + (rnd() - 0.5) * 1.5, dir[2] + (rnd() - 0.5) * 1.5]);
        // Twigs point outwards and hang a little at the bottom of the crown.
        const up = unit([dir[0] * 0.7 + (rnd() - 0.5) * 0.7, 0.75 + dir[1] * 0.4, dir[2] * 0.7 + (rnd() - 0.5) * 0.7]);
        const shade = (0.5 + 0.5 * THREE.MathUtils.smoothstep(deep, 0.35, 0.95)) * (0.8 + 0.2 * THREE.MathUtils.smoothstep(at[1], centre[1] - reach[1], centre[1] + reach[1])) * (inner ? 0.75 : 1);
        this.card(at, face, up, half * (0.8 + rnd() * 0.4), layer, unit(add(dir, out, 0.9)), shade, inner);
      }
    }
  }

  /** Puts everything into one geometry and returns a function that cuts off what is not needed beyond a distance. */
  build(): Shaped {
    // Which cards stay longest: always the one farthest from those chosen so far, so that a few still outline the crown.
    const outer = this.leaves.filter(l => !l.inner), inner = this.leaves.filter(l => l.inner), order: typeof outer = [], gap = outer.map(() => Infinity);
    let next = 0;
    while (order.length < outer.length) {
      const at = outer[next].at; order.push(outer[next]); gap[next] = -1;
      let best = 0;
      outer.forEach((l, i) => { if (gap[i] >= 0) gap[i] = Math.min(gap[i], size(sub(l.at, at))); if (gap[i] > gap[best]) best = i; });
      next = best;
    }
    order.push(...inner);
    order.forEach((l, i) => { l.p.last = Math.max(FULL, FULL * order.length / (i + 1)); });
    const until = (p: Piece) => p.last < 0 ? 1e6 : p.last;
    this.pieces.sort((a, b) => until(b) - until(a));
    const at: number[] = [], off: number[] = [], normal: number[] = [], info: number[] = [], index: number[] = [], cuts: [number, number][] = [];
    for (const p of this.pieces) {
      const base = at.length / 3;
      p.at.forEach((a, i) => { at.push(...a); off.push(...p.off[i]); normal.push(...p.normal[i]); info.push(...p.uv[i], p.last, p.layer + p.shade * 0.5); });
      index.push(...p.index.map(i => i + base)); cuts.push([until(p), index.length]);
    }
    const attributes = { position: new THREE.Float32BufferAttribute(at, 3), off: new THREE.Float32BufferAttribute(off, 3), normal: new THREE.Float32BufferAttribute(normal, 3), info: new THREE.Float32BufferAttribute(info, 4) };
    const all = new THREE.Uint16BufferAttribute(index, 1);
    return beyond => {
      const g = new THREE.BufferGeometry(); g.setIndex(all);
      for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
      g.setDrawRange(0, cuts.filter(c => c[0] > beyond).at(-1)![1]);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 0.72); // the positions are only the anchors
      return g;
    };
  }
}
export type Shaped = (beyond: number) => THREE.BufferGeometry;

const TWIG = 42, LIMB = 78, TRUNK = 80; // wood; the last two end before the cheaper sets begin

/** Lime or plane: short trunk, strong limbs, a wide crown of several lobes. */
function broad(seed: number, leaves: number, bark: number, wide: number, count: number, half: number): Shaped {
  const s = new Shape(seed), { rnd } = s, lobes: Lobe[] = [{ c: [0.01, 0.78, -0.01], r: 0.17, flat: 0.95 }], n = 6;
  for (let i = 0; i < n; i++) { const a = (i + rnd() * 0.5) / n * 6.283, d = wide * (0.92 + rnd() * 0.24); lobes.push({ c: [Math.cos(a) * d, 0.5 + rnd() * 0.12, Math.sin(a) * d], r: 0.135 + rnd() * 0.045, flat: 0.85 }); }
  for (let i = 0; i < 3; i++) { const a = (i + 0.3 + rnd() * 0.4) / 3 * 6.283, d = wide * 0.55; lobes.push({ c: [Math.cos(a) * d, 0.7 + rnd() * 0.07, Math.sin(a) * d], r: 0.14 + rnd() * 0.03, flat: 0.9 }); }
  s.wood([0, -0.02, 0], [0.008, 0.16, 0.004], [0, 0.34, 0], 0.027, 0.019, 10, 7, TRUNK, bark, 0.017);
  s.wood([0, 0.34, 0], [-0.012, 0.5, 0.01], [0.01, 0.76, -0.01], 0.018, 0.005, 6, 4, LIMB, bark);
  lobes.forEach((l, k) => {
    const a = Math.atan2(l.c[2], l.c[0]), from: Vec = [Math.cos(a) * 0.006, k < 7 ? 0.25 + rnd() * 0.1 : 0.42 + rnd() * 0.08, Math.sin(a) * 0.006], bend: Vec = [l.c[0] * 0.55, from[1] + (l.c[1] - from[1]) * 0.45 + 0.02, l.c[2] * 0.55];
    if (k) s.wood(from, bend, l.c, 0.0125 - rnd() * 0.002, 0.0012, 6, 5, LIMB, bark);
    for (let i = 0; i < 6; i++) {
      const w = rnd() * 6.283, y = rnd() * 1.5 - 0.6, d = unit([Math.cos(w), y, Math.sin(w)]), q = mix(from, l.c, k ? 0.72 + rnd() * 0.28 : 1), end: Vec = [l.c[0] + d[0] * l.r * 0.9, l.c[1] + d[1] * l.r * 0.8, l.c[2] + d[2] * l.r * 0.9];
      s.wood(k ? mix(mix(from, bend, 0.85), mix(bend, l.c, 0.85), 0.85) : l.c, add(mix(q, end, 0.5), [0, 0.02, 0]), end, 0.0042, 0.0012, 4, 2, TWIG, bark);
    }
  });
  const c: Vec = [0, 0.62, 0], r: Vec = [wide + 0.16, 0.34, wide + 0.16];
  s.crown(lobes, count, half, leaves, c, r);
  s.wood([0, 0, 0], [0, 0.2, 0], [0, 0.45, 0], 0.02, 0.013, 4, 1, 1e5, bark);
  s.core([0, 0.6, 0], r[0] * 0.92, 0.3, DENSE); s.litter(r[0] * 1.15);
  return s.build();
}

/** Slim street tree: the branches rise steeply around a trunk that goes up to the top. */
function slim(seed: number): Shaped {
  const s = new Shape(seed), { rnd } = s, lobes: Lobe[] = [];
  s.wood([0, -0.02, 0], [0.004, 0.16, -0.003], [0, 0.32, 0], 0.021, 0.0145, 9, 6, TRUNK, BARK, 0.011);
  s.wood([0, 0.32, 0], [0.006, 0.6, 0.004], [0, 0.93, 0], 0.0145, 0.002, 6, 4, LIMB, BARK);
  for (let i = 0; i < 17; i++) {
    const t = (i + 0.3) / 17, a = i * 2.4 + rnd() * 0.5, y = 0.34 + t * 0.56, wide = 0.125 * Math.sin(Math.PI * (0.24 + 0.7 * t)) ** 0.8, c: Vec = [Math.cos(a) * wide, y, Math.sin(a) * wide];
    lobes.push({ c, r: 0.115 - 0.045 * t, flat: 1.15 });
    s.wood([0, y - 0.13 + t * 0.05, 0], [c[0] * 0.75, y - 0.06, c[2] * 0.75], [c[0] * 1.3, y + 0.03, c[2] * 1.3], 0.0065, 0.0018, 5, 3, LIMB, BARK);
  }
  s.crown(lobes, 300, 0.066, HORNBEAM, [0, 0.6, 0], [0.24, 0.4, 0.24]);
  s.wood([0, 0, 0], [0, 0.2, 0], [0, 0.45, 0], 0.015, 0.01, 4, 1, 1e5, BARK);
  s.core([0, 0.61, 0], 0.2, 0.36, DENSE); s.litter(0.26);
  return s.build();
}

/** Shrub: several stems from the ground, leaves almost down to it. */
function shrub(seed: number): Shaped {
  const s = new Shape(seed), { rnd } = s, lobes: Lobe[] = [{ c: [0, 0.66, 0], r: 0.26, flat: 1 }];
  for (let i = 0; i < 7; i++) {
    const a = (i + rnd() * 0.5) / 7 * 6.283, d = 0.2 + rnd() * 0.05, c: Vec = [Math.cos(a) * d, 0.27 + rnd() * 0.24, Math.sin(a) * d];
    lobes.push({ c, r: 0.19 + rnd() * 0.05, flat: 1 });
    s.wood([Math.cos(a) * 0.03, -0.02, Math.sin(a) * 0.03], [c[0] * 0.6, c[1] * 0.7, c[2] * 0.6], [c[0] * 1.15, c[1] + 0.12, c[2] * 1.15], 0.011, 0.003, 5, 3, TWIG, BARK);
  }
  s.crown(lobes, 220, 0.1, HORNBEAM, [0, 0.45, 0], [0.42, 0.5, 0.42]);
  s.core([0, 0.42, 0], 0.36, 0.44, DENSE);
  return s.build();
}

/** Spruce: whorls of branches that get shorter towards the top; each branch is a flat spray that hangs at the end. */
function spruce(seed: number): Shaped {
  const s = new Shape(seed), { rnd } = s, whorls = 31;
  s.wood([0, -0.02, 0], [0.003, 0.4, 0], [0, 0.97, 0], 0.017, 0.002, 7, 6, TRUNK, BARK, 0.008);
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1), y = 0.13 + t * 0.84, long = 0.2 * (1 - t) ** 0.85 + 0.028, n = Math.round(9 - t * 5);
    for (let k = 0; k < n; k++) {
      const a = (k + (i % 2) * 0.5 + rnd() * 0.5) / n * 6.283, l = long * (0.8 + rnd() * 0.35), dip = 0.5 - 1.0 * t + rnd() * 0.25, d = unit([Math.cos(a), -dip, Math.sin(a)]), side = unit([-Math.sin(a), 0, Math.cos(a)]);
      const roll = (rnd() - 0.5) * 1.9, face = unit(add(cross(side, d).map(v => v * Math.cos(roll)) as Vec, side, Math.sin(roll)));
      s.card([d[0] * l * 0.5, y + d[1] * l * 0.5, d[2] * l * 0.5], face, d, Math.max(0.026, l * 0.33), SPRUCE, unit([Math.cos(a), 0.5, Math.sin(a)]), 0.72 + 0.28 * t, false, l * 0.56 / Math.max(0.026, l * 0.33));
    }
  }
  s.wood([0, 0, 0], [0, 0.1, 0], [0, 0.2, 0], 0.013, 0.012, 4, 1, 1e5, BARK);
  s.core([0, 0.54, 0], 0.17, 0.43, NEEDLES, true);
  return s.build();
}

/** Tree of a yard, cut flat every winter: slim trunk, crooked limbs that fork three times and spread out low, above them one wide level crown. */
function flatTop(seed: number): Shaped {
  const s = new Shape(seed), { rnd } = s, WIDE = 0.53, off = (k: number) => (rnd() - 0.5) * k;
  /** Crooked line of short pieces; the next order starts at its joints and two at its end. */
  const grow = (from: Vec, dir: Vec, long: number, r: number, order: number) => {
    const n = [4, 3, 2][order], piece = long / n; let at = from, d = dir, thick = r;
    for (let i = 1; i <= n; i++) {
      const out = Math.hypot(at[0], at[2]), low = at[1] < 0.5 ? 0.16 : 0, high = at[1] > 0.84 ? -0.5 : 0.1;
      d = unit([d[0] + off(0.75), d[1] + off(0.5) + low + high, d[2] + off(0.75)]); if (out > WIDE * 0.86) d = unit([d[0] * 0.35, d[1] + 0.45, d[2] * 0.35]);
      const next = add(at, d, piece), thin = thick * (order ? 0.78 : 0.84); s.wood(at, add(mix(at, next, 0.5), [off(0.012), off(0.012), off(0.012)]), next, thick, thin, [6, 5, 3][order], order < 2 ? 2 : 1, LIMB, BARK); at = next; thick = thin;
      if (order === 2) { for (let k = 0; k < 2; k++) { const e = unit([d[0] + off(1.7), Math.abs(d[1]) * 0.5 + 0.25 + off(0.7), d[2] + off(1.7)]); s.wood(at, add(at, e, 0.04), add(at, unit([e[0], e[1] + 0.35, e[2]]), 0.07 + rnd() * 0.05), 0.0015, 0.0005, 3, 1, TWIG, BARK); } continue; }
      for (let k = i === n ? 2 : i > 1 || order ? 1 : 0; k > 0; k--) { const a = (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), e: Vec = [d[0] * Math.cos(a) - d[2] * Math.sin(a), d[1] * 0.6 + off(0.9) + 0.12, d[0] * Math.sin(a) + d[2] * Math.cos(a)]; grow(at, unit(e), [0.2, 0.12][order] * (0.8 + rnd() * 0.45), thick * (i === n ? 0.85 : 0.66), order + 1); }
    }
  };
  s.wood([0, -0.02, 0], [0.006, 0.18, -0.004], [0, 0.4, 0], 0.024, 0.0185, 9, 6, TRUNK, BARK, 0.009);
  for (let i = 0; i < 8; i++) { const a = i * 2.4 + off(0.5), rise = [0.12, 0.3, 0.2, 0.55, 0.35, 0.9, 0.7, 2.2][i]; grow([Math.cos(a) * 0.006, 0.36 + i * 0.008, Math.sin(a) * 0.006], unit([Math.cos(a), rise, Math.sin(a)]), i > 4 ? 0.34 : 0.38 + rnd() * 0.06, 0.0115 - i * 0.0005, 0); }
  // Leaves on a body with a level top and a round edge, and darker ones within.
  const N = 380; for (let i = 0; i < N; i++) {
    const inner = i % 6 === 5, y = 1 - (i + 0.5) / N * 2, a = i * 2.39996 + off(0.5), k = Math.sqrt(1 - y * y) ** 0.55, edge = 1 + 0.07 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7), deep = inner ? 0.35 + rnd() * 0.45 : 0.84 + rnd() * 0.18;
    const at: Vec = [Math.cos(a) * k * WIDE * edge * deep, 0.71 + Math.sign(y) * Math.abs(y) ** 0.6 * 0.21 * deep + off(0.03), Math.sin(a) * k * WIDE * edge * deep], dir = unit([Math.cos(a) * k * 0.8, y * 1.5, Math.sin(a) * k * 0.8]);
    s.card(at, unit([dir[0] + off(1.5), dir[1] * 0.7 + off(1.5), dir[2] + off(1.5)]), unit([dir[0] * 0.7 + off(0.7), 0.75 + dir[1] * 0.4, dir[2] * 0.7 + off(0.7)]), 0.068 * (0.8 + rnd() * 0.4), PLANE, dir, (inner ? 0.5 : 0.86) * (0.84 + 0.16 * y) + 0.06, inner);
  }
  s.wood([0, 0, 0], [0, 0.2, 0], [0, 0.55, 0], 0.02, 0.014, 4, 1, 1e5, BARK);
  s.core([0, 0.71, 0], WIDE * 0.92, 0.19, DENSE); s.litter(WIDE * 1.1);
  return s.build();
}

export const LIME_TREE = 0, PLANE_TREE = 1, STREET_TREE = 2, CONIFER = 3, SHRUB = 4, FLAT_TREE = 5;
const KINDS = [() => broad(3, LIME, BARK, 0.17, 340, 0.078), () => broad(8, PLANE, FLAKY, 0.2, 320, 0.086), () => slim(5), () => spruce(4), () => shrub(6), () => flatTop(7)];
let grown: Shaped[] | undefined;
/** The kinds in slices, one after the other, put aside for whoever asks for `shapes` next. */
export function* growing(): Generator<void> {
  const all: Shaped[] = []; for (const kind of KINDS) { all.push(kind()); yield; }
  grown = all;
}
/** The kinds: those that `growing` has put aside, for one taker only, else made at once. */
export function shapes(): Shaped[] { if (!grown) atOnce(growing()); const all = grown!; grown = undefined; return all; }

/** Where the levels of detail are measured from, how early leaves are left out, and the wind. */
/** Share of the distance up to which trees are drawn in detail; only the headset trial takes less than all. */
export const scope = { share: 1 };
export const plants = { eye: { value: new THREE.Vector3() }, centre: { value: new THREE.Vector3() }, thrift: { value: 1 }, wind: { value: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1 }, clock: { value: 0 } };

/** The season as the plants see it; `spring`: fresh leaves, some trees in blossom. */
export const seasons = { spring: { value: 0 }, autumn: SEASON.autumn, bare: SEASON.bare, snow: SEASON.snow };
const spring = (s: Season) => { seasons.spring.value = s === 'spring' ? 1 : 0; };
spring(current().season); onSeason(spring);

/** For every shader with leaves. Colours in linear light. */
export const SEASONAL = /* glsl */`
uniform float spring, autumn, bare, snow;
float plantHash(vec2 p){ p = fract(p * vec2(.12334, .34545)); p += dot(p, p.yx + 34.345); return fract(p.x * p.y); }
/** Colour of turned leaves: h from yellow over orange to rust. */
vec3 turned(float h){ vec3 c = mix(vec3(.4, .31, .045), vec3(.4, .2, .03), smoothstep(.15, .45, h)); c = mix(c, vec3(.31, .1, .022), smoothstep(.5, .75, h)); return mix(c, vec3(.15, .055, .02), smoothstep(.82, 1., h)); }
const vec3 TWIGS = vec3(.07, .049, .033), SNOW = vec3(.8, .84, .9);`;

const PLACE = /* glsl */`${SEASONAL}
attribute vec3 off; attribute vec4 info; uniform vec3 eye, centre; uniform float thrift, wind, clock, inner;
varying vec2 vUv_; flat varying float vLayer, vBare, vPick; // vBare: this tree has no leaves now
float layerOf(){ return floor(info.w); }
/**
 * Branches that would hang over a way: how much of the branch at a place is left, 0 to 1. The fourth row of the matrix holds the vector to the edge
 * of the way and the height of the way above the foot. Whatever keeps 4.5 m above the way stays, and so does every other side of the tree.
 */
float clear(vec3 at, float layer, float h){
  vec2 to = vec2(instanceMatrix[0].w, instanceMatrix[2].w); float room = length(to); if (room == 0.) return 1.;
  vec2 v = mat2(instanceMatrix[0].xz, instanceMatrix[2].xz) * at.xz; float beside = dot(v, to) / room, high = at.y * h - instanceMatrix[1].w;
  // Sprays of a spruce hang from the stem and are as long as twice the way to their middle; other leaves sit where they are.
  if (layer != 3.) return beside + h * .05 < room || high > 4.6 ? 1. : 0.;
  float tip = max(beside, 0.) * 2.15 + length(v) * .35, low = high - length(v) * max(0., .85 - at.y * 1.1);
  return mix(min(1., room / max(tip, .01)), 1., smoothstep(4.2, 5.6, low));
}
/** World position of a vertex: pieces shrink with distance, leaf cards grow while they are there, everything sways. */
vec3 place(float extra){
  vec3 foot = instanceMatrix[3].xyz; float h = length(instanceMatrix[1].xyz), layer = layerOf();
  vUv_ = info.xy; vLayer = layer;
  // Conifers and some shrubs, marked in the blue of their colour, keep their leaves.
  bool green = layer == 3. || layer == 5. || instanceColor.b > 2.; vBare = green ? 0. : bare; vPick = fract(dot(position, vec3(37.1, 71.7, 53.3)));
  vec3 mid = foot + vec3(0., h * .6, 0.);
  if (distance(mid, centre) < inner) return foot; // drawn by the detailed set
  float d = distance(eye, mid) * thrift * extra * (1. + .5 * vBare), s = info.z < 0. ? smoothstep(45., 140., d) : 1. - smoothstep(info.z * .75, info.z, d);
  bool card = layer < 3.5;
  if (layer > 7.5) { s *= autumn * (instanceColor.b > 2. ? 0. : 1.); vUv_ = info.xy * length(instanceMatrix[0].xyz) * abs(off.x) / 2.9; }
  if (card) s *= vBare > .5 && vPick > .56 ? 0. : 1. - .12 * spring; // one sees through bare crowns: fewer cards, or everything behind is drawn many times over
  if (card) s *= clamp(pow(d / 16., .42), 1., 2.3);
  // Twigs right in front of the lens make way, or a card would fill the view while riding through.
  if (card && extra == 1. && d < 30.) s *= smoothstep(.4, 1.9, distance(eye, (instanceMatrix * vec4(position, 1.)).xyz));
  vec3 p = position + off * s;
  if (card) { float left = clear(position, layer, h); if (layer == 3.) p.xz *= left; else p = position + (p - position) * left; }
  vec3 w = (instanceMatrix * vec4(p, 1.)).xyz;
  if (wind > 0. && d < 260.) {
    float t = clock, a = foot.x * .05 + foot.z * .037, gust = .55 + .45 * sin(t * .37 + a * .6), lift = smoothstep(.2, 1., p.y);
    w.xz += vec2(.8, .45) * h * .011 * lift * lift * gust * (sin(t * 1.15 + a * 7.) + .6);
    w += h * .004 * lift * gust * sin(vec3(1.7, 2.3, 1.9) * t + position.zxy * 21. + a);
    if (card) w += (instanceMatrix * vec4(off.zxy, 0.)).xyz * .05 * gust * sin(t * 3.1 + dot(position, vec3(61., 47., 53.)) + a) * step(d, 70.);
  }
  if (layer > 7.5) w.y += .14;
  return w;
}`;

const uniforms = (inner: number) => ({ leaves: { value: plantTexture() }, inner: { value: inner }, ...plants, ...seasons });

/** `inner`: trees nearer to the centre than this are left out, because another set draws them. */
export function plantMaterial(inner: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true, fog: true, side: THREE.DoubleSide, alphaToCoverage: true,
    uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]), ...uniforms(inner), wallSun: light.wallSun, wallSoft: light.wallSoft, skyDir: light.skyDir },
    vertexShader: /* glsl */`
      #include <common>
      // The light functions of three.js contain derivatives, which a vertex shader does not have; they are not used here.
      #define dFdx(x) (x)
      #define dFdy(x) (x)
      #include <lights_pars_begin>
      #include <fog_pars_vertex>
      ${PLACE}
      varying vec3 vN, vW, vEye, vTint, vLamp; varying float vShade, vFar; varying vec2 vDisc; flat varying vec4 vTurn; // vTurn: colour that replaces the green, and how far
      void main(){
        vec3 w = place(1.); vec4 mvPosition = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * mvPosition;
        vW = w; vEye = w - cameraPosition; vFar = -mvPosition.z; vShade = fract(info.w) * 2.;
        mat3 turn = mat3(instanceMatrix); vN = normalize(turn * (normal / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]))));
        bool wood = vLayer > 5.5 && vLayer < 7.5; vDisc = info.xy;
        // The leaves on the ground lie on a plane, the ground does not: they are moved towards the eye, in depth only.
        if (vLayer > 7.5) { vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1. - .45 / max(length(mvPosition.xyz), 1.)), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }
        // Every card has its own shade of green, some a little yellower.
        float r = fract(sin(dot(position, vec3(127.1, 311.7, 74.7))) * 43758.5);
        vec3 own = instanceColor; bool ever = own.b > 2.; if (ever) own.b -= 4.;
        vTint = wood ? vec3(1.) : own * mix(vec3(.84, .9, .86), vec3(1.2, 1.1, .96), r); vTurn = vec4(0.);
        vec2 foot = floor(instanceMatrix[3].xz * 8.); float one = plantHash(foot), two = plantHash(foot + 17.), high = length(instanceMatrix[1].xyz);
        if (!wood && !ever && vLayer != 3. && vLayer != 5.) {
          bool copper = own.r > own.g * 1.5;
          // Autumn: every tree on its own, every branch a little earlier or later; some still have green inside.
          float h = copper ? .95 : saturate(one + (r - .5) * .3);
          if (autumn > 0.) vTurn = vec4(turned(h) * mix(.75, 1.2, r), autumn * (vLayer > 7.5 ? 1. : saturate(1.25 - .75 * two * (1.3 - r))));
          // Spring: light green, and small trees in blossom, white or pink.
          else if (spring > 0. && !copper) { if (two < (high < 9. ? .3 : .06) && vLayer != 1.) vTurn = vec4(mix(vec3(.75, .72, .68), vec3(.72, .36, .42), step(.6, one)) * mix(.8, 1.1, r), r < .8 ? .92 : .2); vTint *= vec3(1.45, 1.4, .8); }
        }
        // Lamps and the bicycle light change slowly across a crown: once per corner is enough.
        vLamp = vec3(0.); vec3 n = normalize((viewMatrix * vec4(vN, 0.)).xyz); IncidentLight ray;
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], mvPosition.xyz, ray); vLamp += ray.color * (wood ? saturate(dot(n, ray.direction)) : .3 + .5 * saturate(dot(n, ray.direction))); }
        #endif
        #if NUM_SPOT_LIGHTS > 0
          for (int i = 0; i < NUM_SPOT_LIGHTS; i++) { getSpotLightInfo(spotLights[i], mvPosition.xyz, ray); vLamp += ray.color * (.2 + .6 * saturate(dot(n, ray.direction))); }
        #endif
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <lights_pars_begin>
      #include <fog_pars_fragment>
      ${SEASONAL}
      uniform sampler2DArray leaves; uniform vec3 wallSun, wallSoft, skyDir;
      varying vec2 vUv_, vDisc; flat varying float vLayer, vBare, vPick; flat varying vec4 vTurn; varying vec3 vN, vW, vEye, vTint, vLamp; // vEye: from the camera, for differences between pixels
      varying float vShade, vFar;
      #if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
        uniform sampler2DShadow sunShadowMap[NUM_SUN_LIGHT_SHADOWS]; uniform mat4 sunShadowMatrix[NUM_SUN_LIGHT_SHADOWS * 2]; uniform vec4 sunShadowCascade[NUM_SUN_LIGHT_SHADOWS * 2];
        // Two reads instead of the usual five or ten: leaves are too small for a soft edge to matter.
        float sunlit(vec3 n){
          int k = vFar < sunShadowCascade[0].z ? 0 : 1;
          if (vFar > sunShadowCascade[1].y) return 1.;
          vec4 q = sunShadowMatrix[k] * vec4(vW + n * (k == 0 ? .06 : .2) + skyDir * (k == 0 ? .1 : .3), 1.); q.xyz /= q.w;
          vec2 t = 1.1 / vec2(textureSize(sunShadowMap[0], 0));
          float s = .5 * (texture(sunShadowMap[0], vec3(q.xy + t, q.z)) + texture(sunShadowMap[0], vec3(q.xy - t, q.z)));
          return mix(s, 1., smoothstep(sunShadowCascade[1].z, sunShadowCascade[1].y, vFar));
        }
      #else
        float sunlit(vec3 n){ return 1.; }
      #endif
      void main(){
        bool card = vLayer < 3.5, ground = vLayer > 7.5, wood = vLayer > 5.5 && !ground, none = vBare > .5 && !wood; float a = 1.;
        vec4 t = texture(leaves, vec3(vUv_, ground ? 4. : none ? (vPick < .28 ? 6. : 7.) : vLayer)); vec3 V = -normalize(vEye), N = normalize(vN);
        // Smaller mip levels blur the gaps into the leaves; raising alpha keeps the crown as dense as it is close by.
        vec2 e = vec2(length(dFdx(vUv_)), length(dFdy(vUv_))) * 512.; float lod = max(0., log2(max(e.x, e.y)));
        vec3 g = cross(dFdx(vEye), dFdy(vEye)); float edge = abs(dot(g, V)) / max(length(g), 1e-9);
        float raw = t.a * (1. + lod * .2) * (card ? smoothstep(.1, .42, edge) : 1.), soft = max(fwidth(raw), .02);
        if (none) {
          // Bare twigs: sharp near by; further off they become a haze as dense as the twigs were, instead of falling apart or closing up.
          float seen = card ? 1. : mix(.55, 2.2, smoothstep(200., 800., vFar)) * smoothstep(.05, .6, abs(dot(N, V))); // from afar a wood closes up
          float haze = smoothstep(.5, 3., lod); a = smoothstep(mix(.3, 0., haze), mix(.55, .5, haze), t.a) * min(.85 + .15 * (1. - haze), seen) * (card ? smoothstep(.05, .3, edge) : 1.);
          a += (plantHash(floor(gl_FragCoord.xy)) - .5) * .3 * step(a, .9); if (a < .1) discard;
        } else if (ground) { a = t.a * smoothstep(1.05, .35, length(vDisc)) * smoothstep(75., 45., vFar); a = saturate((a - .4) / max(fwidth(a), .02) + .5); if (a < .05) discard; }
        else if (card) { a = saturate((raw - .45) / soft + .5); if (a < .05) discard; }
        if (none) t.rgb = TWIGS * (.75 + .5 * vPick); else if (ground) t.rgb = vec3(.06 + .06 * plantHash(floor(vUv_ * 24.)));
        vec3 col = none ? t.rgb : mix(t.rgb * vTint, vTurn.rgb * dot(t.rgb, vec3(2.4, 6.2, 1.)), vTurn.a), L = skyDir; float s = none ? .75 : sunlit(N), nl = dot(N, L), up = .62 + .38 * N.y; vec3 c, leaf = col; // leaf: without the snow, which lets no light through
        // Snow on everything that looks up: thick on conifers, a line on the branches.
        if (snow > 0. && !ground) { float lump = plantHash(floor(vUv_ * 34.) + vPick * 50.);
          col = mix(col, SNOW, snow * (wood ? smoothstep(.15, .55, N.y) * .9 : none ? .12 + .3 * step(.6, lump) : smoothstep(-.1, .75, N.y) * (.1 + .6 * smoothstep(.35, .85, lump)))); }
        if (wood || none || ground) c = col * (wallSun * (saturate(nl) * s + .05) + wallSoft * up);
        else {
          // Light goes around and through a crown, and a leaf in front of the sun glows yellow-green.
          float through = pow(saturate(dot(-V, L)), 3.);
          c = col * wallSun * (saturate(nl * .68 + .32) * mix(.22, 1., s)) * mix(.75, 1., vShade)
            + leaf * vec3(1.35, 1.25, .45) * wallSun * (.14 + 1.1 * through) * mix(.2, 1., s) * vShade
            + col * vec3(1.12, 1.08, .95) * wallSoft * up * (.35 + .95 * vShade);
        }
        // Far crowns are a closed surface without the dark gaps between the leaves.
        if (!wood && !none) c *= mix(vec3(1.), vec3(.58, .68, .7), smoothstep(90., 420., vFar) * (1. - .8 * snow));
        c += col * vLamp * RECIPROCAL_PI;
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** The same shapes for the shadow map; leaves cast dappled shade. */
export function plantDepth(inner: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: uniforms(inner),
    vertexShader: `${PLACE}
      // Some cards let the sun through: real crowns have more holes than these.
      void main(){ bool gap = layerOf() > 7.5 || layerOf() < 3.5 && fract(sin(dot(position, vec3(41.3, 17.9, 63.1))) * 9631.7) < .3;
        gl_Position = gap ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(place(1.25), 1.); }`,
    fragmentShader: /* glsl */`uniform sampler2DArray leaves; varying vec2 vUv_; flat varying float vLayer, vBare, vPick;
      void main(){ if (vBare > .5 && vLayer < 5.5) { if (texture(leaves, vec3(vUv_, vPick < .28 ? 6. : 7.)).a < .3) discard; } else if (vLayer < 3.5 && texture(leaves, vec3(vUv_, vLayer)).a < .5) discard; gl_FragColor = vec4(1.); }`,
  });
}
