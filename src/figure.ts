import * as THREE from 'three';
import { type Field, type Vec, ball, blend, bone, carve, egg, melt, noise, pad } from './sculpt';
import { release, skin } from './nets';

/**
 * The people of the town, modelled once: a body, the clothes over it, heads, hair and hands as distance fields that melt into
 * each other (sculpt.ts), turned into meshes at the start. Rest pose: 1.75 m tall, facing +z, the left side at +x, legs straight, arms
 * straight and spread by REST, so that sleeve and trunk are one skin and still apart from each other.
 *
 * Every vertex says how much of each joint it follows. A joint turns it by its angle times that share, which keeps shoulders,
 * elbows and knees round. Builds, sexes and ages are bent into shape by the shader in body.ts, on top of the same meshes.
 */

/** Joints of the rest pose with the arms down. The same numbers appear in the shader and in the walking code. */
export const J = { hip: 0.92, knee: 0.49, ankle: 0.085, shoulder: 1.43, elbow: 1.14, hand: 0.83, thigh: 0.43, shin: 0.405, upperArm: 0.29, foreArm: 0.31 };
export const REST = 0.32, SHOULDER_X = 0.157, LEG_X = 0.088;
/** Where the neck starts and the head turns; offset between the frame of the head and the body. */
export const HEAD_AT: Vec = [0, 1.428, -0.05];

export const PART = {
  arms: 1, tee: 2, jumper: 3, jacket: 4, puffer: 5, coat: 6, trousers: 7, shorts: 8, legs: 9, skirt: 10, sneaker: 11, shoe: 12,
  short: 13, crop: 14, ring: 15, mop: 16, bob: 17, long: 18, bun: 19, tail: 20, curly: 21, beanie: 22, cap: 23,
  hat: 24, veil: 25, stand: 26, shirt: 27, hood: 28, scarf: 29, glasses: 30, backpack: 31, bag: 32, tote: 33, stick: 34, pram: 35, phone: 36,
  /** Flags without own geometry: painted on. */
  beard: 40, brows: 41,
} as const;
export const SLOT = { skin: 0, hair: 1, top: 2, bottom: 3, shoe: 4, accent: 5, bag: 6, sole: 7, dark: 8, metal: 9, face: 10, eye: 11, tights: 12, screen: 13 };

type V3 = [number, number, number];
const { sin, cos, abs, max, min, exp, hypot, atan2, PI, sqrt } = Math;
const step = (a: number, b: number, x: number) => { const k = min(1, max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const bump = (x: number, s: number) => exp(-x * x / (s * s));
/** Signed power: rounds a circle towards a box (e < 1). */
const pow = (x: number, e: number) => Math.sign(x) * abs(x) ** e;

/** Smooth curve through the rows of a table; k counts rows. */
function along(table: number[][], k: number): number[] {
  const n = table.length - 1, i = min(n - 1, max(0, Math.floor(k))), t = min(1, max(0, k - i));
  const a = table[max(0, i - 1)], b = table[i], c = table[i + 1], d = table[min(n, i + 2)];
  return b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t));
}
/** Table [key, values ...] with rising keys, sampled every `grain` and smoothed: a quick lookup for the fields. */
function curve(rows: number[][], grain = 0.01) {
  const from = rows[0][0], n = Math.ceil((rows[rows.length - 1][0] - from) / grain) + 2, w = rows[0].length - 1; let t = new Float32Array(n * w), k = 0;
  for (let i = 0; i < n; i++) {
    const y = from + i * grain; while (k < rows.length - 2 && rows[k + 1][0] < y) k++;
    const r = min(1, max(0, (y - rows[k][0]) / (rows[k + 1][0] - rows[k][0]))); for (let j = 0; j < w; j++) t[i * w + j] = mix(rows[k][j + 1], rows[k + 1][j + 1], r);
  }
  for (let pass = 0; pass < 4; pass++) t = t.map((v, i) => { const a = i - w, b = i + w; return a < 0 || b >= t.length ? v : (t[a] + 2 * v + t[b]) / 4; });
  return { t, w, from, grain, last: n - 1.001 };
}
const lookup = (rows: number[][]) => { const { t, from, grain, last } = curve(rows); return (x: number) => { const h = max(0, min(last, (x - from) / grain)), i = h | 0; return t[i] + (t[i + 1] - t[i]) * (h - i); }; };

/** Trunk or leg from cross sections: rows of [height, middle z, half width, depth in front, depth behind], around x0. */
function hull(rows: number[][], x0 = 0): Field {
  const { t, from, grain, last } = curve(rows), top = rows[rows.length - 1][0];
  return (x, y, z) => {
    const h = max(0, min(last, (y - from) / grain)), i = h | 0, k = h - i, o = i * 4, q = 1 - k;
    const cz = t[o] * q + t[o + 4] * k, w = t[o + 1] * q + t[o + 5] * k, a = z > cz ? t[o + 2] * q + t[o + 6] * k : t[o + 3] * q + t[o + 7] * k;
    const px = (x - x0) / w, pz = (z - cz) / a, k0 = sqrt(px * px + pz * pz), k1 = sqrt(px * px / (w * w) + pz * pz / (a * a));
    const d = k1 < 1e-5 ? -min(w, a) : k0 * (k0 - 1) / k1, over = max(from - y, y - top);
    return over > 0 ? (d > 0 ? sqrt(d * d + over * over) : max(d, over)) : d;
  };
}

/* ---- The body. Fields are asked for x >= 0 only; the other half is its mirror image. ---- */

const TRUNK = [[0.78, 0, 0.1, 0.06, 0.07], [0.84, 0, 0.158, 0.084, 0.1], [0.91, 0, 0.17, 0.092, 0.112], [0.98, 0, 0.163, 0.098, 0.1], [1.05, 0, 0.15, 0.1, 0.086], [1.12, 0, 0.143, 0.099, 0.08], [1.2, 0, 0.148, 0.103, 0.088],
  [1.28, 0, 0.158, 0.108, 0.1], [1.35, -0.004, 0.16, 0.103, 0.107], [1.41, -0.01, 0.146, 0.084, 0.1], [1.45, -0.014, 0.112, 0.068, 0.08], [1.48, -0.013, 0.076, 0.058, 0.064], [1.51, -0.008, 0.058, 0.054, 0.058]];
const LEG = [[0.05, -0.012, 0.03, 0.038, 0.04], [0.1, -0.012, 0.033, 0.038, 0.042], [0.17, -0.01, 0.036, 0.039, 0.046], [0.27, -0.006, 0.047, 0.044, 0.062], [0.36, -0.002, 0.053, 0.049, 0.067], [0.43, 0, 0.051, 0.052, 0.058], [0.5, 0, 0.054, 0.06, 0.054], [0.57, 0, 0.059, 0.066, 0.058],
  [0.68, 0, 0.07, 0.077, 0.072], [0.8, 0, 0.081, 0.085, 0.088], [0.9, 0, 0.084, 0.085, 0.095], [0.96, 0, 0.07, 0.07, 0.08]];
const armR = lookup([[0, 0.054], [0.06, 0.053], [0.15, 0.047], [0.26, 0.0405], [0.29, 0.041], [0.34, 0.043], [0.42, 0.037], [0.52, 0.0275], [0.56, 0.0265]]);
const sinR = sin(REST), cosR = cos(REST);
/** Position in the frame of the spread arm: way from the shoulder along it, outwards. */
const alongArm = (x: number, y: number) => (x - SHOULDER_X) * sinR - (y - J.shoulder) * cosR, offArm = (x: number, y: number) => (x - SHOULDER_X) * cosR + (y - J.shoulder) * sinR;
const inArm = (t: number, out: number, z: number): V3 => [SHOULDER_X + sinR * t + cosR * out, J.shoulder - cosR * t + sinR * out, z];

/** Shoulders, chest and back over a trunk. */
const muscles = blend(0.045, bone([0.04, 1.458, -0.022], 0.05, [0.142, 1.432, -0.012], 0.049), egg([0.07, 1.335, 0.062], [0.08, 0.065, 0.045]), egg([0.078, 1.35, -0.07], [0.07, 0.095, 0.04]));
const seat = egg([0.07, 0.905, -0.062], [0.082, 0.085, 0.066]);
const trunkField = (rows: number[][]): Field => { const h = hull(rows); return (x, y, z) => { let d = h(x, y, z); if (y > 1.18) d = melt(d, muscles(x, y, z), 0.05); if (y < 1.06) d = melt(d, seat(x, y, z), 0.05); return d; }; };
const naked = trunkField(TRUNK);

interface Upper { rows?: number[][]; off: number; sleeve: (t: number) => number; end: number; hem: number; fold: number; bunch: number; extra?: (x: number, y: number, z: number, arm: boolean, t: number) => number; cut?: Field; melt?: number }
/** Folds of cloth: soft long ones, and sharp little ridges between them. */
const drape = (x: number, y: number, z: number) => { const n = noise(x * 13, y * 34 - z * 16 + x * 20, z * 13), a = noise(x * 7 + 5, y * 17 + x * 15, z * 7); return a + 0.7 * (0.25 - abs(n)); };
/** Any garment for the upper body: trunk and sleeves in one skin. */
function upper(o: Upper): Field {
  const trunk = o.rows ? trunkField(o.rows) : naked, m = o.melt ?? 0.035;
  return (x, y, z) => {
    x = abs(x); const t = alongArm(x, y), out = offArm(x, y); let d = 9, arm = 9;
    if (t > -0.09 && out > -0.17) {
      const zc = 0.006 * step(0.25, 0.5, t), q = sqrt(out * out + (z - zc) * (z - zc) + (t < 0 ? t * t : 0)), r = armR(t) + o.sleeve(t); arm = q - r;
      if (t > 0.04 && arm < 0.05) {
        // Rings pushed up before the cuff, creases inside the elbow, long twisted folds in between.
        const l = 1 / (q + 1e-4), cx = out * l, cz = (z - zc) * l, low = bump(t - o.end + 0.05, 0.05), bend = bump(t - 0.29, 0.06);
        arm -= o.bunch * (0.0045 * low * sin(t * 210 + noise(cx * 2, cz * 2, t * 14) * 7) + 0.006 * bend * (0.25 - abs(noise(cx * 2.2 + 3, cz * 2.2, t * 34))) * (1.4 + cz)) + o.fold * r * 0.24 * noise(cx * 1.6 + 5, cz * 1.6 + t * 13, t * 20) * step(0.04, 0.16, t);
      }
      arm = max(arm, t - o.end);
    }
    if (x < 0.27) { d = trunk(x, y, z) - o.off; if (d < 0.05) d -= o.fold * 0.017 * drape(x, y, z) * (0.35 + bump(y - 1.03, 0.11) + 0.5 * bump(y - 1.27, 0.07) * step(0.07, 0.14, x)) * step(o.hem - 0.005, o.hem + 0.05, y); }
    if (o.extra) { if (d < 0.05) d -= o.extra(x, y, z, false, t); if (arm < 0.05) arm -= o.extra(x, y, z, true, t); }
    d = melt(d, arm, m); d = -melt(-d, y - o.hem, 0.012); return o.cut ? carve(d, o.cut(x, y, z), 0.006) : d;
  };
}
/** Rows for loose clothes: they hang from chest and hip instead of following the waist. */
const loose = (w: number, f: number, b: number, waist: number, hem: number) => TRUNK.map(([y, cz, a, c, d]) => {
  const k = waist * bump(y - 1.12, 0.12), low = hem * step(1.02, 0.86, y), up = step(1.5, 1.4, y);
  return [y, cz, a + w * up + 0.02 * k + low, c + f * up + 0.012 * k + low, d + b * up + 0.026 * k + low * 0.6];
});

/* ---- Head, in the frame of HEAD_AT: chin at 0.09, eyes at 0.1985, crown at 0.307, nose towards +z. ---- */

export const EYE: Vec = [0.0312, 0.1985, 0.1395], EYE_R = 0.0128;
const skull = blend(0.03, egg([0, 0.217, 0.056], [0.0745, 0.09, 0.096]), egg([0, 0.206, 0.04], [0.071, 0.08, 0.094]));
const headSolid = blend(0.028, skull, egg([0, 0.158, 0.09], [0.056, 0.064, 0.063]), bone([0.0, 0.108, 0.124], 0.0205, [0.014, 0.108, 0.121], 0.0185), ball(0.036, 0.166, 0.115, 0.026), bone([0.053, 0.143, 0.066], 0.0195, [0.03, 0.112, 0.108], 0.0175));
function headField(): Field {
  const [ex, ey, ez] = EYE, socket = egg([0.0315, 0.2, 0.158], [0.021, 0.0145, 0.0165]);
  const brow = blend(0.012, bone([0.01, 0.2135, 0.1475], 0.0085, [0.032, 0.2165, 0.139], 0.0085), bone([0.032, 0.2165, 0.139], 0.0085, [0.05, 0.21, 0.119], 0.008));
  const nose = blend(0.0075, bone([0, 0.206, 0.1475], 0.0068, [0, 0.172, 0.1655], 0.0086), ball(0, 0.1685, 0.1665, 0.0092), egg([0.0105, 0.1648, 0.1575], [0.0062, 0.0062, 0.009])), nostril = egg([0.0058, 0.1598, 0.1645], [0.0032, 0.0032, 0.005]);
  const lips = blend(0.004, bone([0.0035, 0.1405, 0.1512], 0.0042, [0.0225, 0.137, 0.14], 0.0018), bone([0, 0.1322, 0.1495], 0.0052, [0.018, 0.135, 0.1425], 0.0022)), mouth = bone([0, 0.1365, 0.1575], 0.0016, [0.0225, 0.137, 0.1435], 0.0012);
  const pinna = egg([0.0805, 0.19, 0.045], [0.0075, 0.0305, 0.0185], -0.16), shell = egg([0.0885, 0.193, 0.05], [0.0075, 0.02, 0.0105], -0.16), lobe = ball(0.0765, 0.1655, 0.053, 0.0075);
  const neck = blend(0.022, bone([0, 0.03, 0.016], 0.0535, [0, 0.13, 0.046], 0.05), bone([0.022, 0.03, 0.05], 0.011, [0.052, 0.14, 0.045], 0.013), ball(0, 0.083, 0.085, 0.012));
  const [ox, oy, oz] = HEAD_AT;
  return (x, y, z) => {
    x = abs(x); const X = x - ox, Y = y - oy, Z = z - oz; let d = Y > 0.05 ? headSolid(X, Y, Z) : 9;
    if (Y < 0.17) { d = melt(d, neck(X, Y, Z), 0.024); if (Y < 0.09) d = melt(d, naked(x, y, z) + 0.006, 0.03); }
    if (Z > 0.09 && Y > 0.11 && Y < 0.24) {
      d = melt(d, brow(X, Y, Z), 0.014); d = carve(d, socket(X, Y, Z), 0.012); d = melt(d, nose(X, Y, Z), 0.01); d = carve(d, nostril(X, Y, Z), 0.003);
      // Lids: a skin around the eyeball with a slit, lower towards the outer corner.
      const slit = max(0.1938 + 0.9 * (X - ex) ** 2 * 20 - Y, Y - 0.2019 + 14 * (X - ex + 0.002) ** 2), q = sqrt((X - ex) ** 2 + (Y - ey) ** 2 + (Z - ez) ** 2);
      d = melt(d, max(q - EYE_R - 0.0016, -slit), 0.0035);
      d = melt(d, lips(X, Y, Z), 0.006); d = carve(d, mouth(X, Y, Z), 0.003);
    }
    if (X > 0.055 && Z < 0.09 && Y > 0.14) d = melt(d, min(carve(pinna(X, Y, Z), shell(X, Y, Z), 0.005), lobe(X, Y, Z)), 0.007);
    return d;
  };
}

/* ---- Hair: a layer over the skull that thins out to nothing at the hairline, so that it grows out of the skin. ---- */

const scalp = blend(0.03, skull, egg([0, 0.13, 0.012], [0.052, 0.07, 0.05]));
interface Hair { line: number[][]; thick: (a: number, y: number, z: number) => number; lock?: number; hang?: Field; tight?: number }
/** `line`: height of the hairline by the angle from the nose (0) to the nape (PI). */
function hairField({ line, thick, lock = 1, hang, tight = 1 }: Hair): Field {
  const low = lookup(line), [ox, oy, oz] = HEAD_AT;
  return (x, y, z) => {
    const X = abs(x - ox), Y = y - oy, Z = z - oz - 0.055, a = atan2(X, Z), r = sqrt(X * X + Z * Z) + 1e-4;
    // Locks run from the crown outwards.
    const w = noise(X / r * 5 + 3, Z / r * 5, Y * 16 + r * 14) + 0.55 * noise(X / r * 13, Z / r * 13 + 7, Y * 24);
    const e = (Y - low(a)) * tight + 0.006 * w, k = step(-0.002, 0.03, e), base = scalp(X, Y, Z + 0.055);
    let d = base + 0.005 * (1 - step(-0.006, 0.004, e)) - k * (thick(a, Y, Z) + lock * 0.009 * w);
    if (hang) d = melt(d, hang(X, Y, Z + 0.055) - lock * 0.008 * w, 0.02);
    return d;
  };
}
const MAN = [[0, 0.266], [0.42, 0.267], [0.72, 0.262], [0.95, 0.24], [1.08, 0.2], [1.2, 0.176], [1.36, 0.178], [1.46, 0.212], [1.95, 0.212], [2.12, 0.165], [2.5, 0.14], [3.15, 0.134]];
const WOMAN = [[0, 0.267], [0.5, 0.264], [0.8, 0.252], [1.02, 0.225], [1.15, 0.2], [1.4, 0.195], [1.55, 0.206], [1.95, 0.204], [2.15, 0.165], [2.6, 0.14], [3.15, 0.132]];
const HAIR: [number, Hair, Vec, Vec][] = (() => {
  const lo: Vec = [-0.1, 1.53, -0.13], hi: Vec = [0.115, 1.78, 0.13], top = (y: number) => step(0.2, 0.28, y), front = (z: number) => step(-0.02, 0.09, z);
  const curtain = (drop: number, wide: number): Field => {
    const back = blend(0.03, egg([0, 0.16, 0.012], [0.079, 0.08, 0.062]), bone([0.03, 0.13, -0.004], 0.044, [0.036, drop + 0.02, -0.042], 0.032 * wide));
    const side = blend(0.02, bone([0.07, 0.215, 0.07], 0.012, [0.076, 0.15, 0.068], 0.017 * wide), bone([0.076, 0.15, 0.068], 0.017 * wide, [0.074, drop, 0.045], 0.014 * wide));
    return (x, y, z) => max(melt(back(x, y, z), side(x, y, z), 0.03), drop - y + 0.012 * noise(x * 60, 0, z * 60));
  };
  return [
    [PART.short, { line: MAN, thick: (_a, y, z) => 0.007 + 0.013 * top(y) + 0.008 * top(y) * front(z) }, lo, hi],
    [PART.crop, { line: MAN.map(([a, y]) => [a, y + 0.004 * bump(a - 0.6, 0.3)]), thick: (_a, y) => 0.0045 + 0.004 * top(y), lock: 0.45 }, lo, hi],
    [PART.ring, { line: [[0, 0.33], [0.9, 0.33], [1.1, 0.235], [1.2, 0.178], [1.36, 0.18], [1.46, 0.212], [1.95, 0.212], [2.12, 0.165], [2.5, 0.14], [3.15, 0.134]], thick: (_a, y) => 0.007 * step(0.262, 0.225, y) - 0.006 * step(0.24, 0.27, y), lock: 0.4 }, lo, hi],
    [PART.mop, { line: [[0, 0.24], [0.5, 0.238], [0.85, 0.228], [1.1, 0.19], [1.4, 0.19], [1.6, 0.2], [1.95, 0.2], [2.2, 0.16], [2.6, 0.135], [3.15, 0.125]], thick: (_a, y, z) => 0.012 + 0.009 * top(y) + 0.004 * front(z), lock: 1.35 }, lo, hi],
    [PART.bob, { line: WOMAN, thick: (_a, y) => 0.013 + 0.01 * top(y), hang: curtain(0.095, 1.05), lock: 0.9 }, [-0.1, 1.49, -0.14], hi],
    [PART.long, { line: WOMAN, thick: (_a, y) => 0.012 + 0.008 * top(y), hang: curtain(-0.035, 1.1), lock: 1.15 }, [-0.1, 1.36, -0.18], hi],
    [PART.bun, { line: WOMAN, thick: () => 0.0075, lock: 0.5, hang: egg([0, 0.262, -0.058], [0.034, 0.033, 0.03]) }, [-0.1, 1.53, -0.16], hi],
    [PART.tail, { line: WOMAN, thick: () => 0.0085, lock: 0.6, hang: blend(0.012, ball(0, 0.238, -0.058, 0.016), bone([0, 0.236, -0.07], 0.017, [0, 0.17, -0.098], 0.023), bone([0, 0.17, -0.098], 0.023, [0, 0.055, -0.088], 0.009)) }, [-0.1, 1.45, -0.2], hi],
    [PART.curly, { line: MAN, thick: (_a, y) => 0.017 + 0.02 * top(y), lock: 1.5 }, [-0.115, 1.53, -0.15], [0.13, 1.81, 0.15]],
  ];
})();

/* ---- Hands: u along the arm from the wrist, z towards the thumb, w towards the back of the hand. ---- */

const FINGERS = [[0.086, 0.0305, 0.0092, 0.94, 0.22, 0.32, 0.2], [0.09, 0.0096, 0.0095, 1.03, 0.3, 0.4, 0.24], [0.086, -0.0106, 0.0091, 0.97, 0.38, 0.46, 0.28], [0.078, -0.0288, 0.0081, 0.79, 0.44, 0.5, 0.3]]
  .map(([u, z, r, long, ...flex]) => { let a = 0, p: Vec = [u, z, 0.001]; const out: Vec[] = [p]; [0.045, 0.028, 0.021].forEach((l, i) => { a += flex[i]; p = [p[0] + cos(a) * l * long, p[1] * 0.985, p[2] - sin(a) * l * long]; out.push(p); }); return { p: out, r }; });
const handField: Field = (() => {
  const fingers = FINGERS.map(({ p, r }) => { const b = [bone(p[0], r, p[1], r * 0.98), bone(p[1], r * 0.98, p[2], r * 0.88), bone(p[2], r * 0.88, p[3], r * 0.76)]; return (x: number, y: number, z: number) => min(b[0](x, y, z), b[1](x, y, z), b[2](x, y, z)); });
  const palm = blend(0.012, ...FINGERS.map(({ p, r }) => bone([0.002, p[0][1] * 0.42, 0.001], 0.0145, [p[0][0], p[0][1], 0], r * 1.12)), egg([0.034, 0.02, -0.01], [0.033, 0.015, 0.0145]), egg([0.05, -0.018, -0.008], [0.036, 0.015, 0.0125]), bone([-0.07, 0.006, 0], 0.024, [0.004, 0.006, 0], 0.02), bone([-0.07, -0.006, 0], 0.024, [0.004, -0.006, 0], 0.02));
  const thumb = blend(0.004, bone([0.02, 0.026, -0.009], 0.0135, [0.055, 0.044, -0.018], 0.0112), bone([0.055, 0.044, -0.018], 0.0106, [0.086, 0.049, -0.025], 0.0086));
  return (u, z, w) => {
    let a = 9, b = 9; for (const f of fingers) { const d = f(u, z, w); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    return melt(melt(palm(u, z, w), max(a, (a - b) / 2 + 0.0008), 0.007), thumb(u, z, w), 0.01);
  };
})();

/* ---- Meshes ---- */

/** How a part hangs on the body: like skin; as a coat or skirt that both legs push; from the right hand; as a stick; on the ground. */
export const MODE = { skin: 0, cloak: 1, hang: 2, stick: 3, ground: 4 };
/** What a vertex carries. joint: spine, head, shoulder, elbow. limb: hip, knee, foot, finger. mark: seam, height along the cloth, way along the sleeve, free. */
interface Vertex { joint: number[]; limb: number[]; slot: number; loose: number; mark: number[]; shade: number; mode: number }
type Tell = (x: number, y: number, z: number, v: Vertex) => void;
/** A mesh that grows in typed arrays, so that building it leaves nothing behind for the garbage collector. */
export interface Mesh { points: number; corners: number; pos: Float32Array; nor: Float32Array; joint: Float32Array; limb: Float32Array; kind: Float32Array; mark: Float32Array; index: Uint32Array }
const SIZES = { pos: 3, nor: 3, joint: 4, limb: 4, kind: 4, mark: 4 } as const, KEYS = Object.keys(SIZES) as (keyof typeof SIZES)[];
export const empty = (): Mesh => ({ points: 0, corners: 0, pos: new Float32Array(0), nor: new Float32Array(0), joint: new Float32Array(0), limb: new Float32Array(0), kind: new Float32Array(0), mark: new Float32Array(0), index: new Uint32Array(0) });
function room(m: Mesh, points: number, corners: number) {
  if (m.pos.length < (m.points + points) * 3) { const n = Math.ceil((m.points + points) * 1.5); for (const k of KEYS) { const a = new Float32Array(n * SIZES[k]); a.set(m[k]); m[k] = a; } }
  if (m.index.length < m.corners + corners) { const a = new Uint32Array(Math.ceil((m.corners + corners) * 1.5)); a.set(m.index); m.index = a; }
}

/** One thing a person can wear or be: the finest mesh (valid until the next job) and how coarse its cells may get in the middle and far away. */
export interface Piece { part: number; mesh: Mesh; cells: [number, number] }

let other = new Int32Array(0), pull = new Float32Array(0);
function write(m: Mesh, part: number, count: number, p: Float32Array, n: Float32Array, corners: number, index: Uint32Array, shade: Float32Array, tell: Tell, mirror: boolean, smooth = 0) {
  room(m, mirror ? count * 2 : count, mirror ? corners * 2 : corners);
  const base = m.points, { pos, nor, joint, limb, kind, mark } = m, J0 = [0, 0, 0, 0], L0 = [0, 0, 0, 0], M0 = [9, 0, -1, 0], v: Vertex = { joint: J0, limb: L0, slot: 0, loose: 0, mark: M0, shade: 1, mode: 0 };
  for (let i = 0, o = base * 3, q = base * 4; i < count; i++, o += 3, q += 4) {
    J0[0] = J0[1] = J0[2] = J0[3] = L0[0] = L0[1] = L0[2] = L0[3] = M0[1] = M0[3] = 0; M0[0] = 9; M0[2] = -1; v.joint = J0; v.limb = L0; v.mark = M0; v.slot = v.loose = v.mode = 0; v.shade = shade[i];
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; tell(x, y, z, v); const a = v.joint, b = v.limb, c = v.mark;
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; nor[o] = n[i * 3]; nor[o + 1] = n[i * 3 + 1]; nor[o + 2] = n[i * 3 + 2];
    joint[q] = a[0]; joint[q + 1] = a[1]; joint[q + 2] = a[2]; joint[q + 3] = a[3]; limb[q] = b[0]; limb[q + 1] = b[1]; limb[q + 2] = b[2]; limb[q + 3] = b[3];
    mark[q] = c[0]; mark[q + 1] = c[1]; mark[q + 2] = c[2]; mark[q + 3] = c[3]; kind[q] = v.slot + 16 * v.mode; kind[q + 1] = part; kind[q + 2] = v.shade; kind[q + 3] = v.loose;
  }
  if (smooth && pull.length < count * 3) pull = new Float32Array(count * 6);
  for (let pass = 0; pass < smooth; pass++) { // even out the pull of the joints over the skin
    pull.fill(0, 0, count * 3); const J = base * 4 + 2, L = base * 4;
    for (let t = 0; t < corners; t += 3) for (let e = 0; e < 3; e++) { const a = index[t + e] * 3, b = index[t + (e === 2 ? 0 : e + 1)] * 4; pull[a] += joint[J + b]; pull[a + 1] += limb[L + b]; pull[a + 2]++; }
    for (let i = 0; i < count; i++) { const k = pull[i * 3 + 2]; if (k) { joint[J + i * 4] = (joint[J + i * 4] + pull[i * 3] / k) / 2; limb[L + i * 4] = (limb[L + i * 4] + pull[i * 3 + 1] / k) / 2; } }
  }
  let at = base + count, t = m.corners; const to = m.index;
  for (let i = 0; i < corners; i++) to[t++] = base + index[i];
  if (mirror) {
    if (other.length < count) other = new Int32Array(count * 2);
    for (let i = 0; i < count; i++) {
      if (p[i * 3] < 1e-5) { other[i] = base + i; continue; }
      const a = (base + i) * 3, b = at * 3, c = (base + i) * 4, e = at * 4; other[i] = at++;
      pos[b] = -pos[a]; pos[b + 1] = pos[a + 1]; pos[b + 2] = pos[a + 2]; nor[b] = -nor[a]; nor[b + 1] = nor[a + 1]; nor[b + 2] = nor[a + 2];
      for (let k = 0; k < 4; k++) { joint[e + k] = joint[c + k]; limb[e + k] = limb[c + k]; kind[e + k] = kind[c + k]; mark[e + k] = mark[c + k]; }
    }
    for (let i = 0; i < corners; i += 3) { to[t++] = other[index[i]]; to[t++] = other[index[i + 2]]; to[t++] = other[index[i + 1]]; }
  }
  m.points = at; m.corners = t;
}
/** Casts a field and writes it down; by default only its left half, and the right one as its mirror image. */
function sculpt(m: Mesh, part: number, f: Field, lo: Vec, hi: Vec, cell: number, tell: Tell, { mirror = true, single = false, shade = 0.03, smooth = 0, place }: { mirror?: boolean; single?: boolean; shade?: number; smooth?: number; place?: (p: V3) => V3 } = {}) {
  const half = mirror && !single, { count, pos, nor, dark, tris, index: all } = skin(f, half ? [-1.5 * cell, lo[1], lo[2]] : lo, hi, cell, shade);
  if (half) for (let i = 0; i < count * 3; i += 3) if (abs(pos[i]) < cell * 0.45) pos[i] = nor[i] = 0; // the row of cells on the middle plane
  // Points that no triangle uses any more would only cost time.
  const map = new Int32Array(count).fill(-1), P = new Float32Array(count * 3), N = new Float32Array(count * 3), D = new Float32Array(count); let n = 0, k = 0;
  for (let t = 0; t < tris; t += 3) {
    if (half && min(pos[all[t] * 3], pos[all[t + 1] * 3], pos[all[t + 2] * 3]) <= -1e-4) continue;
    for (let e = 0; e < 3; e++) { const i = all[t + e]; let c = map[i]; if (c < 0) { c = map[i] = n++; const a = i * 3, b = c * 3; D[c] = dark[i]; P[b] = pos[a]; P[b + 1] = pos[a + 1]; P[b + 2] = pos[a + 2]; N[b] = nor[a]; N[b + 1] = nor[a + 1]; N[b + 2] = nor[a + 2]; } all[k++] = c; }
  }
  if (place) { const z = place([0, 0, 0]); for (let i = 0; i < n * 3; i += 3) { const a = place([P[i], P[i + 1], P[i + 2]]), b = place([N[i], N[i + 1], N[i + 2]]); for (let e = 0; e < 3; e++) { P[i + e] = a[e]; N[i + e] = b[e] - z[e]; } } turned(P, N, all, k); }
  write(m, part, n, P, N, k, all, D, tell, mirror, smooth);
}
/** Puts the triangles the right way round where a placement mirrors them. */
function turned(p: Float32Array, n: Float32Array, index: Uint32Array, corners: number) {
  if (!corners) return; const [a, b, c] = [0, 1, 2].map(i => new THREE.Vector3().fromArray(p, index[i] * 3));
  if (b.sub(a).cross(c.sub(a)).dot(new THREE.Vector3().fromArray(n, index[0] * 3)) > 0) return;
  for (let t = 0; t < corners; t += 3) { const k = index[t + 1]; index[t + 1] = index[t + 2]; index[t + 2] = k; }
}

/** A sheet of nu x nv points, closed around u if wrap. Its outside looks away from the middle; `both` adds the inside. */
function sheet(m: Mesh, part: number, nu: number, nv: number, wrap: boolean, f: (u: number, v: number) => V3, tell: Tell, { both = false, mirror = false, shade }: { both?: boolean; mirror?: boolean; shade?: (x: number, y: number, z: number) => number } = {}) {
  const p: number[] = [], tri: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) p.push(...f(i / (wrap ? nu : nu - 1), j / (nv - 1)));
  for (let j = 0; j + 1 < nv; j++) for (let i = 0; i < (wrap ? nu : nu - 1); i++) { const a = j * nu + i, b = j * nu + (i + 1) % nu; tri.push(a, b, a + nu, b, b + nu, a + nu); }
  const n = new Float32Array(p.length), mid = [0, 1, 2].map(k => { let s = 0; for (let i = k; i < p.length; i += 3) s += p[i]; return s * 3 / p.length; }), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let out = 0;
  for (let t = 0; t < tri.length; t += 3) {
    a.fromArray(p, tri[t] * 3); b.fromArray(p, tri[t + 1] * 3).sub(a); c.fromArray(p, tri[t + 2] * 3).sub(a); b.cross(c);
    for (let q = 0; q < 3; q++) { const o = tri[t + q] * 3; n[o] += b.x; n[o + 1] += b.y; n[o + 2] += b.z; } out += b.x * (a.x - mid[0]) + b.y * (a.y - mid[1]) + b.z * (a.z - mid[2]);
  }
  for (let i = 0; i < n.length; i += 3) { const l = (out < 0 ? -1 : 1) / (hypot(n[i], n[i + 1], n[i + 2]) || 1); n[i] *= l; n[i + 1] *= l; n[i + 2] *= l; }
  const P = new Float32Array(p), front = new Uint32Array(tri), back = new Uint32Array(tri), light = new Float32Array(p.length / 3).fill(1), points = light.length; for (let t = 0; t < tri.length; t += 3) { back[t + 1] = tri[t + 2]; back[t + 2] = tri[t + 1]; }
  if (shade) for (let i = 0; i < points; i++) light[i] = shade(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  write(m, part, points, P, n, tri.length, out < 0 ? back : front, light, tell, mirror);
  if (both) write(m, part, points, P, n.map(v => -v), tri.length, out < 0 ? front : back, light.map(v => v * 0.55), tell, mirror);
}
/** Horizontal rings [y, x, z, half width, depth in front, depth behind] joined to a smooth tube. */
const loft = (m: Mesh, part: number, table: number[][], nu: number, nv: number, tell: Tell, e = 1, o: Parameters<typeof sheet>[7] = {}) => sheet(m, part, nu, nv, true, (u, v) => {
  const [y, x, z, w, f, b] = along(table, v * (table.length - 1)), c = pow(cos(u * 2 * PI), e), s = pow(sin(u * 2 * PI), e); return [x + max(0, w) * c, y, z + max(0, s > 0 ? f : b) * s];
}, tell, o);
/** Round bar along points. */
function rod(m: Mesh, part: number, points: V3[], r: number, nu: number, tell: Tell, closed = false, mirror = false) {
  const n = points.length, up = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const frames = points.map((_, i) => {
    const p = points[closed ? (i + n - 1) % n : max(0, i - 1)], q = points[closed ? (i + 1) % n : min(n - 1, i + 1)];
    d.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); up.set(abs(d.x) > 0.8 ? 0 : 1, 0, abs(d.x) > 0.8 ? 1 : 0);
    a.crossVectors(d, up).normalize(); b.crossVectors(a, d); return [a.clone(), b.clone()];
  }), k = closed ? n + 1 : n;
  sheet(m, part, nu, k, true, (u, v) => { const i = Math.round(v * (k - 1)) % n, [s, t] = frames[i], c = cos(u * 2 * PI) * r, w = sin(u * 2 * PI) * r; return [points[i][0] + s.x * c + t.x * w, points[i][1] + s.y * c + t.y * w, points[i][2] + s.z * c + t.z * w]; }, tell, { mirror });
}

export function append(m: Mesh, to: Mesh) {
  room(to, m.points, m.corners); for (const k of KEYS) to[k].set(m[k].subarray(0, m.points * SIZES[k]), to.points * SIZES[k]);
  for (let i = 0; i < m.corners; i++) to.index[to.corners + i] = to.points + m.index[i]; to.points += m.points; to.corners += m.corners;
}
/** The same mesh with coarser cells: points that share a cell, a side and a material become one. */
export function coarsen(m: Mesh, cell: number, out: Mesh) {
  const count = m.points, map = new Int32Array(count), kinds: number[] = [], base = out.points, { pos, nor, kind } = m, bits = 33 - Math.clz32(count | 1), table = new Int32Array(1 << bits), keys = new Int32Array(count + 1); let id = 0;
  for (let i = 0; i < count; i++) {
    const a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2], ax = abs(a), ay = abs(b), az = abs(c), face = ax > ay && ax > az ? (a > 0 ? 0 : 1) : ay > az ? (b > 0 ? 2 : 3) : c > 0 ? 4 : 5;
    let k = kinds.indexOf(kind[i * 4]); if (k < 0) k = kinds.push(kind[i * 4]) - 1;
    // Cells and kinds of one piece fit into the bits of one number; a small hash table finds it again.
    const key = (((Math.round(pos[i * 3] / cell) + 128) * 256 + Math.floor(pos[i * 3 + 1] / cell) + 16) * 512 + Math.floor(pos[i * 3 + 2] / cell) + 256) * 48 + k * 6 + face | 0;
    let h = Math.imul(key, 0x9e3779b1) >>> 32 - bits; while (table[h] && keys[table[h]] !== key) h = h + 1 & table.length - 1;
    if (!table[h]) { table[h] = ++id; keys[id] = key; } map[i] = table[h] - 1;
  }
  const hits = new Float32Array(id); for (let i = 0; i < count; i++) hits[map[i]]++;
  room(out, id, m.corners);
  for (const n of KEYS) {
    const w = SIZES[n], from = m[n], to = out[n], sum = new Float64Array(id * w);
    for (let i = 0; i < count; i++) for (let j = 0, o = map[i] * w; j < w; j++) sum[o + j] += from[i * w + j];
    for (let k = 0; k < id; k++) { const l = n === 'nor' ? sqrt(sum[k * 3] ** 2 + sum[k * 3 + 1] ** 2 + sum[k * 3 + 2] ** 2) || 1 : hits[k]; for (let j = 0; j < w; j++) to[(base + k) * w + j] = sum[k * w + j] / l; }
  }
  let o = out.corners; for (let t = 0; t < m.corners; t += 3) { const a = map[m.index[t]], b = map[m.index[t + 1]], c = map[m.index[t + 2]]; if (a !== b && b !== c && a !== c) { out.index[o++] = base + a; out.index[o++] = base + b; out.index[o++] = base + c; } }
  out.points += id; out.corners = o;
}

export function geometry(m: Mesh): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(), n = m.points, small = (a: Float32Array, k: number, low: number) => { const o = low ? new Int8Array(n * k) : new Uint8Array(n * k), s = low ? 127 : 255; for (let i = 0; i < o.length; i++) o[i] = Math.round(min(1, max(low, a[i])) * s); return o; };
  g.setAttribute('position', new THREE.BufferAttribute(m.pos.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(small(m.nor, 3, -1), 3, true));
  for (const k of ['joint', 'limb'] as const) g.setAttribute(k, new THREE.BufferAttribute(small(m[k], 4, 0), 4, true));
  g.setAttribute('kind', new THREE.BufferAttribute(m.kind.slice(0, n * 4), 4)); g.setAttribute('mark', new THREE.BufferAttribute(m.mark.slice(0, n * 4), 4));
  const index = m.index.subarray(0, m.corners); g.setIndex(new THREE.BufferAttribute(n > 65535 ? index.slice() : new Uint16Array(index), 1)); return g;
}
/** All pieces are done: the working memory may go. */
export function done() { release(); other = new Int32Array(0); pull = new Float32Array(0); }

/* ---- Who follows which joint ---- */

const spine = (y: number) => step(0.98, 1.26, y);
const onHead: Tell = (_x, _y, _z, v) => { v.joint[0] = v.joint[1] = 1; };
const slot = (s: number, then: Tell, shade = 1): Tell => (x, y, z, v) => { v.slot = s; v.shade *= shade; then(x, y, z, v); };
const cloak = (y: number, v: Vertex, full: number) => { v.limb[0] = full * step(0.99, 0.82, y); v.mode = MODE.cloak; };
/** Upper garments and bare arms. `hem` is where the cloth ends; it gives way to the thighs a little. */
const arms = (slot_: number, off: number, hem = 0): Tell => (x, y, z, v) => {
  const ax = abs(x), t = alongArm(ax, y), out = offArm(ax, y), dArm = hypot(out, z, min(0, t)) - armR(t) - off, dTrunk = naked(ax, y, z) - off;
  const arm = step(-0.025, 0.025, dTrunk - dArm) * step(0.87, 0.895, y), w = step(-0.055, 0.075, t) * arm;
  v.slot = slot_; v.joint = [spine(y), 0, w, step(0.235, 0.345, t) * arm]; if (arm > 0.5) v.joint[0] = 1;
  const seam = min(abs(dTrunk - dArm) + max(0, 1.27 - y), arm > 0.6 ? hypot(z + 0.01, max(0, out)) * 1.0 : ax > 0.09 ? abs(z + 0.012) : 9);
  v.mark = [seam, arm > 0.5 ? J.shoulder - t : y, arm > 0.5 ? t : -1, 0]; v.loose = arm > 0.5 ? step(0.05, 0.2, t) : step(1.42, 1.2, y);
  if (hem && arm < 0.5) cloak(y, v, hem);
};
const legs = (slot_: number): Tell => (x, y, z, v) => {
  const ax = abs(x), side = y > 0.79 ? step(0, 0.055, ax) : 1; v.slot = slot_; v.joint[0] = spine(y);
  v.limb = [step(0.99, 0.8, y) * side, step(0.555, 0.425, y), 0, 0]; v.mark = [ax > LEG_X ? abs(z + 0.004) : hypot(z + 0.004, 0.0), y, -1, 0]; v.loose = 0.35 + 0.65 * step(0.75, 0.3, y);
};
const foot = (s: number): Tell => (_x, y, z, v) => { v.slot = s; v.limb = [1, 1, 1, 0]; v.mark = [9, y, z, 0]; };
const onChest: Tell = (_x, _y, _z, v) => { v.joint[0] = 1; };
/** Hangs from the right hand, or stands on the ground by itself. */
const hang: Tell = (_x, _y, _z, v) => { v.mode = MODE.hang; }, stick: Tell = (_x, _y, _z, v) => { v.mode = MODE.stick; }, ground: Tell = (_x, _y, _z, v) => { v.mode = MODE.ground; };

/* ---- All pieces. Each is one job, so that the caller may spread them over several frames. ---- */

const CELL = 0.0138;
export function jobs(): (() => Piece)[] {
  const list: (() => Piece)[] = [], mesh = empty(), add = (part: number, cells: [number, number], make: (m: Mesh) => void) => list.push(() => { mesh.points = mesh.corners = 0; make(mesh); return { part, mesh, cells }; });

  add(0, [0.0085, 0.03], m => { // head with neck, eyes
    sculpt(m, 0, headField(), [0, 1.425, -0.12], [0.1, 1.745, 0.14], 0.0045, (x, y, z, v) => {
      const Y = y - HEAD_AT[1], Z = z - HEAD_AT[2]; v.slot = SLOT.face; v.joint = [1, step(0.045, 0.14, Y), 0, 0]; v.mark = [0, Y, Z, abs(x) > 0.066 && Z < 0.075 ? 1 : 0];
    }, { shade: 0.016 });
    const [ex, ey, ez] = EYE; sheet(m, 0, 12, 7, true, (u, v) => { const a = v * 1.75, r = sin(a) * EYE_R; return [ex + cos(u * 2 * PI) * r, HEAD_AT[1] + ey + sin(u * 2 * PI) * r, HEAD_AT[2] + ez + cos(a) * EYE_R]; }, slot(SLOT.eye, onHead), { mirror: true });
  });
  add(0, [0.0105, 0.04], m => sculpt(m, 0, (x, y, z) => handField(-y, z, x), [-0.075, -0.2, -0.05], [0.032, 0.06, 0.075], 0.0055, (x, y, z, v) => {
    const u = alongArm(x, y) - 0.54; v.slot = SLOT.skin; v.joint = [1, 0, 1, 1]; v.limb[3] = z < 0.04 || u > 0.1 ? step(0.074, 0.165, u) : 0; v.mark = [9, u, 0.54 + u, 0];
  }, { single: true, shade: 0.012, place: ([x, y, z]) => inArm(0.54 - y, x, z + 0.006) }));
  add(PART.arms, [0.022, 0.05], m => { const f = upper({ off: 0, sleeve: () => 0, end: 0.55, hem: 0, fold: 0, bunch: 0 }); sculpt(m, PART.arms, (x, y, z) => max(f(x, y, z), 0.1 - x), [0, 0.88, -0.09], [0.39, 1.5, 0.09], 0.0145, arms(SLOT.skin, 0), { single: true, smooth: 2 }); });

  const top = (part: number, o: Upper, tell: Tell, lo: number, cell = CELL, deep = 0) => add(part, [0.021, 0.055], m => sculpt(m, part, upper(o), [0, lo - 0.02, -0.19 - deep], [0.41, 1.53, 0.17 + deep], cell, tell, { smooth: 3, shade: 0.045 }));
  const crew = (r: number, dip: number): Field => blend(0.02, bone([0, 1.5, -0.02], r, [0, 1.6, 0.01], r + 0.01), ball(0, 1.5 - dip, 0.045, r * 0.8));
  top(PART.tee, { rows: loose(0.004, 0.004, 0.004, 0.6, 0.012), off: 0.009, sleeve: t => 0.007 + 0.012 * step(0, 0.2, t), end: 0.2, hem: 0.885, fold: 0.55, bunch: 0, cut: crew(0.063, 0.012) }, arms(SLOT.top, 0.007, 0.35), 0.885);
  top(PART.jumper, { rows: loose(0.006, 0.005, 0.006, 0.6, 0.006), off: 0.011, sleeve: t => 0.012 + 0.006 * step(0.1, 0.4, t) - 0.006 * step(0.49, 0.525, t), end: 0.53, hem: 0.87, fold: 0.8, bunch: 1, cut: crew(0.062, 0.004) }, arms(SLOT.top, 0.011, 0.35), 0.87);
  top(PART.jacket, { rows: loose(0.012, 0.012, 0.012, 0.8, 0.008), off: 0.014, sleeve: t => 0.011 + 0.012 * step(0.02, 0.3, t) - 0.004 * step(0.48, 0.53, t), end: 0.535, hem: 0.855, fold: 1, bunch: 1.15, cut: crew(0.066, 0) }, arms(SLOT.top, 0.017, 0.4), 0.855);
  /** Quilting in rows that run round trunk and sleeves. */
  const quilt = (_x: number, y: number, _z: number, arm: boolean, t: number) => { const b = ((arm ? J.shoulder - t : y) / 0.058) % 1; return 0.014 * sqrt(max(0, 1 - (2 * b - 1) ** 2)) * (arm ? step(-0.02, 0.05, t) : step(1.5, 1.44, y)); };
  top(PART.puffer, { rows: loose(0.012, 0.014, 0.014, 0.9, 0.004), off: 0.013, sleeve: t => 0.014 + 0.006 * step(0.05, 0.3, t) - 0.008 * step(0.5, 0.535, t), end: 0.535, hem: 0.865, fold: 0.6, bunch: 0.4, extra: quilt, cut: crew(0.067, 0) }, arms(SLOT.top, 0.02, 0.4), 0.865, 0.0125);
  const long = [[0.52, 0, 0.216, 0.145, 0.168], [0.62, 0, 0.207, 0.139, 0.16], [0.74, 0, 0.196, 0.131, 0.15], ...loose(0.013, 0.011, 0.012, 0.7, 0.012).filter(r => r[0] > 0.8)];
  // Lapels lie on the chest, the front closes left over right below them.
  const lapel = (x: number, y: number, z: number, arm: boolean) => { if (arm || z < 0.02) return y < 0.95 && !arm ? 0.013 * noise(x * 15, y * 2.5, z * 15 + 4) * step(0.95, 0.75, y) : 0; const v = vee(y), w = 0.045 * step(1.17, 1.3, y); return (y > 1.17 && x < v + w ? (x < v ? -0.012 * step(0, 0.008, v - x) : 0.006 * step(v + w, v + w - 0.006, x)) : 0) + (y < 0.95 ? 0.013 * noise(x * 15, y * 2.5, z * 15 + 4) * step(0.95, 0.75, y) : 0); };
  top(PART.coat, { rows: long, off: 0.015, sleeve: t => 0.012 + 0.012 * step(0.02, 0.3, t), end: 0.535, hem: 0.53, fold: 0.6, bunch: 0.55, extra: lapel, cut: crew(0.066, 0.02) }, (x, y, z, v) => { arms(SLOT.top, 0.017, 0.92)(x, y, z, v); if (y < 0.95) v.loose = 1; }, 0.53, 0.0155, 0.02);

  const pants = (rows: number[][], hem: (z: number) => number, fold: number): Field => {
    const leg = hull(rows, LEG_X), hip = trunkField(TRUNK);
    return (x, y, z) => {
      x = abs(x); let d = y > 0.72 ? hip(x, y, z) - 0.009 + 0.012 * step(0.9, 0.96, y) : 9;
      let l = leg(x, y, z);
      if (l < 0.05) { // creases behind the knee, rings where the cloth meets the shoe, pulls from the crotch
        const a = atan2(x - LEG_X, z), cx = sin(a), cz = cos(a);
        l -= fold * (0.0115 * noise(cx * 1.8 + 2, cz * 1.8 + y * 9, y * 17) * (0.6 + bump(y - 0.47, 0.13)) + 0.0055 * bump(y - 0.11, 0.075) * sin(y * 175 + noise(cx * 1.6, cz * 1.6, y * 15) * 6) + 0.008 * bump(y - 0.46, 0.07) * (0.2 - abs(noise(cx * 2 + 9, cz * 2, y * 40))) * (1.2 - cz) + 0.008 * bump(y - 0.8, 0.07) * (0.25 - abs(noise(cx * 3, cz * 3 + 4, y * 30 + cx * 6))));
      }
      d = melt(d, l, 0.022); return max(d, hem(z) - y, y - 1.04);
    };
  };
  const straight = [[0.02, -0.004, 0.06, 0.074, 0.07], [0.12, -0.006, 0.057, 0.064, 0.066], [0.28, -0.004, 0.058, 0.057, 0.068], [0.4, 0, 0.061, 0.061, 0.07], [0.5, 0, 0.064, 0.068, 0.065], [0.68, 0, 0.077, 0.084, 0.08], [0.8, 0, 0.0865, 0.092, 0.097], [0.9, 0, 0.09, 0.094, 0.103], [0.96, 0, 0.074, 0.074, 0.084]];
  add(PART.trousers, [0.021, 0.055], m => sculpt(m, PART.trousers, pants(straight, z => 0.03 + 0.02 * step(0, 0.06, z), 1), [0, 0.01, -0.16], [0.2, 1.06, 0.13], CELL, legs(SLOT.bottom), { smooth: 2, shade: 0.04 }));
  const wide = [[0.44, 0, 0.083, 0.088, 0.086], [0.6, 0, 0.083, 0.089, 0.086], [0.75, 0, 0.087, 0.093, 0.094], ...straight.filter(r => r[0] > 0.78)];
  add(PART.shorts, [0.021, 0.055], m => sculpt(m, PART.shorts, pants(wide, () => 0.5, 0.8), [0, 0.48, -0.16], [0.2, 1.06, 0.13], 0.0145, legs(SLOT.bottom), { smooth: 2, shade: 0.04 }));
  add(PART.legs, [0.021, 0.055], m => { const leg = hull(LEG, LEG_X), cap = ball(LEG_X, 0.495, 0.035, 0.03); sculpt(m, PART.legs, (x, y, z) => max(melt(leg(x, y, z), cap(x, y, z), 0.03), y - 0.93), [0.0, 0.04, -0.12], [0.2, 0.95, 0.11], 0.0145, legs(SLOT.tights), { single: true, shade: 0.03 }); });
  add(PART.skirt, [0.03, 0.06], m => {
    const rows = [[1.05, 0, 0, 0.157, 0.107, 0.095], [0.99, 0, 0, 0.17, 0.106, 0.112], [0.9, 0, 0, 0.183, 0.11, 0.127], [0.75, 0, 0, 0.195, 0.124, 0.138], [0.6, 0, 0, 0.207, 0.137, 0.15], [0.5, 0, 0, 0.215, 0.146, 0.158]];
    sheet(m, PART.skirt, 64, 22, true, (u, v) => { // pleats grow towards the hem
      const [y, , z, w, f, b] = along(rows, v * 5), a = u * 2 * PI, c = cos(a), s = sin(a), k = 1 + (0.045 * sin(a * 11 + 2 * noise(c * 2, s * 2, 3)) + 0.05 * noise(c * 3, s * 3, y * 2)) * step(0.95, 0.55, y); return [c * w * k, y, z + s * (s > 0 ? f : b) * k];
    }, (_x, y, _z, v) => { v.slot = SLOT.bottom; v.joint[0] = spine(y); cloak(y, v, 1); v.mark[0] = 9; v.mark[1] = y; v.loose = 1; }, { both: true, shade: (_x, y) => mix(0.8, 1, step(0.5, 0.56, y)) });
  });

  // Shoes, along z, toes a little outwards.
  const shod = (part: number, sport: boolean) => add(part, [0.02, 0.045], m => {
    const last = (y: number, r: number) => blend(0.03, bone([0.002, y, 0.142], 0.037 * r, [0.006, y, 0.09], 0.044 * r), bone([0.006, y, 0.09], 0.044 * r, [0, y, -0.045], 0.032 * r));
    const over = blend(0.03, last(0.042, 0.95), bone([0, 0.05, 0.11], 0.024, [0, 0.086, 0.015], 0.033), bone([0, 0.055, -0.045], 0.031, [0, sport ? 0.1 : 0.12, -0.016], sport ? 0.04 : 0.036)), mouth = bone([0, 0.105, -0.01], 0.033, [0, 0.16, -0.008], 0.036), flat = last(0.03, 1.06);
    const tilt = sin(0.1), c = cos(0.1), lift = (z: number) => max(0, z - 0.12) * 0.13;
    sculpt(m, part, (x, y, z) => {
      const X = (x - LEG_X) * c - z * tilt, Z = z * c + (x - LEG_X) * tilt, body = max(sport ? carve(over(X, y, Z), mouth(X, y, Z), 0.006) : over(X, y, Z), 0.016 - y, y - (sport ? 0.115 : 0.16));
      return min(body, max(flat(X, 0.03, Z), abs(y - 0.0145 - lift(Z)) - (sport ? 0.0135 : 0.0085)));
    }, [0.02, -0.004, -0.095], [0.175, sport ? 0.13 : 0.175, 0.2], 0.008, (x, y, z, v) => { foot(SLOT.shoe)(x, y, z, v); const X = (x - LEG_X) * c - z * tilt; v.mark = [9, y - lift(z), z, X]; }, { single: true, shade: 0.015 });
  });
  shod(PART.sneaker, true); shod(PART.shoe, false);

  for (const [part, h, lo, hi] of HAIR) add(part, [0.0145, 0.04], m => sculpt(m, part, hairField(h), lo, hi, 0.0086, (x, y, z, v) => { v.slot = SLOT.hair; v.joint = [1, step(1.4, 1.56, y), 0, 0]; const Z = z - HEAD_AT[2] - 0.055, r = hypot(x, Z) + 1e-4; v.mark = [x / r, Z / r, y - HEAD_AT[1] - r * 0.8, 0]; }, { shade: 0.03 }));

  // Headgear sits over the hair; what sticks out above its rim is pressed down by the shader.
  const over = (thick: number): Field => { const s = blend(0.03, skull, egg([0, 0.235, 0.048], [0.079, 0.078, 0.1])); return (x, y, z) => s(x, y - HEAD_AT[1], z - HEAD_AT[2]) - thick; };
  const capped = (s: number): Tell => (x, y, z, v) => { v.slot = s; onHead(x, y, z, v); v.mark = [9, y - HEAD_AT[1], -1, atan2(x, z)]; };
  add(PART.beanie, [0.018, 0.04], m => { const f = over(0.011); sculpt(m, PART.beanie, (x, y, z) => { const Y = y - HEAD_AT[1], rim = 0.232 - 0.12 * step(0.02, -0.09, z) * 0.35, roll = bump(Y - rim - 0.02, 0.021) * 0.0075, crown = 0.016 * step(0.29, 0.33, Y); return carve(f(x, y, z) - roll - crown - 0.004 * noise(x * 24, y * 24, z * 24) * step(rim + 0.05, rim + 0.07, Y), Y - rim, 0.008); }, [0, 1.6, -0.14], [0.12, 1.8, 0.14], 0.0088, capped(SLOT.accent), { shade: 0.02 }); });
  add(PART.cap, [0.018, 0.04], m => {
    const f = over(0.0095), [, oy, oz] = HEAD_AT;
    sculpt(m, PART.cap, (x, y, z) => { const X = abs(x), Y = y - oy, Z = z - oz, peak = max(hypot(X / 0.076, (Z - 0.135) / 0.092) - 1, 0) * 0.08 + (Z < 0.11 ? 0.11 - Z : 0), slab = abs(Y - 0.243 + X * X * 4.2 + (Z - 0.14) * 0.22) - 0.0046; return melt(max(f(x, y, z), 0.236 - Y - 0.05 * step(0.05, -0.05, Z)), max(peak, slab), 0.005); }, [0, 1.6, -0.14], [0.12, 1.77, 0.2], 0.008, capped(SLOT.accent), { shade: 0.02 });
  });
  add(PART.hat, [0.02, 0.045], m => loft(m, PART.hat, [[0.25, 0, 0, 0.082, 0.102, 0.102], [0.243, 0, 0, 0.116, 0.14, 0.138], [0.24, 0, 0, 0.133, 0.158, 0.154], [0.244, 0, 0, 0.134, 0.159, 0.155], [0.25, 0, 0, 0.112, 0.134, 0.132], [0.256, 0, 0, 0.091, 0.112, 0.112], [0.272, 0, 0, 0.0885, 0.109, 0.109], [0.32, 0, 0, 0.083, 0.101, 0.1], [0.348, 0, 0, 0.074, 0.09, 0.09], [0.356, 0, 0, 0.055, 0.07, 0.07], [0.348, 0, 0, 0.02, 0.04, 0.04], [0.346, 0, 0, 0, 0, 0]].map(([y, x, z, ...r]) => [HEAD_AT[1] + y, x, z - 0.002, ...r]), 36, 40, capped(SLOT.accent), 1, { shade: (_x, y) => mix(0.72, 1, step(1.67, 1.69, y)) }));
  add(PART.veil, [0.02, 0.045], m => { // headscarf: over the hair, closed under the chin, its end on chest and shoulders
    const hood = blend(0.05, egg([0, 0.21, 0.042], [0.09, 0.105, 0.112]), bone([0, 0.12, 0.05], 0.072, [0, 0.03, 0.02], 0.078), egg([0, -0.01, 0.045], [0.15, 0.055, 0.1])), face = egg([0, 0.178, 0.16], [0.0545, 0.083, 0.075]);
    sculpt(m, PART.veil, (x, y, z) => { const Y = y - HEAD_AT[1], Z = z - HEAD_AT[2]; return carve(hood(x, Y, Z) - 0.011 * drape(abs(x) * 1.2, y * 1.1, z) * step(0.2, 0.05, Y), face(x, Y, Z), 0.008); }, [0, 1.36, -0.12], [0.18, 1.76, 0.17], 0.0112, (x, y, z, v) => { v.slot = SLOT.accent; v.joint = [1, step(1.44, 1.56, y), 0, 0]; v.mark = [9, y, -1, atan2(x, z)]; }, { shade: 0.03 });
  });

  // What closes the clothes around the neck.
  const atNeck: Tell = (_x, y, _z, v) => { v.slot = SLOT.top; v.joint = [1, 0.3 * step(1.46, 1.55, y), 0, 0]; v.mark = [9, y, -1, 4]; };
  add(PART.stand, [0.02, 0.05], m => sheet(m, PART.stand, 40, 12, true, (u, v) => { // up outside, over the edge, down inside, a small gap at the zip
    const a = (u - 0.5) * 2 * PI, w = v * 11, k = w < 6 ? w / 6 : 1 - (w - 6) / 5, out = w < 6 ? 0.0065 : w > 7 ? -0.004 : 0.001, y = 1.462 + 0.058 * k + 0.012 * cos(a) * -1, open = 0.012 * k * bump(a, 0.45), r = 0.0755 - 0.007 * k + out + 0.0015 * sin(a * 5 + w);
    return [sin(a) * r * 0.97, y - open, -0.012 + 0.012 * k + cos(a) * (r + 0.004)];
  }, atNeck, { shade: (_x, y, z) => mix(0.6, 1, step(1.462, 1.485, y)) * (z < 0.03 ? 0.95 : 1) }));
  add(PART.shirt, [0.02, 0.05], m => sheet(m, PART.shirt, 36, 9, false, (u, v) => { // folded collar with two points
    const a = (u - 0.5) * 2 * PI * 0.965 + PI, w = v * 8, front = max(0, -cos(a)) ** 6, k = w < 3 ? w / 3 : 1 - (w - 3) / 5 * (1 + 0.55 * front), out = w < 3 ? 0 : 0.003 + 0.012 * (w - 3) / 5, r = 0.063 + out;
    return [-sin(a) * r * 0.97, 1.474 + 0.03 * k + 0.011 * cos(a), -0.008 - cos(a) * (r + 0.004) + 0.005 * k];
  }, (x, y, z, v) => { atNeck(x, y, z, v); v.mark[3] = 5; }, { both: true }));
  add(PART.hood, [0.025, 0.055], m => { // lies on the back, its rim round the neck
    const rim = blend(0.02, bone([0.0, 1.452, 0.084], 0.014, [0.05, 1.472, 0.058], 0.019), bone([0.05, 1.472, 0.058], 0.019, [0.088, 1.497, -0.012], 0.024), bone([0.088, 1.497, -0.012], 0.024, [0.05, 1.498, -0.09], 0.028), bone([0.05, 1.498, -0.09], 0.028, [0, 1.492, -0.105], 0.028)), sack = blend(0.04, egg([0, 1.43, -0.125], [0.105, 0.075, 0.034], 0.25), egg([0, 1.37, -0.13], [0.05, 0.05, 0.022], 0.2));
    sculpt(m, PART.hood, (x, y, z) => { x = abs(x); return melt(rim(x, y, z), sack(x, y, z), 0.04) - 0.013 * drape(x + 2, y, z); }, [0, 1.29, -0.19], [0.14, 1.55, 0.12], 0.0125, atNeck, { shade: 0.04 });
  });
  add(PART.scarf, [0.022, 0.05], m => {
    const ring = blend(0.02, bone([0, 1.468, 0.082], 0.027, [0.066, 1.488, 0.035], 0.027), bone([0.066, 1.488, 0.035], 0.027, [0.07, 1.505, -0.035], 0.027), bone([0.07, 1.505, -0.035], 0.027, [0, 1.51, -0.08], 0.027)), over_ = blend(0.02, bone([0.02, 1.5, 0.078], 0.019, [0.066, 1.52, 0.028], 0.018), bone([0.066, 1.52, 0.028], 0.018, [0.058, 1.53, -0.05], 0.018), bone([0.058, 1.53, -0.05], 0.018, [0, 1.532, -0.075], 0.018));
    const a = pad([0.036, 1.33, 0.137], [0.036, 0.15, 0.011], 0.01, -0.05), b = pad([0.052, 1.36, 0.122], [0.034, 0.11, 0.011], 0.01, -0.08);
    sculpt(m, PART.scarf, (x, y, z) => { const X = abs(x); let d = min(ring(X, y, z), over_(X, y, z)); if (z > 0.05) d = melt(d, min(a(x, y, z), b(x * 0.98 + 0.004 * y, y, z)), 0.015); return d - 0.011 * drape(x * 1.5 + 3, y * (z > 0.09 && y < 1.43 ? 0.35 : 1.6), z * 1.5); }, [-0.12, 1.16, -0.13], [0.12, 1.57, 0.17], 0.0122, (_x, y, _z, v) => { v.slot = SLOT.accent; v.joint = [1, 0.35 * step(1.47, 1.55, y), 0, 0]; v.mark = [9, y, -1, 3]; }, { mirror: false, shade: 0.025 });
  });
  add(PART.glasses, [0.002, 1], m => {
    const dark = slot(SLOT.dark, onHead), [ox, oy, oz] = HEAD_AT, at = (x: number, y: number, z: number): V3 => [ox + x, oy + y, oz + z];
    rod(m, PART.glasses, Array.from({ length: 18 }, (_, i): V3 => { const a = i / 18 * 2 * PI, x = 0.0325 + pow(cos(a), 0.8) * 0.0225; return at(x, 0.1965 + pow(sin(a), 0.8) * 0.0175, 0.1655 - x * x * 4.5); }), 0.0016, 5, dark, true, true);
    rod(m, PART.glasses, [at(0, 0.2005, 0.168), at(0.0105, 0.2005, 0.1655)], 0.0016, 5, dark, false, true); rod(m, PART.glasses, [at(0.0545, 0.201, 0.152), at(0.0765, 0.2, 0.115), at(0.0795, 0.197, 0.045)], 0.0016, 5, dark, false, true);
  });

  // Things to carry.
  add(PART.backpack, [0.03, 0.06], m => {
    const body = blend(0.04, pad([0, 1.25, -0.2], [0.135, 0.2, 0.066], 0.05, 0.05), egg([0, 1.15, -0.225], [0.13, 0.12, 0.075])), pouch = pad([0, 1.165, -0.285], [0.1, 0.088, 0.024], 0.022, 0.05), loop = bone([0, 1.47, -0.18], 0.012, [0.02, 1.462, -0.18], 0.01);
    sculpt(m, PART.backpack, (x, y, z) => { x = abs(x); return min(melt(body(x, y, z), pouch(x, y, z), 0.01) + 0.012 * noise(x * 9, y * 14, z * 9 + 4) + 0.005 * noise(x * 24, y * 32, z * 24), loop(x, y, z)); }, [0, 1.0, -0.34], [0.17, 1.5, -0.09], 0.0145, (x, y, z, v) => { v.slot = SLOT.bag; onChest(x, y, z, v); v.mark = [min(abs(abs(x) - 0.118), abs(y - 1.262) + (z < -0.27 ? 0 : 9)), y, z, 1]; }, { shade: 0.03 });
  });
  add(PART.bag, [0.03, 0.06], m => { const f = blend(0.02, pad([0.205, 0.93, -0.03], [0.036, 0.095, 0.125], 0.03), pad([0.226, 0.955, -0.03], [0.018, 0.07, 0.128], 0.015)); sculpt(m, PART.bag, (x, y, z) => f(x, y, z) + 0.008 * noise(x * 16, y * 16, z * 16), [0.14, 0.81, -0.18], [0.27, 1.05, 0.12], 0.0145, (_x, y, z, v) => { v.slot = SLOT.bag; v.joint[0] = 0.15; v.mark = [y - 0.91, y, z, 0]; }, { mirror: false }); });
  add(PART.tote, [0.03, 0.06], m => { const b = slot(SLOT.bag, hang); sheet(m, PART.tote, 28, 14, true, (u, v) => { const a = u * 2 * PI, k = v, y = 0.655 - 0.3 * k, w = 1 - 0.12 * bump(k, 0.12) + 0.06 * noise(cos(a) * 2, sin(a) * 2, k * 4), e = k > 0.9 ? sqrt(max(0, 1 - ((k - 0.9) / 0.1) ** 2)) : 1; return [-0.232 + pow(cos(a), 0.5) * mix(0.018, 0.05, step(0, 0.5, k)) * w * e, y, 0.02 + pow(sin(a), 0.5) * 0.145 * w * mix(1, e, 0.5)]; }, b, { both: true });
    for (const x of [-0.248, -0.216]) rod(m, PART.tote, [[x, 0.65, -0.05], [x * 0.5 - 0.116, 0.74, -0.025], [-0.228, 0.785, 0.02], [x * 0.5 - 0.116, 0.74, 0.065], [x, 0.65, 0.09]], 0.0042, 5, b); });
  add(PART.stick, [0.012, 0.03], m => rod(m, PART.stick, [[-0.222, 0.805, 0.055], [-0.222, 0.812, 0.03], [-0.222, 0.8, 0.008], [-0.222, 0.75, 0.004], [-0.222, 0.4, 0.004], [-0.222, -0.09, 0.004]], 0.0095, 8, slot(SLOT.dark, stick)));
  add(PART.phone, [0.02, 0.05], m => { const f = pad([0, 0, 0], [0.0045, 0.074, 0.036], 0.004); sculpt(m, PART.phone, f, [-0.012, -0.085, -0.045], [0.012, 0.085, 0.045], 0.006, (_x, _y, _z, v) => { v.slot = SLOT.dark; v.joint = [1, 0, 1, 1]; v.mark = [9, 0, 0.6, 0]; }, { mirror: false, place: ([x, y, z]) => { const p = inArm(0.625 - y, -0.024 + x, z + 0.012); return [-p[0], p[1], p[2]]; } }); });
  add(PART.pram, [0.03, 0.07], pram);
  return list;
}

function pram(m: Mesh) {
  const P = PART.pram, on = (s: number) => slot(s, ground);
  sheet(m, P, 28, 10, true, (u, v) => { // tub, open on top
    const a = u * 2 * PI, w = v < 0.8 ? 0.55 + 0.45 * sin(v / 0.8 * 1.57) : 1 - (v - 0.8) * 0.4, y = v < 0.8 ? 0.55 + v / 0.8 * 0.23 : 0.78 - (v - 0.8) * 0.9;
    return [pow(cos(a), 0.7) * 0.2 * w, y, 0.86 + pow(sin(a), 0.7) * 0.37 * w];
  }, on(SLOT.bag));
  sheet(m, P, 18, 13, false, (u, v) => { const a = (u - 0.5) * PI, b = v * 1.75, rib = 1 + 0.018 * abs(sin(v * PI * 3)); return [sin(a) * 0.207 * rib, 0.76 + cos(a) * sin(b) * 0.27 * rib, 0.86 - cos(a) * cos(b) * 0.37 * rib]; }, on(SLOT.bag), { both: true });
  sheet(m, P, 20, 9, true, (u, v) => { const a = u * 2 * PI, h = (v - 0.5) * PI, w = pow(cos(h), 0.6); return [0.17 * w * pow(cos(a), 0.6), 0.745 + 0.05 * pow(sin(h), 0.6) + 0.012 * noise(cos(a) * w * 3, 1, sin(a) * w * 4), 0.95 + 0.26 * w * pow(sin(a), 0.6)]; }, on(SLOT.accent)); // blanket
  const metal = on(SLOT.metal), dark = on(SLOT.dark);
  for (const x of [0.19, -0.19]) {
    rod(m, P, [[x, 1.0, 0.36], [x, 0.93, 0.42], [x, 0.52, 0.85], [x, 0.2, 1.17]], 0.011, 6, metal); rod(m, P, [[x, 0.2, 0.6], [x, 0.55, 0.92]], 0.011, 6, metal);
    for (const [z, r] of [[0.6, 0.15], [1.17, 0.11]]) {
      sheet(m, P, 22, 7, true, (u, v) => { const a = u * 2 * PI, k = v * 2 * PI; return [x * 1.13 + cos(k) * 0.016, r + sin(a) * (r - 0.02 + sin(k) * 0.02), z + cos(a) * (r - 0.02 + sin(k) * 0.02)]; }, dark);
      for (let i = 0; i < 3; i++) { const a = i * 1.047, c = cos(a) * (r - 0.02), w = sin(a) * (r - 0.02); rod(m, P, [[x * 1.13, r - w, z - c], [x * 1.13, r + w, z + c]], 0.004, 4, metal); }
    }
  }
  rod(m, P, [[0.19, 1.0, 0.36], [0.1, 1.005, 0.35], [-0.1, 1.005, 0.35], [-0.19, 1.0, 0.36]], 0.015, 8, dark);
}

/** Half width of the opening of a coat at the chest; the shader (coat, in body.ts) paints what is worn below it. */
const vee = (y: number) => max(0, (y - 1.18) * 0.24);
