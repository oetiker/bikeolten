// The normal game from three fixed cameras, driven by hand so that two versions show the same moment. Usage: normal.mjs base | new
// `base` stores pictures, numbers and requests; `new` does the same and says what differs from `base`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { BASE, OUT, chrome } from './chrome.mjs';
const name = process.argv[2], stored = n => `${OUT}normal-${n}.json`;
if (name !== 'base' && name !== 'new') { console.log('usage: normal.mjs base | new'); process.exit(1); }
if (name === 'new' && !existsSync(stored('base'))) { console.log('nothing to compare with: run `normal.mjs base` first'); process.exit(1); }
const c = await chrome();
await c.go(`${BASE}?season=summer&q=full`, `let s_ = 7; Math.random = () => (s_ = (s_ * 16807) % 2147483647) / 2147483647; { let q = [], t = 1000, id = 0; window.requestAnimationFrame = f => (q.push(f), ++id); window.cancelAnimationFrame = () => {}; window.STEP = n => { for (let i = 0; i < n; i++) { const l = q; q = []; t += 16; l.forEach(f => f(t)); } }; }`);
await c.until(() => document.body.classList.contains('ready'), 80); for (let i = 0; i < 60; i++) { await c.run(() => STEP(3)); await c.sleep(120); }
const info = {};
for (const [n, a, b] of [['bridge', [60, -215, 3], [-60, -230, 6]], ['old-town', [-150, -215, 14], [-330, -160, 8]], ['hagmatt', [30, -580, 32], [40, -480, 1]]]) { await c.run((a, b) => { velo.look(a, b); for (const g of [velo.life.group, velo.crows.group]) g.visible = false; }, a, b); for (let i = 0; i < 6; i++) { await c.run(() => STEP(2)); await c.sleep(100); } await c.eyes(`normal-${name}-${n}`, 'STEP(1)'); info[n] = await c.run(() => velo.info()); console.log(n, JSON.stringify(info[n])); }
// Without the server and the stamps that change from one start of it to the next.
const requests = [...new Set(c.seen.requests.map(u => u.replace(BASE, '/').replace(/[?&](v|t)=\w+/, '')))].sort();
console.log('requests', requests.length, 'of a headset:', requests.filter(u => /headset|\/vr\//.test(u)), 'button', await c.run(() => !!document.querySelector('#headset')), 'errors', c.seen.errors.length);
if (c.seen.errors.length) console.log(c.seen.errors.slice(0, 4).join('\n'));
writeFileSync(stored(name), JSON.stringify({ info, requests }, null, 1));
if (name === 'new') {
  const base = JSON.parse(readFileSync(stored('base'), 'utf8'));
  console.log('--- against base');
  console.log('requests only in base:', base.requests.filter(u => !requests.includes(u))); console.log('requests only in new:', requests.filter(u => !base.requests.includes(u)));
  for (const n of Object.keys(info)) {
    const changed = Object.keys(info[n]).filter(k => info[n][k] !== base.info[n][k]).map(k => `${k} ${base.info[n][k]} -> ${info[n][k]}`);
    const [a, b] = ['base', 'new'].map(v => 'data:image/jpeg;base64,' + readFileSync(`${OUT}shots/normal-${v}-${n}.jpg`, 'base64'));
    // Share of the pixels of which one colour differs by more than 8 of 255.
    const share = await c.run(async (a, b) => { const [x, y] = await Promise.all([a, b].map(async src => { const i = new Image(); i.src = src; await i.decode(); const o = new OffscreenCanvas(i.width, i.height).getContext('2d'); o.drawImage(i, 0, 0); return o.getImageData(0, 0, i.width, i.height); })); if (x.width !== y.width || x.height !== y.height) return 1; let n = 0; for (let k = 0; k < x.data.length; k += 4) if ([0, 1, 2].some(j => Math.abs(x.data[k + j] - y.data[k + j]) > 8)) n++; return n / (x.width * x.height); }, a, b);
    console.log(n.padEnd(9), `pixels ${(share * 100).toFixed(3)} %`, 'info', changed.length ? changed.join(', ') : 'same');
  }
}
process.exit(0);
