/**
 * What stands out of the old town's walls on the river between the Alte Brücke and the round tower: the restaurant terrace on brackets, roof terraces, turret,
 * veranda, annex, small balconies, skylights, chimneys, the round tower with its painted arms, and the rock at the foot of the row.
 * Places and sizes were measured in one photo from the right bank (camera solved against the survey, within about 0.3 m); depths follow from the shift against the
 * walls. The windows of these houses are in tools/facades.json; without detailed fronts (device `safe`) they are drawn here as flat panes.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { device } from './device';
import { type V3, Frame } from './facade';
import { Strips, random } from './kit';
import type { Tile } from './tile';
import { side } from './town-buildings';
import type { World } from './world';

type P2 = [number, number];
/** Metres from the camera within which rails, chairs and other thin parts are drawn. */
const NEAR = 260, WATER = 388.65;
/** Fronts from their left end as seen from the river; heights in them are heights above sea. */
const front = (a: P2, b: P2) => side(a, b, 0);
const F = front([19.9, 52.8], [21.8, 46.1]), A = front([21.8, 46.1], [25.3, 37.7]), G = front([25.3, 37.7], [25.8, 30.8]), H = front([25.8, 30.8], [25.64, 18.23]);
const F2 = front([17.1, 51.9], [19.1, 45.2]), A2 = front([19.1, 45.2], [21.7, 36.6]), E = front([13.94, 62.06], [14.63, 58.85]), O = front([10.44, 74.53], [13.94, 62.06]), X = front([11.72, 75.79], [13.67, 69.99]), N = front([9.04, 83.62], [11.94, 75.3]);
/** Plan of the round tower, from the joint with the white house round to the north. */
const TOWER: P2[] = [[24.03, 21.5], [24.32, 21.24], [24.71, 20.81], [25.04, 20.34], [25.32, 19.83], [25.54, 19.29], [25.7, 18.74], [25.64, 18.23], [25.52, 17.73], [25.34, 17.25], [25.18, 16.95], [24.78, 16.29], [24.5, 15.96], [24.18, 15.68], [23.83, 15.44], [23.36, 15.21], [23.12, 15.03], [22.91, 14.8], [22.66, 14.26]];
/** Foot of the walls from the bridge to the beige house. */
const FOOT: P2[] = [[13.2, 71.2], [13.9, 68.4], [12.6, 67], [13.94, 62.06], [14.63, 58.85], [16.46, 51.91], [19.9, 52.7]];

const c = (hex: number) => new THREE.Color(hex);
const IRON = c(0x777a7c), DARK = c(0x2b2f31), WHITE = c(0xf0eeea), CLOTH = c(0xf3f0ea), STONE = c(0xcfc8bc), WOOD = c(0x5a4433), RED = c(0xb4563c), TILE = c(0x9a5a42), GREEN = c(0x55702f), PLASTER = c(0xeeece8);

/** Point `t` metres along a line of points, with the direction out of the wall on its left. */
function along(line: P2[], t: number): { x: number; z: number; nx: number; nz: number } {
  for (let i = 1; ; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az);
    if (t > l && i < line.length - 1) { t -= l; continue; }
    const dx = (bx - ax) / l, dz = (bz - az) / l; return { x: ax + dx * t, z: az + dz * t, nx: -dz, nz: dx };
  }
}
const length = (line: P2[]) => line.reduce((n, p, i) => i ? n + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0, 0);
/** Smooth direction out of a line of points. */
const smooth = (line: P2[], t: number, reach = 0.7) => {
  const a = along(line, Math.max(0, t - reach)), b = along(line, Math.min(length(line), t + reach)), p = along(line, t), l = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: p.x, z: p.z, nx: -(b.z - a.z) / l, nz: (b.x - a.x) / l };
};
const wave = (x: number, y: number) => Math.sin(x * 1.7 + 2 * Math.sin(y * 1.1)) * 0.5 + Math.sin(x * 3.9 - y * 2.7) * 0.3 + Math.sin(x * 7.3 + y * 9.1) * 0.2;

export class Riverfront {
  readonly group = new THREE.Group();
  private readonly main = new Strips(); private readonly fine = new Strips(); private readonly glass = new Strips();
  private readonly rnd = random(97);

  constructor(private world: World, tiles: Iterable<Tile>) {
    this.group.name = 'riverfront';
    this.terrace(); this.roofTerraces(); this.grey(); this.veranda(); this.left(); this.roofs(); this.tower();
    this.arms(); // the painted coat of arms, by itself
    this.foot();
    if (!device.fronts) this.panes(tiles);
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    const main = new THREE.Mesh(this.main.build(), solid); main.castShadow = main.receiveShadow = true; this.group.add(main);
    const fine = new THREE.Mesh(this.fine.build(), solid), lod = new THREE.LOD(); fine.receiveShadow = true;
    fine.position.set(-22, -400, -42); lod.position.set(22, 400, 42); lod.addLevel(fine, 0); lod.addLevel(new THREE.Object3D(), NEAR); this.group.add(lod);
    this.group.add(new THREE.Mesh(this.glass.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })));
  }

  // --- small tools ----------------------------------------------------------------------
  private box(f: Frame, s0: number, s1: number, v0: number, v1: number, d0: number, d1: number, color: THREE.Color, to = this.main) {
    const p = (s: number, v: number, d: number) => f.at(s, v, d), q = (a: V3, b: V3, e: V3, g: V3) => to.quad(a, b, e, g, color);
    q(p(s0, v0, d1), p(s1, v0, d1), p(s1, v1, d1), p(s0, v1, d1)); q(p(s0, v1, d1), p(s1, v1, d1), p(s1, v1, d0), p(s0, v1, d0)); q(p(s0, v0, d0), p(s1, v0, d0), p(s1, v0, d1), p(s0, v0, d1));
    q(p(s0, v0, d0), p(s0, v0, d1), p(s0, v1, d1), p(s0, v1, d0)); q(p(s1, v0, d1), p(s1, v0, d0), p(s1, v1, d0), p(s1, v1, d1));
  }
  /** Thin bar between two points (s, v, d) of a front. */
  private bar(f: Frame, a: V3, b: V3, r: number, color: THREE.Color, to = this.fine) {
    const p = f.at(...a), q = f.at(...b);
    for (const [x, y, z] of Math.abs(a[1] - b[1]) > Math.hypot(a[0] - b[0], a[2] - b[2]) ? [[f.r[0], 0, f.r[1]], [f.n[0], 0, f.n[1]]] : [[0, 1, 0], [(q[2] - p[2]) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1), 0, -(q[0] - p[0]) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1)]])
      to.quad([p[0] - x * r, p[1] - y * r, p[2] - z * r], [q[0] - x * r, q[1] - y * r, q[2] - z * r], [q[0] + x * r, q[1] + y * r, q[2] + z * r], [p[0] + x * r, p[1] + y * r, p[2] + z * r], color);
  }
  /** Iron railing over the points [s, d] of a front, standing on height v. */
  private rail(f: Frame, line: P2[], v: number, color = IRON, high = 1) {
    for (let i = 1; i < line.length; i++) {
      const [[a, d], [b, e]] = [line[i - 1], line[i]], l = Math.hypot(b - a, e - d), n = Math.max(1, Math.round(l / 0.14)), at = (k: number, h: number): V3 => [a + (b - a) * k / n, v + h, d + (e - d) * k / n];
      this.bar(f, at(0, high), at(n, high), 0.028, color, this.main); this.bar(f, at(0, 0.1), at(n, 0.1), 0.015, color);
      for (let k = 0; k <= n; k++) this.bar(f, at(k, 0), at(k, high), k % 11 && k < n ? 0.009 : 0.022, color);
    }
  }
  private plant(f: Frame, s: number, v: number, d: number, r: number, color = GREEN, n = 14) {
    for (let i = 0; i < n; i++) { const a = this.rnd() * 6.3, u = this.rnd() * 2 - 1, k = r * 0.35, x = s + Math.cos(a) * r * 0.7, y = v + u * r * 0.7, z = d + Math.sin(a) * r * 0.5; this.fine.quad(f.at(x - k, y - k, z), f.at(x + k, y - k * 0.4, z + k), f.at(x + k, y + k, z), f.at(x - k, y + k * 0.6, z - k), color.clone().multiplyScalar(0.7 + this.rnd() * 0.7)); }
  }
  private parasol(f: Frame, s: number, v: number, d: number, r: number, high = 2.35) {
    this.bar(f, [s, v, d], [s, v + high, d], 0.03, DARK, this.main); const n = 8, rim = (i: number): V3 => f.at(s + Math.cos(i / n * 2 * Math.PI) * r, v + high - 0.42, d + Math.sin(i / n * 2 * Math.PI) * r * 0.85), low = (p: V3): V3 => [p[0], p[1] - 0.1, p[2]], top = f.at(s, v + high + 0.05, d);
    for (let i = 0; i < n; i++) { this.main.quad(top, rim(i), rim(i + 1), top, CLOTH); this.main.quad(rim(i), low(rim(i)), low(rim(i + 1)), rim(i + 1), CLOTH); }
  }
  /** Table with two chairs across the front. */
  private table(f: Frame, s: number, v: number, d: number, color = WHITE) {
    const t = this.fine; this.box(f, s - 0.35, s + 0.35, v + 0.7, v + 0.74, d - 0.35, d + 0.35, color, t); this.bar(f, [s, v, d], [s, v + 0.7, d], 0.03, DARK);
    for (const e of [-1, 1]) { const q = s + e * 0.65; this.box(f, q - 0.2, q + 0.2, v + 0.42, v + 0.46, d - 0.2, d + 0.2, color, t); this.box(f, q + e * 0.18 - 0.02, q + e * 0.18 + 0.02, v + 0.46, v + 0.85, d - 0.2, d + 0.2, color, t); for (const k of [-0.18, 0.18]) this.bar(f, [q, v, d + k], [q, v + 0.42, d + k], 0.015, IRON); }
  }

  // --- the wide beige house ---------------------------------------------------------------
  /** The long restaurant terrace on brackets at mid height. */
  private terrace() {
    const { main, fine } = this, light = c(0xd9d7d2), bronze = c(0x77695a), y = 397.75, D = 2.2, W = 9.05, top = 400.1;
    this.box(A, 0, W, y - 0.2, y, 0, D, light); this.box(A, 0, W, y - 0.32, y - 0.2, D - 0.12, D, STONE);
    for (let s = 0.35; s < W; s += 1.68) { this.bar(A, [s, 395.7, 0.03], [s, y - 0.22, D - 0.2], 0.045, WOOD, main); this.bar(A, [s, y - 0.26, 0], [s, y - 0.26, D - 0.1], 0.05, WOOD, main); }
    this.rail(A, [[0, D - 0.05], [W - 0.05, D - 0.05]], y, c(0xb9bbbb), 1.05);
    // Frame of the wind screen: posts, the upper beam with its short joists, glazed at both ends.
    for (const s of [0.05, 2.25, 4.45, 6.7, W - 0.05]) this.bar(A, [s, y, D - 0.05], [s, top, D - 0.05], 0.035, IRON, main);
    this.bar(A, [0, top, D - 0.05], [W, top, D - 0.05], 0.05, IRON, main); this.bar(A, [0, top - 0.15, D - 0.05], [W, top - 0.15, D - 0.05], 0.02, IRON, main);
    for (let s = 0.3; s < W; s += 0.42) this.bar(A, [s, top + 0.05, D - 0.45], [s, top + 0.05, D + 0.1], 0.02, IRON);
    for (const s of [0.05, W - 0.05]) {
      for (let k = 0; k <= 3; k++) this.bar(A, [s, y, D * k / 3], [s, top + 0.1 * (3 - k), D * k / 3], 0.025, DARK, main);
      for (let k = 0; k <= 4; k++) this.bar(A, [s, y + (top - y) * k / 4, 0], [s, y + (top - y) * k / 4, D - 0.05], 0.02, DARK, main);
      this.glass.quad(A.at(s, y, 0), A.at(s, y, D), A.at(s, top, D), A.at(s, top, 0), c(0xc4d3d8));
    }
    this.glass.quad(A.at(W - 1.45, y, D), A.at(W, y, D), A.at(W, top, D), A.at(W - 1.45, top, D), c(0xc4d3d8)); this.glass.quad(A.at(0, y, D), A.at(1.4, y, D), A.at(1.4, top, D), A.at(0, top, D), c(0xc4d3d8));
    for (const [s, r] of [[1.75, 1.5], [3.95, 1.15], [6.6, 1.55]]) this.parasol(A, s, y, 1.25, r, 2.3);
    for (let i = 0; i < 9; i++) { const s = 0.6 + i * 0.9; this.box(A, s - 0.28, s + 0.28, y + 0.82, y + 1.02, D - 0.02, D + 0.16, c(0x8b8378), fine); this.plant(A, s, y + 1.12, D + 0.07, 0.2, i % 3 ? GREEN : c(0xa8883f), 8); }
    for (const s of [0.9, 2.8, 4.7, 6.6, 8.1]) this.table(A, s, y, 1.5);
    // Left part: narrower, a little lower, bronze railing, awning and a parasol.
    const w = 6.95, y2 = 397.6, d2 = 1.25;
    this.box(F, -0.05, w, y2 - 0.18, y2, 0, d2, light); this.box(F, -0.05, w, y2 - 0.3, y2 - 0.18, d2 - 0.12, d2, IRON);
    for (const s of [0.05, 1.6, 3.2, 4.8, 6.3]) this.bar(F, [s, 396.1, 0.03], [s, y2 - 0.2, d2 - 0.1], 0.04, WOOD, main);
    this.rail(F, [[-0.05, 0], [-0.05, d2 - 0.05], [w, d2 - 0.05]], y2, bronze, 1);
    main.quad(F.at(2.3, 400.35, 0.05), F.at(6.2, 400.35, 0.05), F.at(5.7, 398.95, 1.7), F.at(1.9, 398.95, 1.7), c(0xe2e0dc)); this.box(F, 2.3, 6.2, 400.3, 400.42, 0, 0.14, WHITE);
    for (const s of [0.85, 2]) this.parasol(F, s, y2, 0.72, 1.0, 2.55);
    for (const s of [1.5, 4.6]) this.table(F, s, y2, 0.7, c(0xb59a72));
    // Metal roof above the door at the water.
    main.quad(F.at(0.75, 391.95, 0), F.at(5.85, 391.95, 0), F.at(5.85, 391.6, 1.25), F.at(0.75, 391.6, 1.25), c(0x7b7a72)); this.box(F, 0.75, 5.85, 391.53, 391.62, 1.18, 1.26, DARK);
    this.box(F, 2.4, 4, 389.35, 389.6, 0, 0.9, STONE); // step
    // Old masonry: pale blocks at the foot of the right half.
    for (let r = 0; r < 4; r++) for (let s = r % 2 * -0.4; s < 9; ) { const e = s + 0.6 + this.rnd() * 0.6; this.box(A, Math.max(0, s) + 0.02, Math.min(9.05, e) - 0.02, 389.7 + r * 0.42, 390.09 + r * 0.42, 0, 0.05 + this.rnd() * 0.03, c(0xe6e0d6).multiplyScalar(0.88 + this.rnd() * 0.12)); s = e; }
  }

  /** Terrace along the whole width in front of the set-back top storey. */
  private roofTerraces() {
    const y = 404.05, line = c(0xb5a898), green = c(0x6d7f3a);
    for (const [f, w] of [[F, 6.95], [A, 9.1]] as const) { this.box(f, 0, w, 403.62, 403.8, 0, 0.18, line); this.box(f, 0, w, 403.8, y, 0, 0.32, line); this.rail(f, [[f === F ? -0.02 : 0, 0.15], [w, 0.15]], y, c(0x9a9c9c), 1); }
    this.rail(F, [[0, 0.15], [0, -2.4]], y, c(0x9a9c9c));
    const dy = 0.85; this.main.quad(A.at(9.05, y - 0.2, 0.2), A.at(9.05, y - 0.2, -3), A.at(9.05, y + dy + 0.35, -3), A.at(9.05, y + dy - 0.2, 0.2), c(0xc9ccd0)); // side wall towards the grey-brown house
    // Screen of brown laths between the two terraces, with climbing plants.
    for (let i = 0; i < 11; i++) { this.box(F, 6.4, 6.46, y + 0.1 + i * 0.17, y + 0.2 + i * 0.17, -2.5, 0, WOOD, i % 2 ? this.fine : this.main); this.box(F, 4.9, 6.4, y + 0.1 + i * 0.17, y + 0.2 + i * 0.17, -0.1, -0.05, WOOD); }
    this.plant(F, 5.8, y + 2, -0.2, 0.55, green, 26); for (const s of [0.4, 1, 1.5]) this.plant(F, s, y + 0.35, -0.1, 0.28, green);
    this.table(F, 2.6, y, -1); this.table(F, 4.1, y, -1.1, c(0x9fa3a5));
    // Awning, pulled out a little.
    this.main.quad(F2.at(0.4, 407.35, 0.05), F2.at(5.9, 407.35, 0.05), F2.at(5.9, 407.05, 1), F2.at(0.4, 407.05, 1), CLOTH); this.main.quad(F2.at(0.4, 407.05, 1), F2.at(5.9, 407.05, 1), F2.at(5.9, 406.85, 1), F2.at(0.4, 406.85, 1), CLOTH);
    void A2;
  }

  /** Terrace and turret of the grey-brown house. */
  private grey() {
    const y = 400.85, roof = 402.5, t0 = 5.35, t1 = 6.85, deep = -3.9;
    this.box(G, 0, 6.9, 400.55, y, 0, 0.28, STONE); this.rail(G, [[0.05, 0.12], [t0, 0.12]], y, IRON); this.box(G, 0.2, t0, roof, roof + 0.12, deep, 0, c(0x9b9d9c)); for (const s of [0.3, 2.7]) this.bar(G, [s, y, -0.05], [s, roof, -0.05], 0.03, IRON, this.main);
    for (const s of [0.8, 1.7, 2.6, 3.4]) { this.box(G, s - 0.25, s + 0.25, y + 0.75, y + 0.98, 0.12, 0.32, c(0x5d6163), this.fine); this.plant(G, s, y + 1.08, 0.22, 0.2, GREEN, 8); } this.plant(G, 4.4, y + 0.45, -0.3, 0.45);
    this.box(G, t0, t1, y - 0.1, 402.85, deep, 0.04, PLASTER); this.box(G, t0 + 0.45, t0 + 0.95, 401.75, 402.45, 0.04, 0.08, STONE); this.box(G, t0 + 0.51, t0 + 0.89, 401.8, 402.4, 0.08, 0.1, DARK);
    const e = 0.25, d1 = 0.3, d0 = -1.75, top = G.at((t0 + t1) / 2, 404.2, -0.7), k: V3[] = [G.at(t0 - e, 402.75, d1), G.at(t1 + e, 402.75, d1), G.at(t1 + e, 402.75, d0), G.at(t0 - e, 402.75, d0)];
    k.forEach((p, i) => this.main.quad(p, k[(i + 1) % 4], top, top, i % 2 ? TILE : RED)); this.main.quad(k[0], k[3], k[2], k[1], WOOD);
    this.anchors(G, [[0.75, 397.6], [3.35, 397.6], [6.6, 397.6], [1, 395], [4.1, 395], [6.6, 395], [0.95, 392.8], [3.75, 392.8], [6.6, 392.8]]);
    this.box(G, 0, 6.9, 388.7, 390.9, 0, 0.06, c(0xd6c9bb)); // paler plaster at the foot
  }
  /** Wrought-iron wall anchors. */
  private anchors(f: Frame, at: P2[]) { for (const [s, v] of at) for (const e of [-1, 1]) { this.bar(f, [s + e * 0.13, v + 0.3, 0.05], [s + e * 0.02, v, 0.05], 0.016, DARK); this.bar(f, [s + e * 0.02, v, 0.05], [s + e * 0.13, v - 0.3, 0.05], 0.016, DARK); } }

  /** Glazed veranda on the terrace of the white house. */
  private veranda() {
    const y = 399.62, end = 8.7, v1 = 402.35, d = -0.95, pane = c(0x4a5559), frame = c(0x34383a), roof = c(0xc9cbca);
    this.box(H, 0, end + 0.1, 399.12, y, 0, 0.45, WHITE); this.rail(H, [[0.05, 0.3], [end, 0.3], [end + 0.3, -1.2]], y, c(0x9a9c9c));
    const line: P2[] = [[1.55, -4], [1.55, d], [7.75, d], [8.25, d - 0.65]];
    for (let i = 1; i < line.length; i++) {
      const [[a, p], [b, q]] = [line[i - 1], line[i]], n = Math.max(1, Math.round(Math.hypot(b - a, q - p) / 1)), at = (k: number, v: number): V3 => [a + (b - a) * k / n, v, p + (q - p) * k / n];
      for (let k = 0; k < n; k++) this.main.quad(H.at(...at(k, y)), H.at(...at(k + 1, y)), H.at(...at(k + 1, v1)), H.at(...at(k, v1)), pane.clone().multiplyScalar(0.8 + 0.5 * this.rnd()));
      for (let k = 0; k <= n; k++) this.bar(H, at(k, y), at(k, v1), 0.045, frame, this.main); this.bar(H, at(0, v1), at(n, v1), 0.07, frame, this.main); this.bar(H, at(0, y + 0.08), at(n, y + 0.08), 0.05, frame, this.main);
    }
    this.main.quad(H.at(1.4, v1 + 0.08, d + 0.15), H.at(7.85, v1 + 0.08, d + 0.15), H.at(8.35, v1 + 0.3, d - 0.75), H.at(1.4, v1 + 0.45, -4.3), roof); this.box(H, 1.4, 7.85, v1, v1 + 0.09, d + 0.05, d + 0.16, roof);
    for (const [s, r] of [[0.75, 0.55], [2.9, 0.4], [3.9, 0.42]]) this.plant(H, s, y + (r > 0.5 ? 1.5 : 0.65), -0.35, r, GREEN, 30); for (let i = 0; i < 4; i++) this.plant(H, 8, y + 0.4 + i * 0.3, -0.35, 0.3 - i * 0.04, c(0x5f8a2c), 10);
    this.anchors(H, [[1.55, 396], [3.6, 396], [5.85, 396], [8.25, 396], [2.95, 393], [6, 393], [8.3, 393]]);
  }

  // --- the houses on the left ---------------------------------------------------------------
  /** Shutter leaf with slanting stripes. `way`: +1 rising to the right. */
  private striped(at: (s: number, v: number) => V3, s0: number, s1: number, v0: number, v1: number, color: THREE.Color, way: number, out: (p: V3, by: number) => V3) {
    this.main.quad(at(s0, v0), at(s1, v0), at(s1, v1), at(s0, v1), WHITE); const w = s1 - s0, rise = w * 0.75, n = Math.round((v1 - v0) / 0.24), h = (v1 - v0) / n, cut = (v: number) => Math.min(v1, Math.max(v0, v));
    for (let i = -3; i < n; i++) { const v = v0 + i * h, l = way > 0 ? v : v + rise, r = way > 0 ? v + rise : v, q = [at(s0, cut(l)), at(s1, cut(r)), at(s1, cut(r + h / 2)), at(s0, cut(l + h / 2))].map(p => out(p, 0.012)); this.main.quad(q[0], q[1], q[2], q[3], color); }
  }
  private left() {
    const blue = c(0x5f83ad), on = (f: Frame, d: number) => (s: number, v: number) => f.at(s, v, d), top = 404.9;
    for (const [s, down, w, h, which] of [[2.7, 1.7, 0, 1.2, 3], [6.4, 1.8, 0.95, 1.1, 3], [10.75, 1.8, 0.95, 1.15, 3], [6.55, 4.55, 0.95, 1.45, 2], [10.7, 4.55, 1, 1.4, 3]]) for (const e of [-1, 1]) {
      if (!(which & (e < 0 ? 1 : 2))) continue; const a = s + e * (w / 2 + (w ? 0.1 : 0)), b = a + e * 0.52, v = top - down;
      this.striped(on(O, 0.08), Math.min(a, b), Math.max(a, b), v - h / 2, v + h / 2, blue, -e, (p, by) => [p[0] + O.n[0] * by, p[1], p[2] + O.n[1] * by]);
    }
    // Small balcony at the joint of the ochre house and its narrow neighbour.
    const y = 396.65; this.box(E, -2.5, 2.7, y - 0.15, y, 0, 1.3, STONE); this.rail(E, [[-2.5, 0], [-2.5, 1.25], [2.7, 1.25], [2.7, 0]], y, IRON, 0.95); for (const s of [-2.3, 0.2, 2.5]) this.bar(E, [s, 395.3, 0.05], [s, y - 0.1, 1.15], 0.04, WOOD, this.main);
    this.table(E, -1.2, y, 0.65, c(0xa8a29a)); this.box(E, 0.1, 2.8, 399.15, 399.3, 0, 0.35, c(0x9ba1a6)); this.box(E, 0.5, 1.5, 393.6, 396.3, 0, 0.08, c(0x8b8f90)); this.rail(E, [[-0.8, 0.9], [2.4, 0.9]], 394, IRON, 0.95); this.box(E, -0.9, 2.5, 393.85, 394, 0, 0.95, STONE);
    // Annex: open loggia with a painted parapet; its windows are in tools/facades.json.
    this.box(X, 0.6, 5.1, 399.55, 400.2, 0.02, 0.06, DARK); this.box(X, 0.55, 5.15, 398.35, 399.55, 0, 0.12, c(0xe3e1dc));
    for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) { const s = 0.6 + i * 0.375, v = 398.42 + r * 0.29, up = i % 2 ? 0.12 : 0; this.fine.quad(X.at(s, v + up, 0.13), X.at(s + 0.375, v + 0.12 - up, 0.13), X.at(s + 0.375, v + 0.24 - up, 0.13), X.at(s, v + 0.12 + up, 0.13), c(0xa9b0b5)); }
    this.plant(X, 2.6, 399.6, 0.2, 0.5, GREEN, 26); this.box(X, 0.7, 5, 396.55, 396.65, 0, 0.3, WHITE);
    // Boat shed: tiled lean-to on posts, open towards the river.
    const eave = 391.95, D = 2.7; for (const d of [0, 0.12]) this.main.quad(X.at(-1.1, eave - d, D), X.at(5.4, eave - d, D), X.at(5.4, 393.3 - d, 0.1), X.at(-1.1, 393.3 - d, 0.1), d ? WOOD : TILE);
    this.box(X, 2.6, 4.2, 389.9, 392, 0.3, 2.2, c(0x9a6f58)); this.box(X, 4.3, 5.3, 389.9, 392.2, 0.1, 0.2, DARK); for (const s of [-0.9, 2.5, 5.2]) this.bar(X, [s, 389.6, D - 0.2], [s, eave, D - 0.2], 0.07, WHITE, this.main); this.bar(X, [-0.9, 390.6, D - 0.2], [2.5, 390.6, D - 0.2], 0.05, WOOD, this.main); this.box(X, -1.1, 5.4, 389.3, 389.9, 0, D, c(0x8f8371));
    // White house: railings of its terraces.
    this.rail(N, [[0.1, 0.05], [8.7, 0.05]], 398.95, IRON); this.box(N, 2.9, 6.8, 393.6, 393.75, 0, 0.9, STONE); this.rail(N, [[2.9, 0], [2.9, 0.85], [6.8, 0.85], [6.8, 0]], 393.75, IRON);
    // Canoe on its rack against the rock.
    const rock = front([14.6, 70], [15.3, 65.6]); for (const [v, w] of [[391.15, 2.1], [391.35, 2.3]]) this.main.quad(rock.at(2.2 - w, v + 0.1, 0.9), rock.at(2.2 + w, v + 0.1, 0.9), rock.at(2.2 + w * 1.05, v + 0.32, 1.25), rock.at(2.2 - w * 1.05, v + 0.32, 1.25), c(0xb9703c)); this.box(rock, 0.2, 4.2, 390.95, 391.05, 0.2, 1.2, IRON);
  }

  /** Skylights, chimneys and a dormer: places on the roofs, with the direction out of the roof. */
  private roofs() {
    for (const [f, s, v0, v1] of [[H, 8.95, 389.6, 405.3], [A, 9.12, 391.2, 403.7]] as const) this.bar(f, [s, v0, 0.12], [s, v1, 0.12], 0.05, c(0x6f6a66), this.main); // downpipes in the joints
    for (const [x, y, z, nx, ny, nz, w, h] of [[10.08, 406.53, 69.22, 0.6, 0.78, 0.19, 0.5, 0.8], [10.63, 406.4, 68.04, 0.6, 0.78, 0.19, 0.5, 0.8], [11.18, 406.3, 66.74, 0.6, 0.78, 0.19, 0.5, 0.8], [7.1, 409.46, 67.13, 0.62, 0.76, 0.19, 0.6, 0.9], [12.17, 407.59, 60.16, 0.59, 0.79, 0.16, 0.5, 0.7],
      [16.3, 408.62, 50.23, 0.5, 0.85, 0.15, 0.6, 0.7], [18.02, 408.78, 43.51, 0.5, 0.85, 0.15, 0.8, 1.3], [18.5, 409.01, 40.55, 0.5, 0.85, 0.15, 0.8, 1.3], [19.39, 408.87, 38.36, 0.5, 0.85, 0.15, 0.8, 1.3], [19.07, 406.98, 34.39, 0.62, 0.78, 0.09, 0.65, 1], [19.28, 407.03, 31.56, 0.68, 0.73, 0.04, 0.65, 1]]) {
      const l = Math.hypot(nx, nz), r = [nz / l, 0, -nx / l], u = [-nx * ny / l, l, -nz * ny / l], at = (s: number, t: number, d: number): V3 => [x + r[0] * s + u[0] * t + nx * d, y + u[1] * t + ny * d, z + r[2] * s + u[2] * t + nz * d];
      for (const [e, d, col] of [[0.08, 0.1, c(0x6b6258)], [0, 0.12, c(0x39444c)]] as const) this.main.quad(at(-w / 2 - e, -h / 2 - e, d), at(w / 2 + e, -h / 2 - e, d), at(w / 2 + e, h / 2 + e, d), at(-w / 2 - e, h / 2 + e, d), col);
    }
    for (const [x, z, y, top, w, col] of [[11.0, 65.66, 405.6, 408.6, 0.28, 0x8d7f73], [2.9, 75.3, 407.5, 411.4, 0.3, 0xa79b8e], [12.6, 49.9, 409.8, 412.2, 0.42, 0x8f8f8e], [16.6, 37, 410, 411.8, 0.35, 0x7d7873], [6.6, 57.6, 408.8, 411.4, 0.3, 0x857a70], [7.8, 53.2, 408.8, 411.6, 0.42, 0xc9c4bc]]) { this.main.box(x, y, top, z, 0.95, 0.29, w, w, c(col)); this.main.box(x, top, top + 0.1, z, 0.95, 0.29, w + 0.08, w + 0.08, c(0x6a645e)); }
    const f = front([14.95, 56.35], [15.4, 54.85]); this.box(f, 0, 1.5, 405.9, 407.3, -2, 0, c(0xd8d5d0)); this.box(f, 0.25, 1.25, 406.15, 407.15, 0, 0.03, DARK); this.box(f, 0.72, 0.78, 406.15, 407.15, 0.03, 0.05, WHITE); this.main.quad(f.at(-0.2, 407.3, 0.3), f.at(1.7, 407.3, 0.3), f.at(1.7, 407.75, -2), f.at(-0.2, 407.75, -2), c(0x5c4c42)); // dormer
  }

  // --- the round tower ----------------------------------------------------------------------
  /** Point on the plaster of the tower: metres along it, height, metres out of it. */
  private readonly on = (t: number, v: number, d = 0.1): V3 => { const p = smooth(TOWER, t); return [p.x + p.nx * d, v, p.z + p.nz * d]; };
  /** Surface with soft edges from a grid of points. */
  private grid(n: number, m: number, at: (i: number, j: number) => V3, paint: (i: number, j: number) => THREE.Color, flatShading = false) {
    const s = new Strips(); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) s.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), WHITE);
    const g = s.build(); g.deleteAttribute('normal'); g.deleteAttribute('color'); const k = mergeVertices(g, 0.001), p = k.getAttribute('position'), col = new Float32Array(p.count * 3), where = new Map<string, THREE.Color>(), name = (x: number, y: number, z: number) => `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) where.set(name(...at(i, j)), paint(i, j));
    for (let i = 0; i < p.count; i++) (where.get(name(p.getX(i), p.getY(i), p.getZ(i))) ?? WHITE).toArray(col, i * 3);
    k.setAttribute('color', new THREE.BufferAttribute(col, 3)); k.computeVertexNormals();
    const mesh = new THREE.Mesh(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh);
  }
  private tower() {
    const L = length(TOWER), n = 44, m = 40, foot = 394.6, high = 405.55;
    // Rough white plaster over the narrow pieces of the surveyed wall.
    this.grid(n, m, (i, j) => { const t = L * i / n, v = foot + (high - foot) * j / m; return this.on(t, v, 0.05 + 0.02 * wave(t * 2.3, v * 2.1) + 0.015 * Math.sin(t * 9 + v * 13) + Math.max(0, 397 - v) * 0.05); }, (i, j) => PLASTER.clone().multiplyScalar(0.96 + 0.05 * wave(i * 0.5, j * 0.4)));
    const frame = c(0xa8505c), red = c(0xb8432f), at = (d: number) => (s: number, v: number) => this.on(s, v, d);
    const slab = (s0: number, s1: number, v0: number, v1: number, d: number, col: THREE.Color) => { const k = Math.max(1, Math.round((s1 - s0) / 0.4)); for (let i = 0; i < k; i++) { const a = s0 + (s1 - s0) * i / k, b = s0 + (s1 - s0) * (i + 1) / k; this.main.quad(this.on(a, v0, d), this.on(b, v0, d), this.on(b, v1, d), this.on(a, v1, d), col); } };
    for (const [s0, s1, v0, v1, leaf] of [[1.45, 2.71, 403.12, 404.31, 0.68], [7.04, 8.2, 400.49, 401.97, 0.52]]) {
      slab(s0 - 0.14, s1 + 0.14, v0 - 0.12, v1 + 0.14, 0.13, frame); slab(s0, s1, v0, v1, 0.145, WHITE); slab(s0 + 0.05, (s0 + s1) / 2 - 0.04, v0 + 0.05, v1 - 0.05, 0.155, c(0x46525c)); slab((s0 + s1) / 2 + 0.04, s1 - 0.05, v0 + 0.05, v1 - 0.05, 0.155, c(0x46525c));
      slab(s0, s1, (v0 + v1) / 2 - 0.02, (v0 + v1) / 2 + 0.02, 0.16, WHITE); slab(s0 - 0.2, s1 + 0.2, v0 - 0.2, v0 - 0.12, 0.2, frame);
      for (const e of [-1, 1]) { const a = e < 0 ? s0 - 0.14 - leaf : s1 + 0.14; this.striped(at(0.2), a, a + leaf, v0 - 0.05, v1 + 0.08, red, -e, (p, by) => { const q = smooth(TOWER, a + leaf / 2); return [p[0] + q.nx * by, p[1], p[2] + q.nz * by]; }); }
    }
    slab(1.3, 2.05, 400.8, 401.66, 0.12, c(0xd8d2c8)); slab(1.4, 1.95, 400.9, 401.57, 0.135, c(0x46525c)); slab(1.65, 1.7, 400.9, 401.57, 0.145, WHITE); slab(1.4, 1.95, 401.22, 401.26, 0.145, WHITE);
    slab(5.6, 6.2, 398.4, 399.8, 0.1, c(0xdedcd8)); // walled-up opening
  }

  /** The painted arms on the tower, a simplified drawing: two orange animals hold a blue shield with stars, a star between two horns above. */
  private arms() {
    const orange = c(0xc8682e), blue = c(0x3f74ad), white = c(0xe9e6df), S = 4.8, V = 402.95;
    const draw = (p: P2[], col: THREE.Color, d: number) => { for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(...q)), [])) { const [a, b, e] = [i, j, k].map(q => this.on(S + p[q][0], V + p[q][1], d)); this.main.quad(a, b, e, e, col); } };
    const star = (s: number, v: number, r: number, d: number) => draw(Array.from({ length: 12 }, (_, i): P2 => { const a = i / 6 * Math.PI, q = i % 2 ? r * 0.45 : r; return [s + Math.sin(a) * q, v + Math.cos(a) * q]; }), orange, d);
    const shield = (k: number): P2[] => [[-0.46 * k, 0.5 * k], [0.46 * k, 0.5 * k], [0.46 * k, -0.1 * k], [0.32 * k, -0.48 * k], [0, -0.72 * k], [-0.32 * k, -0.48 * k], [-0.46 * k, -0.1 * k]];
    draw(shield(1.12), white, 0.115); draw(shield(1), blue, 0.13); for (const [s, v] of [[-0.21, 0.24], [0.21, 0.24], [0, -0.28]]) star(s, v, 0.17, 0.145);
    // Upright animal with raised paw, turned towards the shield; the other one is its mirror image.
    const beast: P2[] = [[0.5, 0.5], [0.42, 0.72], [0.52, 0.86], [0.66, 0.84], [0.72, 0.98], [0.84, 0.84], [0.98, 0.7], [1.02, 0.4], [0.96, 0.12], [1.1, 0], [1.16, 0.24], [1.24, 0.22], [1.2, -0.1], [1.0, -0.22], [0.98, -0.5], [1.06, -0.78], [0.78, -0.78], [0.8, -0.5], [0.66, -0.3], [0.52, -0.5], [0.44, -0.4], [0.6, -0.08], [0.68, 0.16], [0.5, 0.2], [0.48, 0.32], [0.7, 0.36], [0.72, 0.52]];
    draw(beast, orange, 0.125); draw(beast.map(([s, v]): P2 => [-s, v]).reverse(), orange, 0.125);
    draw([[-0.2, 0.62], [0.2, 0.62], [0.16, 0.92], [-0.16, 0.92]], c(0xb9bcc0), 0.125);
    for (const e of [-1, 1]) { const horn: P2[] = [[0.08, 0.9], [0.3, 1.02], [0.34, 1.28], [0.22, 1.46], [0.24, 1.26], [0.2, 1.1], [0.05, 1.02]]; draw(e > 0 ? horn : horn.map(([s, v]): P2 => [-s, v]).reverse(), blue, 0.12); } star(0, 1.24, 0.17, 0.13);
  }

  // --- the foot of the row --------------------------------------------------------------------
  /** Natural rock along a line, `top` metres above sea, standing out by `out`. */
  private rock(line: P2[], top: (t: number) => number, out: (t: number, k: number) => number, n: number, m = 14) {
    const L = length(line), low = WATER - 1.2;
    this.grid(n, m, (i, j) => { const t = L * i / n, k = j / m, p = smooth(line, t, 0.9), v = low + (top(t) - low) * k, d = j === m ? -0.35 : out(t, k) + 0.3 * wave(t * 0.45, v * 1.5) + 0.09 * wave(t * 1.1 + 3, v * 3.3) + 0.05 * wave(i * 5.7, j * 8.9); return [p.x + p.nx * d, v + (j === m ? 0 : 0.12 * wave(t * 2.9, v)), p.z + p.nz * d]; },
      (i, j) => { const w = wave(i * 0.21, j * 1.9), v = low + (top(L * i / n) - low) * j / m; return c(v < WATER + 0.35 ? 0x6a6256 : w < -0.35 ? 0x9c8f7e : 0xd2c7b6).multiplyScalar(0.92 + 0.14 * w); }, true);
  }
  private foot() {
    const t0: P2[] = [[25.9, 23.4], [25.95, 21.8], ...TOWER.slice(3), [22, 13.4], [20.8, 12.6]];
    // Below the tower the rock bulges and hangs over to the north, with a deep joint below.
    this.rock(t0, t => 395 - Math.max(0, t - 9) * 0.35, (t, k) => 0.65 + (k > 0.55 ? 0.9 : k > 0.42 ? 0.1 : 0.5) * Math.min(1, t / 3) + (k > 0.55 && t > 6 ? 0.7 : 0), 90, 26);
    this.rock(FOOT, t => 394.3 + 0.6 * wave(t * 0.6, 1) - Math.max(0, 5 - t) * 0.55, (t, k) => 0.9 + 0.8 * (1 - k) + (k > 0.6 ? 0.35 : 0) - (t > 17 ? (t - 17) * 0.05 : 0), 120, 22);
    // Ledge at the water along the walls of the other houses.
    this.rock([[19.9, 52.8], [21.8, 46.1], [25.3, 37.7], [25.8, 30.8], [25.75, 21.8]], t => WATER + 0.95 + 0.25 * wave(t * 1.1, 2), (_, k) => 1.7 - 0.8 * k, 110, 5);
    // Narrow stony bank along the walls: ledge and loose stones.
    for (const [f, w] of [[F, 6.95], [A, 9.1], [G, 6.9], [H, 9]] as const) for (let s = 0; s < w; s += 0.55) {
      const p = f.at(s + 0.3, 0, 0.35 + this.rnd() * 0.5), r = 0.3 + this.rnd() * 0.3; this.main.box(p[0], WATER - 0.6, WATER + 0.15 + this.rnd() * 0.45, p[2], f.r[0] + this.rnd() * 0.4, f.r[1], r * 1.2, r, c(this.rnd() < 0.5 ? 0x7d7364 : 0xa99d8b).multiplyScalar(0.8 + this.rnd() * 0.35));
    }
    // Bushes: at the joint of white house and tower, right of the tower with ivy on the slope, in front of the ochre house, reddish ones on the rock.
    const bush = (x: number, y: number, z: number, r: number, high: number, a: number, b: number, n = 240) => { const u = c(a), w = c(b); for (let i = 0; i < n * (device.paint < 1 ? 1.2 : 2.6); i++) {
      const q = this.rnd() * 6.28, e = this.rnd() * 2 - 1, g = Math.sqrt(1 - e * e) * r * (0.55 + 0.45 * this.rnd() + 0.2 * Math.sin(q * 3 + e * 4)), px = x + Math.cos(q) * g, pz = z + Math.sin(q) * g, py = y + e * high, k = 0.1 + this.rnd() * 0.06, h = this.rnd() * 3;
      this.main.quad([px - Math.cos(h) * k, py - k, pz - Math.sin(h) * k], [px + Math.cos(h) * k, py - k * 0.5, pz + Math.sin(h) * k], [px + Math.cos(h) * k, py + k, pz + Math.sin(h) * k], [px - Math.cos(h) * k, py + k * 0.6, pz - Math.sin(h) * k], u.clone().lerp(w, this.rnd()).multiplyScalar(0.65 + 0.35 * (e + 1) / 2 + this.rnd() * 0.2)); } };
    bush(27.1, 390.2, 21.6, 1.4, 1.5, 0x557030, 0x8a7a44); bush(23.6, 390.3, 11.6, 1.9, 1.9, 0x3f5f28, 0x6d8a36, 420); bush(21.6, 393.6, 12, 1.5, 1.7, 0x3f5f28, 0x6d8a36, 300); bush(19.8, 396, 12, 1.4, 1.9, 0x41622a, 0x78943c, 300);
    bush(15.6, 396, 66.2, 1.7, 2.2, 0x5b7a2e, 0x86a03c, 420); bush(16.1, 392.6, 64.4, 1.3, 1.8, 0x5b7a2e, 0x86a03c, 260); bush(16.3, 395.4, 56.2, 1.0, 0.7, 0x8c4a30, 0xa8683c, 160); bush(17.2, 395.6, 53.6, 1.0, 1, 0x8c4a30, 0x9a8a50, 160);
    // The tall poplar at the bridge head.
    const y0 = this.world.terrain(9.8, 86.5); this.main.box(9.8, y0 - 0.5, y0 + 9, 86.5, 1, 0, 0.3, 0.3, c(0x6b6156)); for (let i = 0; i < 9; i++) bush(9.8, y0 + 3.4 + i * 2.75, 86.5, [2, 2.7, 3, 3, 2.8, 2.5, 2, 1.4, 0.7][i], 2.3, 0x4c6b2c, 0x7c9340, 330);
  }

  /** Device `safe`: the listed windows of the fronts without regular ones, as flat panes with a frame. */
  private panes(tiles: Iterable<Tile>) {
    for (const tile of tiles) tile.buildings.forEach((b, id) => {
      const look = b[4], list = look?.[7]?.windows; if (!look || look[0] !== 0 || !list) return;
      const base = this.world.data.base, walls = new Map<string, P2[]>();
      tile.wallId.forEach((w, i) => { if ((w & 0x7fff) !== id || w >> 15) return; const k = `${tile.wallInfo[i * 4 + 1]}|${tile.wallInfo[i * 4 + 3]}`; (walls.get(k) ?? walls.set(k, []).get(k)!).push([tile.wallPos[i * 3] * 0.05 + tile.cx, tile.wallPos[i * 3 + 2] * 0.05 + tile.cz]); });
      for (const [k, p] of walls) {
        const top = base + Number(k.split('|')[1]) / 100, a = p.reduce((m, q) => q[1] > m[1] ? q : m), e = p.reduce((m, q) => q[1] < m[1] ? q : m); if (Math.hypot(a[0] - e[0], a[1] - e[1]) < 2.5) continue;
        const f = front(a, e), line = p.map(([x, z]): P2 => [(x - a[0]) * f.r[0] + (z - a[1]) * f.r[1], (x - a[0]) * f.n[0] + (z - a[1]) * f.n[1]]).sort((q, r) => q[0] - r[0]); let out = 0;
        // Walls of the survey are not quite straight: how far this one stands out between two places.
        const reach = (s0: number, s1: number) => { let d = -Infinity; line.forEach(([s, e], i) => { if (s > s0 && s < s1) d = Math.max(d, e); const n = line[i + 1]; if (n && n[0] > s + 0.01) for (const q of [s0, s1]) if (q >= s && q <= n[0]) d = Math.max(d, e + (n[1] - e) * (q - s) / (n[0] - s)); }); return d > -1 ? d : 0; };
        const slab = (s0: number, s1: number, v0: number, v1: number, d: number, col: number) => this.main.quad(f.at(s0, v0, out + d), f.at(s1, v0, out + d), f.at(s1, v1, out + d), f.at(s0, v1, out + d), c(col));
        for (const text of list.split(' ')) {
          const [s, down, w, h] = text.split('/').map(parseFloat), how = /[a-z]*$/.exec(text)![0], v = top - down; out = reach(s - w / 2 - 0.3, s + w / 2 + 0.3); slab(s - w / 2 - 0.12, s + w / 2 + 0.12, v - h / 2 - 0.12, v + h / 2 + 0.14, 0.05, look[5]); slab(s - w / 2, s + w / 2, v - h / 2, v + h / 2, 0.07, how.includes('c') ? look[4] : how.includes('g') ? look[7]!.door ?? 0x5a4332 : 0x3a454c);
          if (!/[cgn]/.test(how)) for (const g of [-1, 1]) slab(Math.min(s + g * (w / 2 + 0.12), s + g * (w + 0.1)), Math.max(s + g * (w / 2 + 0.12), s + g * (w + 0.1)), v - h / 2, v + h / 2, 0.09, look[4]);
          else if (!/[cg]/.test(how)) slab(s - 0.03, s + 0.03, v - h / 2, v + h / 2, 0.08, 0xefede6);
        }
      }
    });
  }
}
