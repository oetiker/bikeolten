/**
 * Makes the renderer and loads the files the way src/main.ts does, and shows nothing but the table. In the address: `x`, `z`, `q` as in the game;
 * `play`: seconds in which the progress runs from 0 to 1 by itself, as while loading; `calm`; `only`: `map` leaves out far.bin and the tiles, `town` the tiles.
 * Without `play` the table stands still and `window.bench` moves it (tools/start/prologue.mjs).
 */
import * as THREE from 'three';
import { device } from '/src/device.ts';
import { Post } from '/src/post.ts';
import { Table } from '/src/prologue.ts';
import { Fetcher, loadWorld } from '/src/tiles.ts';

const params = new URLSearchParams(location.search), root = '/world/', only = params.get('only');
const cover = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html').getElementById('cover');
document.body.append(cover); document.getElementById('bar').hidden = true;
const go = document.getElementById('go'); go.disabled = false; go.textContent = 'Losfahren';

const canvas = document.getElementById('view'), at = { x: Number(params.get('x') ?? 95), z: Number(params.get('z') ?? -212) };
const renderer = new THREE.WebGLRenderer({ canvas, antialias: device.direct, depth: device.direct, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const faults = []; renderer.debug.onShaderError = (gl, program, v, f) => faults.push(gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(program));
const post = new Post(renderer), size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, device.ratio)); renderer.setSize(innerWidth, innerHeight, false); post.resize(); };
addEventListener('resize', size); size();

const memory = () => ({ ...renderer.info.memory, programs: renderer.info.programs.length });
// Whatever the passes themselves need stays, table or not: one empty picture first.
post.render(new THREE.Scene(), new THREE.PerspectiveCamera(), 1); const before = memory();

const picture = async () => {
  const blob = await (await fetch(root + 'map.webp')).blob(), part = { full: 1, phone: 2, safe: 4 }[device.kind];
  return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...part > 1 && { resizeWidth: Math.round(2896 / part), resizeHeight: Math.round(4242 / part), resizeQuality: 'high' } });
};
/** Milliseconds of every step of a generator. */
const steps = {}, drain = async (name, work) => { const list = steps[name] = []; for (;;) { const t = performance.now(), { done } = work.next(); list.push(performance.now() - t); if (done) return; await new Promise(f => setTimeout(f)); } };
/** All files first: the bench asks for a table with everything in it. `load()` fills a new one from the same files. */
const [far, world] = await Promise.all([only === 'map' ? null : new Fetcher(root).far(), only ? null : loadWorld(root, () => {}, at).then(w => w.world)]);
const found = new Set(JSON.parse(localStorage.getItem('velo-olten-funde') ?? '[]').map(String));
let table = null, now = 0;
const load = async (calm = params.has('calm')) => {
  const t0 = performance.now(); table = new Table(renderer, post, at, calm); steps.make = [performance.now() - t0];
  table.map(await picture());
  if (far) await drain('town', table.town(far));
  if (world) await drain('marks', table.marks(world.loaded, world.data.finds.filter(f => !found.has(f[0])).map(f => [f[2], f[4]])));
};
await load();

const pixel = new Uint8Array(4), gl = renderer.getContext(), read = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
window.bench = {
  steps, faults, before, memory, load, info: () => ({ ...renderer.info.render, kind: device.kind }),
  /** Runs `seconds` of pictures, the progress going evenly to `progress`. A headless browser stalls without a look at the pixels now and then. */
  to(progress, seconds) { const n = Math.max(1, Math.round(seconds / 0.05)), from = table.progress; for (let i = 1; i <= n; i++) { table.progress = from + (progress - from) * i / n; table.tick(now += 50); if (i % 30 === 0) read(); } read(); },
  /** Milliseconds of the main thread for each of `n` pictures. */
  time(n) { const list = []; for (let i = 0; i < n; i++) { const t = performance.now(); table.tick(now += 16.7); list.push(performance.now() - t); if (i % 30 === 29) read(); } return list; },
  dispose() { table.dispose(); table = null; return memory(); },
  /** A table that ends before its first picture and in the middle of its building: whether the map is closed, and how many steps are done afterwards. */
  async early() {
    const table = new Table(renderer, post, at, false), map = await picture(), town = table.town(far), marks = table.marks(world.loaded, [[0, 0]]); table.map(map); town.next(); town.next(); marks.next(); marks.next(); table.dispose();
    const left = work => { let n = 0; while (!work.next().done) n++; return n; }; return { open: map.width > 0, left: left(town) + left(marks), memory: memory() };
  },
};
if (params.has('play')) {
  const long = (Number(params.get('play')) || 8) * 1000; let start = 0;
  renderer.setAnimationLoop(t => { start ||= t; table.progress = Math.min(1, (t - start) / long); table.tick(t); });
}
document.body.dataset.bench = 'ready';
