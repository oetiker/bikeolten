import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ended, fell, flat, hopeless, parse } from '../../../src/vr/memory.ts';

const first = { level: 2, lost: 0 }, NOW = 1.8e12, HOUR = 3.6e6;

test('nothing stored, or rubbish: the first start', () => {
  for (const text of [null, '', 'rubbish', 'null', '3', '"3"', '[]', '{}', '{"level":3}', '{"lost":1}', '{"level":0,"lost":0}', '{"level":5,"lost":0}', '{"level":2.5,"lost":0}', '{"level":"3","lost":0}', '{"level":3,"lost":-1}', '{"level":3,"lost":null}'])
    assert.deepEqual(parse(text, 4, NOW), first, String(text));
  parse(null, 4, NOW).lost = 7; assert.deepEqual(parse(null, 4, NOW), first); // a copy each time
});

test('what was stored comes back', () => { for (const m of [{ level: 1, lost: 0 }, { level: 4, lost: 2, when: NOW - HOUR }]) assert.deepEqual(parse(JSON.stringify(m), 4, NOW), m); });

test('a loss counts for 24 hours, the level stays', () => {
  const lost = when => parse(JSON.stringify({ level: 3, lost: 2, when }), 4, NOW);
  for (const when of [NOW, NOW - 23 * HOUR, NOW - 24 * HOUR]) assert.deepEqual(lost(when), { level: 3, lost: 2, when });
  for (const when of [NOW - 24 * HOUR - 1, NOW + 1, 0, -1, undefined, null, 'rubbish', String(NOW), [NOW], true]) assert.deepEqual(lost(when), { level: 3, lost: 0 }, String(when));
});

test('a loss counts, and the next start is one level lower than the lost one', () => {
  assert.deepEqual(fell({ level: 2, lost: 0 }, 4, NOW), { level: 3, lost: 1, when: NOW });
  assert.deepEqual(fell({ level: 3, lost: 1, when: NOW - 25 * HOUR }, 3, NOW), { level: 2, lost: 1, when: NOW }); // a page that stayed open: the one of yesterday is over
  assert.deepEqual(fell({ level: 3, lost: 1, when: NOW - HOUR }, 1, NOW), { level: 1, lost: 2, when: NOW }); // there is none below the lightest
});

test('60 s of riding that end in order forget the losses, less does not', () => {
  assert.deepEqual(ended({ level: 1, lost: 1, when: NOW }, 3, 59), { level: 3, lost: 1, when: NOW });
  assert.deepEqual(ended({ level: 1, lost: 1, when: NOW }, 3, 60), { level: 3, lost: 0 });
});

test('after the second loss in a row it is over, not after the first', () => assert.deepEqual([0, 1, 2, 3].map(lost => hopeless({ level: 1, lost })), [false, false, true, true]));

test('the way without glasses: no vr in the address, the rest stays', () => {
  const q = (...a) => Object.fromEntries(new URL(flat(...a)).searchParams);
  assert.deepEqual(q('https://a.b/olten/?vr&season=winter&x=1'), { season: 'winter', x: '1', flat: '' });
  assert.deepEqual(q('https://a.b/olten/?vr=1&x=1', { x: 12.34, z: -5, h: 1 }), { x: '12.3', z: '-5.0', h: '1.00', flat: '' });
  assert.ok(flat('https://a.b/olten/').startsWith('https://a.b/olten/?'));
});
