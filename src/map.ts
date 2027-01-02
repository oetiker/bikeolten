/**
 * The town as a map. Near the rider it is painted from the loaded squares (`sheet`), for the whole area there is a picture of water, woods and
 * houses made by tools/town_map.py; streets, border and names are drawn on top, so that they are sharp at every size.
 */
import { ONMAP } from './new-house-plan';
import { Outline } from './border';
import { TILE, type Tile } from './tile';
import type { Box, World } from './world';

type Pen = CanvasRenderingContext2D;
/** What is seen: the point in the middle, pixels of the canvas per metre, size of the canvas, pixels of the canvas per pixel of the page. */
export interface View { x: number; z: number; scale: number; width: number; height: number; ratio: number }

const C = { beyond: '#cfd3c6', land: '#e9e6d5', wood: '#b9cfa0', water: '#7fb3d5', house: '#bca28a', paved: '#f3f0e6', case: '#a99f8d', street: '#ffffff', main: '#f6cf73', walk: '#f0d3c6', way: '#c0a988', rail: '#77716c', tunnel: '#7d878f', border: '#b3303f', ink: '#1d292d' };
/** Kinds of streets from the least important: usual width in metres, fewest pixels, colour, and the pixels per metre from which they show. */
const STREETS: { kinds: string[]; wide: number; least: number; color: string; from: number; bare?: true }[] = [
  { kinds: ['path', 'track', 'footway', 'steps'], wide: 1.8, least: 0.8, color: C.way, from: 0.3, bare: true },
  { kinds: ['service', 'cycleway'], wide: 3.6, least: 0.7, color: C.street, from: 0.22 },
  { kinds: ['pedestrian'], wide: 7, least: 1, color: C.walk, from: 0.2 },
  { kinds: ['residential', 'living_street', 'unclassified'], wide: 6, least: 1, color: C.street, from: 0 },
  { kinds: ['tertiary'], wide: 8, least: 1.7, color: C.street, from: 0 },
  { kinds: ['secondary'], wide: 9, least: 2.2, color: C.main, from: 0 },
  { kinds: ['primary', 'trunk', 'motorway'], wide: 11, least: 2.8, color: C.main, from: 0 },
];
/** Pixels per metre of a sheet, metres of its rim: streets reach over the edge of a square. */
const SHARP = 1.5, RIM = 8;
/** Metres around the communes in which there still is a town. */
const BUILT = 118;
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

const rgb = (hex: string) => 0xff000000 | parseInt(hex.slice(5, 7) + hex.slice(3, 5) + hex.slice(1, 3), 16);
const [LAND, WATER, HOUSE, PAVED] = [C.land, C.water, C.house, C.paved].map(rgb);

function canvas(w: number, h: number): [HTMLCanvasElement, Pen] { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; }

/** A line of points `step` numbers apart, x first and z last. */
function trace(path: Path2D, p: number[], step: number) { path.moveTo(p[0], p[step - 1]); for (let i = step; i < p.length; i += step) path.lineTo(p[i], p[i + step - 1]); }

const square = (i: number, j: number) => (i + 512) * 1024 + j + 512;

interface Named { name: string; p: number[]; long: number; main: boolean }
/** All lines of an area, sorted by what they look like. */
interface Lines { streets: Path2D[]; rails: Path2D; tunnels: Path2D }

export class Atlas {
  private sheets = new Map<Tile, HTMLCanvasElement>();
  private squares = new Map<number, { roads: number[]; rails: number[] }>();
  private all: Lines | null = null; private named: Named[] | null = null; private border: Path2D | null = null; private beyond: Path2D | null = null;
  private outline: Outline | null; private hills: { picture: HTMLCanvasElement; around: boolean } | null = null; // `around`: with the hills around the town
  private picture: ImageBitmap | null = null; private asked: Promise<void> | null = null; private open = false; private done: (() => void) | null = null;

  constructor(private world: World, private root: string) {
    const { data } = world;
    this.outline = data.border ? new Outline(data.border) : null;
    const sort = (p: number[], n: number, kind: 'roads' | 'rails') => {
      let last = -1;
      const enter = (i: number, j: number) => {
        const key = square(i, j); if (key === last) return; last = key;
        let s = this.squares.get(key); if (!s) this.squares.set(key, s = { roads: [], rails: [] }); if (s[kind][s[kind].length - 1] !== n) s[kind].push(n);
      };
      for (let k = 0; k < p.length; k += 3) {
        const i = Math.floor(p[k] / TILE), j = Math.floor(p[k + 2] / TILE), a = p[k] - i * TILE, b = p[k + 2] - j * TILE; enter(i, j);
        if (a < RIM) enter(i - 1, j); else if (a > TILE - RIM) enter(i + 1, j);
        if (b < RIM) enter(i, j - 1); else if (b > TILE - RIM) enter(i, j + 1);
      }
    };
    data.roads.forEach((r, n) => sort(r.p, n, 'roads')); data.rails.forEach((r, n) => sort(r.p, n, 'rails'));
    if (data.border) {
      this.border = new Path2D(); trace(this.border, data.border, 2); this.border.closePath();
      this.beyond = new Path2D(this.border); this.beyond.rect(-1e5, -1e5, 2e5, 2e5);
    }
  }

  private lines(roads: Iterable<number>, rails: Iterable<number>): Lines {
    const { data } = this.world, out: Lines = { streets: STREETS.map(() => new Path2D()), rails: new Path2D(), tunnels: new Path2D() };
    for (const n of rails) trace(out.rails, data.rails[n].p, 3);
    for (const n of roads) { const r = data.roads[n], k = STREETS.findIndex(s => s.kinds.includes(r.k)); trace(r.t ? out.tunnels : out.streets[k < 0 ? 1 : k], r.p, 3); }
    return out;
  }

  /** `scale`: pixels per metre, `ratio`: pixels of the canvas per pixel of the page. The pen draws in metres. */
  private ink(g: Pen, l: Lines, scale: number, ratio: number) {
    const px = ratio / scale, seen = scale / ratio;
    g.lineJoin = 'round'; g.lineCap = 'butt';
    g.strokeStyle = C.tunnel; g.lineWidth = Math.max(1.6 * px, 4); g.setLineDash([Math.max(4 * px, 5), Math.max(3 * px, 4)]); g.stroke(l.tunnels); g.setLineDash([]);
    g.lineCap = 'round';
    STREETS.forEach((s, k) => { if (seen >= s.from && !s.bare && seen > 0.16) { g.lineWidth = Math.max(s.least * px, s.wide) + 1.4 * px; g.strokeStyle = C.case; g.stroke(l.streets[k]); } });
    STREETS.forEach((s, k) => { if (seen >= s.from) { g.lineWidth = Math.max(s.least * px, s.wide); g.strokeStyle = s.color; g.stroke(l.streets[k]); } });
    g.lineCap = 'butt'; g.strokeStyle = C.rail; g.lineWidth = Math.max(px, 1.3); g.stroke(l.rails);
  }

  /** One square at 1.5 pixels a metre; kept as long as the square is loaded. */
  private sheet(t: Tile): HTMLCanvasElement {
    const old = this.sheets.get(t); if (old) return old;
    const { world, outline } = this, core = world.data.core, img = new ImageData(TILE, TILE), data = new Uint32Array(img.data.buffer);
    // Beyond the built area the files call everything solid.
    const void_ = outline && Math.min(...[[0, 0], [TILE, 0], [0, TILE], [TILE, TILE], [TILE / 2, TILE / 2]].map(([a, b]) => outline.distance(t.x0 + a, t.z0 + b))) < 0;
    for (let z = 0; z < TILE; z++) for (let x = 0; x < TILE; x++) {
      const k = z * TILE + x, solid = t.solid[(2 * z + 1) * TILE / 4 + (2 * x + 1 >> 3)] >> (2 * x + 1 & 7) & 1;
      const wet = t.wet[k >> 2] >> (x & 3) * 2, paved = t.road[(2 * z + 1) * TILE / 4 + (2 * x + 1 >> 3)] >> (2 * x + 1 & 7) & 1;
      data[k] = wet & 1 ? WATER : solid ? HOUSE : wet & 2 || paved ? PAVED : LAND;
      if (void_ && solid) { const px = t.x0 + x + 0.5, pz = t.z0 + z + 0.5; if ((px < core[0] || px > core[2] || pz < core[1] || pz > core[3]) && outline.distance(px, pz) < -BUILT) data[k] = LAND; }
    }
    const [small, s] = canvas(TILE, TILE), [c, g] = canvas(TILE * SHARP, TILE * SHARP); s.putImageData(img, 0, 0);
    g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, c.width, c.height); g.scale(SHARP, SHARP);
    const crowns = new Path2D();
    for (let i = 0; i < t.trees.length; i += 4) { const x = t.trees[i] / 20 + TILE / 2, z = t.trees[i + 2] / 20 + TILE / 2, r = Math.max(1.6, t.trees[i + 3] / 100 * 0.28); crowns.moveTo(x + r, z); crowns.arc(x, z, r, 0, 7); }
    g.fillStyle = C.wood; g.globalAlpha = 0.85; g.fill(crowns); g.globalAlpha = 1;
    g.translate(-t.x0, -t.z0);
    const own = this.squares.get(square(t.i, t.j)); if (own) this.ink(g, this.lines(own.roads, own.rails), SHARP, 0.8);
    this.frame(g, 1.2);
    this.sheets.set(t, c); return c;
  }

  /** The border, and a veil over what lies beyond. `px`: metres per pixel. */
  private frame(g: Pen, px: number) {
    if (!this.border || !this.beyond) return;
    g.fillStyle = C.beyond; g.globalAlpha = 0.72; g.fill(this.beyond, 'evenodd'); g.globalAlpha = 1;
    g.lineCap = 'butt'; g.setLineDash([9 * px, 3.5 * px, 2 * px, 3.5 * px]); g.lineWidth = 2 * px; g.strokeStyle = C.border; g.stroke(this.border); g.setLineDash([]);
  }

  /** The surroundings of a point within `reach` metres; the pen draws in metres. Paints at most one new sheet a call. */
  around(g: Pen, x: number, z: number, reach: number) {
    let fresh = 0;
    for (const t of this.sheets.keys()) if (!this.world.loaded.has(t)) this.sheets.delete(t);
    for (const wide of [reach, reach + 60]) // what is seen first, then what comes next
      for (let i = Math.floor((x - wide) / TILE); i <= Math.floor((x + wide) / TILE); i++) for (let j = Math.floor((z - wide) / TILE); j <= Math.floor((z + wide) / TILE); j++) {
        const t = this.world.tile((i + 0.5) * TILE, (j + 0.5) * TILE); if (!t || (!this.sheets.has(t) && fresh++)) continue;
        const c = this.sheet(t); if (wide === reach) g.drawImage(c, t.x0, t.z0, TILE + 0.3, TILE + 0.3); // no gap between two
      }
  }

  /** Fetches the picture of the whole area; it is thrown away again when the map closes, because it takes 50 MB unpacked. When it comes, the newest `done` is called: the map may have been closed and opened again meanwhile. */
  show(done: () => void) {
    const { map } = this.world.data; this.open = true; this.done = done; if (!map || this.picture || this.asked) return;
    this.asked = fetch(this.root + map.file).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); }).then(b => createImageBitmap(b))
      .then(p => { if (this.open) { this.picture = p; this.done?.(); } else p.close(); }).catch(() => { /* streets and names are enough to find the way */ }).finally(() => { this.asked = null; });
  }
  hide() { this.open = false; this.done = null; this.picture?.close(); this.picture = null; }

  /** Where the hills are shown: around a border there is more land than the box of the world. */
  private get ground() {
    const { box, border } = this.world.data, more = border ? 2400 : 0, step = border ? 24 : 16;
    return { x0: box[0] - more, z0: box[1] - more, step, cols: Math.ceil((box[2] - box[0] + 2 * more) / step), rows: Math.ceil((box[3] - box[1] + 2 * more) / step) };
  }

  /** Light from the north-west on the hills, as a transparent picture. */
  private shade(): HTMLCanvasElement {
    const around = !!this.world.array('backHeight'); if (this.hills?.around === around) return this.hills.picture; // once before the hills around the town have come, and once with them
    const { cols, rows, x0, z0, step } = this.ground, [c, g] = canvas(cols, rows), img = g.createImageData(cols, rows), h = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) h[r * cols + i] = this.world.coarse(x0 + (i + 0.5) * step, z0 + (r + 0.5) * step);
    for (let r = 1; r < rows - 1; r++) for (let i = 1; i < cols - 1; i++) {
      const k = r * cols + i, a = (h[k + 1] - h[k - 1] + h[k + cols] - h[k - cols]) / (2 * step), v = Math.max(-1, Math.min(1, a * 1.1)); // rising to the south-east is lit
      img.data.set(v > 0 ? [255, 255, 240, v * 95] : [40, 50, 60, -v * 95], k * 4);
    }
    g.putImageData(img, 0, 0); this.hills = { picture: c, around }; return c;
  }

  /** The large map. */
  draw(g: Pen, v: View) {
    const { world } = this, { data } = world, px = v.ratio / v.scale, box: Box = [v.x - v.width / 2 / v.scale, v.z - v.height / 2 / v.scale, v.x + v.width / 2 / v.scale, v.z + v.height / 2 / v.scale];
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = data.border ? C.land : C.beyond; g.fillRect(0, 0, v.width, v.height);
    g.setTransform(v.scale, 0, 0, v.scale, v.width / 2 - v.x * v.scale, v.height / 2 - v.z * v.scale);
    const [x0, z0, x1, z1] = data.box; g.save(); if (!data.border) { g.beginPath(); g.rect(x0, z0, x1 - x0, z1 - z0); g.clip(); }
    g.fillStyle = C.land; g.fillRect(x0, z0, x1 - x0, z1 - z0); g.imageSmoothingQuality = 'high';
    if (this.picture) g.drawImage(this.picture, x0, z0, this.picture.width * data.map!.step, this.picture.height * data.map!.step);
    else if (!data.map) for (const t of world.loaded) if (t.x0 < box[2] && t.x0 + TILE > box[0] && t.z0 < box[3] && t.z0 + TILE > box[1]) g.drawImage(this.sheet(t), t.x0, t.z0, TILE + 0.3, TILE + 0.3);
    g.fillStyle = C.house; g.beginPath(); for (const p of ONMAP) g.lineTo(...p); g.fill();
    const hills = this.ground; g.drawImage(this.shade(), hills.x0, hills.z0, hills.cols * hills.step, hills.rows * hills.step);
    if (data.map) {
      this.all ??= this.lines(data.roads.keys(), data.rails.keys());
      const under = new Path2D(); for (const [, ...p] of data.map.under) trace(under, p, 2);
      g.strokeStyle = C.tunnel; g.lineWidth = Math.max(1.2 * px, 2); g.setLineDash([Math.max(4 * px, 5), Math.max(3 * px, 4)]); g.stroke(under); g.setLineDash([]);
      this.ink(g, this.all, v.scale, v.ratio);
    }
    this.frame(g, px); g.restore();
  }

  /** Names, most important first; what has no room is left out. `taken`: rectangles that stay free, in pixels; only the names of the two communes go over them. */
  label(g: Pen, v: View, taken: Box[]) {
    const { ratio, scale } = v, seen = scale / ratio, at = (x: number, z: number) => [(x - v.x) * scale + v.width / 2, (z - v.z) * scale + v.height / 2];
    const place = (x: number, y: number, w: number, h: number, first = false) => {
      const b: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (b[0] < 0 || b[1] < 0 || b[2] > v.width || b[3] > v.height || !first && taken.some(t => t[0] < b[2] && t[2] > b[0] && t[1] < b[3] && t[3] > b[1])) return false;
      taken.push(b); return true;
    };
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const write = (text: string, x: number, y: number, color: string) => { g.lineWidth = 3.2 * ratio; g.strokeStyle = '#f7f3e8e0'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); };
    for (const [name, kind, x, z] of this.world.data.map?.names ?? []) {
      const [a, b] = at(x, z), size = { town: 21, beyond: 13, part: seen > 0.5 ? 14 : 12, water: 13 }[kind] * ratio, gap = (kind === 'part' ? seen > 0.3 ? 14 : 5 : 6) * ratio;
      g.font = `${kind === 'beyond' || kind === 'water' ? 'italic ' : ''}${kind === 'town' ? 700 : 600} ${size}px ${FONT}`;
      if (place(a, b, g.measureText(name).width + gap, size + gap, kind === 'town')) write(name, a, b, { town: C.ink, beyond: '#5d6a6c', part: '#465a3f', water: '#24628c' }[kind]);
    }
    if (seen < 0.7) return;
    this.named ??= this.world.data.roads.filter(r => r.n && !r.t).map(r => {
      let long = 0; for (let i = 3; i < r.p.length; i += 3) long += Math.hypot(r.p[i] - r.p[i - 3], r.p[i + 2] - r.p[i - 1]);
      return { name: r.n, p: r.p, long, main: ['primary', 'secondary', 'tertiary'].includes(r.k) };
    }).sort((a, b) => Number(b.main) - Number(a.main) || b.long - a.long);
    const done = new Map<string, [number, number][]>(); g.font = `600 ${11 * ratio}px ${FONT}`;
    for (const { name, p, long } of this.named) {
      const need = name.length * 5.4 * ratio; if (long * scale < need) continue;
      const m = Math.floor(p.length / 6) * 3, [a, b] = at(p[m], p[m + 2]); if (a < 0 || b < 0 || a > v.width || b > v.height || done.get(name)?.some(([x, y]) => Math.hypot(x - a, y - b) < 260 * ratio)) continue;
      // The piece of the line under the text must be nearly straight.
      let i = m, k = m, arc = 0; const width = g.measureText(name).width;
      while (arc * scale < width && (i > 0 || k + 3 < p.length)) { if (i > 0) { arc += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); i -= 3; } if (k + 3 < p.length) { arc += Math.hypot(p[k + 3] - p[k], p[k + 5] - p[k + 2]); k += 3; } }
      const dx = p[k] - p[i], dz = p[k + 2] - p[i + 2], chord = Math.hypot(dx, dz); if (arc * scale < width || chord < arc * 0.97) continue;
      let turn = Math.atan2(dz, dx); if (Math.cos(turn) < 0) turn += Math.PI;
      const [x, y] = at((p[i] + p[k]) / 2, (p[i + 2] + p[k + 2]) / 2), c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn)), h = 14 * ratio;
      if (!place(x, y, width * c + h * s, width * s + h * c)) continue;
      g.save(); g.translate(x, y); g.rotate(turn); write(name, 0, 0, '#3b3a37'); g.restore();
      (done.get(name) ?? done.set(name, []).get(name)!).push([a, b]);
    }
  }
}
