/**
 * Plan of the schoolhouse Kleinholz: its frame, outline and heights, the rhythm of its fronts, what lies on its roofs, and what stops a bicycle.
 * Outline from the official survey; heights, joints and windows measured on fronts straightened from aerial photos whose cameras were solved against it;
 * roof from the aerial image of 2024 (10 cm). The fronts that no photo shows follow the plan, which turns the same arm four times round a square.
 */
import { device } from './device';
import type { P2 } from './town-buildings';
import { TILE, type Tile } from './tile';

/** Name by which src/churches.ts finds the house. */
export const NAME = 'house-kleinholz';
/** The frame: u runs along the long fronts to the south-east, v along the gymnasium to the south-west; (0, 0) is where gymnasium and school meet in the west. */
const O: P2 = [-206.51, 894.13], U: P2 = [0.8451, 0.53461];
export const at = (u: number, v: number): P2 => [O[0] + u * U[0] - v * U[1], O[1] + u * U[1] + v * U[0]];
export const local = (x: number, z: number): P2 => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (z - O[1]) * U[0] - (x - O[0]) * U[1]];

/** Heights above sea: ground, boards at the foot, sills, windows and bands of the school from below, then the upper edges of the three roofs. */
export const Y = { foot: 417.6, base: 417.95, sill: 418.5, low: 418.66, lowTop: 420.97, band: 421.05, band1: 422.12, high: 422.28, highTop: 424.2, top: 424.28, roof: 425.65, raised: 426.42, gym: 424.5, soffit: 420.84 };
/** Depth to which windows lie behind the boards. */
export const DEEP = 0.3;

/**
 * Fronts of the school, each from left to right as seen from outside: corners, then upper and lower cells as kind and end in metres.
 * c corner glass, w window, b window with its blind down, h half down, l louvres, p boards, d small door with a round window, D glass door, A the same below an awning, o open.
 * `high`: from where to where the raised roof stands on it.
 */
export interface Front { from: P2; to: P2; up: string; low: string; high?: P2; }
const LONG = 'c.63 w2.83 l4.05 w5.52 l6.78 w9.17 w11.6 l12.83 w15.24 l16.5 w18.95 l20.17 w22.67 w25.09 l26.34 w28.82 l30.07 w32.5 l33.8 w36.27 l37.5 w39.28', DOWN = LONG.replace(/w/g, 'b').replace('b5.52', 'w5.52');
const ROW = 'p.65 p2.08 l3.3 b5.8 b8.35 l9.57 b12.08 l13.3 b15.8 l17.03 b19.46 b21.96 l23.16 b25.6 l26.8 b29.27 l30.46 b32.9 l34.1 ', END = 'c.75 b1.97 l3.2 b5.65 b8.1 b10.53 b12.95 l14.18 b15.38 c16.05', ENDLOW = 'c.75 b1.97 l3.2 A5.65 b8.1 b10.53 A12.95 l14.18 b15.38 c16.05';
export const FRONTS: Front[] = [
  { from: [55.32, 8.53], to: [16.04, 8.53], up: LONG, low: 'c.63 w2.83 l4.05 d5.52 l6.78 w9.17 w11.6 l12.83 w15.24 l16.5 h18.95 l20.17 p20.68 o39.28', high: [0, 6.25] },
  { from: [55.32, 24.58], to: [55.32, 8.53], up: END, low: ENDLOW, high: [0, 16.05] },
  { from: [50.4, 24.58], to: [55.32, 24.58], up: 'b1.85 b4.25 c4.92', low: 'b1.85 b4.25 c4.92', high: [0, 4.92] },
  { from: [50.4, 60.35], to: [50.4, 24.58], up: ROW + 'b35.77', low: 'p.6 d2.08 l3.3 b5.8 b8.35 l9.57 b12.08 l13.3 A15.8 l17.03 b19.46 w21.96 l23.16 D25.6 l26.8 w29.27 l30.46 b32.9 l34.1 b35.77' },
  { from: [34.35, 60.35], to: [50.4, 60.35], up: 'c.6 b1.65 l2.87 w5.4 p7.85 p10.35 p12.8 p15.3 p16.05', low: 'c.6 b1.65 l2.87 b5.4 p7.85 p10.35 p12.8 p15.3 p16.05' },
  { from: [34.35, 54.05], to: [34.35, 60.35], up: 'b1.95 l3.2 b5.65 c6.3', low: 'b1.95 l3.2 b5.65 c6.3' },
  { from: [-4.93, 54.05], to: [34.35, 54.05], up: DOWN, low: 'o3.65 p4.05 d5.52 l6.78 b9.17 b11.6 l12.83 b15.24 l16.5 A18.95 l20.17 b22.67 b25.09 l26.34 A28.82 l30.07 b32.5 l33.8 b36.27 l37.5 b39.28', high: [0, 6.25] },
  { from: [-4.93, 37.98], to: [-4.93, 54.05], up: END, low: 'c.75 b1.97 l3.2 b5.94 o16.07', high: [0, 16.07] },
  { from: [0, 37.98], to: [-4.93, 37.98], up: 'b1.85 b4.25 c4.93', low: 'b1.85 b4.25 c4.93', high: [0, 4.93] },
  { from: [0, 0], to: [0, 37.98], up: ROW + 'b36.5 l37.98', low: 'p.6 d2.08 l3.3 b4.64 o11.24 b13.3 A15.8 l17.03 b19.46 w21.96 l23.16 D25.6 l26.8 w29.27 l30.46 b32.9 l34.1 b36.5 l37.98' },
  { from: [16.04, 8.53], to: [16.04, -0.55], up: 'l1.15 b3.05 l4.27 b6.77 b9.08', low: 'o3.89 p4.27 b6.77 b9.08' },
];

/** Roofs u0, u1, v0, v1 with the upper edge of their walls. */
export const MAIN = [[0, 50.4, 8.53, 54.05], [0, 16.04, -1.4, 8.53], [34.35, 50.4, 54.05, 60.35]], RAISED = [[49.07, 55.32, 8.53, 24.58], [-4.93, 1.32, 37.98, 54.05]], GYM = [-14.52, 16.04, -50.77, 0];
/** Round skylights of the school and square ones of the gymnasium. */
export const DOMES: P2[] = [[22.9, 27.3], [25.4, 27.3], [27.8, 27.3], ...[29.8, 32.2].flatMap(v => [20.4, 22.9, 25.4, 27.8].map((u): P2 => [u, v])), [20.4, 34.7], [22.9, 34.7], [25.4, 34.7],
  [5.3, 1.5], [8.3, 1.5], [7.8, 6.2], [7.8, 9.3], [16.4, 17.2], [19.5, 17.2], [31.5, 18.8], [37.6, 18.8], [43.5, 17.3], [46.5, 17.3], [9.3, 21.2], [9.3, 27.4], [7.8, 33.3], [7.8, 36.3], [1.8, 45], [4.9, 45], [10.6, 43.4], [16.8, 43.4], [22.8, 43.4], [28.8, 45], [31.8, 45], [38.8, 34.8], [38.8, 41], [38.8, 47.2], [40.5, 26], [40.5, 29], [40.5, 53.1], [40.5, 56.1]].map(([u, v]): P2 => [u + 0.95, v + 0.2]);
export const HATCHES: P2[] = [-42.4, -25.8, -9.3].flatMap(v => [-7.4, 8.8].map((u): P2 => [u, v]));
/** Fields of solar panels u0, u1, v0, v1; the rows run along v. */
export const SOLAR = [[11.9, 19, 21.5, 30.3], [19, 26.1, 21.5, 25.1], [26.7, 36.3, 21.5, 25.1], [29.1, 36.3, 25.1, 30.3], [29.1, 36.3, 31.7, 36.8], [26.7, 36.3, 36.8, 40.4], [11.9, 19, 31.7, 40.4], [19, 26.1, 36.8, 40.4]].map(([a, b, c, d]) => [a + 0.95, b + 0.95, c + 0.2, d + 0.2]);
export const SOLAR_GYM = [[-11.7, 13.1, -39.5, -28.8], [-4.2, 5.7, -27.6, -24], [-11.7, 13.1, -23, -12.3], [-4.2, 5.7, -11.3, -7.6]];

/** What is open at the ground: the covered way through the northern arm, the hall before the entrance, the porch in the west; u0, u1, v0, v1. */
export const OPEN = [[0, 16.04, 4.64, 11.24], [15.84, 34.64, 8.53, 16.19], [-4.93, -1.28, 43.92, 54.05]];
export const PILLARS: P2[] = [[33.1, 8.95], [23.4, 8.95], [16.35, 8.95], [-4.5, 53.6]];
const BLOCK = [[0, 50.4, 8.53, 54.05], [0, 16.04, 0, 8.53], [34.35, 50.4, 54.05, 60.35], [50.4, 55.32, 8.53, 24.58], [-4.93, 0, 37.98, 54.05], GYM];
/** Device `safe` keeps the house of the survey: nothing may be open or solid that is not drawn. */
const PLAIN = device.kind === 'safe', { max, min, hypot } = Math;
const box = (u: number, v: number, [a, b, c, d]: number[], e = 0) => u > a - e && u < b + e && v > c - e && v < d + e;

/** Whether something firm stands at a place; null: outside the house, where the world decides. */
export function firm(x: number, z: number): boolean | null {
  const [u, v] = local(x, z); if (!BLOCK.some(r => box(u, v, r))) return null;
  return !OPEN.some(r => box(u, v, r)) || PILLARS.some(([a, b]) => hypot(a - u, b - v) < 0.32);
}

/** Prepares the tile: the house of the survey gets its name, by which it is drawn by hand; the covered ways become open. */
export function guardKleinholz(t: Tile) {
  if (PLAIN || t.x0 > -160 || t.x0 + TILE < -245 || t.z0 > 975 || t.z0 + TILE < 840) return;
  const [px, pz] = at(50.4, 60.35); for (let i = 0; i < t.roofId.length; i++) if (hypot(t.roofPos[i * 3] / 20 + t.cx - px, t.roofPos[i * 3 + 2] / 20 + t.cz - pz) < 0.6) { t.buildings[t.roofId[i] & 0x7fff][5] = NAME; break; }
  for (let r = max(0, (840 - t.z0) * 2); r < min(TILE * 2, (975 - t.z0) * 2); r++) for (let c = max(0, (-245 - t.x0) * 2); c < min(TILE * 2, (-160 - t.x0) * 2); c++) {
    const f = firm(t.x0 + (c + 0.5) / 2, t.z0 + (r + 0.5) / 2), k = r * TILE / 4 + (c >> 3), bit = 1 << (c & 7); if (f) t.solid[k] |= bit; else if (f === false) t.solid[k] &= ~bit;
  }
}
