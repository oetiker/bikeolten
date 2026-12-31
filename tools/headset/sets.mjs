// One set of shaders before the button works, the other one afterwards (src/vr/mode.ts, src/warm.ts): how many programs are linked and when, what a change of level does while only one set is there, what stays for the next start, and what the page looks like after it all.
// sets.mjs plain rich: only these parts; also `middle` and `none`. Last line: ALL OK.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
const only = process.argv.slice(2), part = name => !only.length || only.includes(name);
let bad = 0; const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'ok  ' : 'BAD ', what, JSON.stringify(more)); };
/** Counts what is linked. `none` in the address: a browser that has no headset. */
const spy = `;(() => { const p = WebGL2RenderingContext.prototype, { linkProgram } = p; window.LINKS = 0; p.linkProgram = function (g) { LINKS++; return linkProgram.call(this, g); }; if (new URLSearchParams(location.search).has('none')) XR.supported = false; })();`;
const c = await chrome(), script = readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8').replace(/^window\.EARLY.*$/m, '') + spy;
let first = true; const open = async query => { if (first) await c.go(`${BASE}?${query}`, script); else { await c.send('Page.navigate', { url: 'about:blank' }); await c.sleep(300); await c.go(`${BASE}?${query}`); } first = false; };
const links = () => c.run(() => LINKS), stored = () => c.run(() => JSON.parse(localStorage.getItem('velo-headset-stufe')));
/** The lights as they are, and what is drawn into the shadow maps. */
const lights = () => c.run(() => { const { sky: { sun }, lamps, renderer } = velo.game; return { casts: sun.castShadow, strength: sun.shadow.intensity, drawn: renderer.shadowMap.autoUpdate, lamps: lamps.filter(l => l.visible).length, glow: lamps.every(l => l.color.r > 0.1), shadow: velo.headset.numbers.shadow }; });
const usual = l => l.casts && l.strength === 1 && l.drawn && l.lamps === 4 && l.glow, plain = l => !l.casts && l.lamps === 0;
const start = () => c.run(async () => { document.querySelector('#headset button').click(); for (let i = 0; i < 100 && !velo.headset.on; i++) await new Promise(f => setTimeout(f, 100)); XR.step(20); return velo.headset.on; });
const end = async () => { await c.run(() => { XR.session.end(); }); await c.sleep(500); }, whole = () => c.both();
/** Seconds with so many pictures each, in slices that the graphics process can take. */
const ride = async (seconds, rate) => { for (let n = Math.round(seconds * rate); n > 0; n -= 36) await c.run((n, r) => { XR.step(n, 1 / r); }, Math.min(36, n), rate); };
/** Through these levels, from 1, some pictures on each; what each of them linked. The richest one fetches more of the town, and what comes with it may be of a kind never seen before, like the first sign of a
 * place: that is no matter of the level, and would be the same on a ride there. So programs that only things which have just come have are printed, not counted. */
const through = async (...levels) => { const out = []; for (const l of levels) out.push(await c.run(l => { const n = LINKS, h = velo.headset, { info: { programs }, properties } = velo.renderer, had = new Set(programs), there = new Set(), came = new Set(); velo.scene.traverse(o => { there.add(o); }); h.choose(l - 1); h.pace.level = h.level; XR.step(40);
  if (LINKS === n) return 0; velo.scene.traverse(o => { if (!there.has(o)) for (const m of [o.material ?? []].flat()) for (const p of properties.get(m).programs?.values() ?? []) came.add(p); }); const own = programs.filter(p => !had.has(p) && !came.has(p)).length, all = LINKS - n; return own || all - programs.filter(p => !had.has(p)).length ? all : 'with something new: ' + all; }, l)); return out; }, nothing = list => list.every(n => typeof n === 'string' || n === 0);
/** The page alone for a while. */
const quiet = async () => { const n = await links(); await c.sleep(1500); return await links() - n; };

if (part('plain')) {
  await open('vr&season=summer'); await c.first(); const before = await links(); ok('first start: the plain set before the button works, and no more', before <= 112, before);
  ok('the page has no shadows and lamps yet', plain(await lights()), await lights());
  ok('starts', await start()); ok('on the second level', await c.run(() => velo.headset.numbers.level === 2)); const n = await links();
  await ride(18, 72); ok('pictures enough to climb: it stays, the rich set is not there', await c.run(() => velo.headset.numbers.level === 2), await c.run(() => velo.headset.numbers.level)); ok('down and up again', nothing(await through(1, 2)));
  await through(3); ok('nor does it go beyond by a mistake', await c.run(() => velo.headset.numbers.level === 2)); ok('nothing was linked in the session', await links() === n, await links() - n);
  await end(); ok('the climb is kept for the next start', (await stored())?.level === 3, await stored());
  await whole(); await c.sleep(300); const all = await links(); ok('after the session the rest', all > before + 50, all); ok('and the page has its lights', usual(await lights()), await lights()); const more = await quiet(); ok('nothing more is linked for the page', more === 0, more);
  ok('starts again, now where it would have climbed', await start() && await c.run(() => velo.headset.numbers.level === 3)); let l = await through(1, 2, 3, 4, 1, 4, 2); ok('all levels, nothing linked', nothing(l), l); l = await lights(); ok('the second level is really plain', plain(l) && l.shadow === 0, l); await through(3); l = await lights(); ok('the third has it all', usual(l) && l.shadow > 0, l); await through(1); await end(); ok('the page as before', usual(await lights()), await lights());
}

if (part('rich')) {
  await open('vr&season=summer&level=3'); await c.first(); const before = await links(); ok('a start on the third level: the set of the page before the button works', before <= 125, before); ok('the page as always', usual(await lights()), await lights());
  ok('starts there', await start() && await c.run(() => velo.headset.numbers.level === 3)); let l = await through(2); ok('down: nothing linked', nothing(l), l); l = await lights(); ok('no shadows are drawn, no lamp shines', l.shadow === 0 && l.strength === 0 && !l.drawn && !l.glow, l); await c.eyes('sets-down');
  await c.run(() => { velo.headset.set({ hour: 'Nacht' }); XR.step(40); }); ok('nor at night', !(await lights()).glow); await c.eyes('sets-down-night'); l = await through(3); ok('up again: nothing linked', nothing(l), l); l = await lights(); ok('with shadows and lamps', usual(l) && l.shadow > 0, l);
  l = await through(4, 1); ok('from the top to the bottom', nothing(l), l); await end(); ok('the page has its lights back', usual(await lights()), await lights());
  await whole(); const more = await quiet(); ok('then the plain set, and nothing more for the page', more === 0, [before, await links(), more]); ok('the page as before', usual(await lights()), await lights());
  await start(); l = await through(1, 3, 2, 4, 1); ok('all levels, nothing linked', nothing(l), l); l = await lights(); ok('the first level is really plain now', plain(l), l); await end(); ok('the page as before', usual(await lights()), await lights());
}

if (part('middle')) for (const level of [2, 3]) {
  await open('vr&season=summer&level=' + level); await c.first(); const before = await links(); await c.until(`LINKS > ${before + 10}`, 20); ok(`level ${level}, pressed in the middle: starts`, await start(), [before, await links()]); const n = await links(); ok('not all is there', !await c.run(() => velo.headset.whole));
  await c.sleep(1500); const l = await through(1, 2, 1, level); ok('the rest waits for the end of the session', await links() === n && nothing(l), [await links() - n, l]); await end(); await whole(); ok('and goes on after it', await links() > n + 10, await links()); ok('the page has its lights', usual(await lights()), await lights()); const more = await quiet(); ok('nothing more is linked for the page', more === 0, more);
}

if (part('none')) { await open('vr&season=summer&none'); await c.until(() => !!window.velo && velo.arrived && !velo.game.ground.far.work.length, 80); await c.sleep(500); const n = await links(); ok('no headset: only the set of the page, with its lights', n <= 120 && usual(await lights()), n); const more = await quiet(); ok('and nothing after it', more === 0, more); }

ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4)); console.log(bad ? bad + ' BAD' : 'ALL OK'); process.exit(bad ? 1 : 0);
