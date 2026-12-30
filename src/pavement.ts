/**
 * Raised pavements. Over the 2 m grid of the terrain lies a second sheet, higher by a lift that is known on both sides of every kerb; the lines of the
 * kerbs alone decide where the upper sheet counts. So the edge is as sharp as the line, and the carriageway stays flat. Behind the pavement the lift
 * runs out over whatever lies there, garden, grass or yard: no step at the back.
 */
import { TILE, type Tile } from './tile';
import { cut, type Point } from './tunnels';

/** Samples in a row of a tile's heights: one of rim before, two behind. */
const GRID = TILE / 2 + 3;
/** Metres: the pavement behind a full kerb and behind a lowered one. The survey of the kerbs (tools/kerbs.py) has 6 and 1.2 cm at the same places. */
const FULL = 0.1, LOWERED = 0.02, HIGH = 60, LOW = 12;
/** Metres from the kerb: as high as the kerb, and back on the ground. */
const FLAT = 4, END = 8;
/** Metres up for each metre along the kerb away from where it is lowered; steep enough for a ramp, flat enough for the grid of 2 m. */
const RAMP = 0.04;
const lifted = (raw: number) => raw <= LOW ? raw / LOW * LOWERED : LOWERED + (Math.min(raw, HIGH) - LOW) / (HIGH - LOW) * (FULL - LOWERED);

/** Corners in metres from the middle of the tile. */
interface Seg { ax: number; az: number; bx: number; bz: number; a: number; b: number; y: number }
/** Kerbs of a tile (`kerb`, `rim`), four numbers a point; see docs/tiles.md. The raised side is on the left. */
function read(k: Int16Array, to: Seg[]) {
  for (let i = 0; i + 7 < k.length; i += 4) {
    const a = k[i + 3], b = k[i + 7]; if (b >= 1000 || a >= 2000) continue; // the next one starts a line, or a point for the angle only
    to.push({ ax: k[i] / 32, az: k[i + 1] / 32, bx: k[i + 4] / 32, bz: k[i + 5] / 32, a: lifted(a % 1000), b: lifted(b), y: ((k[i + 2] & 0xffff) + (k[i + 6] & 0xffff)) / 200 });
  }
}

export class Pavement {
  /** Lift of the upper sheet at every sample, in 0.5 mm. */
  readonly lift = new Uint8Array(GRID * GRID);
  /** Cells by their first sample: 0 on the ground, 1 raised, 2 cut by kerbs. */
  readonly state = new Uint8Array(GRID * GRID);
  /** Samples on the raised side. */
  private up = new Uint8Array(GRID * GRID);
  private first: Uint16Array; private list: Uint16Array; private lines: Float32Array;
  readonly any: boolean;

  /** `keep`: which kerbs count, by the height of their middle above the base; `flat`: where nothing is raised. */
  constructor(kerb: Int16Array, rim: Int16Array | null, keep: (x: number, z: number, y: number) => boolean, flat: (x: number, z: number, near: number) => boolean) {
    const segs: Seg[] = []; read(kerb, segs); if (rim) read(rim, segs);
    const own = segs.filter(s => keep((s.ax + s.bx) / 2, (s.az + s.bz) / 2, s.y)), near = new Float32Array(GRID * GRID).fill(1e9), side = new Float32Array(GRID * GRID), high = new Float32Array(GRID * GRID).fill(1e9);
    this.any = own.length > 0;
    const sample = (v: number) => (v + TILE / 2) / 2 + 0.5, place = (c: number) => (c - 0.5) * 2 - TILE / 2, clamp = (v: number) => Math.max(0, Math.min(GRID - 1, v));
    /** For every sample within reach of a kerb: distance, how much it lies to the left (1 square to the kerb, 0 beyond its end), lift there. */
    const around = (use: (at: number, d: number, left: number, h: number) => void) => {
      for (const s of own) {
        const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz; if (l2 < 1e-6) continue; const l = Math.sqrt(l2);
        const c1 = clamp(Math.floor(sample(Math.max(s.ax, s.bx) + END))), r1 = clamp(Math.floor(sample(Math.max(s.az, s.bz) + END)));
        for (let r = clamp(Math.ceil(sample(Math.min(s.az, s.bz) - END))); r <= r1; r++) for (let c = clamp(Math.ceil(sample(Math.min(s.ax, s.bx) - END))); c <= c1; c++) {
          const x = place(c) - s.ax, z = place(r) - s.az, t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)), d = Math.hypot(x - dx * t, z - dz * t); if (d > END) continue;
          use(r * GRID + c, d, (dz * x - dx * z) / l / Math.max(d, 1e-4), s.a + (s.b - s.a) * t);
        }
      }
    };
    // Where two kerbs meet at a corner both are as near: the one that the sample lies more square to knows the side.
    around((k, d, left) => { if (d < near[k] - 1e-3 || d < near[k] + 1e-3 && Math.abs(left) > Math.abs(side[k])) { side[k] = left; near[k] = Math.min(near[k], d); } });
    around((k, d, _, h) => { const v = h + RAMP * (d - near[k]); if (v < high[k]) high[k] = v; });
    const { lift, state, up } = this;
    for (let k = 0; k < lift.length; k++) if (near[k] < END) {
      const f = Math.max(0, Math.min(1, (END - near[k]) / (END - FLAT))); up[k] = side[k] > 0 ? 1 : 0;
      const h = Math.max(0, high[k]) * f * f * (3 - 2 * f); if (h > 0.0005 && !flat(place(k % GRID), place(Math.floor(k / GRID)), up[k] ? near[k] : 0)) lift[k] = Math.round(h * 2000);
    }
    // Cells that a kerb runs through.
    const cells = new Map<number, number[]>();
    own.forEach((s, n) => {
      const ax = sample(s.ax), az = sample(s.az), bx = sample(s.bx), bz = sample(s.bz), c1 = Math.floor(Math.max(ax, bx)), r1 = Math.floor(Math.max(az, bz));
      for (let r = Math.floor(Math.min(az, bz)); r <= r1; r++) for (let c = Math.floor(Math.min(ax, bx)); c <= c1; c++) {
        if (c < 0 || r < 0 || c > GRID - 2 || r > GRID - 2) continue;
        let lo = 0, hi = 1; for (const [p, d, m] of [[ax, bx - ax, c], [az, bz - az, r]]) if (Math.abs(d) < 1e-9) { if (p < m || p > m + 1) hi = -1; } else { const u = (m - p) / d, v = (m + 1 - p) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
        if ((hi - lo) * Math.hypot(bx - ax, bz - az) < 0.004) continue;
        const k = r * GRID + c; (cells.get(k) ?? cells.set(k, []).get(k)!).push(n); state[k] = 2;
        // A kerb that ends runs out flat: around its end both sheets are one, or the ground would be torn on beyond it.
        for (const [e, h] of [[0, s.a], [1, s.b]]) if (h < 0.002 && e >= lo - 1e-6 && e <= hi + 1e-6) for (const q of [0, 1, GRID, GRID + 1]) lift[k + q] = 0;
      }
    });
    // A side can also change between two kerbs, where none is: nothing may be raised there.
    for (let r = 0; r < GRID - 1; r++) for (let c = 0; c < GRID - 1; c++) { const k = r * GRID + c, n = up[k] + up[k + 1] + up[k + GRID] + up[k + GRID + 1]; if (state[k] !== 2 && n && n < 4) for (const q of [0, 1, GRID, GRID + 1]) if (near[k + q] < END - 2) lift[k + q] = 0; }
    for (let r = 0; r < GRID - 1; r++) for (let c = 0; c < GRID - 1; c++) { const k = r * GRID + c; if (state[k] !== 2 && [0, 1, GRID, GRID + 1].some(q => up[k + q] && lift[k + q])) state[k] = 1; }
    this.first = new Uint16Array(this.any ? GRID * GRID + 1 : 0); const list: number[] = [];
    if (this.any) for (let k = 0; k < GRID * GRID; k++) { this.first[k] = list.length; const l = cells.get(k); if (l) list.push(...l); this.first[k + 1] = list.length; }
    this.list = Uint16Array.from(list); this.lines = Float32Array.from(own.flatMap(s => [s.ax, s.az, s.bx, s.bz]));
  }

  /** Lift of the upper sheet at a point, in metres from the middle of the tile; on the same triangles as the drawn ground. */
  sheet(x: number, z: number): number {
    const u = (x + TILE / 2) / 2 + 0.5, v = (z + TILE / 2) / 2 + 0.5, c = Math.floor(u), r = Math.floor(v), f = u - c, g = v - r, k = r * GRID + c, h = this.lift;
    return (f + g < 1 ? h[k] + (h[k + 1] - h[k]) * f + (h[k + GRID] - h[k]) * g : h[k + GRID + 1] + (h[k + GRID] - h[k + GRID + 1]) * (1 - f) + (h[k + 1] - h[k + GRID + 1]) * (1 - g)) / 2000;
  }

  /** Whether a point of a cell that kerbs run through lies on their raised side. */
  private left(k: number, x: number, z: number): boolean {
    let best = 1e9, is = 0; const { lines, list } = this;
    for (let i = this.first[k]; i < this.first[k + 1]; i++) {
      const q = list[i] * 4, ax = lines[q], az = lines[q + 1], dx = lines[q + 2] - ax, dz = lines[q + 3] - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t), left = (dz * (x - ax) - dx * (z - az)) / Math.sqrt(l2) / Math.max(d, 1e-4);
      if (d < best - 1e-3 || d < best + 1e-3 && Math.abs(left) > Math.abs(is)) { is = left; best = Math.min(d, best); }
    }
    return is > 0;
  }

  /** How far the ground is raised at a point. */
  raise(x: number, z: number): number {
    if (!this.any) return 0;
    const c = Math.floor((x + TILE / 2) / 2 + 0.5), r = Math.floor((z + TILE / 2) / 2 + 0.5); if (c < 0 || r < 0 || c > GRID - 2 || r > GRID - 2) return 0;
    const k = r * GRID + c, s = this.state[k]; return s === 0 || s === 2 && !this.left(k, x, z) ? 0 : this.sheet(x, z);
  }

  /** Lift for the corners of the plain ground: those that no cell with a kerb touches. The others stay low, below the extra pieces. */
  corner(k: number): number {
    if (!this.up[k] || !this.lift[k]) return 0; const c = k % GRID, r = (k - c) / GRID, s = this.state;
    return (c && r && s[k - GRID - 1] === 2) || (r && s[k - GRID] === 2) || (c && s[k - 1] === 2) || s[k] === 2 ? 0 : this.lift[k] / 2000;
  }

  /** The raised pieces of a cell that have to be laid on the plain ground, each convex; nothing where that ground is raised itself. */
  pieces(k: number): Point[][] {
    const s = this.state[k], corners = [k, k + 1, k + GRID, k + GRID + 1]; if (!s || corners.every(q => !this.lift[q]) || s === 1 && corners.every(q => this.corner(q) > 0 || !this.lift[q])) return [];
    const c = k % GRID, x = (c - 0.5) * 2 - TILE / 2, z = ((k - c) / GRID - 0.5) * 2 - TILE / 2, two: Point[][] = [[[x, z], [x, z + 2], [x + 2, z]], [[x + 2, z], [x, z + 2], [x + 2, z + 2]]]; if (s === 1) return two;
    return this.divide(k, two).filter(p => this.left(k, p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length));
  }

  /** Cuts convex pieces within a cell along the kerbs in it. */
  private divide(k: number, pieces: Point[][]): Point[][] {
    const done: number[][] = [];
    for (let i = this.first[k]; i < this.first[k + 1]; i++) {
      const q = this.list[i] * 4, l = this.lines, dx = l[q + 2] - l[q], dz = l[q + 3] - l[q + 1], n = Math.hypot(dx, dz); if (n < 0.02) continue;
      const a = dz / n, b = -dx / n, e = a * l[q] + b * l[q + 1]; if (done.some(o => Math.abs(o[0] - a) < 0.003 && Math.abs(o[1] - b) < 0.003 && Math.abs(o[2] - e) < 0.01 + 0.003 * TILE)) if (done.some(o => [0, 2].every(w => Math.abs(o[0] * l[q + w] + o[1] * l[q + w + 1] - o[2]) < 0.004))) continue;
      done.push([a, b, e]);
      pieces = pieces.flatMap(p => { const [one, two] = cut(p, a, b, e); return [one, two].filter(o => o.length > 2); });
    }
    return pieces;
  }

  /** Convex pieces of a triangle, each in one cell, on one side of the kerbs and flat in the sheet, with whether it is raised. For the decks of bridges. */
  *split(tri: Point[]): Generator<{ p: Point[]; high: boolean }> {
    const min = (e: 0 | 1) => Math.max(0, Math.floor((Math.min(...tri.map(p => p[e])) + TILE / 2) / 2 + 0.5)), max = (e: 0 | 1) => Math.min(GRID - 2, Math.floor((Math.max(...tri.map(p => p[e])) + TILE / 2) / 2 + 0.5));
    const line = (c: number) => (c - 0.5) * 2 - TILE / 2; let rest = tri;
    for (let c = min(0), c1 = max(0); c <= c1 && rest.length > 2; c++) {
      let [column, right] = c < c1 ? cut(rest, 1, 0, line(c + 1)) : [rest, []]; rest = right;
      for (let r = min(1), r1 = max(1); r <= r1 && column.length > 2; r++) {
        const [cell, below] = r < r1 ? cut(column, 0, 1, line(r + 1)) : [column, []]; column = below; if (cell.length < 3) continue;
        const k = r * GRID + c, s = this.state[k]; if (s === 0) { yield { p: cell, high: false }; continue; }
        const parts = cut(cell, 1, 1, line(c + 1) + line(r)).filter(p => p.length > 2);
        for (const p of s === 2 ? this.divide(k, parts) : parts) yield { p, high: s === 1 || this.left(k, p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length) };
      }
    }
  }
}

/** Things that stand on a pavement were surveyed on the ground without it. */
export function raiseThings(t: Tile, base: number, raise: (x: number, z: number, y: number) => number) {
  for (const [kind, list] of Object.entries(t.objects)) if (kind !== 'parking') for (const o of list) o[1] += raise(o[0], o[2], o[1]);
  for (const s of t.signs) s[2] += raise(s[1], s[3], s[2]);
  const { trees } = t; for (let i = 0; i + 3 < trees.length; i += 4) trees[i + 1] += Math.round(raise(trees[i] / 20 + t.cx, trees[i + 2] / 20 + t.cz, trees[i + 1] / 20 + base) * 20);
}

/** Height above the base of the surveyed ground of a tile, on the triangles that are drawn; metres from its middle. */
export function drawn(t: Tile, x: number, z: number): number {
  const u = Math.min(GRID - 1.001, Math.max(0, (x + TILE / 2) / 2 + 0.5)), v = Math.min(GRID - 1.001, Math.max(0, (z + TILE / 2) / 2 + 0.5)), c = Math.floor(u), r = Math.floor(v), f = u - c, g = v - r, k = r * GRID + c, h = t.height;
  return (f + g < 1 ? h[k] + (h[k + 1] - h[k]) * f + (h[k + GRID] - h[k]) * g : h[k + GRID + 1] + (h[k + GRID] - h[k + GRID + 1]) * (1 - f) + (h[k + 1] - h[k + GRID + 1]) * (1 - g)) / 100;
}
