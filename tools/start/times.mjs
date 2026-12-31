// How long the start takes, step by step, and how long the page stands still in it: first and second visit, the same way every time.
// Usage: times.mjs <folder> [<folder to compare>] [--phone] [--runs=5] [--new-shaders] [--rate=<kB/s>] [--delay=<ms>] [--json[=<file>]] [--profile[=main,build,loadWorld]]; times.mjs --check. The folders hold production builds, see README.md.
// PORT: the first of the two ports the pages are served on, 5650 without it.
import { execFileSync } from 'node:child_process'; import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { SourceMap } from 'node:module'; import { cpus, loadavg } from 'node:os'; import { basename, dirname, join, resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), WORK = resolve(process.env.OUT ?? join(HERE, '../../data/raw/work/start')); process.env.OUT = WORK;
const { chrome } = await import('../headset/chrome.mjs'), { serve } = await import('./serve.mjs');
const args = process.argv.slice(2), option = name => { const a = args.find(a => a === '--' + name || a.startsWith(`--${name}=`)); return a && (a.split('=')[1] ?? true); };
const check = option('check'), folders = check ? [join(HERE, 'test')] : args.filter(a => !a.startsWith('--')), phone = !!option('phone'), runs = Number(option('runs') || (check ? 1 : 5)), profile = option('profile');
const unknown = args.filter(a => a.startsWith('--') && !/^--(phone|new-shaders|runs=\d+|rate=\d+|delay=\d+|json(=.+)?|profile(=.+)?|check)$/.test(a));
if (!folders.length || folders.length > 2 || !(runs > 0) || unknown.length) { if (unknown.length) console.log('unknown:', ...unknown); console.log('usage: times.mjs <folder> [<folder to compare>] [--phone] [--runs=5] [--new-shaders] [--rate=<kB/s>] [--delay=<ms>] [--json[=<file>]] [--profile[=main,build,loadWorld]] | --check'); process.exit(1); }
// The process has to end by way of `exit`, or the browser stays.
for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => process.exit(1));

const PORT = Number(process.env.DEBUG_PORT ?? 5736), LIMIT = Number(process.env.LIMIT ?? (phone ? 180 : 90)), VISITS = ['first visit', 'second visit'], AFTER = 3000;
const [rate, delay] = check ? [0, 0] : phone ? [1500, 60] : [3000, 20], LINE = { rate: Number(option('rate') ?? rate), delay: Number(option('delay') ?? delay) }, SCREEN = phone ? { width: 393, height: 852, deviceScaleFactor: 3, mobile: true } : { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const median = l => { const s = [...l].sort((a, b) => a - b), n = s.length; return n ? (s[n - 1 >> 1] + s[n >> 1]) / 2 : 0; }, sum = l => l.reduce((a, b) => a + b, 0), late = (promise, s, what) => Promise.race([promise, new Promise((_, no) => setTimeout(no, s * 1000, new Error(`waited ${s} s in vain: ${what}`)).unref())]);

/** Runs in the page before everything else. A message that posts the next one comes through whenever the page has a moment: the time between two of them is how long it had none. */
const PROBE = `(() => { if (self !== top || !/^http/.test(location.protocol)) return;
  const still = [], long = [], c = new MessageChannel(); let last = performance.now();
  c.port1.onmessage = () => { const now = performance.now(); if (now - last > 20) still.push([last, now - last]); last = now; c.port2.postMessage(0); }; c.port2.postMessage(0);
  new PerformanceObserver(l => l.getEntries().forEach(e => long.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  window.START = { still, long }; })()`;

/**
 * macOS keeps every shader it has ever compiled for Chrome, in a folder that no switch of the browser empties or moves. A first visit is a really first one only with shaders the computer has never seen: a
 * condition that never holds, with a number of its own, at the beginning of each `main`. The second visit of the same run gets the same number.
 */
const fresh = number => `(() => { const p = WebGL2RenderingContext.prototype, own = p.shaderSource; p.shaderSource = function (shader, source) { const vertex = this.getShaderParameter(shader, this.SHADER_TYPE) === this.VERTEX_SHADER;
  own.call(this, shader, source.replace(/void\\s+main\\s*\\(\\s*(void)?\\s*\\)\\s*\\{/, m => m + (vertex ? ' if (gl_VertexID < -${number}) { gl_Position = vec4(0.); return; } ' : ' if (gl_FragCoord.x < -${number}.) discard; '))); }; })();`;
/** Share of all processors that is busy, over one second in which this script does nothing. */
async function busy() { const read = () => cpus().map(c => c.times).reduce((n, t) => [n[0] + t.idle, n[1] + t.idle + t.user + t.sys + t.nice + t.irq], [0, 0]), a = read(); await new Promise(f => setTimeout(f, 1000)); const b = read(); return 1 - (b[0] - a[0]) / (b[1] - a[1]); }

// The limit of the browser lies well behind that of the wait for `ready`, so that a start that fails can still say why.
const browser = () => chrome(PORT, 'chrome-profile', { limit: LIMIT + 60, args: ['--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync'] });
/** Empties the profile by the browser itself: files, compiled scripts and shaders, everything stored. It is started anew afterwards, because the process of the graphics card has read the old shaders already. */
async function empty(sites) {
  const c = await browser(), clear = async (method, params) => { const r = await c.send(method, params); if (r.error) fail(`the profile was not emptied: ${method}: ${r.error.message}`); };
  await clear('Network.clearBrowserCache'); for (const s of sites) await clear('Storage.clearDataForOrigin', { origin: new URL(s.url).origin, storageTypes: 'all' }); await c.sleep(300); await c.close();
}
/** Ends everything at once: there is nothing to measure. `exit` takes the browser along. */
function fail(text) { console.log(`FAILED: ${text}`); process.exit(1); }

/** One visit in a browser process of its own. */
async function visit(site, number = 0) {
  const c = await browser(); await c.send('Network.disable'); // chrome.mjs listens to the requests; here the server counts them, and Chrome need not keep the bodies
  await c.send('Emulation.setDeviceMetricsOverride', SCREEN);
  if (phone) { await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await c.send('Emulation.setUserAgentOverride', { userAgent: IPHONE, platform: 'iPhone' }); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  if (profile) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 1000 }); }
  await c.sleep(1500); const load = await busy(), from = site.seen.length;
  if (profile) await c.send('Profiler.start');
  await c.go(site.url, (number ? fresh(number) : '') + PROBE);
  try { await late(c.until(() => performance.getEntriesByName('velo:ready').length > 0, LIMIT), LIMIT, 'velo:ready'); } catch (e) {
    const got = await late(c.run(() => performance.getEntriesByType('mark').filter(m => m.name.startsWith('velo:')).map(m => m.name.slice(5)).slice(-3)), 5, 'an answer of the page').catch(e => [e.message]), lost = site.seen.slice(from).filter(r => r.status >= 400).map(r => `${r.status} ${r.path}`);
    fail(`${site.name}: ${e.message}\n  last marks: ${got.join(', ') || 'none, so the build may be from before the marks'}\n  errors of the page: ${c.seen.errors.slice(0, 5).join('\n    ') || 'none'}\n  not served: ${lost.slice(0, 5).join(', ') || 'none'}`);
  }
  const cpu = profile && (await c.send('Profiler.stop')).result.profile;
  // What comes after the button: some seconds of the game, and the last files, which the second visit has to find in the cache.
  await c.sleep(AFTER + 200); for (let i = 0; i < 100 && site.quiet() < 1000; i++) await c.sleep(200);
  const page = await c.run(() => { let kind; try { kind = JSON.parse(localStorage.getItem('velo-trace'))?.kind; } catch {} return { ...START, kind, marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('velo:')).map(m => [m.name.slice(5), m.startTime]) }; });
  // Left in order: the game takes a page that ends without a word for a crash and starts with less next time.
  await c.send('Page.navigate', { url: 'about:blank' }); await c.sleep(300); await c.close();
  const zero = site.seen[from]?.at ?? 0, asked = site.seen.slice(from), marks = page.marks.filter(([n]) => !/^tile |^table$/.test(n)), ready = marks.find(([n]) => n === 'ready')[1];
  const steps = marks.filter(m => m[1] <= ready).map(([name, at], i, l) => ({ name, at, lasts: (l[i + 1]?.[1] ?? at) - at })), before = page.still.filter(([t]) => t < ready), longest = before.reduce((a, b) => b[1] > a[1] ? b : a, [0, 0]);
  const within = ([t, d]) => { const a = steps.filter(s => s.at <= t + 1).at(-1)?.name ?? 'before files', b = steps.filter(s => s.at < t + d - 1).at(-1)?.name ?? a; return a === b ? a : `${a} to ${b}`; };
  return { ready, steps, table: page.marks.find(([n]) => n === 'table')?.[1] ?? 0, longest: { ms: longest[1], at: longest[0], step: within(longest) }, longtask: Math.max(0, ...page.long.filter(([t]) => t < ready).map(l => l[1])), sum: sum(before.map(s => s[1]).filter(d => d > 50)),
    still: before.filter(s => s[1] > 50).map(s => ({ at: s[0], ms: s[1], step: within(s) })), after: Math.max(0, ...page.still.filter(([t]) => t >= ready && t < ready + AFTER).map(s => s[1])),
    kind: page.kind, requests: asked.length, answers304: asked.filter(r => r.status === 304).length, bytes: sum(asked.map(r => r.bytes)), missing: asked.filter(r => r.status >= 400).map(r => r.path), stale: site.program.filter(p => !asked.some(r => r.path === p && r.status === 200)), lastFile: asked.length ? Math.max(...asked.map(r => r.end)) - zero : 0, load, errors: c.seen.errors, ...cpu && { parts: parts(cpu, site) } };
}

/** The children of the named functions with everything below them, in ms: `--profile`. With a source map beside the program the names are those of the source. */
function parts(cpu, site) {
  const by = new Map(cpu.nodes.map(n => [n.id, n])), self = new Map(), all = new Map(), wanted = (profile === true ? 'main,build,loadWorld' : profile).split(',');
  cpu.samples.forEach((s, i) => self.set(s, (self.get(s) ?? 0) + cpu.timeDeltas[i] / 1000));
  const total = id => { if (!all.has(id)) all.set(id, (self.get(id) ?? 0) + sum((by.get(id).children ?? []).map(total))); return all.get(id); };
  const name = f => { const file = f.url.split('/').pop(), e = f.lineNumber >= 0 && site.maps.get(file)?.findEntry(f.lineNumber, f.columnNumber); return `${f.functionName || '(no name)'}@${e?.originalSource ? `${basename(e.originalSource)}:${e.originalLine + 1}` : file ? `${file}:${f.lineNumber + 1}` : 'browser'}`; };
  const rows = {}, add = (of, k, v) => { (rows[of] ??= {})[k] = (rows[of][k] ?? 0) + v; };
  for (const n of cpu.nodes) if (wanted.includes(n.callFrame.functionName) && n.callFrame.url) { add(n.callFrame.functionName, '(itself)', self.get(n.id) ?? 0); for (const id of n.children ?? []) add(n.callFrame.functionName, name(by.get(id).callFrame), total(id)); }
  // Beside them: what the page does that hangs below none of these.
  for (const id of cpu.nodes.find(n => n.callFrame.functionName === '(root)').children ?? []) if (!wanted.includes(by.get(id).callFrame.functionName) && by.get(id).callFrame.functionName !== '(idle)') add('at the root', name(by.get(id).callFrame), total(id));
  return rows;
}

const sites = [];
for (const [i, folder] of folders.entries()) { const s = await serve(folder, Number(process.env.PORT ?? 5650) + i, LINE), assets = join(folder, 'assets'); s.name = basename(resolve(folder)); s.visits = [[], []]; s.program = ['/index.html', ...[...readFileSync(join(folder, 'index.html'), 'utf8').matchAll(/(?:src|href)="\.?(\/assets\/[^"]+)"/g)].map(m => m[1])]; s.maps = new Map(); if (profile) for (const f of readdirSync(assets).filter(f => f.endsWith('.js.map'))) s.maps.set(f.slice(0, -4), new SourceMap(JSON.parse(readFileSync(join(assets, f), 'utf8')))); sites.push(s); }
const battery = (() => { try { return /Battery Power/.test(execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' })); } catch { return false; } })();
console.log(`${sites.map(s => s.name).join(' against ')}, ${phone ? 'imitated phone' : 'Mac'}, ${LINE.rate ? `${LINE.rate} kB/s, ${LINE.delay} ms` : 'line without limit'}, shaders ${option('new-shaders') ? 'new to' : 'known to'} the system, ${runs} runs${profile ? ', with the profiler: slower than without' : ''}${battery ? '; ON BATTERY' : ''}; load ${loadavg().map(n => n.toFixed(1)).join(' ')}, ${new Date().toISOString()}`);
await empty(sites);
// Shaders that a commit has brought are new to the computer once, and only the first run would pay for them.
if (!option('new-shaders') && !check) for (const s of sites) { console.log('not counted'.padEnd(12), s.name.padEnd(16), Math.round((await visit(s)).ready), 'ms'); await empty(sites); }
for (let n = 0; n < runs; n++) for (const s of n % 2 ? [...sites].reverse() : sites) { // in turns, and each one as often before as behind the other
  const number = option('new-shaders') ? 1000 + Math.floor(Math.random() * 1e8) : 0, l = []; for (const v of [0, 1]) { const r = await visit(s, number); s.visits[v].push(r); l.push(`${Math.round(r.ready)} ms (${r.requests} requests, ${(r.bytes / 1e6).toFixed(2)} MB, ${Math.round(r.load * 100)} % busy)`); if (r.errors.length || r.missing.length) console.log('PAGE ERRORS', r.errors.slice(0, 3), r.missing.slice(0, 3)); }
  console.log(`run ${n + 1}`.padEnd(7), s.name.padEnd(16), l.join('   ')); await empty(sites);
}
console.log('load', loadavg().map(n => n.toFixed(1)).join(' '));

const ms = n => Math.round(n).toString(), row = (label, values, wide = 24) => console.log('  ' + label.padEnd(wide), values.map((v, i) => String(v).padStart(i > 1 ? 9 : 11)).join('')), change = l => l.length === 2 ? [`${((l[0] / l[1] - 1) * 100).toFixed(1)} %`] : [];
let bad = 0;
for (const v of [0, 1]) {
  const sets = sites.map(s => s.visits[v]), of = f => sets.map(l => median(l.map(f))), names = [...new Set(sets.flat().flatMap(r => r.steps.map(s => s.name)))].filter(n => n !== 'ready');
  // Whether the visits were what they should be, for times and profiles alike.
  const valid = () => {
    const kinds = [...new Set(sets.flat().map(r => r.kind))]; console.log(`  level of the game: ${kinds}; busy before the visits: at most ${ms(Math.max(...sets.flat().map(r => r.load)) * 100)} %`);
    if (!check && (kinds.length > 1 || kinds[0] !== (phone ? 'phone' : 'full'))) { bad++; console.log(`  WRONG LEVEL: ${kinds}`); }
    if (v && sets.flat().some(r => r.requests)) { bad++; console.log('  NOT WARM: the second visit asked for something'); }
    // The page and its program have to come from the server, whole, at every single first visit: a profile that is never emptied gives equal numbers of requests, too.
    if (!v) sets.forEach((l, i) => { l.forEach((r, n) => { if (r.stale.length || r.answers304) { bad++; console.log(`  NOT COLD: ${sites[i].name}, run ${n + 1}: ${r.answers304} answers 304; not fetched: ${r.stale.join(', ') || 'nothing'}`); } }); if (new Set(l.map(r => r.requests)).size > 1) { bad++; console.log(`  NOT ALWAYS THE SAME: ${sites[i].name} asked for ${l.map(r => r.requests)} files`); } });
    // A version that breaks half way is quick.
    sets.forEach((l, i) => { const broken = l.filter(r => r.errors.length || r.missing.length).length; if (broken) { bad++; console.log(`  PAGE ERRORS: ${sites[i].name}, in ${broken} of ${l.length} visits, see above`); } });
  };
  console.log(`\n${VISITS[v]}, medians in ms`); row('', sites.map(s => s.name.slice(-10)).concat(sites.length === 2 ? ['change'] : []));
  if (profile) {
    const wanted = (profile === true ? 'main,build,loadWorld' : profile).split(','), without = wanted.filter(f => sets.some(l => !l.some(r => r.parts[f])));
    if (without.length) { console.log(`  no function named ${without.join(', ')}${without.length === wanted.length ? ': the build is minified or has none of them. Build it with --minify false --sourcemap' : ''}`); if (without.length === wanted.length) bad++; }
    for (const f of [...new Set(sets.flat().flatMap(r => Object.keys(r.parts)))]) { console.log(`  -- ${f}`); const keys = [...new Set(sets.flat().flatMap(r => Object.keys(r.parts[f] ?? {})))].map(k => [k, of(r => r.parts[f]?.[k] ?? 0)]).filter(k => Math.max(...k[1]) >= 5).sort((a, b) => b[1][0] - a[1][0]).slice(0, 40); for (const [k, l] of keys) row(k, l.map(ms), 46); }
    valid(); continue;
  }
  const step = (r, n) => r.steps.find(s => s.name === n);
  for (const n of names) { const at = of(r => step(r, n)?.at ?? NaN), lasts = of(r => step(r, n)?.lasts ?? NaN); row(`${n}`, at.map((a, i) => Number.isNaN(a) ? '-' : `${ms(a)} +${ms(lasts[i])}`)); }
  const ready = of(r => r.ready); row('ready', [...ready.map(ms), ...change(ready)]); row('  from to', sets.map(l => `${ms(Math.min(...l.map(r => r.ready)))}-${ms(Math.max(...l.map(r => r.ready)))}`));
  row('first picture of table', of(r => r.table).map(ms));
  // Its place and step are those of the run that has the median, or the next above it.
  const middle = sets.map(l => [...l].sort((a, b) => a.longest.ms - b.longest.ms)[l.length >> 1]);
  row('longest standstill', of(r => r.longest.ms).map(ms)); row('  as a long task', of(r => r.longtask).map(ms)); row('  at', middle.map(r => ms(r.longest.at))); middle.forEach((r, i) => console.log(`    in: ${r.longest.step}${sites.length > 1 ? ` (${sites[i].name})` : ''}`));
  row('sum over 50 ms', of(r => r.sum).map(ms)); row(`longest, ${AFTER / 1000} s after it`, of(r => r.after).map(ms));
  row('requests', of(r => r.requests)); row('MB', of(r => r.bytes / 1e6).map(n => n.toFixed(2)));
  middle.forEach((r, i) => { const l = r.still.filter(s => s.ms > 100); console.log(`  over 100 ms${sites.length > 1 ? ` (${sites[i].name})` : ''}: ${l.map(s => `${ms(s.ms)} at ${ms(s.at)} in ${s.step}`).join('; ') || 'none'}`); });
  valid();
  if (check) { const d = sets[0][0].longest, ok = Math.abs(d.ms - 300) <= 20 && Math.abs(sets[0][0].longtask - 300) <= 20 && d.step === 'layers' && Math.abs(sets[0][0].after - 120) <= 20; if (!ok) bad++; console.log(ok ? '  ok: 300 ms in layers, 120 ms afterwards' : '  BAD: expected 300 ms in layers and 120 ms afterwards'); }
}
if (option('json')) { const file = option('json') === true ? join(WORK, `times-${phone ? 'phone' : 'mac'}-${new Date().toISOString().replace(/\W/g, '').slice(0, 15)}.json`) : resolve(option('json')); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ phone, ...LINE, newShaders: !!option('new-shaders'), runs, when: new Date().toISOString(), sites: sites.map(s => ({ name: s.name, first: s.visits[0], second: s.visits[1] })) })); console.log('\nstored', file); }
for (const s of sites) await s.close();
console.log(bad ? `${bad} BAD` : 'DONE'); process.exit(bad ? 1 : 0);
