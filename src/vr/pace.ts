/** Which level of detail the headset can afford, told once a second how many pictures it showed. */
export type Picture = 'fluent' | 'balanced' | 'rich';
/** Below low the town gets plainer, from high on richer, never beyond the level most. */
export const AIMS: Record<Picture, { low: number; high: number; most: number }> = {
  fluent: { low: 64, high: 71, most: 2 }, balanced: { low: 47, high: 62, most: 3 }, rich: { low: 38, high: 50, most: 3 },
};
/** Seconds: bad in a row to go down, good in a row to go up, not counted after a change; a level that failed within TRIAL is barred for BAR. */
const BAD = 2, GOOD = 10, SETTLE = 3, TRIAL = 60, BAR = 300;

export class Pace {
  level: number;
  private time = 0; private wait = 0; private bad = 0; private good = 0;
  private since = 0; // when this level was climbed to; a level one falls to is not on trial
  private barred: number[] = []; // until when, for each level

  constructor(level: number) { this.level = level; }

  /** One measured second with `rate` pictures; returns the level. */
  second(rate: number, picture: Picture): number {
    const { low, high, most } = AIMS[picture];
    this.time++;
    if (this.level > most) return this.change(most, -Infinity);
    if (this.wait > 0) { this.wait--; return this.level; }
    this.bad = rate < low ? this.bad + 1 : 0; this.good = rate >= high ? this.good + 1 : 0;
    if (this.bad >= BAD && this.level > 0) {
      if (this.time - this.since <= TRIAL) this.barred[this.level] = this.time + BAR;
      return this.change(this.level - 1, -Infinity);
    }
    if (this.good >= GOOD && this.level < most && !(this.barred[this.level + 1] > this.time)) return this.change(this.level + 1, this.time);
    return this.level;
  }

  private change(level: number, since: number) {
    this.level = level; this.since = since; this.wait = SETTLE; this.bad = this.good = 0;
    return level;
  }
}
