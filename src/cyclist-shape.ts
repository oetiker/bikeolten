import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WRIST } from './hands';
import { matterMaterial } from './matter';
import { ANKLE, FORE, HIP, NECK, SHIN, SHOULDER, STANCE, THIGH, UPPER, torso } from './rider';
import { type Field, KIND, type Look, type Paint, type Vec, ball, blend, bone, both, carve, cast, dress, egg, join, melt, mirror, noise, pad, place, sweep, turned } from './sculpt';
import { atOnce } from './slices';
import { BOTTOM, CRANK, FRONT, HEAD, RAKE, REAR, WHEEL, basket, buildCranks, buildWheel } from './velo';

/**
 * Shape of the other cyclists: every bike and everything a rider can wear or carry is one mesh. Each instance shows only its
 * own parts, brings its own colours, and is posed in the vertex shader; so all of them together need one draw call per level
 * of detail.
 */

/** Kinds of bikes. */
export const BIKE = { city: 0, trekking: 1, electric: 2, racing: 3, cargo: 4, child: 5 };
/** Parts that only some have: numbers of bits in the mask of an instance. */
export const PART = { basket: 1, panniers: 2, backpack: 3, satchel: 4, helmet: 5, beanie: 6, cap: 7, short: 8, long: 9, tail: 10, bun: 11, shades: 12, glasses: 13, vest: 14 };
/** What an instance colours itself, in the order of its colour attributes; 0 are fixed colours. */
export const INK = { fixed: 0, skin: 1, hair: 2, top: 3, legs: 4, shoes: 5, hat: 6, bag: 7, frame: 8, second: 9, load: 10, shin: 11, sleeve: 12 };
export const CODE = { tight: 1, bare: 2, shorts: 4, beard: 8, old: 16, child: 32, pattern: 64, seed: 1024 };
/** Attributes of an instance, four numbers each: x y z heading | pitch lean crank roll | steer lean-ahead head-turn head-nod | size fat foot-down hands | kind mask code shape | colours. */
export const INSTANCE = ['iPlace', 'iMove', 'iPose', 'iBody', 'iWhat', 'inkA', 'inkB', 'inkC'];
/** What the hands do; the fraction added to it says how far the arm has got. */
export const HANDS = { bar: 0, wave: 1, phone: 2, left: 3, right: 4, talk: 5 };

/** For each kind: rear axle, front axle, radius of the front wheel, lean of the back. */
export const WHEELS: number[][] = [[REAR, FRONT, WHEEL, -0.1], [REAR, FRONT, WHEEL, 0.13], [REAR, FRONT, WHEEL, 0], [REAR, FRONT, WHEEL, 0.43], [REAR, 1.62, 0.25, -0.05], [REAR, FRONT, WHEEL, 0.03]];
const GRIPS: number[][] = [[0.262, 1.085, 0.272, 0.52], [0.288, 1.05, 0.352, 0.22], [0.275, 1.075, 0.31, 0.38], [0.165, 0.95, 0.525, 0.08], [0.262, 1.085, 0.272, 0.52], [0.275, 1.075, 0.31, 0.38]];
/** Lamps in the frame of the bike with the bar straight: height and place of the front one, then of the rear one. */
const LAMPS: number[][] = [[0.93, 0.43, 0.69, -0.8], [0.93, 0.43, 0.69, -0.8], [0.93, 0.43, 0.69, -0.8], [0.93, 0.6, 0.86, -0.275], [0.62, 1.42, 0.69, -0.8], [0.93, 0.43, 0.86, -0.275]];
/** Front fork of the cargo bike: a point on its axis and how far it leans back. */
const FORK: Vec = [0, 0.6, 1.47], FORK_RAKE = 0.28;

const B = { frame: 0, rear: 1, front: 2, cranks: 3, bar: 4, fork: 5, trunk: 6, head: 7, shoeL: 8, shoeR: 9, armL: 10, armR: 11, legL: 12, legR: 13, fistL: 14, fistR: 15, openL: 16, openR: 17, phone: 18 };
/** Shown only for some kinds of bikes. */
const only = (...kinds: number[]) => 100 + kinds.reduce((m, k) => m | 1 << k, 0);
const { city, trekking, electric, racing, cargo, child } = BIKE;

const white = 0xffffff, STEEL: Look = { color: 0x9a9fa3, rough: 0.33, metal: 0.9 }, BLACK: Look = { color: 0x151617, rough: 0.45 }, RUBBER: Look = { color: 0x1c1b1a, rough: 0.88 }, PAINT: Look = { color: white, rough: 0.26 };
const LAMP: Look = { color: 0xf4efdf, rough: 0.12, kind: KIND.lamp }, TAIL: Look = { color: 0xc01810, rough: 0.18, kind: KIND.lamp }, WOOL: Look = { color: white, rough: 0.9, kind: KIND.cloth };
const on = (y: number): Vec => [0, y, HEAD[2] - (y - HEAD[1]) * Math.tan(RAKE)];

/** Turns the parts of a model into one geometry with what the shader needs to know about each vertex. */
class Kit {
  private all: THREE.BufferGeometry[] = [];
  /** `ink` is the colour the part takes from the instance; the shade of hollows stays. */
  add(g: THREE.BufferGeometry, bone: number, ink = 0, show = 0) {
    const n = g.getAttribute('position').count, c = g.getAttribute('color'), rig = new Float32Array(n * 3), tint = new Uint8Array(n * 4), f = (v: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255);
    for (let i = 0; i < n; i++) { rig.set([bone, ink, show], i * 3); tint.set(ink ? [255, 255, 255, f(c.getY(i))] : [f(c.getX(i)), f(c.getY(i)), f(c.getZ(i)), 255], i * 4); }
    const out = new THREE.BufferGeometry(); out.setIndex(g.index);
    for (const name of ['position', 'normal', 'finish', 'grainAt']) out.setAttribute(name, g.getAttribute(name));
    out.setAttribute('rig', new THREE.BufferAttribute(rig, 3)); out.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
    this.all.push(out);
  }
  /** The same on the other side, for a bone of its own. */
  pair(g: THREE.BufferGeometry, bone: number, ink = 0, show = 0) { this.add(g, bone, ink, show); this.add(mirror(g), bone + 1, ink, show); }
  build() {
    const merged = mergeGeometries(this.all)!, g = new THREE.InstancedBufferGeometry();
    g.setIndex(merged.index); for (const [name, a] of Object.entries(merged.attributes)) g.setAttribute(name, a);
    return g;
  }
}

/** One cyclist with all bikes and clothes; `q` is the level of detail, 0 for close up. */
export function shape(q: 0 | 1 | 2): THREE.InstancedBufferGeometry { const g = formed[q] ?? atOnce(form(q)); formed[q] = undefined; return g; }
/** What `forming` has made and nobody has taken yet. */
const formed: (THREE.InstancedBufferGeometry | undefined)[] = [];
/** Makes all three levels in slices, for `shape`. */
export function* forming(): Generator<void> { for (const q of [0, 1, 2] as const) { formed[q] = yield* form(q); yield; } }
function* form(q: 0 | 1 | 2): Generator<void, THREE.InstancedBufferGeometry> { const kit = new Kit(); bikes(kit, q); yield; yield* rider(kit, q); yield; return kit.build(); }

function wheel(q: number): THREE.BufferGeometry {
  if (!q) return buildWheel(true);
  const lay = (g: THREE.BufferGeometry) => place(g, [0, 0, 0], [0, 0, Math.PI / 2]), n = q > 1 ? 16 : 32, mid = WHEEL - 0.0185;
  const around = Array.from({ length: q > 1 ? 5 : 8 }, (_, i, a = -2.6 + 5.2 * i / (q > 1 ? 4 : 7)): [number, number] => [mid + Math.cos(a) * 0.0185, Math.sin(a) * 0.0185]);
  const parts = [lay(turned(around, RUBBER, n))];
  if (q < 2) parts.push(lay(turned([[0.31, 0.013], [0.292, 0.006], [0.292, -0.006], [0.31, -0.013]].reverse() as [number, number][], STEEL, n)), lay(turned([[0.008, -0.05], [0.03, -0.03], [0.02, 0], [0.03, 0.03], [0.008, 0.05]], STEEL, 8)),
    ...Array.from({ length: 18 }, (_, i) => { const a = i / 18 * Math.PI * 2, b = a + (i % 4 < 2 ? 1 : -1), s = i % 2 ? 0.028 : -0.028; return sweep([[s, Math.cos(b) * 0.03, Math.sin(b) * 0.03], [0, Math.cos(a) * 0.292, Math.sin(a) * 0.292]], 0.0014, STEEL, { sides: 3, caps: false }); }));
  return join(...parts);
}

/** Curved sheet over a wheel. */
function guard(z: number, radius: number, from: number, to: number, q: number): THREE.BufferGeometry {
  const n = [18, 9, 5][q], m = q ? 2 : 4, pos: number[] = [], index: number[] = [], r = radius + 0.016;
  for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
    const a = from + (to - from) * i / n, w = k / m * 2 - 1, d = r - 0.014 * w * w;
    pos.push(w * 0.026, radius + Math.cos(a) * d, z + Math.sin(a) * d);
    if (i && k) { const e = i * (m + 1) + k, f = e - m - 1; index.push(f - 1, e - 1, f, f, e - 1, e); }
  }
  const side = (flip: boolean) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(flip ? index.slice().reverse() : index); g.computeVertexNormals(); return dress(g, BLACK); };
  return q ? side(false) : join(side(false), side(true));
}

const slab = (w: number, h: number, d: number, at: Vec, look: Look, turn: Vec = [0, 0, 0]) => dress(place(new THREE.BoxGeometry(w, h, d), at, turn), look);

function bikes(kit: Kit, q: 0 | 1 | 2) {
  const sides = [12, 6, 4][q], steps = [18, 9, 5][q], fine = q < 1, mid = q < 2;
  const tube = (p: Vec[], r: number | ((t: number) => number), look: Look, o: Parameters<typeof sweep>[3] = {}) => sweep(p, r, look, { sides, steps: p.length > 2 ? steps : 0, caps: mid, ...o });
  const pair = (g: THREE.BufferGeometry) => join(g, mirror(g));
  const seat: Vec = [0, 0.8, -0.222], axle: Vec = [0.062, WHEEL, REAR], [, by, bz] = BOTTOM;

  // What all frames share: seat tube, stays, head tube, post, saddle.
  kit.add(join(tube([BOTTOM, seat], 0.0155, PAINT), tube([on(0.69), on(0.875)], 0.0205, PAINT),
    pair(tube([[0.018, 0.293, -0.075], [0.036, 0.31, -0.26], [0.058, 0.33, -0.44], axle], 0.0095, PAINT)),
    pair(tube([[0.013, 0.785, -0.222], [0.03, 0.7, -0.275], [0.06, 0.42, -0.465], axle], 0.0078, PAINT))), B.frame, INK.frame);
  kit.add(tube([[0, 0.79, -0.219], [0, 0.94, -0.266]], 0.0135, STEEL), B.frame);
  const saddle = blend(0.05, egg([0.052, 0.965, -0.325], [0.052, 0.034, 0.062]), egg([-0.052, 0.965, -0.325], [0.052, 0.034, 0.062]), bone([0, 0.968, -0.27], 0.034, [0, 0.964, -0.12], 0.019));
  kit.add(cast((x, y, z) => Math.max(saddle(x, y, z), 0.944 + 1.2 * x * x - y), [-0.12, 0.92, -0.41], [0.12, 1.02, -0.08], [0.0125, 0.02, 0.035][q], { color: 0x2a2320, rough: 0.55 }), B.frame);

  const top = on(0.84), low = on(0.735);
  // Step-through frame: two bowed tubes.
  kit.add(join(tube([on(0.735), [0, 0.6, 0.27], [0, 0.4, 0.1], BOTTOM], 0.0185, PAINT), tube([on(0.83), [0, 0.7, 0.25], [0, 0.52, 0.06], [0, 0.485, -0.112]], 0.0135, PAINT)), B.frame, INK.frame, only(city));
  kit.add(join(tube([BOTTOM, low], 0.0178, PAINT), tube([[0, 0.775, -0.215], top], 0.0148, PAINT)), B.frame, INK.frame, only(trekking));
  kit.add(join(tube([BOTTOM, low], 0.0165, PAINT), tube([[0, 0.64, -0.165], top], 0.013, PAINT)), B.frame, INK.frame, only(child));
  kit.add(join(tube([BOTTOM, low], 0.0205, PAINT, { flat: 1.25, up: [0, 0, 1] }), tube([[0, 0.785, -0.218], on(0.85)], 0.0155, PAINT)), B.frame, INK.frame, only(racing));
  // Electric: the battery fills the thick lower tube, the motor sits around the cranks.
  kit.add(join(tube([[0, by + 0.03, bz + 0.03], [0, 0.5, 0.13], low], 0.036, PAINT, { flat: 1.15, up: [0, 0.6, -0.6] }), tube([[0, 0.62, -0.16], [0, 0.7, 0.1], on(0.835)], 0.018, PAINT)), B.frame, INK.frame, only(electric));
  kit.add(join(tube([[0, 0.43, 0.105], [0, 0.63, 0.29]], 0.0385, { color: 0x1c1e20, rough: 0.35 }, { sides, flat: 0.95, up: [0, 0.6, -0.6] }), place(turned([[0, -0.05], [0.06, -0.05], [0.074, -0.034], [0.074, 0.034], [0.06, 0.05], [0, 0.05]], { color: 0x202224, rough: 0.5 }, [20, 10, 6][q]), [0, by + 0.012, bz + 0.012], [0, 0, Math.PI / 2])), B.frame, 0, only(electric));

  // Cargo: a long low beam carries a wooden box between the steering column and the small front wheel.
  kit.add(join(tube([[0, 0.44, -0.09], [0, 0.4, 0.2], on(0.7)], 0.017, PAINT), tube([BOTTOM, [0, 0.255, 0.2], [0, 0.235, 0.7], [0, 0.27, 1.16], [0, 0.46, 1.38], [0, 0.6, 1.47]], 0.026, PAINT, { steps: steps + 4 }), tube([on(0.72), [0, 0.25, on(0.25)[2] - 0.12]], 0.018, PAINT),
    tube([[0, 0.53, 1.49], [0, 0.69, 1.444]], 0.024, PAINT)), B.frame, INK.frame, only(cargo));
  const wood: Look = { color: 0xb98a55, rough: 0.7 }, wall = (p: Vec[], ink: number) => { // a panel with thickness, four corners from below left
    const a = p.map(v => new THREE.Vector3(...v)), out = new THREE.Vector3().crossVectors(a[1].clone().sub(a[0]), a[3].clone().sub(a[0])).normalize().multiplyScalar(0.012), b = a.map(v => v.clone().sub(out));
    const pos: number[] = [], quad = (...v: THREE.Vector3[]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...v[i].toArray()); };
    quad(a[0], a[1], a[2], a[3]); quad(b[1], b[0], b[3], b[2]); quad(a[3], a[2], b[2], b[3]); quad(a[0], a[3], b[3], b[0]); quad(a[2], a[1], b[1], b[2]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); kit.add(dress(g, ink ? { color: white, rough: 0.5 } : wood), B.frame, ink, only(cargo));
  };
  const X = (y: number) => 0.215 + (y - 0.32) * 0.2, Zf = (y: number) => 1.17 + (y - 0.32) * 0.34, z0 = 0.5, y0 = 0.32, y1 = 0.7;
  for (const s of [1, -1]) wall(s > 0 ? [[X(y0), y0, Zf(y0)], [X(y0), y0, z0], [X(y1), y1, z0], [X(y1), y1, Zf(y1)]] : [[-X(y0), y0, z0], [-X(y0), y0, Zf(y0)], [-X(y1), y1, Zf(y1)], [-X(y1), y1, z0]], INK.load);
  wall([[-X(y0), y0, Zf(y0)], [X(y0), y0, Zf(y0)], [X(y1), y1, Zf(y1)], [-X(y1), y1, Zf(y1)]], INK.load); wall([[X(y0), y0, z0], [-X(y0), y0, z0], [-X(y1), y1, z0], [X(y1), y1, z0]], INK.load);
  kit.add(join(slab(0.42, 0.016, 0.68, [0, y0, 0.84], wood), slab(0.2, 0.3, 0.26, [-0.09, 0.62, 0.72], { color: 0xb08a5e, rough: 0.9 }, [0, 0.2, 0]), slab(0.24, 0.22, 0.3, [0.07, 0.6, 1.04], { color: 0x3e6b52, rough: 0.7 }, [0, -0.1, 0]),
    ...(mid ? [cast((x, y, z) => egg([0.1, 0.68, 0.72], [0.085, 0.16, 0.085])(x, y, z) + 0.05 * noise(x * 28, y * 28, z * 28), [-0.01, 0.5, 0.6], [0.22, 0.88, 0.84], [0.02, 0.035][q], { color: 0x4f7d35, rough: 0.8 }), tube([[-0.03, 0.72, 0.95], [-0.02, 0.86, 0.9]], 0.022, { color: 0xc99355, rough: 0.8 }), tube([[-0.06, 0.72, 0.97], [-0.08, 0.84, 0.93]], 0.02, { color: 0xbd8446, rough: 0.8 })] : [])), B.frame, 0, only(cargo));
  kit.add(join(pair(tube([[0.05, 0.54, 1.49], [0.055, 0.42, 1.53], [0.052, 0.25, 1.62]], 0.0125, PAINT)), tube([[-0.05, 0.545, 1.488], [0.05, 0.545, 1.488]], 0.014, PAINT)), B.fork, INK.frame, only(cargo));
  kit.add(guard(1.62, 0.25, -1.6, 0.6, q), B.fork, 0, only(cargo));
  kit.add(mid ? place(join(turned([[0, -0.03], [0.02, -0.024], [0.028, 0.02], [0, 0.021]], BLACK, 14), turned([[0.026, 0.0215], [0.015, 0.028], [0, 0.03]], LAMP, 14)), [0, 0.62, 1.505], [Math.PI / 2 + 0.05, 0, 0]) : slab(0.05, 0.05, 0.05, [0, 0.62, 1.51], LAMP), B.frame, 0, only(cargo));

  // Fork, stem and bar of the others.
  const crown = on(0.688), forked = only(city, trekking, electric, racing, child);
  kit.add(join(pair(tube([[0.012, crown[1], crown[2]], [0.042, 0.672, crown[2] + 0.006], [0.052, 0.55, 0.45], [0.056, WHEEL, FRONT]], t => 0.0128 - t * 0.0042, PAINT))), B.bar, INK.frame, forked);
  const bars: [number, THREE.BufferGeometry][] = [];
  const grip = (r = 0.0172) => { const g = turned([[0.012, -0.062], [r + 0.002, -0.06], [r, -0.056], [r, 0.06], [r + 0.003, 0.062], [0, 0.068]], RUBBER, [14, 7, 4][q]); return place(g, [0, 0, 0], [0, 0, -Math.PI / 2]); };
  const straight = (kind: number, knee: number, ...show: number[]) => {
    const [x, y, z, yaw] = GRIPS[kind], c = Math.cos(yaw), s = Math.sin(yaw), end = (k: number): Vec => [x + c * k, y, z - s * k], hold = on(knee), inner = end(-0.13);
    const parts = [tube([on(0.86), on(knee - 0.05), [0, knee - 0.005, hold[2] + 0.03], [0, knee, hold[2] + 0.06]], 0.0135, STEEL), pair(tube([[0, knee, hold[2] + 0.06], [0.05, knee + 0.002, hold[2] + 0.062], [inner[0] * 0.62, (knee + y) / 2, inner[2] * 0.55 + (hold[2] + 0.06) * 0.45], inner, end(-0.05), end(0.06)], 0.0113, STEEL, { steps: steps + 4 }))];
    parts.push(pair(place(grip(), [x, y, z], [0, yaw, 0])));
    if (fine) parts.push(pair(tube([end(-0.085), [end(-0.07)[0] + s * 0.05, y - 0.008, end(-0.07)[2] + c * 0.05], [end(0.03)[0] + s * 0.062, y - 0.01, end(0.03)[2] + c * 0.062]], 0.005, STEEL, { sides: 6 })),
      place(turned([[0.024, 0.012], [0.0265, 0.02], [0.022, 0.032], [0.008, 0.039], [0, 0.04]], { color: 0xc9ccce, rough: 0.2, metal: 0.95 }, 16), [end(-0.12)[0], y + 0.006, end(-0.12)[2]]),
      ...[1, -1].map(e => tube([[e * (end(-0.08)[0]), y, end(-0.08)[2] + 0.03], [e * 0.1, y - 0.02, hold[2] + 0.13], [e * 0.03, 0.9, hold[2] + 0.11], [0.03, 0.72, 0.42]], 0.0025, BLACK, { sides: 5 })));
    bars.push([only(...show), join(...parts)]);
  };
  straight(city, 1.02, city, cargo); straight(trekking, 1.0, trekking); straight(electric, 1.02, electric, child);
  // Racing bar: straight on top, then ahead, down and back.
  const [, ry, rz] = GRIPS[racing], tape: Look = { color: 0x1b1c1e, rough: 0.8 };
  bars.push([only(racing), join(tube([on(0.86), [0, 0.92, 0.36], [0, ry, rz - 0.01]], 0.0145, STEEL), pair(tube([[0, ry, rz], [0.09, ry, rz], [0.19, ry, rz - 0.004], [0.212, ry - 0.004, rz + 0.04], [0.215, ry - 0.022, rz + 0.09], [0.217, ry - 0.08, rz + 0.1], [0.219, ry - 0.125, rz + 0.055], [0.22, ry - 0.13, rz - 0.03]], t => t < 0.2 ? 0.0125 : 0.0158, tape, { steps: steps + 8 })),
    ...(mid ? [pair(tube([[0.213, ry - 0.006, rz + 0.06], [0.215, ry + 0.022, rz + 0.115], [0.215, ry + 0.012, rz + 0.13], [0.216, ry - 0.09, rz + 0.13]], t => 0.0165 - 0.011 * t, BLACK, { steps: 10 }))] : []))]);
  for (const [show, g] of bars) kit.add(g, B.bar, 0, show);
  const headlamp = (z: number) => mid ? place(join(turned([[0, -0.03], [0.02, -0.024], [0.028, 0.02], [0, 0.021]], BLACK, 14), turned([[0.026, 0.0215], [0.015, 0.028], [0, 0.03]], LAMP, 14)), [0, 0.93, z - 0.03], [Math.PI / 2 + 0.05, 0, 0]) : slab(0.05, 0.05, 0.05, [0, 0.93, z - 0.02], LAMP);
  kit.add(headlamp(0.43), B.bar, 0, only(city, trekking, electric, child)); kit.add(headlamp(0.6), B.bar, 0, only(racing));

  // Mudguards, rack and lamps of the everyday bikes; the racing bike and the small one have a lamp at the seat post.
  const full = only(city, trekking, electric, cargo);
  kit.add(guard(REAR, WHEEL, -2.0, 0.9, q), B.frame, 0, full); kit.add(guard(FRONT, WHEEL, -1.7, 0.4, q), B.bar, 0, only(city, trekking, electric));
  const rail: Vec[] = [[0.056, 0.705, -0.3], [0.056, 0.708, -0.5], [0.054, 0.708, -0.74], [0.03, 0.708, -0.775], [0, 0.708, -0.778]];
  kit.add(join(pair(tube(rail, 0.0055, BLACK, { sides: fine ? 7 : 4 })), pair(tube([[0.058, 0.706, -0.6], [0.066, WHEEL + 0.02, REAR - 0.004]], 0.005, BLACK, { sides: fine ? 7 : 4 })),
    ...(mid ? [-0.4, -0.53, -0.66].map(z => tube([[-0.055, 0.708, z], [0.055, 0.708, z]], 0.004, BLACK, { sides: 5 })) : []), slab(0.09, 0.03, 0.012, [0, 0.688, -0.792], TAIL)), B.frame, 0, full);
  kit.add(slab(0.03, 0.04, 0.02, [0, 0.86, -0.268], TAIL), B.frame, 0, only(racing, child));

  // Drive, wheels, cranks.
  if (mid) {
    const x = -0.046, big = 0.0885, small = 0.036, chain: Vec[] = [], m = fine ? 12 : 6;
    for (let i = 0; i <= m; i++) { const a = -0.08 + i / m * (Math.PI + 0.02); chain.push([x, by + Math.cos(a) * big, bz + Math.sin(a) * big]); }
    for (let i = 0; i <= m - 2; i++) { const a = Math.PI + 0.1 + i / (m - 2) * (Math.PI - 0.24); chain.push([x, WHEEL + Math.cos(a) * small, REAR + Math.sin(a) * small]); }
    kit.add(sweep(chain, 0.0052, { color: 0x73706a, rough: 0.42, metal: 0.8, kind: KIND.chain }, { closed: true, sides: fine ? 6 : 3, flat: 0.75, up: [1, 0, 0] }), B.frame);
    kit.add(sweep([[-0.0545, by + 0.062, bz + 0.098], [-0.0545, by + 0.11, bz + 0.03], [-0.0545, by + 0.112, bz - 0.06], [-0.0545, WHEEL + 0.062, REAR + 0.06], [-0.0545, WHEEL + 0.045, REAR - 0.02]], 0.017, BLACK, { steps: steps + 4, sides: fine ? 8 : 4, flat: 0.16, up: [1, 0, 0] }), B.frame, 0, full);
  }
  const round = wheel(q); kit.add(round, B.rear); kit.add(round, B.front);
  kit.add(fine ? buildCranks() : join(...[1, -1].map(s => sweep([[s * 0.056, 0, 0], [s * 0.076, s * CRANK, 0]], 0.012, STEEL, { sides: 4 })), ...(mid ? [place(turned([[0.02, 0.002], [0.088, 0.002], [0.088, -0.002], [0.02, -0.002]].reverse() as [number, number][], STEEL, 16), [-0.046, 0, 0], [0, 0, Math.PI / 2])] : [])), B.cranks);

  // Luggage: the willow basket with shopping in it, and two panniers.
  kit.add(fine ? basket() : join(slab(0.31, 0.16, 0.21, [0, 0.835, 0.625], { color: 0xa88455, rough: 0.9, kind: mid ? KIND.wicker : 0 }), slab(0.12, 0.12, 0.1, [0.05, 0.93, 0.625], { color: 0xb8925f, rough: 0.85 }), slab(0.12, 0.05, 0.14, [-0.07, 0.915, 0.625], { color: 0x7d8f86, rough: 0.95 })), B.bar, 0, PART.basket);
  const bag = pad([0.128, 0.53, -0.56], [0.055, 0.165, 0.135], 0.045);
  const pannier = q > 1 ? slab(0.1, 0.33, 0.27, [0.128, 0.53, -0.56], WOOL) : cast((x, y, z) => melt(bag(x, y, z), pad([0.134, 0.655, -0.56], [0.06, 0.05, 0.14], 0.03)(x, y, z), 0.008) + 0.012 * noise(x * 14, y * 16, z * 14), [0.05, 0.33, -0.73], [0.22, 0.74, -0.39], [0.018, 0.034][q], { ...WOOL, rough: 0.6, amount: 0.6 }, (_x, _y, _z, _c, f) => { f[1] = 1; });
  kit.add(join(pannier, mirror(pannier)), B.frame, INK.load, PART.panniers);
}

/** Ring of a limb: place (0..1 upper, 1..2 lower), half width, reach outside and inside of the bend, colour. */
type Ring = [u: number, side: number, out: number, inn: number, ink: number];
const ARM: Ring[] = [[-0.06, 0.05, 0.05, 0.05, INK.top], [0.02, 0.056, 0.056, 0.056, INK.top], [0.35, 0.053, 0.054, 0.052, INK.top], [0.68, 0.049, 0.051, 0.048, INK.top], [0.681, 0.049, 0.051, 0.048, INK.sleeve], [1, 0.0475, 0.053, 0.044, INK.sleeve], [1.25, 0.049, 0.05, 0.048, INK.sleeve], [1.6, 0.044, 0.043, 0.043, INK.sleeve], [1.84, 0.039, 0.036, 0.037, INK.sleeve], [2, 0.031, 0.028, 0.028, INK.sleeve]];
const LEG: Ring[] = [[0, 0.076, 0.074, 0.08, INK.legs], [0.18, 0.083, 0.081, 0.086, INK.legs], [0.35, 0.083, 0.083, 0.085, INK.legs], [0.72, 0.069, 0.07, 0.069, INK.legs], [0.721, 0.069, 0.07, 0.069, INK.shin], [1, 0.061, 0.066, 0.058, INK.shin], [1.3, 0.059, 0.055, 0.067, INK.shin], [1.6, 0.054, 0.05, 0.059, INK.shin], [1.86, 0.051, 0.05, 0.052, INK.shin], [1.861, 0.036, 0.036, 0.039, INK.second], [2.08, 0.033, 0.033, 0.036, INK.second]];

/** A limb is kept straight as (outwards, sideways, place along it); the shader lays it around the joints. */
function limb(kit: Kit, table: Ring[], first: number, upper: number, q: number) {
  const arm = first === B.armL, sides = arm ? [16, 8, 5][q] : [18, 9, 5][q], gap = [0.045, 0.1, 1][q], rings: Ring[] = [];
  table.forEach((r, i) => {
    const p = table[i - 1]; if (q > 1 && i && i < table.length - 1 && ![0.18, 1, 0.72, 0.721, 0.68, 0.681, 1.6, 1.86, 1.861].includes(r[0])) return;
    if (p && q < 2) for (let k = 1, n = Math.ceil((r[0] - p[0]) * upper / gap); k < n; k++) { const t = k / n, s = t * t * (3 - 2 * t); rings.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * s, p[2] + (r[2] - p[2]) * s, p[3] + (r[3] - p[3]) * s, r[4]]); }
    rings.push(r);
  });
  for (const e of [0, 1]) {
    const pos: number[] = [], ink: number[] = [], at: number[] = [], finish: number[] = [], index: number[] = [], w = sides + 1;
    rings.forEach(([u, side, out, inn, c], i) => {
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * Math.PI * 2, x = Math.cos(a), y = -Math.sin(a), v = u * upper, loose = q > 1 || c === INK.second ? 0 : side * (arm ? 1 : Math.min(1, Math.max(0, u) * 2.5));
        const d = loose * 0.2 * noise(x * 1.6 + e * 5, y * 1.6 + v * 14, v * 21);
        pos.push(x * ((x > 0 ? out : inn) + d), y * (side + d), u); ink.push(c); at.push(k / sides * side * 6.28 + e, v, 0); finish.push(c === INK.second ? 0.9 : 0.78, 1, c === INK.second ? KIND.knit : KIND.cloth, 0.75);
        if (i && k) { const g = i * w + k, f = g - w; index.push(f - 1, f, g - 1, g - 1, f, g); }
      }
    });
    const nor = new Float32Array(pos.length), last = rings.length - 1, get = (i: number, k: number) => { const o = (Math.min(last, Math.max(0, i)) * w + (k + sides) % sides) * 3; return [pos[o], pos[o + 1], pos[o + 2] * upper]; };
    for (let i = 0; i <= last; i++) for (let k = 0; k <= sides; k++) {
      const a = get(i, k - 1), b = get(i, k + 1), c = get(i - 1, k), d = get(i + 1, k), n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - c[0], d[1] - c[1], d[2] - c[2])).normalize(), o = (i * w + k) * 3;
      if (n.x * pos[o] + n.y * pos[o + 1] < 0) n.negate(); n.toArray(nor, o);
    }
    // Colours change between rings, so each colour is a part of its own.
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('finish', new THREE.Float32BufferAttribute(finish, 4)); g.setAttribute('grainAt', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    for (const c of new Set(ink)) { const part = g.clone(); part.setIndex(index.filter((_, i) => { const t = i - i % 3; return ink[index[t]] === c && ink[index[t + 1]] === c && ink[index[t + 2]] === c || (ink[index[t]] !== ink[index[t + 1]] || ink[index[t]] !== ink[index[t + 2]]) && Math.max(ink[index[t]], ink[index[t + 1]], ink[index[t + 2]]) === c; })); kit.add(compact(part), first + e, c); }
  }
}

/** Drops vertices that no triangle uses. */
function compact(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const map = new Map<number, number>(), index = Array.from(g.index!.array, v => map.get(v) ?? (map.set(v, map.size), map.size - 1)), out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) { const n = a.itemSize, o = new Float32Array(map.size * n); for (const [from, to] of map) for (let k = 0; k < n; k++) o[to * n + k] = a.array[from * n + k]; out.setAttribute(name, new THREE.BufferAttribute(o, n)); }
  out.setIndex(index); return out;
}

function* rider(kit: Kit, q: 0 | 1 | 2): Generator<void> {
  const mid = q < 2, cell = (a: number, b: number, c: number) => [a, b, c][q], LEAN = 0.36;
  const seam: Paint = (x, _y, z, _c, f) => { f[1] = z > -0.1 + (_y - 1.3) * 0.37 ? x * 10 : (Math.abs(x) - 0.1) * 10; };
  kit.add(cast((x, y, z) => mid ? carve(torso(x, y, z), bone([0, 1.5, -0.045], 0.05, [0, 1.56, -0.01], 0.054)(x, y, z), 0.008) : torso(x, y, z), [-0.27, 0.92, -0.42], [0.27, 1.57, 0.12], cell(0.0175, 0.032, 0.06), { ...WOOL, rough: 0.74 }, seam, 0.05), B.trunk, INK.top);
  const hips = blend(0.05, egg([0.072, 1.0, -0.262], [0.092, 0.088, 0.105]), egg([-0.072, 1.0, -0.262], [0.092, 0.088, 0.105]), egg([0, 1.045, -0.21], [0.142, 0.08, 0.11], LEAN), both(bone([0.086, 1.012, -0.215], 0.084, [0.09, 1.01, -0.17], 0.08)));
  kit.add(cast((x, y, z) => hips(x, y, z) + 0.006 * noise(x * 22, y * 30, z * 22), [-0.2, 0.88, -0.4], [0.2, 1.15, -0.04], cell(0.018, 0.034, 0.06), { ...WOOL, rough: 0.86, amount: 0.7 }, (x, _y, _z, _c, f) => { f[1] = x * 10; }, 0.04), B.trunk, INK.legs);
  if (mid) kit.add(place(turned([[0.08, -0.04], [0.0745, -0.015], [0.0705, 0.012], [0.0665, 0.0235], [0.063, -0.03]], { ...WOOL, amount: 0.4 }, [24, 12][q]), [0, 1.507, -0.036], [0.3, 0, 0]), B.trunk, INK.top);

  // Bags on the back; the straps are painted onto the clothes.
  const lean = LEAN - 0.06, at = (y: number, z: number): Vec => [0, 1.26 + y * Math.cos(lean) - z * Math.sin(lean), -0.325 + y * Math.sin(lean) + z * Math.cos(lean)];
  const main = blend(0.05, pad(at(-0.01, 0), [0.142, 0.2, 0.078], 0.055, lean), egg(at(-0.09, -0.035), [0.132, 0.12, 0.08], lean)), pouch = pad(at(-0.085, -0.092), [0.1, 0.085, 0.03], 0.026, lean);
  kit.add(cast((x, y, z) => melt(main(x, y, z), pouch(x, y, z), 0.01) + (mid ? 0.012 * noise(x * 9, y * 16, z * 9 + 4) + 0.006 * noise(x * 24 + y * 9, y * 32, z * 24) : 0), [-0.19, 0.98, -0.52], [0.19, 1.56, -0.13], cell(0.0175, 0.034, 0.06), { ...WOOL, rough: 0.66, amount: 0.8 }, (x, _y, _z, _c, f) => { f[1] = (Math.abs(x) - 0.128) * 10; }, 0.035), B.trunk, INK.bag, PART.backpack);
  const pouchy = pad([-0.09, 1.09, -0.375], [0.15, 0.105, 0.045], 0.03, 0.3);
  kit.add(cast((x, y, z) => pouchy(x, y, z) + 0.01 * noise(x * 14, y * 14, z * 14), [-0.27, 0.95, -0.46], [0.09, 1.23, -0.28], cell(0.018, 0.034, 0.05), { ...WOOL, rough: 0.6, amount: 0.6 }, (_x, y, _z, _c, f) => { f[1] = (y - 1.07) * 10; }, 0.03), B.trunk, INK.bag, PART.satchel);

  yield; limb(kit, ARM, B.armL, UPPER, q); limb(kit, LEG, B.legL, THIGH, q); yield;

  // Shoe on its pedal.
  const last = (y: number, r: number) => blend(0.03, bone([-0.004, y, 0.058], 0.036 * r, [0.004, y, -0.02], 0.041 * r), bone([0.004, y, -0.02], 0.041 * r, [0, y, -0.15], 0.031 * r));
  const upper = blend(0.03, last(0.044, 0.94), bone([0, 0.064, 0.01], 0.024, [0, 0.098, -0.105], 0.034), bone([0, 0.06, -0.155], 0.031, [0, 0.112, -0.132], 0.041));
  kit.pair(cast((x, y, z) => Math.max(upper(x, y, z), y - 0.122 + z * 0.02, 0.026 - y), [-0.06, 0.0, -0.21], [0.06, 0.15, 0.11], cell(0.0105, 0.018, 0.034), { color: white, rough: 0.65, kind: KIND.cloth, amount: 0.25 }, (_x, _y, _z, _c, f) => { f[1] = 1; }, 0.02), B.shoeL, INK.shoes);
  if (mid) kit.pair(cast((x, y, z) => Math.max(last(0.03, 1.08)(x, 0.03, z), Math.abs(y - 0.0245 - Math.max(0, z - 0.03) * 0.12) - 0.0125), [-0.07, -0.005, -0.21], [0.07, 0.06, 0.12], cell(0.0125, 0.02, 1), { color: 0xcfcabd, rough: 0.75 }, undefined, 0.01), B.shoeL);
  if (mid) kit.pair(join(slab(0.09, 0.02, 0.018, [0, 0, 0.034], BLACK), slab(0.09, 0.02, 0.018, [0, 0, -0.034], BLACK), slab(0.05, 0.012, 0.004, [0, 0, 0.0445], { color: 0xe08a1a, rough: 0.2 }), slab(0.05, 0.012, 0.004, [0, 0, -0.0445], { color: 0xe08a1a, rough: 0.2 })), 19);

  yield; hands(kit, q); yield; head(kit, q);
}

/** Left hand in the frame of the grip: closed around the bar, and open for waving and pointing. */
function hands(kit: Kit, q: 0 | 1 | 2) {
  const skin: Look = { color: white, rough: 0.56, kind: KIND.skin, amount: 0 };
  if (q > 1) { const g = slab(0.08, 0.055, 0.12, [0, 0.015, -0.04], skin); kit.pair(g, B.fistL, INK.skin); kit.pair(slab(0.08, 0.025, 0.17, [0, 0.03, 0], skin), B.openL, INK.skin); return; }
  const sides = q ? 5 : 8, steps = q ? 4 : 9, xs = [-0.0315, -0.0105, 0.0103, 0.0295], size = [1, 1.04, 1.01, 0.93], r = [0.0094, 0.0097, 0.0092, 0.0081];
  const palm = blend(0.013, ...xs.map((x, i) => bone([[-0.012, -0.004, 0.005, 0.012][i], 0.0285, -0.078], 0.0125, [x, 0.033, -0.014], r[i])), bone([0, 0.032, -0.07], 0.021, [0, 0.034, -0.112], 0.021), bone([-0.012, 0.018, -0.07], 0.0145, [-0.04, 0.002, -0.036], 0.0125), egg([0, 0.02, -0.045], [0.034, 0.013, 0.034]));
  const back = cast((x, y, z) => carve(palm(x, y, z), Math.sqrt(y * y + z * z) - 0.0172, 0.002), [-0.062, -0.025, -0.145], [0.048, 0.06, 0.012], q ? 0.013 : 0.0068, skin, (_x, _y, _z, _c, f) => { f[1] = 0; }, 0.012);
  const finger = (p: Vec[], w: number) => { const g = sweep(p, t => w * (1.08 - 0.28 * t), skin, { sides, steps }); return g; };
  kit.pair(join(back, ...xs.map((x, i) => finger([[x, 0.034 * size[i], -0.012], [x, 0.0285 * size[i], 0.014], [x, 0.012 * size[i], 0.0315], [x, -0.012 * size[i], 0.0325], [x, -0.03 * size[i], 0.015]], r[i])), finger([[-0.04, 0.002, -0.036], [-0.05, -0.022, -0.012], [-0.045, -0.029, 0.014]], 0.0112)), B.fistL, INK.skin);
  kit.pair(join(back, ...xs.map((x, i) => finger([[x, 0.033, -0.014], [x * 1.12, 0.032, 0.022], [x * 1.2, 0.027, 0.066 * size[i] - (i === 3 ? 0.012 : 0)]], r[i])), finger([[-0.036, 0.008, -0.04], [-0.058, 0.004, -0.012], [-0.068, 0.006, 0.014]], 0.0112)), B.openL, INK.skin);
  kit.add(join(slab(0.074, 0.15, 0.009, [0, 0.0, 0.0], { color: 0x15171a, rough: 0.25 }), slab(0.066, 0.138, 0.002, [0, 0, -0.0055], { color: 0x9fc4e6, rough: 0.2, kind: KIND.lamp })), B.phone);
}

/** Head, hair and what sits on it, around the base of the neck. */
function head(kit: Kit, q: 0 | 1 | 2) {
  const skull = egg([0, 0.215, 0.058], [0.074, 0.092, 0.094]), socket = both(ball(0.031, 0.199, 0.157, 0.0155));
  const solid = blend(0.03, skull, egg([0, 0.155, 0.088], [0.057, 0.066, 0.066]), ball(0, 0.107, 0.127, 0.02), both(ball(0.034, 0.167, 0.12, 0.026)), both(bone([0.052, 0.14, 0.07], 0.02, [0.03, 0.112, 0.11], 0.018)));
  const nose = blend(0.012, both(bone([0.012, 0.214, 0.147], 0.0085, [0.044, 0.215, 0.13], 0.008)), bone([0, 0.203, 0.15], 0.0075, [0, 0.1675, 0.169], 0.0095), both(ball(0.0105, 0.164, 0.161, 0.0078))), lips = both(bone([0.002, 0.136, 0.149], 0.0065, [0.02, 0.136, 0.141], 0.003));
  const ears = both((x, y, z) => carve(egg([0.0785, 0.19, 0.05], [0.0105, 0.031, 0.019], -0.15)(x, y, z), ball(0.09, 0.189, 0.057, 0.0085)(x, y, z), 0.008)), neck = bone([0, -0.03, -0.005], 0.052, [0, 0.11, 0.043], 0.049);
  const cell = (a: number, b: number, c: number) => [a, b, c][q], skin: Look = { color: white, rough: 0.55, kind: KIND.skin, amount: 0 };
  // Eyes, brows, lips and beard are painted by the shader.
  kit.add(cast((x, y, z) => {
    let d = melt(solid(x, y, z), neck(x, y, z), 0.028); if (y < 0.08 || q > 1) return d;
    if (z > 0.095) { d = carve(d, socket(x, y, z), 0.014); d = melt(d, nose(x, y, z), 0.01); d = melt(d, lips(x, y, z), 0.008); d = melt(d, both(ball(0.031, 0.199, 0.1405, 0.0138))(x, y, z), 0.004); }
    return Math.abs(x) > 0.05 && z < 0.09 ? melt(d, ears(x, y, z), 0.008) : d;
  }, [-0.1, -0.06, -0.08], [0.1, 0.32, 0.2], cell(0.0062, 0.013, 0.036), skin, (_x, _y, _z, _c, f) => { f[1] = 0; }, 0.02), B.head, INK.skin);
  const hairy: Look = { color: white, rough: 0.5, kind: KIND.hair }, over = cell(0.0085, 0.015, 0.034);
  const line = (y: number, z: number, a: number) => z - 0.082 - Math.max(0, y - 0.225) * 0.55 + Math.max(0, 0.215 - y) * 0.7 + Math.max(0, 0.05 - a) * -0.25;
  const near: Field = blend(0.03, egg([0, 0.222, 0.05], [0.083, 0.098, 0.104]), egg([0, 0.165, 0.0], [0.068, 0.07, 0.058]));
  kit.add(cast((x, y, z) => { const a = Math.abs(x); return Math.max(near(x, y, z) + 0.008 * noise(x * 40, y * 22, z * 40), line(y, z, a), 0.128 - y + a * 0.25, q ? -1 : 0.012 - Math.hypot(a - 0.085, y - 0.187, (z - 0.055) * 0.8)); }, [-0.11, 0.09, -0.1], [0.11, 0.34, 0.18], over, hairy, undefined, 0.03), B.head, INK.hair, PART.short);
  const mop = blend(0.03, egg([0, 0.21, 0.045], [0.088, 0.108, 0.106]), egg([0, 0.1, -0.012], [0.074, 0.1, 0.052]));
  kit.add(cast((x, y, z) => { const a = Math.abs(x), front = z - 0.07 + Math.max(0, y - 0.2) * -0.55 + Math.max(0, 0.19 - y) * 0.5; return Math.max(mop(x, y, z) + 0.011 * noise(x * 46, y * 10, z * 46), front, 0.015 - y + a * 0.25); }, [-0.11, -0.01, -0.1], [0.11, 0.34, 0.18], over, hairy, undefined, 0.03), B.head, INK.hair, PART.long);
  if (q < 2) kit.add(sweep([[0, 0.225, -0.04], [0, 0.235, -0.075], [0, 0.18, -0.115], [0.005, 0.1, -0.12], [0, 0.03, -0.1]], t => 0.012 + 0.018 * Math.sin(Math.min(1, t * 1.25 + 0.1) * 2.9), hairy, { sides: q ? 6 : 10, steps: q ? 6 : 14 }), B.head, INK.hair, PART.tail);
  kit.add(dress(place(new THREE.SphereGeometry(0.04, [14, 8, 5][q], [10, 6, 4][q]), [0, 0.225, -0.068]), hairy), B.head, INK.hair, PART.bun);

  // Helmet; its slots are painted, too.
  const outer = egg([0, 0.226, 0.048], [0.099, 0.108, 0.136], 0.08), inner = egg([0, 0.214, 0.05], [0.085, 0.09, 0.118], 0.08), rim = (y: number, z: number) => 0.226 + z * 0.1 - Math.max(0, -z) * 0.25 - y, box: [Vec, Vec] = [[-0.12, 0.17, -0.11], [0.12, 0.36, 0.2]];
  kit.add(cast((x, y, z) => { const d = q > 1 ? outer(x, y, z) : Math.max(outer(x, y, z), -inner(x, y, z)); return carve(d, -rim(y, z), 0.008); }, ...box, cell(0.0085, 0.0145, 0.036), { color: white, rough: 0.28 }, undefined, 0.018), B.head, INK.hat, PART.helmet);
  if (q < 2) kit.add(join(...[1, -1].flatMap(s => [sweep([[s * 0.078, 0.245, 0.1], [s * 0.076, 0.17, 0.09], [s * 0.04, 0.107, 0.1], [0, 0.088, 0.108]], 0.004, { color: 0x17181a, rough: 0.8 }, { sides: 4, steps: q ? 4 : 10 }), sweep([[s * 0.082, 0.24, -0.02], [s * 0.078, 0.16, 0.055], [s * 0.066, 0.14, 0.085]], 0.004, { color: 0x17181a, rough: 0.8 }, { sides: 4, steps: q ? 3 : 8 })])), B.head, 0, PART.helmet);
  const wool: Look = { color: white, rough: 0.95, kind: KIND.knit }, cosy = egg([0, 0.232, 0.045], [0.093, 0.112, 0.112], -0.05);
  kit.add(cast((x, y, z) => { const e = 0.226 + z * 0.15 - y; return Math.max(cosy(x, y, z) - 0.006 * Math.max(0, 1 - Math.abs(e + 0.014) * 60), e); }, [-0.12, 0.2, -0.1], [0.12, 0.37, 0.18], cell(0.011, 0.018, 0.036), wool, undefined, 0.02), B.head, INK.hat, PART.beanie);
  const crownly = egg([0, 0.24, 0.045], [0.09, 0.094, 0.108]), peak = egg([0, 0.243, 0.155], [0.072, 0.012, 0.072], 0.14);
  kit.add(cast((x, y, z) => Math.min(Math.max(crownly(x, y, z), 0.238 - y), z > 0.09 ? peak(x, y, z) : 1), [-0.12, 0.2, -0.1], [0.12, 0.36, 0.25], cell(0.011, 0.018, 0.036), { ...WOOL, amount: 0.4 }, (x, _y, _z, _c, f) => { f[1] = x * 10; }, 0.02), B.head, INK.hat, PART.cap);

  if (q > 1) return;
  const arms = (dark: Look) => [1, -1].map(s => sweep([[s * 0.064, 0.202, 0.135], [s * 0.081, 0.204, 0.06]], 0.0022, dark, { sides: 4 }));
  // Sports glasses are one curved shield, reading glasses two thin rings.
  const curve = Array.from({ length: 9 }, (_, i, x = (i / 4 - 1) * 0.066): Vec => [x, 0.2, 0.169 - x * x * 7.6]);
  kit.add(join(sweep(curve, t => 0.0185 - 0.006 * Math.exp(-(((t - 0.5) * 11) ** 2)) - 0.012 * Math.abs(t * 2 - 1) ** 4, { color: 0x14181c, rough: 0.08, metal: 0.3 }, { sides: 8, flat: 0.12, up: [0, 0.05, 1] }), ...arms({ color: 0x202224, rough: 0.4 })), B.head, 0, PART.shades);
  const ring = (s: number) => sweep(Array.from({ length: 14 }, (_, i, a = i / 14 * Math.PI * 2): Vec => [s * 0.032 + Math.cos(a) * 0.022, 0.199 + Math.sin(a) * 0.018, 0.166 - Math.abs(s * 0.032 + Math.cos(a) * 0.022) * 0.28]), 0.0016, BLACK, { closed: true, sides: 4 });
  kit.add(join(ring(1), ring(-1), sweep([[-0.01, 0.203, 0.164], [0.01, 0.203, 0.164]], 0.0016, BLACK, { sides: 4 }), ...arms(BLACK)), B.head, 0, PART.glasses);
}

const f = (v: number) => v.toFixed(4), v3 = (v: number[]) => `vec3(${v.map(f).join(', ')})`, v4 = (v: number[]) => `vec4(${v.map(f).join(', ')})`, table = (name: string, a: number[][]) => `const vec4 ${name}[6] = vec4[6](${a.map(v4).join(', ')});`;
const axis = (r: number): Vec => [0, Math.cos(r), -Math.sin(r)];

/** Joints and bends, shared by the picture and the shadow. */
const POSE = /* glsl */`
attribute vec3 rig; attribute vec4 iPlace, iMove, iPose, iBody, iWhat; uniform float beat;
${table('GRIPS', GRIPS)} ${table('WHEELS', WHEELS)}
vec3 rx(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 ry(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
vec3 rz(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
vec3 around(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }
vec3 steered(vec3 p){ return around(p - ${v3(HEAD)}, ${v3(axis(RAKE))}, iPose.x) + ${v3(HEAD)}; }
bool worn(int part){ return ((int(iWhat.y) >> (part - 1)) & 1) == 1; }
vec3 back(vec3 p, inout vec3 n){ // the trunk bends above the hips and sways against the pedals
  float foot = abs(iBody.z), work = sin(iMove.z) * (1. - foot), a = (WHEELS[int(iWhat.x)].w * (1. - foot) - .26 * foot + iPose.y) * smoothstep(1., 1.32, p.y), t = -.016 * work - iMove.y * foot;
  vec3 H = ${v3([0, 1.02, -0.215])}; p = rz(rx(p - H, a), t); n = rz(rx(n, a), t);
  return p + H + vec3(.01 * work, -.125 * foot, .235 * foot);
}
vec3 joint(vec3 a, vec3 b, inout float l1, inout float l2, vec3 outward){
  vec3 d = b - a; float len = length(d), g = max(1., len / (l1 + l2) * 1.012); l1 *= g; l2 *= g; d /= len;
  float k = (l1 * l1 - l2 * l2 + len * len) / (2. * len), h = sqrt(max(0., l1 * l1 - k * k));
  return a + d * k + normalize(outward - d * dot(outward, d)) * h;
}
/** Pedal axle of one side and the pitch of the foot; the foot that is down stands beside the bike. */
vec3 pedal(float e, out float tip){
  float a = iMove.z + (e > 0. ? 0. : 3.14159265), c = cos(a), s = sin(a), down = max(0., iBody.z * e); down = down * down * (3. - 2. * down);
  tip = mix(.16 - .17 * c - .06 * s, 0., down);
  vec3 up = vec3(e * ${f(STANCE)}, ${f(BOTTOM[1])} + c * ${f(CRANK)}, ${f(BOTTOM[2])} + s * ${f(CRANK)});
  return mix(up, rz(vec3(e * .255, -.012, .16), -iMove.y), down);
}
/** Lays a straight limb around its joint. */
void bend(inout vec3 p, inout vec3 n, vec3 a, vec3 j, vec3 b){
  vec3 e = j - a, g = b - j; float la = length(e), lb = length(g); e /= la; g /= lb;
  vec3 w = cross(e, g); w = dot(w, w) < 1e-6 ? vec3(1., 0., 0.) : normalize(w);
  float crook = acos(clamp(dot(e, g), -1., 1.)), r = .045 + .02 * crook, s = p.z < 1. ? (p.z - 1.) * la : (p.z - 1.) * lb; vec3 t, c;
  if (s < -r) { t = e; c = j + e * s; } else if (s > r) { t = g; c = j + g * s; }
  else { float k = (s / r + 1.) / 2.; t = normalize(mix(e, g, k)); c = j - e * r * (1. - k) * (1. - k) + g * r * k * k; }
  vec3 o = cross(t, w); p = c + o * p.x + w * p.y; n = normalize(o * n.x + w * n.y + t * n.z);
}
void pose(inout vec3 p, inout vec3 n){
  int limb = int(rig.x + .5), ink = int(rig.y + .5), show = int(rig.z + .5), kind = int(iWhat.x), code = int(iWhat.z);
  float foot = abs(iBody.z), act = floor(iBody.w), much = smoothstep(0., .98, fract(iBody.w));
  bool young = (code & ${CODE.child}) > 0;
  if (show > 99 ? ((show - 100) >> kind & 1) == 0 : show > 0 && !worn(show)) { p = vec3(0.); return; }
  if (limb == 1) { p = rx(p, iMove.w) + vec3(0., ${f(WHEEL)}, WHEELS[kind].x); n = rx(n, iMove.w); }
  else if (limb == 2) {
    float r = WHEELS[kind].z, k = r / ${f(WHEEL)}; p = rx(p, iMove.w / k); n = rx(n, iMove.w / k); p.yz *= k; p += vec3(0., r, WHEELS[kind].y);
    if (kind == ${cargo}) { p = around(p - ${v3(FORK)}, ${v3(axis(FORK_RAKE))}, iPose.x) + ${v3(FORK)}; n = around(n, ${v3(axis(FORK_RAKE))}, iPose.x); } else { p = steered(p); n = around(n, ${v3(axis(RAKE))}, iPose.x); }
  } else if (limb == 3) { p = rx(p, iMove.z) + ${v3(BOTTOM)}; n = rx(n, iMove.z); }
  else if (limb == 4) { p = steered(p); n = around(n, ${v3(axis(RAKE))}, iPose.x); }
  else if (limb == 5) { p = around(p - ${v3(FORK)}, ${v3(axis(FORK_RAKE))}, iPose.x) + ${v3(FORK)}; n = around(n, ${v3(axis(FORK_RAKE))}, iPose.x); }
  else if (limb == 6) {
    // Builds: weight at the belly, width of shoulders and hips, chest.
    float fat = iBody.y, shape = iWhat.w, belly = exp(-pow((p.y - 1.13) * 6., 2.)), ahead = smoothstep(-.2, .0, p.z);
    if (ink == ${INK.bag}) p.z -= max(fat, 0.) * .5;
    else { p += n * fat * (.35 + belly * (.4 + ahead)); if (shape < 0.) p.z += -shape * .024 * exp(-(pow((abs(p.x) - .072) / .05, 2.) + pow((p.y - 1.305) / .055, 2.))) * step(-.06, p.z); }
    p.x *= 1. + shape * mix(-.05, .055, smoothstep(1.05, 1.38, p.y)) - (young ? .1 : 0.);
    p = back(p, n);
  } else if (limb == 7) {
    float big = young ? 1.27 : 1.02 - .012 * iWhat.w; p *= big; p.xz *= mix(1., young ? .8 : 1., smoothstep(.1, .0, p.y));
    p = ry(rx(p, iPose.w - .06), iPose.z); n = ry(rx(n, iPose.w - .06), iPose.z); vec3 u = vec3(0., 1., 0.); p = rz(p, -iMove.y * .45); n = rz(n, -iMove.y * .45); p += back(${v3(NECK)}, u);
  } else if (limb == 8 || limb == 9 || limb == 19 || limb == 20) {
    float e = limb == 8 || limb == 19 ? 1. : -1., tip; vec3 at = pedal(e, tip);
    if (limb > 18) { float a = iMove.z + (e > 0. ? 0. : 3.14159265); at = vec3(e * ${f(STANCE)}, ${f(BOTTOM[1])} + cos(a) * ${f(CRANK)}, ${f(BOTTOM[2])} + sin(a) * ${f(CRANK)}); }
    p = rx(p, tip) + at; n = rx(n, tip);
  } else if (limb == 12 || limb == 13) {
    float e = limb == 12 ? 1. : -1., tip, l1 = ${f(THIGH)}, l2 = ${f(SHIN)}; vec3 at = pedal(e, tip), u = vec3(0., 1., 0.), a = back(vec3(e * ${f(HIP[0])}, ${f(HIP[1])}, ${f(HIP[2])}), u), b = at + rx(${v3(ANKLE)}, tip);
    float slim = (code & ${CODE.tight}) > 0 ? .87 : 1.; if (ink == ${INK.shin} && (code & ${CODE.shorts}) > 0) slim = mix(.86, .74, smoothstep(1.3, 1.8, p.z));
    p.xy *= slim * (young ? .9 : 1. + iWhat.w * .015) + max(iBody.y, -.01) * 3.2 * smoothstep(1.3, .2, p.z);
    bend(p, n, a, joint(a, b, l1, l2, vec3(e * (.16 + .3 * foot), .3, 1.)), b);
  } else if (limb == 10 || limb == 11 || limb > 13) {
    float e = limb == 10 || limb == 14 || limb == 16 ? 1. : -1., l1 = ${f(UPPER)}, l2 = ${f(FORE)}; bool busy = act > 0. && (e > 0. ? act == 1. || act == 3. : act == 2. || act == 4. || act == 5.), open = busy && act != 2. && much > .35;
    if ((limb > 15 && limb < 18) != open && limb > 13 && limb < 18 || limb == 18 && !(busy && act == 2. && much > .35)) { p = vec3(0.); return; }
    vec4 g = GRIPS[kind]; vec3 u = vec3(0., 1., 0.), a = back(vec3(e * ${f(SHOULDER[0])} * (1. + iWhat.w * .055 - (young ? .1 : 0.)), ${f(SHOULDER[1])}, ${f(SHOULDER[2])}), u), w = ${v3(WRIST)}; w.x *= e;
    vec3 grip = vec3(e * g.x, g.yz), b = steered(grip + ry(w, e * g.w)), away = vec3(e * .7, -.75, -.3);
    // Hand: x across, y back of the hand, z from the wrist to the fingers.
    vec3 X = around(ry(vec3(1., 0., 0.), e * g.w), ${v3(axis(RAKE))}, iPose.x), Y = around(vec3(0., 1., 0.), ${v3(axis(RAKE))}, iPose.x), Z;
    if (busy) {
      vec3 to = act == 1. ? a + vec3(.26 + .07 * sin(beat * 11.), .3, .16) : act == 2. ? a + vec3(.1, -.16, .27) : act == 5. ? a + vec3(-.12 + .05 * sin(beat * 3.7 + iPlace.x), -.17, .3) : a + vec3(e * .515, -.015, .07);
      if (act == 1.) away = vec3(.6, -.8, .1); else if (act > 2. && act < 5.) away = vec3(0., -1., -.2);
      b = mix(b, to, much); vec3 j = joint(a, b, l1, l2, away); l1 = ${f(UPPER)}; l2 = ${f(FORE)};
      vec3 z = normalize(b - j), y = act == 1. ? vec3(.1, 0., -1.) : act == 2. ? vec3(-.7, -.3, .6) : act == 5. ? vec3(-.9, .2, .3) : vec3(0., 1., 0.); y = normalize(y - z * dot(y, z));
      if (act == 1.) z = normalize(z + vec3(-.1, .3, .1)); Y = normalize(mix(Y, y, much)); Z = normalize(mix(cross(X, Y), z, much)); Y = normalize(Y - Z * dot(Y, Z)); X = cross(Y, Z);
    } else Z = cross(X, Y);
    if (limb == 18) { // the screen faces the eyes
      vec3 c = b + Z * .11 - Y * .03; p = rx(p, -.95) + c; n = rx(n, -.95);
    } else if (limb > 13) { p -= w; p = b + X * p.x + Y * p.y + Z * p.z; n = X * n.x + Y * n.y + Z * n.z; }
    else {
      float slim = (code & ${CODE.tight}) > 0 ? .86 : 1.; if (ink == ${INK.sleeve} && (code & ${CODE.bare}) > 0) slim = mix(.82, .9, smoothstep(1.6, 2., p.z));
      p.xy *= mix(slim * (young ? .88 : 1. + iWhat.w * .03) + max(iBody.y, -.01) * 2., 1., smoothstep(1.8, 2., p.z));
      bend(p, n, a, joint(a, b, l1, l2, away), b);
    }
  }
  p = rx(rz(p, iMove.y), iMove.x) * iBody.x; n = rx(rz(n, iMove.y), iMove.x);
  p = ry(p, iPlace.w) + iPlace.xyz; n = ry(n, iPlace.w);
}`;

/** Eyes, lips, straps, stripes: everything that is drawn onto the shapes. */
const DRAW = /* glsl */`
  int ink = vWhat.x, mask = vWhat.y, code = vWhat.z, pattern = (code >> 6) & 7, limb = vWhat.w; float aa = max(px, 1e-5), seed = float(code >> 10) / 255.;
  #define HAS(b) (((mask >> (b - 1)) & 1) == 1)
  if (ink == ${INK.skin} && limb == 7 && g.z > .07) {
    float x = abs(g.x), y = g.y, front = smoothstep(.095, .12, g.z), old = (code & ${CODE.old}) > 0 ? 1. : 0.; vec3 c = diffuseColor.rgb;
    c = mix(c, c * vec3(1.06, .78, .72), front * (.45 * BLOB(vec2(x - .043, y - .166), vec2(.02, .018)) + .4 * BLOB(vec2(x, y - .166), vec2(.012, .01))));
    c *= 1. - .22 * front * BLOB(vec2(x - .031, y - .2), vec2(.021, .013));
    c *= 1. - .16 * old * front * (LINE(x - .021 - (.168 - y) * .4, .0004, .002 + aa) * smoothstep(.13, .14, y) * smoothstep(.17, .162, y) + LINE(fract(y * 95.) - .5, .05, .3 + aa * 95.) * smoothstep(.235, .24, y));
    if ((code & ${CODE.beard}) > 0) { float hairs = grain3(vec3(g.xy * 700., 2.)) - .5, b = smoothstep(-.004, .006, (x < .026 ? .1545 : .149 + (x - .026) * .95) - y + hairs * .008) * smoothstep(.0, .3, length(vec2(x / .024, (y - .136) / .009)) - .8 + hairs * .3) * smoothstep(.07, .1, g.z); c = mix(c, vInk2 * (.8 + .5 * hairs), b * .8); }
    float up = .0062 * (1. - x * x / .00055), low = .0078 * sqrt(max(0., 1. - x * x / .00055)), m = y - .1362 - x * x * 3.5;
    float lips = front * smoothstep(-low - aa, -low + .001, m) * smoothstep(up + aa, up - .001, m) * step(x, .0236); c = mix(c, c * vec3(.95, .6, .58), lips * .75);
    c *= 1. - .55 * front * step(x, .0236) * LINE(m, .0004, .0006 + aa);
    // Eye: white, iris, pupil and the dark line of the lashes.
    vec2 e = vec2(x - .031, y - .199); if ((code & ${CODE.child}) > 0) e /= 1.18; float lens = max(0., 1. - e.x * e.x / .00017), hi = .0056 * lens, lo = -.0042 * lens, open = front * smoothstep(-aa, aa, hi - e.y) * smoothstep(-aa, aa, e.y - lo) * step(abs(e.x), .013);
    float d = length(e - vec2(0., .0006)); vec3 iris = seed < .5 ? vec3(.055, .028, .014) : seed < .75 ? vec3(.08, .13, .18) : vec3(.09, .1, .05);
    vec3 eye = mix(vec3(.55, .52, .5), iris, 1. - smoothstep(.0052, .0056 + aa, d)); eye *= smoothstep(.002, .0024 + aa, d) * .95 + .05; eye *= mix(.5, 1., smoothstep(0., .003, hi - e.y));
    c = mix(c, eye, open); c *= 1. - .85 * front * LINE(e.y - hi, .0005, .0009 + aa) * step(abs(e.x), .0135);
    float bx = x - .033, brow = y - .2205 + bx * bx * 9., thick = .0034 * smoothstep(.022, .01, abs(bx)); c = mix(c, vInk2 * .8, .8 * front * smoothstep(thick + aa + .0008, thick - .0008, abs(brow)) * step(abs(bx), .021));
    diffuseColor.rgb = c;
  } else if (ink == ${INK.hat} && HAS(${PART.helmet}) && limb == 7) {
    float s = 0.; vec2 p = vec2(abs(g.x), g.z); // slots from front to back
    for (int i = 0; i < 6; i++) { vec2 c = vec2(float(i % 3) * .033, i < 3 ? -.015 : .088), r = vec2(.0085, i < 3 ? .042 : .036); s = max(s, 1. - smoothstep(-aa * 90., .1 + aa * 90., length((p - c) / r) - 1.)); }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), s * step(.255, g.y)); vFinish_.x = mix(vFinish_.x, .9, s); if (gl_FrontFacing == false) diffuseColor.rgb = vec3(.02);
    if (seed > .5) diffuseColor.rgb = mix(diffuseColor.rgb, vInk2, smoothstep(aa, -aa, g.y - .236 - g.z * .12));
  } else if (ink == ${INK.top} && limb == 6) {
    float ax = abs(g.x), behind = step(g.z, -.09 + (g.y - 1.3) * .37);
    if (pattern == 1) diffuseColor.rgb = mix(diffuseColor.rgb, vInk2, smoothstep(-aa, aa, abs(fract(g.y / .058) - .5) * .058 - .0165));
    if (pattern == 2) diffuseColor.rgb = mix(diffuseColor.rgb, vInk2, smoothstep(-aa, aa, .035 - abs(g.y - 1.27 - g.z * .3)) + smoothstep(-aa, aa, ax - .135 + (g.y - 1.2) * .1) * step(g.y, 1.36));
    if (pattern == 3) diffuseColor.rgb = mix(diffuseColor.rgb, vInk2, smoothstep(-aa, aa, g.y - 1.345 + g.z * .3));
    if (HAS(${PART.vest})) { diffuseColor.rgb = mix(vec3(.62, .85, .04), vec3(.62, .64, .62), step(abs(g.y - 1.17 - g.z * .3), .024) + step(abs(ax - .1), .02) * step(1.2, g.y)); }
    if (HAS(${PART.backpack})) { float mid_ = mix(.098 + max(0., 1.36 - g.y) * .3, .098, behind); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018), smoothstep(aa, -aa, abs(ax - mid_) - .02) * step(1.2, g.y)); }
    if (HAS(${PART.satchel})) diffuseColor.rgb = mix(diffuseColor.rgb, vInk3 * .6, smoothstep(aa, -aa, abs((g.x + .11) * .86 + (g.y - 1.1) * -.5) - .016));
  } else if (ink == ${INK.sleeve} && pattern == 1 && (code & ${CODE.bare}) == 0 || ink == ${INK.top} && limb > 9 && pattern == 1) diffuseColor.rgb = mix(diffuseColor.rgb, vInk2, smoothstep(-aa, aa, abs(fract(g.y / .058) - .5) * .058 - .0165));
  else if (ink == ${INK.top} && limb > 9 && HAS(${PART.vest})) diffuseColor.rgb = vInk3;
  else if (ink == ${INK.load} && limb == 6) diffuseColor.rgb *= 1.;`;

const COMMON = /* glsl */`
  #define BLOB(d, s) exp(-dot((d) / (s), (d) / (s)))
  #define LINE(d, w, a) (1. - smoothstep(w, w + (a), abs(d)))
  flat varying ivec4 vWhat; varying vec3 vInk2, vInk3; vec4 vFinish_;`;

/** Lamps lit, 0..1, and the time for hands that move. */
export const lit = { value: 0 }, beat = { value: 0 };

export function materials(): { show: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const show = matterMaterial(), depth = new THREE.MeshDepthMaterial(), cloth = show.onBeforeCompile;
  // The colours come from the instance; a vertex only knows whose turn it is.
  show.onBeforeCompile = (s, r) => {
    cloth.call(show, s, r); s.uniforms.glow = lit; s.uniforms.gold = { value: 0 }; s.uniforms.beat = beat; s.uniforms.chain = { value: 0 }; s.uniforms.cave = { value: new THREE.Vector2() };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${POSE} attribute vec4 tint, inkA, inkB, inkC; flat varying ivec4 vWhat; varying vec3 vInk2, vInk3;
      vec3 ink_(float f){ int c = int(f); return pow(vec3(c >> 16, (c >> 8) & 255, c & 255) / 255., vec3(2.2)); }`)
      .replace('#include <color_vertex>', '')
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 at_ = position, objectNormal = normal; pose(at_, objectNormal); int ink = int(rig.y + .5), code = int(iWhat.z);
        float f_ = ink < 5 ? inkA[max(ink, 1) - 1] : ink < 9 ? inkB[ink - 5] : inkC[ink - 9];
        vColor.rgb = (ink == 0 ? tint.rgb * tint.rgb : ink_(f_)) * tint.a * tint.a; vWhat = ivec4(ink, int(iWhat.y), code, int(rig.x + .5)); vInk2 = ink == ${INK.skin} ? ink_(inkA.y) : ink_(inkC.x); vInk3 = ink_(int(rig.x + .5) > 9 ? inkC.w : inkB.z);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = at_;')
      .replace('vFinish = finish; vGrain = grainAt;', /* glsl */`vFinish = finish; vGrain = grainAt; if (int(finish.z + .5) == ${KIND.chain}) vGrain.x += iMove.z * .0885;
        if (ink == ${INK.sleeve} && (code & ${CODE.bare}) > 0 || ink == ${INK.shin} && (code & ${CODE.shorts}) > 0) vFinish = vec4(.55, 0., ${KIND.skin}., 0.);
        if ((code & ${CODE.tight}) > 0 && (ink == ${INK.top} || ink == ${INK.legs} || ink == ${INK.shin} && (code & ${CODE.shorts}) == 0 || ink == ${INK.sleeve} && (code & ${CODE.bare}) == 0)) vFinish = vec4(.5, finish.yz, .25);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON).replaceAll('vFinish.x', 'vFinish_.x')
      .replace('kind = floor(vFinish.z + .5);', 'vFinish_ = vFinish; kind = floor(vFinish.z + .5);');
    // After the cloth has been woven, paint on it.
    s.fragmentShader = s.fragmentShader.replace('float roughnessFactor = vFinish_.x;', `{ vec3 g = vGrain; float px = length(fwidth(g)); ${DRAW} }\nfloat roughnessFactor = vFinish_.x;`);
  };
  show.customProgramCacheKey = () => 'cyclists';
  depth.onBeforeCompile = s => { s.uniforms.beat = beat; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + POSE).replace('#include <begin_vertex>', 'vec3 transformed = position, turned_ = normal; pose(transformed, turned_);'); };
  depth.customProgramCacheKey = () => 'cyclists';
  return { show, depth };
}

/** Shade below the wheels, light on the road and a halo around each lamp: flat shapes that share the attributes of the instances. */
export function extras(sky: { skyMist: { value: number } }): { geometry: THREE.InstancedBufferGeometry; material: THREE.ShaderMaterial; order: number; lamps: boolean }[] {
  const flat = (g: THREE.BufferGeometry) => { const o = new THREE.InstancedBufferGeometry(); o.setIndex(g.index); for (const [k, a] of Object.entries(g.attributes)) o.setAttribute(k, a); return o; };
  const plane = () => flat(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), on_ = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
  const head = `attribute vec4 iPlace, iMove, iPose, iBody, iWhat; ${table('WHEELS', WHEELS)} ${table('LAMPS', LAMPS)}
    vec3 lay(vec3 p){ p *= iBody.x; float c = cos(iMove.x), s = sin(iMove.x); p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); c = cos(iPlace.w); s = sin(iPlace.w); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x) + iPlace.xyz; }`;
  const quads = new THREE.BufferGeometry(); quads.setAttribute('position', new THREE.Float32BufferAttribute([0, 1].flatMap(t => [-1, -1, t, 1, -1, t, 1, 1, t, -1, 1, t]), 3)); quads.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return [
    { order: 1, lamps: false, geometry: plane(), material: new THREE.ShaderMaterial({ ...on_, vertexShader: `${head} varying vec2 p; varying vec3 w;
      void main(){ vec4 k = WHEELS[int(iWhat.x)]; w = vec3(k.x, k.y, iBody.z); float mid = (k.x + k.y) * .5; p = vec2(position.x * 1.5, mid + position.z * (k.y - k.x + 1.5)); gl_Position = projectionMatrix * modelViewMatrix * vec4(lay(vec3(p.x, .022, p.y)), 1.); }`,
      // As below the player's bike: two tyres and the faint shade of the rest; plus the foot that stands on the ground.
      fragmentShader: `varying vec2 p; varying vec3 w; void main(){ vec2 f = (p - vec2(0., w.y)) * vec2(7.5, 3.6), b = (p - vec2(0., w.x)) * vec2(7.5, 3.6), m = vec2(p.x * 2.1, (p.y - (w.x + w.y) * .5) * 1.9 / (w.y - w.x + .9)), s = (p - vec2(sign(w.z) * .25, .1)) * vec2(8., 5.);
        float a = max(.62 * max(exp(-dot(f, f)), exp(-dot(b, b))), .6 * abs(w.z) * exp(-dot(s, s))) + .36 * exp(-dot(m, m) * 1.6); a *= smoothstep(.74, .5, abs(p.x)) * smoothstep(w.x - .72, w.x - .4, p.y) * smoothstep(w.y + .72, w.y + .4, p.y); gl_FragColor = vec4(0., 0., 0., a); }` }) },
    { order: 2, lamps: true, geometry: plane(), material: new THREE.ShaderMaterial({ ...on_, blending: THREE.AdditiveBlending, uniforms: { lit }, vertexShader: `${head} varying vec2 p;
      void main(){ p = vec2(position.x * 4.6, (position.z + .5) * 9.); gl_Position = projectionMatrix * modelViewMatrix * vec4(lay(vec3(p.x, .03, p.y + WHEELS[int(iWhat.x)].y)), 1.); }`,
      fragmentShader: 'varying vec2 p; uniform float lit; void main(){ float w = .22 + p.y * .17, a = exp(-p.x * p.x / (w * w)) * smoothstep(.3, 2.2, p.y) * exp(-p.y * .28) * smoothstep(9., 6., p.y) * smoothstep(2.3, 1.5, abs(p.x)); gl_FragColor = vec4(vec3(1., .94, .82) * a * lit * .42, 1.); }' }) },
    { order: 3, lamps: true, geometry: flat(quads), material: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { lit, skyMist: sky.skyMist, fogDensity: { value: 0 } }, fog: false, vertexShader: `${head} uniform float lit, skyMist; varying vec2 p; varying vec3 c;
      void main(){ p = position.xy; bool tail = position.z > .5; vec4 l = LAMPS[int(iWhat.x)]; float e = sin(iPose.x); vec3 at = tail ? vec3(0., l.zw) : vec3(e * .08, l.xy + vec2(0., .03));
        vec4 q = modelViewMatrix * vec4(lay(at), 1.); vec3 ahead = (modelViewMatrix * vec4(sin(iPlace.w), 0., cos(iPlace.w), 0.)).xyz; float d = length(q.xyz), facing = dot(normalize(-q.xyz), tail ? -ahead : ahead), fog = skyMist * .0103;
        c = (tail ? vec3(1., .05, .03) * .5 : vec3(1., .95, .84) * .7) * lit * smoothstep(.0, .6, facing) * exp(-fog * fog * d * d * .22);
        float size = (tail ? .09 : .17) * (1. + skyMist * 1.4) + d * .003; q.xyz += normalize(-q.xyz) * .12; q.xy += position.xy * size; gl_Position = projectionMatrix * q; if (lit < .01) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'varying vec2 p; varying vec3 c; void main(){ float r = length(p), a = pow(max(0., 1. - r), 2.6) + smoothstep(.22, .05, r) * .7; gl_FragColor = vec4(c * a, 1.); }' }) },
  ];
}
