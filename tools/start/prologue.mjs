// Pictures and checks of what is seen while the game loads (src/prologue.ts). Needs the server of tools/headset/vite.config.mjs, or another one at BASE.
//   node tools/start/prologue.mjs look [name]    the five stages, wide and upright, at the Bahnhofbrücke and in Trimbach; `name`: only those that contain it
//   node tools/start/prologue.mjs memory         whether everything is given back
//   node tools/start/prologue.mjs time           milliseconds of the main thread for a picture, and for the steps of the building
//   node tools/start/prologue.mjs fall           the fall through the cloud: is it one, whatever happens meanwhile
//   node tools/start/prologue.mjs dive [name]    a sheet with a picture every 0.1 s of the fall into the real town, wide and upright (needs ffmpeg)
//   node tools/start/prologue.mjs film grow|dive a film of 30 pictures a second, wide (needs ffmpeg)
//   node tools/start/prologue.mjs press [name]   the button in the real game: early, on the way, late, twice, not at all; hidden page, headset (press.mjs; takes minutes: LIMIT=280)
//   node tools/start/prologue.mjs fail [name]    the same when something fails: files, shaders, classes that throw, a lost picture (fail.mjs; takes minutes: LIMIT=900)
//   node tools/start/prologue.mjs calm [name]    less motion, by the wish of the system or on the lowest level
//   node tools/start/prologue.mjs headset [name] when the button of the glasses can be pressed, and what is seen then
//   node tools/start/prologue.mjs seam           both cameras at the change of the scenes in the real game
// Pictures go to OUT (data/raw/work/headset/shots by default). PAGE: another page that has `window.bench` with `to(progress, seconds)`.
import { spawn } from 'node:child_process';
import { BASE, OUT, chrome } from '../headset/chrome.mjs';
import { calm, fail, headset } from './fail.mjs'; import { press } from './press.mjs';

const [, , what = 'look', wanted = ''] = process.argv, PAGE = process.env.PAGE ?? 'tools/start/table.html';
const SIZES = { wide: [1280, 800, Number(process.env.RATIO ?? 1)], upright: [393, 852, 2, 'phone'] }, PLACES = { bridge: '', trimbach: 'x=-60&z=-1700' }, STAGES = [0, 0.25, 0.5, 0.75, 1];
/** Seconds that a whole start takes in these pictures; the table turns meanwhile. */
const LONG = Number(process.env.LONG ?? 8);
const c = await chrome(Number(process.env.DEBUG ?? 5770), 'table-profile', { args: ['--autoplay-policy=document-user-activation-required'] }); let bad = 0;
const open = async (query, [w, h, ratio]) => {
  await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: ratio, mobile: false });
  await c.go(BASE + PAGE + '?' + query); await c.until(() => document.body?.dataset.bench === 'ready', 60);
};
const query = (place, size) => [PLACES[place], size[3] && 'q=' + size[3], process.env.QUERY].filter(Boolean).join('&');
const show = list => { const s = [...list].sort((a, b) => a - b); return `${s.length} times, median ${s[s.length >> 1].toFixed(2)}, 95 % ${s[Math.floor(s.length * 0.95)].toFixed(2)}, longest ${s.at(-1).toFixed(2)} ms`; };

if (what === 'look') for (const place of Object.keys(PLACES)) for (const [name, size] of Object.entries(SIZES)) {
  if (!STAGES.some(p => `${place}-${name}-${p * 100}`.includes(wanted))) continue;
  await open(query(place, size), size); let last = 0;
  for (const p of STAGES) {
    await c.run((p, s) => window.bench.to(p, s), p, p ? (p - last) * LONG : 0.6); last = p;
    const file = `${place}-${name}-${p * 100}`; if (file.includes(wanted)) { await c.shot(file); console.log(file, JSON.stringify(await c.run(() => window.bench.info()))); }
  }
}
/** Hands pictures of the page to ffmpeg, without a file of each. */
const pipe = (rate, ...to) => {
  const p = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(rate), '-i', '-', ...to], { stdio: ['pipe', 'inherit', 'inherit'] }), end = new Promise((f, no) => { p.on('close', code => code ? no(new Error('ffmpeg ' + code)) : f()); p.on('error', no); });
  return { add: async () => { const r = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }); p.stdin.write(Buffer.from(r.result.data, 'base64')); }, end: () => { p.stdin.end(); return end; } };
};
const step = (ms, n = 1) => c.run((ms, n) => { let s; while (n--) s = window.bench.step(ms); return s; }, ms, n);

if (what === 'dive') for (const [name, size] of Object.entries(SIZES)) {
  if (!name.includes(wanted)) continue;
  await open(query('bridge', size) + '&town', size); await c.run(s => window.bench.to(1, s), LONG); await step(50, 20);
  const sheet = pipe(10, '-vf', name === 'wide' ? 'scale=640:-1,tile=4x6:padding=6:color=white' : 'scale=260:-1,tile=8x3:padding=6:color=white', '-frames:v', '1', '-q:v', '3', `${OUT}dive-${name}.jpg`);
  await sheet.add(); await c.run(() => window.bench.dive());
  for (let i = 1; i < 24; i++) { const s = await step(100 / 6, 6); await sheet.add(); console.log(name, (i / 10).toFixed(1), JSON.stringify(s, (k, v) => typeof v === 'number' ? Number(v.toFixed(3)) : v)); }
  await sheet.end();
}
if (what === 'film') {
  const grow = wanted === 'grow', ms = 1000 / 30; await open(query('bridge', SIZES.wide) + (grow ? '' : '&town'), SIZES.wide);
  const film = pipe(30, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', `${OUT}${grow ? 'wachsen' : 'sturzflug'}.mp4`);
  const shoot = async (seconds, from, to) => { const n = Math.round(seconds * 30); for (let i = 1; i <= n; i++) { await c.run((p, ms) => { window.bench.to(p, 0); window.bench.step(ms); }, from + (to - from) * i / n, ms); await film.add(); } };
  if (grow) { await shoot(0.4, 0, 0); await shoot(6.6, 0, 1); await shoot(1, 1, 1); }
  else { await c.run(s => window.bench.to(0.6, s), LONG * 0.7); await shoot(2, 0.6, 1); await shoot(0.4, 1, 1); await c.run(() => window.bench.dive()); for (let i = 0; i < 108; i++) { await step(ms / 2, 2); await film.add(); } }
  await film.end();
}
if (what === 'fall') for (const [name, size] of Object.entries(SIZES)) {
  await open(query('bridge', size), size); const check = (ok, what, more) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, what, !ok && more ? JSON.stringify(more) : ''); };
  /** Falls with pictures `gaps` ms apart, the last one again and again; `extra` happens before the picture of that number. */
  const fall = async (gaps, { progress = 1, calm = false, extra = {}, map = true, throws = '', least = 0 } = {}) => {
    await c.run(async (progress, calm, map, throws) => { window.bench.end(); await window.bench.load(calm, map); window.bench.to(progress, 4 * progress); window.bench.dive(throws); }, progress, calm, map, throws); const list = [];
    for (let i = 0; i < 400; i++) { await extra[i]?.(); list.push(await step(gaps[Math.min(i, gaps.length - 1)])); const s = list.at(-1); if (i >= least && (s.changes || s.ended) && s.much === 0 && s.zoom === 1) break; }
    return list;
  };
  const whole = (list, what, calm = false) => {
    const at = list.findIndex(s => s.changes), end = list.at(-1), way = list.slice(0, at), rise = way.map((s, i) => i && Math.abs(Math.log(s.at[1] - 380) - Math.log(way[i - 1].at[1] - 380)));
    check(end.changes === 1 && end.much === 0 && end.zoom === 1, `${what}: one change, then no cloud and no zoom (${list.length} pictures, change at ${at})`);
    check(list[at]?.seam.much === 1 && list[at - 1]?.much === 1 && list[at + 1]?.much === 1, `${what}: all white before, at and after the change`);
    check(list[at]?.seam.apart < 1e-3, `${what}: both cameras agree (${list[at]?.seam.apart.toExponential(1)})`);
    check(way.every(s => s.at[1] > 495), `${what}: never too low`);
    if (!calm) check(way.at(-1).wave.every(v => v === 1), `${what}: everything has grown`);
    return { at, way, rise };
  };
  { const { at, way, rise } = whole(await fall([1000 / 60]), 'even'); check(at >= 54 && at <= 57, `even: falls for ${(at / 60).toFixed(2)} s`); const steps = way.map((_, i) => rise[i]).slice(1, way.findIndex(s => s.much === 1)); check(steps.every((v, i) => !i || v < steps[i - 1] * 1.3 + 0.004), `even: every step a little longer than the one before, the longest ${(Math.max(...steps) * 100).toFixed(0)} % of the height`); }
  whole(await fall([1000 / 120]), '120 pictures a second'); whole(await fall([90]), '11 pictures a second');
  whole(await fall([16, 16, 40, 16, 90, 16, 16, 500, 16, 16, 30, 16, 16, 500, 16]), 'uneven');
  for (const i of [10, 40, 52, 55, 56, 58]) whole(await fall([...Array(i).fill(16.7), 60000, 16.7]), `hidden for a minute at ${i}`);
  for (const p of [0, 0.1, 0.6]) whole(await fall([16.7], { progress: p }), `the wave at ${p}`);
  { const { at } = whole(await fall([16.7], { calm: true }), 'calm', true); check(at >= 18 && at <= 21, `calm: ${at} pictures`); }
  { const list = await fall([16.7], { calm: true }); check(list.every(s => s.near === 1), 'calm: the cloud does not move'); check(new Set(list.filter(s => !s.changes && s.much < 1).map(s => s.at.join())).size === 1, 'calm: the camera stands still while it can be seen'); }
  whole(await fall([16.7], { map: false }), 'no map', true);
  { const turned = h => () => c.send('Emulation.setDeviceMetricsOverride', { width: h[0], height: h[1], deviceScaleFactor: h[2], mobile: false }).then(() => c.sleep(150)); whole(await fall([16.7], { extra: { 30: turned([size[1], size[0], size[2]]), 45: turned(size) } }), 'turned round on the way'); }
  for (const i of [0, 35, 52]) { const list = await fall([16.7], { extra: { [i]: () => c.run(() => window.bench.end()) } }), s = list.at(-1); check(s.changes === 0 && s.much === 0 && s.zoom === 1, `ended at ${i}: no cloud, no change, no zoom`); }
  // Whatever goes wrong in the callbacks, the camera of the game gets to its end, and nothing is told twice.
  { const list = await fall([16.7], { extra: { 20: () => c.run(() => window.bench.again()) } }); whole(list, 'told twice to fall'); check(await c.run(() => window.bench.again()) === false, 'a second call says that it does nothing'); }
  { const list = await fall([16.7], { throws: 'change' }), at = list.findIndex(s => s.changes); check(list[at].threw === 1 && list.at(-1).zoom === 1 && list.at(-1).much === 0, `change throws: once, and cloud and zoom end all the same (${list.length} pictures)`); }
  { const list = await fall([16.7], { throws: 'cloud' }); check(list.at(-1).zoom === 1, `the cloud throws on its way out: the zoom ends all the same (${list.length} pictures)`); }
  // The size of the window and the opening of the lens belong to the game, also during the glide.
  { const list = await fall([16.7], { extra: { 70: () => c.run(() => window.bench.lens(70, 1.9)) } }), s = list.at(-1); check(s.zoom === 1 && s.lens[0] === 70 && s.lens[1] === 1.9 && Math.abs(s.lens[2] - 1 / Math.tan(35 * Math.PI / 180)) < 1e-9, 'fov and aspect changed in the glide: they stay, and the picture is made of them', s.lens); }
  // Whoever puts a headset on cannot wait: in the fall, in the cloud, in the glide.
  for (const [i, name] of [[20, 'fall'], [62, 'opening cloud'], [110, 'glide']]) { let s; await fall([16.7], { least: i + 5, extra: { [i]: async () => { s = await c.run(() => { if (!window.bench.state().changes) window.bench.end(); window.bench.rest(); return window.bench.state(); }); }, [i + 5]: async () => { const later = await c.run(() => window.bench.state()); check(s.zoom === 1 && s.much === 0 && later.zoom === 1 && later.much === 0 && later.told === s.told, `ended in the ${name}: at once, and nothing goes on`, [s, later]); } } }); }
  // Once by the clock of the browser, into the real game.
  await open(query('bridge', size) + '&town&play=2', size); await c.until(() => { const s = window.bench.state(); return s.changes === 1 && s.much === 0 && s.zoom === 1; }, 20);
  { const s = await c.run(() => ({ ...window.bench.state(), way: window.bench.way })), last = f => s.way.findLast(f)?.[0] ?? 0, first = f => s.way.find(f)?.[0] ?? 0; check(s.changes === 1 && s.seam.much === 1 && s.seam.apart < 1e-3, `by the clock: change after ${(last(w => !w[2]) / 1000).toFixed(2)} s, no cloud after ${(first(w => w[2] && w[1] === 0) / 1000).toFixed(2)} s, ${s.way.length} pictures of the cloud, longest break ${Math.max(...s.way.map((w, i) => i ? w[0] - s.way[i - 1][0] : 0)).toFixed(0)} ms`); }
}
if (what === 'memory') for (const [name, size] of Object.entries(SIZES)) {
  await open(query('bridge', size), size);
  for (let i = 0; i < 2; i++) {
    const [before, during, after] = await c.run(() => { window.bench.to(1, 3); const during = window.bench.memory(); return [window.bench.before, during, window.bench.dispose()]; });
    const same = JSON.stringify(before) === JSON.stringify(after); if (!same) bad++; console.log(name, same ? 'same' : 'DIFFERENT', JSON.stringify({ before, during, after })); await c.run(() => window.bench.load());
  }
  const [before, early] = await c.run(async () => { window.bench.dispose(); return [window.bench.before, await window.bench.early()]; }), well = !early.open && !early.left && JSON.stringify(early.memory) === JSON.stringify(before);
  if (!well) bad++; console.log(name, 'ended before its first picture:', well ? 'all given back' : 'FAILED', JSON.stringify(early));
}
if (what === 'time') for (const [name, size] of Object.entries(SIZES)) {
  await open(query('bridge', size), size); const steps = await c.run(() => window.bench.steps);
  for (const [k, list] of Object.entries(steps)) console.log(name, k.padEnd(6), show(list), 'at step', list.indexOf(Math.max(...list)));
  await c.run(() => window.bench.to(0.5, 2)); console.log(name, 'picture', show(await c.run(() => window.bench.time(300))));
}
const REAL = { press, seam: press, fail, calm, headset };
if (REAL[what]) { bad += await REAL[what](c, wanted, what); c.stop(); console.log(bad ? 'FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0); }
if (c.seen.errors.length) { bad++; console.log(c.seen.errors); }
{ const faults = await c.run(() => window.bench.faults); if (faults.length) { bad++; console.log('SHADER', faults); } }
console.log(bad ? 'FAILED' : 'ALL OK'); c.stop(); process.exit(bad ? 1 : 0);
