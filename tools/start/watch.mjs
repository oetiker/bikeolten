// What a visitor sees while the game loads, by the clock: a film of a production build in a headless Chrome and a sheet with a picture every half second. Needs ffmpeg.
//   node tools/start/watch.mjs <folder> [--phone] [--second] [--rate=3000] [--delay=20] [--after=2] [--press=1] [--every=0.5] [--query=season=summer] [--film=<file.mp4>] [--sheet=<file.jpg>]
// The line is that of times.mjs. `--second`: the files are in the cache already; `--after`: seconds beyond `ready`; `--press`: seconds after the first picture of the table in which 'Losfahren' is pressed (nobody does without it). The shaders are those the computer knows, unless the program is new.
// The empty browser before the page, a tenth of a second at the first visit, is left out: it is black here and white elsewhere. The first picture of the page stands for it.
// Prints the times of the steps, the numbers of the wave are not to be had from outside. What the pictures cost makes the start a little slower than times.mjs says.
import { spawn } from 'node:child_process'; import { resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/start', import.meta.url));
const { chrome } = await import('../headset/chrome.mjs'), { serve } = await import('./serve.mjs');
const args = process.argv.slice(2), option = (name, other) => { const a = args.find(a => a === '--' + name || a.startsWith(`--${name}=`)); return a ? a.includes('=') ? a.slice(a.indexOf('=') + 1) : true : other; };
const folder = args.find(a => !a.startsWith('--')), phone = option('phone', false), after = Number(option('after', 2)), every = Number(option('every', 0.5)), RATE = 30;
const [w, h, ratio] = phone ? [393, 852, 2] : [1280, 800, 1], site = await serve(folder, Number(process.env.PORT ?? 5648), { rate: Number(option('rate', phone ? 1500 : 3000)), delay: Number(option('delay', phone ? 60 : 20)) });
const DEBUG = Number(process.env.DEBUG_PORT ?? 5737), c = await chrome(DEBUG, 'chrome-profile-watch', { limit: 150 }), origin = new URL(site.url).origin; await c.send('Network.disable');
await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: ratio, mobile: !!phone }); if (phone) { await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await c.send('Emulation.setTouchEmulationEnabled', { enabled: true }); }
await c.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' }); if (!option('second', false)) await c.send('Network.clearBrowserCache');
const url = site.url + '?' + [phone && 'q=phone', option('query', '')].filter(Boolean).join('&');
if (option('second', false)) { await c.go(url); await c.until(() => document.body?.classList.contains('ready'), 90); await c.sleep(3000); await c.send('Page.navigate', { url: 'about:blank' }); await c.sleep(500); }
// Frames of the screen as Chrome makes them, each with its time; of the same moment only the last one counts.
// They come over a connection of their own, because that of chrome.mjs hands no events on.
const frames = [], page = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find(t => t.type === 'page'), cast = new WebSocket(page.webSocketDebuggerUrl); await new Promise(f => cast.onopen = f); let id = 0;
const ask = (method, params = {}) => cast.send(JSON.stringify({ id: ++id, method, params }));
cast.onmessage = e => { const { method, params: p } = JSON.parse(e.data); if (method !== 'Page.screencastFrame') return; frames.push([p.metadata.timestamp * 1000, Buffer.from(p.data, 'base64')]); ask('Page.screencastFrameAck', { sessionId: p.sessionId }); };
ask('Page.enable'); ask('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: w * ratio, maxHeight: h * ratio }); await c.sleep(200); await c.go(url);
if (option('press')) {
  await c.until(() => performance.getEntriesByName('velo:table').length > 0, 90); await c.sleep(Number(option('press')) * 1000);
  const at = { ...await c.run(() => { const r = document.getElementById('go').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), button: 'left', clickCount: 1 };
  if (phone) for (const [type, touchPoints] of [['touchStart', [{ x: at.x, y: at.y }]], ['touchEnd', []]]) await c.send('Input.dispatchTouchEvent', { type, touchPoints });
  else for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, ...at }); console.log('pressed at', await c.run(() => Math.round(performance.now())));
}
await c.until(() => performance.getEntriesByName('velo:ready').length > 0, 90); await c.sleep(after * 1000 + 300);
const { zero, marks } = await c.run(() => ({ zero: performance.timeOrigin, marks: performance.getEntriesByType('mark').filter(m => /^velo:(?!tile )/.test(m.name)).map(m => [m.name.slice(5), Math.round(m.startTime)]) })); ask('Page.stopScreencast');
for (const m of marks) console.log(m[0].padEnd(14), m[1]);
const ready = marks.find(m => m[0] === 'ready')[1], end = ready + after * 1000, own = frames.filter(f => f[0] > zero), at = t => own.findLast(f => f[0] <= zero + t) ?? own[0], shown = frames.filter(f => f[0] > zero && f[0] < zero + ready), gaps = shown.map((f, i) => i ? f[0] - shown[i - 1][0] : 0).sort((a, b) => b - a);
console.log(`${shown.length} pictures up to ready, longest gaps ${gaps.slice(0, 6).map(Math.round)} ms`); // The fall and the cloud, src/dive.ts: 1.5 s, and a little more until the game has its pace. When, and how long nothing new was seen.
const fell = frames.filter(f => f[0] > zero + ready && f[0] < zero + ready + 2000).map(f => Math.round(f[0] - zero - ready));
console.log(`${fell.length} pictures in the 2 s after ready, longest gaps ${fell.map((t, i) => [t - (fell[i - 1] ?? 0), fell[i - 1] ?? 0]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(([long, from]) => `${long} ms at ${from}`).join(', ')}`);
if (c.seen.errors.length) console.log('ERRORS', c.seen.errors.slice(0, 5));
const pipe = async (list, rate, ...to) => { const p = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(rate), '-i', '-', ...to], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((f, no) => p.on('close', k => k ? no(new Error('ffmpeg ' + k)) : f())); for (const f of list) if (!p.stdin.write(f)) await new Promise(f => p.stdin.once('drain', f)); p.stdin.end(); await done; };
const times = (step, to) => Array.from({ length: Math.floor(to / step) + 1 }, (_, i) => at(i * step)[1]);
if (option('film')) await pipe(times(1000 / RATE, end), RATE, '-vf', `scale=${w * ratio}:${h * ratio},format=yuv420p`, '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-movflags', '+faststart', resolve(option('film')));
if (option('sheet')) { const list = times(every * 1000, end), cols = phone ? 9 : 5; await pipe(list, 1, '-vf', `scale=${phone ? 210 : 480}:-1,tile=${cols}x${Math.ceil(list.length / cols)}:padding=6:color=white`, '-frames:v', '1', '-q:v', '3', resolve(option('sheet'))); console.log(`${list.length} pictures, one every ${every} s, ${cols} in a row`); }
cast.close(); await site.close(); await c.close(); process.exit(c.seen.errors.length ? 1 : 0);
