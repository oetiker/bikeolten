import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMS, Pace } from '../../../src/vr/pace.ts';

const run = (p, rate, n, picture = 'balanced') => { for (let i = 0; i < n; i++) p.second(rate, picture); return p.level; };
const settled = level => { const p = new Pace(level); run(p, 55, 3); return p; }; // past the start

test('the aims', () => assert.deepEqual(AIMS, { balanced: { low: 47, high: 62, most: 3 }, fluent: { low: 64, high: 71, most: 2 }, rich: { low: 38, high: 50, most: 3 } }));

test('two bad seconds in a row go one level down, one alone does not', () => {
  const p = settled(2);
  for (let i = 0; i < 20; i++) { p.second(46, 'balanced'); p.second(55, 'balanced'); }
  assert.equal(p.level, 2);
  assert.equal(run(p, 46, 1), 2);
  assert.equal(p.second(46, 'balanced'), 1);
});

test('ten good seconds in a row go one level up', () => {
  const p = settled(1);
  assert.equal(run(p, 62, 9), 1);
  assert.equal(run(p, 61, 1), 1);
  assert.equal(run(p, 62, 9), 1);
  assert.equal(run(p, 62, 1), 2);
});

test('three seconds after a change do not count', () => {
  const p = settled(3);
  assert.equal(run(p, 30, 2), 2);
  assert.equal(run(p, 30, 3), 2);
  assert.equal(run(p, 30, 1), 2);
  assert.equal(run(p, 30, 1), 1);
});

test('the levels end at 0 and at the most of the aim', () => {
  assert.equal(run(new Pace(0), 10, 60), 0);
  assert.equal(run(new Pace(3), 90, 60), 3);
  assert.equal(run(new Pace(2), 90, 60, 'fluent'), 2);
});

test('a level that failed soon after it was reached is barred for five minutes', () => {
  const p = new Pace(1); let ups = 0; const at = [];
  for (let t = 0; t < 600; t++) { const was = p.level; p.second(was <= 1 ? 65 : 40, 'balanced'); if (p.level > was) { ups++; at.push(t); } }
  assert.ok(ups >= 2 && ups <= 3, `${ups} changes up`);
  assert.ok(at[1] - at[0] > 300, `up again after ${at[1] - at[0]} s`);
});

test('a level that held for a minute is not barred', () => {
  const p = new Pace(2);
  run(p, 55, 60);
  assert.equal(run(p, 30, 2), 1);
  assert.equal(run(p, 65, 13), 2);
});

test('a short heavy place does not bar the levels passed on the way down', () => {
  const p = new Pace(3);
  run(p, 55, 100);
  assert.equal(run(p, 30, 7), 1);
  assert.equal(run(p, 65, 13), 2);
});

test('a plainer aim acts at the next second', () => {
  assert.equal(new Pace(3).second(70, 'fluent'), 2);
  const p = new Pace(2);
  run(p, 90, 13); assert.equal(p.level, 3); // the three seconds after that do not count
  assert.equal(p.second(70, 'fluent'), 2);
});

test('the first three seconds do not count', () => {
  const p = new Pace(2);
  assert.equal(run(p, 10, 3), 2);
  assert.equal(run(p, 10, 1), 2);
  assert.equal(run(p, 10, 1), 1);
  const q = new Pace(1);
  run(q, 90, 3);
  assert.equal(run(q, 90, 9), 1);
  assert.equal(run(q, 90, 1), 2);
});

test('the starting level is not on trial', () => {
  const p = new Pace(2);
  assert.equal(run(p, 10, 5), 1); // hitches of the start
  assert.equal(run(p, 65, 13), 2);
});

test('another picture clears the bars', () => {
  const p = settled(1);
  run(p, 65, 10); run(p, 40, 5); assert.equal(p.level, 1); // 2 failed and is barred
  assert.equal(run(p, 65, 30), 1);
  assert.equal(run(p, 65, 1, 'rich'), 1); // the counts begin anew
  assert.equal(run(p, 65, 8, 'rich'), 1);
  assert.equal(run(p, 65, 1, 'rich'), 2);
});

test('another picture begins the counts anew', () => {
  const p = settled(2);
  run(p, 30, 1, 'balanced');
  assert.equal(run(p, 30, 1, 'rich'), 2);
  assert.equal(run(p, 30, 1, 'rich'), 1);
});

/** Rides `seconds` at `rate` pictures a second, picture by picture; returns the level. */
const ride = (p, seconds, rate, riding = true) => { for (let n = Math.round(seconds * rate); n > 0; n--) if (p.frame(1 / rate, riding)) p.second(p.rate, 'balanced'); return p.level; };

test('pictures are counted to full seconds', () => {
  const p = new Pace(2); let seconds = 0;
  for (let i = 0; i < 50 * 7; i++) if (p.frame(1 / 50, true)) { seconds++; assert.ok(Math.abs(p.rate - 50) < 1.1, `${p.rate}`); }
  assert.ok(seconds === 6 || seconds === 7, `${seconds}`);
});

test('steady overload lowers the level after two seconds, and after five at the start', () => {
  const p = new Pace(3);
  assert.equal(ride(p, 4.5, 32), 3); assert.equal(ride(p, 0.6, 32), 2);
  ride(p, 20, 55); assert.equal(ride(p, 0.9, 32), 2); assert.equal(ride(p, 1.2, 32), 1);
  assert.equal(ride(new Pace(3), 5.6, 2), 2); // also when it is very slow
});

test('time that is not riding counts neither for nor against a level', () => {
  for (const rate of [20, 72]) {
    const p = new Pace(2); ride(p, 6, 55);
    assert.equal(ride(p, 20, rate, false), 2); assert.equal(ride(p, 2.5, rate), 2, 'nor do the three seconds after it');
    assert.equal(ride(p, 20, 55), 2);
  }
});

test('a jump on the map soon after a climb does not bar the level', () => {
  const p = new Pace(1); ride(p, 14, 65); assert.equal(p.level, 2); ride(p, 10, 55);
  ride(p, 6, 30, false); assert.equal(ride(p, 10, 55), 2);
});

test('a gap without pictures is no bad second', () => {
  const p = new Pace(2); ride(p, 6, 55);
  if (p.frame(120, true)) p.second(p.rate, 'balanced');
  assert.equal(ride(p, 2.5, 30), 2); // waking up
  assert.equal(ride(p, 20, 55), 2);
  assert.equal(ride(p, 2.2, 30), 1); // but what comes later counts as before
});

test('counts the seconds of riding, whole ones, without pauses', () => {
  const p = new Pace(1); for (let i = 0; i < 10; i++) p.frame(0.5, true);
  assert.equal(p.rode, 5); p.frame(0.5, true); p.frame(0.5, false); p.frame(2, true); p.frame(0.5, true); assert.equal(p.rode, 5); p.frame(0.5, true); assert.equal(p.rode, 6);
});

test('a limit below the aim: neither above it at the start nor by climbing', () => {
  assert.equal(run(new Pace(3, 2), 72, 1, 'rich'), 2);
  const p = new Pace(1, 2); assert.equal(run(p, 72, 60, 'rich'), 2); assert.equal(run(new Pace(0, 0), 72, 60), 0);
  assert.equal(run(new Pace(1), 72, 60, 'rich'), 3); // without one as before
});

test('without its shaders a level is not reached, but asked for', () => {
  const p = new Pace(1, 3, 1);
  assert.equal(run(p, 65, 12), 1); assert.equal(p.more, false);
  assert.equal(run(p, 65, 1), 1); assert.equal(p.more, true);
  assert.equal(run(p, 55, 60), 1); assert.equal(p.more, true); // it holds
  p.limit = 3; assert.equal(run(p, 65, 10), 2); assert.equal(p.more, false);
});

test('whoever falls has no claim to more', () => {
  const p = new Pace(1, 3, 1); run(p, 65, 13); assert.equal(p.more, true);
  assert.equal(run(p, 30, 2), 0); assert.equal(p.more, false);
});

test('more is not asked for beyond the aim, after a loss, or with another picture', () => {
  const p = new Pace(1, 1, 1); run(p, 90, 60); assert.equal(p.more, false);
  const q = new Pace(1, 3, 1); run(q, 65, 13); q.second(65, 'fluent'); assert.equal(q.more, false);
});

test('a start above what is there keeps its claim', () => {
  const p = new Pace(2, 3, 1); assert.equal(p.level, 1); assert.equal(p.more, true); run(p, 55, 5); assert.equal(p.more, true);
});
