// Films the flight of the rocket as the browser shows it, picture by picture with the clock of the page in our hands, and measures in the finished film
// which way it moves. Needs a development server of its own and ffmpeg, then from the root of the checkout:
//   node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5720
//   BASE=http://127.0.0.1:5720/ PORT=5820 LIMIT=280 node tools/rocket/film.mjs <name> [key=value ...]
// from, to: seconds after the start (0 and the end); fps: pictures a second of the flight (30); slow: how much slower the film runs (1); hour: Tag, Nacht ...;
// size: 1280x800; q: full or phone; skip: second at which a key is pressed; sheet: only a sheet of pictures at these seconds, 1.9,2.1; wide: pictures side by side (4).
// The film or sheet goes to data/raw/work/rocket (OUT). Of a film the scale between any two pictures is written out: below 1 everything moves towards the middle, as when one rises.
import { spawnSync } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/rocket', import.meta.url));
const { BASE, OUT, chrome } = await import('../headset/chrome.mjs');
const [name = 'flug', ...rest] = process.argv.slice(2), given = Object.fromEntries(rest.map(a => a.split('='))), { hour = 'Tag', q = 'full', skip, sheet } = given;
const from = Number(given.from ?? 0), to = Number(given.to ?? 99), fps = Number(given.fps ?? 30), slow = Number(given.slow ?? 1), wide = Number(given.wide ?? 4), [w, h] = (given.size ?? '1280x800').split('x').map(Number);
const c = await chrome(Number(process.env.PORT ?? 5820), 'flight-profile');
await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
await c.go(`${BASE}?x=901&z=552&season=summer&q=${q}`, `{ let q = [], t = 1000, id = 0; window.requestAnimationFrame = f => (q.push(f), ++id); window.cancelAnimationFrame = () => {}; window.STEP = (n, ms) => { for (let i = 0; i < n; i++) { const l = q; q = []; t += ms; l.forEach(f => f(t)); } }; }`);
await c.sleep(300); await c.until(() => document.body.classList.contains('ready') && !!window.velo?.renderer, 80); for (let i = 0; i < 12; i++) { await c.run(() => STEP(2, 16)); await c.sleep(100); }
await c.run(hour => { velo.begin(); velo.land(); velo.game.switches.hour = hour; STEP(1, 16); const { me } = velo, y = velo.world.surface(900.35, 552.9, me.position.y); me.place(900.35, y, 552.9, 1); me.speed = 0; window.flying = () => !!velo.rocket?.()?.on; const { spring } = velo.bike, own = spring.thrown; window.thrown = 0; spring.thrown = row => { thrown++; return own(row); }; STEP(1, 16); }, hour);
const key = type => c.send('Input.dispatchKeyEvent', { type, code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
await key('keyDown'); await c.run(() => { for (let i = 0; i < 120 && !thrown; i++) STEP(1, 1000 / 30); STEP(3, 1000 / 30); }); // off the mat: a picture without any time on it counts as a landing
for (let i = 0; i < 100 && !await c.run(() => !!velo.rocket?.()); i++) { await c.run(() => STEP(1, 0)); await c.sleep(50); }
await c.run(() => { for (let i = 0; i < 400 && !flying(); i++) STEP(1, 1000 / 30); }); await key('keyUp'); if (!await c.run(() => flying())) { console.log('it does not fly', await c.run(() => import('/src/rocket.ts').then(m => m.Rocket.make(velo.renderer)).then(() => 'though it can be made', e => String(e?.stack))), c.seen.errors.join('\n').slice(0, 1500)); process.exit(1); }

let t = 0, pressed = false; const pictures = [], times = sheet?.split(',').map(Number), shot = async () => Buffer.from((await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).result.data, 'base64');
/** On to the second `s` in steps of at most a sixtieth. */
async function on(s) { if (skip && !pressed && s >= Number(skip)) { pressed = true; await key('keyDown'); await key('keyUp'); } const n = Math.max(1, Math.round((s - t) * 60)); await c.run((n, ms) => STEP(n, ms), n, (s - t) * 1000 / n); t = s; return c.run(() => ({ high: velo.rocket()?.now.high, on: flying() })); }
const highs = [];
if (times) for (const s of times) { for (let k = Math.ceil((s - t) * 2); k > 1; k--) await on(t + (s - t) / k); const m = await on(s); highs.push(m.high ?? 0); await c.sleep(60); pictures.push(await shot()); }
else {
  if (from > 0) for (; t + .5 < from;) await on(t + .5);
  for (let i = 0; ; i++) { const s = from + i / fps; if (s > to) break; const m = await on(Math.max(s, 1e-3)); if (!m.on && pictures.length > 5 && s > 1) { if (!given.to) for (let k = 1; k < 20; k++) { await c.run(ms => STEP(2, ms), 500 / fps); pictures.push(await shot()); } break; } highs.push(m.high); pictures.push(await shot()); }
}
if (c.seen.errors.length) console.log('errors', c.seen.errors.slice(0, 3).join('\n')); c.stop();
const ff = (args, input) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps / slow), '-i', '-', ...args], { input, maxBuffer: 1 << 30, timeout: 120e3 }); if (r.status) { console.log(String(r.stderr)); process.exit(1); } return r.stdout; }, all = Buffer.concat(pictures);
if (times) {
  ff(['-vf', `scale=${Math.round(1920 / wide)}:-2,tile=${wide}x${Math.ceil(pictures.length / wide)}:padding=4`, '-frames:v', '1', '-q:v', '3', `${OUT}${name}.jpg`], all);
  console.log(`${OUT}${name}.jpg`, times.map((s, i) => `${s} s ${(highs[i] / 1000).toFixed(1)} km`).join(', ')); process.exit(0);
}
ff(['-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}${name}.mp4`], all); console.log(`${OUT}${name}.mp4`, pictures.length, 'pictures');

// The movement as a picture shows it, without knowing anything of the clouds: how much must one be enlarged or reduced around its middle to be most like the next?
const W = 192, H = 2 * Math.round(W * h / w / 2), grey = ff(['-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray'], all), N = W * H;
/** Without its slow changes of brightness, and as far as it goes with an even contrast. */
function sharp(k) { const g = grey.subarray(k * N, (k + 1) * N), o = new Float32Array(N), r = 9; const sum = new Float64Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) for (let x = 0, a = 0; x < W; x++) { a += g[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + a; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.max(0, x - r), b = Math.min(W, x + r + 1), c = Math.max(0, y - r), d = Math.min(H, y + r + 1); o[y * W + x] = g[y * W + x] - (sum[d * (W + 1) + b] - sum[c * (W + 1) + b] - sum[d * (W + 1) + a] + sum[c * (W + 1) + a]) / ((b - a) * (d - c)); } return o; }
function like(A, B, s) { let ab = 0, aa = 0, bb = 0; const X = (W - 1) / 2, Y = (H - 1) / 2; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const u = X + (x - X) / s, v = Y + (y - Y) / s; if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) continue; const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * W + i, a = (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + W] * (1 - f) + A[k + W + 1] * f) * g, b = B[y * W + x]; ab += a * b; aa += a * a; bb += b * b; } return ab / Math.sqrt(aa * bb + 1e-9); }
let before = sharp(0); console.log('second, km, scale to the next picture, how alike');
for (let i = 1; i < highs.length; i++) { const now = sharp(i); let best = [1, -1]; for (let e = -.6; e <= .6; e += .02) { const s = Math.exp(e), l = like(before, now, s); if (l > best[1]) best = [s, l]; } before = now; console.log((from + (i - 1) / fps).toFixed(2), (highs[i - 1] / 1000).toFixed(2), best[0].toFixed(2), best[1].toFixed(2)); }
process.exit(0);
