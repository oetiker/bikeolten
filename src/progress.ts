/** How far the start is, as one number: for the wave over the table (src/prologue.ts) and for the bar on the first page. */

/**
 * The share of each step, in thousandths: the mean of the four first visits measured before anything was changed (tools/start/README.md), a computer and an imitated phone, each with
 * shaders the graphics card knows and with new ones. Nobody can say beforehand which it will be, and the shaders take most of the time or nearly none.
 */
export const STEPS = { files: 286, layers: 222, fronts: 87, tiles: 121, shaders: 100, 'first picture': 184 };
export type Step = keyof typeof STEPS;
const NAMES = Object.keys(STEPS) as Step[], ALL = NAMES.reduce((n, k) => n + STEPS[k], 0);

/** The share of the whole start, 0 to 1, when `share` of a step is done and everything before it. */
export function reached(step: Step, share = 0): number {
  let before = 0; for (const k of NAMES) { if (k === step) break; before += STEPS[k]; }
  return (before + STEPS[step] * Math.min(1, Math.max(0, share || 0))) / ALL;
}

/** Tells every number that is higher than all before it: files that turn out to be more than was thought must not take anything back. */
export function rising(tell: (share: number) => void): (share: number) => void { let most = 0; return share => { if (share > most) tell(most = share); }; }
