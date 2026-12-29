/**
 * The yard of the Zementi: red lines of the field for games, palisades and beds at the walls, concrete blocks to sit on, table tennis, roofs for bicycles,
 * hoops at the west corner, the sail, and the row of garages south of it. Places from the aerial image, looks from the photos; see src/zementi-plan.ts.
 */
import { Skin, flat, type Frame, type Mesher, type Paint, type V3 } from './facade';
import type { Step } from './churches';
import { type Builder, type P2, paint, rect, side } from './town-buildings';
import { BED, BLOCKS, FADED, G, HALF, LONG, MIDDLE, NW, RED, ROOFS, SW, TABLES, WIDE, at, east } from './zementi-plan';

const { cos, sin, hypot, ceil, max } = Math;
/** Lines take no snow of their own (skin + 16): the yard is trodden and swept. */
const LINE = paint(0xc8323a, Skin.Paint + 16), WORN = paint(0xa5a29c, Skin.Paint + 16), PALISADE = paint(0x9a958b, Skin.Stone), EARTH = paint(0x5b4d3c, Skin.Stone), BLOCK = paint(0xbdbab2, Skin.Stone), STEEL = paint(0xb4babc, Skin.Metal), DARK = paint(0x3c4043, Skin.Metal);
const TABLE = paint(0x7ea77c, Skin.Smooth), WHITE = paint(0xeeeeea, Skin.Paint), TIN = paint(0x8d9aa3, Skin.Metal), CANVAS = paint(0xf1efe8, Skin.Smooth), PILLAR = paint(0xb9b4a8, Skin.Stone), BROWN = paint(0x8a5a36, Skin.Door), FELT = paint(0x5a5753, Skin.Stone), CLEAR = paint(0x93a09f, Skin.Smooth);

/** Painted line on the ground. */
export function stripe(b: Builder, p: P2, q: P2, wide: number, color: Paint, up = 0.028, m: Mesher = b.fine) {
  const l = hypot(q[0] - p[0], q[1] - p[1]), n = max(1, ceil(l / 0.7)), dx = (q[0] - p[0]) / l * wide / 2, dz = (q[1] - p[1]) / l * wide / 2, y = (x: number, z: number): V3 => [x, b.ground(x, z) + up, z];
  for (let i = 0; i < n; i++) { const [a, c] = [i / n, (i + 1) / n].map(k => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]), e = (i ? 0 : 1), g = i < n - 1 ? 0 : 1; m.face([y(a[0] - dx * e + dz, a[1] - dz * e - dx), y(a[0] - dx * e - dz, a[1] - dz * e + dx), y(c[0] + dx * g - dz, c[1] + dz * g + dx), y(c[0] + dx * g + dz, c[1] + dz * g - dx)], [0, 1, 0], color); }
}

const lines: Step = b => {
  for (const l of RED) for (let i = 1; i < l.length; i++) stripe(b, l[i - 1], l[i], 0.12, LINE);
  for (const l of FADED) stripe(b, l[0], l[1], 0.1, WORN, 0.026);
};

/** Beds at the foot of the walls: earth behind a row of short round posts of concrete. */
const beds: Step = b => {
  const post = (x: number, z: number, k: number) => b.lathe(x, z, [[0.085, b.ground(x, z) - 0.05], [0.085, b.ground(x, z) + 0.2 + (k % 3) * 0.012], [0.05, b.ground(x, z) + 0.235 + (k % 3) * 0.012], [0, b.ground(x, z) + 0.24]], 6, PALISADE, k, true, b.fine);
  const row = (p: P2, q: P2) => { const n = Math.round(hypot(q[0] - p[0], q[1] - p[1]) / 0.175); for (let i = 0; i <= n; i++) post(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n, i); };
  const earth = (ring: P2[]) => { const o = ring.map(([x, z]): V3 => [x, b.ground(x, z) + 0.12, z]); if (flat(o)[1] < 0) o.reverse(); b.main.face(o, [0, 1, 0], EARTH); }, a = MIDDLE - HALF, c = MIDDLE + HALF, d = BED - 0.08;
  row(at(0.05, BED), at(a, BED)); row(at(a, BED), at(a, 0.08)); row(at(c, BED), at(WIDE + 0.2, BED)); row(at(c, BED), at(c, 0.08)); row(at(0.05, BED), at(0.05, 0.08));
  earth([at(0.05, 0), at(a, 0), at(a, d), at(0.05, d)]); earth([at(c, 0), at(WIDE + 0.2, 0), at(WIDE + 0.2, d), at(c, d)]);
  row(east(10.2, BED), east(LONG - 0.1, BED)); earth([east(10.2, 0), east(LONG, 0), east(LONG, d), east(10.2, d)]);
};

/** Frame lying in a direction, its middle at a place of the ground: s along, d across. */
const lying = (b: Builder, x: number, z: number, turn: number): Frame => side([x, z], [x + cos(turn), z + sin(turn)], b.ground(x, z));

const things: Step = b => {
  const m = b.fine;
  for (const [x, z, turn] of BLOCKS) { const f = lying(b, x, z, turn); b.main.box(f, -0.55, 0.55, -0.05, 0.46, -0.25, 0.25, BLOCK, 'b'); m.box(f, -0.45, 0.45, 0, 0.07, 0.24, 0.255, DARK, 'b'); }
  for (const [x, z] of TABLES) { const f = lying(b, x, z, 0.22); b.main.box(f, -1.37, 1.37, 0.7, 0.76, -0.76, 0.76, TABLE); m.box(f, -1.38, 1.38, 0.761, 0.764, -0.02, 0.02, WHITE, 'b'); m.box(f, -0.02, 0.02, 0.76, 0.91, -0.8, 0.8, STEEL, 'b'); for (const e of [-0.8, 0.8]) m.box(f, e - 0.12, e + 0.12, 0, 0.7, -0.5, 0.5, BLOCK, 'bt'); }
  // Sail over the western yard on three leaning posts.
  const tips = ([[-632.1, 473.6, 3.3], [-636.7, 478.9, 2.6], [-630.6, 480.2, 2.9]] as const).map(([x, z, h]): V3 => [x, b.ground(x, z) + h, z]), mid: V3 = [0, 1, 2].map(k => (tips[0][k] + tips[1][k] + tips[2][k]) / 3) as V3;
  for (let i = 0; i < 3; i++) { const p = tips[i], q = tips[(i + 1) % 3], e: V3 = [((p[0] + q[0]) / 2 * 0.8 + mid[0] * 0.2), (p[1] + q[1]) / 2 - 0.12, ((p[2] + q[2]) / 2 * 0.8 + mid[2] * 0.2)]; for (const t of [[p, e, mid], [e, q, mid]] as V3[][]) { if (flat(t)[1] < 0) t.reverse(); b.main.face(t, flat(t), CANVAS); } const g = b.ground(p[0], p[2]), o = [p[0] - mid[0], p[2] - mid[2]], l = hypot(...o); m.pipe([[p[0] + o[0] / l * 0.45, g, p[2] + o[1] / l * 0.45], [p[0] + o[0] / l * 0.1, p[1] + 0.15, p[2] + o[1] / l * 0.1]], 0.05, STEEL); }
};

/** Roofs for bicycles, and the hoops round the west corner. The bicycles themselves come with the stands of the tile. */
const stands: Step = b => {
  const m = b.main;
  ROOFS.forEach(([x, z, turn, long, deep], k) => {
    const f = lying(b, x, z, turn), n = k ? 1 : 3; // d < 0: the closed side
    for (let i = 0; i <= n; i++) { const s = -long + 0.2 + i * (2 * long - 0.4) / n; b.fine.pipe(k ? [f.at(s, 0, -deep + 0.15), f.at(s, 1.75, -deep + 0.15), f.at(s, 2.12, -deep + 0.4), f.at(s, 2.3, deep)] : [f.at(s, 0, -deep + 0.2), f.at(s, 2.18, -deep + 0.2), f.at(s, 2.32, deep)], 0.04, STEEL); }
    const arc: [number, number][] = k ? [[-deep, 1.2], [-deep, 1.78], [-deep + 0.09, 2.0], [-deep + 0.32, 2.17], [0, 2.27], [deep + 0.1, 2.37]] : [[-deep, 2.2], [deep, 2.36]];
    for (let i = 1; i < arc.length; i++) { const [d0, v0] = arc[i - 1], [d1, v1] = arc[i], q = [f.at(-long, v0, d0), f.at(-long, v1, d1), f.at(long, v1, d1), f.at(long, v0, d0)], up = flat(q); if (up[1] < 0) q.reverse(); const o = flat(q); m.face(q, o, k ? CLEAR : TIN); m.face([...q].reverse().map(([a, y, c]): V3 => [a - o[0] * 0.05, y - o[1] * 0.05, c - o[2] * 0.05]), [-o[0], -o[1], -o[2]], { ...TIN, ao: 0.6 }); }
    for (const s of [-long, long]) for (let i = 1; i < arc.length; i++) m.beam(f.at(s, arc[i - 1][1] - 0.02, arc[i - 1][0]), f.at(s, arc[i][1] - 0.02, arc[i][0]), 0.05, 0.1, [0, 1, 0], STEEL); const [d, v] = arc[arc.length - 1]; m.box(f, -long, long, v - 0.1, v + 0.02, d - 0.03, d + 0.03, STEEL);
  });
  const f = side(NW, SW, G); for (const s of [0.55, 1.75, 2.95, 4.15]) { b.fine.pipe([f.at(s, 0, 1.15), f.at(s, 1.12, 1.15), f.at(s, 1.27, 1.05), f.at(s, 1.3, 0.9), f.at(s, 1.3, 0.06)], 0.028, STEEL); b.fine.quad(f, [s, 0.12, 0.08], [s, 0.12, 1.1], [s, 1.2, 1.05], [s, 1.2, 0.08], CLEAR); b.fine.quad(f, [s + 0.012, 0.12, 1.1], [s + 0.012, 0.12, 0.08], [s + 0.012, 1.2, 0.08], [s + 0.012, 1.2, 1.05], CLEAR); }
  { const [x, z] = at(-0.35, 0.9); b.lathe(x, z, [[0.17, G - 0.05], [0.17, G + 1.0], [0, G + 1.03]], 10, STEEL, 0, true, b.fine); }
};
export const yard: Step[] = [lines, beds, things, stands];

/** Garages south of the house: a flat felt roof on concrete pillars, brown doors towards the yard. Pillars every 3.55 m, measured in the photo; the far ends are guessed. */
const garage: Step = b => {
  const A: P2 = [-628.35, 513.2], B: P2 = [-612.25, 498], C: P2 = [-607.25, 503.3], D: P2 = [-623.4, 518.6], y = 398.95, f = side(B, A, y), l = hypot(B[0] - A[0], B[1] - A[1]), n = 6, top = 2.5, m = b.main, pitch = (l - 0.35) / n;
  for (let i = 0; i <= n; i++) m.box(f, i * pitch, i * pitch + 0.35, -0.5, top, -0.3, 0, PILLAR, 'tb');
  for (let i = 0; i < n; i++) { const s0 = i * pitch + 0.35, s1 = (i + 1) * pitch; m.box(f, s0, s1, -0.3, 0.04, -0.3, -0.05, PILLAR, 'lrb'); for (let k = 0; k < 2; k++) { const a = s0 + (s1 - s0) * k / 2, c = s0 + (s1 - s0) * (k + 1) / 2; m.box(f, a + 0.01, c - 0.01, 0.04, top - 0.12, -0.24, -0.17, BROWN, 'tb', true); } m.box(f, s0, s1, top - 0.12, top, -0.24, -0.1, PILLAR, 'lrt'); }
  for (const [p, q] of [[A, D], [D, C], [C, B]] as [P2, P2][]) b.wall(side(p, q, y), rect(0, hypot(q[0] - p[0], q[1] - p[1]), -0.6, top), [], 0, PILLAR);
  const w = hypot(D[0] - A[0], D[1] - A[1]); m.box(f, -0.15, l + 0.15, top, top + 0.24, -w - 0.15, 0.35, { ...DARK, skin: Skin.Paint }, 't'); const lid = [f.at(-0.15, top + 0.24, 0.35), f.at(l + 0.15, top + 0.24, 0.35), f.at(l + 0.15, top + 0.24, -w - 0.15), f.at(-0.15, top + 0.24, -w - 0.15)]; m.face(lid, [0, 1, 0], FELT);
};
export const garages: Step[] = [garage];
