import * as THREE from 'three';
import { INSTANCE, J, PART, body, clock, materials } from './body';
import { random } from './kit';
import type { Road, World } from './world';

const { PI, sin, cos, hypot, atan2, max, min } = Math;
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, wrap = (a: number) => atan2(sin(a), cos(a));
type Rnd = () => number;

/** What a person looks like; constant for life. Colours are sRGB numbers, the shader unpacks them. */
interface Look { size: number; fat: number; shape: number; head: number; mask: number; hem: number; code: number; ink: number[]; stoop: number; stick: boolean; pram: boolean; old: boolean; child: boolean }

const SKINS = [0xe6b999, 0xdba786, 0xe4bb9d, 0xcf9c77, 0xe6b999, 0xdcab88, 0xd39f7a, 0xe8c1a5, 0xc48f6a, 0xb57f58, 0x8a5a3c, 0x63402c, 0xdaa886, 0xe2b394];
const HAIRS = [0x2a1d15, 0x4a3222, 0x6b4a2e, 0x14100e, 0x8a6239, 0xb48a55, 0x3a2719, 0x7c3f22], GREY = [0xb9b6b0, 0x8f8c88, 0xdedbd4, 0x6f6b67];
const COATS = [0x2b3544, 0x5a2f2a, 0x9a8466, 0x3d4a38, 0x24262a, 0x8c3b33, 0xb99a4a, 0x574a66, 0x6d7f88, 0xcfc6b5, 0x2f5560, 0x7d7468, 0x3a3f58, 0x9a5a3a], SHIRTS = [0xe8e6df, 0x9fb4c6, 0x3b4c63, 0xb5533f, 0x6e8a74, 0xd8c9a8, 0x2a2c30, 0xc98f96, 0x54708c, 0xdcb95a];
const TROUSERS = [0x2c3a50, 0x3e4e66, 0x26282c, 0x5b5246, 0x8a7c66, 0x3a3c40, 0x55616b, 0x1e222b, 0x6a5a4a], SKIRTS = [0x2a2d38, 0x6b3038, 0x4a5a4a, 0x8a6f52, 0x37475e, 0x5a4660], SHOES = [0x1c1a19, 0x4a3323, 0xd9d6cf, 0x2d3440, 0x6b4a30, 0x8a8a88];
const WARM = [0xa83c36, 0xd8a93c, 0x36506e, 0xe3ddcd, 0x5c7a5c, 0x7a4a66, 0x30343a, 0xc56a3a], BAGS = [0x3a2c22, 0x23262b, 0x7a5236, 0x37506a, 0x8c3a34, 0x5a6048, 0xb59a70];

function dress(r: Rnd, kind: 'any' | 'child' | 'old' | 'parent'): Look {
  const from = <T,>(a: T[]) => a[Math.floor(r() * a.length)], has = (p: number) => r() < p, bits: number[] = [];
  const child = kind === 'child', old = kind === 'old', woman = has(0.5), skin = from(SKINS), dark = [0x8a5a3c, 0x63402c, 0xb57f58].includes(skin);
  let hair = old || (!child && has(0.12)) ? from(GREY) : dark ? from([0x14100e, 0x1d1613, 0x2a1d15]) : from(HAIRS);
  const age = old ? 2 : child ? 3 : 0, coat = !child && has(old ? 0.45 : 0.28), summer = !coat && !old && has(0.28), jacket = !coat && !summer && has(0.72);
  // Hair, then what sits on it.
  const veil = woman && !child && has(0.05);
  if (veil) bits.push(PART.headscarf);
  else {
    const style = woman ? from(old ? ['short', 'bob', 'bun', 'curly', 'short'] as const : ['long', 'bob', 'long', 'tail', 'bun', 'short'] as const) : old ? from(['bald', 'short', 'bald'] as const) : has(0.1) && !child ? 'bald' : 'short';
    const curly = dark && !old && has(0.5) && (style === 'short' || style === 'bob');
    const hat = has(old ? 0.3 : child ? 0.35 : 0.2) ? (old ? from([PART.hat, PART.cap, PART.beanie]) : child ? from([PART.beanie, PART.cap]) : from([PART.beanie, PART.beanie, PART.cap, PART.hat])) : 0;
    bits.push(hat && (curly || style === 'bun' || style === 'curly') ? PART.short : curly ? PART.curly : PART[style]); if (style === 'tail' && hat) bits.push(PART.tail);
    if (hat) bits.push(hat);
  }
  if (!woman && !child && has(0.3)) bits.push(PART.beard);
  if (!woman) bits.push(24); // stronger brows
  if (!child && has(old ? 0.55 : 0.2)) bits.push(PART.glasses);
  // Clothes.
  const skirt = woman && !coat && has(child ? 0.25 : 0.3); let pattern = 0, cut = 0, hem = 1, loose = 1 + Math.floor(r() * 2);
  if (coat) { bits.push(PART.coat, PART.skirt); pattern = from([3, 2, 3, 6]); hem = 0.75 + r() * 0.45; }
  else if (jacket) pattern = from([2, 3, 5, 2, 3, 5]); else pattern = from([0, 0, 1, 4, 0]);
  if (skirt) { bits.push(PART.skirt); hem = child ? 0.85 : 0.85 + r() * 0.6; cut = 2; } else if (summer && has(child ? 0.6 : 0.3)) cut = 1;
  if (coat || jacket) { bits.push(pattern !== 6 && has(0.35) ? PART.hood : PART.collar); if (has(0.35)) bits.push(PART.scarf); } else if (has(0.35)) bits.push(PART.collar);
  if (woman && !coat && !jacket) loose = 1;
  // Something to carry.
  const pram = kind === 'parent', stick = old && has(0.45);
  if (pram) bits.push(PART.pram); if (stick) bits.push(PART.stick);
  if (has(child ? 0.45 : 0.2)) bits.push(PART.backpack); else if (woman && has(0.45)) bits.push(PART.bag); if (!pram && !stick && !child && has(0.2)) bits.push(PART.tote);
  const top = coat || jacket ? from(child ? WARM : COATS) : from(SHIRTS), inner = coat || jacket ? from(SHIRTS) : top === 0xe8e6df ? from([0x2f4a6b, 0x8c3b33, 0x3d5a48]) : 0xe4e0d6;
  if (hair === top) hair = HAIRS[1];
  const tights = skirt ? from([0x1d1d22, 0x2a2430, skin]) : 0, trousers = from(TROUSERS), below = skirt ? from(SKIRTS) : trousers;
  const size = child ? 0.6 + r() * 0.24 : (woman ? 0.945 : 1.01) + (r() + r() - 1) * 0.075 - (old ? 0.025 : 0);
  return {
    size, child, old, stick, pram, hem, stoop: old ? 0.06 + r() * 0.16 : 0.02, shape: child ? 0 : woman ? -0.6 - r() * 0.5 : 0.4 + r() * 0.7,
    fat: child ? -0.004 : max(-0.008, (r() ** 2) * 0.062 - 0.008 + (old ? 0.008 : 0)), head: child ? 1.48 - size * 0.42 : 1 + (1 - size) * 0.5,
    mask: bits.reduce((m, b) => m | 1 << (b - 1), 0), code: pattern + (summer ? 8 : 0) + cut * 16 + loose * 64 + age * 256 + Math.floor(r() * 255) * 1024,
    // skin, hair, top, legs, shoes, hat and scarf, bag, second colour. Legs under a skirt take their colour from slot 8.
    ink: [skin, hair, top, below, from(SHOES), from(WARM), from(BAGS), skirt ? tights || inner : inner],
  };
}

interface Person extends Look {
  x: number; y: number; z: number; h: number; tall: number; jump: number; greeted: number;
  /** Where the body stood in the last frame, for the true speed over ground. */
  lx: number; lz: number; v: number; fresh: boolean; phase: number;
  /** Direction to face when not moving. */
  face: number; look: number; lookAt: number; wave: number; mood: number; next: number; idle: number;
  /** Eased joint angles: shoulder, elbow, spread and inward turn for left and right, chest turn, lean, head turn, head pitch, sway. */
  a: Float32Array;
  home?: { x: number; z: number; y: number; group: Group };
  /** Someone who walks beside this person; `lead` is the way back. */
  mate?: Person; lead?: Person; beside: number;
}
interface Group { x: number; z: number; all: Person[]; speaker: number; until: number }

const LEG = J.thigh + J.shin, FULL = J.hip - 0.008;
/** Two bones that reach from a joint to a point: angle of the first bone against the straight line, bend between them, direction of the line. */
function reach(z: number, down: number, a: number, b: number): number[] {
  const d = clamp(hypot(z, down), Math.abs(a - b) + 0.01, (a + b) * 0.9996), dir = atan2(z, down);
  return [Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)), dir];
}

const F = [0, 0, 0];
/** Ankle position and pitch of the foot at u in the stride. On the ground the sole moves back exactly as fast as the body goes forward. */
function foot(u: number, stride: number, duty: number, lift: number, out = F) {
  const pivot = (z: number, pitch: number) => { // sole rolls over the heel or over the ball
    const f = pitch > 0 ? -0.05 : 0.125, c = cos(pitch), s = sin(pitch); out[0] = z + f - (f * c + J.ankle * s); out[1] = J.ankle * c - f * s; out[2] = pitch;
  };
  const drive = min(1, stride / 1.2), strike = 0.32 * drive, push = -0.95 * drive, half = stride * duty * 0.5, front = half + 0.02, back = 0.02 - half;
  if (u < duty) { const k = u / duty; pivot(front - k * 2 * half, k < 0.5 ? strike * (1 - smooth(k, 0, 0.16)) : push * smooth(k, 0.52, 1) ** 1.3); return out; }
  const s = (u - duty) / (1 - duty), v = -stride * (1 - duty), s2 = s * s, s3 = s2 * s;
  pivot(back, push); const z0 = out[0], y0 = out[1]; pivot(front, strike); const z1 = out[0], y1 = out[1];
  out[0] = (2 * s3 - 3 * s2 + 1) * z0 + (s3 - 2 * s2 + s) * v + (3 * s2 - 2 * s3) * z1 + (s3 - s2) * v;
  out[1] = y0 + (y1 - y0) * smooth(s, 0, 0.8) + lift * sin(PI * s ** 0.8);
  out[2] = push + (strike - push) * smooth(s, 0, 0.85);
  return out;
}

const IDLE = [ // left and right arm: shoulder, elbow, spread, inward turn
  [0.04, 0.22, 0, 0.1, 0.04, 0.24, 0, 0.1], [-0.3, 0.85, 0.1, 0.5, -0.3, 0.85, 0.1, 0.5], [0.22, 1.05, 0.02, 0.85, 0.2, 1.1, 0.02, 0.8], [0.05, 0.25, 0, 0.1, -0.3, 0.85, 0.1, 0.5], [0.3, 1.75, 0.04, 1.15, 0.36, 1.7, 0.04, 1.1],
];
const PHONE = [0.02, 0.24, 0.05, 0.1, 0.5, 1.75, 0.02, 0.55];

const STRIDE = INSTANCE.length * 4, NEAR = 9, MIDDLE = 45;

/** All people of the town: how they look, move and are drawn. Where walkers go is decided in life.ts. */
export class People {
  readonly group = new THREE.Group();
  readonly all: Person[] = [];
  private groups: Group[] = [];
  private levels: { mesh: THREE.Mesh; data: Float32Array; buffer: THREE.InstancedInterleavedBuffer; n: number }[] = [];
  private eye = new THREE.Vector3(1e9, 0, 0); private ahead = new THREE.Vector3(0, 0, 1);
  private rnd = random(7); private clock = 0;

  constructor(private world: World, paces: number[], squares: Road[]) {
    const r = this.rnd;
    // The slow ones are old, small or push a pram.
    for (const p of paces) this.all.push(this.person(p < 1.06 ? (r() < 0.62 ? 'old' : r() < 0.6 ? 'child' : 'parent') : p < 1.3 && r() < 0.14 ? 'child' : 'any'));
    for (const w of [...this.all]) if (!w.pram && !w.child && r() < 0.17) {
      const mate = this.person(w.old ? 'old' : r() < 0.3 ? 'child' : 'any'); w.mate = mate; mate.lead = w; this.all.push(mate);
    }
    this.gather(squares);
    const { show, depth } = materials(), n = this.all.length;
    const level = (geometry: THREE.InstancedBufferGeometry) => {
      const data = new Float32Array(n * STRIDE), buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE).setUsage(THREE.DynamicDrawUsage);
      INSTANCE.forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
      const mesh = new THREE.Mesh(geometry, show); mesh.frustumCulled = false; mesh.receiveShadow = true; this.group.add(mesh);
      this.levels.push({ mesh, data, buffer, n: 0 }); return mesh;
    };
    const near = body(0), middle = body(1), far = body(2); level(near); level(middle); level(far);
    this.levels[0].mesh.onBeforeRender = (_r, _s, camera) => { this.eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(this.ahead); };
    // Two more instance lists of the simpler shapes throw all shadows; in the picture itself they draw nothing.
    [middle, far].forEach((g, i) => {
      const caster = level(g.clone()), shape = caster.geometry as THREE.InstancedBufferGeometry;
      caster.castShadow = true; caster.customDepthMaterial = depth; caster.receiveShadow = false; shape.instanceCount = 0;
      caster.onBeforeShadow = () => { shape.instanceCount = this.levels[3 + i].n; }; caster.onAfterShadow = () => { shape.instanceCount = 0; };
    });
  }

  private person(kind: Parameters<typeof dress>[1]): Person {
    const r = this.rnd, look = dress(r, kind);
    return { ...look, x: 0, y: 0, z: 0, h: r() * 6.28, tall: look.size * 1.75, jump: 0, greeted: -9, lx: 0, lz: 0, v: 0, fresh: true, phase: r(), face: 0, look: 0, lookAt: 0, wave: 0, mood: r() * 6.28, next: 0, idle: Math.floor(r() * IDLE.length), a: new Float32Array(13), beside: r() < 0.5 ? -1 : 1 };
  }

  /** Small groups that stand and talk at the edge of the pedestrian streets. */
  private gather(squares: Road[]) {
    const r = this.rnd;
    for (let tries = 0; this.groups.length < 26 && tries < 4000; tries++) {
      const road = squares[Math.floor(r() * squares.length)], i = Math.floor(r() * (road.p.length / 3 - 1)) * 3, k = r(), p = road.p;
      const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], l = hypot(dx, dz) || 1, side = (r() < 0.5 ? -1 : 1) * max(0.8, road.w / 2 - 1.1);
      const x = p[i] + dx * k - dz / l * side, z = p[i + 2] + dz * k + dx / l * side, y = p[i + 1] + (p[i + 4] - p[i + 1]) * k;
      if ([-1.1, 0, 1.1].some(a => [-1.1, 0, 1.1].some(b => this.world.blocked(x + a, z + b))) || this.groups.some(g => hypot(g.x - x, g.z - z) < 14)) continue;
      if (this.groups.length < 14 && hypot(x + 90, z - 20) > 190) continue; // the old town is the liveliest part
      const n = r() < 0.45 ? 2 : r() < 0.75 ? 3 : r() < 0.6 ? 4 : 1, g: Group = { x, z, all: [], speaker: 0, until: 0 }, a0 = r() * 6.28;
      for (let j = 0; j < n; j++) {
        const w = this.person(j && r() < 0.22 ? 'child' : r() < 0.25 ? 'old' : 'any'), a = a0 + j / n * 2 * PI + (r() - 0.5) * 0.35, d = n === 1 ? 0 : 0.5 + n * 0.07;
        w.home = { x: x + sin(a) * d, z: z + cos(a) * d, y, group: g }; w.x = w.home.x; w.z = w.home.z; w.h = w.face = n === 1 ? a : a + PI; w.y = y;
        g.all.push(w); this.all.push(w);
      }
      this.groups.push(g);
    }
  }

  /** Someone heard the bell. */
  hear(w: Person, at: THREE.Vector3) { w.look = 1.8 + sin(w.mood) * 0.6; w.lookAt = atan2(at.x - w.x, at.z - w.z); }
  greet(w: Person) { w.wave = 1.7; }

  update(dt: number, rider: THREE.Vector3) {
    this.clock += dt; clock.value = this.clock;
    for (const l of this.levels) l.n = 0;
    for (const g of this.groups) if (this.clock > g.until) { g.until = this.clock + 2.5 + this.rnd() * 4; g.speaker = Math.floor(this.rnd() * g.all.length); }
    for (const w of this.all) {
      const near = hypot(w.x - rider.x, w.z - rider.z);
      if (w.home) this.stand(w, dt, rider, near); else if (w.mate) this.accompany(w, w.mate, dt, rider);
      if (near > 240) { w.fresh = true; continue; }
      this.move(w, dt, rider, near);
    }
    for (const [i, l] of this.levels.entries()) {
      if (i < 3) (l.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = l.n;
      l.buffer.clearUpdateRanges(); if (l.n) { l.buffer.addUpdateRange(0, l.n * STRIDE); l.buffer.needsUpdate = true; }
    }
  }

  /** People in a group make room for the bike and come back afterwards. */
  private stand(w: Person, dt: number, rider: THREE.Vector3, near: number) {
    const { home } = w; if (!home) return;
    let tx = home.x, tz = home.z;
    const d = hypot(home.x - rider.x, home.z - rider.z);
    if (d < 2.4) { const k = (2.4 - d) / (d || 1); tx += (home.x - rider.x) * k; tz += (home.z - rider.z) * k; if (this.world.blocked(tx, tz)) { tx = home.x; tz = home.z; } }
    const gap = hypot(tx - w.x, tz - w.z), go = gap < 0.02 ? 0 : min(gap, dt * (near < 3 ? 2.4 : 0.9)); if (go) { w.x += (tx - w.x) / gap * go; w.z += (tz - w.z) / gap * go; }
    for (const o of home.group.all) { // nobody walks through the others
      const sx = w.x - o.x, sz = w.z - o.z, s = hypot(sx, sz), room = 0.3 * (w.size + o.size); if (o === w || s >= room) continue;
      const k = min(room - s, dt * 1.5) / (s || 1); w.x += (sx || 0.01) * k; w.z += sz * k;
    }
    w.jump = max(0, w.jump - dt); w.y = this.world.surface(w.x, w.z, home.y + 0.5) + this.hop(w);
  }

  /** Keeps the second of two people who walk together beside the first. */
  private accompany(lead: Person, w: Person, dt: number, rider: THREE.Vector3) {
    let gap = 0.36 * (lead.size + w.size) * w.beside, tx = 0, tz = 0;
    for (let i = 0; i < 3; i++) { // on the other side, or behind, where a wall is in the way
      tx = lead.x + cos(lead.h) * gap - (i > 1 ? sin(lead.h) * 0.8 : 0); tz = lead.z - sin(lead.h) * gap - (i > 1 ? cos(lead.h) * 0.8 : 0);
      if (!this.world.blocked(tx, tz)) break; gap = i ? 0 : -gap;
    }
    const d = hypot(tx - rider.x, tz - rider.z); if (d < 1.8) { const k = (1.8 - d) / (d || 1); tx += (tx - rider.x) * k; tz += (tz - rider.z) * k; }
    if (lead.fresh || hypot(tx - w.x, tz - w.z) > 6) { w.x = tx; w.z = tz; w.h = lead.h; w.fresh = true; }
    else { const k = 1 - Math.exp(-dt * 3.5); w.x += lead.x - lead.lx; w.z += lead.z - lead.lz; w.x += (tx - w.x) * k; w.z += (tz - w.z) * k; }
    w.face = lead.face; w.jump = max(0, w.jump - dt); w.y = this.world.surface(w.x, w.z, lead.y + 0.5) + this.hop(w);
  }

  /** The start when the bell rings; the old do it more gently. */
  hop(w: Person) { return sin(w.jump / 0.5 * PI) * (w.old ? 0.05 : 0.22); }

  private move(w: Person, dt: number, rider: THREE.Vector3, near: number) {
    if (w.fresh) { w.lx = w.x; w.lz = w.z; w.fresh = false; }
    const dx = w.x - w.lx, dz = w.z - w.lz, d = hypot(dx, dz); w.lx = w.x; w.lz = w.z;
    const ease = (r: number) => 1 - Math.exp(-dt * r), speed = d > 3 || dt < 1e-5 ? w.v : min(5, d / dt); w.v += (speed - w.v) * ease(10);
    // The body turns to where it really goes, also when it makes way for the bike.
    const facing = w.v > 0.3 && d > 1e-5 ? atan2(dx, dz) : w.face; const off = wrap(facing - w.h); const turned = off * ease(w.v > 0.3 ? 7 : 3.5); w.h += turned;

    // Legs. The phase follows the way covered, so that the feet stay where they stand.
    const v = w.v / w.size, brisk = w.old ? 0.82 : 1, stride = min((0.72 + 0.52 * v) * brisk, v / 0.32), duty = 0.63 - 0.24 * smooth(v, 1.9, 3.6);
    const step = min(1, v / 0.5), shuffle = min(1, Math.abs(turned) / max(dt, 1e-4) * 0.8) * (1 - step);
    w.phase = (w.phase + (stride > 0.05 ? min(d, 1) / w.size / stride : 0) * step + shuffle * dt * 1.1) % 1;
    const u = w.phase, a = w.a, still = 1 - max(step, shuffle), hop = min(1, w.jump * 5);
    const ankle = [0, 0, 0, 0, 0, 0], rest = [0.012, J.ankle, 0, -0.012, J.ankle, 0], shift = clamp(a[12] / 0.03, -1, 1);
    if (shift > 0) rest[3] += 0.05 * shift; else rest[0] -= 0.05 * shift; // the free leg stands a little in front
    for (let i = 0; i < 2; i++) {
      const f = foot((u + i * 0.5) % 1, shuffle > step ? 0.12 : stride, duty, 0.028 + 0.05 * shuffle + 0.05 * smooth(v, 1.9, 3.6));
      for (let j = 0; j < 3; j++) ankle[i * 3 + j] = f[j] + (rest[i * 3 + j] - f[j]) * still;
      if (hop) { ankle[i * 3 + 1] += 0.05 * hop; ankle[i * 3 + 2] -= 0.4 * hop; }
    }
    // The hip rides over the standing leg like an upturned pendulum.
    let hip = FULL - 0.012 * step - 0.03 * smooth(v, 2, 3.5) - (w.old ? 0.018 : 0);
    const r = [0, 3].map(i => ankle[i + 1] + Math.sqrt(max(0.1, (LEG * 0.997) ** 2 - ankle[i] ** 2))), low = -Math.log(Math.exp(-r[0] * 60) + Math.exp(-r[1] * 60) + Math.exp(-hip * 60)) / 60; hip = min(hip, low + 0.006);
    const leg = [0, 3].map(i => { const [x, bend, dir] = reach(ankle[i], hip - ankle[i + 1], J.thigh, J.shin); return [dir + x, bend, ankle[i + 2] - (dir + x) + bend]; });

    // Head: towards the bell, the passing bike, the one who speaks, or just around.
    w.look = max(0, w.look - dt); w.wave = max(0, w.wave - dt);
    if (this.clock > w.next) { w.next = this.clock + 1.5 + this.rnd() * 4; w.mood = this.rnd() * 6.28; if (this.rnd() < 0.3) w.idle = Math.floor(this.rnd() * IDLE.length); }
    const group = w.home?.group, talk = !!group && group.all.length > 1, speaker = talk ? group.all[group.speaker] : undefined, speaks = speaker === w;
    let gaze = sin(w.mood) * (w.home && !talk ? 0.7 : 0.28), nod = -0.04 + 0.05 * cos(w.mood * 3), T = this.clock + w.phase;
    if (w.look > 0 || w.wave > 0) { w.lookAt = atan2(rider.x - w.x, rider.z - w.z); gaze = clamp(wrap(w.lookAt - w.h), -1.35, 1.35); nod = 0; }
    else if (near < 7 && cos(w.mood) > -0.2) { const g = wrap(atan2(rider.x - w.x, rider.z - w.z) - w.h); if (Math.abs(g) < 1.7) gaze = clamp(g, -1.2, 1.2); }
    else if (speaker) { const to = speaks ? group!.all[(group!.speaker + 1 + Math.floor(T / 2.3) % (group!.all.length - 1)) % group!.all.length] : speaker; gaze = clamp(wrap(atan2(to.x - w.x, to.z - w.z) - w.h), -1, 1); nod = clamp((to.tall - w.tall) * 0.7, -0.45, 0.45) + (speaks ? 0.04 * sin(T * 5) : 0.07 * max(0, sin(T * 1.1 + w.mood)) * sin(T * 6)); }

    else if ((w.mate || w.lead) && cos(w.mood * 2) > 0) { const to = (w.mate ?? w.lead)!; gaze = clamp(wrap(atan2(to.x - w.x, to.z - w.z) - w.h), -1, 1); nod = clamp((to.tall - w.tall) * 0.5, -0.35, 0.35); }

    // Arms swing against the legs; on top of that what the hands do.
    const free = step * (1 - 0.4 * (w.old ? 1 : 0)), c = cos(u * 2 * PI), run = smooth(v, 2, 3.4), swing = (0.18 + 0.2 * min(1.6, v)) * free, goal = [0.02, 0.2, 0, 0.1, 0.02, 0.2, 0, 0.1];
    const quiet = w.home && w.v < 0.4, phone = quiet && !talk;
    if (quiet) { const p = phone ? PHONE : IDLE[w.idle]; for (let i = 0; i < 8; i++) goal[i] = p[i]; if (phone && w.look <= 0) { nod = -0.42; gaze *= 0.15; } }
    if (speaks && quiet) { const s = sin(w.mood) > 0 ? 0 : 4; goal[s] = 0.3 + 0.12 * sin(T * 3.1); goal[s + 1] = 1.25 + 0.3 * sin(T * 4.3 + 1); goal[s + 2] = 0.16 + 0.08 * sin(T * 2.3); goal[s + 3] = 0.15 + 0.35 * sin(T * 2.7); }
    if (run > 0) { goal[1] += run; goal[5] += run; goal[3] = goal[7] = 0.35; }
    if (hop && !w.pram) { goal[0] = goal[4] = 0.45; goal[1] = goal[5] = 1.1; goal[2] = goal[6] = 0.35; }
    if (w.mask >> (PART.tote - 1) & 1 && !hop) { goal[4] = 0.02; goal[5] = 0.06; goal[6] = 0.1; goal[7] = 0; }
    if (w.wave > 0 && !w.pram) { goal[0] = 2.25; goal[1] = 0.75; goal[2] = 0.42 + 0.22 * sin(this.clock * 11); goal[3] = -0.5; }
    let prop = 0, tense = [1, 1]; const set = (side: number, z: number, y: number) => { const [x, bend, dir] = reach(z, J.shoulder + 0.01 - y, J.upperArm, J.foreArm); goal[side] = dir - x + w.stoop; goal[side + 1] = bend; goal[side + 2] = 0.02; goal[side + 3] = side ? 0.05 : 0.05; tense[side / 4] = 0; };
    if (w.pram) { set(0, 0.36, 1.01); set(4, 0.36, 1.01); goal[3] = goal[7] = 0.12; }
    if (w.stick) { // the stick moves with the left foot
      const s = foot(u, stride, duty, 0.02), z = s[0] * step + 0.12, tip = max(0, s[1] - J.ankle - 0.02) * 0.4 * step, hz = 0.2 + z * 0.35, len = 0.89;
      const hy = tip + Math.sqrt(max(0.1, len * len - (z + 0.1 - hz) ** 2)); set(4, hz, hy); prop = Math.asin(clamp((z + 0.1 - hz) / len, -0.6, 0.6)) - w.stoop;
    }
    const sway = quiet ? 0.03 * sin(this.clock * 0.35 + w.tall * 40) : 0.012 * sin(u * 2 * PI + 0.6) * step, k = ease(6);
    for (let i = 0; i < 8; i++) a[i] += (goal[i] - a[i]) * (tense[i >> 2] ? k : 1);
    const chest = clamp(gaze, -1, 1) * (w.look > 0 || w.wave > 0 ? 0.35 : 0.12), lean = w.stoop + 0.02 * step + 0.13 * run + (speaks ? 0.03 * sin(T * 1.7) : 0);
    a[8] += (chest - a[8]) * k; a[9] += (lean - a[9]) * k; a[10] += (gaze - chest - a[10]) * ease(7); a[11] += (nod + lean * 0.75 - a[11]) * k; a[12] += (sway - a[12]) * ease(4);
    if (hop) hip -= 0.07 * hop * 0.5;

    const away = hypot(w.x - this.eye.x, w.y + 1 - this.eye.y, w.z - this.eye.z), before = (w.x - this.eye.x) * this.ahead.x + (w.y + 1 - this.eye.y) * this.ahead.y + (w.z - this.eye.z) * this.ahead.z;
    const put = (l: { data: Float32Array; n: number }) => {
      const o = l.data; let i = l.n++ * STRIDE;
      const four = (p: number, q: number, s: number, t: number) => { o[i++] = p; o[i++] = q; o[i++] = s; o[i++] = t; };
      four(w.x, w.y, w.z, w.h); four(leg[0][0], leg[0][1], leg[1][0], leg[1][1]); four(leg[0][2], leg[1][2], hip - J.hip, a[12]);
      const l0 = -swing * c * tense[0], r0 = swing * c * tense[1];
      four(a[0] + l0, a[1] + max(0, l0) * 0.7, a[4] + r0, a[5] + max(0, r0) * 0.7); four(a[2], a[6], a[3], a[7]);
      four(a[8] + 0.09 * c * step * (w.pram ? 0.3 : 1), a[9], a[10] - 0.09 * c * step, a[11]); four(w.size, w.fat, w.shape, w.head); four(w.mask, w.hem, w.code, prop);
      const n = w.ink; four(n[0], n[1], n[2], n[3]); four(n[4], n[5], n[6], n[7]);
    };
    if (before > -4) put(this.levels[away < NEAR ? 0 : away < MIDDLE ? 1 : 2]);
    if (away < 140) put(this.levels[away < 25 ? 3 : 4]);
  }
}
