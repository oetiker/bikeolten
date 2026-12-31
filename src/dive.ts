/**
 * The fall from the table of src/prologue.ts through a cloud into the real town, as numbers: where the camera is, how high the houses are and
 * how thick the cloud is at every moment. Nothing here draws; tools/start/test/dive.test.mjs holds it to what one should feel.
 */

/** Seconds: from the table to the change of the scenes, from there until the cloud is gone, and each way of the fade for those who want calm. */
export const FALL = 0.9, CLEAR = 0.6, FADE = 0.3;
/** Seconds after the change in which the last of the speed runs out, and the zoom of the game's camera at the change: it still opens up while the cloud goes. */
export const GLIDE = 1.6, WIDE_AT = 0.66;
/** How strongly the fall draws breath: at first the camera rises a little. */
const BREATH = 0.6;
/** The cloud closes between these shares of the fall, and with it the way ends; the rest is white, so that nobody sees the change. */
const CLOSES = 0.66, CLOSED = 0.95;

const { min, max, exp, log } = Math;
const smooth = (a: number, b: number, x: number) => { const s = min(1, max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };

/** A camera by what it looks at: that point, its distance, how far it looks down and from which side (radians, from south towards east), tangent of half the opening. */
export interface Pose { x: number; y: number; z: number; far: number; down: number; turn: number; half: number }

/** Share of the fall that is behind the camera at the share `s` of its time: below 0 while it draws breath, then faster and faster. */
export const fallen = (s: number) => s * s * ((1 + BREATH) * s - BREATH);

/** The camera at the share `s` of the time. Distances shrink by equal factors, not by equal metres: that is what the eye takes for speed. */
export function pose(from: Pose, to: Pose, s: number, out: Pose): Pose {
  s /= CLOSED; if (s >= 1) return Object.assign(out, to);
  const far = exp(log(from.far) + (log(to.far) - log(from.far)) * fallen(s)), late = s ** 5;
  // The place one falls to keeps its spot in the picture, and all else flows away from it.
  const near = Math.abs(from.far - to.far) > 1 ? 1 - (from.far - far) / (from.far - to.far) : 1 - fallen(s);
  let turn = (to.turn - from.turn) % (2 * Math.PI); if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
  out.x = to.x + (from.x - to.x) * near; out.y = to.y + (from.y - to.y) * near; out.z = to.z + (from.z - to.z) * near; out.far = far;
  // Side and slope change late: one looks down as long as anything is seen. The opening of the lens changes in the white only, for it makes the
  // town smaller at the very moment when it should rush up.
  out.down = from.down + (to.down - from.down) * late; out.turn = from.turn + turn * late; out.half = from.half + (to.half - from.half) * s ** 14;
  return out;
}

/** 1: as high as on the table, 0: true heights, which they are when the cloud closes. */
export const raised = (s: number) => 1 - smooth(0.3, CLOSED, s);

/** The cloud on the way in: how thick, and how far one is in it (src/cloud.ts). */
export const into = (s: number): [much: number, near: number] => [smooth(CLOSES, CLOSED, s), 1 + 1.2 * s ** 3];
/** And on the way out, `s` counted from the change. It goes on coming towards the camera, and opens at once: a white that lasts is a stop. */
export const outOf = (s: number): [much: number, near: number] => [max(0, 1 - s) ** 1.3, 2.2 + 1.6 * s];
/** Zoom of the game's camera, `s` in shares of GLIDE. */
export const glide = (s: number) => s >= 1 ? 1 : 1 - (1 - WIDE_AT) * (1 - s) ** 3;
