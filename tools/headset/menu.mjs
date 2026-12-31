// The settings of the new mode (?vr): on the board that B opens, one cell behind the map (map.mjs), worked with the ray of a controller. Pictures menu-*.jpg. Last line: ALL OK.
// menu.mjs runs the parts side by side, three at a time, each in a browser of its own; menu.mjs choices memory only the named ones.
import { spawn } from 'node:child_process'; import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { BASE, chrome } from './chrome.mjs'; import { DEFAULTS, PAPER, layout } from '../../src/vr/choices.ts';
const PARTS = ['choices', 'ways', 'ride', 'memory', 'look'], wanted = process.argv.slice(2);
if (wanted.length !== 1) {
  const parts = wanted.length ? wanted : [...PARTS], failed = [], run = part => new Promise(done => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), part]); let text = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { text += d; }); p.on('close', code => { process.stdout.write(text); done(code ? [part] : []); }); });
  // Three browsers at a time: more of them are too much for the graphics card of a laptop.
  await Promise.all([1, 2, 3].map(async () => { for (let part; part = parts.shift();) failed.push(...await run(part)); })); console.log(failed.length ? `BAD: ${failed.join(', ')}` : 'ALL OK'); process.exit(failed.length ? 1 : 0);
}
const part = wanted[0]; if (!PARTS.includes(part)) { console.log('parts:', PARTS.join(' ')); process.exit(1); }
console.log(`---------- ${part}`);
const c = await chrome(5740 + PARTS.indexOf(part), `chrome-profile-menu-${part}`); let bad = 0; const ok = (n, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, typeof more === 'string' ? more : JSON.stringify(more, (_, x) => typeof x === 'number' ? +x.toFixed(4) : x)); };
const stand = readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8');

const load = async (query = '', script = undefined) => {
  await c.go(`${BASE}?vr&level=2${query}`, script); await c.sleep(500); await c.until(() => document.body.classList.contains('ready') && !!document.querySelector('#headset button:not(:disabled)') && velo.arrived !== false, 80); await c.sleep(600); // a few pictures of the game first: until then the far trees keep the glasses dark
  await c.run(async () => {
    const T = window.T = {}, h = velo.headset; T.season = await import('/src/season.ts');
    T.hold = (side, i, down) => { XR[side].buttons[i] = { pressed: down, value: down ? 1 : 0 }; };
    T.press = (side, i) => { T.hold(side, i, true); XR.step(2); T.hold(side, i, false); XR.step(1); };
    T.stick = (x, y) => { XR.left.axes[2] = x; XR.left.axes[3] = y; };
    T.menu = () => h.settings.group.visible && h.menu;
    /** Points a controller from where it is at a place of the menu, in its own units from the top left. The way from the world into the space of the session is that of the rig. */
    T.aim = (side, x, y, paper) => {
      const mesh = h.settings.mesh, V = velo.camera.position.constructor, M = velo.camera.matrixWorld.constructor, { width, height } = mesh.geometry.parameters; mesh.updateWorldMatrix(true, false);
      const to = new V((x / paper.w - 0.5) * width, (0.5 - y / paper.h) * height, 0).applyMatrix4(mesh.matrixWorld).applyMatrix4(new M().fromArray(h.numbers.rig).invert()), p = XR[side].pose, d = to.sub(new V(p.x, p.y, p.z));
      p.yaw = Math.atan2(-d.x, -d.z) * 180 / Math.PI; p.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180 / Math.PI;
    };
    T.away = side => { XR[side].pose.yaw += 180; };
    /** Many pictures: read back now and then, or headless Chrome stalls for ever. */
    T.steps = (n, each = () => {}) => { const gl = velo.renderer.getContext(); for (let i = 0; i < n; i++) { each(); XR.step(1); if (i % 30 === 29) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } };
    /** Shaders built since the last time. */
    const known = new WeakSet(); T.built = () => velo.renderer.info.programs.filter(p => !known.has(p) && known.add(p)).length;
    T.state = () => { const { choices } = h, l = velo.life; return { ...choices, season: T.season.current().season, snow: T.season.current().snow, leaves: T.season.SEASON.autumn.value, lies: T.season.SEASON.snow.value, night: velo.game.sky.night, fog: velo.game.sky.fog.density, sky: velo.game.switches.hour, cars: l.cars.filter(o => o.on).length, folk: l.people.all.length, part: { ...l.part }, muted: velo.sound.muted, dark: h.numbers.view.dark }; };
  });
};
const start = async () => { await c.run(async () => { document.querySelector('#headset button').click(); await new Promise(r => setTimeout(r, 400)); }); await c.until(() => velo.headset.on, 10); await c.run(() => { XR.step(60); }); };
/** To the settings: B, and from the map on by its cell. */
const choices = () => c.run(() => velo.headset.choices), open = async (side = 'right') => { if (await c.run(() => { if (!velo.headset.menu) T.press('right', 5); return velo.headset.settings.page; }) === 'map') await pick('settings', undefined, side); return c.run(() => T.menu() && velo.headset.settings.page === 'choices'); };
/** The cell with a deed, or with a value of a group, as the menu is now. */
const cell = async (key, value) => layout(await choices(), { back: 'help', settings: 'map' }[key] ?? 'choices').find(o => value === undefined ? o.deed === key : o.group === key && o.set[key] === value);
const point = async (o, side = 'right') => c.run((side, x, y, paper) => { T.aim(side, x, y, paper); XR.step(2); }, side, o.x + o.w / 2, o.y + o.h / 2, PAPER);
const pull = (side = 'right') => c.run(side => { T.press(side, 0); }, side);
const pick = async (key, value, side) => { await point(await cell(key, value), side); await pull(side); };
const sleepy = async (times, frames = 10) => { for (let i = 0; i < times; i++) { await c.run(n => { XR.step(n); }, frames); await c.sleep(50); } };

const run = {
  async choices() {
    await load('&season=summer', stand); await start(); await sleepy(8); await open();
    // Every cell once: the last of a row first, so that each one is a change.
    const proof = {
      hour: (s, v) => s.sky === v && s.night === { Morgen: 0.1, Tag: 0, Abend: 0.55, Nacht: 1 }[v], season: (s, v) => s.season === v && s.leaves === (v === 'autumn' ? 1 : 0), mist: (s, v, was) => (v ? s.fog > was.fog : s.fog < was.fog), snow: (s, v) => s.lies === +v,
      traffic: (s, v, was) => s.part.cars === [0, 0.4, 1][v] && (v === 0 ? s.cars === 0 && was.cars > 0 : true), people: (s, v) => (v === 1 ? s.part.people < 0.5 : s.part.people >= 0.5),
      sound: (s, v) => s.muted === !v, look: () => true, follow: () => true, edge: () => true, picture: () => true, // these four: part ride
    };
    const groups = [...new Set(layout(await choices(), 'choices').flatMap(o => o.group ?? []))]; ok('all groups are tried', groups.length === Object.keys(proof).length, groups);
    for (const key of groups) {
      const cells = layout(await choices(), 'choices').filter(o => o.group === key), at = cells.findIndex(o => o.on), wrong = [], order = [...cells.keys()].map(i => (at + 1 + i) % cells.length); let blink = 0;
      for (const i of order) {
        const value = cells[i].set[key], was = await c.run(() => T.state()); await point(cells[i]);
        // Picture by picture: what is built is built while the picture before was dark already, for that is the one that stands in the glasses meanwhile.
        const seen = await c.run(key => { const is = () => velo.headset.choices[key], old = is(); T.built(); T.hold('right', 0, true); let before = velo.headset.numbers.view.dark, changed = null; const light = before === 0, late = [], dark = []; for (let i = 0; i < 60; i++) { XR.step(1); const now = velo.headset.numbers.view.dark, n = T.built(); if (changed === null && is() !== old) changed = [i, before, now]; if (n && !(before === 1 && now === 1)) late.push([i, n, before, now]); before = now; dark.push(now); } T.hold('right', 0, false); XR.step(1); return { late, changed, dark: Math.max(...dark), light: light && before === 0 }; }, key);
        const s = await c.run(() => T.state()); blink = Math.max(blink, seen.dark); const dim = ['hour', 'season', 'mist', 'snow'].includes(key), on = layout(s, 'choices').filter(o => o.group === key && o.on);
        if (s[key] !== value || on.length !== 1 || on[0].text !== cells[i].text || !proof[key](s, value, was) || seen.late.length || !seen.light || !seen.changed || dim && seen.changed[1] + seen.changed[2] !== 2) wrong.push([cells[i].text, seen, s]);
      }
      ok(`${key}: every cell is on after the trigger, and the game shows it`, !wrong.length, wrong); if (['hour', 'season', 'mist', 'snow'].includes(key)) ok(`${key}: in a short dark moment`, blink === 1, blink); else ok(`${key}: without a dark moment`, blink === 0, blink);
    }
    ok('it is still open, and the bike has not moved', await c.run(() => T.menu() && velo.bike.speed === 0));
  },

  async ways() {
    await load('&season=summer', stand); await start(); const { home } = await c.run(() => { const { x, y, z } = velo.bike.position; return { home: [x, y, z, velo.bike.heading] }; });
    // Everything stands still.
    const still = await c.run(() => {
      const l = velo.life, all = () => JSON.stringify([velo.bike.position.x, velo.bike.position.z, velo.bike.heading, velo.bike.crank, l.cars.filter(o => o.on).map(o => [o.x, o.z]), l.people.all.map(o => [o.x, o.z])]); velo.bike.speed = 5; T.stick(0.3, -0.7); XR.step(40); const edge = velo.headset.numbers.view.edge; T.hold('right', 5, true); XR.step(1); const a = all(), out = { edge, opened: T.menu(), paused: velo.headset.paused }; XR.step(100); out.still = all() === a; out.held = T.menu(); out.veil = velo.headset.numbers.view.edge; out.covered = velo.headset.view.veil.visible; T.hold('right', 5, false); XR.step(2);
      out.board = velo.headset.board.mesh.visible; T.press('right', 5); out.closed = !velo.headset.menu && !velo.headset.settings.group.visible && !velo.headset.paused; out.again = velo.headset.board.mesh.visible; XR.step(40); out.rides = all() !== a; T.stick(0, 0); velo.bike.speed = 0; XR.step(90); return out;
    });
    ok('B opens, everything stands still, B closes', still.opened && still.paused && still.still && still.held && still.closed && still.rides, still); ok('the edge of the view is light meanwhile', still.edge > 0.05 && !still.covered, still); ok('the small board makes room for it', !still.board && still.again);

    // Where it stands, for a head that looks aside and down.
    const place = await c.run(() => {
      Object.assign(XR.head, { yaw: 80, pitch: -20, x: 0.35, y: 0.05 }); XR.step(3); T.press('right', 5); const mesh = velo.headset.settings.mesh, e = velo.camera.matrixWorld.elements, V = velo.camera.position.constructor, eye = velo.headset.view.camera.position; mesh.updateWorldMatrix(true, false);
      const at = new V().setFromMatrixPosition(mesh.matrixWorld), d = at.clone().sub(eye), flat = Math.hypot(e[8], e[10]), ahead = new V(-e[8] / flat, 0, -e[10] / flat), m = mesh.matrixWorld.elements, face = new V(m[8], m[9], m[10]), size = mesh.geometry.parameters;
      const out = { ahead: d.dot(ahead), aside: Math.hypot(d.x - ahead.x * d.dot(ahead), d.z - ahead.z * d.dot(ahead)), up: d.y, face: -face.dot(d.clone().normalize()), roll: Math.abs(m[1]), wide: size.width, high: size.height };
      Object.assign(XR.head, { yaw: 60, x: 0.3 }); XR.step(10); mesh.updateWorldMatrix(true, false); out.stays = new V().setFromMatrixPosition(mesh.matrixWorld).distanceTo(at);
      // The button of the headset that looks straight ahead brings it along.
      XR.session.space.dispatchEvent(new Event('reset')); XR.step(30); mesh.updateWorldMatrix(true, false); const f = velo.camera.matrixWorld.elements, g = new V().setFromMatrixPosition(mesh.matrixWorld).sub(velo.headset.view.camera.position), l = Math.hypot(f[8], f[10]); out.reset = (-f[8] * g.x - f[10] * g.z) / l; Object.assign(XR.head, { pitch: 0 }); XR.step(3); return out;
    });
    ok('0.95 m wide, 1.15 m ahead, 0.25 m below the eye, level and turned to it', Math.abs(place.wide - 0.95) < 1e-6 && Math.abs(place.wide / place.high - PAPER.w / PAPER.h) < 1e-3 && Math.abs(place.ahead - 1.15) < 0.005 && place.aside < 0.005 && Math.abs(place.up + 0.25) < 0.005 && place.face > 0.999 && place.roll < 1e-6, place);
    ok('it stays where it is when the head turns, and comes along with straight ahead', place.stays < 1e-3 && Math.abs(place.reset - 1.15) < 0.01, place);

    // The ray, its dot, and the cell under it.
    ok('from the map to the settings', await open() && await c.run(() => velo.headset.settings.text.includes('Tageszeit'))); const night = await cell('hour', 'Nacht'), shown = () => c.run(() => { const { settings: s } = velo.headset, V = velo.camera.position.constructor; s.group.updateWorldMatrix(true, true); return { ray: s.ray.visible, dot: s.dot.visible, lit: s.glow.visible, at: s.mesh.worldToLocal(new V().setFromMatrixPosition(s.dot.matrixWorld)).toArray(), cell: s.mesh.worldToLocal(new V().setFromMatrixPosition(s.glow.matrixWorld)).toArray() }; });
    await point(night); const lit = await shown(), x = ((night.x + night.w / 2) / PAPER.w - 0.5) * 0.95, y = (0.5 - (night.y + night.h / 2) / PAPER.h) * 0.95 * PAPER.h / PAPER.w; ok('ray, dot and light are on the cell', lit.ray && lit.dot && lit.lit && [lit.at, lit.cell].every(p => Math.hypot(p[0] - x, p[1] - y) < 0.002), { ...lit, x, y });
    const heading = layout(await choices(), 'choices').find(o => o.text === 'Tageszeit'); await point(heading); const plain = await shown(); ok('a label is not lit', plain.dot && !plain.lit, plain);

    // A miss, a label and the space between two cells choose nothing.
    const kept = JSON.stringify(await choices()); await pull(); const [a, b] = layout(await choices(), 'choices').filter(o => o.group === 'hour'); await point({ x: a.x + a.w, w: b.x - a.x - a.w, y: a.y, h: a.h }); await pull(); await c.run(() => { T.away('right'); XR.step(1); }); const miss = await shown(); await pull(); ok('a miss chooses nothing', JSON.stringify(await choices()) === kept && await c.run(() => T.menu()) && miss.ray && !miss.dot && !miss.lit, miss);
    ok('nor does a controller that is lost for a moment', await c.run(([x, y], paper) => { T.aim('right', x, y, paper); XR.step(2); const own = XR.right.pose, lit = velo.headset.settings.glow.visible; XR.right.pose = null; XR.step(1); T.press('right', 0); XR.right.pose = own; return lit && T.menu() && !velo.headset.settings.ray.visible; }, [night.x + 20, night.y + 20], PAPER) && JSON.stringify(await choices()) === kept);

    // The other hand. What it holds when it takes over was not meant for the menu.
    await point(await cell('hour', 'Nacht'), 'left'); await c.run(() => { T.hold('left', 0, true); XR.step(3); XR.sources('left'); XR.step(3); T.hold('left', 0, false); XR.step(1); }); ok('a trigger that is held when the hands change chooses nothing', (await choices()).hour === 'Morgen');
    await pick('hour', 'Nacht', 'left'); ok('with the left controller alone that one points and chooses', (await choices()).hour === 'Nacht'); await pick('hour', 'Tag', 'left'); ok('and again', (await choices()).hour === 'Tag'); await c.run(() => { XR.sources('left', 'right'); XR.step(3); });
    const hands = await c.run(() => { XR.sources('hands'); XR.step(20); const s = velo.headset, out = { ray: s.settings.ray.visible, says: s.board.mesh.visible && s.board.text.startsWith('Bitte die Controller nehmen'), open: s.menu }; XR.sources('left', 'right'); XR.step(3); out.back = T.menu() && !s.board.mesh.visible; return out; }); ok('without controllers no ray, but the request to take them', !hands.ray && hands.says && hands.open && hands.back, hands);

    // The menu of the headset over the own one.
    await point(await cell('hour', 'Nacht')); const over = await c.run(() => { XR.hide('visible-blurred'); XR.step(5); T.hold('right', 0, true); XR.step(3); const hour = [velo.headset.choices.hour]; XR.hide('visible'); XR.step(3); hour.push(velo.headset.choices.hour); T.hold('right', 0, false); XR.step(2); return { hour, open: T.menu() }; }); ok('under the menu of the headset it waits, and what is held on the way back chooses nothing', over.open && over.hour.every(h => h === 'Tag'), over);

    // Help and back.
    await pick('help'); const help = await c.run(() => ({ text: velo.headset.settings.text, hour: velo.headset.choices.hour })); ok('Hilfe shows its page', help.text.includes('Linker Stick') && !help.text.includes('Tageszeit'), help); await pick('back'); ok('and comes back', await c.run(() => T.menu() && velo.headset.settings.text.includes('Tageszeit'))); await pick('help'); await c.run(() => { T.press('right', 5); T.press('right', 5); }); ok('opened again it begins with the map, and the settings are one cell further', await c.run(() => T.menu() && velo.headset.settings.text.includes('hinspringen') && !velo.headset.settings.text.includes('Linker Stick')) && await open() && await c.run(() => T.menu() && velo.headset.settings.text.includes('Tageszeit')));

    // Back to the street: closes, jumps in the dark; the trigger that chose it does not hop, held or not.
    const off = await c.run(([x, y, z, h]) => { velo.bike.place(x + 12, y, z + 12, h); XR.step(2); const r = velo.world.nearestRoad(velo.bike.position.x, velo.bike.position.z, velo.bike.position.y); return Math.hypot(r.x - velo.bike.position.x, r.z - velo.bike.position.z); }, home); await c.run(() => { velo.headset.settings.open(velo.headset.view.rig, velo.headset.view.camera); XR.step(2); }); await open(); await point(await cell('road'));
    const road = await c.run(() => { const { bike } = velo, { x, z } = bike.position; T.hold('right', 0, true); const out = { hops: 0, light: 0 }; let moved = false; for (let i = 0; i < 90; i++) { const p = bike.position.clone(); XR.step(1); if (bike.airborne) out.hops++; if (p.distanceTo(bike.position) > 0.3) { moved = true; if (velo.headset.numbers.view.dark < 1) out.light++; } } T.hold('right', 0, false); XR.step(3); const r = velo.world.nearestRoad(bike.position.x, bike.position.z, bike.position.y); out.off = Math.hypot(r.x - bike.position.x, r.z - bike.position.z); out.way = Math.hypot(bike.position.x - x, bike.position.z - z); return { ...out, moved, closed: !velo.headset.menu && !velo.headset.paused }; });
    ok('back to the street: closes and jumps in the dark', road.closed && road.off < 0.5 && !road.light && (road.moved || off < 0.5), { ...road, before: off }); ok('the trigger that chooses does not hop', road.hops === 0, road);
    ok('the next pull hops again', await c.run(() => { velo.bike.free = () => true; XR.step(60); T.hold('right', 0, true); let air = false; for (let i = 0; i < 20; i++) { XR.step(1); air ||= velo.bike.airborne; } T.hold('right', 0, false); XR.step(90); return air; }));

    // The end, from the menu.
    await open(); await pick('leave'); await c.sleep(400); ok('3D-Brille verlassen ends the session', await c.run(() => !XR.session && !velo.headset.on && !velo.headset.menu && !velo.headset.settings.group.visible && !document.querySelector('#headset').hidden)); await start(); ok('and the next one begins without the menu', await c.run(() => !velo.headset.menu && !velo.headset.settings.group.visible && velo.headset.numbers.calls > 50));
  },

  async ride() {
    // What only shows while riding: turning, edge, aim of the pace.
    await load('&season=summer', stand); await start(); await c.run(() => { velo.bike.free = () => true; velo.life.update = () => false; }); const seen = {}, shut = () => c.run(() => { if (velo.headset.menu) T.press('right', 5); XR.step(2); });
    for (const look of ['smooth', 'steps']) { await open(); await pick('look', look); await shut(); seen[look] = await c.run(() => { const t = () => velo.headset.numbers.turn, a = t(); XR.right.axes[2] = 1; XR.step(1); const one = t() - a; XR.step(20); const more = t() - a; XR.right.axes[2] = 0; XR.step(2); T.press('left', 5); return [Math.abs(one), Math.abs(more)]; }); }
    ok('Blick drehen: by a step, or smoothly', Math.abs(seen.steps[0] - Math.PI / 6) < 1e-6 && Math.abs(seen.steps[1] - Math.PI / 6) < 1e-6 && seen.smooth[0] < 0.05 && seen.smooth[1] > 0.3, seen);
    for (const follow of ['steps', 'smooth']) { await open(); await pick('follow', follow); await shut(); seen[follow] = await c.run(() => { XR.step(60); const b = velo.bike, off = () => Math.abs(b.heading - velo.headset.numbers.view.heading), h = b.heading; b.heading = h + 0.2; XR.step(60); const out = off(); b.heading = h; XR.step(60); return out; }); }
    ok('Velo dreht den Blick: in steps it waits for the next one, smoothly it follows', seen.steps > 0.19 && seen.smooth < 0.01, seen);
    for (const edge of [0, 1, 2]) { await open(); await pick('edge', edge); await shut(); seen[edge] = await c.run(() => { T.steps(200, () => { velo.bike.speed = 7; }); const { edge } = velo.headset.numbers.view; velo.bike.speed = 0; T.steps(100); return edge; }); }
    ok('Rand abdunkeln: none, a little, much', seen[0] === 0 && seen[1] > 0.1 && seen[2] > seen[1] * 1.5, seen);
    const { AIMS } = await import('../../src/vr/pace.ts'); for (const picture of ['fluent', 'rich', 'balanced']) { await open(); await pick('picture', picture); await shut(); seen[picture] = (await choices()).picture; } ok('Bild: the aim of the pace is the chosen one', Object.keys(AIMS).every(p => seen[p] === p), seen);
  },

  async memory() {
    const wish = { hour: 'Nacht', season: 'winter', mist: true, snow: true, traffic: 0, people: 1, look: 'smooth', follow: 'steps', edge: 2, picture: 'rich', sound: false }, stored = () => c.run(() => JSON.parse(localStorage.getItem('velo-headset-wahl') ?? 'null')), same = (a, b) => Object.keys(b).every(k => a[k] === b[k]);
    await load('', stand); await start(); ok('at first the defaults, and nothing is stored', same(await choices(), DEFAULTS) && await stored() === null, await choices());
    await open(); await pick('edge', 2); ok('only what was chosen by hand is stored', JSON.stringify(await stored()) === '{"edge":2}', await stored());
    for (const [key, value] of Object.entries(wish)) await pick(key, value); const { season, snow, ...rest } = wish; let s = await stored(); ok('all of it, but season and snow, which the game keeps itself', same(s, rest) && Object.keys(s).length === Object.keys(rest).length, s);
    // Reloaded in the middle of the ride; on the page the game is as always, in the headset as chosen.
    await load(); const page = await c.run(() => ({ hour: velo.game.switches.hour, mist: velo.game.switches.mist, muted: velo.sound.muted })); await start(); s = await choices(); ok('after a reload all choices are there again', same(s, wish), s); ok('the page itself was as always', page.hour === 'Morgen' && !page.mist && !page.muted, page); ok('and they show on the menu', await open() && await c.run(() => { const s = T.state(); return s.night === 1 && s.muted && s.part.cars === 0 && s.lies === 1; }));
    // The newer one wins: a key after the menu, then the menu after a key.
    await c.run(() => { T.press('right', 5); velo.actions.hour(); velo.actions.sound(); XR.step(80); }); s = await stored(); ok('a key wins over an older choice of the menu', s.hour === 'Morgen' && s.sound === true && s.mist === true, s); await load(); await start(); s = await choices(); ok('also after a reload', s.hour === 'Morgen' && s.sound, s);
    await open(); await pick('hour', 'Abend'); await c.run(() => { XR.session.end(); }); await c.sleep(300); s = await stored(); ok('and the menu over an older key', s.hour === 'Abend', s);
    // Nonsense in the store, then none at all.
    await c.run(() => { localStorage.setItem('velo-headset-wahl', '{"hour":"Mittag","edge":7,"traffic":1,"season":"spring"}'); }); await load(); await start(); s = await choices(); ok('nonsense is left out', s.traffic === 1 && s.edge === 1 && s.hour === 'Morgen' && s.season === 'winter', s);
    ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | ')); c.seen.errors.length = 0;
    await load('', 'Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } });'); ok('without a store', await c.run(() => { try { return !localStorage; } catch { return true; } })); await start(); await open(); for (const [key, value] of Object.entries(wish)) await pick(key, value); s = await choices(); ok('all of it works', same(s, wish), s);
    await c.run(() => { XR.session.end(); }); await c.sleep(300); await start(); s = await choices(); ok('and lasts for the visit', same(s, wish), s); const denied = c.seen.errors.filter(e => /denied|SecurityError/.test(e)); ok('no word about the store', !denied.length, denied.slice(0, 3).join(' | '));
  },

  async look() {
    // What is written there, at its size: read from the canvas itself.
    await load('&season=summer', stand); await start(); await open(); const now = await choices();
    for (const page of ['choices', 'help']) {
      if (page === 'help') await pick('help'); const cells = layout(now, page);
      const drawn = await c.run((cells, paper) => { const { image } = velo.headset.settings.mesh.material.map, g = image.getContext('2d'), k = image.width / paper.w; return { font: g.font, narrow: cells.filter(o => g.measureText(o.text).width > (o.w - 16) * k).map(o => o.text), missing: cells.filter(o => !velo.headset.settings.text.includes(o.text)).map(o => o.text), sharp: image.width / (0.95 / 1.15 * 180 / Math.PI) }; }, cells, PAPER);
      ok(`${page}: every text has its place, unsqueezed`, !drawn.narrow.length && !drawn.missing.length && drawn.sharp > 25, drawn);
    }
    await pick('back'); const row = layout(await choices(), 'choices').filter(o => o.group === 'hour'), tone = await c.run((row, paper) => { const { image } = velo.headset.settings.mesh.material.map, g = image.getContext('2d'), k = image.width / paper.w; return row.map(o => [...g.getImageData((o.x + 12) * k, (o.y + 12) * k, 1, 1).data]); }, row, PAPER), far = (a, b) => Math.hypot(...a.slice(0, 3).map((v, i) => v - b[i])), on = row.findIndex(o => o.on), others = tone.filter((_, i) => i !== on);
    ok('the chosen one stands out from the others', others.every(t => far(t, tone[on]) > 150 && far(t, others[0]) === 0), tone);
    const drawnAgain = await c.run(() => { const { map } = velo.headset.settings.mesh.material, v = map.version; for (let i = 0; i < 40; i++) { XR.right.pose.yaw += 0.5; XR.step(1); } return map.version - v; }); ok('a ray that moves draws nothing anew', drawnAgain === 0, drawnAgain);
    for (const [name, key, value] of [['day', 'hour', 'Tag'], ['fog', 'mist', true], ['night', 'hour', 'Nacht']]) { await pick(key, value); await c.run(() => { XR.step(40); }); await point(await cell('season', 'autumn')); await c.eyes(`menu-${name}`); if (name === 'fog') await pick('mist', false); }
  },
};
await run[part](); ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | ')); console.log(bad ? `${bad} BAD in ${part}` : `${part} OK`); process.exit(bad ? 1 : 0);
