/** Which squares of the town are loaded: fetches them around the rider, hands them to the world and to the layers, and takes them away again. */
import * as THREE from 'three';
import { TILE, type Layer, type Tile } from './tile';
import type { Answer, Order, TownFile } from './tile-worker';
import { World } from './world';

/** Metres from the rider to the square: loaded when nearer, dropped when further. */
const LOAD = 600, DROP = 800;
const AT_ONCE = 4, RETRY = [1, 3, 9], AHEAD = 6; // requests, seconds, seconds of travel
/** Seconds after which an answer is given up while riding: a request that hangs would keep its place for ever. */
const PATIENCE = 20;
/** Seconds before the further tries at the start: without all its files there is no game. */
const START = [0.5, 1.5, 4];
/** Milliseconds a frame for the pictures of new tiles. */
const BUDGET = 4;
/** Squares of the first version's area, asked for before town.bin has said which they are: saves one round trip. */
const CORE = { i: [-4, 3], j: [-3, 3] };

/** Fetches and unpacks in the background. */
export class Fetcher {
  bytes = 0;
  private workers: Worker[]; private open = new Map<number, (a: Answer) => void>(); private count = 0;
  constructor(private root: string, workers = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 1))) {
    this.workers = Array.from({ length: workers }, () => {
      const w = new Worker(new URL('./tile-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Answer>) => { this.bytes += e.data.bytes; this.open.get(e.data.id)?.(e.data); this.open.delete(e.data.id); };
      // It did not even start: whoever waits has to know.
      w.onerror = e => { for (const [id, f] of this.open) f({ id, bytes: 0, error: e.message || 'tile-worker' }); this.open.clear(); };
      return w;
    });
  }
  private ask(file: string, town: boolean, patience?: number): Promise<Answer> {
    return new Promise((done, fail) => {
      const id = this.count++; this.open.set(id, a => a.error ? fail(new Error(a.error)) : done(a));
      this.workers[id % this.workers.length].postMessage({ id, town, patience, url: new URL(this.root + file, document.baseURI).href } satisfies Order);
    });
  }
  async town(): Promise<TownFile> { return (await this.ask('town.bin', true)).town!; }
  /** The town as it looks from afar. */
  async far(): Promise<TownFile> { return (await this.ask('far.bin', true)).town!; }
  /** `patience`: seconds until it fails; without it as long as the browser waits. */
  async tile(i: number, j: number, patience?: number): Promise<Tile> { return (await this.ask(`t/${i}_${j}.bin`, false, patience)).tile!; }
}

/** Asks again when a file does not come. */
async function stubborn<T>(ask: () => Promise<T>): Promise<T> {
  for (const pause of START) try { return await ask(); } catch { await new Promise(f => setTimeout(f, pause * 1000)); }
  return ask();
}

/** The world with all tiles of its core. */
export async function loadWorld(root: string, progress: (share: number) => void): Promise<{ world: World; fetcher: Fetcher }> {
  const fetcher = new Fetcher(root), early = new Map<string, Promise<Tile | null>>(); let done = 0, all = 1;
  const step = <T>(p: Promise<T>) => p.then(v => { progress(++done / all); return v; });
  const town = step(stubborn(() => fetcher.town()));
  for (let i = CORE.i[0]; i <= CORE.i[1]; i++) for (let j = CORE.j[0]; j <= CORE.j[1]; j++) { all++; early.set(i + ',' + j, step(fetcher.tile(i, j)).catch(() => null)); }
  const world = new World(await town), [x0, z0, x1, z1] = world.data.core;
  const core = world.data.tiles.filter(([i, j]) => (i + 1) * TILE > x0 && i * TILE < x1 && (j + 1) * TILE > z0 && j * TILE < z1);
  for (const t of await Promise.all(core.map(async ([i, j]) => await early.get(i + ',' + j) ?? stubborn(() => fetcher.tile(i, j))))) world.put(t);
  return { world, fetcher };
}

/** Draws a new mesh once without asking whether it is in the picture, so that it reaches the graphics card now and not when the camera turns. */
export function show(mesh: THREE.Mesh) {
  if (!mesh.frustumCulled) return;
  const old = mesh.onAfterRender; mesh.frustumCulled = false;
  mesh.onAfterRender = () => { mesh.frustumCulled = true; mesh.onAfterRender = old; };
}

interface Wait { i: number; j: number; tries: number; at: number }

export class Tiles {
  /** Milliseconds: longest work on tiles in a frame, and longest frame while tiles came in. */
  longest = 0; longestFrame = 0; longestStep = 0;
  /** Called for every tile as soon as it is unpacked. */
  onLoad: (t: Tile) => void = () => {};
  private attached = new Set<Tile>(); private keep = new Set<Tile>(); private asked = new Set<number>(); private failed = new Map<number, Wait>();
  private now: { tile: Tile; layer: number; work: Generator<void> } | null = null;
  private clock = 0; private looked = -1; private last = 0; private at = { x: 0, z: 0, dx: 0, dz: 0 }; private order: [number, number][] = []; private busy = false;
  /** A place that is going to be visited, before the rider is there. */
  private goal: { x: number; z: number } | null = null;

  constructor(private world: World, private fetcher: Fetcher, private layers: Layer[]) { for (const t of world.loaded) this.keep.add(t); }

  private key(i: number, j: number) { return (i + 512) * 1024 + j + 512; }
  private reach(i: number, j: number, x: number, z: number) { return Math.hypot(Math.max(0, i * TILE - x, x - (i + 1) * TILE), Math.max(0, j * TILE - z, z - (j + 1) * TILE)); }

  /** Attaches everything that is loaded, without pauses. */
  finish() { while (this.step()); }

  /** Whether the nine squares around a place are drawn. */
  around(x: number, z: number): boolean {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const px = x + a * TILE, pz = z + b * TILE; if (!this.world.ready(px, pz)) return false;
      const t = this.world.tile(px, pz); if (t && !this.attached.has(t)) return false;
    }
    return true;
  }

  /** Loads the surroundings of a place; false when they are not there in time. */
  async visit(x: number, z: number, seconds = 8): Promise<boolean> {
    const end = performance.now() + seconds * 1000; this.goal = { x, z }; this.failed.clear(); this.looked = -1;
    while (!this.around(x, z) && performance.now() < end) { this.update(0.03, x, z, 0, 0, 25); await new Promise(f => setTimeout(f, 5)); }
    this.goal = null; this.looked = -1; return this.around(x, z);
  }

  /** `speed` in m/s; `budget` in milliseconds. */
  update(dt: number, x: number, z: number, heading: number, speed: number, budget = BUDGET) {
    const start = performance.now(), before = this.last; this.last = start; this.clock += dt;
    if (this.goal) ({ x, z } = this.goal);
    this.at = { x, z, dx: Math.sin(heading) * speed * AHEAD, dz: Math.cos(heading) * speed * AHEAD };
    if (this.looked < 0 || this.clock - this.looked > 0.25) { this.looked = this.clock; this.look(); }
    this.fetch();
    const was = this.busy; this.busy = false;
    while (performance.now() - start < budget) { const t = performance.now(); if (!this.step()) break; this.busy = true; this.longestStep = Math.max(this.longestStep, performance.now() - t); }
    this.longest = Math.max(this.longest, performance.now() - start);
    if (was) this.longestFrame = Math.max(this.longestFrame, start - before);
  }

  /** Small numbers come first: the nine around the rider, then what is near on the way ahead. */
  private rank(i: number, j: number) {
    const { x, z, dx, dz } = this.at, cx = (i + 0.5) * TILE - x, cz = (j + 0.5) * TILE - z, l = Math.hypot(cx, cz) || 1, near = Math.abs(Math.floor(x / TILE) - i) <= 1 && Math.abs(Math.floor(z / TILE) - j) <= 1;
    return (near ? -1e4 : 0) + this.reach(i, j, x, z) - Math.max(0, (cx * dx + cz * dz) / l);
  }

  private look() {
    const { x, z } = this.at, r = Math.ceil(LOAD / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE); this.order = [];
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) if (this.reach(i, j, x, z) < LOAD && !this.world.ready((i + 0.5) * TILE, (j + 0.5) * TILE)) this.order.push([i, j]);
    this.order.sort((a, b) => this.rank(a[0], a[1]) - this.rank(b[0], b[1]));
    if (!this.goal) for (const t of this.world.loaded) if (!this.keep.has(t) && this.reach(t.i, t.j, x, z) > DROP) { this.drop(t); break; } // one at a time is quick enough
  }

  private drop(t: Tile) {
    if (this.now?.tile === t) { this.now.work.return(undefined); this.now = null; for (const l of this.layers) l.detach(t); }
    else if (this.attached.has(t)) for (const l of this.layers) l.detach(t);
    this.attached.delete(t); t.aerial?.close(); this.world.drop(t);
  }

  private fetch() {
    for (const [i, j] of this.order) {
      if (this.asked.size >= AT_ONCE) return;
      const k = this.key(i, j), wait = this.failed.get(k); if (this.asked.has(k) || (wait && wait.at > performance.now()) || this.world.tile((i + 0.5) * TILE, (j + 0.5) * TILE)) continue;
      this.asked.add(k);
      this.fetcher.tile(i, j, PATIENCE).then(t => {
        this.asked.delete(k); this.failed.delete(k);
        if (this.reach(i, j, this.at.x, this.at.z) > DROP) { t.aerial?.close(); return; }
        this.world.put(t); this.onLoad(t);
      }, () => { const tries = wait ? wait.tries + 1 : 0; this.asked.delete(k); this.failed.set(k, { i, j, tries, at: performance.now() + RETRY[Math.min(tries, RETRY.length - 1)] * 1000 }); });
    }
  }

  /** One piece of work for the picture; false when there is nothing to do. */
  private step(): boolean {
    if (!this.now) {
      let best = Infinity, tile: Tile | null = null;
      for (const t of this.world.loaded) if (!this.attached.has(t)) { const r = this.rank(t.i, t.j); if (r < best) { best = r; tile = t; } }
      if (!tile) return false;
      this.now = { tile, layer: 0, work: this.layers[0].attach(tile) };
    }
    const { now } = this;
    if (now.work.next().done) {
      if (++now.layer < this.layers.length) now.work = this.layers[now.layer].attach(now.tile);
      else { this.attached.add(now.tile); this.now = null; }
    }
    return true;
  }

  get count() { return this.attached.size; }

  /** For the console: `velo.tiles.info()`; `reset()` starts the longest times anew. */
  info() {
    const mega = (n: number) => Math.round(n / 1e5) / 10;
    return { exist: this.world.data.tiles.length, loaded: this.world.loaded.size, attached: this.attached.size, core: this.keep.size, asked: this.asked.size, failed: this.failed.size, megabytes: mega(this.fetcher.bytes),
      longest: this.longest, longestStep: this.longestStep, longestFrame: this.longestFrame };
  }
  reset() { this.longest = this.longestStep = this.longestFrame = 0; }
}
