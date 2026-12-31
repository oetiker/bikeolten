/** The rocket from the trampoline: the third bounce in a row leads through the clouds up to where the Earth is a small ball, and back onto the same mat.
 * The game stands still meanwhile (`away` in main.ts), only its camera is moved: below the clouds the town is drawn as ever, above them src/space.ts.
 * The clouds between lie over both (src/rocket-cloud.ts). How high and how cloudy it is says src/rocket-path.ts. This file is fetched at the first bounce, and nothing of a flight is left after the landing. */
import * as THREE from 'three';
import type { Body } from './character';
import { fault } from './device';
import { light } from './glass';
import { Clouds } from './rocket-cloud';
import { Path, TOP, ballHeight, type Moment } from './rocket-path';
import type { Hour } from './sky';
import { Space } from './space';

const { min } = Math;
/** Colour of the clouds; a white one at night would be a flash. */
const TINT: Record<Hour, string> = { Morgen: '#f1ebe6', Tag: '#f5f8fa', Abend: '#dcbfae', Nacht: '#161d2e' };
/** Seconds after which the picture of the Earth is given up; the next first bounce asks again. */
const PATIENCE = 35;
/** How much fog there is at most between the eye and the town, as density times metres. It lies low, so whoever is above it sees the town as if through a veil;
 * three.js would make it thicker with every metre, until nothing but the lamps of the cars was left. */
const VEIL = 0.9;
/** Milliseconds within which the click of a finger comes that has just been lifted. */
const CLICK = 600;

export interface Trip {
  body: Body;
  /** Shows or hides one's own body; the number of lights stays, or all materials would be made anew. */
  show: (on: boolean) => void;
  /** First person: the body is hidden at once. */
  eyes: boolean;
  hour: Hour;
  fog: THREE.FogExp2;
  /** Called once, whatever ends the flight. */
  land: () => void;
}

/** Hears every key and finger before the game does and keeps it from it, until it is let go again. What was down before the flight stays with the game, letting go of it too. */
class Ear {
  private keys = new Set<string>(); private fingers = new Set<number>(); private lifted = -1e9; private open = true; private off = new AbortController();

  constructor(private press: () => void) {
    const on = <K extends keyof WindowEventMap>(types: K[], f: (e: WindowEventMap[K]) => void) => { for (const type of types) addEventListener(type, f, { capture: true, passive: false, signal: this.off.signal }); };
    on(['keydown'], e => {
      if (e.repeat) { if (this.keys.has(e.code)) this.keep(e); return; }
      // A Mac never tells of a key that is let go while Cmd is down: after the flight the next key ends the waiting. Not Shift and its like, since the key before them still repeats.
      if (!this.open && !/^(Shift|Control|Alt|Meta|Caps|Fn)/.test(e.code)) { this.keys.clear(); this.rest(); }
      // What src/input.ts would not take, and the keys of the browser itself.
      this.keys.delete(e.code); if (!this.open || !e.code || e.metaKey || e.ctrlKey || e.altKey || /^(Audio|Media|Power|F\d)/.test(e.code)) return;
      this.keys.add(e.code); this.keep(e); this.press();
    });
    on(['keyup'], e => { if (this.keys.delete(e.code)) { this.keep(e); this.rest(); } });
    on(['pointerdown'], e => { this.fingers.delete(e.pointerId); if (!this.open) return; this.fingers.add(e.pointerId); this.keep(e); this.press(); });
    on(['pointermove'], e => { if (this.fingers.has(e.pointerId)) this.keep(e); });
    on(['pointerup', 'pointercancel'], e => { if (this.fingers.delete(e.pointerId)) { this.lifted = performance.now(); this.keep(e); this.rest(); } });
    on(['click'], e => { if (this.open || this.fingers.size || performance.now() - this.lifted < CLICK) this.keep(e); });
    // Of what happens elsewhere nobody tells: nothing counts as down any more.
    on(['blur'], e => { if (e.target === window) { this.keys.clear(); this.fingers.clear(); this.rest(); } });
  }
  private keep(e: Event) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }
  /** Goes as soon as the flight is over and nothing is down any more, once the last click has come. */
  private rest() { if (!this.open) setTimeout(() => { if (!this.keys.size && !this.fingers.size) this.off.abort(); }, CLICK); }
  /** The flight is over. */
  close() { this.open = false; this.rest(); }
}

/** The buttons of all gamepads that are down. */
const pushed = () => new Set([...navigator.getGamepads?.() ?? []].flatMap(p => p?.buttons.flatMap((b, i) => b.pressed ? [`${p.index} ${i}`] : []) ?? []));

export class Rocket {
  on = false;
  private trip!: Trip; private path!: Path; private now!: Moment; private ear?: Ear; private pads = new Set<string>(); private thick = 0; private off = new AbortController();
  private from = new THREE.Vector3(); private view_ = new THREE.Quaternion(); private below = new THREE.Quaternion(); private basis = new THREE.Matrix4(); private ahead = new THREE.Vector3(); private side = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);

  /** Lies over the page, clear, and takes the taps. */
  private pane = document.createElement('div');

  private constructor(private canvas: HTMLCanvasElement, private space: Space, private clouds: Clouds) { this.pane.id = 'pane'; }

  /** Rejects when the picture is missing or does not come in time. */
  static async make(renderer: THREE.WebGLRenderer): Promise<Rocket> {
    let late = false, clock = 0; const all = Space.make(renderer).then(space => Clouds.make(renderer).then(clouds => new Rocket(renderer.domElement, space, clouds), e => { space.dispose(); throw e; }));
    all.then(r => { if (late) r.free(); }, () => {});
    try {
      return await Promise.race([all, new Promise<never>((_, no) => { clock = window.setTimeout(() => { late = true; no(new Error('the Earth takes too long')); }, PATIENCE * 1000); })]);
    } finally { clearTimeout(clock); }
  }

  /** The Earth is to be drawn, not the town. */
  get above() { return this.on && this.now.above; }
  /** m/s for the sound. */
  get wind() { return this.now.wind; }
  /** Metres over the mat at which the camera is; above the clouds it waits at their height. */
  private get high() { return this.now.above ? TOP : min(this.now.high, TOP); }
  /** Metres around the camera within which there are shadows. */
  get reach() { return 130 + 1.25 * this.high; }

  start(trip: Trip, camera: THREE.PerspectiveCamera) {
    this.trip = trip; this.thick = trip.fog.density; this.on = true;
    try {
      this.path = new Path(ballHeight(camera.fov, camera.aspect)); this.now = this.path.step(0); this.clouds.tint(TINT[trip.hour]); this.canvas.after(this.pane);
      // Over Olten x is east, y north and z up; in the town y is up and z south.
      const { x, y, z } = light.skyDir.value, turn = Math.PI / 180;
      if (trip.hour === 'Nacht') this.space.sun(new THREE.Vector3(Math.sin(300 * turn) * Math.cos(20 * turn), Math.cos(300 * turn) * Math.cos(20 * turn), -Math.sin(20 * turn)), 0.22);
      else this.space.sun(new THREE.Vector3(x, -z, y), 0.3);
      const { signal } = this.off; document.addEventListener('visibilitychange', () => { if (document.hidden) this.end(); }, { signal }); this.canvas.addEventListener('webglcontextlost', () => this.end(), { signal });
      if (trip.eyes) trip.show(false);
      this.pads = pushed(); this.ear = new Ear(() => this.path.skip());
    } catch (e) { this.fail('start', e); }
  }

  /** The game has placed its camera; the rocket moves it. */
  view(dt: number, camera: THREE.PerspectiveCamera) {
    if (!this.on) return;
    this.from.copy(camera.position); this.view_.copy(camera.quaternion);
    try {
      const pads = pushed(); if ([...pads].some(b => !this.pads.has(b))) this.path.skip(); this.pads = pads;
      const { above, down, lift, over } = this.now = this.path.step(dt), { body, eyes, show } = this.trip, p = body.position, high = this.high;
      if (over) { this.end(); return; }
      this.trip.fog.density = min(this.thick, VEIL / (high + 1));
      const seen = lift !== Infinity && !above && !eyes; show(seen);
      // Together with the camera and ahead of it: so it leaves the picture upwards, and comes back into it from there. Not from its own eyes, which are taken from where it stands.
      body.group.position.y = p.y + (seen ? high + lift : 0);
      // Straight down, what was ahead being up in the picture.
      const f = this.ahead.set(0, 0, -1).applyQuaternion(this.view_).setY(0); if (f.lengthSq() < 1e-6) f.set(Math.sin(body.heading), 0, Math.cos(body.heading)); f.normalize();
      this.below.setFromRotationMatrix(this.basis.makeBasis(this.side.crossVectors(f, this.up), f, this.up));
      camera.position.y += high; camera.position.lerp(this.side.set(p.x, p.y + high + 1.7, p.z), down); camera.quaternion.slerp(this.below, down);
    } catch (e) { camera.position.copy(this.from); camera.quaternion.copy(this.view_); this.fail('view', e); }
  }

  /** The Earth instead of the town, straight to the screen. */
  draw(camera: THREE.PerspectiveCamera) { try { this.space.draw(this.now.high, camera); } catch (e) { this.fail('draw', e); } }

  /** The clouds, over the town or the Earth just drawn. */
  veil(camera: THREE.PerspectiveCamera) { if (!this.on) return; try { this.clouds.draw(this.now.high, this.now.cloud, camera); } catch (e) { this.fail('veil', e); } }

  private free() { this.space.dispose(); this.clouds.dispose(); }

  private fail(where: string, e: unknown) { fault(`rocket ${where} ${String(e)}`); this.end(); }

  /** Always the same way, whatever ends it: the body stands on the mat, and nothing is left but the ear for what is still held down. Whatever of it fails, the rest is done, and the game goes on. */
  private end() {
    if (!this.on) return; this.on = false;
    const { body, show, land } = this.trip;
    for (const put of [() => this.ear?.close(), () => this.off.abort(), () => show(true), () => { this.trip.fog.density = this.thick; }, () => { body.group.position.y = body.position.y; }, () => this.pane.remove(), () => this.space.dispose(), () => this.clouds.dispose()]) try { put(); } catch (e) { fault(`rocket end ${String(e)}`); }
    land();
  }
}
