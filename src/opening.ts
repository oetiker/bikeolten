/**
 * Shows the table of src/prologue.ts while the game loads, and takes it away again. Everything here is only to look at: what goes wrong ends the table, which leaves the first
 * page with its bar as it would be without one, and never the start. Nobody waits for a picture of it either: a hidden page has none.
 */
import type * as THREE from 'three';
import { fault } from './device';
import type { Post } from './post';
import { Table, picture } from './prologue';
import { inSlices } from './slices';
import type { TownFile } from './tile-worker';
import type { World } from './world';

/** Milliseconds of the fade of `.away` (src/style.css). */
const FADE = 300;

export class Opening {
  /** Settles when the map and the houses are here, or will not come: then the line is free for what is needed later. */
  readonly files: Promise<unknown>;
  private table: Table | null = null; private failed = false; private shown = false;

  constructor(private renderer: THREE.WebGLRenderer, post: Post, root: string, at: { x: number; z: number }, far: Promise<TownFile>) {
    try {
      const table = this.table = new Table(renderer, post, at, matchMedia('(prefers-reduced-motion: reduce)').matches), map = picture(root + 'map.webp', renderer.capabilities.maxTextureSize).then(p => table.map(p));
      this.files = Promise.allSettled([map, far]);
      for (const work of [map, far.then(f => inSlices(table.town(f)))]) work.catch(this.fail);
      renderer.setAnimationLoop(this.tick);
    } catch (e) { this.fail(e); this.files = Promise.resolve(); }
  }

  /** The table stops and the bar is back. What it has on the graphics card goes only at `leave`: src/warm.ts would wait for ever for programs that are gone. */
  private fail = (e: unknown) => {
    if (this.failed) return; this.failed = true; console.warn('table', e); fault('table ' + String(e));
    if (this.table) this.renderer.setAnimationLoop(null); this.shown = false; document.body.classList.remove('table');
  };

  private tick = (now: number) => {
    const { table, renderer } = this; if (this.failed || !table || renderer.xr.isPresenting) return;
    try { table.tick(now); } catch (e) { this.fail(e); return; }
    if (!this.shown && table.drawn) { this.shown = true; document.body.classList.add('table'); performance.mark('velo:table'); }
  };

  progress(share: number) { if (this.table) this.table.progress = share; }

  /** What stands in the tiles, and the firs still hidden. The first step at once: phones empty the walls of the tiles soon. */
  marks(world: World, found: Set<string>) {
    if (!this.table || this.failed) return;
    try { const work = this.table.marks(world.loaded, world.data.finds.filter(f => !found.has(String(f[0]))).map(f => [f[2], f[4]])); work.next(); inSlices(work).catch(this.fail); } catch (e) { this.fail(e); }
  }

  /** Something else has just been drawn into the canvas: the table again, before anybody sees it. */
  cover() { if (this.shown) this.tick(performance.now()); }

  /** The game is ready, and `loop` draws from now on. The table fades first, but nobody has to wait for that: what comes back makes the change at once. */
  leave(loop: (now: number) => void): () => void {
    let there = false; const { classList } = document.body;
    const change = () => { if (there) return; there = true; clearTimeout(timer); this.table?.dispose(); this.table = null; if (this.shown) classList.remove('away', 'table'); if (!this.renderer.getContext().isContextLost()) this.renderer.setAnimationLoop(loop); };
    const timer = setTimeout(change, FADE); if (this.shown && !document.hidden) classList.add('away'); else change();
    return change;
  }
}
