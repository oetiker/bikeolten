// The timeline of the flight (src/rocket-path.ts). Run: node --test tools/rocket/test/*.test.mjs
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { DEAF, LOW, Path, TOP, ballHeight } from '../../../src/rocket-path.ts';

const BALL = ballHeight(62, 16 / 9);
/** All moments of a flight with their time; `skip` presses at that second. */
function fly(dt, skip = Infinity, ball = BALL) {
  const path = new Path(ball), all = []; let t = 0, skipped;
  for (let i = 0; i < 2000; i++) {
    if (skipped === undefined && t >= skip - 1e-9) skipped = path.skip();
    const m = path.step(dt); t += dt; all.push({ ...m, t }); if (m.over) return { all, t, skipped };
  }
  assert.fail('never over');
}
/** `above` changes only in the closed cloud. */
const hidden = all => { let n = 0; for (let i = 1; i < all.length; i++) if (all[i].above !== all[i - 1].above) { n++; assert.equal(all[i].cloud, 1, `after the change at ${all[i].t}`); assert.equal(all[i - 1].cloud, 1, `before the change at ${all[i].t}`); } return n; };
const landed = m => { assert.equal(m.above, false); assert.equal(m.high, 0); assert.equal(m.down, 0); assert.equal(m.lift, 0); assert.equal(m.wind, 0); assert.equal(m.over, true); };

test('ball takes 0.35 of the shorter side', () => {
  assert.ok(Math.abs(ballHeight(62, 16 / 9) / 24_586e3 - 1) < 0.01, `${ballHeight(62, 16 / 9)}`);
  assert.ok(Math.abs(ballHeight(62, 9 / 19.5) / 59_576e3 - 1) < 0.01, `${ballHeight(62, 9 / 19.5)}`);
});

for (const dt of [1 / 60, 0.05]) for (const ball of [BALL, ballHeight(62, 9 / 19.5)]) test(`a whole flight, steps of ${dt.toFixed(4)} s, ball at ${Math.round(ball / 1e6)} thousand km`, () => {
  const { all, t } = fly(dt, Infinity, ball);
  assert.ok(t > 11 && t < 12, `takes ${t}`);
  assert.equal(hidden(all), 2);
  assert.ok(all.filter(m => m.high === ball).length * dt >= 1, 'stands still');
  assert.equal(Math.max(...all.map(m => m.high)), ball);
  assert.ok(all.some(m => m.above && Math.abs(m.high / LOW - 1) < 0.1));
  assert.ok(all.some(m => !m.above && m.high >= 0.9 * TOP));
  if (dt < 0.02) for (let i = 1; i < all.length; i++) if (all[i].above === all[i - 1].above) assert.ok(Math.abs((all[i].high + 20) / (all[i - 1].high + 20) - 1) <= 0.1, `jump at ${all[i].t}: ${all[i - 1].high} -> ${all[i].high}`);
  for (const m of all) { assert.ok(m.cloud >= 0 && m.cloud <= 1); assert.ok(m.down >= 0 && m.down <= 1); assert.ok(m.wind >= 0 && m.wind <= 12); assert.ok(m.high >= 0); assert.ok(m.lift >= 0); }
  assert.ok(all.some(m => m.down === 1) && all.some(m => m.lift === Infinity));
  landed(all.at(-1));
});

for (const dt of [1 / 60, 0.05]) test(`skip at every tenth of a second, steps of ${dt.toFixed(4)} s`, () => {
  for (let k = 1; k <= 116; k++) {
    const at = k / 10, { all, t, skipped } = fly(dt, at), plain = fly(dt);
    if (skipped === undefined) continue;
    if (at < DEAF) assert.equal(skipped, false, `at ${at}`);
    // Refused later only on the way down below the clouds: the flight then ends soon by itself.
    if (at >= DEAF && !skipped) { const now = plain.all.findLast(m => m.t <= at + 1e-9); assert.ok(!now.above && plain.t - at <= 1.8, `refused at ${at}`); }
    if (skipped) assert.ok(t - at <= 1.8 + dt, `skipped at ${at}, over ${t - at} s later`); else assert.equal(t, plain.t);
    hidden(all); landed(all.at(-1));
    // Whoever skips sees the view turn back as smoothly as ever.
    for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i].down - all[i - 1].down) <= 3 * dt, `view jumps at ${all[i].t}, skipped at ${at}`);
  }
});

test('a second skip does not start over', () => {
  const path = new Path(BALL); for (let i = 0; i < 300; i++) path.step(1 / 60);
  assert.equal(path.skip(), true); path.step(0.1); assert.equal(path.skip(), false);
});

test('one long uneven step of half a second, anywhere: town and Earth still change unseen', () => {
  for (let k = 0; k < 115; k++) {
    const path = new Path(BALL); let t = 0, was = false, changes = 0, m;
    const step = dt => { m = path.step(dt); t += dt; if (m.above !== was) { assert.equal(m.cloud, 1, `long step at ${k / 10}, change at ${t}`); changes++; } was = m.above; };
    for (let i = 0; i < k * 6 && !m?.over; i++) step(1 / 60);
    if (!m?.over) step(0.5); while (!m.over) { step(1 / 60); assert.ok(t < 13, 'never over'); }
    assert.equal(changes, 2); landed(m);
  }
});
