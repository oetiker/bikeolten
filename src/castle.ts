/**
 * The Säli-Schlössli on its rock, the landmark on the skyline to the south-east, seen from nearly everywhere in the town.
 * Surveyed (swisstopo buildings and terrain): plan and roof heights of block, stair tower and extension, plan and top of the walls, the rock below.
 * Read from two photos whose cameras were solved against the survey: windows, cornice, turrets, lift tower (to about 0.4 m), colours.
 * Guessed: furniture, the sides that no photo shows, the trees.
 */
import * as THREE from 'three';
import { CROWN, mark, seasonal } from './greenery';
import { light } from './glass';
import { Pace, random } from './kit';
import { TILE, type Tile } from './tile';
import type { World } from './world';

type P = readonly [x: number, y: number, z: number];
type Flat = readonly [x: number, z: number];

/** Middle of the block; heights are absolute everywhere. */
const HOME = { x: 1111.45, z: 1719.55 };
/** Metres up to which the full model is drawn. Its layers of windows lie 5 cm apart: further away the depth buffer cannot tell them from each other. */
const NEAR = 300;
/** Corners in the order north, east, south, west. */
const BLOCK: Flat[] = [[1112.4, 1710.2], [1120.9, 1719.1], [1110.5, 1729], [1102, 1720]];
/** Corners in the order north-east, east, at the block to the south, at the block to the north. */
const ANNEX: Flat[] = [[1121.8, 1701.6], [1129.3, 1709.2], [1120.1, 1718.3], [1112.8, 1710.5]];
const CORNICE = 672.6, ROOF = 673.14, MERLON = 673.72, DECK = 667.8, TERRACE = 664, YARD = 661.4;
/** The survey has the tower 0.9 m further in, flush with the wall; the photo shows that it stands out of it. */
const TOWER = { x: 1114.82, z: 1723.75, r: 1.8, cornice: 679.05, gap: 679.95, top: 680.5 };
const LIFT = { x: 1119.4, z: 1714.6, half: 1, top: 676.9 };
/** Upper edge of the walls around the top: x, z, height, terrain 1.6, 5 and 12 m further out, direction out. The first eight belong to the terrace. */
const RIM = [
  [1097, 1722, 664.2, 652.6, 650.6, 643.2, -0.94, -0.34], [1097.6, 1724.2, 664.2, 658, 651.4, 646.7, -0.76, 0.65], [1105.7, 1732.3, 664.2, 659.1, 655.4, 650.4, -0.78, 0.63],
  [1107.3, 1736.1, 664.2, 659.6, 655.2, 648.8, -0.79, 0.61], [1110.5, 1738.5, 664.2, 660.2, 656.5, 650.3, -0.48, 0.88], [1113.4, 1739.4, 664.2, 659.3, 655.9, 651.5, 0.42, 0.91],
  [1117.5, 1735.3, 664.2, 657.4, 653.3, 647.9, 0.93, 0.38], [1120.3, 1722.5, 664.2, 657.7, 652.6, 648.7, 0.97, 0.24], [1121.6, 1718.6, 661.4, 658, 652.9, 648.7, 0.81, 0.59],
  [1129.8, 1709.4, 661.2, 649.7, 648.2, 642.9, 0.82, 0.57], [1133.8, 1701, 660.4, 648.1, 645.2, 640.1, 0.97, 0.22], [1133.4, 1693.7, 660.4, 651.1, 646.8, 642.2, 0.96, -0.27],
  [1130.8, 1690.5, 660.4, 656.5, 650.2, 648, -0.47, -0.88], [1126.5, 1697.4, 660.3, 660.2, 657, 650.8, -0.77, -0.64], [1121.6, 1701.5, 660.7, 660.4, 656, 651.2, -0.54, -0.84],
  [1115, 1704.8, 661, 658.5, 653.2, 652.5, -0.43, -0.9], [1109.3, 1707.3, 661.9, 653.7, 651.6, 651.6, -0.48, -0.88], [1105.3, 1710.1, 661.9, 653.6, 651.2, 652.1, -0.7, -0.71],
  [1103.7, 1712.8, 661.9, 652.8, 650.8, 649.4, -0.82, -0.57], [1099.9, 1717.9, 662, 653.5, 650.2, 647.3, -0.81, -0.59],
] as const;

const paint = (hex: number) => new THREE.Color(hex);
const C = { wall: paint(0xe6dcae), stone: paint(0xa9a9a6), light: paint(0xbcbcb8), glass: paint(0x2a3138), white: paint(0xe8e6df), copper: paint(0x5b8d7c), iron: paint(0x2f3234), concrete: paint(0xa3a29d), dark: paint(0x24272a),
  lift: paint(0x76a3a3), rock: paint(0xa39f92), ruin: paint(0x857f72), render: paint(0xc3baa3), moss: paint(0x4a5234), wood: paint(0x6d4a34), red: paint(0xb52a26), flag: paint(0xd0202a), floor: paint(0x9a9384), canvas: paint(0xd8d2c0) };
const mix = (a: THREE.Color, b: THREE.Color, k: number, bright = 1) => a.clone().lerp(b, k).multiplyScalar(bright);

/** Lamps shine on the walls: share of their colour that they give back at night. Values above 0.6 are lit windows. */
const GLOW = 0.16;

/** Faces with a colour and a share of light at night. */
class Shape {
  private pos: number[] = []; private col: number[] = []; private lit: number[] = []; private normal: number[] = [];
  /** `round`: shaded like a ball around this point instead of flat. */
  tri(inner: P, a: P, b: P, c: P, color: THREE.Color, lit = 0, round?: P) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], out = n[0] * (a[0] - inner[0]) + n[1] * (a[1] - inner[1]) + n[2] * (a[2] - inner[2]) > 0, flat = (Math.hypot(...n) || 1) * (out ? 1 : -1);
    for (const p of out ? [a, b, c] : [a, c, b]) { this.pos.push(p[0] - HOME.x, p[1], p[2] - HOME.z); this.col.push(color.r, color.g, color.b); this.lit.push(lit);
      const l = round && Math.hypot(p[0] - round[0], p[1] - round[1], p[2] - round[2]) || 1; for (let k = 0; k < 3; k++) this.normal.push(round ? (p[k] - round[k]) / l : n[k] / flat); }
  }
  quad(inner: P, a: P, b: P, c: P, d: P, color: THREE.Color, lit = 0, round?: P) { this.tri(inner, a, b, c, color, lit, round); this.tri(inner, a, c, d, color, lit, round); }
  /** Upright block; `u` is the direction of its length. */
  box(x: number, y0: number, y1: number, z: number, u: Flat, long: number, wide: number, color: THREE.Color, lit = 0, floor = false) {
    const mid: P = [x, (y0 + y1) / 2, z], at = (s: number, t: number, y: number): P => [x + u[0] * s * long / 2 - u[1] * t * wide / 2, y, z + u[1] * s * long / 2 + u[0] * t * wide / 2], o = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = [o[i], o[(i + 1) % 4]]; this.quad(mid, at(a[0], a[1], y0), at(b[0], b[1], y0), at(b[0], b[1], y1), at(a[0], a[1], y1), color, lit); }
    for (const y of floor ? [y0, y1] : [y1]) this.quad(mid, at(-1, -1, y), at(1, -1, y), at(1, 1, y), at(-1, 1, y), color, lit);
  }
  /** Turned part: radius and height from bottom to top, a colour for every ring. */
  turn(x: number, z: number, n: number, profile: (readonly [r: number, y: number])[], color: (ring: number) => THREE.Color, lit = 0) {
    for (let j = 0; j + 1 < profile.length; j++) for (let i = 0; i < n; i++) {
      const [r, y] = profile[j], [q, w] = profile[j + 1], a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, inner: P = [x, (y + w) / 2 - (r - q) * 9, z];
      const at = (s: number, h: number, g: number): P => [x + Math.sin(g) * s, h, z + Math.cos(g) * s];
      if (r > 0.001) this.tri(inner, at(r, y, a), at(r, y, b), at(q, w, b), color(j), lit);
      if (q > 0.001) this.tri(inner, at(r, y, a), at(q, w, b), at(q, w, a), color(j), lit);
    }
  }
  /** Flat, convex and level. */
  floor(points: Flat[], y: number, color: THREE.Color, lit = 0) { const p = points.map(([x, z]): P => [x, y, z]), below: P = [p[0][0], y - 1, p[0][2]]; for (let i = 1; i + 1 < p.length; i++) this.tri(below, p[0], p[i], p[i + 1], color, lit); }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('lit', new THREE.Float32BufferAttribute(this.lit, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3)); return g;
  }
}

/** One side of a house: `on` gives a point at so many metres from its right end as one looks at it, a height, and metres in front of the wall. */
function side(ring: Flat[], i: number) {
  const a = ring[i], b = ring[(i + 1) % 4], m = ring[(i + 2) % 4], long = Math.hypot(b[0] - a[0], b[1] - a[1]), u: Flat = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  const s = (m[0] - a[0]) * -u[1] + (m[1] - a[1]) * u[0] > 0 ? -1 : 1, n: Flat = [-u[1] * s, u[0] * s];
  const on = (t: number, y: number, out = 0): P => [a[0] + u[0] * t + n[0] * out, y, a[1] + u[1] * t + n[1] * out];
  const panel = (s: Shape, pts: number[][], out: number, c: THREE.Color, lit = 0) => { const inner = on(pts[0][0], pts[0][1], -5); for (let k = 1; k + 1 < pts.length; k++) s.tri(inner, on(pts[0][0], pts[0][1], out), on(pts[k][0], pts[k][1], out), on(pts[k + 1][0], pts[k + 1][1], out), c, lit); };
  const rect = (s: Shape, t0: number, t1: number, y0: number, y1: number, out: number, c: THREE.Color, lit = 0) => panel(s, [[t0, y0], [t1, y0], [t1, y1], [t0, y1]], out, c, lit);
  return { long, u, n, on, panel, rect };
}
type Side = ReturnType<typeof side>;

/** Outline of a pointed arch. */
function pointed(t: number, w: number, y0: number, y1: number): number[][] {
  const spring = y1 - w * 0.95, p = [[t - w / 2, y0], [t + w / 2, y0]];
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI / 3; p.push([t + w * (Math.cos(a) - 0.5), spring + w * Math.sin(a) * 1.09]); }
  for (let i = 4; i >= 0; i--) { const a = i / 4 * Math.PI / 3; p.push([t - w * (Math.cos(a) - 0.5), spring + w * Math.sin(a) * 1.09]); }
  return p;
}

/** Draws the whole castle, `fine` with everything one sees from the foot of the wall, otherwise only what is left at a kilometre. */
function* draw(s: Shape, fine: boolean, tiles: boolean): Generator<void> {
  const pace = new Pace(), rnd = random(11), block = [0, 1, 2, 3].map(i => side(BLOCK, i)), annex = [0, 1, 2, 3].map(i => side(ANNEX, i)), [NE, SE, SW, NW] = block;
  let window = 0; const lit = () => [1, 0, 1, 0, 0, 1, 0][window++ % 7] * (fine ? 0.9 : 2.2);

  /** Wall with windows for the far view, all in one plane: rows from bottom to top, each with its windows from right to left. */
  const pierced = (f: Side, high: number, c: THREE.Color, glow: number, rows: [y0: number, y1: number, windows: [t0: number, t1: number][]][]) => {
    let y = 655; for (const [y0, y1, windows] of rows) {
      f.rect(s, 0, f.long, y, y0, 0, c, glow); y = y1; let t = 0;
      for (const [a, b] of windows) { f.rect(s, t, a, y0, y1, 0, c, glow); f.rect(s, a, b, y0, y1, 0, C.glass, lit()); t = b; }
      f.rect(s, t, f.long, y0, y1, 0, c, glow);
    }
    f.rect(s, 0, f.long, y, high, 0, c, glow);
  };

  // Rock: from the edge of the top down to the surveyed ground, light under the terrace, old masonry towards the town.
  for (let i = 0; i < RIM.length; i++) {
    const a = RIM[i], b = RIM[(i + 1) % RIM.length], terrace = i < 7, old = i >= 14 || i < 1, inner: P = [1115, 640, 1716];
    const at = (p: typeof a, h: number, out: number): P => [p[0] + p[6] * out, h, p[1] + p[7] * out], face = terrace && !old ? C.render : old ? C.ruin : C.rock;
    // A step in the height stands at the end of the higher wall.
    const top = [Math.min(a[2], b[2]), Math.min(a[2], b[2])], foot = [a[3] - 0.4, b[3] - 0.4];
    if (!fine) s.quad(inner, at(a, foot[0], 0.7), at(b, foot[1], 0.7), at(b, top[1], 0), at(a, top[0], 0), face, GLOW * 0.7);
    else {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(long / (old ? 0.75 : 1.5)));
      const point = (k: number, h: number): P => { const y = foot[0] + (foot[1] - foot[0]) * k, z = y + (top[0] - y) * h, wild = old || h > 0.99 || top[0] - z < 2.9 ? 0 : Math.sin(k * n * 2.4 + i * 1.7 + z * 1.3) * 0.45 * Math.sin(Math.PI * k), o = (1 - h) * 0.7 + wild, p = at(a, z, o), q = at(b, z, o); return [p[0] + (q[0] - p[0]) * k, z, p[2] + (q[2] - p[2]) * k]; };
      const rows = Math.max(1, Math.round((top[0] - Math.min(...foot)) / (old ? 0.45 : 1.1)));
      for (let r = 0; r < rows; r++) for (let k = 0; k < n; k++) {
        const low = 1 - r / rows, c = old ? mix(C.ruin, r < 2 ? C.moss : C.rock, rnd() * (r < 2 ? 0.55 : 0.5), 0.8 + rnd() * 0.3) : (top[0] - Math.min(...foot)) * low > 2.9 ? mix(C.rock, rnd() < 0.3 ? C.moss : C.render, rnd() * 0.5, 0.8 + rnd() * 0.35) : mix(face, C.ruin, rnd() * 0.15, 0.96 + rnd() * 0.08);
        s.quad(inner, point(k / n, r / rows), point((k + 1) / n, r / rows), point((k + 1) / n, (r + 1) / rows), point(k / n, (r + 1) / rows), c, GLOW * 0.6);
      }
      yield* pace.rest();
    }
    const bare = mix(C.rock, C.moss, 0.25 + rnd() * 0.5), low = mix(C.moss, C.rock, rnd() * 0.3);
    // With tiles the ground below is there already: this only closes what is left under the wall.
    const under = tiles ? 2 : 0.4; s.quad(inner, at(a, foot[0], 0.7), at(b, foot[1], 0.7), at(b, b[4] - under, 5), at(a, a[4] - under, 5), bare, GLOW * 0.3);
    if (!tiles) s.quad(inner, at(a, a[4] - 0.4, 5), at(b, b[4] - 0.4, 5), at(b, b[5] - 1.5, 12), at(a, a[5] - 1.5, 12), low);
  }
  // Where tiles draw the ground, the floors stay below it: the wheels must not sink in.
  const sunk = tiles ? 0.45 : 0, flat = (i: number): Flat => [RIM[i][0], RIM[i][1]];
  s.floor([BLOCK[2], flat(7), flat(6), flat(5), flat(4), flat(3), flat(2)], TERRACE - sunk, C.floor, GLOW); s.floor([BLOCK[1], flat(7), BLOCK[2]], TERRACE - sunk, C.floor, GLOW);
  s.floor([BLOCK[3], BLOCK[2], flat(2), flat(1), flat(0), [1101, 1718.1]], TERRACE - sunk, C.floor, GLOW);
  s.floor([BLOCK[3], flat(19), flat(18), flat(17), flat(16), flat(15), BLOCK[0]], YARD - sunk, C.floor, GLOW); s.floor([BLOCK[0], flat(15), flat(14), ANNEX[0]], 660.6 - sunk, C.floor, GLOW);
  s.floor([ANNEX[0], flat(14), flat(13), flat(12), flat(11), flat(10), flat(9), ANNEX[1]], 660.3 - sunk, mix(C.moss, C.floor, 0.5)); s.floor([ANNEX[1], flat(9), flat(8), ANNEX[2]], 660.6 - sunk, C.floor);
  yield* pace.rest();

  // Block: cream render, grey cornice, parapet with merlons.
  for (const f of block) {
    const { long, u, on } = f, inside = on(long / 2, 666, -5);
    if (fine) s.quad(inside, on(0, 655), on(long, 655), on(long, CORNICE), on(0, CORNICE), C.wall, GLOW);
    else pierced(f, CORNICE, C.wall, GLOW, f === NW ? [[664.95, 666.2, [[4.2, 5.2], [6.3, 7.3], [10.2, 11.2]]], [668.1, 670.4, [[4.5, 6.1], [10.15, 11.75]]]] : f === SE ? [[664.95, 666.2, [[3.7, 4.7], [11.6, 12.6]]], [668.1, 670.4, [[3.4, 5], [11.3, 12.9]]]] : f === NE ? [[668.1, 670.4, [[3.5, 4.3]]]] : []);
    if (fine) { // the cornice stands out, with a dark gutter on it
      const beam = (y0: number, y1: number, out: number, c: THREE.Color) => { const p = on(long / 2, 0, out / 2 - 0.1); s.box(p[0], y0, y1, p[2], u, long + out * 2, out + 0.2, c, GLOW, true); };
      beam(CORNICE - 0.3, CORNICE - 0.1, 0.18, C.stone); beam(CORNICE - 0.1, CORNICE + 0.05, 0.36, C.iron);
    }
    s.quad(inside, on(0, CORNICE, 0.1), on(long, CORNICE, 0.1), on(long, ROOF, 0.1), on(0, ROOF, 0.1), C.light, GLOW);
    s.quad(on(long / 2, 666, 5), on(0, CORNICE, -0.25), on(long, CORNICE, -0.25), on(long, ROOF, -0.25), on(0, ROOF, -0.25), C.stone, 0);
    const n = Math.round(long / (fine ? 0.86 : 2.3)), wide = long / n;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * wide, w = wide * 0.55, p = on(t, 0, -0.075);
      if (f === SE && Math.abs(t - 7.5) < 1.7) continue; // the stair tower stands here
      if (fine) s.box(p[0], ROOF, MERLON, p[2], u, w, 0.35, C.light, GLOW);
      else for (const out of [0.1, -0.25]) s.quad(on(t, ROOF, -0.075), on(t - w / 2, ROOF, out), on(t + w / 2, ROOF, out), on(t + w / 2, MERLON, out), on(t - w / 2, MERLON, out), C.light, GLOW);
    }
    if (fine) s.quad([HOME.x, 660, HOME.z], on(0, ROOF, 0.1), on(long, ROOF, 0.1), on(long, ROOF, -0.25), on(0, ROOF, -0.25), C.light);
    yield* pace.rest();
  }
  s.floor(BLOCK, CORNICE + 0.1, C.stone);

  /** Two pointed windows in one stone frame; `single` for one alone. */
  const gothic = (f: Side, t: number, single = false) => {
    if (!fine) return;
    const y0 = 668.1, y1 = 670.7;
    const on = lit(); f.rect(s, t - (single ? 0.62 : 1.13), t + (single ? 0.62 : 1.13), y0 - 0.18, y0, 0.2, C.stone, GLOW);
    for (const e of single ? [0] : [-0.5, 0.5]) {
      f.panel(s, pointed(t + e, 1.02, y0, y1), 0.05, C.stone, GLOW); f.panel(s, pointed(t + e, 0.72, y0 + 0.1, y1 - 0.2), 0.1, C.white, GLOW);
      for (const q of [-0.155, 0.155]) { for (const [a, b] of [[0.16, 0.62], [0.68, 1.14], [1.2, 1.58]]) f.rect(s, t + e + q - 0.125, t + e + q + 0.125, y0 + a, y0 + b, 0.15, C.glass, on); f.panel(s, [[t + e + q * 1.8, y0 + 1.66], [t + e + q * 0.2, y0 + 1.66], [t + e + q * 0.2, y0 + 2.12], [t + e + q * 1.3, y0 + 1.9]], 0.15, C.glass, on); }
    }
  };
  const small = (f: Side, t: number, y0 = 664.85, y1 = 666.4) => {
    if (!fine) return;
    const on = lit(); f.rect(s, t - 0.62, t + 0.62, y0 - 0.05, y1, 0.05, C.stone, GLOW); f.rect(s, t - 0.72, t + 0.72, y0 - 0.17, y0 - 0.05, 0.12, C.stone, GLOW); f.rect(s, t - 0.43, t + 0.43, y0 + 0.1, y1 - 0.18, 0.1, C.white, GLOW);
    for (const q of [-0.2, 0.2]) for (const [a, b] of [[0.15, 0.52], [0.57, 0.94], [0.99, 1.32]]) f.rect(s, t + q - 0.165, t + q + 0.165, y0 + a, y0 + b, 0.15, C.glass, on);
  };
  gothic(NW, 10.95); gothic(NW, 5.3); small(NW, 10.7); small(NW, 6.8); small(NW, 4.7);
  gothic(NE, 3.9, true); gothic(SE, 12.1); gothic(SE, 4.2); small(SE, 12.1); small(SE, 4.2);
  yield* pace.rest();

  // Stair tower. Turrets a little stouter from afar, where they are thinner than a pixel.
  const { x, z, r } = TOWER, n = fine ? 24 : 9, tone = (j: number) => j < 1 ? C.wall : C.light;
  s.turn(x, z, n, fine ? [[r, 663], [r, TOWER.cornice - 0.35], [r + 0.16, TOWER.cornice - 0.2], [r + 0.42, TOWER.cornice], [r + 0.42, TOWER.cornice + 0.12], [r + 0.15, TOWER.cornice + 0.2], [r + 0.15, TOWER.gap], [r - 0.2, TOWER.gap], [r - 0.2, TOWER.cornice + 0.2], [0, TOWER.cornice + 0.2]]
    : [[r, 663], [r, TOWER.cornice - 0.3], [r + 0.35, TOWER.cornice], [r + 0.15, TOWER.gap], [0, TOWER.gap]], tone, GLOW);
  for (let i = 0, k = fine ? 12 : 6; i < k; i++) {
    const a = i / k * Math.PI * 2, u: Flat = [Math.cos(a), -Math.sin(a)], w = Math.PI * 2 * r / k * 0.6;
    s.box(x + Math.sin(a) * (r - 0.03), TOWER.gap, TOWER.top, z + Math.cos(a) * (r - 0.03), u, w, 0.35, C.light, GLOW);
  }
  if (fine) for (const [turn, y, w] of [[0.55, 677, 0.55], [0.15, 675.1, 0.55], [0.85, 671.1, 0.45], [-0.1, 669.1, 0.6], [-0.1, 666.2, 0.55]]) {
    const a = Math.atan2(SE.n[0], SE.n[1]) + turn, p = (o: number, h: number, out: number): P => [x + Math.sin(a) * (r + out) + Math.cos(a) * o, h, z + Math.cos(a) * (r + out) - Math.sin(a) * o];
    for (const [k, out, c, on] of [[1, 0.04, C.stone, GLOW], [0.6, 0.09, C.glass, lit()]] as const) { const pts = pointed(0, w * k * 1.5, y - 0.6 * (0.4 + k * 0.6), y + 0.62 * (0.4 + k * 0.6)); for (let i = 1; i + 1 < pts.length; i++) s.tri([x, y, z], p(pts[0][0], pts[0][1], out), p(pts[i][0], pts[i][1], out), p(pts[i + 1][0], pts[i + 1][1], out), c, on); }
  }
  for (const [cx, cz] of BLOCK) {
    const ox = cx + (cx - HOME.x) * 0.015, oz = cz + (cz - HOME.z) * 0.015, k = fine ? 1 : 1.35, m = fine ? 16 : 5;
    s.turn(ox, oz, m, fine ? [[0.03, 670.45], [0.3, 670.6], [0.34, 670.95], [0.62, 671.35], [0.86, 671.9], [0.86, 672.1], [0.64, 672.2], [0.64, 674.95], [0.76, 675.1], [0.95, 675.4], [0.95, 675.55], [0.9, 675.6]] : [[0.1, 670.5], [0.86, 672], [0.68 * k, 672.2], [0.68 * k, 675.5]], () => C.stone, GLOW);
    s.turn(ox, oz, fine ? 8 : 4, fine ? [[0.92, 675.55], [0.5, 675.85], [0.34, 676.2], [0.1, 678]] : [[0.95, 675.45], [0.42, 676], [0.05, 678.5]], () => C.copper, GLOW * 0.7);
    if (!fine) continue;
    s.turn(ox, oz, 8, [[0.02, 677.95], [0.15, 678.05], [0.15, 678.18], [0.02, 678.3]], () => C.copper); s.turn(ox, oz, 4, [[0.025, 678.2], [0.012, 679.3]], () => C.iron);
    const l = Math.hypot(cx - HOME.x, cz - HOME.z), q: Flat = [-(cz - HOME.z) / l, (cx - HOME.x) / l]; s.box(ox + q[1] * 0.6, 673.7, 674.35, oz - q[0] * 0.6, q, 0.3, 0.1, C.dark);
    yield* pace.rest();
  }
  // Mast with the Swiss flag, blown to the west.
  s.turn(x, z, fine ? 8 : 3, [[fine ? 0.07 : 0.14, TOWER.gap], [fine ? 0.04 : 0.1, 685.2]], () => C.white);
  const cloth = (ax: number, az: number, u: Flat, y1: number, wide: number, high: number, cross: [number, number, number], waves: number) => {
    const p = (a: number, h: number, out: number): P => { const w = Math.sin(a * waves) * 0.08 * a; return [ax + u[0] * a - u[1] * (w + out), y1 - h, az + u[1] * a + u[0] * (w + out)]; }, k = fine ? 6 : 1;
    if (!fine) { // one plane, so that the cross does not flicker
      for (const e of [1, -1]) [0, 0.36, 0.64, 1].forEach((a, i, at) => { if (i < 3) at.slice(0, 3).forEach((h, j) => s.quad(p(wide / 2, high / 2, -e * 3), p(wide * a, high * h, 0), p(wide * at[i + 1], high * h, 0), p(wide * at[i + 1], high * at[j + 1], 0), p(wide * a, high * at[j + 1], 0), i === 1 && j === 1 ? C.white : C.flag, GLOW)); });
      return;
    }
    for (const e of [1, -1]) {
      const back = p(wide / 2, high / 2, -e * 3); for (let i = 0; i < k; i++) s.quad(back, p(wide * i / k, 0, 0), p(wide * (i + 1) / k, 0, 0), p(wide * (i + 1) / k, high, 0), p(wide * i / k, high, 0), C.flag, GLOW);
      const [cx, cy, l] = cross; for (const [a, b] of [[l, l * 0.3], [l * 0.3, l]]) s.quad(back, p(cx - a, cy - b, 0.03 * e), p(cx + a, cy - b, 0.03 * e), p(cx + a, cy + b, 0.03 * e), p(cx - a, cy + b, 0.03 * e), C.white, GLOW);
    }
  };
  cloth(x, z, [-0.93, -0.37], 685.1, fine ? 1.45 : 2, fine ? 1.1 : 1.5, fine ? [0.72, 0.55, 0.34] : [1, 0.75, 0.45], 4);
  yield* pace.rest();

  // Extension of bare concrete with its large windows and the open ground floor.
  const [eNE, eSE, , eNW] = annex;
  for (const f of annex) if (fine) f.rect(s, 0, f.long, 655, DECK, 0, C.concrete, GLOW * 0.7);
    else pierced(f, DECK, C.concrete, GLOW * 0.7, f === eNW ? [[665.8, 667.4, [[0.15, 2.1], [3.5, 5.7], [7.5, 11.9]]]] : f === eNE ? [[665.5, 667, [[3.4, 5.6], [7.7, 10]]]] : f === eSE ? [[664.7, 666.2, [[0.4, 4.6], [9.9, 12.4]]]] : []);
  s.floor(ANNEX, DECK, fine ? C.floor : C.concrete);
  const pane = (f: Side, t0: number, t1: number, y0: number, y1: number, parts: number) => {
    if (!fine) return; const on = lit(); f.rect(s, t0, t1, y0, y1, 0.05, C.dark);
    const w = (t1 - t0) / parts; for (let i = 0; i < parts; i++) f.rect(s, t0 + i * w + 0.06, t0 + (i + 1) * w - 0.06, y0 + 0.06, y1 - 0.06, 0.1, mix(C.glass, C.lift, 0.35), on * 0.85);
    const a = f.on((t0 + t1) / 2, 0, 0.16); s.box(a[0], y0 + 0.4, y0 + 0.45, a[2], f.u, t1 - t0, 0.04, C.iron);
  };
  pane(eNW, 7.5, 11.9, 665.9, 667.5, 3); pane(eNW, 3.5, 5.7, 665.7, 667.2, 2); pane(eNW, 0.15, 2.1, 664.6, 667, 1); pane(eNE, 3.4, 5.6, 665.6, 667.1, 2); pane(eNE, 7.7, 10, 665.4, 666.9, 2); pane(eSE, 0.4, 4.6, 664.6, 666.3, 3); pane(eSE, 9.9, 12.4, 664.6, 666.3, 2);
  if (fine) eNW.rect(s, 0.05, 5.8, 660.8, 664.05, 0.06, C.dark); if (fine) eSE.rect(s, 7.6, 12.3, 660.4, 663.2, 0.06, C.dark);
  if (fine) {
    for (let i = 0; i < 4; i++) eSE.rect(s, 1.4 + i * 1.2, 1.8 + i * 1.2, 660.6, 663.1, 0.05, C.glass); for (const t of [1.6, 2.4]) eNE.rect(s, t, t + 0.35, 661, 664, 0.05, C.glass);
    for (const f of [eNE, eSE, eNW]) for (let t = 0.1; t <= f.long; t += 1.55) { // glass railing around the terrace on the roof
      const p = f.on(t, 0, -0.12); s.box(p[0], DECK - 0.35, DECK + 0.95, p[2], f.u, 0.05, 0.05, C.iron); const e = Math.min(f.long, t + 1.5), q = f.on((t + e) / 2, 0, -0.12); s.box(q[0], DECK + 0.93, DECK + 0.97, q[2], f.u, e - t, 0.04, C.lift);
    }
    for (const [t, d, h] of [[2.2, 1.6, 2.6], [5, 1.5, 2], [8, 1.7, 2.9], [10.4, 1.5, 2.2]]) { const p = eNE.on(t, 0, -d); s.box(p[0], DECK, DECK + 0.6, p[2], eNE.u, 0.8, 0.8, C.concrete, 0); crown(s, p[0], DECK + 0.8, p[2], h, h * 0.42, 8, rnd); }
    for (let i = 0; i < 9; i++) { const p = eNW.on(2.5 + i % 3 * 3.4, 0, -2.4 - Math.floor(i / 3) * 2.6); if (Math.hypot(p[0] - LIFT.x, p[2] - LIFT.z) > 2.6) seat(p[0], DECK, p[2]); }
    yield* pace.rest();
  }

  // Lift tower of blue-green glass, with a balcony and a bridge to the roof of the block; white flue.
  const L = LIFT, h = L.half * 2, steps = 7, bridge = (t: number, w: number, l: number, out: number) => { const p = NE.on(t, 0, out); s.box(p[0], 672.7, 672.85, p[2], NE.u, w, l, C.iron, 0, true); if (fine) for (const e of [-1, 1]) for (let i = 0; i <= 8; i++) { const q = NE.on(t + e * w / 2, 0, out - l / 2 + l * i / 8); s.box(q[0], 672.85, 673.9, q[2], NE.u, 0.03, 0.03, C.iron); } };
  if (!fine) s.box(L.x, DECK, L.top, L.z, NE.u, h, h, C.lift, GLOW * 2);
  else {
    for (let j = 0; j < steps; j++) { const y = DECK + (L.top - DECK) * j / steps, e = DECK + (L.top - DECK) * (j + 1) / steps; s.box(L.x, y, e - 0.05, L.z, NE.u, h, h, mix(C.lift, C.white, rnd() * 0.12, 0.9 + rnd() * 0.15), GLOW * 2); s.box(L.x, e - 0.05, e, L.z, NE.u, h + 0.02, h + 0.02, C.iron); }
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.box(L.x + NE.u[0] * a - NE.u[1] * b, DECK, L.top, L.z + NE.u[1] * a + NE.u[0] * b, NE.u, 0.07, 0.07, C.iron);
  }
  bridge(8, 1.2, 1.2, 0.5); bridge(8, 1.6, 1.6, 3.9);
  const flue = eNW.on(4.9, 0, -3.4); s.turn(flue[0], flue[2], fine ? 10 : 3, [[0.17, DECK], [0.17, 677.3]], () => C.white, GLOW);
  yield* pace.rest();

  /** Table with two benches or chairs, red or brown. */
  function seat(px: number, y: number, pz: number) {
    const a = rnd() * 3, u: Flat = [Math.cos(a), Math.sin(a)], c = rnd() < 0.45 ? C.red : C.wood; s.box(px, y + 0.7, y + 0.76, pz, u, 1.2, 0.75, C.wood); s.box(px, y, y + 0.7, pz, u, 0.1, 0.1, C.iron);
    for (const e of [-0.75, 0.75]) { s.box(px - u[1] * e, y + 0.4, y + 0.46, pz + u[0] * e, u, 1, 0.42, c); s.box(px - u[1] * e * 1.28, y + 0.46, y + 0.9, pz + u[0] * e * 1.28, u, 1, 0.05, c); }
  }
  // Awning in front of the short side towards the south-west.
  s.quad(SW.on(6, 660, 2), SW.on(1.2, 667.3, 0.05), SW.on(12, 667.3, 0.05), SW.on(12, 666.7, 3.6), SW.on(1.2, 666.7, 3.6), C.canvas, GLOW);
  s.quad(SW.on(6, 670, 2), SW.on(1.2, 667.25, 0.05), SW.on(12, 667.25, 0.05), SW.on(12, 666.65, 3.6), SW.on(1.2, 666.65, 3.6), C.canvas, GLOW * 3);
  if (!fine) return;
  for (const t of [1.3, 4.8, 8.3, 11.9]) { const p = SW.on(t, 0, 3.5); s.box(p[0], 663.4, 666.7, p[2], SW.u, 0.08, 0.08, C.iron); }

  // Porch with a round door beside the tower, downpipes, tables, folded parasols, lamps and railings.
  const door = SE.on(10.1, 0, 0.6); s.box(door[0], 663.4, 665.9, door[2], SE.u, 1.7, 1.3, C.wall, GLOW); s.turn(door[0], door[2], 4, [[1.35, 665.9], [0, 666.6]], () => C.iron);
  SE.panel(s, [[9.6, 663.5], [10.6, 663.5], [10.6, 664.9], [10.45, 665.25], [10.1, 665.4], [9.75, 665.25], [9.6, 664.9]], 1.27, C.wood, 0);
  for (const [f, t] of [[NW, 13.2], [NW, 1.1], [SE, 13.4], [SE, 5.6], [NE, 11.6]] as const) { const p = f.on(t, 0, 0.08); s.box(p[0], 661.5, CORNICE - 0.2, p[2], f.u, 0.11, 0.11, C.iron); }
  for (const f of [SE, SW]) for (let row = 0; row < 3; row++) for (let t = 0.8; t < f.long - 0.5; t += 2.4) {
    const p = f.on(t, 0, 1.7 + row * 2.3); if (Math.hypot(p[0] - x, p[2] - z) < 3 || Math.hypot(p[0] - door[0], p[2] - door[2]) < 2.2 || !onTerrace(p[0], p[2])) continue;
    seat(p[0], TERRACE, p[2]); if (row === 1 && rnd() < 0.55) { s.turn(p[0] + 0.9, p[2], 5, [[0.03, TERRACE], [0.03, 665], [0.2, 665.2], [0.13, 666.5], [0, 667]], () => C.canvas); }
    yield* pace.rest();
  }
  for (let i = 0; i < RIM.length; i++) {
    const a = RIM[i], b = RIM[(i + 1) % RIM.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]), u: Flat = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], y = Math.min(a[2], b[2]), at = (k: number): Flat => [a[0] + (b[0] - a[0]) * k - a[6] * 0.25, a[1] + (b[1] - a[1]) * k - a[7] * 0.25];
    const m = at(0.5); for (const e of [0.5, 0.95]) s.box(m[0], y + e, y + e + 0.04, m[1], u, long, 0.04, C.iron);
    for (let k = 0, c = Math.ceil(long / 1.4); k < c; k++) { const p = at(k / c); s.box(p[0], y - 0.1, y + 0.95, p[1], u, 0.04, 0.04, C.iron); }
    if (i < 8 || i > 17) { const p = at(0); s.box(p[0], y, y + 2.3, p[1], u, 0.06, 0.06, C.iron); s.box(p[0], y + 2.3, y + 2.62, p[1], u, 0.2, 0.2, C.white, 1.6); }
    yield* pace.rest();
  }
  // Wall below the terrace: a row of windows with green shutters. Banner on its pole towards the town.
  const shutters = side([flat(6), flat(7), flat(1), flat(0)], 0), green = paint(0x3f6b48);
  for (const t of [3.4, 6.4, 9.4]) { shutters.rect(s, t - 0.45, t + 0.45, 661.2, 662.7, 0.5, C.white, GLOW); shutters.rect(s, t - 0.36, t + 0.36, 661.3, 662.6, 0.53, C.glass, lit()); for (const e of [-0.72, 0.72]) shutters.rect(s, t + e - 0.24, t + e + 0.24, 661.2, 662.7, 0.54, green); }
  const pole = NW.on(2, 0, 1.6); s.turn(pole[0], pole[2], 8, [[0.06, 661], [0.04, 670.6]], () => C.white); cloth(pole[0], pole[2], [NW.u[0] * 0.9, NW.u[1] * 0.9], 670.4, 0.9, 4.2, [0.45, 1, 0.3], 3);
}

const onTerrace = (x: number, z: number) => { const p = RIM.slice(0, 8); let hit = false; for (let i = 0, j = 7; i < 8; j = i++) { const [a, b] = p[i], [c, d] = p[j]; if (b > z !== d > z && x < (c - a) * (z - b) / (d - b) + a) hit = !hit; } return hit && RIM.every(([a, b]) => Math.hypot(a - x, b - z) > 0.9); };

/** Crown of a tree: two rings and a tip, uneven. */
function crown(s: Shape, x: number, y: number, z: number, high: number, r: number, n: number, rnd: () => number, tone = 1) {
  const leaf = new THREE.Color(0.054, 0.088, 0.021).multiplyScalar(tone * 0.95), rings = [[0.55, 0], [1, 0.4], [0.72, 0.78]].map(([k, h]) => Array.from({ length: n }, (_, i): P => { const a = (i + rnd() * 0.5) / n * Math.PI * 2, q = r * k * (0.8 + rnd() * 0.4); return [x + Math.sin(a) * q, y + high * (h + (rnd() - 0.5) * 0.12), z + Math.cos(a) * q]; }));
  const mid: P = [x, y + high * 0.4, z], tip: P = [x, y + high, z];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (let k = 0; k < 2; k++) s.quad(mid, rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i], mark(leaf.clone().multiplyScalar((k ? 1 : 0.6) * (0.85 + rnd() * 0.3)), CROWN), 0, mid); s.tri(mid, rings[2][i], rings[2][j], tip, mark(leaf.clone().multiplyScalar(1.05 + rnd() * 0.25), CROWN), 0, mid); }
}

/** Wood right up to the walls, only where no tile brings its own trees: below the wall towards the town, higher behind. */
function wood(s: Shape, fine: boolean) {
  const rnd = random(23);
  RIM.forEach(([x, z, top, , foot, low, u, v], i) => { for (const [out, ground] of [[7, foot], [13, low]]) for (let k = 0; k < (fine ? 2 : 1); k++) {
    if (!fine && i % 2 === (out > 9 ? 1 : 0)) continue;
    const o = out + rnd() * 3, side = (fine ? (k - 0.5) * 4.5 : 0) + (rnd() - 0.5) * 2, high = Math.min(8.5 + rnd() * 5, top - 1.4 + rnd() * 2 - ground); if (high < 3.5) continue;
    crown(s, x + u * o - v * side, ground + high * 0.12, z + v * o + u * side, high * 0.88, high * (fine ? 0.36 : 0.5) + 0.6, 5, rnd, 0.8 + (i * 7 % 5) * 0.09);
  } });
  // The big lime tree beside the extension.
  s.turn(1131, 1697, 5, [[0.45, 660], [0.3, 663.5]], () => C.wood); for (const [dx, y, dz, h, w] of [[0, 664.2, 0, 8, 3.4], [2, 663, 1.2, 5.6, 2.7], [-1.9, 662.8, 1.4, 5.4, 2.6], [0.4, 663.2, -2.2, 5.6, 2.7]]) crown(s, 1131 + dx, y, 1697 + dz, h, w, fine ? 9 : 5, rnd, 0.95 + rnd() * 0.2);
}

/** Corners of a house that stands where the castle is drawn: the castle itself and its walls, not the house below it to the west. */
const mine = (x: number, z: number) => Math.hypot(x - 1115, z - 1716) < 27 && !(x < 1099 && z < 1704);

/** Numbers within `tile.buildings` of the houses that this file draws instead. */
export function castleHouses(tile: Tile): Set<number> {
  const out = new Set<number>(); if (Math.abs(tile.cx - HOME.x) > TILE || Math.abs(tile.cz - HOME.z) > TILE) return out;
  const look = (ids: Uint16Array, pos: Int16Array) => { for (let i = 0; i < ids.length; i++) if (mine(tile.cx + pos[i * 3] * 0.05, tile.cz + pos[i * 3 + 2] * 0.05)) out.add(ids[i] & 0x7fff); };
  look(tile.wallId, tile.wallPos); look(tile.roofId, tile.roofPos); return out;
}
/** The same for the boxes of the far view, by their middle. */
export const castleBox = (x: number, z: number) => Math.hypot(x - 1115, z - 1716) < 27 && mine(x, z);

export class Castle {
  readonly group = new THREE.Group();
  private far: THREE.Mesh; private near: THREE.Mesh | null = null; private work: Generator<void> | null = null; private shape: Shape | null = null;
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  private tiles: boolean;

  constructor(world: World) {
    this.tiles = world.data.tiles.some(([i, j]) => i === Math.floor(HOME.x / TILE) && j === Math.floor(HOME.z / TILE));
    this.material.onBeforeCompile = s => {
      s.uniforms.night = light.night;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float lit; varying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = lit;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit; uniform float night;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (vLit < .6 ? diffuseColor.rgb * vec3(1., .8, .52) : vec3(1., .56, .24)) * vLit * night;');
    };
    if (!this.tiles) seasonal(this.material); // the crowns of its own wood
    const s = new Shape(); for (const _ of draw(s, false, this.tiles)); if (!this.tiles) wood(s, false);
    this.far = this.mesh(s); this.group.add(this.far); this.group.position.set(HOME.x, 0, HOME.z);
  }

  private mesh(s: Shape) { const m = new THREE.Mesh(s.build(), this.material); m.matrixAutoUpdate = false; return m; }

  /** The full model is built in pieces when somebody comes near for the first time. */
  update(camera: THREE.Vector3) {
    const d = Math.hypot(camera.x - HOME.x, camera.z - HOME.z), close = d < NEAR;
    if (close && !this.near) {
      this.work ??= draw(this.shape = new Shape(), true, this.tiles);
      if (this.work.next().done) { if (!this.tiles) wood(this.shape!, true); this.near = this.mesh(this.shape!); this.near.castShadow = this.near.receiveShadow = true; this.group.add(this.near); this.shape = this.work = null; }
    }
    if (this.near) { this.near.visible = close; this.far.visible = !close; }
  }
}
