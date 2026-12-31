/** The flight of the rocket from the trampoline as a timeline: how high, how much cloud, where one looks. It draws nothing and knows
 * nothing of the game, so that it can be checked on its own (tools/rocket/test/path.test.mjs). No imports. */
const { atan, exp, log, max, min, sin, tan, PI } = Math;
const smooth = (a: number, b: number, x: number) => { const s = min(1, max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };

export interface Moment {
  above: boolean;   // the Earth is drawn, not the town
  high: number;     // metres above the mat
  cloud: number;    // 0 to 1, at 1 nothing is seen of what lies below
  down: number;     // 0: the view of the game, 1: straight down
  lift: number;     // metres by which one's own body is above the mat, Infinity: not drawn
  wind: number;     // m/s for sound.update
  over: boolean;
}

/** Metres at which the town changes to the Earth, in the closed cloud, and at which the clouds have opened far enough for the Earth to be seen well;
 * seconds during which nobody can skip. */
export const TOP = 1500, LOW = 160_000, DEAF = 1.5;
/** Kilometres at which the slices of the cloud lie (src/rocket-cloud.ts), from its torn underside to its top, and how much of a slice is seen by its
 * distance, as a share of the height of the eye. A slice shrinks faster than the ground, by just the inverse of that share: nearer than the first
 * number it would only flicker. */
export const SLICES = [0.5, 0.63, 0.76, 0.89, 1.02, 1.15], NEAR = [0.2, 0.6] as const;
/** Metres of radius of the Earth. */
const EARTH = 6371e3;

/** Metres at which the ball takes 0.35 of the shorter side; `fov` upright in degrees. */
export function ballHeight(fov: number, aspect: number): number {
  const half = atan(0.35 * min(1, aspect) * tan(fov * PI / 360));
  return EARTH / sin(half) - EARTH;
}

/** Seconds of the stages: up over the town, through the clouds, up to the ball, stillness, down to the clouds, through them, down to the mat. */
const RISE = 2.3, PASS = 1.05, OUT = 3.2, STILL = 1.1, BACK = 2.35, DIP = 0.95, FALL = 1.5;
const IN = RISE + PASS, BALL = IN + OUT, TURN = BALL + STILL, SINK = TURN + BACK, DROP = SINK + DIP, END = DROP + FALL;
/** A skip: seconds until one stands on the mat. */
const HURRY = 1.6;

/** The whole flight is told in the logarithm of the height, from 0 on the mat: what is seen below shrinks by its slope, so an even slope is an even zoom.
 * SOFT metres are added, for a slow start on the mat; at TOP it is 5. */
const SOFT = TOP / (exp(5) - 1), scale = (high: number) => log(1 + high / SOFT), metres = (l: number) => SOFT * (exp(l) - 1);
const FIVE = 5, WIDE = scale(LOW), EASE = 2.2;
/** From `a` to `b` within `T` seconds, leaving at the speed `v` and arriving at `w`: nowhere does the speed jump. */
function bend(a: number, b: number, v: number, w: number, T: number, t: number): number {
  const s = min(1, max(0, t / T)), q = s * s, c = q * s;
  return a * (2 * c - 3 * q + 1) + b * (3 * q - 2 * c) + T * (v * (c - 2 * q + s) + w * (c - q));
}

export class Path {
  private time = 0;
  /** Set by a skip: its own seconds, and logarithm of the height and its slope at that moment. */
  private hurry: { time: number; from: number; slope: number } | undefined;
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

  /** False during the first DEAF seconds and when one is down as soon without it. */
  skip(): boolean {
    const t = this.time; if (t < DEAF - 1e-9 || this.hurry || END - t <= HURRY) return false;
    // Whoever still rises is turned round, not thrown back.
    this.hurry = { time: 0, from: this.along(t), slope: (this.along(t + 1e-4) - this.along(t - 1e-4)) / 2e-4 };
    return true;
  }

  /** The logarithm of the height at the second t of a flight without a skip. */
  private along(t: number): number {
    const top = scale(this.ball), far = top - WIDE;
    return t < RISE ? FIVE * t / RISE
      : t < IN ? bend(FIVE, WIDE, FIVE / RISE, EASE * far / OUT, PASS, t - RISE)
      : t < BALL ? top - far * (1 - (t - IN) / OUT) ** EASE
      : t < TURN ? top
      : t < SINK ? top - far * ((t - TURN) / BACK) ** EASE
      : t < DROP ? bend(WIDE, FIVE, -EASE * far / BACK, -FIVE / FALL, DIP, t - SINK)
      : FIVE * max(0, END - t) / FALL;
  }

  private moment(): Moment {
    const t = this.time, h = this.hurry; let left = h ? HURRY - h.time : END - t;
    // The last steps add up to a hair less than the whole.
    const over = left < 1e-9; if (over) left = 0;
    const high = over ? 0 : !h && t >= BALL && t < TURN ? this.ball : min(this.ball, metres(h ? bend(h.from, 0, h.slope, -FIVE / FALL, HURRY, h.time) : this.along(t)));
    const above = high > TOP;
    // Seconds since the start, a skip aside, and seconds left: the view turns down and back, the body rises off the mat and comes back to it.
    const since = h ? END : t, near = min(since, left);
    return {
      above, high, over,
      cloud: smooth(600, 1300, high) * (1 - smooth(log(8e3), log(1500e3), log(high + 1))),
      // After a skip one falls faster: the view waits until the last shreds of cloud, which are drawn straight down, are behind.
      down: smooth(0.3, 0.9, since) * smooth(0, h ? 0.5 : 0.6, left),
      lift: near < 0.3 ? 90 * near * near : Infinity,
      wind: above ? 12 * (1 - smooth(160e3, 1500e3, high)) : 12 * smooth(0, 200, high),
    };
  }
}
