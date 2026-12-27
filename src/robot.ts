/**
 * Robot cyclist: rides every street with the real bike physics and reports where it
 * gets stuck. Development only; run `await velo.robot()` in the browser console.
 */
import { Bike, type Controls } from './bike';
import type { World } from './world';

export interface Trouble { street: string; kind: string; x: number; z: number; what: string }

export async function robot(world: World, budget = 50): Promise<{ streets: number; km: number; finished: boolean; seconds: number; troubles: Trouble[] }> {
  const bike = new Bike(world, true), troubles: Trouble[] = [], dt = 1 / 30, start = performance.now();
  let what = '', streets = 0, metres = 0, pause = performance.now(), finished = true;
  bike.onEvent = e => { if (e === 'splash') what = 'splash'; };
  const back = (p: number[]) => { const q: number[] = []; for (let i = p.length - 3; i >= 0; i -= 3) q.push(p[i], p[i + 1], p[i + 2]); return q; };
  for (const r of world.near.flatMap(r => r.t ? [r, { ...r, p: back(r.p) }] : [r])) { // tunnels both ways
    if (r.k === 'steps') continue;
    if (performance.now() - start > budget * 1000) { finished = false; break; }
    const n = r.p.length / 3, a = [0, 1, 2].map(i => r.p[i]);
    if (!world.rideable(a[0], a[2], 20) || world.blocked(a[0], a[2], a[1])) continue;
    streets++; what = '';
    bike.place(a[0], a[1], a[2], Math.atan2(r.p[3] - a[0], r.p[5] - a[2]));
    let goal = 1, still = 0, time = 0;
    while (goal < n && !what) {
      const x = r.p[goal * 3], z = r.p[goal * 3 + 2], dx = x - bike.position.x, dz = z - bike.position.z, d = Math.hypot(dx, dz);
      if (!world.rideable(x, z, 20)) break;
      if (d < 1.6) { goal++; still = 0; continue; }
      let turn = Math.atan2(dx, dz) - bike.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const c: Controls = { pedal: Math.abs(turn) > 0.7 && bike.speed > 2.5 ? 0 : 1, brake: Math.abs(turn) > 0.5 && bike.speed > 3 ? 1 : 0, steer: Math.max(-1, Math.min(1, turn * 3)), sprint: false, hop: false };
      const px = bike.position.x, pz = bike.position.z;
      bike.update(dt, c); time += dt; still += dt;
      metres += Math.hypot(bike.position.x - px, bike.position.z - pz);
      if (still > 7) what = 'stuck';
      if (time > 240) what = 'too slow';
    }
    if (what) troubles.push({ street: r.n, kind: r.k + (r.b ? ' bridge' : ''), x: Math.round(bike.position.x), z: Math.round(bike.position.z), what });
    if (performance.now() - pause > 200) { await new Promise(f => setTimeout(f)); pause = performance.now(); }
  }
  return { streets, km: Math.round(metres / 100) / 10, finished, seconds: Math.round((performance.now() - start) / 100) / 10, troubles };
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
