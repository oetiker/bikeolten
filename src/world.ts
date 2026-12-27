/** Loads the generated city files and answers questions about them. */
import { Bores, type Tunnel } from './tunnels';
export interface Road {
  k: string; n: string; w: number; o: number; b: number; l: number; c: number; p: number[];
  /** Width at every point of `p`; `w` is the usual one. */
  wide: number[];
  /** Runs of points [from, to) where a traffic island lies in the middle. */
  gaps?: [number, number][];
  /** 1 + index of the tunnel the road runs through. */
  t?: number;
}
export interface Bridge { k: string; n: string; w: number; p: number[] }
/**
 * A surveyed bridge deck. Heights follow the profile `h` along the direction `o` = [x, z, dx, dz] from `s` in equal steps, `x` is the
 * slope across. `ring` is the outline with 2.6 m over the land at the ends, `top` its surfaces as triangles [kind, x, z, ...] (kinds in
 * src/ground.ts); `open` are the edges with nothing beside them, seen from above with the deck on the left.
 */
export interface Deck {
  k: 'road' | 'rail' | 'alte'; n: string; o: [number, number, number, number]; s: number; step: number; h: number[]; x: number;
  ring: number[]; top: [kind: number, triangles: number[]][]; open: number[][]; land: number[][]; rim: number; thick: number; piers: number[][]; roof: [number, number] | null;
}
export type Find = [name: string, text: string, x: number, y: number, z: number];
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
  /** Several houses behind one wall, from left to right. */
/** On an entry for a single wall: the house it belongs to. */
  of?: number;
  parts?: [metres: number, wall: number, look: Look][];
}
export interface CityData {
  x0: number; z0: number; cols: number; rows: number; step: number; base: number;
  mask: number; maskCols: number; maskRows: number;
  back: { x0: number; z0: number; n: number; step: number };
  arrays: Record<string, [offset: number, size: number, type: 'u1' | 'u2' | 'i2']>;
  buildings: [wall: number, roof: number, style: number, front: number, look?: Look][];
  roads: Road[]; rails: { m: number; p: number[] }[]; bridges: Bridge[]; decks: Deck[]; tunnels?: Tunnel[];
  objects: Record<string, number[][]>;
  signs: [string, number, number, number, number][];
  finds: Find[]; castle: [number, number];
}

interface DeckSegment { ax: number; az: number; ay: number; dx: number; dz: number; dy: number; len: number; half: number }

const BIN = 24;

/** Whether a point lies in a closed outline [x, z, ...]. */
function within(p: number[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  return hit;
}

export class World {
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  private dem: Uint16Array;
  private solid: Uint8Array;
  private decks = new Map<string, DeckSegment[]>();
  private plates = new Map<string, Deck[]>();
  private water: Uint8ClampedArray;
  private names = new Map<string, [number, number, string, number][]>();
  readonly bores: Bores;

  private constructor(readonly data: CityData, private blob: ArrayBuffer, readonly maskA: ImageBitmap, readonly maskB: ImageBitmap, readonly aerial: ImageBitmap) {
    this.dem = this.array('dem') as Uint16Array;
    this.solid = this.array('solid') as Uint8Array;
    this.minX = data.x0; this.maxX = data.x0 + data.cols * data.step;
    this.minZ = data.z0; this.maxZ = data.z0 + data.rows * data.step;
    const canvas = new OffscreenCanvas(data.maskCols / 2, data.maskRows / 2);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(maskB, 0, 0, canvas.width, canvas.height);
    this.water = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    this.bores = new Bores(data.tunnels ?? [], this.minX, this.minZ, this.maxX, this.maxZ, (x, z) => this.terrain(x, z));
    for (const b of data.bridges) if (b.k !== 'rail') this.addDeck(b);
    for (const d of data.decks) this.addPlate(d);
    const named = data.decks.filter(d => d.k === 'alte').map(d => ({ n: d.n, p: d.h.flatMap((h, i) => [d.o[0] + d.o[2] * (d.s + i * d.step), h, d.o[1] + d.o[3] * (d.s + i * d.step)]) }));
    for (const r of [...data.roads, ...data.bridges, ...named]) if (r.n) for (let i = 0; i < r.p.length; i += 6) {
      const key = this.bin(r.p[i], r.p[i + 2]);
      let list = this.names.get(key);
      if (!list) this.names.set(key, list = []);
      list.push([r.p[i], r.p[i + 2], r.n, r.p[i + 1]]);
    }
  }

  static async load(progress: (share: number) => void): Promise<World> {
    const root = import.meta.env.BASE_URL + 'world/';
    let done = 0;
    const get = async (name: string) => {
      const r = await fetch(root + name);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r;
    };
    const step = <T>(p: Promise<T>) => p.then(v => { progress(++done / 5); return v; });
    const image = async (name: string) =>
      createImageBitmap(await (await get(name)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const unpack = async () => {
      const buffer = await (await get('city.bin')).arrayBuffer();
      const head = new Uint8Array(buffer, 0, 2);
      if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer; // a server already unpacked it
      return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    };
    const [data, blob, a, b, aerial] = await Promise.all([
      step(get('city.json').then(r => r.json() as Promise<CityData>)), step(unpack()),
      step(image('ground-a.png')), step(image('ground-b.png')), step(image('aerial.jpg')),
    ]);
    return new World(data, blob, a, b, aerial);
  }

  array(name: string): Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Int16Array<ArrayBuffer> {
    const [offset, size, type] = this.data.arrays[name];
    if (type === 'u1') return new Uint8Array(this.blob, offset, size);
    return type === 'u2' ? new Uint16Array(this.blob, offset, size) : new Int16Array(this.blob, offset, size);
  }

  sample(col: number, row: number): number {
    const { cols, rows, base } = this.data;
    const c = Math.min(cols - 1, Math.max(0, col)), r = Math.min(rows - 1, Math.max(0, row));
    return base + this.dem[r * cols + c] / 100;
  }

  terrain(x: number, z: number): number {
    const pad = this.bores.ground(x, z); if (pad !== null) return pad;
    const { step, x0, z0 } = this.data;
    const u = (x - x0) / step - 0.5, v = (z - z0) / step - 0.5;
    const c = Math.floor(u), r = Math.floor(v), fx = u - c, fz = v - r;
    return (this.sample(c, r) * (1 - fx) + this.sample(c + 1, r) * fx) * (1 - fz)
      + (this.sample(c, r + 1) * (1 - fx) + this.sample(c + 1, r + 1) * fx) * fz;
  }

  private bin(x: number, z: number) { return Math.floor(x / BIN) + ',' + Math.floor(z / BIN); }

  private addDeck(b: Bridge) {
    for (let i = 0; i + 5 < b.p.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = b.p.slice(i, i + 6);
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const seg = { ax, az, ay, dx: (bx - ax) / len, dz: (bz - az) / len, dy: (by - ay) / len, len, half: b.w / 2 };
      const reach = seg.half + 1;
      const keys = new Set<string>();
      for (let x = Math.min(ax, bx) - reach; x < Math.max(ax, bx) + reach + BIN; x += BIN)
        for (let z = Math.min(az, bz) - reach; z < Math.max(az, bz) + reach + BIN; z += BIN) keys.add(this.bin(x, z));
      for (const key of keys) (this.decks.get(key) ?? this.decks.set(key, []).get(key)!).push(seg);
    }
  }

  private addPlate(d: Deck) {
    const xs = d.ring.filter((_, i) => !(i & 1)), zs = d.ring.filter((_, i) => i & 1), cell = (v: number) => Math.floor(v / BIN);
    for (let i = cell(Math.min(...xs)); i <= cell(Math.max(...xs)); i++) for (let j = cell(Math.min(...zs)); j <= cell(Math.max(...zs)); j++) {
      const key = i + ',' + j; (this.plates.get(key) ?? this.plates.set(key, []).get(key)!).push(d);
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
    const list = this.decks.get(this.bin(x, z));
    let best: number | null = null;
    if (list) for (const s of list) {
      const rx = x - s.ax, rz = z - s.az, along = rx * s.dx + rz * s.dz;
      if (along < -0.6 || along > s.len + 0.6 || Math.abs(rx * s.dz - rz * s.dx) > s.half) continue;
      const h = s.ay + s.dy * along;
      if (h <= limit && (best === null || h > best)) best = h;
    }
    for (const d of this.plates.get(this.bin(x, z)) ?? []) {
      const h = this.level(d, x, z);
      if (h <= limit && (best === null || h > best) && within(d.ring, x, z)) best = h;
    }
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
    const wall = this.bores.wall(x, z, y); if (wall !== null) return wall;
    const { mask, maskCols, maskRows, x0, z0 } = this.data;
    const c = Math.floor((x - x0) / mask), r = Math.floor((z - z0) / mask);
    if (c < 0 || r < 0 || c >= maskCols || r >= maskRows) return true;
    return (this.solid[r * Math.ceil(maskCols / 8) + (c >> 3)] >> (c & 7) & 1) === 1;
  }

  inWater(x: number, z: number): boolean {
    const w = this.data.maskCols / 2;
    const c = Math.floor((x - this.data.x0)), r = Math.floor((z - this.data.z0));
    return c >= 0 && r >= 0 && c < w && r < this.data.maskRows / 2 && this.water[(r * w + c) * 4 + 2] > 140;
  }

  /** Whether the ground is paved with cobbles there. */
  cobbled(x: number, z: number): boolean {
    const w = this.data.maskCols / 2, c = Math.floor(x - this.data.x0), r = Math.floor(z - this.data.z0);
    return c >= 0 && r >= 0 && c < w && r < this.data.maskRows / 2 && this.water[(r * w + c) * 4 + 1] > 128;
  }

  street(x: number, z: number, y?: number): string {
    let best = 18, name = '';
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const [px, pz, n, py] of this.names.get(this.bin(x + i * BIN, z + j * BIN)) ?? []) {
        if (y !== undefined && Math.abs(py - y) > 5) continue; // above or below a tunnel
        const d = Math.hypot(px - x, pz - z);
        if (d < best) { best = d; name = n; }
      }
    return name;
  }

  /** Nearest rideable road point, with the direction of the road there; a road in a tunnel only for a height y down there. */
  nearestRoad(x: number, z: number, y?: number): { x: number; y: number; z: number; heading: number } {
    let best = Infinity, hit = { x, y: this.terrain(x, z), z, heading: 0 };
    for (const r of this.data.roads) {
      if (r.k === 'steps' || (r.t && y === undefined)) continue;
      for (let i = 0; i + 5 < r.p.length; i += 3) {
        const px = r.p[i], pz = r.p[i + 2], d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < best && (y === undefined || Math.abs(r.p[i + 1] - y) < 4) && this.inside(px, pz, 30) && !this.blocked(px, pz, r.p[i + 1]) && !(this.inWater(px, pz) && this.deck(px, pz, r.p[i + 1] + 0.5) === null)) {
          best = d;
          hit = { x: px, y: r.p[i + 1], z: pz, heading: Math.atan2(r.p[i + 3] - px, r.p[i + 5] - pz) };
        }
      }
    }
    return hit;
  }

  inside(x: number, z: number, margin: number): boolean {
    return x > this.minX + margin && x < this.maxX - margin && z > this.minZ + margin && z < this.maxZ - margin;
  }
}
