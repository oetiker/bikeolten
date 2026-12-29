/** Parking bays as tools/parking.py writes them: [x, 0, z, heading, code]. Collision is in `solid` of the tile, which holds a car for every bay that is taken. */
import { TILE, type Tile } from './tile';
import type { World } from './world';

/** `along`: beside the kerb, 5.8 x 2.1 m; the others 5 x 2.5 m. */
export interface Bay { x: number; z: number; heading: number; shape: number; paint: number; taken: boolean; along: boolean; slant: boolean; blue: boolean; street: boolean }
/** Half length and half width of a parked car, SIZE in tools/parking.py. */
export const HALF = [[2.02, 0.89], [2.32, 0.91], [2.23, 0.93], [2.35, 0.91], [2.65, 0.99]];

const known = new WeakMap<Tile, { all: Bay[]; cells: Map<number, Bay[]> }>();
const GRID = 8, REACH = 3.9; // metres of a square of the register, and how far a car reaches from its middle

function read(t: Tile) {
  let k = known.get(t); if (k) return k;
  k = { all: (t.objects.parking ?? []).map(([x, , z, heading, c]) => ({ x, z, heading, shape: c & 7, paint: c >> 3 & 15, taken: (c >> 7 & 1) === 1, along: (c >> 8 & 3) === 1, slant: (c >> 8 & 3) === 2, blue: (c >> 10 & 1) === 1, street: (c >> 11 & 1) === 1 })), cells: new Map() };
  for (const b of k.all) if (b.taken) for (let i = Math.floor((b.x - REACH) / GRID); i <= (b.x + REACH) / GRID; i++) for (let j = Math.floor((b.z - REACH) / GRID); j <= (b.z + REACH) / GRID; j++) { const n = i * 65536 + j; (k.cells.get(n) ?? k.cells.set(n, []).get(n)!).push(b); }
  known.set(t, k); if (t.objects.parking) t.objects.parking = []; return k; // not kept twice
}
export const bays = (t: Tile): Bay[] => read(t).all;

/** Whether a parked car stands at a place, or nearer to it than `more` metres. A car belongs to the tile its middle lies in and may reach beyond. */
export function parked(world: World, x: number, z: number, more = 0): boolean {
  const n = Math.floor(x / GRID) * 65536 + Math.floor(z / GRID);
  const look = (t: Tile | undefined) => t !== undefined && (read(t).cells.get(n)?.some(b => {
    const dx = x - b.x, dz = z - b.z, s = Math.sin(b.heading), c = Math.cos(b.heading), [long, wide] = HALF[b.shape];
    return Math.abs(dx * s + dz * c) < long + more && Math.abs(dx * c - dz * s) < wide + more;
  }) ?? false);
  const t = world.tile(x, z); if (look(t)) return true; if (!t) return false;
  const u = x - t.x0, v = z - t.z0, i = u < REACH ? -1 : u > TILE - REACH ? 1 : 0, j = v < REACH ? -1 : v > TILE - REACH ? 1 : 0;
  return (i !== 0 && look(world.tile(x + i * REACH, z))) || (j !== 0 && look(world.tile(x, z + j * REACH))) || (i !== 0 && j !== 0 && look(world.tile(x + i * REACH, z + j * REACH)));
}
/** Whether something is built there: like `world.blocked`, but a parked car does not count. The cells of a car reach a little beyond it. */
export const built = (world: World, x: number, z: number): boolean => world.blocked(x, z) && !parked(world, x, z, 0.75);
