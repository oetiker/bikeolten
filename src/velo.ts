import * as THREE from 'three';
import { buildControls } from './hands';
import { KIND, type Look, type Vec, blend, bone, cast, carve, corners, dress, egg, join, mirror, noise, place, sweep, turned } from './sculpt';

/** Measures of the bike in metres: z ahead, y up, x to the rider's left. */
export const WHEEL = 0.34, REAR = -0.52, FRONT = 0.54, BOTTOM: Vec = [0, 0.295, -0.045], CRANK = 0.17;
/** The steering axis: a point on it and how far its top leans back. */
export const HEAD: Vec = [0, 0.8, 0.372], RAKE = 0.3;

/** Paint of the frame. */
export const PAINT = 0xb8141d;
/** The stand below the bottom bracket: its hinge, and the end of the leg folded up and folded out. */
export const STAND = { hinge: [0.03, 0.3, -0.13] as Vec, up: [0.07, 0.235, -0.41] as Vec, down: [0.125, 0.018, -0.17] as Vec };

/** `amount` 2: what turns golden (src/matter.ts). */
const RED: Look = { color: PAINT, rough: 0.24, amount: 2 }, ALLOY: Look = { color: 0xb6babd, rough: 0.3, metal: 0.95 }, STEEL: Look = { color: 0x8f9498, rough: 0.35, metal: 0.9 };
const BLACK: Look = { color: 0x141516, rough: 0.45 }, CABLE: Look = { color: 0x101112, rough: 0.55 }, LEATHER: Look = { color: 0x6d3b1e, rough: 0.5 };
const on = (y: number): Vec => [0, y, HEAD[2] - (y - HEAD[1]) * Math.tan(RAKE)];
const across = (r: number, half: number, look: Look, p: Vec, sides = 14) => sweep([[p[0] - half, p[1], p[2]], [p[0] + half, p[1], p[2]]], r, look, { sides });
const pair = (g: THREE.BufferGeometry) => join(g, mirror(g));

/** Curved sheet over a wheel, open below. */
function mudguard(z: number, from: number, to: number, look: Look) {
  const pos: number[] = [], index: number[] = [], n = 30, m = 8, r = WHEEL + 0.013;
  for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
    const a = from + (to - from) * i / n, w = k / m * 2 - 1, q = r - 0.011 * w * w * w * w - 0.003 * w * w;
    pos.push(w * 0.0245, WHEEL + Math.cos(a) * q, z + Math.sin(a) * q);
    if (i && k) { const e = i * (m + 1) + k, f = e - m - 1; index.push(f - 1, e - 1, f, f, e - 1, e); }
  }
  const make = (flip: boolean) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(flip ? index.slice().reverse() : index); g.computeVertexNormals(); return dress(g, look); };
  return join(make(false), make(true));
}

export function buildFrame(): THREE.BufferGeometry {
  const seat: Vec = [0, 0.8, -0.222], axle: Vec = [0.062, WHEEL, REAR], joint = (a: Vec, b: Vec, r: number, l = 0.045) => {
    const k = l / Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); // a lug where a tube starts
    return sweep([a, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]], t => r * (t > 0.99 ? 0.97 : 1), RED, { sides: 14, steps: 0 });
  };
  const top = on(0.83), low = on(0.735), tubes = join(
    sweep([BOTTOM, seat], 0.0148, RED, { sides: 14 }), sweep([BOTTOM, low], 0.0172, RED, { sides: 14 }), sweep([[0, 0.782, -0.217], top], 0.0142, RED, { sides: 14 }),
    sweep([on(0.695), on(0.87)], 0.0195, RED, { sides: 16 }), across(0.0215, 0.036, RED, BOTTOM, 18),
    joint(BOTTOM, seat, 0.0172), joint(BOTTOM, low, 0.0198), joint(low, BOTTOM, 0.0198), joint(top, [0, 0.782, -0.217], 0.0165), joint([0, 0.782, -0.217], top, 0.0165), joint(seat, BOTTOM, 0.0176, 0.05),
    // Pale bands on the seat tube.
    sweep([[0, 0.60, -0.1525], [0, 0.63, -0.1632]], 0.0151, { color: 0xefe9da, rough: 0.3 }, { sides: 14, caps: false }), sweep([[0, 0.64, -0.1668], [0, 0.645, -0.1686]], 0.0151, { color: 0xefe9da, rough: 0.3 }, { sides: 14, caps: false }),
    pair(sweep([[0.018, 0.293, -0.075], [0.03, 0.3, -0.15], [0.036, 0.31, -0.26], [0.058, 0.33, -0.44], axle], t => 0.0105 - t * 0.003, RED, { steps: 14 })),
    pair(sweep([[0.013, 0.785, -0.222], [0.03, 0.7, -0.275], [0.045, 0.6, -0.34], [0.06, 0.42, -0.465], axle], t => 0.0085 - t * 0.0015, RED, { steps: 14 })),
    sweep([[-0.034, 0.655, -0.305], [0.034, 0.655, -0.305]], 0.0065, RED, { sides: 8 }), sweep([[-0.03, 0.305, -0.19], [0.03, 0.305, -0.19]], 0.007, RED, { sides: 8 }));
  const post = join(sweep([[0, 0.79, -0.219], [0, 0.935, -0.264]], 0.0132, ALLOY, { sides: 14 }), across(0.012, 0.019, STEEL, [0, 0.798, -0.238], 10), across(0.014, 0.024, STEEL, [0, 0.938, -0.262], 12));
  // Saddle: wide behind, narrow ahead, sagging a little; it rests on two rails.
  const field = blend(0.05, egg([0.052, 0.965, -0.325], [0.052, 0.034, 0.062]), egg([-0.052, 0.965, -0.325], [0.052, 0.034, 0.062]), bone([0, 0.968, -0.27], 0.034, [0, 0.964, -0.12], 0.019));
  const saddle = join(cast((x, y, z) => carve(field(x, y, z), -(y - 0.948 - 1.2 * x * x), 0.012), [-0.12, 0.92, -0.41], [0.12, 1.02, -0.08], 0.0075, LEATHER, (x, y, z, c) => { c.multiplyScalar(0.9 + 0.5 * noise(x * 30, y * 30, z * 30)); }),
    pair(sweep([[0.016, 0.955, -0.12], [0.021, 0.938, -0.17], [0.022, 0.935, -0.27], [0.04, 0.952, -0.33]], 0.0036, STEEL, { steps: 12, sides: 6 })),
    pair(place(turned([[0.013, -0.012], [0.015, 0], [0.013, 0.012]], STEEL, 10), [0.05, 0.935, -0.345])));
  // Rack with rear light, stays and the spring clip.
  const rail = sweep([[0.056, 0.705, -0.3], [0.056, 0.708, -0.5], [0.054, 0.708, -0.74], [0.03, 0.708, -0.775], [0, 0.708, -0.778]], 0.005, BLACK, { steps: 22, sides: 8 });
  const rack = join(pair(rail), pair(sweep([[0.058, 0.706, -0.56], [0.066, WHEEL + 0.02, REAR - 0.004]], 0.0045, BLACK, { sides: 8 })), pair(sweep([[0.058, 0.706, -0.68], [0.066, WHEEL + 0.02, REAR - 0.008]], 0.0045, BLACK, { sides: 8 })),
    pair(sweep([[0.056, 0.706, -0.32], [0.03, 0.7, -0.275]], 0.0045, BLACK, { sides: 8 })),
    ...[-0.36, -0.46, -0.56, -0.66, -0.74].map(z => sweep([[-0.055, 0.708, z], [0.055, 0.708, z]], 0.0038, BLACK, { sides: 6 })), sweep([[0, 0.71, -0.36], [0, 0.71, -0.76]], 0.0045, BLACK, { sides: 6 }),
    pair(sweep([[0.022, 0.716, -0.37], [0.024, 0.735, -0.45], [0.02, 0.72, -0.6], [0, 0.719, -0.63]], 0.003, STEEL, { steps: 14, sides: 6 })),
    dress(place(new THREE.BoxGeometry(0.1, 0.036, 0.018), [0, 0.686, -0.785]), BLACK), dress(place(new THREE.BoxGeometry(0.086, 0.026, 0.008), [0, 0.686, -0.796]), { color: 0xc01810, rough: 0.18, kind: KIND.lamp }),
    dress(place(new THREE.BoxGeometry(0.045, 0.03, 0.008), [0, 0.47, REAR - 0.335], [0.35, 0, 0]), { color: 0xb01712, rough: 0.2 }));
  const guard = join(mudguard(REAR, -2.05, 0.95, BLACK), pair(sweep([[0.026, 0.42, REAR - 0.33], [0.066, WHEEL, REAR]], 0.0021, STEEL, { sides: 5 })));
  // Drive on the right: the chain runs over ring and sprocket.
  const x = -0.046, big = 0.0885, small = 0.036, chain: Vec[] = [], [, by, bz] = BOTTOM;
  for (let i = 0; i <= 14; i++) { const a = -0.08 + i / 14 * (Math.PI + 0.02); chain.push([x, by + Math.cos(a) * big, bz + Math.sin(a) * big]); }
  for (let i = 0; i <= 10; i++) { const a = Math.PI + 0.1 + i / 10 * (Math.PI - 0.24); chain.push([x, WHEEL + Math.cos(a) * small, REAR + Math.sin(a) * small]); }
  const drive = join(sweep(chain, 0.0052, { color: 0x73706a, rough: 0.42, metal: 0.8, kind: KIND.chain }, { closed: true, sides: 6, flat: 0.75, up: [1, 0, 0] }),
    place(turned([[0.012, -0.003], [0.034, -0.003], [0.037, 0], [0.034, 0.003], [0.012, 0.003]], STEEL, 18), [x, WHEEL, REAR], [0, 0, Math.PI / 2]),
    // A slim guard above the chain keeps trousers clean.
    ...[-0.0545].map(gx => sweep([[gx, by - 0.02, bz + 0.116], [gx, by + 0.062, bz + 0.098], [gx, by + 0.11, bz + 0.03], [gx, by + 0.112, bz - 0.06], [gx, WHEEL + 0.062, REAR + 0.06], [gx, WHEEL + 0.045, REAR - 0.02]], 0.017, BLACK, { steps: 30, sides: 10, flat: 0.16, up: [1, 0, 0] })));
  const nuts = join(across(0.0085, 0.076, STEEL, [0, WHEEL, REAR], 8), pair(dress(place(new THREE.BoxGeometry(0.006, 0.045, 0.034), [0.063, WHEEL + 0.008, REAR]), RED)));
  const stand = sweep([[0.03, 0.3, -0.13], [0.06, 0.26, -0.2], [0.07, 0.235, -0.41]], 0.0065, BLACK, { steps: 8, sides: 8 });
  const lines = join(sweep([on(0.8).map((v, i) => i ? v : 0.03) as Vec, [0.022, 0.72, 0.28], [0.02, 0.5, 0.12], [0.021, 0.31, -0.03]], 0.0024, CABLE, { steps: 20, sides: 5 }));
  const rest = join(tubes, post, saddle, rack, guard, drive, nuts, lines), all = join(rest, stand); all.userData.stand = corners(rest); return all;
}

/** Everything that turns with the handlebar except the wheel, still in the frame of the bike with the bar straight. */
export function buildFront(): THREE.BufferGeometry {
  const crown = on(0.688), fork = join(pair(sweep([[0.012, crown[1], crown[2]], [0.04, 0.678, crown[2] + 0.006], [0.049, 0.62, crown[2] + 0.024], [0.052, 0.47, 0.476], [0.054, 0.385, 0.515], [0.056, WHEEL, FRONT]], t => 0.0128 - t * 0.0045, RED, { steps: 22, sides: 12 })),
    across(0.0085, 0.07, STEEL, [0, WHEEL, FRONT], 8), pair(dress(place(new THREE.BoxGeometry(0.006, 0.034, 0.026), [0.057, WHEEL, FRONT]), RED)));
  const guard = join(mudguard(FRONT, -1.75, 0.42, BLACK), pair(sweep([[0.026, 0.36, FRONT - 0.348], [0.06, WHEEL, FRONT]], 0.0021, STEEL, { sides: 5 })));
  // Headset: polished cups and nuts on the steering axis; the quill of the stem comes out of it.
  const cups = place(turned([[0.0125, 0.06], [0.0225, 0.062], [0.0235, 0.07], [0.021, 0.074], [0.0215, 0.078], [0.0245, 0.08], [0.0245, 0.087], [0.02, 0.09], [0.022, 0.092], [0.022, 0.1], [0.0155, 0.104], [0.0118, 0.105]], ALLOY, 24), HEAD, [-RAKE, 0, 0]);
  const base = place(turned([[0.0195, -0.118], [0.0245, -0.116], [0.0245, -0.108], [0.02, -0.106]], ALLOY, 20), HEAD, [-RAKE, 0, 0]);
  const knee = on(1.028), clamp: Vec = [0, 1.056, 0.405], stem = join(sweep([on(0.88), on(0.97), on(1.005), [0, 1.036, knee[2] + 0.018], [0, 1.05, knee[2] + 0.055], clamp], t => 0.0128 + 0.001 * t, ALLOY, { steps: 24, sides: 16 }),
    across(0.0185, 0.021, ALLOY, clamp, 20), across(0.0163, 0.025, STEEL, clamp, 20),
    place(turned([[0.0025, 0.0062], [0.0058, 0.0048], [0.0058, -0.02], [0, -0.02]], BLACK, 10), [0, 1.062, 0.424], [Math.PI / 2, 0, 0]));
  const half: Vec[] = [[0.0, ...clamp.slice(1)] as Vec, [0.045, 1.0562, 0.4045], [0.085, 1.061, 0.3995], [0.125, 1.068, 0.3932], [0.16, 1.07, 0.386], [0.2, 1.07, 0.3749], [0.335, 1.07, 0.3376]];
  const bar = pair(sweep(half, 0.0113, ALLOY, { steps: 40, sides: 16 }));
  // Cables leave the levers in wide bows and disappear at fork and frame.
  const cables = join(sweep([[0.19, 1.066, 0.41], [0.13, 1.062, 0.45], [0.05, 1.03, 0.468], [0.012, 0.95, 0.44], [0.022, 0.82, 0.418], [0.03, 0.69, 0.432]], 0.0025, CABLE, { steps: 40, sides: 7 }),
    sweep([[-0.19, 1.066, 0.41], [-0.13, 1.066, 0.456], [-0.04, 1.036, 0.478], [0.03, 0.97, 0.452], [0.034, 0.88, 0.4], [0.03, 0.8, 0.372]], 0.0025, CABLE, { steps: 40, sides: 7 }),
    sweep([[-0.158, 1.058, 0.396], [-0.11, 1.044, 0.442], [-0.035, 1.0, 0.452], [-0.028, 0.9, 0.42], [-0.028, 0.8, 0.375]], 0.0022, CABLE, { steps: 36, sides: 7 }));
  // Lamp on its bracket before the stem.
  const lamp = join(place(turned([[0, -0.03], [0.012, -0.029], [0.022, -0.02], [0.027, 0], [0.0285, 0.02], [0.0285, 0.027], [0.0255, 0.0275]], BLACK, 26), [0, 1.098, 0.44], [Math.PI / 2 + 0.05, 0, 0]),
    place(turned([[0.0288, 0.019], [0.0298, 0.02], [0.0298, 0.0265], [0.0262, 0.0278]], ALLOY, 26), [0, 1.098, 0.44], [Math.PI / 2 + 0.05, 0, 0]),
    place(turned([[0.026, 0.0262], [0.017, 0.0305], [0, 0.0325]], { color: 0xf4efdf, rough: 0.12, kind: KIND.lamp }, 26), [0, 1.098, 0.44], [Math.PI / 2 + 0.05, 0, 0]),
    sweep([[0.0, 1.056, 0.405], [0, 1.075, 0.43], [0, 1.078, 0.438]], 0.0065, BLACK, { sides: 8, flat: 0.7, up: [0, 0, 1] }));
  return join(fork, guard, cups, base, stem, bar, cables, lamp, basket(), buildControls());
}

export function basket(): THREE.BufferGeometry {
  const willow: Look = { color: 0xa88455, rough: 0.9, kind: KIND.wicker }, rim: Look = { color: 0x8a6538, rough: 0.8 }, z0 = 0.625, y0 = 0.755, h = 0.158, n = 56;
  const out = (a: number, w: number, d: number): [number, number] => { const c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (-1 / 5); return [c * k * w, s * k * d]; };
  const pos: number[] = [], at: number[] = [], index: number[] = [], rows = 6;
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= n; k++) {
    const t = i / rows, w = 0.142 + 0.028 * t, d = 0.093 + 0.024 * t, [x, z] = out(k / n * Math.PI * 2, w, d);
    pos.push(x, y0 + t * h + 0.012 * t * Math.abs(x / w) ** 3, z0 + z); at.push(k / n * 0.936, t * h, 0);
    if (i && k) { const e = i * (n + 1) + k, f = e - n - 1; index.push(f - 1, e - 1, f, f, e - 1, e); }
  }
  const wall = (scale: number, flip: boolean) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v, i) => i % 3 === 1 ? v : i % 3 ? z0 + (v - z0) * scale : v * scale), 3));
    g.setIndex(flip ? index.slice().reverse() : index); g.computeVertexNormals(); return dress(g, { ...willow, color: flip ? 0x6f5433 : willow.color }, new Float32Array(at));
  };
  const ring = (t: number, r: number) => sweep(Array.from({ length: 48 }, (_, k) => { const [x, z] = out(k / 48 * Math.PI * 2, 0.142 + 0.028 * t, 0.093 + 0.024 * t); return [x, y0 + h * t + 0.012 * t * Math.abs(x / 0.17) ** 3, z0 + z] as Vec; }), r, rim, { closed: true, sides: 8 });
  const base = dress(place(new THREE.BoxGeometry(0.236, 0.008, 0.15), [0, y0 + 0.002, z0]), { ...willow, color: 0x6f5433 });
  // Shopping: a loaf in a paper bag and a folded blanket.
  const bag = cast((x, y, z) => Math.max(egg([0.045, 0.865, 0.625], [0.058, 0.1, 0.05], 0.1)(x, y, z) + 0.02 * noise(x * 40, y * 24, z * 40), y - 0.93 - x * 0.2), [-0.04, 0.76, 0.55], [0.13, 0.97, 0.7], 0.008, { color: 0xb8925f, rough: 0.85, kind: KIND.cloth, amount: 0.5 }, (_x, _y, _z, _c, f) => { f[1] = 1; });
  const loaf = cast((x, y, z) => bone([0.03, 0.87, 0.625], 0.03, [0.075, 0.99, 0.64], 0.021)(x, y, z) - 0.0015 * Math.sin(y * 210 + x * 120), [-0.01, 0.82, 0.58], [0.11, 1.02, 0.68], 0.006, { color: 0xb07434, rough: 0.8 }, (x, y, z, c) => { c.lerp(new THREE.Color(0xe6c48e), 0.75 * Math.max(0, -Math.sin(y * 210 + x * 120))).multiplyScalar(0.95 + 0.5 * noise(x * 60, y * 40, z * 60)); });
  const blanket = cast((x, y, z) => egg([-0.07, 0.845, 0.625], [0.075, 0.068, 0.082])(x, y, z) + 0.012 * noise(x * 30, y * 40, z * 20), [-0.16, 0.76, 0.52], [0.02, 0.93, 0.73], 0.008, { color: 0x7d8f86, rough: 0.95, kind: KIND.cloth }, (_x, _y, _z, _c, f) => { f[1] = 1; });
  const carrier = join(pair(sweep([[0.09, 0.752, 0.7], [0.09, 0.75, 0.55], [0.03, 0.75, 0.52], [0, 0.748, 0.518]], 0.0048, BLACK, { steps: 14, sides: 6 })), pair(sweep([[0.09, 0.75, 0.64], [0.066, WHEEL + 0.015, FRONT + 0.004]], 0.0042, BLACK, { sides: 6 })),
    sweep([[0, 0.75, 0.52], [0, 0.742, on(0.7)[2] + 0.03]], 0.006, BLACK, { sides: 6 }), sweep([[-0.09, 0.75, 0.64], [0.09, 0.75, 0.64]], 0.004, BLACK, { sides: 6 }));
  return join(wall(1, false), wall(0.965, true), ring(1, 0.0088), ring(0, 0.007), base, carrier, bag, loaf, blanket);
}

export function buildWheel(rear: boolean): THREE.BufferGeometry {
  // Spun around y, then laid onto the axle.
  const lay = (g: THREE.BufferGeometry) => place(g, [0, 0, 0], [0, 0, Math.PI / 2]);
  const tyre: [number, number][] = [], m = 12, mid = WHEEL - 0.0185;
  for (let i = 0; i <= m; i++) { const a = -2.55 + 5.1 * i / m; tyre.push([mid + Math.cos(a) * 0.0185 + (i % 2 && Math.abs(a) < 1 ? -0.0008 : 0), Math.sin(a) * 0.0185]); }
  const rubber = lay(turned(tyre, { color: 0x1c1b1a, rough: 0.88 }, 72)), color = rubber.getAttribute('color'), p = rubber.getAttribute('position');
  // Reflecting stripe on the side of the tyre.
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getY(i), p.getZ(i)); if (Math.abs(p.getX(i)) > 0.0165 && r < mid + 0.004 && r > mid - 0.012) color.setXYZ(i, 0.42, 0.42, 0.4); }
  const rim = lay(turned([[0.312, 0.012], [0.3105, 0.0135], [0.298, 0.0125], [0.291, 0.0065], [0.2895, 0], [0.291, -0.0065], [0.298, -0.0125], [0.3105, -0.0135], [0.312, -0.012]].reverse() as [number, number][], { ...ALLOY, amount: 2 }, 72));
  const w = rear ? 0.03 : 0.027, r = rear ? 0.029 : 0.019;
  const hub = lay(turned([[0.007, -w - 0.018], [0.011, -w - 0.016], [0.011, -w - 0.003], [r + 0.005, -w - 0.002], [r + 0.005, -w + 0.002], [r * 0.72, -w + 0.006], [r * 0.66, 0], [r * 0.72, w - 0.006], [r + 0.005, w - 0.002], [r + 0.005, w + 0.002], [0.011, w + 0.003], [0.011, w + 0.016], [0.007, w + 0.018]], ALLOY, 24));
  const spokes = Array.from({ length: 36 }, (_, i) => {
    const a = i / 36 * Math.PI * 2, s = i % 2 ? 1 : -1, b = a + (i % 4 < 2 ? 1 : -1) * 1.05;
    return sweep([[s * w, Math.cos(b) * (r + 0.002), Math.sin(b) * (r + 0.002)], [s * 0.003, Math.cos(a) * 0.2915, Math.sin(a) * 0.2915]], 0.0011, { color: 0xc4c8cb, rough: 0.35, metal: 0.8 }, { sides: 4, caps: false });
  });
  const cats = [0.4, 0.4 + Math.PI].map(a => dress(place(new THREE.BoxGeometry(0.012, 0.03, 0.075), [0, Math.cos(a) * 0.215, Math.sin(a) * 0.215], [a, 0, 0]), { color: 0xd8691a, rough: 0.2 }));
  return join(rubber, rim, hub, ...spokes, ...cats, sweep([[0, 0.29, 0], [0, 0.253, 0]], 0.003, BLACK, { sides: 6 }));
}

/** Crank arms and chainring, around the bottom bracket. */
export function buildCranks(): THREE.BufferGeometry {
  const teeth: [number, number][] = [[0.0745, 0.0018], [0.0745, -0.0018], [0.086, -0.002], [0.0885, 0], [0.086, 0.002], [0.0745, 0.0018]], x = -0.046;
  const ring = join(place(turned(teeth, STEEL, 44), [x, 0, 0], [0, 0, Math.PI / 2]), ...[0, 1, 2, 3, 4].map(i => { const a = i / 5 * Math.PI * 2; return sweep([[x - 0.004, 0, 0], [x, Math.cos(a) * 0.077, Math.sin(a) * 0.077]], t => 0.0125 - 0.005 * t, ALLOY, { sides: 8, flat: 0.4, up: [1, 0, 0] }); }));
  const arm = (s: number) => join(sweep([[s * 0.056, 0, 0], [s * 0.066, s * CRANK * 0.4, 0], [s * 0.076, s * CRANK, 0]], t => 0.0165 - 0.004 * t, ALLOY, { sides: 12, flat: 0.5, up: [1, 0, 0], steps: 8 }),
    across(0.0165, 0.007, ALLOY, [s * 0.056, 0, 0], 16), across(0.013, 0.0065, ALLOY, [s * 0.076, s * CRANK, 0], 14), across(0.006, 0.012, STEEL, [s * 0.086, s * CRANK, 0], 8));
  return join(ring, arm(1), arm(-1), across(0.0095, 0.055, STEEL, [0, 0, 0], 10));
}
