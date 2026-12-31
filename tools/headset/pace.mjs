// The new mode (?vr) finds its level by itself; the way out of the menu; the show of the last golden fir seen with glasses. What is kept of the level, and a picture that is lost. Pictures pace-*. pace.mjs lost: only this part, the other one is `level`. Last line: ALL OK.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
const c = await chrome(5750, 'chrome-profile-pace'); let bad = 0; const ok = (n, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, JSON.stringify(more), v ? '' : c.seen.errors.slice(-2).join(' | ')); };
const only = process.argv.slice(2), part = name => !only.length || only.includes(name);
// `refused` in the address: a browser that keeps nothing; `killed`: one that cut off the start before. On a busy computer Chrome loses the picture now and then by itself: that is said beside whatever fails then.
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8') + `;if (new URLSearchParams(location.search).has('refused')) Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refused', 'SecurityError'); } }); if (new URLSearchParams(location.search).has('killed')) localStorage.setItem('velo-trace', JSON.stringify({ kind: 'phone', q: '', when: new Date().toISOString(), step: 'ride', steps: [], riding: 9, place: '', note: '', errors: [], end: 'open', agent: '', screen: '' })); addEventListener('webglcontextlost', () => { if (!window.asked) console.error('Chrome itself lost the picture'); }, true);` });
// Drawn in slices of 36 pictures, each waited for: more at once stalls the graphics process of Chrome.
const level = () => c.run(() => velo.headset.numbers.level), ride = async (seconds, rate) => { for (let n = Math.round(seconds * rate); n > 0; n -= 36) await c.run((n, r) => { XR.step(n, 1 / r); const gl = velo.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }, Math.min(36, n), rate); }, press = i => c.run(i => { XR.right.buttons[i] = { pressed: true, value: 1 }; XR.step(2); XR.right.buttons[i] = { pressed: false, value: 0 }; XR.step(1); }, i);

if (part('level')) {
  await c.go(`${BASE}?vr&season=summer`); await c.sleep(500); await c.until(() => document.body.classList.contains('ready') && !!document.querySelector('#headset button:not(:disabled)'), 80);
  await c.run(async () => { document.querySelector('#headset button').click(); for (let i = 0; i < 100 && !velo.headset.on; i++) await new Promise(f => setTimeout(f, 200)); });
  ok('starts on the second level', await level() === 2, await level());
  // The glasses put down for two minutes, then a part of the town that is fetched during a jump: neither is riding.
  await ride(5, 55); await c.run(() => { XR.hide('hidden'); XR.step(120); XR.step(120, 1); XR.hide('visible'); }); await ride(1.6, 30); await ride(3, 55); ok('time with the glasses off does not count', await level() === 2, await level());
  await c.run(() => { document.body.classList.add('away'); }); await ride(5, 30); await c.run(() => { document.body.classList.remove('away'); }); await ride(1.5, 30); await ride(3, 55); ok('nor does a town that is being fetched', await level() === 2, await level());
  await ride(8, 40); ok('too few pictures: down', await level() === 1, await level());
  await ride(1.5, 72); await press(5); ok('B opens the menu', await c.run(() => velo.headset.menu)); await ride(6, 30); await ride(14, 72); ok('time in the menu does not count', await level() === 1, await level());
  await c.run(() => { const s = velo.headset.settings, find = s.cells.find(o => o.deed === 'close'), own = s.choose.bind(s); s.choose = () => { s.choose = own; return find; }; }); await press(0); ok('Weiterfahren closes it', await c.run(() => !velo.headset.menu));
  await ride(16, 72); ok('enough pictures: up', await level() === 2, await level());
  await c.run(() => { velo.headset.set({ picture: 'fluent' }); }); await ride(8, 55); ok('flüssiger: 55 pictures are too few', await level() === 1, await level());
  // The show of the last fir: its night is nobody's choice. Its light changes slowly, so nothing has to be hidden, from its begin to its end.
  const hour = await c.run(() => velo.game.switches.hour); await c.run(() => { velo.party(true); }); await c.sleep(1500);
  await c.run(() => { const T = window.T = { t: 0, dark: [], was: false }, { headset } = velo, tick = headset.tick; headset.tick = function (real) { T.t += real; const d = headset.numbers.view.dark === 1; if (d && !T.was) T.dark.push(+T.t.toFixed(1)); T.was = d; return tick.call(this, real); }; });
  for (const s of [6, 12, 20]) { await ride(s === 6 ? 6 : 7, 30); await c.eyes(`pace-show-${s}`); }
  ok('night during the show', await c.run(() => !!velo.show() && velo.game.sky.night > 0.9)); ok('not stored as chosen', await c.run(() => !('hour' in JSON.parse(localStorage.getItem('velo-headset-wahl') ?? '{}'))));
  for (let i = 0; i < 6; i++) await ride(8, 30); ok('and the hour is back', await c.run(h => !velo.show() && velo.game.switches.hour === h && velo.game.sky.night < 0.5, hour), hour);
  const dark = await c.run(() => T.dark); ok('no black picture during the whole show', !dark.length, dark);
  // Whoever chooses Nacht during it keeps the night.
  await c.run(() => { velo.party(true); }); await c.sleep(1500); await ride(8, 30); await c.run(() => { velo.headset.set({ hour: 'Nacht' }); }); await ride(1, 30); ok('Nacht chosen during the show is shown as chosen', await c.run(() => velo.headset.choices.hour === 'Nacht'));
  for (let i = 0; i < 6; i++) await ride(7, 30); ok('and holds after it', await c.run(() => !velo.show() && velo.game.switches.hour === 'Nacht' && velo.game.sky.night > 0.9 && JSON.parse(localStorage.getItem('velo-headset-wahl')).hour === 'Nacht'), await c.run(() => velo.game.switches.hour));
  await c.run(() => { XR.session.end(); }); await c.sleep(400); ok('the page is there again', await c.run(() => !velo.headset.on && !document.querySelector('#headset').hidden));
}

// ---------- What stays from one start to the next, and a picture that is lost ----------
if (part('lost')) {
  const STORE = 'velo-headset-stufe', stored = () => c.run(k => { const m = JSON.parse(localStorage.getItem(k)); if (m) delete m.when; return m; }, STORE),
    /** A memory as it might be, its loss some hours old, and with it the light town. */
    keep = (level, lost = 0, top, hours = 0) => c.run((k, m, light) => { const when = Date.now() - m.hours * 3.6e6; localStorage.setItem(k, JSON.stringify(light ? { level: m.level, lost: m.lost, top: m.top, when } : { level: m.level, lost: m.lost })); localStorage.setItem('velo-vr-level', JSON.stringify(light ? { level: 'safe', when } : null)); }, STORE, { level, lost, top, hours }, top !== undefined), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** What this start has loaded: the profile of src/device.ts, the fronts of the old town, and the memory as the game estimates it. */
  const load = async (query = 'vr&season=summer') => { await c.go(`${BASE}?${query}`); await ready(); }, ready = async () => { await c.sleep(500); await c.until(() => !!(document.body.classList.contains('ready') && window.velo && velo.arrived !== false), 80); await c.sleep(300); };
  const loaded = async () => { await c.until(async () => /MB/.test((await import('/src/device.ts')).trace.note), 20); return c.run(async () => { const { device, trace } = await import('/src/device.ts'); return { kind: device.kind, fronts: !!velo.game.fronts, MB: parseInt(trace.note) }; }); };
  const start = () => c.run(async () => { document.querySelector('#headset button').click(); for (let i = 0; i < 100 && !velo.headset.on; i++) await new Promise(f => setTimeout(f, 200)); XR.step(3); return velo.headset.on; }), end = async () => { await c.run(() => { XR.session.end(); }); await c.sleep(300); }, lose = async (more = '') => { await c.run(`(() => { window.asked = true; velo.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); ${more} })()`); await c.sleep(800); };
  /** Buttons and links that can be hit where they stand, and the words around them: of the dialog, or of the box at the lower edge. */
  const shown = id => c.run(id => { const b = document.getElementById(id); if (!b || b.hidden) return null; const free = [...b.querySelectorAll('button, a')].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.disabled && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; }); return { words: [...b.querySelectorAll('h2, p, pre')].filter(e => !e.hidden).map(e => e.textContent).join(' '), ways: free.map(e => e.textContent), href: free.find(e => e.href)?.href ?? '' }; }, id), click = (id, tag) => c.run((id, tag) => { document.querySelector(`#${id} ${tag}`).click(); }, id, tag);
  const plain = href => { const q = new URL(href || BASE).searchParams; return q.has('flat') && !q.has('vr'); };

  if (part('level')) await c.run(() => localStorage.clear()); await load(); const usual = await loaded(); ok('the first start of all: the usual town', usual.kind === 'phone' && usual.fronts, usual); await start(); ok('on the second level, nothing stored yet', await level() === 2 && await stored() === null);
  await ride(16, 72); ok('up to the third', await level() === 3); ok('stored at once', same(await stored(), { level: 3, lost: 0 }), await stored()); await end(); await load(); await start(); ok('the next start begins there', await level() === 3, await level()); await end();
  for (const text of ['rubbish', '{"level":9,"lost":"x"}']) { await c.run((k, t) => { localStorage.setItem(k, t); localStorage.setItem('velo-vr-level', t); }, STORE, text); await load(); const { kind } = await loaded(); await start(); ok('rubbish stored: as at the first start', kind === 'phone' && await level() === 2, text); await end(); }
  await load('vr&season=summer&refused'); await start(); ok('no memory at all: as at the first start', await c.run(() => { try { localStorage.getItem('x'); return false; } catch { return true; } }) && await level() === 2); await lose(); ok('and a lost picture has its dialog', (await shown('lost'))?.ways.length === 1, await shown('lost'));

  // Outside a session the dialog is the one of the game, and nothing is counted. What its button promises lasts a day.
  await load(); await keep(3); await lose(); let d = await shown('lost'); ok('lost on the page: the dialog of the game', same(d?.ways, ['Einfacher weiterfahren', 'Gleich nochmals']) && same(await stored(), { level: 3, lost: 0 }), d);
  await click('lost', 'button'); await ready(); ok('and its button loads less', (await loaded()).kind === 'safe'); await start(); ok('at the level reached last', await level() === 3); await end();
  // A level in the address: a test that leaves everything stored alone.
  await keep(3, 1, 3); const kept = await stored(); await load('vr&season=summer&level=4'); const { kind } = await loaded(); await start(); ok('?level=4 begins at 4, in the usual town', await level() === 4 && kind === 'phone'); await ride(3, 72); await end(); await start(); await lose(); ok('?level: nothing stored changes, not even by a loss', same(await stored(), kept), await stored());

  // The first loss: counted there and then, a lighter start one level lower, at the same place.
  await keep(4); await load(); await start(); ok('begins at the fourth', await level() === 4); await c.run(() => { const r = velo.world.nearestRoad(-60, 100); velo.me.place(r.x, r.y, r.z, r.heading); }); await ride(1, 72); const place = await c.run(() => [velo.bike.position.x, velo.bike.position.z]);
  await c.run(k => { document.getElementById('view').addEventListener('webglcontextlost', () => { window.atOnce = localStorage.getItem(k); }); }, STORE); await lose(); ok('counted there and then, one level lower', await c.run(() => { const m = JSON.parse(window.atOnce), age = Date.now() - m.when; return m.level === 3 && m.top === 3 && m.lost === 1 && age >= 0 && age < 6e4; }), await c.run(() => window.atOnce));
  d = await shown('lost'); ok('the session is over, one way on, no button behind it', same(d?.ways, ['Einfacher weiterfahren']) && await c.run(() => !XR.session && !velo.headset.on && document.querySelector('#headset').hidden), d); await c.shot('pace-lost-1');
  await click('lost', 'button'); await ready(); let light = await loaded(); ok('the next start loads less', light.kind === 'safe' && !light.fronts && light.MB < usual.MB * 0.8, { usual, light }); d = await shown('headset'); ok('a note, and the button of the glasses', same(d?.ways, ['3D-Brille starten']) && /verloren/.test(d.words), d); await c.shot('pace-lost-1-next');
  const way = await c.run(([x, z]) => Math.hypot(velo.bike.position.x - x, velo.bike.position.z - z), place); ok('at the same place', way < 5, way); await start(); ok('one level lower', await level() === 3, await level()); await c.eyes('pace-lost-light', 'XR.step(90)');
  await c.run(() => { velo.headset.set({ picture: 'rich' }); }); await ride(18, 72); ok('the level that was lost is barred', await level() === 3, await level()); await end(); ok('less than 60 s forget nothing', same(await stored(), { level: 3, lost: 1, top: 3 }), await stored());

  // The second in a row, in a session of the same page.
  await start(); await lose(); d = await shown('lost'); ok('the second loss in a row', same(await stored(), { level: 2, lost: 2, top: 2 }) && same(d?.ways, ['Ohne Brille fahren']) && /Das Bild ist zweimal verloren gegangen\. Ohne Brille geht es weiter:/.test(d.words) && plain(d.href), d); await c.shot('pace-lost-2');
  await load(); d = await shown('headset'); ok('from then on a link in place of the button', same(d?.ways, ['Ohne Brille fahren']) && /zweimal verloren/.test(d.words) && plain(d.href), d); await c.shot('pace-lost-2-next');
  await click('headset', 'a'); await ready(); light = await loaded(); ok('and it leads to the game without glasses, not to the heaviest', light.kind === 'phone' && await c.run(() => !velo.headset && !document.querySelector('#headset') && !document.querySelector('#go').disabled), await c.run(() => location.search));
  // A start there that was cut off is followed by the simplest one, although the link names the town of the phone; elsewhere `q` decides, as always.
  for (const [query, kind] of [['q=phone&killed', 'phone'], ['flat&q=phone&killed', 'safe'], ['flat&q=phone', 'safe']]) { await load(`season=summer&${query}`); const got = (await loaded()).kind; ok(`${query}: ${kind}`, got === kind, got); } await c.run(() => { localStorage.removeItem('velo-level'); });
  // The next day the button is there again by itself, and the level has stayed.
  await keep(3, 2, 3, 23); await load(); ok('after 23 hours still the link', same((await shown('headset'))?.ways, ['Ohne Brille fahren']));
  await keep(3, 2, 3, 25); await load(); d = await shown('headset'); ok('after 25 hours the button is back, without a note, and the usual town', same(d?.ways, ['3D-Brille starten']) && !d.words && (await loaded()).kind === 'phone', d);
  await start(); ok('the level has stayed', await level() === 3, await level()); await ride(16, 72); ok('and may climb again', await level() === 4, await level()); await lose(); ok('a loss then is the first again', same(await stored(), { level: 3, lost: 1, top: 3 }) && same((await shown('lost'))?.ways, ['Einfacher weiterfahren']), await stored());

  // 60 s of riding that end in order.
  await keep(1, 1, 2); await load(); await start(); await ride(30, 2); await press(5); await ride(40, 2); await press(5); ok('the menu is closed again', await c.run(() => !velo.headset.menu)); await ride(2, 72); await end(); ok('time in the menu is not riding', (await stored()).lost === 1, await stored());
  await start(); await ride(64, 2); ok('not before the end', (await stored()).lost === 1, await stored()); await end(); ok('60 s that end in order end the row, not the limit', same(await stored(), { level: 1, lost: 0, top: 2 }), await stored()); await load(); light = await loaded(); ok('nor the light town', light.kind === 'safe', light);

  // The page may hear of the end before it hears of the loss, or even before the loss is marked: neither is an end in order. Counted once.
  for (const [name, order] of [['marked before the end', "XR.session.end();"], ['marked after the end', null]]) {
    await keep(4, 1, 4); await load(); await start(); await c.run(() => { velo.headset.pace.second = () => velo.headset.level; }); await ride(64, 2);
    if (order) await lose(order); else { await end(); ok('looks like an end in order', (await stored()).lost === 0, await stored()); await lose(); }
    ok(`a session that ends by the loss, ${name}, is a loss`, same(await stored(), { level: 3, lost: 2, top: 3 }) && same((await shown('lost'))?.ways, ['Ohne Brille fahren']), await stored());
  }
  // The browser may give the picture back before the session has ended: the loss stays one.
  await keep(4, 1, 4); await load(); await start(); await c.run(() => { velo.headset.pace.second = () => velo.headset.level; const { session } = XR, end = session.end; session.end = async () => { window.finish = () => end.call(session); }; }); await ride(64, 2);
  await c.run(async () => { window.asked = true; const gl = velo.renderer.getContext(), more = gl.getExtension('WEBGL_lose_context'), v = document.getElementById('view'), heard = name => new Promise(f => v.addEventListener(name, f, { once: true })); let next = heard('webglcontextlost'); more.loseContext(); await next; next = heard('webglcontextrestored'); await new Promise(f => setTimeout(f, 100)); more.restoreContext(); await next; });
  const given = await c.run(async () => { const out = { back: !velo.renderer.getContext().isContextLost(), on: velo.headset.on, waits: !!window.finish }; await window.finish(); return out; }); await c.sleep(300); ok('a picture given back before the end is a loss all the same', given.back && given.on && given.waits && same(await stored(), { level: 3, lost: 2, top: 3 }) && await c.run(() => document.querySelector('#headset').hidden), { ...given, stored: await stored() });
  // The loss while the session is being handed over.
  for (const [name, soon] of [['at once', true], ['a moment later', false]]) {
    await keep(4); await load(); await c.run(async soon => { window.asked = true; const gl = velo.renderer.getContext().getExtension('WEBGL_lose_context'); velo.renderer.xr.setSession = async () => { if (soon) gl.loseContext(); throw new Error('no memory'); }; document.querySelector('#headset button').click(); for (let i = 0; i < 100 && !/no memory/.test(document.querySelector('#headset pre').textContent) && !document.querySelector('#lost'); i++) await new Promise(f => setTimeout(f, 50)); if (!soon) gl.loseContext(); }, soon); await c.sleep(800);
    ok(`lost during the start, known ${name}: counted once`, same(await stored(), { level: 3, lost: 1, top: 3 }) && same((await shown('lost'))?.ways, ['Einfacher weiterfahren']), await stored());
  }
  c.seen.errors = c.seen.errors.filter(e => !/context.?lost/i.test(e));
}

ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4)); console.log(bad ? bad + ' BAD' : 'ALL OK'); process.exit(bad ? 1 : 0);
