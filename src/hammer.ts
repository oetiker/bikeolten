/**
 * Stadtteilverbindung Hammer: the link for bikes and people from the bank of the Dünnern below the station Olten Hammer to Olten SüdWest, as planned.
 * All numbers come from src/hammer-plan.json (fitted to the survey), the ground from tools/hammer.py; in a world without it nothing is drawn and nothing asked.
 * Places are given as `u` along the link and `v` to the right of it. Here: where floor, walls and ceiling are, and how light it is. What one sees: src/hammer-look.ts.
 */
import plan from './hammer-plan.json';

const [OX, OZ] = plan.origin, LEN = Math.hypot(plan.along[0], plan.along[1]), DX = plan.along[0] / LEN, DZ = plan.along[1] / LEN;
export const ORIGIN = [OX, OZ], ALONG = [DX, DZ];
export const CEILING = plan.ceiling, END = plan.bridges.south[1], COVER = plan.covered, ARC = plan.arc;
const { one, two, middle } = plan.stairs, { rail } = plan;

/** Straight pieces between the points and beyond them, rounded over `w` metres on both sides of every corner. The same in tools/hammer.py. */
function bent(at: number[][], w: number): (u: number) => number {
  const g = at.slice(1).map((q, i) => (q[1] - at[i][1]) / (q[0] - at[i][0]));
  return u => { let h = at[0][1] + g[0] * (u - at[0][0]); for (let i = 1; i < g.length; i++) { const t = u - at[i][0]; if (t > -w) h += (g[i] - g[i - 1]) * (t >= w ? t : (t + w) ** 2 / (4 * w)); } return h; };
}
const [A, B, C, E] = plan.dip.at;
/** Height of the way, and how much deeper the side of the bikes lies below the middle stairs. */
export const level = bent(plan.profile.at, plan.profile.round), dip = bent([[A - 99, 0], [A, 0], [B, plan.dip.deep], [C, plan.dip.deep], [E, 0], [E + 99, 0]], plan.dip.round);
const line = (p: number[][]) => (u: number) => { let i = 1; while (i < p.length - 1 && p[i][0] < u) i++; const [a, b] = [p[i - 1], p[i]], t = Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * t; };
/** Walls on the left and right, and the edge between bikes and walkers. */
export const left = line(plan.left), right = line(plan.right), mid = line(plan.middle);
/** Upper edge of the walls at the mouths: from the roof down to a low kerb, like wings. */
export const wing = (u: number) => { const { north: n, south: s, kerb, roof, curve } = plan.wing, t = Math.max(0, Math.min(1, Math.max((u - n[0]) / (n[1] - n[0]), (u - s[0]) / (s[1] - s[0])))), low = level(u) + kerb; return low + (roof - low) * (1 - t) ** curve; };

/** The middle stairs: steps up to a landing, from there one flight over the bikes to the platform. */
export const LANDING = level(79.5) + middle.rise, FLIGHT = (middle.top - LANDING) / (middle.up[0] - middle.up[1]), UNDER = 0.24;
const [M0, M1, M2, M3] = middle.box, [F0, F1] = middle.landing;
/** Openings in the ceiling: room one, the middle stairs, those to platform 2/3; [u0, u1, v0, v1]. */
export const WELLS = [[one.room[0], one.room[1], one.room[2], one.end], [F0 - 0.2, F1 + 0.2, middle.up[1], 0.4], [two.at[0] - 1.7, two.at[1] + 1.7, two.up[0] + 2.5, two.up[1]]];
const inside = (q: number[], u: number, v: number) => u > q[0] && u < q[1] && v > q[2] && v < q[3];

let U = 0, V = 0;
/** Sets U and V; false far from the link. */
function at(x: number, z: number): boolean {
  if (x < -590 || x > -462 || z < 138 || z > 308) return false;
  U = (x - OX) * DX + (z - OZ) * DZ; V = (z - OZ) * DX - (x - OX) * DZ; return U >= 0 && U <= END && V > -12 && V < 14;
}
export const uv = (x: number, z: number): [number, number] => [(x - OX) * DX + (z - OZ) * DZ, (z - OZ) * DX - (x - OX) * DZ];
export const xz = (u: number, v: number): [number, number] => [OX + DX * u - DZ * v, OZ + DZ * u + DX * v];

const floorAt = () => level(U) - (V < mid(U) ? dip(U) : 0);
const covered = () => U < COVER[1] && U > COVER[0] + ARC * Math.sqrt(Math.max(0, 1 - (2 * (V - left(U)) / (right(U) - left(U)) - 1) ** 2));
/** The lowest thing above: ceiling, or the flight of stairs over the bikes. */
function soffit(): number {
  if (U > F0 && U < F1 && V < middle.box[3] && V > middle.up[1]) return LANDING - UNDER + FLIGHT * Math.max(0, middle.up[0] - V) - 0.05;
  return covered() && !WELLS.some(q => inside(q, U, V)) ? CEILING : Infinity;
}
/** Whether something at height y, at the place U and V, is down in the link and not above or below it. */
const here = (y: number) => { const f = level(U); return y > f - 1.6 && y < Math.min(CEILING + 0.2, f + 3.6); };
/** 0 free, 1 a wall or something in the way, 2 behind the walls. */
function what(): 0 | 1 | 2 {
  const l = left(U), r = right(U);
  if (V < l) return V > l - 1.2 ? 1 : 2;
  if (V <= r) return rail.some(([a, b]) => U > a && U < b && Math.abs(V - mid(U)) < 0.1) || (U > M0 && U < M1 && V > M2 - 0.1 && V < M3) ? 1 : 0;
  if (inside([...one.room.slice(0, 3), one.room[3]], U, V)) return inside(one.lift, U, V) || (U > one.first[0] - 0.1 && V > one.first[2]) ? 1 : 0;
  if (inside(two.room, U, V)) return inside(two.lift, U, V) ? 1 : 0;
  return V < r + 1.2 || (U > one.room[0] - 1.2 && U < one.room[1] + 1.2) || (U > two.room[0] - 1.2 && U < two.room[1] + 1.2) ? 1 : 2;
}

/** Floor under something at height y, or null where the link has no say. */
export function linkFloor(x: number, z: number, y: number): number | null { return at(x, z) && here(y) && (what() < 2) ? floorAt() : null; }
/** Whether a wall, a rail or the stairs stand there for something at height y; null where the link has no say. */
export function linkWall(x: number, z: number, y: number): boolean | null { if (!at(x, z) || !here(y)) return null; const w = what(); return w === 2 ? null : w === 1; }
/** What is above; null where the link has no say. */
export function linkCeiling(x: number, z: number, y: number): number | null { return at(x, z) && here(y) && what() < 2 ? soffit() : null; }
/** `y` where something at that height is down in the link, else Infinity: for those that ask what blocks the way without a height. */
export function linkDepth(x: number, z: number, y: number): number { return at(x, z) && here(y) && V > left(U) - 1.2 && V < right(U) + 1.2 ? y : Infinity; }

const near = (q: number[]) => Math.hypot(Math.max(0, q[0] - U, U - q[1]), Math.max(0, q[2] - V, V - q[3]));
/** How far daylight reaches from the mouths, and from the wells with their share. */
export const REACH = 7, SHARE = [[3.2, 0.85], [2.2, 0.6], [2.6, 0.7]];
/** Lamps in the ceiling: first one, spacing, the two rows and by how much the second is shifted. */
export const LAMPS = { from: 41.2, to: 105, gap: 5.6, rows: [-2.7, 2.3], shift: 2.8 };
/** How dark it is there compared with outside, and how strong the light of the lamps; null where the link has no say. */
export function linkCave(x: number, z: number, y: number): [number, number] | null {
  if (!at(x, z) || !here(y) || U < COVER[0] - 3 || U > COVER[1] + 3) return null;
  let dark = (1 - Math.exp(-Math.max(0, U - COVER[0] - 2) / REACH)) * (1 - Math.exp(-Math.max(0, COVER[1] - U) / REACH));
  WELLS.forEach((q, i) => { dark *= 1 - SHARE[i][1] * Math.exp(-near(q) / SHARE[i][0]); });
  const k = Math.max(0, Math.min(1, (U - COVER[0] + 3) / 6, (COVER[1] + 3 - U) / 6)); return [dark * 0.96, k * 0.75];
}
/** Moves a camera away from walls and ceiling. */
export function linkKeep(p: { x: number; y: number; z: number }, room: number) {
  if (!at(p.x, p.z) || !here(p.y - 1)) return;
  const l = left(U) + room, r = right(U) - room, v = V, top = soffit(); if (U < COVER[0] - 4 || U > COVER[1] + 6 || v < l - 1.2 || v > r + 1.2) return;
  if (v < l || (v > r && what() === 1)) { const d = (v < l ? l : r) - v; p.x -= DZ * d; p.z += DX * d; }
  p.y = Math.min(p.y, top - room);
}
/** Height of its roof below houses that stand on it, else -Infinity. */
export function linkRoof(x: number, z: number): number { return at(x, z) && U > COVER[0] && U < COVER[1] && ((V > left(U) - 5 && V < right(U) + 4) || WELLS.some(q => inside([q[0] - 1, q[1] + 1, q[2] - 1, q[3] + 1], U, V))) ? CEILING + 0.4 : -Infinity; }
/** For the shader of people: the light of the ceiling lamps on whoever walks inside. */
export const LAMPLIGHT = /* glsl */`{ vec3 to_ = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz - vec3(${OX.toFixed(2)}, 0., ${OZ.toFixed(2)}); float along_ = dot(to_.xz, vec2(${DX.toFixed(5)}, ${DZ.toFixed(5)})), side_ = dot(to_.xz, vec2(${(-DZ).toFixed(5)}, ${DX.toFixed(5)}));
          if (to_.y > 396.5 && to_.y < ${CEILING.toFixed(1)} && side_ > -7.5 && side_ < 9.) reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .88, .73) * .55 * smoothstep(${(COVER[0] - 2).toFixed(1)}, ${(COVER[0] + 4).toFixed(1)}, along_) * smoothstep(${(COVER[1] + 2).toFixed(1)}, ${(COVER[1] - 4).toFixed(1)}, along_); }`;
/** The strips between the link and the Hammerallee on both banks, [u0, u1, v0, v1]: the ground there is too coarse for two walls so close and is drawn with the link. */
export const BANKS = [[0.42, 15.6, -6.42, -2], [26.9, 35.1, -6.42, -5.25]], BANK_RINGS = BANKS.map(b => [[0, 2], [1, 2], [1, 3], [0, 3]].flatMap(([u, v]) => xz(b[u], b[v])));
