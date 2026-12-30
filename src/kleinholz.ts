/**
 * Pictures of the grounds of the school Kleinholz: paving and court with their lines, the long basin with the duck and the stack of stones, round basins with
 * sails, climbing place, swings, court, young trees with stakes. Three meshes at most: what stands there, what lies flat, water. Places are in src/kleinholz-plan.ts.
 */
import * as THREE from 'three';
import { device } from './device';
import { box, model, piece, random, tube } from './kit';
import { BASIN, BEDS, BOULDERS, CLIMB, CLOCK, COURT, COURT_TOP, DUCK, GOALS, HOOPS, HUT, LEVEL, LIDS, LOGS, PADS, POND, POSTS, RINGS, ROUNDS, SAILS, SHELTER, SLAB, STACK, SWING, WALLS, YOUNG, at, groundAt, GRAVEL, PATHS, type P2 } from './kleinholz-plan';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';

type P3 = [x: number, y: number, z: number];
const { sin, cos, hypot, atan2, PI, abs, max, min, exp, log } = Math;
const WOOD = 0xa89a84, PALE = 0xc3b8a4, ORANGE = 0xd9581a, RED = 0xb01c28, WHITE = 0xe3e6e9, CONCRETE = 0xa4a8aa, STEEL = 0x9aa1a5, ROPE = 0x8f7f63, DARK = 0x33373a;

// --- the two sculptures ------------------------------------------------------------------------

/** One stone: middle, half sizes, and how much its two flat sides cut it off (2: an egg, 6: a barrel lying across). */
interface Lump { at: P3; r: P3; flat?: number }
/** The stack in its frame: x along the basin towards the duck, z away from the house. Lenses lean out left and right by turns, barrels lie before and behind them. */
const STONES: Lump[] = [
  { at: [0, 0.13, 0], r: [0.42, 0.17, 0.58], flat: 6 }, { at: [0, 0.42, -0.27], r: [0.44, 0.4, 0.42] }, { at: [0, 0.82, 0.25], r: [0.44, 0.45, 0.47] }, { at: [0, 1.24, -0.25], r: [0.42, 0.4, 0.42] }, { at: [0, 1.7, 0.12], r: [0.42, 0.42, 0.43] },
  { at: [0.27, 0.56, 0.01], r: [0.38, 0.41, 0.36], flat: 12 }, { at: [0.24, 1.41, 0], r: [0.37, 0.42, 0.35], flat: 12 }, { at: [0.12, 2.18, 0.04], r: [0.36, 0.19, 0.25], flat: 9 }, { at: [0.12, 1.95, -0.26], r: [0.32, 0.18, 0.2], flat: 9 },
  { at: [-0.26, 0.42, -0.05], r: [0.38, 0.36, 0.52], flat: 12 }, { at: [-0.27, 1.02, -0.05], r: [0.38, 0.4, 0.43], flat: 12 }, { at: [-0.18, 1.93, -0.04], r: [0.4, 0.44, 0.37], flat: 12 },
];
/** The duck, looking along x; y from the top of its block. */
const BIRD: Lump[] = [
  { at: [-0.08, 0.28, 0], r: [0.42, 0.27, 0.28] }, { at: [0.16, 0.29, 0], r: [0.27, 0.29, 0.25] }, { at: [-0.41, 0.33, 0], r: [0.16, 0.12, 0.15] }, { at: [0, 0.05, 0], r: [0.22, 0.14, 0.19] }, { at: [0.24, 0.55, 0], r: [0.16, 0.2, 0.155] },
  { at: [0.27, 0.755, 0], r: [0.2, 0.175, 0.17] }, { at: [0.5, 0.71, 0], r: [0.19, 0.075, 0.1], flat: 4 }, { at: [0.64, 0.69, 0], r: [0.12, 0.05, 0.09], flat: 3 },
];
const WINGS: Lump[] = [-1, 1].map(s => ({ at: [-0.1, 0.34, s * 0.225], r: [0.33, 0.15, 0.075] }));

/** Lumps grown together: the corners of each are moved to the common surface, which rounds the joints over about `soft` metres, and take their light from it. */
function melt(lumps: Lump[], soft: number, fine: number): THREE.BufferGeometry {
  const one = (l: Lump, x: number, y: number, z: number) => { const a = (x - l.at[0]) / l.r[0], b = (y - l.at[1]) / l.r[1], c = abs(z - l.at[2]) / l.r[2], n = l.flat ?? 2; return (((a * a + b * b) ** (n / 2) + c ** n) ** (1 / n) - 1) * min(...l.r); };
  const field = (x: number, y: number, z: number) => { let s = 0; for (const l of lumps) s += exp(-max(-0.5, one(l, x, y, z)) / soft); return -soft * log(s + 1e-30); };
  const slope = (x: number, y: number, z: number): P3 => { const e = 0.004, g: P3 = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l]; };
  const parts = lumps.map(l => {
    const g = new THREE.IcosahedronGeometry(1, fine), p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      let [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; const k = 1 / (one({ ...l, at: [0, 0, 0] }, x, y, z) / min(...l.r) + 1); x = l.at[0] + x * k; y = l.at[1] + y * k; z = l.at[2] + z * k;
      const deep = field(x, y, z); if (deep > -0.05) for (let j = 0; j < 3; j++) { const d = field(x, y, z), m = slope(x, y, z); x -= m[0] * d; y -= m[1] * d; z -= m[2] * d; }
      p.setXYZ(i, x, y, z); n.setXYZ(i, ...slope(x, y, z));
    }
    return piece(g, WHITE);
  });
  return model(...parts);
}

// --- everything that stands ----------------------------------------------------------------------

function things(west: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], rnd = random(49), add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { parts.push(piece(g, color, x, y, z, rx, ry, rz)); };
  const bar = (a: P3, b: P3, r: number, color: number, n = 6, r1 = r) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = tube(r1, r, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); };
  const faces = (tris: P3[], color: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3)); g.computeVertexNormals(); parts.push(piece(g, color)); };
  const sheet = (q: P3[], color: number) => faces([0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0].map(i => q[i]), color);
  /** A wall over an outline: its sides and its top. */
  const wall = (ring: P2[], y0: number, y1: number, color: number) => {
    const turn = THREE.ShapeUtils.area(ring.map(p => new THREE.Vector2(...p))) > 0 ? ring : [...ring].reverse(), v = turn.map(p => new THREE.Vector2(...p));
    faces(turn.flatMap(([a, b], i): P3[] => { const [c, d] = turn[(i + 1) % turn.length]; return [[a, y0, b], [a, y1, b], [c, y1, d], [a, y0, b], [c, y1, d], [c, y0, d]]; }), color);
    faces(THREE.ShapeUtils.triangulateShape(v, []).flatMap(([a, b, c]): P3[] => [[turn[a][0], y1, turn[a][1]], [turn[c][0], y1, turn[c][1]], [turn[b][0], y1, turn[b][1]]]), color);
  };
  /** A trunk that is not straight. */
  const post = ([x, z, tx, tz, high]: number[], color: number, r = 0.075) => { const y = groundAt(x, z), k = 0.5 + rnd() * 0.15, m: P3 = [x + (tx - x) * k + (rnd() - 0.5) * 0.16, y + high * k, z + (tz - z) * k + (rnd() - 0.5) * 0.16]; bar([x, y - 0.3, z], m, r, color, 7, r * 0.95); bar(m, [tx, y + high, tz], r * 0.95, color, 7, r * 0.75); };
  const boulder = (x: number, z: number, r: number) => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), a = rnd() * 9; for (let i = 0; i < p.count; i++) { const [u, v, w] = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.86 + 0.16 * sin(u * 4 + a) * cos(w * 3.4 + a * 2) + 0.1 * sin(v * 5 + a * 3); p.setXYZ(i, u * k * r * 1.2, max(-0.2, v * k) * r * 0.75, w * k * r * 0.85); }
    g.computeVertexNormals(); add(g, [0xb9ab92, 0x9c968a, 0xc4bdae, 0x86827a][parts.length % 4], x, groundAt(x, z) + r * 0.12, z, 0, rnd() * PI, 0);
  };
  if (west) { court(add, bar, sheet); return model(...parts); }

  // The long basin: a rim with rounded corners round shallow water, and the box for the taps at its end.
  { const { long, wide, rim, high } = BASIN, y0 = LEVEL - 0.2, y1 = LEVEL + high, edge = (d: number, r: number): P3[] => [[long, wide], [0, wide], [0, 0], [long, 0]].flatMap(([u, v], k): P3[] => [0, 1, 2, 3, 4, 5].map((i): P3 => { const a = [0, 1, 2, 3][k] * PI / 2 + i / 5 * PI / 2, [x, z] = at((u ? long - d - r : d + r) + r * cos(a), (v ? wide - d - r : d + r) + r * sin(a)); return [x, 0, z]; }));
    const order = [0, 1, 2, 3].flatMap(k => Array.from({ length: 6 }, (_, i) => k * 6 + i)), out = edge(0, 0.55), inn = edge(rim, 0.32), n = order.length, tone = (i: number) => i % 6 === 5 ? 0xabafb1 : CONCRETE;
    for (let i = 0; i < n; i++) { const [a, b, c, d] = [out[i], out[(i + 1) % n], inn[(i + 1) % n], inn[i]], up = (p: P3, y: number): P3 => [p[0], y, p[2]], both = (q: P3[]) => faces([q[0], q[1], q[2], q[0], q[2], q[3]], tone(i)), sides = [[up(a, y0), up(b, y0), up(b, y1), up(a, y1)], [up(a, y1), up(b, y1), up(c, y1), up(d, y1)], [up(d, y1), up(c, y1), up(c, y0), up(d, y0)]];
      for (const q of sides) { const e = new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])), f = new THREE.Vector3(...q[2]).sub(new THREE.Vector3(...q[0])), m = e.cross(f), [u, v] = [at(long / 2, wide / 2)[0], at(long / 2, wide / 2)[1]], outward = q === sides[1] ? m.y : (m.x * ((q[0][0] + q[1][0]) / 2 - u) + m.z * ((q[0][2] + q[1][2]) / 2 - v)) * (q === sides[2] ? -1 : 1); both(outward > 0 ? q : [...q].reverse()); } }
    const [x, z] = at(long - 0.3, 2.9); add(box(0.7, 0.95, 0.42), CONCRETE, x, LEVEL + 0.4, z, 0, atan2(0.844, 0.537)); }
  // Duck and stack stand on the floor of the basin.
  const set = (g: THREE.BufferGeometry, [u, v]: P2, y: number, turn: number) => { const [x, z] = at(u, v); g.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)); parts.push(g); }, fine = device.kind === 'full' ? 5 : 4;
  const ALONG = atan2(-0.537, 0.844); // turns x to the south-east along the basin, z then looks towards the house
  set(melt(STONES.map(l => ({ ...l, at: [l.at[0], l.at[1], -l.at[2]] })), 0.007, device.kind === 'full' ? 6 : 4), STACK, BASIN.water - 0.03, ALONG);
  { const g = model(melt(BIRD, 0.035, fine), melt(WINGS, 0.01, fine - 1), ...[-1, 1].flatMap(s => [piece(new THREE.TorusGeometry(0.075, 0.02, 7, 18), WHITE, 0.3, 0.79, s * 0.158), piece(new THREE.SphereGeometry(0.035, 10, 7), 0xcfcfca, 0.3, 0.79, s * 0.16)]), piece(box(0.5, 0.95, 0.42), 0xb9bdbf, -0.02, -0.46, 0)); set(g, DUCK, BASIN.water + 0.37, atan2(0.844, 0.537)); }

  // The clock looks along the basin and away from it.
  { const [x, z] = CLOCK, y = LEVEL, turn = atan2(0.844, 0.537); bar([x, y - 0.1, z], [x, y + 3.3, z], 0.045, STEEL, 8); for (const s of [0, PI]) { const g = (q: THREE.BufferGeometry, c: number) => { q.rotateY(turn + s); add(q, c, x, y + 2.95, z); }; g(tube(0.34, 0.34, 0.1, 24).rotateX(PI / 2).translate(0, 0, 0.09), 0x3a3d40); g(new THREE.CircleGeometry(0.31, 24).translate(0, 0, 0.145), 0xf4f4f0);
    for (let i = 0; i < 12; i++) g(box(0.018, 0.06, 0.004).translate(0, 0.265, 0.15).rotateZ(i * PI / 6), 0x16181a); g(box(0.03, 0.2, 0.004).translate(0, 0.08, 0.152).rotateZ(1.05), 0x16181a); g(box(0.022, 0.28, 0.004).translate(0, 0.11, 0.154).rotateZ(-0.9), 0x16181a); } }

  // Round basins, round bench of two steps.
  WALLS.forEach((ring, i) => { const [x, z] = ring[0], y = groundAt(x, z); if (i === 2 || i === 5) { const [a, b, r] = ROUNDS[i === 2 ? 1 : 3], n = 40, p = (k: number, q: number): P2 => [a + q * cos(k / n * 2 * PI), b + q * sin(k / n * 2 * PI)]; for (let k = 0; k < n; k++) wall([p(k, r), p(k + 1, r), p(k + 1, r - 0.32), p(k, r - 0.32)], groundAt(a, b) - 0.3, groundAt(a, b) + 0.5, 0xc6c9c8); }
    else if (RINGS.includes(i)) wall(ring, y - 0.3, y + 0.42, 0xc6c9c8); else wall(ring, y - 0.3, y + (i === 0 ? 0.45 : 0.85), 0xccd0d0); });
  ROUNDS.forEach(([x, z, r]) => {
    const g = new THREE.CircleGeometry(r - 0.2, 32).rotateX(-PI / 2), p = g.getAttribute('position'), y = groundAt(x, z);
    if (r < 2) for (let i = 0; i < p.count; i++) p.setY(i, groundAt(x + p.getX(i), z + p.getZ(i)) - y); // sand to ride on follows the ground
    add(g, r > 2 ? 0x3b3f3e : 0xa59d8d, x, y + (r > 2 ? 0.26 : 0.05), z);
  });
  for (const [a, b, c] of SAILS) {
    const up = (p: number[]): P3 => [p[0], groundAt(p[0], p[1]) + p[2], p[1]], q = [up(a), up(b), up(c)], n = device.kind === 'full' ? 10 : 6, mid = [0, 1, 2].map(k => (q[0][k] + q[1][k] + q[2][k]) / 3), pos: P3[] = [];
    // Stretched cloth: edges drawn in, a hollow in the middle.
    const p = (i: number, j: number): P3 => { const s = i / n, t = j / n, w = 1 - s - t, e = [w * s, s * t, t * w], pull = 0.62 * (e[0] + e[1] + e[2]) ; const o = [0, 1, 2].map(k => q[0][k] * w + q[1][k] * s + q[2][k] * t); return [o[0] + (mid[0] - o[0]) * pull, o[1] - 0.9 * w * (1 - w) - 0.2 * s * t, o[2] + (mid[2] - o[2]) * pull]; };
    for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) { pos.push(p(i, j), p(i + 1, j), p(i, j + 1)); if (i + j < n - 1) pos.push(p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...pos, ...pos.flatMap((_, i) => i % 3 ? [] : [pos[i], pos[i + 2], pos[i + 1]])].flat(), 3)); g.computeVertexNormals(); parts.push(piece(g, 0xebeae5));
  }
  for (const p of POSTS) post(p, WOOD, 0.07);

  // Climbing place: trunks, ropes and red nets between them, logs to balance on.
  for (const p of CLIMB) post(p, [PALE, ORANGE, RED][p[5]], 0.085);
  const P = (i: number, h: number): P3 => { const [x, z, a, b, high] = CLIMB[i], k = h / high; return [x + (a - x) * k, groundAt(x, z) + h, z + (b - z) * k]; };
  const rope = (a: P3, b: P3, sag: number, r: number, color: number) => { let last = a; for (let i = 1; i <= 5; i++) { const t = i / 5, q: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; bar(last, q, r, color, 4); last = q; } };
  for (const [i, j, h] of [[7, 10, 1.15], [2, 4, 1.1], [5, 7, 1.2], [20, 3, 1]]) for (let k = 0; k < 4; k++) rope(P(i, h - k * 0.06), P(j, h - k * 0.06), 0.25 + k * 0.1, 0.03, RED);
  for (const [i, j] of [[0, 3], [3, 6], [6, 9], [9, 11], [11, 13], [4, 6], [8, 11], [10, 14]]) for (const h of [0.55, 1.05, 1.55]) rope(P(i, h), P(j, h + 0.15), 0.12, 0.018, ROPE);
  for (const [i, j, h, g] of [[12, 15, 0.9, 1.25], [15, 17, 1.2, 0.8], [17, 18, 0.9, 1.3], [16, 18, 1.1, 1], [16, 12, 1.3, 0.8], [15, 16, 0.7, 1.4], [13, 18, 1.5, 1.1], [10, 16, 1.4, 1.1]]) bar(P(i, h), P(j, g), 0.07, PALE, 6);
  { const y = groundAt(-160, 904) + 0.62; bar([-161.6, y, 902.4], [-158.9, y - 0.05, 906.2], 0.12, PALE, 7); bar([-161.9, y - 0.1, 903.6], [-159, y, 906.4], 0.1, PALE, 7); bar([-159, y - 0.05, 906.1], [-159, y, 911.3], 0.1, PALE, 7); }

  // Swings: a long beam on three groups of trunks, a basket and two seats.
  for (const p of SWING) post(p, WOOD, 0.085);
  { const y = groundAt(-182, 971) + 2.7, a: P3 = [-185.6, y - 0.1, 974.4], m: P3 = [-182.7, y, 970.75], e: P3 = [-178.7, y + 0.1, 968.3]; bar(a, m, 0.11, PALE, 8); bar(m, e, 0.11, PALE, 8);
    const g = new THREE.TorusGeometry(0.55, 0.06, 6, 20); g.rotateX(PI / 2); add(g, PALE, -184, y - 2.1, 972.4); add(new THREE.CircleGeometry(0.52, 16).rotateX(-PI / 2), 0x9b8f78, -184, y - 2.14, 972.4); for (const [s, t] of [[0.4, -0.4], [-0.4, 0.4]]) for (const w of [-0.3, 0.3]) bar([-184 + s * 0.35 + w * 0.5, y - 0.05, 972.4 + t * 0.35 + w * -0.4], [-184 + s + w, y - 2.08, 972.4 + t + w], 0.012, 0x55585a, 4);
    for (const t of [0.36, 0.64]) { const x = m[0] + (e[0] - m[0]) * t, z = m[2] + (e[2] - m[2]) * t; add(box(0.45, 0.05, 0.2), DARK, x, y - 2.15, z, 0, 0.55); for (const s of [-1, 1]) bar([x + s * 0.2, y, z - s * 0.12], [x + s * 0.2, y - 2.13, z - s * 0.12], 0.012, 0x55585a, 4); } }

  // Between the sail and the paving: a bent trunk, the small bridge, stumps.
  { const g = (x: number, z: number, h: number): P3 => [x, groundAt(x, z) + h, z]; bar(g(-172.9, 948.1, 0.5), g(-170.5, 949.4, 0.45), 0.09, PALE, 7); bar(g(-170.5, 949.4, 0.45), g(-169.2, 953.8, 0.4), 0.09, PALE, 7);
    for (const s of [-0.45, 0.45]) bar(g(-169.05 + s, 954.2, 0.45), g(-168.55 + s, 957.4, 0.35), 0.04, WOOD, 5); for (let i = 0; i < 11; i++) { const t = i / 10; add(box(1.15, 0.05, 0.16), PALE, -169.05 + t * 0.5, groundAt(-169, 956) + 0.48 - t * 0.1 - 0.12 * sin(t * PI), 954.2 + t * 3.2, 0, 0.15); }
    for (const [x, z, h] of [[-168.7, 958.1, 0.4], [-168.2, 958.4, 0.5], [-168.5, 958.8, 0.3], [-169.3, 960.6, 0.35], [-169.5, 961, 0.45], [-169, 961.3, 0.3]]) bar(g(x, z, -0.1), g(x, z, h), 0.1, PALE, 8); }
  for (const [x, z, r] of BOULDERS) boulder(x, z, r);
  // The bank of the pond: round stones of all sizes.
  { const n = device.kind === 'full' ? 260 : 120; for (let i = 0; i < n; i++) { const k = floorOf(rnd() * POND.length), [ax, az] = POND[k], [bx, bz] = POND[(k + 1) % POND.length], t = rnd(), l = hypot(bx - ax, bz - az) || 1, d = (rnd() - 0.25) * 1.5, x = ax + (bx - ax) * t + (bz - az) / l * d, z = az + (bz - az) * t - (bx - ax) / l * d, s = 0.06 + rnd() ** 3 * 0.2; const g = new THREE.IcosahedronGeometry(s, 0); g.scale(1.2, 0.6, 1); add(g, [0x8d8a82, 0x9f9a8e, 0x76746e, 0xb0a99a][i % 4], x, groundAt(x, z) + s * 0.15, z, 0, rnd() * 6, 0); } }

  // Hut, raised beds, the box at the sail.
  { const { x, z, long, wide, high, turn } = HUT, y = groundAt(x, z); add(box(long, high, wide), 0xa8784e, x, y + high / 2 - 0.1, z, 0, -turn); add(box(long + 0.3, 0.12, wide + 0.4), 0xd8d9d7, x, y + high, z, 0.05, -turn); add(box(0.9, 1.9, 0.05), 0x8f6440, x - sin(turn) * (wide / 2 + 0.01) * -1, y + 0.95, z + cos(turn) * (wide / 2 + 0.01), 0, -turn); for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { const u = i * long / 7, v = s * (wide / 2 + 0.012); add(box(0.02, high - 0.15, 0.02), 0x7d5736, x + u * cos(turn) - v * sin(turn), y + high / 2 - 0.1, z + u * sin(turn) + v * cos(turn), 0, -turn); } }
  for (const [x, z] of BEDS) { const y = groundAt(x, z); add(box(1.3, 0.75, 1.1), 0x9a7650, x, y + 0.37, z, 0, 0.55); add(box(1.14, 0.06, 0.94), 0x4a3b2c, x, y + 0.75, z, 0, 0.55); for (let i = 0; i < 7; i++) add(new THREE.IcosahedronGeometry(0.1 + rnd() * 0.09, 0), [0x55753a, 0x6d8a44, 0x47632f][i % 3], x + (rnd() - 0.5) * 0.9, y + 0.83, z + (rnd() - 0.5) * 0.7); }
  add(box(0.7, 0.75, 0.55), 0x97886f, -172.9, groundAt(-172.9, 963.8) + 0.36, 963.8, 0, 0.3); add(tube(0.35, 0.35, 0.4, 14), 0xb9b5a9, -176.6, groundAt(-176.6, 965.7) + 0.12, 965.7);
  // Heap of branches in the south garden.
  for (let i = 0; i < 16; i++) { const a = i * 2.4, y = groundAt(...LOGS) + 0.15 + (i % 5) * 0.2, l = 1 + rnd() * 0.6; bar([LOGS[0] - cos(a) * l, y - 0.12, LOGS[1] - sin(a) * l], [LOGS[0] + cos(a) * l, y + 0.3 * rnd(), LOGS[1] + sin(a) * l], 0.07 + rnd() * 0.04, [PALE, 0xb8b0a2, WOOD][i % 3], 6); }

  // Young trees: lime wash on the trunk, three stakes with laths.
  for (const [x, z] of YOUNG) {
    const y = groundAt(x, z), a0 = x * 3 % 2, c = [0, 1, 2].map((i): P2 => [x + 0.52 * cos(a0 + i * 2 * PI / 3), z + 0.52 * sin(a0 + i * 2 * PI / 3)]); bar([x, y - 0.1, z], [x, y + 1.7, z], 0.085, 0xdeddd6, 8, 0.075);
    c.forEach(([a, b], i) => { const [e, f] = c[(i + 1) % 3]; bar([a, y - 0.2, b], [a, y + 1.95, b], 0.035, 0xa9906a, 6); bar([a, y + 1.85, b], [e, y + 1.85, f], 0.025, 0xb39a72, 4); });
  }
  return model(...parts);
}
const floorOf = Math.floor;

type Add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx?: number, ry?: number, rz?: number) => void;
/** Goals, baskets and fence of the court, and the shelter with its red walls. */
function court(add: Add, bar: (a: P3, b: P3, r: number, color: number, n?: number) => void, sheet: (q: P3[], color: number) => void) {
  const y = COURT_TOP, S: P2 = [0.535, -0.845], L: P2 = [0.845, 0.535];
  GOALS.forEach(([x, z], k) => { const d = k ? 1 : -1, g = (s: number, l: number, h: number): P3 => [x + S[0] * s + L[0] * l * d, y + h, z + S[1] * s + L[1] * l * d];
    for (const s of [-1.5, 1.5]) { bar(g(s, 0, 0), g(s, 0, 2), 0.045, 0xd9dadb); bar(g(s, 0.9, 0), g(s, 0.5, 2), 0.03, STEEL); bar(g(s, 0, 2), g(s, 0.5, 2), 0.03, STEEL); bar(g(s, 0, 0.05), g(s, 0.9, 0.05), 0.03, STEEL); }
    bar(g(-1.5, 0, 2), g(1.5, 0, 2), 0.045, 0xd9dadb); for (let i = 0; i <= 10; i++) bar(g(-1.5 + i * 0.3, 0.9, 0), g(-1.5 + i * 0.3, 0.5, 2), 0.012, STEEL, 4); for (const h of [0.4, 0.8, 1.2, 1.6]) bar(g(-1.5, 0.9 - h * 0.2, h), g(1.5, 0.9 - h * 0.2, h), 0.012, STEEL, 4); });
  HOOPS.forEach(([x, z], k) => { const d = k ? 1 : -1, g = (s: number, h: number): P3 => [x + S[0] * s * d, y + h, z + S[1] * s * d], turn = atan2(S[0] * d, S[1] * d); bar(g(0, -0.2), g(0, 2.9), 0.075, STEEL, 8); bar(g(0, 2.9), g(1.1, 3.4), 0.06, STEEL, 8);
    const [bx, by, bz] = g(1.2, 3.5); add(box(1.5, 0.95, 0.04), 0xeceded, bx, by, bz, 0, turn); add(box(0.6, 0.45, 0.05), 0xd06a5a, bx, by - 0.1, bz, 0, turn); const [rx, ry, rz] = g(1.5, 3.05); add(new THREE.TorusGeometry(0.23, 0.02, 5, 16).rotateX(PI / 2), 0xc9471f, rx, ry, rz); });
  // Fence along the street and at the corner.
  const line = (p: P2, q: P2, high: number) => { const l = hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(l / 2.7), g = (t: number, h: number): P3 => [p[0] + (q[0] - p[0]) * t, y + h, p[1] + (q[1] - p[1]) * t]; for (let i = 0; i <= n; i++) bar(g(i / n, -0.3), g(i / n, high), 0.03, STEEL, 5); for (let h = 0.1; h <= high; h += high / 8) bar(g(0, h), g(1, h), 0.012, STEEL, 4); };
  const [A, B, , D] = COURT, on = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; line(A, B, 4); line(A, on(A, D, 0.3), 4); line(B, on(B, COURT[2], 0.3), 4);
  // Shelter: a roof that rises to the court, red walls below one half, a bench.
  const [r0, r1, r2, r3] = SHELTER.ring, long = hypot(r0[0] - r3[0], r0[1] - r3[1]), E: P2 = [(r0[0] - r3[0]) / long, (r0[1] - r3[1]) / long], F: P2 = [-E[1], E[0]], foot = groundAt(-256, 932), g = (p: number, q: number, h: number): P3 => [r3[0] + E[0] * p + F[0] * q, foot + h, r3[1] + E[1] * p + F[1] * q], deep = hypot(r2[0] - r3[0], r2[1] - r3[1]); void r1;
  const turn = atan2(-E[1], E[0]), slab = (p0: number, p1: number, q0: number, q1: number, h0: number, h1: number, color: number) => { const [x, h, z] = g((p0 + p1) / 2, (q0 + q1) / 2, (h0 + h1) / 2); add(box(p1 - p0, h1 - h0, q1 - q0), color, x, h, z, 0, turn); };
  const lift = (q: number) => 2.55 + q / deep * 0.75; for (const [h, c] of [[0.14, 0xd5d6d4], [0, 0xb9bab8]] as const) sheet([g(0, 0, lift(0) + h), g(long, 0, lift(0) + h), g(long, deep, lift(deep) + h), g(0, deep, lift(deep) + h)], c);
  for (const [a, b] of [[[0, 0], [long, 0]], [[long, 0], [long, deep]], [[long, deep], [0, deep]], [[0, deep], [0, 0]]]) sheet([g(a[0], a[1], lift(a[1])), g(b[0], b[1], lift(b[1])), g(b[0], b[1], lift(b[1]) + 0.14), g(a[0], a[1], lift(a[1]) + 0.14)], 0xe4e4e1);
  for (let p = 0.4; p < long; p += 0.55) bar(g(p, 0.05, lift(0) + 0.15), g(p, deep - 0.05, lift(deep) + 0.15), 0.025, 0xe8e8e5, 4);
  slab(1, 11.2, 0.45, 0.6, -0.1, 2.5, 0xa3202a); slab(1, 1.15, 0.45, 2.2, -0.1, 2.55, 0xa3202a); slab(11.05, 11.2, 0.45, 2.2, -0.1, 2.55, 0xa3202a); slab(6, 6.15, 0.45, 2.2, -0.1, 2.55, 0xa3202a); slab(1.3, 10.9, 0.62, 1.1, 0.4, 0.48, 0x8d7455);
  for (let p = 0.4; p < long; p += 5.4) slab(p, p + 0.14, 0.45, 0.6, -0.2, 2.6, 0x7e1b22);
}

// --- what lies flat ------------------------------------------------------------------------------

const f = (v: number) => v.toFixed(3);
/** Paving with joints and lids, and the red court: surfaces in triangles, their patterns worked out in the shader, so that they need no picture. */
function flats(west: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], what: number[] = [], lay = (ring: P2[], y: number, kind: number) => {
    const turn = THREE.ShapeUtils.area(ring.map(p => new THREE.Vector2(...p))) > 0 ? ring : [...ring].reverse(); for (const t of THREE.ShapeUtils.triangulateShape(turn.map(p => new THREE.Vector2(...p)), [])) for (const i of [t[0], t[2], t[1]]) { pos.push(turn[i][0], y, turn[i][1]); nor.push(0, 1, 0); what.push(kind); }
    turn.forEach(([a, b], i) => { const [c, d] = turn[(i + 1) % turn.length], l = hypot(c - a, d - b) || 1; for (const [x, h, z] of [[a, y - 0.2, b], [a, y, b], [c, y, d], [a, y - 0.2, b], [c, y, d], [c, y - 0.2, d]]) { pos.push(x, h, z); nor.push((d - b) / l, 0, -(c - a) / l); what.push(kind); } });
  };
  /** The same on ground that is not level: cut along the cells of the ground, so that it lies as that does. */
  const drape = (ring: P2[], lift: number, kind: number) => {
    const cut = (q: P2[], e: 0 | 1, edge: number, sign: number) => q.flatMap((a, i): P2[] => { const b = q[(i + 1) % q.length], u = (a[e] - edge) * sign, v = (b[e] - edge) * sign, t = u / (u - v || 1), m: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return u >= 0 ? v >= 0 ? [a] : [a, m] : v >= 0 ? [m] : []; });
    for (const t of THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(...p)), [])) {
      const q = t.map(i => ring[i]), low = (e: 0 | 1) => floorOf((min(...q.map(p => p[e])) - 1) / 2) * 2 + 1, high = (e: 0 | 1) => max(...q.map(p => p[e]));
      for (let x = low(0); x < high(0); x += 2) for (let z = low(1); z < high(1); z += 2) {
        const c = cut(cut(cut(cut(q, 0, x, 1), 0, x + 2, -1), 1, z, 1), 1, z + 2, -1); if (c.length < 3) continue; const turn = THREE.ShapeUtils.area(c.map(p => new THREE.Vector2(...p))); if (abs(turn) < 1e-4) continue; if (turn > 0) c.reverse();
        for (let i = 2; i < c.length; i++) for (const [a, b] of [c[0], c[i - 1], c[i]]) { const e = 0.5, sx = groundAt(a - e, b) - groundAt(a + e, b), sz = groundAt(a, b - e) - groundAt(a, b + e); pos.push(a, groundAt(a, b) + lift, b); nor.push(sx, 1, sz); what.push(kind); }
      }
    }
  };
  if (west) lay(COURT, COURT_TOP, 1); else { for (const p of PATHS) drape(p, 0.03, 2); for (const p of GRAVEL) drape(p, 0.025, 3); lay(SLAB, LEVEL + 0.03, 0); for (const p of PADS) lay(p, LEVEL + 0.03, 0); }
  const g = new THREE.BufferGeometry(); for (const [name, v, n] of [['position', pos, 3], ['normal', nor, 3], ['what', what, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(v, n)); return g;
}
const flatPaint = (() => {
  const m = less(new THREE.MeshStandardMaterial({ roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }));
  m.defines = { ...m.defines, SNOW: '(vWhat > 2.5 ? .9 : vWhat > 1.5 ? .42 : vWhat > .5 ? .8 : .6)' }; // wheels and feet tread it down on the ways
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float what; varying float vWhat; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWhat = what; vAt = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vWhat; varying vec2 vAt; float cHash(vec2 p) { uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; return float(n >> 8) / 16777216.; }
      float cNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(cHash(i), cHash(i + vec2(1, 0)), f.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), f.x), f.y); }
      float cLine(float d, float w, float px) { return (1. - smoothstep(w * .5 - px * .5, w * .5 + px * .5, abs(d))) * min(1., w / px * 1.2); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float px = max(length(fwidth(vAt)) * .7, .0015), near_ = 1. - smoothstep(.02, .2, px); vec2 q_ = vAt - vec2(${f(at(0, 0)[0])}, ${f(at(0, 0)[1])}); vec2 l_ = vec2(dot(q_, vec2(-.844, -.537)), dot(q_, vec2(.537, -.844)));
        float cloud = cNoise(vAt * .35) * .5 + cNoise(vAt * 1.9) * .3 + cNoise(vAt * 7.) * .2 - .5, grain = (cNoise(vAt * 55.) - .5) * near_; vec3 c_;
        if (vWhat > 2.5) { // gravel
          float stone_ = cNoise(vAt * 38.) * .6 + cNoise(vAt * 90. + 7.) * .4 - .5; c_ = vec3(.40, .39, .37) * (1. + cloud * .25) * (1. + stone_ * 1.1 * near_);
        } else if (vWhat > 1.5) c_ = vec3(.36, .36, .355) * (1. + cloud * .16) * (1. + grain * .5 + (cNoise(vAt * 120.) - .5) * .3 * near_); // fine asphalt
        else if (vWhat < .5) {
          // Slabs of cast concrete, no two of quite the same grey.
          vec2 cell = l_ / vec2(3.9, 3.3), slab_ = floor(cell), e_ = (fract(cell) - .5) * vec2(3.9, 3.3); e_ = vec2(1.95, 1.65) - abs(e_);
          c_ = vec3(.56, .55, .52) * (.95 + .09 * cHash(slab_ + 70.)) * (1. + cloud * .2 + grain * .12);
          c_ *= 1. - .55 * max(cLine(e_.x, .022, px), cLine(e_.y, .022, px));
          ${LIDS.map(([x, z, r]) => `{ float d = length(vAt - vec2(${f(x)}, ${f(z)})); c_ = mix(c_, vec3(.30, .30, .29) * (1. + grain * .3), (1. - smoothstep(-px, px, d - ${f(r)})) * .75); c_ *= 1. - .5 * cLine(d - ${f(r)}, .03, px); c_ *= 1. - .6 * (1. - smoothstep(.03, .05 + px, d)); }`).join('\n')}
        } else {
          // The court: s across, t along it, from its middle.
          vec2 m_ = vAt - vec2(-276.2, 912.6); float s_ = dot(m_, vec2(.535, -.845)), t_ = dot(m_, vec2(.845, .535)); vec2 a_ = abs(vec2(s_, t_));
          c_ = vec3(.43, .072, .062) * (1. + cloud * .22 + grain * .2);
          float w_ = 0.; vec2 rim_ = vec2(9.6, 12.7); bool in_ = a_.x < rim_.x && a_.y < rim_.y;
          if (a_.x < rim_.x + .1) w_ = max(w_, cLine(a_.y - rim_.y, .1, px)); if (a_.y < rim_.y + .1) w_ = max(w_, cLine(a_.x - rim_.x, .1, px));
          if (in_) { w_ = max(w_, cLine(t_, .1, px)); w_ = max(w_, cLine(length(m_) - 2.2, .1, px)); vec2 g_ = vec2(max(0., a_.x - 1.5), rim_.y - a_.y); w_ = max(w_, cLine(length(g_) - 5., .1, px)); }
          c_ = mix(c_, vec3(.78, .77, .74), w_ * .85); float k_ = 0.;
          if (in_) { vec2 b_ = vec2(a_.y, rim_.x - a_.x); if (b_.y < 5.8) k_ = max(k_, cLine(b_.x - 1.8, .06, px)); if (b_.x < 1.8) k_ = max(k_, cLine(b_.y - 5.8, .06, px)); k_ = max(k_, cLine(length(b_ - vec2(0., 1.2)) - 6., .06, px)); }
          c_ = mix(c_, vec3(.72, .60, .33), k_ * .6);
        }
        diffuseColor.rgb = c_;`);
  };
  return m;
})();

// --- water ---------------------------------------------------------------------------------------

/** The basin and the pond. The basin mirrors what stands in it and the front of the house: rays against the stones as eggs and one wall, no second picture of the world. */
function waters(): THREE.BufferGeometry {
  const pos: number[] = [], lay = (ring: P2[], y: number) => { const turn = THREE.ShapeUtils.area(ring.map(p => new THREE.Vector2(...p))) > 0 ? ring : [...ring].reverse(); for (const t of THREE.ShapeUtils.triangulateShape(turn.map(p => new THREE.Vector2(...p)), [])) for (const i of [t[0], t[2], t[1]]) pos.push(turn[i][0], y, turn[i][1]); };
  const { long, wide } = BASIN, d = 0.2; lay([at(d, d), at(long - d, d), at(long - d, wide - d), at(d, wide - d)], BASIN.water); const c = POND.reduce(([a, b], [x, z]): P2 => [a + x / POND.length, b + z / POND.length], [0, 0] as P2); lay(POND, groundAt(c[0], c[1]) + 0.2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); return g;
}
const time = { value: 0 };
const waterPaint = (() => {
  const m = less(new THREE.MeshStandardMaterial({ color: 0x50534e, roughness: 0.07 }), 0);
  // In the frame of the basin: u, height above the water, v.
  const eggs = [...STONES.map(({ at: [x, y, z], r }) => [STACK[0] - x, y - 0.03, STACK[1] + z, ...r]), ...BIRD.slice(0, 2).concat(BIRD.slice(4, 7)).map(({ at: [x, y, z], r }) => [DUCK[0] - z, y + 0.37, DUCK[1] + x, r[2], r[1], r[0]]), [DUCK[0], 0.1, DUCK[1], 0.27, 0.36, 0.3]];
  m.onBeforeCompile = s => {
    s.uniforms.flow = time; const [ox, oz] = at(0, 0);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPool;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vPool; uniform float flow; float pHash(vec2 p) { uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; return float(n >> 8) / 16777216.; }
      float pNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(pHash(i), pHash(i + vec2(1, 0)), f.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), f.x), f.y); } vec3 pRipple;
      float egg(vec3 o, vec3 d, vec3 c, vec3 r) { vec3 p = (o - c) / r, q = d / r; float a = dot(q, q), b = dot(p, q), e = b * b - a * (dot(p, p) - 1.); return e < 0. ? 1e9 : (-b - sqrt(e)) / a; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 w = vPool.xz * 1.7 + flow * vec2(.35, .5), v = vPool.xz * 5.1 - flow * vec2(.6, .3); float a = pNoise(w), b = pNoise(v), far_ = 1. - smoothstep(.05, .6, length(fwidth(vPool.xz)));
        pRipple = vec3(a - pNoise(w + vec2(.3, 0.)) + (b - pNoise(v + vec2(.3, 0.))) * .5, 0., a - pNoise(w + vec2(0., .3)) + (b - pNoise(v + vec2(0., .3))) * .5) * .09 * far_; normal = normalize(normal + (viewMatrix * vec4(pRipple, 0.)).xyz); }`)
      .replace('#include <opaque_fragment>', /* glsl */`
      { vec3 eye = normalize(vPool - cameraPosition), n_ = normalize(vec3(0., 1., 0.) + pRipple), r_ = reflect(eye, n_); vec2 q_ = vPool.xz - vec2(${f(ox)}, ${f(oz)}); r_.y = abs(r_.y);
        if (vPool.z < 940.) {
          vec3 o_ = vec3(dot(q_, vec2(-.844, -.537)), 0., dot(q_, vec2(.537, -.844))), d_ = vec3(dot(r_.xz, vec2(-.844, -.537)), r_.y, dot(r_.xz, vec2(.537, -.844))); float t_ = 1e9; vec3 hit = vec3(-1.), m_;
          if (d_.z < -.001) { float t = (-3.04 - o_.z) / d_.z; vec3 p = o_ + d_ * t; if (p.y < 7.4 && p.x > 3. && p.x < 42.) { t_ = t; float w = abs(p.y - 1.75) < 1.05 || abs(p.y - 5.35) < 1.05 ? 1. : 0.; hit = mix(vec3(.33, .33, .34), mix(vec3(.2, .205, .2), vec3(.4), step(.45, fract(p.x / 2.9))), w); } }
          ${eggs.map(e => `{ vec3 c = vec3(${e.slice(0, 3).map(f)}), r = vec3(${e.slice(3).map(f)}); float t = egg(o_, d_, c, r); if (t > 0. && t < t_) { t_ = t; m_ = (o_ + d_ * t - c) / r / r; hit = vec3(.72) * (.72 + .28 * normalize(m_).y); } }`).join('\n')}
          float flat_ = .1 + .9 * pow(1. - clamp(-eye.y, 0., 1.), 2.6); vec3 lit = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(.02));
          if (hit.x >= 0.) outgoingLight = mix(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, hit * lit * .85, flat_);
        } }
      #include <opaque_fragment>`);
  };
  return m;
})();

const solidPaint = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), 0.7);

/** The layer: the court comes with the western of the two tiles, everything else with the eastern one. */
export class SchoolGrounds implements Layer {
  readonly group = new THREE.Group(); private own = new Map<Tile, THREE.Mesh[]>();
  *attach(tile: Tile): Generator<void> {
    const [x, z] = [tile.x0, tile.z0], west = x <= -276 && x + TILE > -276, east = x <= -170 && x + TILE > -170; if (z > 915 || z + TILE <= 915 || !west && !east) return;
    const list: THREE.Mesh[] = []; this.own.set(tile, list);
    const put = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean) => { g.translate(-tile.cx, 0, -tile.cz); const o = new THREE.Mesh(g, m); o.position.set(tile.cx, 0, tile.cz); o.updateMatrix(); o.matrixAutoUpdate = false; o.castShadow = cast; o.receiveShadow = true; show(o); this.group.add(o); list.push(o); };
    put(flats(west), flatPaint, false); yield; if (!west) { put(waters(), waterPaint, false); yield; } put(things(west), solidPaint, true); yield;
  }
  detach(tile: Tile) { for (const o of this.own.get(tile) ?? []) { this.group.remove(o); o.geometry.dispose(); } this.own.delete(tile); }
  update(dt: number) { time.value = (time.value + dt) % 1000; }
}
