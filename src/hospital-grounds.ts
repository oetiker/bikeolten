/**
 * What lies and stands around the Kantonsspital: the light island with young trees and concrete blocks in the forecourt, bollards, stele, gravel court with
 * its trees, roofs for bicycles, round planters, marked bays with cars. Places were measured in one aerial photo whose camera was solved against the
 * survey (dev/photo, letter y), what the things look like was read from two photos at eye level. Paving is drawn a hand's breadth above the terrain.
 * What stops a bicycle goes through `solid` as an outline on the map; tools/hospital_solid.json holds these outlines for tools/build_world.py.
 */
import * as THREE from 'three';
import { type Paint, type V3, Skin } from './facade';
import { current, onSeason } from './season';
import { type Builder, type P2, side, span } from './town-buildings';
import type { World } from './world';

/** Own copy: see src/hospital.ts. */
const paint = (color: number, skin = Skin.Plaster, ao = 1): Paint => ({ color, skin, ao });
const BEIGE = paint(0xc3b29d, Skin.Stone), GRAVEL = paint(0xd2cec3, Skin.Stone), KERB = paint(0xd0cec6, Skin.Stone), CONCRETE = paint(0xcfccc4, Skin.Stone), STEEL = paint(0xb7bcbd, Skin.Metal), WOOD = paint(0xa89a86, Skin.Stone),
  YELLOW = paint(0xd9b13b, Skin.Paint), WHITE = paint(0xe6e6e1, Skin.Paint), EARTH = paint(0x54483b, Skin.Stone), PINK = paint(0xbfb1a6, Skin.Stone), GLASS = paint(0x9fb0ae, Skin.Smooth), DARK = paint(0x3a4042, Skin.Smooth), RUST = paint(0x8f4a38, Skin.Paint);
const LEAF = [0x4f6b33, 0x5b7538, 0x48602f].map(c => paint(c, Skin.Stone)), CARS = [0x2b2f33, 0x8e9396, 0xd9dad8, 0x33475e, 0x6b2a28, 0x4d5357, 0xb9bdc0].map(c => paint(c, Skin.Smooth));

/** Flat paving that follows the terrain: triangles cut until no side is longer than 2.5 m. */
export function paving(b: Builder, ring: P2[], p: Paint, up = 0.05) {
  const v = (q: P2): V3 => [q[0], b.ground(q[0], q[1]) + up, q[1]];
  const cut = (t: P2[]) => {
    const l = t.map((q, i) => span(q, t[(i + 1) % 3])), i = l.indexOf(Math.max(...l));
    if (l[i] < 2.5) { b.face([v(t[0]), v(t[1]), v(t[2])], p); return; }
    const a = t[i], c = t[(i + 1) % 3], m: P2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], o = t[(i + 2) % 3]; cut([a, m, o]); cut([m, c, o]);
  };
  for (const t of THREE.ShapeUtils.triangulateShape(ring.map(q => new THREE.Vector2(q[0], q[1])), [])) { const q = t.map(i => ring[i]), up_ = (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) > 0; cut(up_ ? q : [q[0], q[2], q[1]]); }
}
/** Strip of paving along a line. */
function strip(b: Builder, line: P2[], wide: number, p: Paint, up = 0.05) {
  for (let i = 1; i < line.length; i++) { const [a, c] = [line[i - 1], line[i]], l = span(a, c), nx = -(c[1] - a[1]) / l * wide / 2, nz = (c[0] - a[0]) / l * wide / 2; paving(b, [[a[0] - nx, a[1] - nz], [c[0] - nx, c[1] - nz], [c[0] + nx, c[1] + nz], [a[0] + nx, a[1] + nz]], p, up); }
}
/** Low wall or kerb on the ground between two points. */
function curb(b: Builder, a: P2, c: P2, wide: number, high: number, p: Paint) {
  const n = Math.max(1, Math.round(span(a, c) / 4)); for (let i = 0; i < n; i++) { const q = (t: number): P2 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t], u = q(i / n), w = q((i + 1) / n), g = b.foot(u, w); b.main.box(side(u, w, 0), 0, span(u, w), g - 0.4, g + high, -wide / 2, wide / 2, p); }
}
/**
 * The young trees of the forecourt [x, z, height], read from the aerial photo y. The survey has grown trees there. They stand in the list of trees of the
 * world (dev/solids.mjs -> tools/hospital_trees.json -> tools/build_world.py), so src/nature.ts draws them in every season; here are only the posts beside them.
 */
export const YOUNG: [number, number, number][] = [
  [-98.2, -712.6, 5.6], [-95.6, -714.6, 5.4], [-93.5, -718, 4.6], [-94.3, -723.7, 5.8], [-85.2, -711.8, 5.4], [-88.8, -724.1, 7], [-85.4, -724.8, 5.6], [-78.4, -715.3, 4.8], [-82.7, -728.6, 6], [-75.6, -719.2, 5.2], [-79.7, -727.6, 6.2], [-69.3, -715.8, 6.4], [-72.6, -714.4, 5.8], [-65.6, -720, 6],
  [-95.7, -693.6, 4.6], [-79, -691.3, 4.8], [-65.8, -689.3, 4.8], [-60.5, -688.5, 4.6],
  [-96.6, -687.7, 5.2], [-90.2, -686.8, 5], [-83.5, -681, 5.6], [-76.6, -679.4, 5.8], [-68.8, -679.5, 5.6], [-62.4, -683.6, 5.8], [-54.9, -679.2, 5.4], [-49.7, -677.3, 5.2], [-41.6, -689.4, 5]];
/** Where the grown trees of the survey go: the forecourt and the strip of grass south of it. */
export const CLEARED: P2[] = [[-106, -712], [-105.5, -690.5], [-99, -690], [-99, -685], [-91.5, -685], [-90.5, -678.5], [-78, -675.5], [-47, -675], [-38, -684], [-38, -692], [-45, -702], [-42.5, -715], [-50, -720.5], [-50, -728], [-60, -737], [-84, -737], [-99, -739]];
/** Two wooden posts with a bar between them, which hold a young tree. */
function stakes(b: Builder, [x, z]: P2) {
  const g = b.ground(x, z), { fine } = b, a = x * 1.3 + z, r: P2 = [Math.cos(a) * 0.5, Math.sin(a) * 0.5];
  for (const s of [-1, 1]) b.lathe(x + r[0] * s, z + r[1] * s, [[0.05, g - 0.1], [0.045, g + 2.2], [0, g + 2.22]], 5, WOOD, 0, false, fine);
  fine.beam([x - r[0], g + 2.1, z - r[1]], [x + r[0], g + 2.1, z + r[1]], 0.09, 0.05, [0, 1, 0], WOOD);
}
export const bollard = (b: Builder, [x, z]: P2, high = 0.9) => { const g = b.ground(x, z); b.lathe(x, z, [[0.055, g - 0.1], [0.055, g + high], [0, g + high + 0.02]], 6, STEEL, 0, true, b.fine); };
/** Parked car: body, cabin, wheels; `d` direction it looks to. */
function car(b: Builder, [x, z]: P2, d: P2, i: number) {
  const l = Math.hypot(d[0], d[1]), r: P2 = [d[0] / l, d[1] / l], g = b.ground(x, z), f = side([x, z], [x + r[0], z + r[1]], g), body = CARS[(i * 5 + 2) % 7], { main, fine } = b, long = 2.05 + (i % 3) * 0.1, w = 0.88;
  main.box(f, -long, long, 0.3, 0.82, -w, w, body); const lo = 0.82, hi = 1.42, q = (s: number, v: number, e: number): V3 => f.at(s, v, e), P: P2[] = [[-long * 0.85, lo], [long * 0.45, lo], [long * 0.12, hi], [-long * 0.62, hi]];
  for (const e of [w - 0.06, -w + 0.06]) { const o = P.map(([s, v]) => q(s, v, e * (v > 1 ? 0.86 : 1))); b.face(e > 0 ? o : o.reverse(), DARK); }
  P.forEach((a, k) => { const c = P[(k + 1) % 4], e = (v: number) => (w - 0.06) * (v > 1 ? 0.86 : 1); if (k) b.face([q(a[0], a[1], e(a[1])), q(c[0], c[1], e(c[1])), q(c[0], c[1], -e(c[1])), q(a[0], a[1], -e(a[1]))].reverse(), k === 2 ? body : DARK); });
  for (const s of [-long * 0.62, long * 0.62]) fine.box(f, s - 0.32, s + 0.32, 0, 0.62, -w - 0.01, w + 0.01, paint(0x1c1d1e, Skin.Paint));
}
/** Places other files need too: the bays along the south edge of the forecourt and the island. */
const ISLAND: P2[] = [[-101, -709.1], [-65, -703.9], [-62.5, -725.4], [-79.1, -738], [-97.2, -734], [-99.4, -729.8]];
const BLOCKS: [P2, number, number, number][] = [[[-91.8, -710.9], 5.2, 2.2, 0.2], [[-76.6, -708.6], 5.6, 2, 0.15], [[-69.8, -710.8], 5.2, 1.9, 0.25], [[-79.7, -721.6], 5, 2.6, 0.9], [[-85, -727.4], 4.4, 2.4, -0.4], [[-69.2, -722.2], 4.6, 2.3, 0.5]]; // moved up to 2 m, so that no tree of the survey stands in one

const bed = (x: number, z: number, turn: number, g: number) => side([x, z], [x + Math.cos(turn), z + Math.sin(turn)], g), chance = (x: number) => (k: number) => Math.abs(Math.sin((x + k) * 91.7) * 4375.85) % 1;
/** The red flowers in the beds, a mesh of their own, because there are none in winter. */
export function flowers(world: World): THREE.Mesh {
  const at: number[] = [], tint: number[] = [], c = new THREE.Color();
  for (const [[x, z], l, w, turn] of BLOCKS) {
    const f = bed(x, z, turn, world.terrain(x, z)), rnd = chance(x);
    for (let k = 0; k < 26; k++) if (k % 5 < 3) {
      const p = f.at(-l / 2 + 0.2 + rnd(k) * l, 0, w / 2 - 0.4 + rnd(k + 50)), h = 0.3 + rnd(k + 90) * 0.2, y = p[1] + h * 0.98, r = 0.08; c.set(k % 2 ? 0xc53a2c : 0xd2492f);
      const ring = [0, 1, 2, 3, 4].map((i): V3 => [p[0] + r * Math.cos(i * 1.2566 + k), y, p[2] + r * Math.sin(i * 1.2566 + k)]), up: V3 = [p[0], y + 0.07, p[2]], down: V3 = [p[0], y - 0.09, p[2]];
      ring.forEach((a, i) => { const e = ring[(i + 1) % 5]; for (const q of [a, up, e, a, e, down]) { at.push(...q); tint.push(c.r, c.g, c.b); } });
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })), show = () => { mesh.visible = current().season !== 'winter'; };
  show(); onSeason(show); return mesh;
}

export function grounds(b: Builder, solid: (ring: P2[]) => void = () => {}, light = false) {
  /** Device `safe` gets only what stops a bicycle, no paving and no lines. */
  const lay: typeof paving = (...a) => { if (!light) paving(...a); }, line: typeof strip = (...a) => { if (!light) strip(...a); };
  /** Outline of a thing around p: half length along direction r, half width across. */
  const block = ([x, z]: P2, r: P2, l: number, w: number) => { const k = Math.hypot(r[0], r[1]), u = [r[0] / k, r[1] / k]; solid([[-l, -w], [l, -w], [l, w], [-l, w]].map(([s, d]): P2 => [x + u[0] * s - u[1] * d, z + u[1] * s + u[0] * d])); };
  const parked = (p: P2, d: P2, i: number) => { car(b, p, d, i); block(p, d, 2.1, 0.9); };
  const { main, fine } = b, along = (a: P2, c: P2, n: number) => Array.from({ length: n }, (_, i): P2 => [a[0] + (c[0] - a[0]) * (i + 0.5) / n, a[1] + (c[1] - a[1]) * (i + 0.5) / n]);
  // --- forecourt: light island, big blocks of concrete with flower beds beside them, young trees, stele
  lay(b, ISLAND, BEIGE);
  for (const [[x, z], l, w, turn] of BLOCKS) {
    const f = bed(x, z, turn, b.ground(x, z)), rnd = chance(x);
    block([x, z], [Math.cos(turn), Math.sin(turn)], l / 2 + 0.3, w / 2 + 0.4);
    main.box(f, -l / 2, l / 2, -0.2, 0.62, -w / 2, w / 2 - 0.6, CONCRETE); main.box(f, -l / 2, l / 2 + 0.5, -0.2, 0.1, w / 2 - 0.6, w / 2 + 0.75, EARTH); main.box(f, -l / 2 - 0.06, l / 2 + 0.56, -0.2, 0.08, w / 2 + 0.75, w / 2 + 0.81, KERB);
    for (let k = 0; k < 26; k++) { const s = -l / 2 + 0.2 + rnd(k) * l, d = w / 2 - 0.4 + rnd(k + 50) * 1, h = 0.3 + rnd(k + 90) * 0.2, c = f.at(s, 0, d); b.lathe(c[0], c[2], [[0.15, c[1]], [0.19, c[1] + h * 0.45], [0.1, c[1] + h * 0.8], [0, c[1] + h * 0.85]], 5, LEAF[k % 3], rnd(k), false, fine); }
  }
  if (!light) for (const [x, z] of YOUNG) stakes(b, [x, z]);
  { const f = side([-76.9, -704.9], [-75.9, -704.8], b.ground(-76.9, -704.9)); block([-76.9, -704.9], [1, 0], 0.3, 0.3); main.box(f, -0.17, 0.17, -0.2, 4.1, -0.17, 0.17, STEEL); for (const s of [-0.17, 0.12]) for (const d of [-0.17, 0.12]) main.box(f, s, s + 0.05, 4.1, 5.25, d, d + 0.05, STEEL); main.box(f, -0.17, 0.17, 5.2, 5.26, -0.17, 0.17, STEEL); for (let i = 0; i < 6; i++) fine.box(f, -0.12, 0.12, 4.18 + i * 0.17, 4.28 + i * 0.17, -0.12, 0.12, i % 2 ? KERB : DARK); }
  // --- bays with yellow ground and cars along the south edge, kerb, trees between them
  const bay0: P2 = [-93.6, -693.6], bay1: P2 = [-48.6, -686.6], u: P2 = [0.988, 0.154], n: P2 = [0.154, -0.988];
  for (const [i, p] of along(bay0, bay1, 17).entries()) { const q = (s: number, d: number): P2 => [p[0] + u[0] * s + n[0] * d, p[1] + u[1] * s + n[1] * d]; line(b, [q(-1.25, -2.4), q(-1.25, 2.4)], 0.1, WHITE, 0.07); if (![5, 10].includes(i)) lay(b, [q(-1.2, -2.4), q(1.2, -2.4), q(1.2, 2.4), q(-1.2, 2.4)], YELLOW, 0.06); if (![5, 7, 10, 12].includes(i)) parked(q(0, 0.1), [-n[0], -n[1]], i); }
  curb(b, [-105.8, -693.4], [-48.2, -683.7], 0.35, 0.14, KERB); curb(b, [-48.2, -683.7], [-45.4, -701.5], 0.35, 0.14, KERB);
  for (const p of along([-50.7, -725], [-53.6, -699.5], 13)) bollard(b, p);
  // --- court between pavilions and car park: light gravel, benches, steel chimney; hedges and bicycle roofs round the car park
  lay(b, [[-36, -641.4], [-34.6, -649.2], [-3.8, -645.9], [-2.2, -642.5], [-6, -637.6]], GRAVEL);
  for (const p of [[-30, -641.6], [-12.4, -643.6], [-2.8, -668], [-3.4, -676]] as P2[]) { const g = b.ground(p[0], p[1]), f = side(p, [p[0] + 0.99, p[1] + 0.14], g); block([p[0] + 1, p[1] + 0.14], [0.99, 0.14], 1, 0.25); main.box(f, 0, 2, 0.3, 0.44, -0.25, 0.25, CONCRETE); fine.box(f, 0.2, 0.5, -0.1, 0.3, -0.2, 0.2, CONCRETE); fine.box(f, 1.5, 1.8, -0.1, 0.3, -0.2, 0.2, CONCRETE); }
  { const [x, z] = [-32.4, -647.2], g = b.ground(x, z); block([x, z], [1, 0], 1, 0.7); b.lathe(x, z, [[0.36, g - 0.2], [0.36, g + 5.2], [0.3, g + 5.2], [0.3, g + 4.9]], 12, STEEL, 0, true); main.box(side([x, z], [x + 1, z], g), -1, 0.9, -0.2, 0.7, -0.7, 0.7, CONCRETE); }
  for (const [a, c] of [[[-33, -633.4], [-26.1, -632.6]], [[-15.5, -631.5], [-8.6, -630.6]]] as [P2, P2][]) { // bicycle roofs: glass sides below a planted roof
    const f = side(a, c, b.foot(a, c)), l = span(a, c), back = f.at(l / 2, 0, -1.2); block([back[0], back[2]], [c[0] - a[0], c[1] - a[1]], l / 2, 1.2); main.box(f, -0.2, l + 0.2, 2.3, 2.5, -2.6, 0.2, paint(0x6b6749, Skin.Stone)); for (const s of [0, l / 3, 2 * l / 3, l - 0.08]) for (const d of [-2.4, -0.08]) main.box(f, s, s + 0.08, -0.1, 2.3, d, d + 0.08, STEEL);
    main.quad(f, [0, 0.15, -2.35], [l, 0.15, -2.35], [l, 2.15, -2.35], [0, 2.15, -2.35], GLASS); for (const s of [0.02, l - 0.02]) main.quad(f, [s, 0.15, -2.35], [s, 0.15, -0.1], [s, 2.15, -0.1], [s, 2.15, -2.35], GLASS);
  }
  const wall = (a: P2, c: P2, wide: number, high: number, p: Paint) => { curb(b, a, c, wide, high, p); block([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], [c[0] - a[0], c[1] - a[1]], span(a, c) / 2, Math.max(wide / 2, 0.3)); }, hedge = (a: P2, c: P2, high = 1) => wall(a, c, 0.9, high, paint(0x55652f, Skin.Stone)); hedge([-39.6, -637.6], [-3.4, -633.1]); hedge([-1.4, -632.6], [-3.6, -614]); hedge([-40, -635.6], [-41.6, -620.4]);
  // Cars of the two car parks behind the old building.
  const rows: [P2[], P2][] = [[[[-37.6, -632.2], [-37.8, -629.6], [-38, -627], [-38.3, -624.4], [-38.6, -621.8]], [1, 0.14]], [[[-25, -626.4], [-25.3, -623.9], [-25.7, -621.4], [-26, -618.9], [-26.4, -616.4], [-26.7, -613.9]], [1, 0.14]], [[[-19.6, -623.2], [-20, -620.6], [-20.4, -618], [-20.8, -615.4], [-21.1, -612.9]], [-1, -0.14]], [[[-5.8, -626.8], [-6.2, -624.2], [-6.6, -621.6], [-7, -619], [-7.4, -616.4], [-7.8, -613.9]], [-1, -0.14]], [[[18.4, -606], [17.8, -600.8], [17.4, -596], [2.6, -612.2]], [-1, -0.14]]];
  let k = 3; for (const [list, d] of rows) for (const p of list) parked(p, d, ++k);
  for (let i = 0; i < 6; i++) { line(b, [[-28.6 - i * 0.38, -627.6 + i * 2.55], [-16.6 - i * 0.38, -625.9 + i * 2.55]], 0.12, YELLOW, 0.06); line(b, [[6.4 - i * 0.3, -616 + i * 2.6], [10.6 - i * 0.3, -615.4 + i * 2.6]], 0.12, YELLOW, 0.06); }
  // Ramp wall, round planters in the park.
  wall([-46.6, -638.4], [-50.2, -613.6], 0.3, 0.9, CONCRETE);
  for (const [x, z] of [[-175.1, -645.1], [-163.6, -652], [-149.5, -654.9], [-137.9, -658], [-124.5, -660], [-113.3, -665.4]] as P2[]) { const g = b.ground(x, z); block([x, z], [1, 0], 0.75, 0.75); b.lathe(x, z, [[0.7, g - 0.1], [0.85, g + 0.6], [0.75, g + 0.6], [0, g + 0.52]], 10, RUST); b.lathe(x, z, [[0.7, g + 0.5], [0.6, g + 0.95], [0, g + 1.15]], 7, LEAF[1]); }
  // --- car park: apron of light paving before the entrance, bollards along the street
  lay(b, [[-101.2, -609.4], [-100.9, -615.9], [-110.6, -617.4], [-113.4, -611]], PINK); for (let i = 0; i < 13; i++) bollard(b, [-97.6 - i * 1.9, -610.3 - i * 0.26]);
}
