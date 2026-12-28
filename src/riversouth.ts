/**
 * What stands out of the walls of the old town's river row south of the Alte Brücke, from the white house at the bridge to the house with few windows:
 * balconies, terraces, roof windows, chimneys and awnings.
 * Places and sizes were measured in one photo from the right bank (camera solved against the survey, about 0.2 m); depths are estimates where the note says so.
 * The windows of these houses are in tools/facades.json.
 */
import * as THREE from 'three';
import { type V3 } from './facade';
import { DARK, FrontKit, IRON, type P2, WHITE, c, front } from './front-kit';

/** Fronts from south to north: white house with few windows, cream house, narrow white house, pink house and its base, annex at the path. */
const Q = front([-31.09, 123.24], [-24.4, 120.52]), D = front([-24.75, 120.13], [-20.86, 117.76]), B = front([-20.86, 117.76], [-16.87, 114.95]);
const K = front([-7.7, 108.8], [-1.2, 100.2]), W = front([-8.8, 107.6], [-2.5, 99.5]), N = front([-18.2, 126.5], [-12, 118.8]);
const PLASTER = c(0xeceae4), STONE = c(0xb5b0a6), LEAD = c(0x3d4347), PANE = c(0x5d6a72), RUST = c(0x9a5a48);

export class Riversouth extends FrontKit {
  constructor() {
    super('riversouth', 53);
    this.balconies(); this.terrace(); this.pink(); this.annex(); this.roofs();
    this.finish(-12, 110);
  }

  /** Two balconies on one floor, across the cream and the narrow white house. */
  private balconies() {
    const y = 401.9, deep = 1.2, line: P2 = [0.1, deep];
    this.box(D, 0.05, 4.62, y - 0.17, y, 0, deep, PLASTER); this.box(B, -0.05, 3.7, y - 0.17, y, 0, deep, c(0xd8d4ca));
    this.rail(D, [[line[0], 0], line, [4.45, deep]], y, c(0xb9b8b2), 1); this.rail(B, [[0.1, deep], [3.65, deep], [3.65, 0]], y, IRON, 1);
    this.box(D, 4.42, 4.56, y, y + 1.05, 0, deep, PLASTER); // low wall between the two
    for (const [f, s] of [[D, 0.5], [D, 2.4], [B, 0.4], [B, 3.3]] as const) this.bar(f, [s, y - 0.75, 0.03], [s, y - 0.17, deep - 0.25], 0.035, IRON, this.main);
    // Awnings, rolled up.
    this.box(D, 0.6, 4.25, 403.85, 404.02, 0, 0.42, c(0x8c7f70)); for (let s = 0.6; s < 4.2; s += 0.3) this.box(D, s, s + 0.15, 403.72, 403.86, 0.38, 0.43, WHITE, this.fine); this.box(B, 0, 3.6, 404.1, 404.22, 0, 0.2, PLASTER);
    this.table(D, 1.5, y, 0.65, c(0xb09a78)); this.table(B, 1.6, y, 0.65, c(0x8a6a48)); this.plant(B, 3.3, y + 0.4, 0.8, 0.28); this.plant(D, 3.8, y + 0.35, 0.8, 0.25);
    this.bar(B, [1.55, 401.7, 0.08], [2.9, 401.3, 0.08], 0.03, DARK, this.main); this.bar(B, [2.9, 401.3, 0.08], [4.4, 401.2, 0.08], 0.03, DARK, this.main); // drain of the balcony
  }

  /** Roof terrace in front of the house with few windows. */
  private terrace() {
    const y = 396.75, iron = c(0x8b8d8d);
    this.rail(Q, [[-1.05, 0], [-0.3, 2.65], [2.45, 2.35], [5, 2.3], [7.2, 1.2]], y, iron, 1);
    this.table(Q, 2.2, y, 1.2, WHITE); for (const s of [0.35, 1.5, 4.3]) { this.box(Q, s - 0.2, s + 0.2, y, y + 0.35, 1.75, 2.1, c(0x6d6a66), this.fine); this.plant(Q, s, y + 0.6, 1.9, 0.32, c(0x6d7f3a)); }
    for (let i = 0; i < 6; i++) this.plant(Q, 5.8 + (i % 2) * 0.5, y + 0.5 + i * 0.42, 1, 0.75, c(0xa8a050), 34); // bamboo
    for (const [s, v] of [[1.6, 403.75], [4.75, 403.6], [3.03, 401.2], [6.3, 401.2]]) { this.box(Q, s - 0.3, s + 0.3, v, v + 0.17, 0.05, 0.25, WHITE, this.fine); this.plant(Q, s, v + 0.28, 0.17, 0.2, c(0x8a6a3a), 8); }
  }

  /** Base of the pink house: a wall with three arched cellar doors, a terrace with railing on it, a stone roof above the door. */
  private pink() {
    const top = 395.14, d = 0.26, wall = c(0xcdbfae), long = 10.75;
    this.box(K, -0.05, long, 391.4, top - 0.14, -0.3, d, wall); this.box(K, -0.1, long + 0.05, top - 0.14, top + 0.02, -1.75, d + 0.12, STONE);
    this.rail(K, [[0, -1.4], [0, d], [long, d], [long, -1.4]], top, IRON, 1);
    for (const s of [2.45, 5.4, 8.5]) {
      const w = 0.72, v0 = 391.6, v1 = 393.75, arc = (r: number, k: number, out: number): V3 => K.at(s - Math.cos(k / 8 * Math.PI) * r, v1 + Math.sin(k / 8 * Math.PI) * r * 0.45, out);
      this.box(K, s - w - 0.16, s + w + 0.16, v0, v1, d, d + 0.03, STONE); this.box(K, s - w, s + w, v0, v1, d + 0.03, d + 0.045, c(0x6e6659));
      for (let k = 0; k < 8; k++) { this.main.quad(K.at(s, v1, d + 0.03), arc(w + 0.16, k, d + 0.03), arc(w + 0.16, k + 1, d + 0.03), K.at(s, v1, d + 0.03), STONE); this.main.quad(K.at(s, v1, d + 0.045), arc(w, k, d + 0.045), arc(w, k + 1, d + 0.045), K.at(s, v1, d + 0.045), c(0x6e6659)); }
      this.box(K, s - 0.35, s + 0.35, v1 - 0.55, v1 - 0.05, d + 0.045, d + 0.055, c(0x8f9ca3), this.fine);
    }
    this.box(W, 3.95, 6.05, 397.62, 397.75, 0, 0.55, STONE); // roof above the door
    this.bar(W, [0.5, top, 0.7], [0.5, top + 2.3, 0.7], 0.03, DARK, this.main); this.box(W, 0.4, 0.6, top + 0.9, top + 2.2, 0.6, 0.8, c(0x4a4038)); // closed parasol
    this.table(W, 1.5, top, 0.75); this.plant(W, 0.15, top + 0.4, 0.8, 0.3, c(0xb0703a));
    this.box(W, -0.1, 10.3, 403.45, 403.85, 0, 0.34, c(0xcfccc6)); // boarded eaves
  }

  /** Low white annex at the path: shop window, awning, gutter pipe; on its roof the plastered chimney of the cream house. */
  private annex() {
    const t = 0.1;
    this.box(N, 4.6, 7.95, 394.12, 394.34, 0, 0.2, PLASTER); this.box(N, 4.65, 4.88, 391.9, 394.12, 0, t, PLASTER); this.box(N, 7.92, 8.08, 391.5, 394.12, 0, t, PLASTER); this.box(N, 4.65, 7.95, 391.95, 392.2, 0, 0.16, PLASTER);
    this.box(N, 4.35, 9.35, 394.5, 394.56, 0, 0.42, RUST); this.box(N, 4.35, 9.35, 394.42, 394.5, 0.34, 0.42, c(0xe8e4da));
    this.box(N, -0.02, 1.32, 394.2, 394.36, 0, 0.09, PLASTER); this.bar(N, [1.36, 391.5, 0.09], [1.36, 396.6, 0.09], 0.05, DARK, this.main);
    this.box(N, -0.15, 10.1, 396.6, 396.86, -0.15, 0.28, c(0x8d8c88)); // edge of the flat roof
    this.main.box(-20.2, 396.6, 399.55, 119.1, 0.82, 0.57, 0.42, 0.24, c(0xc3bdb0)); this.main.box(-20.2, 399.55, 399.68, 119.1, 0.82, 0.57, 0.52, 0.33, c(0x8b867b));
  }

  /** Point on a roof given as [x, z, height above sea]. */
  private up(p: V3, by = 0): V3 { return [p[0], p[2] + by, p[1]]; }
  /** Window in the slope: its lower corners and the middle of its upper edge. `lift`: how far the lower edge stands out. */
  private skylight(a: V3, b: V3, m: V3, lift: number, panes: number) {
    const du = [m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2, m[2] - (a[2] + b[2]) / 2], at = (s: number, t: number, h: number): V3 => [a[0] + (b[0] - a[0]) * s + du[0] * t, a[2] + (b[2] - a[2]) * s + du[2] * t + 0.03 + (lift + (0.1 - lift) * t) * h, a[1] + (b[1] - a[1]) * s + du[1] * t];
    this.main.quad(at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1), LEAD); this.main.quad(at(0, 0, -1), at(1, 0, -1), at(1, 0, 1), at(0, 0, 1), LEAD);
    for (const s of [0, 1]) this.main.quad(at(s, 0, -1), at(s, 1, -1), at(s, 1, 1), at(s, 0, 1), LEAD);
    for (let i = 0; i < panes; i++) { const e = 0.12 / panes, s0 = i / panes + e, s1 = (i + 1) / panes - e, q = (s: number, t: number): V3 => { const p = at(s, t, 1); return [p[0], p[1] + 0.03, p[2]]; }; this.main.quad(q(s0, 0.12), q(s1, 0.12), q(s1, 0.9), q(s0, 0.9), i ? c(0xa9b6bf) : PANE); }
  }
  /** Small dormer with a lean-to roof: lower corners of its window and the middle of the upper edge of its roof. */
  private dormer(a: V3, b: V3, m: V3, high: number, tile: THREE.Color) {
    const dx = (b[0] - a[0]) / 2, dz = (b[1] - a[1]) / 2, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, A = this.up(a), E = this.up(b), A1 = this.up(a, high), E1 = this.up(b, high), k = 1.18;
    this.main.quad(A, E, E1, A1, c(0x7d6555));
    const w = (s: number, v: number): V3 => [(a[0] + b[0]) / 2 + dx * s + nx * 0.03, a[2] + v, (a[1] + b[1]) / 2 + dz * s + nz * 0.03]; this.main.quad(w(-0.75, 0.12), w(0.75, 0.12), w(0.75, high - 0.12), w(-0.75, high - 0.12), c(0xe6e4de)); this.main.quad(w(-0.65, 0.17), w(0.65, 0.17), w(0.65, high - 0.17), w(-0.65, high - 0.17), PANE);
    const r = (s: number, t: number, h: number): V3 => { const p = [(a[0] + b[0]) / 2 + nx * 0.25, (a[1] + b[1]) / 2 + nz * 0.25]; return [p[0] + dx * s * k + (m[0] - p[0]) * t, a[2] + high + h + (m[2] + 0.06 - a[2] - high) * t, p[1] + dz * s * k + (m[1] - p[1]) * t]; };
    this.main.quad(r(-1, 0, 0.07), r(1, 0, 0.07), r(1, 1, 0), r(-1, 1, 0), tile); this.main.quad(r(-1, 0, -0.03), r(1, 0, -0.03), r(1, 0, 0.07), r(-1, 0, 0.07), STONE);
    for (const [low, tall, s] of [[A, A1, -1], [E, E1, 1]] as const) this.main.quad(low, tall, r(s, 1, 0), low, c(0x8a7566));
  }
  private roofs() {
    // Pink house: three large and two small roof windows. White house: two dormers.
    this.skylight([-8.38, 105.53, 405.13], [-7.76, 104.62, 405.13], [-9.42, 104.43, 406.69], 0.42, 1); this.skylight([-6.56, 102.86, 405.11], [-5.38, 101.13, 405.09], [-7.28, 101.3, 406.65], 0.42, 2); this.skylight([-4.19, 99.38, 405.07], [-3.55, 98.44, 405.06], [-5.15, 98.17, 406.61], 0.42, 1);
    this.skylight([-9.52, 102.36, 407.99], [-9.16, 101.83, 407.98], [-9.88, 101.82, 408.61], 0.16, 1); this.skylight([-7.17, 98.92, 407.94], [-6.79, 98.37, 407.93], [-7.5, 98.34, 408.56], 0.16, 1);
    const orange = c(0xb45a34); this.dormer([-1.72, 95.05, 404.05], [-1.12, 94.13, 404.05], [-3.53, 93.29, 405.67], 0.72, orange); this.dormer([0.03, 92.36, 404.03], [0.63, 91.44, 404.03], [-1.74, 90.55, 405.65], 0.72, orange);
    this.skylight([-20.1, 115.66, 407.6], [-19.22, 115.13, 407.55], [-20.77, 114.82, 408.25], 0.12, 1); this.skylight([-27.61, 120.47, 407.61], [-26.46, 120.12, 407.52], [-28.01, 119.83, 408.2], 0.12, 1);
    // Chimneys and pipes.
    const stack = (x: number, z: number, y0: number, y1: number, a: number, b: number, dx: number, dz: number, body: THREE.Color, cap: THREE.Color) => { this.main.box(x, y0 - 0.8, y1, z, dx, dz, a, b, body); this.main.box(x, y1, y1 + 0.12, z, dx, dz, a + 0.08, b + 0.08, cap); };
    stack(-25.75, 116.4, 409.8, 411.0, 0.42, 0.3, 0.88, -0.48, c(0x4f4a45), c(0x7a7064)); this.main.box(-25.75, 411.12, 411.4, 116.4, 0.88, -0.48, 0.26, 0.18, c(0x6e6256));
    stack(-31.95, 122.05, 408.3, 410.3, 0.32, 0.3, 1, -0.05, c(0xd8d4ca), c(0x8a7360)); this.main.box(-31.95, 410.42, 410.7, 122.05, 1, 0, 0.2, 0.2, c(0x8a7360));
    stack(-19.1, 76.7, 413.8, 415, 0.5, 0.42, 0.5, -0.87, c(0x4a4744), c(0xd6d2c6)); for (const e of [-0.38, 0.38]) this.main.box(-19.1 + e * 0.5, 415.12, 415.5, 76.7 - e * 0.87, 0.5, -0.87, 0.1, 0.38, c(0xd6d2c6)); this.main.box(-19.1, 415.5, 415.6, 76.7, 0.5, -0.87, 0.58, 0.5, c(0x8a857e));
    for (const [x, z, y, h] of [[-20.75, 115.22, 408, 0.9], [-21.67, 114.01, 408.9, 1.5], [-14.95, 109.6, 408, 1.2]]) this.main.box(x, y - 0.3, y + h, z, 1, 0, 0.1, 0.1, LEAD);
  }
}
