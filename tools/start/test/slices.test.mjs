// node --test tools/start/test/*.test.mjs
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process';

// The clock is turned by hand, so a busy computer changes nothing. Every message is a break; the time of each is written down.
let clock = 0; const breaks = [], open = [], Real = globalThis.MessageChannel;
performance.now = () => clock;
globalThis.MessageChannel = class { constructor() { const c = new Real(), post = c.port2.postMessage.bind(c.port2); open.push(c); c.port2.postMessage = m => { breaks.push(clock); post(m); }; return c; } };
// A hidden page has no pictures, and its timers come once a second: whoever asks for either fails.
for (const name of ['requestAnimationFrame', 'requestIdleCallback']) Object.defineProperty(globalThis, name, { get() { throw new Error(name + ' was asked for'); } });
const { atOnce, breath, inSlices } = await import('../../../src/slices.ts');
after(() => { for (const c of open) c.port1.close(); });
beforeEach(() => { clock = 0; breaks.length = 0; });

function* steps(n, ms, out = []) { for (let i = 0; i < n; i++) { clock += ms; out.push(i); yield; } return out; }
function* failing() { clock += 20; yield; throw new Error('no town'); }
const gaps = () => [0, ...breaks].map((t, i, all) => (all[i + 1] ?? clock) - t);

test('the result comes through, and the work is done in order', async () => {
  assert.deepEqual(await inSlices(steps(5, 9)), [0, 1, 2, 3, 4]);
  assert.deepEqual(atOnce(steps(5, 9)), [0, 1, 2, 3, 4]);
});

test('an error comes through', async () => {
  await assert.rejects(inSlices(failing()), /no town/);
  assert.throws(() => atOnce(failing()), /no town/);
});

test('100 steps of 2 ms: a break at least every 16 ms, and not after every step', async () => {
  await inSlices(steps(100, 2), 12);
  assert.ok(Math.max(...gaps()) <= 16, `longest ${Math.max(...gaps())} ms`);
  assert.ok(breaks.length <= 17, `${breaks.length} breaks`);
});

test('12 ms unless told otherwise', async () => {
  await inSlices(steps(100, 2)); const own = [...breaks]; clock = 0; breaks.length = 0;
  await inSlices(steps(100, 2), 12); assert.deepEqual(own, breaks);
});

test('one long step is followed by a break at once', async () => { await inSlices(steps(3, 500)); assert.deepEqual(breaks, [500, 1000, 1500]); });

test('neither a timer nor a picture is waited for', async () => {
  const real = globalThis.setTimeout; globalThis.setTimeout = () => { throw new Error('setTimeout was asked for'); };
  try { assert.equal((await inSlices(steps(50, 5))).length, 50); await breath(); } finally { globalThis.setTimeout = real; }
});

test('other work gets its turn in a break', async () => {
  const order = []; function* work(name) { for (let i = 0; i < 3; i++) { clock += 20; order.push(name + i); yield; } return name; }
  assert.deepEqual(await Promise.all([inSlices(work('a')), inSlices(work('b'))]), ['a', 'b']);
  assert.deepEqual(order, ['a0', 'b0', 'a1', 'b1', 'a2', 'b2']);
});

test('atOnce never breaks', () => { atOnce(steps(100, 2)); assert.equal(breaks.length, 0); });

// An open channel keeps a process of node alive, and with it every test of a module that only names this one.
test('who only imports it can end', () => {
  const url = new URL('../../../src/slices.ts', import.meta.url).href, { status, signal } = spawnSync(process.execPath, ['--input-type=module', '-e', `const { atOnce } = await import(${JSON.stringify(url)}); atOnce((function* () { yield; })());`], { timeout: 5000 });
  assert.deepEqual([status, signal], [0, null]);
});

test('who waits for something else gets a rest each time, however little time has passed', async () => {
  const { REST } = await import('../../../src/slices.ts'); let there = false, asked = 0; setTimeout(() => { there = true; }, 20);
  await inSlices(function* () { while (!there) { asked++; yield REST; } }());
  assert.ok(asked > 1 && asked < 60, `asked ${asked} times`); assert.deepEqual(breaks, []);
});
