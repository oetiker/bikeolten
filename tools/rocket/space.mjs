// The Earth of src/space.ts: how large the ball is, whether a place lies where it belongs, that nothing stays behind, and pictures of it.
// Needs a development server of its own, then from the root of the checkout:
//   node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5690
//   BASE=http://127.0.0.1:5690/ PORT=5790 node tools/rocket/space.mjs [full|phone] [pictures]
// PORT is the debugging port of its headless Chrome. With `pictures` sheets of seven heights and the ball, both shapes, four suns: data/raw/work/rocket/shots (OUT).
import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/rocket', import.meta.url));
const { BASE, OUT, chrome } = await import('../headset/chrome.mjs');
const kind = process.argv.includes('phone') ? 'phone' : 'full', pictures = process.argv.includes('pictures');
const c = await chrome(Number(process.env.PORT ?? 5790), 'space-profile');
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };

await c.go(`${BASE}?season=summer&q=${kind}`);
// The glide out of the cloud has to be over: it zooms the camera that is copied here.
console.log('     page asked for'); await c.until(() => document.body.classList.contains('ready') && !!window.velo?.renderer && velo.arrived && velo.camera.zoom === 1, 60); await c.sleep(1500); console.log('     the game stands');
await c.run(async () => {
  const { renderer } = velo; renderer.setAnimationLoop(null);
  const [{ Space }, { ballHeight }] = await Promise.all([import('/src/space.ts'), import('/src/rocket-path.ts')]);
  const camera = velo.camera.clone(), gl = renderer.getContext(), count = () => ({ ...renderer.info.memory, programs: renderer.info.programs.length });
  const T = window.T = { Space, renderer, camera, gl, count, ball: () => ballHeight(camera.fov, camera.aspect) };
  T.size = (w, h) => { renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  /** One picture and its points, bottom row first, in the same task. */
  T.look = high => { T.space.draw(high, camera); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return { w, h, d }; };
  T.sun = (azimuth, elevation, least) => { const a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180, v = camera.position.clone().set(Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)); T.space.sun(v, least); };
});
const before = await c.run(() => T.count()); console.log('     modules there');
// Whatever fails, `make` says so and nothing stays behind. The two that succeed are disposed of, so that all further down comes from a third `make`.
const same = async () => JSON.stringify(await c.run(() => T.count())) === JSON.stringify(before);
/** `make` with parts of the page changed: what it rejects with, or '' when it does not; 'pending' after `s` seconds. */
await c.run(() => { T.fails = async (change, s = 15) => { const was = {}; for (const k in change) { was[k] = window[k]; window[k] = change[k]; } try { return await Promise.race([T.Space.make(T.renderer).then(x => { x.dispose(); return ''; }, String), new Promise(r => (was.setTimeout ?? setTimeout)(r, s * 1000, 'pending'))]); } finally { Object.assign(window, was); } }; });
const refused = async (what, want, f) => { const got = await c.run(f); check(want.test(got) && await same(), `${what}: ${got || 'made'}, nothing left behind`); };
await refused('no picture', /404/, () => T.fails({ fetch: async () => new Response('', { status: 404 }) }));
await refused('a picture that never comes (its limit shortened)', /too late/, () => { const late = window.setTimeout; return T.fails({ fetch: (_, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))), setTimeout: (f, ms, ...a) => late(f, ms === 20000 ? 50 : ms, ...a) }); });
await refused('the third square fails', /third/, () => { const cut = window.createImageBitmap; let n = 0; return T.fails({ createImageBitmap: (...a) => a.length > 2 && ++n === 3 ? Promise.reject(new Error('third')) : cut(...a) }); });
await refused('a hidden page without pictures', /^$/, () => T.fails({ requestAnimationFrame: () => 0 }));
await refused('a browser that cannot unpack the whole', /^$/, () => { const cut = window.createImageBitmap; return T.fails({ createImageBitmap: (...a) => a.length > 2 ? cut(...a) : Promise.reject(new Error('whole')) }); });
const times = await c.run(async () => {
  const r = T.renderer, init = r.initTexture, up = [], ms = f => { const t = performance.now(); f(); return +(performance.now() - t).toFixed(1); }; r.initTexture = t => { up.push(ms(() => init.call(r, t))); };
  const t = performance.now(); T.space = await T.Space.make(r); const all = Math.round(performance.now() - t); r.initTexture = init; T.sun(165, 48, .3);
  // What is still waiting for the card is not the fault of the first picture.
  const wait = ms(() => T.gl.readPixels(0, 0, 1, 1, T.gl.RGBA, T.gl.UNSIGNED_BYTE, new Uint8Array(4))); await new Promise(f => setTimeout(f, 300)); return { all, up, wait, draws: [1, 2, 3].map(() => ms(() => T.look(400e3))) };
});
console.log(`     make ${times.all} ms, the textures ${times.up.join(' ')} ms, the card done after ${times.wait} ms more; the first pictures with reading back ${times.draws.join(' ')} ms`);
const made = await c.run(() => T.count());
check(made.textures === before.textures + 4 && made.programs === before.programs + 1 && made.geometries === before.geometries + 1, `make and draw: four textures, one program and one geometry more (${JSON.stringify(before)} ${JSON.stringify(made)})`);

for (const [w, h] of [[1280, 800], [393, 852]]) {
  const r = await c.run((w, h) => {
    T.size(w, h); T.sun(0, 90, 1); const { d } = T.look(T.ball()), at = (x, y) => { const i = (y * w + x) * 4; return d[i] + d[i + 1] + d[i + 2]; };
    // The ball: from the middle outwards until it is dark, so that no star counts.
    let l = w >> 1, r = w >> 1, low = h >> 1, top = h >> 1; const y = h >> 1, x = w >> 1; while (l > 0 && at(l, y) > 45) l--; while (r < w && at(r, y) > 45) r++; while (low > 0 && at(x, low) > 45) low--; while (top < h && at(x, top) > 45) top++;
    let corner = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) corner = Math.max(corner, at(x, y) / 3);
    return { wide: (r - l - 1) / Math.min(w, h), tall: (top - low - 1) / Math.min(w, h), corner };
  }, w, h);
  check(Math.abs(r.wide - .35) <= .02 && Math.abs(r.tall - .35) <= .02, `${w} x ${h}: the ball takes ${r.wide.toFixed(3)} x ${r.tall.toFixed(3)} of the shorter side`);
  check(r.corner < 40, `${w} x ${h}: the corner is dark (${r.corner.toFixed(0)})`);
}

// The lake of Geneva: 46.433 N, 6.55 E, by angles on the sphere and not by the plane of the shader.
const lake = await c.run(() => {
  T.size(1280, 800); T.sun(0, 90, 1); const { d, w, h } = T.look(400e3), rad = Math.PI / 180, R = 6371, H = 400;
  const f0 = 47.3454 * rad, l0 = 7.9164 * rad, f = 46.433 * rad, l = 6.55 * rad, dl = l - l0;
  const far = Math.acos(Math.sin(f0) * Math.sin(f) + Math.cos(f0) * Math.cos(f) * Math.cos(dl)), way = Math.atan2(Math.sin(dl) * Math.cos(f), Math.cos(f0) * Math.sin(f) - Math.sin(f0) * Math.cos(f) * Math.cos(dl));
  const off = R * Math.sin(far) / (R + H - R * Math.cos(far)) / Math.tan(T.camera.fov * rad / 2) * h / 2, x = w / 2 + off * Math.sin(way), y = h / 2 + off * Math.cos(way);
  // The dark there: points darker than half way between the darkest and the middle one of the surroundings, reached from one another.
  const red = (x, y) => { const i = (y * w + x) * 4; return d[i] + d[i + 1]; }, box = []; for (let j = -45; j <= 45; j++) for (let i = -70; i <= 70; i++) box.push([Math.round(x) + i, Math.round(y) + j]);
  const all = box.map(p => red(...p)).sort((a, b) => a - b), limit = (all[0] + all[all.length >> 1]) / 2, dark = new Set(box.filter(p => red(...p) < limit).map(String));
  let best = []; for (const s of dark) { const heap = [s], got = []; dark.delete(s); while (heap.length) { const p = heap.pop().split(',').map(Number); got.push(p); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = String([p[0] + i, p[1] + j]); if (dark.delete(n)) heap.push(n); } } if (got.length > best.length) best = got; }
  const mean = k => best.reduce((s, p) => s + p[k], 0) / best.length + .5; return { x, y, gotX: mean(0), gotY: mean(1), size: best.length };
});
check(lake.size > 200 && Math.hypot(lake.gotX - lake.x, lake.gotY - lake.y) <= 6, `400 km: the lake of Geneva at ${lake.gotX.toFixed(1)}, ${lake.gotY.toFixed(1)}, by formula ${lake.x.toFixed(1)}, ${lake.y.toFixed(1)} (${lake.size} points)`);

// The colours of the file must reach the shader as they are: each texture shown plainly beside the file painted by the browser.
const off = await c.run(async () => {
  const { space, renderer, gl } = T, quad = space.quad, own = quad.material, N = 512, all = []; T.size(N, N);
  const file = await createImageBitmap(await (await fetch('/space/earth.webp')).blob()), g = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true });
  const plain = new own.constructor({ uniforms: { map: { value: null } }, vertexShader: own.vertexShader, fragmentShader: 'uniform sampler2D map; varying vec2 at_; void main(){ gl_FragColor = texture2D(map, at_ * .5 + .5); \n#include <colorspace_fragment>\n}', depthTest: false, depthWrite: false, toneMapped: false });
  for (let k = 0; k < 4; k++) {
    g.imageSmoothingQuality = 'high'; g.drawImage(file, (k & 1) * 1024, (k >> 1) * 1024, 1024, 1024, 0, 0, N, N); const want = g.getImageData(0, 0, N, N).data, got = new Uint8Array(N * N * 4);
    // The first row of the file is the north and lies at 0 of the texture, which readPixels gives first.
    plain.uniforms.map.value = own.uniforms.maps.value[k]; quad.material = plain; renderer.setRenderTarget(null); renderer.render(quad, T.camera); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, got);
    let sum = 0, much = 0; for (let i = 0; i < got.length; i++) if (i % 4 < 3) { sum += got[i] - want[i]; much += Math.abs(got[i] - want[i]); } all.push([sum / (N * N * 3), much / (N * N * 3)]);
  }
  quad.material = own; plain.dispose(); file.close(); return all;
});
check(off.every(([sum, much]) => Math.abs(sum) < 1 && much < 4), `the colours are those of the file: off by ${off.map(o => o.map(x => x.toFixed(2)).join('/')).join(' ')} of 255 (mean/size)`);

const SUNS = { east: [90, 20, .3], high: [165, 48, .3], west: [270, 20, .3], behind: [300, -20, .22] }, HIGH = [160, 300, 600, 1200, 2500, 5000, 10000, 0];
/** Pictures side by side in one file, each as [km (0: the ball), sun]. */
const sheet = async (path, w, h, across, list) => {
  const src = await c.run((w, h, across, list) => {
    T.size(w, h); const o = document.createElement('canvas'); o.width = w * across; o.height = h * Math.ceil(list.length / across); const g = o.getContext('2d'); g.font = '20px sans-serif'; g.fillStyle = '#fff';
    list.forEach(([km, sun], i) => { const high = km ? km * 1e3 : T.ball(), x = i % across * w, y = Math.floor(i / across) * h; T.sun(...sun); T.look(high); g.drawImage(T.renderer.domElement, x, y, w, h); g.fillText(`${Math.round(high / 1e3)} km`, x + 12, y + 28); });
    return o.toDataURL('image/jpeg', .88).split(',')[1];
  }, w, h, across, list);
  writeFileSync(OUT + path, Buffer.from(src, 'base64'));
};
if (pictures) {
  for (const [w, h, across] of [[1280, 800, 3], [393, 852, 4]]) for (const [name, sun] of Object.entries(SUNS)) await sheet(`shots/space-${kind}-${w}-${name}.jpg`, w, h, across, HIGH.map(km => [km, sun]));
  if (kind === 'full') await sheet('space-sheet.jpg', 1280, 800, 3, [...HIGH.map(km => [km, SUNS.high]), [0, SUNS.behind]]);
}

await c.run(() => T.space.dispose()); const after = await c.run(() => T.count());
check(JSON.stringify(after) === JSON.stringify(before), `dispose: all as before (${JSON.stringify(after)})`);
const shader = await c.run(() => { const e = T.gl.getError(); return e ? 'gl error ' + e : JSON.parse(localStorage.getItem('velo-trace'))?.errors.join(' | ') ?? ''; });
check(!shader, 'no fault of a shader or of WebGL ' + shader);
const errors = [...c.seen.errors]; // what follows breaks things on purpose
await refused('a broken shader', /shader/, async () => { const { gl } = T, own = gl.shaderSource; gl.shaderSource = (o, text) => own.call(gl, o, text.includes('vec3 ground(') ? text.replace('void main(', 'broken void main(') : text); try { return await T.fails({}); } finally { delete gl.shaderSource; } });
const lost = await c.run(async () => { T.gl.getExtension('WEBGL_lose_context').loseContext(); await new Promise(r => setTimeout(r, 100)); return T.fails({}); });
check(!!lost && lost !== 'pending', `a lost context: ${lost || 'made'}`);
console.log('errors', errors.length, errors.slice(0, 4).join('\n'));
console.log(bad || errors.length ? `FAILED ${bad}` : 'ALL OK');
process.exit(bad || errors.length ? 1 : 0);
