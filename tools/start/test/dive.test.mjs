// The fall of src/dive.ts: what one should feel, as numbers. Measures are those of the table and of the first picture of the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, FADE, FALL, fallen, glide, into, outOf, pose, raised } from '../../../src/dive.ts';

const TABLES = { wide: { x: -140, y: 398, z: -230, far: 2619, down: 0.87, turn: 0.78, half: 0.287 }, upright: { x: 95, y: 398, z: -60, far: 4880, down: 0.87, turn: 0.78, half: 0.287 }, late: { x: -140, y: 398, z: -230, far: 2619, down: 0.87, turn: 12, half: 0.287 }, trimbach: { x: -260, y: 398, z: -1700, far: 2619, down: 0.87, turn: 0.78, half: 0.287 } };
const GAME = { x: -130, y: 398, z: -60, far: 442, down: 0.233, turn: 2.2, half: 0.6009 / 0.66 };
/** The way ends when the cloud has closed. */
const END = 0.95, N = 200, path = from => Array.from({ length: N + 1 }, (_, i) => pose(from, GAME, i / N * END, {})), high = p => p.y - 398 + p.far * Math.sin(p.down);

test('times of the design', () => assert.deepEqual([FALL, CLEAR, FADE], [0.9, 0.6, 0.3]));

for (const [name, from] of Object.entries(TABLES)) test(`${name}: from the table to the game, without a jump`, () => {
  const p = path(from);
  for (const k of ['x', 'y', 'z', 'far', 'down', 'half']) { assert.ok(Math.abs(p[0][k] - from[k]) < 1e-9, k); assert.ok(Math.abs(pose(from, GAME, END - 1e-9, {})[k] - GAME[k]) < 1e-3, k); assert.equal(p[N][k], GAME[k]); }
  assert.ok(Math.abs(Math.sin((p[N - 1].turn - GAME.turn) / 2)) < 0.05); // the same side, whatever the number of turns
  assert.ok(Math.abs(p[N - 1].turn - from.turn) <= Math.PI + 1e-9); // and the shorter way there
});

for (const [name, from] of Object.entries(TABLES)) test(`${name}: a breath, then faster and faster, and never too low`, () => {
  const p = path(from), top = p.reduce((a, b, i) => b.far > p[a].far ? i : a, 0);
  assert.ok(top / N > 0.15 && top / N < 0.45, `highest at ${top / N}`);
  assert.ok(p[top].far / from.far > 1.02 && p[top].far / from.far < 1.2, `rises by ${p[top].far / from.far}`);
  for (let i = top + 2; i <= N; i++) { const now = p[i - 1].far / p[i].far, before = p[i - 2].far / p[i - 1].far; assert.ok(now > before, `slower at ${i / N}`); }
  for (const q of p) assert.ok(high(q) > 100, `only ${high(q)} m high`);
});

/** How many times as large as on the table a house at the place one falls to is seen. */
test('the town rushes up while it can still be seen', () => { for (const [name, from] of Object.entries(TABLES)) for (const [s, times] of [[0.7, 1.65], [0.8, 2.1]]) { const p = pose(from, GAME, s, {}), large = from.far * from.half / p.far / p.half; assert.ok(into(s)[0] < 0.7 && large > times, `${name}: only ${large.toFixed(2)} times at ${s}, cloud ${into(s)[0].toFixed(2)}`); } });

test('the turning of the table goes over into the fall without a jerk', () => { const p = path(TABLES.wide); assert.ok(Math.abs(p[1].turn - p[0].turn) < 1e-6 && Math.abs(p[1].far / p[0].far - 1) < 1e-3 && Math.abs(fallen(0.01)) < 2e-4); });

test('houses have their true heights before the cloud has closed', () => {
  assert.equal(raised(0), 1); assert.equal(raised(0.2), 1);
  for (let i = 0; i < N; i++) { assert.ok(raised((i + 1) / N) <= raised(i / N)); if (into(i / N)[0] === 1) assert.equal(raised(i / N), 0); }
});

test('the cloud: clear, white in time, then clear again, always coming closer', () => {
  assert.deepEqual(into(0), [0, 1]); assert.equal(into(0.4)[0], 0); assert.equal(into(0.96)[0], 1); assert.equal(outOf(0)[0], 1); assert.equal(outOf(1)[0], 0); assert.equal(outOf(1.2)[0], 0);
  const all = [...Array.from({ length: N + 1 }, (_, i) => into(i / N)), ...Array.from({ length: N + 1 }, (_, i) => outOf(i / N))];
  for (let i = 1; i < all.length; i++) assert.ok(all[i][1] >= all[i - 1][1] - 1e-9, 'moves away');
  for (let i = 1; i <= N; i++) { assert.ok(into(i / N)[0] >= into((i - 1) / N)[0]); assert.ok(outOf(i / N)[0] <= outOf((i - 1) / N)[0]); }
});

test('after the change the speed runs out and leaves the camera as the game wants it', () => {
  assert.ok(Math.abs(1 / glide(0) - GAME.half / 0.6009) < 0.01); assert.equal(glide(1), 1); assert.equal(glide(3), 1);
  for (let i = 2; i <= N; i++) { const a = glide(i / N) - glide((i - 1) / N), b = glide((i - 1) / N) - glide((i - 2) / N); assert.ok(a >= 0 && a <= b + 1e-12); }
});
