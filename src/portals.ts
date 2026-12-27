import * as THREE from 'three';
import { device } from './device';
import { Strips } from './kit';
import { TILE, type Tile } from './tile';
import type { Deck, World } from './world';

/**
 * Hausmattbrücke with the folded portal at the east mouth of the Hausmatt tunnel: one flat girder over the whole Aare between closed parapets,
 * which rise as slanting beams to a ridge and fall to the hillside; legs run from below the ridge down to the river path.
 *
 * Plan from the survey (deck and the walls around it). Heights from two photos whose cameras were solved from roofs and banks around, good to
 * about 0.3 m; the survey and the surface model do not have the portal. Guessed: ribs of the ceiling, the lintel, all that is behind the legs.
 *
 * Both sides have the same shape, the south side stands `shift` metres farther east. A place on a side is `x` as on the north side, height and
 * `d`, the distance inwards from its outer face.
 */
interface Side { line: number[][]; n: [number, number]; shift: number }
const NORTH: Side = { shift: 0, n: [0.16, 0.987], line: [[48.8, 534.1], [60.6, 531.9], [77.2, 528.6], [101.5, 525.7], [135.2, 520.3], [138.4, 519.6], [142.2, 518.6], [145.4, 517.7], [149.9, 516.1], [157.3, 513.7]] };
const SOUTH: Side = { shift: 2.6, n: [-0.16, -0.987], line: [[51.3, 549.7], [63.2, 548.2], [80, 546], [103.8, 541.1], [114.9, 539.3], [137.7, 535.6], [142.7, 535.1], [147.7, 534.9], [160.6, 534.9]] };
const SIDES = [NORTH, SOUTH];
/** Thickness of the parapets, and height of the underside of the girder. */
const BAND = [[77, 2.4], [113, 1.3], [135, 1.3], [147, 1.5], [157, 0.5]], UNDER = [[57, 393.75], [90, 393.8], [106, 393.75], [120, 393.5], [135, 393.1], [146, 392.75], [152, 392.2], [158, 391.2]];
/** Height of the parapet above the deck; where the beams leave it; ridge, hillside end and foot; where the side walls end and the tube begins. */
const HIGH = 1.4, RISE = 109, LOW = 97.2, RIDGE = [74.7, 403.73], HILL = [49.1, 401.13], FOOT = 390.4, FACE = 64.4, ABUTMENT = 65.2, PLATE = 2.4, ROOF = 0.75;
/** Leg from the foot to the ridge: x of its two edges, and how far out it stands. */
const LEG = { low: [62.4, 63.8, -0.6], high: [73.1, 74.6, 0], top: 402.55 };
/** Masts on the parapets, x on the north side. */
const MASTS = [110.5, 132];

const mix = (table: number[][], x: number) => { let i = 1; while (i < table.length - 1 && table[i][0] < x) i++; const [a, b] = [table[i - 1], table[i]], t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * t; };
const at = ({ line, n, shift }: Side, x: number, y: number, d: number) => [x + shift + n[0] * d, y, mix(line, x + shift) + n[1] * d];
/** The way back: x and d of a point of the plan. */
const on = ({ line, n, shift }: Side, x: number, z: number) => { let d = 0; for (let i = 0; i < 3; i++) d = (z - mix(line, x - n[0] * d)) / n[1]; return [x - n[0] * d - shift, d]; };

/** The deck this file draws all by itself. */
export const isHausmatt = (d: Deck) => d.n === 'Gäustrasse' && Math.abs(d.o[0] - 108) < 9;
/** Places it needs besides its deck: the hillside end of the portal. */
export const HILLSIDE = [...NORTH.line[0], ...SOUTH.line[0]];

/** Whether something of bridge or portal stands there for one at height y; null where they have no say. */
export function portalWall(x: number, z: number, y: number): boolean | null {
  if (x < 48 || x > 161 || z < 512 || z > 551) return null;
  const sides = SIDES.map(s => on(s, x, z)), [[p, d], [q, e]] = sides;
  if (d < -0.7 || e < -0.7 || Math.min(p, q) < HILL[0] - 0.4) return null;
  const plan = d > -0.15 && e > -0.15, first = Math.max(p, q);
  if (y === Infinity) return plan && (first < ABUTMENT || d < mix(BAND, p) || e < mix(BAND, q)) ? true : null;
  if (y > 399.5) return plan && first < RIDGE[0] ? true : null; // nobody gets onto the roof
  if (y < 393) {
    if (plan && first < ABUTMENT + 0.1) return true;
    const foot = ([a, b]: number[]) => [0.3, 1.8].some(h => { const t = (y + h - FOOT) / (LEG.top - FOOT), [u, v, o] = LEG.low.map((l, i) => l + (LEG.high[i] - l) * t); return a > u - 0.15 && a < v + 0.15 && b > o - 0.15 && b < o + PLATE + 0.15; });
    return sides.some(foot) ? true : null;
  }
  if (first < FACE && d > 1 && e > 1) return null; // the tube knows its own walls
  if (plan && (d < mix(BAND, p) || e < mix(BAND, q)) && first < 158) return true;
  return first > FACE + 1 && plan && first < 156 ? false : null;
}
/** The underside of the bridge above one on the river path. */
export const portalCeiling = (x: number, z: number, y: number) => { if (y > 393 || x < 60 || x > 158 || z < 512 || z > 551) return Infinity; const [[p, d], [, e]] = SIDES.map(s => on(s, x, z)); return d > 0 && e > 0 ? mix(UNDER, p) : Infinity; };

/** Masts: [x, y, z, angle], arm towards the road. */
let all: number[][] | null = null;
const masts = (world: World) => { const deck = world.data.decks.find(isHausmatt); return all ??= deck ? SIDES.flatMap(s => MASTS.map(x => { const [a, , c] = at(s, x, 0, 0.6); return [a, world.level(deck, a, c) + HIGH, c, Math.atan2(s.n[1], s.n[0])]; })) : []; };
/** Those with their feet in a tile. */
export const mastsIn = (world: World, t: Tile) => masts(world).filter(([a, , c]) => a >= t.x0 && a < t.x0 + TILE && c >= t.z0 && c < t.z0 + TILE);
/** Where they shine, as feet of lamps 5.6 m high. */
let shining: number[][] | null = null;
export const mastLights = (world: World) => shining ??= masts(world).map(([x, y, z, a]) => [x + Math.cos(a) * 1.3, y + 3.2, z + Math.sin(a) * 1.3]);

const light = new THREE.Color(0xd6dadc), pale = new THREE.Color(0xe0e4e6), shade = new THREE.Color(0xb4b8b8), dark = new THREE.Color(0x878b8c), iron = new THREE.Color(0x8b9294), dim = new THREE.Color(0x969b9d), gloom = new THREE.Color(0x747a7c); // the last two: inside, where little sky gets in

/** A body between two faces of four corners each, its faces turned outwards. */
function body(s: Strips, a: number[][], b: number[][], color: THREE.Color) {
  const mid = [0, 1, 2].map(k => [...a, ...b].reduce((v, p) => v + p[k], 0) / 8);
  for (const f of [a, b, ...a.map((_, i) => [a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]])]) {
    const [p, q, r, t] = f, u = r.map((v, k) => v - p[k]), w = t.map((v, k) => v - q[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], c = [0, 1, 2].map(k => (p[k] + q[k] + r[k] + t[k]) / 4 - mid[k]);
    if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] > 0) s.quad(p, q, r, t, color); else s.quad(t, r, q, p, color);
  }
}

export function hausmatt(world: World, deck: Deck, s: Strips) {
  const top = (side: Side, x: number, d = 0) => { const [a, , b] = at(side, x, 0, d); return world.level(deck, a, b); };
  const step = device.kind === 'full' ? 4 : 8, from = FACE + 1.6, to = 157;
  const stations = Array.from({ length: Math.ceil((to - from) / step) + 1 }, (_, i) => Math.min(to, from + i * step));
  for (const side of SIDES) {
    const plate = (c: number[][], d0: number, d1: number, color = light) => body(s, c.map(([x, y]) => at(side, x, y, d0)), c.map(([x, y]) => at(side, x, y, d1)), color);
    // Parapet and girder: outside in two bands, inside a light foot, a recess and the coping.
    const profile = stations.map(x => { const w = mix(BAND, x), r = top(side, x, w), p = r + HIGH; return [[mix(UNDER, x), 0.3], [p - 1.1, 0.3], [p - 1.1, 0], [p, 0], [p, w], [r + 0.95, w], [r + 0.95, w - 0.22], [r + 0.5, w - 0.22], [r + 0.5, w], [r - 0.1, w]].map(([y, d]) => at(side, x, y, d)); });
    const colors = [light, dark, light, pale, light, dark, shade, pale, pale];
    for (let i = 0; i + 1 < profile.length; i++) { const [a, b] = [profile[i], profile[i + 1]]; colors.forEach((c, k) => side === NORTH ? s.quad(a[k], b[k], b[k + 1], a[k + 1], c) : s.quad(b[k], a[k], a[k + 1], b[k + 1], c)); }
    const w = mix(BAND, to), r = top(side, to, w), e = [[at(side, to, 390.5, 0), at(side, to, r + HIGH, 0), at(side, to, r + HIGH, w), at(side, to, 390.5, w)]]; s.quad(e[0][0], e[0][1], e[0][2], e[0][3], light);
    // West of the legs they run on in front of the side wall.
    const p = top(side, 62) + HIGH; plate([[57, p], [from, p], [from, p - 1.1], [57.6, p - 1.1]], 0, 0.44); plate([[57.6, p - 1.1], [from, p - 1.1], [from, 393.75], [59.2, 393.75]], 0.3, 0.44);
    // The two beams, the leg, the beam on the slope and the wall between them.
    const inner = [73.9, 402.65], rise = top(side, RISE) + HIGH, low = top(side, LOW) + HIGH, d0 = 0.012;
    plate([[RISE, rise], RIDGE, inner, [LOW, low - 0.05]], d0, PLATE, light);
    plate([RIDGE, HILL, [54, 398.8], inner], d0, PLATE, light);
    { const c = (l: number[], y: number, b: number) => [at(side, l[0], y, l[2] + b), at(side, l[1], y, l[2] + b)], f = (b: number) => { const [u, v] = c(LEG.high, LEG.top, b), [g, h] = c(LEG.low, FOOT, b); return [u, v, h, g]; }; body(s, f(0), f(PLATE - 0.2), pale); }
    plate([HILL, [54, 398.8], [62.8, FOOT], [61.4, FOOT]], -0.08, PLATE - 0.1, light);
    plate([[54, 398.8], [FACE, 400.86], [67.6, 396.3], [57.98, 395]], 0.45, 1.6, light); plate([[57.98, 395], [67.6, 396.3], [67.9, 393.7], [59.45, 393.6]], 0.45, 1.6, light);
    // The inner half ends where the tube begins, whose walls stand 0.4 m farther back.
    plate([[FACE - 0.2, 400.78], [FACE, 400.86], [67.6, 396.3], [FACE - 0.2, 396]], 1.6, PLATE - 0.12, dim); plate([[FACE - 0.2, 396], [67.6, 396.3], [67.9, 393.7], [FACE - 0.2, 393.6]], 1.6, PLATE - 0.12, dim);
    plate([[59.45, 393.6], [ABUTMENT, 393.7], [ABUTMENT, 390], [62.8, 390]], 0.45, PLATE, shade);
  }
  const across = (x: number, y: number, d: number) => SIDES.map(q => at(q, x, y, d));
  // Underside of the girder, abutment, roof with two ribs, lintel above the mouth.
  for (let i = 0; i + 1 < stations.length; i++) { const [a, b] = [stations[i], stations[i + 1]], [n, m] = across(a, mix(UNDER, a), 0.3), [k, l] = across(b, mix(UNDER, b), 0.3); s.quad(n, k, l, m, shade); }
  const wall = (x0: number, x1: number, y0: number, y1: number, d: number, color: THREE.Color) => { const [a, b] = across(x0, y0, d), [c, e] = across(x1, y0, d), up = (v: number[]) => [v[0], y1, v[2]]; body(s, [a, b, e, c], [a, b, e, c].map(up), color); };
  wall(ABUTMENT - 0.5, ABUTMENT, 389.6, 393.74, 0.5, shade);
  const roof = (x: number) => RIDGE[1] + (x - RIDGE[0]) * (RIDGE[1] - HILL[1]) / (RIDGE[0] - HILL[0]) - 0.02;
  const lid = (x: number, y: number) => across(x, roof(x) + y, PLATE - 0.05), [a, b] = lid(RIDGE[0] - 0.25, 0), [c, e] = lid(HILL[0], 0), [f, g] = lid(RIDGE[0] - 0.7, -ROOF), [h, i] = lid(HILL[0], -ROOF);
  body(s, [a, b, e, c], [f, g, i, h], light);
  { const [p, q] = lid(RIDGE[0] - 0.9, -ROOF - 0.02), [u, v] = lid(HILL[0], -ROOF - 0.02); s.quad(p, q, v, u, gloom); }
  for (const t of [0.33, 0.67]) { const q = (x: number, y: number, k: number) => { const [u, v] = lid(x, y); return u.map((o, j) => o + (v[j] - o) * (t + k)); }; body(s, [q(73.8, -ROOF, -0.012), q(73.8, -ROOF, 0.012), q(FACE, -ROOF, 0.012), q(FACE, -ROOF, -0.012)], [q(73.8, -ROOF - 0.22, -0.012), q(73.8, -ROOF - 0.22, 0.012), q(FACE, -ROOF - 0.22, 0.012), q(FACE, -ROOF - 0.22, -0.012)], dark); }
  const mouth = world.data.tunnels?.find(t => t.n === 'Tunnel Hausmatt'); if (mouth) wall(FACE - 0.4, FACE + 0.02, mouth.p[1] + mouth.h, roof(FACE) - ROOF + 0.02, PLATE - 0.15, gloom);
  // Fence at the hillside end.
  const [u, v] = across(HILL[0] + 0.2, HILL[1], 0.1), l = Math.hypot(v[0] - u[0], v[2] - u[2]), n = Math.round(l / 2);
  for (const y of [0.1, 0.6, 1.1]) s.ribbon([...u, ...v], 0.02, 0, y, iron, 0.04);
  for (let k = 0; k <= n; k++) s.box(u[0] + (v[0] - u[0]) * k / n, HILL[1] - 0.1, HILL[1] + 1.1, u[2] + (v[2] - u[2]) * k / n, (v[0] - u[0]) / l, (v[2] - u[2]) / l, 0.025, 0.025, iron);
}
