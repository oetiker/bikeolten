import * as THREE from 'three';
import { J, PART, ROW, materials, nobody, shapes } from './body';
import { LEG_X, REST, SHOULDER_X } from './figure';
import { random } from './kit';
import { footing } from './lane';
import { type Season, current, onSeason } from './season';
import type { World } from './world';

const { PI, sin, cos, hypot, atan2, max, min } = Math;
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, wrap = (a: number) => atan2(sin(a), cos(a));
type Rnd = () => number;

/** What a person looks like; constant for life. Colours are sRGB numbers, the shader unpacks them. */
interface Look {
  size: number; fat: number; fem: number; kid: number; age: number; head: number; parts: number[]; flags: number[]; hem: number; style: number; seed: number; loose: number; hat: number;
  ink: number[]; tights: number; trait: number[]; stoop: number; stick: boolean; pram: boolean; old: boolean; child: boolean; pockets: boolean; strap: boolean;
}

const SKINS = [0xe6b999, 0xdba786, 0xe4bb9d, 0xcf9c77, 0xe6b999, 0xdcab88, 0xd39f7a, 0xe8c1a5, 0xc48f6a, 0xb57f58, 0x8a5a3c, 0x63402c, 0xdaa886, 0xe2b394], DARK = [0x8a5a3c, 0x63402c, 0xb57f58];
const HAIRS = [0x2a1d15, 0x4a3222, 0x5e4128, 0x17120f, 0x7a5633, 0xa8804c, 0x3a2719, 0x6e3a20, 0xc09a62], GREY = [0xaaa7a1, 0x7f7c78, 0xd2cfc8, 0x5f5b57];
const COATS = [0x232a35, 0x4a2b27, 0x8f7a5c, 0x343d31, 0x1f2124, 0xa58a5e, 0x40384a, 0x55606a, 0x6f675c, 0x2b3145], JACKETS = [0x26303f, 0x3f4a3a, 0x7d3530, 0x2b2d31, 0x4c5a66, 0x8a7550, 0x305058, 0x5a4636, 0x3a3f58, 0x6a7076], PUFFS = [0x23262c, 0x2d3d52, 0x7d2f2c, 0x4a553f, 0x8d8a80, 0x3a3340, 0xa9803a, 0x2f5058];
const KNITS = [0x5d6b78, 0x8c8478, 0x343c4c, 0x7a3b35, 0x4d5f4c, 0xb7ab94, 0x2b2c30, 0x6f5a72, 0xa87c48], SHIRTS = [0xd9d7d0, 0x8fa3b5, 0x3b4c63, 0x9c4f40, 0x627a67, 0xcfc2a4, 0x2a2c30, 0xb98a90, 0x54708c];
const TROUSERS = [0x34435c, 0x44556e, 0x2c2e33, 0x5a5146, 0x8a7e67, 0x404349, 0x566270, 0x2a2f3a, 0x6a5c4b, 0x3a4c68], SKIRTS = [0x262934, 0x5c2d34, 0x424f42, 0x7a644b, 0x33415a, 0x4e3d54], SHOES = [0x1a1817, 0x43301f, 0x2a2f38, 0x5e4229], SPORT = [0xcfccc4, 0x2c3038, 0x7d8288, 0x3c4d66, 0xb9b2a4, 0x6d3633];
const WARM = [0x8f3530, 0x36506e, 0xc9bfa9, 0x55705a, 0x6d4560, 0x2c3036, 0xa85c36, 0x8b8a86], FELT = [0x2a2726, 0x4a3b2e, 0x6b6257, 0xc2ab7d], BAGS = [0x35281f, 0x212327, 0x6d4a30, 0x35495e, 0x7a3530, 0x525842, 0xa68d66], BRIGHT = [0xb0413a, 0xd2a03a, 0x3a6a94, 0x5c8a5c, 0xc4683c, 0x8a5a8e, 0x3f8088];

function dress(r: Rnd, kind: 'any' | 'child' | 'old' | 'parent'): Look {
  const from = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)], has = (p: number) => r() < p, parts: number[] = [], flags: number[] = [];
  const child = kind === 'child', old = kind === 'old', woman = has(0.5), skin = from(SKINS), dark = DARK.includes(skin), grey = old || (!child && has(0.14));
  const hair = grey ? from(GREY) : dark ? from([0x14100e, 0x1d1613, 0x2a1d15]) : from(HAIRS);
  const what = child ? from(['jacket', 'puffer', 'jumper', 'jumper', 'tee', 'tee'] as const) : old ? from(['coat', 'coat', 'jacket', 'jacket', 'jumper', 'puffer'] as const) : from(['coat', 'coat', 'jacket', 'jacket', 'jacket', 'puffer', 'jumper', 'jumper', 'tee', 'tee'] as const);
  parts.push(PART[what]); if (what === 'tee') parts.push(PART.arms);
  const warm = what === 'coat' || what === 'jacket' || what === 'puffer';
  // Hair, then what sits on it.
  let hat = 0, line = 0; const veil = woman && !child && has(0.05);
  if (veil) parts.push(PART.veil);
  else {
    let style: keyof typeof PART = woman ? from(old ? ['crop', 'bob', 'bun', 'short', 'bob'] as const : child ? ['long', 'tail', 'bob', 'tail', 'mop'] as const : ['long', 'bob', 'long', 'tail', 'bun', 'bob'] as const) : old ? from(['ring', 'crop', 'ring', 'short'] as const) : child ? from(['mop', 'short', 'mop', 'crop'] as const) : from(['short', 'short', 'crop', 'short', 'crop', 'ring'] as const);
    if (dark && !old && has(0.5)) style = woman ? 'curly' : 'crop';
    if (has(old ? 0.28 : child ? 0.28 : warm ? 0.16 : 0.08)) {
      hat = old ? from([PART.hat, PART.cap, PART.beanie]) : child ? from([PART.beanie, PART.cap]) : from([PART.beanie, PART.beanie, PART.cap, PART.hat]); line = hat === PART.hat ? 0.236 : 0.226;
      if (style === 'curly' || style === 'bun' || style === 'mop') style = 'short';
    }
    parts.push(PART[style]); if (hat) parts.push(hat);
  }
  if (!woman && !child && has(0.32)) flags.push(PART.beard);
  if (!woman) flags.push(PART.brows);
  if (!child && has(old ? 0.5 : 0.18)) parts.push(PART.glasses);
  // Clothes.
  const skirt = woman && has(child ? 0.2 : old ? 0.3 : 0.24), shorts = !skirt && what === 'tee' && has(child ? 0.6 : 0.3), bare = shorts || (skirt && (what === 'tee' || has(0.3))); let pattern = 0, hem = 1;
  if (what === 'coat') hem = skirt ? 0.8 + r() * 0.2 : 0.35 + r() * 0.75; else if (skirt) hem = child ? 0.8 : 0.85 + r() * 0.45;
  if (!skirt) parts.push(shorts ? PART.shorts : PART.trousers); else if (what !== 'coat') parts.push(PART.skirt); // a coat hides it and would only let its hem poke through
  if (skirt || shorts) parts.push(PART.legs);
  if (what === 'jumper' || what === 'tee') pattern = from(child ? [1, 1, 4, 0] : [0, 0, 0, 1, 4]); else if (what === 'jacket') pattern = from([0, 0, child ? 3 : 0, 3]);
  const collar = what === 'jacket' || what === 'puffer' ? (has(0.45) ? PART.hood : PART.stand) : what === 'coat' ? PART.shirt : what === 'jumper' && has(0.65) ? (has(0.5) ? PART.hood : PART.shirt) : 0; if (collar) parts.push(collar);
  if (!veil && warm && collar !== PART.hood && has(0.3)) parts.push(PART.scarf);
  const sport = child || has(old ? 0.3 : what === 'coat' ? 0.25 : 0.7); parts.push(sport ? PART.sneaker : PART.shoe);
  // Something to carry.
  const pram = kind === 'parent', stick = old && has(0.4); let strap = false;
  if (pram) parts.push(PART.pram); if (stick) parts.push(PART.stick);
  if (has(child ? 0.4 : old ? 0.08 : 0.2) && collar !== PART.hood) { parts.push(PART.backpack); strap = has(0.35); } else if (!child && has(woman ? 0.4 : 0.12)) parts.push(PART.bag); if (!pram && !stick && !child && has(0.2)) parts.push(PART.tote);
  const top = from(child ? (warm ? [...JACKETS, ...BRIGHT, ...BRIGHT] : [...SHIRTS, ...BRIGHT]) : what === 'coat' ? COATS : what === 'puffer' ? PUFFS : what === 'jacket' ? JACKETS : what === 'jumper' ? KNITS : SHIRTS);
  const second = what === 'coat' ? from([...SHIRTS, 0xe4e0d6, 0x2a2c30]) : top === 0xd9d7d0 ? from([0x2f4a6b, 0x7d3530, 0x3d5a48]) : what === 'jacket' ? from(COATS) : from([0xd8d3c6, 0xd8d3c6, 0x2a2f3a]);
  const size = child ? 0.6 + r() * 0.26 : (woman ? 0.94 : 1.01) + (r() + r() - 1) * 0.07 - (old ? 0.025 : 0), g = () => (r() + r() + r()) / 1.5 - 1;
  return {
    size, child, old, stick, pram, hem, parts, flags, hat: line, strap, stoop: old ? 0.05 + r() * 0.14 : 0.01, fem: child ? (woman ? 0.12 : 0) : woman ? 0.75 + r() * 0.45 : -0.15 + r() * 0.2,
    fat: child ? g() * 0.006 : -0.006 + (r() ** 2.2) * 0.05 + (old ? 0.006 : 0), kid: child ? clamp(1.7 - size * 1.15, 0.55, 1) : 0, age: old ? 0.75 + r() * 0.25 : child ? 0 : r() < 0.3 ? 0.4 : 0,
    head: (0.19 + 0.08 * (size - 0.6)) / (0.22 * size) * (child ? 1 : 0.97 + r() * 0.05), // heads grow far less than bodies
    style: pattern + (what === 'tee' ? 8 : 0) + (bare ? 16 : 0), seed: 0.02 + r() * 0.96, loose: what === 'coat' ? 0.3 + r() * 0.5 : r() * (old || child ? 1.2 : 0.9), trait: [g(), g(), g(), g()], pockets: warm && !pram && has(0.4),
    // skin, hair, top, legs, shoes, hat and scarf, bag, second colour
    ink: [skin, hair, top, skirt ? from(SKIRTS) : from(TROUSERS), from(sport ? SPORT : SHOES), hat === PART.hat ? from(FELT) : from(child ? BRIGHT : WARM), from(child ? BRIGHT : BAGS), second], tights: bare ? skin : from([0x1d1d22, 0x2a2430, 0x33323a]),
  };
}

/** A point of a line with its direction. */
interface Way { x: number; y: number; z: number; dx: number; dz: number }
interface Person extends Look {
  x: number; y: number; z: number; h: number; tall: number; jump: number; greeted: number;
  /** Height of the ground below the feet, and how much of the last small step is still to be made. */
  level: number; lag: number;
  /** For those who follow a line: how far beside it they walk, metres until that is looked at again, and how far they are behind their place. Companions: 1 beside, 0 behind the other, and seconds. */
  off: number; check: number; behind: number;
  /** Where the body stood in the last frame, for the true speed over ground. */
  lx: number; lz: number; v: number; fresh: boolean; phase: number;
  /** Direction to face when not moving. */
  /** Turn of the head of somebody who looks for cars, 0 for nobody. */
  seek: number;
  face: number; look: number; lookAt: number; wave: number; mood: number; next: number; idle: number;
  /** Eased joint angles, for left and right: shoulder, elbow, spread, inward turn, turn of the hand, grip; then chest turn, lean, head turn, head pitch, sway. */
  a: Float32Array; row: number;
  home?: { x: number; z: number; y: number; group: Group };
  /** Someone who walks beside this person; `lead` is the way back. */
  mate?: Person; lead?: Person; beside: number;
}
/** Metres from the rider up to which people are drawn. */
export const SEEN = 262;
/** `seg`: the piece of street where they stand, -1 for nowhere; the members stand around the middle. */
export interface Group { x: number; z: number; seg: number; around: [x: number, z: number][]; all: Person[]; speaker: number; until: number }

const LEG = J.thigh + J.shin, FULL = J.hip - 0.008, BALL = 0.125, TOE = 0.065;
const R = [0, 0];
/** Two bones that reach from a joint to a point: angle of the first bone against the hanging line and bend between them. */
function reach(z: number, down: number, a: number, b: number, out = R) {
  const d = clamp(hypot(z, down), Math.abs(a - b) + 0.01, (a + b) * 0.9999), q = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1), bend = PI - Math.acos(q);
  out[0] = atan2(z, down) + atan2(b * sin(bend), a - b * q); out[1] = bend; return out;
}

/**
 * How somebody of 1.75 m goes at a speed: `run` 0 for walking, 1 for a jog; `duty` is the part of the stride in which a foot is on the ground, `front` how far ahead of the hip it is set
 * down, much less than what it is left behind; `strike`, `push` and `toe` are the angles of the sole when it lands and when it leaves, `low`, `bob` and `at` belong to the height of the hip;
 * `z0` to `b1` are directions and knees of the leg at the beginning and at the end of the swing.
 */
export const G = { run: 0, stride: 0, duty: 0, front: 0, strike: 0, push: 0, toe: 0, land: 0, rise: 0, mean: 0, bob: 0, at: 0, tilt: 0, z0: 0, b0: 0, z1: 0, b1: 0, fold: 0, clear: 0, haste: 0 };
const F = [0, 0, 0, 0], mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** The foot on the ground at k, 0 when it lands to 1 when it leaves: ankle ahead of the hip and above the ground, angle of the sole, bend of the toes. The sole moves back exactly as fast as the body goes forward. */
export function sole(k: number, out = F) {
  const z = G.front - k * G.stride * G.duty;
  if (k < G.land) { const p = G.strike * (1 - k / G.land) ** 1.4, c = cos(p), n = sin(p); out[0] = z - 0.05 + 0.05 * c - J.ankle * n; out[1] = J.ankle * c + 0.05 * n; out[2] = p; out[3] = 0; return out; } // over the heel
  if (k <= G.rise) { out[0] = z; out[1] = J.ankle; out[2] = out[3] = 0; return out; }
  // Over the ball, and at the very end over the tips of the toes, which stay flat until then.
  const p = G.push * ((k - G.rise) / (1 - G.rise)) ** 2.3, q = G.toe * smooth(k, 0.8, 1.2) * 2, c = cos(p), n = sin(p);
  out[0] = z + BALL + TOE * (1 - cos(q)) - BALL * c - J.ankle * n; out[1] = J.ankle * c - BALL * n - TOE * sin(q); out[2] = p; out[3] = q - p; return out;
}
/** Height of the hip: walking it is lowest while both feet carry and highest over the standing leg, in a jog the other way round. */
export const height = (u: number) => G.mean - G.bob * cos(4 * PI * (u - G.at));
/**
 * How much a walking body lifts from its lowest to its highest, in metres at the head: natural near by. On the small picture of a phone that is less than a
 * point from 20 metres on, and people seem to glide; so everything above the legs moves more the further away somebody is.
 */
const LIFT = [0.04, 0.09], FROM = 7, TO = 42;
export function gait(v: number, old: boolean, slope: number) {
  const run = G.run = smooth(v, 1.8, 2.3), stride = G.stride = min(mix(1.235 * Math.sqrt(v), 0.45 + 0.585 * v, run) * (old ? 0.85 : 1) * (1 - 0.6 * Math.abs(slope)), v / 0.32), drive = min(1, stride / 1.25);
  const duty = G.duty = mix(0.7 - 0.06 * v, clamp(0.5 - 0.045 * v, 0.33, 0.45), run); G.front = stride * duty * mix(0.39, 0.3, run);
  G.strike = mix(0.35, 0.1, run) * drive; G.push = mix(-1.08, -1, run) * drive; G.toe = -0.6 * drive; G.land = mix(0.115, 0.2, run); G.rise = mix(0.55, 0.42, run);
  // Walking, the hip is as high as a nearly straight leg allows when it lands.
  const s = sole(0), tilt = G.tilt = 0.045 * LEG_X * cos(PI * duty), low = s[1] - tilt + Math.sqrt(0.6962 - s[0] ** 2), z1 = s[0], y1 = s[1], top = FULL - 0.002 - 0.003 * v - (old ? 0.004 : 0), drop = max(0.006, (top - low) * 0.52);
  G.mean = mix(top - drop, 0.867, run); G.bob = mix(drop, 0.022, run); G.at = mix(0.022, duty / 2, run);
  let r = reach(z1, height(0) - y1 + G.tilt, J.thigh, J.shin); G.z1 = r[0] - KNEE * r[1]; G.b1 = r[1];
  sole(1); r = reach(F[0], height(duty) - F[1] + G.tilt, J.thigh, J.shin); G.z0 = r[0] - KNEE * r[1]; G.b0 = r[1]; G.fold = mix(2.8 * drive, 3.2 + 0.8 * v, run); G.clear = mix(1.6 + 1.4 * v, 4.5, run); G.haste = mix(0.9, 0.8, run);
}
/** Share of the bend of the knee by which the thigh lies ahead of the line from hip to ankle. */
const KNEE = J.shin / LEG;
/** The leg in the air at s, 0 to 1: thigh, knee, angle of the sole, bend of the toes. The knee bends first and only stretches at the end, so that the thigh is ahead long before the foot. */
export function swing(s: number, out = F) {
  const e = s * s * (3 - 2 * s), bend = G.b0 + (G.b1 - G.b0) * e + (G.fold * (1 - s) + G.clear * s * (1 - s)) * s * (1 - s);
  out[0] = G.z0 + (G.z1 - G.z0) * smooth(s, 0, G.haste) + KNEE * bend; out[1] = bend;
  out[2] = G.push + (G.strike - G.push) * smooth(s, 0, 0.88) - 0.9 * s * (1 - s) ** 4; out[3] = (G.toe - G.push) * (1 - smooth(s, 0, 0.35)); return out;
}

/** Legs of the one who is just moved: ankle ahead and up or thigh and knee, angle of the sole, bend of the toes, whether it is angles. */
const legs = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];

/** An arm: swing, bend, spread, inward turn, turn of the hand, grip (below 0 the hand is hidden in a pocket). */
type Arm = number[];
/**
 * The arm that brings the palm to a point: x outwards from the middle of the body, y up, z ahead, for a body of 1.75 m. The inward
 * turn may be chosen, it moves the elbow around.
 */
function hold(w: Look, x: number, y: number, z: number, turn = 0.5, hand = 0, grip = 0.5, far = J.foreArm): Arm {
  const dx = x - SHOULDER_X - max(w.fat, 0) * 0.55 + w.fem * 0.013 + w.kid * 0.02, dy = y - J.shoulder, u = J.upperArm, d = clamp(hypot(dx, dy, z), 0.12, (u + far) * 0.999);
  const bend = PI - Math.acos(clamp((u * u + far * far - d * d) / (2 * u * far), -1, 1)), vx = -sin(turn) * far * sin(bend), vy = -u - far * cos(bend), vz = cos(turn) * far * sin(bend);
  const r = hypot(vy, vz) || 1, swing = Math.asin(clamp(z / r, -1, 1)) - atan2(vz, -vy), down = -Math.sqrt(max(1e-4, r * r - min(z * z, r * r)));
  return [swing, bend, wrap(atan2(dy, dx) - atan2(down, vx)), turn, hand, grip];
}
const SIDE: Arm = [0.02, 0.24, 0.07, 0.12, 0.25, 0.3];
/** The grip in a pocket is only just below 0, so that the hand is hidden late on the way in and seen again at once on the way out. */
/** Ways to stand: arms at the side, hands in the pockets, one hand there, hands folded in front, behind the back. */
const stance = (w: Look, k: number): Arm[] => {
  const pocket = w.pockets ? hold(w, 0.175 + w.fat, 0.965, 0.1 + w.fat, 0.35, 0, -0.05, 0.25) : SIDE;
  return [[SIDE, SIDE], [pocket, pocket], [SIDE, pocket], [hold(w, 0.03, 0.95, 0.17 + w.fat * 2, 0.75, 0.4), hold(w, 0.0, 0.965, 0.19 + w.fat * 2, 0.75, 0.4)], [hold(w, 0.05, 0.97, -0.17, 1.9, 0.5), hold(w, 0.03, 0.95, -0.185, 1.9, 0.5)]][k];
};
const POSES = 5, NEAR = 5, MIDDLE = 32;
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** The same person dressed for the season: in winter coats, trousers, caps and scarves for those who have none, in summer hardly a coat. */
function change(w: Look, season: Season): Look {
  if (season === 'spring' || season === 'autumn') return w;
  const dice = random(Math.floor(w.seed * 1e6)), has = (p: number) => dice() < p, one = (a: readonly number[]) => a[Math.floor(dice() * a.length)], wears = (p: number) => w.parts.includes(p), ink = [...w.ink];
  const tops = [PART.tee, PART.jumper, PART.jacket, PART.puffer, PART.coat] as number[], old = w.parts.find(p => tops.includes(p))!, warm = old > PART.jumper;
  if (season === 'summer') {
    let parts = w.parts.filter(p => p !== PART.scarf && p !== PART.beanie), top = old, { style } = w;
    if (warm && has(w.old ? 0.6 : 0.85)) {
      top = w.old || has(0.25) ? PART.jumper : PART.tee; ink[2] = one(top === PART.tee ? SHIRTS : KNITS); if (top === PART.tee) style |= 8;
      const under = old === PART.coat && wears(PART.legs) && !wears(PART.skirt) ? [PART.skirt] : [];
      parts = [top, ...(top === PART.tee ? [PART.arms] : []), ...parts.filter(p => p !== old && p !== PART.hood && p !== PART.stand && p !== PART.shirt), ...under];
    }
    return { ...w, parts, style, ink, hem: top === old ? w.hem : 1, hat: wears(PART.beanie) ? 0 : w.hat, pockets: w.pockets && top === old };
  }
  const top = warm ? old : w.child ? one([PART.jacket, PART.puffer]) : one([PART.jacket, PART.puffer, PART.coat]), skirt = wears(PART.legs) && !wears(PART.shorts), pack = wears(PART.backpack);
  let parts = w.parts.filter(p => p !== old && p !== PART.arms && p !== PART.shorts && (skirt || p !== PART.legs) && !(top === PART.coat && p === PART.skirt)), { hat } = w;
  parts.unshift(top); if (wears(PART.shorts)) parts.push(PART.trousers);
  if (!warm) { ink[2] = one(top === PART.coat ? COATS : top === PART.puffer ? PUFFS : JACKETS); parts = parts.filter(p => p !== PART.hood && p !== PART.shirt); parts.push(top === PART.coat ? PART.shirt : PART.stand); }
  if (!hat && !wears(PART.veil) && has(w.child ? 0.85 : 0.5)) { hat = 0.226; parts = parts.map(p => p === PART.curly || p === PART.bun || p === PART.mop ? PART.short : p); parts.push(PART.beanie); }
  if (!parts.includes(PART.scarf) && !parts.includes(PART.hood) && !wears(PART.veil) && has(0.55)) parts.push(PART.scarf);
  // Style: no bare legs, no short sleeves, plain cloth where there was a pattern of a shirt.
  return { ...w, parts, ink, hat, style: warm ? w.style & ~24 : 0, hem: top === PART.coat && !warm ? (skirt ? 0.9 : 0.4 + dice() * 0.6) : w.hem, loose: warm ? w.loose : 0.5, tights: w.style & 16 ? 0x24222a : w.tights, pockets: !w.pram && !pack && (w.pockets || has(0.4)) };
}

/** Axis times angle of the turn in qa, written into the row. */
function axis(o: Float32Array, i: number) { const s = qa.w < 0 ? -1 : 1, l = hypot(qa.x, qa.y, qa.z), k = l < 1e-6 ? 0 : s * 2 * atan2(l, s * qa.w) / l; o[i] = qa.x * k; o[i + 1] = qa.y * k; o[i + 2] = qa.z * k; }

interface List { mesh: THREE.Mesh; who: THREE.InstancedBufferAttribute; n: number }

/** All people of the town: how they look, move and are drawn. Where walkers go is decided in life.ts. */
export class People {
  readonly group = new THREE.Group();
  readonly all: Person[] = [];
  readonly groups: Group[] = [];
  /** One list per garment for every distance, so that nobody costs points for clothes that are not worn, and one that throws the shadows. */
  private near = new Map<number, List>(); private middle = new Map<number, List>(); private far = new Map<number, List>(); private caster = new Map<number, List>();
  private data: Float32Array; private folk: THREE.DataTexture; private feet: List;
  private eye = new THREE.Vector3(1e9, 0, 0); private ahead = new THREE.Vector3(0, 0, 1);
  private rnd = random(7); private clock = 0;
  /** Whether a place is part of a carriageway: there two walk side by side only while they cross, else one behind the other. */
  lane: (x: number, y: number, z: number) => boolean = () => false;

  constructor(private world: World, paces: number[]) {
    const r = this.rnd;
    // The slow ones are old, small or push a pram.
    for (const p of paces) this.all.push(this.person(p < 1.06 ? (r() < 0.62 ? 'old' : r() < 0.6 ? 'child' : 'parent') : p < 1.3 && r() < 0.14 ? 'child' : 'any'));
    for (const w of [...this.all]) if (!w.pram && !w.child && r() < 0.17) {
      const mate = this.person(w.old ? 'old' : r() < 0.3 ? 'child' : 'any'); w.mate = mate; mate.lead = w; this.all.push(mate);
    }
    this.gather();
    const n = this.all.length; this.all.forEach((w, i) => { w.row = i; w.a = new Float32Array(21); w.a[17] = 1; }); // arms, trunk and head; then how much they stand still, speed of the legs, slope and height of the ground
    this.data = new Float32Array(n * ROW * 4); this.folk = new THREE.DataTexture(this.data, ROW, n, THREE.RGBAFormat, THREE.FloatType);
    // What they wear in spring and autumn is the look they were made with.
    const made = this.all.map((w): Look => ({ ...w })), redress = (season: Season) => { this.all.forEach((w, i) => { const { parts, ink, hat, style, hem, loose, tights, pockets } = change(made[i], season); Object.assign(w, { parts, ink, hat, style, hem, loose, tights, pockets }); this.constant(w); }); this.folk.needsUpdate = true; };
    redress(current().season); onSeason(redress);
    const { show, depth } = materials(this.folk);
    const list = (geometry: THREE.InstancedBufferGeometry, material: THREE.Material): List => {
      const who = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage), mesh = new THREE.Mesh(geometry, material);
      geometry.setAttribute('who', who); geometry.instanceCount = 0; mesh.frustumCulled = false; mesh.receiveShadow = true; this.group.add(mesh); return { mesh, who, n: 0 };
    };
    // People are drawn before the town, so that nothing is painted twice behind them, and what lies outside on them (hats, hair,
    // coats) before what it covers. Further away houses may stand in front: there the depth of the walls goes first (occlude in kit.ts).
    const outside = [PART.beanie, PART.cap, PART.hat, PART.veil, PART.scarf, PART.backpack] as number[], layer = (p: number) => outside.includes(p) ? 0 : p >= PART.short && p <= PART.curly ? 1 : p && p < PART.trousers ? 2 : 3;
    for (const part of [0, ...Object.values(PART)]) if (part < PART.beard) [this.near, this.middle, this.far].forEach((to, i) => { const l = list(nobody(), show); l.mesh.renderOrder = [-1.5, -0.5, -0.1][i] + layer(part) / [10, 10, 100][i]; to.set(part, l); });
    this.far.get(0)!.mesh.onBeforeRender = (_r, _s, camera) => { this.eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(this.ahead); };
    // The simplest shapes throw all shadows, whose cells are coarser still; in the picture itself these lists draw nothing. What is
    // too small or lies too close to the body to change the outline is left out.
    const hidden = [PART.shirt, PART.stand, PART.glasses, PART.phone] as number[];
    for (const part of this.far.keys()) if (!hidden.includes(part)) {
      const caster = list(nobody(), show), shape = () => caster.mesh.geometry as THREE.InstancedBufferGeometry; this.caster.set(part, caster);
      caster.mesh.castShadow = true; caster.mesh.customDepthMaterial = depth; caster.mesh.receiveShadow = false;
      caster.mesh.onBeforeShadow = () => { shape().instanceCount = caster.n; }; caster.mesh.onAfterShadow = () => { shape().instanceCount = 0; };
    }
    // The soft shade under the feet, so that people stand on the ground in shaded streets too.
    const quad = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-PI / 2) as unknown as THREE.InstancedBufferGeometry);
    this.feet = list(quad, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { folk: { value: this.folk } },
      vertexShader: 'uniform highp sampler2D folk; attribute float who; varying vec2 p; void main(){ vec4 a = texelFetch(folk, ivec2(0, int(who + .5)), 0), h = texelFetch(folk, ivec2(1, int(who + .5)), 0); p = position.xz; float c = cos(a.w), s = sin(a.w); vec3 q = position * h.w; gl_Position = projectionMatrix * viewMatrix * vec4(a.x + q.x * c + q.z * s, a.y + .015, a.z + q.z * c - q.x * s, 1.); }',
      fragmentShader: 'varying vec2 p; void main(){ vec2 f = vec2(abs(p.x) - .09, p.y - .04) * vec2(13., 6.5), w = p * vec2(4.6, 4.2); gl_FragColor = vec4(0., 0., 0., (.5 * exp(-dot(f, f)) + .3 * exp(-dot(w, w))) * smoothstep(.47, .3, max(abs(p.x), abs(p.y)))); }' }));
    this.feet.mesh.receiveShadow = false; this.feet.mesh.renderOrder = 1;
    void shapes().then(({ near, middle, far }) => {
      const fill = (l: List, g: THREE.InstancedBufferGeometry) => { l.mesh.geometry.dispose(); g.setAttribute('who', l.who); g.instanceCount = 0; l.mesh.geometry = g; };
      for (const [part, g] of near) fill(this.near.get(part)!, g); for (const [part, g] of middle) fill(this.middle.get(part)!, g);
      for (const [part, g] of far) { const c = this.caster.get(part); if (c) fill(c, g.clone()); fill(this.far.get(part)!, g); }
    });
  }

  /** Writes what never changes: build, clothes, colours. */
  private constant(w: Person) {
    const o = this.data, i = w.row * ROW * 4, bits = (from: number) => [...w.parts, ...w.flags].reduce((m, b) => b > from && b <= from + 20 + (from ? 3 : 0) ? m | 1 << (b - from - 1) : m, 0);
    o[i + 11] = w.hat; o[i + 15] = w.head; o.set([w.fat, w.fem, w.kid, w.age], i + 36); o[i + 43] = w.loose; o[i + 44] = w.hem; o[i + 45] = w.style; o[i + 46] = w.seed;
    o.set(w.ink, i + 48); o.set(w.trait, i + 56); o[i + 60] = bits(0); o[i + 61] = bits(20); o[i + 62] = w.tights;
  }

  private person(kind: Parameters<typeof dress>[1]): Person {
    const r = this.rnd, look = dress(r, kind);
    return { ...look, x: 0, y: 0, z: 0, level: NaN, lag: 0, off: 0, check: 0, behind: 0, h: r() * 6.28, tall: look.size * 1.75, jump: 0, greeted: -9, lx: 0, lz: 0, v: 0, fresh: true, phase: r(), face: 0, seek: 0, look: 0, lookAt: 0, wave: 0, mood: r() * 6.28, next: 0, idle: Math.floor(r() * POSES), a: new Float32Array(17), row: 0, beside: r() < 0.5 ? -1 : 1 };
  }

  /** Small groups that stand and talk at the edge of the streets. */
  private gather() {
    const r = this.rnd;
    for (let i = 0; i < 34; i++) {
      const n = r() < 0.45 ? 2 : r() < 0.75 ? 3 : r() < 0.6 ? 4 : 1, g: Group = { x: 1e4, z: 1e4, seg: -1, around: [], all: [], speaker: 0, until: 0 }, a0 = r() * 6.28;
      for (let j = 0; j < n; j++) {
        const w = this.person(j && r() < 0.22 ? 'child' : r() < 0.25 ? 'old' : 'any'), a = a0 + j / n * 2 * PI + (r() - 0.5) * 0.35, d = n === 1 ? 0 : 0.58 / sin(PI / n);
        g.around.push([sin(a) * d, cos(a) * d]); w.home = { x: 1e4, z: 1e4, y: 0, group: g }; w.x = w.z = 1e4; w.h = w.face = n === 1 ? a : a + PI; g.all.push(w); this.all.push(w);
      }
      this.groups.push(g);
    }
  }

  /** Puts a group at a place, or takes it away (`seg` -1). */
  regroup(g: Group, seg: number, x = 1e4, z = 1e4, y = 0) {
    g.seg = seg; g.x = x; g.z = z;
    g.all.forEach((w, j) => { const h = w.home!; h.x = x + g.around[j][0]; h.z = z + g.around[j][1]; h.y = y; w.x = h.x; w.z = h.z; w.y = y; w.h = w.face; w.level = NaN; w.fresh = true; });
  }
  /** Whether a group has room there and is not next to another one. */
  vacant(x: number, z: number, y: number) {
    return ![-1.1, 0, 1.1].some(a => [-1.1, 0, 1.1].some(b => this.shut(x + a, z + b, y) || !this.level(x + a, z + b, y))) && !this.groups.some(g => hypot(g.x - x, g.z - z) < 14);
  }

  /** Someone heard the bell. */
  hear(w: Person, at: THREE.Vector3) { w.look = 1.8 + sin(w.mood) * 0.6; w.lookAt = atan2(at.x - w.x, at.z - w.z); }
  greet(w: Person) { w.wave = 1.7; }

  update(dt: number, rider: THREE.Vector3) {
    this.clock += dt;
    const lists = [...this.near.values(), ...this.middle.values(), ...this.far.values(), ...this.caster.values(), this.feet], casters = new Set(this.caster.values()), eye = this.far.get(0); for (const l of lists) l.n = 0;
    for (const g of this.groups) if (this.clock > g.until) { g.until = this.clock + 2.5 + this.rnd() * 4; g.speaker = Math.floor(this.rnd() * g.all.length); }
    for (const w of this.all) {
      const near = hypot(w.x - rider.x, w.z - rider.z);
      if (near > 5e3) { if (w.mate) w.mate.x = w.mate.z = 1e4; w.fresh = true; continue; } // nowhere
      if (w.home) this.stand(w, dt, rider, near); else if (w.mate) this.accompany(w, w.mate, dt, rider);
      if (near > SEEN) { w.fresh = true; continue; }
      if (near < 12) this.clear(w, dt, rider);
      this.move(w, dt, rider, near);
    }
    this.folk.needsUpdate = true;
    for (const l of lists) {
      if (!casters.has(l)) (l.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = l.n; l.mesh.visible = l.n > 0 || l === eye;
      l.who.clearUpdateRanges(); if (l.n) { l.who.addUpdateRange(0, l.n); l.who.needsUpdate = true; }
    }
  }

  /** Nobody stands between the camera and the bike or right before it, where bodies would be cut off by the edge of the picture; children, who are seen from above, least of all. */
  private clear(w: Person, dt: number, rider: THREE.Vector3) {
    const dx = rider.x - this.eye.x, dz = rider.z - this.eye.z, l = hypot(dx, dz); if (l > 9) return;
    const fx = l > 0.5 ? dx / l : this.ahead.x, fz = l > 0.5 ? dz / l : this.ahead.z, x = w.x - this.eye.x, z = w.z - this.eye.z, along = x * fx + z * fz, side = x * fz - z * fx, keep = w.child ? 1.9 : 1.15;
    if (along < -0.5 || along > l + 1.5 || Math.abs(side) >= keep) return;
    const k = (keep - Math.abs(side)) * (side < 0 ? -1 : 1) * (1 - Math.exp(-dt * 14)), nx = w.x + fz * k, nz = w.z - fx * k; if (!this.shut(nx, nz, w.level) && this.level(nx, nz, w.level)) { w.x = nx; w.z = nz; }
  }

  /** People in a group make room for the bike and come back afterwards. */
  private stand(w: Person, dt: number, rider: THREE.Vector3, near: number) {
    const { home } = w; if (!home) return;
    let tx = home.x, tz = home.z;
    const d = hypot(home.x - rider.x, home.z - rider.z);
    if (d < 2.4) { const k = (2.4 - d) / (d || 1); tx += (home.x - rider.x) * k; tz += (home.z - rider.z) * k; if (this.shut(tx, tz, home.y) || !this.level(tx, tz, home.y)) { tx = home.x; tz = home.z; } }
    const gap = hypot(tx - w.x, tz - w.z), go = gap < 0.02 ? 0 : min(gap, dt * (near < 3 ? 2.4 : 0.9)); if (go) { w.x += (tx - w.x) / gap * go; w.z += (tz - w.z) / gap * go; }
    for (const o of home.group.all) { // nobody walks through the others
      const sx = w.x - o.x, sz = w.z - o.z, s = hypot(sx, sz), room = 0.5 * (w.size + o.size); if (o === w || s >= room) continue;
      const k = min(room - s, dt * 1.5) / (s || 1); w.x += (sx || 0.01) * k; w.z += sz * k;
    }
    w.jump = max(0, w.jump - dt); this.settle(w, dt, home.y);
  }

  /** Keeps the second of two people who walk together beside the first. */
  private accompany(lead: Person, w: Person, dt: number, rider: THREE.Vector3) {
    const fx = sin(lead.h), fz = cos(lead.h), wide = max(0.95, 0.52 * (lead.size + w.size)) * w.beside;
    if ((w.check -= dt) <= 0) { // on the other side, or behind, where a wall is in the way; and they stay on that side
      const dry = !lead.seek, free = (gap: number) => !(dry && this.lane(lead.x + fz * gap, lead.level, lead.z - fx * gap)) && [0, 0.8, 1.7].every(f => { const x = lead.x + fz * gap + fx * f, z = lead.z - fx * gap + fz * f; return !this.shut(x, z, lead.level) && this.level(x, z, lead.level); });
      w.check = 0.25; w.off = 1; if (!free(wide)) { if (free(-wide)) w.beside = -w.beside; else { w.off = 0; w.check = 2; } }
    }
    const gap = Math.abs(wide) * w.beside; let tx = lead.x + fz * gap, tz = lead.z - fx * gap;
    if (!w.off) { const x = w.x - lead.x, z = w.z - lead.z, l = hypot(x, z), b = l > 0.8 ? 0.8 / l : 1; tx = lead.x + x * b; tz = lead.z + z * b; } // in the track of the other, also round a corner
    const d = hypot(tx - rider.x, tz - rider.z); if (d < 1.8) { const k = (1.8 - d) / (d || 1), nx = tx + (tx - rider.x) * k, nz = tz + (tz - rider.z) * k; if (this.level(nx, nz, lead.level)) { tx = nx; tz = nz; } }
    if (lead.fresh || hypot(tx - w.x, tz - w.z) > 6) { w.x = tx; w.z = tz; w.h = lead.h; w.fresh = true; }
    else { const k = 1 - Math.exp(-dt * 3.5); if (w.off) { w.x += lead.x - lead.lx; w.z += lead.z - lead.lz; } const e = hypot(tx - w.x, tz - w.z), go = min(k, d < 4 || this.shut(w.x, w.z, lead.level) ? 1 : 1.6 * dt / (e || 1)); w.x += (tx - w.x) * go; w.z += (tz - w.z) * go; }
    // Whatever happened: nobody in a wall or beside a bridge, there is always room where the other one walks.
    for (let i = 0; i < 6 && (this.shut(w.x, w.z, lead.level) || Math.abs(this.foot(w.x, w.z, lead.level, lead.level) - lead.level) > 0.4); i++) { const f = i < 5 ? 0.7 : 0; w.x = lead.x + (w.x - lead.x) * f; w.z = lead.z + (w.z - lead.z) * f; }
    w.face = lead.face; w.jump = max(0, w.jump - dt); this.settle(w, dt, lead.level);
  }

  /** The start when the bell rings; the old do it more gently. */
  /** Whether something stands at a point, for somebody at height y. */
  private shut(x: number, z: number, y: number) { return this.world.blocked(x, z, this.world.depth(x, z, y)); }

  /** Whether the ground at a point is about as high as `y`, so that somebody can step aside to there. */
  level(x: number, z: number, y: number) { return Math.abs(this.foot(x, z, y, y) - y) < 0.3; }

  /** Like `footing`, but where a deck begins a small step above the land one stands on it at once: it is drawn above the land and would hide the feet. */
  private foot(x: number, z: number, was: number, guide: number) {
    const { world } = this; if (world.bores.floor(x, z, guide + 0.5) !== null) return footing(world, x, z, was, guide);
    const t = world.terrain(x, z), d = world.deck(x, z, guide + 1.7); if (d === null || d <= t) return t;
    return d - t < 0.35 && Math.abs(d - guide) < 0.35 ? d : footing(world, x, z, was, guide);
  }

  /** Height of the ground at a point of a line. */
  ground(p: Way) { return this.foot(p.x, p.z, NaN, p.y); }

  /** Puts the feet on the ground; a small step is made in a few frames, a hand's breadth beside the ground at most. Only over a hole at the edge of a wall or bridge one goes on more evenly. */
  settle(w: Person, dt: number, guide: number) {
    const y = this.foot(w.x, w.z, w.level, guide), lag = w.lag + w.level - y;
    w.lag = lag === lag && Math.abs(lag) < 0.6 ? max(-0.36, min(0.36, lag)) * Math.exp(-dt * 9) : 0; w.level = y; w.y = y + w.lag + this.hop(w);
  }

  /**
   * How far beside a line one can walk, at most `want` metres to the right, at the points `p` and `q` of it, where the ground is at `h` and `k`. The terrain is a coarse grid:
   * beside a wall it is a ramp, so the ground is followed from the line outwards, and where it begins to fall or rise is the end.
   */
  room(p: Way, q: Way, h: number, k: number, want: number) {
    const n = Math.ceil(Math.abs(want) / 0.5); let best = 0, here = 0, a = h, b = k;
    for (let i = 1; i <= n; i++) {
      const s = want * i / n, px = p.x - p.dz * s, pz = p.z + p.dx * s, qx = q.x - q.dz * s, qz = q.z + q.dx * s, c = this.foot(px, pz, a, p.y), d = this.foot(qx, qz, b, q.y);
      if (Math.abs(c - a) > 0.14 || Math.abs(d - b) > 0.14 || Math.abs(c - h) > 0.3 || Math.abs(d - k) > 0.3) break;
      a = c; b = d; if (!this.shut(px, pz, p.y)) { here = s; if (!this.shut(qx, qz, q.y)) best = s; }
    }
    return best || (here && this.shut(p.x, p.z, p.y) ? here : 0); // some lines run through the corner of a house
  }

  /** Whether one can walk straight from the end of a line to the next one: some lie three metres apart with a wall or a house between them. */
  passage(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    const n = Math.ceil(hypot(tx - x, tz - z) / 0.4); let h = this.foot(x, z, NaN, y);
    for (let i = 1; i <= n; i++) {
      const k = i / n, px = x + (tx - x) * k, pz = z + (tz - z) * k, g = this.foot(px, pz, h, y + (ty - y) * k); if (Math.abs(g - h) > 0.25 || (i < n && this.shut(px, pz, y + (ty - y) * k))) return false; h = g;
    }
    return true;
  }

  hop(w: Person) { return sin(w.jump / 0.5 * PI) * (w.old ? 0.05 : 0.22); }

  private move(w: Person, dt: number, rider: THREE.Vector3, near: number) {
    if (w.fresh) { w.lx = w.x; w.lz = w.z; w.fresh = false; }
    const dx = w.x - w.lx, dz = w.z - w.lz, d = hypot(dx, dz); w.lx = w.x; w.lz = w.z;
    const ease = (r: number) => 1 - Math.exp(-dt * r), speed = d > 3 || dt < 1e-5 ? w.v : min(5, d / dt); w.v += (speed - w.v) * ease(10);
    // The body turns to where it really goes, also when it makes way for the bike.
    const facing = w.v > 0.3 && d > 1e-5 ? atan2(dx, dz) : w.face; const off = wrap(facing - w.h); const turned = off * ease(w.v > 0.3 ? 7 : 3.5); w.h += turned;

    // Legs. The phase follows the way covered, so that the feet stay where they stand. Speeds are compared as for a body of 1.75 m: small people make more and shorter steps.
    const a = w.a, v = w.v / Math.sqrt(w.size), pace = d > 3 || dt < 1e-5 ? v : speed / Math.sqrt(w.size), stands = a[17] >= 1, on = smooth(min(v, pace), 0.08, 0.3);
    if (stands && on > 0) w.phase = (w.phase + 0.99) % 1 < 0.5 ? 0.24 : 0.74; // whoever starts has one foot under the body and the other one beside it in the air
    a[17] = clamp(a[17] + clamp(1 - on - a[17], -dt * 5, dt * 2.4), 0, 1); a[18] = stands ? pace : a[18] + (v - a[18]) * ease(4) * min(1, pace / 0.3); // who stops keeps the length of the last step and draws the feet together
    if (d > 1e-3 && d < 1 && w.level === w.level) a[19] += (clamp((w.level - a[20]) / d, -0.5, 0.5) - a[19]) * min(1, d * 2.5); if (w.level === w.level) a[20] = w.level;
    const still = a[17], step = 1 - still, slope = a[19] * step, shuffle = min(1, Math.abs(turned) / max(dt, 1e-4) * 0.8) * still; gait(max(a[18], 0.05), w.old, slope);
    w.phase = (w.phase + min(d, 1) / w.size / G.stride * (still < 1 ? 1 : 0) + shuffle * dt * 1.1) % 1;
    const u = w.phase, { duty } = G, hop = min(1, w.jump * 5), shift = clamp(a[16] / 0.035, -1, 1), lag = Math.abs(w.lag) < 0.002 ? 0 : w.lag / w.size, plain = !still && !hop && !lag && Math.abs(slope) < 0.01;
    // The hip drops on the side of the free leg.
    const roll = 0.045 * cos((u - duty / 2) * 2 * PI) * step + 0.075 * shift * still; let hip = height(u); hip += ((w.old ? FULL - 0.012 : FULL) - hip) * still + min(-0.17 * slope, 0.25 * slope); // on a slope one foot is lower
    for (let i = 0; i < 2; i++) {
      const t = (u + i * 0.5) % 1, l = legs[i], air = t >= duty, side = (i ? -1 : 1) * roll * LEG_X; l[4] = 0;
      if (air) swing((t - duty) / (1 - duty), l); else sole(t / duty, l);
      if (air && plain) { l[4] = 1; continue; } // these are angles already
      if (air) { const h = l[0], k = h - l[1]; l[0] = J.thigh * sin(h) + J.shin * sin(k); l[1] = height(u) + side - J.thigh * cos(h) - J.shin * cos(k); }
      if (slope) { l[1] += l[0] * slope; l[2] += clamp(slope, -0.25, 0.25); }
      if (still) { // the foot behind comes first, then the other one; turning on the spot they are lifted in turns
        const first = t > (t + 0.5) % 1, b = first ? smooth(still, 0, 0.55) : smooth(still, 0.45, 1), s = max(0, (t - duty) / (1 - duty)), z = (i ? -0.012 : 0.012) + (i ? max(0, shift) : max(0, -shift)) * 0.05, gap = z - l[0]; // the free leg stands a little in front
        l[0] += gap * b; l[1] += (J.ankle + 0.2 * s * (1 - s) * shuffle - l[1]) * b + min(0.05, Math.abs(gap) * 0.3) * 4 * b * (1 - b); l[2] *= 1 - b; l[3] *= 1 - b;
      }
      l[1] -= lag; // the body follows the ground a little late, the feet do not
      if (hop) { l[1] += 0.05 * hop; l[2] -= 0.4 * hop; }
      hip = min(hip, l[1] + Math.sqrt(max(0.1, (LEG * 0.9995) ** 2 - l[0] ** 2)) - side);
    }
    for (let i = 0; i < 2; i++) { const l = legs[i]; if (!l[4]) { reach(l[0], hip - l[1] + (i ? -1 : 1) * roll * LEG_X, J.thigh, J.shin); l[0] = R[0]; l[1] = R[1]; } }

    // Head: towards the bell, the passing bike, the one who speaks, or just around.
    w.look = max(0, w.look - dt); w.wave = max(0, w.wave - dt);
    if (this.clock > w.next) { w.next = this.clock + 1.5 + this.rnd() * 4; w.mood = this.rnd() * 6.28; if (this.rnd() < 0.3) w.idle = Math.floor(this.rnd() * POSES); }
    const group = w.home?.group, talk = !!group && group.all.length > 1, speaker = talk ? group.all[group.speaker] : undefined, speaks = speaker === w;
    let gaze = sin(w.mood) * (w.home && !talk ? 0.7 : 0.28), nod = -0.04 + 0.05 * cos(w.mood * 3), T = this.clock + w.phase;
    if (w.look > 0 || w.wave > 0) { w.lookAt = atan2(rider.x - w.x, rider.z - w.z); gaze = clamp(wrap(w.lookAt - w.h), -1.35, 1.35); nod = 0; }
    else if (w.seek || w.lead?.seek) { gaze = w.seek || w.lead!.seek; nod = 0; }
    else if (near < 7 && cos(w.mood) > -0.2) { const g = wrap(atan2(rider.x - w.x, rider.z - w.z) - w.h); if (Math.abs(g) < 1.7) gaze = clamp(g, -1.2, 1.2); }
    else if (speaker) { const to = speaks ? group!.all[(group!.speaker + 1 + Math.floor(T / 2.3) % (group!.all.length - 1)) % group!.all.length] ?? speaker : speaker; gaze = clamp(wrap(atan2(to.x - w.x, to.z - w.z) - w.h), -1, 1); nod = clamp((to.tall - w.tall) * 0.7, -0.45, 0.45) + (speaks ? 0.04 * sin(T * 5) : 0.07 * max(0, sin(T * 1.1 + w.mood)) * sin(T * 6)); }

    else if ((w.mate || w.lead) && cos(w.mood * 2) > 0) { const to = (w.mate ?? w.lead)!; gaze = clamp(wrap(atan2(to.x - w.x, to.z - w.z) - w.h), -1, 1); nod = clamp((to.tall - w.tall) * 0.5, -0.35, 0.35); }

    // Arms swing against the legs; on top of that what the hands do.
    const free = step * (w.old ? 0.6 : 1), c = cos(u * 2 * PI), { run } = G, wide = 0.05 + max(0, w.fat) * 1.5;
    let sweep = (0.14 + 0.19 * min(1.6, v)) * free;
    const quiet = w.home && w.v < 0.4, phone = !!quiet && !talk && w.seed > 0.55, carries = w.parts.includes(PART.tote), loose = [1, 1]; let phoning = false, prop = 0;
    const rests = w.pockets && !quiet && run < 0.1 ? stance(w, 1) : stance(w, quiet ? w.idle : 0), arm = [[...rests[0]], [...rests[1]]];
    if (phone && w.look <= 0) { arm[1] = hold(w, 0.06, 1.24, 0.29, 0.6, 0.55, 0.6); phoning = true; nod = -0.4; gaze *= 0.15; }
    if (speaks && quiet) arm[sin(w.mood) > 0 ? 0 : 1] = hold(w, 0.2 + 0.05 * sin(T * 2.3), 1.1 + 0.06 * sin(T * 3.1), 0.25 + 0.05 * sin(T * 2.7), 0.25, 0.9 + 0.3 * sin(T * 2.1), 0.15);
    if (w.strap && !run) arm[0] = hold(w, 0.125, 1.25, 0.15 + w.fat, 0.6, 0.6, 1.1);
    if (run > 0) for (const p of arm) { p[1] += run; p[3] = 0.35; p[5] = 0.9; }
    if (hop && !w.pram) for (const p of arm) { p[0] = 0.4; p[1] = 1; p[2] = 0.35; p[5] = 0.2; }
    if (carries && !hop) arm[1] = [0.02, 0.06, 0.1, 0, 0, 1.2];
    if (w.wave > 0 && !w.pram) arm[0] = [2.2, 0.75, 0.42 + 0.2 * sin(this.clock * 11), -0.5, 0.2, 0.08];
    const lift = w.stoop * 0.35;
    if (w.pram) arm[0] = arm[1] = hold(w, 0.15, 1.0 + lift, 0.35 - lift, 0.25, 1.35, 1.1);
    if (w.stick) { // the stick moves with the left foot
      const q = u < duty ? G.front - u * G.stride : mix(G.front - duty * G.stride, G.front, smooth(u, duty, 1)), z = q * step + 0.12, tip = u < duty ? 0 : 0.06 * sin((u - duty) / (1 - duty) * PI) * step, hz = 0.2 + z * 0.35, len = 0.89;
      const hy = tip + Math.sqrt(max(0.1, len * len - (z + 0.1 - hz) ** 2)); arm[1] = hold(w, 0.25, hy + lift * 0.5, hz - lift * 0.4, 0.05, 0, 1.3); prop = Math.asin(clamp((z + 0.1 - hz) / len, -0.6, 0.6)) - w.stoop;
    }
    arm.forEach((p, i) => { if (w.pram || p[5] < 0 || (i && (w.stick || phoning || carries)) || (!i && (w.strap || w.wave > 0))) loose[i] = carries && i ? 0.35 : 0; else p[2] = max(p[2], wide); });
    const sway = quiet ? 0.035 * sin(this.clock * 0.3 + w.tall * 40) : 0, k = ease(6);
    for (let i = 0; i < 12; i++) { const p = arm[i < 6 ? 0 : 1][i % 6]; a[i] += (p - a[i]) * (w.pram || (w.stick && i > 5) ? 1 : k); }
    const chest = clamp(gaze, -1, 1) * (w.look > 0 || w.wave > 0 ? 0.35 : 0.12), lean = w.stoop + 0.02 * step + 0.13 * run + (speaks ? 0.03 * sin(T * 1.7) : 0);
    a[12] += (chest - a[12]) * k; a[13] += (lean - a[13]) * k; a[14] += (gaze - chest - a[14]) * ease(5); a[15] += (nod + lean * 0.75 - a[15]) * k; a[16] += (sway - a[16]) * ease(4);
    if (hop) hip -= 0.07 * hop * 0.5;

    const away = hypot(w.x - this.eye.x, w.y + 1 - this.eye.y, w.z - this.eye.z), before = (w.x - this.eye.x) * this.ahead.x + (w.y + 1 - this.eye.y) * this.ahead.y + (w.z - this.eye.z) * this.ahead.z;
    const seen = before > -2, casts = away < 140; if (!seen && !casts) return;
    // Up and down is made by size: the ground stays the ground, the angles of the legs stay as they are, and the head has the most of it.
    const show = smooth(away, FROM, TO), beat = -cos(4 * PI * (u - G.at)) * step, extra = max(0, (LIFT[0] + (LIFT[1] - LIFT[0]) * show) * (w.pram || w.old ? 0.65 : 1) - 2 * G.bob) * min(1, G.stride) * (1 - 0.6 * hop), lift_ = 1 + extra / 2 / 1.75 * beat;
    sweep *= 1 + 0.3 * show * (1 - run);
    const o = this.data, i = w.row * ROW * 4, l0 = -sweep * c * loose[0], r0 = sweep * c * loose[1], twist = (0.1 + 0.07 * show) * c * step * (w.pram ? 0.3 : 1), sideways = a[16] + (0.014 + 0.014 * show) * (1 - 0.5 * run) * cos((u - duty / 2) * 2 * PI) * step; // over the leg that carries
    o[i] = w.x; o[i + 1] = w.y; o[i + 2] = w.z; o[i + 3] = w.h; o[i + 4] = sideways; o[i + 5] = hip - J.hip; o[i + 6] = roll; o[i + 7] = w.size * lift_;
    o[i + 8] = a[13] - (0.008 + 0.01 * show) * beat; o[i + 9] = a[12] + twist; o[i + 10] = -roll * 1.25;
    qa.setFromAxisAngle(Y, a[14] - twist).multiply(qb.setFromAxisAngle(X, -a[15] - (0.012 + 0.02 * show) * beat)).multiply(qb.setFromAxisAngle(Z, roll * 0.3 + 0.05 * sin(w.mood * 2) * still)); axis(o, i + 12);
    for (let j = 0; j < 2; j++) {
      const s = j ? -1 : 1, d = j ? r0 : l0, p = j * 6, q = i + 16 + j * 4;
      qa.setFromAxisAngle(Z, s * a[p + 2]).multiply(qb.setFromAxisAngle(X, -(a[p] + d))).multiply(qb.setFromAxisAngle(Z, -s * REST)); axis(o, q); o[q + 3] = a[p + 1] + max(0, d) * 0.7;
      o[i + 24 + j * 2] = a[p + 3]; o[i + 25 + j * 2] = a[p + 4]; o[i + 40 + j] = a[p + 5];
      const g = i + 28 + j * 4, l = legs[j]; o[g] = l[0]; o[g + 1] = j ? legs[0][3] - l[3] : 0.045 * still - 0.03 * step; o[g + 2] = l[1]; o[g + 3] = l[2] - l[0] + l[1];
    }
    o[i + 42] = prop; o[i + 46] = w.seed + ((this.clock * 0.24 + w.seed * 7) % 1 < 0.028 ? 200 : 0);
    // The eyes go ahead of the head, but never far.
    o[i + 63] = clamp((gaze - chest - a[14]) * 0.6, -0.3, 0.3) + 0.05 * sin(w.mood * 5); o[i + 47] = clamp((nod + lean * 0.75 - a[15]) * 0.5, -0.15, 0.15) - (phoning ? 0.2 : 0.02);
    const add = (l?: List) => { if (l) l.who.array[l.n++] = w.row; }, wear = (by: Map<number, List>) => { add(by.get(0)); for (const p of w.parts) add(by.get(p)); if (phoning) add(by.get(PART.phone)); };
    if (seen) {
      wear(away < NEAR ? this.near : away < MIDDLE ? this.middle : this.far);
      if (away < 40) add(this.feet);
    }
    o[i + 61] = phoning ? (o[i + 61] | 1 << (PART.phone - 21)) : (o[i + 61] & ~(1 << (PART.phone - 21)));
    if (casts) wear(this.caster);
  }
}
