/**
 * Makes the renderer and loads the files the way src/main.ts does, and shows nothing but the table. In the address: `x`, `z`, `q` as in the game;
 * `play`: seconds in which the progress runs from 0 to 1 by itself, as while loading; `calm`; `only`: `map` leaves out far.bin and the tiles, `town` the tiles.
 * Without `play` the table stands still and `window.bench` moves it (tools/start/prologue.mjs).
 * `town`: the whole game waits in a frame behind the canvas, so that the fall ends in the real town; with `play` one falls as soon as all has grown.
 */
import * as THREE from 'three';
import { Cloud } from '/src/cloud.ts';
import { device } from '/src/device.ts';
import { Post } from '/src/post.ts';
import { Table, picture as unpacked } from '/src/prologue.ts';
import { Fetcher, loadWorld } from '/src/tiles.ts';

const params = new URLSearchParams(location.search), root = '/world/', only = params.get('only');
// Without `play` every picture is asked for, those of the opening cloud as well.
let asked = []; if (!params.has('play')) window.requestAnimationFrame = f => asked.push(f);
const cover = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html').getElementById('cover');
document.body.append(cover); document.getElementById('bar').hidden = true;
const go = document.getElementById('go'); go.disabled = false; go.textContent = 'Losfahren';

/** The camera that one falls to, and the game that it belongs to. */
let goal = null, game = null;
const canvas = document.getElementById('view'), at = { x: Number(params.get('x') ?? 95), z: Number(params.get('z') ?? -212) };
const renderer = new THREE.WebGLRenderer({ canvas, antialias: device.direct, depth: device.direct, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const faults = []; renderer.debug.onShaderError = (gl, program, v, f) => faults.push(gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(program));
const post = new Post(renderer), size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, device.ratio)); renderer.setSize(innerWidth, innerHeight, false); post.resize(); if (goal && !game) { goal.aspect = innerWidth / innerHeight; goal.updateProjectionMatrix(); } };
addEventListener('resize', size); size();

const memory = () => ({ ...renderer.info.memory, programs: renderer.info.programs.length });
// Whatever the passes themselves need stays, table or not: one empty picture first.
post.render(new THREE.Scene(), new THREE.PerspectiveCamera(), 1); const before = memory();

const picture = () => unpacked(root + 'map.webp', renderer.capabilities.maxTextureSize);
/** Milliseconds of every step of a generator. */
const steps = {}, drain = async (name, work) => { const list = steps[name] = []; for (;;) { const t = performance.now(), { done } = work.next(); list.push(performance.now() - t); if (done) return; await new Promise(f => setTimeout(f)); } };
/** All files first: the bench asks for a table with everything in it. `load()` fills a new one from the same files. */
const [far, world] = await Promise.all([only === 'map' ? null : new Fetcher(root).far(), only ? null : loadWorld(new Fetcher(root), () => {}, at)]);
const found = new Set(JSON.parse(localStorage.getItem('velo-olten-funde') ?? '[]').map(String));
let table = null, now = 0;
const load = async (calm = params.has('calm'), map = true) => {
  const t0 = performance.now(); table = new Table(renderer, post, at, calm); steps.make = [performance.now() - t0];
  if (map) { table.map(await picture()); await table.first; table.tick(now); await table.whole; } // the other shaders come after the first picture
  if (far) await drain('town', table.town(far));
  if (world) await drain('marks', table.marks(world.loaded, world.data.finds.filter(f => !found.has(f[0])).map(f => [f[2], f[4]])));
};
await load();

/** The game behind the canvas. It loads and draws its first picture; the pictures after that are held back until `go()`. */
if (params.has('town')) {
  const frame = document.createElement('iframe'), held = [], query = new URLSearchParams({ season: 'summer', q: params.get('q') ?? 'full' }); let free = false;
  for (const k of ['x', 'z']) if (params.has(k)) query.set(k, params.get(k));
  frame.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%; border: 0'; frame.src = '/?' + query; canvas.before(frame);
  const own = () => frame.contentWindow, wait = async f => { for (let i = 0; i < 6000; i++) { if (f()) return; await new Promise(g => setTimeout(g, 10)); } throw new Error('the game does not come'); };
  await wait(() => own().location.pathname === '/' && own().document.getElementById('cover'));
  const real = own().requestAnimationFrame.bind(own()); own().requestAnimationFrame = f => free ? real(f) : held.push(f); own().document.getElementById('cover').style.display = 'none';
  await wait(() => own().velo);
  game = { camera: own().velo.camera, frame: dt => own().velo.frame(dt), go: () => { free = true; held.splice(0).forEach(real); } };
}
/** Where the game begins (src/main.ts): on the circle around the old town. */
const begin = () => { const c = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 12000); c.position.set(-130 + Math.sin(2.2) * 430, 500, -60 + Math.cos(2.2) * 430); c.lookAt(-130, 398, -60); c.updateMatrixWorld(); return c; };
let cloud = null, much = 0, near = 1, changes = 0, there = false, seam = null, told = 0, threw = 0, rest = null;
/** `throws`: `change` or `cloud`, the latter while it opens. */
const dive = throws => {
  cloud ??= new Cloud(); goal = game?.camera ?? begin(); changes = told = threw = 0; there = false; seam = null; const { camera } = table;
  const t0 = performance.now(), way = window.bench.way = [];
  rest = table.dive(goal, (m, n) => { told++; cloud.set(much = m, near = n); if (throws === 'cloud' && there && m < 0.5) throw new Error('cloud'); way.push([performance.now() - t0, m, there]); }, () => {
    const way = c => { c.updateMatrixWorld(); const e = c.matrixWorld.elements, p = c.projectionMatrix.elements; return [c.position.x, c.position.y, c.position.z, e[4], e[5], e[6], e[8], e[9], e[10], p[0], p[5]]; }, b = way(goal);
    changes++; there = true; seam = { much, apart: Math.max(...way(camera).map((v, i) => Math.abs(v - b[i]))) };
    table.dispose(); if (game) { canvas.style.visibility = 'hidden'; if (params.has('play')) game.go(); }
    if (throws === 'change') throw new Error('change');
  });
};

const pixel = new Uint8Array(4), gl = renderer.getContext(), read = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
window.bench = {
  steps, faults, before, memory, load, info: () => ({ ...renderer.info.render, kind: device.kind }),
  /** Runs `seconds` of pictures, the progress going evenly to `progress`. A headless browser stalls without a look at the pixels now and then. */
  to(progress, seconds) { const n = Math.round(seconds / 0.05); if (!n) table.progress = progress; const from = table.progress; for (let i = 1; i <= n; i++) { table.progress = from + (progress - from) * i / n; table.tick(now += 50); if (i % 30 === 0) read(); } read(); },
  dive,
  /** One picture `ms` after the one before, of the table or, after the change, of the game, and what the page draws beside it. */
  step(ms) { const was = there; now += ms; const safely = f => { try { f(); } catch { threw++; } }; if (!there) safely(() => table?.tick(now)); if (there && game) game.frame(was ? Math.min(0.05, ms / 1000) : 0); for (const f of asked.splice(0)) safely(() => f(now)); read(); return this.state(); },
  state: () => ({ told, threw, lens: goal && [goal.fov, goal.aspect, goal.projectionMatrix.elements[5]], much, near, changes, seam, ended: !table, zoom: goal?.zoom, wave: table ? [table.town_.value, table.marks_.value] : [], ...table && { at: table.camera.position.toArray(), fov: table.camera.fov, clip: table.camera.near } }),
  /** Asks for a second fall; whether there will be one. */
  again: () => table.dive(goal, () => { told += 1000; }, () => { changes += 100; }) !== null,
  /** Ends cloud and glide. */
  rest: () => rest?.(),
  lens(fov, aspect) { Object.assign(goal, { fov, aspect }); goal.updateProjectionMatrix(); },
  /** Ends the table, wherever it is. */
  end() { table?.dispose(); table = null; },
  /** Milliseconds of the main thread for each of `n` pictures, so far apart that none is left out. */
  time(n) { const list = []; for (let i = 0; i < n; i++) { const t = performance.now(); table.tick(now += 50); list.push(performance.now() - t); if (i % 30 === 29) read(); } return list; },
  dispose() { window.bench.end(); return memory(); },
  /** A table that ends before its first picture and in the middle of its building: whether the map is closed, and how many steps are done afterwards. */
  async early() {
    const table = new Table(renderer, post, at, false), map = await picture(), town = table.town(far), marks = table.marks(world.loaded, [[0, 0]]); table.map(map); town.next(); town.next(); marks.next(); marks.next(); table.dispose();
    const left = work => { let n = 0; while (!work.next().done) n++; return n; }; return { open: map.width > 0, left: left(town) + left(marks), memory: memory() };
  },
};
if (params.has('play')) {
  const long = (Number(params.get('play')) || 8) * 1000; let start = 0;
  renderer.setAnimationLoop(t => { start ||= t; if (there) { renderer.setAnimationLoop(null); return; } table.progress = Math.min(1, (t - start) / long); table.tick(t); if (game && !goal && t - start > long + 600) dive(); });
}
document.body.dataset.bench = 'ready';
