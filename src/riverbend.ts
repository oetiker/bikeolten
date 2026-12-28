/**
 * What stands out of the walls where the old town's river row turns away from the water, from the old plastered house to the ivy at the western end:
 * iron balconies, the terrace on its annex, dormer, roof windows and chimneys, climbing plants; and in front of the row the white garden wall and the
 * base of the timber house. Places were measured in one wide-angle photo from the other side of the Dünnern (camera solved against the survey, about 0.2 m).
 * The windows of these houses are in tools/facades.json.
 */
import { EVER, TWIGS, mark } from './greenery';
import { DARK, FrontKit, IRON, LEAD, PANE, WHITE, c, front } from './front-kit';

/** Fronts from west to east: grey plaster, narrow overgrown house, narrower balconies, wide balconies; garden wall and its return, timber house. */
const G = front([-90.42, 123.93], [-73.63, 124.6]), O = front([-55.29, 125.22], [-51.66, 125.06]), N = front([-51.66, 125.06], [-46.12, 124.83]), B = front([-46.23, 125.47], [-39.04, 124.4]);
const W = front([-56, 133.4], [-39.7, 134]), E = front([-39.7, 134], [-40, 127]), T = front([-37.22, 133.53], [-31.2, 132.05]);
const PLASTER = c(0xe6e4de), SLAB = c(0xcfccc4), COPING = c(0x9a978f), BLUE = c(0xdfe4e9);

export class Riverbend extends FrontKit {
  constructor() {
    super('riverbend', 71);
    this.balconies(); this.terrace(); this.climbers(); this.roofs(); this.garden(); this.timber();
    this.finish(-52, 126);
  }

  private balcony(f: typeof N, s0: number, s1: number, y: number, deep: number) {
    this.box(f, s0, s1, y - 0.17, y, 0, deep, SLAB); this.rail(f, [[s0 + 0.04, 0], [s0 + 0.04, deep - 0.04], [s1 - 0.04, deep - 0.04], [s1 - 0.04, 0]], y);
  }
  private balconies() {
    this.balcony(N, 0.8, 4.83, 404.68, 1.25); this.balcony(N, 0.8, 4.8, 402.24, 1.25); this.balcony(N, 0.1, 5.3, 399.72, 2);
    for (const s of [0.4, 4.7]) this.box(N, s - 0.08, s + 0.08, 394.9, 399.55, 1.7, 1.86, WHITE);
    this.balcony(B, 1.2, 6.32, 404.26, 1.5); this.balcony(B, 1.18, 6.1, 401.78, 1.5);
    for (const [s0, s1, y] of [[1.7, 5, 403.75], [1.6, 4.9, 401.25]]) this.box(B, s0, s1, y, y + 0.1, 0, 0.35, PLASTER); // awnings, rolled up
    for (const [s, v] of [[1.75, 408.4 - 1.3], [3.05, 408.4 - 1.45], [3.55, 408.4 - 4.05], [3.5, 408.4 - 6.8]]) this.box(N, s, s + 0.16, v - 0.15, v + 0.15, 0, 0.12, WHITE, this.fine); // lamps
    this.table(B, 4.6, 404.26, 0.7, DARK); this.table(N, 2.9, 402.24, 0.7, DARK); this.table(N, 1.9, 399.72, 1.1, DARK); this.box(N, 1.5, 2.6, 404.68, 405.25, 0.5, 1.05, c(0x4a3d33), this.fine); this.box(N, 3.1, 3.9, 404.68, 405.35, 0.5, 1.05, c(0x4a3d33), this.fine);
    for (const s of [1.9, 3.3, 4.9]) { this.box(B, s - 0.4, s + 0.4, 402.62, 402.8, 1.48, 1.68, WHITE, this.fine); this.plant(B, s, 402.95, 1.58, 0.34, c(0xb9a8a4), 18); }
    this.plant(B, 1.5, 402.2, 1.2, 0.35, c(0x8a4a30)); this.plant(N, 4.4, 402.7, 0.9, 0.3); this.plant(N, 1, 402.7, 0.9, 0.3);
  }

  /** White annex of the house with the wide balconies: a door between two windows, on top a terrace between low walls. */
  private terrace() {
    const y = 399, d = 2.2, wall = c(0xe9e6df);
    this.box(B, 0, 5.6, 394.6, y - 0.1, 0, d, wall); this.box(B, -0.06, 5.66, y - 0.1, y + 0.03, 0, d + 0.06, COPING);
    this.box(B, 4.75, 5.6, y, 400.15, d - 0.3, d, wall); this.box(B, 5.3, 5.6, y, 400.05, 0, d - 0.3, wall); this.box(B, 0, 0.5, y, 399.85, d - 0.45, d, wall); this.box(B, 4.7, 5.65, 400.15, 400.21, d - 0.35, d + 0.05, COPING);
    this.rail(B, [[0.5, d - 0.1], [4.75, d - 0.1]], y, IRON, 1); this.table(B, 2.4, y, 1.1, DARK);
    const pane = (s0: number, s1: number, v0: number, v1: number) => { this.box(B, s0 - 0.1, s1 + 0.1, v0 - 0.1, v1 + 0.1, d, d + 0.03, c(0xcfcbc2)); this.box(B, s0, s1, v0, v1, d + 0.03, d + 0.05, PANE); const n = s1 - s0 > 0.9 ? 3 : 2; for (let i = 0; i <= n; i++) this.box(B, s0 + (s1 - s0) * i / n - 0.03, s0 + (s1 - s0) * i / n + 0.03, v0, v1, d + 0.05, d + 0.07, WHITE); for (const t of [0.33, 0.66]) this.box(B, s0, s1, v0 + (v1 - v0) * t - 0.02, v0 + (v1 - v0) * t + 0.02, d + 0.05, d + 0.065, WHITE); };
    pane(0.98, 1.95, 397.1, 398.1); pane(3.84, 4.78, 397.1, 398.08); pane(2.45, 3.27, 395.95, 398); // the door has panes as well
    for (const [s, r] of [[0.25, 0.28], [5.15, 0.28]]) { this.box(B, s - 0.17, s + 0.17, s < 1 ? 399.85 : 400.2, s < 1 ? 400.1 : 400.5, d - 0.35, d - 0.05, c(0x8a5a40), this.fine); this.plant(B, s, s < 1 ? 400.3 : 400.75, d - 0.2, r, c(0x4a5a2c), 18); }
    this.plant(B, 4.4, 399.8, d - 0.2, 0.5, c(0xa5a83c), 26); this.plant(B, 0.9, 399.6, 1.4, 0.55, c(0x55624a), 22);
  }

  /** Leaves lying on a wall between two places and heights; `full` tells how dense they are there. */
  private leaves(f: typeof N, s0: number, s1: number, v0: number, v1: number, n: number, out: number, kind: number, colors: number[], full = (_s: number, _v: number) => 1) {
    for (let i = 0; i < n; i++) {
      const s = s0 + (s1 - s0) * this.rnd(), v = v0 + (v1 - v0) * this.rnd(), k = 0.16 + this.rnd() * 0.2, d = 0.06 + this.rnd() * out; if (this.rnd() > full(s, v)) continue;
      const col = c(colors[Math.floor(this.rnd() * colors.length)]).multiplyScalar(0.7 + this.rnd() * 0.5), t = (this.rnd() - 0.5) * 0.3;
      this.main.quad(f.at(s - k, v - k * 0.6 + t, d), f.at(s + k * 0.7, v - k, d + 0.1), f.at(s + k, v + k * 0.7 - t, d - 0.03), f.at(s - k * 0.6, v + k, d + 0.06), mark(col, kind));
    }
  }
  private climbers() {
    // Ivy on the end of the grey house, thinning out downwards; a creeper over the balconies of the narrow house.
    this.leaves(G, 0.8, 6.6, 401.6, 408.6, 1500, 0.22, EVER, [0x6f7a2c, 0x8f8a34, 0x4e5a26, 0x7a4a2c, 0x5c6a28], (s, v) => Math.min(1, Math.max(0, (v - 402.4 + (s > 3 ? 0.6 : -0.6) * Math.sin(s * 2)) / 1.4)));
    this.leaves(G, 0, 1.6, 398, 404.5, 260, 0.2, EVER, [0x4e5a26, 0x3f4a24]); this.bar(G, [6.75, 395, 0.12], [6.75, 409.2, 0.12], 0.06, DARK, this.main);
    for (const y of [403.1, 399.65]) { this.box(O, 0.2, 2.9, y - 0.14, y, 0, 0.9, c(0x9a948a)); this.rail(O, [[0.24, 0], [0.24, 0.86], [2.86, 0.86], [2.86, 0]], y, IRON, 0.95); }
    this.leaves(O, 0, 3.1, 395.5, 405.9, 1000, 0.9, TWIGS, [0x75803a, 0x5e6c34, 0x8a8c40, 0x4a5a2a], (s, v) => s < 1 ? 1 : v > 403.3 ? 0.9 : v > 400 && s > 1.2 && s < 2.1 ? 0.15 : 0.6);
  }

  private roofs() {
    const stack = (x: number, z: number, foot: number, high: number, wide: number, body: number, top: 'roof' | 'plate') => {
      this.main.box(x, foot - 1, foot + high, z, 1, 0, wide / 2, wide * 0.38, c(body)); const v = foot + high;
      if (top === 'plate') { this.main.box(x, v, v + 0.12, z, 1, 0, wide / 2 + 0.07, wide * 0.38 + 0.07, COPING); return; }
      for (const e of [-1, 1]) this.main.box(x + e * wide * 0.36, v, v + 0.3, z, 1, 0, wide * 0.1, wide * 0.34, c(body)); const q = wide / 2 + 0.12, k = wide * 0.38 + 0.1, ridge = v + 0.3 + wide * 0.35;
      for (const e of [-1, 1]) this.main.quad([x + e * q, v + 0.3, z - k], [x + e * q, v + 0.3, z + k], [x, ridge, z + k], [x, ridge, z - k], c(0x5a4034));
    };
    stack(-75.7, 121.6, 411.9, 0.6, 0.85, 0x5a4a40, 'roof'); stack(-69.8, 120.6, 412.5, 0.9, 1, 0xa39c92, 'roof'); stack(-61.9, 120.9, 412.5, 1.3, 1.1, 0xb8b2a8, 'roof'); stack(-56.2, 118, 414.5, 1.4, 0.8, 0xb8b2a8, 'plate');
    stack(-53.5, 118.9, 413.1, 1.7, 0.95, 0x9a948a, 'plate'); stack(-47.6, 121.5, 410.9, 2.8, 1.25, 0xc4c1ba, 'plate'); stack(-46.4, 118.4, 412.6, 3, 0.7, 0xdcdad4, 'roof');
    this.skylight([-50.29, 125.1, 408.3], [-49.54, 125.1, 408.3], [-50, 123.8, 409.3], 0.12, 1); this.skylight([-48.3, 125.1, 408.3], [-47.4, 125.1, 408.3], [-47.9, 123.6, 409.4], 0.12, 1); this.skylight([-49.2, 121.3, 411.2], [-48.6, 121.3, 411.2], [-48.9, 120.6, 411.8], 0.12, 1);
    for (const [x, z, y] of [[-63.4, 123.6, 410.5], [-60.8, 123.7, 410.5], [-57.6, 120.8, 412.8], [-71.7, 123.5, 410.4], [-69.7, 123.6, 410.4]]) this.skylight([x - 0.3, z, y], [x + 0.3, z, y], [x, z - 0.6, y + 0.45], 0.1, 1);
    // Dormer with a flat lean-to roof on the house with the wide balconies.
    this.box(B, 2.1, 3.55, 406.9, 408.6, -3.4, -1, c(0x6b5a4c)); this.box(B, 1.95, 3.7, 408.6, 408.72, -3.6, -0.8, c(0x4c3d34)); this.box(B, 2.4, 3.25, 407.3, 408.4, -1, -0.97, WHITE);
    for (const s of [2.46, 2.86]) this.box(B, s, s + 0.33, 407.38, 408.32, -0.97, -0.95, PANE);
  }

  /** Long white wall below the terrace of the row: espalier, a door, railing and hedge on top. */
  private garden() {
    const top = 395.7, wall = c(0xe4e5e6);
    this.box(W, -0.05, 16.36, 390.2, top, -0.15, 0.06, wall); this.box(E, 0, 7, 391, top, -0.15, 0.05, wall); this.box(W, -0.1, 16.4, top, top + 0.07, -0.3, 0.1, COPING); this.box(W, 0.1, 16.2, top - 0.05, top + 0.03, -6.3, -0.2, c(0xa9a394));
    this.rail(W, [[7.8, -0.5], [16, -0.5]], top + 0.03, c(0x4a4d50), 1); this.box(W, 13.8, 14.68, 391.7, 394.1, 0.06, 0.09, c(0xf0f0ee)); this.box(W, 13.72, 14.76, 394.1, 394.18, 0.06, 0.12, COPING);
    for (let s = 7.9; s < 14; s += 0.55) this.plant(W, s, top + 0.75, -1.2, 0.8, c(0x46562c), 26, EVER);
    for (const s of [0.9, 1.9, 2.8, 4.1, 4.9, 6, 6.9, 7.6, 8.4, 9.6]) { this.bar(W, [s, 391, 0.12], [s, 394.2, 0.12], 0.02, DARK); for (let v = 392; v < 394; v += 0.4) this.plant(W, s, v, 0.2, 0.2, c(0x4a5a30), 5, TWIGS); }
  }

  /** White base of the timber house, with a door; flower boxes below its windows. */
  private timber() {
    this.box(T, -0.06, 6.26, 390.8, 393.45, -0.1, 0.07, PLASTER); this.box(T, 3.75, 4.55, 391.2, 393.05, 0.07, 0.1, BLUE); this.box(T, 5.5, 6.1, 392.55, 392.75, 0.07, 0.1, LEAD);
    for (const s of [1.95, 4.12]) { this.box(T, s - 0.45, s + 0.45, 394.3, 394.52, 0.03, 0.22, WHITE, this.fine); this.plant(T, s, 394.62, 0.14, 0.24, c(0x5a4a30), 10); this.box(T, s - 0.55, s + 0.55, 395.98, 396.04, 0, 0.16, c(0x4a3a32)); }
  }
}
