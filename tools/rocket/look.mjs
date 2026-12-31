// Looks at every stage of the flight (src/rocket.ts) at any hour, and measures times and memory. Needs a development server of its own and ffmpeg, then from the root of the checkout:
//   node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5720
//   BASE=http://127.0.0.1:5720/ PORT=5820 LIMIT=280 node tools/rocket/look.mjs <what> [seconds, as 2.1,9.7]
// what is one of LOOKS, a sheet of 18 pictures as the browser shows them, to be looked at: data/raw/work/rocket/look-<what>.jpg (OUT). With seconds only those, each in full size.
//   time [phone]: what a picture costs during the rise, against the opening flight at 500 m; allowed is a fifth more.
//   play [phone]: a flight by night by the real clock: the longest standstills, and new shaders. Both by themselves on the computer, or the times say nothing.
//   memory: textures, shaders, meshes, elements of the page and tiles after three flights as before the first one.
import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/rocket', import.meta.url));
const { BASE, OUT, chrome } = await import('../headset/chrome.mjs'), { fly, key, open, sheet } = await import('./page.mjs');
const WIDE = { size: [1680, 900] }, UPRIGHT = { size: [393, 852], ratio: 2, q: 'phone' };
const LOOKS = {
  tag: WIDE, nacht: { ...WIDE, hour: 'Nacht' }, abend: { ...WIDE, hour: 'Abend' }, winter: { ...WIDE, hour: 'Morgen', season: 'winter', snow: true }, nebel: { ...WIDE, mist: true }, 'nebel-nacht': { ...WIDE, hour: 'Nacht', mist: true },
  fuss: { ...WIDE, foot: true }, augen: { ...WIDE, eyes: true }, 'augen-nacht': { ...WIDE, eyes: true, hour: 'Nacht' }, handy: UPRIGHT, 'handy-nacht': { ...UPRIGHT, hour: 'Nacht' }, 'handy-winter': { ...UPRIGHT, hour: 'Morgen', season: 'winter', snow: true },
};
const TIMES = [0.02, 0.2, 0.5, 1, 1.5, 1.9, 2.1, 2.3, 2.9, 3.4, 4.2, 6.2, 8.3, 9.3, 9.9, 10.75, 11.2, 11.9];
const [what, only] = process.argv.slice(2); if (!LOOKS[what] && !['time', 'play', 'memory'].includes(what)) { console.log('what:', ...Object.keys(LOOKS), 'time', 'play', 'memory'); process.exit(1); }
const c = await chrome(Number(process.env.PORT ?? 5820), 'flight-profile');
let bad = 0; const check = (ok, line) => { console.log(ok ? 'ok  ' : 'FAIL', line); if (!ok) bad++; };
const middle = l => [...l].sort((a, b) => a - b)[l.length >> 1];

if (LOOKS[what]) {
  await open(c, BASE, LOOKS[what]); if (!await fly(c)) process.exit(1); const all = [], highs = []; let t = 0;
  for (const s of only?.split(',').map(Number) ?? TIMES) {
    while (t < s - 1e-6) { const d = Math.min(.5, s - t), n = Math.max(1, Math.round(d * 60)); await c.run((n, ms) => STEP(n, ms), n, d * 1000 / n); t += d; }
    highs.push(await c.run(() => Math.round(velo.rocket()?.now.high ?? 0))); await c.sleep(80); const jpeg = Buffer.from((await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).result.data, 'base64');
    if (only) writeFileSync(`${OUT}look-${what}-${s}.jpg`, jpeg); else all.push(jpeg);
  }
  if (!only) sheet(all, LOOKS[what] === WIDE || LOOKS[what].size[0] > 1000 ? 4 : 9, `${OUT}look-${what}.jpg`, 2560); console.log(what, highs.join(' '));
}

if (what === 'time') {
  /** Milliseconds for each of n pictures, the graphics card included. */
  const cost = (n, ms) => c.run((n, ms) => { const gl = velo.renderer.getContext(), px = new Uint8Array(4), out = []; for (let i = 0; i < n; i++) { const t = performance.now(); STEP(1, ms); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push([performance.now() - t, velo.rocket?.()?.now?.high ?? 0]); } return out; }, n, ms);
  const phone = only === 'phone'; let opening; await open(c, BASE, { ...(phone ? UPRIGHT : WIDE), before: async () => { await cost(60, 16); opening = middle((await cost(90, 16)).map(r => r[0])); } });
  for (const hour of ['Tag', 'Nacht']) {
    await c.run(h => { velo.game.switches.hour = h; STEP(30, 16); }, hour); const mat = middle((await cost(60, 16)).map(r => r[0])); if (!await fly(c)) process.exit(1);
    const l = await cost(800, 1000 / 60), rise = l.filter((r, i) => i < 138), span = (a, b) => { const s = l.filter(r => r[1] >= a && r[1] < b).map(r => r[0]); return `${middle(s).toFixed(1)} (most ${Math.max(...s).toFixed(1)})`; }, much = middle(rise.map(r => r[0]));
    check(much <= opening * 1.2, `${hour}: a picture of the rise ${much.toFixed(1)} ms, of the opening flight ${opening.toFixed(1)}, on the mat ${mat.toFixed(1)}`);
    console.log(`     by height: under 100 m ${span(1, 100)}, to 600 m ${span(100, 600)}, to 1.5 km ${span(600, 1500)}, clouds to 12 km ${span(1500, 12e3)}, to 1000 km ${span(12e3, 1e6)}, above ${span(1e6, 1e12)}`);
    console.log(`     first pictures ${l.slice(0, 5).map(r => r[0].toFixed(0)).join(' ')}, last ones ${l.slice(735, 760).map(r => r[0].toFixed(0)).join(' ')}`); await c.run(() => STEP(400, 1000 / 60));
  }
}

if (what === 'play') {
  const [w, h] = (only === 'phone' ? UPRIGHT : WIDE).size; await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: only === 'phone' ? 2 : 1, mobile: false });
  await c.go(`${BASE}?x=901&z=552&season=summer&q=${only ?? 'full'}`); await c.until(() => document.body.classList.contains('ready') && !!window.velo?.renderer, 80); await c.sleep(3000);
  await c.run(() => {
    velo.begin(); velo.land(); velo.game.switches.hour = 'Nacht'; const { me } = velo, y = velo.world.surface(900.35, 552.9, me.position.y); me.place(900.35, y, 552.9, 1); me.speed = 0;
    window.flying = () => !!velo.rocket?.()?.on; window.log = []; window.thrown = 0; const { spring } = velo.bike, own = spring.thrown; spring.thrown = row => { thrown++; return own(row); };
    let last = 0; const each = now => { if (last) log.push([now - last, thrown, flying(), velo.renderer.info.programs.length, velo.rocket?.()?.now?.high ?? 0]); last = now; requestAnimationFrame(each); }; requestAnimationFrame(each);
  });
  await c.sleep(4000); await key(c, 'keyDown'); await c.until(() => flying(), 60); await key(c, 'keyUp'); await c.until(() => !flying(), 30); await c.sleep(1500);
  const l = await c.run(() => log), start = l.findIndex(r => r[2]), end = l.findLastIndex(r => r[2]), wide = (name, part) => { const s = part.map(r => r[0]).sort((a, b) => b - a); console.log(`     ${name}: ${part.length} pictures, usually ${middle(s).toFixed(0)} ms apart, at most ${s.slice(0, 5).map(x => x.toFixed(0)).join(' ')}`); return s[0]; };
  const usual = wide('on the mat', l.filter(r => !r[1]).slice(20)); wide('bounces', l.slice(0, start).filter(r => r[1])); check(Math.max(...l.slice(0, start).filter(r => r[1]).map(r => r[0])) < Math.max(50, usual), 'no standstill of 50 ms while the rocket is fetched');
  wide('flight', l.slice(start, end + 1)); console.log('     slow ones (ms at metres):', l.slice(start, end + 32).filter(r => r[0] > 40).map(r => `${r[0].toFixed(0)} at ${r[4].toFixed(0)}`).join(', ') || 'none');
  const made = (a, b) => l[Math.min(l.length - 1, b)][3] - l[a][3]; check(made(start - 1, start + 30) <= 0 && made(end, end + 30) <= 0, `new shaders in the 30 pictures after the start ${made(start - 1, start + 30)}, after the landing ${made(end, end + 30)}`);
}

if (what === 'memory') {
  await open(c, BASE, WIDE); const state = () => c.run(() => ({ ...velo.renderer.info.memory, programs: velo.renderer.info.programs.length, elements: document.querySelectorAll('*').length, loaded: velo.tiles.info().loaded, attached: velo.tiles.info().attached }));
  // three.js counts what has been drawn once: from above one sees houses that nobody has looked at before. And the place is new to the page: its tiles are still coming.
  const over = async () => { for (const h of [8, 30, 90, 275, 700, 1500]) { await c.run(h => { velo.look([900.35, 552.9, h], [900.35, 552.8, 0], 74); STEP(3, 16); }, h); await c.sleep(100); } await c.run(() => { velo.look(); STEP(3, 16); }); };
  await over();
  let steady = 0, was = ''; for (let i = 0; i < 200 && steady < 25; i++) { await c.run(() => STEP(3, 16)); await c.sleep(200); const now = JSON.stringify(await state()); steady = now === was ? steady + 1 : 0; was = now; }
  const before = await state(), each = []; for (let i = 0; i < 3; i++) { if (!await fly(c)) process.exit(1); await c.run(() => { for (let i = 0; i < 60 && flying(); i++) { STEP(10, 1000 / 30); velo.renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); } STEP(300, 1000 / 30); }); each.push(await state()); }
  console.log('     after each flight (geometries, textures, programs):', each.map(e => `${e.geometries} ${e.textures} ${e.programs}`).join(', '));
  const after = await state(); check(JSON.stringify(before) === JSON.stringify(after), `after three flights as before: ${JSON.stringify(before)} ${JSON.stringify(after)}`);
}
console.log('errors', c.seen.errors.length, c.seen.errors.slice(0, 3).join('\n')); console.log(bad || c.seen.errors.length ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad || c.seen.errors.length ? 1 : 0);
