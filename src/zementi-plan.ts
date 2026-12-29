/**
 * The Zementi, schoolhouse at Zementweg 48: where it and the things of its yard stand, and what changes in the tile of the world for it.
 * The house is building 11 of tile -3_1; it is found by a corner of its roof, gets a name there, and src/churches.ts draws it with that tile.
 * Measured with three photos whose cameras were solved against swissBUILDINGS3D (they agree to about 0.1 m on the walls) and in the aerial image of 10 cm.
 * The photos show the north gable with the west side, and the east side with the entrance. The south gable is in none of them.
 */
import { device } from './device';
import { TILE, type Tile } from './tile';
import type { P2 } from './town-buildings';

const { max, min, floor, hypot, sin, cos } = Math;
export const NAME = 'house-zementi', PLAIN = device.kind === 'safe';
/** Asphalt at the walls, metres above sea. */
export const G = 398.9;
/** Corners of the walls. */
export const NW: P2 = [-621.8, 464.9], NE: P2 = [-608.9, 467.8], SE: P2 = [-613.5, 488.4], SW: P2 = [-626.4, 485.6];
/** Width of the gables, length of the sides; in the middle of the gable the ridge. */
export const WIDE = 13.22, LONG = 21.2;
const R: P2 = [(NE[0] - NW[0]) / WIDE, (NE[1] - NW[1]) / WIDE], OUT: P2 = [R[1], -R[0]];
/** Direction the north gable looks to; as heading of a bike (0 is south, along +z, a quarter turn is east). */
export const NORTH = OUT, HEADING = Math.atan2(OUT[0], OUT[1]);
/** Place on the map: metres from the west corner along the north gable, metres out from the wall. */
export const at = (t: number, out: number): P2 => [NW[0] + R[0] * t + OUT[0] * out, NW[1] + R[1] * t + OUT[1] * out];
/** The way back: [metres along the gable, metres out]. */
export const local = (x: number, z: number): P2 => [(x - NW[0]) * R[0] + (z - NW[1]) * R[1], (x - NW[0]) * OUT[0] + (z - NW[1]) * OUT[1]];

/** Middle of the station along the gable; half its width with the paving below it. */
export const MIDDLE = 6.7, HALF = 2.2;
/** Pole of the windsock beside the landing square: metres along the gable, metres out. */
export const SOCK: P2 = [9.35, 5.9];
/** Beds at the foot of the walls, edged with round concrete palisades: [along, out] of the north gable; the station interrupts the first. */
export const BED = 1.15;

const INSIDE = (ring: P2[], x: number, z: number) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > z !== d > z && x < (c - a) * (z - b) / (d - b) + a) odd = !odd; } return odd; };
/** The yard of concrete and asphalt, bare gravel in the world, and the lawn behind it. */
const YARD: P2[] = [[-629.5, 455], [-622.5, 451.5], [-616, 446.5], [-608, 440], [-584, 440], [-575, 452], [-592, 474], [-596, 480], [-612, 495], [-628, 512], [-637, 505], [-631.8, 500], [-629.4, 489.5], [-646, 485], [-647, 478], [-640, 466.5], [-634, 460]];
/** The row of garages, which the world leaves open. */
const GARAGES: P2[] = [[-628.35, 513.2], [-612.25, 498], [-607.25, 503.3], [-623.4, 518.6]];
const LAWN: P2[] = [[-645.4, 485.2], [-629.6, 489.5], [-632, 500], [-648.5, 500]];

/** Painted red: a field for games before the gable (corners, half-way line, marks) and the line round the yard. */
export const RED: P2[][] = [[[-623.4, 462.3], [-610.5, 465.3], [-608.8, 457.6], [-621.8, 454.6], [-623.4, 462.3]], [[-615.5, 456.1], [-617, 463.8]], [[-621.6, 456.9], [-622.1, 459]], [[-610.4, 459.6], [-610.8, 461.7]],
  [[-604.3, 451.4], [-598.4, 458.8], [-592.5, 466.1], [-591.2, 470], [-591.4, 472.9], [-595.7, 476.4], [-612.5, 488.6], [-625, 498.9]]];
/** Old white lines of parking spaces, nearly worn off. */
export const FADED: P2[][] = [0, 1, 2, 3, 4].map(i => [[-633.6 + i * 0.35 - i * 0.9, 460.2 + i * 2.05], [-625.2 - i * 0.55, 462.1 + i * 2.05]]);
/** Concrete blocks to sit on: x, z, direction of the long side. */
export const BLOCKS: [number, number, number][] = [[-608, 456.2, 0.9], [-605.8, 458.9, 0.9], [-602.8, 457.3, -0.75], [-597.9, 460.9, 0.9], [-594.2, 465.2, 0.95], [-592.3, 470.8, 1.5], [-600.9, 478.9, -0.62], [-605.8, 483, -0.62], [-616.3, 491, -0.62], [-619.6, 493.5, -0.62], [-608.2, 465.4, 0.22]];
/** Table tennis: x, z. */
export const TABLES: P2[] = [[-629.7, 464], [-630.6, 467.6]];
/** Roofs for bicycles: middle, direction of the long side, half length, half depth. The big one is flat, the small one bent. */
export const ROOFS: [x: number, z: number, turn: number, long: number, deep: number][] = [[-613, 451.4, 0.885, 4.25, 1.15], [-603.4, 467.6, 0.79, 2.1, 1]];
/** Bicycle stands that the map does not know, as in the tiles: x, z, angle to which the bikes point (0 is +x). Room for five each. */
export const RACKS: [number, number, number][] = [[-614.35, 449.75, -0.686], [-611.65, 453.05, -0.686], [-603.4, 467.6, -0.78], [-602.4, 459.1, -2.31]];
/** Galvanised waste containers and what stands beside the entrance: [metres from the south corner along the east wall, metres out]. */
export const CONTAINERS: P2[] = [[4.05, 1.5], [5.3, 1.55]], LETTERS: P2 = [10.35, 1.75], ASH: P2 = [11.05, 1.45];
export const east = (e: number, out: number): P2 => [SE[0] + (NE[0] - SE[0]) * e / 21.11 + (NE[0] - NW[0]) / WIDE * out, SE[1] + (NE[1] - SE[1]) * e / 21.11 + (NE[1] - NW[1]) / WIDE * out];
/** Steps of the entrance: from, to, depth of the landing, of the whole flight. */
export const STEPS = [6.5, 9.05, 1.0, 2.4], TROUGHS = [[5, 6.5, 1.05], [9.05, 10, 1.7]];

/** Young trees along Zementweg, where the aerial image has them. */
const STREET: [number, number, number, number][] = [[-615.4, 438.6, 4.9, 2], [-619.2, 442.1, 4.2, 2], [-623.8, 446.1, 4.8, 2]];
/** Trees and shrubs after photo and aerial image: x, z, height, kind as in src/plants.ts. The station keeps the middle of the gable free. */
const PLANTS: [number, number, number, number][] = [[...at(-2.6, -3.3), 5, 4], [...at(-3.4, -9.6), 4.6, 4], [...at(1.9, 0.62), 1.8, 4], [...at(10.5, 0.6), 2.7, 3], [...at(11.6, 0.65), 1.9, 3], [...at(13.6, 0.7), 3.6, 4], ...STREET];

const near = (t: Tile) => t.x0 <= -580 && t.x0 + TILE > -650 && t.z0 <= 440 && t.z0 + TILE > 500;
/** Whether something firm stands at a place of the yard; null: the world decides. */
function firm(x: number, z: number): boolean | null {
  const [t, out] = local(x, z);
  if (t > 0 && t < WIDE && out < 0 && out > -LONG || INSIDE(GARAGES, x, z)) return true;
  const box = (cx: number, cz: number, turn: number, long: number, deep: number) => { const dx = x - cx, dz = z - cz, c = cos(turn), s = sin(turn); return Math.abs(dx * c + dz * s) < long && Math.abs(dz * c - dx * s) < deep; };
  for (const [a, b, turn] of BLOCKS) if (box(a, b, turn, 0.55, 0.3)) return true;
  for (const [a, b] of TABLES) if (box(a, b, 0.22, 1.35, 0.75)) return true;
  for (const [a, b, turn, long, deep] of ROOFS) for (const e of [-1, 0, 1]) if (hypot(x - a - cos(turn) * e * (long - 0.2) + sin(turn) * deep * 0.9, z - b - sin(turn) * e * (long - 0.2) - cos(turn) * deep * 0.9) < 0.3) return true;
  // East side, in metres from its south corner: containers, steps with their walls, letter box, bed.
  const e = LONG + out, d = t - WIDE; if (d > 0 && d < 3 && e > 0 && e < LONG) {
    if (e > STEPS[0] - 0.05 && e < STEPS[1] + 0.05 && d < STEPS[3]) return true; for (const [a, b, c] of TROUGHS) if (e > a && e < b && d < c) return true;
    for (const [a, b] of CONTAINERS) if (Math.abs(e - a) < 0.62 && Math.abs(d - b) < 0.5) return true; for (const [a, b] of [LETTERS, ASH]) if (hypot(e - a, d - b) < 0.3) return true;
    return e > 10 && d < BED;
  }
  if (hypot(t - SOCK[0], out - SOCK[1]) < 0.3) return true;
  if (out > 0 && t > -0.2 && t < WIDE + 0.3 && out < BED) return Math.abs(t - MIDDLE) > HALF || out < 0.35 && Math.abs(Math.abs(t - MIDDLE) - 1.15) < 0.45;
  return out < 7 && out > -LONG - 3 && t > -3 && t < WIDE + 3 ? false : null;
}

/** Yard and lawn in the picture of the ground; phones unpack that picture anew each time the tile is drawn. */
export function paintYard(t: Tile) {
  const A = t.maskA; if (PLAIN || !near(t) || !A) return;
  const side = Math.sqrt(A.length / 4), scale = side / 264;
  for (let r = max(0, floor((438 - t.z0 + 4) * scale)); r < min(side, (514 - t.z0 + 4) * scale); r++) for (let c = max(0, floor((-650 - t.x0 + 4) * scale)); c < min(side, (-573 - t.x0 + 4) * scale); c++) {
    const x = (c + 0.5) / scale - 4 + t.x0, z = (r + 0.5) / scale - 4 + t.z0, k = (r * side + c) * 4;
    if (INSIDE(YARD, x, z)) { A[k + 1] = 255 - A[k]; A[k + 2] = 0; } else if (INSIDE(LAWN, x, z)) { A[k] = A[k + 1] = 0; A[k + 2] = 255; }
  }
}

/** Prepares the tile: the house gets its name, the yard its paving, what is solid, stands, trees. */
export function guardZementi(t: Tile, base: number) {
  if (PLAIN || !near(t)) return;
  for (const [x, z, name] of [[-622.4, 464.3, NAME], [-628.55, 513.5, NAME + '-garages']] as const)
    for (let i = 0; i < t.roofId.length; i++) if (hypot(t.roofPos[i * 3] / 20 + t.cx - x, t.roofPos[i * 3 + 2] / 20 + t.cz - z) < 0.4) { t.buildings[t.roofId[i] & 0x7fff][5] = name; break; }
  paintYard(t);
  // The terrain model has a hole at the south-west corner, where the yard is even.
  const grid = TILE / 2 + 3, low = Math.round((G - base) * 100);
  for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) { const x = t.x0 + (c - 0.5) * 2, z = t.z0 + (r - 0.5) * 2; if (x > -632 && x < -612 && z > 480 && z < 494) t.height[r * grid + c] = max(t.height[r * grid + c], low);
    const [a, o] = local(x, z); if (a > 2 && a < 11.4 && o > -3 && o < 8.6) t.height[r * grid + c] = low; } // level below station and landing square, up to 0.15 m lower
  const y = (x: number, z: number) => base + t.height[Math.round((z - t.z0) / 2 + 0.5) * grid + Math.round((x - t.x0) / 2 + 0.5)] / 100;
  // The gravel strip with boulders lies on the other side of Zementweg only; on this side there are shrubs.
  const strip = (x: number, z: number) => { const d = x * 0.69 + z * 0.72; return x > -650 && x < -609 && d > -112 && d < -95; };
  const { boulder, stake } = t.objects; if (boulder) t.objects.boulder = boulder.filter(q => !strip(q[0], q[2]));
  if (stake) t.objects.stake = [...stake.filter(q => !strip(q[0], q[2])), ...STREET.map(([x, z], i) => [x, y(x, z), z, i])];
  const row = TILE / 4;
  for (let r = max(0, (436 - t.z0) * 2); r < min(TILE * 2, (512 - t.z0) * 2); r++) for (let c = max(0, (-650 - t.x0) * 2); c < min(TILE * 2, (-588 - t.x0) * 2); c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, k = r * row + (c >> 3), bit = 1 << (c & 7), f = firm(x, z);
    if (f) t.solid[k] |= bit; else if (f === false || strip(x, z)) t.solid[k] &= ~bit;
  }
  (t.objects.rack ??= []).push(...RACKS.map(([x, z, a]) => [x, y(x, z), z, a]));
  const n = 4, keep = [...t.treeKind.keys()].filter(i => !strip(t.trees[i * n] / 20 + t.cx, t.trees[i * n + 2] / 20 + t.cz));
  t.trees = Int16Array.from([...keep.flatMap(i => [...t.trees.subarray(i * n, i * n + n)]), ...PLANTS.flatMap(([x, z, h]) => [(x - t.cx) * 20, (y(x, z) - base) * 20, (z - t.cz) * 20, h * 100].map(Math.round))]);
  t.treeKind = Uint8Array.from([...keep.map(i => t.treeKind[i]), ...PLANTS.map(p => p[3])]);
}
