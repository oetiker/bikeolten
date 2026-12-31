// Who is offered the glasses: a Quest, a computer, a phone, a browser without headset. Prints what the page shows.
import { readFileSync } from 'node:fs'; import { BASE, chrome } from './chrome.mjs';
const c = await chrome(), QUEST = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/41.0 Chrome/140.0 VR Safari/537.36', PHONE = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
const stand = readFileSync(new URL('./stand-in.js', import.meta.url), 'utf8');
const pre = `{ const q = new URLSearchParams(location.search), u = { quest: ${JSON.stringify(QUEST)}, phone: ${JSON.stringify(PHONE)} }[q.get('as')]; if (u) Object.defineProperty(navigator, 'userAgent', { get: () => u }); }`, post = `;if (new URLSearchParams(location.search).has('none')) XR.supported = false;`;
let first = true;
for (const [name, q] of Object.entries({ quest: 'as=quest', flat: 'as=quest&flat', computer: 'x=-60&z=50', nothing: 'none', phone: 'as=phone', blocked: 'as=quest&none' })) {
  const url = `${BASE}?` + q; c.seen.requests.length = 0; if (first) await c.go(url, pre + stand + post); else await c.go(url); first = false; await c.sleep(300);
  await c.until(() => document.body.classList.contains('ready') && !document.body.classList.contains('table'), 40); await c.sleep(500);
  const look = () => c.run(() => { const b = document.querySelector('#headset'), g = document.querySelector('#glasses'); return { box: !!b && !b.hidden, button: b && !b.querySelector('button').disabled ? b.querySelector('button').textContent : '', words: b?.querySelector('pre')?.hidden === false ? b.querySelector('pre').textContent.slice(0, 40) : '', link: g?.href ?? '' }; });
  console.log(name.padEnd(9), JSON.stringify(await look()), 'headset part loaded:', c.seen.requests.some(r => /headset/.test(r))); if (name === 'quest' || name === 'computer') await c.shot('detect-' + name);
  if (name === 'quest') { await c.run(async () => { document.querySelector('#headset button').click(); await new Promise(r => setTimeout(r, 400)); XR.step(30); }); console.log('  one tap: in the glasses', await c.run(() => velo.headset.on)); await c.run(() => XR.session.end()); await c.sleep(400); console.log('  after it', JSON.stringify(await look())); await c.go(url); await c.until(() => document.body.classList.contains('ready') && !document.body.classList.contains('table'), 40); await c.run(() => document.querySelector('#go').click()); await c.sleep(1500); console.log('  Losfahren without glasses', JSON.stringify(await look())); }
}
console.log('errors', c.seen.errors.slice(0, 3)); process.exit(0);
