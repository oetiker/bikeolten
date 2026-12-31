// How far the start is (src/progress.ts): one number from 0 to 1 that never goes back.
import assert from 'node:assert/strict'; import { test } from 'node:test';
import { STEPS, reached, rising } from '../../../src/progress.ts'; import { REST, counted } from '../../../src/slices.ts';
const names = Object.keys(STEPS), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} ${b}`);

test('from 0 to 1, each step begins where the one before ended', () => {
  assert.equal(reached(names[0]), 0); near(reached(names.at(-1), 1), 1);
  for (let i = 1; i < names.length; i++) near(reached(names[i]), reached(names[i - 1], 1));
});
test('grows within every step by its measured share', () => {
  const all = Object.values(STEPS).reduce((a, b) => a + b, 0);
  for (const n of names) { let last = -1; for (let s = 0; s <= 1; s += 0.1) { const v = reached(n, s); assert.ok(v > last); last = v; } near(reached(n, 1) - reached(n), STEPS[n] / all); }
});
test('a share outside of 0 to 1, or none, stays within the step', () => {
  for (const n of names) { assert.equal(reached(n, -3), reached(n)); assert.equal(reached(n, 7), reached(n, 1)); assert.equal(reached(n, NaN), reached(n)); }
});
test('never goes back, whatever it hears', () => {
  const heard = [], rise = rising(v => heard.push(v)); for (const v of [0, 0.3, 0.1, 0.3, 0.5, 0.2, 1, 0.9]) rise(v); assert.deepEqual(heard, [0.3, 0.5, 1]);
});
test('counts pieces, not waiting, and hands on what the work yields and returns', () => {
  const shares = [], out = []; function* work() { yield; yield REST; yield; yield; return 'done'; }
  const g = counted(work(), 2, s => shares.push(s)); let r; while (!(r = g.next()).done) out.push(r.value);
  assert.equal(r.value, 'done'); assert.deepEqual(out, [undefined, REST, undefined, undefined]); assert.deepEqual(shares, [0.5, 1, 1]);
});
