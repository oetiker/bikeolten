/**
 * How much of the picture this device gets, and a trace of the start and the ride that survives a crash.
 * iOS ends a page without a word when it takes too much memory; the trace in localStorage is then all that is left of it. Nothing is sent anywhere.
 */
import * as THREE from 'three';

/** `full`: computers. `phone`: the same town in less memory. `safe`: the least that still looks like Olten, after a start that failed. */
export type Kind = 'full' | 'phone' | 'safe';
export interface Profile {
  kind: Kind;
  /** Most pixels of the screen to a point of the page. */
  ratio: number;
  /** Side of one of the two shadow maps. */
  shadow: number;
  /** Start value of `quality` in main.ts; 2 has ambient occlusion and needs render targets of its own. */
  level: number;
  /** Draws straight to the screen, whose edges the browser smooths; saves the render targets of src/post.ts. */
  direct: boolean;
  /** Pixels of the ground masks: 1 half a metre, 2 a metre. */
  coarse: 1 | 2;
  /** Metres from the rider within which tiles are drawn, and beyond which they are taken away; 0: all of the core, always. */
  near: number; far: number;
  /** Points of the picture from afar in one, each way, where the area is large. */
  shrink: number;
  /** Size of painted pictures: signs, bark and leaves, surfaces. */
  paint: number;
  /** The detailed fronts of the old town. */
  fronts: boolean;
  /** Share of the people, cars and cyclists. */
  crowd: number;
  /** Unpacking workers and requests at a time. */
  workers: number;
}
const PROFILES: Record<Kind, Profile> = {
  full: { kind: 'full', ratio: 2, shadow: 2048, level: 2, direct: false, coarse: 1, near: 0, far: 0, shrink: 1, paint: 1, fronts: true, crowd: 1, workers: 3 },
  phone: { kind: 'phone', ratio: 2, shadow: 1024, level: 1, direct: true, coarse: 1, near: 330, far: 400, shrink: 2, paint: 0.5, fronts: true, crowd: 0.7, workers: 1 },
  safe: { kind: 'safe', ratio: 1.25, shadow: 512, level: 0, direct: true, coarse: 2, near: 200, far: 300, shrink: 4, paint: 0.25, fronts: false, crowd: 0.35, workers: 1 },
};

const params = new URLSearchParams(location.search);
/** The browser of the Meta Quest. */
const quest = /OculusBrowser/.test(navigator.userAgent);
/** Riding with a headset (src/vr/), the drawing path of the phone and a memory of its own, so that it cannot change the next normal start. By itself on a Quest, unless the address says `flat`; elsewhere with `vr`. */
export const vr = params.has('vr') || quest && !params.has('flat');
/** The headset mode (src/vr/). With `vr=alt` the trial from before it (src/headset.ts), to compare, until the new one has proved itself. */
export const vrNew = vr && params.get('vr') !== 'alt';
/** Whether glasses are at hand that this start is not made for. Phones say yes for a cardboard box, but have nothing to steer with. */
export const glasses = async () => { if (vr || /Android/.test(navigator.userAgent) && !quest) return false; try { return await navigator.xr?.isSessionSupported('immersive-vr') ?? false; } catch { return false; } };
const own = vr ? 'velo-vr' : 'velo', TRACE = own + '-trace', CRASH = own + '-crash', KEEP = own + '-level';
export const showInfo = params.has('info');
/** `end`: how it stopped. `open` is still running, or was killed. */
export interface Trace { kind: Kind; q: string; when: string; step: string; steps: [ms: number, what: string][]; riding: number; place: string; note: string; errors: string[]; end: 'open' | 'hidden' | 'closed' | 'lost'; agent: string; screen: string }

const read = <T>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; } };
/** In the headset mode a chosen level holds for a day, as long as a lost picture counts in src/vr/memory.ts. */
const DAY = 24 * 3600 * 1000, keep = (level: Kind | null) => write(KEEP, vrNew && level ? { level, when: Date.now() } : level);
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: no memory of the last start */ } };

/** A phone or tablet: fingers only. iPads call themselves Macs. */
const handheld = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches || /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** The start before this one, if it was cut off. A page that was in the background may have been ended for another one's sake: that does not count. */
const last = read<Trace>(TRACE);
export const broken: Trace | null = last?.end === 'open' ? last : null;
if (last && (broken || last.errors.length)) write(CRASH, last);
/** The latest start or ride that was cut off, however long ago. */
export const crash = read<Trace>(CRASH);

function choose(): Kind {
  const q = params.get('q');
  if (vr) { // the least after a lost picture, but not in a test of one level of the headset
    const k = vrNew && !params.has('level') ? read<{ level: Kind; when: number }>(KEEP) : null, age = Date.now() - (k?.when ?? NaN);
    return k?.level === 'safe' && age >= 0 && age <= DAY ? 'safe' : 'phone';
  }
  if (q === 'phone' && params.has('flat') && (broken || read<Kind>(KEEP) === 'safe')) { write(KEEP, 'safe'); return 'safe'; } // the link of src/vr/memory.ts names the phone, but a start that was cut off still counts
  if (q === 'phone' || q === 'safe' || q === 'full') { write(KEEP, null); return q; }
  if (q !== null) return handheld ? 'phone' : 'full'; // 0, 1 and 2 as always
  if (broken) { write(KEEP, handheld || broken.kind !== 'full' ? 'safe' : 'phone'); }
  return read<Kind>(KEEP) ?? (handheld ? 'phone' : 'full');
}
const kind = choose();
export const device: Profile = { ...PROFILES[kind in PROFILES ? kind : 'phone'] };
if (/^[0-2]$/.test(params.get('q') ?? '')) device.level = device.direct ? Math.min(1, Number(params.get('q'))) : Number(params.get('q'));

const now: Trace = { kind: device.kind, q: params.get('q') ?? '', when: new Date().toISOString(), step: '', steps: [], riding: 0, place: '', note: '', errors: [], end: 'open', agent: navigator.userAgent, screen: `${innerWidth}x${innerHeight} @${devicePixelRatio}` };
export const trace: Readonly<Trace> = now;
let listener: () => void = () => {};
export const onTrace = (f: () => void) => { listener = f; };
const save = () => { write(TRACE, now); listener(); };

/** Notes what is about to be done, before it is done; not after a lost picture, for one wants to know where that was. The marks are for tools/start/times.mjs, nothing here reads them. */
export function step(what: string) { performance.mark('velo:' + what); if (now.end === 'lost') return; now.step = what; now.steps.push([Math.round(performance.now()), what]); if (now.steps.length > 60) now.steps.splice(20, 1); save(); }
/** While riding: seconds, place and a line about the memory. */
export function mark(riding: number, place: string, note: string) { now.riding = Math.round(riding); now.place = place; now.note = note; save(); }
export function fault(text: string) { if (now.errors.length < 8 && !now.errors.includes(text)) { now.errors.push(text.slice(0, 400)); save(); } }
export function finish(end: Trace['end']) { if (now.end !== 'lost' || end === 'closed') { now.end = end; save(); } }

addEventListener('error', e => fault(String(e.message || e.type)));
addEventListener('unhandledrejection', e => fault('promise: ' + String(e.reason)));
addEventListener('pagehide', () => finish('closed'));
addEventListener('pageshow', () => finish('open'));
document.addEventListener('visibilitychange', () => finish(document.hidden ? 'hidden' : 'open'));

/** The next starts load the least, for a day: for src/vr/mode.ts, after a lost picture. */
export const lighter = () => keep('safe');

/** Next start at this level; `null`: chosen anew. */
export function restart(level: Kind | null, at?: { x: number; z: number; h: number }) {
  finish('closed'); keep(level); const url = new URL(location.href); url.searchParams.delete('q');
  if (at) { url.searchParams.set('x', at.x.toFixed(1)); url.searchParams.set('z', at.z.toFixed(1)); url.searchParams.set('h', at.h.toFixed(2)); }
  if (url.href === location.href) location.reload(); else location.replace(url);
}

/*
 * What has reached the graphics card is not needed a second time. three.js keeps it for good, which doubles the vertex data. Left alone: what changes while riding, and
 * what stands in rows (the trees read their places again). After a lost context the page starts anew, so nobody asks for it again.
 */
const settled = new WeakSet<object>();
/** Rows that are never read again either: houses and trees seen from afar. */
export function settle(g: THREE.BufferGeometry) { for (const a of Object.values(g.attributes)) settled.add(a); }
const owners = new WeakMap<object, THREE.BufferGeometry>(), set = THREE.BufferGeometry.prototype.setAttribute;
THREE.BufferGeometry.prototype.setAttribute = function (this: THREE.BufferGeometry, ...a: Parameters<typeof set>) { if (a[0] === 'position') owners.set(a[1], this); return set.apply(this, a); } as typeof set;
THREE.BufferAttribute.prototype.onUploadCallback = function (this: THREE.BufferAttribute) {
  if (this.usage !== THREE.StaticDrawUsage || ((this as Partial<THREE.InstancedBufferAttribute>).isInstancedBufferAttribute && !settled.has(this))) return;
  const g = owners.get(this); if (g && !g.boundingSphere) g.computeBoundingSphere(); // now or never
  this.array = new (this.array.constructor as Uint8ArrayConstructor)(0);
};
/** The poses of a body (morph targets) go to the graphics card as a stack of pictures that three.js makes by itself and would keep. */
const again = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'needsUpdate')!;
Object.defineProperty(THREE.DataArrayTexture.prototype, 'needsUpdate', { set(this: THREE.DataArrayTexture, v: boolean) { again.set!.call(this, v); if (v && this.type === THREE.FloatType) once(this); } });
/** Gives back the memory of a picture as soon as it is on the graphics card. */
export function once<T extends THREE.Texture>(t: T): T {
  t.onUpdate = () => {
    const image = t.image as { width: number; height: number; data?: unknown; close?: () => void }; t.onUpdate = null;
    if (typeof image.close === 'function') image.close();
    else if (image instanceof HTMLCanvasElement) image.width = image.height = 0;
    else if (image.data) image.data = null;
  };
  return t;
}
