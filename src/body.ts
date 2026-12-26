import * as THREE from 'three';

/**
 * One human body in code: smooth shells for head, trunk, limbs, clothes, hair and things to carry. All variants live in one
 * geometry; a bit mask per person folds the parts away that are not worn. So a whole street needs one draw call per detail level.
 *
 * Rest pose: 1.75 m tall, facing +z, the left side at +x, arms hanging. Every vertex belongs to a chain (leg, arm, trunk ...) and
 * carries weights for up to three joints of it. A joint turns a vertex by its angle times the weight, which keeps knees and elbows round.
 */

/** Joints of the rest pose. The same numbers appear in the shader and in the walking code. */
export const J = { hip: 0.92, knee: 0.49, ankle: 0.085, shoulder: 1.43, elbow: 1.14, hand: 0.83, thigh: 0.43, shin: 0.405, upperArm: 0.29, foreArm: 0.31 };
export const PART = {
  short: 1, bald: 2, bob: 3, long: 4, bun: 5, tail: 6, curly: 7, beanie: 8, hat: 9, cap: 10, headscarf: 11, glasses: 12, collar: 13, hood: 14,
  skirt: 15, scarf: 16, backpack: 17, bag: 18, tote: 19, stick: 20, pram: 21,
  /** Flags without own geometry: the skirt is the lower part of a coat; a beard is painted on. */
  coat: 22, beard: 23,
} as const;
const SKIN = 0, HAIR = 1, TOP = 2, BOTTOM = 3, SHOE = 4, ACCENT = 5, BAG = 6, DARK = 8, METAL = 9, FACE = 10;
const TRUNK = 0, LEG = 1, ARM = 3, CLOTH = 5, HANG = 6, STICK = 7, PRAM = 8;

type V3 = [number, number, number];
interface Kind { slot: number; part?: number; chain?: number; bend?: (x: number, y: number, z: number) => V3; loose?: (y: number) => number; shade?: (x: number, y: number, z: number) => number; warp?: (p: V3) => V3; both?: boolean; swell?: (p: V3) => number }
const step = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const bump = (x: number, s: number) => Math.exp(-x * x / (s * s));
/** Signed power: rounds a circle towards a box (e < 1). */
const pow = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e;

/** Smooth curve through the rows of a table; k counts rows. */
function along(table: number[][], k: number): number[] {
  const n = table.length - 1, i = Math.min(n - 1, Math.max(0, Math.floor(k))), t = Math.min(1, Math.max(0, k - i));
  const a = table[Math.max(0, i - 1)], b = table[i], c = table[i + 1], d = table[Math.min(n, i + 2)];
  return b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t));
}
/** Piecewise linear lookup in rows [key, value], keys rising. */
function lookup(table: number[][], x: number): number {
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) return mix(table[i - 1][1], table[i][1], Math.max(0, (x - table[i - 1][0]) / (table[i][0] - table[i - 1][0])));
  return table[table.length - 1][1];
}

class Shells {
  pos: number[] = []; nor: number[] = []; bend: number[] = []; kind: number[] = []; index: number[] = [];

  /** A sheet of nu x nv points, closed around u if wrap. Its outside is the side that looks away from the middle. */
  grid(nu: number, nv: number, wrap: boolean, f: (u: number, v: number) => V3, k: Kind, inside = false) {
    if (k.both && !inside) this.grid(nu, nv, wrap, f, k, true);
    const base = this.pos.length / 3, p: V3[] = [], n: V3[] = [], tri: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = f(i / (wrap ? nu : nu - 1), j / (nv - 1)); p.push(k.warp ? k.warp(q) : q); n.push([0, 0, 0]); }
    for (let j = 0; j + 1 < nv; j++) for (let i = 0; i < (wrap ? nu : nu - 1); i++) {
      const a = j * nu + i, b = j * nu + (i + 1) % nu; tri.push(a, b, a + nu, b, b + nu, a + nu);
    }
    if (k.swell) { // fillet: moves the skin outwards where another shell is close
      const outside = this.normals(p, n, tri); n.forEach((q, i) => { const l = Math.hypot(...q) || 1, d = k.swell!(p[i]) * outside / l; for (let c = 0; c < 3; c++) p[i][c] += q[c] * d; q.fill(0); });
    }
    const s = this.normals(p, n, tri) * (inside ? -1 : 1);
    p.forEach(([x, y, z], i) => {
      const l = s / (Math.hypot(...n[i]) || 1), b = k.bend?.(x, y, z) ?? [0, 0, 0];
      this.pos.push(x, y, z); this.nor.push(n[i][0] * l, n[i][1] * l, n[i][2] * l);
      this.bend.push(k.chain ?? TRUNK, ...b); this.kind.push(k.slot, k.part ?? 0, k.loose?.(y) ?? 0, k.shade?.(x, y, z) ?? 1);
    });
    for (let t = 0; t < tri.length; t += 3) this.index.push(base + tri[t], base + tri[t + (s > 0 ? 1 : 2)], base + tri[t + (s > 0 ? 2 : 1)]);
  }
  /** Adds up the triangle normals per point; returns 1 if they point away from the middle, else -1. */
  private normals(p: V3[], n: V3[], tri: number[]): number {
    const mid = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length, s[2] + q[2] / p.length], [0, 0, 0]);
    let out = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [p[tri[t]], p[tri[t + 1]], p[tri[t + 2]]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (let q = 0; q < 3; q++) { const o = n[tri[t + q]]; o[0] += m[0]; o[1] += m[1]; o[2] += m[2]; }
      out += m[0] * (a[0] - mid[0]) + m[1] * (a[1] - mid[1]) + m[2] * (a[2] - mid[2]);
    }
    return out < 0 ? -1 : 1;
  }

  /** Horizontal rings [y, x, z, half width, depth in front, depth behind] joined to a smooth tube. */
  loft(table: number[][], segments: number, rows: number, k: Kind, e = 1, side = 1) {
    this.grid(segments, rows, true, (u, v) => {
      const [y, x, z, w, f, b] = along(table, v * (table.length - 1)), c = pow(Math.cos(u * 2 * Math.PI), e), s = pow(Math.sin(u * 2 * Math.PI), e);
      return [side * (x + Math.max(0, w) * c), y, z + Math.max(0, s > 0 ? f : b) * s];
    }, k);
  }
  /** Rounded box or ball. */
  blob(c: V3, r: V3, segments: number, rows: number, k: Kind, e = 1) {
    this.grid(segments, rows, true, (u, v) => { const a = u * 2 * Math.PI, h = (v - 0.5) * Math.PI, w = pow(Math.cos(h), e); return [c[0] + r[0] * w * pow(Math.cos(a), e), c[1] + r[1] * pow(Math.sin(h), e), c[2] + r[2] * w * pow(Math.sin(a), e)]; }, k);
  }
  /** Round bar along points. */
  rod(points: V3[], r: number, segments: number, k: Kind, closed = false) {
    const n = points.length, up = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const frames = points.map((_, i) => {
      const p = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)], q = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      d.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); up.set(Math.abs(d.x) > 0.8 ? 0 : 1, 0, Math.abs(d.x) > 0.8 ? 1 : 0);
      a.crossVectors(d, up).normalize(); b.crossVectors(a, d); return [a.clone(), b.clone()];
    });
    const m = closed ? n + 1 : n;
    this.grid(segments, m, true, (u, v) => { const i = Math.round(v * (m - 1)) % n, [s, t] = frames[i], c = Math.cos(u * 6.2832) * r, w = Math.sin(u * 6.2832) * r; return [points[i][0] + s.x * c + t.x * w, points[i][1] + s.y * c + t.y * w, points[i][2] + s.z * c + t.z * w]; }, k);
  }
  build(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('bend', new THREE.Float32BufferAttribute(this.bend, 4)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.kind, 4));
    g.setIndex(this.index); return g;
  }
}

const TORSO = [[0.8, 0, 0, 0.002, 0.002, 0.002], [0.812, 0, 0, 0.075, 0.06, 0.07], [0.86, 0, 0, 0.143, 0.085, 0.108], [0.92, 0, 0, 0.162, 0.094, 0.12], [0.98, 0, 0, 0.16, 0.098, 0.108], [1.05, 0, 0, 0.15, 0.101, 0.092], [1.12, 0, 0, 0.146, 0.103, 0.088], [1.2, 0, 0, 0.155, 0.109, 0.098],
  [1.28, 0, 0, 0.169, 0.113, 0.108], [1.35, 0, 0, 0.178, 0.106, 0.113], [1.405, 0, 0, 0.178, 0.092, 0.108], [1.44, 0, -0.004, 0.164, 0.079, 0.095], [1.464, 0, -0.008, 0.132, 0.068, 0.08], [1.484, 0, -0.01, 0.1, 0.06, 0.068], [1.501, 0, -0.01, 0.07, 0.055, 0.06], [1.508, 0, -0.01, 0.05, 0.045, 0.05]];
const SLEEVE = [[1.39, 0.13, -0.004, 0.002, 0.002, 0.002], [1.438, 0.15, -0.006, 0.02, 0.018, 0.02], [1.422, 0.163, -0.004, 0.034, 0.034, 0.038], [1.388, 0.176, -0.001, 0.0415, 0.047, 0.051], [1.33, 0.189, 0, 0.0425, 0.052, 0.055], [1.22, 0.202, 0, 0.041, 0.049, 0.05], [1.14, 0.21, 0, 0.039, 0.043, 0.044], [1.05, 0.217, 0.004, 0.038, 0.042, 0.041], [0.95, 0.224, 0.012, 0.034, 0.037, 0.036], [0.893, 0.228, 0.016, 0.033, 0.036, 0.035], [0.888, 0.228, 0.016, 0.027, 0.03, 0.029], [0.905, 0.228, 0.016, 0.02, 0.02, 0.02]];
/** Rough distance from a point to a tube given as a table, for the fillet between sleeve and trunk. */
function distance(table: number[][], e: number, [x, y, z]: V3): number {
  const up = table[1][0] > table[0][0], first = up ? table[2][0] : table[table.length - 3][0], last = up ? table[table.length - 2][0] : table[1][0], h = Math.min(last, Math.max(first, y));
  let k = 1; while (k < table.length - 3 && (up ? table[k + 1][0] < h : table[k + 1][0] > h)) k++;
  const [, cx, cz, w, f, b] = along(table, k + (h - table[k][0]) / (table[k + 1][0] - table[k][0])), d = z > cz ? f : b;
  const r = (Math.abs((x - cx) / w) ** (2 / e) + Math.abs((z - cz) / d) ** (2 / e)) ** (e / 2), flat = (r - 1) * Math.min(w, d);
  return y === h ? flat : Math.hypot(Math.max(0, flat), y - h);
}
const fillet = (d: number) => { const k = 0.07, q = Math.max(0, 1 - Math.max(0, d) / k); return k * 0.3 * q * q; };

/* ---- Head. Heights t in centimetres above the chin, which sits at 1.515 m; a is the angle from the nose. ---- */
const CHIN = 1.515, FORE = 0.014;
const SKULL = [ // t, middle z, half width, front, back
  [0, 0.05, 0.004, 0.006, 0.006], [0.3, 0.05, 0.02, 0.03, 0.02], [1.3, 0.044, 0.036, 0.046, 0.04], [2.8, 0.026, 0.05, 0.066, 0.06], [4.6, 0.008, 0.0585, 0.085, 0.078], [7, 0, 0.065, 0.092, 0.09],
  [9.5, 0, 0.0705, 0.0925, 0.098], [12, 0, 0.0735, 0.091, 0.103], [14.2, 0, 0.0755, 0.0955, 0.105], [17, 0, 0.076, 0.094, 0.102], [19.6, 0, 0.07, 0.083, 0.091], [21.7, 0, 0.055, 0.064, 0.07], [23, 0, 0.033, 0.038, 0.04], [23.6, 0, 0, 0, 0]];
function skull(a: number, t: number): V3 {
  let k = 0; while (k < SKULL.length - 2 && SKULL[k + 1][0] < t) k++;
  const [, cz, w, f, b] = along(SKULL, k + (t - SKULL[k][0]) / (SKULL[k + 1][0] - SKULL[k][0])), s = Math.sin(a), c = Math.cos(a);
  return [Math.max(0, w) * pow(s, 0.92), t, cz + Math.max(0, c > 0 ? f : b) * pow(c, c > 0 ? 0.86 : 1)];
}
/** Nose, brows, sockets, cheeks, lips and chin as soft bumps on the front of the skull. */
function face(a: number, t: number): V3 {
  const p = skull(a, t); if (Math.cos(a) <= 0) return p;
  const x = Math.abs(p[0]) * 100;
  const ridge = t > 7.7 ? step(13.4, 7.7, t) : step(6.3, 7.7, t), wide = mix(0.75, 1.15, step(12.5, 8, t));
  p[2] += 0.001 * (ridge * 23 * bump(x, wide) + 6 * bump(x - 1.25, 0.6) * bump(t - 7.3, 0.7)
    - 8 * bump(x - 3, 1.7) * bump(t - 11.9, 1.25) + 3.6 * bump(x - 3.2, 1.1) * bump(t - 11.7, 0.75) + 3.5 * bump(x - 2.6, 2.6) * bump(t - 13.7, 0.8)
    + 4 * bump(x - 4.3, 1.6) * bump(t - 9.3, 1.6) + 5 * bump(x, 2) * bump(t - 4.75, 0.55) + 5 * bump(x, 1.8) * bump(t - 3.55, 0.6) - 1.5 * bump(x, 2.3) * bump(t - 4.15, 0.25)
    - 2.5 * bump(x, 1.8) * bump(t - 2.5, 0.5) + 4 * bump(x, 1.6) * bump(t - 1.3, 0.9));
  return p;
}
const world = ([x, t, z]: V3): V3 => [x, CHIN + t / 100, z + FORE];
/** Point lifted off the skull, for hair and hats. */
function above(a: number, t: number, lift: number): V3 {
  const low = Math.max(t, 8), [x, , z] = skull(a, Math.min(low, 23.6)), d = [x / 0.075, Math.max(0, low - 12) / 11.6, z / 0.1], l = Math.hypot(d[0], d[1], d[2]) || 1;
  return [x + d[0] / l * lift, t + d[1] / l * lift * 100, z + d[2] / l * lift];
}
/** Denser columns where the face is. */
const turn = (u: number) => { const w = u * 2 - 1; return Math.PI * w * (0.55 + 0.45 * w * w); };

const HEMS: Record<string, number[][]> = {
  short: [[0, 18.6], [0.45, 18.4], [0.8, 17], [1, 15.4], [1.16, 11], [1.34, 10.6], [1.42, 13.4], [1.8, 13.6], [2, 9.5], [2.4, 5.6], [3.15, 4.6]],
  back: [[0, 18.9], [0.5, 18.3], [0.85, 16.8], [1.1, 14], [1.5, 13.6], [1.85, 11], [2.2, 7.5], [3.15, 6.4]],
  bob: [[0, 18.4], [0.5, 17.6], [0.72, 15.5], [0.9, 2.5], [1.2, 1], [3.15, 0]],
  long: [[0, 19], [0.45, 18.2], [0.74, 15.5], [0.98, -6], [1.3, -11], [2, -14], [3.15, -16]],
  hat: [[0, 16.2], [1.2, 15], [3.15, 11.5]], cap: [[0, 16.4], [1.5, 15.4], [3.15, 12.5]],
  veil: [[0, 17.6], [0.5, 16.8], [0.8, 13], [0.98, 6], [1.08, 1], [1.4, -7], [3.15, -11]],
};

/** detail 0: seen from two metres; 1: across the street, and the shape that casts shadows; 2: far away. */
export function body(detail: 0 | 1 | 2): THREE.InstancedBufferGeometry {
  const s = new Shells(), pick = <T,>(a: T, b: T, c: T) => [a, b, c][detail];
  /** The neckline is lower in front than behind. */
  const slope = ([x, y, z]: V3): V3 => [x, y - step(1.38, 1.5, y) * 0.03 * Math.min(1, Math.max(-0.4, (z + 0.02) / 0.06)), z];
  const headBend = (_x: number, y: number): V3 => [1, step(1.36, 1.52, y), 0], stiff = (): V3 => [1, 1, 0];
  const trunkBend = (_x: number, y: number): V3 => [step(0.98, 1.26, y), 0, 0];

  // Head and neck.
  s.grid(pick(36, 16, 8), pick(40, 14, 7), true, (u, v) => {
    // Rows gather between chin and brows.
    const t = 23.6 * (v < 0.72 ? v / 0.72 * 0.62 : 0.62 + (v - 0.72) / 0.28 * 0.38); return world(face(turn(u), t));
  }, { slot: FACE, bend: stiff, shade: (_x, y, z) => mix(0.62, 1, step(CHIN - 0.004, CHIN + 0.03, y)) * mix(0.85, 1, step(-0.02, 0.05, z)) });
  s.loft([[1.44, 0, -0.012, 0.062, 0.06, 0.062], [1.49, 0, -0.008, 0.056, 0.056, 0.058], [1.54, 0, 0.002, 0.053, 0.054, 0.056], [1.6, 0, 0.01, 0.054, 0.05, 0.062]], pick(16, 10, 6), pick(6, 3, 2),
    { slot: SKIN, bend: (_x, y) => [1, step(1.46, 1.57, y), 0], shade: (_x, y, z) => mix(1, 0.62, step(1.49, 1.54, y) * step(-0.04, 0.03, z)) });
  if (detail < 2) for (const e of [1, -1]) s.grid(pick(12, 6, 0), pick(7, 4, 0), true, (u, v) => {
    // Ears: flat shells, leaning back, thicker at the rim.
    const a = u * 6.2832, r = Math.sin(v * Math.PI), y = Math.sin(a) * r * 0.031, z = Math.cos(a) * r * 0.017;
    return [e * (0.073 + (0.5 - v) * -0.012 + (z < 0 ? -z * 0.55 : 0)), CHIN + 0.103 + y * (y < 0 ? 0.92 : 1), FORE - 0.012 + z - y * 0.25];
  }, { slot: SKIN, bend: stiff, shade: () => 0.9 });

  // Hair and headgear.
  const cap = (hem: number[][], lift: (a: number, s: number) => number, k: Kind, top = 23.6) => s.grid(pick(40, 18, 9), pick(14, 7, 5), true, (u, v) => {
    const a = turn(u), low = lookup(hem, Math.abs(a)), t = Math.min(top, mix(low, 23.6, v)), q = above(a, t, lift(a, v));
    // What hangs below the ears falls straight and a little outwards, over the shoulders and the back.
    if (t < 8) { const f = (8 - t) / 22; q[0] *= 1 + f * 0.5; q[2] -= f * (Math.cos(a) < 0 ? 0.05 : 0.02); }
    return world(q);
  }, k);
  const hair = (part: number): Kind => ({ slot: HAIR, part, bend: headBend }), full = (h: number) => (_a: number, v: number) => 0.0015 + h * step(0, 0.3, v) - 0.004 * step(0.7, 1, v);
  cap(HEMS.short, (a, v) => full(0.013)(a, v) + 0.006 * step(1.2, 0, Math.abs(a)) * bump(v - 0.35, 0.3), hair(PART.short));
  cap(HEMS.short.map(([a, t]) => [a, a < 1 ? 17 : t]), (a, v) => (0.001 + 0.008 * step(0, 0.3, v)) * step(0.75, 0.5, v) * step(0.95, 1.2, Math.abs(a)) - 0.006 * Math.max(step(0.5, 0.75, v), step(1.15, 0.95, Math.abs(a))), hair(PART.bald));
  cap(HEMS.bob, full(0.024), hair(PART.bob)); cap(HEMS.long, full(0.02), hair(PART.long));
  const curls = (a: number, v: number) => 0.004 + 0.036 * step(0, 0.25, v) + 0.005 * Math.sin(a * 9 + v * 11) * Math.sin(v * 23 - a * 4) * step(1, 0.8, v);
  cap(HEMS.short, curls, hair(PART.curly));
  cap(HEMS.back, full(0.009), hair(PART.bun)); cap(HEMS.back, full(0.01), hair(PART.tail));
  s.blob([0, CHIN + 0.185, FORE - 0.118], [0.04, 0.037, 0.034], pick(14, 8, 5), pick(9, 5, 4), { slot: HAIR, part: PART.bun, bend: stiff });
  s.loft([[CHIN + 0.185, 0, -0.1, 0.004, 0.004, 0.004], [CHIN + 0.18, 0, -0.112, 0.02, 0.02, 0.022], [CHIN + 0.12, 0, -0.135, 0.028, 0.022, 0.022], [CHIN + 0.03, 0, -0.14, 0.028, 0.02, 0.02], [CHIN - 0.05, 0, -0.138, 0.016, 0.012, 0.012], [CHIN - 0.08, 0, -0.135, 0.001, 0.001, 0.001]],
    pick(12, 7, 4), pick(12, 6, 4), { slot: HAIR, part: PART.tail, bend: headBend });
  cap(HEMS.hat, (_a, v) => 0.018 + 0.009 * step(0, 0.06, v) * step(0.4, 0.3, v) + 0.012 * step(0.6, 1, v), { slot: ACCENT, part: PART.beanie, bend: stiff });
  cap(HEMS.cap, (_a, v) => 0.017 + 0.006 * step(0.2, 0.7, v), { slot: ACCENT, part: PART.cap, bend: stiff });
  s.grid(pick(14, 8, 5), pick(8, 5, 4), true, (u, v) => {
    // Visor: a thin curved slab.
    const a = u * 6.2832, w = Math.sin(v * Math.PI), x = Math.cos(a) * w * 0.078, z = Math.sin(a) * w * 0.062;
    return [x, CHIN + 0.163 - x * x * 3.4 - z * 0.12 + (v < 0.5 ? 0.0025 : -0.0025), FORE + 0.103 + z];
  }, { slot: ACCENT, part: PART.cap, bend: stiff });
  s.loft([[0.157, 0, 0, 0.085, 0.11, 0.11], [0.15, 0, 0, 0.148, 0.165, 0.165], [0.156, 0, 0, 0.152, 0.17, 0.17], [0.166, 0, 0, 0.1, 0.118, 0.123], [0.2, 0, 0, 0.094, 0.112, 0.116], [0.255, 0, 0, 0.082, 0.1, 0.1], [0.268, 0, 0, 0.06, 0.075, 0.075], [0.26, 0, 0, 0, 0, 0]].map(([y, x, z, ...r]) => [CHIN + y, x, z + FORE, ...r]),
    pick(28, 14, 8), pick(22, 10, 7), { slot: ACCENT, part: PART.hat, bend: stiff });
  cap(HEMS.veil, (_a, v) => 0.012 + 0.012 * step(0, 0.2, v), { slot: ACCENT, part: PART.headscarf, bend: headBend });
  s.loft([[CHIN + 0.03, 0, 0.012, 0.052, 0.05, 0.05], [CHIN + 0.008, 0, 0.008, 0.07, 0.082, 0.07], [CHIN - 0.03, 0, 0, 0.085, 0.085, 0.085], [CHIN - 0.07, 0, 0, 0.125, 0.1, 0.105], [CHIN - 0.13, 0, 0, 0.165, 0.128, 0.125], [CHIN - 0.15, 0, 0, 0.16, 0.115, 0.115]],
    pick(24, 12, 7), pick(12, 6, 4), { slot: ACCENT, part: PART.headscarf, bend: (_x, y) => [1, 0.6 * step(1.42, 1.54, y), 0] });
  if (!detail) for (const e of [1, -1]) {
    const k: Kind = { slot: DARK, part: PART.glasses, bend: stiff }, lens = Array.from({ length: 16 }, (_, i): V3 => { const a = i / 16 * 6.2832, x = 0.0325 + pow(Math.cos(a), 0.8) * 0.0215; return [e * x, CHIN + 0.1165 + pow(Math.sin(a), 0.8) * 0.0165, FORE + 0.112 - x * x * 5]; });
    s.rod(lens, 0.0017, 5, k, true);
    s.rod([[0, CHIN + 0.12, FORE + 0.114], [e * 0.011, CHIN + 0.12, FORE + 0.112]], 0.0017, 5, k); s.rod([[e * 0.054, CHIN + 0.121, FORE + 0.097], [e * 0.077, CHIN + 0.12, FORE + 0.06], [e * 0.079, CHIN + 0.117, FORE - 0.01]], 0.0017, 5, k);
  }

  // Trunk. Below the waist it wears the colour of the trousers; the hem of the upper garment hangs over it.
  const under = (x: number, y: number) => 1 - 0.35 * step(0.11, 0.17, Math.abs(x)) * step(1.0, 1.15, y) * step(1.42, 1.3, y);
  s.loft(TORSO, pick(44, 18, 8), pick(40, 15, 8), { swell: p => p[1] > 1.2 ? fillet(distance(SLEEVE, 1, [Math.abs(p[0]), p[1], p[2]])) * step(1.2, 1.34, p[1]) : 0, slot: TOP, bend: trunkBend, loose: y => 0.009 * step(1.48, 1.35, y), shade: under, warp: slope }, 0.82);
  s.loft([[1.17, 0, 0, 0.13, 0.09, 0.08], [1.12, 0, 0, 0.15, 0.107, 0.094], [1.05, 0, 0, 0.158, 0.11, 0.102], [0.98, 0, 0, 0.168, 0.109, 0.118], [0.92, 0, 0, 0.173, 0.108, 0.13], [0.875, 0, 0, 0.174, 0.108, 0.13], [0.868, 0, 0, 0.168, 0.1, 0.122], [0.9, 0, 0, 0.158, 0.092, 0.112]], pick(44, 18, 8), pick(16, 8, 5),
    { slot: TOP, chain: CLOTH, bend: (_x, y) => [step(0.98, 1.26, y), step(1, 0.88, y), 0], loose: y => 0.02 * step(1.17, 1.05, y), shade: (_x, y) => mix(0.6, 1, step(0.868, 0.882, y)) }, 0.92);
  s.loft([[1.12, 0, 0, 0.14, 0.095, 0.08], [1.05, 0, 0, 0.158, 0.107, 0.099], [0.97, 0, 0, 0.177, 0.113, 0.13], [0.86, 0, 0, 0.192, 0.125, 0.143], [0.7, 0, 0, 0.202, 0.135, 0.15], [0.56, 0, 0, 0.212, 0.14, 0.157], [0.49, 0, 0, 0.216, 0.144, 0.16], [0.484, 0, 0, 0.21, 0.138, 0.154], [0.6, 0, 0, 0.19, 0.12, 0.135]], pick(36, 18, 9), pick(24, 11, 7),
    { slot: BOTTOM, part: PART.skirt, chain: CLOTH, bend: (_x, y) => [step(0.98, 1.26, y), step(1, 0.82, y), 1], loose: y => 0.012 * step(1.1, 1, y), shade: (_x, y) => mix(0.55, 1, step(0.484, 0.5, y)) }, 0.92);
  if (detail < 2) {
    s.loft([[1.44, 0, -0.008, 0.095, 0.074, 0.084], [1.485, 0, -0.008, 0.076, 0.07, 0.074], [1.517, 0, -0.004, 0.071, 0.069, 0.071], [1.522, 0, -0.004, 0.068, 0.066, 0.067], [1.512, 0, -0.004, 0.064, 0.061, 0.063], [1.47, 0, -0.006, 0.058, 0.056, 0.06]], pick(22, 12, 0), pick(14, 6, 0), { slot: TOP, part: PART.collar, bend: (_x, y) => [1, 0.25 * step(1.46, 1.53, y), 0], shade: () => 0.95, warp: slope });
    s.grid(pick(20, 10, 0), pick(9, 5, 0), true, (u, v) => { // hood lying on the back
      const a = u * 6.2832, h = (v - 0.5) * Math.PI, w = Math.cos(h), x = Math.cos(a) * w * 0.115; return [x, 1.462 + Math.sin(h) * 0.05 + Math.sin(a) * w * 0.025 - x * x * 1.5, -0.075 + Math.sin(a) * w * 0.062 + x * x * 5];
    }, { slot: TOP, part: PART.hood, bend: (_x, y) => [1, 0.2 * step(1.44, 1.52, y), 0], shade: (_x, _y, z) => mix(1, 0.7, step(-0.05, 0, z)) });
  }
  s.grid(pick(26, 14, 7), pick(10, 6, 4), true, (u, v) => { // scarf: a soft ring around the neck
    const a = u * 6.2832, b = v * 6.2832, r = 0.026 + 0.004 * Math.sin(a * 3 + 1) + 0.003 * Math.sin(b * 2 + a * 5); return [Math.sin(a) * (0.073 + Math.cos(b) * r), 1.488 - 0.022 * Math.cos(a) + Math.sin(b) * r * 1.25, -0.004 + Math.cos(a) * (0.072 + Math.cos(b) * r)];
  }, { slot: ACCENT, part: PART.scarf, bend: (_x, y) => [1, 0.35 * step(1.47, 1.54, y), 0], shade: (_x, y) => mix(0.75, 1, step(1.46, 1.5, y)) });
  if (detail < 2) s.loft([[1.48, 0.03, 0.085, 0.004, 0.004, 0.004], [1.47, 0.032, 0.09, 0.03, 0.016, 0.012], [1.38, 0.045, 0.112, 0.034, 0.012, 0.012], [1.25, 0.05, 0.127, 0.037, 0.01, 0.012], [1.13, 0.05, 0.122, 0.04, 0.01, 0.012], [1.125, 0.05, 0.12, 0.003, 0.002, 0.002]], pick(12, 7, 0), pick(12, 6, 0), { slot: ACCENT, part: PART.scarf, bend: () => [1, 0, 0] }, 0.7);

  // Arms and legs.
  for (const e of [1, -1]) {
    const arm = e > 0 ? ARM : ARM + 1, leg = e > 0 ? LEG : LEG + 1, armBend = (_x: number, y: number): V3 => [0, step(J.elbow + 0.055, J.elbow - 0.055, y), mix(0.3, 1, step(1.47, 1.32, y))];
    s.loft(SLEEVE, pick(20, 10, 5), pick(32, 12, 6), { slot: TOP, chain: arm, bend: armBend, swell: p => p[1] > 1.2 ? fillet(distance(TORSO, 0.82, [Math.abs(p[0]), p[1], p[2]])) * step(1.2, 1.34, p[1]) : 0, loose: y => 0.011 * step(1.42, 1.2, y), shade: (x, y) => 1 - 0.3 * step(0.2, 0.16, Math.abs(x)) * step(1.05, 1.2, y) }, 1, e);
    const skin: Kind = { slot: SKIN, chain: arm, bend: () => [0, 1, 1] };
    // The bare lower arm is always there, inside the sleeve; short sleeves are folded away above it.
    s.loft([[1.2, 0.209, 0, 0.034, 0.038, 0.038], [1.12, 0.216, 0.002, 0.034, 0.038, 0.036], [1.04, 0.222, 0.006, 0.032, 0.036, 0.034], [0.95, 0.227, 0.012, 0.025, 0.029, 0.027], [0.895, 0.23, 0.016, 0.02, 0.026, 0.025], [0.86, 0.231, 0.019, 0.018, 0.034, 0.032], [0.82, 0.231, 0.022, 0.0165, 0.041, 0.037], [0.795, 0.23, 0.023, 0.014, 0.038, 0.036], [0.782, 0.229, 0.023, 0.004, 0.02, 0.02]], pick(14, 8, 4), pick(18, 8, 5), { ...skin, bend: armBend }, 0.92, e);
    if (detail < 2) {
      const curl = (z0: number, len: number, r: number, y0 = 0.803): V3[] => [0, 0.3, 0.62, 0.88, 1].map((k): V3 => [e * (0.23 - 0.03 * k * k), y0 - len * k * (1 - 0.12 * k), z0 - 0.004 * k]).map((p, i): V3 => i === 4 ? [p[0], p[1] + r * 0.4, p[2]] : p);
      const finger = (pts: V3[], r: number) => s.grid(pick(7, 5, 0), pick(6, 3, 0), true, (u, v) => { const i = Math.round(v * 4), p = pts[Math.min(4, i)], w = r * [0.95, 1, 0.92, 0.72, 0.1][Math.min(4, i)], a = u * 6.2832; return [p[0] + Math.cos(a) * w, p[1], p[2] + Math.sin(a) * w]; }, skin);
      if (detail) finger(curl(0.022, 0.085, 0.026), 0.022);
      else { finger(curl(0.05, 0.075, 0.0085), 0.0088); finger(curl(0.0315, 0.085, 0.009), 0.0092); finger(curl(0.013, 0.079, 0.0088), 0.0088); finger(curl(-0.004, 0.06, 0.0078), 0.0078); }
      finger([[e * 0.224, 0.868, 0.043], [e * 0.22, 0.845, 0.06], [e * 0.214, 0.82, 0.069], [e * 0.209, 0.802, 0.071], [e * 0.207, 0.795, 0.071]], 0.0105);
    }
    s.loft([[0.965, 0.08, 0, 0.03, 0.03, 0.03], [0.93, 0.082, 0, 0.066, 0.07, 0.088], [0.85, 0.086, 0, 0.081, 0.082, 0.098], [0.75, 0.087, 0, 0.076, 0.085, 0.087], [0.62, 0.085, 0, 0.063, 0.074, 0.07], [0.53, 0.083, 0, 0.054, 0.063, 0.056], [0.48, 0.082, 0, 0.051, 0.06, 0.055], [0.38, 0.081, -0.002, 0.05, 0.05, 0.064], [0.28, 0.08, -0.004, 0.045, 0.046, 0.06], [0.16, 0.08, -0.004, 0.037, 0.041, 0.045], [0.07, 0.08, -0.002, 0.036, 0.044, 0.042], [0.062, 0.08, -0.002, 0.03, 0.036, 0.034], [0.09, 0.08, -0.002, 0.024, 0.024, 0.024]],
      pick(18, 10, 5), pick(36, 13, 7), { slot: BOTTOM, chain: leg, bend: (_x, y) => [0, step(J.knee + 0.07, J.knee - 0.07, y), 1], loose: y => 0.008 + 0.013 * step(0.55, 0.3, y) + 0.007 * step(0.25, 0.08, y), shade: (x, y) => 1 - 0.35 * step(0.06, 0.02, Math.abs(x)) * step(0.45, 0.8, y) }, 0.95, e);
    s.grid(pick(18, 9, 6), pick(18, 8, 5), true, (u, v) => { // shoe, along z, toes a little outwards
      const [z, w, up, down] = along([[-0.082, 0.002, 0.004, 0.01], [-0.076, 0.024, 0.035, 0.026], [-0.05, 0.035, 0.075, 0.03], [-0.01, 0.0365, 0.086, 0.03], [0.035, 0.0375, 0.07, 0.03], [0.08, 0.043, 0.045, 0.03], [0.13, 0.0455, 0.032, 0.029], [0.165, 0.039, 0.025, 0.027], [0.186, 0.02, 0.016, 0.022], [0.192, 0.002, 0.004, 0.01]], v * 9);
      const a = u * 6.2832, c = pow(Math.cos(a), 0.75), h = Math.sin(a); return [e * (0.08 + Math.max(0, w) * c * (h > 0 ? 1 - 0.35 * h * step(0.05, -0.02, z) : 1) + z * 0.12), 0.03 + (h > 0 ? up * pow(h, 0.85) : down * pow(h, 0.35)), z];
    }, { slot: SHOE, chain: leg, bend: () => [1, 1, 1], shade: (_x, y) => mix(0.7, 1, step(0, 0.03, y)) });
  }

  // Things to carry.
  const chest = (): V3 => [1, 0, 0];
  s.blob([0, 1.235, -0.185], [0.135, 0.205, 0.075], pick(22, 12, 6), pick(16, 9, 5), { slot: BAG, part: PART.backpack, bend: chest }, 0.55);
  if (detail < 2) s.blob([0, 1.15, -0.255], [0.105, 0.09, 0.03], pick(16, 9, 0), pick(10, 5, 0), { slot: BAG, part: PART.backpack, bend: chest, shade: () => 0.9 }, 0.55);
  s.blob([0.165, 0.95, -0.125], [0.075, 0.095, 0.05], pick(16, 9, 5), pick(12, 6, 4), { slot: BAG, part: PART.bag, bend: () => [0.2, 0, 0] }, 0.5);
  s.blob([-0.232, 0.55, 0.02], [0.042, 0.14, 0.135], pick(18, 9, 5), pick(12, 6, 4), { slot: BAG, part: PART.tote, chain: HANG }, 0.45);
  if (detail < 2) for (const x of [-0.252, -0.214]) s.rod([[x, 0.67, -0.05], [x * 0.5 - 0.116, 0.76, -0.02], [-0.225, 0.79, 0.02], [x * 0.5 - 0.116, 0.76, 0.06], [x, 0.67, 0.09]], 0.004, 5, { slot: BAG, part: PART.tote, chain: HANG });
  s.rod([[-0.222, 0.805, 0.055], [-0.222, 0.812, 0.03], [-0.222, 0.8, 0.008], [-0.222, 0.75, 0.004], [-0.222, 0.4, 0.004], [-0.222, -0.09, 0.004]], 0.0095, pick(8, 5, 4), { slot: DARK, part: PART.stick, chain: STICK });
  pram(s, detail);
  return s.build();
}

function pram(s: Shells, detail: 0 | 1 | 2) {
  const pick = <T,>(a: T, b: T, c: T) => [a, b, c][detail], on = (slot: number): Kind => ({ slot, part: PART.pram, chain: PRAM });
  s.grid(pick(24, 12, 7), pick(9, 5, 4), true, (u, v) => { // tub, open on top
    const a = u * 6.2832, w = v < 0.8 ? 0.55 + 0.45 * Math.sin(v / 0.8 * 1.57) : 1 - (v - 0.8) * 0.4, y = v < 0.8 ? 0.55 + v / 0.8 * 0.23 : 0.78 - (v - 0.8) * 0.9;
    return [pow(Math.cos(a), 0.7) * 0.2 * w, y, 0.86 + pow(Math.sin(a), 0.7) * 0.37 * w];
  }, on(BAG));
  s.grid(pick(16, 9, 6), pick(9, 6, 4), false, (u, v) => { const a = (u - 0.5) * Math.PI, b = v * 1.75; return [Math.sin(a) * 0.205, 0.76 + Math.cos(a) * Math.sin(b) * 0.27, 0.86 - Math.cos(a) * Math.cos(b) * 0.37]; }, { ...on(BAG), both: true });
  s.blob([0, 0.745, 0.95], [0.17, 0.05, 0.26], pick(16, 8, 5), pick(8, 5, 3), { ...on(ACCENT) }, 0.6); // blanket
  for (const x of [0.19, -0.19]) {
    if (detail < 2) { s.rod([[x, 1.0, 0.36], [x, 0.93, 0.42], [x, 0.52, 0.85], [x, 0.2, 1.17]], 0.011, 6, on(METAL)); s.rod([[x, 0.2, 0.6], [x, 0.55, 0.92]], 0.011, 6, on(METAL)); }
    for (const [z, r] of [[0.6, 0.15], [1.17, 0.11]]) s.grid(pick(20, 12, 7), pick(6, 5, 4), true, (u, v) => { const a = u * 6.2832, k = v * (6.2832); return [x * 1.13 + Math.cos(k) * 0.016, r + Math.sin(a) * (r - 0.02 + Math.sin(k) * 0.02), z + Math.cos(a) * (r - 0.02 + Math.sin(k) * 0.02)]; }, on(DARK));
    if (!detail) for (const [z, r] of [[0.6, 0.15], [1.17, 0.11]]) for (let i = 0; i < 3; i++) { const a = i * 1.047, c = Math.cos(a) * (r - 0.02), w = Math.sin(a) * (r - 0.02); s.rod([[x * 1.13, r - w, z - c], [x * 1.13, r + w, z + c]], 0.004, 4, on(METAL)); }
  }
  s.rod([[0.19, 1.0, 0.36], [0.1, 1.005, 0.35], [-0.1, 1.005, 0.35], [-0.19, 1.0, 0.36]], 0.015, pick(8, 5, 4), on(DARK));
}

/* ---- Shaders ---- */

/** Per person, ten vec4: see `write` in people.ts. */
export const INSTANCE = ['place', 'legs', 'feet', 'arms', 'arms2', 'upper', 'build', 'look', 'inkA', 'inkB'];

const POSE = /* glsl */`
attribute vec4 bend, kind, ${INSTANCE.join(', ')};
vec3 sw(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, p.y * c + p.z * s, p.z * c - p.y * s); } // a hanging limb swings forward
vec3 ro(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.y * c + p.x * s, p.z); } // a hanging limb swings to +x
vec3 tw(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); } // forward turns to +x
bool worn(int part){ return ((int(look.x) >> (part - 1)) & 1) == 1; }
void arm(inout vec3 p, inout vec3 n, float side, float elbow, float all){
  bool left = side > 0.; vec3 E = vec3(side * .21, ${J.elbow}, 0.), S = vec3(side * .17, ${J.shoulder}, 0.);
  float bow = (left ? arms.y : arms.w) * elbow, twist = -side * (left ? arms2.z : arms2.w) * elbow, swing = left ? arms.x : arms.z, roll = side * (left ? arms2.x : arms2.y);
  p = E + tw(sw(p - E, bow), twist); n = tw(sw(n, bow), twist);
  p = S + ro(sw(p - S, swing * all), roll * all); n = ro(sw(n, swing * all), roll * all);
  p.x += side * (max(build.y, -.005) * .75 + build.z * .012);
}
void pose(inout vec3 p, inout vec3 n){
  int chain = int(bend.x + .5), part = int(kind.y + .5), code = int(look.z + .5); vec3 w = bend.yzw;
  if (part > 0 && !worn(part)) { p = place.xyz; return; }
  float fat = build.y, fem = max(0., -build.z), loose = float((code >> 6) & 3) / 1.5, side = p.x > 0. ? 1. : -1.;
  if (chain == 0 || chain == 5) { // trunk and what lies around it
    float body_ = 1. - w.y * step(1.45, p.y), y = p.y;
    if (kind.z > 0. || chain == 5) p.xz += normalize(n.xz + 1e-5) * kind.z * loose;
    float belly = exp(-pow((y - 1.08) * 6.5, 2.));
    p.xz += normalize(n.xz + 1e-5) * fat * body_ * smoothstep(1.49, 1.38, y) * (.55 + .5 * belly + .6 * belly * max(0., n.z));
    p.x *= 1. + build.z * body_ * (.05 * smoothstep(1.2, 1.4, y) * smoothstep(1.49, 1.42, y) - .035 * smoothstep(1.04, .92, y)) - fem * body_ * .08 * exp(-pow((y - 1.12) * 9., 2.));
    if (y > 1.1 && y < 1.45 && n.z > 0. && slotTop()) { vec2 d = vec2(abs(p.x) - .07, y - 1.272); float b = fem * .026 * exp(-d.x * d.x / .0032 - d.y * d.y / .0042); p.z += b * n.z; n = normalize(n + vec3(side * d.x / .0016, d.y / .0021, 0.) * b * n.z); }
    if (chain == 5 && part == 0 && worn(${PART.coat})) { p = place.xyz; return; } // a coat has no hem at the hip
    float s1 = float((code >> 10) & 15) / 15. - .5, s2 = float((code >> 14) & 15) / 15. - .5; // no two faces quite alike
    if (w.y > .9) { p.x *= 1. + s1 * .1 + s2 * .13 * smoothstep(1.62, 1.54, y); if (int(kind.x + .5) == ${FACE} && p.z > .09) p.z += (p.z - .1) * (s1 + s2) * .35 * smoothstep(.022, .008, abs(p.x)); }
    vec3 N = vec3(0., 1.54, 0.); p = N + (p - N) * mix(1., build.w, w.y);
    if (chain == 5) { // skirt and hem follow the legs: the front the leading one, the back the trailing one
      if (w.z > .5) { float flare = look.y; p.y = p.y > .9 ? p.y : .9 + (p.y - .9) * flare; p.xz *= 1. + .06 * smoothstep(.9, .5, p.y); if (!worn(${PART.coat})) p.xz *= mix(.9, 1., smoothstep(.95, .84, y)); }
      float a = mix(legs.z, legs.x, smoothstep(-.12, .12, p.x)), front = smoothstep(-.09, .09, p.z), knee = max(legs.y, legs.w);
      a = mix(min(a, mix(a, min(legs.x, legs.z), .7)) - knee * .22 * smoothstep(.62, .3, p.y), max(a, mix(a, max(legs.x, legs.z), .7)), front);
      vec3 H = vec3(0., ${J.hip}, 0.); a *= w.y * .92; p = H + sw(p - H, a); n = sw(n, a); p.z += w.y * front * .05 * max(0., max(legs.x, legs.z)); w = vec3(w.x, 0., 0.);
    } else { p = N + tw(sw(p - N, upper.w * w.y), upper.z * w.y); n = tw(sw(n, upper.w * w.y), upper.z * w.y); }
  } else if (chain < 3) {
    bool left = chain == 1; side = left ? 1. : -1.;
    vec3 A = vec3(side * .08, ${J.ankle}, 0.), K = vec3(side * .082, ${J.knee}, 0.), H = vec3(side * .085, ${J.hip}, 0.);
    int cut = (code >> 4) & 3; p += n * (kind.z * (cut == 0 ? loose : cut == 1 && p.y > .5 ? loose + .5 : 0.) + max(fat, 0.) * .42 * smoothstep(.1, .5, p.y));
    float foot = (left ? feet.x : feet.y) * w.x, knee = -(left ? legs.y : legs.w) * w.y, hip = (left ? legs.x : legs.z) * w.z, r = -feet.w / .84;
    p = A + sw(p - A, foot); p = K + sw(p - K, knee); p = H + ro(sw(p - H, hip), r); n = ro(sw(sw(sw(n, foot), knee), hip), r);
    p.x += side * max(fat, 0.) * .3; w = vec3(0.);
  } else if (chain < 5) {
    side = chain == 3 ? 1. : -1.;
    bool sleeve = int(kind.x + .5) == ${TOP};
    if (sleeve && ((code >> 3) & 1) == 1) p.y = max(p.y, 1.17 + .02 * step(n.y, -.5)); // short sleeves
    p += n * (sleeve ? kind.z * loose + max(fat, 0.) * .3 * smoothstep(1.45, 1.3, p.y) : max(fat, 0.) * .12);
    arm(p, n, side, w.y, w.z); w = vec3(1., 0., 0.);
  } else if (chain < 8) { // hangs from the right hand
    vec3 h0 = vec3(-.23, ${J.hand - 0.03}, .02), h = h0, m = vec3(0., 0., 1.); arm(h, m, -1., 1., 1.);
    p -= h0; if (chain == 7) { p = sw(p, look.w); n = sw(n, look.w); } p += h; w = vec3(1., 0., 0.);
  }
  if (chain != 8) {
    vec3 C = vec3(0., 1., 0.); float lean = -upper.y * w.x, yaw = upper.x * (w.x * 1.5 - .5); if (chain == 1 || chain == 2) yaw = 0.;
    if (chain < 6 || chain == 6) { p = C + tw(sw(p - C, lean), yaw); n = tw(sw(n, lean), yaw); }
    p += vec3(feet.w, feet.z, 0.);
  }
  p = tw(p * build.x, place.w) + place.xyz; n = tw(n, place.w);
}`.replace('slotTop()', 'int(kind.x + .5) == 2');

const PAINT = /* glsl */`
flat varying vec3 vInk, vInk2, vInk3; flat varying ivec4 vWhat; varying vec3 vRest; varying float vShade;
float hash_(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise_(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash_(i), hash_(i + vec3(1,0,0)), f.x), mix(hash_(i + vec3(0,1,0)), hash_(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash_(i + vec3(0,0,1)), hash_(i + vec3(1,0,1)), f.x), mix(hash_(i + vec3(0,1,1)), hash_(i + vec3(1,1,1)), f.x), f.y), f.z); }
float line_(float d, float w, float aa){ return 1. - smoothstep(w, w + aa, abs(d)); }
float blob_(vec2 d, vec2 s){ d /= s; return exp(-dot(d, d)); }`;

const COLOR = /* glsl */`
  vec3 ink = vInk, r = vRest; int slot = vWhat.x, mask = vWhat.y, code = vWhat.z, pattern = code & 7, age = (code >> 8) & 3; float seed = float(code >> 10) / 255.;
  float relief = 0., gloss = .92, px = max(length(fwidth(r)), 1e-5), near_ = 1. - smoothstep(.004, .012, px);
  if (slot == ${FACE} || slot == ${SKIN}) ink *= vec3(.95, .87, .8);
  if (slot == ${FACE}) {
    float x = abs(r.x) * 100., t = (r.y - ${CHIN}) * 100., aa = px * 100. * .8, front = smoothstep(.03, .06, r.z);
    gloss = .58; float tone = dot(ink, vec3(.3, .6, .1));
    ink *= mix(vec3(1.), vec3(1.05, .86, .82), front * (.6 * blob_(vec2(x - 4.2, t - 8.4), vec2(2.2, 1.9)) + .5 * blob_(vec2(x, t - 7.7), vec2(1.3, 1.1))));
    ink *= 1. - .16 * front * blob_(vec2(x - 3.1, t - 11.6), vec2(2.1, 1.5)); // shade around the eyes
    bool beard = ((mask >> ${PART.beard - 1}) & 1) == 1;
    if (front > 0.) {
      if (beard) {
        float top = x < 2.6 ? 6.3 - x * .2 : 5.78 + (x - 2.6) * 1.05, hairs = noise_(vec3(r.xy * 300., 3.)) - .5;
        float b = smoothstep(-.2, .7, top - t + hairs * .9) * smoothstep(10.2, 9., t) * smoothstep(.7, 1.05, length(vec2(x / 2.5, (t - 4.05) / 1.05)) + hairs * .25);
        ink = mix(ink, vInk2 * (.75 + .5 * noise_(vec3(r.xy * 420., 3.))), b * .85 * front); gloss = mix(gloss, .85, b);
      }
      float smile = 4.12 + .055 * x * x, wide = 1. - smoothstep(2.1, 2.45, x);
      float up = .72 * (1. - x * x / 5.6) - .16 * exp(-x * x * 5.), low = .95 * sqrt(max(0., 1. - x * x / 5.2));
      float lips = wide * (smoothstep(-low - aa, -low + aa + .12, t - smile) - smoothstep(up - aa - .1, up + aa, t - smile));
      ink = mix(ink, ink * vec3(.93, .6, .58), lips * .75 * front); gloss = mix(gloss, .42, lips);
      ink *= 1. - .62 * front * wide * line_(t - smile, .035, aa + .06);
      ink *= 1. - .6 * front * blob_(vec2(x - .72, t - 6.75), vec2(.38, .24)); // nostrils
      if (age == 2) { ink *= 1. - .2 * front * line_(x - 2.1 - (6.8 - t) * .42, .05, .22 + aa) * smoothstep(3., 4., t) * smoothstep(7.3, 6.3, t); ink *= 1. - .12 * front * line_(fract(t * .72) - .5, .03, .16 + aa) * smoothstep(14.6, 15.2, t) * smoothstep(4.6, 3., x); ink *= 1. - .16 * front * line_(t - 10.6 + .12 * (x - 3.2) * (x - 3.2), .03, .2 + aa) * smoothstep(1.5, 2., x) * smoothstep(5., 4., x); }
      // Eyes.
      vec2 e = vec2(x - 3.2, t - 11.75); if (age == 3) e /= 1.2; /* children have large eyes */ float lens = max(0., 1. - e.x * e.x / 2.1), lid = mix(.62, -.25, float(vWhat.w & 1)), upper_ = lid * lens + .1 * e.x * .5, lower = -.4 * lens;
      float open = smoothstep(-aa, aa, upper_ - e.y) * smoothstep(-aa, aa, e.y - lower) * step(abs(e.x), 1.45);
      vec2 g = vec2(e.x - (r.x > 0. ? 1. : -1.) * (float(vWhat.w >> 1) / 8. - 1.) * .5, e.y - .06); float d = length(g);
      vec3 iris = seed < .45 ? vec3(.06, .03, .015) : seed < .7 ? vec3(.09, .15, .2) : vec3(.1, .11, .05); if (tone < .2) iris = vec3(.035, .018, .01);
      vec3 eye = mix(vec3(.6, .57, .54), iris * (.7 + 1.2 * smoothstep(.2, .55, d)), 1. - smoothstep(.56, .56 + aa + .08, d)); eye *= smoothstep(.22, .22 + aa + .05, d) * .97 + .03; eye *= mix(.45, 1., smoothstep(0., .35, upper_ - e.y));
      eye += .6 * (1. - smoothstep(.08, .08 + aa, length(g - vec2(.18, .2))));
      ink = mix(ink, eye, open * front); gloss = mix(gloss, .18, open);
      ink = mix(ink, ink * .12, front * line_(e.y - upper_, .05, .1 + aa) * step(abs(e.x), 1.55) * .85);
      ink *= 1. - .3 * front * line_(e.y - upper_ - .42 * lens, .02, .13 + aa) * step(abs(e.x), 1.5);
      float bx = x - 3.35, by = t - 13.75 + .1 * bx * bx - .06 * bx, thick = (build_() ? .34 : .22) * smoothstep(2.1, 1.2, abs(bx));
      ink = mix(ink, vInk2 * .75, front * smoothstep(thick + .12 + aa, thick - .05, abs(by)) * smoothstep(2.1, 1.7, abs(bx)) * .82);
    }
    relief = .0004 * noise_(r * 300.) * near_;
  } else if (slot == ${SKIN}) gloss = .6;
  else if (slot == ${HAIR}) {
    float a = atan(r.x, r.z); vec3 q = vec3(a * 26., r.y * 9., 1.); if (((mask >> ${PART.curly - 1}) & 1) == 1) q = r * 95.;
    float strand = noise_(q) * .6 + noise_(q * vec3(2.7, 1.6, 1.)) * .4; ink *= mix(1., .62 + .76 * strand, near_ * .9 + .1); relief = strand * .0035; gloss = .56;
  } else if (slot == ${TOP}) {
    bool sleeve = abs(r.x) > .165 && r.y < 1.42 || abs(r.x) > .185, coat = ((mask >> ${PART.coat - 1}) & 1) == 1, front = r.z > .02 && !sleeve; float ax = abs(r.x), aa = px;
    float fold = noise_(vec3(r.x * 13., r.y * 30. + r.x * 18., r.z * 13.)), bent = sleeve ? .35 + exp(-pow((r.y - 1.14) * 13., 2.)) + .5 * exp(-pow((r.y - .93) * 20., 2.)) : .3 + .7 * exp(-pow((r.y - 1.02) * 9., 2.)) + .4 * smoothstep(.1, .16, ax);
    relief = fold * .009 * bent + .004 * noise_(r * vec3(9., 7., 9.));
    if (pattern == 1) ink = mix(ink, vInk2, smoothstep(-aa, aa, abs(fract(r.y / .062) - .5) * .062 - .0175)); // stripes
    if (pattern == 2) { ink *= 1. - near_ * front_(front) * .5 * line_(r.x, .0015, aa); ink *= 1. - near_ * front_(front) * .35 * line_(abs(ax - .1) + max(0., abs(r.y - .97) - .06), .002, aa); ink *= 1. - .3 * line_(r.y - 1.31, .0012, aa) * near_; } // zip and pockets
    if (pattern == 3 || pattern == 6) { // open jacket or coat over something else
      float v = pattern == 6 ? max(0., (r.y - 1.2) * .3) : .022 + max(0., (r.y - 1.1) * .17); float in_ = front_(front) * (1. - smoothstep(v - aa, v + aa, ax)) * step(.001, v);
      ink = mix(ink, vInk2, in_); ink *= 1. - .45 * front_(front) * line_(ax - v, .002, aa + .005) * step(.001, v);
      ink *= 1. - .3 * front_(front) * line_(ax - v - .032 * smoothstep(1.2, 1.3, r.y), .001, aa) * step(1.22, r.y);
      if (v <= .001) ink *= 1. - .4 * near_ * front_(front) * line_(r.x - .012, .001, aa);
    }
    if (pattern == 4) { vec2 c = abs(fract(vec2(atan(r.x, r.z) * 2.2, r.y / .075)) - .5); ink = mix(ink, vInk2, .5 * step(.3, c.x) + .5 * step(.3, c.y)); } // checks
    if (pattern == 5) { float b = fract(r.y / .058); relief = .013 * sqrt(max(0., 1. - pow(2. * b - 1., 2.))) + fold * .003; ink *= .82 + .18 * smoothstep(0., .18, min(b, 1. - b)); gloss = .5; ink *= 1. - near_ * front_(front) * .5 * line_(r.x, .002, aa); } // quilted
    if (pattern == 0) relief += .0006 * near_ * noise_(vec3(atan(r.x, r.z) * 60., r.y * 40., 2.));
    if (!sleeve && r.y > 1.02) { // straps
      if (((mask >> ${PART.backpack - 1}) & 1) == 1 && r.z > -.09) { float s = 1. - smoothstep(.017, .017 + aa, abs(ax - .108 + (r.y - 1.2) * .06)); ink = mix(ink, vInk3 * .7, s * step(1.12, r.y)); }
      if (((mask >> ${PART.bag - 1}) & 1) == 1) { float s = 1. - smoothstep(.013, .013 + aa, abs((r.x + .1) * .82 + (r.y - 1.44) * .57 * 1.)); ink = mix(ink, vInk3 * .6, s); }
    }
    if (r.y < .93 && vWhat.w > 63) { ink = vInk3; relief = 0.; } // trunk below the belt
    ink *= .93 + .1 * noise_(r * 24.);
  } else if (slot == ${BOTTOM}) {
    bool skirt = vWhat.w > 31 && vWhat.w < 64; int cut = (code >> 4) & 3; float fold = noise_(vec3(r.x * 14., r.y * 26. + r.z * 14., r.z * 14.));
    if (!skirt && cut == 1 && r.y < .5) { ink = vInk3; gloss = .6; } else if (!skirt && cut == 2) gloss = .7;
    else if (skirt) { float a = atan(r.x, r.z); relief = .012 * sin(a * 9. + fold * 1.5) * smoothstep(.98, .6, r.y) + .003 * fold; ink *= .94 + .1 * sin(a * 9. + fold * 1.5 - .8) * smoothstep(.98, .6, r.y); if (((mask >> ${PART.coat - 1}) & 1) == 1) { relief *= .5; ink *= 1. - .5 * step(0., r.z) * line_(r.x, .0025, px); } }
    else {
      relief = fold * .009 * (.25 + exp(-pow((r.y - .47) * 11., 2.)) + 1.1 * exp(-pow((r.y - .1) * 12., 2.)) + .6 * exp(-pow((r.y - .84) * 14., 2.))); float ax = abs(r.x);
      ink *= 1. - .25 * near_ * line_(r.z, .0012, px) * step(.1, ax); if (seed > .5) ink *= .9 + .28 * smoothstep(.0, .07, r.z) * blob_(vec2(ax - .085, r.y - .66), vec2(.05, .17)); // worn denim
    }
    ink *= .93 + .12 * noise_(r * 30.);
  } else if (slot == ${SHOE}) { gloss = .5; bool sport = seed > .45; ink = mix(ink, sport ? vec3(.62, .6, .57) : vec3(.02), 1. - smoothstep(.018, .018 + px, r.y)); if (sport) ink = mix(ink, vec3(.55), near_ * step(.045, r.y) * step(abs(r.x) - .08 - r.z * .12, .014) * step(.012, r.z) * step(r.z, .09) * step(.5, fract(r.z / .017))); }
  else if (slot == ${ACCENT}) { float a = atan(r.x, r.z), rib = sin(a * 60.) * near_; relief = r.y > 1.55 ? .0012 * rib + .002 * noise_(r * 40.) : .006 * noise_(vec3(a * 5., r.y * 45., 1.)); if (seed > .7 && r.y < 1.55) ink = mix(ink, vInk2, step(.5, fract(r.y / .05)) * .7); }
  else if (slot == ${BAG}) { gloss = .7; relief = .003 * noise_(r * 22.); }
  else if (slot == ${DARK}) gloss = .4; else gloss = .35;
  diffuseColor.rgb = ink * mix(1., vShade, .8);`.replace('build_()', '((mask >> 23) & 1) == 1').replaceAll('front_(front)', '(front ? 1. : 0.)');

const time = { value: 0 };
export const clock = time;

export function materials(): { show: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const show = new THREE.MeshStandardMaterial({ roughness: 0.9 }), depth = new THREE.MeshDepthMaterial();
  show.onBeforeCompile = s => {
    s.uniforms.time_ = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${POSE} uniform float time_; flat varying vec3 vInk, vInk2, vInk3; flat varying ivec4 vWhat; varying vec3 vRest; varying float vShade;
      vec3 ink_(float f){ int c = int(f); return pow(vec3(c >> 16, (c >> 8) & 255, c & 255) / 255., vec3(2.2)); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 at_ = position, objectNormal = normal; vRest = position; vShade = kind.w; pose(at_, objectNormal);
        int slot = int(kind.x + .5), chain = int(bend.x + .5); bool coat = worn(${PART.coat}), skirt = slot == ${BOTTOM} && chain == 5; int extra = 0;
        if (skirt && coat) slot = ${BOTTOM};
        vInk = slot == 0 || slot == ${FACE} ? ink_(inkA.x) : slot == 1 ? ink_(inkA.y) : slot == 2 || (skirt && coat) ? ink_(inkA.z) : slot == 3 ? ink_(inkA.w) : slot == 4 ? ink_(inkB.x) : slot == 5 ? ink_(inkB.y) : slot == 6 ? ink_(inkB.z) : slot == 8 ? vec3(.018) : vec3(.35);
        vInk2 = slot == ${FACE} ? ink_(inkA.y) : ink_(inkB.w);
        vInk3 = slot == 3 ? ink_(inkA.x) : ink_(inkB.z);
        if (slot == ${FACE}) { float seed = float(int(look.z + .5) >> 10); float beat = fract(time_ * .23 + seed * .137); extra = (beat < .028 ? 1 : 0) + 2 * int(clamp(upper.z * 5. + 8.5, 1., 15.)); }
        else if (skirt) extra = 32; else if (slot == 2 && chain == 0) { extra = 64; if (position.y < 1.) vInk3 = ink_(inkA.w); }
        vWhat = ivec4(slot, int(look.x), int(look.z + .5), extra);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = at_;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PAINT)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gloss;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        { // Folds and seams tilt the normal, as with a bump map, but from the height computed above.
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, normal), b = cross(normal, dx); float det = dot(dx, a) * faceDirection;
          // Limited, because the height jumps at seams and edges and would glitter there.
          float hx = clamp(dFdx(relief), -.6 * length(dx), .6 * length(dx)), hy = clamp(dFdy(relief), -.6 * length(dy), .6 * length(dy));
          normal = normalize(abs(det) * normal - sign(det) * (hx * a + hy * b) * near_);
        }`);
  };
  depth.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + POSE).replace('#include <begin_vertex>', 'vec3 transformed = position, turned_ = normal; pose(transformed, turned_);');
  };
  return { show, depth };
}
