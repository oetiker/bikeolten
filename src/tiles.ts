/** Which squares of the town are loaded: fetches them around the rider, hands them to the world and to the layers, and takes them away again. */
import * as THREE from 'three';
import { device, step as note } from './device';
import { breath, inSlices } from './slices';
import { TILE, type Layer, type Tile } from './tile';
import type { Answer, Order, Pictures, TownFile } from './tile-worker';
import { World } from './world';

/** Metres from the rider to the square: loaded when nearer, dropped when further. */
const LOAD = 600, DROP = device.near ? 680 : 800;
const AT_ONCE = 4, RETRY = [1, 3, 9], AHEAD = 6; // requests, seconds, seconds of travel
/** Seconds after which an answer is given up while riding: a request that hangs would keep its place for ever. */
const PATIENCE = 20;
/** Seconds before the further tries at the start: without all its files there is no game. */
const START = [0.5, 1.5, 4];
/** Milliseconds a frame for the pictures of new tiles. */
const BUDGET = 4;
/** Metres around the rider within which everything is drawn before the start; the rest comes while the start page is shown. */
const READY = device.near || 330;
/** Squares below the old town, asked for before town.bin has said which are needed: saves one round trip. */
const TOWN = { i: [-3, 1], j: [-2, 1] };
/** Metres from a point to the nearest of a square. */
const reach = (i: number, j: number, x: number, z: number) => Math.hypot(Math.max(0, i * TILE - x, x - (i + 1) * TILE), Math.max(0, j * TILE - z, z - (j + 1) * TILE));

/** Fetches and unpacks in the background. */
export class Fetcher {
  bytes = 0;
  private workers: Worker[]; private open = new Map<number, (a: Answer) => void>(); private count = 0;
  constructor(private root: string, workers = Math.min(device.workers, Math.max(1, (navigator.hardwareConcurrency || 4) - 1))) {
    this.workers = Array.from({ length: workers }, () => {
      const w = new Worker(new URL('./tile-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Answer>) => { this.bytes += e.data.bytes; this.open.get(e.data.id)?.(e.data); this.open.delete(e.data.id); };
      // It did not even start: whoever waits has to know.
      w.onerror = e => { for (const [id, f] of this.open) f({ id, bytes: 0, error: e.message || 'tile-worker' }); this.open.clear(); };
      return w;
    });
  }
  private ask(file: string, town: boolean, patience?: number, more?: Partial<Order>): Promise<Answer> {
    return new Promise((done, fail) => {
      const id = this.count++; this.open.set(id, a => a.error ? fail(new Error(a.error)) : done(a));
      this.workers[id % this.workers.length].postMessage({ id, town, patience, url: new URL(this.root + file, document.baseURI).href, ...more } satisfies Order);
    });
  }
  async town(): Promise<TownFile> { return (await this.ask('town.bin', true)).town!; }
  /** The town as it looks from afar. */
  async far(): Promise<TownFile> { return (await this.ask('far.bin', true, undefined, { shrink: device.shrink })).town!; }
  /** The hills around it. */
  async hills(): Promise<TownFile> { return (await this.ask('hills.bin', true)).town!; }
  /** `patience`: seconds until it fails; without it as long as the browser waits. */
  async tile(i: number, j: number, patience?: number): Promise<Tile> { return (await this.ask(`t/${i}_${j}.bin`, false, patience, { lean: device.near > 0 })).tile!; }
  /** Unpacks the pictures of the ground of a tile that came without them. */
  async pictures(t: Tile): Promise<Pictures> { return (await this.ask('', false, undefined, { file: t.file!, coarse: device.coarse })).pictures!; }
  /** Unpacks a picture and makes it smaller. Chrome does the latter where it is asked to, and not beside it: with the five surfaces on the page the start of an imitated phone took 0.15 s longer. */
  async smaller(blob: Blob, options: ImageBitmapOptions): Promise<ImageBitmap> { return (await this.ask('', false, undefined, { blob, options })).bitmap!; }
}

/** Asks again when a file does not come. */
async function stubborn<T>(ask: () => Promise<T>): Promise<T> {
  for (const pause of START) try { return await ask(); } catch { await new Promise(f => setTimeout(f, pause * 1000)); }
  return ask();
}

/** For what the game can do without for a while: asks until it comes. */
export async function patient<T>(ask: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) try { return await ask(); } catch { await new Promise(f => setTimeout(f, RETRY[Math.min(n, RETRY.length - 1)] * 1000)); }
}

/** The world with the tiles that are needed before the start: around the place `at`, and those of what is built once for the whole town. */
export async function loadWorld(fetcher: Fetcher, progress: (share: number) => void, at: { x: number; z: number }): Promise<World> {
  const early = new Map<string, Promise<Tile | null>>(); let done = 0, all = 2;
  // Every tile counts twice: when it is here and when the world has taken it, which on a phone takes as long as the files.
  const one = () => progress(++done / all), step = <T>(p: Promise<T>) => p.then(v => { one(); return v; });
  const town = step(stubborn(() => fetcher.town()));
  const near = (i: number, j: number) => reach(i, j, at.x, at.z) < READY || (Math.abs(Math.floor(at.x / TILE) - i) <= 1 && Math.abs(Math.floor(at.z / TILE) - j) <= 1), ci = Math.floor(at.x / TILE), cj = Math.floor(at.z / TILE), wanted = new Set<string>();
  for (let i = TOWN.i[0]; i <= TOWN.i[1]; i++) for (let j = TOWN.j[0]; j <= TOWN.j[1]; j++) wanted.add(i + ',' + j);
  for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) if (near(i, j)) wanted.add(i + ',' + j);
  for (const [i, j] of [...wanted].map(k => k.split(',').map(Number))) { all += 2; early.set(i + ',' + j, step(fetcher.tile(i, j)).catch(() => null)); }
  const world = new World(await town), [x0, z0, x1, z1] = world.data.core;
  const { tiles, first } = world.data, once = first && new Set(first.map(String));
  const need = tiles.filter(([i, j]) => near(i, j) || (once ? once.has(i + ',' + j) : (i + 1) * TILE > x0 && i * TILE < x1 && (j + 1) * TILE > z0 && j * TILE < z1));
  all = 1 + early.size + need.filter(([i, j]) => !early.has(i + ',' + j)).length + need.length;
  const here = await Promise.all(need.map(async ([i, j]) => { const k = i + ',' + j; return await early.get(k) ?? (early.has(k) ? stubborn(() => fetcher.tile(i, j)) : step(stubborn(() => fetcher.tile(i, j)))); }));
  await inSlices(function* () { for (const t of here) { world.put(t); one(); yield; } }());
  return world;
}

/** Phones: walls and roofs are not kept, they come again with the pictures. */
function bare(t: Tile) { t.wallPos = t.roofPos = new Int16Array(0); t.wallInfo = t.wallId = t.roofId = new Uint16Array(0); }

/** Draws a new mesh once without asking whether it is in the picture, so that it reaches the graphics card now and not when the camera turns. */
export function show(mesh: THREE.Mesh) {
  if (!mesh.frustumCulled) return;
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere(); // the corners are given away after the upload (src/device.ts)
  const old = mesh.onAfterRender; mesh.frustumCulled = false;
  mesh.onAfterRender = () => { mesh.frustumCulled = true; mesh.onAfterRender = old; };
}

interface Wait { i: number; j: number; tries: number; at: number }

export class Tiles {
  /** Milliseconds: longest work on tiles in a frame, and longest frame while tiles came in. */
  longest = 0; longestFrame = 0; longestStep = 0;
  /** Called for every tile as soon as it is unpacked, before anything else sees it. */
  onLoad: (t: Tile) => void = () => {};
  /** Phones: called when a tile has got its walls and roofs again, before they are drawn. */
  onPictures: (t: Tile) => void = () => {};
  /** What has to look once at every tile that comes, drawn or not. */
  private arrived: Generator<void>[] = [];
  private attached = new Set<Tile>(); private asked = new Set<number>(); private failed = new Map<number, Wait>();
  private now: { tile: Tile; layer: number; work: Generator<void> } | null = null;
  /** Phones: tiles whose pictures are being unpacked. */
  private painting = new Set<Tile>();
  private clock = 0; private looked = -1; private last = 0; private at = { x: 0, z: 0, dx: 0, dz: 0 }; private order: [number, number][] = []; private busy = false;
  /** A place that is going to be visited, before the rider is there. */
  private goal: { x: number; z: number } | null = null;

  constructor(private world: World, private fetcher: Fetcher, private layers: Layer[], private arrive: ((t: Tile) => Generator<void>)[]) { for (const t of world.loaded) this.greet(t); }

  private greet(t: Tile) { for (const f of this.arrive) this.arrived.push(f(t)); }

  private key(i: number, j: number) { return (i + 512) * 1024 + j + 512; }

  /** Whether the nine squares around a place are drawn. */
  around(x: number, z: number): boolean {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const px = x + a * TILE, pz = z + b * TILE; if (!this.world.ready(px, pz)) return false;
      const t = this.world.tile(px, pz); if (t && !this.attached.has(t)) return false;
    }
    return true;
  }

  /** Whether everything near a place is drawn. */
  private complete(x: number, z: number) {
    if (this.arrived.length) return false; const r = Math.ceil(READY / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) if (reach(i, j, x, z) < READY) { const px = (i + 0.5) * TILE, pz = (j + 0.5) * TILE, t = this.world.tile(px, pz); if (t ? !this.attached.has(t) : !this.world.ready(px, pz)) return false; }
    return true;
  }
  /** The nine around the rider always: at a corner of the middle one the opposite ones are 360 m away. */
  private beside(t: Tile) { return Math.abs(Math.floor(this.at.x / TILE) - t.i) <= 1 && Math.abs(Math.floor(this.at.z / TILE) - t.j) <= 1; }
  private wanted(t: Tile) { return !device.near || this.beside(t) || reach(t.i, t.j, this.at.x, this.at.z) < device.near; }

  /** Loads the surroundings of a place, or with `all` the whole circle that belongs to a start; false when they are not there in time. At the start only as much of a pause as the page needs to answer, unless there is nothing to do but wait. */
  async visit(x: number, z: number, seconds = 8, all = false): Promise<boolean> {
    const end = performance.now() + seconds * 1000; this.goal = { x, z }; this.failed.clear(); this.looked = -1;
    while (!(this.around(x, z) && (!all || this.complete(x, z))) && performance.now() < end) { this.update(0.03, x, z, 0, 0, 25); await (all && this.busy ? breath() : new Promise(f => setTimeout(f, 5))); }
    this.goal = null; this.looked = -1; return this.around(x, z);
  }

  /** `speed` in m/s; `budget` in milliseconds. */
  update(dt: number, x: number, z: number, heading: number, speed: number, budget = BUDGET) {
    const start = performance.now(), before = this.last; this.last = start; this.clock += dt;
    if (this.goal) ({ x, z } = this.goal);
    this.at = { x, z, dx: Math.sin(heading) * speed * AHEAD, dz: Math.cos(heading) * speed * AHEAD };
    if (this.looked < 0 || this.clock - this.looked > 0.25) { this.looked = this.clock; this.look(); }
    this.fetch(); if (device.near) this.unpack();
    const was = this.busy; this.busy = false;
    while (performance.now() - start < budget) { const t = performance.now(); if (!this.step()) break; this.busy = true; this.longestStep = Math.max(this.longestStep, performance.now() - t); }
    this.longest = Math.max(this.longest, performance.now() - start);
    if (was) this.longestFrame = Math.max(this.longestFrame, start - before);
  }

  /** Small numbers come first: the nine around the rider, then what is near on the way ahead. */
  private rank(i: number, j: number) {
    const { x, z, dx, dz } = this.at, cx = (i + 0.5) * TILE - x, cz = (j + 0.5) * TILE - z, l = Math.hypot(cx, cz) || 1, near = Math.abs(Math.floor(x / TILE) - i) <= 1 && Math.abs(Math.floor(z / TILE) - j) <= 1;
    return (near ? -1e4 : 0) + reach(i, j, x, z) - Math.max(0, (cx * dx + cz * dz) / l);
  }

  private look() {
    const { x, z } = this.at, r = Math.ceil(LOAD / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE); this.order = [];
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) if (reach(i, j, x, z) < LOAD && !this.world.ready((i + 0.5) * TILE, (j + 0.5) * TILE)) this.order.push([i, j]);
    this.order.sort((a, b) => this.rank(a[0], a[1]) - this.rank(b[0], b[1]));
    if (!this.goal) for (const t of this.world.loaded) if (reach(t.i, t.j, x, z) > DROP) { this.drop(t); break; } // one at a time is quick enough
  }

  /** Phones: asks for the pictures of the next tiles, two at a time so that they do not pile up. */
  private unpack() {
    for (const t of this.attached) if (reach(t.i, t.j, this.at.x, this.at.z) > device.far && !this.beside(t)) { this.clear(t); break; } // before the next one comes
    for (const t of this.world.loaded) if (!t.maskA && t.wallId.length + t.roofId.length && this.now?.tile !== t) bare(t);
    if (this.painting.size > 1 || [...this.world.loaded].filter(t => t.maskA && !this.attached.has(t)).length > 1) return;
    let best = Infinity, tile: Tile | null = null;
    for (const t of this.world.loaded) if (!t.maskA && !this.attached.has(t) && this.now?.tile !== t && !this.painting.has(t) && this.wanted(t)) { const r = this.rank(t.i, t.j); if (r < best) { best = r; tile = t; } }
    if (!tile) return;
    const t = tile; this.painting.add(t);
    this.fetcher.pictures(t).then(p => { if (this.wanted(t)) { Object.assign(t, p); this.onPictures(t); } else p.aerial?.close(); }, (e: unknown) => console.warn('pictures', t.i, t.j, e)).finally(() => this.painting.delete(t));
  }

  /** Takes the picture of a tile away; the world keeps knowing it. */
  private clear(t: Tile) {
    if (this.now?.tile === t) { this.now.work.return(undefined); this.now = null; for (const l of this.layers) l.detach(t); }
    else if (this.attached.has(t)) for (const l of this.layers) l.detach(t);
    this.attached.delete(t); t.aerial?.close(); t.maskA = t.maskB = t.aerial = null;
  }

  private drop(t: Tile) {
    this.clear(t); this.world.drop(t);
  }

  private fetch() {
    for (const [i, j] of this.order) {
      if (this.asked.size >= AT_ONCE) return;
      const k = this.key(i, j), wait = this.failed.get(k); if (this.asked.has(k) || (wait && wait.at > performance.now()) || this.world.tile((i + 0.5) * TILE, (j + 0.5) * TILE)) continue;
      this.asked.add(k);
      this.fetcher.tile(i, j, PATIENCE).then(t => {
        this.asked.delete(k); this.failed.delete(k);
        if (reach(i, j, this.at.x, this.at.z) > DROP) { t.aerial?.close(); return; }
        this.onLoad(t); this.world.put(t); this.greet(t);
      }, () => { const tries = wait ? wait.tries + 1 : 0; this.asked.delete(k); this.failed.set(k, { i, j, tries, at: performance.now() + RETRY[Math.min(tries, RETRY.length - 1)] * 1000 }); });
    }
  }

  /** One piece of work for the picture; false when there is nothing to do. */
  private step(): boolean {
    if (this.arrived.length && !this.now) { if (this.arrived[0].next().done) this.arrived.shift(); return true; }
    if (!this.now) {
      let best = Infinity, tile: Tile | null = null;
      for (const t of this.world.loaded) if (!this.attached.has(t) && (!device.near || (t.maskA && this.wanted(t)))) { const r = this.rank(t.i, t.j); if (r < best) { best = r; tile = t; } }
      if (!tile) return false;
      if (!this.started) note(`tile ${tile.i},${tile.j} (${this.attached.size})`);
      this.now = { tile, layer: 0, work: this.layers[0].attach(tile) };
    }
    const { now } = this;
    if (now.work.next().done) {
      if (++now.layer < this.layers.length) now.work = this.layers[now.layer].attach(now.tile);
      else { this.attached.add(now.tile); this.now = null; }
    }
    return true;
  }

  /** Set once the ride can begin: from then on tiles are not noted one by one. */
  started = false;
  get count() { return this.attached.size; }

  /** For the console: `velo.tiles.info()`; `reset()` starts the longest times anew. */
  info() {
    const mega = (n: number) => Math.round(n / 1e5) / 10;
    return { exist: this.world.data.tiles.length, loaded: this.world.loaded.size, attached: this.attached.size, asked: this.asked.size, failed: this.failed.size, megabytes: mega(this.fetcher.bytes),
      longest: this.longest, longestStep: this.longestStep, longestFrame: this.longestFrame };
  }
  reset() { this.longest = this.longestStep = this.longestFrame = 0; }
}
