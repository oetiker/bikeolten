// The normal game from three fixed cameras, driven by hand so that two versions show the same moment. Usage: normal.mjs base | new [part of an address …]
// `base` stores pictures, numbers, requests and the commit of the game; `new` does the same, says what differs from `base` and exits with 1 if anything does. Requests that contain one of the parts may differ: they are printed as `allowed`.
// `frame` counts what was drawn since the page began: the start draws its first picture in pieces, and nothing in the game reads the number.
import { execFileSync } from 'node:child_process'; import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { BASE, OUT, chrome } from './chrome.mjs';
// Share of differing pixels that still counts as the same picture. The same code against itself gave 0, once 0.00001.
const LIMIT_SHARE = 0.0001;
// The commit the game was taken from, with a + if its files have been changed since.
const git = (...a) => execFileSync('git', a, { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8' }).trim(), game = ['--', 'src', 'public', 'index.html'];
const commit = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--untracked-files=no', ...game) ? '+' : '');
const [name, ...parts] = process.argv.slice(2), stored = n => `${OUT}normal-${n}.json`;
if (name !== 'base' && name !== 'new' || name === 'base' && parts.length || parts.includes('')) { console.log('usage: normal.mjs base | new [part of an address …]'); process.exit(1); }
if (name === 'new' && !existsSync(stored('base'))) { console.log('nothing to compare with: run `normal.mjs base` first'); process.exit(1); }
const c = await chrome();
await c.go(`${BASE}?season=summer&q=full`, `let s_ = 7; Math.random = () => (s_ = (s_ * 16807) % 2147483647) / 2147483647; { let q = [], t = 1000, id = 0; window.requestAnimationFrame = f => (q.push(f), ++id); window.cancelAnimationFrame = () => {}; window.STEP = n => { for (let i = 0; i < n; i++) { const l = q; q = []; t += 16; l.forEach(f => f(t)); } }; }`);
// Pictures from the first moment on, so that the start shows its table and falls into the town; the game begins to count after that. A version without a table has nothing to draw before `ready`,
// and no picture may be drawn once the game is there: one more or less, and every leaf stands elsewhere.
for (let i = 0; ; i++) { if (await c.run(() => { const there = !!(document.body.classList.contains('ready') && window.velo && velo.arrived !== false); if (!there) STEP(1); return there; }).catch(() => false)) break; if (i > 1600) throw new Error('the game does not come'); await c.sleep(50); }
console.log('fell from the table:', await c.run(() => performance.getEntriesByName('velo:table').length > 0));
for (let i = 0; i < 60; i++) { await c.run(() => STEP(3)); await c.sleep(120); }
const info = {};
for (const [n, a, b, fov] of [['bridge', [60, -215, 3], [-60, -230, 6]], ['old-town', [-30, 97, 6], [-90, 104, 2], 68], ['hagmatt', [30, -580, 32], [40, -480, 1]]]) { await c.run((a, b, fov) => { velo.look(a, b, fov ?? 62); for (const g of [velo.life.group, velo.crows.group]) g.visible = false; }, a, b, fov); for (let i = 0; i < 6; i++) { await c.run(() => STEP(2)); await c.sleep(100); } await c.eyes(`normal-${name}-${n}`, 'STEP(1)'); info[n] = await c.run(() => velo.info()); console.log(n, JSON.stringify(info[n])); }
// Without the server and the stamps that change from one start of it to the next.
const requests = [...new Set(c.seen.requests.map(u => u.replace(BASE, '/').replace(/[?&](v|t)=\w+/, '')))].sort();
console.log('requests', requests.length, 'of a headset:', requests.filter(u => /headset|\/vr\//.test(u)), 'button', await c.run(() => !!document.querySelector('#headset')), 'errors', c.seen.errors.length);
if (c.seen.errors.length) console.log(c.seen.errors.slice(0, 4).join('\n'));
writeFileSync(stored(name), JSON.stringify({ commit, info, requests }, null, 1));
let differs = false;
if (name === 'new') {
  const base = JSON.parse(readFileSync(stored('base'), 'utf8'));
  console.log(`--- against base (game at ${base.commit}, now ${commit})`);
  const may = u => parts.some(p => u.includes(p)), only = (a, b) => a.filter(u => !b.includes(u)), gone = only(base.requests, requests).filter(u => !may(u)), added = only(requests, base.requests).filter(u => !may(u));
  if (parts.length) console.log('allowed, only in base:', only(base.requests, requests).filter(may), 'only in new:', only(requests, base.requests).filter(may));
  console.log('requests only in base:', gone); console.log('requests only in new:', added);
  differs = gone.length + added.length + c.seen.errors.length > 0;
  for (const n of Object.keys(info)) {
    const changed = Object.keys(info[n]).filter(k => k !== 'frame' && info[n][k] !== base.info[n][k]).map(k => `${k} ${base.info[n][k]} -> ${info[n][k]}`);
    const [a, b] = ['base', 'new'].map(v => 'data:image/jpeg;base64,' + readFileSync(`${OUT}shots/normal-${v}-${n}.jpg`, 'base64'));
    // Share of the pixels of which one colour differs by more than 8 of 255.
    const share = await c.run(async (a, b) => { const [x, y] = await Promise.all([a, b].map(async src => { const i = new Image(); i.src = src; await i.decode(); const o = new OffscreenCanvas(i.width, i.height).getContext('2d'); o.drawImage(i, 0, 0); return o.getImageData(0, 0, i.width, i.height); })); if (x.width !== y.width || x.height !== y.height) return 1; let n = 0; for (let k = 0; k < x.data.length; k += 4) if ([0, 1, 2].some(j => Math.abs(x.data[k + j] - y.data[k + j]) > 8)) n++; return n / (x.width * x.height); }, a, b);
    console.log(n.padEnd(9), `pixels ${(share * 100).toFixed(3)} %`, 'info', changed.length ? changed.join(', ') : 'same');
    if (changed.length || share > LIMIT_SHARE) differs = true;
  }
  console.log(differs ? 'DIFFERS' : 'SAME');
}
process.exit(differs ? 1 : 0);
