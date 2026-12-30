/** What the headset mode keeps from one start of the page to the next: the level reached last, and how often in a row the graphics card gave up. */
export interface Memory {
  /** From 1, as in ?level. */
  level: number;
  /** Pictures lost in a row, each during a session. */
  lost: number;
  /** After a loss, for a day: the highest level allowed, one below the one that was lost, and the time of the loss as Date.now() gives it. */
  top?: number; when?: number;
}
/** The first start of all: the second lightest level. */
const FIRST: Memory = { level: 2, lost: 0 };
/** Seconds of riding that end in order, after which the next loss is not one in a row; losses in a row after which only the game without glasses is offered. */
const SOUND = 60, LAST = 2;
/** Milliseconds after which a loss no longer counts; the light town of src/device.ts lasts as long. Otherwise there would be no way back: the button of the glasses is gone after the second. */
const DAY = 24 * 3600 * 1000;

/** Without a loss that is too old, or of a time or limit that cannot be. The level stays. */
function recent({ level, lost, top, when }: Memory, now: number): Memory {
  return Number.isInteger(top) && top! >= 1 && typeof when === 'number' && when <= now && now - when <= DAY ? { level: Math.min(level, top!), lost, top, when } : { level, lost: 0 };
}
/** As it was stored; anything else is a first start. `most`: the highest level. */
export function parse(text: string | null, most: number, now: number): Memory {
  try {
    const { level, lost, top, when } = JSON.parse(text ?? '') as Memory;
    if (Number.isInteger(level) && level >= 1 && level <= most && Number.isInteger(lost) && lost >= 0) return recent({ level, lost, top, when }, now);
  } catch { /* nothing there, or rubbish */ }
  return { ...FIRST };
}
/** The picture was lost at this level: the next start begins one lower, and does not climb back. */
export function fell(m: Memory, level: number, now: number): Memory { const top = Math.max(1, level - 1); return { level: top, lost: recent(m, now).lost + 1, top, when: now }; }
/** The session ended in order at this level, after so many seconds of riding. Limit and light town stay: a good ride with them says nothing about one without. */
export const ended = (m: Memory, level: number, seconds: number): Memory => ({ ...m, level, lost: seconds >= SOUND ? 0 : m.lost });
export const hopeless = (m: Memory) => m.lost >= LAST;

/** The address of the game without glasses, at this place if there is one. `flat` alone does not do: `vr` beside it wins. And a headset may pass for a computer, which gets the heaviest town: so the phone's is named. */
export function flat(href: string, at?: { x: number; z: number; h: number }): string {
  const url = new URL(href), q = url.searchParams; q.delete('vr'); q.set('flat', ''); q.set('q', 'phone');
  if (at) { q.set('x', at.x.toFixed(1)); q.set('z', at.z.toFixed(1)); q.set('h', at.h.toFixed(2)); }
  return url.href;
}
