// The small board of the new mode (?vr): what stands on it, notes, lessons, controllers, stuck, how often it is drawn anew. Pictures board-*.jpg. Last line: ALL OK.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
const c = await chrome(); let bad = 0; const ok = (n, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, typeof more === 'string' ? more : JSON.stringify(more, (_, x) => typeof x === 'number' ? +x.toFixed(4) : x)); };
const stand = readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8');
const open = async (query, script) => {
  await c.go(`${BASE}?vr&level=2&season=summer${query}`, script); await c.sleep(500); await c.until(() => document.body.classList.contains('ready') && !!document.querySelector('#headset button:not(:disabled)') && velo.arrived !== false, 80); await c.sleep(600); // a few pictures of the game first: until then the far trees keep the glasses dark
  await c.run(() => {
    const T = window.T = { dialogs: 0 }; new MutationObserver(() => { T.dialogs += document.querySelectorAll('dialog[open]').length; }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    T.text = () => velo.headset.board?.text ?? '';
    T.has = words => T.text().replaceAll('\n', ' ').includes(words);
    /** Seconds of the game; only the last picture is drawn. */
    T.pass = seconds => { const h = velo.headset, draw = h.draw, n = Math.round(seconds * 72); h.draw = () => {}; try { if (n > 1) XR.step(n - 1); } finally { h.draw = draw; } XR.step(1); };
    T.hold = (side, i, down) => { XR[side].buttons[i] = { pressed: down, value: down ? 1 : 0 }; };
    T.press = (side, i) => { T.hold(side, i, true); XR.step(3); T.hold(side, i, false); XR.step(1); };
    T.stick = (x, y) => { XR.left.axes[2] = x; XR.left.axes[3] = y; };
    /** Where the board is, seen from the eye: metres to the right, up and ahead as the view heads, and how level it is. */
    T.place = () => { const m = velo.headset.board.mesh, p = m.position, e = velo.camera.matrixWorld.elements, h = velo.headset.numbers.view.heading, x = p.x - e[12], z = p.z - e[14]; m.updateMatrixWorld(); const w = m.matrixWorld.elements; return { right: -x * Math.cos(h) + z * Math.sin(h), up: p.y - e[13], ahead: x * Math.sin(h) + z * Math.cos(h), roll: Math.abs(w[1]), seen: m.visible }; };
  });
  // Every note of the page as it is written there, so that no title has to be typed here again.
  await c.run(() => { T.heard = []; const own = velo.ui.toast; velo.ui.toast = function (title, ...rest) { T.heard.push(title); return own.call(this, title, ...rest); }; });
  await c.run(async () => { document.querySelector('#headset button').click(); await new Promise(r => setTimeout(r, 500)); });
  await c.until(() => velo.headset.on, 10); await c.run(() => { velo.life.update = () => false; T.pass(1.5); });
};
await open('', stand);
// Where the ride starts: the way there is wide and flat, and some checks go back to it.
await c.run(() => { const { position: p, heading } = velo.bike; T.home = () => { velo.bike.place(p0.x, p0.y, p0.z, h0); T.pass(2); }; const p0 = p.clone(), h0 = heading; });

// What stands there, and where.
const first = await c.run(() => { const [found, all] = velo.ui.firs, s = velo.headset.game.street(); return { text: T.text(), street: s, firs: `Goldene Tannen: ${found} / ${all}`, ...T.place() }; });
ok('street, speed and firs', first.street && first.text.includes(first.street) && /\b0 km\/h\b/.test(first.text) && first.text.includes(first.firs), first);
ok('above the handlebar, ahead and below the eye', first.seen && Math.abs(first.right) < 0.02 && first.ahead > 0.9 && first.ahead < 1.3 && first.up < -0.3 && first.up > -0.6 && first.roll < 1e-6, first);
const hello = await c.run(() => ({ heard: [...new Set(T.heard)], shown: T.heard.filter(t => T.has(t)) }));
ok('the note of the start of a ride speaks of keys, and stays away', hello.heard.length > 0 && !hello.shown.length, hello);
ok('no numbers about pictures', !/\/s|Aufrufe|Dreiecke|Stufe/.test(first.text), first.text);
// The lessons, one after the other.
const lessons = await c.run(() => {
  const out = [T.has('Linker Stick: nach vorn fahren, zur Seite lenken, zurück bremsen')]; T.stick(0, -0.6); T.pass(0.6); T.stick(0, 1); T.pass(1.5); T.stick(0, 0);
  out.push(!T.has('Linker Stick') && T.has('Rechter Stick: Blick drehen')); XR.right.axes[2] = 1; XR.step(3); XR.right.axes[2] = 0; T.pass(0.5); out.push(!T.has('Rechter Stick') && T.has('B: Karte und Einstellungen'));
  T.press('right', 5); T.press('right', 5); T.pass(0.5); out.push(!T.has('Einstellungen')); // opened and closed
  T.press('left', 5); velo.bike.speed = 0; return out;
});
ok('left stick, right stick, B, each until it was used', lessons.every(Boolean), lessons);

const calm = await c.run(() => { const b = velo.bike, a = T.place(); b.frame.rotation.z += 0.4; XR.step(1); const lean = T.place(); XR.right.axes[2] = 1; XR.step(3); XR.right.axes[2] = 0; XR.step(20); const turned = T.place(); T.press('left', 5); XR.step(3); return { a, lean, turned }; });
ok('not moved by the lean of the bike, nor by the right stick', Math.abs(calm.lean.up - calm.a.up) < 1e-3 && calm.lean.roll < 1e-6 && Math.abs(calm.turned.right - calm.a.right) < 0.02 && Math.abs(calm.turned.ahead - calm.a.ahead) < 0.02, calm);

// Carried by the calm view, not by the bike: on a hop the two differ in height, in a turn in heading.
const carried = await c.run(() => {
  const b = velo.bike, free = b.free, mesh = velo.headset.board.mesh, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), out = { hop: { off: 0, apart: 0 }, turn: { off: 0, apart: 0 } }; b.free = () => true;
  b.speed = 0; XR.step(30); T.hold('right', 0, true); for (let i = 0; i < 90; i++) { XR.step(1); const y = velo.headset.numbers.view.y; out.hop.off = Math.max(out.hop.off, Math.abs(mesh.position.y - (y - 0.55))); out.hop.apart = Math.max(out.hop.apart, Math.abs(b.position.y + 1.6 - y)); } T.hold('right', 0, false);
  T.stick(1, -0.7); for (let i = 0; i < 144; i++) { b.speed = 6; XR.step(1); const h = velo.headset.numbers.view.heading, x = mesh.position.x - (b.position.x - Math.sin(b.heading) * 0.4), z = mesh.position.z - (b.position.z - Math.cos(b.heading) * 0.4);
    out.turn.off = Math.max(out.turn.off, Math.abs(wrap(Math.atan2(x, z) - h)), Math.abs(wrap(mesh.rotation.y - h - Math.PI))); out.turn.apart = Math.max(out.turn.apart, Math.abs(wrap(b.heading - h))); }
  T.stick(0, 0); b.speed = 0; b.free = free; T.pass(1); return out;
});
ok('on a hop it keeps its height in the view, not above the bike', carried.hop.off < 1e-3 && carried.hop.apart > 0.1, carried.hop);
ok('in a turn it goes with the view, which lags behind the bike', carried.turn.off < 1e-3 && carried.turn.apart > 0.05, carried.turn);

// Notes of the page.
await c.eyes('board-day', 'T.pass(0.5)');
const note = await c.run(() => {
  velo.ui.toast('Probe', 'Text', 2); const out = []; T.pass(0.3); out.push(T.has('Probe') && T.has('Text')); T.pass(1.4); out.push(T.has('Probe')); T.pass(0.7); out.push(!T.has('Probe') && !T.has('Text'));
  velo.ui.toast('Weg', 'damit', 30); T.pass(0.3); out.push(T.has('damit')); velo.ui.hush(); T.pass(0.3); out.push(!T.has('damit'));
  velo.ui.toast('Probe', 'Bleibt', 2); T.pass(0.3); out.push(T.has('Bleibt'));
  XR.hide('visible-blurred'); T.pass(3); XR.hide('visible'); T.pass(0.3); out.push(T.has('Bleibt')); T.pass(2); out.push(!T.has('Bleibt')); return out;
});
ok('a note of the page appears and goes after its time, a pause not counted', note.every(Boolean), note);

// What is too wide shrinks or breaks, what is too much is made smaller: nothing is lost, nothing runs over the edge.
const wide = await c.run(() => {
  window.street = velo.headset.game.street; const street = 'Verbindungsweg zwischen Bahnhofplatz und der Holzbrücke'; velo.headset.game.street = () => street;
  velo.ui.toast('Stadtrunde komplett', 'Neu gibt es die grosse Runde: 12 goldene Tannen in Trimbach, auf den Hügeln und der Aare entlang. Viel Vergnügen beim Suchen und eine gute Fahrt durch die ganze Stadt Olten.', 8);
  T.pass(0.5); const { image } = velo.headset.board.mesh.material.map, g = image.getContext('2d'), bright = (x, y, w, h) => { const d = g.getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 3] > 200) n++; return n; };
  const out = { all: T.has(street) && T.has('durch die ganze Stadt Olten.') && T.has('Goldene Tannen'), edges: bright(0, 0, 8, image.height) + bright(image.width - 8, 0, 8, image.height) + bright(0, 0, image.width, 3) + bright(0, image.height - 3, image.width, 3) };
  return out;
});
ok('long texts stay on the board', wide.all && wide.edges === 0, wide); await c.eyes('board-full', 'T.pass(0.3)');
await c.run(() => { velo.headset.game.street = window.street; velo.ui.hush(); });

// A way without a name leaves no gap.
const bare = await c.run(() => { const own = velo.headset.game.street; velo.headset.game.street = () => ''; T.pass(0.3); const text = T.text(); velo.headset.game.street = own; T.pass(0.3); return text; });
ok('a way without a name leaves no empty row', !bare.startsWith('\n') && !bare.includes('\n\n') && bare.includes('km/h'), bare);

// Without controllers.
const none = await c.run(() => [[], ['hands']].map(names => { XR.sources('left', 'right'); T.stick(0, -1); T.pass(2); const a = velo.bike.speed; XR.sources(...names); T.pass(1); const out = { says: T.text().startsWith('Bitte die Controller nehmen'), a, b: velo.bike.speed }; XR.sources('left', 'right'); T.stick(0, 0); T.pass(0.5); out.gone = !T.has('Controller'); return out; }));
ok('no controllers, and only hands: said on the board, and the bike rolls out', none.every(n => n.says && n.gone && n.a > 2 && n.b < n.a), none);

// Drawn only when a line has changed, at most 4 times a second: nothing new for a while, then a ride on a way with another name in every picture.
const drawn = await c.run(() => {
  const map = velo.headset.board.mesh.material.map, game = velo.headset.game, b = velo.bike, own = game.street; T.stick(0, 0); T.home(); let v = map.version; T.pass(3); const still = map.version - v;
  let n = 0; game.street = () => `Weg ${++n}`; const free = b.free; b.free = () => true; v = map.version; T.stick(0, -0.7); let way = 0; const h = velo.headset, draw = h.draw; h.draw = () => {};
  for (let i = 0; i < 720; i++) { b.speed = 6; const { x, z } = b.position; XR.step(1); way += Math.hypot(b.position.x - x, b.position.z - z); } h.draw = draw; const riding = map.version - v; b.free = free; T.stick(0, 0); game.street = own; T.pass(0.3); return { still, riding, way };
});
ok('nothing new, nothing drawn; with something new in every picture 4 times a second, not more', drawn.still === 0 && drawn.riding >= 30 && drawn.riding <= 41 && drawn.way > 40, drawn);

// Stuck: against the wall of a house, away from every way.
const stuck = await c.run(() => {
  const { world: w, bike: b } = velo, { x: x0, z: z0 } = b.position; velo.headset.game.road(); let tried = 0;
  for (let r = 10; r < 150 && tried < 25; r += 2) for (let a = 0; a < 6.28 && tried < 25; a += 0.15) {
    const x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, y = w.terrain(x, z), road = w.nearestRoad(x, z); if (Math.hypot(road.x - x, road.z - z) < 8 || w.inWater(x, z) || w.blocked(x, z, y)) continue;
    const heading = [0, 1.57, 3.14, 4.71].find(h => w.blocked(x + Math.sin(h) * 1.5, z + Math.cos(h) * 1.5, y)); if (heading === undefined) continue; tried++;
    b.place(x, w.surface(x, z, y), z, heading); T.pass(0.2); T.heard = []; T.stick(0, -1); for (let i = 0; i < 12 && !b.isStuck; i++) T.pass(0.5); T.stick(0, 0); if (!b.isStuck) continue;
    T.pass(0.3); const offered = T.has('A Zurück auf die Strasse'), heard = [...new Set(T.heard)], shown = heard.filter(t => T.has(t)); T.pass(3); return { tried, offered, heard, shown, stays: T.has('A Zurück auf die Strasse') && !b.isStuck, off: Math.hypot(b.position.x - road.x, b.position.z - road.z) };
  }
  return { tried, none: true };
});
ok('stuck: the board offers the way back, and it stays', stuck.offered && stuck.stays && stuck.off > 3, stuck); ok('nor does the note of being stuck appear', stuck.heard?.length > 0 && !stuck.shown.length, stuck.heard); await c.eyes('board-stuck', 'XR.step(1)');
const back = await c.run(() => { const { world: w, bike: b } = velo; T.hold('right', 4, true); XR.step(1); const dark = velo.headset.numbers.view.dark; XR.step(2); T.hold('right', 4, false); T.pass(1.5); const r = w.nearestRoad(b.position.x, b.position.z, b.position.y); return { dark, off: Math.hypot(r.x - b.position.x, r.z - b.position.z), gone: !T.has('Zurück auf die Strasse'), light: velo.headset.numbers.view.dark }; });
ok('A brings it to a way, in the dark', back.dark === 1 && back.off < 0.5 && back.gone && back.light === 0, back);
// Stuck on the way itself: the jump is small, and still in the dark. And whoever gets away by themselves is offered nothing any more.
const small = await c.run(() => {
  const b = velo.bike, stick = () => { const free = b.free; b.free = () => false; T.stick(0, -1); for (let i = 0; i < 12 && !b.isStuck; i++) T.pass(0.5); T.stick(0, 0); b.free = free; T.pass(0.3); return T.has('A Zurück auf die Strasse'); };
  const out = { offered: stick() }, { x, z } = b.position; T.hold('right', 4, true); XR.step(1); out.way = Math.hypot(b.position.x - x, b.position.z - z); out.dark = velo.headset.numbers.view.dark; T.hold('right', 4, false); T.pass(1);
  out.again = stick(); T.pass(2); out.free = !b.isStuck; const s = Math.sin(b.heading), k = Math.cos(b.heading), y = b.position.y; b.position.set(b.position.x + s * 2, y, b.position.z + k * 2); T.pass(0.5); out.near = T.has('Zurück'); b.position.set(b.position.x + s * 2, y, b.position.z + k * 2); T.pass(0.5); out.far = !T.has('Zurück'); return out;
});
ok('a small jump is dark as well', small.offered && small.way < 3 && small.dark === 1, small); ok('the offer goes 3 m away, not before', small.again && small.free && small.near && small.far, small);

// Night, and the edge of the view at speed.
await c.run(() => { velo.headset.set({ hour: 'Nacht' }); velo.ui.toast('Licht an!', 'Die Stadt schläft.', 8); T.pass(2); }); await c.eyes('board-night', 'XR.step(1)');

// The end takes the board away and stops listening; nothing old comes back.
const end = await c.run(async () => { velo.ui.toast('Rest', 'von vorhin', 30); T.pass(0.3); XR.session.end(); await new Promise(r => setTimeout(r, 400)); const out = { hidden: !velo.headset.board.mesh.visible, deaf: velo.ui.onToast === null, dialogs: T.dialogs + document.querySelectorAll('dialog[open]').length };
  document.querySelector('#headset button').click(); await new Promise(r => setTimeout(r, 500)); T.pass(0.5); out.fresh = !T.has('Rest') && velo.headset.board.mesh.visible && T.has('km/h'); return out; });
ok('after the end: hidden and deaf, then fresh', end.hidden && end.deaf && end.fresh, end); ok('never a dialog', end.dialogs === 0, end.dialogs);
ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | '));

await open('&info');
const info = await c.run(() => { T.pass(2.5); return T.text(); }); ok('with ?info the numbers stand there too', /\d+\/s, Stufe \d, \d+ Aufrufe, [\d,]+ Mio\./.test(info.replaceAll('\n', ' ')), info); await c.eyes('board-info');
ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4).join(' | '));
console.log(bad ? bad + ' BAD' : 'ALL OK'); process.exit(bad ? 1 : 0);
