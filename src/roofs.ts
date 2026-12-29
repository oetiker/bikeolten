/** How high the roofs are, metre by metre, for whoever flies. Phones give the corners of the roofs away once they are drawn, so the heights are noted when a tile gets its pictures (`note`). */
import { TILE, type Tile } from './tile';
import type { World } from './world';

/** Steps of 5 cm above the base of the world, plus one; 0: no roof. */
const known = new WeakMap<Tile, Uint16Array>();

export function note(t: Tile): Uint16Array | undefined {
  const old = known.get(t); if (old || !t.roofId.length) return old;
  const g = new Uint16Array(TILE * TILE), { roofPos: p } = t, half = TILE / 2; known.set(t, g);
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ax = p[i] / 20 + half, ay = p[i + 1], az = p[i + 2] / 20 + half, bx = p[i + 3] / 20 + half, by = p[i + 4], bz = p[i + 5] / 20 + half, cx = p[i + 6] / 20 + half, cy = p[i + 7], cz = p[i + 8] / 20 + half;
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(area) < 0.01) continue;
    const x1 = Math.min(TILE - 1, Math.floor(Math.max(ax, bx, cx))), z1 = Math.min(TILE - 1, Math.floor(Math.max(az, bz, cz)));
    for (let z = Math.max(0, Math.floor(Math.min(az, bz, cz))); z <= z1; z++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= x1; x++) {
      const px = x + 0.5, pz = z + 0.5, u = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) / area, v = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / area; if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
      const h = Math.round(ay + (by - ay) * u + (cy - ay) * v) + 1, k = z * TILE + x; if (h > g[k]) g[k] = h;
    }
  }
  return g;
}

/** Height of the roof over a point above sea, or null. */
export function roofAt(world: World, x: number, z: number): number | null {
  const t = world.tile(x, z), g = t && note(t); if (!t || !g) return null;
  const v = g[Math.floor(z - t.z0) * TILE + Math.floor(x - t.x0)]; return v ? world.data.base + (v - 1) / 20 : null;
}
