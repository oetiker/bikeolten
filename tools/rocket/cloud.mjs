// The cloud of src/cloud.ts over the running game: what it covers, what it leaves alone, and pictures of it to look at.
// Needs a development server of its own, then from the root of the checkout:
//   node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5690
//   BASE=http://127.0.0.1:5690/ PORT=5790 node tools/rocket/cloud.mjs
// PORT is the debugging port of its headless Chrome. Pictures go to data/raw/work/rocket/shots (OUT).
import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/rocket', import.meta.url));
const { BASE, chrome } = await import('../headset/chrome.mjs');
const c = await chrome(Number(process.env.PORT ?? 5790), 'cloud-profile');
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const size = async (width, height) => { await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await c.run(() => STEP(3)); await c.sleep(200); };
const capture = async () => (await c.send('Page.captureScreenshot', { format: 'png' })).result.data;
/** The colours found in the 40 x 40 pixels in the middle of a screenshot. */
const middle = data => c.run(async src => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const g = new OffscreenCanvas(i.width, i.height).getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData((i.width >> 1) - 20, (i.height >> 1) - 20, 40, 40).data, seen = new Set(); for (let k = 0; k < d.length; k += 4) seen.add('#' + [0, 1, 2].map(j => d[k + j].toString(16).padStart(2, '0')).join('')); return [...seen].join(' '); }, data);
/** What a tap would meet in the middle of the screen and on the button of the start page. */
const hit = () => c.run(() => { const g = document.getElementById('go').getBoundingClientRect(); return [[innerWidth / 2, innerHeight / 2], [g.x + g.width / 2, g.y + g.height / 2]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + '#' + e.id; }).join(' '); });

// The game draws only when STEP says so: what is behind the cloud stands still.
await c.go(`${BASE}?season=summer&q=full`, `{ let q = [], t = 1000, id = 0; window.requestAnimationFrame = f => (q.push(f), ++id); window.cancelAnimationFrame = () => {}; window.STEP = n => { for (let i = 0; i < n; i++) { const l = q; q = []; t += 16; l.forEach(f => f(t)); } }; }`);
await c.until(() => document.body.classList.contains('ready'), 60); for (let i = 0; i < 20; i++) { await c.run(() => STEP(3)); await c.sleep(100); }
await size(1280, 800);
const startBefore = await hit();
await c.run(async () => { const { Cloud } = await import('/src/cloud.ts'); window.Cloud = Cloud; window.cloud = new Cloud(); new Cloud(); cloud.set(0); });
check(await c.run(() => document.querySelectorAll('#cloud').length) === 1, 'two clouds make one layer');
check(await c.run(() => document.getElementById('view').nextElementSibling?.id) === 'cloud', 'the layer is right after #view');
await c.run(() => cloud.set(1)); const startIn = await hit();
check(startIn === startBefore, `start page: a tap meets the same with the cloud (${startBefore} / ${startIn})`);
await c.run(() => cloud.gone()); check(await c.run(() => !document.getElementById('cloud')), 'gone() takes the layer out');

// In the game: without the start page, nothing of the page in the middle.
await c.run(() => { document.body.classList.remove('intro'); document.getElementById('cover').style.display = 'none'; STEP(2); }); await c.sleep(1200);
const plain = await capture(), rideBefore = await hit();
await c.run(() => cloud.set(.5)); check(await c.run(() => !!document.getElementById('cloud')), 'set() after gone() puts the layer back');
await c.run(() => cloud.set(0)); check(await capture() === plain, 'at 0 the picture equals the one without the layer');
await c.run(() => cloud.set(1)); const rideIn = await hit();
check(rideIn === rideBefore, `in the game: a tap meets the same with the cloud (${rideBefore} / ${rideIn})`);
for (const [w, h] of [[1280, 800], [393, 852]]) {
  await size(w, h);
  for (const [name, tint] of [['white', '#ffffff'], ['night', '#161d2e']]) {
    await c.run(t => cloud.tint(t), tint);
    await c.run(() => cloud.set(1)); const got = await middle(await capture());
    check(got === tint, `${w} x ${h}: at 1 the middle is ${tint} (${got})`);
    check(await c.run(() => document.querySelector('#cloud b').style.opacity) === '1', 'the opacity of the plain colour is exactly 1');
    for (const much of [.2, .4, .6, .8]) { await c.run(m => cloud.set(m), much); await c.shot(`cloud-${w}x${h}-${name}-${much}`); }
  }
}
console.log('errors', c.seen.errors.length, c.seen.errors.slice(0, 4).join('\n'));
console.log(bad || c.seen.errors.length ? `FAILED ${bad}` : 'ALL OK');
process.exit(bad || c.seen.errors.length ? 1 : 0);
