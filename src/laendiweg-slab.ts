/**
 * The Ländiweg below the street, between the Bahnhofquai and the Alte Brücke: the street above stands out over the path on a concrete slab, so that the
 * path is wider than a look from above lets on. Outline of the slab, inner wall, bench and planted strip are surveyed (Amtliche Vermessung), the look comes from a photo.
 *
 * Only questions about places and heights are answered here (ground, walls, ceiling); src/laendiweg.ts draws it. The world file knows only the edge of the slab.
 */
import plan from './laendiweg-plan.json';

export type Spot = readonly [x: number, z: number];
/** From here (north) to there the path runs on below the slab; beyond the second one the ground is made by src/woodbridge.ts. */
export const NORTH = 43.2, SOUTH = 101;
/** Edge of the slab, north to south; the last point is where it has come back to the wall. */
export const SLAB: Spot[] = [...plan.wall.slice(3, 8).map(p => [p[0], p[1]] as const), [105, SOUTH], [104.55, 105.06]];
/** The two ends of the door in the wall. */
export const DOOR: readonly [Spot, Spot] = [[104.35, 81.4], [104.92, 83.25]];
/** The wall below it, north to south. */
export const INNER: Spot[] = [[110.6, 43.2], [109.2, 48], [107.6, 50.6], [106.3, 56.5], [104.9, 65.2], [104.3, 70.4], [103.9, 75.5], [103.78, 79.3], ...DOOR, [105.42, 85.4], [105.62, 88], [105.68, 91.2], [105.8, SOUTH]];
/** The low concrete bench with its bend. */
export const BENCH: Spot[] = [[97.1, 102.1], [98.5, 96.4], [100.1, 94.3], [100.9, 94.9], [98.95, 97.55], [97.75, 102.2]];
/** A small bed in the corner beside the bridge. */
export const BED: Spot[] = [[99.7, 106.35], [100.1, 105.5], [102.7, 104.8], [102.4, 106.65]];
/** Lamps that the world file does not know yet. */
const POSTS = plan.lamps.filter(l => l[2]);

const along = (l: Spot[], z: number) => { let i = 0; while (i < l.length - 2 && z > l[i + 1][1]) i++; const [a, b] = [l[i], l[i + 1]]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); };
export const slabX = (z: number) => along(SLAB, z), innerX = (z: number) => along(INNER, z);
/** Between those who are on the path and those on the street above. */
const LEVEL = 393.2;
const inside = (l: Spot[], x: number, z: number) => { let hit = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > z !== l[j][1] > z && x < (l[j][0] - l[i][0]) * (z - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) hit = !hit; return hit; };
const gap = (l: Spot[], x: number, z: number) => Math.min(...l.map((a, i) => { const b = l[(i + 1) % l.length], dx = b[0] - a[0], dz = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k); }));
const away = (x: number, z: number) => x < 94 || x > 112 || z < 42 || z > 109;

/** Floor below the slab for somebody at height y; `path` gives the height of the path beside it. Null elsewhere. */
export function slabFloor(x: number, z: number, y: number, path: (x: number, z: number) => number | null): number | null {
  if (y > LEVEL || away(x, z) || z < NORTH - 0.6 || z > SOUTH) return null;
  const e = slabX(z); return x > e - 0.05 && x < innerX(z) + 0.6 ? path(e - 0.2, Math.min(z, SOUTH - 0.01)) : null;
}
/** Underside of the slab above somebody at height y, or null; `street` is the height of the street at a point. */
export function slabCeiling(x: number, z: number, y: number, street: (x: number, z: number) => number): number | null {
  if (y > LEVEL || away(x, z) || z < NORTH - 0.6 || z > SOUTH) return null;
  const e = slabX(z); return x > e && x < e + 3.2 ? street(e + 0.8, z) - 0.55 : null;
}
/** Walls below the slab, bench, bed and lamps; null where the world file knows better. */
export function slabWall(x: number, z: number, y: number): boolean | null {
  if (y > LEVEL || away(x, z)) return null;
  for (const [a, b] of POSTS) if ((x - a) ** 2 + (z - b) ** 2 < 0.04) return true;
  if (z > 93 && (inside(BENCH, x, z) || inside(BED, x, z) || gap(BENCH, x, z) < 0.15 || gap(BED, x, z) < 0.15)) return true;
  if (z <= NORTH - 0.6 || z > SOUTH) return null;
  const w = innerX(z), e = slabX(z);
  if (x > w - 0.25) return x < w + 1.2 ? true : null;
  return x < e - 0.9 ? null : z < NORTH + 0.3 && x > e - 0.3;
}
