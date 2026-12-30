import * as THREE from 'three';
import { SKIN } from './hands';
import { type Field, KIND, type Look, type Vec, ball, blend, bone, both, carve, cast, casting, corners, dress, egg, join, melt, noise, pad, place, sweep, turned } from './sculpt';

/** Joints of the seated rider in the frame of the bike. */
export const HIP: Vec = [0.088, 1.015, -0.215], SHOULDER: Vec = [0.17, 1.43, -0.045], NECK: Vec = [0, 1.458, -0.045];
export const THIGH = 0.41, SHIN = 0.4, UPPER = 0.29, FORE = 0.255;
/** Ankle seen from the axle of the pedal, and half the stance. */
export const ANKLE: Vec = [0, 0.108, -0.128], STANCE = 0.118;

export const JACKET = 0x1d6a5c;
export const TROUSERS = 0x2a3143;
const CUFF = 0x12463d, PACK = 0xdba01c, HAIR = 0x3a2415;
const LEAN = 0.36;

export const torso: Field = (() => {
  const trunk = blend(0.09, egg([0, 1.10, -0.2], [0.158, 0.135, 0.122], LEAN), egg([0, 1.29, -0.125], [0.175, 0.2, 0.128], LEAN), egg([0, 1.4, -0.085], [0.155, 0.085, 0.1], LEAN));
  const shoulders = both(blend(0.05, bone([0.03, 1.455, -0.06], 0.062, [0.155, 1.432, -0.05], 0.062), bone([0.155, 1.432, -0.05], 0.062, [0.192, 1.37, -0.03], 0.054)));
  const collar = bone([0, 1.46, -0.055], 0.068, [0, 1.515, -0.03], 0.06), hem = egg([0, 1.025, -0.225], [0.187, 0.07, 0.15], LEAN);
  return (x, y, z) => {
    let d = melt(trunk(x, y, z), shoulders(x, y, z), 0.06);
    d = melt(d, hem(x, y, z), 0.03);
    d = melt(d, Math.max(collar(x, y, z), (y - 1.527) * 0.93 + (z + 0.03) * 0.33), 0.03);
    d = Math.max(d, 0.98 - y + (z + 0.2) * 0.3);
    const calm = Math.max(0, Math.min(1, (y - 1.02) / 0.1)); // an even hem, or the thighs would cut it ragged
    return d + calm * (0.012 * noise(x * 7 + 5, y * 19 + Math.abs(x) * 14, z * 7) + 0.012 * noise(x * 13, y * 42 - z * 20, z * 13));
  };
})();

/** Winter: a scarf, wound around the collar, one end in front. */
export function buildScarf(): THREE.BufferGeometry {
  const end = bone([0.035, 1.475, 0.045], 0.03, [0.05, 1.33, 0.05], 0.034);
  return cast((x, y, z) => melt(Math.hypot(Math.hypot(x, z + 0.04) - 0.07, (y - 1.505 - (z + 0.04) * 0.25) * 0.8) - 0.031, Math.max(end(x, y, z), 1.32 - y), 0.015) + 0.006 * noise(x * 30, y * 60, z * 30), [-0.13, 1.29, -0.17], [0.13, 1.57, 0.11], 0.0075, { color: 0x9c2f2b, rough: 0.92, kind: KIND.cloth }, () => {}, 0.02);
}

/** Jacket, trousers' seat and backpack: everything that moves with the trunk. */
export function* buildTrunk(): Generator<void, THREE.BufferGeometry> {
  const jacket = yield* casting((x, y, z) => carve(torso(x, y, z), bone([0, 1.5, -0.045], 0.05, [0, 1.56, -0.01], 0.054)(x, y, z), 0.008), [-0.27, 0.92, -0.42], [0.27, 1.57, 0.12], 0.013, { color: JACKET, rough: 0.72, kind: KIND.cloth }, (x, y, z, c, f) => {
    f[1] = z > -0.1 + (y - 1.3) * 0.37 ? x * 10 : (Math.abs(x) - 0.1) * 10; // zip ahead, two seams behind
    if (y < 1.012 + (z + 0.2) * 0.3) c.setHex(CUFF);
  }, 0.05);
  const hips = blend(0.05, egg([0.072, 1.0, -0.262], [0.092, 0.088, 0.105]), egg([-0.072, 1.0, -0.262], [0.092, 0.088, 0.105]), egg([0, 1.045, -0.21], [0.142, 0.08, 0.11], LEAN), both(bone([0.086, 1.012, -0.215], 0.084, [0.09, 1.01, -0.17], 0.08)));
  const seat = yield* casting((x, y, z) => hips(x, y, z) + 0.006 * noise(x * 22, y * 30, z * 22), [-0.2, 0.88, -0.4], [0.2, 1.15, -0.04], 0.013, { color: TROUSERS, rough: 0.86, kind: KIND.cloth, amount: 0.7 }, (x, _y, _z, _c, f) => { f[1] = x * 10; }, 0.04);
  // Backpack with a rolled top, hanging from two straps that follow the jacket.
  const lean = LEAN - 0.06, at = (y: number, z: number): Vec => [0, 1.26 + y * Math.cos(lean) - z * Math.sin(lean), -0.325 + y * Math.sin(lean) + z * Math.cos(lean)];
  const main = blend(0.05, pad(at(-0.01, 0), [0.142, 0.2, 0.078], 0.055, lean), egg(at(-0.09, -0.035), [0.132, 0.12, 0.08], lean)), roll = bone([-0.105, ...at(0.215, 0.0).slice(1)] as Vec, 0.03, [0.105, ...at(0.215, 0.0).slice(1)] as Vec, 0.03);
  const pouch = pad(at(-0.085, -0.092), [0.1, 0.085, 0.03], 0.026, lean);
  const pack: Field = (x, y, z) => {
    let d = melt(main(x, y, z), roll(x, y, z), 0.022); d = melt(d, pouch(x, y, z), 0.01);
    return d + 0.012 * noise(x * 9, y * 16, z * 9 + 4) + 0.006 * noise(x * 24 + y * 9, y * 32, z * 24);
  };
  const lo: Vec = [-0.19, 0.98, -0.52], hi: Vec = [0.19, 1.56, -0.13];
  const bag = yield* casting(pack, lo, hi, 0.0115, { color: PACK, rough: 0.66, kind: KIND.cloth, amount: 0.8 }, (x, _y, _z, _c, f) => { f[1] = (Math.abs(x) - 0.128) * 10; }, 0.035);
  // Webbing lies on the cloth: the same shape a little larger, cut to bands.
  const web: Look = { color: 0x1d1f22, rough: 0.8, kind: KIND.cloth, amount: 0.15 }, free = (_x: number, _y: number, _z: number, _c: THREE.Color, f: number[]) => { f[1] = 1; };
  const bands = yield* casting((x, y, z) => Math.max(pack(x, y, z) - 0.004, Math.abs(Math.abs(x) - 0.072) - 0.011, z + 0.26 - (y - 1.26) * 0.3), lo, hi, 0.0075, web, free, 0.01);
  const shine = yield* casting((x, y, z) => Math.max(pouch(x, y, z) - 0.006, Math.abs(y - 1.2 + (z + 0.4) * 0.1) - 0.009, z + 0.36), lo, hi, 0.006, { color: 0xd9dcda, rough: 0.3 }, undefined, 0.004);
  const buckles = [1, -1].map(s => dress(place(new THREE.BoxGeometry(0.03, 0.026, 0.01), [s * 0.072, ...at(0.135, -0.088).slice(1)] as Vec, [lean, 0, 0]), { color: 0x101112, rough: 0.35 }));
  const strap = yield* casting((x, y, z) => {
    const a = Math.abs(x), front = z - (-0.09 + (y - 1.3) * 0.37), mid = 0.098 + Math.max(0, 1.36 - y) * 0.3 * (front > 0 ? 1 : 0);
    return Math.max(torso(x, y, z) - 0.0105, -torso(x, y, z) - 0.005, Math.abs(a - mid) - 0.021, 1.2 - y, y < 1.36 ? -front - 0.03 : -1);
  }, [-0.22, 1.13, -0.25], [0.22, 1.54, 0.11], 0.0075, web, free, 0.01);
  // Stand-up collar, open towards the chin.
  const collar = place(turned([[0.08, -0.04], [0.0745, -0.015], [0.0705, 0.012], [0.0695, 0.021], [0.0665, 0.0235], [0.0635, 0.021], [0.063, -0.03]], { color: JACKET, rough: 0.72, kind: KIND.cloth, amount: 0.4 }, 36), [0, 1.507, -0.036], [0.3, 0, 0]);
  for (let i = 0, f = collar.getAttribute('finish'), p = collar.getAttribute('position'); i < f.count; i++) f.setY(i, p.getZ(i) > 0 ? p.getX(i) * 10 : 1);
  // The seat of somebody sitting comes first: who stands draws only what follows from `seat` on. Backpack and straps come last: whoever wears something else on their back stops at `bag`.
  const all = join(seat, jacket, collar, bag, bands, shine, ...buckles, strap); all.userData.seat = corners(seat); all.userData.bag = corners(seat) + corners(jacket) + corners(collar); return all;
}

/** Head, hair and helmet around the pivot at the base of the neck. */
export function* buildHead(): Generator<void, THREE.BufferGeometry> {
  const skull = egg([0, 0.215, 0.058], [0.074, 0.092, 0.094]), socket = both(ball(0.031, 0.199, 0.157, 0.0155));
  const solid = blend(0.03, skull, egg([0, 0.155, 0.088], [0.057, 0.066, 0.066]), ball(0, 0.107, 0.127, 0.02), both(ball(0.034, 0.167, 0.12, 0.026)), both(bone([0.052, 0.14, 0.07], 0.02, [0.03, 0.112, 0.11], 0.018)));
  const detail = blend(0.012, both(bone([0.012, 0.214, 0.147], 0.0085, [0.044, 0.215, 0.13], 0.008)), bone([0, 0.203, 0.15], 0.0075, [0, 0.1675, 0.169], 0.0092), both(ball(0.0105, 0.164, 0.161, 0.0078)));
  const lips = blend(0.004, both(bone([0.004, 0.1395, 0.1505], 0.0042, [0.0235, 0.1375, 0.1395], 0.0022)), both(bone([0, 0.1325, 0.149], 0.0046, [0.0195, 0.135, 0.1415], 0.0022)));
  const ears = both((x, y, z) => carve(egg([0.0785, 0.19, 0.05], [0.0105, 0.031, 0.019], -0.15)(x, y, z), ball(0.09, 0.189, 0.057, 0.0085)(x, y, z), 0.008));
  const neck = blend(0.02, bone([0, -0.02, -0.005], 0.052, [0, 0.11, 0.043], 0.049), both(bone([0.02, 0.0, 0.03], 0.012, [0.05, 0.13, 0.05], 0.014)));
  const lids = (x: number, y: number, z: number) => Math.max(both(ball(0.031, 0.1985, 0.1405, 0.0148))(x, y, z), -Math.max(0.193 - y, y - 0.2006 + 1.6 * Math.max(0, Math.abs(x) - 0.031) ** 1.2) * 1 - 0.0);
  const face = yield* casting((x, y, z) => {
    let d = melt(solid(x, y, z), neck(x, y, z), 0.028); if (y < 0.08) return d;
    if (z > 0.095) { d = carve(d, socket(x, y, z), 0.014); d = melt(d, detail(x, y, z), 0.012); d = melt(d, lids(x, y, z), 0.004); d = melt(d, lips(x, y, z), 0.006); }
    return Math.abs(x) > 0.05 && z < 0.09 ? melt(d, ears(x, y, z), 0.008) : d;
  }, [-0.1, -0.06, -0.08], [0.1, 0.32, 0.2], 0.0038, { color: SKIN, rough: 0.55, kind: KIND.skin, amount: 0 }, (x, y, z, c, f) => {
    f[1] = 0; const a = Math.abs(x);
    c.lerp(new THREE.Color(0xc46a55), 0.35 * Math.exp(-(((a - 0.042) / 0.02) ** 2) - (((y - 0.165) / 0.02) ** 2)) + 0.12 * Math.exp(-(((y - 0.165) / 0.012) ** 2) - ((a / 0.014) ** 2)) * (z > 0.14 ? 1 : 0));
    const lip = 1 - (a / 0.0235) ** 2, dy = y - 0.1362;
    if (z > 0.11 && lip > 0) c.lerp(new THREE.Color(0xa14a42), Math.abs(dy) < 0.0011 ? 0.8 : dy < 0.0065 * lip && dy > -0.0075 * lip ? 0.42 : 0);
    const brow = Math.abs(y - 0.2195 + (a - 0.034) ** 2 * 9) / (0.0042 - Math.max(0, a - 0.03) * 0.09);
    if (z > 0.1 && a > 0.013 && a < 0.053) c.lerp(new THREE.Color(HAIR), 0.75 * (1 - THREE.MathUtils.smoothstep(brow, 0.6, 1.1)));
    if (z > 0.12 && y > 0.197 && y < 0.2045 && Math.abs(a - 0.031) < 0.0125 && Math.abs(y - 0.2006 + 1.6 * Math.max(0, a - 0.031) ** 1.2) < 0.0016) c.lerp(new THREE.Color(0x2a1a14), 0.7);
  }, 0.02);
  const eye = (s: number) => { const g = dress(new THREE.SphereGeometry(0.0134, 20, 16).rotateX(Math.PI / 2), { color: 0xd2cbc3, rough: 0.15 }), p = g.getAttribute('position'), c = g.getAttribute('color'); for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); if (p.getZ(i) > 0 && r < 0.0069) r < 0.0032 ? c.setXYZ(i, 0.005, 0.005, 0.005) : c.setXYZ(i, 0.09, 0.05, 0.025); } return place(g, [s * 0.031, 0.1985, 0.1405], [0.03, -s * 0.03, 0]); };
  // Hair to the collar, tucked behind the ears.
  const mop = blend(0.03, egg([0, 0.2, 0.042], [0.084, 0.098, 0.1]), egg([0, 0.12, -0.012], [0.066, 0.082, 0.05]));
  const hair = yield* casting((x, y, z) => { const a = Math.abs(x), front = z - 0.062 + Math.max(0, y - 0.2) * -0.55 + Math.max(0, 0.19 - y) * 0.5;
    return carve(Math.max(mop(x, y, z) + 0.01 * noise(x * 46, y * 10, z * 46), front, 0.045 - y + a * 0.25), solid(x, y, z) - 0.001, 0.003); }, [-0.11, 0.02, -0.09], [0.11, 0.31, 0.16], 0.0075, { color: HAIR, rough: 0.5, kind: KIND.hair }, undefined, 0.03);
  // Helmet: a shell with a rim that is higher ahead, slots from front to back, dark foam inside.
  const outer = egg([0, 0.222, 0.05], [0.097, 0.104, 0.132], 0.08), inner = egg([0, 0.214, 0.05], [0.083, 0.09, 0.116], 0.08), rim = (y: number, z: number) => 0.224 + z * 0.1 - Math.max(0, -z) * 0.25 - y;
  const slots = ([[0, 0.012], [0.034, 0.05], [0.064, 0.09]] as const).flatMap(([x, dip]) => [[-0.055, 0.02], [0.052, 0.125]].map(([a, b]) => both(egg([x, 0.322 - dip * 0.62 - ((a + b) / 2 - 0.05) ** 2 * 3.2, (a + b) / 2], [x ? 0.0085 : 0.0095, 0.05, (b - a) / 2 + 0.004]))));
  const box: [Vec, Vec] = [[-0.115, 0.18, -0.1], [0.115, 0.34, 0.2]];
  const shell = yield* casting((x, y, z) => { let d = Math.max(outer(x, y, z), -inner(x, y, z)); d = carve(d, -rim(y, z), 0.008); for (const s of slots) d = carve(d, s(x, y, z), 0.005); return d; }, ...box, 0.0054, { color: 0xeeebe3, rough: 0.28 }, undefined, 0.018);
  const foam = yield* casting((x, y, z) => Math.max(outer(x, y, z) + 0.008, -inner(x, y, z), rim(y, z) + 0.004), ...box, 0.0085, { color: 0x1b1c1e, rough: 0.9 }, undefined, 0.02);
  // Straps lie on the skin: one loop from the temples under the chin, one from behind the ear to it.
  const under = blend(0.02, solid, neck), band = (y: number, z: number, [ay, az]: number[], [by, bz]: number[]) => { const l = Math.hypot(by - ay, bz - az); return ((y - ay) * (bz - az) - (z - az) * (by - ay)) / l; };
  const straps = yield* casting((x, y, z) => {
    const front = Math.max(Math.abs(band(y, z, [0.25, 0.098], [0.1, 0.082])) - 0.0065, z - 0.125), rear = Math.max(Math.abs(band(y, z, [0.25, -0.02], [0.135, 0.084])) - 0.006, z - 0.088, 0.13 - y);
    return Math.max(under(x, y, z) - 0.0035, -under(x, y, z) - 0.004, Math.min(front, rear), y - 0.25, 0.075 - y);
  }, [-0.1, 0.06, -0.05], [0.1, 0.26, 0.14], 0.0042, { color: 0x17181a, rough: 0.8 }, undefined, 0.008);
  const dial = place(dress(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16), { color: 0x222426, rough: 0.5 }), [0, 0.196, -0.062], [Math.PI / 2 - 0.2, 0, 0]);
  return join(face, eye(1), eye(-1), hair, shell, foam, straps, dial);
}

/** Left shoe on its pedal, around the axle of the pedal. */
export function buildShoe(): THREE.BufferGeometry {
  const last = (y: number, r: number) => blend(0.03, bone([-0.004, y, 0.058], 0.036 * r, [0.004, y, -0.02], 0.041 * r), bone([0.004, y, -0.02], 0.041 * r, [0, y, -0.15], 0.031 * r));
  const upper = blend(0.03, last(0.044, 0.94), bone([0, 0.064, 0.01], 0.024, [0, 0.098, -0.105], 0.034), bone([0, 0.06, -0.155], 0.031, [0, 0.112, -0.132], 0.041));
  const body = cast((x, y, z) => Math.max(carve(Math.max(upper(x, y, z), y - 0.122 + z * 0.02), bone([0, 0.11, -0.128], 0.034, [0, 0.16, -0.125], 0.036)(x, y, z), 0.006), 0.026 - y), [-0.06, 0.005, -0.21], [0.06, 0.15, 0.11], 0.0062, { color: 0x4a4038, rough: 0.7, kind: KIND.cloth, amount: 0.25 }, (x, y, z, c, f) => { f[1] = 1; if (z > 0.045 && y < 0.06) c.setHex(0x3a322c); if (Math.abs(x) < 0.014 && z > -0.075 && z < 0.03 && y > 0.07) c.setHex(0x2a2622); }, 0.02);
  const sole = cast((x, y, z) => Math.max(last(0.03, 1.09)(x, 0.03, z), Math.abs(y - 0.0245 - Math.max(0, z - 0.03) * 0.12) - 0.0115), [-0.07, 0.0, -0.21], [0.07, 0.055, 0.12], 0.0058, { color: 0xddd8cc, rough: 0.75 }, undefined, 0.01);
  const laces = [0, 1, 2, 3].map(i => sweep([[-0.016, 0.0815 + i * 0.0085, 0.008 - i * 0.021], [0, 0.0885 + i * 0.0085, 0.012 - i * 0.021], [0.016, 0.0815 + i * 0.0085, 0.008 - i * 0.021]], 0.0024, { color: 0xd8d2c4, rough: 0.9 }, { steps: 6, sides: 6 }));
  const black: Look = { color: 0x1a1b1c, rough: 0.7 }, pedal = join(dress(place(new THREE.BoxGeometry(0.09, 0.02, 0.018), [0, 0, 0.034]), black), dress(place(new THREE.BoxGeometry(0.09, 0.02, 0.018), [0, 0, -0.034]), black), dress(place(new THREE.BoxGeometry(0.012, 0.016, 0.07), [0.039, 0, 0]), black), dress(place(new THREE.BoxGeometry(0.012, 0.016, 0.07), [-0.039, 0, 0]), black),
    dress(place(new THREE.BoxGeometry(0.05, 0.012, 0.004), [0, 0, 0.0445]), { color: 0xe08a1a, rough: 0.2 }), dress(place(new THREE.BoxGeometry(0.05, 0.012, 0.004), [0, 0, -0.0445]), { color: 0xe08a1a, rough: 0.2 }), sweep([[-0.045, 0, 0], [0.045, 0, 0]], 0.0065, { color: 0x8f9498, rough: 0.35, metal: 0.9 }, { sides: 8 }));
  const shoe = join(body, sole, ...laces), all = join(shoe, pedal); all.userData.pedal = corners(shoe); return all;
}

/** One ring of a limb: place (0..1 upper, 1..2 lower), half width, reach to the outside and inside of the bend, colour, kind. */
type Ring = [u: number, side: number, out: number, inn: number, color: number, kind: number];
const cloth = KIND.cloth;
const ARM: Ring[] = [[0, 0.056, 0.056, 0.056, JACKET, cloth], [0.35, 0.053, 0.054, 0.052, JACKET, cloth], [0.8, 0.047, 0.049, 0.046, JACKET, cloth], [1, 0.0475, 0.053, 0.044, JACKET, cloth], [1.25, 0.049, 0.05, 0.048, JACKET, cloth], [1.6, 0.044, 0.043, 0.043, JACKET, cloth], [1.8, 0.0415, 0.0395, 0.0405, JACKET, cloth], [1.84, 0.039, 0.036, 0.037, JACKET, cloth],
  [1.842, 0.036, 0.0325, 0.0335, CUFF, KIND.knit], [1.86, 0.0362, 0.0325, 0.0335, CUFF, KIND.knit], [1.98, 0.0325, 0.0288, 0.0292, CUFF, KIND.knit], [2, 0.031, 0.0272, 0.0276, CUFF, KIND.knit], [1.995, 0.0275, 0.0235, 0.024, 0x0c2f29, KIND.knit], [1.93, 0.027, 0.023, 0.0235, 0x0c2f29, KIND.knit]];
const LEG: Ring[] = [[0, 0.076, 0.074, 0.08, TROUSERS, cloth], [0.18, 0.083, 0.081, 0.086, TROUSERS, cloth], [0.35, 0.083, 0.083, 0.085, TROUSERS, cloth], [0.8, 0.066, 0.067, 0.066, TROUSERS, cloth], [1, 0.061, 0.066, 0.058, TROUSERS, cloth], [1.3, 0.059, 0.055, 0.067, TROUSERS, cloth], [1.6, 0.054, 0.05, 0.059, TROUSERS, cloth], [1.84, 0.051, 0.05, 0.052, TROUSERS, cloth], [1.85, 0.0485, 0.048, 0.049, TROUSERS, cloth],
  [1.845, 0.045, 0.045, 0.046, 0x10131c, cloth], [1.8, 0.04, 0.04, 0.041, 0x10131c, cloth], [1.801, 0.037, 0.037, 0.04, 0xb9b4a6, KIND.knit], [2, 0.034, 0.034, 0.037, 0xb9b4a6, KIND.knit], [2.08, 0.033, 0.033, 0.036, 0xb9b4a6, KIND.knit]];

/** Arms and legs as bent tubes: recomputed whenever the rider moves, so that elbows, knees and folds stay round. */
export class Limbs {
  readonly geometry: THREE.BufferGeometry;
  private pos: Float32Array; private nor: Float32Array; private parts: { first: number; rings: number[][]; fold: Float32Array; sides: number; round: number[] }[] = [];

  constructor() {
    const color: number[] = [], finish: number[] = [], at: number[] = [], index: number[] = []; let first = 0;
    const c = new THREE.Color();
    [ARM, ARM, LEG, LEG].forEach((table, limb) => {
      const sides = limb < 2 ? 28 : 22, rings: number[][] = [], kinds: number[][] = [], length = limb < 2 ? UPPER : THIGH;
      // Dense rings between the given ones; where the colour changes, the two rings already lie together.
      table.forEach((r, i) => {
        const q = table[i - 1];
        if (q && r[0] > q[0]) { const n = Math.ceil((r[0] - q[0]) / (limb < 2 ? 0.036 : 0.05)); for (let k = 1; k < n; k++) { const t = k / n, s = t * t * (3 - 2 * t); rings.push([q[0] + (r[0] - q[0]) * t, ...[1, 2, 3].map(j => q[j] + (r[j] - q[j]) * s)]); kinds.push([r[4], r[5]]); } }
        rings.push(r.slice(0, 4)); kinds.push([r[4], r[5]]);
      });
      const fold = new Float32Array(rings.length * (sides + 1) * 2);
      rings.forEach(([u, side], i) => {
        c.setHex(kinds[i][0]);
        for (let k = 0; k <= sides; k++) {
          const a = k / sides * Math.PI * 2, n = i * (sides + 1) + k, x = Math.cos(a), y = Math.sin(a), v = u * length, wool = kinds[i][1] === KIND.knit ? 0 : 1, loose = side * wool * (limb < 2 ? 1 : Math.min(1, u * 2.5));
          // Loose cloth: long twisted folds all over, pushed-up rings before the cuff, and creases inside the bend.
          const low = Math.exp(-(((u - 1.72) / 0.13) ** 2)), bend = Math.exp(-(((u - 1) / 0.2) ** 2)), wave = v * 62 + noise(x * 1.7 + limb * 7, y * 1.7, v * 9) * 7;
          fold[n * 2] = loose * (0.2 * noise(x * 1.6 + limb * 5, y * 1.6 + v * 14, v * 21) + 0.075 * low * Math.sin(v * 190 + noise(x * 2, y * 2, v * 12 + limb) * 6));
          fold[n * 2 + 1] = loose * bend * (0.115 * Math.sin(wave * 1.7) * Math.max(0, 0.35 - x) + 0.05 * Math.sin(wave * 0.8) * Math.abs(y));
          color.push(c.r, c.g, c.b); at.push(k / sides * side * 6.28 + limb, v, 0);
          finish.push(0.76, kinds[i][1] === cloth ? Math.max(-3, Math.min(3, (k / sides - 0.5) * side * 62.8)) : 0, kinds[i][1], limb < 2 ? 0.8 : 0.7);
          if (i && k) { const e = first + n, f = e - sides - 1; index.push(f - 1, f, e - 1, e - 1, f, e); }
        }
      });
      this.parts.push({ first, rings, fold, sides, round: Array.from({ length: sides + 1 }, (_, k) => [Math.cos(k / sides * Math.PI * 2), Math.sin(k / sides * Math.PI * 2)]).flat() }); first += rings.length * (sides + 1);
    });
    this.pos = new Float32Array(first * 3); this.nor = new Float32Array(first * 3);
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setAttribute('finish', new THREE.Float32BufferAttribute(finish, 4)); g.setAttribute('grainAt', new THREE.Float32BufferAttribute(at, 3));
    g.setIndex(index);
  }

  private t = new THREE.Vector3(); private o = new THREE.Vector3(); private n = new THREE.Vector3(); private c = new THREE.Vector3(); private e = new THREE.Vector3(); private f = new THREE.Vector3();

  /** Limb 0, 1 arms and 2, 3 legs from `a` over the joint `j` to `b`. */
  bend(limb: number, a: THREE.Vector3, j: THREE.Vector3, b: THREE.Vector3) {
    const { first, rings, fold, sides, round } = this.parts[limb], { t, o, n, c, e, f, pos, nor } = this, w = sides + 1;
    e.subVectors(j, a); f.subVectors(b, j); const la = e.length(), lb = f.length(); e.divideScalar(la); f.divideScalar(lb);
    n.crossVectors(e, f); if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize();
    const crook = Math.acos(THREE.MathUtils.clamp(e.dot(f), -1, 1)), r = 0.045 + 0.02 * crook;
    rings.forEach(([u, side, out, inn], i) => {
      const s = u < 1 ? (u - 1) * la : (u - 1) * lb; // way from the joint
      if (s < -r) { t.copy(e); c.copy(j).addScaledVector(e, s); } else if (s > r) { t.copy(f); c.copy(j).addScaledVector(f, s); }
      else { const k = (s / r + 1) / 2; t.copy(e).lerp(f, k).normalize(); c.copy(j).addScaledVector(e, -r * (1 - k) * (1 - k)).addScaledVector(f, r * k * k); }
      o.crossVectors(t, n); // away from the inside of the bend
      for (let k = 0; k <= sides; k++) {
        const x = round[k * 2], y = -round[k * 2 + 1], q = i * w + k, d = fold[q * 2] + fold[q * 2 + 1] * crook, p = (first + q) * 3;
        const ro = (x > 0 ? out : inn) + d, rs = side + d;
        pos[p] = c.x + o.x * x * ro + n.x * y * rs; pos[p + 1] = c.y + o.y * x * ro + n.y * y * rs; pos[p + 2] = c.z + o.z * x * ro + n.z * y * rs;
      }
    });
    // Normals from the neighbours on the tube.
    const last = rings.length - 1;
    for (let i = 0; i <= last; i++) for (let k = 0; k <= sides; k++) {
      const p = first + i * w, l = (p + (k ? k - 1 : sides - 1)) * 3, h = (p + (k < sides ? k + 1 : 1)) * 3, up = (first + Math.max(0, i - 1) * w + k) * 3, dn = (first + Math.min(last, i + 1) * w + k) * 3;
      const ax = pos[h] - pos[l], ay = pos[h + 1] - pos[l + 1], az = pos[h + 2] - pos[l + 2], bx = pos[dn] - pos[up], by = pos[dn + 1] - pos[up + 1], bz = pos[dn + 2] - pos[up + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = Math.sqrt(x * x + y * y + z * z) || 1, q = (p + k) * 3;
      nor[q] = x / m; nor[q + 1] = y / m; nor[q + 2] = z / m;
    }
  }

  done() { this.geometry.getAttribute('position').needsUpdate = true; this.geometry.getAttribute('normal').needsUpdate = true; }
}
