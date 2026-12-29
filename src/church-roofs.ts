/** Low roofs at the churches below which one rides: the camera behind the bike stays under them (src/main.ts). And what the device `safe` leaves out in the forecourts. */
import { device } from './device';
import { TILE, type Tile } from './tile';

/** Middle, direction, half length, half width, lowest ground and underside in metres above sea; the first four as in ROOFED of src/snow.ts. */
const LOW: [x: number, z: number, dx: number, dz: number, long: number, wide: number, low: number, high: number][] = [
  [-532.92, -196.88, 0.5016, 0.8651, 16.1, 16.7, 405, 410.5], // terrace of the Pauluskirche
  [670.98, 280.30, 0.8331, 0.5531, 4.9, 4.8, 405, 412.4], // canopy of the Marienkirche
  [-228.81, 801.09, 0.848, 0.529, 11.6, 3.4, 416.5, 419.8], // bicycle stand of the Stadthalle, with a little room around it
];

/** Height of the roof above a point at height y, Infinity in the open. */
export function lowRoof(x: number, z: number, y: number): number {
  for (const [a, b, dx, dz, long, wide, low, high] of LOW) if (y > low && y < high && Math.abs((x - a) * dx + (z - b) * dz) < long && Math.abs((z - b) * dx - (x - a) * dz) < wide) return high;
  return Infinity;
}

/**
 * Beds, steps, shrubs, poles, lamps and boards in the forecourts: corner, two directions, size along both, as in tools/churches_solid.json. The device `safe`
 * shows the churches as surveyed, without these things, so there they must not stop the bike either.
 */
const THINGS: [x: number, z: number, ux: number, uz: number, vx: number, vz: number, long: number, wide: number][] = [
  // Marienkirche
  [647.51, 257.53, 0.9131, 0.4078, -0.4078, 0.9131, 11.28, 1.5], [647.71, 259.54, 0.9131, 0.4078, -0.4078, 0.9131, 0.4, 0.4], [648.52, 257.18, 0.951, 0.308, 0.308, -0.951, 5.2, 1.17],
  [645.54, 256, 0.951, 0.308, 0.308, -0.951, 3.1, 0.85], [660.91, 276.02, 0.8331, 0.5531, 0.5547, -0.832, 5.4, 3], [666.57, 266.09, 0.8331, 0.5531, 0.5547, -0.832, 1.03, 15.4],
  [655.2, 258.9, 1, 0, 0, 1, 0.6, 0.6], [659.2, 259.3, 1, 0, 0, 1, 0.6, 0.6], [663.7, 260, 1, 0, 0, 1, 0.6, 0.6],
  [662.4, 262.6, 1, 0, 0, 1, 0.6, 0.6], [663.9, 269.3, 1, 0, 0, 1, 0.6, 0.6], [664.5, 266.1, 1, 0, 0, 1, 0.6, 2.7],
  // Pauluskirche
  [-558.26, -202.36, 0.5016, 0.8651, 0.8651, -0.5016, 5.8, 1.6], [-553.69, -196.46, 0.5016, 0.8651, 0.8651, -0.5016, 8.6, 0.9], [-557.01, -199.5, 0.5016, 0.8651, 0.8651, -0.5016, 1.8, 0.25],
];

/** Prepares a tile of the device `safe`. */
export function openForecourts(t: Tile) {
  if (device.kind !== 'safe') return;
  const bits = TILE * 2, edge = 0.02;
  for (const [x, z, ux, uz, vx, vz, long, wide] of THINGS) {
    if (x < t.x0 - 20 || x > t.x0 + TILE + 20 || z < t.z0 - 20 || z > t.z0 + TILE + 20) continue;
    const xs = [x, x + ux * long, x + vx * wide, x + ux * long + vx * wide], zs = [z, z + uz * long, z + vz * wide, z + uz * long + vz * wide], cell = (v: number) => Math.min(bits, Math.max(0, Math.floor(v * 2)));
    for (let r = cell(Math.min(...zs) - t.z0); r < cell(Math.max(...zs) - t.z0 + 1); r++) for (let c = cell(Math.min(...xs) - t.x0); c < cell(Math.max(...xs) - t.x0 + 1); c++) {
      const dx = t.x0 + (c + 0.5) / 2 - x, dz = t.z0 + (r + 0.5) / 2 - z, a = dx * ux + dz * uz, b = dx * vx + dz * vz;
      if (a > -edge && a < long + edge && b > -edge && b < wide + edge) t.solid[r * (bits / 8) + (c >> 3)] &= ~(1 << (c & 7));
    }
  }
}
