/** The town: what is global from town.bin, and the squares that are loaded. Answers questions about both; places without a square are answered coarsely. */
import { Border } from './border';
import { openForecourts } from './church-roofs';
import { guard } from './landmarks';
import { lengthen } from './lists';
import { guardStatue } from './toulouse';
import { WADE, bath, bathFloor, guardBath } from './badi-plan';
import { guardHall, hallFloor, moveFootway } from './stadthalle-plan';
import { groundsFloor, guardGrounds } from './kleinholz-plan';
import { guardZementi } from './zementi-plan';
import { guardKleinholz } from './kleinholz-house-plan';
import { arcadeFloor, guardHpsz } from './hpsz-house-plan';
import { guardNewHouse, lotFloor } from './new-house-plan';
import { guardSchoolYard, yardFloor } from './hpsz-yard-plan';
import { guardGardens } from './gardens-plan';
import { Pavement, raiseThings } from './pavement';
import { guardTrack, moveFind, onSite as onTrack, trackFloor } from './pumptrack-plan';
import { guardPlay, liftPlay, playFloor } from './saeli-plan';
import { guardStops } from './bus-stops-plan';
import { TILE, type Tile } from './tile';
import type { Arrays, TownFile } from './tile-worker';
import type { Mouth } from './mouths';
import { Bores, type Tunnel } from './tunnels';
import { portalWall } from './portals';
import { linkDepth } from './hammer';
import { terrace, terraceWall } from './school-terrace';
import { guardFurniture, quayFloor, thingWall } from './things';
import { guardStation, stationDeck, stationWall } from './trimbach-station';
import { bankLevel, bridgeTile, bridgeWall } from './woodbridge';
export interface Road {
  k: string; n: string; w: number; o: number; b: number; l: number; c: number; p: number[];
  /** Width at every point of `p`; `w` is the usual one. */
  wide: number[];
  /** Runs of points [from, to) where a traffic island lies in the middle. */
  gaps?: [number, number][];
  /** 1 + index of the tunnel the road runs through. */
  t?: number;
  /** Runs through the link below the station Hammer: a way like others, but not for a look from above. */
  below?: boolean;
}
export interface Bridge { k: string; n: string; w: number; p: number[] }
/**
 * A surveyed bridge deck. Heights follow the profile `h` along the direction `o` = [x, z, dx, dz] from `s` in equal steps, `x` is the
 * slope across. `ring` is the outline with 2.6 m over the land at the ends, `top` its surfaces as triangles [kind, x, z, ...] (kinds in
 * src/ground.ts); `open` are the edges with nothing beside them, seen from above with the deck on the left, `seam` those to the next
 * piece of the same bridge.
 */
export interface Deck {
  k: 'road' | 'rail' | 'alte'; n: string; o: [number, number, number, number]; s: number; step: number; h: number[]; x: number;
  ring: number[]; top: [kind: number, triangles: number[]][]; open: number[][]; land: number[][]; seam?: number[][]; rim: number; thick: number; piers: number[][]; roof: [number, number] | null;
  /** Drawn by another file than src/street.ts. */
  own?: 1;
}
/** `tour`: 1 for the finds of the great tour, missing for those of the first round. */
export type Find = [name: string, text: string, x: number, y: number, z: number, tour?: number];
/** A front as seen in street photos; colours are 0xRRGGBB or -1 for none, ground is 0 windows, 1 shop, 2 arches. */
export type Look = [storeys: number, bay: number, window: number, ground: number, shutter: number, frame: number, base: number, detail?: Detail];
/** Present on fronts that are built as real geometry (src/facade.ts); see "detail" in tools/facades.json. */
export interface Detail {
  joinery?: number; door?: number; soffit?: number;
  /** Height of the upper windows in metres. */
  height?: number;
  /** Iron rails in front of the first-floor windows. */
  rail?: boolean;
  /** Ground floor from left to right as seen from the street, for example "door window shop:4.5". */
  plan?: string;
  /** Upper windows read one by one, "middle from the left/middle below the eaves/width/height", then n: no shutters, l: one on the left, r: one on the right, c: closed, g: a gate in the colour of the door; b: a lintel curved upwards, also together with n or l. */
  windows?: string;
  /** Balconies, "from/to/floor below the eaves/depth", then /p: a solid parapet in the colour of the wall instead of iron bars. */
  balconies?: string;
  /** Pillars in the colour of the window frames, "middle/top below the eaves/foot below the eaves/width/depth". Only with `windows`. */
  posts?: string;
  /** Wall of field stones: 1 all over, 2 in patches where the plaster has come off. */
  rubble?: 1 | 2;
  /** Several houses behind one wall On an entry for a single wall: the house it belongs to. */
  of?: number;
  parts?: [metres: number, wall: number, look: Look][];
}
export type Box = [minX: number, minZ: number, maxX: number, maxZ: number];
export interface CityData {
  base: number; step: number; mask: number;
  /** All of the world, and the area of the first version. */
  box: Box; core: Box;
  tiles: [i: number, j: number][]; houses: number;
  /** Tiles below and beside what is built once for the whole town: needed before the start. Without it those of `core`. */
  first?: [i: number, j: number][];
  far: { x0: number; z0: number; cols: number; rows: number; step: number };
  back: { x0: number; z0: number; n: number; step: number };
  roads: Road[]; rails: { m: number; p: number[] }[]; bridges: Bridge[]; decks: Deck[]; tunnels?: Tunnel[]; mouths?: Mouth[];
  finds: Find[]; castle: [number, number];
  /** Border of the communes and where the bike stops, as rings [x, z, ...]; what the map needs. See tools/town_map.py. */
  border?: number[]; edge?: number[];
  map?: { file: string; step: number; names: [name: string, kind: 'town' | 'beyond' | 'part' | 'water', x: number, z: number][]; under: [kind: 'rail' | 'road', ...line: number[]][] };
}

interface DeckSegment { ax: number; az: number; ay: number; dx: number; dz: number; dy: number; len: number; half: number }

/** Samples of the heights in a row of a tile, and of the collision bits. */
const GRID = TILE / 2 + 3, BITS = TILE * 2;
const BIN = 24, WIDE = 32;

/** A grid of numbers over the world with a margin; points outside belong to no cell. */
class Cells {
  readonly cols: number; readonly count: number; private x: number; private z: number; private rows: number;
  constructor(box: Box, readonly size: number) {
    this.x = Math.floor(box[0] / size) - 4; this.z = Math.floor(box[1] / size) - 4;
    this.cols = Math.floor(box[2] / size) + 5 - this.x; this.rows = Math.floor(box[3] / size) + 5 - this.z; this.count = this.cols * this.rows;
  }
  /** Number of the cell `di`, `dj` cells beside a point, or -1. */
  at(x: number, z: number, di = 0, dj = 0): number {
    const i = Math.floor(x / this.size) - this.x + di, j = Math.floor(z / this.size) - this.z + dj;
    return i >= 0 && j >= 0 && i < this.cols && j < this.rows ? j * this.cols + i : -1;
  }
}

/** Points sorted into cells: those of cell c are list[first[c]] to list[first[c + 1] - 1], in the order they came. */
class Sorted {
  readonly first: Int32Array; readonly list: Int32Array;
  constructor(count: number, cell: number[]) {
    this.first = new Int32Array(count + 1); for (const c of cell) if (c >= 0) this.first[c + 1]++;
    for (let i = 0; i < count; i++) this.first[i + 1] += this.first[i];
    const next = this.first.slice(); this.list = new Int32Array(this.first[count]);
    cell.forEach((c, i) => { if (c >= 0) this.list[next[c]++] = i; });
  }
}

/** Whether a point lies in a closed outline [x, z, ...]. */
function within(p: number[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  return hit;
}

/** A value between the samples of a grid; beyond its edge the last one counts. */
function between(h: ArrayLike<number>, cols: number, rows: number, u: number, v: number): number {
  const c = Math.floor(u), r = Math.floor(v), fx = u - c, fz = v - r, a = Math.min(cols - 1, Math.max(0, c)), b = Math.min(cols - 1, Math.max(0, c + 1)), t = Math.min(rows - 1, Math.max(0, r)) * cols, l = Math.min(rows - 1, Math.max(0, r + 1)) * cols;
  return (h[t + a] * (1 - fx) + h[t + b] * fx) * (1 - fz) + (h[l + a] * (1 - fx) + h[l + b] * fx) * fz;
}

export class World {
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly data: CityData;
  readonly bores: Bores;
  readonly border: Border;
  /** Coarse picture from the air, 8 m a pixel, over the grid of `data.far`. */
  readonly farAerial: ImageBitmap | null;
  /** All tiles that are unpacked, in the order they came. */
  readonly loaded = new Set<Tile>();
  private arrays: Arrays; private farHeight: Uint16Array; private backHeight?: Uint16Array;
  // Tiles by place: looked up thousands of times a frame.
  private gi: number; private gj: number; private gw: number; private gh: number; private grid: (Tile | undefined)[]; private known: Uint8Array;
  private bins: Cells; private decks: (DeckSegment[] | undefined)[]; private plates: (Deck[] | undefined)[];
  private names: Sorted; private named: { x: Float32Array; y: Float32Array; z: Float32Array; n: string[] };
  private wide: Cells; private points: Sorted; private pointRoad: Int32Array; private pointAt: Int32Array;

  constructor(town: TownFile) {
    const { lists } = town.arrays, data = this.data = (lists ? lengthen(town.head, lists as Uint8Array) : town.head) as CityData; moveFind(data.finds); moveFootway(data.roads); this.arrays = town.arrays; delete town.arrays.lists; this.farAerial = town.aerial;
    this.farHeight = this.array('farHeight') as Uint16Array; this.backHeight = this.array('backHeight') as Uint16Array | undefined;
    [this.minX, this.minZ, this.maxX, this.maxZ] = data.box; this.border = new Border(data.edge, data.box);
    const is = data.tiles.map(t => t[0]), js = data.tiles.map(t => t[1]);
    this.gi = Math.min(...is); this.gj = Math.min(...js); this.gw = Math.max(...is) + 1 - this.gi; this.gh = Math.max(...js) + 1 - this.gj;
    this.grid = new Array<Tile | undefined>(this.gw * this.gh).fill(undefined); this.known = new Uint8Array(this.gw * this.gh);
    for (const [i, j] of data.tiles) this.known[(j - this.gj) * this.gw + i - this.gi] = 1;
    for (const r of data.roads) if (r.t && data.tunnels?.[r.t - 1].open) { delete r.t; r.below = true; }
    this.bores = new Bores(data.tunnels ?? [], this.minX, this.minZ, (x, z) => this.terrain(x, z));
    this.bins = new Cells(data.box, BIN); this.decks = new Array(this.bins.count).fill(undefined); this.plates = new Array(this.bins.count).fill(undefined);
    for (const b of data.bridges) if (b.k !== 'rail') this.addDeck(b);
    for (const d of data.decks) this.addPlate(d);
    ({ names: this.names, named: this.named } = this.listNames()); ({ wide: this.wide, points: this.points, pointRoad: this.pointRoad, pointAt: this.pointAt } = this.listPoints());
  }

  // Lists for building stand in functions of their own: what the constructor makes beside a function that stays is never freed.
  private listNames() {
    const { data } = this;
    const alte = data.decks.filter(d => d.k === 'alte').map(d => ({ n: d.n, p: d.h.flatMap((h, i) => [d.o[0] + d.o[2] * (d.s + i * d.step), h, d.o[1] + d.o[3] * (d.s + i * d.step)]) }));
    const x: number[] = [], y: number[] = [], z: number[] = [], n: string[] = [];
    for (const r of [...data.roads, ...data.bridges, ...alte]) if (r.n) for (let i = 0; i < r.p.length; i += 6) { x.push(r.p[i]); y.push(r.p[i + 1]); z.push(r.p[i + 2]); n.push(r.n); }
    return { named: { x: Float32Array.from(x), y: Float32Array.from(y), z: Float32Array.from(z), n }, names: new Sorted(this.bins.count, x.map((v, i) => this.bins.at(v, z[i]))) };
  }

  private listPoints() {
    const { data } = this, wide = new Cells(data.box, WIDE);
    // Points where one can be put on the street; the last one of a line has no direction.
    const road: number[] = [], at: number[] = [], cell: number[] = [];
    data.roads.forEach((r, k) => { if (r.k !== 'steps') for (let i = 0; i + 5 < r.p.length; i += 3) if (this.rideable(r.p[i], r.p[i + 2], 30)) { road.push(k); at.push(i); cell.push(wide.at(r.p[i], r.p[i + 2])); } });
    return { wide, pointRoad: Int32Array.from(road), pointAt: Int32Array.from(at), points: new Sorted(wide.count, cell) };
  }

  /** An array of town.bin. */
  array(name: string) { return this.arrays[name]; }
  /** Takes hills.bin, which comes after the start. */
  hills(file: TownFile) { Object.assign(this.arrays, file.arrays); this.backHeight = this.array('backHeight') as Uint16Array; }

  private place(x: number, z: number): number {
    const i = Math.floor(x / TILE) - this.gi, j = Math.floor(z / TILE) - this.gj;
    return i >= 0 && j >= 0 && i < this.gw && j < this.gh ? j * this.gw + i : -1;
  }
  /** The unpacked tile at a point. */
  tile(x: number, z: number): Tile | undefined { const k = this.place(x, z); return k < 0 ? undefined : this.grid[k]; }
  /** Whether the world has a tile there, loaded or not. */
  exists(x: number, z: number): boolean { const k = this.place(x, z); return k >= 0 && this.known[k] === 1; }
  /** Whether nothing is missing there: the tile is unpacked, or there is none at all. */
  ready(x: number, z: number): boolean { const k = this.place(x, z); return k < 0 || this.known[k] === 0 || this.grid[k] !== undefined; }
  put(t: Tile) { this.grid[(t.j - this.gj) * this.gw + t.i - this.gi] = t; this.loaded.add(t); guard(t); guardStatue(t); guardStation(t, this); guardBath(t, this.data.base); guardTrack(t, this.data.base, this.surveyed); guardHall(t, this.data.base, this.surveyed); guardZementi(t, this.data.base); guardGrounds(t, this.data.base); guardKleinholz(t); guardHpsz(t, this.data.base); guardNewHouse(t, this.data.base); guardSchoolYard(t, this.data.base); guardGardens(t); guardPlay(t, this.data.base); guardStops(t); guardFurniture(t, this.data.roads); openForecourts(t); bridgeTile(t, this.surveyed); this.pave(t); liftPlay(t); }
  /** First point of the kerbs around each tile in `rim`, by the tile. */
  private rims?: Map<string, [from: number, to: number]>;
  /** Raises the pavements of a tile, and what stands on them. */
  private pave(t: Tile) {
    if (t.pavement) return; const { bores, surveyed } = this, { base, decks } = this.data, { cx, cz } = t, rim = this.array('rim') as Int16Array | undefined, count = this.array('rimAt');
    if (!this.rims) { this.rims = new Map(); let at = 0; if (rim && count) this.data.tiles.forEach(([i, j], n) => this.rims!.set(i + ',' + j, [at, at += count[n]])); }
    const own = this.rims.get(t.i + ',' + t.j), beside = own && rim ? rim.subarray(own[0] * 4, own[1] * 4) : null;
    const lies = (x: number, z: number, y: number) => Math.abs(surveyed(cx + x, cz + z) - base - y) < 0.35;
    // Streets behind a pavement (a kerb is nearer than they are, but none is on their side), where another floor counts, and around the portals of tunnels, where the ground is cut away.
    const flat = (a: number, b: number, near: number) => { const x = cx + a, z = cz + b; return near > 1 && this.asphalt(x, z) || (bankLevel(x, z, surveyed) ?? bathFloor(x, z) ?? trackFloor(x, z) ?? hallFloor(x, z)) !== null || onTrack(x, z) || bores.touches(x - 3, z - 3, x + 3, z + 3) && (bores.ground(x, z) !== null || bores.trim([[x - 3, z - 3], [x - 3, z + 4], [x + 4, z - 3]]) !== null); };
    t.pavement = new Pavement(t.kerb, beside, lies, flat);
    const close = decks.filter(d => { let near = false; for (let i = 0; i < d.ring.length && !near; i += 2) near = Math.abs(d.ring[i] - cx) < TILE && Math.abs(d.ring[i + 1] - cz) < TILE; return near; });
    const deck = (x: number, z: number, y: number) => close.some(d => Math.abs(this.level(d, cx + x, cz + z) - base - y) < 0.35 && within(d.ring, cx + x, cz + z));
    if (close.length) { let any = false; const p = new Pavement(t.kerb, beside, (x, z, y) => { const on = deck(x, z, y); any ||= on; return on || lies(x, z, y); }, () => false); if (any) t.decking = p; }
    raiseThings(t, base, (x, z, y) => Math.abs(surveyed(x, z) - y) < 0.35 ? this.raise(x, z) : t.decking?.raise(x - cx, z - cz) ?? 0);
  }
  /** How far the pavement lies above the surveyed ground at a point; 0 on streets and wherever nothing is raised. */
  raise(x: number, z: number): number { const t = this.tile(x, z); return t?.pavement?.raise(x - t.cx, z - t.cz) ?? 0; }

  /** The same for whoever stands there at height y, on the ground or on a bridge. */
  kerbstep(x: number, z: number, y: number): number {
    const t = this.tile(x, z); if (!t?.pavement) return 0; const d = t.decking ? this.deck(x, z, y + 1.2) : null;
    return d !== null && d > this.terrain(x, z) ? t.decking!.raise(x - t.cx, z - t.cz) : t.pavement.raise(x - t.cx, z - t.cz);
  }

  drop(t: Tile) { this.grid[(t.j - this.gj) * this.gw + t.i - this.gi] = undefined; this.loaded.delete(t); }

  /** Between the samples of a tile, also a little beside it: the grid has a rim. */
  private fine(t: Tile, x: number, z: number): number {
    const u = (x - t.x0) / 2 - 0.5, v = (z - t.z0) / 2 - 0.5, c = Math.floor(u), r = Math.floor(v), fx = u - c, fz = v - r, k = (r + 1) * GRID + c + 1, h = t.height, base = this.data.base;
    return ((base + h[k] / 100) * (1 - fx) + (base + h[k + 1] / 100) * fx) * (1 - fz) + ((base + h[k + GRID] / 100) * (1 - fx) + (base + h[k + GRID + 1] / 100) * fx) * fz;
  }

  terrain(x: number, z: number): number {
    return this.bores.ground(x, z) ?? bankLevel(x, z, this.surveyed) ?? bathFloor(x, z) ?? trackFloor(x, z) ?? hallFloor(x, z) ?? groundsFloor(x, z) ?? playFloor(x, z) ?? arcadeFloor(x, z, this) ?? lotFloor(x, z) ?? yardFloor(x, z) ?? this.surveyed(x, z) + this.raise(x, z);
  }
  /** The ground between the surveyed heights, without what is corrected at tunnels and at the Alte Brücke. */
  surveyed = (x: number, z: number): number => {
    const t = this.tile(x, z); if (t) return this.fine(t, x, z);
    // The rim of a neighbour reaches one metre before and three behind its square.
    const a = x - Math.floor(x / TILE) * TILE, b = z - Math.floor(z / TILE) * TILE, dx = a < 3 ? -4 : a >= TILE - 1 ? 2 : 0, dz = b < 3 ? -4 : b >= TILE - 1 ? 2 : 0;
    if (dx || dz) { const n = (dx ? this.tile(x + dx, z) : undefined) ?? (dz ? this.tile(x, z + dz) : undefined) ?? (dx && dz ? this.tile(x + dx, z + dz) : undefined); if (n) return this.fine(n, x, z); }
    return this.coarse(x, z);
  };

  /** The coarse surface; outside of it the hills. */
  coarse(x: number, z: number): number {
    const { x0, z0, cols, rows, step } = this.data.far, u = (x - x0) / step - 0.5, v = (z - z0) / step - 0.5;
    if (u >= -0.5 && v >= -0.5 && u <= cols - 0.5 && v <= rows - 0.5) return this.data.base + between(this.farHeight, cols, rows, u, v) / 100;
    // Until the hills are there the edge goes on.
    const b = this.data.back; if (!this.backHeight) return this.data.base + between(this.farHeight, cols, rows, u, v) / 100;
    return between(this.backHeight, b.n, b.n, (x - b.x0) / b.step - 0.5, (z - b.z0) / b.step - 0.5);
  }

  private addDeck(b: Bridge) {
    for (let i = 0; i + 5 < b.p.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = b.p.slice(i, i + 6);
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const seg = { ax, az, ay, dx: (bx - ax) / len, dz: (bz - az) / len, dy: (by - ay) / len, len, half: b.w / 2 };
      const reach = seg.half + 1;
      const keys = new Set<number>();
      for (let x = Math.min(ax, bx) - reach; x < Math.max(ax, bx) + reach + BIN; x += BIN)
        for (let z = Math.min(az, bz) - reach; z < Math.max(az, bz) + reach + BIN; z += BIN) keys.add(this.bins.at(x, z));
      for (const key of keys) if (key >= 0) (this.decks[key] ??= []).push(seg);
    }
  }

  private addPlate(d: Deck) {
    const xs = d.ring.filter((_, i) => !(i & 1)), zs = d.ring.filter((_, i) => i & 1), cell = (v: number) => Math.floor(v / BIN);
    for (let i = cell(Math.min(...xs)); i <= cell(Math.max(...xs)); i++) for (let j = cell(Math.min(...zs)); j <= cell(Math.max(...zs)); j++) {
      const key = this.bins.at((i + 0.5) * BIN, (j + 0.5) * BIN); if (key >= 0) (this.plates[key] ??= []).push(d);
    }
  }

  /** Height of a deck's surface at a point, also beside it. */
  level(d: Deck, x: number, z: number): number {
    const rx = x - d.o[0], rz = z - d.o[1], u = (rx * d.o[2] + rz * d.o[3] - d.s) / d.step;
    const i = Math.max(0, Math.min(d.h.length - 2, Math.floor(u))), f = Math.max(0, Math.min(1, u - i));
    return d.h[i] + (d.h[i + 1] - d.h[i]) * f - d.x * (rz * d.o[2] - rx * d.o[3]);
  }

  /** Height of the highest bridge deck at a point that is not above `limit`, or null. */
  deck(x: number, z: number, limit = Infinity): number | null {
    const key = this.bins.at(x, z), list = this.decks[key], plates = this.plates[key];
    let best: number | null = null;
    if (list) for (const s of list) {
      const rx = x - s.ax, rz = z - s.az, along = rx * s.dx + rz * s.dz;
      if (along < -0.6 || along > s.len + 0.6 || Math.abs(rx * s.dz - rz * s.dx) > s.half) continue;
      const h = s.ay + s.dy * along;
      if (h <= limit && (best === null || h > best)) best = h;
    }
    if (plates) for (const d of plates) {
      const h = this.level(d, x, z);
      if (h <= limit && (best === null || h > best - 0.1) && within(d.ring, x, z)) { const t = this.tile(x, z), top = h + (t?.decking?.raise(x - t.cx, z - t.cz) ?? 0); if (best === null || top > best) best = top; }
    }
    const school = terrace(x, z, limit); if (school !== null && (best === null || school > best)) best = school;
    const quay = quayFloor(x, z, limit, this.surveyed); if (quay !== null && (best === null || quay > best)) best = quay;
    const stop = stationDeck(x, z); if (stop !== null && stop <= limit && (best === null || stop > best)) best = stop;
    const roof = this.bores.roof(x, z); if (roof !== null && roof <= limit && (best === null || roof > best)) best = roof;
    return best;
  }

  /** Surface under something at height y: a deck if it can stand on it, terrain otherwise. */
  surface(x: number, z: number, y = Infinity): number {
    const floor = this.bores.floor(x, z, y); if (floor !== null) return floor;
    const t = this.terrain(x, z), d = this.deck(x, z, y + 1.2);
    return d !== null && d > t ? d : t;
  }

  /** Whether something stands there; at height y inside a tunnel its walls count and not what is above. */
  blocked(x: number, z: number, y = Infinity): boolean {
    const wall = thingWall(x, z, y) ?? portalWall(x, z, y) ?? terraceWall(x, z, y) ?? bridgeWall(x, z, y) ?? stationWall(x, z, y) ?? this.bores.wall(x, z, y); if (wall !== null) return wall;
    const t = this.tile(x, z); if (!t) return true;
    const c = Math.floor((x - t.x0) * 2), r = Math.floor((z - t.z0) * 2);
    return (t.solid[r * (BITS / 8) + (c >> 3)] >> (c & 7) & 1) === 1;
  }

  /** `y` where something at that height is in the link below the station Hammer, else Infinity. Cyclists and walkers there ask `blocked` with it. */
  depth(x: number, z: number, y: number): number { return this.bores.link ? linkDepth(x, z, y) : Infinity; }

  /** Water too deep to ride in; the bath knows its pools to a quarter of a metre. */
  inWater(x: number, z: number): boolean { const k = bath(x, z); return k ? k > 1 && k !== WADE : (this.wet(x, z) & 1) === 1; }
  /** Any water, also what the bike may ride through: nobody walks or drives there. */
  soaked(x: number, z: number): boolean { return bath(x, z) === WADE || this.inWater(x, z); }
  /** Whether the ground is paved with cobbles there. */
  cobbled(x: number, z: number): boolean { return (this.wet(x, z) & 2) === 2; }
  private wet(x: number, z: number): number { const t = this.tile(x, z); if (!t) return 0; const c = Math.floor(x - t.x0); return t.wet[(Math.floor(z - t.z0) * TILE + c) >> 2] >> (c & 3) * 2 & 3; }
  /** Whether the picture of the ground shows asphalt there. */
  asphalt(x: number, z: number): boolean { const t = this.tile(x, z); if (!t) return false; const c = Math.floor((x - t.x0) * 2); return (t.road[Math.floor((z - t.z0) * 2) * (BITS / 8) + (c >> 3)] >> (c & 7) & 1) === 1; }

  street(x: number, z: number, y?: number): string {
    const { names, named } = this; let best = 18, name = '';
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.bins.at(x, z, i, j); if (c < 0) continue;
      for (let q = names.first[c]; q < names.first[c + 1]; q++) {
        const k = names.list[q]; if (y !== undefined && Math.abs(named.y[k] - y) > 4) continue; // above or below a tunnel
        const d = Math.hypot(named.x[k] - x, named.z[k] - z);
        if (d < best) { best = d; name = named.n[k]; }
      }
    }
    return name;
  }

  /** Nearest rideable road point, with the direction of the road there; a road in a tunnel only for a height y down there. `far`: also where nothing is loaded yet. */
  nearestRoad(x: number, z: number, y?: number, far = false): { x: number; y: number; z: number; heading: number } {
    const { points, pointRoad, pointAt, wide } = this, { roads } = this.data; let best = Infinity, hit = -1;
    const look = (di: number, dj: number) => {
      const c = wide.at(x, z, di, dj); if (c < 0) return;
      for (let q = points.first[c]; q < points.first[c + 1]; q++) {
        const k = points.list[q], r = roads[pointRoad[k]], i = pointAt[k]; if (y === undefined && (r.t || r.below && this.bores.ceiling(r.p[i], r.p[i + 2], r.p[i + 1]) < Infinity)) continue;
        const px = r.p[i], py = r.p[i + 1], pz = r.p[i + 2], d = (px - x) ** 2 + (pz - z) ** 2;
        // Of two at the same distance the first one in the list of streets counts.
        if ((d < best || (d === best && k < hit)) && (y === undefined || Math.abs(py - y) < 4) && (far && !this.tile(px, pz) || !this.blocked(px, pz, py)) && !(this.inWater(px, pz) && this.deck(px, pz, py + 0.5) === null)) { best = d; hit = k; }
      }
    };
    // Rings of cells around the point, until nothing nearer can come.
    const rings = Math.ceil(Math.max(Math.abs(x - this.minX), Math.abs(x - this.maxX), Math.abs(z - this.minZ), Math.abs(z - this.maxZ)) / WIDE) + 1;
    for (let n = 0; n <= rings && ((n - 1) * WIDE) ** 2 * Math.sign(n - 1) <= best; n++) for (let i = -n; i <= n; i++) if (Math.abs(i) === n) for (let j = -n; j <= n; j++) look(i, j); else { look(i, -n); look(i, n); }
    if (hit < 0) return { x, y: this.terrain(x, z), z, heading: 0 };
    const { p } = roads[pointRoad[hit]], i = pointAt[hit];
    return { x: p[i], y: p[i + 1], z: p[i + 2], heading: Math.atan2(p[i + 3] - p[i], p[i + 5] - p[i + 2]) };
  }

  /** From a point to the edge of the nearest way within `reach`: [x, z, height of the way above sea]; at least a hand long, also from a point on the way. Null where there is none. */
  verge(x: number, z: number, reach: number): [number, number, number] | null {
    const { points, pointRoad, pointAt, wide } = this, { roads } = this.data, half = reach + 4, seen: number[] = []; let best = reach, to: [number, number, number] | null = null;
    for (const a of [-half, half]) for (const b of [-half, half]) {
      const c = wide.at(x + a, z + b); if (c < 0 || seen.includes(c)) continue; seen.push(c);
      for (let q = points.first[c]; q < points.first[c + 1]; q++) {
        const k = points.list[q], i = pointAt[k], { p, wide: w, t } = roads[pointRoad[k]]; if (t || Math.abs(p[i] - x) > half + 8 || Math.abs(p[i + 2] - z) > half + 8) continue;
        const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], s = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / (dx * dx + dz * dz || 1)));
        const vx = p[i] + dx * s - x, vz = p[i + 2] + dz * s - z, d = Math.hypot(vx, vz) || 0.01, room = Math.max(0.1, d - w[i / 3] / 2);
        if (room < best) { best = room; to = [vx / d * room, vz / d * room, p[i + 1] + (p[i + 4] - p[i + 1]) * s]; }
      }
    }
    return to;
  }

  /** Whether the bike can get there: like `inside`, but within the border of the communes. */
  rideable(x: number, z: number, margin: number): boolean { return this.inside(x, z, margin) && (!this.data.edge || this.border.room(x, z) > margin - 14); }

  /** Whether a point lies in the box of the world, `margin` metres from its edge. */
  inside(x: number, z: number, margin: number): boolean {
    return x > this.minX + margin && x < this.maxX - margin && z > this.minZ + margin && z < this.maxZ - margin;
  }
}
