import * as THREE from 'three';
import type { Pace, Strips } from './kit';
import type { Deck, World } from './world';

/**
 * Industriestrasse over the Aare: a slim concrete arch without piers in the water (after an aerial photo). In the middle arch and deck are one, towards the banks
 * the arch leaves the deck and carries it on thin cross walls. Feet: the west bank, and in the east the edge of the water, so that the cycleway passes behind the arch.
 * Lengths and heights are read from the photo and the profile of the ground, not measured.
 */
const WEST = 45.5, EAST = -36.5, FOOT = 390.2, HALF = 3.5, SLAB = 1, CROWN = 0.25, JOINED = 0.5;
export const isArch = (d: Deck) => d.n === 'Industriestrasse' && Math.abs(d.o[0] - 207) < 12 && Math.abs(d.o[1] + 869) < 12;
/** The deck with the slim slab that the arch allows. */
export const slim = (d: Deck): Deck => ({ ...d, thick: SLAB });

export function* arch(world: World, d: Deck, s: Strips, pace: Pace): Generator<void> {
  const [ox, oz, dx, dz] = d.o, light = new THREE.Color(0xaaa599), shade = new THREE.Color(0x8d8980);
  const middle = (WEST + EAST) / 2, reach = (WEST - EAST) / 2, at = (t: number, side: number, y: number) => [ox + dx * t - dz * side, y, oz + dz * t + dx * side];
  const deck = (t: number) => world.level(d, ox + dx * t, oz + dz * t) - SLAB, top = deck(middle) - CROWN, share = (t: number) => Math.abs(t - middle) / reach;
  const under = (t: number) => FOOT + (top - FOOT) * (1 - share(t) ** 2), over = (t: number) => share(t) < JOINED ? deck(t) + 0.05 : Math.min(deck(t) + 0.05, under(t) + 0.45 + 0.4 * share(t));
  const n = 44, step = (WEST - EAST) / n;
  for (let i = 0; i < n; i++) {
    const a = EAST + step * i, b = a + step;
    s.quad(at(a, HALF, under(a)), at(b, HALF, under(b)), at(b, -HALF, under(b)), at(a, -HALF, under(a)), shade);
    for (const e of [-HALF, HALF]) s.quad(at(a, e, under(a)), at(b, e, under(b)), at(b, e, over(b)), at(a, e, over(a)), light);
    if (share((a + b) / 2) > JOINED) s.quad(at(a, HALF, over(a)), at(b, HALF, over(b)), at(b, -HALF, over(b)), at(a, -HALF, over(a)), light);
    yield* pace.rest();
  }
  const wall = (t: number, low: number, half: number, thick: number) => { const [x, , z] = at(t, 0, 0); s.box(x, low, deck(t) + 0.05, z, dx, dz, thick, half, light); };
  for (const [end, sign] of [[WEST, -1], [EAST, 1]]) {
    for (const off of [1, 7.5, 14]) wall(end + sign * off, under(end + sign * off), HALF - 0.3, 0.14);
    const [x, , z] = at(end, 0, 0); s.box(x, FOOT - 5, FOOT + 1, z, dx, dz, 0.9, HALF + 0.3, light); // foundation
  }
}
