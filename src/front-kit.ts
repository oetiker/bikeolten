/**
 * Tools for what stands out of the old town's fronts on the river: boxes, bars, iron railings, plants, parasols and tables, placed by metres along a wall,
 * height above sea and metres in front of the wall. Used by src/riverfront.ts, src/riversouth.ts and src/riverbend.ts.
 */
import * as THREE from 'three';
import { type V3, Frame } from './facade';
import { POT, TWIGS, mark, seasonal, seasonalDepth } from './greenery';
import { Strips, random } from './kit';
import { side } from './town-buildings';

export type P2 = [number, number];
/** Metres from the camera within which rails, chairs and other thin parts are drawn. */
const NEAR = 260;
/** Fronts from their left end as seen from the river; heights in them are heights above sea. */
export const front = (a: P2, b: P2) => side(a, b, 0);
export const c = (hex: number) => new THREE.Color(hex);
export const IRON = c(0x777a7c), DARK = c(0x2b2f31), WHITE = c(0xf0eeea), CLOTH = c(0xf3f0ea), GREEN = c(0x55702f), LEAD = c(0x3d4347), PANE = c(0x5d6a72);

export class FrontKit {
  readonly group = new THREE.Group();
  protected readonly main = new Strips(); protected readonly fine = new Strips(); protected readonly glass = new Strips();
  protected readonly rnd: () => number;
  constructor(name: string, seed: number) { this.group.name = name; this.rnd = random(seed); }

  /** Turns everything drawn so far into meshes; thin parts are measured from (x, z). */
  protected finish(x: number, z: number) {
    const solid = seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    const main = new THREE.Mesh(this.main.build(), solid); main.castShadow = main.receiveShadow = true; main.customDepthMaterial = seasonalDepth(); this.group.add(main);
    const fine = new THREE.Mesh(this.fine.build(), solid), lod = new THREE.LOD(); fine.receiveShadow = true;
    fine.position.set(-x, -400, -z); lod.position.set(x, 400, z); lod.addLevel(fine, 0); lod.addLevel(new THREE.Object3D(), NEAR); this.group.add(lod);
    if (!this.glass.empty) this.group.add(new THREE.Mesh(this.glass.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })));
  }

  protected box(f: Frame, s0: number, s1: number, v0: number, v1: number, d0: number, d1: number, color: THREE.Color, to = this.main) {
    const p = (s: number, v: number, d: number) => f.at(s, v, d), q = (a: V3, b: V3, e: V3, g: V3) => to.quad(a, b, e, g, color);
    q(p(s0, v0, d1), p(s1, v0, d1), p(s1, v1, d1), p(s0, v1, d1)); q(p(s0, v1, d1), p(s1, v1, d1), p(s1, v1, d0), p(s0, v1, d0)); q(p(s0, v0, d0), p(s1, v0, d0), p(s1, v0, d1), p(s0, v0, d1));
    q(p(s0, v0, d0), p(s0, v0, d1), p(s0, v1, d1), p(s0, v1, d0)); q(p(s1, v0, d1), p(s1, v0, d0), p(s1, v1, d0), p(s1, v1, d1));
  }
  /** Thin bar between two points (s, v, d) of a front. */
  protected bar(f: Frame, a: V3, b: V3, r: number, color: THREE.Color, to = this.fine) {
    const p = f.at(...a), q = f.at(...b);
    for (const [x, y, z] of Math.abs(a[1] - b[1]) > Math.hypot(a[0] - b[0], a[2] - b[2]) ? [[f.r[0], 0, f.r[1]], [f.n[0], 0, f.n[1]]] : [[0, 1, 0], [(q[2] - p[2]) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1), 0, -(q[0] - p[0]) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1)]])
      to.quad([p[0] - x * r, p[1] - y * r, p[2] - z * r], [q[0] - x * r, q[1] - y * r, q[2] - z * r], [q[0] + x * r, q[1] + y * r, q[2] + z * r], [p[0] + x * r, p[1] + y * r, p[2] + z * r], color);
  }
  /** Iron railing over the points [s, d] of a front, standing on height v. */
  protected rail(f: Frame, line: P2[], v: number, color = IRON, high = 1) {
    for (let i = 1; i < line.length; i++) {
      const [[a, d], [b, e]] = [line[i - 1], line[i]], l = Math.hypot(b - a, e - d), n = Math.max(1, Math.round(l / 0.14)), at = (k: number, h: number): V3 => [a + (b - a) * k / n, v + h, d + (e - d) * k / n];
      this.bar(f, at(0, high), at(n, high), 0.028, color, this.main); this.bar(f, at(0, 0.1), at(n, 0.1), 0.015, color);
      for (let k = 0; k <= n; k++) this.bar(f, at(k, 0), at(k, high), k % 11 && k < n ? 0.009 : 0.022, color);
    }
  }
  protected plant(f: Frame, s: number, v: number, d: number, r: number, color = GREEN, n = 14, kind = r > 0.4 ? TWIGS : POT) {
    for (let i = 0; i < n; i++) { const a = this.rnd() * 6.3, u = this.rnd() * 2 - 1, k = r * 0.35, x = s + Math.cos(a) * r * 0.7, y = v + u * r * 0.7, z = d + Math.sin(a) * r * 0.5; this.fine.quad(f.at(x - k, y - k, z), f.at(x + k, y - k * 0.4, z + k), f.at(x + k, y + k, z), f.at(x - k, y + k * 0.6, z - k), mark(color.clone().multiplyScalar(0.7 + this.rnd() * 0.7), kind)); }
  }
  /** Window in the slope: its lower corners and the middle of its upper edge. `lift`: how far the lower edge stands out. */
  protected skylight(a: V3, b: V3, m: V3, lift: number, panes: number) {
    const du = [m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2, m[2] - (a[2] + b[2]) / 2], at = (s: number, t: number, h: number): V3 => [a[0] + (b[0] - a[0]) * s + du[0] * t, a[2] + (b[2] - a[2]) * s + du[2] * t + 0.03 + (lift + (0.1 - lift) * t) * h, a[1] + (b[1] - a[1]) * s + du[1] * t];
    this.main.quad(at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1), LEAD); this.main.quad(at(0, 0, -1), at(1, 0, -1), at(1, 0, 1), at(0, 0, 1), LEAD);
    for (const s of [0, 1]) this.main.quad(at(s, 0, -1), at(s, 1, -1), at(s, 1, 1), at(s, 0, 1), LEAD);
    for (let i = 0; i < panes; i++) { const e = 0.12 / panes, s0 = i / panes + e, s1 = (i + 1) / panes - e, q = (s: number, t: number): V3 => { const p = at(s, t, 1); return [p[0], p[1] + 0.03, p[2]]; }; this.main.quad(q(s0, 0.12), q(s1, 0.12), q(s1, 0.9), q(s0, 0.9), i ? c(0xa9b6bf) : PANE); }
  }
  protected parasol(f: Frame, s: number, v: number, d: number, r: number, high = 2.35) {
    this.bar(f, [s, v, d], [s, v + high, d], 0.03, DARK, this.main); const n = 8, rim = (i: number): V3 => f.at(s + Math.cos(i / n * 2 * Math.PI) * r, v + high - 0.42, d + Math.sin(i / n * 2 * Math.PI) * r * 0.85), low = (p: V3): V3 => [p[0], p[1] - 0.1, p[2]], top = f.at(s, v + high + 0.05, d);
    for (let i = 0; i < n; i++) { this.main.quad(top, rim(i), rim(i + 1), top, CLOTH); this.main.quad(rim(i), low(rim(i)), low(rim(i + 1)), rim(i + 1), CLOTH); }
  }
  /** Table with two chairs across the front. */
  protected table(f: Frame, s: number, v: number, d: number, color = WHITE) {
    const t = this.fine; this.box(f, s - 0.35, s + 0.35, v + 0.7, v + 0.74, d - 0.35, d + 0.35, color, t); this.bar(f, [s, v, d], [s, v + 0.7, d], 0.03, DARK);
    for (const e of [-1, 1]) { const q = s + e * 0.65; this.box(f, q - 0.2, q + 0.2, v + 0.42, v + 0.46, d - 0.2, d + 0.2, color, t); this.box(f, q + e * 0.18 - 0.02, q + e * 0.18 + 0.02, v + 0.46, v + 0.85, d - 0.2, d + 0.2, color, t); for (const k of [-0.18, 0.18]) this.bar(f, [q, v, d + k], [q, v + 0.42, d + k], 0.015, IRON); }
  }
}
