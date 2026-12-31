// Films the flight of the rocket as the browser shows it, picture by picture with the clock of the page in our hands. Needs a development server of its own and ffmpeg, then from the root of the checkout:
//   node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5720
//   BASE=http://127.0.0.1:5720/ PORT=5820 LIMIT=280 node tools/rocket/film.mjs <name> [key=value ...]
// from, to: seconds after the start (0 and the end); fps: pictures a second of the flight (30); slow: how much slower the film runs (1); hour: Tag, Nacht ...;
// size: 1280x800; q: full or phone; skip: second at which a key is pressed; sheet: only a sheet of pictures at these seconds, 1.9,2.1; wide: pictures side by side (4).
// The film or sheet goes to data/raw/work/rocket (OUT). Which way it moves says movement.mjs.
import { spawnSync } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/rocket', import.meta.url));
const { BASE, OUT, chrome } = await import('../headset/chrome.mjs'), { fly, key, open, sheet: lay } = await import('./page.mjs');
const [name = 'flug', ...rest] = process.argv.slice(2), given = Object.fromEntries(rest.map(a => a.split('='))), { hour = 'Tag', q = 'full', skip, sheet } = given;
const from = Number(given.from ?? 0), to = Number(given.to ?? 99), fps = Number(given.fps ?? 30), slow = Number(given.slow ?? 1), wide = Number(given.wide ?? 4), [w, h] = (given.size ?? '1280x800').split('x').map(Number);
const c = await chrome(Number(process.env.PORT ?? 5820), 'flight-profile');
await open(c, BASE, { size: [w, h], q, hour }); if (!await fly(c)) process.exit(1);

let t = 0, pressed = false; const pictures = [], times = sheet?.split(',').map(Number), shot = async () => Buffer.from((await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).result.data, 'base64');
/** On to the second `s` in steps of at most a sixtieth. */
async function on(s) { if (skip && !pressed && s >= Number(skip)) { pressed = true; await key(c, 'keyDown'); await key(c, 'keyUp'); } const n = Math.max(1, Math.round((s - t) * 60)); await c.run((n, ms) => STEP(n, ms), n, (s - t) * 1000 / n); t = s; return c.run(() => ({ high: velo.rocket()?.now.high, on: flying() })); }
const highs = [];
if (times) for (const s of times) { for (let k = Math.ceil((s - t) * 2); k > 1; k--) await on(t + (s - t) / k); const m = await on(s); highs.push(m.high ?? 0); await c.sleep(60); pictures.push(await shot()); }
else {
  if (from > 0) for (; t + .5 < from;) await on(t + .5);
  for (let i = 0; ; i++) { const s = from + i / fps; if (s > to) break; const m = await on(Math.max(s, 1e-3)); if (!m.on && pictures.length > 5 && s > 1) { if (!given.to) for (let k = 1; k < 20; k++) { await c.run(ms => STEP(2, ms), 500 / fps); pictures.push(await shot()); } break; } highs.push(m.high); pictures.push(await shot()); }
}
if (c.seen.errors.length) console.log('errors', c.seen.errors.slice(0, 3).join('\n')); c.stop();
const ff = (args, input) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps / slow), '-i', '-', ...args], { input, maxBuffer: 1 << 30, timeout: 120e3 }); if (r.status) { console.log(String(r.stderr)); process.exit(1); } return r.stdout; }, all = Buffer.concat(pictures);
if (times) {
  lay(pictures, wide, `${OUT}${name}.jpg`); console.log(`${OUT}${name}.jpg`, times.map((s, i) => `${s} s ${(highs[i] / 1000).toFixed(1)} km`).join(', ')); process.exit(0);
}
ff(['-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}${name}.mp4`], all); console.log(`${OUT}${name}.mp4`, pictures.length, 'pictures');
process.exit(0);
