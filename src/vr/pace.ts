/** Which level of detail the headset can afford, told once a second how many pictures it showed. */
export type Picture = 'fluent' | 'balanced' | 'rich';
/** Below low the town gets plainer, from high on richer, never beyond the level most. */
export const AIMS: Record<Picture, { low: number; high: number; most: number }> = {
  fluent: { low: 64, high: 71, most: 2 }, balanced: { low: 47, high: 62, most: 3 }, rich: { low: 38, high: 50, most: 3 },
};
/** Seconds: bad in a row to go down, good in a row to go up, not counted at the start and after a change; a level that failed within TRIAL is barred for BAR. */
const BAD = 2, GOOD = 10, SETTLE = 3, TRIAL = 60, BAR = 300;
/** Seconds between two pictures beyond which nobody has asked for one: the glasses were off, or the headset showed its own menu. */
const GAP = 1;

export class Pace {
  level: number;
  /** Pictures a second in the last full second. */
  rate = 0;
  /** Seconds of riding so far. */
  rode = 0; private length = 0; private count = 0;
  private time = 0; private wait = SETTLE; private bad = 0; private good = 0;
  private since = -Infinity; // when this level was climbed to; one started on or fallen to is not on trial
  private barred: number[] = []; // until when, for each level
  private picture: Picture | null = null;

  private top: number;
  /** The highest level whose shaders are there. It may be raised at any time. */
  limit: number;
  /** One level more would hold, only its shaders are not there: something for the next start. Over with the next change. */
  more: boolean;

  /** `top`: never beyond this level, whatever the aim allows. Whoever comes with a level above `limit` keeps the claim to more. */
  constructor(level: number, top = Infinity, limit = Infinity) { this.level = Math.min(level, limit); this.more = level > limit; this.top = top; this.limit = limit; }

  /**
   * Every picture, `real` seconds after the one before; true when another second is full. What is not riding, a game that waits or fetches a part of the town and a gap without pictures,
   * says nothing about the level: the second that was begun is dropped, and as after a change the next SETTLE do not count.
   */
  frame(real: number, riding: boolean): boolean {
    if (!riding || real > GAP) { this.length = this.count = 0; this.wait = SETTLE; return false; }
    this.length += real; this.count++; if (this.length < 1) return false;
    this.rate = this.count / this.length; this.rode += this.length; this.length = this.count = 0; return true;
  }

  /** One measured second with `rate` pictures; returns the level. */
  second(rate: number, picture: Picture): number {
    const { low, high } = AIMS[picture], most = Math.min(AIMS[picture].most, this.top);
    this.time++;
    if (picture !== this.picture) { if (this.picture) this.more = false; this.picture = picture; this.barred = []; this.bad = this.good = 0; } // another aim: what failed may hold now
    if (this.level > most) return this.change(most, -Infinity);
    if (this.wait > 0) { this.wait--; return this.level; }
    this.bad = rate < low ? this.bad + 1 : 0; this.good = rate >= high ? this.good + 1 : 0;
    if (this.bad >= BAD && this.level > 0) {
      if (this.time - this.since <= TRIAL) this.barred[this.level] = this.time + BAR;
      return this.change(this.level - 1, -Infinity);
    }
    if (this.good >= GOOD && this.level < most && !(this.barred[this.level + 1] > this.time)) { if (this.level < this.limit) return this.change(this.level + 1, this.time); this.more = true; }
    return this.level;
  }

  private change(level: number, since: number) {
    this.level = level; this.since = since; this.wait = SETTLE; this.bad = this.good = 0; this.more = false;
    return level;
  }
}
