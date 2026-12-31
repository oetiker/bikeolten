// For film.mjs, look.mjs and flight.mjs (its clock): the game beside the mats, the clock of the page in our hands, and the three bounces that start the rocket.
import { spawnSync } from 'node:child_process';

/** STEP(n, ms) draws n pictures that lie so far apart. */
export const CLOCK = `{ let q = [], t = 1000, id = 0; window.requestAnimationFrame = f => (q.push(f), ++id); window.cancelAnimationFrame = () => {}; window.STEP = (n, ms) => { for (let i = 0; i < n; i++) { const l = q; q = []; t += ms; l.forEach(f => f(t)); } }; }`;
export const key = (c, type) => c.send('Input.dispatchKeyEvent', { type, code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });

/** On the mat, by day unless told otherwise. foot: got off the bike; eyes: as the player sees it; before: called in the opening flight. A page keeps its clock, so this is for the first page of a browser only. */
export async function open(c, base, { size = [1280, 800], ratio = 1, q = 'full', hour = 'Tag', season = 'summer', snow = false, mist = false, foot = false, eyes = false, before = null }) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: ratio, mobile: false });
  await c.go(`${base}?x=901&z=552&season=${season}${snow ? '&snow' : ''}&q=${q}`, CLOCK);
  await c.sleep(300); await c.until(() => document.body.classList.contains('ready') && !!window.velo?.renderer, 80); for (let i = 0; i < 12; i++) { await c.run(() => STEP(2, 16)); await c.sleep(100); }
  await before?.();
  await c.run((hour, mist, foot, eyes, snow, season) => {
    velo.begin(); velo.land(); velo.setSeason(season, snow); velo.game.switches.hour = hour; velo.game.switches.mist = mist; STEP(1, 16);
    const { me } = velo, y = velo.world.surface(900.35, 552.9, me.position.y), at = () => { me.place(900.35, y, 552.9, 1); me.speed = 0; }; at();
    if (foot) { me.getOff(); STEP(60, 1000 / 30); at(); } if (eyes) velo.actions.view();
    window.flying = () => !!velo.rocket?.()?.on; const { spring } = me.riding ? velo.bike : velo.walker, own = spring.thrown; window.thrown = 0; spring.thrown = row => { thrown++; return own(row); }; STEP(6, 1000 / 30);
  }, hour, mist, foot, eyes, snow, season);
}

/** Bounces with a real key until it flies; says what is wrong when it does not. */
export async function fly(c) {
  await c.run(() => { thrown = 0; }); await key(c, 'keyDown'); await c.run(() => { for (let i = 0; i < 120 && !thrown; i++) STEP(1, 1000 / 30); STEP(3, 1000 / 30); }); // off the mat: a picture without any time on it counts as a landing
  for (let i = 0; i < 100 && !await c.run(() => !!velo.rocket?.()); i++) { await c.run(() => STEP(1, 0)); await c.sleep(50); }
  await c.run(() => { for (let i = 0; i < 400 && !flying(); i++) STEP(1, 1000 / 30); }); await key(c, 'keyUp'); const on = await c.run(() => flying());
  if (!on) console.log('it does not fly', await c.run(() => import('/src/rocket.ts').then(m => m.Rocket.make(velo.renderer)).then(() => 'though it can be made', e => String(e?.stack))), c.seen.errors.join('\n').slice(0, 1500));
  return on;
}

/** Pictures (jpeg) beside each other in one file. */
export function sheet(pictures, wide, file, width = 1920) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=${Math.round(width / wide)}:-2,tile=${wide}x${Math.ceil(pictures.length / wide)}:padding=4`, '-frames:v', '1', '-q:v', '3', file], { input: Buffer.concat(pictures), maxBuffer: 1 << 30, timeout: 120e3 });
  if (r.status) { console.log(String(r.stderr)); process.exit(1); }
}
