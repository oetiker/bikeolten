// The timeline of the flight (src/rocket-path.ts). Run: node --test tools/rocket/test/*.test.mjs
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { DEAF, LOW, NEAR, Path, SLICES, TOP, ballHeight } from '../../../src/rocket-path.ts';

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
  assert.ok(t > 11 && t < 13, `takes ${t}`);
  assert.equal(hidden(all), 2);
  assert.ok(all.filter(m => m.high === ball).length * dt >= 1, 'stands still');
  assert.equal(Math.max(...all.map(m => m.high)), ball);
  assert.ok(all.some(m => m.above && Math.abs(m.high / LOW - 1) < 0.15));
  assert.ok(all.some(m => !m.above && m.high >= 0.9 * TOP));
  if (dt < 0.02) for (let i = 1; i < all.length; i++) assert.ok(Math.abs((all[i].high + 20) / (all[i - 1].high + 20) - 1) <= 0.1, `jump at ${all[i].t}: ${all[i - 1].high} -> ${all[i].high}`);
  for (const m of all) { assert.ok(m.cloud >= 0 && m.cloud <= 1); assert.ok(m.down >= 0 && m.down <= 1); assert.ok(m.wind >= 0 && m.wind <= 12); assert.ok(m.high >= 0); assert.ok(m.lift >= 0); }
  assert.ok(all.some(m => m.down === 1) && all.some(m => m.lift === Infinity));
  landed(all.at(-1));
});

for (const dt of [1 / 60, 0.05]) test(`skip at every tenth of a second, steps of ${dt.toFixed(4)} s`, () => {
  for (let k = 1; k <= 129; k++) {
    const at = k / 10, { all, t, skipped } = fly(dt, at), plain = fly(dt);
    if (skipped === undefined) continue;
    if (at < DEAF) assert.equal(skipped, false, `at ${at}`);
    // Refused later only when the flight ends as soon by itself.
    if (at >= DEAF && !skipped) { assert.ok(plain.t - at <= 1.8, `refused at ${at}`); }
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
  for (let k = 0; k < 128; k++) {
    const path = new Path(BALL); let t = 0, was = false, changes = 0, m;
    const step = dt => { m = path.step(dt); t += dt; if (m.above !== was) { assert.equal(m.cloud, 1, `long step at ${k / 10}, change at ${t}`); changes++; } was = m.above; };
    for (let i = 0; i < k * 6 && !m?.over; i++) step(1 / 60);
    if (!m?.over) step(0.5); while (!m.over) { step(1 / 60); assert.ok(t < 13, 'never over'); }
    assert.equal(changes, 2); landed(m);
  }
});

/** How much larger or smaller everything seen gets from one moment to the next: the ground, and every slice of cloud (src/rocket-cloud.ts) that is seen before
 * and after, by how clearly it is. Straight down each is as large as its distance makes it. */
function scales(a, b) {
  const clear = (m, z) => { const s = Math.min(1, Math.max(0, ((m.high - z) / m.high - NEAR[0]) / (NEAR[1] - NEAR[0]))); return s * s * (3 - 2 * s); };
  return [[(a.high + 1.7) / (b.high + 1.7), 1 - Math.min(a.cloud, b.cloud)], ...SLICES.map(z => z * 1000).filter(z => a.high > z && b.high > z).map(z => [(a.high - z) / (b.high - z), Math.min(clear(a, z), clear(b, z))])].filter(([, w]) => w > 0);
}
const DT = 1 / 30, mean = l => { const w = l.reduce((s, x) => s + x[1], 0); return l.reduce((s, x) => s + Math.log(x[0]) * x[1], 0) / w / DT; };

for (const ball of [BALL, ballHeight(62, 9 / 19.5)]) test(`one uninterrupted movement, ball at ${Math.round(ball / 1e6)} thousand km`, () => {
  const { all } = fly(DT, Infinity, ball), top = all.findIndex(m => m.high === ball), back = all.findLastIndex(m => m.high === ball); let least = 9, most = 0, fastest = 0;
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1], all[i]], l = scales(a, b); if (i > top && i <= back || b.over) continue; assert.ok(l.length > 0, `nothing seen at ${b.t}`);
    // Up everything shrinks, down everything grows, whatever it is.
    for (const [s] of l) assert.ok(i <= top ? s < 1 : s > 1, `scale ${s} at ${b.t}`);
    const inside = m => m.high > 300 && m.high < 2e6; if (!inside(a) || !inside(b) || !inside(all[i - 2])) continue;
    // Through the clouds the zoom of the height goes on evenly: no stop, no jump; and what is seen as well.
    const v = Math.abs(Math.log(b.high / a.high)) / DT, w = Math.abs(Math.log(a.high / all[i - 2].high)) / DT, seen = Math.abs(mean(l)), was = Math.abs(mean(scales(all[i - 2], a)));
    least = Math.min(least, v); most = Math.max(most, v); fastest = Math.max(fastest, seen);
    assert.ok(Math.max(v / w, w / v) < 1.15, `speed ${w} -> ${v} at ${b.t}`); assert.ok(Math.max(seen / was, was / seen) < 1.5, `seen ${was} -> ${seen} at ${b.t}`);
  }
  assert.ok(least > 1.4 && most < 6, `${least} to ${most}`); assert.ok(fastest < 10, `${fastest}`);
});

test('a skip turns round once, and then everything grows until one stands on the mat', () => {
  for (let at = DEAF; at < 10.7; at += 0.1) {
    const { all, skipped } = fly(1 / 60, at); assert.equal(skipped, true, `at ${at}`); const from = all.findIndex(m => m.t > at + 1e-9); let turned = false, was;
    for (let i = from; i < all.length; i++) {
      const v = Math.log((all[i].high + 10) / (all[i - 1].high + 10)) * 60; if (v < -1e-6) turned = true; else if (v > 1e-6) assert.ok(!turned, `rises again at ${all[i].t}, skipped at ${at}`);
      if (was !== undefined) assert.ok(Math.abs(v - was) < 2.2, `jump ${was} -> ${v} at ${all[i].t}, skipped at ${at}`); was = v;
      assert.ok(all[i].t < at + 0.55 || turned, `still rises at ${all[i].t}, skipped at ${at}`);
    }
  }
});
