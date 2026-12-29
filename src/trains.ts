/** Trains on all lines: they come from beyond the edge of the map, some stop at a station, and they leave at the other end. */
import * as THREE from 'three';
import { box, model, piece, random } from './kit';
import type { World } from './world';

const WAGON = 25, MOST = 10, LONGEST = 6, BEYOND = 350; // metres, trains, wagons, metres the line goes on straight behind its ends
/** Platforms: Olten, Olten Hammer, Trimbach. */
const STATIONS = [[190, -190], [-560, 130], [-63, -1712]];
interface Train { path: Float64Array; at: Float64Array; n: number; s: number; v: number; top: number; wait: number; stops: number[]; i: number }

export class Trains {
  readonly group = new THREE.Group(); readonly all: Train[] = [];
  /** Metres from the listener to the nearest moving train. */
  distance = Infinity;
  readonly windows = new THREE.MeshStandardMaterial({ color: 0x15191d, roughness: 0.15, emissive: 0xffd9a0, emissiveIntensity: 0 });
  private heads: THREE.InstancedMesh; private middles: THREE.InstancedMesh; private glass: THREE.InstancedMesh; private rnd = random(11);
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private one = new THREE.Vector3(1, 1, 1); private mid = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3();

  constructor(world: World) {
    const red = 0xc31d24, body = 0xe9e9e6, dark = 0x2d3033, paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 });
    const wagon = (head: boolean) => model(piece(box(2.8, 2.5, 23.6), body, 0, 2.45), piece(box(2.84, 0.5, 23.62), red, 0, 1.35), piece(box(2.4, 0.4, 23), dark, 0, 3.85), piece(box(2.3, 0.7, 20), dark, 0, 0.8),
      ...[-7.5, 0, 7.5].map(z => piece(box(2.86, 2, 1.3), red, 0, 2.2, z)), ...(head ? [piece(box(2.7, 2.6, 1.6), red, 0, 2.3, 12.3), piece(box(2.72, 0.9, 1.2), 0x111418, 0, 3, 12.6)] : []));
    const fleet = (g: THREE.BufferGeometry, m: THREE.Material, n: number, shadow: boolean) => { const f = new THREE.InstancedMesh(g, m, n); f.castShadow = f.receiveShadow = shadow; f.frustumCulled = false; f.count = 0; this.group.add(f); return f; };
    this.heads = fleet(wagon(true), paint, MOST * 2, true); this.middles = fleet(wagon(false), paint, MOST * (LONGEST - 2), true); this.glass = fleet(new THREE.BoxGeometry(2.87, 0.85, 22).translate(0, 2.85, 0), this.windows, MOST * LONGEST, false);
    const rails = world.data.rails.filter(r => r.m).map(r => r.p), lines = join(rails).filter(p => p.length > 60 && open(p, rails, world)).map(p => ({ p, l: length(p) })).sort((a, b) => b.l - a.l).filter(x => x.l > 700).slice(0, MOST);
    lines.forEach(({ p }, k) => {
      const path = Float64Array.from(extend(level(left(p, lines.map(l => l.p))))), at = new Float64Array(path.length / 3); for (let i = 1; i < at.length; i++) at[i] = at[i - 1] + Math.hypot(path[i * 3] - path[i * 3 - 3], path[i * 3 + 2] - path[i * 3 - 1]);
      const stops = STATIONS.flatMap(([x, z]) => { let best = 130, s = -1; for (let i = 0; i < at.length; i++) { const d = Math.hypot(path[i * 3] - x, path[i * 3 + 2] - z); if (d < best) { best = d; s = at[i]; } } return s < 0 ? [] : [s]; }), n = 3 + Math.floor(this.rnd() * (LONGEST - 2)), end = at[at.length - 1];
      this.all.push({ path, at, n, s: end * ((k * 0.37 + 0.2) % 1), v: 14, top: 14 + this.rnd() * 9, wait: 0, stops: stops.map(s => s + n * WAGON / 2).sort((a, b) => a - b), i: 0 });
    });
  }

  /** The point of a line so many metres from its beginning. */
  private point(t: Train, s: number, out: THREE.Vector3) {
    const { at, path } = t; let a = 0, b = at.length - 2; while (a < b) { const m = a + b + 1 >> 1; if (at[m] <= s) a = m; else b = m - 1; }
    const k = Math.min(1, Math.max(0, (s - at[a]) / (at[a + 1] - at[a] || 1))), i = a * 3; return out.set(path[i] + (path[i + 3] - path[i]) * k, path[i + 1] + (path[i + 4] - path[i + 1]) * k, path[i + 2] + (path[i + 5] - path[i + 2]) * k);
  }

  /** Moves the trains; tells whether the rider is hit by one. */
  update(dt: number, rider: THREE.Vector3): boolean {
    const { a, b, mid } = this; let hit = false, heads = 0, middles = 0, all = 0; this.distance = Infinity;
    for (const t of this.all) {
      const end = t.at[t.at.length - 1], next = t.stops[t.i];
      if (t.wait > 0) { t.wait -= dt; if (t.wait <= 0 && t.s > end + t.n * WAGON) { t.s = 0; t.i = 0; t.v = t.top; } }
      else {
        const want = next === undefined ? t.top : Math.min(t.top, Math.sqrt(2 * 0.7 * Math.max(0, next - t.s)) + 0.3);
        t.v += Math.max(-1.2 * dt, Math.min(0.6 * dt, want - t.v)); t.s += t.v * dt;
        if (next !== undefined && t.s >= next) { t.i++; t.v = 0; t.wait = 18 + this.rnd() * 20; } else if (t.s > end + t.n * WAGON) t.wait = 5 + this.rnd() * 40;
      }
      for (let i = 0; i < t.n; i++) {
        const s = t.s - i * WAGON; if (s - WAGON < 0 || s > end) continue; // still, or already, beyond the end
        const last = i === t.n - 1; this.point(t, s - 3, a); this.point(t, s - 21, b); mid.copy(a).add(b).multiplyScalar(0.5); if (last) a.sub(b).negate(); else a.sub(b);
        this.m.compose(mid, this.q.setFromAxisAngle(this.up, Math.atan2(a.x, a.z)), this.one); if (i && !last) this.middles.setMatrixAt(middles++, this.m); else this.heads.setMatrixAt(heads++, this.m); this.glass.setMatrixAt(all++, this.m);
        if (t.v > 0) this.distance = Math.min(this.distance, mid.distanceTo(rider));
        // Trains are solid too.
        const rx = rider.x - mid.x, rz = rider.z - mid.z, l = Math.hypot(a.x, a.z), ux = a.x / l, uz = a.z / l;
        if (l > 0.1 && Math.hypot(rx, rz) < 13 && Math.abs(rx * ux + rz * uz) < 12.5 && Math.abs(rx * uz - rz * ux) < 1.8 && Math.abs(rider.y - mid.y) < 3) hit = true;
      }
    }
    this.heads.count = heads; this.middles.count = middles; this.glass.count = all; for (const f of [this.heads, this.middles, this.glass]) { f.visible = f.count > 0; f.instanceMatrix.needsUpdate = true; }
    return hit;
  }
}

function length(p: number[]) { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); return l; }
function flip(p: number[]) { const o: number[] = []; for (let i = p.length - 3; i >= 0; i -= 3) o.push(p[i], p[i + 1], p[i + 2]); return o; }

/** Joins pieces of rail into long smooth lines. */
function join(lines: number[][]): number[][] {
  const used = new Set<number>(), ends = new Map<number, [line: number, end: boolean][]>(), key = (x: number, z: number) => (Math.floor(x / 2) + 8192) * 32768 + Math.floor(z / 2) + 8192;
  lines.forEach((p, i) => { for (const end of [false, true]) { const j = end ? p.length - 3 : 0, k = key(p[j], p[j + 2]); let l = ends.get(k); if (!l) ends.set(k, l = []); l.push([i, end]); } });
  const at = (p: number[], end: boolean) => { const i = end ? p.length - 3 : 0, j = end ? p.length - 6 : 3; return { x: p[i], z: p[i + 2], dx: p[i] - p[j], dz: p[i + 2] - p[j + 2] }; };
  const grow = (path: number[]): number[] => {
    for (;;) {
      const e = at(path, true); let best = 0.94, pick = -1, rev = false;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [i, end] of ends.get(key(e.x + a * 2, e.z + b * 2)) ?? []) {
        if (used.has(i)) continue; const s = at(lines[i], end); if (Math.hypot(s.x - e.x, s.z - e.z) > 1.5) continue;
        const cos = -(s.dx * e.dx + s.dz * e.dz) / (Math.hypot(s.dx, s.dz) * Math.hypot(e.dx, e.dz) || 1); if (cos > best) { best = cos; pick = i; rev = end; }
      }
      if (pick < 0) return path; used.add(pick); path = path.concat((rev ? flip(lines[pick]) : lines[pick]).slice(3));
    }
  };
  const paths: number[][] = [];
  for (const i of lines.map((_, i) => i).sort((a, b) => lines[b].length - lines[a].length)) { if (used.has(i)) continue; used.add(i); paths.push(flip(grow(flip(grow(lines[i]))))); }
  return paths;
}

/** Trains keep to the left in Switzerland: the line runs so that the track beside it is on the right. */
function left(p: number[], all: number[][]): number[] {
  let votes = 0;
  for (let i = 3; i + 5 < p.length; i += 30) { const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], l = Math.hypot(dx, dz) || 1;
    for (const o of all) if (o !== p) for (let j = 0; j < o.length; j += 3) { const rx = o[j] - p[i], rz = o[j + 2] - p[i + 2]; if (Math.abs(rx) > 6 || Math.abs(rz) > 6 || Math.abs(rx * dx + rz * dz) > 3 * l) continue; const side = (rz * dx - rx * dz) / l; if (Math.abs(side) > 3 && Math.abs(side) < 6) { votes += Math.sign(side); break; } } }
  return votes < 0 ? flip(p) : p;
}

/** Whether both ends of a line lie at the edge of the map or in a hill. Where another track goes on, a train would come out of nothing between the houses. */
function open(p: number[], rails: number[][], world: World): boolean {
  return [p, flip(p)].every(q => {
    const n = q.length - 3, k = Math.max(0, n - 6), x = q[n], z = q[n + 2], l = Math.hypot(x - q[k], z - q[k + 2]) || 1, ux = (x - q[k]) / l, uz = (z - q[k + 2]) / l;
    if (world.exists(x + ux * 250, z + uz * 250) && world.coarse(x + ux * 70, z + uz * 70) < q[n + 1] + 6) return false; // a siding
    return !rails.some(o => { for (let i = 0; i < o.length; i += 3) { const rx = o[i] - x, rz = o[i + 2] - z, on = rx * ux + rz * uz; if (on > 1.5 && on < 14 && Math.abs(rx * uz - rz * ux) < 1 + on * 0.12) return true; } return false; });
  });
}

/** Bridges and passages below the tracks are dips in the lines as they come, up to seventy metres long: trains go straight over them. */
function level(p: number[]): number[] {
  const n = p.length / 3, over = (h: number[], best: (...v: number[]) => number) => h.map((_, i) => best(...h.slice(Math.max(0, i - 8), i + 9))), y = over(over(Array.from({ length: n }, (_, i) => p[i * 3 + 1]), Math.max), Math.min);
  return p.map((v, i) => i % 3 === 1 ? y[(i - 1) / 3] : v);
}

/** Lets a line go on straight behind both ends, so that no train appears out of nothing. */
function extend(p: number[]): number[] {
  const on = (q: number[]) => { const n = q.length, k = Math.max(0, n - 30), dx = q[n - 3] - q[k], dy = q[n - 2] - q[k + 1], dz = q[n - 1] - q[k + 2], l = Math.hypot(dx, dz) || 1; return [...q, q[n - 3] + dx / l * BEYOND, q[n - 2] + dy / l * BEYOND, q[n - 1] + dz / l * BEYOND]; };
  return flip(on(flip(on(p))));
}
