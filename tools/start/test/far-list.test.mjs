// The houses and trees of far.bin as src/far-list.ts reads them, from the file the game ships with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { houses, trees } from '../../../src/far-list.ts';
import { file, unpack } from './world.mjs';

const far = unpack('far.bin'), list = houses(far);
/** The corner of the picture of the town with the smallest x and z, and metres a pixel. */
const MAP = { x: -3816, z: -3976, step: 2 };
const bits = a => { let n = 0; for (let v of a) for (; v; v &= v - 1) n++; return n; };

test('houses: all of them, 7,017 in the communes', () => {
  assert.equal(list.n, 19667);
  assert.equal(list.beyond.filter(v => v === 0).length, 7017);
  assert.equal(list.beyond.filter(v => v === 1).length, 19667 - 7017);
  for (const k of ['x', 'z', 'long', 'wide', 'turn', 'eaves', 'rise', 'kind', 'beyond', 'wall', 'roof']) assert.equal(list[k].length, list.n, k);
});

// The values src/far-houses.ts gave the first and the last house while it still read the arrays itself.
test('first and last house as before', () => {
  const of = k => Object.fromEntries(Object.entries(list).filter(([key]) => key !== 'n').map(([key, a]) => [key, a[k]]));
  assert.deepEqual(of(0), { x: -5070, z: -5438, long: 12.25, wide: 8.5, turn: Math.fround(207 / 256 * Math.PI), eaves: 2.75, rise: 3.875, kind: 1, beyond: 1, wall: 56951, roof: 27562 });
  assert.deepEqual(of(list.n - 1), { x: -2774, z: 5512, long: 55.25, wide: 35.5, turn: Math.fround(200 / 256 * Math.PI), eaves: 9.25, rise: 0, kind: 0, beyond: 1, wall: 59195, roof: 35986 });
});

test('a ridge across the longer side is turned by a right angle', () => {
  const a = far.arrays, k = list.kind.indexOf(3);
  assert.ok(k >= 0);
  assert.equal(list.long[k], a.houseW[k] / 4); assert.equal(list.wide[k], a.houseL[k] / 4);
  assert.equal(list.turn[k], Math.fround((a.houseTurn[k] / 256 + 0.5) * Math.PI));
});

test('the turn gives back the stored half turns exactly', () => {
  for (let k = 0; k < list.n; k++) assert.equal(Math.round(list.turn[k] / Math.PI * 256) / 256, far.arrays.houseTurn[k] / 256 + (list.kind[k] === 3 ? 0.5 : 0), `house ${k}`);
});

test('the houses of the town keep their colours, the neighbours borrow from them', () => {
  const own = far.arrays.houseWall.length, first = list.beyond.indexOf(0), stored = new Set(far.arrays.houseWall);
  assert.equal(own, 7017);
  assert.equal(list.wall[first], far.arrays.houseWall[0]); assert.equal(list.roof[first], far.arrays.houseRoof[0]);
  assert.ok(list.wall.every(v => stored.has(v)));
});

test('reading changes nothing in the file', () => {
  trees(far, 1);
  assert.deepEqual(far.arrays, unpack('far.bin').arrays);
});

test('trees: 29,923 single ones, woods as cells of 8 m', () => {
  const a = far.arrays;
  assert.equal(bits(a.tree), 29923); assert.equal(bits(a.wood), 158463); assert.equal(bits(a.wild), 223158);
  const none = trees(far, Infinity), every = trees(far, 1), some = trees(far, 16);
  assert.equal(none.x.length, 29923);
  assert.equal(every.x.length, 29923 + 158463);
  assert.equal(some.x.length, 29923 + Math.floor(158463 / 16));
  for (const t of [every, some]) { assert.equal(t.z.length, t.x.length); assert.equal(t.high.length, t.x.length); assert.ok(t.high.every(h => h > 0 && h < 60)); }
});

test('trees stand in their cells inside the communes, the same at every call', () => {
  const { x0, z0, cols } = far.head, wide = Math.ceil(cols / 8), a = far.arrays, t = trees(far, 1);
  const bit = (b, r, c) => b[r * wide + (c >> 3)] >> (c & 7) & 1;
  let single = 0;
  for (let i = 0; i < t.x.length; i++) {
    const r = Math.floor((t.z[i] - z0) / 8), c = Math.floor((t.x[i] - x0) / 8);
    if (bit(a.tree, r, c)) { // where the file says, with its height of 7, 11, 15 or 19 m
      const k = a.treeIs[single++];
      assert.equal(t.x[i], x0 + c * 8 + (k >> 2 & 3) * 2 + 1); assert.equal(t.z[i], z0 + r * 8 + (k >> 4 & 3) * 2 + 1); assert.equal(t.high[i], 7 + (k & 3) * 4);
    } else assert.equal(bit(a.wood, r, c), 1, `tree ${i} is in no wood of the communes`);
  }
  assert.equal(single, 29923);
  assert.deepEqual(trees(far, 16), trees(far, 16));
});

/** Width and height of a WebP picture, from its first chunk. */
function webp(b) {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, (v >>> 14 & 0x3fff) + 1]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test('the map covers the box of town.bin', () => {
  const { box } = unpack('town.bin').head, [w, h] = webp(file('map.webp'));
  assert.deepEqual(box.slice(0, 2), [MAP.x, MAP.z]);
  assert.deepEqual(box.slice(2), [MAP.x + w * MAP.step, MAP.z + h * MAP.step]);
});
