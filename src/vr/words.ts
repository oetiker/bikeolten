/** What stands on the board above the handlebar. */
export interface Facts { act: string | null; street: string; speed: number; found: number; all: number; note: { title: string; text: string } | null; controllers: boolean; lesson: 0 | 1 | 2 | null; info: string | null } // speed: m/s
export interface Line { text: string; size: number; tone: 'plain' | 'gold' | 'warn' }

const LESSONS = ['Linker Stick: nach vorn fahren, zur Seite lenken, zurück bremsen', 'Rechter Stick: Blick drehen', 'B: Karte und Einstellungen'];
/** At most 34 characters a line, broken at spaces; a longer word is cut. */
const broken = (text: string) => text.replace(/\s+/g, ' ').match(/\S.{0,33}(?= |$)|\S{34}/g) ?? [];

export function lines(f: Facts): Line[] {
  const out: Line[] = [], add = (text: string, size: number, tone: Line['tone'] = 'plain') => out.push({ text, size, tone });
  if (!f.controllers) add('Bitte die Controller nehmen', 48, 'warn');
  if (f.act !== null) add(`A ${f.act}`, 64);
  if (f.note) { for (const t of broken(f.note.title)) add(t, 44, 'gold'); for (const t of broken(f.note.text)) add(t, 36); }
  add(f.street, 44);
  add(`${Math.round(Math.abs(f.speed) * 3.6)} km/h`, 40);
  add(`Goldene Tannen: ${f.found} / ${f.all}`, 40, 'gold');
  if (f.lesson !== null) for (const t of broken(LESSONS[f.lesson])) add(t, 36, 'gold');
  if (f.info !== null) add(f.info, 28);
  return out;
}

/** The first minute: the left stick, the right stick, B, one after the other, each until it was used once. */
export class Lessons {
  now: 0 | 1 | 2 | null = 0;
  private time = 0; private done = [false, false, false];

  /** `did`: what was done since the last call. */
  update(dt: number, did: { rode: boolean; looked: boolean; opened: boolean }) {
    this.time += dt;
    [did.rode, did.looked, did.opened].forEach((d, i) => { if (d) this.done[i] = true; });
    const next = this.done.indexOf(false);
    this.now = this.time >= 60 || next < 0 ? null : next as 0 | 1 | 2;
  }
}
