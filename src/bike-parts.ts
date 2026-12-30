import type * as THREE from 'three';
import { buildHands } from './hands';
import { buildHead, buildScarf, buildShoe, buildTrunk } from './rider';
import { atOnce } from './slices';
import { buildCranks, buildFrame, buildFront, buildWheel } from './velo';

/** The shapes of the bike and the one who rides it, made before there is a bike: together they take half a second. Hands, trunk and head are long enough by themselves to come in slices. */
const BUILDERS = {
  frame: buildFrame, rear: () => buildWheel(true), front: buildFront, hands: buildHands, wheel: () => buildWheel(false), cranks: buildCranks, shoe: buildShoe, trunk: buildTrunk, head: buildHead, scarf: buildScarf,
};
export type Parts = Record<keyof typeof BUILDERS, THREE.BufferGeometry>;
let ready: Parts | undefined;

/** Makes all of them in slices and puts them aside for the next bike. */
export function* preparing(): Generator<void> {
  const made: Partial<Parts> = {};
  for (const name of Object.keys(BUILDERS) as (keyof Parts)[]) { const work = BUILDERS[name](); made[name] = 'next' in work ? yield* work : work; yield; }
  ready = made as Parts;
}

/** Those that were put aside, for one bike only: it paints its colours into them. Whoever comes second, or without `preparing`, gets new ones, made at once. */
export function parts(): Parts { if (!ready) atOnce(preparing()); const all = ready!; ready = undefined; return all; }
