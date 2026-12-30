import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PAPER, hit, layout, parse } from '../../../src/vr/choices.ts';

const now = { hour: 'Tag', season: 'summer', mist: false, snow: false, ...DEFAULTS };
const full = { hour: 'Nacht', season: 'winter', mist: true, snow: true, traffic: 0, people: 1, look: 'smooth', follow: 'steps', edge: 2, picture: 'rich', sound: false };
const ROWS = [
  ['hour', 'Tageszeit', ['Morgen', 'Tag', 'Abend', 'Nacht'], ['Morgen', 'Tag', 'Abend', 'Nacht']],
  ['season', 'Jahreszeit', ['Frühling', 'Sommer', 'Herbst', 'Winter'], ['spring', 'summer', 'autumn', 'winter']],
  ['mist', 'Wetter', ['klar', 'Nebel'], [false, true]],
  ['snow', 'Schnee', ['ein', 'aus'], [true, false]],
  ['traffic', 'Verkehr', ['keiner', 'wenig', 'normal'], [0, 1, 2]],
  ['people', 'Leute', ['wenige', 'normal'], [1, 2]],
  ['look', 'Blick drehen', ['in Schritten', 'fliessend'], ['steps', 'smooth']],
  ['follow', 'Velo dreht den Blick', ['fliessend', 'in Schritten'], ['smooth', 'steps']],
  ['edge', 'Rand abdunkeln', ['aus', 'leicht', 'stark'], [0, 1, 2]],
  ['picture', 'Bild', ['flüssiger', 'ausgewogen', 'schöner'], ['fluent', 'balanced', 'rich']],
  ['sound', 'Ton', ['ein', 'aus'], [true, false]],
];

function fits(cells) {
  for (const c of cells) {
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= PAPER.w && c.y + c.h <= PAPER.h, `${c.text} leaves the paper`);
    assert.ok(c.h >= 70, `${c.text} is ${c.h} high`);
    assert.ok(!c.text.includes('ß'));
    assert.equal(hit(cells, (c.x + c.w / 2) / PAPER.w, (c.y + c.h / 2) / PAPER.h), c);
  }
  for (const [i, a] of cells.entries()) for (const b of cells.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.text} overlaps ${b.text}`);
}

test('parse drops what it does not know', () => {
  for (const text of [null, '', '{', '[]', 'null', '7', '"x"', '{"traffic":7,"edge":"x","foo":1}', '{"sound":"true","people":0,"__proto__":1,"toString":1}']) assert.deepEqual(parse(text), {}, String(text));
  assert.deepEqual(parse(JSON.stringify(full)), full);
  assert.deepEqual(parse(JSON.stringify(now)), now);
  assert.deepEqual(parse('{"season":"winter","hour":"noon"}'), { season: 'winter' });
});

test('defaults', () => assert.deepEqual(DEFAULTS, { traffic: 2, people: 2, look: 'steps', follow: 'smooth', edge: 1, picture: 'balanced', sound: true }));

test('every row of the settings is there with its words, and sets its value', () => {
  const cells = layout(now, 'choices');
  for (const word of ['Welt', 'Leben', 'Fahrt', 'Bild', 'Ton']) assert.equal(cells.filter(c => !c.set && !c.deed && c.text === word).length, 1, word);
  for (const [key, label, words, values] of ROWS) {
    const row = cells.filter(c => c.group === key);
    assert.deepEqual(row.map(c => c.text), words, key);
    assert.deepEqual(row.map(c => c.set), values.map(v => ({ [key]: v })), key);
    assert.ok(cells.some(c => !c.set && !c.deed && c.text === label && c.y <= row[0].y && c.y + c.h >= row[0].y + row[0].h), label);
  }
  assert.deepEqual(cells.filter(c => c.deed).map(c => [c.text, c.deed]), [['Weiterfahren', 'close'], ['Zurück auf die Strasse', 'road'], ['Hilfe', 'help'], ['3D-Brille verlassen', 'leave']]);
  assert.ok(cells.filter(c => c.deed).every(c => !c.group && !c.set));
});

test('exactly the chosen cell of each group is on', () => {
  for (const chosen of [now, full]) {
    const cells = layout(chosen, 'choices');
    for (const [key] of ROWS) assert.deepEqual(cells.filter(c => c.group === key && c.on).map(c => c.set[key]), [chosen[key]], key);
  }
});

test('both pages fit on the paper; between cells nothing is hit', () => {
  for (const page of ['choices', 'help']) {
    const cells = layout(now, page); fits(cells);
    assert.equal(hit(cells, 0, 0), null);
    assert.equal(hit(cells, 1, 1), null);
  }
  const [a, b] = layout(now, 'choices').filter(c => c.group === 'hour');
  assert.equal(hit(layout(now, 'choices'), (a.x + a.w + b.x) / 2 / PAPER.w, (a.y + a.h / 2) / PAPER.h), null);
});

test('help explains the controls and leads back', () => {
  const cells = layout(now, 'help');
  assert.deepEqual(cells.map(c => c.text), ['Linker Stick: nach vorn fahren, zur Seite lenken, zurück bremsen', 'ganz nach vorn: schneller', 'Rechter Stick: Blick drehen', 'Rechter Abzug: hüpfen',
    'X: klingeln', 'Y: Blick geradeaus', 'B: Einstellungen', 'Wird dir unwohl: anhalten und die Brille abnehmen.', 'Zurück']);
  assert.deepEqual(cells.filter(c => c.deed).map(c => c.deed), ['back']);
});
