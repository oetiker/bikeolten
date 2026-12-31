/**
 * Shows the table of src/prologue.ts while the game loads, and takes it away again. Everything here is only to look at: what goes wrong ends the table, which leaves the first
 * page with its bar as it would be without one, and never the start. Nobody waits for a picture of it either: a hidden page has none.
 *
 * The renderer gets its loop in `leave`, once and for good, before anybody can put glasses on; only what the loop calls changes. `setAnimationLoop` starts the pictures of the page again, also while a
 * headset asks for its own: the game would run twice, in the glasses of whoever put them on in the moment of the change. Until then the table asks for its pictures itself, and not for every one.
 */
import type * as THREE from 'three';
import { Cloud } from './cloud';
import { device, fault } from './device';
import type { Post } from './post';
import { Table, picture } from './prologue';
import { inSlices } from './slices';
import type { TownFile } from './tile-worker';
import type { World } from './world';

/** So many milliseconds before its time a picture is asked for: it comes with the next one of the screen. */
const AHEAD = 12;

export class Opening {
  /** `left`: the renderer has its loop. `gone`: the picture is lost, and nothing is drawn any more, even if the browser gives it back. */
  private table: Table | null = null; private failed = false; private shown = false; private left = false; private gone = false;
  /** What draws the next picture: the table, nothing after an error, and in the end the game. */
  private draws: (now: number) => void = now => this.tick(now);
  /** From `leave` on: changes to the game, until that is done. And what ends the cloud and the glide after it. */
  private arrive: (() => void) | null = null; private rest: (() => void) | null = null;

  /** `seen`: the first picture of the table is there. */
  constructor(private renderer: THREE.WebGLRenderer, post: Post, root: string, at: { x: number; z: number }, far: Promise<TownFile>, private seen: () => void) {
    requestAnimationFrame(this.next);
    // A lost picture (src/main.ts asks how to go on) takes the loop along: nobody would finish the fall, and its cloud would lie over the page.
    renderer.domElement.addEventListener('webglcontextlost', () => { this.shown = false; this.gone = true; this.end(); });
    try {
      const table = this.table = new Table(renderer, post, at, device.kind === 'safe' || matchMedia('(prefers-reduced-motion: reduce)').matches), map = picture(root + 'map.webp', renderer.capabilities.maxTextureSize).then(p => table.map(p));
      for (const work of [map, far.then(f => inSlices(table.town(f)))]) work.catch(this.fail);
    } catch (e) { this.fail(e); }
  }

  /** The loop of the table, until the renderer has its own. It ends with a lost picture. */
  private next = (now: number) => {
    if (this.left || this.failed || this.gone) return;
    this.draws(now); const wait = (this.table?.pause ?? 0) - (performance.now() - now) - AHEAD;
    if (wait > 0) setTimeout(() => requestAnimationFrame(this.next), wait); else requestAnimationFrame(this.next);
  };

  /** The table stops and the bar is back; its last picture stays behind it until the game draws. What it has on the graphics card goes only at `leave`: src/warm.ts would wait for ever for programs that are gone. */
  private fail = (e: unknown) => {
    if (this.failed) return; this.failed = true; console.warn('prologue', e); fault('prologue ' + String(e));
    this.shown = false; document.body.classList.remove('table'); this.table?.stop(); this.arrive?.();
  };

  private tick(now: number) {
    const { table, renderer } = this; if (this.failed || !table || renderer.xr.isPresenting) return;
    try { table.tick(now); } catch (e) { this.fail(e); return; }
    if (!this.shown && table.drawn) { this.shown = true; document.body.classList.add('table'); performance.mark('velo:table'); this.seen(); }
  }

  progress(share: number) { if (this.table) this.table.progress = share; }

  /** What stands in the tiles, and the firs still hidden. The first step at once: phones empty the walls of the tiles soon. */
  marks(world: World, found: Set<string>) {
    if (!this.table || this.failed) return;
    try { const work = this.table.marks(world.loaded, world.data.finds.filter(f => !found.has(String(f[0]))).map(f => [f[2], f[4]])); work.next(); inSlices(work).catch(this.fail); } catch (e) { this.fail(e); }
  }

  /** The canvas has another size, and nothing in it: the table again, before anybody sees that. */
  resized() { this.table?.refresh(); this.cover(); }

  /** Something else has just been drawn into the canvas: the table again, before anybody sees it. */
  cover() { if (this.shown) this.tick(performance.now()); }

  /**
   * The game is ready, has drawn once and stands where `to`, its camera, looks. If there is a table, one falls from it through a cloud into the town; then `loop` draws, and `there`
   * is told, once, whatever happens on the way. Without a table that is at once. A page that nobody sees falls when it is looked at again.
   */
  leave(to: THREE.PerspectiveCamera, loop: (now: number) => void, there: () => void) {
    this.arrive = () => {
      // The game first: nothing that goes wrong below can take the pictures from it any more, nor leave the last one of the table on the page.
      this.arrive = null; this.failed = true; this.draws = loop; document.body.classList.remove('table');
      for (const f of [() => this.table?.dispose(), there]) try { f(); } catch (e) { console.error(e); fault(String(e)); }
      this.table = null;
    };
    this.left = true; if (!this.gone) this.renderer.setAnimationLoop(now => this.draws(now));
    let cloud: Cloud | null = null;
    if (this.shown && !this.failed) try {
      // The browser paints the puffs when they are to be seen for the first time, which holds up a picture or two. So they are there from the beginning, too thin for any
      // eye: now the camera hardly moves yet, and earlier they would only take memory from the town. They stay until the game is there and the cloud is gone.
      const thin = 0.01, layer = cloud = new Cloud(); layer.set(thin, 1);
      this.rest = this.table!.dive(to, (much, near) => { if (this.arrive) layer.set(Math.max(much, thin), near); else if (much) layer.set(much, near); else layer.gone(); }, () => this.arrive?.());
    } catch (e) { this.fail(e); }
    if (!this.rest) { (cloud as Cloud | null)?.gone(); this.arrive?.(); }
  }

  /** Whoever cannot wait is in the town at once: no table, no cloud, and the camera of the game as it always is. Before `leave` it does nothing. */
  end() { this.arrive?.(); this.rest?.(); }
}
