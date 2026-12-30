/** The trampolines in the ground of the playground (src/saeli-numbers.ts): how they throw whoever comes down on them, on a bike or on foot. */
import type { Controls } from './bike';
import { JUMP, JUMPS } from './saeli-numbers';

const { abs, min, max, sin, hypot, PI } = Math;
const [X0, X1, Z0, Z1] = [min(...JUMPS.map(p => p[0])) - JUMP, max(...JUMPS.map(p => p[0])) + JUMP, min(...JUMPS.map(p => p[1])) - JUMP, max(...JUMPS.map(p => p[1])) + JUMP];
const onMat = (x: number, z: number) => x > X0 && x < X1 && z > Z0 && z < Z1 && JUMPS.some(p => hypot(x - p[0], z - p[1]) < JUMP);

/** m/s: what a jump at the right moment adds; share that is left without one; below `calm` the mat comes to rest. */
const PUSH = 1.5, KEEP = 0.8, CALM = 1.7;
/** Seconds for which a jump counts that was asked for before the mat throws. */
const EARLY = 0.3;

export class Spring {
  /** m/s upwards at most: 2.7 m high. The headset wants less. */
  most = 8;
  /** Asked at every throw with the number of throws in a row; true: this one goes to space, and the mat gives only a short bounce for afterwards. */
  thrown: (row: number) => boolean = () => false;
  /** Throws since the last pause on the ground; -Infinity after one to space, so that nothing more is asked before such a pause. */
  private row = 0;
  /** On a mat at the last look, coming down or standing. */
  private there = false; private asked = 0; private left = 0; private time = 0; private hit = 0;

  private from: number;

  /** `from`: speed from which rolling or running onto a mat throws by itself. */
  constructor(from: number) { this.from = from; }

  /** First thing in every step: hears the jump. */
  listen(dt: number, c: Controls) { this.asked = c.hop || c.hold ? EARLY : this.asked - dt; }
  /** m/s of a jump from the ground, more from a mat. */
  start(jump: number, x: number, z: number) { return onMat(x, z) ? min(this.most, jump + PUSH) : jump; }
  /** Somebody on the ground has moved to x, z. True: has just come onto a mat fast enough to be thrown. */
  meet(x: number, z: number, speed: number, brake: number): boolean {
    const was = this.there; this.there = onMat(x, z); if (!this.there || was || abs(speed) < this.from || brake > 0.05) return false;
    this.press(min(4.6, 2.6 + 0.25 * abs(speed)) / KEEP); return true;
  }
  /** Somebody comes down with this speed. True: the mat takes it, and `ride` follows. */
  catch(x: number, z: number, speed: number, brake: number): boolean {
    this.there = onMat(x, z); if (!this.there || brake > 0.05 || speed * KEEP < CALM && this.asked <= 0) { this.row = 0; return false; }
    this.press(speed); return true;
  }
  private press(speed: number) { this.hit = speed; this.time = this.left = 0.14 + 0.008 * speed; }
  /** The mat is pressed down. */
  get busy() { return this.left > 0; }
  /** Metres below the ground now; whoever leaves the mat to the side is let go at once. */
  ride(dt: number, x: number, z: number): number { this.there = onMat(x, z); this.left = this.there ? max(0, this.left - dt) : 0; return min(0.2, 0.035 * this.hit) * sin(PI * this.left / this.time); }
  /** m/s upwards with which the mat lets go. */
  toss(): number {
    const up = this.asked > 0 ? this.hit + PUSH : this.hit * KEEP; this.asked = 0; this.row++;
    if (this.there && this.thrown(this.row)) { this.row = -Infinity; return min(this.most, 3); }
    return min(this.most, up);
  }
  /** Put somewhere else. */
  rest() { this.left = this.asked = this.row = 0; this.there = false; }
}
