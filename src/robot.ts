/**
 * Robot cyclist: rides every street with the real bike physics and reports where it
 * gets stuck. Development only; run `await velo.robot()` in the browser console.
 */
import { Bike, type Controls } from './bike';
import type { Tile } from './tile';
import type { TownFile } from './tile-worker';
import { World, type Road } from './world';

export interface Trouble { street: string; kind: string; x: number; z: number; what: string; back?: true; why?: string }
export interface Ride {
  streets: number; km: number; finished: boolean; seconds: number;
  /** Streets without a place to start from, metres of all streets within the border, and those of them that were not ridden because the street failed before. */
  skipped: string[]; length: number; missed: number; troubles: Trouble[];
}

/** The world once more with all its tiles, for questions only: the one in the game holds just those around the rider. */
export async function everywhere(from: { town(): Promise<TownFile>; tile(i: number, j: number): Promise<Tile> }): Promise<World> {
  const world = new World(await from.town()), list = [...world.data.tiles], none = new Int16Array(0);
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let at = list.pop(); at; at = list.pop()) {
      const t = await from.tile(at[0], at[1]); t.aerial?.close();
      world.put({ ...t, aerial: null, maskA: null, maskB: null, wallPos: none, roofPos: none, trees: none, kerb: none });
    }
  }));
  return world;
}

/** What keeps a bike from going on towards a point: the same tests as in the bike. */
function reason(world: World, { position: p }: Bike, x: number, z: number): string {
  const l = Math.hypot(x - p.x, z - p.z) || 1, dx = (x - p.x) / l, dz = (z - p.z) / l, here = world.surface(p.x, p.z, p.y);
  for (let s = 0.1; s < 1.3; s += 0.1) {
    const qx = p.x + dx * s, qz = p.z + dz * s, h = world.surface(qx, qz, here);
    for (const side of [0, 0.28, -0.28]) if (world.blocked(qx + dz * side, qz - dx * side, here)) return side ? 'house beside' : 'house';
    if (h - here > 0.45 * Math.max(1, s * 3)) return `step up ${(h - here).toFixed(1)} m`;
    if (here - h > 0.5 && world.deck(p.x, p.z, here + 1) !== null) return `edge of a deck, ${(here - h).toFixed(1)} m`;
  }
  return world.border.room(p.x, p.z) < 3 ? 'border' : 'slope';
}

/** `both`: also from the last point to the first, which finds steps that are only in the way uphill. */
export async function robot(world: World, budget = 50, both = false): Promise<Ride> {
  const bike = new Bike(world, true), troubles: Trouble[] = [], skipped: string[] = [], dt = 1 / 30, start = performance.now();
  let what = '', streets = 0, metres = 0, length = 0, missed = 0, pause = performance.now(), finished = true;
  bike.onEvent = e => { if (e === 'splash') what = 'splash'; };
  const back = (p: number[]) => { const q: number[] = []; for (let i = p.length - 3; i >= 0; i -= 3) q.push(p[i], p[i + 1], p[i + 2]); return q; };
  const way = (p: number[], a: number, b: number) => { let l = 0; for (let i = a + 1; i <= b; i++) if (world.rideable(p[i * 3], p[i * 3 + 2], 20)) l += Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]); return l; };
  const rides = world.data.roads.flatMap((r): (Road & { back?: true })[] => r.t || r.below || both ? [r, { ...r, p: back(r.p), back: true }] : [r]); // tunnels always both ways
  for (const r of rides) {
    if (r.k === 'steps') continue;
    if (performance.now() - start > budget * 1000) { finished = false; break; }
    const n = r.p.length / 3, all = way(r.p, 0, n - 1); let first = 0;
    if (!all) continue; // beyond the border
    length += all;
    while (first < n - 1 && (!world.rideable(r.p[first * 3], r.p[first * 3 + 2], 20) || world.blocked(r.p[first * 3], r.p[first * 3 + 2], r.p[first * 3 + 1]))) first++;
    const a = [0, 1, 2].map(i => r.p[first * 3 + i]); missed += way(r.p, 0, first);
    if (first === n - 1) { skipped.push(`${r.n || r.k} ${Math.round(r.p[0])} ${Math.round(r.p[2])}`); continue; }
    streets++; what = '';
    bike.place(a[0], a[1], a[2], Math.atan2(r.p[first * 3 + 3] - a[0], r.p[first * 3 + 5] - a[2]));
    let goal = first + 1, still = 0, time = 0, best = Infinity;
    while (goal < n && !what) {
      const x = r.p[goal * 3], z = r.p[goal * 3 + 2], dx = x - bike.position.x, dz = z - bike.position.z, d = Math.hypot(dx, dz);
      if (!world.rideable(x, z, 20)) break;
      if (d < 1.6) { goal++; still = 0; best = Infinity; continue; }
      if (d < best - 0.5) { best = d; still = 0; } // slow, but it gets there
      let turn = Math.atan2(dx, dz) - bike.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const c: Controls = { pedal: Math.abs(turn) > 0.7 && bike.speed > 2.5 ? 0 : 1, brake: Math.abs(turn) > 0.5 && bike.speed > 3 ? 1 : 0, steer: Math.max(-1, Math.min(1, turn * 3)), sprint: false, hop: false };
      const px = bike.position.x, pz = bike.position.z;
      bike.update(dt, c); time += dt; still += dt;
      metres += Math.hypot(bike.position.x - px, bike.position.z - pz);
      if (still > 7) what = 'stuck';
      if (time > 60 + all / 1.2) what = 'too slow';
    }
    missed += way(r.p, goal, n - 1);
    if (what) troubles.push({ street: r.n, kind: r.k + (r.b ? ' bridge' : ''), x: Math.round(bike.position.x), z: Math.round(bike.position.z), what, ...(r.back ? { back: true } : {}), ...(what === 'stuck' && goal < n ? { why: reason(world, bike, r.p[goal * 3], r.p[goal * 3 + 2]) } : {}) });
    if (performance.now() - pause > 200) { await new Promise(f => setTimeout(f)); pause = performance.now(); }
  }
  return { streets, km: Math.round(metres / 100) / 10, finished, seconds: Math.round((performance.now() - start) / 100) / 10, skipped, length: Math.round(length), missed: Math.round(missed), troubles };
}

/** Flood-fills from a point over everything rideable and lists the finds that cannot be reached. */
export function unreachable(world: World, x0: number, z0: number): string[] {
  const [minX, minZ, maxX, maxZ] = world.data.core, w = Math.floor(maxX - minX), h = Math.floor(maxZ - minZ), height = new Float32Array(w * h).fill(NaN);
  const at = (i: number) => [minX + (i % w) + 0.5, minZ + Math.floor(i / w) + 0.5];
  const first = Math.floor(z0 - minZ) * w + Math.floor(x0 - minX), queue = [first];
  height[first] = world.surface(x0, z0);
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (j < 0 || j >= w * h || Math.abs(i % w - j % w) > 1 || !Number.isNaN(height[j])) continue;
      const [x, z] = at(j);
      if (!world.inside(x, z, 14) || world.blocked(x, z, height[i])) continue;
      const y = world.surface(x, z, height[i]);
      if (y - height[i] > 0.65 || height[i] - y > 0.9 || (world.inWater(x, z) && world.deck(x, z, y + 0.5) === null)) continue;
      height[j] = y; queue.push(j);
    }
  }
  return world.data.finds.filter(([, , x, , z]) => x > minX && x < maxX && z > minZ && z < maxZ).filter(([, , x, y, z]) => {
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const v = height[Math.floor(z + dz - minZ) * w + Math.floor(x + dx - minX)];
      if (Math.hypot(dx, dz) < 3 && Math.abs(v - y) < 4) return false;
    }
    return true;
  }).map(f => f[0]);
}
