// The movement in a film of the flight (film.mjs) as a picture shows it, without knowing anything of the clouds: how much must one picture be enlarged or reduced
// around its middle to be most like the next? Below 1 everything moves towards the middle, as when one rises. Needs ffmpeg. Run from the root of the checkout:
//   node tools/rocket/movement.mjs <film.mp4> [from=seconds] [to=seconds] [up=1.9-4.3] [down=9.6-11.6] [slow=4] [light]
// One line for every picture; with `up` and `down` it says at the end whether the clouds between these seconds always move the right way, and whether
// the picture as a whole ever becomes darker or lighter and goes back within a tenth of a second of the flight (`slow` as in film.mjs, 1), by more than FLASH of
// 255: then what lies behind the cloud has shone through it. One picture is enough, so a film in slow motion sees more than one in real time. `light`: only that.
import { spawnSync } from 'node:child_process';
const [film, ...rest] = process.argv.slice(2), { from = 0, to = 99, up, down, slow = 1 } = Object.fromEntries(rest.map(a => a.split('='))), FLASH = 8;
const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate', '-of', 'csv=p=0', film], { timeout: 20e3 }), [w, h, rate] = String(probe.stdout).trim().split(','), fps = rate.split('/').reduce((a, b) => a / b);
const W = 192, H = 2 * Math.round(W * h / w / 2), N = W * H, out = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', film, '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 30, timeout: 120e3 });
if (out.status) { console.log(String(out.stderr)); process.exit(1); } const grey = out.stdout, count = grey.length / N;
/** One picture without its slow changes of brightness: each point against the mean around it. */
function sharp(k) {
  const g = grey.subarray(k * N, (k + 1) * N), o = new Float32Array(N), r = 9, sum = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0, a = 0; x < W; x++) { a += g[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + a; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.max(0, x - r), b = Math.min(W, x + r + 1), c = Math.max(0, y - r), d = Math.min(H, y + r + 1); o[y * W + x] = g[y * W + x] - (sum[d * (W + 1) + b] - sum[c * (W + 1) + b] - sum[d * (W + 1) + a] + sum[c * (W + 1) + a]) / ((b - a) * (d - c)); }
  return o;
}
/** How alike they are, -1 to 1, when A is seen `s` times as large. */
function like(A, B, s) {
  let ab = 0, aa = 0, bb = 0; const X = (W - 1) / 2, Y = (H - 1) / 2;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const u = X + (x - X) / s, v = Y + (y - Y) / s; if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) continue; const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * W + i, a = (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + W] * (1 - f) + A[k + W + 1] * f) * g, b = B[y * W + x]; ab += a * b; aa += a * a; bb += b * b; }
  return ab / Math.sqrt(aa * bb + 1e-9);
}
let before, all = [], bad = 0; if (!rest.includes('light')) console.log('second, scale to the next picture, how alike');
if (!rest.includes('light')) for (let i = Math.round(from * fps); i < Math.min(count, to * fps); i++) {
  const now = sharp(i); if (before) { let best = [1, -1]; for (let e = -.5; e <= .5; e += .01) { const s = Math.exp(e), l = like(before, now, s); if (l > best[1]) best = [s, l]; } all.push([(i - 1) / fps, ...best]); console.log(((i - 1) / fps).toFixed(2), best[0].toFixed(2), best[1].toFixed(2)); } before = now;
}
for (const [name, span, right] of [['up', up, s => s < .995], ['down', down, s => s > 1.005]]) if (span) { const [a, b] = span.split('-').map(Number), part = all.filter(([t]) => t >= a && t <= b), wrong = part.filter(([, s]) => !right(s)); bad += wrong.length; console.log(`${name}: ${part.length} pictures, ${wrong.length} the wrong way or still`, wrong.map(l => l[0].toFixed(2)).join(' ')); }
const means = Array.from({ length: count }, (_, k) => { let sum = 0; for (let i = k * N; i < (k + 1) * N; i++) sum += grey[i]; return sum / N; }), reach = Math.max(1, Math.round(.1 * slow * fps)), flashes = [];
for (let i = Math.max(1, Math.round(from * fps)); i < Math.min(count - 1, to * fps); i++) {
  const around = f => [f(...means.slice(Math.max(0, i - reach), i)), f(...means.slice(i + 1, i + 1 + reach))], m = means[i], [a, b] = around(Math.max), [c, d] = around(Math.min), back = Math.max(Math.min(a, b) - m, m - Math.max(c, d));
  if (back > FLASH && (!up && !down || [up, down].some(s => s && i / fps >= s.split('-')[0] && i / fps <= s.split('-')[1]))) flashes.push(`${(i / fps).toFixed(2)} s: ${back.toFixed(1)}`);
}
console.log(`light: ${flashes.length} pictures that go back by more than ${FLASH}`, flashes.join(', '));
process.exitCode = bad || flashes.length ? 1 : 0; // not process.exit(): after so much calculating Node 26 now and then waits for ever in it, for its own compiler
