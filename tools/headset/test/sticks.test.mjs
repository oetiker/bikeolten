import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buttons, ride } from '../../../src/vr/sticks.ts';

const hand = (o = {}) => ({ x: 0, y: 0, trigger: false, low: false, high: false, ...o });
const still = { pedal: 0, brake: 0, steer: 0, sprint: false };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const ALL = ['act', 'menu', 'bell', 'ahead', 'hop'];
const held = () => ({ left: hand({ low: true, high: true }), right: hand({ trigger: true, low: true, high: true }) });
const free = () => ({ left: hand(), right: hand() });
const fired = w => ALL.filter(k => w[k]);

test('ride: nothing near the middle, and nothing without a controller', () => {
  for (const [x, y] of [[0, 0], [0.14, 0], [0, -0.14], [0.1, 0.1], [-0.14, -0.14]]) assert.deepEqual(ride(hand({ x, y }), false), still);
  assert.deepEqual(ride(null, true), still);
});

test('ride: forward pedals and sprints, back brakes, sideways steers', () => {
  assert.deepEqual(ride(hand({ y: -1 }), false), { pedal: 1, brake: 0, steer: 0, sprint: true });
  assert.deepEqual(ride(hand({ y: 1 }), false), { pedal: 0, brake: 1, steer: 0, sprint: false });
  assert.deepEqual(ride(hand({ x: 1 }), false), { pedal: 0, brake: 0, steer: -1, sprint: false });
  assert.equal(ride(hand({ x: -1 }), false).steer, 1);
  near(ride(hand({ x: 0.575 }), false).steer, -(0.5 ** 1.35));
  assert.equal(ride(hand({ x: 1, y: 0.3 }), false).brake, 0); // a thumb that sinks while steering
  assert.ok(ride(hand({ x: 0, y: 0.3 }), false).brake > 0);
  assert.equal(ride(hand({ y: 0.19 }), false).brake, 0);
});

test('ride: the sprint has a hysteresis and asks for forward', () => {
  const sprint = (o, was) => ride(hand(o), was).sprint;
  assert.equal(sprint({ y: -0.94 }, false), false);
  assert.equal(sprint({ y: -0.95 }, false), true);
  assert.equal(sprint({ y: -0.86 }, true), true);
  assert.equal(sprint({ y: -0.84 }, true), false);
  assert.equal(sprint({ x: 0.64, y: -0.72 }, false), true);
  assert.equal(sprint({ x: 0.75, y: -0.69 }, true), false);
});

test('buttons: each fires once per press, also when held long', () => {
  const b = new Buttons();
  const one = [['right', 'trigger', 'hop'], ['right', 'low', 'act'], ['right', 'high', 'menu'], ['left', 'low', 'bell'], ['left', 'high', 'ahead']];
  for (const [side, key, wish] of one) {
    const pads = { ...free(), [side]: hand({ [key]: true }) };
    assert.deepEqual(fired(b.read(pads, 0.02, false)), [wish]);
    for (let i = 0; i < 100; i++) assert.deepEqual(fired(b.read(pads, 0.02, false)), []);
    b.read(free(), 0.02, false);
    assert.deepEqual(fired(b.read(pads, 0.02, false)), [wish]);
    b.read(free(), 0.02, false);
  }
});

test('buttons: after hush, whatever is held has to be let go first', () => {
  const b = new Buttons();
  b.hush();
  for (let i = 0; i < 3; i++) assert.deepEqual(fired(b.read(held(), 0.02, false)), []);
  b.read({ left: null, right: null }, 0.02, false); // a controller that sleeps proves nothing
  assert.deepEqual(fired(b.read(held(), 0.02, false)), []);
  b.read(free(), 0.02, false);
  assert.deepEqual(fired(b.read(held(), 0.02, false)).sort(), [...ALL].sort());
  const fresh = new Buttons(); fresh.hush(); fresh.read(free(), 0.02, false);
  assert.equal(fresh.read(held(), 0.02, false).hop, true);
});

test('buttons: the right stick turns in steps', () => {
  const b = new Buttons(), at = x => b.read({ left: null, right: hand({ x }) }, 0.02, false).turn;
  assert.equal(at(0.69), 0);
  near(at(0.71), -Math.PI / 6);
  assert.equal(at(1), 0); assert.equal(at(0.5), 0); assert.equal(at(1), 0);
  assert.equal(at(0.34), 0);
  near(at(1), -Math.PI / 6);
  near(at(-1), 0); at(0);
  near(at(-1), Math.PI / 6);
});

test('buttons: the right stick turns smoothly, 90 degrees a second at the rim', () => {
  const b = new Buttons(), at = x => b.read({ left: null, right: hand({ x }) }, 0.1, true).turn;
  near(at(1), -Math.PI / 20); near(at(1), -Math.PI / 20); near(at(-1), Math.PI / 20);
  assert.equal(at(0.1), 0);
  b.hush();
  assert.equal(at(1), 0); at(0);
  near(at(1), -Math.PI / 20);
});
