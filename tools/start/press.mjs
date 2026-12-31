// The button of the first page and the way from the table into the town, in the real game: pressed early, on the way, late, twice or not at all, with a finger, the mouse
// and a key; both cameras at the change; all firs found before; a page nobody looks at; a headset put on during the dive. Called by prologue.mjs press [name] | seam.
import { readFileSync } from 'node:fs';
import { BASE } from '../headset/chrome.mjs';

/** Written down in the page from its first moment on, in milliseconds: what is told to whoever plays, what is heard, and the dive as src/prologue.ts goes through it. */
const WATCH = `(() => {
  const log = window.LOG = { ready: 0, playing: 0, dive: 0, changed: 0, changes: 0, clear: 0, toasts: [], sounds: [], texts: [], cloud: [], seam: null }, t = () => Math.round(performance.now());
  let toast = 0, text = ''; new MutationObserver(() => {
    const { body } = document, go = document.getElementById('go'), note = document.getElementById('toast'); if (!body) return;
    if (!log.ready && body.classList.contains('ready')) log.ready = Math.floor(performance.getEntriesByName('velo:ready')[0]?.startTime ?? t()); if (!log.playing && log.ready + log.changes && !body.classList.contains('intro')) log.playing = t();
    if (go && go.textContent !== text) log.texts.push(text = go.textContent); const b = note?.firstElementChild; if (b && b !== toast) { toast = b; log.toasts.push([t(), b.textContent]); }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  const Own = window.AudioContext; window.AudioContext = class extends Own { constructor() { super(); log.sounds.push({ at: t(), first: this.state, context: this }); } };
  import('/src/prologue.ts').then(({ Table }) => {
    const { dive } = Table.prototype; Table.prototype.dive = function (to, cloud, change) {
      log.dive = t(); log.to = to; let much = 0, there = false;
      return dive.call(this, to, (m, n) => { log.cloud.push([t(), much = m, n, there]); if (there && !m) log.clear = t(); cloud(m, n); }, () => {
        const way = c => { c.updateMatrixWorld(); const e = c.matrixWorld.elements, p = c.projectionMatrix.elements; return [c.position.x, c.position.y, c.position.z, e[4], e[5], e[6], e[8], e[9], e[10], p[0], p[5]]; }, own = way(this.camera);
        there = true; log.changes++; log.changed = t(); log.seam = { much, apart: Math.max(...way(to).map((v, i) => Math.abs(v - own[i]))) }; change();
      });
    };
  });
})();`;

export async function press(c, what, wanted) {
  let bad = 0; const check = (ok, text, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', text, ok && more === '' ? '' : JSON.stringify(more)); };
  /** Asks the page something without a gesture of the user coming along, which chrome.mjs sends with everything: a sound may begin only with one. */
  const ask = async (f, ...a) => { const r = await c.send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'failed'); return r.result?.result?.value; };
  const until = async (f, s = 40, every = 15) => { for (const end = Date.now() + s * 1000; Date.now() < end; await c.sleep(every)) if (await ask(f).catch(() => false)) return true; return false; };
  const SIZES = { wide: [1280, 800, 1, ''], upright: [393, 852, 2, '&q=phone'] };
  const open = async (size = 'wide', query = '') => {
    const [width, height, deviceScaleFactor, q] = SIZES[size]; await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }); await c.send('Emulation.setTouchEmulationEnabled', { enabled: size === 'upright' });
    await c.go(`${BASE}?season=summer${q}${query}`); await c.sleep(100); await until(() => !!window.LOG && !!document.getElementById('go'));
  };
  const middle = () => ask(() => { const r = document.getElementById('go').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const by = {
    touch: async () => { const at = await middle(); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); },
    mouse: async () => { const at = { ...await middle(), button: 'left', clickCount: 1 }; await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }); },
    Enter: async () => { const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }; await c.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...key }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key }); },
  };
  const now = () => ask(() => { const { cloud, sounds, to, ...log } = LOG, go = document.getElementById('go'); return { ...log, sounds: sounds.map(s => [s.at, s.first, s.context.state]), text: go.textContent, able: !go.disabled, intro: document.body.classList.contains('intro'), table: document.body.classList.contains('table'), arrived: window.velo?.arrived, zoom: window.velo?.camera.zoom, layer: !!document.getElementById('cloud') }; });
  const early = () => until(() => document.body.classList.contains('table') && !document.getElementById('go').disabled && !document.body.classList.contains('ready'), 20);
  const diving = () => until(() => LOG.dive && performance.now() - LOG.dive > 250 && !LOG.changes, 60, 5), arrived = () => until(() => LOG.ready && (window.velo?.arrived ?? true), 60), rides = () => until(() => LOG.playing > 0, 60);
  const settled = () => until(() => !document.getElementById('cloud') && window.velo?.camera.zoom === 1, 10), errors = name => { check(!c.seen.errors.length, `${name}: no errors`, c.seen.errors.splice(0).slice(0, 4)); };
  const dived = (name, s) => check(s.changes === 1 && s.dive >= s.ready && s.changed - s.dive > 700 && s.arrived === true && !s.table && s.zoom === 1 && !s.layer, `${name}: one dive after ready, then the town, no cloud and no zoom left`, { ready: s.ready, dive: s.dive, changed: s.changed, clear: s.clear, zoom: s.zoom, layer: s.layer });
  const once = (name, s) => check(s.toasts.filter(t => t[1] === 'Gute Fahrt!').length === 1 && !s.intro, `${name}: 'Gute Fahrt!' once`, s.toasts);
  /** Metres from the camera to the bike. */
  const glided = name => until(() => velo.camera.position.distanceTo(velo.bike.position) < 9, 8).then(ok => check(ok, `${name}: the camera glides down to the bike`));
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });

  const parts = {
    ...Object.fromEntries([['touch', 'upright'], ['mouse', 'wide'], ['Enter', 'wide']].map(([way, size]) => [`early ${way}`, async name => {
      await open(size); check(await early(), `${name}: the button waits with the first picture of the table`, await now()); const before = await now(); check(before.text === 'Losfahren' && !before.sounds.length && !before.ready, `${name}: it reads 'Losfahren', nothing is heard yet`, before.text);
      await by[way](); await c.sleep(60); const s = await now(); check(s.text === 'Gleich geht es los' && s.able && s.intro && !s.ready, `${name}: then 'Gleich geht es los', and the page stays`, s); check(await ask(() => document.getElementById('go').getAttribute('aria-live')) === 'polite', `${name}: which is read out`);
      check(await until(() => LOG.sounds[0]?.context.state === 'running', 2), `${name}: the sound runs at once`, (await now()).sounds); await c.shot(`press-${way}`);
      if (way === 'Enter') { await by.Enter(); await by.mouse(); await c.sleep(100); } // again and again
      await rides(); const at = await now(); check(at.ready && at.playing >= at.changed && at.changed >= at.ready, `${name}: the ride begins with the change`, { ready: at.ready, changed: at.changed, playing: at.playing });
      check(await settled(), `${name}: cloud and zoom end`); await glided(name); const end = await now(); dived(name, end); once(name, end); check(end.sounds.length === 1 && end.sounds[0][2] === 'running', `${name}: one sound, still running`, end.sounds); errors(name);
    }])),
    async dive(name) {
      await open(); check(await diving(), `${name}: caught on the way`, await now()); await by.mouse(); const s = await now(); check(s.changes === 0 && s.intro && s.text === 'Gleich geht es los', `${name}: pressed on the way, it goes on`, [s.changes, s.intro, s.text]);
      await rides(); await settled(); const end = await now(); check(end.playing >= end.changed, `${name}: the ride begins with the change`); dived(name, end); once(name, end); check(end.sounds.length === 1, `${name}: the sound has begun`, end.sounds); errors(name);
    },
    async late(name) {
      await open(); await arrived(); await settled(); const s = await now(); check(s.intro && s.able && s.text === 'Losfahren' && !s.sounds.length && !s.toasts.length, `${name}: not pressed, the first page stays over the town`, s); dived(name, s);
      const turn = []; for (let i = 0; i <= 10; i++) { turn.push(await ask(() => { const { x, y, z } = velo.camera.position; return [Math.hypot(x + 130, z + 60), y, Math.atan2(x + 130, z + 60)]; })); if (i < 10) await c.sleep(1000); }
      check(turn.every(([r, y]) => Math.abs(r - 430) < 1 && Math.abs(y - 500) < 1) && turn.every((p, i) => !i || p[2] > turn[i - 1][2] + 0.02), `${name}: the camera circles for 10 s`, turn.map(p => +p[2].toFixed(2)));
      await by.touch(); await by.touch(); await c.sleep(50); const on = await now(); check(!on.intro && on.text === 'Losfahren', `${name}: a press begins at once`, on.text); await glided(name); once(name, await now()); errors(name);
    },
    async gold(name) {
      const names = await ask(async () => { while (!window.velo) await new Promise(f => setTimeout(f, 100)); return velo.world.data.finds.map(f => f[0]); }).catch(() => null) ?? (await open(), await arrived(), await ask(() => velo.world.data.finds.map(f => f[0])));
      await ask(l => localStorage.setItem('velo-olten-funde', JSON.stringify(l)), names); await open(); await early(); await by.mouse(); await rides(); await c.sleep(300); const s = await now(), all = s.toasts.filter(t => /goldenen Tannen/.test(t[1]));
      check(all.length === 1 && all[0][0] >= s.changed && s.changed > 0, `${name}: the bike of whoever has found all is told of after the arrival, once`, s.toasts); check(await ask(() => velo.gold.value === 1 && localStorage.getItem('velo-olten-gold') === '1'), `${name}: it is golden`); await settled(); dived(name, await now()); errors(name);
      await ask(() => { localStorage.removeItem('velo-olten-funde'); localStorage.removeItem('velo-olten-gold'); });
    },
    async hidden(name) {
      // Another tab in front. Page.setWebLifecycleState freezes the page as well, but a headless Chrome never shows it again afterwards.
      const targets = async () => (await c.send('Target.getTargets')).result.targetInfos.filter(t => t.type === 'page'), [{ targetId: own }] = await targets();
      const away = async ms => { const { targetId } = (await c.send('Target.createTarget', { url: 'about:blank' })).result; await c.sleep(ms / 2); const seen = await ask(() => document.visibilityState); await c.sleep(ms / 2); await c.send('Target.closeTarget', { targetId }); await c.send('Target.activateTarget', { targetId: own }); check(seen === 'hidden', `${name}: nobody saw it for ${ms / 1000} s`); };
      await open(); await early(); await by.mouse(); await away(2500); check(await rides() && await settled(), `${name}: put away while loading, it ends in the town`, await now()); { const s = await now(); check(s.changes <= 1 && s.arrived && !s.table, `${name}: with one change at most`, s.changes); once(name, s); errors(name); }
      await open(); check(await diving(), `${name}: caught on the way`); await away(2500); check(await arrived() && await settled(), `${name}: put away on the way, it ends in the town`, await now()); { const s = await now(); check(s.changes === 1 && s.intro && s.text === 'Losfahren', `${name}: the first page waits there`, [s.changes, s.text]); } await by.Enter(); check(await rides(), `${name}: and the ride begins`); errors(name);
    },
    async waiting(name) {
      // Hidden until long after the game is ready: that waits for no picture, and the fall waits for whoever comes back.
      const { targetId } = (await c.send('Target.getTargets')).result.targetInfos.find(t => t.type === 'page'); await open(); check(await early(), `${name}: the table is there`); const other = (await c.send('Target.createTarget', { url: 'about:blank' })).result.targetId;
      check(await until(() => LOG.ready > 0, 60), `${name}: ready, though nobody looks`); await c.sleep(1500); const s = await now(); check(s.changes === 0 && s.arrived === false, `${name}: the fall waits`, [s.changes, s.arrived]);
      await c.send('Target.closeTarget', { targetId: other }); await c.send('Target.activateTarget', { targetId }); check(await arrived() && await settled(), `${name}: and comes`); const end = await now(); check(end.changes === 1 && end.intro && end.zoom === 1, `${name}: once`, end.changes); errors(name);
    },
    async headset(name) {
      const { identifier } = (await c.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(new URL('../headset/stand-in.js', import.meta.url), 'utf8') })).result;
      for (const [when, at] of [['in the fall', 'LOG.ready'], ['while the cloud opens', 'LOG.changes'], ['in the glide', 'LOG.clear']]) {
        await open('wide', '&vr&level=2'); await ask(at => new Promise(f => { const look = setInterval(() => { const button = document.querySelector('#headset button'); if (!window.velo || !eval(at) || button?.disabled !== false) return; clearInterval(look); button.click(); f(); }, 1); }), at);
        await ask(() => { const { xr } = velo.renderer; xr.addEventListener('sessionstart', () => { LOG.session = [LOG.changes, velo.camera.zoom, performance.now()]; }); }); check(await until(() => velo.headset.on, 10), `${name}, ${when}: the session begins`);
        const s = await now(), counted = await ask(async () => { const { headset } = velo, own = headset.poll; let n = 0, zooms = new Set(); headset.poll = function (dt) { n++; own.call(this, dt); }; for (let i = 0; i < 20; i++) { zooms.add(velo.camera.zoom); await new Promise(f => setTimeout(f, 25)); } const free = n; XR.step(10); headset.poll = own; return [free, n - free, [...zooms]]; });
        const caught = when === 'in the fall' ? s.session?.[0] === 0 : s.session?.[0] === 1 && s.session[1] < 1; check(caught, `${name}, ${when}: it was caught there`, s.session);
        check(s.arrived && s.zoom === 1 && !s.layer && !s.intro && !s.table, `${name}, ${when}: dive, cloud and zoom are over at once`, s); check(counted[0] === 0 && counted[1] === 10 && counted[2].join() === '1', `${name}, ${when}: only the headset asks for pictures`, counted);
        await ask(() => XR.session.end()); await c.sleep(400); check(await ask(() => velo.camera.zoom === 1 && !velo.headset.on), `${name}, ${when}: and it ends`); once(`${name}, ${when}`, await now()); errors(`${name}, ${when}`);
      }
      await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    },
  };
  if (what === 'seam') for (const size of Object.keys(SIZES)) {
    await open(size); await arrived(); await settled(); const s = await now(), way = await ask(() => LOG.cloud), near = way.map(w => w[2]); dived(size, s);
    check(s.seam?.much === 1 && s.seam.apart < 1e-3, `${size}: place, direction and opening of both cameras agree, in the white`, s.seam); check(near.length > 10 && near.every((v, i) => !i || v >= near[i - 1]), `${size}: the cloud comes nearer, never back`, near.map(v => +v.toFixed(2)));
    check(way.findLast(w => !w[3])?.[1] === 1 && way.find(w => w[3])?.[1] === 1, `${size}: white before and after the change`); errors(size);
  }
  else for (const [name, part] of Object.entries(parts)) if (name.includes(wanted)) await part(name);
  return bad;
}
