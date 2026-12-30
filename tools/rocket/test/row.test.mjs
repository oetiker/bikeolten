// Trampolines count the bounces in a row (Spring of src/trampoline.ts). Run: node --test tools/rocket/test/*.test.mjs
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { registerHooks } from 'node:module';
// The sources import each other without an ending, as Vite likes it: Node is told to try `.ts`.
registerHooks({ resolve(name, context, next) { try { return next(name, context); } catch (e) { if (name.startsWith('.')) return next(`${name}.ts`, context); throw e; } } });
const { Spring } = await import('../../../src/trampoline.ts');

const DT = 1 / 120, G = 12, ON = [900.35, 552.9], BESIDE = [890, 540];
/** Somebody over a mat, driven as bike.ts does it. `keys(step)` says what is pressed and where; runs until `n` throws. */
function hop(spring, n, keys, state = { y: 0.5, rise: 0, air: true, step: 0 }) {
  const ups = [];
  for (let i = 0; i < 200_000 && ups.length < n; i++, state.step++) {
    const { hold = false, brake = 0, at = ON } = keys(state.step, ups.length), [x, z] = at;
    spring.listen(DT, { hold, brake });
    if (!state.air) { if (hold) { state.rise = spring.start(4.3, x, z); state.air = true; state.y = 0.05; } continue; }
    if (spring.busy) { spring.ride(DT, x, z); if (!spring.busy) { state.rise = spring.toss(); state.y = 0; ups.push(state.rise); } continue; }
    state.rise -= G * DT; state.y += state.rise * DT;
    if (state.y <= 0 && state.rise < 0) { state.y = 0; if (!spring.catch(x, z, -state.rise, brake)) { state.air = false; state.rise = 0; } }
  }
  return ups;
}
/** What the mat is asked, answered by `answer`. */
function spy(answer = () => false) { const spring = new Spring(0.8), rows = []; spring.thrown = row => { rows.push(row); return answer(row); }; return { spring, rows }; }
const held = () => ({ hold: true });

test('held jump counts 1, 2, 3', () => {
  const { spring, rows } = spy(); hop(spring, 3, held); assert.deepEqual(rows, [1, 2, 3]);
});

test('the third goes to space: a short bounce, and no count until a landing beside the mat', () => {
  const { spring, rows } = spy(row => row === 3);
  const state = { y: 0.5, rise: 0, air: true, step: 0 }, ups = hop(spring, 3, held, state);
  assert.deepEqual(rows, [1, 2, 3]); assert.equal(ups[2], 3); assert.notEqual(ups[1], 3);
  hop(spring, 5, held, state); assert.ok(rows.slice(3).every(r => !(r > 0)), `asked ${rows}`);
  // One landing beside the mat, and it begins anew.
  assert.equal(spring.catch(...BESIDE, 4, 0), false); rows.length = 0; hop(spring, 3, held, { y: 0.5, rise: 0, air: true, step: 0 }); assert.deepEqual(rows, [1, 2, 3]);
});

test('the short bounce after a flight dies out on the mat, and counting begins at 1 again', () => {
  const { spring, rows } = spy(row => row === 3), state = { y: 0.5, rise: 0, air: true, step: 0 }; hop(spring, 3, held, state); rows.length = 0;
  const ups = hop(spring, 50, () => ({}), state); assert.ok(ups.length > 0 && ups.length < 5 && ups.every(v => v < 3), `${ups}`); assert.equal(state.air, false);
  assert.ok(rows.every(r => !(r > 0)), `asked ${rows}`); rows.length = 0; hop(spring, 3, held, state); assert.deepEqual(rows, [1, 2, 3]);
});

test('the lowest roof still holds', () => {
  const { spring } = spy(row => row === 3); spring.most = 2; assert.equal(hop(spring, 3, held)[2], 2);
});

for (const [name, between] of [
  ['brake', s => s.catch(...ON, 4, 1)],
  ['rest', s => s.rest()],
  ['landing beside the mat', s => s.catch(...BESIDE, 4, 0)],
  ['landing too softly', s => { s.listen(1, {}); s.catch(...ON, 1, 0); }],
]) test(`${name} begins at 1 again`, () => {
  const { spring, rows } = spy(); hop(spring, 2, held); between(spring); hop(spring, 2, held); assert.deepEqual(rows, [1, 2, 1, 2]);
});

test('who leaves the mat while it is pressed is not asked', () => {
  const { spring, rows } = spy(() => true); spring.catch(...ON, 4, 0); spring.ride(DT, ...BESIDE); assert.equal(spring.busy, false); spring.toss(); assert.deepEqual(rows, []);
});

/** 200 throws with the jump held, pressed and let be, the brake now and then, and a step beside the mat: always the same. */
function series() {
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spring = new Spring(0.8); let now = {}, until = 0;
  return hop(spring, 200, step => {
    if (step >= until) { const a = rand(); until = step + 20 + Math.floor(rand() * 200); now = a < 0.4 ? { hold: true } : a < 0.85 ? {} : a < 0.93 ? { brake: 1 } : { at: BESIDE }; }
    // From rest on the ground only a jump gets back into the air.
    return { ...now, hold: now.hold || step % 300 === 0 };
  }).map(v => +v.toFixed(4));
}
/** Recorded before the counting was built. */
const BEFORE = [5, 6.5, 8, 8, 6.4, 5.04, 6.46, 5.152, 7.4, 5.92, 4.72, 6.18, 3.52, 2.784, 4.216, 3.3472, 2.6022, 4.72, 3.744, 2.9248, 4.3752, 5.8248, 7.2752, 4.72, 3.744, 4.72, 3.744, 5.156, 6.644, 8, 6.4, 7.8, 4.72, 3.744, 2.9248, 4.3752, 5.8248, 7.2752, 8, 6.4, 7.8, 8, 8, 8, 8, 6.4, 5.04, 6.46, 7.94, 3.52, 4.98, 6.42, 7.88, 7.4, 5.92, 3.52, 2.784, 2.1728, 4.72, 3.744, 2.9248, 2.3002, 1.8399, 7.4, 8, 8, 6.4, 5.04, 4.72, 6.18, 4.896, 6.304, 7.796, 4.72, 6.18, 4.896, 3.8432, 5.2568, 6.7432, 8, 8, 7.4, 5.92, 4.704, 3.7568, 3.52, 4.98, 6.42, 5.104, 4.0768, 3.2186, 2.5452, 1.9639, 4.72, 3.744, 2.9248, 7.4, 5.92, 4.72, 4.72, 6.18, 7.4, 8, 8, 8, 4.72, 6.18, 7.62, 6.064, 7.536, 5.9712, 7.4288, 8, 6.4, 5.04, 3.968, 3.1456, 4.72, 4.72, 7.4, 8, 4.72, 6.18, 7.62, 6.064, 4.8288, 3.817, 5.283, 4.1736, 3.3011, 2.6391, 2.0487, 7.4, 5.92, 7.38, 8, 8, 6.4, 5.04, 7.4, 8, 6.4, 7.8, 4.72, 3.744, 2.9248, 2.3002, 1.8399, 4.72, 3.744, 2.9248, 2.3002, 1.8399, 4.72, 3.744, 5.156, 4.1152, 7.4, 8, 6.4, 5.04, 6.46, 7.94, 8, 6.4, 7.8, 8, 8, 6.4, 7.8, 8, 8, 6.4, 5.04, 3.968, 3.1456, 2.4435, 1.8852, 5.9, 7.4, 8, 6.4, 5.04, 3.968, 3.1456, 2.4435, 1.8852, 4.72, 3.744, 2.9248, 3.52, 2.784, 2.1728, 1.7018, 4.72, 6.18, 4.896, 6.304, 5.0368, 6.4632];

test('without anybody asking, the mat throws as before', () => assert.deepEqual(series(), BEFORE));
