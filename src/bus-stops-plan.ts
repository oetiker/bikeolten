/**
 * Bus stops: where posts, shelters and yellow zigzag lines are (src/bus-stops.json, made by tools/bus_stops.py) and what of them is in the way. The world is not
 * changed: a tile is put right when it is unpacked (`guardStops`), src/bus-stops.ts draws, src/markings.ts paints.
 */
import raw from './bus-stops.json';
import { TILE, type Tile } from './tile';

/** Heading of the bus, as everywhere: along (sin, cos). It halts with the post on its right. */
export type Stop = [name: string, x: number, z: number, heading: number];
/** What stands at a place: a shelter; only its glass and bench, below a roof that the world has; a shelter without panes at its ends, because a way leads through. */
export const enum Kind { Shelter, Screen, Open }
/** Middle, direction to the open side, metres along and across. */
export type Shelter = [x: number, z: number, angle: number, long: number, deep: number, kind: Kind];
/** Below the long roofs at the station; `top`: metres above sea. */
export type Column = [x: number, z: number, top: number];
export const stops = raw.stops as unknown as Stop[], shelters = raw.shelters as unknown as Shelter[], columns = raw.columns as unknown as Column[];
/** Zigzag lines as [x, z, ...]. */
export const zigzags = raw.lines as number[][];
/** Metres from the ground to the top of the roof of a shelter; how far it reaches over its walls; the depth of the bench. */
export const ROOF = 2.56, OVER = 0.12, BENCH = 0.42;

const { abs, ceil, cos, floor, hypot, sin } = Math, BITS = TILE * 2;
const within = ([x, z, a, long, deep]: Shelter, px: number, pz: number, more: number) => abs((px - x) * cos(a) - (pz - z) * sin(a)) < long / 2 + more && abs((px - x) * sin(a) + (pz - z) * cos(a)) < deep / 2 + more;
/** Shelters with a roof of their own, by squares of 32 m: asked for with every step of a flight. */
const roofs = new Map<number, Shelter[]>(), square = (x: number, z: number) => floor(x / 32) * 4096 + floor(z / 32);
for (const s of shelters) if (s[5] !== Kind.Screen) for (const k of new Set([-5, 0, 5].flatMap(a => [-5, 0, 5].map(b => square(s[0] + a, s[1] + b))))) (roofs.get(k) ?? roofs.set(k, []).get(k)!).push(s);
/** Height above sea of the roof of a shelter at a point, or null: who flies stands on it. */
export function shelterRoof(x: number, z: number, terrain: (x: number, z: number) => number): number | null {
  const s = roofs.get(square(x, z))?.find(s => within(s, x, z, OVER)); return s ? terrain(s[0], s[1]) + ROOF : null;
}

/** The world has the outline of a few shelters as a house without windows: walls and roofs that lie wholly on a shelter go. Phones unpack them anew each time: then again. */
export function clearShelters(t: Tile): Shelter[] {
  const mine = shelters.filter(s => s[5] !== Kind.Screen && abs(s[0] - t.cx) < TILE / 2 + 20 && abs(s[1] - t.cz) < TILE / 2 + 20), hit = new Set<Shelter>(); if (!mine.length) return [];
  const old = (ids: Uint16Array, pos: Int16Array) => {
    const on = new Map<number, Shelter | null>();
    ids.forEach((id, i) => { const x = t.cx + pos[i * 3] * 0.05, z = t.cz + pos[i * 3 + 2] * 0.05, was = on.get(id); if (was !== null) on.set(id, was === undefined ? mine.find(s => within(s, x, z, 0.8)) ?? null : within(was, x, z, 0.8) ? was : null); });
    for (const s of on.values()) if (s) hit.add(s); return on;
  };
  const keep = <A extends Int16Array | Uint16Array>(a: A, ids: Uint16Array, on: Map<number, Shelter | null>): A => { const n = a.length / ids.length; return a.filter((_, i) => !on.get(ids[floor(i / n)])) as A; };
  const walls = old(t.wallId, t.wallPos), roofs = old(t.roofId, t.roofPos); if (!hit.size) return [];
  t.wallPos = keep(t.wallPos, t.wallId, walls); t.wallInfo = keep(t.wallInfo, t.wallId, walls); t.wallId = keep(t.wallId, t.wallId, walls);
  t.roofPos = keep(t.roofPos, t.roofId, roofs); t.roofId = keep(t.roofId, t.roofId, roofs); return [...hit];
}

/** Makes posts, panes, benches and columns solid, and takes away the plain poles, benches, bins and plants that the world had put there. */
export function guardStops(t: Tile) {
  delete t.objects.bus;
  const put = (x: number, z: number, on = true) => { const c = floor((x - t.x0) * 2), r = floor((z - t.z0) * 2); if (c >= 0 && r >= 0 && c < BITS && r < BITS) { const k = r * (BITS / 8) + (c >> 3), bit = 1 << (c & 7); if (on) t.solid[k] |= bit; else t.solid[k] &= ~bit; } };
  const close = (x: number, z: number) => abs(x - t.cx) < TILE / 2 + 8 && abs(z - t.cz) < TILE / 2 + 8;
  for (const s of clearShelters(t)) { const r = hypot(s[3], s[4]) / 2 + 0.6; for (let x = s[0] - r; x < s[0] + r; x += 0.25) for (let z = s[1] - r; z < s[1] + r; z += 0.25) if (within(s, x, z, 0.5)) put(x, z, false); }
  for (const [, x, z] of stops) if (close(x, z)) put(x, z);
  for (const [x, z] of columns) if (close(x, z)) put(x, z);
  const mine = shelters.filter(s => close(s[0], s[1])); if (!mine.length) return;
  for (const [x, z, a, long, deep, kind] of mine) {
    const at = (u: number, v: number) => put(x + cos(a) * u + sin(a) * v, z - sin(a) * u + cos(a) * v), n = ceil(long / 0.08), m = ceil(deep * 0.75 / 0.08); // fine steps: a pane at an angle leaves no corner open
    for (let i = 0; i <= n; i++) at((i / n - 0.5) * long, 0.1 - deep / 2);
    const half = kind === Kind.Open ? -1 : benchHalf(long); for (let u = -half; u <= half; u += 0.25) at(u, 0.1 + BENCH - deep / 2);
    if (kind === Kind.Shelter) for (let i = 0; i <= m; i++) for (const s of [-1, 1]) at(s * long / 2, i / m * deep * 0.75 - deep / 2);
  }
  const free = (x: number, z: number, more = 0.3) => !mine.some(s => within(s, x, z, more));
  for (const k of ['bench', 'bin', 'post', 'lamp'] as const) if (t.objects[k]) t.objects[k] = t.objects[k].filter(o => free(o[0], o[2]));
  const keep = [...t.treeKind.keys()].filter(i => free(t.trees[i * 4] / 20 + t.cx, t.trees[i * 4 + 2] / 20 + t.cz, 0.7)); if (keep.length === t.treeKind.length) return;
  t.trees = Int16Array.from(keep.flatMap(i => [...t.trees.subarray(i * 4, i * 4 + 4)])); t.treeKind = Uint8Array.from(keep.map(i => t.treeKind[i]));
}
/** Half the length of the bench: there is room for the bin and the plan beside it. */
export const benchHalf = (long: number) => Math.min(1.5, long / 2 - 0.75);
/** Name of the stop a shelter belongs to. */
export const nameAt = (x: number, z: number) => stops.reduce((a, b) => hypot(b[1] - x, b[2] - z) < hypot(a[1] - x, a[2] - z) ? b : a)[0];
