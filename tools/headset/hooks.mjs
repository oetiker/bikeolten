// What the game offers to the headset mode: fewer cars and people, switches without a note, notes for others, shoes from the saddle, and the way the mode is called.
// On the phone's town without a headset, then with ?vr=neu. The game is driven with velo.frame, so nothing depends on the speed of the computer. Last line: ALL OK.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
const c = await chrome(); let bad = 0; const ok = (n, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, more); };
/** The page, with all squares around the start loaded and its own clock stopped. */
const open = async (query, script) => {
  c.seen.requests.length = 0; await c.go(`${BASE}?season=summer&${query}`, script); await c.sleep(300); await c.until(() => document.body.classList.contains('ready'), 40);
  for (let i = 0, was = -1, n; i < 20 && (n = await c.run(() => velo.tiles.count)) !== was; i++) { was = n; await c.sleep(1200); }
  await c.run(() => { velo.renderer.setAnimationLoop(null); velo.begin(); velo.land(); velo.frame(0.01);
    /** Lets seconds pass. */
    window.pass = s => { for (let i = 0; i < s * 20; i++) velo.frame(0.05); };
    /** Everybody who is there: a number for each, and where. */
    window.there = () => { const l = velo.life, of = (list, on, at = o => o) => list.flatMap((o, i) => on(o, i) ? [[i, at(o, i).x, at(o, i).z]] : []);
      return { cars: of(l.cars, (o, i) => i > 3 && o.on), buses: of(l.cars, (o, i) => i < 4 && o.on), cyclists: of(l.cyclists.riding, o => o.x < 5e3), rests: of(l.cyclists.stops, o => o.seg >= 0), walkers: of(l.walkers, o => o.on, (_, i) => l.people.all[i]), groups: of(l.people.groups, o => o.seg >= 0), swans: of(l.swim, o => o.x < 5e3) }; };
    /** How many are drawn or could be: whoever is taken away must not stand in the picture until the game goes on. */
    window.drawn = () => { const l = velo.life; return { cars: l.traffic.all.filter(o => o.x < 5e3).length, wheels: l.traffic.kinds.reduce((n, k) => n + k.meshes.reduce((n, m) => n + m.count, 0), 0), cyclists: Math.max(...l.cyclists.levels.map(v => v.n)), people: Math.max(...[l.people.near, l.people.middle, l.people.far].flatMap(m => [...m.values()].map(v => v.n))) }; }; });
};
const count = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length])), there = () => c.run(() => there()), text = o => JSON.stringify(o);
/** Whether those who are left stand where they stood, and are as thin near by as further away: within every distance the same share of those before, give or take one. */
const evenly = async (name, before, after) => { const { x, z } = await c.run(() => ({ x: velo.me.position.x, z: velo.me.position.z })), near = (list, r) => list.filter(o => Math.hypot(o[1] - x, o[2] - z) < r).length, share = after.length / before.length, rows = [100, 200, 300].map(r => [r, near(before, r), near(after, r)]);
  ok(`${name} thinner near by as well`, after.every(o => before.some(b => text(b) === text(o))) && rows.every(([, a, b]) => Math.abs(b - a * share) <= 1), `${before.length} -> ${after.length}; ${rows.map(([r, a, b]) => `within ${r} m ${a} -> ${b}`).join(', ')}`); return rows[0]; };
const same = (a, b, ...keys) => keys.every(k => text(a[k]) === text(b[k])), part = (n, all, share) => n >= 1 && n <= Math.ceil(all * share);

await open('q=phone'); ok('nothing of a headset is loaded', !c.seen.requests.some(r => /headset|\/vr\//.test(r.replace(BASE, '/'))) && await c.run(() => !velo.headset));
// ---------- Fewer cars, fewer people ----------
await c.run(() => pass(20)); const full = await there(), usual = count(full); console.log('     usual', text(usual)); ok('a town with traffic and people', usual.cars > 9 && usual.cyclists > 9 && usual.walkers > 9 && usual.groups > 2);
await c.run(() => velo.life.share(0, 1)); let now = await there(), seen = await c.run(() => drawn());
ok('no traffic: gone at once', !now.cars.length && !now.buses.length && !now.cyclists.length && !now.rests.length && !seen.cars && !seen.wheels && !seen.cyclists, text(seen)); ok('people and swans stay where they are', same(full, now, 'walkers', 'groups', 'swans'));
const most = await c.run(() => { let n = 0; for (let i = 0; i < 400; i++) { velo.frame(0.05); const t = there(); n = Math.max(n, t.cars.length + t.buses.length + t.cyclists.length + t.rests.length); } return n; }); ok('and none comes within 20 s', most === 0, most);
await c.run(() => { velo.life.share(1, 1); pass(30); }); now = count(await there()); ok('all back within 30 s', now.cars >= usual.cars * 0.9 && now.buses >= usual.buses && now.cyclists >= usual.cyclists * 0.9, text(now));
let before = await there(); await c.run(() => velo.life.share(0.4, 1)); let after = await there(); now = count(after);
ok('little traffic', part(now.cars, count(before).cars, 0.4) && now.buses <= Math.ceil(count(before).buses * 0.4) && part(now.cyclists, count(before).cyclists, 0.4), text(now)); await evenly('cars', before.cars, after.cars); await evenly('cyclists', before.cyclists, after.cyclists); ok('nobody else notices', same(before, after, 'walkers', 'groups', 'swans'));
await c.run(() => pass(10)); now = count(await there()); ok('and it stays little', part(now.cars, usual.cars, 0.4) && part(now.cyclists, usual.cyclists, 0.4), text(now));
await c.run(() => velo.life.share(1, 1)); before = await there(); await c.run(() => velo.life.share(1, 0.35)); after = await there(); now = count(after);
ok('few people', part(now.walkers, count(before).walkers, 0.35), text(now)); const [, many, few] = await evenly('walkers', before.walkers, after.walkers); ok('enough of them near by to tell', many >= 6 && few < many * 0.6); ok('fewer groups that talk, the others where they were', now.groups <= before.groups.length * 0.6 && after.groups.every(o => before.groups.some(b => text(b) === text(o))), `${before.groups.length} -> ${now.groups}`); ok('the traffic does not notice', same(before, after, 'cars', 'buses', 'cyclists', 'rests', 'swans'));
// A jump puts everybody around the new place at once.
const jump = await c.run(() => { velo.life.share(0.4, 0.35); const { x, z } = velo.me.position, r = velo.world.nearestRoad(x - 170, z); velo.me.place(r.x, r.y, r.z, r.heading); velo.frame(0.05); const l = velo.life, room = (s, most) => Math.min(most, Math.round(s.total)); return { way: Math.hypot(r.x - x, r.z - z), now: Object.fromEntries(Object.entries(there()).map(([k, v]) => [k, v.length])), cars: room(l.stock.drive, l.cars.length - 4), walkers: room(l.stock.foot, l.walkers.length), cyclists: room(l.cyclists.stock, l.cyclists.riding.length) }; });
ok('few after a jump, too', jump.way > 150 && part(jump.now.cars, jump.cars, 0.4) && part(jump.now.cyclists, jump.cyclists, 0.4) && part(jump.now.walkers, jump.walkers, 0.35) && jump.now.groups <= Math.ceil(34 * 0.35), text(jump));
await c.run(() => { velo.life.share(1, 1); pass(30); }); now = count(await there()); ok('and all back there', now.cars >= jump.cars * 0.9 && now.cyclists >= jump.cyclists * 0.9 && now.walkers >= jump.walkers * 0.9, text(now));
// The game stands still under the menu: whoever is taken away must be gone from the picture nevertheless.
const still = await c.run(() => { document.querySelector('#help').showModal(); velo.frame(0.05); const a = drawn(); velo.life.share(0, 0); velo.frame(0.05); const b = drawn(); document.querySelector('#help').close(); velo.life.share(1, 1); return [a, b]; }); ok('acts while the game waits', still[0].cars > 9 && still[0].people > 0 && !still[1].cars && !still[1].wheels && !still[1].cyclists && !still[1].people, text(still));

// ---------- Notes, switches, small deeds ----------
const notes = await c.run(() => { const got = []; velo.game.notes((...a) => got.push(a)); velo.ui.toast('Titel', 'Text', 2.5); velo.ui.toast('Kurz', ''); const page = document.querySelector('#toast').textContent; velo.game.notes(null); velo.ui.toast('Weg', '', 1); velo.ui.hush(); return { got, page }; });
ok('notes with title, text and seconds, and on the page as well', text(notes.got) === text([['Titel', 'Text', 2.5], ['Kurz', '', 3]]) && notes.page === 'Kurz', text(notes));
const bright = () => c.run(() => { velo.frame(0.05); const v = document.getElementById('view'), o = new OffscreenCanvas(64, 32).getContext('2d'); o.drawImage(v, 0, 0, v.width, v.height / 3, 0, 0, 64, 32); const { data } = o.getImageData(0, 0, 64, 32); let n = 0; for (let i = 0; i < data.length; i += 4) n += data[i] + data[i + 1] + data[i + 2]; return n / (64 * 32 * 3); });
await c.run(() => { velo.game.notes((...a) => (window.told ??= []).push(a)); velo.game.switches.hour = 'Tag'; }); const day = await bright(); await c.eyes('hooks-day', 'velo.frame(0.05)');
await c.run(() => { velo.game.switches.hour = 'Nacht'; }); const night = await bright(); await c.eyes('hooks-night', 'velo.frame(0.05)');
ok('night: the sky is dark, the button shows the moon', night < day * 0.5 && await c.run(() => velo.game.switches.hour === 'Nacht' && document.querySelector('[data-do=hour]').textContent === '🌙'), `${day.toFixed(0)} -> ${night.toFixed(0)}`);
const mist = await c.run(() => { velo.game.switches.hour = 'Tag'; const { fog } = velo.game.sky, clear = fog.density; velo.game.switches.mist = true; const thick = fog.density; velo.game.switches.mist = false; return { clear, thick, again: fog.density }; }); ok('mist on and off', mist.thick > mist.clear * 2 && mist.again === mist.clear, text(mist));
ok('sound', await c.run(() => { const s = velo.game.switches, was = s.muted; s.muted = !was; const other = s.muted; velo.actions.sound(); const back = s.muted; s.muted = was; return other === !was && back === was; }));
ok('none of the switches leaves a note', await c.run(() => { const n = (window.told ?? []).filter(t => !/^Ton/.test(t[0])); velo.game.notes(null); return n.length === 0; }), await c.run(() => window.told ?? []));
ok('street and firs', await c.run(() => { velo.frame(0.05); const [a, b] = velo.game.firs(); return velo.game.street() === document.querySelector('#street').textContent && document.querySelector('#count').textContent.endsWith(`${a} / ${b}`) && b === velo.world.data.finds.length; }), await c.run(() => [velo.game.street(), ...velo.game.firs()]));
ok('bell and road', await c.run(() => { velo.frame(0.05); const a = velo.bike.struck; velo.game.bell(); const rung = velo.bike.struck === 0 && a > 0, p = velo.me.position, r = velo.world.nearestRoad(p.x, p.z, p.y); p.x += 3; velo.game.road(); return rung && Math.hypot(p.x - r.x, p.z - r.z) < 6; }));

// ---------- From the saddle: with shoes or without ----------
const feet = await c.run(() => { const b = velo.bike, look = () => ({ shoes: b.shoes.every(m => m.material === b.skin), rest: b.body.filter(m => !b.shoes.includes(m)).some(m => m.material === b.skin) }); velo.actions.view(); const usual = look(); b.firstPerson(true, true); const shod = look(); b.firstPerson(false); const out = look(); return { usual, shod, out }; });
ok('shoes only when asked for, the rest of the body never', !feet.usual.shoes && !feet.usual.rest && feet.shod.shoes && !feet.shod.rest && feet.out.shoes && feet.out.rest, text(feet));
// Pedals level, the eye leans a little to the left: the saddle would hide the feet.
await c.run(() => { const b = velo.bike, { x, y, z } = b.position, s = Math.sin(b.heading), k = Math.cos(b.heading), at = (ahead, left, h) => { const a = x + s * ahead + k * left, c = z + k * ahead - s * left; return [a, c, y + h - velo.world.terrain(a, c)]; }; b.crank = Math.PI / 2; velo.look(at(-0.4, 0.35, 1.6), at(0.15, 0, 0.3), 60); });
for (const shoes of [false, true]) await c.eyes(shoes ? 'hooks-feet' : 'hooks-no-feet', `velo.bike.firstPerson(true, ${shoes}); velo.frame(0.01)`); ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | '));

// ---------- The new mode in its place ----------
await open('vr=neu', readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8')); const loaded = c.seen.requests.map(r => r.replace(BASE, '/')); ok('vr=neu loads the new mode, not the trial', loaded.some(r => /\/src\/vr\/mode/.test(r)) && !loaded.some(r => /\/src\/headset/.test(r)));
const calls = await c.run(() => { const h = velo.headset, n = { poll: 0, controls: 0, mood: 0 }; for (const k of Object.keys(n)) { const own = h[k]; h[k] = function (...a) { n[k]++; return own.apply(this, a); }; } let paused = false; Object.defineProperty(h, 'paused', { configurable: true, get: () => paused });
  const run = (f, k = 20) => { n.poll = n.controls = n.mood = 0; f(); const p = velo.life.cars.map(o => [o.x, o.z]).flat().join(); for (let i = 0; i < k; i++) velo.frame(0.05); return { ...n, moved: p !== velo.life.cars.map(o => [o.x, o.z]).flat().join() }; };
  return { rides: run(() => {}), waits: run(() => { paused = true; }), again: run(() => { paused = false; }), mood: run(() => { velo.game.switches.hour = 'Abend'; velo.game.switches.mist = false; }, 0).mood, season: run(() => velo.setSeason('autumn', true), 0).mood }; });
ok('asked in every picture, also while it lets the game wait', calls.rides.poll === 20 && calls.rides.controls === 20 && calls.rides.moved && calls.waits.poll === 20 && calls.waits.controls === 0 && !calls.waits.moved && calls.again.controls === 20 && calls.again.moved, text(calls));
ok('told about hour, mist and season', calls.mood === 2 && calls.season >= 1); ok('page errors with vr=neu', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | '));
console.log(bad ? bad + ' BAD' : 'ALL OK'); process.exit(bad ? 1 : 0);
