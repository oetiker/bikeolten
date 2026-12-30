// The new mode (?vr) finds its level by itself; the way out of the menu; the show of the last golden fir seen with glasses. Pictures pace-*.jpg. Last line: ALL OK.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
const c = await chrome(5750, 'chrome-profile-pace'); let bad = 0; const ok = (n, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, JSON.stringify(more)); };
await c.go(`${BASE}?vr&season=summer`, readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8')); await c.sleep(500); await c.until(() => document.body.classList.contains('ready') && !!document.querySelector('#headset button:not(:disabled)'), 80);
await c.run(async () => { document.querySelector('#headset button').click(); for (let i = 0; i < 100 && !velo.headset.on; i++) await new Promise(f => setTimeout(f, 200)); });
// Drawn in slices of 36 pictures, each waited for: more at once stalls the graphics process of Chrome.
const level = () => c.run(() => velo.headset.numbers.level), ride = async (seconds, rate) => { for (let n = Math.round(seconds * rate); n > 0; n -= 36) await c.run((n, r) => { XR.step(n, 1 / r); const gl = velo.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }, Math.min(36, n), rate); }, press = i => c.run(i => { XR.right.buttons[i] = { pressed: true, value: 1 }; XR.step(2); XR.right.buttons[i] = { pressed: false, value: 0 }; XR.step(1); }, i);
ok('starts on the second level', await level() === 2, await level());
// The glasses put down for two minutes, then a part of the town that is fetched during a jump: neither is riding.
await ride(5, 55); await c.run(() => { XR.hide('hidden'); XR.step(120); XR.step(120, 1); XR.hide('visible'); }); await ride(1.6, 30); await ride(3, 55); ok('time with the glasses off does not count', await level() === 2, await level());
await c.run(() => { document.body.classList.add('away'); }); await ride(5, 30); await c.run(() => { document.body.classList.remove('away'); }); await ride(1.5, 30); await ride(3, 55); ok('nor does a town that is being fetched', await level() === 2, await level());
await ride(8, 40); ok('too few pictures: down', await level() === 1, await level());
await ride(1.5, 72); await press(5); ok('B opens the menu', await c.run(() => velo.headset.menu)); await ride(6, 30); await ride(14, 72); ok('time in the menu does not count', await level() === 1, await level());
await c.run(() => { const s = velo.headset.settings, find = s.cells.find(o => o.deed === 'close'), own = s.choose.bind(s); s.choose = () => { s.choose = own; return find; }; }); await press(0); ok('Weiterfahren closes it', await c.run(() => !velo.headset.menu));
await ride(16, 72); ok('enough pictures: up', await level() === 2, await level());
await c.run(() => { velo.headset.set({ picture: 'fluent' }); }); await ride(8, 55); ok('flüssiger: 55 pictures are too few', await level() === 1, await level());
// The show of the last fir: its night is nobody's choice. Its light changes slowly, so nothing has to be hidden: at most a dark moment at its begin and one at its end.
const hour = await c.run(() => velo.game.switches.hour); await c.run(() => { velo.party(true); }); await c.sleep(1500);
await c.run(() => { const T = window.T = { t: 0, dark: [], was: false }, { headset } = velo, tick = headset.tick; headset.tick = function (real) { T.t += real; const d = headset.numbers.view.dark === 1; if (d && !T.was) T.dark.push(+T.t.toFixed(1)); T.was = d; return tick.call(this, real); }; });
for (const s of [6, 12, 20]) { await ride(s === 6 ? 6 : 7, 30); await c.eyes(`pace-show-${s}`); }
ok('night during the show', await c.run(() => !!velo.show() && velo.game.sky.night > 0.9)); ok('not stored as chosen', await c.run(() => !('hour' in JSON.parse(localStorage.getItem('velo-headset-wahl') ?? '{}'))));
for (let i = 0; i < 6; i++) await ride(8, 30); ok('and the hour is back', await c.run(h => !velo.show() && velo.game.switches.hour === h && velo.game.sky.night < 0.5, hour), hour);
const dark = await c.run(() => T.dark); ok('no black between its begin and its end', dark.every(t => t < 0.5 || t > 46) && dark.length <= 2, dark);
// Whoever chooses Nacht during it keeps the night.
await c.run(() => { velo.party(true); }); await c.sleep(1500); await ride(8, 30); await c.run(() => { velo.headset.set({ hour: 'Nacht' }); }); await ride(1, 30); ok('Nacht chosen during the show is shown as chosen', await c.run(() => velo.headset.choices.hour === 'Nacht'));
for (let i = 0; i < 6; i++) await ride(7, 30); ok('and holds after it', await c.run(() => !velo.show() && velo.game.switches.hour === 'Nacht' && velo.game.sky.night > 0.9 && JSON.parse(localStorage.getItem('velo-headset-wahl')).hour === 'Nacht'), await c.run(() => velo.game.switches.hour));
await c.run(() => { XR.session.end(); }); await c.sleep(400); ok('the page is there again', await c.run(() => !velo.headset.on && !document.querySelector('#headset').hidden));
ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4)); console.log(bad ? bad + ' BAD' : 'ALL OK'); process.exit(bad ? 1 : 0);
