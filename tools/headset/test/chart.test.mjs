import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grip, LIMITS, RATIO, around, kept, moved, part, place, whole, zoomed } from '../../../src/vr/chart.ts';

const BOX = [-2900, -4300, 2900, 4200], WIN = { w: 1260, h: 783 };
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const same = (a, b) => { near(a[0], b[0]); near(a[1], b[1]); };
const corner = s => [...place(s, 0, 0, WIN), ...place(s, WIN.w, WIN.h, WIN)];

test('limits', () => {
  assert.equal(RATIO, 2.2);
  assert.deepEqual(LIMITS, { most: 4 * RATIO, near: 0.22 * RATIO, drag: 40, zoom: 3 });
});

test('the whole box: both ends in the window, one side fits exactly', () => {
  const [x0, z0, x1, z1] = corner(whole(BOX, WIN));
  assert.ok(x0 <= BOX[0] + 1e-6 && z0 <= BOX[1] + 1e-6 && x1 >= BOX[2] - 1e-6 && z1 >= BOX[3] - 1e-6);
  near(z0, BOX[1]); near(z1, BOX[3]); near(x0 + x1, BOX[0] + BOX[2]);
});

test('around a place: it is in the middle, unless the window would leave the box', () => {
  const s = around(0, 0, BOX, WIN);
  assert.equal(s.scale, LIMITS.near);
  same(place(s, WIN.w / 2, WIN.h / 2, WIN), [0, 0]);
  near(corner(around(2900, 0, BOX, WIN))[2], 2900);
  near(corner(around(-9999, -9999, BOX, WIN))[0], -2900); near(corner(around(-9999, -9999, BOX, WIN))[1], -4300);
  assert.equal(around(0, 0, BOX, WIN, 2).scale, 2);
});

test('kept: centred where the box is smaller than the window', () => {
  const s = kept({ x: 2000, z: 3000, scale: 0 }, BOX, WIN);
  assert.deepEqual(s, whole(BOX, WIN));
  assert.equal(kept({ x: 0, z: 0, scale: 100 }, BOX, WIN).scale, LIMITS.most);
  // One side of the window is wider than the box, the other one is not.
  const mixed = kept({ x: 2000, z: 3000, scale: 0.15 }, BOX, WIN); near(mixed.x, 0); near(mixed.z, 1590);
});

test('zoom: three times per second at full stick, the place under the ray stays', () => {
  const s = around(0, 0, BOX, WIN), u = 900, v = 200, n = zoomed(s, 1, 1, u, v, BOX, WIN);
  near(n.scale, 3 * s.scale);
  same(place(n, u, v, WIN), place(s, u, v, WIN));
  const out = zoomed(n, -1, 0.5, u, v, BOX, WIN);
  near(out.scale, n.scale / Math.sqrt(3));
  same(place(out, u, v, WIN), place(s, u, v, WIN));
  assert.deepEqual(zoomed(s, 0, 1, u, v, BOX, WIN), s);
});

test('zoom: never nearer than most nor farther than the whole box', () => {
  const s = around(0, 0, BOX, WIN);
  assert.equal(zoomed(s, 1, 100, 0, 0, BOX, WIN).scale, LIMITS.most);
  assert.deepEqual(zoomed(s, -1, 100, 0, 0, BOX, WIN), whole(BOX, WIN));
});

test('the map follows the hand, as far as the box goes', () => {
  const s = around(0, 0, BOX, WIN);
  same(place(moved(s, 100, 0, BOX, WIN), 500, 300, WIN), place(s, 400, 300, WIN));
  same(place(moved(s, 0, -100, BOX, WIN), 500, 300, WIN), place(s, 500, 400, WIN));
  near(corner(moved(s, 1e6, 0, BOX, WIN))[0], -2900);
});

const nothing = { drag: null, jump: null };
/** A fresh pull and release on the same spot jumps there. */
const works = grip => {
  assert.deepEqual(grip.update(false, [5, 5]), nothing);
  assert.deepEqual(grip.update(true, [7, 8]), nothing);
  assert.deepEqual(grip.update(false, [7, 8]), { drag: null, jump: [7, 8] });
};

test('what the window shows of a larger sheet', () => {
  const sheet = { w: WIN.w * 1.5, h: WIN.h * 1.5 }, a = { x: 0, z: 0, scale: 0.5 }, quarter = 1 / 6, is = (p, x, y, w, h) => { near(p.x, x); near(p.y, y); near(p.w, w); near(p.h, h); };
  is(part(a, a, WIN, sheet), quarter, quarter, 2 / 3, 2 / 3);
  // As far to the right and down as the sheet goes, then nearer by two in its middle.
  is(part({ ...a, x: WIN.w / 4 / 0.5, z: WIN.h / 4 / 0.5 }, a, WIN, sheet), 2 * quarter, 2 * quarter, 2 / 3, 2 / 3);
  is(part({ ...a, scale: 1 }, a, WIN, sheet), 1 / 3, 1 / 3, 1 / 3, 1 / 3);
  // A place is on the sheet where the window shows it.
  const b = { x: 120, z: -80, scale: 0.7 }, p = part(b, a, WIN, sheet), [x, z] = place(b, 300, 500, WIN);
  near((p.x + 300 / WIN.w * p.w) * sheet.w, x * a.scale + sheet.w / 2); near((p.y + 500 / WIN.h * p.h) * sheet.h, z * a.scale + sheet.h / 2);
});

test('grip: a short pull jumps to where it began', () => {
  const g = new Grip();
  assert.deepEqual(g.update(true, [100, 100]), nothing);
  assert.deepEqual(g.update(true, [130, 100]), nothing);
  assert.deepEqual(g.update(false, [130, 100]), { drag: null, jump: [100, 100] });
  assert.deepEqual(g.update(false, [130, 100]), nothing);
  works(g);
});

test('grip: beyond the limit it drags, the whole way, and does not jump', () => {
  const g = new Grip();
  g.update(true, [100, 100]);
  assert.deepEqual(g.update(true, [141, 100]), { drag: [41, 0], jump: null });
  assert.deepEqual(g.update(true, [141, 90]), { drag: [0, -10], jump: null });
  assert.deepEqual(g.update(true, [100, 100]).drag, [-41, 10]); // back where it began: still a drag
  assert.deepEqual(g.update(false, [100, 100]), nothing);
  works(g);
});

test('grip: a place that the caller writes anew each time', () => {
  const g = new Grip(), at = [100, 100];
  g.update(true, at); at[0] = 150;
  assert.deepEqual(g.update(true, at), { drag: [50, 0], jump: null });
  at[0] = 160; assert.deepEqual(g.update(true, at), { drag: [10, 0], jump: null });
});

test('grip: a pull that began off the map is none', () => {
  const g = new Grip();
  assert.deepEqual(g.update(true, null), nothing);
  assert.deepEqual(g.update(true, [100, 100]), nothing);
  assert.deepEqual(g.update(true, [300, 100]), nothing);
  assert.deepEqual(g.update(false, [300, 100]), nothing);
  works(g);
});

test('grip: the ray that leaves the map ends the pull', () => {
  const g = new Grip();
  g.update(true, [100, 100]);
  assert.deepEqual(g.update(true, null), nothing);
  assert.deepEqual(g.update(true, [200, 100]), nothing);
  assert.deepEqual(g.update(false, [200, 100]), nothing);
  works(g);
  g.update(true, [100, 100]); // and so does a controller that is gone together with its trigger
  assert.deepEqual(g.update(false, null), nothing);
  works(g);
});

test('grip: dropped, it waits until the trigger was let go', () => {
  const g = new Grip();
  g.update(true, [100, 100]); g.drop();
  assert.deepEqual(g.update(true, [300, 100]), nothing);
  assert.deepEqual(g.update(false, [300, 100]), nothing);
  works(g);
  const held = new Grip(); held.drop(); // held from before the map was opened
  assert.deepEqual(held.update(true, [100, 100]), nothing);
  assert.deepEqual(held.update(false, [100, 100]), nothing);
  works(held);
});
