// The places in src/prologue-plan.ts against the files of the world, from which they were taken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { BRIDGES, CHURCHES, HIGH, MAP, WIDE } from '../../../src/prologue-plan.ts';
import { lengthen } from '../../../src/lists.ts';
import { unpack } from './world.mjs';

const town = unpack('town.bin'), data = lengthen(town.head, town.arrays.lists);

test('the map lies in the box of town.bin', () => assert.deepEqual(data.box, [MAP.x, MAP.z, MAP.x + WIDE * MAP.step, MAP.z + HIGH * MAP.step]));

/** A point in the measures of a block: along and across. */
const within = ([x, z, , , turn], px, pz) => { const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180); return [c * (px - x) - s * (pz - z), s * (px - x) + c * (pz - z)]; };

test('every bridge lies on a deck of the town, end to end', () => {
  for (const b of BRIDGES) {
    const fits = data.decks.some(d => {
      const p = []; for (let i = 0; i < d.ring.length; i += 2) p.push(within(b, d.ring[i], d.ring[i + 1]));
      const u = p.map(q => q[0]), v = p.map(q => q[1]); return Math.min(...u) < 3 - b[2] && Math.max(...u) > b[2] - 3 && Math.min(...v) < 3 - b[3] && Math.max(...v) > b[3] - 3; // a roof is larger than its deck
    });
    assert.ok(fits, `bridge at ${b[0]}, ${b[1]}`);
  }
});

test('every church stands where its tiles have it, about as high', () => {
  const seen = new Map();
  for (const f of readdirSync(new URL('../../../public/world/t', import.meta.url))) {
    const { head, arrays: a } = unpack('t/' + f); if (!head.buildings.some(b => b[5] in CHURCHES)) continue;
    for (const [pos, id] of [[a.wallPos, a.wallId], [a.roofPos, a.roofId]]) id.forEach((v, i) => {
      const name = head.buildings[v & 0x7fff][5]; if (!(name in CHURCHES)) return;
      let l = seen.get(name); if (!l) seen.set(name, l = []); l.push([(head.i + 0.5) * 256 + pos[i * 3] / 20, pos[i * 3 + 1] / 20, (head.j + 0.5) * 256 + pos[i * 3 + 2] / 20]);
    });
  }
  for (const [name, blocks] of Object.entries(CHURCHES)) {
    const points = seen.get(name); assert.ok(points, name); const top = Math.max(...points.map(p => p[1]));
    for (const b of blocks) assert.ok(points.filter(p => { const [u, v] = within(b, p[0], p[2]); return Math.abs(u) < b[2] + 1 && Math.abs(v) < b[3] + 1; }).length > 5, name);
    const high = Math.max(...blocks.map(b => b[6] + b[7])), low = top - Math.min(...points.map(p => p[1])); assert.ok(high < low && high > low - 13, `${name}: ${high} of ${low}`);
  }
});
