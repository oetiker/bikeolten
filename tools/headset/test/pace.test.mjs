import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMS, Pace } from '../../../src/vr/pace.ts';

const run = (p, rate, n, picture = 'balanced') => { for (let i = 0; i < n; i++) p.second(rate, picture); return p.level; };

test('the aims', () => assert.deepEqual(AIMS, { balanced: { low: 47, high: 62, most: 3 }, fluent: { low: 64, high: 71, most: 2 }, rich: { low: 38, high: 50, most: 3 } }));

test('two bad seconds in a row go one level down, one alone does not', () => {
  const p = new Pace(2);
  for (let i = 0; i < 20; i++) { p.second(46, 'balanced'); p.second(55, 'balanced'); }
  assert.equal(p.level, 2);
  assert.equal(run(p, 46, 1), 2);
  assert.equal(p.second(46, 'balanced'), 1);
});

test('ten good seconds in a row go one level up', () => {
  const p = new Pace(1);
  assert.equal(run(p, 62, 9), 1);
  assert.equal(run(p, 61, 1), 1);
  assert.equal(run(p, 62, 9), 1);
  assert.equal(run(p, 62, 1), 2);
});

test('three seconds after a change do not count', () => {
  const p = new Pace(3);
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
  run(p, 90, 10); assert.equal(p.level, 3); // within the three seconds
  assert.equal(p.second(70, 'fluent'), 2);
});
