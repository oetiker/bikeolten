// The whole rocket (src/rocket.ts) in the game: bouncing with real keys and fingers, the flight, the landing, skipping, and when there is none.
// The clock of the page is driven by hand, so nothing depends on the speed of the computer. Needs a development server of its own, then from the root of the checkout:
//   node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5690
//   BASE=http://127.0.0.1:5690/ PORT=5790 LIMIT=400 node tools/rocket/flight.mjs [off] [bike] [mist] [foot] [eyes] [row] [skip] [touch] [vr] [broken] [fail] [pictures]
// Without a name all parts but the last; PORT is the debugging port of its headless Chrome. `pictures`: twelve looks at one flight by bike by day, as the
// browser shows the page, in data/raw/work/rocket/flight-sheet.jpg (OUT); TIMES=2.1,2.2 other moments, in seconds after the start, in flight-times.jpg.
import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
process.env.OUT ??= fileURLToPath(new URL('../../data/raw/work/rocket', import.meta.url));
const { BASE, OUT, chrome } = await import('../headset/chrome.mjs'), { CLOCK } = await import('./page.mjs');
const PARTS = ['off', 'bike', 'mist', 'foot', 'eyes', 'row', 'skip', 'touch', 'vr', 'broken', 'fail'], asked = process.argv.slice(2), wanted = asked.length ? asked : PARTS, does = p => wanted.includes(p);
if (asked.some(p => ![...PARTS, 'pictures'].includes(p))) { console.log('parts:', ...PARTS, 'pictures'); process.exit(1); }
const c = await chrome(Number(process.env.PORT ?? 5790), 'flight-profile');
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const fetched = () => c.seen.requests.filter(u => /\/src\/(rocket|space|rocket-path|rocket-cloud|cloud)\.ts|earth\.webp/.test(u)).map(u => u.replace(BASE, '/').replace(/\?.*/, ''));

/** The page beside the mats, its clock in our hands: STEP(n, ms) draws n pictures that lie so far apart. */
const SCRIPT = CLOCK + `
  // The picture of the Earth as the part \`fail\` wants it: 'refuse', 'wait' until let go, or by itself.
  { const own = window.fetch; window.fetched = 0; window.fetch = (url, more) => { if (!String(url).includes('earth.webp')) return own(url, more); fetched++; if (window.earth === 'refuse') return Promise.reject(new TypeError('refused by the test')); if (window.earth === 'wait') return new Promise(go => { window.letGo = () => go(own(url)); }); return own(url, more); }; }`;
let clocked = false, scripted = false, size = [640, 400], fingers = false;
/** What the game has noted as faults, on this page. */
const faults = () => c.run(() => ['velo-trace', 'velo-vr-trace'].flatMap(k => JSON.parse(localStorage.getItem(k))?.errors ?? []));
const clean = async () => { const l = await faults(); check(!l.length, 'no fault noted ' + l.join(' | ')); };
async function open(query) {
  if (scripted) await clean();
  await c.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: fingers }); await c.send('Emulation.setTouchEmulationEnabled', { enabled: fingers, maxTouchPoints: 5 });
  console.log(`     ${Math.round(performance.now() / 1000)} s: opens ${query}`);
  c.seen.requests.length = 0; const url = `${BASE}?x=901&z=552&season=summer&${query}`; if (clocked) await c.go(url); else await c.go(url, SCRIPT); clocked = scripted = true; await c.sleep(300);
  await c.until(() => document.body.classList.contains('ready') && !!window.velo?.renderer, 80); console.log('     ready'); for (let i = 0; i < 12; i++) { await c.run(() => STEP(2, 16)); await c.sleep(100); }
  await c.run(() => {
    const { me, renderer } = velo, gl = renderer.getContext(); velo.begin(); velo.land(); velo.game.switches.hour = 'Tag'; STEP(1, 16);
    /** Seconds of the game, until `stop` says so; gives back how many went by. Reads back now and then, or headless Chrome stalls. */
    window.pass = (s, stop = () => false, ms = 1000 / 30) => { let n = 0; const most = Math.round(s * 1000 / ms); while (n < most && !stop()) { STEP(1, ms); if (++n % 30 === 0) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } return n * ms / 1000; };
    const all = l => l.map(o => [+o.x.toFixed(4), +o.z.toFixed(4)]);
    window.state = () => ({ x: me.position.x, y: me.position.y, z: me.position.z, heading: me.heading, speed: me.speed, state: me.state, fuel: velo.jet.left, folk: JSON.stringify([all(velo.life.cars), all(velo.life.people.all)]) });
    /** What the rocket changes of the town and has to put back: density of the fog, height of the front lamp, and whether the shadows right below bike and feet are drawn. */
    const shades = velo.scene.children.filter(o => o.material?.uniforms?.strength && o.geometry.parameters?.width === 1.1); window.marks = () => JSON.stringify([velo.scene.fog.density, velo.bike.light.position.y, ...shades.map(o => o.visible)]);
    /** What the mats were asked, and how the world stood when one of them said yes. */
    window.rows = []; window.at = null;
    for (const s of new Set([velo.bike.spring, velo.walker.spring])) { const own = s.thrown; s.thrown = row => { const yes = own(row); rows.push([row, yes]); if (yes) at = state(); return yes; }; }
    window.mat = (speed = 0) => { const y = velo.world.surface(900.35, 552.9, me.position.y); me.place(900.35, y, 552.9, 1); me.speed = speed; rows.length = 0; STEP(1, 16); window.marked = marks(); };
    window.flying = () => !!velo.rocket?.()?.on;
    window.shown = () => me.riding ? velo.bike.frame.visible : velo.walker.group.visible;
    window.look = () => ({ dialog: !!document.querySelector('dialog[open]'), more: !document.getElementById('more').hidden, state: me.state, hour: velo.game.switches.hour, bare: document.body.classList.contains('bare'), flying: flying(), rocket: document.body.classList.contains('rocket'), cloud: !!document.getElementById('pane') });
  });
}
const key = (code, type = 'keyDown', more = {}) => c.send('Input.dispatchKeyEvent', { type, code, key: code === 'Space' ? ' ' : code === 'Escape' ? 'Escape' : code.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: code === 'Space' ? 32 : code === 'Escape' ? 27 : code.charCodeAt(3), ...more });
const down = code => key(code), again = code => key(code, 'keyDown', { autoRepeat: true }), up = code => key(code, 'keyUp');
const pass = (s, stop) => c.run(`pass(${s}, ${stop ?? '() => false'})`), look = () => c.run(() => look());
/** The jump is down already: bounces until the rocket is there and the third in a row has started it. */
async function loaded() {
  await pass(4, '() => rows.length >= 1'); await pass(.1); // off the mat: a picture without any time on it counts as a landing
  for (let i = 0; i < 100 && !await c.run(() => !!velo.rocket?.()); i++) { await c.run(() => STEP(1, 0)); await c.sleep(50); }
}
async function rise() {
  await loaded(); await pass(12, 'flying'); return c.run(() => flying());
}
/** Bounces with a real key until it flies; the key is let go then, unless it is to stay. */
async function flight(keep = false, speed = 0) { await c.run(s => mat(s), speed); await down('Space'); const on = await rise(); if (!keep) await up('Space'); return on; }

/** Are fog, lamp and shadows as they were on the mat? */
const back = async name => { const [a, b] = await c.run(() => [marked, marks()]); check(a === b && JSON.parse(a).length === 4, `${name}: fog, lamp and shadows as before ${a}${a === b ? '' : ` ${b}`}`); };
async function whole(name) {
  const before = fetched(); await c.run(() => mat(.1)); await down('Space'); await pass(.3); check(!before.length && !fetched().length, `${name}: nothing fetched before the first throw ${fetched()}`);
  const on = await rise(), seen = await c.run(() => rows); check(on && seen.length === 3 && seen[2][0] === 3 && seen[2][1] && !seen[0][1] && !seen[1][1], `${name}: the third throw in a row starts, not before: ${JSON.stringify(seen)}`); if (!on) { await up('Space'); return; }
  check(fetched().some(u => /earth/.test(u)) && fetched().some(u => /src\/rocket\.ts/.test(u)), `${name}: fetched ${fetched().length} files at the first one`);
  const r = await c.run(() => {
    const lights = () => { let n = 0; velo.scene.traverseVisible(o => { if (o.isLight) n++; }); return n; }, camera = velo.camera, all = []; let above = 0, was = false, hidden = false, most = 0, lit = new Set(), left = 0, thin = 9, lamp = 0, shade = true;
    const s = pass(16, () => { if (!flying()) return true; const r = velo.rocket(); if (r.above && !was) above++; was = r.above; hidden ||= !shown(); const [fog, high, ...under] = JSON.parse(marks()); if (r.now.high > 1000) { thin = Math.min(thin, fog); lamp = Math.max(lamp, high); shade &&= under[velo.me.riding ? 0 : 1]; } most = Math.max(most, camera.position.y - at.y); lit.add(lights()); all.push(camera.position.x - at.x, camera.position.z - at.z); if (document.body.classList.contains('rocket')) left++; return false; });
    return { s, above, hidden, most, thin, lamp, shade, lights: [...lit, lights()], at, now: state(), rise: velo.me.body.rise, high: velo.me.body.group.position.y - velo.me.position.y, shown: shown(), air: velo.me.body.airborne, look: look(), eye: camera.position.distanceTo(velo.me.position), ear: velo.rocket() };
  });
  check(r.s > 11 && r.s < 13, `${name}: on the mat again after ${r.s.toFixed(2)} s`); check(r.above === 1, `${name}: once above the clouds (${r.above})`); check(r.hidden && r.shown && Math.abs(r.high) < 1e-6, `${name}: the body is away and back in its place (${r.high})`);
  check(r.most > 1400 && r.most < 1502, `${name}: up to ${r.most.toFixed(0)} m over the town`); check(new Set(r.lights).size === 1, `${name}: always as many lights (${[...new Set(r.lights)]})`);
  const { at, now } = r; check(Math.hypot(at.x - now.x, at.z - now.z) < .001 && at.heading === now.heading && at.speed === now.speed && at.state === now.state && at.fuel === now.fuel, `${name}: place, heading, speed ${now.speed.toFixed(3)}, state ${now.state} as before`);
  check(at.folk === now.folk && at.folk.length > 1000, `${name}: all people and cars where they were`); check(r.rise <= 3 && r.rise > 0 && r.air && r.eye < 9, `${name}: goes on with ${r.rise.toFixed(1)} m/s, the camera ${r.eye.toFixed(1)} m away`);
  check(r.ear === null && !r.look.cloud && !r.look.rocket, `${name}: nothing left of it`); await back(name);
  check(!r.shade && r.lamp > (name === 'foot' ? 0 : 100) && (name !== 'mist' || r.thin < .001), `${name}: up there no shadow of one's own on the mat, the lamp ${r.lamp.toFixed(0)} m high, fog ${r.thin}`); await up('Space');
}

if (['off', 'bike', 'mist', 'foot', 'eyes', 'row', 'skip'].some(does)) {
  await open('q=full'); console.log('     the game stands');
  if (does('off')) {
    const media = less => c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: less ? 'reduce' : 'no-preference' }] }); await media(true);
    await c.run(() => mat()); await down('Space'); const n = await c.run(() => { pass(25, () => rows.length >= 10 || flying()); return rows; }); await up('Space'); await media(false);
    check(n.length >= 10 && n.every(r => !r[1]) && !fetched().length, `off: less motion, ${n.length} throws, nothing fetched, no rocket`);
    const pack = await c.run(() => { const { jet } = velo, was = jet.dock; jet.dock = 0; const all = [1, 2, 3, 4, 5, 6].map(r => velo.walker.spring.thrown(r)); jet.dock = was; return all; }); await c.sleep(200); check(pack.every(y => !y) && !fetched().length, 'off: with the jetpack on the back none');
  }
  if (does('bike')) await whole('bike');
  if (does('mist')) { if (does('bike')) await open('q=full'); await c.run(() => { velo.game.switches.mist = true; STEP(2, 16); }); await whole('mist'); if (['foot', 'eyes', 'row', 'skip'].some(does)) await open('q=full'); }
  if (does('foot')) {
    const walk = async () => { await c.run(() => { mat(); if (velo.me.riding) velo.me.getOff(); pass(2); }); return c.run(() => velo.me.state); };
    if (does('bike') && !does('mist')) await open('q=full'); check(await walk() === 'walk', 'foot: got off'); await whole('foot'); await open('q=full');
  }
  if (does('eyes')) for (const by of ['bike', 'foot']) {
    await c.run(foot => { mat(); if (foot) { velo.me.getOff(); pass(2); } velo.actions.view(); pass(.5); }, by === 'foot'); check(await flight(), `eyes, ${by}: it flies`);
    // The camera stands as high over the path as the eyes are, and never makes a step of its own.
    const r = await c.run(() => { let low = 9e9, top = -9e9, step = 0, before = null, body = false; pass(16, () => { if (!flying()) return true; const over = velo.camera.position.y - at.y - velo.rocket().high; low = Math.min(low, over); top = Math.max(top, over); if (before !== null) step = Math.max(step, Math.abs(over - before)); before = over; body ||= shown(); return false; }, 1000 / 60); return { low, top, step, body, end: velo.camera.position.y - at.y, shown: shown() }; });
    check(r.low > 1 && r.top < 2.3 && r.step < .3 && r.end > 1 && r.end < 2.3, `eyes, ${by}: the camera stays ${r.low.toFixed(2)} to ${r.top.toFixed(2)} m over the path, steps up to ${r.step.toFixed(3)} m, at the end ${r.end.toFixed(2)} m over the mat`); check(!r.body && r.shown, `eyes, ${by}: one's own body is hidden all along and there again`);
    await c.run(() => velo.actions.view()); if (by === 'foot') await open('q=full');
  }
  if (does('row')) {
    await c.run(() => mat()); await down('Space'); await pass(12, '() => rows.length >= 2'); await up('Space'); await pass(12, '() => !velo.me.body.airborne && !velo.me.body.spring.busy'); await down('Space');
    const r = await c.run(() => { const n = rows.length; pass(12, () => rows.length >= n + 2 || flying()); return { all: rows.slice(n), on: flying(), n }; }); await up('Space'); check(!r.on && r.all[0]?.[0] === 1, `row: two, a stand on the ground, two: none (${JSON.stringify(r.all)})`);
    check(await flight(true), 'row: three start it'); await pass(16, '() => !flying()'); const held = await c.run(() => { rows.length = 0; const s = pass(10, flying); return { s, n: rows.filter(r => r[1]).length, on: flying(), asked: rows.length }; });
    check(!held.on && !held.n && held.asked > 5, `row: held on for ${held.s.toFixed(0)} s after the landing, ${held.asked} throws: no second one`); await up('Space');
    await pass(12, '() => !velo.me.body.airborne && !velo.me.body.spring.busy'); await down('Space'); await c.run(() => { rows.length = 0; }); check(await rise(), `row: after a stand on the ground the next one (${JSON.stringify(await c.run(() => rows))})`); await up('Space'); await pass(16, '() => !flying()');
  }
  if (does('skip')) {
    for (const t of [0.5, 2.0, 2.45, 4, 7, 9.5, 11]) {
      if (!await flight()) { check(false, `skip at ${t}: no flight`); continue; } await pass(t); await down('KeyW'); let s = 0, n = 0;
      while (s < 13 && await c.run(() => flying())) { s += await pass(.25, '() => !flying()'); if (++n % 2) await again('KeyW'); }
      check(t < 1.5 ? Math.abs(s + t - 12.4) < .4 : s <= 1.8 + .04, `skip at ${t} s: ${t < 1.5 ? 'nothing' : 'on the mat'} after ${s.toFixed(2)} s more`);
      for (let i = 0; i < 6; i++) { await pass(.5); await again('KeyW'); }
      const r = await c.run(() => ({ speed: velo.me.speed, held: velo.input.held('KeyW'), air: velo.me.body.airborne })); check(r.speed === 0 && !r.held && !r.air, `skip at ${t} s: W held for 3 s after the landing does not ride (${r.speed})`);
      await up('KeyW'); await down('KeyW'); await pass(.6); const v = await c.run(() => velo.me.speed); await up('KeyW'); check(v > .5, `skip at ${t} s: let go and pressed again it rides (${v.toFixed(2)} m/s)`);
    }
    for (const code of ['Space', 'KeyT', 'KeyM', 'KeyE', 'Escape', 'KeyH']) {
      if (!await flight()) { check(false, `skip by ${code}: no flight`); continue; } const was = await c.run(() => ({ ...look(), flying: false, rocket: false, cloud: false })); await pass(4); await down(code); const s = await pass(3, '() => !flying()'); const most = await c.run(() => { let most = 0; const y = at.y; pass(2, () => { most = Math.max(most, velo.me.position.y - y); return false; }); return most; }); await up(code);
      await pass(.1); const now = await look(); check(s <= 1.84 && JSON.stringify(was) === JSON.stringify(now) && most < .5, `skip by ${code}: down after ${s.toFixed(2)} s, nothing else happens (${JSON.stringify(now)}, ${most.toFixed(2)} m high)`);
    }
    // A key let go while Cmd is down never comes up on a Mac: the listeners go with the next key all the same, but not by a modifier, as the key may still be down.
    if (await flight()) {
      await c.run(() => { window.ear = velo.rocket().ear; }); await pass(4); await down('KeyW'); await pass(3, '() => !flying()'); const gone = async () => { await c.sleep(800); return c.run(() => ear.off.signal.aborted); }; await key('ShiftLeft', 'keyDown', { key: 'Shift', windowsVirtualKeyCode: 16 }); await again('KeyW'); await pass(2); await key('ShiftLeft', 'keyUp', { key: 'Shift', windowsVirtualKeyCode: 16 });
      const held = !await gone() && await c.run(() => !velo.input.held('KeyW')); await down('KeyB'); await up('KeyB'); check(held && await gone(), 'skip: a key that never comes up is forgotten at the next one'); await up('KeyW');
    } else check(false, 'skip: no flight for the lost key');
    // A gamepad: a button that was down before the start means nothing, letting go of it neither, another one skips.
    await c.run(() => { window.pad = { connected: true, index: 0, axes: [0, 0], buttons: Array.from({ length: 8 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [pad]; mat(); pad.buttons[0].pressed = true; });
    const off = await rise(); await pass(4); const still = await c.run(() => { const on = flying(); pad.buttons[0].pressed = false; pass(1); return on && flying(); }); await c.run(() => { pad.buttons[2].pressed = true; }); const after = await pass(3, '() => !flying()'); await c.run(() => { navigator.getGamepads = () => []; });
    check(off && still && after <= 1.84, `skip by a gamepad: down after ${after.toFixed(2)} s, not by the button it started with`);
    // With the mouse, on places where there are buttons.
    const spots = await c.run(() => ['#mini', '#buttons [data-do=hour]', '#count'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [s, r.left + r.width / 2, r.top + r.height / 2]; }));
    for (const [name, x, y] of spots) {
      if (!await flight()) { check(false, `click at ${name}: no flight`); continue; } const was = await c.run(() => ({ ...look(), flying: false, rocket: false, cloud: false })), mouse = type => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      await pass(4); await mouse('mousePressed'); const s = await pass(3, '() => !flying()'); await mouse('mouseReleased'); await pass(.2); const now = await look(); check(s <= 1.84 && JSON.stringify(was) === JSON.stringify(now), `click at ${name}: down after ${s.toFixed(2)} s, nothing opens`);
    }
  }
}

if (does('touch')) {
  fingers = true; size = [393, 852]; await open('q=phone'); let points = []; const touch = async (type, list) => { points = list; await c.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([id, x, y]) => ({ id, x, y })) }); };
  const add = (id, x, y) => touch('touchStart', [...points, [id, x, y]]), move = (id, x, y) => touch('touchMove', points.map(p => p[0] === id ? [id, x, y] : p)), lift = async id => { const rest = points.filter(p => p[0] !== id); await touch(rest.length ? 'touchMove' : 'touchEnd', rest); };
  await c.until(() => document.elementFromPoint(200, 330)?.id === 'view', 10); // the start page fades by the clock on the wall
  await c.run(() => mat()); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 9, x: 200, y: 330 }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pass(1.5);
  const at = await c.run(() => Object.fromEntries(['hop', 'menu', 'act', 'mini', 'steer'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [id, [r.left + r.width / 2, r.top + r.height / 2, r.width]]; }))); check(Object.values(at).every(r => r[2] > 0) && await c.run(() => document.documentElement.classList.contains('touch')), `touch: thumbs and buttons are there ${JSON.stringify(at)}`);
  const go = async () => { await c.run(() => mat()); await add(1, ...at.hop.slice(0, 2)); return rise(); };
  check(!fetched().length, 'touch: nothing fetched before the first throw');
  check(await go(), 'touch: the finger on Hopp starts it'); await lift(1); const s = await pass(16, '() => !flying()'); check(s > 11 && s < 13, `touch: a whole flight, ${s.toFixed(2)} s`);
  for (const [name, long] of [['menu', false], ['act', false], ['mini', false], ['menu', true], ['mini', true]]) {
    if (!await go()) { check(false, `tap at ${name}: no flight`); await lift(1); continue; } await lift(1); const was = await c.run(() => ({ ...look(), flying: false, rocket: false, cloud: false })); await pass(4); await add(2, ...at[name].slice(0, 2)); if (!long) await lift(2);
    const s = await pass(3, '() => !flying()'); if (long) { await pass(.3); await lift(2); } await pass(.2); await c.sleep(100); const now = await look(); check(s <= 1.84 && JSON.stringify(was) === JSON.stringify(now), `${long ? 'held finger' : 'tap'} at #${name}: down after ${s.toFixed(2)} s, nothing opens`);
  }
  // The steering thumb stays down all along, a second finger skips.
  await c.run(() => mat()); await add(3, at.steer[0], at.steer[1]); await move(3, at.steer[0] + 45, at.steer[1]); const bent = await c.run(() => velo.input.steer); await add(1, ...at.hop.slice(0, 2)); const on = await rise(); await lift(1); await pass(4);
  await add(2, 200, 330); const t = await pass(3, '() => !flying()'); await lift(2); await pass(1); const still = await c.run(() => ({ steer: velo.input.steer, wheel: velo.bike.steer })); check(on && t <= 1.84 && bent > .3 && still.steer === bent && still.wheel < -.3, `touch: the thumb that steers goes on steering (${bent.toFixed(2)}, ${still.steer.toFixed(2)}, wheel ${still.wheel.toFixed(2)})`);
  await lift(3); await pass(.5); check(await c.run(() => velo.input.steer) === 0, 'touch: and lets go');
  await c.run(() => { window.opened = 0; document.getElementById('menu').addEventListener('pointerup', () => opened++); }); await add(4, ...at.menu.slice(0, 2)); await lift(4); await pass(.1); check((await look()).more, 'touch: afterwards the buttons work as ever');
}
if (does('vr')) {
  fingers = false; size = [640, 400]; await open('vr&q=phone'); await c.run(() => mat()); await down('Space'); const n = await c.run(() => { pass(25, () => rows.length >= 10 || flying()); return rows; }); await up('Space'); check(n.length >= 10 && n.every(r => !r[1]) && !fetched().length, `vr: ${n.length} throws, nothing fetched, no rocket`);
}
if (does('pictures')) {
  fingers = false; size = [1280, 720]; await open('q=full'); check(await flight(), 'pictures: it flies'); const own = process.env.TIMES?.split(',').map(Number), TIMES = own ?? [0.07, 0.2, 0.7, 1.2, 1.7, 2.05, 2.2, 2.9, 3.9, 6.6, 9.4, 10.6, 11.2, 11.4, 11.6], all = []; let t = 0;
  for (const to of TIMES) { t += await c.run(s => pass(s, () => false, 1000 / 60), to - t); await c.sleep(150); all.push([to, (await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 })).result.data]); }
  const src = await c.run(async all => { const o = document.createElement('canvas'), w = 640, h = 360; o.width = w * 3; o.height = h * Math.ceil(all.length / 3); const g = o.getContext('2d'); g.font = '18px sans-serif'; for (let i = 0; i < all.length; i++) { const p = new Image(); p.src = 'data:image/jpeg;base64,' + all[i][1]; await p.decode(); const x = i % 3 * w, y = Math.floor(i / 3) * h; g.drawImage(p, x, y, w, h); g.fillStyle = '#e00'; g.fillText(`${all[i][0]} s`, x + 10, y + 24); } return o.toDataURL('image/jpeg', .88).split(',')[1]; }, all);
  writeFileSync(`${OUT}flight-${own ? 'times' : 'sheet'}.jpg`, Buffer.from(src, 'base64'));
}
if (scripted) await clean();
if (does('broken')) {
  // Something throws at the start, or while all is put away: the game goes on, and it lands exactly once.
  scripted = false; fingers = false; size = [640, 400]; await open('q=full');
  for (const [name, plant] of [['start', () => { velo.rocket().clouds.tint = () => { throw new Error('planted'); }; }], ['end', () => { velo.rocket().pane.remove = velo.rocket().clouds.dispose = velo.rocket().space.dispose = () => { throw new Error('planted'); }; }]]) {
    await c.run(() => mat()); await down('Space'); await loaded(); await c.run(plant); let threw = '';
    const go = s => c.run(s => { try { pass(s, () => rows.some(r => r[1]) && !flying()); return ''; } catch (e) { return String(e); } }, s); threw += await go(12); if (name === 'end') threw += await go(16); await up('Space');
    const lands = await c.run(() => { const l = JSON.parse(localStorage.getItem('velo-trace')).steps.map(s => s[1]); return l.slice(l.lastIndexOf('rocket') + 1).filter(s => s === 'ride').length; }); await pass(4); await down('KeyW'); await pass(.6); await up('KeyW');
    const r = await c.run(() => ({ rocket: !!velo.rocket(), look: look(), speed: velo.me.speed })), noted = await faults(); check(!threw && !r.rocket && !r.look.rocket && lands === 1 && r.speed > .5 && noted.some(f => f.includes(`rocket ${name}`)), `broken at the ${name}: landed ${lands} times, rides on with ${r.speed.toFixed(2)} m/s, noted ${JSON.stringify(noted)} ${threw}`); await back(`broken at the ${name}`);
  }
}
if (does('fail')) {
  // The picture does not come, comes late, or comes the second time; the page is hidden, turned or loses its graphics memory in the middle.
  scripted = false; fingers = false; size = [640, 400]; await open('q=full'); const wait = () => c.sleep(120), bounce = async n => { for (let i = 0; i < n; i++) { const had = await c.run(() => rows.length); await pass(12, `() => rows.length > ${had} || flying()`); await pass(.1); await wait(); } return c.run(() => ({ rows: rows.map(r => r[0] + (r[1] ? '!' : '')).join(' '), fetched: window.fetched, on: flying() })); };
  await c.run(() => { earth = 'refuse'; mat(); }); await down('Space'); let r = await bounce(7); check(!r.on && r.fetched >= 3 && !(await faults()).length && !c.seen.errors.length, `fail: refused, ordinary bounces (${r.rows}), asked ${r.fetched} times, nothing noted`);
  await up('Space'); await pass(12, '() => !velo.me.body.airborne && !velo.me.body.spring.busy'); await c.run(() => { earth = ''; fetched = 0; rows.length = 0; }); check(await flight(), `fail: refused first, in the next row it flies`); await pass(16, '() => !flying()');
  await open('q=full'); await c.run(() => { earth = 'wait'; mat(); }); await down('Space'); r = await bounce(4); check(!r.on && r.fetched === 1, `fail: not there at the third bounce, an ordinary one (${r.rows})`);
  await c.run(() => { letGo(); earth = ''; }); for (let i = 0; i < 100 && !await c.run(() => !!velo.rocket?.()); i++) { await c.run(() => STEP(1, 0)); await c.sleep(50); } r = await bounce(2); check(r.on && /6!$/.test(r.rows) && r.fetched === 1, `fail: it has come, the sixth starts it (${r.rows})`); await up('Space'); await pass(16, '() => !flying()');
  /** Rides again as ever? */
  const rides = async () => { await pass(3, '() => !velo.me.body.airborne'); await down('KeyW'); await pass(.8); await up('KeyW'); return c.run(() => ({ speed: velo.me.speed, shown: shown(), up: velo.me.body.group.position.y - velo.me.position.y, look: look() })); };
  const TIMES = [1, 2.4, 5, 9.7], well = r => r.speed > .5 && r.shown && Math.abs(r.up) < .3 && !r.look.rocket && !r.look.cloud && !r.look.dialog, wind = () => c.run(() => velo.sound.wind?.gain.value ?? -1);
  for (const t of TIMES) {
    if (!await flight()) { check(false, `hidden at ${t}: no flight`); continue; } await pass(t); await c.sleep(300); const blown = await wind(); await c.run(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    const at = await c.run(() => ({ on: flying(), all: look() })); await c.sleep(1200); const still = await wind(); await c.run(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); const r = await rides();
    check(!at.on && well(r) && still >= 0 && still < .002, `hidden at ${t} s: down at once, wind ${blown.toFixed(3)} and then ${still.toFixed(4)}, rides on with ${r.speed.toFixed(2)} m/s`); await back(`hidden at ${t} s`);
  }
  const turn = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await c.sleep(200); await c.run(() => STEP(1, 0)); };
  /** Width and height of all that is brighter than the stars around the middle of the screen. */
  const ball = async () => { await c.sleep(100); const { data } = (await c.send('Page.captureScreenshot', { format: 'png' })).result; return c.run(async src => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const w = i.width, h = i.height, g = new OffscreenCanvas(w, h).getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, w, h).data, lit = (x, y) => { const k = (y * w + x) * 4; return d[k] + d[k + 1] + d[k + 2] > 24; }, run = (dx, dy) => { let n = 0, dark = 0; for (let x = w >> 1, y = h >> 1; x >= 0 && y >= 0 && x < w && y < h && dark < 6; x += dx, y += dy, n++) dark = lit(x, y) ? 0 : dark + 1; return n - dark; }; return { w, h, across: run(1, 0) + run(-1, 0), along: run(0, 1) + run(0, -1) }; }, data); };
  for (const t of [...TIMES, 6.5]) {
    await turn(400, 640); if (!await flight()) { check(false, `turned at ${t}: no flight`); continue; } await pass(t); await turn(640, 400); const b = t === 6.5 ? await ball() : null, s = await pass(16, '() => !flying()'), r = await rides();
    check(well(r) && Math.abs(s + t - 12.4) < .5 && (!b || Math.abs(b.across / b.along - 1) < .04 && b.across > 60 && b.across < 400), `turned from upright to wide at ${t} s: goes on for ${s.toFixed(1)} s, rides on with ${r.speed.toFixed(2)} m/s ${b ? `the ball is round, ${b.across} by ${b.along} of ${b.w} x ${b.h}` : ''}`); await back(`turned at ${t} s`);
  }
  await clean(); // late, hidden and turned; a lost picture is noted by the game itself
  // The graphics memory is taken away: in the flight, and while the rocket is being made (k: pictures since the file has come). Every time a page of its own.
  const lose = () => c.run(() => { velo.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); });
  for (const [name, t, k] of [...TIMES.map(t => [`context lost at ${t} s`, t]), ...[0, 2, 4, 6, 8, 11].map(k => [`context lost ${k} pictures after the file came`, 0, k])]) {
    scripted = false; await open('q=full'); c.seen.errors.length = 0; let on = true;
    if (k === undefined) { on = await flight(); await pass(t); } else { await c.run(() => { earth = 'wait'; mat(); }); await down('Space'); await pass(4, '() => rows.length >= 1'); await pass(.1); await wait(); await c.run(() => letGo()); await c.sleep(150); for (let i = 0; i < k; i++) { await c.run(() => STEP(1, 0)); await c.sleep(30); } }
    const made = await c.run(() => !!velo.rocket?.()); await lose(); await c.sleep(400); if (k !== undefined) await up('Space');
    const r = await c.run(() => { const d = document.getElementById('lost'), hit = b => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b; }; return { text: d?.querySelector('h2')?.textContent, open: !!d?.open, hit: [...d?.querySelectorAll('button') ?? []].map(hit), on: flying(), pane: !!document.getElementById('pane') }; }), wrong = c.seen.errors.filter(e => !/^THREE\.WebGLRenderer: Context Lost\.?$/.test(e)).concat((await faults()).filter(f => /rocket/.test(f))); c.seen.errors.length = 0;
    check(on && r.text === 'Das Bild ist weg' && r.open && r.hit.length === 2 && r.hit.every(Boolean) && !r.on && !r.pane && !wrong.length, `${name}${k === undefined ? '' : made ? ' (it was there)' : ' (half way)'}: ${r.text}, buttons ${r.hit}, ${wrong.join(' | ') || 'no error'}`);
    if (t === 5) { // and its button brings one back to the same place
      const b = await c.run(() => { const r = [...document.querySelectorAll('#lost button')].at(-1).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1 });
      await c.sleep(1500); await c.until(() => document.body.classList.contains('ready') && !!window.velo?.renderer, 80); const p = await c.run(() => [velo.me.position.x, velo.me.position.z]); check(Math.hypot(p[0] - 900.35, p[1] - 552.9) < 15, `its button starts the game anew, on the street beside the mat (${p.map(x => x.toFixed(1))})`); c.seen.errors.length = 0;
    }
  }
}
console.log('errors', c.seen.errors.length, c.seen.errors.slice(0, 4).join('\n')); console.log(bad || c.seen.errors.length ? `FAILED ${bad}` : 'ALL OK'); console.log(`     ${Math.round(performance.now() / 1000)} s in all`); process.exit(bad || c.seen.errors.length ? 1 : 0);
