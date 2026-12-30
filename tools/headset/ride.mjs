// The ride of the new mode (?vr=neu) in the stand-in: session, sticks, eye, view, jumps, pause, levels, tunnel, end. Last line: ALL OK.
// ride.mjs runs every part, one after the other, each in a browser of its own; ride.mjs view levels only the named ones.
import { spawnSync } from 'node:child_process'; import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { BASE, chrome } from './chrome.mjs';
const PARTS = ['view', 'stick', 'eye', 'follow', 'jump', 'pause', 'levels', 'tunnel', 'end'], wanted = process.argv.slice(2);
if (wanted.length !== 1) {
  const failed = (wanted.length ? wanted : PARTS).filter(p => spawnSync(process.execPath, [fileURLToPath(import.meta.url), p], { stdio: 'inherit' }).status !== 0);
  console.log(failed.length ? `BAD: ${failed.join(', ')}` : 'ALL OK'); process.exit(failed.length ? 1 : 0);
}
const part = wanted[0]; if (!PARTS.includes(part)) { console.log('parts:', PARTS.join(' ')); process.exit(1); }
console.log(`---------- ${part}`);
const c = await chrome(); let bad = 0; const ok = (n, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, typeof more === 'string' ? more : JSON.stringify(more, (_, x) => typeof x === 'number' ? +x.toFixed(4) : x)); };
await c.go(`${BASE}?vr=neu&season=summer`, readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8')); await c.sleep(300); await c.until(() => document.body.classList.contains('ready'), 80);
await c.run(() => {
  const T = window.T = {}, { bike, camera, life } = velo, n = () => velo.headset.numbers, wrap = T.wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  /** How far the view points away from the bike, and where the eye is, measured from the place it belongs to: 40 cm behind the middle of the bike and 1.6 m above. */
  T.look = () => { const m = camera.matrixWorld.elements, s = Math.sin(bike.heading), k = Math.cos(bike.heading); return { ahead: -(m[8] * s + m[10] * k), eye: [m[12] - bike.position.x + s * 0.4, m[13] - bike.position.y - 1.6, m[14] - bike.position.z + k * 0.4] }; };
  T.off = () => wrap(bike.heading - n().view.heading) * 180 / Math.PI;
  T.hold = (side, i, down) => { XR[side].buttons[i] = { pressed: down, value: down ? 1 : 0 }; };
  T.press = (side, i) => { T.hold(side, i, true); XR.step(3); T.hold(side, i, false); XR.step(1); };
  T.stick = (x, y) => { XR.left.axes[2] = x; XR.left.axes[3] = y; };
  /** Nothing in the way and nobody who bumps into the bike: for tests of the view alone. */
  T.free = () => { bike.free = () => true; life.update = () => false; };
  /** Long ways: everything runs as usual, but only the pictures that `when` asks for are drawn. */
  const draw = velo.headset.draw; T.drawn = when => { velo.headset.draw = function (camera) { if (when()) draw.call(this, camera); }; };
  /** Rides at one speed; `each` after every picture. */
  T.at = (speed, frames, each = () => {}) => { for (let i = 0; i < frames; i++) { bike.speed = speed; XR.step(1); each(i); } };
  /** Mean brightness of a part of the last picture, 0 to 255: shares of the width and the height. Only in the task that drew it, later the canvas is empty. */
  T.bright = (x = 0, y = 0, w = 1, h = 1) => { const v = document.getElementById('view'), g = new OffscreenCanvas(32, 32).getContext('2d'); g.drawImage(v, x * v.width, y * v.height, w * v.width, h * v.height, 0, 0, 32, 32); const { data } = g.getImageData(0, 0, 32, 32); let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2]; return sum / 3072; };
});
const start = async () => { await c.run(async () => { document.querySelector('#headset button')?.click(); await new Promise(r => setTimeout(r, 400)); }); return c.run(() => velo.headset.on); };
/** Pictures with time in between for what is still on its way. */
const wait = async (times, frames = 10) => { for (let i = 0; i < times; i++) { await c.run(n => { XR.step(n); }, frames); await c.sleep(60); } };
const begin = async () => { ok('starts', await start()); await wait(5); };

const run = {
  async view() {
    await c.run(() => { XR.fail = true; }); ok('a refused session is told', !await start() && await c.run(() => !document.querySelector('#headset button').disabled && /nicht starten/.test(document.querySelector('#headset pre').textContent)));
    await c.run(() => { XR.fail = false; XR.lost = true; }); ok('starts', await start() && await c.run(() => document.querySelector('#headset').hidden)); ok('no pose yet', await c.run(() => XR.step(5)));
    // Straight ahead after the start although the head looked elsewhere, out of the dark.
    ok('dark until the view has its direction', await c.run(() => { XR.lost = false; XR.step(1); return velo.headset.numbers.view.dark === 1 && T.bright() < 1; })); await c.run(() => { XR.step(90); });
    const s = await c.run(() => { XR.step(1); const [a, b] = velo.renderer.xr.getCamera().cameras; return { ...T.look(), apart: a.position.distanceTo(b.position), dark: velo.headset.numbers.view.dark, calls: velo.headset.numbers.calls, bright: T.bright() }; });
    ok('recentred, and light', s.ahead > 0.999 && Math.hypot(...s.eye) < 0.002 && s.dark === 0 && s.calls > 50 && s.bright > 30, s); ok('eyes 64 mm apart', Math.abs(s.apart - 0.064) < 1e-3, s.apart);
    ok('with shoes, from the saddle', await c.run(() => velo.bike.first && velo.bike.shoes.every(m => m.material === velo.bike.skin)));
    const same = await c.run(() => { XR.step(60); const b = velo.bike, f = () => [b.position.x, b.position.y, b.position.z, b.heading, b.speed, b.frame.rotation.z, b.front.rotation.y, ...velo.headset.numbers.rig].map(v => v.toFixed(6)).join(), a = f(); let level = 0;
      for (let i = 0; i < 90; i++) { Object.assign(XR.head, { yaw: 40 + i * 4, pitch: Math.sin(i / 9) * 50, roll: i / 3, x: 0.3 + i / 300 }); XR.step(1); } const o = f(); Object.assign(XR.head, { x: 0.3, yaw: 40, pitch: 0, roll: 0 }); return [a, o]; });
    ok('the head moves nothing on the bike', same[0] === same[1], same[0] === same[1] ? '' : same);
    const y = await c.run(() => { Object.assign(XR.head, { yaw: 130, x: 0.6 }); XR.step(3); const before = T.look().ahead; T.press('left', 5); XR.step(5); const { ahead, eye } = T.look(); return { before, ahead, eye, turn: velo.headset.numbers.turn }; }); ok('Y looks straight ahead', y.before < 0.1 && y.ahead > 0.999 && Math.hypot(...y.eye) < 0.002 && y.turn === 0, y);
    const reset = await c.run(() => { XR.head.yaw = 10; XR.session.space.dispatchEvent(new Event('reset')); XR.step(5); return T.look().ahead; }); ok('and so does the button of the headset', reset > 0.999, reset);
    ok('horizon level', await c.run(() => { const r = velo.headset.numbers.rig; return Math.hypot(r[1], r[9], r[4], r[6]) < 1e-6; }));
    await c.run(() => { XR.session.end(); }); await c.sleep(300); ok('ends', await c.run(() => !velo.headset.on && !velo.headset.paused && !velo.renderer.xr.isPresenting && !document.querySelector('#headset').hidden && document.querySelector('#headset button').textContent === 'Nochmals starten')); await c.shot('ride-page');
    ok('starts again', await start()); await c.run(() => { XR.step(60); }); ok('and draws', await c.run(() => velo.headset.numbers.calls > 50 && T.look().ahead > 0.999));
    // Whoever got off on the page has to get on again first: the headset cannot walk yet.
    await c.run(() => { XR.session.end(); }); await c.sleep(300); await c.run(() => { velo.bike.speed = 0; velo.actions.act(); }); ok('on foot it asks to get on first', !await start() && await c.run(() => velo.me.state === 'walk' && /Velo/.test(document.querySelector('#headset pre').textContent) && !document.querySelector('#headset button').disabled)); await c.run(() => velo.actions.act()); ok('then it starts', await start());
  },

  async stick() {
    await begin(); await c.run(() => T.free());
    const s = await c.run(() => { const { bike } = velo, out = {}, go = (x, y, n) => { T.stick(x, y); XR.step(n); }; bike.speed = 0; out.y0 = bike.position.y;
      go(0, -0.7, 144); out.rides = bike.speed; go(0, -1, 144); out.sprints = bike.speed; go(0, -0.7, 144); let h = bike.heading; go(0.9, -0.5, 36); out.right = T.wrap(bike.heading - h); h = bike.heading; go(-0.9, -0.5, 72); out.left = T.wrap(bike.heading - h);
      let v = bike.speed; go(0, 1, 20); out.brakes = v - bike.speed; go(0, 1, 200); out.back = bike.speed; go(0, 0, 144); out.stands = bike.speed; return out; });
    ok('the left stick rides, faster at the rim', s.rides > 3 && s.sprints > s.rides + 1, s); ok('steers', s.right < -0.1 && s.left > 0.1); ok('brakes, then rolls back, then stands', s.brakes > 1.5 && s.back < -1 && s.stands === 0);
    const t = await c.run(() => { const { bike } = velo, { x, z } = bike.position; T.hold('left', 0, true); XR.step(72); const left = bike.speed; T.hold('left', 0, false); T.hold('right', 0, true); let air = 0, was = false; for (let i = 0; i < 200; i++) { XR.step(1); if (bike.airborne && !was) air++; was = bike.airborne; } T.hold('right', 0, false); XR.step(1); return { left, right: bike.speed, moved: Math.hypot(bike.position.x - x, bike.position.z - z), air }; });
    ok('triggers neither pedal nor brake', t.left === 0 && t.right === 0 && t.moved < 1e-6, t); ok('the right one hops, once for each pull', t.air === 1);
    const v = await c.run(() => { velo.bike.speed = 6; T.hold('left', 0, true); XR.step(20); const held = velo.bike.speed; T.hold('left', 0, false); velo.bike.speed = 6; XR.step(20); return [held, velo.bike.speed]; }); ok('the left one does not brake', Math.abs(v[0] - v[1]) < 0.3, v);
    ok('X rings', await c.run(() => { XR.step(80); const before = velo.bike.struck; T.press('left', 4); return before > 0.5 && velo.bike.struck < 0.1; }));
    ok('A and B do nothing yet', await c.run(() => { velo.bike.speed = 0; XR.step(2); T.press('right', 4); const air = velo.bike.airborne; T.press('right', 5); return !air && velo.me.state === 'ride' && !velo.headset.paused; }));
    const turn = await c.run(() => { const h = velo.bike.heading, a = velo.headset.numbers.turn; XR.right.axes[2] = 1; XR.step(20); XR.right.axes[2] = 0; XR.step(2); const step = velo.headset.numbers.turn - a, ahead = T.look().ahead; velo.headset.set({ look: 'smooth' }); const b = velo.headset.numbers.turn; XR.right.axes[2] = -1; XR.step(36); XR.right.axes[2] = 0; XR.step(1); const smooth = velo.headset.numbers.turn - b; T.press('left', 5); return { step, ahead, smooth, after: velo.headset.numbers.turn, same: velo.bike.heading === h }; });
    ok('the right stick turns the view alone, by 30 degrees', turn.same && Math.abs(turn.step + Math.PI / 6) < 1e-6 && Math.abs(turn.ahead - Math.cos(Math.PI / 6)) < 1e-3, turn); ok('or smoothly, 90 degrees a second', Math.abs(turn.smooth - Math.PI / 4) < 0.03); ok('Y takes it back', turn.after === 0);
    const none = await c.run(() => { T.stick(0, -1); velo.bike.speed = 5; XR.step(10); XR.sources(); const a = velo.bike.speed; XR.step(72); const b = velo.bike.speed; XR.sources('hands'); XR.step(72); const d = velo.bike.speed; XR.sources('left', 'right'); XR.step(72); return [a, b, d, velo.bike.speed]; }); ok('without controllers the bike rolls out', none[1] < none[0] && none[2] < none[1] && none[3] > none[2], none);
    const keys = await c.run(() => { T.stick(0, 0); velo.bike.speed = 0; dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); XR.step(72); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' })); return velo.bike.speed; }); ok('the keyboard still rides', keys > 1, keys);
  },

  async eye() {
    await begin();
    // The height of the eye from picture to picture, and how far it is from its place above the bike.
    await c.run(() => { const { bike } = velo; T.watch = () => { const out = { step: 0, off: 0, tilt: 0, aside: 0, way: 0, turned: 0, top: 0, low: 1e9, high: -1e9, kerbs: 0 }; let was = velo.camera.matrixWorld.elements[13], x = bike.position.x, z = bike.position.z, h = bike.heading, own = bike.onEvent; bike.onEvent = (e, s) => { if (e === 'kerb') out.kerbs++; own(e, s); };
      out.look = () => { const r = velo.headset.numbers.rig, y = velo.camera.matrixWorld.elements[13], { eye } = T.look(), p = bike.position; out.step = Math.max(out.step, Math.abs(y - was)); was = y; out.off = Math.max(out.off, Math.abs(eye[1])); out.aside = Math.max(out.aside, Math.hypot(eye[0], eye[2])); out.tilt = Math.max(out.tilt, Math.hypot(r[1], r[9], r[4], r[6]));
        out.way += Math.hypot(p.x - x, p.z - z); out.turned += Math.abs(T.wrap(bike.heading - h)); out.top = Math.max(out.top, bike.speed); out.low = Math.min(out.low, p.y); out.high = Math.max(out.high, p.y); x = p.x; z = p.z; h = bike.heading; }; out.done = () => { bike.onEvent = own; return out; }; return out; }; });
    // A minute by the stick alone: straight, a curve, brakes. It steers to where there is room.
    const ride = await c.run(() => { const b = velo.bike, w = velo.world, out = T.watch(); b.heading = -1.75; XR.step(60); T.drawn(() => false); const o = T.watch();
      for (let i = 0; i < 72 * 60; i++) { const t = i / 72, { x, y, z } = b.position, free = [...Array(9)].map((_, k) => { const a = b.heading + (k - 4) * 0.22, s = Math.sin(a), q = Math.cos(a); let d = 1; while (d < 22 && !w.blocked(x + s * d, z + q * d, y) && Math.abs(w.surface(x + s * d, z + q * d, y) - y) < 2.5) d++; return [d - Math.abs(k - 4) * 0.8, k - 4]; }).sort((a, q) => q[0] - a[0])[0];
        T.stick(t > 30 && t < 34 ? 0.8 : Math.max(-1, Math.min(1, -free[1] * 0.4)), t < 55 ? -0.6 : 1); XR.step(1); o.look(); } T.stick(0, 0); out.done(); return o.done(); });
    ok('a minute of riding: level horizon', ride.tilt < 1e-6 && ride.way > 150 && ride.turned > 1, ride); ok('the eye glides, close to its place', ride.step <= 0.04 && ride.off <= 0.3 && ride.aside < 0.003, { step: ride.step, off: ride.off });
    // Kerbs: across every one near the start, up and down again.
    const kerbs = await c.run(() => { T.free(); const w = velo.world, b = velo.bike, { x: x0, z: z0 } = b.position, places = [], out = { step: 0, off: 0, kerbs: 0, highest: 0 };
      for (let x = x0 - 70; x < x0 + 70 && places.length < 12; x += 3) for (let z = z0 - 70; z < z0 + 70 && places.length < 12; z += 0.25) { const y = w.terrain(x, z), up = w.kerbstep(x, z + 0.25, y) - w.kerbstep(x, z, y); if (up > 0.07 && Math.abs(w.terrain(x, z + 4) - w.terrain(x, z - 4)) < 0.5 && !w.bores.all.some(t => w.bores.ceiling(x, z, y) < Infinity) && !places.some(p => Math.hypot(p[0] - x, p[1] - z) < 8)) { places.push([x, z]); out.highest = Math.max(out.highest, up); } }
      for (const [x, z] of places) for (const heading of [0, Math.PI]) { const from = z - Math.cos(heading) * 6; b.place(x, w.surface(x, from, w.terrain(x, from)), from, heading); XR.step(30); const o = T.watch(); T.at(6, 140, () => o.look()); o.done(); out.step = Math.max(out.step, o.step); out.off = Math.max(out.off, o.off); out.kerbs += o.kerbs; } return { ...out, places: places.length }; });
    ok('over kerbs', kerbs.places > 3 && kerbs.kerbs >= kerbs.places * 2 && kerbs.step <= 0.04 && kerbs.off <= 0.3, kerbs);
    const hop = await c.run(() => { const b = velo.bike, out = []; for (const speed of [0, 6]) { const o = T.watch(), y = b.position.y; let high = 0, first = velo.camera.matrixWorld.elements[13]; T.hold('right', 0, true); T.at(speed, 90, () => { o.look(); high = Math.max(high, velo.camera.matrixWorld.elements[13] - first); }); T.hold('right', 0, false); XR.step(30); o.done(); out.push({ speed, step: o.step, off: o.off, bike: o.high - y, eye: high }); } return out; });
    ok('on a hop', hop.every(h => h.step <= 0.04 && h.off <= 0.3 && h.bike > 0.6 && h.eye > 0.3), hop); await c.eyes('ride-hop', "T.drawn(() => true); T.hold('right', 0, true); XR.step(26); T.hold('right', 0, false)");
  },

  async follow() {
    await begin(); await c.run(() => { T.free(); T.drawn(() => velo.headset.numbers.view.dark === 1); });
    // Steady curves at several speeds: the view keeps close, and comes to rest without going past.
    const smooth = await c.run(() => [1.5, 4, 8, 12].flatMap(speed => [1, -1].map(side => { let most = 0, past = 0, shrinks = true; T.stick(side, 0); T.at(speed, 144); T.at(speed, 144, () => { most = Math.max(most, Math.abs(T.off())); }); const way = Math.sign(T.off()); T.stick(0, 0); let last = 1e9; T.at(speed, 216, i => { const off = T.off() * way; past = Math.min(past, off); if (i > 60 && off > last + 1e-9) shrinks = false; last = off; }); return { speed, most, past, shrinks, rest: Math.abs(T.off()) }; })));
    ok('smooth: within 10 degrees in every curve, but behind', smooth.every(s => s.most < 10 && s.most > 1), smooth.map(s => [s.speed, s.most])); ok('comes to rest without going past', smooth.every(s => s.past > -1e-6 && s.shrinks && s.rest < 0.1), smooth.map(s => [s.past, s.rest]));
    const steps = await c.run(() => { velo.headset.set({ follow: 'steps' }); T.stick(0, 0); T.at(8, 60); T.press('left', 5); T.at(8, 60); let was = velo.headset.numbers.view.heading; const out = { turns: 0, uneven: 0, light: 0, most: 0, black: 255, bright: 255, longest: 0, half: 0 }; let run = 0;
      for (const [x, speed, n] of [[0.6, 8, 400], [-1, 8, 500], [1, 2, 300], [0, 8, 100], [-0.3, 5, 400]]) { T.stick(x, 0); T.at(speed, n, () => { const { heading, dark } = velo.headset.numbers.view, d = Math.abs(T.wrap(heading - was)) * 180 / Math.PI; was = heading; if (d > 1e-9) { out.turns++; out.uneven = Math.max(out.uneven, Math.abs(d - 30)); if (dark !== 1) out.light++; else out.bright = Math.min(out.bright, 255 - T.bright()); } out.most = Math.max(out.most, Math.abs(T.off())); run = dark > 0 ? run + 1 : 0; out.longest = Math.max(out.longest, run / 72); }); } T.stick(0, 0); return out; });
    ok('steps: only by 30 degrees, each in a dark picture', steps.turns > 8 && steps.uneven < 1e-6 && steps.light === 0 && steps.bright > 254, steps); ok('never more than 30 degrees off, dark for a moment only', steps.most <= 30 && steps.longest < 0.25);
    // The edge of the view: at the same place, at the same speed.
    const edges = await c.run(() => { T.drawn(() => true); velo.headset.set({ follow: 'smooth' }); const b = velo.bike, { x, y, z } = b.position, h = b.heading; return [0, 1, 2].map(edge => { velo.headset.set({ edge }); b.place(x, y, z, h); T.at(8, 144); return { edge, veil: velo.headset.numbers.view.edge, rim: T.bright(0, 0, 0.06, 1), middle: T.bright(0.25, 0.4, 0.1, 0.1) }; }); });
    ok('edge: none, light, strong', edges[0].veil === 0 && edges[1].veil > 0.1 && edges[2].veil > edges[1].veil * 1.5, edges); ok('and that is what one sees', edges[0].rim > edges[1].rim * 1.15 && edges[1].rim > edges[2].rim * 1.15 && Math.abs(edges[0].middle - edges[2].middle) < 3);
    for (const e of [0, 1, 2]) { await c.run(edge => { velo.headset.set({ edge }); T.at(8, 144); }, e); await c.eyes(`ride-edge${e}`); }
  },

  async jump() {
    await begin(); await c.run(() => { velo.life.update = () => false; });
    /** The first picture after `leap`: dark, and the eye there already. Between the pictures the graphics card gets time to finish them: with too many waiting Chrome takes the canvas away. */
    const leap = async f => { await wait(9); const s = await c.run(`(() => { const p = velo.bike.position, x = p.x, z = p.z; (${f})(); const way = () => Math.hypot(p.x - x, p.z - z); XR.step(1); const { view } = velo.headset.numbers, { eye, ahead } = T.look(), out = { way: way(), dark: view.dark, bright: T.bright(), eye: Math.hypot(...eye), ahead }; return out; })()`); await wait(9); return { ...s, light: await c.run(() => velo.headset.numbers.view.dark) }; };
    const good = s => s.dark === 1 && s.bright < 1 && s.eye < 0.01 && s.ahead > 0.999 && s.light === 0;
    const away = await leap(() => { const { world, bike } = velo, { x, z } = bike.position; let best = null; for (let r = 20; r < 200 && !best; r += 5) for (let a = 0; a < 6.3 && !best; a += 0.2) { const u = x + Math.sin(a) * r, v = z + Math.cos(a) * r, road = world.nearestRoad(u, v); if (world.ready(u, v) && !world.inWater(u, v) && !world.blocked(u, v, world.terrain(u, v)) && Math.hypot(road.x - u, road.z - v) > 15) best = [u, v]; } window.beside = best; if (best) bike.place(best[0], world.surface(best[0], best[1], 500), best[1], 1); });
    ok('beside every street, on dry land', good(away) && await c.run(() => window.beside !== null), away); const road = await leap(() => velo.game.road()); ok('back to the street: dark, and there at once', road.way > 12 && good(road), road);
    const turned = await leap(() => { const { bike } = velo, { x, y, z } = bike.position; bike.place(x + 0.5, y, z, bike.heading + 2.5); }); ok('turned round nearly on the spot', good(turned), turned);
    const up = await leap(() => { const { bike } = velo; bike.position.y += 2.5; }); ok('lifted by more than 2 m', up.dark === 1 && up.bright < 1 && up.eye < 0.1 && up.light === 0, up);
    // Two kilometres, where nothing is loaded yet: dark until it is there.
    const from = await c.run(() => { const p = velo.bike.position, { x, z } = p; window.start = [x, z]; velo.put(x + 1500, z + 1400); return { away: document.body.classList.contains('away') }; }); let dark = true, there = null;
    for (let i = 0; i < 300 && !there; i++) { const s = await c.run(() => { let dark = true, there = null; for (let i = 0; i < 4 && !there; i++) { const { x, z } = velo.bike.position; XR.step(1); const p = velo.bike.position; if (velo.headset.numbers.view.dark !== 1) dark = false; if (Math.hypot(p.x - x, p.z - z) > 100 || Math.hypot(p.x - start[0], p.z - start[1]) > 100) there = { way: Math.hypot(p.x - start[0], p.z - start[1]), eye: Math.hypot(...T.look().eye), ahead: T.look().ahead, bright: T.bright() }; } return { dark, there }; }); dark &&= s.dark; there = s.there; await c.sleep(50); }
    ok('2 km away: dark while it is fetched', from.away && dark, from); ok('and there at once', there && there.way > 1500 && there.eye < 0.01 && there.ahead > 0.999 && there.bright < 1, there); await wait(8); ok('then light', await c.run(() => { XR.step(1); return velo.headset.numbers.view.dark === 0 && T.bright() > 20; })); await c.eyes('ride-far');
  },

  async pause() {
    await begin(); await c.run(() => { XR.step(300); });
    const all = () => c.run(() => { const l = velo.life; return { bike: [[velo.bike.position.x, velo.bike.position.z, velo.bike.crank]], cars: l.cars.filter(o => o.on).map(o => [o.x, o.z]), cyclists: l.cyclists.riding.filter(o => o.x < 5e3).map(o => [o.x, o.z]), people: l.people.all.map(o => [o.x, o.z]) }; });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), most = (a, b) => Math.max(0, ...Object.keys(a).flatMap(k => a[k].length === b[k].length ? a[k].map((o, i) => Math.hypot(o[0] - b[k][i][0], o[1] - b[k][i][1])).filter(d => d < 1e3) : []));
    for (const state of ['visible-blurred', 'hidden']) {
      await c.run(() => { velo.bike.speed = 5; T.stick(0, -0.8); XR.step(20); }); const a = await all(); const w = await c.run(state => { XR.hide(state); const m = velo.camera.matrixWorld.elements.slice(8, 11).join(); XR.step(50); XR.head.yaw += 20; XR.step(50); const paused = velo.headset.paused; XR.head.yaw -= 20; return { paused, looks: m !== velo.camera.matrixWorld.elements.slice(8, 11).join(), veil: velo.headset.numbers.view.edge }; }, state), b = await all();
      ok(`${state}: everything waits`, w.paused && same(a, b), w); if (state !== 'hidden') ok('but the head still looks round, and the edge is light', w.looks && w.veil < 0.02);
      // What is held on the way back has to be let go first.
      const back = await c.run(() => { const rung = velo.bike.struck; T.hold('right', 0, true); T.hold('left', 4, true); XR.hide('visible'); const { x, z } = velo.bike.position; XR.step(1); return { way: Math.hypot(velo.bike.position.x - x, velo.bike.position.z - z), paused: velo.headset.paused, rung }; }), d = await all();
      // A picture counts for 0.05 s at most: a car at 11.5 m/s goes 0.58 m in it.
      ok('goes on without a jump', !back.paused && back.way > 0 && back.way < 0.5 && most(b, d) < 0.6, { ...back, most: most(b, d) }); const later = await c.run(() => { XR.step(20); const out = [velo.bike.airborne, velo.bike.struck]; T.hold('right', 0, false); T.hold('left', 4, false); XR.step(2); T.hold('right', 0, true); XR.step(3); out.push(velo.bike.airborne); T.hold('right', 0, false); XR.step(80); return out; });
      ok('a button held on the way back does nothing until it is let go', !later[0] && later[1] >= back.rung && later[2], later); const e = await all(); ok('and everybody moves again', !same(d.cars, e.cars) && !same(d.people, e.people) && !same(d.bike, e.bike));
    }
    await c.run(() => { XR.hide('visible-blurred'); XR.step(5); XR.session.end(); }); await c.sleep(300); ok('ended during a pause: the page goes on', await c.run(() => { const a = velo.life.cars.map(o => o.x).join(); for (let i = 0; i < 10; i++) velo.frame(0.05); return !velo.headset.paused && a !== velo.life.cars.map(o => o.x).join(); }));
  },

  async levels() {
    await begin(); await c.run(() => { velo.life.update = () => false; T.settled = () => ({ density: velo.game.sky.fog.density, color: velo.game.sky.fog.color.getHex() }); });
    ok('starts on the second level', await c.run(() => velo.headset.numbers.level === 2));
    for (const l of [1, 2, 3, 4]) {
      const change = await c.run(l => { velo.headset.choose(l % 4); XR.step(60); velo.headset.choose(l - 1); XR.step(1); const { view } = velo.headset.numbers, first = [view.dark, T.bright()]; XR.step(60); return { first, after: velo.headset.numbers.view.dark, level: velo.headset.numbers.level }; }, l); ok(`level ${l}: changes in one dark moment`, change.first[0] === 1 && change.first[1] < 1 && change.after === 0 && change.level === l, change);
      const fog = await c.run(async () => { const { light } = await import('/src/glass.ts'), h = velo.headset, clear = T.settled(), sky = light.skyLow.value.getHex(), out = { clear, sky }; h.set({ mist: true }); XR.step(1); out.dark = velo.headset.numbers.view.dark; out.mist = T.settled(); h.set({ mist: false }); out.again = T.settled();
        h.set({ season: 'winter', snow: true }); out.winter = T.settled(); h.set({ mist: true }); out.white = T.settled(); h.set({ mist: false }); out.after = T.settled(); h.set({ season: 'summer', snow: false }); out.back = T.settled(); h.set({ hour: 'Morgen' }); out.morning = T.settled(); out.low = light.skyLow.value.getHex(); h.set({ hour: 'Tag' }); XR.step(60); return out; });
      const near = l < 3, close = (a, b) => Math.abs(a - b) < 1e-9, { clear, mist, again, winter, white, after, back } = fog;
      ok('the thicker fog wins', near ? close(clear.density, 1.9 / 450) && clear.color === fog.sky : clear.density < 0.001, clear); ok('mist on, mist off', fog.dark === 1 && mist.density >= 0.0095 && close(again.density, clear.density) && again.color === clear.color, { mist, again });
      ok('after a change of season as well', (near ? close(winter.density, 1.9 / 450) : winter.density < 0.001 && winter.density !== clear.density) && white.density >= 0.0095 && close(after.density, winter.density) && close(back.density, clear.density) && back.color === clear.color, { winter, white, after }); ok('haze of the morning only where one sees far', near === (fog.morning.color === fog.low), fog.morning);
      const drawn = await c.run(() => { const { game, life, bike } = velo; return { gardens: game.extras.every(o => o.visible), crows: game.folk.every(o => o.visible), people: life.people.group.visible, part: life.part, lamp: bike.light.visible, street: game.lamps.filter(o => o.visible).length, shadow: game.sky.sun.castShadow }; });
      ok('what belongs to the level', drawn.gardens && drawn.people && drawn.lamp && drawn.part.people === (l === 1 ? 0.5 : 1) && drawn.crows === l > 2 && drawn.shadow === l > 2 && drawn.street === (l > 2 ? 4 : 0), drawn);
      await wait(8, 14); const n = []; for (const [name, yaw, pitch] of [['ahead', 0, 0], ['down', 0, -65], ['behind', 180, -10]]) { await c.eyes(`ride-level${l}-${name}`, `XR.head.yaw = 40 + ${yaw}; XR.head.pitch = ${pitch}; XR.step(3)`); n.push(await c.run(() => { const { calls, triangles, shadow } = velo.headset.numbers; return `${calls} calls, ${(triangles / 1e6).toFixed(2)} M, shadow ${shadow}`; })); } console.log('     for each eye:', n.join(' | '));
      await c.run(() => { Object.assign(XR.head, { yaw: 40, pitch: 0 }); velo.headset.set({ mist: true }); XR.step(60); }); await c.eyes(`ride-level${l}-fog`); await c.run(() => { velo.headset.set({ mist: false, hour: 'Nacht' }); XR.step(60); }); await c.eyes(`ride-level${l}-night`); await c.run(() => { velo.headset.set({ hour: 'Tag' }); });
    }
    const crowd = await c.run(() => { const h = velo.headset, part = () => ({ ...velo.life.part }), out = []; h.choose(1); h.set({ traffic: 1, people: 1 }); out.push(part()); h.choose(0); out.push(part()); h.set({ traffic: 0, people: 2 }); out.push(part()); h.choose(1); h.set({ traffic: 2 }); out.push(part()); return out; });
    ok('traffic and people as chosen, times the part of the level', JSON.stringify(crowd) === JSON.stringify([{ cars: 0.4, people: 0.35 }, { cars: 0.4, people: 0.175 }, { cars: 0, people: 0.5 }, { cars: 1, people: 1 }]), crowd);
    const all = await c.run(() => { velo.headset.set({ hour: 'Abend', season: 'autumn', snow: true, mist: true, sound: false, edge: 2, look: 'smooth', follow: 'steps', picture: 'rich', traffic: 1, people: 1 }); const { switches } = velo.game; return { choices: velo.headset.choices, game: [switches.hour, switches.mist, switches.muted] }; }); ok('all choices at once', JSON.stringify(all.choices, Object.keys(all.choices).sort()) === JSON.stringify({ edge: 2, follow: 'steps', hour: 'Abend', look: 'smooth', mist: true, people: 1, picture: 'rich', season: 'autumn', snow: true, sound: false, traffic: 1 }) && all.game.join() === 'Abend,true,true', all);
    ok('what is chosen already changes nothing', await c.run(() => { XR.step(60); velo.headset.set({ hour: 'Abend', mist: true, season: 'autumn' }); XR.step(1); return velo.headset.numbers.view.dark === 0; }));
    // The flakes fall around the head, for both eyes.
    await c.run(() => { velo.headset.set({ hour: 'Tag', season: 'winter', snow: true, mist: false, edge: 0 }); XR.step(200); }); await c.eyes('ride-snow');
  },

  async tunnel() {
    await begin(); await c.run(() => { T.free(); const t = velo.world.bores.all.filter(t => t.under === null).sort((a, b) => b.l - a.l)[0]; window.tube = t; velo.put(t.p[0], t.p[2]); }); await c.until(() => !document.body.classList.contains('away'), 20); await wait(20);
    console.log('    ', await c.run(() => `${tube.n}, ${tube.k}, ${Math.round(tube.s.at(-1))} m`));
    // From 40 m before the mouth to 70 m inside, along the line of the carriageway.
    await c.run(() => { const { p, s } = tube; T.along = d => { let i = 1; while (i < s.length - 1 && s[i] < d) i++; const a = (i - 1) * 3, b = i * 3, k = (d - s[i - 1]) / (s[i] - s[i - 1]), dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], x = p[a] + dx * k, z = p[a + 2] + dz * k; Object.assign(velo.bike, { heading: Math.atan2(dx, dz), speed: 6 }); velo.bike.position.set(x, d < 0 ? velo.world.surface(x, z, p[1] + 1) : p[a + 1] + (p[b + 1] - p[a + 1]) * k, z); }; T.into = (from, to) => { for (let d = from; d < to; d += 0.5) { T.along(d); XR.step(1); } }; });
    for (const l of [1, 2, 3, 4]) {
      await c.run(l => { velo.headset.set({ hour: 'Tag' }); velo.headset.choose(l - 1); T.into(-40, -38); }, l); await wait(8); const s = await c.run(() => { T.into(-38, -20); const outside = [velo.bike.light.visible, velo.bike.light.intensity], before = velo.renderer.info.programs.length; T.into(-20, 70); return { outside, inside: [velo.bike.light.visible, velo.bike.light.intensity], programs: [before, velo.renderer.info.programs.length], gloom: velo.world.bores.cave(velo.bike.position.x, velo.bike.position.z, velo.bike.position.y)[0], dark: velo.headset.numbers.view.dark }; });
      ok(`level ${l}: the lamp is on in the tunnel, no new program on the way in`, s.gloom > 0.9 && s.outside[1] === 0 && s.inside[0] && s.inside[1] > 50 && s.programs[0] === s.programs[1] && s.dark === 0, s);
      const night = await c.run(() => { velo.headset.set({ hour: 'Nacht' }); XR.step(60); const before = velo.renderer.info.programs.length; T.into(-20, 70); return [before, velo.renderer.info.programs.length, velo.bike.light.intensity]; }); ok('at night neither', night[0] === night[1] && night[2] > 50, night); await c.eyes(`ride-level${l}-tunnel`, 'T.into(70, 72)');
    }
  },

  async end() {
    const now = () => c.run(async () => { const { device } = await import('/src/device.ts'), { plants, scope } = await import('/src/plants.ts'), { light } = await import('/src/glass.ts'), { game, bike, life, camera } = velo, { sky, switches } = game;
      return { fog: sky.fog.density, color: sky.fog.color.getHex(), near: device.near, drop: device.far, thrift: plants.thrift.value, scope: scope.share, rich: light.rich.value, hour: switches.hour, mist: switches.mist, muted: switches.muted, part: life.part, shadow: sky.sun.castShadow, lamps: game.lamps.map(o => o.visible), lamp: bike.light.visible, crows: game.folk.map(o => o.visible), gardens: game.extras.map(o => o.visible), first: bike.first, shoes: bike.shoes.map(m => m.material === bike.skin), trunk: bike.trunk.visible, swing: bike.swing > 0, dome: sky.dome.scale.x, camera: [camera.near, camera.far, +(camera.projectionMatrix.elements[10]).toFixed(6)], aspect: +camera.aspect.toFixed(3), size: [velo.renderer.domElement.width, velo.renderer.domElement.height] }; });
    for (const first of [false, true]) {
      if (first) await c.run(() => { velo.actions.view(); velo.game.switches.hour = 'Abend'; velo.game.switches.mist = true; velo.game.switches.muted = true; }); else await c.run(() => { velo.begin(); velo.land(); }); await c.sleep(400); const before = await now(); ok(first ? 'from the saddle, at sunset, in the mist, without sound' : 'from behind, by day', before.first === first && before.mist === first, first ? '' : before);
      ok('starts', await start()); await wait(3); await c.run(() => { velo.headset.set({ hour: 'Nacht', mist: !velo.game.switches.mist, sound: velo.game.switches.muted, season: 'autumn', snow: true, traffic: 0, people: 1 }); for (const l of [0, 3, 1, 2, 0]) { velo.headset.choose(l); XR.step(20); } T.stick(0, -1); XR.step(60); T.stick(0, 0); });
      const during = await now(); ok('much is different meanwhile', during.near !== before.near && during.hour === 'Nacht' && during.part.cars === 0 && during.first && during.shoes[0] && during.camera[1] === 450);
      await c.run(() => { XR.session.end(); }); await c.sleep(400); const chosen = await now(), season = (s, snow) => c.run(async (s, snow) => { (await import('/src/season.ts')).setSeason(s, snow); }, s, snow);
      // The haze belongs to the season, and that one stays: the fog of before comes back with it, and what the end has left is what the page itself would show.
      if (!first) await season('summer', false); const after = await now(); if (!first) { await season('autumn', true); const { fog, color } = await now(); ok('the fog is that of the season', fog === chosen.fog && color === chosen.color, [chosen.fog, fog]); } ok('as it was before', JSON.stringify(after) === JSON.stringify(before), Object.fromEntries(Object.keys(before).filter(k => JSON.stringify(after[k]) !== JSON.stringify(before[k])).map(k => [k, [before[k], after[k]]])));
      ok('season and snow stay as chosen', await c.run(async () => { const { season, snow } = (await import('/src/season.ts')).current(); return season === 'autumn' && snow; })); await c.sleep(1500); await c.shot(`ride-end-${first ? 'saddle' : 'behind'}`);
      ok('walls are drawn depth first again', await c.run(() => { let n = 0, off = 0; velo.game.buildings.traverse(o => { if (o.renderOrder === -1 && o.material?.colorWrite === false) { n++; if (!o.visible) off++; } }); return n > 0 && !off; }));
    }
    ok('starts again with what was chosen', await start()); await wait(3); ok('and at the level reached last', await c.run(() => velo.game.switches.hour === 'Nacht' && velo.life.part.cars === 0 && velo.headset.numbers.level === 1));
    const lost = await c.run(() => { velo.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); }); await c.sleep(800); ok('a lost picture ends the session', await c.run(() => !XR.session && !velo.headset.on && !!document.querySelector('#lost')), lost); c.seen.errors.length = 0;
  },
};
await run[part](); ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | ')); ok('nothing of the trial is loaded', !c.seen.requests.some(r => /\/src\/headset/.test(r)));
console.log(bad ? bad + ' BAD' : `${part} OK`); process.exit(bad ? 1 : 0);
