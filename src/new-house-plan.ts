/**
 * New house between Arkadis and the pink house on the Von Roll-Strasse, Arkadis itself, and the ground behind them up to the Wartburgweg: outlines, heights,
 * what is open and solid, and what changes in the tile of the world. Neither the survey nor the world know the house; they still have what was pulled down
 * for it (a low hall and the roof of the old ramp). Those two entries of the tile are reused, so that no new world is needed.
 * Measured with five photos of January 2027 whose cameras were solved together against the corners of Arkadis in swissBUILDINGS3D (about 0.2 m on the fronts).
 */
import { device } from './device';
import type { Houses } from './far-list';
import { keepBelow } from './hpsz-yard-plan';
import { TILE, type Tile } from './tile';
import type { P2 } from './town-buildings';

export const NAME = 'house-new', ARKADIS = 'house-arkadis';
const PLAIN = device.kind === 'safe', { hypot, max, min, floor, round } = Math;

/** Heights above sea: top of the house, of the parapet before its set-back storey, underside of the first floor; roofs and ledge of Arkadis. */
export const Y = { top: 420.2, terrace: 413.1, over: 401.1, low: 396.5, link: 412.9, wing: 416.9, tall: 420.55, ledge: 401.15, ledgeTop: 401.65 };
/** Corners of the house: street front, side to the pink house with a recess, back with the loggias, the two bent walls towards Arkadis. */
export const F0: P2 = [293.27, 218.25], F1: P2 = [293.37, 234.7], D0: P2 = [303, 234.7], D1: P2 = [303, 232.2], E1: P2 = [309.5, 232.7], E0: P2 = [309.5, 235.2], S: P2 = [318.5, 236.2], A: P2 = [319.64, 223.61], B: P2 = [311.66, 222.42], C: P2 = [310, 218.1];
/** Ground floor at the back, where the house hangs over. */
export const G1: P2 = [319.48, 225.35], G2: P2 = [308.5, 223.7], G3: P2 = [306.5, 218.9];
export const SETBACK = 1.74;
/** Corners of Arkadis: high house on the street corner, link to the new house, wing along the Wartburgweg side. */
export const T: P2[] = [[294.5, 209.6], [296.5, 193.5], [313.4, 195.8], [311.3, 211.8]], K: P2[] = [[293.6, 218.1], [294.5, 209.6], [307.9, 211.4], [307.2, 218.2]], W: P2[] = [[307.9, 211.4], [332.4, 214.6], [334.2, 200.3], [313.2, 197.6]];
/** Along the south front of the wing from the link, and inwards: the covered parking lies between these. */
export const PARK = { from: 3.4, to: 18.5, deep: 5.5, pillars: [8.4, 13.7] };
const E: P2 = [0.9916, 0.1295], N: P2 = [0.1295, -0.9916];
export const wing = (s: number, inward: number): P2 => [K[2][0] + E[0] * s + N[0] * inward, K[2][1] + E[1] * s + N[1] * inward];

/** Ramp to the garage: its northern and southern edge from the Wartburgweg down; it ends before a door below the link. */
export const NORTH: P2[] = [[332.6, 221.5], [324, 220.1], [319.4, 219.3], [316.6, 218.1]], SOUTH: P2[] = [[332.6, 225.8], [325, 224.8], [319.5, 224.1], [313.5, 223], [311, 221], [310.4, 218.1]];
const RAMP: P2[] = [[333, 221.5], ...NORTH, ...[...SOUTH].reverse(), [333, 225.8]], TOP = 331.5, FOOT = 315, DEEP = 2.85;
/** Ground of the lot: an even plane that meets the lane in the east and the passage in the west. */
export const level = (z: number) => 398.62 + (z - 214) * 0.014;
export const rampAt = (x: number, z: number) => level(z) - max(0, min(1, (TOP - x) / (TOP - FOOT))) * DEEP;
/** Asphalt of the yard with the covered parking and the passage; garden with the paved place beside it. */
export const YARD: P2[] = [[302.9, 217.9], [303.7, 211], wing(PARK.from, 0), wing(PARK.from, PARK.deep), wing(PARK.to, PARK.deep), wing(PARK.to, 0), [332.5, 214.6], [333, 214.7], [333, 221.5], ...NORTH, [310.4, 218.1], [311, 221], [313.5, 223], [319.5, 224.1], G1, G2, G3];
export const GARDEN: P2[] = [[333, 225.8], [332.6, 225.8], [325, 224.8], [319.5, 224.1], S, [318.4, 238.7], [325, 238.9], [325, 243.3], [333, 243.3]];
export const SHED = [321.3, 323.9, 225.9, 228.3], FENCE: P2[] = [[325, 243.3], [325, 238.9], [318.4, 238.7], [318.5, 236.3]];
export const POSTS: P2[] = [[330.8, 219.75], [327.9, 219.3], [325.3, 218.85]], PROPS: P2[] = [[311.6, 221.6], [310.5, 218.5]], TREES: P2[] = [[327.5, 236.2], [329.9, 228.6]];
const HOUSE: P2[] = [F0, F1, D0, D1, E1, E0, S, G1, G2, G3, [302.9, 217.9]];

export const inside = (ring: P2[], x: number, z: number) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > z !== d > z && x < (c - a) * (z - b) / (d - b) + a) odd = !odd; } return odd; };
/** Distance to a line of several pieces. */
const away = (line: P2[], x: number, z: number) => { let best = Infinity; for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], u = line[i][0] - a, v = line[i][1] - b, t = max(0, min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v))); best = min(best, hypot(a + u * t - x, b + v * t - z)); } return best; };
const near = (x: number, z: number) => x > 292 && x < 334 && z > 205 && z < 245;

/** Floor of the lot for whoever rides or walks there; null elsewhere. */
export function lotFloor(x: number, z: number): number | null {
  if (PLAIN || !near(x, z)) return null; if (inside(RAMP, x, z)) return rampAt(x, z);
  return inside(YARD, x, z) || inside(GARDEN, x, z) ? level(z) + 0.03 : null;
}
/** Open-ground covered zones below Arkadis and the new house: whoever flies below them cannot rise through the ceiling. */
const PARK_RING: P2[] = [wing(PARK.from, 0), wing(PARK.from, PARK.deep), wing(PARK.to, PARK.deep), wing(PARK.to, 0)];
const LINK_RING: P2[] = [[302.9, 217.9], [303.7, 211], K[2], K[3]];
const OVER_RING: P2[] = [S, G1, G2, G3, C, B, A];
/** Whether a body from `y` to `top` would be in the storeys above Arkadis parking, link passage or the new house overhang. */
export function inNewStoreys(x: number, z: number, y: number, top: number): boolean {
  if (PLAIN || !near(x, z) || top <= Y.over - 0.05 || y >= Y.top - 0.1) return false;
  if (top > Y.ledge - 0.05 && (y < Y.wing - 0.1 && inside(PARK_RING, x, z) || y < Y.link - 0.1 && inside(LINK_RING, x, z))) return true;
  return top > Y.over - 0.05 && y < Y.top - 0.1 && inside(OVER_RING, x, z);
}
/** Whether something firm stands at a place; null: the world decides. */
function firm(x: number, z: number): boolean | null {
  if (away(NORTH, x, z) < 0.3 || away(SOUTH, x, z) < 0.3 || away([NORTH[3], SOUTH[5]], x, z) < 0.4 || away(FENCE, x, z) < 0.3) return true;
  for (const [a, b] of [...POSTS, ...PROPS, ...PARK.pillars.map(s => wing(s, 0.55)), ...TREES]) if (hypot(a - x, b - z) < 0.32) return true;
  if (x > SHED[0] && x < SHED[1] && z > SHED[2] && z < SHED[3]) return true;
  if (inside(HOUSE, x, z)) return true;
  return inside(RAMP, x, z) || inside(YARD, x, z) || inside(GARDEN, x, z) ? false : null;
}

/** Walls and roofs of the volumes of the house as the survey would have them: outline, lower and upper edge. */
const VOLUMES: [P2[], number, number][] = [[[F0, F1, [F1[0] + SETBACK, F1[1]], [F0[0] + SETBACK, F0[1]]], Y.low, Y.terrace], [[[F0[0] + SETBACK, F0[1]], [F1[0] + SETBACK, F1[1]], D0, D1, E1, E0, S, A, B, C], Y.low, Y.top]];

const holds = (t: Tile) => t.x0 <= 292 && t.x0 + TILE >= 334 && t.z0 <= 190 && t.z0 + TILE >= 245;

/** The houses of the tile as they stand today, with names by which src/churches.ts draws them. Phones unpack the survey anew with the pictures: then once more. */
export function newVolumes(t: Tile, base: number) {
  if (!holds(t)) return;
  const find = (x: number, z: number) => { for (let i = 0; i < t.roofId.length; i++) if (hypot(t.roofPos[i * 3] / 20 + t.cx - x, t.roofPos[i * 3 + 2] / 20 + t.cz - z) < 0.4) return t.roofId[i] & 0x7fff; return -1; };
  const arkadis = find(334.2, 200.3), old = find(308.2, 234.4), roof = find(312.6, 222.4); if (arkadis < 0 || old < 0 || roof < 0) return;
  // What was pulled down leaves the tile, the new volumes take its number.
  const gone = (id: number) => (id & 0x7fff) === old || (id & 0x7fff) === roof, pos: number[] = [], id: number[] = [], wall: number[] = [], info: number[] = [], wid: number[] = [];
  const at = ([x, z]: P2, y: number) => [round((x - t.cx) * 20), round((y - base) * 20), round((z - t.cz) * 20)];
  for (const [ring, y0, y1] of VOLUMES) {
    const m = ring.length; for (const tri of triangles(ring)) { pos.push(...tri.flatMap(i => at(ring[i], y1))); id.push(old, old, old); }
    for (let i = 0; i < m; i++) { const p = ring[i], q = ring[(i + 1) % m], l = hypot(q[0] - p[0], q[1] - p[1]); for (const [c, y] of [[p, y0], [q, y0], [q, y1], [p, y0], [q, y1], [p, y1]] as [P2, number][]) { wall.push(...at(c, y)); info.push(c === p ? 0 : round(l * 100), round(l * 100), round((398.3 - base) * 100), round((y1 - base) * 100)); wid.push(old); } }
  }
  const roofs = [...t.roofId.keys()].filter(i => !gone(t.roofId[i])), walls = [...t.wallId.keys()].filter(i => !gone(t.wallId[i]));
  t.roofPos = Int16Array.from([...roofs.flatMap(i => [...t.roofPos.subarray(i * 3, i * 3 + 3)]), ...pos]); t.roofId = Uint16Array.from([...roofs.map(i => t.roofId[i]), ...id]);
  t.wallPos = Int16Array.from([...walls.flatMap(i => [...t.wallPos.subarray(i * 3, i * 3 + 3)]), ...wall]); t.wallInfo = Uint16Array.from([...walls.flatMap(i => [...t.wallInfo.subarray(i * 4, i * 4 + 4)]), ...info]); t.wallId = Uint16Array.from([...walls.map(i => t.wallId[i]), ...wid]);
  t.buildings[old] = [0xd4d3cb, 0x8f8c84, 3, 1];
  // The old house beside it: dusty pink, shutters and frames in a pale green-grey.
  let pink = -1; for (let i = 0; i < t.roofId.length && pink < 0; i++) { const x = t.roofPos[i * 3] / 20 + t.cx, z = t.roofPos[i * 3 + 2] / 20 + t.cz, k = t.roofId[i] & 0x7fff; if (k !== old && k !== roof && x > 292 && x < 306 && z > 233.5 && z < 236) pink = k; }
  if (pink >= 0) { const b = t.buildings[pink]; t.buildings[pink] = [0xa9827b, b[1], b[2], b[3], [3, 2.9, 1, b[3] ? 1 : 0, 0xa9b0a0, 0xbfc2b4, 0xa9a59c]]; }
  if (PLAIN) return; t.buildings[old][5] = NAME; t.buildings[arkadis][5] = ARKADIS;
  // One wall of the link has an entry of its own in the tile.
  for (let i = 0; i < t.wallId.length; i++) { const k = t.wallId[i] & 0x7fff, x = t.wallPos[i * 3] / 20 + t.cx, z = t.wallPos[i * 3 + 2] / 20 + t.cz; if (k !== arkadis && hypot(x - 307.9, z - 211.35) < 0.3) { t.buildings[k][5] = ARKADIS + '-link'; break; } }
}
/** Prepares a tile that was loaded: houses, ground and solid places become those of today. */
export function guardNewHouse(t: Tile, base: number) {
  if (!holds(t)) return; newVolumes(t, base);
  if (!PLAIN) {
    // The ground of the world keeps below the floors that are drawn here; beside the ramp its samples of 2 m would stand in it.
    const grid = TILE / 2 + 3; for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
      const x = t.x0 + (c - 0.5) * 2, z = t.z0 + (r - 0.5) * 2, k = r * grid + c; if (!near(x, z)) continue; const ramp = inside(RAMP, x, z) || away(NORTH, x, z) < 2.1 || away(SOUTH, x, z) < 2.1;
      if (ramp && rampAt(x, z) < level(z) - 0.15) t.height[k] = round((rampAt(x, z) - 0.6 - base) * 100); else if (inside(YARD, x, z) || inside(GARDEN, x, z)) t.height[k] = round((level(z) - 0.07 - base) * 100);
    }
    keepBelow(t, base, lotFloor, 300, 334, 207, 245);
  }
  for (let r = floor((205 - t.z0) * 2); r < (245 - t.z0) * 2; r++) for (let c = floor((292 - t.x0) * 2); c < (334 - t.x0) * 2; c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, f = PLAIN ? inside(HOUSE, x, z) || null : firm(x, z), k = r * TILE / 4 + (c >> 3), bit = 1 << (c & 7);
    if (f) t.solid[k] |= bit; else if (f === false) t.solid[k] &= ~bit;
  }
}
/** Cuts a ring into triangles, ear by ear. */
export function triangles(ring: P2[]): number[][] {
  const turn = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), area = ring.reduce((m, p, i) => m + turn([0, 0], p, ring[(i + 1) % ring.length]), 0), left = ring.map((_, i) => i), out: number[][] = [];
  while (left.length > 2) { let cut = -1; for (let i = 0; i < left.length && cut < 0; i++) {
    const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]], s = (p: P2, q: P2, r: P2) => turn(p, q, r) * Math.sign(area);
    if (s(ring[a], ring[b], ring[c]) > 1e-6 && !left.some(k => k !== a && k !== b && k !== c && s(ring[a], ring[b], ring[k]) >= 0 && s(ring[b], ring[c], ring[k]) >= 0 && s(ring[c], ring[a], ring[k]) >= 0)) { out.push([a, b, c]); cut = i; }
  } left.splice(max(0, cut), 1); }
  return out;
}

/** Far view: the boxes of what was pulled down become the new house, and Arkadis gets its colour. Middle, half length and width, turn, height of the eaves above sea. */
const BOXES: [x: number, z: number, long: number, wide: number, turn: number, top: number][] = [[299, 226.4, 4, 8.2, 0, Y.top], [311, 228.6, 8.2, 6.2, Math.PI - 0.1, Y.top], [294.2, 226.4, 0.9, 8.2, 0, Y.terrace]];
export function farNewHouse(h: Houses, coarse: (x: number, z: number) => number) {
  let n = 0; const plaster = 0xd69a, brown = 0x7a68;
  for (let k = 0; k < h.n; k++) {
    const x = h.x[k], z = h.z[k]; if (x > 292 && x < 306 && z > 237.5 && z < 242) h.wall[k] = 0xac0f; // the pink house
    if (x < 292 || x > 335 || z < 190 || z > 237.5) continue;
    if (z < 212) { h.wall[k] = brown; h.kind[k] = 0; h.rise[k] = 0; continue; }
    const b = BOXES[n++]; if (!b) { h.long[k] = h.wide[k] = 0.01; h.eaves[k] = 0; continue; }
    [h.x[k], h.z[k], h.long[k], h.wide[k], h.turn[k]] = b; h.eaves[k] = b[5] - coarse(b[0], b[1]); h.rise[k] = h.kind[k] = 0; h.wall[k] = plaster; h.roof[k] = 0x8c50;
  }
  return h;
}
/** The house on the map of the town. */
export const ONMAP: P2[] = [F0, F1, D0, D1, E1, E0, S, A, B, C];
