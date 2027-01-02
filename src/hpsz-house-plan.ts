/**
 * Plan of the HPSZ at the Aarauerstrasse: a straight white building on pillars along the street and behind it a wing with a curved front towards the yard.
 * Outline from the official survey; heights, joints and windows measured on fronts straightened from seven photos whose cameras were solved together against
 * it (rest about two pixels). Also what is open at the ground, how high its floor lies, and what stops a bicycle.
 */
import { device } from './device';
import { yardFloor } from './hpsz-yard-plan';
import type { P2 } from './town-buildings';
import { TILE, type Tile } from './tile';

/** Name by which src/churches.ts finds the house. */
export const NAME = 'house-hpsz';
/** The frame: u runs along the street to the east-south-east, v away from it; (0, 0) is the corner of street and Wartburgweg. */
const O: P2 = [339.96, 199.86], U: P2 = [0.9904, 0.13823];
export const at = (u: number, v: number): P2 => [O[0] + u * U[0] - v * U[1], O[1] + u * U[1] + v * U[0]];
export const local = (x: number, z: number): P2 => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (z - O[1]) * U[0] - (x - O[0]) * U[1]];

/** White building: length, depth; windows and pillars stand in the same rhythm. */
export const LONG = 38.64, DEEP = 12.86, PITCH = 3.165;
/** Heights above sea. White building: ceiling of the arcade, both rows of windows, wall, roof, upper storey. Wing: foot, windows from below, wall, edge. */
export const Y = { soffit: 402.4, low: 403.98, low1: 405.76, high: 407.18, high1: 408.98, wall: 410.4, roof: 410.65, attic: 412.72,
  sill: 399.5, base: 399.6, gallery: 399.45, door1: 402.29, mid: 403.62, mid1: 405.84, top: 407.19, top1: 408.87, crown: 409.7, edge: 409.95 };
/** Middle of window i of the street front, and of pillar i, counted from the west. */
export const windowAt = (i: number) => LONG - 36.665 + i * PITCH, pillarAt = (i: number) => LONG - 38.25 + i * PITCH;

/** Wing: its west wall stands at u = WEST; the east wall is a curve, as [u, v] from north to south. */
export const WEST = 2.7, NORTH = 14.98, SOUTH = 65.08;
export const CURVE: P2[] = [[22.8, 14.98], [22.8, 15.37], [22.76, 21.69], [22.71, 23.5], [22.62, 25.31], [22.49, 27.11], [22.35, 28.92], [22.17, 30.72], [21.97, 32.52], [21.72, 34.34], [21.45, 36.15], [21.16, 37.96], [20.83, 39.76], [20.47, 41.57], [20.08, 43.36], [19.65, 45.18], [19.19, 46.98], [18.69, 48.78], [18.18, 50.57], [17.63, 52.36], [17.03, 54.18], [16.49, 55.76], [15.91, 57.33], [15.31, 58.9], [14.69, 60.46], [14.05, 62.01], [13.38, 63.55], [12.69, 65.08]];
export function curve(v: number): number { let i = 1; while (i < CURVE.length - 1 && CURVE[i][1] < v) i++; const [a, b] = [CURVE[i - 1], CURVE[i]]; return a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]); }
/** What repeats four times along the west front, in metres from its northern end: round windows, openings with the glass blocks below them. */
export const BEAT = 10.75, ROUND = 3.5, GAP = [6.9, 10.9], ROUNDS = [401.47, 404.87, 408.25];
/** Joints of the windows towards the yard: the two long rows, and the groups of the upper row between the terraces. */
export const JOINTS = Array.from({ length: 24 }, (_, i) => 15.5 + i * 2.139);
export const GROUPS = [[15.5, 21.5], [26.2, 32.1], [36.95, 42.85], [47.65, 53.65], [58.5, 64.7]], TERRACES = [[22.2, 25.8], [32.7, 36.5], [43.3, 47.2], [54.2, 57.9]];
/** Behind the doors towards the gallery, one letter for each pair of joints: s narrow sash, d door, b blind closed, B blind open. */
export const DOORS = 'sdsssdsBssbBBBbssBssssd';
/** Roofs like saw-teeth: from the low edge in the north to the high one in the south. */
export const TEETH = [[14.35, 22.5], [25.15, 33.35], [35.93, 44.2], [46.7, 55.2], [57.5, 65.9]], LOW = 410.25, HIGH = 411.08;
/** Gallery above the moat: how far it stands out, where it ends, and where bridges meet it. */
export const OUT = 1.25, GALLERY: P2 = [15, 55.3], BRIDGES = [17.8, 27.3, 46.1];

/** Ground floor of the white building: the glazed core; everything else below its ceiling is open. */
export const CORE = [0, 32.2, 3.2, 11.6], STAIR = [6.95, 12.8, -1.15, 0.05], RAMP = [1.4, WEST, 15, 21.85], EDGE = -0.32;
/** Pillars of the two rows as [u, v]; the southern one only where the wing does not stand behind it. */
export const PILLARS: P2[] = [...Array.from({ length: 13 }, (_, i): P2 => [pillarAt(i), 0.5]), ...Array.from({ length: 6 }, (_, i): P2 => [pillarAt(12 - i), 12.3])];
/** Device `safe` keeps the house of the survey: nothing may be open or solid that is not drawn. */
const PLAIN = device.kind === 'safe', { max, min, hypot } = Math;
const box = (u: number, v: number, [a, b, c, d]: number[], e = 0) => u > a - e && u < b + e && v > c - e && v < d + e;

/** Over this length the floor passes into the ground outside, at the open end in the east and towards the yard. */
export const MEET = 1.5;
/** Ground as the world has it without this floor. */
type Land = { surveyed(x: number, z: number): number; raise(x: number, z: number): number };
/** Floor below the white building, without its passage to the ground outside. */
const flat = (u: number) => 399.45 + 0.2 * min(1, max(0, (u - 12) / 18)), LANDING = 399.25;

/** Floor of the arcade with its steps, and the little ramp at the Wartburgweg; null: somewhere else. */
export function arcadeFloor(x: number, z: number, land: Land): number | null {
  if (PLAIN || x < 325 || x > 381 || z < 196 || z > 224) return null;
  const [u, v] = local(x, z), ground = (a: number, b: number) => { const [p, q] = at(a, b); return yardFloor(p, q) ?? land.surveyed(p, q) + land.raise(p, q); };
  if (u > 0 && u < LONG && v > EDGE && v < DEEP) {
    const e = (u - LONG) / MEET + 1, s = u > 22.8 ? (v - DEEP) / MEET + 1 : 0, t = max(e, s); if (t <= 0) return flat(u);
    return flat(u) + ((e > s ? ground(LONG + 0.05, v) : ground(u, DEEP + 0.05)) + 0.01 - flat(u)) * t;
  }
  if (box(u, v, STAIR)) { const g = ground(u, STAIR[2] - 0.1); return g + (399.47 - g) * min(1, (v - STAIR[2]) / (EDGE - STAIR[2])); }
  if (u > RAMP[0] - 0.1 && u < WEST + 0.1 && v >= DEEP && v < RAMP[3]) return v < RAMP[2] ? LANDING : LANDING + (ground(RAMP[0] - 0.5, RAMP[3]) + 0.02 - LANDING) * (v - RAMP[2]) / (RAMP[3] - RAMP[2]);
  return null;
}
/** How high the natural ground may reach below the floors; where the survey has no ground but guesses it under the house, it lay above them. */
function lid(u: number, v: number): number {
  if (box(u, v, [0, LONG, EDGE, DEEP])) return flat(u) - 0.14;
  if (box(u, v, [RAMP[0], 6.65, DEEP, NORTH + 0.1])) return LANDING - 0.08;
  return u > 6.65 && u < 22.8 && v >= DEEP && v < DEEP + 2.9 ? 399.3 : Infinity;
}

/** Whether something firm stands at a place; null: outside the house, where the world decides. */
export function firm(x: number, z: number): boolean | null {
  const [u, v] = local(x, z);
  if (box(u, v, [0, LONG, 0, DEEP])) return box(u, v, CORE) || u < 22.8 && v > CORE[3] || u < 0.5 || PILLARS.some(([a, b]) => hypot(a - u, b - v) < 0.42);
  if (box(u, v, [-0.1, LONG, EDGE - 0.25, 0.01])) return !(u > STAIR[0] + 0.2 && u < STAIR[1] - 0.2) && u < LONG - 0.6;
  if (box(u, v, STAIR)) return false;
  if (v > NORTH && v < SOUTH && u > WEST && u < curve(v)) return true;
  if (box(u, v, [WEST, 12.6, DEEP - 0.1, NORTH + 0.1])) return true;
  if (v >= SOUTH && v < 68 && u > 3.9 + (v - 65.8) * 2.4 && u < 10.9 - (v - SOUTH) * 0.5) return true;
  if (box(u, v, [LONG, LONG + 0.6, 0, DEEP + 0.6]) || box(u, v, [23.4, LONG, DEEP, DEEP + 0.6])) return false; // half cells of the survey's wall
  if (box(u, v, [RAMP[0], WEST, DEEP, RAMP[3]])) return false;
  return box(u, v, [RAMP[0] - 0.45, RAMP[0], DEEP, RAMP[3]]) ? true : null;
}

/** Height of what one can stand on up there, for whoever flies: roofs, saw-teeth, terraces with their railing; undefined: not this house. */
export function roofOver(x: number, z: number): number | undefined {
  if (PLAIN || x < 325 || x > 381 || z < 196 || z > 272) return undefined; const [u, v] = local(x, z);
  if (box(u, v, [0, LONG, 0, DEEP], 0.6)) return box(u, v, [-0.26, 33.7, 0.8, 11.8]) ? Y.attic : Y.roof;
  if (v < NORTH) return box(u, v, [6.4, 12.75, DEEP, NORTH]) ? 410.1 : undefined;
  if (v > SOUTH) return firm(x, z) ? 409.3 : undefined;
  const e = curve(v); if (u < WEST || u > e) return undefined; const k = TEETH.find(([a, b]) => v > a && v < b); if (k) return LOW + (HIGH - LOW) * (v - k[0]) / (k[1] - k[0]);
  return TERRACES.some(([a, b]) => v > a && v < b) ? u < WEST + 0.4 ? Y.edge : u > e - 0.35 ? 408.1 : u < 5.7 || u > e - 5.6 ? 406.55 : 409.65 : Y.edge;
}
/** Whether a body from `y` to `top` would be in the storeys above the arcade. */
export const inStoreys = (x: number, z: number, y: number, top: number) => !PLAIN && x > 325 && x < 381 && z > 196 && z < 219 && top > Y.soffit - 0.05 && y < Y.wall - 0.1 && box(...local(x, z), [0, LONG, 0, DEEP]);

/** Prepares the tile: the house of the survey gets its name, by which it is drawn by hand; the arcade becomes open, the ground stays below its floor. */
export function guardHpsz(t: Tile, base: number) {
  const x0 = 328, x1 = 381, z0 = 196, z1 = 272; if (PLAIN || t.x0 > x1 || t.x0 + TILE < x0 || t.z0 > z1 || t.z0 + TILE < z0) return;
  const [px, pz] = at(38.85, 12.8); for (let i = 0; i < t.roofId.length; i++) if (hypot(t.roofPos[i * 3] / 20 + t.cx - px, t.roofPos[i * 3 + 2] / 20 + t.cz - pz) < 0.6) { t.buildings[t.roofId[i] & 0x7fff][5] = NAME; break; }
  const grid = TILE / 2 + 3; for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) { const y = lid(...local(t.x0 + (c - 0.5) * 2, t.z0 + (r - 0.5) * 2)), k = r * grid + c; if (y < 1e9) t.height[k] = min(t.height[k], Math.round((y - base) * 100)); }
  for (let r = max(0, (z0 - t.z0) * 2); r < min(TILE * 2, (z1 - t.z0) * 2); r++) for (let c = max(0, (x0 - t.x0) * 2); c < min(TILE * 2, (x1 - t.x0) * 2); c++) {
    const f = firm(t.x0 + (c + 0.5) / 2, t.z0 + (r + 0.5) / 2), k = r * TILE / 4 + (c >> 3), bit = 1 << (c & 7); if (f) t.solid[k] |= bit; else if (f === false) t.solid[k] &= ~bit;
  }
}
