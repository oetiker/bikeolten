/**
 * Gardens of whole quarters: where their hedges stand, how wide and how high they are. Measured by tools/gardens.py (surface model, survey, aerial image), written to
 * src/gardens.json; another quarter needs only its entry there. Nothing in public/world had to change: what a tile knows is put right when it is unpacked (`guardGardens`).
 */
import raw from './gardens.json';
import { HEDGE } from './hpsz-yard-plan';
import { SHRUB_KIND, TILE, type Tile } from './tile';

/** x, z, half width, height. */
export type Post = [x: number, z: number, half: number, high: number];
export interface Hedge { posts: Post[]; /** Keeps its leaves in winter. */ ever: boolean }
type P2 = [x: number, z: number];
/**
 * The low walls along the street. Their lines are in the plan, open at paths and drives; how they look is not known yet.
 * While this is false they are neither drawn nor in the way.
 */
export const WALLS: boolean = false;
export const WALL = { high: 0.4, half: 0.12 };
const { floor, hypot, min, max, ceil } = Math;

const posts = (p: number[]) => Array.from({ length: p.length / 4 }, (_, i) => p.slice(i * 4, i * 4 + 4) as Post);
const areas = Object.values(raw as Record<string, { hedges: { p: number[]; e: number }[]; walls: number[][]; paved: number[][]; beds: number[][]; rows: number[][]; sheds: number[][] }>);
export const hedges: Hedge[] = areas.flatMap(a => a.hedges.map(h => ({ posts: posts(h.p), ever: h.e === 1 })));
hedges.push({ posts: HEDGE, ever: true });
export const walls: P2[][] = areas.flatMap(a => a.walls.map(w => Array.from({ length: w.length / 2 }, (_, i): P2 => [w[i * 2], w[i * 2 + 1]])));

/** Rows of vegetables and flowers in the beds, knee-high: nobody stops at them. Sheds: one line of two posts each. */
export const rows: Post[][] = areas.flatMap(a => a.rows.map(posts)), sheds: Post[][] = areas.flatMap(a => a.sheds.map(posts));
/** Ground seen in the image of 10 cm: paths, terraces and places for cars; earth of the beds. Outlines [x, z, ...]. */
const ground = areas.flatMap(a => [...a.beds.map(p => ({ p, earth: true })), ...a.paved.map(p => ({ p, earth: false }))]);

/** Steps along a line of posts, at most `step` metres long, both ends included. */
export function along(posts: Post[], step: number): Post[] {
  const out: Post[] = [posts[0]];
  for (let i = 1; i < posts.length; i++) { const a = posts[i - 1], b = posts[i], n = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= n; k++) out.push(a.map((v, j) => v + (b[j] - v) * k / n) as Post); }
  return out;
}
/** Everything solid: hedges, and the walls once they are switched on. */
const lines: Post[][] = [...hedges.map(h => h.posts), ...sheds, ...(WALLS ? walls.map(w => w.map(([x, z]): Post => [x, z, WALL.half, WALL.high])) : [])];
const boxes = lines.map(l => [min(...l.map(p => p[0] - p[2])) - 1, min(...l.map(p => p[1] - p[2])) - 1, max(...l.map(p => p[0] + p[2])) + 1, max(...l.map(p => p[1] + p[2])) + 1]);
/** Lines that reach into a tile. */
const near = (t: Tile, i: number) => boxes[i][0] < t.x0 + TILE && boxes[i][2] > t.x0 && boxes[i][1] < t.z0 + TILE && boxes[i][3] > t.z0;

/** Height of a hedge above the ground by cells of half a metre: only those cells that would be free without it. */
const tops = new Map<number, number>(), cell = (x: number, z: number) => floor(x * 2) * 65536 + floor(z * 2);
/** Height of the hedge or wall that makes a place solid, or undefined: who flies passes above it. */
export const hedgeTop = (x: number, z: number): number | undefined => tops.get(cell(x, z));

/** Paints the ground of the gardens into the masks of a tile. Phones unpack these anew whenever a tile is drawn, so it is asked for every time. */
export function paintGardens(t: Tile) {
  const { maskA: A, maskB: B } = t; if (!A || !B) return; const side = Math.sqrt(A.length / 4), scale = side / 264;
  for (const { p, earth } of ground) {
    // Into pixels: the masks have a rim of 4 m.
    const q = p.map((v, i) => (v - (i & 1 ? t.z0 : t.x0) + 4) * scale), xs = q.filter((_, i) => !(i & 1)), zs = q.filter((_, i) => i & 1), c0 = max(0, floor(min(...xs))), c1 = min(side - 1, floor(max(...xs))), r0 = max(0, floor(min(...zs))), r1 = min(side - 1, floor(max(...zs)));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      let n = 0; for (let k = 0; k < 16; k++) { // how much of the pixel is covered: that gives a straight edge
        const x = c + (k % 4 + 0.5) / 4, z = r + ((k >> 2) + 0.5) / 4; let hit = false;
        for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > z !== q[j + 1] > z && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) hit = !hit;
        if (hit) n++;
      }
      if (!n) continue; const k = (r * side + c) * 4, v = Math.round(n / 16 * 255), rest = 255 - v; if (A[k] > 127) continue; // a street stays one
      A[k + 2] = min(A[k + 2], rest); if (earth) { B[k] = max(B[k], v); A[k + 1] = min(A[k + 1], rest); } else { A[k + 1] = max(A[k + 1], v); B[k] = min(B[k], rest); }
    }
  }
}

/** Makes the hedges of a tile solid and takes away the shrubs and trees that the world had put into them. */
export function guardGardens(t: Tile) {
  paintGardens(t);
  const mine = lines.filter((_, i) => near(t, i)); if (!mine.length) return;
  const row = TILE / 4, fine = mine.map(l => along(l, 0.25));
  for (const l of fine) l.forEach(([x, z, half, high], i) => {
    const a = l[max(0, i - 1)], b = l[min(l.length - 1, i + 1)], d = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, nz = (b[0] - a[0]) / d, n = max(1, ceil(half / 0.2));
    for (let k = -n; k <= n; k++) {
      const px = x + nx * half * k / n, pz = z + nz * half * k / n, c = floor((px - t.x0) * 2), r = floor((pz - t.z0) * 2); if (c < 0 || r < 0 || c >= TILE * 2 || r >= TILE * 2) continue;
      const at = r * row + (c >> 3), bit = 1 << (c & 7), key = cell(px, pz); if (t.solid[at] & bit) { if (tops.has(key)) tops.set(key, max(tops.get(key)!, high)); continue; }
      t.solid[at] |= bit; tops.set(key, high);
    }
  });
  const inside = (x: number, z: number, more: number) => fine.some(l => l.some(p => p[3] > 0.5 && hypot(p[0] - x, p[1] - z) < p[2] + more));
  const keep = [...t.treeKind.keys()].filter(i => !inside(t.trees[i * 4] / 20 + t.cx, t.trees[i * 4 + 2] / 20 + t.cz, t.treeKind[i] === SHRUB_KIND ? 0.12 + t.trees[i * 4 + 3] / 100 * 0.25 : 0.3));
  if (keep.length === t.treeKind.length) return;
  t.trees = Int16Array.from(keep.flatMap(i => [...t.trees.subarray(i * 4, i * 4 + 4)])); t.treeKind = Uint8Array.from(keep.map(i => t.treeKind[i]));
}
