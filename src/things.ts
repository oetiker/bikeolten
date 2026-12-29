/**
 * Drawn things that would let the bike through: the world's tiles know houses and water, but not what the models of single places add.
 * The quay below the old town gets a floor and railings, benches and fountains a wall of their own, everything else stands in things.json.
 */
import table from './things.json';
import { TILE, type Tile } from './tile';

const BITS = TILE * 2;

// ---- quay on the left bank, drawn in src/riverside.ts ----
/** The shore from south to north, at the water. */
export const SHORE: [number, number][] = [[-32.8, 144], [-24.9, 141.9], [-18.4, 140], [-14.3, 137.8], [-11.2, 135.5], [-9.4, 132.9], [-7.1, 130.4], [-5.1, 127.9], [-3.1, 125.5], [-1.5, 122.9], [-0.2, 120.2], [0.8, 117.2], [1.8, 114.3], [3.9, 111.9], [4.7, 108.8], [5.7, 105.6], [6.8, 102.5], [8, 99.4]];
/** Metres along the shore where the stairs leave the top of the wall and where they reach the water. */
export const HEAD = 25.5, FOOT = 38.5;
export const WATER = 388.65, TOP = 391.6;
export const quayTop = (t: number) => t < HEAD ? TOP : Math.max(WATER + 0.25, TOP - (t - HEAD) / (FOOT - HEAD) * (TOP - WATER - 0.25));

/** Metres along the shore and inland, and the direction of the shore there; null away from the quay. */
function shore(x: number, z: number): [t: number, d: number, dx: number, dz: number] | null {
  if (x < -36 || x > 3 || z < 117 || z > 148) return null;
  let best = 25, hit: [number, number, number, number] | null = null, from = 0;
  for (let i = 1; i < SHORE.length && from < FOOT + 1; i++) {
    const [ax, az] = SHORE[i - 1], [bx, bz] = SHORE[i], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, s = (x - ax) * dx + (z - az) * dz, c = Math.max(0, Math.min(l, s)), px = x - ax - dx * c, pz = z - az - dz * c, q = px * px + pz * pz;
    if (q < best) { best = q; hit = [from + (i === 1 ? Math.min(s, l) : c), Math.sqrt(q) * Math.sign(px * dz - pz * dx), dx, dz]; }
    from += l;
  }
  return hit;
}
/** Floor of the quay and, as a ramp, of its stairs; `land` is the ground without it. */
export function quayFloor(x: number, z: number, limit: number, land: (x: number, z: number) => number): number | null {
  const q = shore(x, z); if (!q) return null; const [t, d, dx, dz] = q; if (t < 0 || t > FOOT || d < -0.8) return null;
  let y = quayTop(t);
  if (t > HEAD) { if (d > 2.75) return null; }
  else if (d > 3.6) return null;
  // From the slabs the way goes down or up to the ground behind them.
  else if (d > 1.25) y += (land(x + dz * (3.6 - d), z - dx * (3.6 - d)) - y) * (d - 1.25) / 2.35;
  return y <= limit ? y : null;
}
/** Direction down the stairs for whoever is on them. */
export function quayStair(x: number, z: number, y: number): [number, number] | null {
  const q = shore(x, z); return q && q[0] > HEAD && q[0] < FOOT && q[1] > -0.8 && q[1] < 2.75 && Math.abs(y - quayTop(q[0])) < 0.6 ? [q[2], q[3]] : null;
}
/** Railing at the water, its end, and the one between stairs and bank. */
function quayWall(x: number, z: number, y: number): boolean {
  const q = shore(x, z); if (!q) return false; const [t, d] = q; if (t < -0.2 || t > FOOT) return false;
  if (d < -0.3 && d > -1.1) return true;
  return y > 388 && t > HEAD && t < FOOT - 0.3 && d > 2.6 && d < 2.95;
}

// ---- cells of half a metre, made by dev/find.mjs of the workspace ws-ghosts: [row, from, count, decimetres above 380, 1: something else lies above or below] ----
const cells = new Map<number, number>(), COARSE = 16, zone = new Set<number>(), key = (i: number, j: number) => (i + 20000) * 50000 + j + 20000;
for (let k = 0; k < table.length; k += 5) for (let i = 0; i < table[k + 2]; i++) {
  const c = table[k + 1] + i, r = table[k]; cells.set(key(c, r), table[k + 3] * 2 + table[k + 4]); zone.add(key(Math.floor(c / 2 / COARSE), Math.floor(r / 2 / COARSE)));
}
/** Whether a drawn thing stands there for one at height y; null where this file has no say. */
export function thingWall(x: number, z: number, y: number): true | null {
  if (!zone.has(key(Math.floor(x / COARSE), Math.floor(z / COARSE)))) return null;
  if (quayWall(x, z, y)) return true;
  const v = cells.get(key(Math.floor(x * 2), Math.floor(z * 2))); if (v === undefined) return null;
  return (y === Infinity ? !(v & 1) : Math.abs(380 + (v >> 1) / 10 - y) < 1.3) || null;
}

// ---- street furniture ----
/** Half length and half width, in metres; lamps, masts and signs are too thin to stop anybody. */
const FURNITURE: Record<string, [number, number]> = { fountain: [1.5, 1.5], bench: [0.85, 0.3], rack: [0.75, 1.5], bin: [0.2, 0.2], post: [0.28, 0.2] };
/** Makes them solid. What stands on the line of a way in the map stays open, or nobody would get past there. */
export function guardFurniture(t: Tile, roads: { p: number[] }[]) {
  const near: number[][] = [], m = 4, x1 = t.x0 + TILE + m, z1 = t.z0 + TILE + m, x0 = t.x0 - m, z0 = t.z0 - m;
  if (Object.keys(FURNITURE).some(k => t.objects[k]?.length)) for (const { p } of roads) for (let i = 3; i < p.length; i += 3) {
    const ax = p[i - 3], az = p[i - 1], bx = p[i], bz = p[i + 2]; if ((ax > x0 || bx > x0) && (ax < x1 || bx < x1) && (az > z0 || bz > z0) && (az < z1 || bz < z1)) near.push([ax, az, bx - ax, bz - az]);
  }
  const free = (x: number, z: number, room: number) => near.every(([ax, az, dx, dz]) => { const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * k - x, az + dz * k - z) > room; });
  for (const [kind, [a, b]] of Object.entries(FURNITURE)) for (const [x, , z, turn = 0] of t.objects[kind] ?? []) {
    const s = Math.sin(turn), c = Math.cos(turn), r = Math.hypot(a, b); if (!free(x, z, (kind === 'fountain' ? a : r) + 1.2)) continue;
    for (let i = Math.floor((x - r) * 2); i <= (x + r) * 2; i++) for (let j = Math.floor((z - r) * 2); j <= (z + r) * 2; j++) {
      const dx = (i + 0.5) / 2 - x, dz = (j + 0.5) / 2 - z, u = i - t.x0 * 2, v = j - t.z0 * 2; if (u < 0 || v < 0 || u >= BITS || v >= BITS) continue;
      if (kind === 'fountain' ? Math.hypot(dx, dz) < a + 0.1 : Math.abs(dx * c - dz * s) < a + 0.15 && Math.abs(dx * s + dz * c) < b + 0.15) t.solid[v * (BITS / 8) + (u >> 3)] |= 1 << (u & 7);
    }
  }
}
