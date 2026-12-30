/** What the headset mode keeps from one start of the page to the next: the level reached last, and how often in a row the graphics card gave up. */
export interface Memory {
  /** From 1, as in ?level. */
  level: number;
  /** Pictures lost in a row, each during a session. */
  lost: number;
  /** When the last of them was lost, in milliseconds as Date.now() gives them; only there if one was. */
  when?: number;
}
/** The first start of all: the second lightest level. */
const FIRST: Memory = { level: 2, lost: 0 };
/** Seconds of riding that end in order and so forget the losses; losses in a row after which only the game without glasses is offered. */
export const SOUND = 60; const LAST = 2;
/** Milliseconds after which a loss no longer counts. Otherwise there would be no way back: the losses are forgotten by riding with the glasses, and their button is gone. */
const DAY = 24 * 3600 * 1000;

/** Without losses that are too old, or of a time that cannot be. The level stays. */
const recent = ({ level, lost, when }: Memory, now: number): Memory => lost > 0 && typeof when === 'number' && when <= now && now - when <= DAY ? { level, lost, when } : { level, lost: 0 };

/** As it was stored; anything else is a first start. `most`: the highest level. */
export function parse(text: string | null, most: number, now: number): Memory {
  try {
    const { level, lost, when } = JSON.parse(text ?? '') as Memory;
    if (Number.isInteger(level) && level >= 1 && level <= most && Number.isInteger(lost) && lost >= 0) return recent({ level, lost, when }, now);
  } catch { /* nothing there, or rubbish */ }
  return { ...FIRST };
}
/** The picture was lost at this level: the next start begins one lower. */
export const fell = (m: Memory, level: number, now: number): Memory => ({ level: Math.max(1, level - 1), lost: recent(m, now).lost + 1, when: now });
/** The session ended in order at this level, after so many seconds of riding. */
export const ended = (m: Memory, level: number, seconds: number): Memory => seconds >= SOUND ? { level, lost: 0 } : { ...m, level };
export const hopeless = (m: Memory) => m.lost >= LAST;

/** The address of the game without glasses, at this place if there is one. `flat` alone does not do: `vr` beside it wins. */
export function flat(href: string, at?: { x: number; z: number; h: number }): string {
  const url = new URL(href), q = url.searchParams; q.delete('vr'); q.set('flat', '');
  if (at) { q.set('x', at.x.toFixed(1)); q.set('z', at.z.toFixed(1)); q.set('h', at.h.toFixed(2)); }
  return url.href;
}
