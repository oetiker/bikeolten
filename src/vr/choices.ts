/** The settings of the headset mode: what can be chosen, how it is stored, and where it stands on the menu. */
import type { Picture } from './pace';

export interface Choices { hour: 'Morgen' | 'Tag' | 'Abend' | 'Nacht'; season: 'spring' | 'summer' | 'autumn' | 'winter'; mist: boolean; snow: boolean; traffic: 0 | 1 | 2; people: 1 | 2; look: 'steps' | 'smooth'; follow: 'smooth' | 'steps'; edge: 0 | 1 | 2; picture: Picture; sound: boolean }
/** Hour, season, mist and snow have no default here: they are as the game has them. */
export const DEFAULTS: Pick<Choices, 'traffic' | 'people' | 'look' | 'follow' | 'edge' | 'picture' | 'sound'> = { traffic: 2, people: 2, look: 'steps', follow: 'smooth', edge: 1, picture: 'balanced', sound: true };

type Key = keyof Choices;
type Options<K extends Key> = [word: string, value: Choices[K]][];
type Row = { [K in Key]: { key: K; area: string; label: string; options: Options<K> } }[Key];
/** The rows of the menu, in their order; rows of one area share its heading. */
const ROWS: Row[] = [
  { key: 'hour', area: 'Welt', label: 'Tageszeit', options: [['Morgen', 'Morgen'], ['Tag', 'Tag'], ['Abend', 'Abend'], ['Nacht', 'Nacht']] },
  { key: 'season', area: 'Welt', label: 'Jahreszeit', options: [['Frühling', 'spring'], ['Sommer', 'summer'], ['Herbst', 'autumn'], ['Winter', 'winter']] },
  { key: 'mist', area: 'Welt', label: 'Wetter', options: [['klar', false], ['Nebel', true]] },
  { key: 'snow', area: 'Welt', label: 'Schnee', options: [['ein', true], ['aus', false]] },
  { key: 'traffic', area: 'Leben', label: 'Verkehr', options: [['keiner', 0], ['wenig', 1], ['normal', 2]] },
  { key: 'people', area: 'Leben', label: 'Leute', options: [['wenige', 1], ['normal', 2]] },
  { key: 'look', area: 'Fahrt', label: 'Blick drehen', options: [['in Schritten', 'steps'], ['fliessend', 'smooth']] },
  { key: 'follow', area: 'Fahrt', label: 'Velo dreht den Blick', options: [['fliessend', 'smooth'], ['in Schritten', 'steps']] },
  { key: 'edge', area: 'Fahrt', label: 'Rand abdunkeln', options: [['aus', 0], ['leicht', 1], ['stark', 2]] },
  { key: 'picture', area: 'Bild', label: '', options: [['flüssiger', 'fluent'], ['ausgewogen', 'balanced'], ['schöner', 'rich']] },
  { key: 'sound', area: 'Ton', label: '', options: [['ein', true], ['aus', false]] },
];

/** From the stored text; whatever is not one of the choices above is dropped. */
export function parse(text: string | null): Partial<Choices> {
  let stored: unknown; try { stored = JSON.parse(text ?? ''); } catch { return {}; }
  const out: Record<string, unknown> = {};
  for (const { key, options } of ROWS) {
    const value = (stored as Partial<Choices> | null)?.[key];
    if (options.some(o => o[1] === value)) out[key] = value;
  }
  return out;
}

export type Page = 'map' | 'choices' | 'help';
export type Deed = 'close' | 'road' | 'help' | 'leave' | 'back' | 'map' | 'settings' | 'me' | 'whole';
export interface Cell { x: number; y: number; w: number; h: number; text: string; group?: string; on?: boolean; set?: Partial<Choices>; deed?: Deed }
/** The size of the menu in its own units; the board draws it at any size. */
export const PAPER = { w: 1280, h: 960 } as const;
/** The window of the map on its page; its line and its ways out stand below. */
export const MAP = { x: 10, y: 10, w: 1260, h: 783 } as const;

/** Height of a row and the space between rows and cells. */
const HIGH = 72, GAP = 7, EDGE = 10;
const top = (row: number) => EDGE + row * (HIGH + GAP);
/** `cells` side by side, sharing the width from x to the right edge. */
function across(row: number, x: number, cells: Omit<Cell, 'x' | 'y' | 'w' | 'h'>[]): Cell[] {
  const w = (PAPER.w - EDGE - x - (cells.length - 1) * GAP) / cells.length;
  return cells.map((c, i) => ({ x: x + i * (w + GAP), y: top(row), w, h: HIGH, ...c }));
}

const HELP = ['Linker Stick: nach vorn fahren, zur Seite lenken, zurück bremsen', 'ganz nach vorn: schneller', 'Rechter Stick: Blick drehen', 'Rechter Abzug: hüpfen',
  'X: klingeln', 'Y: Blick geradeaus', 'B: Karte und Einstellungen', 'Wird dir unwohl: anhalten und die Brille abnehmen.'];

export function layout(now: Choices, page: Page): Cell[] {
  if (page === 'map') return [...across(10, EDGE, [{ text: 'Abzug: hinspringen. Halten und ziehen: verschieben. Stick: vergrössern.' }]),
    ...across(11, EDGE, [{ text: 'Weiterfahren', deed: 'close' }, { text: 'Zu mir', deed: 'me' }, { text: 'Ganze Karte', deed: 'whole' }, { text: 'Einstellungen', deed: 'settings' }])];
  if (page === 'help') return [...HELP.flatMap((text, i) => across(i, EDGE, [{ text }])), 
    // Over the headings of the settings and no wider: a second pull there hits nothing that would be stored.
    { x: EDGE, y: top(HELP.length + 1), w: 366, h: HIGH, text: 'Zurück', deed: 'back' }];
  const cells: Cell[] = [], plain = (x: number, w: number, row: number, rows: number, text: string) => cells.push({ x, y: top(row), w, h: rows * (HIGH + GAP) - GAP, text });
  ROWS.forEach(({ key, area, label, options }, row) => {
    if (ROWS[row - 1]?.area !== area) plain(EDGE, 130, row, ROWS.filter(r => r.area === area).length, area);
    if (label) plain(147, 366, row, 1, label);
    cells.push(...across(row, 520, options.map(([text, value]) => ({ text, group: key, on: now[key] === value, set: { [key]: value } }))));
  });
  // The last row: as wide as the words need. 'Karte' and 'Hilfe' lie where 'Einstellungen' is on the page of the map: a second pull there must neither leave the headset nor jump.
  let x: number = EDGE; const last: [text: string, deed: Deed, share: number][] = [['Weiterfahren', 'close', 0.185], ['3D-Brille verlassen', 'leave', 0.265], ['Zurück auf die Strasse', 'road', 0.309], ['Hilfe', 'help', 0.08], ['Karte', 'map', 0.161]];
  for (const [text, deed, share] of last) { const w = (PAPER.w - 2 * EDGE - (last.length - 1) * GAP) * share; cells.push({ x, y: top(ROWS.length), w, h: HIGH, text, deed }); x += w + GAP; }
  return cells;
}

/** The cell at u, v from 0 to 1, from the top left. */
export function hit(cells: Cell[], u: number, v: number): Cell | null {
  const x = u * PAPER.w, y = v * PAPER.h;
  return cells.find(c => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) ?? null;
}
