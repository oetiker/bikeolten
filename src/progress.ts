/** How far the start is, as one number: for the wave over the table (src/prologue.ts) and for the bar on the first page. */
import { REST, type Break } from './slices';

/**
 * How long each step takes, in ms. Only the proportions count. The middle of a first visit whose shaders the graphics card knows and one where all are new to it, on a
 * computer and on an imitated phone (tools/start/README.md): nobody can say beforehand which it will be, and the shaders take most of the time or nearly none.
 */
export const STEPS = { files: 3790, layers: 3711, fronts: 1477, tiles: 2075, shaders: 1777, 'first picture': 3262 };
export type Step = keyof typeof STEPS;
const NAMES = Object.keys(STEPS) as Step[], ALL = NAMES.reduce((n, k) => n + STEPS[k], 0);

/** The share of the whole start, 0 to 1, when `share` of a step is done and everything before it. */
export function reached(step: Step, share = 0): number {
  let before = 0; for (const k of NAMES) { if (k === step) break; before += STEPS[k]; }
  return (before + STEPS[step] * Math.min(1, Math.max(0, share || 0))) / ALL;
}

/** Tells every number that is higher than all before it: files that turn out to be more than was thought must not take anything back. */
export function rising(tell: (share: number) => void): (share: number) => void { let most = 0; return share => { if (share > most) tell(most = share); }; }

/** Passes on what a generator does and tells after each piece which share is done; about `pieces` are expected. Waiting is not a piece. */
export function* counted<T>(work: Generator<Break, T>, pieces: number, tell: (share: number) => void): Generator<Break, T> {
  for (let n = 0; ;) { const { done, value } = work.next(); if (done) return value; if (value !== REST) tell(Math.min(1, ++n / pieces)); yield value; }
}
