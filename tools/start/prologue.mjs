// Pictures and checks of what is seen while the game loads (src/prologue.ts). Needs the server of tools/headset/vite.config.mjs, or another one at BASE.
//   node tools/start/prologue.mjs look [name]    the five stages, wide and upright, at the Bahnhofbrücke and in Trimbach; `name`: only those that contain it
//   node tools/start/prologue.mjs memory         whether everything is given back
//   node tools/start/prologue.mjs time           milliseconds of the main thread for a picture, and for the steps of the building
// Pictures go to OUT (data/raw/work/headset/shots by default). PAGE: another page that has `window.bench` with `to(progress, seconds)`.
import { BASE, chrome } from '../headset/chrome.mjs';

const [, , what = 'look', wanted = ''] = process.argv, PAGE = process.env.PAGE ?? 'tools/start/table.html';
const SIZES = { wide: [1280, 800, Number(process.env.RATIO ?? 1)], upright: [393, 852, 2, 'phone'] }, PLACES = { bridge: '', trimbach: 'x=-60&z=-1700' }, STAGES = [0, 0.25, 0.5, 0.75, 1];
/** Seconds that a whole start takes in these pictures; the table turns meanwhile. */
const LONG = Number(process.env.LONG ?? 8);
const c = await chrome(Number(process.env.DEBUG ?? 5770), 'table-profile'); let bad = 0;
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
if (c.seen.errors.length) { bad++; console.log(c.seen.errors); }
{ const faults = await c.run(() => window.bench.faults); if (faults.length) { bad++; console.log('SHADER', faults); } }
console.log(bad ? 'FAILED' : 'ALL OK'); c.stop(); process.exit(bad ? 1 : 0);
