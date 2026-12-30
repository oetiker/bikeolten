/** The flight of the rocket from the trampoline as a timeline: how high, how much cloud, where one looks. It draws nothing and knows
 * nothing of the game, so that it can be checked on its own (tools/rocket/test/path.test.mjs). No imports. */
const { atan, exp, log, max, min, sin, tan, PI } = Math;
const smooth = (a: number, b: number, x: number) => { const s = min(1, max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };

export interface Moment {
  above: boolean;   // the Earth is drawn, not the town
  high: number;     // metres above the mat
  cloud: number;    // 0 to 1
  down: number;     // 0: the view of the game, 1: straight down
  lift: number;     // metres by which one's own body is above the mat, Infinity: not drawn
  wind: number;     // m/s for sound.update
  over: boolean;
}

/** Metres at which the town changes to the Earth, in the cloud, and at which the Earth begins; seconds during which nobody can skip. */
export const TOP = 1500, LOW = 160_000, DEAF = 1.5;
/** Metres of radius of the Earth. */
const EARTH = 6371e3;

/** Metres at which the ball takes 0.35 of the shorter side; `fov` upright in degrees. */
export function ballHeight(fov: number, aspect: number): number {
  const half = atan(0.35 * min(1, aspect) * tan(fov * PI / 360));
  return EARTH / sin(half) - EARTH;
}

/** Seconds of the stages: up over the town, in the cloud, up to the ball, stillness, down to the cloud, in the cloud, down to the mat. */
const RISE = 2.4, PASS = 0.15, OUT = 3.6, STILL = 1.2, BACK = 2.6, DIP = 0.1, FALL = 1.5;
const IN = RISE + PASS, BALL = IN + OUT, TURN = BALL + STILL, SINK = TURN + BACK, DROP = SINK + DIP, END = DROP + FALL;
/** A skip from above the clouds: seconds until the cloud has closed, until the height is down at LOW, and for the last stage after that. */
const CLOSE = 0.35, FASTFALL = 0.5, FASTLAST = 1.1;

/** Metres over the town at the share s of the way up to the cloud: slow at the mat, ever faster. */
const town = (s: number) => TOP * (exp(5 * s) - 1) / (exp(5) - 1);
/** From `a` to `b` metres along the logarithm: every tenfold takes the same time. The ends exactly. */
const between = (a: number, b: number, s: number) => s <= 0 ? a : s >= 1 ? b : exp(log(a) + (log(b) - log(a)) * s);

export class Path {
  private time = 0;
  /** Set by a skip from above the clouds: its own seconds, and height and cloud at the moment of it. */
  private hurry: { time: number; high: number; cloud: number } | undefined;
  private now: Moment;
  private ball: number;

  constructor(ball: number) { this.ball = ball; this.now = this.moment(); }

  step(dt: number): Moment {
    if (this.hurry) this.hurry.time += dt; else this.time += dt;
    const was = this.now.above, next = this.moment();
    // Town and Earth change only unseen, however long the step was.
    if (next.above !== was) next.cloud = 1;
    return this.now = next;
  }

  /** False during the first DEAF seconds and when one is on the way down below the clouds already. */
  skip(): boolean {
    const { above, high, cloud } = this.now;
    if (this.time < DEAF - 1e-9 || this.hurry || !above && this.time > IN) return false;
    if (above) this.hurry = { time: 0, high, cloud };
    // Still over the town: straight into the last stage, at the moment at which it is as high as one is now.
    else this.time = DROP + FALL * (1 - log(1 + high / TOP * (exp(5) - 1)) / 5);
    return true;
  }

  /** What there is at the present time; the clouds by height, but for the two short stages in them. */
  private moment(): Moment {
    const t = this.time, h = this.hurry;
    let above = false, high = 0, left = END - t;
    if (h) {
      left = FASTFALL + FASTLAST - h.time;
      if (h.time < FASTFALL) { above = true; high = between(h.high, LOW, smooth(0, FASTFALL, h.time)); }
      else high = town(max(0, left) / FASTLAST);
    } else if (t < RISE) high = town(t / RISE);
    else if (t < IN) { above = t >= RISE + PASS / 2; high = above ? LOW : TOP; }
    else if (t < BALL) { above = true; high = between(LOW, this.ball, 1 - (1 - (t - IN) / OUT) ** 2.2); }
    else if (t < TURN) { above = true; high = this.ball; }
    else if (t < SINK) { above = true; high = between(this.ball, LOW, ((t - TURN) / BACK) ** 2.2); }
    else if (t < DROP) { above = t < SINK + DIP / 2; high = above ? LOW : TOP; }
    else high = town(max(0, left) / FALL);
    // The last steps add up to a hair less than the whole.
    const over = left < 1e-9; if (over) { left = 0; high = 0; }

    let cloud = above ? 1 - smooth(170e3, 300e3, high) : smooth(700, 1400, high);
    if (h && above) cloud = max(cloud, h.cloud + (1 - h.cloud) * min(1, h.time / CLOSE));
    // Seconds since the start, a skip aside, and seconds left: the view turns down and back, the body rises off the mat and comes back to it.
    const since = h ? END : t, near = min(since, left);
    return {
      above, high, cloud, over,
      down: smooth(0.3, 0.9, since) * smooth(0, 0.6, left),
      lift: near < 0.3 ? 90 * near * near : Infinity,
      wind: above ? 12 * (1 - smooth(160e3, 1500e3, high)) : 12 * smooth(0, 200, high),
    };
  }
}
