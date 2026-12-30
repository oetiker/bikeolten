import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { atOnce } from './slices';

/** What a surface is made of; the numbers are read by the shader in matter.ts. */
export const KIND = { plain: 0, cloth: 1, skin: 2, chain: 3, hair: 4, wicker: 5, knit: 6, lamp: 7 };
export interface Look { color: number; rough?: number; metal?: number; kind?: number; amount?: number }
export type Vec = [number, number, number];
export type Field = (x: number, y: number, z: number) => number;

/** Adds what the material needs. `at` are the coordinates in metres in which the pattern of the material runs. */
export function dress(g: THREE.BufferGeometry, look: Look, at?: Float32Array): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, c = new THREE.Color(look.color), color = new Float32Array(n * 3), finish = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { c.toArray(color, i * 3); finish.set([look.rough ?? 0.5, look.metal ?? 0, look.kind ?? 0, look.amount ?? 1], i * 4); }
  if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('finish', new THREE.BufferAttribute(finish, 4));
  g.setAttribute('grainAt', new THREE.BufferAttribute(at ?? new Float32Array(g.getAttribute('position').array), 3));
  return g;
}

export const join = (...parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
/** How many corners are drawn. */
export const corners = (g: THREE.BufferGeometry) => g.index?.count ?? g.getAttribute('position').count;
/** A stretch of the corners of a geometry as one of its own; it shares all numbers and needs no further memory. */
export function stretch(g: THREE.BufferGeometry, from = 0, to = corners(g)): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(); out.setIndex(g.index); for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.morphAttributes = g.morphAttributes; out.morphTargetsRelative = g.morphTargetsRelative; if (!g.boundingSphere) g.computeBoundingSphere(); out.boundingSphere = g.boundingSphere;
  out.setDrawRange(from, to - from); return out;
}

/** The same part for the other side of the body or bike. */
export function mirror(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.clone(), i = out.index!.array;
  for (const name of ['position', 'normal']) { const a = out.getAttribute(name); for (let k = 0; k < a.count; k++) a.setX(k, -a.getX(k)); }
  for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; }
  return out;
}

export const place = (g: THREE.BufferGeometry, p: Vec, r: Vec = [0, 0, 0]) =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1)));

interface Sweep { sides?: number; steps?: number; closed?: boolean; flat?: number; up?: Vec; caps?: boolean }
/** A tube along points; with `steps` along a smooth curve through them. `flat` squeezes it across `up`. */
export function sweep(points: Vec[], radius: number | ((t: number) => number), look: Look, { sides = 10, steps = 0, closed = false, flat = 1, up, caps = true }: Sweep = {}) {
  let p = points.map(v => new THREE.Vector3(...v));
  if (steps) p = new THREE.CatmullRomCurve3(p, closed, 'centripetal').getPoints(steps);
  if (closed && p[0].distanceTo(p[p.length - 1]) > 1e-6) p.push(p[0].clone());
  const pos: number[] = [], nor: number[] = [], at: number[] = [], index: number[] = [], n = p.length, r = (t: number) => typeof radius === 'number' ? radius : radius(t);
  const t = new THREE.Vector3(), u = new THREE.Vector3(...(up ?? [0.13, 0.31, 0.94])), v = new THREE.Vector3(), d = new THREE.Vector3();
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = closed && !i ? p[n - 2] : p[Math.max(0, i - 1)], b = closed && i === n - 1 ? p[1] : p[Math.min(n - 1, i + 1)];
    t.subVectors(b, a).normalize();
    if (up) u.set(...up);
    u.addScaledVector(t, -u.dot(t)).normalize(); v.crossVectors(t, u);
    if (i) run += p[i].distanceTo(p[i - 1]);
    const q = r(i / (n - 1));
    for (let k = 0; k <= sides; k++) {
      const w = k / sides * Math.PI * 2, c = Math.cos(w), s = Math.sin(w);
      d.copy(u).multiplyScalar(c * flat).addScaledVector(v, s);
      pos.push(p[i].x + d.x * q, p[i].y + d.y * q, p[i].z + d.z * q);
      d.copy(u).multiplyScalar(c / flat).addScaledVector(v, s).normalize(); nor.push(d.x, d.y, d.z);
      at.push(run, k / sides * q * 6.28, 0);
      if (i && k) { const e = i * (sides + 1) + k, f = e - sides - 1; index.push(f - 1, f, e - 1, e - 1, f, e); }
    }
  }
  if (caps && !closed) for (const i of [0, n - 1]) {
    const c = pos.length / 3, e = i * (sides + 1), out = p[i].clone().sub(p[i ? n - 2 : 1]).normalize().toArray();
    pos.push(...p[i].toArray()); nor.push(...out); at.push(0, 0, 0);
    for (let k = 0; k <= sides; k++) { pos.push(...pos.slice((e + k) * 3, (e + k) * 3 + 3)); nor.push(...out); at.push(0, 0, 0); if (k) index.push(c, i ? c + k : c + k + 1, i ? c + k + 1 : c + k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(index);
  return dress(g, look, new Float32Array(at));
}

/** A turned part: pairs of radius and height, spun around the y axis. */
export const turned = (profile: [number, number][], look: Look, sides = 20) =>
  dress(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides), look);

// ---- Soft shapes: distance fields that melt into each other, then turned into a mesh once at the start. ----

export const ball = (x0: number, y0: number, z0: number, r: number): Field => (x, y, z) => Math.sqrt((x - x0) ** 2 + (y - y0) ** 2 + (z - z0) ** 2) - r;
export const bone = ([ax, ay, az]: Vec, ra: number, [bx, by, bz]: Vec, rb: number): Field => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / l));
    return Math.sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2) - ra - (rb - ra) * t;
  };
};
export const egg = ([x0, y0, z0]: Vec, [a, b, c]: Vec, tilt = 0): Field => {
  const s = Math.sin(tilt), k = Math.cos(tilt);
  return (x, y, z) => {
    const px = (x - x0) / a, qy = y - y0, qz = z - z0, py = (qy * k + qz * s) / b, pz = (qz * k - qy * s) / c;
    const k0 = Math.sqrt(px * px + py * py + pz * pz), k1 = Math.sqrt((px / a) ** 2 + (py / b) ** 2 + (pz / c) ** 2);
    return k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
  };
};
/** A box with round edges, tilted around the x axis. */
export const pad = ([x0, y0, z0]: Vec, [a, b, c]: Vec, r: number, tilt = 0): Field => {
  const s = Math.sin(tilt), k = Math.cos(tilt);
  return (x, y, z) => {
    const qy = y - y0, qz = z - z0, px = Math.abs(x - x0) - a + r, py = Math.abs(qy * k + qz * s) - b + r, pz = Math.abs(qz * k - qy * s) - c + r;
    return Math.sqrt(Math.max(px, 0) ** 2 + Math.max(py, 0) ** 2 + Math.max(pz, 0) ** 2) + Math.min(0, Math.max(px, py, pz)) - r;
  };
};
export const melt = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k / 4; };
export const carve = (a: number, b: number, k: number) => -melt(-a, b, k);
export const blend = (k: number, ...f: Field[]): Field => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = melt(d, f[i](x, y, z), k); return d; };
/** Both sides alike. */
export const both = (f: Field): Field => (x, y, z) => f(Math.abs(x), y, z);

const chance = Float32Array.from({ length: 4096 }, (_, i) => { const h = Math.sin(i * 127.1 + 3) * 43758.5453; return h - Math.floor(h); });
const lattice = (x: number, y: number, z: number) => chance[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 7 & 4095];
export function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const row = (b: number, c: number) => lattice(i, b, c) * (1 - u) + lattice(i + 1, b, c) * u;
  return (row(j, k) * (1 - v) + row(j + 1, k) * v) * (1 - w) + (row(j, k + 1) * (1 - v) + row(j + 1, k + 1) * v) * w - 0.5;
}

const SHADES = [[0.35, 0.6], [1, 0.4]];
export type Paint = (x: number, y: number, z: number, color: THREE.Color, finish: number[]) => void;
/** Turns the skin of a distance field into a mesh with cells of the given size (surface nets). `shade` is how far away hollows darken. */
export function cast(...how: Parameters<typeof casting>): THREE.BufferGeometry { return atOnce(casting(...how)); }
/** The same in slices, for pieces with so many cells that the page would stand still: a break after every 200 blocks, every 1000 corners, and between the steps. */
export function* casting(f: Field, lo: Vec, hi: Vec, cell: number, look: Look, paint?: Paint, shade = 0.02): Generator<void, THREE.BufferGeometry> {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const d = new Float32Array(nx * ny * nz), B = 4, safe = B * cell * 0.87 * 1.8, near: number[] = []; let blocks = 0;
  // Most of the box is empty or solid: ask once per block and look closer only near the skin.
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const mid = f(lo[0] + (i + B / 2) * cell, lo[1] + (j + B / 2) * cell, lo[2] + (k + B / 2) * cell), skip = Math.abs(mid) > safe;
    if (!skip) near.push(i, j, k);
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++)
      d[(c * ny + b) * nx + a] = skip ? mid : f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
    if (++blocks % 200 === 0) yield;
  }
  yield;
  const id = new Int32Array(d.length).fill(-1), pos: number[] = [], index: number[] = [], step = [1, nx, nx * ny];
  const cells = (from: number, visit: (i: number, j: number, k: number) => void) => {
    for (let q = 0; q < near.length; q += 3) for (let k = Math.max(from, near[q + 2]); k < Math.min(nz - 1, near[q + 2] + B); k++) for (let j = Math.max(from, near[q + 1]); j < Math.min(ny - 1, near[q + 1] + B); j++)
      for (let i = Math.max(from, near[q]); i < Math.min(nx - 1, near[q] + B); i++) visit(i, j, k);
  };
  cells(0, (i, j, k) => {
    const o = (k * ny + j) * nx + i; let inside = 0;
    for (let q = 0; q < 8; q++) if (d[o + (q & 1) + (q >> 1 & 1) * nx + (q >> 2) * step[2]] < 0) inside++;
    if (!inside || inside === 8) return;
    let n = 0; const s = [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) for (let q = 0; q < 4; q++) {
      const e = [0, 0, 0]; e[(axis + 1) % 3] = q & 1; e[(axis + 2) % 3] = q >> 1;
      const a = o + e[0] + e[1] * nx + e[2] * step[2], u = d[a], v = d[a + step[axis]];
      if (u < 0 === v < 0) continue;
      e[axis] = u / (u - v); s[0] += e[0]; s[1] += e[1]; s[2] += e[2]; n++;
    }
    id[o] = pos.length / 3; pos.push(lo[0] + (i + s[0] / n) * cell, lo[1] + (j + s[1] / n) * cell, lo[2] + (k + s[2] / n) * cell);
  });
  yield;
  cells(1, (i, j, k) => {
    const o = (k * ny + j) * nx + i;
    for (let axis = 0; axis < 3; axis++) {
      const u = d[o] < 0; if (u === d[o + step[axis]] < 0) continue;
      const p = step[(axis + 1) % 3], q = step[(axis + 2) % 3], a = id[o - p - q], b = id[o - q], c = id[o], e = id[o - p];
      if (Math.min(a, b, c, e) < 0) continue; // cannot happen while the field changes no faster than the margin allows
      if (u) index.push(a, b, c, a, c, e); else index.push(a, c, b, a, e, c);
    }
  });
  yield;
  const n = pos.length / 3, nor = new Float32Array(n * 3), dark = new Float32Array(n), h = cell * 0.5;
  for (let i = 0; i < n; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    // Slope of the field from four samples around the point; their mean is the distance that is still missing.
    const a = f(x + h, y - h, z - h), b = f(x - h, y - h, z + h), c = f(x - h, y + h, z - h), e = f(x + h, y + h, z + h);
    let gx = a - b - c + e, gy = -a - b + c + e, gz = -a + b - c + e;
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1, off = Math.max(-cell, Math.min(cell, (a + b + c + e) / 4)) * 0.7; gx /= l; gy /= l; gz /= l;
    x -= gx * off; y -= gy * off; z -= gz * off;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nor.set([gx, gy, gz], i * 3);
    let o = 0; for (const [r, w] of SHADES) { const s = shade * r; o += Math.max(0, 1 - f(x + gx * s, y + gy * s, z + gz * s) / s) * w; }
    dark[i] = 1 - 0.75 * Math.min(1, o);
    if (i % 1000 === 999) yield;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(index);
  dress(g, look);
  const color = g.getAttribute('color'), finish = g.getAttribute('finish'), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.fromBufferAttribute(color, i);
    if (paint) { const q = [finish.getX(i), finish.getY(i), finish.getZ(i), finish.getW(i)]; paint(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], c, q); finish.setXYZW(i, q[0], q[1], q[2], q[3]); }
    color.setXYZ(i, c.r * dark[i], c.g * dark[i], c.b * dark[i]);
    if (i % 1000 === 999) yield;
  }
  return g;
}
