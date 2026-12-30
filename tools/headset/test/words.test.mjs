import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Lessons, lines } from '../../../src/vr/words.ts';

const facts = (o = {}) => ({ act: null, street: 'Baslerstrasse', speed: 5, found: 3, all: 12, note: null, controllers: true, lesson: null, info: null, ...o });
const texts = o => lines(facts(o)).map(l => l.text);
const none = { rode: false, looked: false, opened: false };

test('street, speed in whole km/h, firs', () => {
  assert.deepEqual(texts(), ['Baslerstrasse', '18 km/h', 'Goldene Tannen: 3 / 12']);
  assert.equal(texts({ speed: -0.6 })[1], '2 km/h');
});

test('without controllers that comes first', () => {
  const [first] = lines(facts({ controllers: false, act: 'Zurück auf die Strasse' }));
  assert.deepEqual([first.text, first.tone], ['Bitte die Controller nehmen', 'warn']);
});

test('the action for A in the largest size', () => {
  const all = lines(facts({ act: 'Zurück auf die Strasse', note: { title: 'Probe', text: 'Text' }, lesson: 0, info: '72/s', controllers: false }));
  const act = all.find(l => l.text === 'A Zurück auf die Strasse');
  assert.ok(all.every(l => l === act || l.size < act.size));
});

test('a note comes before street and speed, long texts are broken', () => {
  assert.deepEqual(texts({ note: { title: 'Probe', text: 'Text' } }).slice(0, 4), ['Probe', 'Text', 'Baslerstrasse', '18 km/h']);
  const text = 'Du hast eine goldene Tanne gefunden, weiter so, noch neun sind irgendwo in Olten und Trimbach versteckt. Donaudampfschifffahrtsgesellschaftskapitänswitwe';
  const out = texts({ note: { title: 'Gold', text } }), body = out.slice(1, out.indexOf('Baslerstrasse'));
  assert.ok(body.length > 3 && body.every(t => t.length > 0 && t.length <= 34), body.join('|'));
  assert.equal(body.join('').replaceAll(' ', ''), text.replaceAll(' ', ''));
});

test('lessons and info stand there only when asked for', () => {
  const lesson = n => texts({ lesson: n }).slice(3).join(' ');
  assert.equal(lesson(0), 'Linker Stick: nach vorn fahren, zur Seite lenken, zurück bremsen');
  assert.equal(lesson(1), 'Rechter Stick: Blick drehen');
  assert.equal(lesson(2), 'B: Karte und Einstellungen');
  assert.equal(texts({ info: '72 Bilder' }).at(-1), '72 Bilder');
  assert.equal(texts().length, 3);
  assert.ok(lines(facts({ lesson: 0 })).every(l => !l.text.includes('ß') && l.text.length <= 34));
});

test('each lesson goes when done once', () => {
  const l = new Lessons();
  assert.equal(l.now, 0);
  l.update(1, none); assert.equal(l.now, 0);
  l.update(1, { ...none, rode: true }); assert.equal(l.now, 1);
  l.update(1, { ...none, rode: true }); assert.equal(l.now, 1);
  l.update(1, { ...none, looked: true }); assert.equal(l.now, 2);
  l.update(1, { ...none, opened: true }); assert.equal(l.now, null);
});

test('what was done before its turn is skipped', () => {
  const l = new Lessons();
  l.update(1, { ...none, looked: true }); assert.equal(l.now, 0);
  l.update(1, { ...none, rode: true }); assert.equal(l.now, 2);
});

test('all lessons are over after 60 seconds', () => {
  const l = new Lessons();
  l.update(59.9, none); assert.equal(l.now, 0);
  l.update(0.1, none); assert.equal(l.now, null);
});
