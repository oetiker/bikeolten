import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One coloured piece of a small model. */
export function piece(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  out.deleteAttribute('uv');
  out.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(color), n = out.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

export function model(...parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts)!;
}

/** Corners of three small numbers with a fourth: graphics chips want every corner to start at a multiple of 4 bytes, Metal otherwise makes a second copy of the buffer. */
export function four<T extends Int8Array | Int16Array>(a: T): T {
  const n = a.length / 3, out = new (a.constructor as new (n: number) => T)(n * 4);
  for (let i = 0; i < n; i++) { out[i * 4] = a[i * 3]; out[i * 4 + 1] = a[i * 3 + 1]; out[i * 4 + 2] = a[i * 3 + 2]; }
  return out;
}

/** The same numbers in half the size, exact to a thousandth; three to a corner get a fourth. */
export function halves(a: Float32Array, size: 3 | 4): THREE.Float16BufferAttribute {
  const n = a.length / size, out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[i * 4 + k] = a[i * size + k];
  return new THREE.Float16BufferAttribute(out, 4); // takes the numbers themselves, not their bits, and packs them
}

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const tube = (r0: number, r1: number, h: number, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);

export function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Breaks in a `Layer.attach`: `yield* pace.rest()` hands over to the loader once about 2 ms are used up. */
export class Pace {
  private since = performance.now();
  *rest(limit = 1.5): Generator<void> { if (performance.now() - this.since > limit) { yield; this.since = performance.now(); } }
}

/** Collects quads and strips into one geometry, with corners measured from (ox, oz): far from ORIGIN a float is too coarse. */
export class Strips {
  private pos: number[] = [];
  private col: number[] = [];
  constructor(private ox = 0, private oz = 0) {}
  get empty() { return !this.pos.length; }
  quad(a: number[], b: number[], c: number[], d: number[], color: THREE.Color) {
    for (const v of [a, b, c, a, c, d]) { this.pos.push(v[0] - this.ox, v[1], v[2] - this.oz); this.col.push(color.r, color.g, color.b); }
  }
  /** Horizontal ribbon along a polyline, shifted sideways; `drop` adds sides that far down. `from`, `to`: first and last point of a part of it. */
  ribbon(p: number[], half: number, shift: number, lift: number, color: THREE.Color, drop = 0, from = 0, to = p.length / 3 - 1) {
    const n = p.length / 3, left: number[][] = [], right: number[][] = [];
    for (let i = from; i <= to; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
      const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l, y = p[i * 3 + 1] + lift;
      left.push([p[i * 3] + nx * (shift - half), y, p[i * 3 + 2] + nz * (shift - half)]);
      right.push([p[i * 3] + nx * (shift + half), y, p[i * 3 + 2] + nz * (shift + half)]);
    }
    const down = (v: number[]) => [v[0], v[1] - drop, v[2]];
    for (let i = 0; i < to - from; i++) {
      this.quad(right[i], right[i + 1], left[i + 1], left[i], color);
      if (drop) {
        this.quad(left[i], left[i + 1], down(left[i + 1]), down(left[i]), color);
        this.quad(right[i + 1], right[i], down(right[i]), down(right[i + 1]), color);
        this.quad(down(left[i]), down(left[i + 1]), down(right[i + 1]), down(right[i]), color);
      }
    }
  }
  box(cx: number, y0: number, y1: number, cz: number, dx: number, dz: number, along: number, across: number, color: THREE.Color) {
    const c = (s: number, t: number, y: number) => [cx + dx * s * along - dz * t * across, y, cz + dz * s * along + dx * t * across];
    const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [o[i], o[(i + 1) % 4]];
      this.quad(c(b[0], b[1], y0), c(a[0], a[1], y0), c(a[0], a[1], y1), c(b[0], b[1], y1), color);
    }
    this.quad(c(-1, 1, y1), c(1, 1, y1), c(1, -1, y1), c(-1, -1, y1), color);
  }
  /** Once only: the lists are given up, some of those who built with them live as long as the game. */
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    this.pos = []; this.col = [];
    return g;
  }
}

const depthOnly = new Map<THREE.Side, THREE.Material>();
/**
 * Draws the depth of a large mesh before everything else, so that the costly wall and ground shaders run only for what is
 * seen and not for the houses behind. Set back a little, because the two passes may round differently.
 */
export function occlude(mesh: THREE.Mesh) {
  const { side } = mesh.material as THREE.Material;
  let m = depthOnly.get(side);
  if (!m) depthOnly.set(side, m = new THREE.MeshBasicMaterial({ colorWrite: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }));
  const first = new THREE.Mesh(mesh.geometry, m);
  first.renderOrder = -1; first.frustumCulled = mesh.frustumCulled;
  mesh.add(first);
}
