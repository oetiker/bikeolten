import * as THREE from 'three';
import { type Field, KIND, type Look, type Vec, blend, bone, carve, casting, corners, dress, egg, join, melt, mirror, noise, place, sweep, turned } from './sculpt';

/**
 * Hands round the grips, brake levers and bell. Everything is built in the frame of the left hand: origin on the axis of the
 * grip, x outwards along it, y up, z ahead. Two further poses are stored as morph targets: 0 fingers on the pulled brake
 * levers, 1 the thumb on the bell.
 */
export const GRIP = { at: [0.272, 1.07, 0.355] as Vec, yaw: 0.27, radius: 0.0172 };
/** Where the sleeve ends, in the frame of the left hand. */
export const WRIST: Vec = [0.001, 0.034, -0.108];
export const SKIN = 0xcd9a7d;

type Chain = { rest: Vec[]; r: number[]; long?: number[]; brake?: Vec[]; ring?: Vec[] };
const finger = (x: number, lean: number, size: number, r: number, brake = false): Chain => {
  const at = (y: number, z: number, k: number): Vec => [x + lean * k, y * size, z * size];
  return { rest: [at(0.034, -0.012, 0), at(0.016, 0.031, 0.5), at(-0.015, 0.0325, 0.9), at(-0.031, 0.014, 1)], r: [r * 1.1, r, r * 0.92, r * 0.78],
    brake: brake ? [at(0.034, -0.012, 0), at(0.034, 0.0345, 0.5), at(0.014, 0.059, 0.9), at(-0.01, 0.0655, 1)] : undefined };
};
const FINGERS: Chain[] = [
  finger(-0.0315, -0.001, 1, 0.0094, true), finger(-0.0105, 0, 1.04, 0.0097, true), finger(0.0103, 0.0005, 1.01, 0.0092), finger(0.0295, 0.001, 0.93, 0.0081),
  { rest: [[-0.042, -0.002, -0.034], [-0.05, -0.026, -0.011], [-0.047, -0.028, 0.017]], r: [0.0122, 0.0104, 0.0086],
    ring: [[-0.046, 0.004, -0.03], [-0.064, 0.019, -0.006], [-0.085, 0.025, 0.012]] },
];

const V = (v: Vec) => new THREE.Vector3(...v);
for (const c of FINGERS) c.long = c.rest.slice(1).map((v, i) => V(v).distanceTo(V(c.rest[i])));
/** Position along a finger: distance to its skin, length from the first joint (negative before it), nearest joint. */
function along(c: Chain, x: number, y: number, z: number) {
  let best = Infinity, s = 0, run = 0, joint = Infinity;
  for (let i = 0; i + 1 < c.rest.length; i++) {
    const [ax, ay, az] = c.rest[i], [bx, by, bz] = c.rest[i + 1], dx = bx - ax, dy = by - ay, dz = bz - az, l = c.long![i];
    const raw = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l, t = Math.max(0, Math.min(l, raw));
    const d = Math.sqrt((x - ax - dx * t / l) ** 2 + (y - ay - dy * t / l) ** 2 + (z - az - dz * t / l) ** 2) - (c.r[i] + (c.r[i + 1] - c.r[i]) * t / l);
    if (d < best) { best = d; s = run + (i ? t : Math.min(l, raw)); }
    run += l;
  }
  run = 0;
  for (let i = 0; i < c.rest.length - 1; i++) { if (i) joint = Math.min(joint, Math.abs(s - run)); run += c.long![i]; }
  return { d: best, s, joint, length: run };
}

/** Moves a point of the resting hand along with the bones of another pose. */
function follow(c: Chain, pose: Vec[], s: number, p: THREE.Vector3, n: THREE.Vector3) {
  const out = new THREE.Vector3(), turn = new THREE.Vector3(); let run = 0, total = 0;
  const count = c.rest.length - 1, len = c.long!;
  const add = (w: number, q: THREE.Vector3, m: THREE.Vector3) => { if (w > 0) { out.addScaledVector(q, w); turn.addScaledVector(m, w); total += w; } };
  const near = 0.007, before = 1 - THREE.MathUtils.smoothstep(s, -near * 1.6, near * 1.2);
  add(before, p, n);
  for (let i = 0; i < count; i++) {
    const w = (i ? THREE.MathUtils.smoothstep(s, run - near, run + near) : 1 - before) * (i < count - 1 ? 1 - THREE.MathUtils.smoothstep(s, run + len[i] - near, run + len[i] + near) : 1);
    if (w > 0) {
      const a = V(c.rest[i]), q = new THREE.Quaternion().setFromUnitVectors(V(c.rest[i + 1]).sub(a).normalize(), V(pose[i + 1]).sub(V(pose[i])).normalize());
      add(w, p.clone().sub(a).applyQuaternion(q).add(V(pose[i])), n.clone().applyQuaternion(q));
    }
    run += len[i];
  }
  p.copy(out).multiplyScalar(1 / total); n.copy(turn).normalize();
}

function* hand(cell: number): Generator<void, THREE.BufferGeometry> {
  const four = FINGERS.slice(0, 4), wrist = [-0.012, -0.004, 0.005, 0.012];
  const bones = FINGERS.map(({ rest, r }): Field => { const parts = rest.slice(1).map((v, i) => bone(rest[i], r[i], v, r[i + 1])); return (x, y, z) => { let d = 1; for (const p of parts) d = Math.min(d, p(x, y, z)); return d; }; });
  // Back of the hand: one bone to each knuckle, the ball of the thumb and the heel of the hand below.
  const back = blend(0.0085, ...four.map((c, i) => bone([wrist[i], 0.0285, -0.078], 0.0125, [c.rest[0][0], c.rest[0][1] - 0.001, c.rest[0][2] - 0.002], c.r[0] * 1.0)), ...four.map(c => egg([c.rest[0][0], c.rest[0][1] + 0.002, c.rest[0][2]], [c.r[0] * 0.92, c.r[0] * 1.02, c.r[0] * 1.15])));
  const heel = blend(0.014, bone([-0.012, 0.018, -0.07], 0.0145, [-0.04, -0.001, -0.036], 0.0135), bone([0.014, 0.018, -0.07], 0.014, [0.027, 0.012, -0.028], 0.0125), egg([0, 0.02, -0.045], [0.034, 0.013, 0.034]));
  const arm = blend(0.014, bone([-0.0095, 0.03, -0.07], 0.0165, [-0.0095, 0.034, -0.102], 0.018), bone([0.0095, 0.03, -0.07], 0.016, [0.0095, 0.034, -0.102], 0.018), bone([0.017, 0.037, -0.093], 0.007, [0.017, 0.037, -0.1], 0.007));
  const palm = blend(0.013, back, heel, arm);
  const field = (x: number, y: number, z: number) => {
    // A thin gap stays between neighbouring fingers, also where they touch.
    let a = 1, b = 1;
    for (let i = 0; i < 4; i++) { const d = bones[i](x, y, z); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    const fingers = Math.max(a, (a - b) / 2 + 0.0011);
    let d = melt(palm(x, y, z), fingers, 0.0055);
    d = melt(d, bones[4](x, y, z), 0.011);
    return carve(d, Math.sqrt(y * y + z * z) - GRIP.radius, 0.002); // pressed against the grip
  };
  const red = new THREE.Color(0xc06a52), pale = new THREE.Color(0xe9b79d), nailTip = new THREE.Color(0xf0dccb);
  const g = yield* casting(field, [-0.068, -0.044, -0.158], [0.048, 0.052, 0.05], cell, { color: SKIN, rough: 0.56, kind: KIND.skin, amount: 0 }, (x, y, z, color, f) => {
    let best = Infinity, which = 0, hit = along(FINGERS[0], x, y, z);
    FINGERS.forEach((c, i) => { const a = along(c, x, y, z); if (a.d < best) { best = a.d; which = i; hit = a; } });
    const { s, joint, length } = hit, onFinger = s > -0.004 ? 1 - THREE.MathUtils.smoothstep(best, 0.001, 0.004) : 0;
    const outside = THREE.MathUtils.smoothstep(Math.hypot(y, z), 0.03, 0.038);
    f[1] = s * 10; f[3] = onFinger * outside * Math.exp(-((joint / 0.0055) ** 2));
    const knuckle = Math.exp(-((s / 0.009) ** 2)) * (1 - THREE.MathUtils.smoothstep(best, 0.001, 0.005)) * (which < 4 ? 1 : 0.4);
    color.lerp(red, 0.34 * Math.max(knuckle, onFinger * Math.exp(-((joint / 0.007) ** 2))) + 0.16 * onFinger * THREE.MathUtils.smoothstep(s, length - 0.018, length));
    color.lerp(pale, 0.22 * Math.max(0, noise(x * 60, y * 60, z * 60) + 0.1));
    // Nails lie on the far side of the last bone, seen from the grip.
    const c = FINGERS[which], tip = c.rest[c.rest.length - 1], last = c.rest[c.rest.length - 2], mid = V(tip).lerp(V(last), 0.12), wide = Math.abs(x - mid.x);
    const dir = V(tip).sub(V(last)).normalize(), rel = new THREE.Vector3(x, y, z).sub(mid), run = rel.dot(dir), up = rel.addScaledVector(dir, -run).setX(0).dot(new THREE.Vector3(0, mid.y, mid.z).normalize());
    if (up > c.r[c.r.length - 1] * 0.55 && wide < 0.0056 && run > -0.0055 && run < 0.0085) { color.lerp(run > 0.006 ? nailTip : pale, 0.75); f[0] = 0.28; f[3] = 0; }
  }, 0.012);
  yield;
  return morph(g, (p, n, pose) => {
    let best = Infinity, which = 0, s = 0;
    FINGERS.forEach((c, i) => { const a = along(c, p.x, p.y, p.z); if (a.d < best) { best = a.d; which = i; s = a.s; } });
    const c = FINGERS[which], to = pose ? c.ring : c.brake;
    if (to) follow(c, to, s, p, n);
  });
}

/** Stores where every vertex goes in the two poses. */
function morph(g: THREE.BufferGeometry, move: (p: THREE.Vector3, n: THREE.Vector3, pose: number) => void) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const dp = [0, 1].map(() => new Float32Array(pos.count * 3)), dn = [0, 1].map(() => new Float32Array(pos.count * 3));
  for (const pose of [0, 1]) for (let i = 0; i < pos.count; i++) {
    p.copy(a.fromBufferAttribute(pos, i)); n.copy(b.fromBufferAttribute(nor, i)); move(p, n, pose);
    p.sub(a).toArray(dp[pose], i * 3); n.sub(b).toArray(dn[pose], i * 3);
  }
  g.morphAttributes = { position: dp.map(v => new THREE.BufferAttribute(v, 3)), normal: dn.map(v => new THREE.BufferAttribute(v, 3)) };
  g.morphTargetsRelative = true;
  return g;
}

/** Turns a part with its poses into the frame of the bike; the right side is the mirror image and does not ring the bell. */
function settle(g: THREE.BufferGeometry, right: boolean) {
  const turn = new THREE.Matrix4().makeRotationY(GRIP.yaw), all = [g.getAttribute('position'), g.getAttribute('normal'), ...g.morphAttributes.position!, ...g.morphAttributes.normal!] as THREE.BufferAttribute[];
  const v = new THREE.Vector3();
  all.forEach((a, k) => {
    const ring = k > 1 && k % 2 === 1;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(turn); if (!k) v.add(V(GRIP.at));
      if (right) { v.x = -v.x; if (ring) v.set(0, 0, 0); }
      a.setXYZ(i, v.x, v.y, v.z);
    }
  });
  if (right) { const i = g.index!.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } }
  return g;
}

/** Hands, levers and the thumb lever of the bell as one mesh, in the frame of the bike with the handlebar straight. */
export function* buildHands(cell = 0.0024): Generator<void, THREE.BufferGeometry> {
  const alloy: Look = { color: 0xb9bdc1, rough: 0.3, metal: 0.95 }, black: Look = { color: 0x17181a, rough: 0.5 };
  const lever = () => {
    // The blade swings around a pin near the inner end of the grip.
    const pin = new THREE.Vector3(-0.079, -0.006, 0.034), blade = join(
      sweep([[-0.082, -0.006, 0.03], [-0.07, -0.007, 0.046], [-0.05, -0.009, 0.0585], [-0.02, -0.01, 0.064], [0.012, -0.01, 0.063], [0.03, -0.01, 0.058]], t => 0.0062 - 0.0014 * Math.sin(t * Math.PI), alloy, { sides: 10, steps: 22, flat: 0.62, up: [0, 0, 1] }),
      dress(place(new THREE.SphereGeometry(0.0058, 10, 8), [0.031, -0.01, 0.0575]), alloy));
    return morph(blade, (p, n, pose) => { if (!pose) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.17); p.sub(pin).applyQuaternion(q).add(pin); n.applyQuaternion(q); } });
  };
  const tab = morph(join(sweep([[-0.104, 0.017, 0.016], [-0.094, 0.02, 0.013], [-0.085, 0.021, 0.01]], 0.0032, black, { sides: 8, flat: 0.6, up: [0, 1, 0] })),
    (p, _, pose) => { if (pose) p.z += 0.006 * THREE.MathUtils.smoothstep(p.x, -0.104, -0.088); });
  const one = yield* hand(cell), copy = (g: THREE.BufferGeometry) => { const c = g.clone(); c.morphTargetsRelative = true; return c; };
  yield; const other = copy(one);
  const parts = [settle(one, false), settle(other, true), settle(lever(), false), settle(lever(), true), settle(tab, false)], all = join(...parts);
  all.userData.first = parts.map((_, i) => parts.slice(0, i).reduce((n, g) => n + corners(g), 0)); return all; // left hand, right hand, then what belongs to the bar
}

/** The fixed parts that belong to the hands: grips, lever clamps, the bell. In the frame of the bike. */
export function buildControls(): THREE.BufferGeometry {
  const rubber: Look = { color: 0x1a1a1b, rough: 0.82 }, black: Look = { color: 0x151617, rough: 0.42 }, alloy: Look = { color: 0xb4b8bc, rough: 0.28, metal: 0.95 }, brass: Look = { color: 0xd9b25a, rough: 0.16, metal: 1 };
  const spun = (profile: [number, number][], look: Look, p: Vec = [0, 0, 0]) => place(turned(profile, look, 24), p, [0, 0, -Math.PI / 2]);
  const r = GRIP.radius, rings: [number, number][] = [[0.0125, -0.062], [r + 0.0022, -0.062], [r + 0.0022, -0.058], [r, -0.057]];
  for (let i = 0; i < 20; i++) rings.push([r, -0.055 + i * 0.0057], [r - 0.0008, -0.0535 + i * 0.0057]);
  rings.push([r, 0.06], [r + 0.0025, 0.061], [r + 0.0025, 0.066], [r - 0.004, 0.068], [0, 0.0685]);
  const side = () => join(spun(rings, rubber),
    spun([[0.011, -0.014], [0.0165, -0.013], [0.0165, 0.013], [0.011, 0.014]], black, [-0.081, 0, 0]),
    sweep([[-0.081, -0.004, 0.012], [-0.081, -0.006, 0.036]], 0.0078, black, { flat: 0.8 }), place(turned([[0, -0.008], [0.0036, -0.008], [0.0036, 0.008], [0, 0.008]], alloy, 10), [-0.079, -0.006, 0.034]),
    // Barrel adjuster where the cable enters.
    sweep([[-0.085, -0.005, 0.031], [-0.102, -0.004, 0.036]], 0.0042, alloy, { sides: 8 }));
  const bell = join(spun([[0.011, -0.006], [0.0155, -0.005], [0.0155, 0.005], [0.011, 0.006]], black, [-0.124, 0, 0]),
    place(turned([[0, 0.012], [0.024, 0.013], [0.0245, 0.016], [0.023, 0.0165]], black, 26), [-0.124, 0.006, 0.002], [0.18, 0, 0]),
    place(turned([[0.0265, 0.017], [0.0278, 0.0185], [0.0268, 0.0235], [0.0232, 0.0305], [0.0165, 0.0358], [0.008, 0.0385], [0.004, 0.039], [0.0038, 0.0405], [0, 0.041]], brass, 32), [-0.124, 0.006, 0.002], [0.18, 0, 0]));
  // Twist shifter beside the right hand.
  const shifter = join(spun([[0.012, -0.016], [0.021, -0.015], [0.022, 0.006], [0.0185, 0.014], [0.012, 0.015]], black, [-0.115, 0, 0]),
    dress(place(new THREE.BoxGeometry(0.022, 0.007, 0.026), [-0.115, 0.021, 0.002], [0.15, 0, 0]), { color: 0x2a2c2f, rough: 0.35 }), dress(place(new THREE.BoxGeometry(0.004, 0.0078, 0.012), [-0.113, 0.0213, 0.0], [0.15, 0, 0]), { color: 0xe8e4da, rough: 0.5 }));
  const left = place(join(side(), bell), GRIP.at, [0, GRIP.yaw, 0]), right = mirror(place(join(side(), shifter), GRIP.at, [0, GRIP.yaw, 0]));
  return join(left, right);
}
