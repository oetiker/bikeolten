// The start when something goes wrong, for whoever wants less motion or has a weak device, and in a headset, in the real game. Called by prologue.mjs fail | calm | headset [name].
// Faults are put into the page before the game asks for anything: files that do not come, shaders that do not compile, classes that throw, a picture that is lost at a certain step.
import { readFileSync } from 'node:fs'; import { createServer } from 'node:http';
import { player } from './press.mjs';

/** In the page from its first moment on. `FILES[part of a name]`: `none` (404), a promise that says when it may come, or nothing. `AT(step, f)`: calls f right when the start gets to that step. */
const HANDS = none => `(() => {
  window.FILES = {}; window.ASKED = []; const NONE = ${JSON.stringify(none)}, rule = url => { for (const k in FILES) if (String(url).includes(k)) { ASKED.push([k, Math.round(performance.now())]); return FILES[k]; } };
  const ask = window.fetch; window.fetch = async (url, ...a) => { const r = rule(url); if (r === 'none') return ask(NONE); await r; return ask(url, ...a); };
  const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (order, ...a) { const r = rule(order?.url); if (r === 'none') post.call(this, { ...order, url: NONE }, ...a); else if (r) r.then(() => post.call(this, order, ...a)); else post.call(this, order, ...a); };
  const steps = {}; window.AT = (step, f) => { steps['velo:' + step] = f; }; const mark = performance.mark; performance.mark = function (name, ...a) { const m = mark.call(this, name, ...a), f = steps[name]; delete steps[name]; f?.(); return m; };
  window.LOSE = back => { const gl = document.getElementById('view').getContext('webgl2'), x = gl.getExtension('WEBGL_lose_context'); window.LOST = performance.now(); x.loseContext(); if (back) setTimeout(() => x.restoreContext(), back); };
  // What the graphics card is asked to draw.
  window.DRAWS = 0; const { prototype: P } = WebGL2RenderingContext; for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const own = P[name]; P[name] = function (...a) { DRAWS++; return own.apply(this, a); }; }
  let hold; window.HOLD = name => { FILES[name] = new Promise(f => { hold = f; }); }; window.RELEASE = () => hold();
})();`;
const TABLE = code => `import('/src/prologue.ts').then(({ Table }) => { ${code} });`;

/** Hands for all of this file: `open` takes code for the page along, which goes with the next page. */
async function rig(c) {
  const p = await player(c), server = createServer((q, r) => { r.writeHead(404, { 'access-control-allow-origin': '*' }); r.end(); }); await new Promise(f => server.listen(0, '127.0.0.1', f)); server.unref();
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: HANDS(`http://127.0.0.1:${server.address().port}/none`) }); let last = null;
  const open = async (code = '', size = 'wide', query = '') => {
    if (last) await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: last }); last = null; await c.send('Runtime.evaluate', { expression: 'localStorage.clear(); sessionStorage.clear()' }); c.seen.errors.length = 0;
    if (code) last = (await c.send('Page.addScriptToEvaluateOnNewDocument', { source: code })).result.identifier; await p.open(size, query);
  };
  const { ask, check, until, now } = p, trace = (vr = false) => ask(vr => JSON.parse(localStorage.getItem(vr ? 'velo-vr-trace' : 'velo-trace')), vr);
  /** Presses as soon as the button lets one. */
  const press = async (s = 60) => { const ok = await until(() => !document.getElementById('go').disabled, s); if (ok) await p.by.mouse(); return ok; };
  /** The errors that nobody caught, for there must be none, and those that were told, which have to fit `told`. */
  const errors = (name, told = null) => { const list = c.seen.errors.splice(0), more = list.filter(e => !told?.test(e)); check(!more.length, `${name}: no other errors`, more.slice(0, 4)); if (told) check(list.length > 0, `${name}: and the fault is told on the console`); };
  /** The ride has begun, the game draws, and nothing is left of the start. */
  const rides = async name => {
    const on = await p.rides(); await p.settled(); await p.glided(name); const s = await now(), drawn = await ask(async () => { const n = DRAWS; await new Promise(f => setTimeout(f, 400)); return DRAWS - n; });
    check(on && s.arrived && !s.intro && !s.table && !s.layer && s.zoom === 1 && drawn > 100, `${name}: it rides`, on && s.arrived ? drawn : s); p.once(name, s); return s;
  };
  const well = async (name, told, vr) => { const t = await trace(vr); check(told ? t.errors.some(e => told.test(e)) : !t.errors.length, `${name}: ${told ? 'the fault is noted' : 'nothing is noted'}`, t.errors); };
  return { ...p, open, press, rides, errors, trace, well };
}

export async function fail(c, wanted) {
  const { count, check, ask, until, open, now, early, arrived, settled, press, rides, errors, trace, well, by } = await rig(c);
  const waits = async name => { await c.sleep(500); const s = await now(); check(!s.table && !s.ready && s.text === 'Lädt …' && !s.able && await ask(() => getComputedStyle(document.getElementById('bar')).visibility === 'visible'), `${name}: the first page as it is without a table`, s); };
  /** Lost at a step of the start: `at`, or `later` ms after it. */
  const loses = (name, at, { size = 'wide', later = 0, back = 0, again = false } = {}) => [name, async () => {
    await open(`if (!sessionStorage.lost) AT(${JSON.stringify(at)}, () => { sessionStorage.lost = 1; setTimeout(() => LOSE(${back}), ${later}); });` + (at === 'dive' ? TABLE(`const own = Table.prototype.sink; let n = 0; Table.prototype.sink = function (dt) { if (++n === 30) LOSE(${back}); return own.call(this, dt); }`) : ''), size);
    check(await press(20), `${name}: pressed early`); check(await until(() => window.LOST && document.querySelector('#lost[open]'), 60), `${name}: 'Das Bild ist weg'`); const step = (await trace()).step;
    check(await arrived() && await until(() => !!window.velo, 20), `${name}: the rest of the loading comes to its end`, await now()); await c.sleep(1200); const s = await now(), t = await trace(), log = await ask(() => performance.getEntriesByType('mark').filter(m => m.startTime <= LOST && /^velo:/.test(m.name) && m.name !== 'velo:table').at(-1).name.slice(5));
    check(s.intro && !s.playing && !s.toasts.length, `${name}: no ride begins on a picture that is lost`, [s.intro, s.toasts]); check(!s.layer && !s.table, `${name}: neither cloud nor table left`, [s.layer, s.table]);
    check(t.end === 'lost' && t.step === log && t.errors[0]?.startsWith('webglcontextlost') && t.errors.length === 1, `${name}: the note says where it was, in '${log}'`, [t.end, t.step, step, t.errors]); check(!s.sounds.some(o => o[2] === 'running'), `${name}: nothing sounds any more`, s.sounds); errors(name);
    if (again) { await ask(() => { document.querySelector('#lost button').click(); }); await c.sleep(500); await until(() => !!window.LOG, 10); check(await until(() => window.velo?.arrived && !window.LOST, 60), `${name}: 'Einfacher weiterfahren' starts anew`); check(await ask(() => JSON.parse(localStorage.getItem('velo-trace')).kind) === 'phone', `${name}: at the lower level`); errors(name); }
  }];
  /** The way into the town breaks somewhere, and the ride that was asked for begins all the same. */
  const breaks = (name, code, told = /^(table |prologue )?Error: broken|^broken/) => [name, async () => { await open(code); check(await early() && await press(5), `${name}: pressed early`); await rides(name); errors(name, told); await well(name, /broken/); }];
  const parts = Object.fromEntries([
    ['map missing', async name => { await open(`FILES['map.webp'] = 'none';`); await waits(name); check(await press(), `${name}: the button comes with the game`); const s = await rides(name); check(!s.changes && s.texts.join() === 'Lädt …,Losfahren', `${name}: no fall`, s.texts); errors(name, /map\.webp: 404/); await well(name, /^prologue .*404/); }],
    ['map late', async name => { await open(`FILES['map.webp'] = new Promise(f => setTimeout(f, 20000));`); await waits(name); await press(); const s = await rides(name); check(s.ready < 19000 && !s.changes, `${name}: nobody waits for it`, s.ready); await until(() => performance.now() > 22000, 25); const n = await now(); check(!n.table && !n.layer, `${name}: and when it comes nothing happens`, n); errors(name); await well(name); }],
    ['far missing', async name => { await open(`FILES['far.bin'] = 'none';`); check(await early(), `${name}: the table shows the map`); await press(); const s = await rides(name); check(s.changes === 1, `${name}: and one falls from it`, s.changes); check((await ask(() => ASKED.length)) > 2, `${name}: it is asked for again and again`); errors(name); await well(name); }],
    ['far late', async name => { await open(`FILES['far.bin'] = new Promise(f => { const look = setInterval(() => { if (LOG.changes) { clearInterval(look); setTimeout(f, 1000); } }, 50); });`); check(await early(), `${name}: the table shows the map`); await press(); await rides(name); check(await until(() => velo.game.ground.far.group.children.length > 5, 15), `${name}: the distance fills later`, await ask(() => velo.game.ground.far.group.children.length)); errors(name); await well(name); }],
    ['town missing', async name => {
      await open(`FILES['town.bin'] = 'none';`); check(await early() && await press(5), `${name}: pressed early`); check(await until(() => LOG.sounds[0]?.context.state === 'running', 2), `${name}: the sound runs`);
      check(await until(() => /konnte nicht/.test(document.getElementById('go').textContent), 30), `${name}: it says that there will be no ride`, await now()); await c.sleep(300); const s = await now();
      check(!s.able && s.text === 'Olten konnte nicht geladen werden. Bitte Seite neu laden (WebGL 2 nötig).' && await ask(() => !document.getElementById('go').hasAttribute('aria-disabled')), `${name}: in the words of always`, s.text); check(s.sounds[0][2] === 'suspended', `${name}: the sound stops`, s.sounds);
      await by.mouse(); await by.Enter(); await c.sleep(100); const n = await now(); check(n.text === s.text && n.intro && n.sounds.length === 1 && n.sounds[0][2] === 'suspended', `${name}: and no press changes that`, n); errors(name, /404/); check((await trace()).end === 'closed', `${name}: it counts as closed`);
    }],
    ['shader of the paper', async name => { await open(`{ const { prototype: P } = WebGL2RenderingContext, own = P.shaderSource; P.shaderSource = function (s, text) { own.call(this, s, text.includes('uniform float fresh') ? text + ' broken' : text); }; }`); await until(() => performance.getEntriesByName('velo:layers').length, 30); await waits(name); await press(); const s = await rides(name); check(!s.changes, `${name}: no fall`); errors(name, /./); await well(name, /^prologue /); }],
    ['shader of the houses', async name => { await open(`{ const { prototype: P } = WebGL2RenderingContext, own = P.shaderSource; P.shaderSource = function (s, text) { own.call(this, s, /attribute vec4 corner, place, size/.test(text) && text.includes('tint = lit') ? text + ' broken' : text); }; }`); check(await press(20), `${name}: pressed as soon as one can`); check(await until(() => !document.body.classList.contains('table') && !LOG.ready && LOG.texts.at(-1) === 'Gleich geht es los', 30), `${name}: the table goes, the press stays`, await now()); await rides(name); errors(name, /./); await well(name, /^prologue /); }],
    ['table cannot be made', async name => { await open(`import('/src/post.ts').then(({ Post }) => { const { get } = Object.getOwnPropertyDescriptor(Post.prototype, 'target'); Object.defineProperty(Post.prototype, 'target', { get() { if (/prologue/.test(new Error().stack)) throw new Error('broken'); return get.call(this); } }); });`); await waits(name); await press(); await rides(name); errors(name, /broken/); await well(name, /^prologue .*broken/); }],
    breaks('dive throws', TABLE(`Table.prototype.dive = () => { throw new Error('broken'); };`)),
    breaks('dispose throws', TABLE(`const own = Table.prototype.dispose; Table.prototype.dispose = function () { own.call(this); throw new Error('broken'); };`)),
    breaks('building the houses throws', TABLE(`const { town } = Table.prototype; Table.prototype.town = function* (f) { yield* town.call(this, f); throw new Error('broken'); };`)),
    breaks('picture throws in the fall', TABLE(`const own = Table.prototype.sink; let n = 0; Table.prototype.sink = function (dt) { if (++n > 30) throw new Error('broken'); return own.call(this, dt); };`)),
    breaks('cloud throws in the fall', `import('/src/cloud.ts').then(({ Cloud }) => { const own = Cloud.prototype.set; Cloud.prototype.set = function (much, near) { if (much > 0.3) throw new Error('broken'); own.call(this, much, near); }; });`),
    ['ride throws', async name => { await open(`{ const own = Element.prototype.replaceChildren; Element.prototype.replaceChildren = function (...a) { if (this.id === 'toast' && !window.ONCE) { window.ONCE = 1; throw new Error('broken'); } return own.apply(this, a); }; }`); await early(); await press(); check(await until(() => LOG.playing, 60) && await settled(), `${name}: the page goes all the same`); const n = await ask(async () => { const n = DRAWS; await new Promise(f => setTimeout(f, 400)); return DRAWS - n; }), s = await now(); check(s.arrived && !s.intro && !s.layer && n > 100, `${name}: and the game draws`, [s, n]); errors(name, /broken/); await well(name, /broken/); }],
    // The browser never says that a shader is ready, as some drivers do: after a while the game asks no longer.
    ...[['', ''], [' for the headset', '&vr&level=2']].map(([more, query]) => ['links never report' + more, async name => {
      await open(`{ const { prototype: P } = WebGL2RenderingContext, own = P.getProgramParameter; P.getProgramParameter = function (p, what) { return what === 0x91B1 ? false : own.call(this, p, what); }; }` + (query ? readFileSync(new URL('../headset/stand-in.js', import.meta.url), 'utf8') : ''), 'wide', query);
      check(await press(40), `${name}: the button comes`); const s = await rides(name); check(s.ready > 19000 && s.ready < 23000, `${name}: ready after ${(s.ready / 1000).toFixed(1)} s, though nobody ever said that a shader is`, s.ready); errors(name); await well(name, /shaders/, !!query);
    }]),
    // A slow card, but one that does report: one shader after the other, half a minute for all of them. Whoever took that for silence would let the page stand still for everything that is left.
    ['links report slowly', async name => {
      await open(`{ const { prototype: P } = WebGL2RenderingContext, own = P.getProgramParameter, due = new WeakMap(); let free = 0; window.SAID = [];
        P.getProgramParameter = function (p, what) { if (what !== 0x91B1) return own.call(this, p, what); const now = performance.now(); if (!due.has(p)) due.set(p, free = Math.max(free, now) + SLOW); if (now < due.get(p)) return false; if (due.get(p) > 0) { SAID.push(Math.round(now)); due.set(p, 0); } return true; }; }`.replace('SLOW', 240));
      check(await press(40), `${name}: the button comes`); const s = await rides(name), said = await ask(() => { const all = SAID.sort((a, b) => a - b); return { first: all[0], last: all.at(-1), many: all.length, gap: Math.max(...all.slice(1).map((t, i) => t - all[i])) }; });
      check(said.last - said.first > 21000 && said.gap < 15000, `${name}: it took longer than anybody waits for silence`, said); check(s.ready > said.last - 100, `${name}: and all were waited for, ready after ${(s.ready / 1000).toFixed(1)} s`, [s.ready, said]); errors(name); await well(name);
    }],
    loses('lost with the table', 'table', { later: 300, again: true }), loses('lost in the layers', 'layers', { later: 400 }), loses('lost late in the building', 'fronts', { later: 100 }), loses('lost before the tiles', 'tiles', { later: 50 }), loses('lost at the shaders', 'shaders', { later: 60 }), loses('lost at the first picture', 'first picture', { later: 150 }), loses('lost in the fall', 'dive'),
    loses('lost on the phone in the layers', 'layers', { size: 'upright', later: 400 }), loses('lost on the phone at the first picture', 'first picture', { size: 'upright', later: 100 }),
    loses('lost and given back', 'layers', { later: 200, back: 600 }), loses('lost and given back at the first picture', 'first picture', { later: 60, back: 200 }),
  ]);
  for (const [name, part] of Object.entries(parts)) if (name.includes(wanted)) await part(name);
  return count.bad;
}

/** Less motion, by the wish of the system or by the level: the table stands still with all houses on it, nobody falls, and the cloud only fades. */
export async function calm(c, wanted) {
  const { count, check, ask, until, open, now, early, press, rides, errors, well } = await rig(c), shot = async () => (await c.send('Page.captureScreenshot', { format: 'png' })).result.data;
  /** Share of the colours that differ by more than anybody sees: the browser mixes the page and a canvas that is drawn anew a little differently from one that stands, by 2 of 255. */
  const apart = (a, b) => ask(async (...two) => { const [x, y] = await Promise.all(two.map(async d => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const o = new OffscreenCanvas(i.width, i.height).getContext('2d'); o.drawImage(i, 0, 0); return o.getImageData(0, 0, i.width, i.height).data; })); let n = 0; for (let k = 0; k < x.length; k++) if (Math.abs(x[k] - y[k]) > 4) n++; return n / x.length; }, a, b);
  const SEEN = TABLE(`const { map } = Table.prototype; Table.prototype.map = function (p) { window.TABLE = this; map.call(this, p); };`) + `HOLD('town.bin');`;
  for (const [name, size, query, less] of [['safe', 'upright', '&flat&q=safe', false], ['less motion', 'wide', '', true], ['less motion on the phone', 'upright', '', true], ['as always', 'wide', '', false]]) {
    if (!name.includes(wanted)) continue; const still = name !== 'as always';
    await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: less ? 'reduce' : 'no-preference' }] }); await open(SEEN, size === 'upright' && query ? 'plain' : size, query);
    check(await early(), `${name}: the table is there`, await now()); check(await until(() => TABLE.meshes.house.visible && (!TABLE.calm || TABLE.town_.value === 1), 20), `${name}: with houses on it`); await c.sleep(name === 'as always' ? 100 : 1200);
    // town.bin is held back, so nothing new comes.
    const [a, n] = [await shot(), await ask(() => DRAWS)]; await c.sleep(2000); const [b, m] = [await shot(), await ask(() => DRAWS)]; const moved = await apart(a, b); check(still ? moved < 1e-5 : moved > 1e-3, `${name}: two pictures 2 s apart are ${still ? 'the same' : 'not the same'}`, moved);
    if (still) {
      check(m === n, `${name}: nothing is drawn meanwhile`, m - n); check(await ask(() => TABLE.uniforms.fresh.value === 1 && TABLE.town_.value === 1), `${name}: all houses stand`);
      const [w, h] = await ask(() => [innerWidth, innerHeight]), r = await ask(() => devicePixelRatio), turn = (width, height) => c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: r, mobile: false }).then(() => c.sleep(400));
      await turn(h, w); const other = await shot(); await turn(w, h); { const back = await apart(a, await shot()); check(back < 1e-5 && other !== a, `${name}: another size is drawn anew`, back); } await c.send('Runtime.evaluate', { expression: `dispatchEvent(new Event('resize'))` }); await c.sleep(300); { const back = await apart(a, await shot()); check(back < 1e-5, `${name}: so is the same size again`, back); }
    }
    if (name === 'safe') check(await ask(() => !TABLE.meshes.tree.visible), `${name}: no trees`);
    await ask(() => RELEASE()); check(await press(5), `${name}: pressed`);
    if (still) { // While the game makes itself ready, with drawings into the same canvas on weak devices, the table stays as it is.
      await until(() => performance.getEntriesByName('velo:shaders').length, 60); await c.send('Emulation.setCPUThrottlingRate', { rate: 6 }); await c.sleep(300); const list = []; while (list.length < 60) { const s = await shot(); if (await ask(() => LOG.ready > 0)) break; list.push(s); } await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }); const most = Math.max(...await Promise.all(list.map(d => apart(list[0], d)))); check(list.length > 1 && most < 1e-5, `${name}: nor does it change until the game is ready (${list.length} pictures)`, most);
    }
    const s = await rides(name), way = await ask(() => LOG.cloud), took = s.changed - s.dive;
    if (still) { check(way.every(w => w[2] === 1), `${name}: the cloud only fades`); check(took > 200 && took < 600 && s.clear - s.changed > 200 && s.clear - s.changed < 900, `${name}: ${took} ms in, ${s.clear - s.changed} ms out`); check(way.length > 10 && way.findLast(w => !w[3])[1] === 1 && way.find(w => w[3])[1] === 1 && s.seam.apart < 1e-3, `${name}: white at the change`, s.seam); }
    else check(way.some(w => w[2] > 2), `${name}: the cloud comes nearer`);
    errors(name); await well(name);
  }
  await c.send('Emulation.setEmulatedMedia', { features: [] }); return count.bad;
}

/** With the stand-in for the glasses: the button waits for the town, and a click right then begins the session. */
export async function headset(c, wanted) {
  const { count, check, ask, until, open, now, errors, well } = await rig(c), stand = readFileSync(new URL('../headset/stand-in.js', import.meta.url), 'utf8');
  for (const [name, query, mode] of [['new', '&vr&level=2', '/src/vr/mode.ts'], ['trial', '&vr=alt', '/src/headset.ts']]) for (const quick of [true, false]) {
    if (!name.includes(wanted)) continue; const what = `${name}${quick ? '' : ', a little later'}`;
    // Pressed by the page itself in the very moment it can be, or 3 s later.
    await open(stand + `window.LET = []; window.TOOK = 0; import(${JSON.stringify(mode)}).then(m => { const { prototype: P } = m.HeadsetMode ?? m.Headset, own = P.prepare; P.prepare = async function (...a) { const t = performance.now(); await own.apply(this, a); window.TOOK = performance.now() - t; }; });
      new MutationObserver(() => { const b = document.querySelector('#headset button'); if (!b || b.disabled || b.hidden || LET.length) return; LET.push(performance.now(), LOG.changes, LOG.ready, document.body.classList.contains('table')); ${quick ? 'b.click();' : 'setTimeout(() => b.click(), 3000);'} }).observe(document, { subtree: true, childList: true, attributes: true });`, 'wide', query);
    check(await until(() => window.velo?.headset?.on, 90), `${what}: the session begins`, await now()); const s = await now(), [let_, changes, ready, table] = await ask(() => LET);
    check(changes === 1 && ready > 0 && !table, `${what}: the button waits for the arrival (${Math.round(let_ - ready)} ms after ready)`, [changes, ready, table]); check(await ask(() => EARLY === 0), `${what}: and was never open before`);
    check(s.arrived && s.zoom === 1 && !s.layer && !s.intro && !s.table, `${what}: no table, no cloud, no zoom`, s);
    // Only the glasses ask for pictures; and how long it is dark. Files and pieces of work get their time in between.
    const seen = await ask(async () => { const { headset } = velo, own = headset.poll; let n = 0; headset.poll = function (dt) { n++; own.call(this, dt); }; await new Promise(f => setTimeout(f, 400)); const free = n; const dark = () => headset.view ? headset.view.numbers.dark : headset.dark; let k = 0; do { XR.step(1); k++; if (k % 4 === 0) await new Promise(f => setTimeout(f, 10)); } while (dark() > 0 && k < 400); headset.poll = own; return { free, all: n - free, k }; });
    check(seen.free === 0 && seen.all === seen.k, `${what}: one loop only`, seen); check(seen.k < 72, `${what}: light after ${(seen.k / 72).toFixed(2)} s`, seen.k); console.log(`     ${what}: prepare took ${Math.round(await ask(() => TOOK))} ms`);
    await ask(() => XR.session.end()); await c.sleep(400); check(await ask(() => !velo.headset.on && velo.camera.zoom === 1), `${what}: and it ends`); errors(what); await well(what, null, true);
  }
  return count.bad;
}
