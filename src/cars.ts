/**
 * Motor vehicles: unbranded body types, each a smooth shell with real wheel arches. Everything fine and flat (windows, door gaps,
 * lamps, grille) is drawn once per type into a picture of the car from the side, front, rear and above, which the shader
 * lays onto the shell. Behind the panes the shader follows the view ray to seats and driver, as the house windows do.
 */
import * as THREE from 'three';
import { device, once } from './device';
import { CAVE } from './tunnels';
import { SKY, light } from './glass';
import { random } from './kit';
import { atOnce } from './slices';

type P3 = [number, number, number];
type P2 = [number, number];
const clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;

/** Smooth curve through points that never overshoots them (monotone cubic). */
function curve(p: P2[]): (x: number) => number {
  const n = p.length, d = p.slice(1).map((b, i) => (b[1] - p[i][1]) / (b[0] - p[i][0]));
  const m = p.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Metres; x to the left, y up, z forward, the middle of the car at z = 0. Widths are half widths. */
interface Spec {
  L: number; W: number; H: number; R: number; sill: number; axles: P2;
  /** Height of the lower body along the car, from tail to nose. */
  belt: P2[]; crown: number;
  /** How far nose and tail stand back, from the sill (0) to the top edge of the lower body (1). */
  nose: P2[]; tail: P2[]; corner: P2; round: number;
  /** Upper body: windscreen foot and top, rear window top and foot, half width at belt and roof. */
  glass: [number, number, number, number]; upper: P2; roof: P2[]; corner2: P2;
  kind: 'hatch' | 'estate' | 'suv' | 'saloon' | 'van' | 'bus';
  /** Door gaps from front to rear. */
  doors: number[]; lampY: number; plateY: number;
}

const SPECS: Spec[] = [
  { kind: 'hatch', L: 4.04, W: 0.89, H: 1.47, R: 0.316, sill: 0.17, axles: [1.2, -1.36], belt: [[-2.02, 0.97], [-1.2, 0.96], [0.9, 0.93], [1.3, 0.88], [1.75, 0.82], [2.02, 0.76]], crown: 0.035,
    nose: [[0, 0.07], [0.22, 0.01], [0.5, 0], [0.72, 0.015], [1, 0.07]], tail: [[0, 0.1], [0.2, 0.02], [0.42, 0], [0.5, 0.03], [0.75, 0.045], [1, 0.09]], corner: [0.5, 0.42], round: 0.05,
    glass: [1.06, 0.26, -1.52, -1.9], upper: [0.815, 0.62], roof: [[-1.7, 1.38], [-0.9, 1.455], [-0.2, 1.47], [0.35, 1.43]], corner2: [0.3, 0.26], doors: [0.76, -0.34, -1.2], lampY: 0.7, plateY: 0.62 },
  { kind: 'estate', L: 4.64, W: 0.91, H: 1.48, R: 0.328, sill: 0.17, axles: [1.42, -1.34], belt: [[-2.32, 0.95], [-1.2, 0.95], [1, 0.92], [1.5, 0.87], [2.0, 0.81], [2.32, 0.75]], crown: 0.035,
    nose: [[0, 0.07], [0.22, 0.01], [0.5, 0], [0.72, 0.015], [1, 0.075]], tail: [[0, 0.1], [0.2, 0.02], [0.42, 0], [0.5, 0.03], [0.75, 0.05], [1, 0.1]], corner: [0.54, 0.42], round: 0.05,
    glass: [1.12, 0.3, -1.88, -2.18], upper: [0.835, 0.64], roof: [[-2.0, 1.38], [-1.0, 1.46], [-0.2, 1.475], [0.4, 1.43]], corner2: [0.3, 0.26], doors: [0.86, -0.28, -1.22], lampY: 0.69, plateY: 0.64 },
  { kind: 'suv', L: 4.46, W: 0.93, H: 1.66, R: 0.358, sill: 0.25, axles: [1.36, -1.32], belt: [[-2.23, 1.09], [-1.2, 1.08], [1, 1.05], [1.45, 1.01], [1.95, 0.97], [2.23, 0.92]], crown: 0.04,
    nose: [[0, 0.09], [0.2, 0.01], [0.45, 0], [0.75, 0.01], [1, 0.05]], tail: [[0, 0.12], [0.2, 0.02], [0.36, 0], [0.46, 0.035], [0.75, 0.05], [1, 0.1]], corner: [0.48, 0.38], round: 0.055,
    glass: [1.14, 0.4, -1.72, -2.1], upper: [0.85, 0.66], roof: [[-1.9, 1.56], [-0.9, 1.64], [-0.1, 1.66], [0.5, 1.61]], corner2: [0.3, 0.26], doors: [0.82, -0.3, -1.18], lampY: 0.845, plateY: 0.78 },
  { kind: 'saloon', L: 4.7, W: 0.91, H: 1.44, R: 0.33, sill: 0.16, axles: [1.44, -1.37], belt: [[-2.35, 0.93], [-1.9, 0.98], [-1.2, 0.96], [1, 0.9], [1.5, 0.86], [2.05, 0.8], [2.35, 0.74]], crown: 0.035,
    nose: [[0, 0.07], [0.22, 0.01], [0.5, 0], [0.72, 0.015], [1, 0.08]], tail: [[0, 0.1], [0.2, 0.02], [0.42, 0], [0.5, 0.025], [0.75, 0.03], [1, 0.07]], corner: [0.54, 0.44], round: 0.05,
    glass: [1.1, 0.22, -1.02, -1.78], upper: [0.825, 0.6], roof: [[-1.2, 1.36], [-0.7, 1.42], [-0.2, 1.44], [0.3, 1.39]], corner2: [0.32, 0.27], doors: [0.84, -0.26, -1.16], lampY: 0.68, plateY: 0.66 },
  { kind: 'van', L: 5.3, W: 0.99, H: 2.3, R: 0.345, sill: 0.22, axles: [1.72, -1.52], belt: [[-2.65, 1.16], [1.7, 1.15], [2.1, 1.1], [2.45, 1.0], [2.65, 0.88]], crown: 0.05,
    nose: [[0, 0.08], [0.2, 0.01], [0.45, 0], [0.75, 0.03], [1, 0.13]], tail: [[0, 0.03], [0.15, 0], [0.3, 0], [0.36, 0.05], [1, 0.05]], corner: [0.5, 0.16], round: 0.012,
    glass: [2.06, 1.3, -2.55, -2.595], upper: [0.93, 0.86], roof: [[-2.6, 2.27], [-1, 2.3], [0.6, 2.29], [1.35, 2.2]], corner2: [0.28, 0.14], doors: [1.18, 0.16, -1.02], lampY: 0.84, plateY: 0.55 },
  { kind: 'bus', L: 9.2, W: 1.22, H: 3.0, R: 0.46, sill: 0.28, axles: [2.0, -2.5], belt: [[-4.6, 1.12], [4.6, 1.12]], crown: 0.02,
    nose: [[0, 0.05], [0.25, 0], [1, 0.03]], tail: [[0, 0.05], [0.25, 0], [1, 0.02]], corner: [0.45, 0.25], round: 0.02,
    glass: [4.55, 4.28, -4.46, -4.56], upper: [1.19, 1.14], roof: [[-4.5, 2.96], [-3, 3], [3, 3], [4.4, 2.92]], corner2: [0.42, 0.22], doors: [], lampY: 0.72, plateY: 0.62 },
];

// ------------------------------------------------------------------------------------------------------------- shape

/** Position on half a rounded outline: 0 middle of the nose, 1..2 the straight side, 3 middle of the tail. */
function outline(p: number, front: number, rear: number, flatFront: number, flatRear: number, w: number, n = 3): P2 {
  const c = (a: number) => Math.pow(Math.max(0, Math.cos(a)), 2 / n), s = (a: number) => Math.pow(Math.max(0, Math.sin(a)), 2 / n);
  if (p <= 1) { const a = (1 - p) * Math.PI / 2; return [w * c(a), flatFront + (front - flatFront) * s(a)]; }
  if (p >= 2) { const a = (p - 2) * Math.PI / 2; return [w * c(a), flatRear + (rear - flatRear) * s(a)]; }
  return [w, mix(flatFront, flatRear, p - 1)];
}

/** The two smooth surfaces of a car; f runs from bottom to top. */
class Shape {
  readonly zf: number; readonly flat: P2; readonly belt; readonly roof; private nose; private tail; readonly arch: number;
  constructor(readonly s: Spec) {
    this.zf = s.L / 2; this.flat = [this.zf - s.corner[0], -this.zf + s.corner[1]];
    this.belt = curve(s.belt); this.roof = curve(s.roof); this.nose = curve(s.nose); this.tail = curve(s.tail);
    this.arch = s.R + (s.kind === 'suv' ? 0.06 : 0.045);
  }
  /** Quarter circle that rolls an edge over at the top. */
  private roll(f: number, height: number, r: number) { const q = clamp((f - 1) * height / r + 1, 0, 1); return r * (1 - Math.sqrt(Math.max(0, 1 - q * q))); }
  lower(p: number, f: number): P3 {
    const s = this.s, z0 = outline(p, this.zf, -this.zf, ...this.flat, s.W)[1], top = this.belt(z0), h = top - s.sill, y = s.sill + h * f, roll = this.roll(f, h, s.round);
    const boxy = s.kind === 'bus' ? 0.2 : 1;
    let tuck = 0.055 * Math.max(0, 1 - f / 0.34) ** 2 + 0.035 * Math.max(0, (f - 0.5) / 0.5) ** 2 + 0.013 * THREE.MathUtils.smoothstep(f, 0.655, 0.695);
    // Slightly raised lips around the wheels.
    for (const a of s.axles) { const d = Math.hypot(z0 - a, y - s.R); tuck -= 0.016 * (1 - THREE.MathUtils.smoothstep(d, this.arch + 0.03, this.arch + 0.17)) * (1 - Math.max(0, f - 0.7) / 0.3); }
    const [x, z] = outline(p, this.zf - this.nose(f) - roll, -this.zf + this.tail(f) + roll, ...this.flat, s.W - 0.012 - tuck * boxy - roll);
    return [x, y, z];
  }
  /** Bonnet and boot lid, b from the edge (0) to the middle (1). */
  lid(p: number, b: number): P3 {
    const [x, y, z] = this.lower(p, 1), u = 1 - b, rise = this.s.kind === 'saloon' && z < 0 ? 0.6 * THREE.MathUtils.smoothstep(z + this.zf, 0, 0.4) : THREE.MathUtils.smoothstep(z, 0, 0.5);
    return [x * u, y + this.s.crown * rise * (1 - u * u) * THREE.MathUtils.smoothstep(this.zf - z, 0, 0.5) + rise * 0.01 * THREE.MathUtils.smoothstep(b, 0.12, 0.3) * THREE.MathUtils.smoothstep(this.zf - z, 0.12, 0.45), z];
  }
  front(t: number) { const g = this.s.glass; return mix(g[0], g[1], t) + 0.05 * t * (1 - t) * 4 * (this.s.kind === 'bus' ? 0.3 : 1); }
  rear(t: number) { const g = this.s.glass; return mix(g[3], g[2], t) - 0.03 * t * (1 - t) * 4 * (this.s.kind === 'bus' ? 0.3 : 1); }
  upper(p: number, t: number): P3 {
    const s = this.s, f = this.front(t), r = this.rear(t), roll = this.roll(t, s.H - this.belt(0), s.kind === 'van' || s.kind === 'bus' ? 0.12 : 0.075);
    const w = mix(s.upper[0], s.upper[1], t) + 0.03 * t * (1 - t) * 4 * (s.kind === 'bus' ? 0.3 : 1) - roll;
    const [x, z] = outline(p, f - roll * 0.8, r + roll * 0.8, f - s.corner2[0], r + s.corner2[1], w, 2.9);
    const base = this.belt(z) - 0.02;
    return [x, base + (this.roof(z) - 0.03 - base) * t, z];
  }
  top(p: number, b: number): P3 { const [x, y, z] = this.upper(p, 1), u = 1 - b; return [x * u, y + 0.03 * (1 - u * u) * Math.min(1, x / 0.3), z]; }
  /** Lower end of the shell: the sill, or the edge of a wheel arch. */
  edge(p: number): number {
    const s = this.s, z = outline(p, this.zf, -this.zf, ...this.flat, s.W)[1]; let y = s.sill;
    for (const a of s.axles) { const d = z - a; if (Math.abs(d) <= this.arch) y = Math.max(y, s.R + Math.sqrt(Math.max(0, this.arch ** 2 - d * d))); }
    return (y - s.sill) / (this.belt(z) - s.sill);
  }
  /** Where a given z lies on the outline. */
  at(z: number): number {
    const inv = (k: number) => Math.asin(Math.pow(clamp(k, 0, 1), 3 / 2)) / (Math.PI / 2);
    if (z > this.flat[0]) return 1 - inv((z - this.flat[0]) / (this.zf - this.flat[0]));
    if (z < this.flat[1]) return 2 + inv((this.flat[1] - z) / (this.flat[1] + this.zf));
    return 1 + (this.flat[0] - z) / (this.flat[0] - this.flat[1]);
  }
}

/** What a vertex belongs to; +10 turns with a front wheel, +20 with a rear wheel. */
const LOWER = 0, UPPER = 1, PLASTIC = 2, TYRE = 3, RIM = 4, DARK = 5, PLATE = 6, MIRROR = 7, PAINT = 8, STOP = 9;

class Builder {
  private pos: number[] = []; private nor: number[] = []; private part: number[] = []; private uv: number[] = []; private idx: number[] = [];
  /** A sheet given by a function, on both sides of the car; rows may start at a different height in every column. */
  sheet(fn: (a: number, b: number) => P3, columns: number[], rows: (a: number) => number[], part: number, max = 3) {
    const e = 1e-3, sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    for (const m of [1, -1]) {
      const first = this.pos.length / 3; let n = 0;
      for (const a of columns) {
        const r = rows(a); n = r.length;
        for (const b of r) {
          const p = fn(a, b), u = sub(fn(Math.min(max, a + e), b), fn(Math.max(0, a - e), b)), v = sub(fn(a, Math.min(1, b + e)), fn(a, Math.max(0, b - e)));
          let q: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          const l = Math.hypot(...q); if (l < 1e-12) q = [0, 1, 0]; else q = [q[0] / l, q[1] / l, q[2] / l];
          this.pos.push(p[0] * m, p[1], p[2]); this.nor.push(q[0] * m, q[1], q[2]); this.part.push(part); this.uv.push(0, 0);
        }
      }
      for (let i = 0; i + 1 < columns.length; i++) for (let j = 0; j + 1 < n; j++) {
        const a = first + i * n + j, b = a + n;
        this.tri(a, b, b + 1, m); this.tri(a, b + 1, a + 1, m);
      }
    }
  }
  private tri(a: number, b: number, c: number, m: number) {
    const p = this.pos, d = (i: number, j: number) => Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
    if (d(a, b) < 1e-5 || d(b, c) < 1e-5 || d(a, c) < 1e-5) return;
    if (m > 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: P3, b: P3, c: P3, d: P3, n: P3, part: number, uv: P2[] = [[0, 0], [0, 0], [0, 0], [0, 0]]) {
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { this.nor.push(...n); this.part.push(part); this.uv.push(...uv[k]); }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  add(g: THREE.BufferGeometry, part: number, x = 0, y = 0, z = 0, mirror = false) {
    for (const m of mirror ? [1, -1] : [1]) {
      const i0 = this.pos.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) { this.pos.push((p.getX(i) + x) * m, p.getY(i) + y, p.getZ(i) + z); this.nor.push(n.getX(i) * m, n.getY(i), n.getZ(i)); this.part.push(part); this.uv.push(0, 0); }
      const ix = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i);
      for (let i = 0; i < ix.length; i += 3) this.idx.push(i0 + ix[i], i0 + ix[i + (m > 0 ? 1 : 2)], i0 + ix[i + (m > 0 ? 2 : 1)]);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 1)); g.setAttribute('plate', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx); return g;
  }
}

const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

/** detail: 0 seen from close, 1 from 25 m, 2 from 90 m. */
function geometry(shape: Shape, detail: number): THREE.BufferGeometry {
  const s = shape.s, b = new Builder(), fine = detail === 0;
  // Columns close together at the corners and around the arches, far apart where the side is straight.
  let cols = [...range(0, 1, [11, 5, 3][detail]), ...range(1, 2, [14, 5, 2][detail]), ...range(2, 3, [11, 5, 3][detail])];
  for (const a of s.axles) {
    const n = [16, 8, 4][detail];
    cols = cols.filter(p => { const z = outline(p, shape.zf, -shape.zf, ...shape.flat, s.W)[1]; return Math.abs(z - a) > shape.arch + 0.03; });
    cols.push(...range(0, 1, n).map(k => shape.at(a + shape.arch * Math.cos(k * Math.PI))), ...[0.002, ...(fine ? [0.03, 0.06, 0.09, 0.13, 0.17, 0.22] : [])].flatMap(e => [shape.at(a + shape.arch + e), shape.at(a - shape.arch - e)]));
  }
  cols = cols.sort((x, y) => x - y).filter((p, i, all) => i === 0 || p - all[i - 1] > 1e-5);
  const h = shape.belt(0) - s.sill, q = 1 - s.round / h;
  const roll = (n: number) => range(0, 1, n).map(k => q + (1 - q) * Math.sin(k * Math.PI / 2));
  const rows = [[0, 0.06, 0.13, 0.2, 0.28, 0.36, 0.44, 0.5, 0.56, 0.62, 0.65, 0.665, 0.685, 0.7, 0.76, 0.83, 0.88, ...roll(4)], [0, 0.15, 0.35, 0.5, 0.65, 0.69, 0.82, ...roll(2)], [0, 0.4, 0.75, 1]][detail];
  b.sheet((p, f) => shape.lower(p, f), cols, p => { const e = shape.edge(p); return rows.map(f => Math.max(e, f)); }, LOWER);
  const plain = [...range(0, 1, [11, 5, 3][detail]), ...range(1, 2, [8, 4, 2][detail]).slice(1), ...range(2, 3, [11, 5, 3][detail]).slice(1)];
  const lid = detail < 2 ? [...cols] : plain;
  b.sheet((p, k) => shape.lid(p, k), lid, () => [[0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.5, 0.75, 1], [0, 0.15, 0.3, 1], [0, 1]][detail], LOWER);
  const H = s.H - shape.belt(0), q2 = 1 - (s.kind === 'van' || s.kind === 'bus' ? 0.12 : 0.075) / H, roll2 = (n: number) => range(0, 1, n).map(k => q2 + (1 - q2) * Math.sin(k * Math.PI / 2));
  b.sheet((p, t) => shape.upper(p, t), plain, () => [[0, 0.12, 0.25, 0.4, 0.55, 0.7, ...roll2(5)], [0, 0.35, 0.65, ...roll2(2)], [0, 0.7, 1]][detail], UPPER);
  b.sheet((p, k) => shape.top(p, k), plain, () => [[0, 0.1, 0.25, 0.5, 0.75, 1], [0, 0.4, 1], [0, 1]][detail], UPPER);

  // Underside, and the inside of the arches.
  const inner = s.W - 0.36;
  for (let i = 0; i + 1 < cols.length; i++) {
    const [p, r] = [cols[i], cols[i + 1]].map(c => shape.lower(c, shape.edge(c)));
    if (detail === 2 && i % 2) continue;
    const n: P3 = [0, -1, 0], half = (v: P3): P3 => [Math.min(v[0], inner), v[1], v[2]];
    const flip = (v: P3): P3 => [-v[0], v[1], v[2]];
    b.quad(p, half(p), half(r), r, n, DARK); b.quad(flip(r), flip(half(r)), flip(half(p)), flip(p), n, DARK);
  }
  b.add(new THREE.BoxGeometry(inner * 2, shape.arch + s.R - s.sill + 0.02, s.L - 0.5), DARK, 0, (shape.arch + s.R + s.sill) / 2, 0);

  const wide = s.kind === 'bus' ? 0.28 : s.kind === 'suv' ? 0.225 : 0.205, x = s.W - wide / 2 - 0.018, seg = [36, 16, 8][detail], R = s.R, rim = R * (s.kind === 'van' || s.kind === 'bus' ? 0.6 : 0.69), hw = wide / 2;
  const lathe = (pts: P2[]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).rotateZ(-Math.PI / 2);
  // Lathe profiles run along the axle; +x is the outer face.
  const wheel = (axle: number, code: number) => {
    const z = s.axles[axle];
    b.add(lathe(fine ? [[rim - 0.01, -hw + 0.01], [rim + 0.02, -hw], [R - 0.045, -hw - 0.004], [R - 0.014, -hw + 0.012], [R, -hw + 0.034], [R, hw - 0.034], [R - 0.014, hw - 0.012], [R - 0.045, hw + 0.004], [rim + 0.02, hw], [rim - 0.004, hw - 0.012]]
      : [[rim, -hw], [R - 0.03, -hw], [R, -hw + 0.03], [R, hw - 0.03], [R - 0.03, hw], [rim, hw - 0.01]]), TYRE + code, x, R, z, true);
    if (!fine) { b.add(new THREE.CircleGeometry(rim, seg).rotateY(Math.PI / 2), RIM + code, x + hw - 0.02, R, z, true); return; }
    b.add(lathe([[rim * 0.93, -0.02], [rim * 0.955, hw - 0.02], [rim * 0.99, hw - 0.006], [rim + 0.003, hw - 0.012]]), RIM + code, x, R, z, true);
    b.add(new THREE.CircleGeometry(rim * 0.94, 24).rotateY(Math.PI / 2), DARK + code, x - 0.02, R, z, true);
    if (s.kind === 'van' || s.kind === 'bus') { // steel wheel with a dish and holes painted by the shader
      b.add(lathe([[rim * 0.95, hw - 0.03], [rim * 0.8, hw - 0.075], [rim * 0.52, hw - 0.03], [rim * 0.34, hw - 0.02], [rim * 0.3, hw + 0.002], [0.001, hw + 0.004]]), RIM + code, x, R, z, true); return;
    }
    b.add(new THREE.CylinderGeometry(rim * 0.62, rim * 0.62, 0.02, 24).rotateZ(Math.PI / 2), RIM + code, x - 0.005, R, z, true); // brake disc
    b.add(lathe([[rim * 0.27, hw - 0.075], [rim * 0.26, hw - 0.03], [rim * 0.17, hw - 0.022], [rim * 0.16, hw - 0.012], [0.001, hw - 0.01]]), RIM + code, x, R, z, true);
    const spokes = s.kind === 'suv' ? 5 : s.kind === 'hatch' ? 7 : 5, twin = s.kind === 'estate' || s.kind === 'suv' ? [-0.12, 0.12] : [0];
    for (let i = 0; i < spokes; i++) for (const t of twin) {
      const w = twin.length > 1 ? 0.02 : 0.034, len = rim * 0.8, g = new THREE.BoxGeometry(0.03, len, w * 2, 1, 4, 2), v = g.getAttribute('position');
      for (let k = 0; k < v.count; k++) { // spokes widen towards hub and rim, bow outwards and have a ridge
        const u = v.getY(k) / len + 0.5, zz = v.getZ(k), out = v.getX(k) > 0;
        v.setXYZ(k, v.getX(k) + hw - 0.03 + 0.012 * Math.sin(u * 3.1) + (out && Math.abs(zz) < 1e-4 ? 0.006 : 0), rim * 0.17 + v.getY(k) + len / 2, zz * (1.15 - 0.6 * Math.sin(u * 3.1) * 0.6));
      }
      g.rotateX(t).rotateX(i / spokes * Math.PI * 2); g.computeVertexNormals();
      b.add(g, RIM + code, x, R, z, true);
    }
  };
  wheel(0, 10); wheel(1, 20);
  if (detail === 2) return b.build();

  // Number plates lie in front of whatever sticks out most behind them.
  const plate = (tail: boolean) => {
    const hh = tail ? 0.08 : 0.042, w = 0.15, y = tail ? s.plateY : s.sill + 0.21, side = tail ? 3 : 0;
    const zs = [-1, 1].map(k => shape.lower(side, (y + k * hh - s.sill) / (shape.belt(tail ? -shape.zf : shape.zf) - s.sill))[2] + (tail ? -0.012 : 0.012)), e = tail ? -1 : 1;
    b.quad([-w * e, y - hh, zs[0]], [w * e, y - hh, zs[0]], [w * e, y + hh, zs[1]], [-w * e, y + hh, zs[1]], [0, 0, e], PLATE, tail ? [[0, 0.62], [1, 0.62], [1, 0], [0, 0]] : [[0, 1], [1, 1], [1, 0.66], [0, 0.66]]);
  };
  plate(true); plate(false);

  const at = shape.upper(1, 0.1), my = at[1] + (s.kind === 'bus' ? 0.75 : 0.06), mz = shape.front(0.1) - (s.kind === 'van' ? 0.42 : s.kind === 'bus' ? -0.05 : 0.5), mx = s.upper[0] + (s.kind === 'van' || s.kind === 'bus' ? 0.17 : 0.13), big = s.kind === 'van' || s.kind === 'bus' ? 1.9 : 1;
  // A rounded box: a sphere pushed towards its corners.
  const pebble = (a: number, c: number, d: number, n: number, m = n) => { const g = new THREE.SphereGeometry(1, n, m), v = g.getAttribute('position'); const k = (t: number) => Math.sign(t) * Math.abs(t) ** 0.62; for (let i = 0; i < v.count; i++) v.setXYZ(i, k(v.getX(i)) * a, k(v.getY(i)) * c, k(v.getZ(i)) * d); g.computeVertexNormals(); return g; };
  const plastic = s.kind === 'van' || s.kind === 'bus';
  b.add(pebble(0.105, 0.066 * big, 0.055, fine ? 16 : 8, fine ? 12 : 6), plastic ? PLASTIC : PAINT, mx, my + 0.02 * big, mz, true);
  b.add(new THREE.BoxGeometry(0.1, 0.03, 0.05), PLASTIC, mx - 0.1, my - 0.03 * big, mz + 0.01, true);
  if (!fine) return b.build();
  b.add(new THREE.CircleGeometry(1, 20).scale(0.088, 0.052 * big, 1).rotateY(Math.PI), MIRROR, mx, my + 0.02 * big, mz - 0.056, true);
  if (s.kind !== 'bus') for (const [i, d] of s.doors.slice(1).entries()) {
    if (s.kind === 'van' && i) break;
    const z = d + 0.17, p = shape.at(z), f = s.kind === 'van' ? 0.88 : 0.8, [hx, y] = shape.lower(p, f);
    b.add(pebble(0.012, 0.014, 0.095, 12, 8), PAINT, hx + 0.016, y, z, true);
  }
  if (s.kind === 'estate' || s.kind === 'suv') {
    const pts = range(s.glass[2] + 0.28, s.glass[1] - 0.18, 6).map((z, i) => {
      const p = 1 + (shape.front(1) - s.corner2[0] - z) / (shape.front(1) - s.corner2[0] - shape.rear(1) - s.corner2[1]), x = s.upper[1] - 0.1, e = shape.upper(p, 1);
      return new THREE.Vector3(x, shape.top(p, 1 - x / e[0])[1] + (i === 0 || i === 6 ? -0.006 : 0.024), z);
    });
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.011, 6), PLASTIC, 0, 0, 0, true);
  }
  if (s.kind === 'hatch' || s.kind === 'estate' || s.kind === 'suv') { // rear wiper
    const near = range(2, 3, 60), on = (x: number, t: number) => { let best = 3; for (const p of near) if (Math.abs(shape.upper(p, t)[0] - x) < Math.abs(shape.upper(best, t)[0] - x)) best = p; const [a, c, d] = shape.upper(best, t); return new THREE.Vector3(a, c + 0.008, d - 0.02); };
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([on(0, 0.1), on(0.03, 0.15), on(0.2, 0.18), on(0.4, 0.2)]), 10, 0.007, 5), PLASTIC);
  }
  if (s.kind === 'hatch' || s.kind === 'estate' || s.kind === 'suv') { // roof spoiler with the third brake light
    const e = shape.upper(3, 0.94);
    b.add(pebble(s.upper[1] * 0.86, 0.018, 0.1, 20, 8), PAINT, 0, e[1] + 0.022, e[2] + 0.012);
    b.add(new THREE.BoxGeometry(0.3, 0.012, 0.012), STOP, 0, e[1] + 0.012, e[2] - 0.088);
  } else { const e = shape.upper(3, s.kind === 'saloon' ? 0.88 : 0.95); b.add(new THREE.BoxGeometry(0.26, 0.022, 0.02), STOP, 0, e[1], e[2] - 0.006); }
  if (s.kind !== 'bus') {
    const fin = new THREE.ConeGeometry(0.05, 0.06, 8).scale(0.32, 1, 1.5); b.add(fin, PAINT, 0, shape.roof(s.glass[2] + 0.35) + 0.024, s.glass[2] + 0.35);
    b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12, 1, true).rotateX(Math.PI / 2), RIM, s.W * 0.55, s.sill + 0.03, -shape.zf + 0.13);
    b.add(new THREE.CircleGeometry(0.029, 12).rotateY(Math.PI), DARK, s.W * 0.55, s.sill + 0.03, -shape.zf + 0.1);
  } else b.add(pebble(0.75, 0.14, 1.3, 16, 8), PAINT, 0, 3.05, -1.2); // air conditioning on the roof
  return b.build();
}

// ------------------------------------------------------------------------------------------------------------ picture

/** Pictures smaller on phones: they have little memory and small screens. */
const FINE = device.kind === 'full' ? 1 : 0.5;
const WIDE = 2048, BAND = 604, TILE = 640;

class Picture {
  readonly tall: number; readonly side: number; readonly face: number; readonly above: number; readonly left: number; readonly from: number;
  private a; private b;
  constructor(readonly shape: Shape) {
    const s = shape.s;
    this.side = Math.min(WIDE / (s.L + 0.1), 596 / (s.H + 0.04)); this.face = Math.min((TILE - 10) / (s.H + 0.04), 408 / (s.W + 0.02));
    this.from = Math.min(s.glass[0] - 0.35, shape.zf - 0.9); this.above = Math.min((TILE - 10) / (shape.zf - this.from + 0.05), 408 / (s.W + 0.02));
    // Only buses have doors on one side alone and need a picture of the other side.
    this.left = s.kind === 'bus' ? 1032 : 0; this.tall = this.left ? 1640 : 1024;
    const make = (k: number) => { const c = document.createElement('canvas'); c.width = WIDE * k * FINE; c.height = this.tall * k * FINE; const g = c.getContext('2d')!; g.scale(k * FINE, k * FINE); return g; };
    this.a = make(1); this.b = make(0.5);
    this.b.fillStyle = '#000'; this.b.fillRect(0, 0, WIDE, this.tall);
    for (const g of [this.a, this.b]) g.lineJoin = g.lineCap = 'round';
  }
  /** Draw in metres on one of the views: side (z, y), front and rear (|x|, y), above (|x|, z). */
  view(name: 'side' | 'left' | 'front' | 'rear' | 'above', draw: () => void) {
    const s = this.shape.s, z = this.shape.zf + 0.05;
    for (const g of [this.a, this.b]) {
      g.save(); g.beginPath();
      if (name === 'side' || name === 'left') { const o = name === 'left' ? this.left : 0; g.rect(0, o, WIDE, 600); g.clip(); g.transform(this.side, 0, 0, -this.side, z * this.side, o + (s.H + 0.02) * this.side); }
      else { const i = ['front', 'rear', 'above'].indexOf(name), k = i === 2 ? this.above : this.face; g.rect(i * TILE, BAND, TILE - 4, 420); g.clip(); g.transform(0, k, k, 0, i * TILE + (i === 2 ? -this.from * k : 0), BAND + 4); }
    }
    draw();
    for (const g of [this.a, this.b]) g.restore();
  }
  /** Closed shape with round corners. */
  poly(pts: P2[], r = 0.03): Path2D {
    const p = new Path2D(), n = pts.length, mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    p.moveTo(...mid(pts[n - 1], pts[0]));
    pts.forEach((q, i) => { const e = pts[(i + 1) % n], c = pts[(i + n - 1) % n]; p.arcTo(...q, ...mid(q, e), Math.min(r, Math.hypot(e[0] - q[0], e[1] - q[1]) * 0.45, Math.hypot(c[0] - q[0], c[1] - q[1]) * 0.45)); });
    p.closePath(); return p;
  }
  line(pts: P2[]): Path2D { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(...q) : p.moveTo(...q)); return p; }
  rect(x0: number, y0: number, x1: number, y1: number, r = 0.01) { return this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], r); }
  disc(x: number, y: number, r: number) { const p = new Path2D(); p.arc(x, y, r, 0, 7); return p; }
  /** `what`: the second picture says what is glass (red), white light (green) or red light (blue). */
  fill(p: Path2D, color: string, what = '#000') { this.a.fillStyle = color; this.a.fill(p); this.b.fillStyle = what; this.b.fill(p); }
  stroke(p: Path2D, w: number, color: string, what?: string) { this.a.lineWidth = this.b.lineWidth = w; this.a.strokeStyle = color; this.a.stroke(p); if (what) { this.b.strokeStyle = what; this.b.stroke(p); } }
  within(p: Path2D, draw: () => void) { for (const g of [this.a, this.b]) { g.save(); g.clip(p); } draw(); for (const g of [this.a, this.b]) g.restore(); }
  /** Gap between two panels, with the light edge that rolled sheet metal shows below it. */
  gap(p: Path2D) { this.stroke(p, 0.016, 'rgba(0,0,0,.16)'); this.stroke(p, 0.0065, 'rgba(4,4,5,.95)'); }
  pane(p: Path2D, seal = 0.02) { this.stroke(p, seal, GLOSS, '#000'); this.fill(p, '#000', '#f00'); }
  glows(p: Path2D, share: number, red = false) { const v = Math.round(share * 255); this.b.fillStyle = red ? `rgb(0,0,${v})` : `rgb(0,${v},0)`; this.b.fill(p); }
  plate(text: string[]) {
    const g = this.a, x = 3 * TILE + 2, w = WIDE - x - 2;
    const one = (y: number, h: number, lines: string[]) => {
      g.fillStyle = '#e9e9e4'; g.fillRect(x, y, w, h); g.strokeStyle = '#222'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle = '#17181a'; g.textAlign = 'center'; g.textBaseline = 'middle'; const f = Math.min(h / lines.length * 0.86, 30); g.font = `600 ${f}px sans-serif`;
      lines.forEach((t, i) => g.fillText(t, x + w / 2, y + h * (i + 0.54) / lines.length, w - 14));
    };
    one(BAND + 4, 66, text); one(BAND + 74, 36, [text.join(' ')]);
  }
  textures(): THREE.Texture[] {
    return [this.a, this.b].map((g, i) => {
      const t = once(new THREE.CanvasTexture(g.canvas)); t.flipY = false; t.anisotropy = 8; t.premultiplyAlpha = i === 0; t.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace; return t;
    });
  }
}

/** Shiny black, and the slightly lighter black that the shader takes for rough plastic. */
const GLOSS = 'rgb(9,9,10)', ROUGH = 'rgb(31,31,32)';

function paintCar(shape: Shape): Picture {
  const s = shape.s, d = new Picture(shape), k = s.kind, zf = shape.zf, sill = s.sill, H = s.H;
  const noseTop = shape.belt(zf), tailTop = shape.belt(-zf), belt = (z: number) => shape.belt(z);
  const [axF, axR] = s.axles, A = shape.arch;
  /** Point on the upper body in the side view, `in_` metres behind the windscreen (or before the rear window). */
  const up = (t: number, in_: number, rear = false): P2 => { const z = rear ? shape.rear(t) + in_ : shape.front(t) - in_, b = belt(z) - 0.02; return [z, b + (shape.roof(z) - 0.03 - b) * t]; };
  const lampF = s.lampY, deep = k === 'suv' ? 0.4 : k === 'van' ? 0.56 : 0.46, plate = ['VELO', 'OLTEN'];
  d.plate(plate);

  const lamp = (p: Path2D, inside: () => void) => { d.stroke(p, 0.012, 'rgba(0,0,0,.8)'); d.fill(p, '#2b2e32'); d.stroke(p, 0.004, '#7d8388'); inside(); };
  const redLamp = (p: Path2D, guide: Path2D[]) => { d.stroke(p, 0.012, 'rgba(0,0,0,.8)'); d.fill(p, '#5a0508', 'rgb(0,0,70)'); for (const g of guide) { d.stroke(g, 0.026, '#8d0c10', 'rgb(0,0,255)'); } };

  if (k === 'bus') {
    const windows = (left: boolean) => {
      d.fill(d.rect(-zf, 0, zf, sill + 0.1, 0.01), ROUGH);
      for (const a of [axF, axR]) d.stroke(d.disc(a, s.R, A + 0.02), 0.05, ROUGH);
      d.fill(d.poly([[-zf - 0.1, sill + 0.1], [-1.9, sill + 0.1], [-2.9, 1.2], [-zf - 0.1, 1.2]], 0.01), '#1d6a80'); d.fill(d.poly([[-1.75, sill + 0.1], [-1.55, sill + 0.1], [-2.55, 1.2], [-2.75, 1.2]], 0.01), '#7fb23c'); // livery of an invented company
      d.fill(d.rect(-zf + 0.3, 1.22, zf - 0.02, 2.62, 0.06), GLOSS);
      const doors = left ? [] : [[2.62, 3.86], [-1.2, 0.1]];
      const edges = left ? [-4.2, -2.9, -1.45, 0, 1.45, 2.6, 4.12] : [-4.2, -2.75, -1.32];
      for (let i = 0; i + 1 < edges.length; i++) d.pane(d.rect(edges[i] + 0.03, 1.3, edges[i + 1] - 0.03, 2.54, 0.07));
      if (!left) d.pane(d.rect(0.24, 1.3, 2.48, 2.54, 0.07));
      for (const [a, b] of doors) {
        d.fill(d.rect(a, sill + 0.06, b, 2.62, 0.03), GLOSS);
        const m = (a + b) / 2; for (const [u, v] of [[a, m], [m, b]]) d.pane(d.rect(u + 0.06, sill + 0.24, v - 0.05, 2.5, 0.05));
        d.gap(d.line([[m, sill + 0.1], [m, 2.6]]));
      }
      for (const z of [-3.9, -3.2, -0.2 + (left ? 0 : 1.2), 1.2]) d.gap(d.rect(z - 0.32, sill + 0.14, z + 0.32, 0.98, 0.02));
      d.stroke(d.line([[-zf, 1.1], [zf, 1.1]]), 0.02, 'rgba(20,20,22,.5)');
      for (const z of [-4.1, -1.35, 0.9, 3.9]) d.fill(d.rect(z - 0.05, 0.62, z + 0.05, 0.66, 0.01), '#b56a10');
      // Destination sign.
      d.fill(d.rect(1.1, 2.3, 2.3, 2.5, 0.01), '#050505'); d.fill(d.rect(1.2, 2.37, 2.2, 2.43, 0.005), '#5b3a08', 'rgb(0,60,0)');
    };
    d.view('side', () => windows(false)); d.view('left', () => windows(true));
    d.view('front', () => {
      d.fill(d.rect(-0.2, 0, 1.3, sill + 0.08, 0.02), ROUGH);
      d.fill(d.poly([[-0.2, 1.0], [1.12, 1.05], [1.13, 2.86], [-0.2, 2.9]], 0.12), GLOSS); d.pane(d.poly([[-0.2, 1.1], [1.02, 1.14], [1.04, 2.48], [-0.2, 2.5]], 0.1));
      d.fill(d.rect(-0.2, 2.56, 0.82, 2.8, 0.02), '#060606'); // destination in amber dots
      const g = '#ffab2e'; for (let i = 0; i < 46; i++) for (let j = 0; j < 7; j++) if (Math.sin(i * 2.3 + j * 5.1) + Math.sin(i * 0.9) > 0.15 && i % 6) d.fill(d.rect(i * 0.016 + 0.02, 2.61 + j * 0.02, i * 0.016 + 0.032, 2.622 + j * 0.02, 0.001), g, 'rgb(0,30,0)');
      d.stroke(d.line([[0.05, 1.15], [0.72, 1.24]]), 0.02, GLOSS, '#000');
      const l = d.poly([[0.72, 0.62], [1.2, 0.6], [1.2, 0.8], [0.8, 0.8]], 0.05); lamp(l, () => { for (const x of [0.86, 1.03]) { d.fill(d.disc(x, 0.705, 0.062), '#aab0b5'); d.fill(d.disc(x, 0.705, 0.045), '#e8ecef', 'rgb(0,255,0)'); } });
      d.gap(d.line([[-0.2, 0.52], [1.25, 0.52]])); d.fill(d.rect(-0.2, 0.84, 0.5, 0.94, 0.02), ROUGH);
    });
    d.view('rear', () => {
      d.fill(d.rect(-0.2, 0, 1.3, 1.2, 0.01), '#1d6a80'); d.fill(d.rect(-0.2, 0, 1.3, sill + 0.08, 0.02), ROUGH); d.pane(d.rect(-0.2, 1.5, 0.9, 2.45, 0.1), 0.05);
      d.gap(d.rect(-0.2, 0.55, 0.88, 1.35, 0.03)); for (let i = 0; i < 9; i++) d.stroke(d.line([[0.1, 0.72 + i * 0.05], [0.72, 0.72 + i * 0.05]]), 0.02, ROUGH);
      for (const [y, c] of [[0.72, 0], [0.92, 1], [1.12, 0]] as const) { const p = d.disc(1.04, y, 0.075); if (c) d.fill(p, '#a35a12'); else redLamp(p, [d.disc(1.04, y, 0.04)]); }
      d.fill(d.rect(-0.2, 2.6, 0.5, 2.8, 0.01), '#060606'); d.fill(d.rect(-0.2, 2.67, 0.16, 2.73, 0.005), '#5b3a08', 'rgb(0,60,0)');
    });
    return d;
  }

  d.view('side', () => {
    const [d0, d1, d2] = s.doors, low = sill + (k === 'suv' ? 0.14 : 0.075);
    if (k === 'suv') { d.fill(d.rect(-zf - 0.1, 0, zf + 0.1, low - 0.02, 0.01), ROUGH); for (const a of s.axles) d.fill(d.disc(a, s.R, A + 0.055), ROUGH); }
    else d.fill(d.rect(axR + A, 0, axF - A, sill + 0.035, 0.005), ROUGH);
    if (k === 'van') { d.fill(d.rect(axR + A + 0.1, 0.56, axF - A - 0.12, 0.68, 0.03), ROUGH); d.fill(d.rect(-zf - 0.1, 0, axR - A, 0.5, 0.01), ROUGH); }
    // Panes: drawn as one dark band, then split by the pillars.
    const cf = 0.31, cr = k === 'saloon' ? 0.36 : 0.3, tt = 0.86, tb = 0.09;
    if (k === 'van') {
      const a = up(tb, 0.34), c = up(0.7, 0.3), y = (t: number) => up(t, 0.4)[1];
      d.pane(d.poly([a, [d1 + 0.08, a[1]], [d1 + 0.08, y(0.7)], c], 0.05));
      d.gap(d.line([[d0, belt(d0)], [d0, sill + 0.1], [d1, sill + 0.1], [d1, y(0.78)], [up(0.78, 0.22)[0], y(0.78)]]));
      d.gap(d.line([[d1 - 0.05, sill + 0.1], [d1 - 0.05, 2.12], [d2, 2.12], [d2, sill + 0.1]])); // sliding door and its rail
      d.stroke(d.line([[d2 - 0.05, 1.22], [-zf + 0.3, 1.22]]), 0.03, ROUGH); d.fill(d.rect(d1 - 0.24, 1.0, d1 - 0.1, 1.06, 0.01), ROUGH);
      d.gap(d.line([[-zf + 0.07, 0.6], [-zf + 0.07, 2.2]]));
    } else {
      const back = (t: number) => up(t, cr - (k === 'estate' ? 0.02 : 0), true), mid = up(0.5, cf);
      const dlo: P2[] = [up(tb, cf + 0.03), mid, up(tt, cf - 0.02), up(tt + 0.01, 0.7), ...(k === 'saloon' ? [up(tt, 0.98)] : [up(tt, 0.95, true)]), back(k === 'saloon' ? 0.74 : 0.8), [back(0.12)[0] + (k === 'saloon' ? 0.02 : 0.05), belt(back(0.1)[0]) + 0.03]];
      const band = d.poly(dlo, 0.05); d.stroke(band, 0.045, GLOSS); d.pane(band, 0.022);
      const post = (z: number, w: number, lean = 0) => d.fill(d.poly([[z - w, 0.7], [z + w, 0.7], [z + w * 0.8 + lean, H], [z - w * 0.8 + lean, H]], 0), GLOSS);
      d.within(band, () => { post(d1 + 0.005, 0.055, 0.02); post(d2 + (k === 'saloon' ? -0.02 : 0.04), 0.05, k === 'saloon' ? 0.2 : 0.05); post(up(0.1, cf + 0.34)[0], 0.014, -0.02); });
      if (k === 'saloon' || k === 'estate') d.stroke(d.line([[dlo[0][0] + 0.02, belt(dlo[0][0]) + 0.008], [dlo[6][0], belt(dlo[6][0]) + 0.008]]), 0.012, '#aeb3b7');
      // Doors: the rear one is cut out around the wheel arch.
      const top = (z: number) => belt(z) + 0.01, arch: P2[] = range(0.1, 0.9, 8).map(t => { const g = Math.PI * (0.02 + 0.42 * t); return [axR + Math.cos(g) * (A + 0.075), s.R + Math.sin(g) * (A + 0.075)] as P2; }).filter(q => q[0] > d2);
      d.gap(d.line([[d0 + 0.02, top(d0)], [d0 + 0.03, mix(low, top(d0), 0.5)], [d0 - 0.03, low + 0.03], [d0 - 0.08, low], [d1, low], [d1, top(d1)]]));
      const end = arch[arch.length - 1]; d.gap(d.line([[d1, low], [arch[0][0] + 0.03, low], ...arch, [d2 - 0.02, end[1] + 0.12], [d2 + 0.02, top(d2)]]));
      for (const z of [d1, d2]) { const y = sill + (belt(z) - sill) * 0.8; const p = new Path2D(); p.ellipse(z + 0.17, y, 0.075, 0.034, 0, 0, 7); d.fill(p, 'rgba(0,0,0,.35)'); }
      d.gap(d.rect(axR - 0.13, belt(axR) - 0.19, axR + 0.03, belt(axR) - 0.05, 0.03));
    }
    // Bumpers end at the arches; the lamps reach around the corners.
    d.gap(d.line([[axF + A * 0.8, s.R + A * 0.62], [zf - 0.42, lampF - 0.08]])); d.gap(d.line([[axR - A * 0.8, s.R + A * 0.62], [-zf + 0.3, mix(sill, tailTop, deep) + 0.01], [-zf, mix(sill, tailTop, deep) + 0.01]]));
    d.gap(d.line([[zf - 0.5, belt(zf - 0.5) - 0.035], [d0 + 0.1, belt(d0) - 0.03]]));
    lamp(d.poly([[zf + 0.1, lampF - 0.08], [zf - 0.24, lampF - 0.08], [zf - 0.44, lampF + 0.01], [zf - 0.5, lampF + 0.055], [zf + 0.1, lampF + 0.055]], 0.03), () => { const p = d.rect(zf - 0.36, lampF + 0.028, zf + 0.1, lampF + 0.044, 0.004); d.fill(p, '#eef2f5', 'rgb(0,200,0)'); });
    const ly = tailTop - 0.12;
    if (k === 'van') redLamp(d.rect(-zf - 0.1, 0.95, -zf + 0.12, 1.55, 0.02), []);
    else redLamp(d.poly([[-zf - 0.1, ly - 0.08], [-zf + 0.2, ly - 0.08], [-zf + 0.3, ly - 0.03], [-zf + 0.38, ly + 0.055], [-zf - 0.1, ly + 0.07]], 0.03), [d.line([[-zf - 0.1, ly + 0.03], [-zf + 0.27, ly + 0.03]])]);
    d.fill(d.rect(axF - A - 0.17, lampF - 0.01, axF - A - 0.1, lampF + 0.01, 0.006), '#b56a10');
  });

  d.view('front', () => {
    const w = s.W, y = (f: number) => mix(sill, noseTop, f);
    d.fill(d.rect(-0.2, 0, w + 0.1, y(0.1), 0.01), ROUGH);
    // Lower intake with a mesh, side intakes, grille with bars.
    const mouth = d.poly([[-0.2, y(0.14)], [w * 0.55, y(0.14)], [w * 0.62, y(0.42)], [-0.2, y(0.42)]], 0.04); d.fill(mouth, 'rgb(5,5,6)');
    d.within(mouth, () => { for (let i = 1; i < 5; i++) d.stroke(d.line([[-0.2, y(0.14 + i * 0.056)], [w, y(0.14 + i * 0.056)]]), 0.007, ROUGH); });
    d.fill(d.poly([[w * 0.7, y(0.17)], [w * 0.9, y(0.24)], [w * 0.88, y(0.44)], [w * 0.74, y(0.4)]], 0.03), 'rgb(6,6,7)');
    d.fill(d.rect(w * 0.76, y(0.3), w * 0.86, y(0.35), 0.01), '#dfe3e6', 'rgb(0,120,0)');
    const g0 = k === 'suv' ? 0.52 : 0.62, g1 = k === 'suv' ? 0.88 : 0.86, gw = k === 'suv' ? 0.58 : k === 'hatch' ? 0.52 : 0.46;
    const grille = d.poly([[-0.2, y(g0)], [w * (gw - 0.08), y(g0)], [w * gw, y(g1)], [-0.2, y(g1)]], 0.035); d.fill(grille, 'rgb(5,5,6)');
    const bars = k === 'saloon' ? 0 : 5; d.within(grille, () => { for (let i = 1; i < bars; i++) d.stroke(d.line([[-0.2, y(mix(g0, g1, i / bars))], [w, y(mix(g0, g1, i / bars))]]), 0.009, '#33363a'); });
    if (!bars) for (let i = 0; i < 12; i++) d.stroke(d.line([[0.02 + i * 0.034, y(g0 + 0.03)], [0.02 + i * 0.034, y(g1 - 0.03)]]), 0.008, '#8b9095');
    d.stroke(grille, 0.011, k === 'van' || k === 'suv' ? ROUGH : '#a9aeb2');
    const x0 = w * (gw + 0.03), l = d.poly([[x0, lampF - 0.045], [w * 0.72, lampF - 0.08], [w + 0.1, lampF - 0.08], [w + 0.1, lampF + 0.055], [x0 + 0.03, lampF + 0.045]], 0.03);
    lamp(l, () => {
      const c: P2 = [w * 0.76, lampF - 0.02]; d.fill(d.disc(...c, 0.046), '#8d9499'); d.fill(d.disc(...c, 0.037), '#14171b'); d.fill(d.disc(...c, 0.026), '#dfe8f0', 'rgb(0,255,0)');
      d.fill(d.poly([[x0 + 0.04, lampF + 0.026], [w + 0.1, lampF + 0.028], [w + 0.1, lampF + 0.044], [x0 + 0.05, lampF + 0.04]], 0.004), '#eef2f5', 'rgb(0,200,0)');
    });
    d.gap(d.line([[-0.2, y(0.93)], [w * 0.5, y(0.92)], [w * 0.8, lampF + 0.07], [w + 0.1, lampF + 0.07]]));
    // Windscreen: narrower at the top, with a dark frame, a sun strip and the wipers at its foot.
    const screen = (t: number, in_: number): P2 => [mix(s.upper[0], s.upper[1], t) + 0.03 * t * (1 - t) * 4 - in_, up(t, 0.02)[1]];
    d.pane(d.poly([[-0.3, screen(0.03, 0)[1]], screen(0.04, 0.14), screen(0.45, 0.1), screen(0.85, 0.1), [-0.3, screen(0.9, 0)[1]]], 0.07), 0.035);
    const foot = screen(0.06, 0)[1]; d.stroke(d.line([[0, foot + 0.01], [0.55, foot + 0.035]]), 0.016, GLOSS, '#000'); d.stroke(d.line([[0, screen(0.06, 0)[1] - 0.02], [w, foot - 0.02]]), 0.05, ROUGH);
    d.fill(d.rect(-0.1, screen(0.74, 0)[1], 0.06, screen(0.92, 0)[1], 0.02), GLOSS); // mirror and camera
  });

  d.view('rear', () => {
    const w = s.W, y = (f: number) => mix(sill, tailTop, f), ly = tailTop - 0.12, py = s.plateY;
    const back = (t: number, in_: number): P2 => [mix(s.upper[0], s.upper[1], t) + 0.03 * t * (1 - t) * 4 - in_, up(t, 0.02, true)[1]];
    d.fill(d.rect(-0.2, 0, w + 0.1, y(k === 'suv' ? 0.24 : 0.13), 0.02), ROUGH);
    if (k === 'van') {
      d.fill(d.rect(-0.2, 0, w + 0.1, 0.5, 0.01), ROUGH);
      d.pane(d.poly([[0.07, 1.3], [0.72, 1.3], [0.68, 1.88], [0.07, 1.88]], 0.07), 0.04);
      d.gap(d.line([[0, 0.5], [0, 2.2], [0.8, 2.2], [0.88, 1.9], [0.88, 0.5]])); for (const h of [0.75, 1.75]) d.fill(d.rect(0.86, h, 0.93, h + 0.09, 0.01), ROUGH);
      redLamp(d.rect(w - 0.085, 0.95, w + 0.1, 1.55, 0.02), [d.line([[w - 0.03, 1.0], [w - 0.03, 1.16]]), d.line([[w - 0.03, 1.36], [w - 0.03, 1.5]])]); d.fill(d.rect(w - 0.08, 1.2, w + 0.1, 1.32, 0.01), '#a35a12');
      d.fill(d.rect(-0.2, py + 0.1, 0.22, py + 0.15, 0.02), ROUGH); return;
    }
    // Tailgate, bumper with reflectors and a dark apron.
    d.fill(d.poly([[-0.2, y(0.05)], [w * 0.62, y(0.05)], [w * 0.68, y(0.2)], [-0.2, y(0.2)]], 0.03), ROUGH);
    d.fill(d.rect(w * 0.7, y(0.25), w * 0.84, y(0.28), 0.008), '#7a0a0d');
    const gx = w * 0.72;
    d.fill(d.poly([[-0.25, py - 0.1], [0.2, py - 0.1], [0.24, py + 0.1], [-0.25, py + 0.1]], 0.03), 'rgba(0,0,0,.3)'); d.stroke(d.line([[-0.2, py + 0.105], [0.21, py + 0.105]]), 0.022, k === 'hatch' ? GLOSS : '#9ca1a5');
    if (k === 'saloon') { d.gap(d.line([[-0.2, y(deep)], [gx, y(deep)], [gx + 0.03, ly - 0.08]])); d.gap(d.line([[gx + 0.03, ly + 0.07], [gx + 0.05, tailTop + 0.02]])); }
    else { d.gap(d.line([[-0.2, y(deep)], [gx, y(deep)], [gx + 0.05, ly - 0.08]])); d.gap(d.line([[gx + 0.07, ly + 0.07], back(0.08, 0.03), back(0.8, 0.045)])); }
    d.gap(d.line([[gx, y(deep)], [w + 0.1, y(deep) + 0.01]]));
    const l = d.poly([[w * (k === 'estate' ? 0.42 : 0.55), ly - 0.03], [w * 0.7, ly - 0.075], [w + 0.1, ly - 0.08], [w + 0.1, ly + 0.07], [w * (k === 'estate' ? 0.4 : 0.52), ly + 0.06]], 0.03);
    redLamp(l, [d.line([[w * 0.6, ly + 0.03], [w + 0.1, ly + 0.03]]), ...(k === 'suv' ? [d.line([[w * 0.82, ly + 0.03], [w * 0.82, ly - 0.05]])] : k === 'hatch' ? [d.line([[w * 0.74, ly - 0.035], [w * 0.93, ly - 0.035]])] : [])]);
    d.fill(d.rect(w * 0.6, ly - 0.022, w * 0.7, ly + 0.006, 0.008), '#c9c4bd'); if (k === 'suv') d.stroke(d.line([[-0.2, ly + 0.03], [w * 0.52, ly + 0.03]]), 0.02, '#8d0c10', 'rgb(0,0,150)');
    const lowT = k === 'saloon' ? 0.06 : 0.1, highT = k === 'saloon' ? 0.86 : 0.8;
    d.pane(d.poly([[-0.3, back(lowT, 0)[1]], back(lowT, 0.13), back(0.45, 0.09), back(highT, 0.1), [-0.3, back(highT + 0.02, 0)[1]]], 0.07), 0.035);
    if (k !== 'saloon') { const b = back(lowT + 0.03, 0)[1]; d.fill(d.disc(0, b - 0.015, 0.025), GLOSS); }
  });

  d.view('above', () => {
    const w = s.W, z0 = s.glass[0];
    d.gap(d.line([[w * 0.5, zf], [w * 0.8, zf - 0.3], [w * 0.83, zf - 0.6], [w * 0.86, z0 - 0.05], [w * 0.86, z0 - 0.3]]));
    d.fill(d.poly([[-0.2, z0 + 0.065], [w * 0.55, z0 + 0.03], [w * 0.9, z0 - 0.17], [w * 0.9, z0 - 0.4], [-0.2, z0 - 0.4]], 0.03), ROUGH); // gap in front of the windscreen
    d.stroke(d.line([[w * 0.45, zf - 0.1], [w * 0.52, z0 + 0.1]]), 0.02, 'rgba(0,0,0,.05)');
  });
  return d;
}

// ------------------------------------------------------------------------------------------------------------- shader

/** 0 by day, 1 when lamps are on: dusk, night and fog. */
const dark = { value: 0 };

const CAR = /* glsl */`
${SKY}
uniform vec3 wallSun, wallSoft; uniform float night, rich, dark;
uniform sampler2D skin, what; uniform vec4 viewA, viewB, room, seats; uniform vec4 bounds, axles;
varying vec3 vAt, vLocal, vEye; varying vec2 vPlate; flat varying float vPart; flat varying vec4 vPaint, vState; flat varying float vOpen;
float ch(float n){ return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
#ifdef PARKED
  #define LIT 0.
  #define SEATS 16.
  #define DRIVER false
  #define SPOKES ${device.kind === 'full' ? '9.' : '0.'} // where src/parking.ts draws the form with plain wheels
#else
  #define LIT max(dark, vCave.x)
  #define SEATS 45.
  #define DRIVER true
  #define SPOKES 24.
#endif

/** What a car sees around it: road, a ragged row of houses and the sky above. In the open the row is low and far away. */
vec3 surroundings(vec3 d, float rough){
  float a = atan(d.x, d.z) * 3.2, i = floor(a), h = mix(.42 + .4 * ch(i), .05 + .06 * ch(i), vOpen), w = .015 + rough * .7;
  vec3 up = vec3(d.x, max(d.y, 0.) + .01, d.z), sky;
  sky = mix(skyLow, skyTop, pow(smoothstep(0., .75, up.y), .6)) + skySun * pow(max(dot(d, skyDir), 0.), 9.) * .16 * (1. - skyMist);
  if (rough < .25 && rich > .5 && d.y > .02) { // the clouds of skyColor, coarser: nobody sees more on a curved bonnet
    vec2 p = up.xz / (up.y + .12) * 1.3 + skyTime * .004; float f = skyNoise(p) * .52 + skyNoise(p * 2.6) * .4;
    sky = mix(sky, mix(skySun, vec3(1.), .5) * mix(.95, .07, skyNight), smoothstep(.5, .78, f) * smoothstep(.02, .25, up.y) * .7 * (1. - skyMist));
  }
  // The eye corrects for the blue of the sky, a camera does not: tone it down as in the sky's light probe.
  sky = mix(sky, vec3(dot(sky, vec3(.25, .6, .15))), .3);
  vec2 q = normalize(d.xz + 1e-4);
  vec3 wall = mix(vec3(.62, .58, .5), vec3(.42, .4, .37), ch(i + 9.)) * (wallSoft * .75 + wallSun * max(-dot(q, skyDir.xz), 0.) * .6);
  if (rough < .25) { vec2 e = vec2(a * 4., d.y * 16. + ch(i)), c = abs(fract(e) - .5); float hole = smoothstep(.24, .18, c.x) * smoothstep(.33, .27, c.y); wall = mix(wall, wall * .6 + vec3(1., .62, .28) * night * step(.6, ch(floor(e.x) + floor(e.y) * 7.)) * .4, hole * .35); }
  wall = mix(wall, vec3(.13, .16, .09) * (wallSoft + wallSun * .3), vOpen * .7);
  vec3 floor_ = vec3(.17, .165, .155) * (wallSoft + wallSun * max(skyDir.y, 0.) * .75) * mix(1., .35, smoothstep(-.25, -.9, d.y));
  vec3 c = mix(wall, sky, smoothstep(h - w, h + w, d.y));
  return mix(mix(floor_, skyLow, skyMist * .5), mix(c, skyLow, skyMist * .8), smoothstep(-w, w, d.y));
}

float ball(vec3 o, vec3 d, vec3 c, vec3 r){ vec3 p = (o - c) / r, q = d / r; float a = dot(q, q), b = dot(p, q), k = b * b - a * (dot(p, p) - 1.); return k < 0. ? 1e3 : (-b - sqrt(k)) / a; }

/** Lamplight inside a bus, as its panes show it from near and from far; hardly to be seen while the sky is bright. */
vec3 glow(float y){ return vec3(.5, .47, .4) * dark * mix(.12, 1., night) * mix(.08, .28, smoothstep(1.1, 2.6, y)); }

/** Seats and people behind the panes. room: half width, floor, roof, z of the rear wall; seats: z of the front seats, height of their cushion, belt line, z of the dashboard. */
vec3 cabin(vec3 o, vec3 d){
  vec3 soft = wallSoft * .5 + wallSun * .08, trim = vec3(.035, .036, .04), col; float seed = vState.w;
  vec3 inv = 1. / (d + sign(d) * 1e-4);
  float tx = ((d.x > 0. ? room.x : -room.x) - o.x) * inv.x, ty = ((d.y > 0. ? room.z : room.y) - o.y) * inv.y, tz = ((d.z > 0. ? bounds.x : room.w) - o.z) * inv.z;
  tx = max(tx, 0.); ty = max(ty, 0.); tz = max(tz, 0.);
  float t = min(tx, min(ty, tz)); vec3 p = o + d * t;
  bool bus = bounds.z > .5, solid = bounds.y > .5 && d.z < 0.;
  #define SEEN surroundings(transformDirection_(d), .3) * .6
  bool through = false;
  float post = bus ? smoothstep(.62, .68, abs(fract(p.z / 1.45) - .5) * 1.45) : max(smoothstep(.07, .05, abs(p.z - bounds.w)), 0.);
  if (t == ty) col = d.y > 0. ? vec3(.4) * soft : trim * soft * .5;
  else if (p.y > seats.z && !(t == tz && solid)) { col = trim * soft; through = t != tx || post < .5; }
  else col = (t == tz && solid ? vec3(.3) : trim * 1.6) * soft;
  if (bus) {
    // Lamps along the ceiling, and rows of seats with some passengers as flat shapes on planes along the bus.
    float lit = dark * .9; if (t == ty && d.y > 0.) col += vec3(.95, .97, 1.) * smoothstep(.09, .06, abs(abs(p.x) - .55)) * (.25 + lit * 1.6);
    col += vec3(.5, .52, .5) * lit * (t == tx && p.y < seats.z ? .16 : t == ty ? .12 : 0.);
    for (int k = 0; k < 4; k++) {
      float x = (float(k) - 1.5) * .56 * -sign(d.x), s = (x - o.x) * inv.x; if (s < 0. || s > t) continue;
      vec3 q = o + d * s; float n = floor((q.z + 4.) / .82), z = (fract((q.z + 4.) / .82) - .5) * .82, r = ch(n * 3.1 + x * 7. + seed);
      if (q.z > 2.4 || q.z < -4.2) continue;
      float seat = step(abs(z + .2 + (q.y - 1.3) * .15), .06) * step(q.y, 1.72), head = step(length((vec2(z + .04, q.y - 1.72)) * vec2(1., .85)), .1), body = step(length(vec2(z + .06, q.y - 1.3) * vec2(.85, .55)), .17);
      vec3 light_ = (soft * .6 + vec3(.36) * lit) * (.45 + .55 * sqrt(max(0., 1. - pow(min(abs(z + .05) / (q.y > 1.6 ? .1 : .2), 1.), 2.))));
      if ((r > .5 && head + body > 0.) || seat > 0.) through = false;
      if (r > .5 && head > 0.) { col = mix(vec3(.5, .33, .24), vec3(.12, .08, .06), step(z, -.05)) * light_; t = s; }
      else if (r > .5 && body > 0.) { col = (.05 + .3 * mix(vec3(ch(r)), vec3(ch(r + 3.), ch(r + 1.), ch(r + 2.)), .35)) * light_; t = s; }
      else if (seat > 0.) { col = vec3(.035, .05, .09) * light_; t = s; }
    }
    return through ? skyLow * .045 + glow(p.y) : col; // tinted twice: next to nothing of the other side
  }
  float back = seats.x, sit = seats.y, best = t; vec3 c, r, n = vec3(0., 1., 0.), tone = vec3(0.); float s;
  float dash = (seats.z + .03 - o.y) * inv.y; if (d.y < 0. && dash > 0. && dash < best && o.z + d.z * dash > seats.w) { best = dash; tone = trim * .9; }
  #define THING(C, R, T) c = C; r = R; s = ball(o, d, c, r); if (s > 0. && s < best) { best = s; n = normalize((o + d * s - c) / (r * r)); tone = T; }
  vec3 cloth = mix(vec3(.045, .045, .05), vec3(.2, .17, .13), step(.75, ch(seed + 2.)));
  for (int k = 0; k < 4; k++) {
    if (solid && k > 1) break;
    float x = (k & 1) == 0 ? .36 : -.36, z = k > 1 ? back - .84 : back; if (z < room.w + .1) continue;
    THING(vec3(x, sit + .33, z - .05), vec3(.25, .36, .09), cloth)
    THING(vec3(x, sit + .755, z - .12), vec3(.115, .08, .05), cloth)
    if (DRIVER && (k == 0 || (k == 1 && ch(seed + 5.) > .72))) {
      float f = float(k) * 3.; vec3 skin = mix(vec3(.62, .4, .29), vec3(.2, .11, .07), pow(ch(seed + 7. + f), 2.)), hair = mix(vec3(.05, .035, .025), vec3(.42, .36, .3), step(.6, ch(seed + 8. + f)));
      vec3 coat = .05 + .3 * mix(vec3(ch(seed + 9. + f)), vec3(ch(seed + 9.5 + f), ch(seed + 10. + f), ch(seed + 11. + f)), .4);
      THING(vec3(x, sit + .32, z + .1), vec3(.215, .33, .13), coat)
      THING(vec3(x, sit + .75, z + .05), vec3(.083, .115, .1), skin)
      THING(vec3(x, sit + .785, z + .025), vec3(.09, .105, .105), hair)
      if (k == 0) { THING(vec3(x + .2, sit + .3, z + .32), vec3(.05, .06, .2), coat) THING(vec3(x - .2, sit + .3, z + .32), vec3(.05, .06, .2), coat) }
    }
  }
  s = (seats.x + .5 - o.z) * inv.z; vec3 q = o + d * s; if (s > 0. && s < best && abs(length(q.xy - vec2(.36, sit + .33)) - .175) < .016) { best = s; tone = trim * .6; }
  if (best < t) { float sun = max(dot(transformDirection_(n), skyDir), 0.); col = tone * (soft * (.75 + .5 * n.y) + wallSun * sun * .12); }
  else if (through && best == t) col = SEEN;
  return col + vec3(.02, .05, .09) * dark * .3 * smoothstep(.3, .0, abs(o.y + d.y * best - seats.z)) * step(seats.w - .3, o.z + d.z * best);
}`;

/** `parked`: nobody inside, lamps off, blank plates, wheels that do not roll, and snow that lies as on everything that stands. */
function material(shape: Shape, picture: Picture, [skin, what]: THREE.Texture[], parked: boolean): THREE.MeshStandardMaterial {
  const s = shape.s, van = s.kind === 'van', bus = s.kind === 'bus', zf = shape.zf;
  const m = new THREE.MeshStandardMaterial(); if (parked) m.defines = { ...m.defines, PARKED: '', SNOW: '0.' };
  const tall = picture.tall, uniforms = {
    ...light, dark, skin: { value: skin }, what: { value: what },
    // Scale and origin of the four views in the picture; see Picture.view.
    viewA: { value: new THREE.Vector4(picture.side, zf + 0.05, s.H + 0.02, picture.left) }, viewB: { value: new THREE.Vector4(picture.face, picture.above, picture.from, tall) },
    axles: { value: new THREE.Vector4(s.axles[0], s.axles[1], s.R, s.W - 0.12) },
    room: { value: new THREE.Vector4(s.upper[0] - (bus ? 0.03 : 0.09), s.sill + 0.12, s.H - 0.05, van ? s.doors[1] - 0.2 : s.glass[2] - (s.kind === 'saloon' ? 0.55 : 0.12)) },
    seats: { value: new THREE.Vector4(van ? s.doors[1] + 0.12 : s.doors[1] - 0.02, s.kind === 'suv' ? 0.62 : van ? 0.86 : 0.47, shape.belt(0) + 0.01, s.glass[0] - (van ? 0.45 : 0.62)) },
    bounds: { value: new THREE.Vector4(s.glass[0] - 0.1, van ? 1 : 0, bus ? 1 : 0, van ? 9 : s.doors[1]) },
  };
  m.customProgramCacheKey = () => 'car';
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', /* glsl */`#include <common>
      attribute float part; attribute vec2 plate; attribute vec4 paint, state; varying vec2 vCave; uniform vec4 axles;
      #ifdef PARKED
        uniform vec4 snowfall; const vec2 cave = vec2(0.); const float open = .6;
      #else
        attribute vec2 cave; attribute float open;
      #endif
      varying vec3 vAt, vLocal, vEye; varying vec2 vPlate; flat varying float vPart; flat varying vec4 vPaint, vState; flat varying float vOpen;
      vec3 turned(vec3 v, float roll, float steer){ float s = sin(roll), c = cos(roll); v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); s = sin(steer); c = cos(steer); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */`#include <beginnormal_vertex>
      float axle = floor(part / 10.); vPart = part - axle * 10.; vAt = position; vLocal = normal; vPlate = plate; vPaint = paint; vState = state; vOpen = open; vCave = cave;
      vec3 hub = vec3(sign(position.x) * axles.w, axles.z, axle < 1.5 ? axles.x : axles.y);
      if (axle > .5) { objectNormal = turned(objectNormal, state.y, axle < 1.5 ? state.x : 0.); vAt = position - hub; }
      vEye = (cameraPosition - instanceMatrix[3].xyz) * mat3(instanceMatrix);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n if (axle > .5) transformed = hub + turned(position - hub, state.y, axle < 1.5 ? state.x : 0.);\n#ifdef PARKED\n if (part < 1.5) transformed.y += .06 * snowfall.x * smoothstep(.55, .95, normal.y);\n#endif');
    const lookup = 'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', ibl = THREE.ShaderChunk.envmap_physical_pars_fragment;
    if (!ibl.includes(lookup)) console.warn('three.js changed its reflections; see src/cars.ts');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n varying vec2 vCave; vec3 transformDirection_(vec3 d);\n${CAR}`)
      .replace('#include <envmap_physical_pars_fragment>', ibl.replace(lookup, lookup + '\n envMapColor.rgb *= mix(mix(.45, .85, vOpen), 1., smoothstep(0., .5, reflectVec.y)); // houses hide the lower sky'))
      .replace('void main() {', /* glsl */`varying mat3 vTurn; vec3 transformDirection_(vec3 d){ return vTurn * d; }
      /** Colour and light mask from the picture; the scale is given by hand, because it jumps where two views meet. */
      void picture(out vec4 a, out vec3 b){
        vec2 size = vec2(2048., viewB.w), at, dx, dy; vec3 n = abs(vLocal), ex = dFdx(vAt), ey = dFdy(vAt); float s = sign(vAt.x); a = vec4(0.); b = vec3(0.);
        if (vPart < .5 && n.y > .72) { if (vAt.z < viewB.z) return;
          at = vec2(1280. + (vAt.z - viewB.z) * viewB.y, 608. + abs(vAt.x) * viewB.y); dx = vec2(ex.z, ex.x * s) * viewB.y; dy = vec2(ey.z, ey.x * s) * viewB.y;
        } else if (n.x > n.z) {
          at = vec2((vAt.z + viewA.y) * viewA.x, (viewA.z - vAt.y) * viewA.x + (vAt.x > 0. ? viewA.w : 0.)); dx = vec2(ex.z, -ex.y) * viewA.x; dy = vec2(ey.z, -ey.y) * viewA.x;
        } else { at = vec2(vAt.y * viewB.x + (vLocal.z > 0. ? 0. : 640.), 608. + abs(vAt.x) * viewB.x); dx = vec2(ex.y, ex.x * s) * viewB.x; dy = vec2(ey.y, ey.x * s) * viewB.x; }
        a = textureGrad(skin, at / size, dx / size, dy / size); b = textureGrad(what, at / size, dx / size, dy / size).rgb;
      }
      void main() {
        float coat = 1., rough = .5, metal = 0., mirror = 0., glaze = 0.; vec3 shine = vec3(0.);`)
      .replace('#include <color_fragment>', /* glsl */`{
        vec3 c = vPaint.rgb; metal = vPaint.a * .45; rough = mix(.55, .38, vPaint.a); float far_ = length(vAt - vEye);
        if (vPart < 1.5) {
          vec4 a; vec3 b; picture(a, b); float l = dot(a.rgb, vec3(.33));
          c = c * (1. - a.a) + a.rgb; metal *= 1. - a.a;
          float plain = step(.95, a.a) * smoothstep(.009, .012, l) * (1. - smoothstep(.02, .026, l)); coat = 1. - plain; rough = mix(rough, .75, plain);
          #ifdef PARKED
          b.gb *= vec2(.5, .3) * (1. - night);
          #endif
          shine += (bounds.z > .5 ? a.rgb : vec3(1., .96, .88)) * b.g * (.55 * (1. - night) + 7. * LIT) + vec3(1., .035, .02) * b.b * b.b * (.05 + 1.1 * LIT + 1.7 * vState.z);
          if (b.r > .01) {
            vec3 in_ = far_ < SEATS && rich > .5 ? cabin(vAt, normalize(vAt - vEye)) : vec3(.05, .055, .06) * wallSoft + (bounds.z > .5 ? glow(vAt.y) : vec3(0.));
            float tint = bounds.z > .5 ? .8 : vAt.z < bounds.w - .05 && vPaint.a > .2 ? .38 : .72;
            c *= 1. - b.r; shine += in_ * tint * b.r; rough = mix(rough, 1., b.r); metal *= 1. - b.r; if (bounds.z > .5) glaze = b.r;
          }
          // Dirt and shade towards the ground.
          c *= mix(.72, 1., smoothstep(.12, .55, vAt.y));
        } else if (vPart < 2.5) { c = vec3(.022); rough = .7; coat = 0.; metal = 0.; }
        else if (vPart < 3.5) { // tyre: grooves along the tread, blocks at the shoulder, a faint ring on the wall
          c = vec3(.022, .022, .023); rough = .88; coat = 0.; metal = 0.;
          float r = length(vAt.yz), g = atan(vAt.y, vAt.z), near = 1. - smoothstep(6., 16., far_);
          if (abs(vLocal.x) < .75) c *= 1. - .75 * near * max(smoothstep(.006, .003, abs(abs(vAt.x) - .028)), max(smoothstep(.006, .003, abs(abs(vAt.x) - .066)), step(.066, abs(vAt.x)) * step(.75, fract(g * 11.))));
          else c *= 1. + .5 * near * step(abs(r / axles.z - .86), .012);
          c *= 1.25;
        } else if (vPart < 4.5) {
          float r = length(vAt.yz) / axles.z, g = atan(vAt.y, vAt.z); c = mix(vec3(.42, .43, .45), vec3(.09, .092, .1), step(.8, ch(vState.w))); rough = .32; metal = .75; coat = .3;
          if (bounds.y > .5 || bounds.z > .5) { c = vec3(.3); metal = .3; rough = .5; vec2 q = vec2(fract(g / 6.2832 * 10.) - .5, r - .47) * vec2(.295, 1.); c *= 1. - .92 * smoothstep(.042, .034, length(q)); q = vec2(fract(g / 6.2832 * 8.) - .5, r - .19) * vec2(.15, 1.); c *= 1. - .5 * smoothstep(.02, .015, length(q)); }
          else if (far_ > SPOKES) c *= mix(.16, 1., max(smoothstep(.16, .24, abs(fract(g / 6.2832 * 5.) - .5)), max(step(r, .2), step(.62, r)))); // spokes from afar
        } else if (vPart < 5.5) { c = vec3(.008); rough = 1.; coat = 0.; metal = 0.; }
        #ifdef PARKED
        else if (vPart < 6.5) { c = vec3(.62); rough = .5; coat = .3; metal = 0.; }
        #endif
        else if (vPart < 6.5) { c = texture2D(skin, (vec2(1922. + vPlate.x * 124., 608. + vPlate.y * 106.)) / vec2(2048., viewB.w)).rgb; rough = .4; coat = .3; metal = 0.; shine = c * dark * .22 * step(vLocal.z, 0.); }
        else if (vPart < 7.5) { c = vec3(.02); mirror = 1.; }
        else if (vPart > 8.5) { c = vec3(.12, .004, .004); metal = 0.; shine = vec3(1., .03, .02) * vState.z * 1.8; }
        #ifdef PARKED
        // Snow on bonnet, roof and boot, in a rim on the panes, and none on the sides.
        if (snowfall.x > 0. && vPart < 1.5) {
          vec2 q = vAt.xz + vState.w; float n = far_ > 60. ? .5 : snowNoise(q * 2.3) * .6 + snowNoise(q * 9.) * .4, lies = snowfall.x * smoothstep(.42, .62, vLocal.y + (n - .5) * .3);
          c = mix(c, SNOW_WHITE * (.94 + .1 * n), lies); rough = mix(rough, .95, lies); coat *= 1. - lies; metal *= 1. - lies; shine *= 1. - lies;
        }
        #endif
        diffuseColor.rgb = c;
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += shine;')
      // The clear coat (and glass) on top. three's own costs twice as much, because it lights everything a second time; here it
      // only mirrors the surroundings and the sun, which is the last light in the loop and still holds its shadow.
      .replace('#include <opaque_fragment>', /* glsl */`{
        float nv = saturate(dot(normal, geometryViewDir)), f = mirror > .5 ? .8 : coat * (.04 + .96 * pow(1. - nv, 5.)); f += glaze * mix(.11, .05, dark) * (1. - f); vec3 h = normalize(directLight.direction + geometryViewDir);
        float nh = saturate(dot(normal, h)), a = nh * nh * (4e-4 - 1.) + 1.;
        // The tall panes of a bus are dark glass that mirrors the street, each a little bent; one looks into it and not through it.
        vec3 back_ = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, normal), viewMatrix); if (glaze > 0.) back_ = normalize(back_ + vec3(.03, .018, .03) * sin(vAt.z * 2.3 + vAt.x * 1.9 + vState.w) * glaze);
        outgoingLight = mix(outgoingLight, shine, glaze); // no dull sheen of the sun on them
        if (f > .001) outgoingLight = outgoingLight * (1. - f) + f * (surroundings(back_, .03) + directLight.color * step(0., dot(normal, directLight.direction)) * min(4e-4 / (a * a) * .08, 60.));
      }
      ${CAVE}#include <opaque_fragment>`)
      // Little light from the sky reaches the lower side of a car.
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vPart < 2.5 ? mix(.35, 1., smoothstep(-.7, .15, vLocal.y)) : .6;');
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying mat3 vTurn;\nvoid main() { vTurn = mat3(instanceMatrix);');
  };
  return m;
}

// ------------------------------------------------------------------------------------------------------------ traffic

/** Paints as seen on Swiss roads: mostly white, grey and black. Colour, how metallic, share. */
export const PAINTS: [color: number, metallic: number, share: number][] = [
  [0xe9eae8, 0, 22], [0x8d9296, 1, 13], [0x54595e, 1, 14], [0x15171a, 1, 14], [0x0c0d0e, 0, 8], [0xb9bdbf, 1, 9], [0x1d3557, 1, 6], [0x3d5f86, 1, 4], [0x8f1a1d, 1, 4], [0xa81c1c, 0, 2], [0x4a5145, 1, 2], [0x9b8f7c, 1, 2],
];

/** One type of car. Moving and parked ones share its shapes and pictures on the graphics card. */
export interface Model { readonly spec: Spec; readonly shape: Shape; look(parked: boolean): THREE.MeshStandardMaterial; geometry(detail: number): THREE.BufferGeometry }
const made: Model[] = [];
/** There is one of it, so whoever asks in the middle goes on where the other has stopped. */
const work = function* (): Generator<void> {
  for (const spec of SPECS) {
    const shape = new Shape(spec), picture = paintCar(shape); yield;
    const textures = picture.textures(), full: THREE.BufferGeometry[] = []; yield;
    for (let detail = 0; detail < 3; detail++) { const g = geometry(shape, detail); g.computeBoundingSphere(); full.push(g); yield; } // the sphere now: the corners are given away after the upload (src/device.ts)
    made.push({ spec, shape, look: parked => material(shape, picture, textures, parked), geometry: detail => {
      const from = full[detail], g = new THREE.BufferGeometry(); g.boundingSphere = from.boundingSphere; for (const name of ['position', 'normal', 'part', 'plate']) g.setAttribute(name, from.getAttribute(name)); return g.setIndex(from.index);
    } });
  }
}();
/** Makes all types in slices, so that `models` has nothing left to do. */
export function* modelling(): Generator<void> { while (!work.next().done) yield; }
/** All types, the bus last; made once. `geometry` gives a new one that shares its buffers and has room for attributes of its own. After an error on the way there are too few of them, and that is said each time. */
export function models(): Model[] { atOnce(modelling()); if (made.length < SPECS.length) throw new Error(`only ${made.length} of ${SPECS.length} cars were made`); return made; }

/** Soft shade below cars: one flat piece for each, `size` holds half width and half length. */
export function shade(count: number, size: THREE.InstancedBufferAttribute): THREE.InstancedMesh {
  const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).setAttribute('size', size), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'attribute vec2 size; varying vec2 p, s; void main(){ s = size; p = position.xz * 2. * (size + .45); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p.x, .012, p.y, 1.); }',
    fragmentShader: /* glsl */`varying vec2 p, s; void main(){ vec2 q = abs(p) - s + vec2(.32, .4); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.); gl_FragColor = vec4(0., 0., 0., .74 * smoothstep(.62, -.25, d)); }` }), count);
  o.frustumCulled = false; o.renderOrder = 1; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return o;
}

interface Vehicle { type: number; slot: number; x: number; z: number; y: number; heading: number; pitch: number; speed: number; steer: number; roll: number; brake: number; open: number; openTo: number; paint: THREE.Color; metallic: number; seed: number }
interface Kind { shape: Shape; meshes: THREE.InstancedMesh[]; paint: THREE.InstancedBufferAttribute[]; state: THREE.InstancedBufferAttribute[]; open: THREE.InstancedBufferAttribute[]; cave: THREE.InstancedBufferAttribute[] }

/** Draws vehicles. The caller moves them; steering, brake lights and lamps follow from the movement. */
export class Traffic {
  readonly group = new THREE.Group();
  private kinds: Kind[]; private all: Vehicle[]; private below: THREE.InstancedMesh; private pool: THREE.InstancedMesh; private glowBrake: THREE.InstancedBufferAttribute;
  private eye = new THREE.Vector3(); private view = new THREE.Frustum(); private tick = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); private ball = new THREE.Sphere(new THREE.Vector3(), 5);

  /** `blocked` tells where houses stand, for what the paint mirrors. The first `buses` vehicles are buses. */
  constructor(count: number, readonly buses: number, private blocked: (x: number, z: number) => boolean) {
    const rnd = random(77), total = PAINTS.reduce((a, p) => a + p[2], 0), share = [0.33, 0.22, 0.24, 0.1, 0.11];
    this.all = Array.from({ length: count }, (_, i) => {
      let type = 5; if (i >= buses) { let r = rnd(); type = share.findIndex(s => (r -= s) < 0); if (type < 0) type = 0; }
      let r = rnd() * total; const p = PAINTS.find(q => (r -= q[2]) < 0) ?? PAINTS[0], white = type === 5 || (type === 4 && rnd() < 0.75);
      return { type, slot: 0, x: 1e4, z: 1e4, y: 0, heading: 0, pitch: 0, speed: 0, steer: 0, roll: rnd() * 6, brake: 0, open: 0.5, openTo: 0.5, paint: new THREE.Color(white ? 0xe9eae8 : p[0]), metallic: white ? 0 : p[1], seed: Math.floor(rnd() * 900) + 1 };
    });
    this.kinds = models().map((model, t) => {
      const { shape } = model, look = model.look(false), n = Math.max(1, this.all.filter(c => c.type === t).length), k: Kind = { shape, meshes: [], paint: [], state: [], open: [], cave: [] };
      for (let d = 0; d < 3; d++) {
        const g = model.geometry(d), mesh = new THREE.InstancedMesh(g, look, n), attribute = (name: string, size: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
        k.paint.push(attribute('paint', 4)); k.state.push(attribute('state', 4)); k.open.push(attribute('open', 1)); k.cave.push(attribute('cave', 2));
        mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        k.meshes.push(mesh); this.group.add(mesh);
      }
      return k;
    });

    // Shade below the car, light of the headlamps on the road, and a halo around the lamps; one draw call each for all vehicles.
    const flat = (w: number, l: number, z: number) => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(0, 0, z);
    const size = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2), lampF = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3), lampR = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.all.forEach((c, i) => {
      const s = SPECS[c.type], shape = this.kinds[c.type].shape; size.setXY(i, s.W, s.L / 2);
      lampF.setXYZ(i, s.W * (s.kind === 'bus' ? 0.78 : 0.76), s.lampY, s.L / 2 - 0.1); lampR.setXYZ(i, s.W * (s.kind === 'van' ? 0.95 : 0.8), s.kind === 'van' ? 1.3 : s.kind === 'bus' ? 0.95 : shape.belt(-shape.zf) - 0.09, -s.L / 2 + 0.12);
    });
    const depth = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, fog = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    const make = (g: THREE.BufferGeometry, material: THREE.ShaderMaterial, order: number) => { const o = new THREE.InstancedMesh(g, material, count); o.frustumCulled = false; o.renderOrder = order; o.instanceMatrix = this.below.instanceMatrix; this.group.add(o); return o; };
    this.below = shade(count, size); this.group.add(this.below);
    this.pool = make(flat(1, 1, 0).setAttribute('size', size), new THREE.ShaderMaterial({ ...depth, blending: THREE.AdditiveBlending, uniforms: { dark },
      vertexShader: 'attribute vec2 size; varying vec2 p; void main(){ p = vec2(position.x * 9., (position.z + .5) * 17.); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p.x, .03, size.y - .25 + p.y, 1.); }',
      // Two cones that run into each other, with the sharp upper edge of a dipped beam.
      fragmentShader: /* glsl */`varying vec2 p; uniform float dark; float cone(float x){ float w = .28 + p.y * .2; return exp(-x * x / (w * w)); }
        void main(){ float a = (cone(p.x - .6) + cone(p.x + .6)) * smoothstep(0., 1.6, p.y) * exp(-p.y * .17) * smoothstep(17., 11., p.y) * smoothstep(4.5, 3., abs(p.x)); gl_FragColor = vec4(vec3(1., .93, .78) * a * dark * .3, 1.); }` }), 2);
    const corners: number[] = [], lamp: number[] = [], index: number[] = [];
    for (let k = 0; k < 4; k++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corners.push(x, y, 0); lamp.push(k & 1 ? 1 : -1, k > 1 ? 1 : 0); } index.push(...[0, 1, 2, 0, 2, 3].map(i => i + k * 4)); }
    const quads = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)).setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 2)).setAttribute('lampF', lampF).setAttribute('lampR', lampR);
    quads.setIndex(index); this.glowBrake = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); this.glowBrake.setUsage(THREE.DynamicDrawUsage); quads.setAttribute('brake', this.glowBrake);
    make(quads, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...fog, dark, skyMist: light.skyMist },
      vertexShader: /* glsl */`attribute vec2 lamp; attribute vec3 lampF, lampR; attribute float brake; uniform float dark, fogDensity, skyMist; varying vec2 p; varying vec3 c;
        void main(){ p = position.xy; bool tail = lamp.y > .5; vec3 at = tail ? lampR : lampF; at.x *= lamp.x; mat4 mv = modelViewMatrix * instanceMatrix;
          vec4 q = mv * vec4(at, 1.); float d = length(q.xyz), facing = dot(normalize(-q.xyz), normalize((mv * vec4(0., 0., tail ? -1. : 1., 0.)).xyz));
          c = tail ? vec3(1., .06, .03) * (.35 * dark + .55 * brake) : vec3(1., .95, .82) * dark * .85;
          c *= smoothstep(.0, tail ? .5 : .75, facing) * exp(-fogDensity * fogDensity * d * d * .22);
          // Far lamps stay visible as points; in fog the halo grows.
          float size = (tail ? .16 : .3) * (1. + skyMist * 1.6) + d * .0035; q.xyz += normalize(-q.xyz) * .25; q.xy += position.xy * size; gl_Position = projectionMatrix * q; if (dark + brake < .01) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'varying vec2 p; varying vec3 c; void main(){ float r = length(p), a = pow(max(0., 1. - r), 2.6) + smoothstep(.22, .05, r) * .7; gl_FragColor = vec4(c * a, 1.); }' }), 3);
    // Where the camera is, for the choice of detail in the next frame.
    this.below.onBeforeRender = (_r, _s, camera) => { this.eye.setFromMatrixPosition(camera.matrixWorld); this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); };
  }

  /** Darkness and lamp light in tunnels; see Bores.cave. */
  cave: (x: number, y: number, z: number) => [number, number] = () => [0, 0];
  /** How much longer than an ordinary car a vehicle is, at each end. */
  extra(i: number) { return Math.max(0, SPECS[this.all[i].type].L / 2 - 2.36); }

  /** Half the width, and where the axles are, before and behind the middle. */
  size(i: number) { return SPECS[this.all[i].type]; }

  set(i: number, x: number, y: number, z: number, heading: number, pitch: number, speed: number, dt: number) {
    const c = this.all[i], s = SPECS[c.type];
    let turn = heading - c.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (dt > 0) {
      const base = s.axles[0] - s.axles[1], want = Math.abs(turn) > 0.5 ? 0 : clamp(Math.atan(base * turn / Math.max(0.05, speed * dt)), -0.55, 0.55), slowing = (c.speed - speed) / dt;
      if (speed > 0.4) c.steer += (want - c.steer) * Math.min(1, dt * 6);
      c.brake = clamp(c.brake + (slowing > 0.8 || speed < 0.4 ? 9 : -4) * dt, 0, 1);
      c.roll = (c.roll + speed * dt / s.R) % (Math.PI * 2);
    }
    c.x = x; c.y = y; c.z = z; c.heading = heading; c.pitch = pitch; c.speed = speed;
    c.open += (c.openTo - c.open) * Math.min(1, dt * 1.5);
    // Look for houses beside a few cars per frame.
    if ((this.tick + i) % 24 === 0) { let n = 0; const sx = Math.cos(heading), sz = -Math.sin(heading); for (const side of [-1, 1]) for (const r of [5, 8, 12, 17]) if (this.blocked(x + sx * side * r, z + sz * side * r)) { n++; break; } c.openTo = 1 - n / 2; }
  }

  done() {
    this.tick++; dark.value = THREE.MathUtils.smoothstep(light.night.value, 0.15, 0.45);
    for (const k of this.kinds) for (const mesh of k.meshes) mesh.count = 0;
    this.all.forEach((c, i) => {
      this.q.setFromEuler(this.e.set(c.pitch, c.heading, 0)); this.m.compose(this.v.set(c.x, c.y, c.z), this.q, this.one);
      this.below.setMatrixAt(i, this.m); this.glowBrake.setX(i, c.brake);
      const d = this.v.distanceTo(this.eye); this.ball.center.copy(this.v); this.ball.radius = 7;
      if (d > 900 || (d > 90 && !this.view.intersectsSphere(this.ball))) return; // nearer ones may still cast a shadow into the picture
      const k = this.kinds[c.type], l = d < 25 ? 0 : d < 90 ? 1 : 2, mesh = k.meshes[l], n = mesh.count++;
      mesh.setMatrixAt(n, this.m); k.paint[l].setXYZW(n, c.paint.r, c.paint.g, c.paint.b, c.metallic); k.state[l].setXYZW(n, c.steer, c.roll, c.brake, c.seed); k.open[l].setX(n, c.open); k.cave[l].setXY(n, ...this.cave(c.x, c.y, c.z));
    });
    for (const k of this.kinds) k.meshes.forEach((mesh, l) => { mesh.visible = mesh.count > 0; if (mesh.count) mesh.instanceMatrix.needsUpdate = k.paint[l].needsUpdate = k.state[l].needsUpdate = k.open[l].needsUpdate = k.cave[l].needsUpdate = true; });
    this.below.instanceMatrix.needsUpdate = this.glowBrake.needsUpdate = true; this.pool.visible = dark.value > 0.01;
  }
}
