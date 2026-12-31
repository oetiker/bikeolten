// The button into the glasses on the page (src/vr/door.ts): there from the first moment, says itself whether it works, and stays for whoever has pressed 'Losfahren' too early. Last line: ALL OK.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
let bad = 0; const ok = (what, good, more) => { if (!good) bad++; console.log(good ? 'ok ' : 'BAD', what, good ? '' : JSON.stringify(more)); };
// Without the impatient one of the stand-in: here every press is meant.
const c = await chrome(), stand = readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8').replace(/^window\.EARLY.*$/m, '');
const look = () => c.run(() => { const x = document.getElementById('headset'), b = x?.querySelector('button'); return { shown: !!x && !x.hidden, works: !!b && !b.disabled, words: b?.textContent, red: !!b && getComputedStyle(b).backgroundColor === 'rgb(196, 37, 45)', session: !!window.XR?.session }; });
const press = async s => { const r = await c.run(s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, s); for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, ...r, button: 'left', clickCount: 1 }); };
const works = () => c.until(() => { const b = document.querySelector('#headset button'); return !!window.velo && !!b && !b.disabled; }, 60);
for (const early of [true, false]) {
  if (early) await c.go(BASE + '?vr', stand); else { await c.send('Page.navigate', { url: 'about:blank' }); await c.sleep(300); await c.go(BASE + '?vr'); }
  await c.until(() => { const g = document.getElementById('go'); return !!g && !g.disabled && !document.body.classList.contains('ready'); }, 40); let s = await look();
  ok('while the game loads: there, grey, and says why', s.shown && !s.works && !s.red && /vorbereitet/.test(s.words), s);
  await press('#headset button'); await c.sleep(200); s = await look(); ok('a press on it does nothing yet', !s.session && !s.works, s);
  if (early) await press('#go'); await works(); await c.sleep(1500); s = await look();
  ok(early ? "'Losfahren' too early: the ride has begun, and the way to the glasses is there" : 'ready: red, and it works', s.shown && s.works && s.red && s.words === '3D-Brille starten' && early === await c.run(() => !document.body.classList.contains('intro')), s);
  if (!early) { await press('#go'); await c.sleep(1200); s = await look(); ok("'Losfahren' beside a button that works is a choice: the box goes", !s.shown, s); continue; }
  await press('#headset button'); await c.until(() => velo.headset.on, 20); s = await look(); ok('it starts, also from the ride, and is out of the way', s.session && !s.shown, s);
  await c.run(() => { XR.step(5); XR.session.end(); }); await c.sleep(400); s = await look(); ok('after it: once more', s.shown && s.works && s.red && s.words === 'Nochmals starten', s);
}
ok('page errors', !c.seen.errors.length, c.seen.errors.slice(0, 4)); console.log(bad ? bad + ' BAD' : 'ALL OK'); process.exit(bad ? 1 : 0);
