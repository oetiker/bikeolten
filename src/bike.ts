import * as THREE from 'three';
import { buildHands, GRIP, WRIST } from './hands';
import { gloveMaterial, matter, matterMaterial } from './matter';
import type { Body } from './character';
import { ANKLE, buildHead, buildScarf, buildShoe, buildTrunk, FORE, HIP, Limbs, NECK, SHIN, SHOULDER, STANCE, THIGH, UPPER } from './rider';
import { mirror, stretch } from './sculpt';
import { BOTTOM, buildCranks, buildFrame, buildFront, buildWheel, CRANK, FRONT, HEAD, PAINT, RAKE, REAR, STAND, WHEEL } from './velo';
import { onSite, rideOn } from './pumptrack-plan';
import { rearLight } from './rear-light';
import { stair, tread } from './school-terrace';
import { quayStair } from './things';
import { type Season, current, onSeason } from './season';
import { Spring } from './trampoline';
import type { World } from './world';

export interface Controls { pedal: number; brake: number; steer: number; sprint: boolean; hop: boolean; /** Pad of the right thumb, in the air: up 1, down -1. */ climb?: number; /** Braking in the air does not sink, there is the pad for it. */ level?: boolean; /** The key of the jump is held down. */ hold?: boolean }
export type BikeEvent = 'splash' | 'crash' | 'land' | 'kerb' | 'edge' | 'wait' | 'spring';

const GRAVITY = 12;
/** m/s² at which the bike slows down before the border: from full speed about 25 m. */
const SOFT = 3.1;
/** m/s on stairs: up, up with all strength, down. A real bike is pushed up there, or rolls down with the brakes on. */
const CLIMB = [1.9, 2.6, 3.2];
/** m/s² with which the wheels follow a crest of the pumptrack: weight and what arms and legs take up. Where it takes more, the bike flies. */
const PRESS = 18;
/** Metres to either side between which the slope across is measured there. */
const ASIDE = 0.3;
/** How far the bike leans on its stand. */
const PARKED = -0.1;
/** Height of the light of the front lamp. */
const LAMP = 1.1;

export class Bike implements Body {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3();
  heading = 0; speed = 0; pedalling = false; airborne = false; airTime = 0;
  onEvent: (e: BikeEvent, strength: number) => void = () => {};
  /** What the trampolines do with it. */
  readonly spring = new Spring(0.8);
  private rise = 0; private climb = 0; private inside = 0; private fall = 0; private steer = 0; private lean = 0; private pitch = 0; private crank = 0; private roll = 0; private stuck = 0;
  /** What everything on the rider is drawn with; only gloves differ. */
  private skin!: THREE.Material;
  private frame = new THREE.Group(); private rake = new THREE.Group(); private front = new THREE.Group(); private trunk = new THREE.Group(); private head = new THREE.Group();
  private wheels: THREE.Object3D[] = []; private cranks!: THREE.Mesh; private hands!: THREE.Mesh; private shoes: THREE.Mesh[] = [];
  private limbs = new Limbs(); private body: THREE.Mesh[] = []; private arms!: THREE.Mesh;
  /** Without a rider: the bike rests on its stand. */
  parked = false; private chassis!: THREE.Mesh; private leg!: THREE.Mesh; private riderless: { mesh: THREE.Mesh; on: THREE.BufferGeometry; off: THREE.BufferGeometry }[] = [];
  /** Colour of the frame, and the numbers of every colour that was used. */
  color = PAINT; private painted!: { base: Float32Array[]; red: Int32Array[]; by: Map<number, THREE.BufferAttribute[]> }; private fork!: THREE.Mesh;
  /** 0..1: fingers on the levers, and seconds since the bell was struck. */
  private braking = 0; private struck = 9; private turned = 0; private first = false; private stand = 0;
  /** Extra movement in the first person: how far the frame is shaken by the road, in metres. */
  shake = 0; swing = 1;
  /** On stairs: how far the wheels lift the bike from its smooth way over the steps, in metres, and tip it. */
  jolt = 0; private tip = 0;
  /** Kerbs: how much higher the pavement is below the front and the rear wheel, seconds since one of them rolled over an edge, and the knock it got. */
  private high = [0, 0]; private edge = 9; private knock = 0;
  private readonly beyond = { x: 0, z: 0 };
  readonly light = new THREE.SpotLight(0xffe2b0, 0, 45, 0.5, 0.7, 1.4); private tail = rearLight();
  /** Both lamps glow as strongly as the front one shines; called in every frame, also while the bike stands alone. */
  shine() { const on = matter.glow.value = this.light.intensity / 60; this.tail.visible = on > 0.01 && this.frame.visible; this.tail.rotation.x = this.frame.rotation.x; this.tail.position.y = this.frame.position.y; }

  /** `bare`: physics only, without anything to look at; for the robot, which takes hundreds of thousands of steps. */
  constructor(private world: World, private bare = false) {
    if (!bare) this.build();
    this.group.add(this.frame);
  }

  private build() {
    const material = matterMaterial();
    const solid = (g: THREE.BufferGeometry, to: THREE.Object3D) => { const o = new THREE.Mesh(g, material); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    this.chassis = solid(buildFrame(), this.frame);
    const rear = solid(buildWheel(true), this.frame); rear.position.set(0, WHEEL, REAR);
    // Everything that turns with the handlebar swings around the tilted steering axis; the parts are built upright and moved there.
    this.rake.position.set(...HEAD); this.rake.rotation.x = -RAKE; this.rake.updateMatrix();
    const inverse = this.rake.matrix.clone().invert(), upright = new THREE.Group();
    inverse.decompose(upright.position, upright.quaternion, upright.scale);
    this.frame.add(this.rake); this.rake.add(this.front); this.front.add(upright);
    this.fork = solid(buildFront(), upright);
    this.hands = solid(buildHands(), upright); this.hands.morphTargetInfluences = [0, 0];
    const fw = solid(buildWheel(false), upright); fw.position.set(0, WHEEL, FRONT); this.wheels = [rear, fw];
    this.cranks = solid(buildCranks(), this.frame); this.cranks.position.set(...BOTTOM);
    const shoe = buildShoe(); this.shoes = [solid(shoe, this.frame), solid(mirror(shoe), this.frame)];
    const trunk = solid(buildTrunk(), this.trunk), head = solid(buildHead(), this.head);
    this.head.position.set(...NECK); this.trunk.add(this.head); this.frame.add(this.trunk);
    this.arms = solid(this.limbs.geometry, this.frame); this.arms.frustumCulled = false;
    // Winter: a scarf, and knitted gloves over the hands.
    const scarf = solid(buildScarf(), this.trunk), glove = gloveMaterial(), skin = this.skin = material;
    const wrap = (s: Season) => { scarf.visible = s === 'winter'; this.hands.material = s === 'winter' ? glove : skin; }; wrap(current().season); onSeason(wrap);
    this.body = [trunk, head, scarf, ...this.shoes];
    // On its stand: the same numbers, without what belongs to the rider and with the leg of the stand folded out.
    const g = this.chassis.geometry, from = g.userData.stand as number;
    this.leg = solid(stretch(g, from), this.frame); this.leg.visible = false; const hinge = new THREE.Vector3(...STAND.hinge);
    this.leg.quaternion.setFromUnitVectors(new THREE.Vector3(...STAND.up).sub(hinge).normalize(), new THREE.Vector3(...STAND.down).sub(hinge).normalize()); this.leg.position.copy(hinge).sub(hinge.clone().applyQuaternion(this.leg.quaternion));
    this.riderless = [{ mesh: this.chassis, on: g, off: stretch(g, 0, from) }, { mesh: this.hands, on: this.hands.geometry, off: stretch(this.hands.geometry, this.hands.geometry.userData.first[2]) },
      ...this.shoes.map(s => ({ mesh: s, on: s.geometry, off: stretch(s.geometry, shoe.userData.pedal) }))];
    this.keepPaint(); this.light.position.set(0, LAMP, 0.8); this.light.target.position.set(0, -0.6, 12);
    this.group.add(this.light, this.light.target, this.tail);
  }

  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private joint = new THREE.Vector3(); private dir = new THREE.Vector3(); private side = new THREE.Vector3();
  /** Two-bone pose: place a limb from `from` to `to` with the joint bending towards `out`. A limb that is too short gets longer. */
  private pose(limb: number, a: number, b: number, out: THREE.Vector3) {
    const { from, to, joint, dir, side } = this, len = dir.subVectors(to, from).length(), grow = Math.max(1, len / (a + b) * 1.012);
    a *= grow; b *= grow; dir.divideScalar(len);
    const k = (a * a - b * b + len * len) / (2 * len), h = Math.sqrt(Math.max(0, a * a - k * k));
    side.copy(out).addScaledVector(dir, -out.dot(dir)).normalize();
    joint.copy(from).addScaledVector(dir, k).addScaledVector(side, h);
    this.limbs.bend(limb, from, joint, to);
  }

  place(x: number, y: number, z: number, heading: number) {
    this.position.set(x, y, z); this.heading = heading;
    this.speed = this.rise = this.steer = this.lean = this.stuck = this.jolt = this.tip = 0; this.airborne = false; this.spring.rest();
    this.settle(0);
  }

  /** How far a point of the bike (metres forwards and to the left of its middle) is in a wall when it stands at a place: 0 free, 5 all the way to the middle. */
  private caught(x: number, z: number, f: number, l: number): number {
    const s = Math.sin(this.heading), c = Math.cos(this.heading), y = this.position.y;
    let n = 0;
    for (let k = 1; n < 5 && this.world.blocked(x + (s * f + c * l) * k, z + (c * f - s * l) * k, y); k -= 0.2) n++;
    return n;
  }

  private free(x: number, z: number): boolean {
    if (this.world.blocked(x, z, this.position.y)) return false;
    const track = onSite(x, z) && onSite(this.position.x, this.position.z);
    // A turn close to a corner swings the side or one end into the wall: from there they may roll out towards the other end, but never deeper.
    for (const [f, l] of [[0.6, 0], [0, 0.28], [0, -0.28], [-0.5, 0]]) {
      const deep = this.caught(x, z, f, l);
      if (deep && !(this.speed * f <= 0 && deep <= this.caught(this.position.x, this.position.z, f, l))) return false;
    }
    const y = this.position.y, h = this.world.surface(x, z, y); if (track) return true; // no steps on the pumptrack, only slopes
    if (h < y && this.world.blocked(x, z, h)) return false; // beside a tunnel a wall may begin just below: down there it would be in it
    if (!this.airborne && h - y > 0.45) return false; // quay walls and steep banks
    if (this.airborne && h - y > 0.3) return false;
    // Railings: nobody rides off a bridge sideways.
    if (!this.airborne && y - h > 0.5 && this.world.deck(this.position.x, this.position.z, y + 1) !== null) return false;
    // The border: whoever got past it may only come back.
    const { border } = this.world, room = border.room(x, z);
    return room > 0 || room > border.room(this.position.x, this.position.z);
  }

  /** Whether the bike has room at a place, standing in a direction. */
  fits(x: number, z: number, y: number, heading: number): boolean {
    const w = this.world, s = Math.sin(heading), c = Math.cos(heading), h = w.surface(x, z, y); if (Math.abs(h - y) > 0.5 || w.border.room(x, z) < 1 || w.inWater(x, z) && w.deck(x, z, h + 0.5) === null) return false;
    return [[0, 0], [0.6, 0], [0, 0.28], [0, -0.28], [-0.5, 0]].every(([f, l]) => !w.blocked(x + s * f + c * l, z + c * f - s * l, h) && Math.abs(w.surface(x + s * f + c * l, z + c * f - s * l, h) - h) < 0.4);
  }

  /** The rider gets off, and the bike stands where it is; or on again. */
  park(on: boolean) {
    this.parked = on; this.speed = 0; this.pedalling = false; if (this.bare) return;
    this.trunk.visible = this.arms.visible = !on; this.leg.visible = on; for (const { mesh, on: a, off } of this.riderless) mesh.geometry = on ? off : a;
    if (on) { this.steer = this.turned = this.braking = this.stand = 0; this.struck = 9; }
    this.settle(0);
  }

  /** What the figure on foot shares with the rider, as only one of them is to be seen. */
  get person() { const [trunk, head, scarf] = this.body; return { trunk, head, scarf, hands: this.hands, shoes: this.shoes, limbs: this.limbs, skin: this.skin, on: this.riderless }; }

  /** Keeps the colours of frame and fork while they are there: once on the graphics card the numbers are given back (src/device.ts). */
  private keepPaint() {
    const c = new THREE.Color(PAINT), own = [this.chassis, this.fork].map(m => m.geometry.getAttribute('color') as THREE.BufferAttribute);
    const red = own.map(a => { const out: number[] = []; for (let i = 0; i < a.count; i++) if (Math.abs(a.getX(i) - c.r) + Math.abs(a.getY(i) - c.g) + Math.abs(a.getZ(i) - c.b) < 0.02) out.push(i); return Int32Array.from(out); });
    this.painted = { base: own.map(a => Float32Array.from(a.array)), red, by: new Map([[PAINT, own]]) };
  }

  /** The bike with a frame of another colour. */
  paint(color: number) {
    if (color === this.color) return;
    const { base, red, by } = this.painted, c = new THREE.Color(color); let all = by.get(color);
    if (!all) by.set(color, all = base.map((a, k) => { const b = new THREE.BufferAttribute(a.slice(), 3); for (const i of red[k]) b.setXYZ(i, c.r, c.g, c.b); return b; }));
    this.color = color; for (const { mesh, on, off } of this.riderless) if (mesh === this.chassis) for (const g of [on, off, this.leg.geometry]) g.setAttribute('color', all[0]); this.fork.geometry.setAttribute('color', all[1]);
  }

  /** The parked bike once more, to be left behind; it shares everything with this one except the list of its colours. */
  copy(): THREE.Object3D {
    const out = this.frame.clone(true); this.group.updateMatrix(); out.applyMatrix4(this.group.matrix);
    out.traverse(o => { if (o instanceof THREE.Mesh && o.visible) { const g = o.geometry as THREE.BufferGeometry, { start, count } = g.drawRange; o.geometry = stretch(g, start, count === Infinity ? undefined : start + count); o.frustumCulled = true; } });
    for (const o of [...out.children]) if (!o.visible) out.remove(o); return out;
  }
  /** Drawn only from near by, and not while the rocket carries it. The lamp stays, or all materials would have to be made anew, but too high up to light anything. */
  show(on: boolean) { this.frame.visible = on; this.light.position.y = on ? LAMP : 1000; }
  get shown() { return this.frame.visible; }

  update(dt: number, c: Controls) {
    const w = this.world, p = this.position;
    const s = Math.sin(this.heading), k = Math.cos(this.heading);
    const track = onSite(p.x, p.z);
    const slope = this.airborne ? 0 : track ? THREE.MathUtils.clamp(this.rests(p.x, p.z)[1], -1.4, 1.4) : THREE.MathUtils.clamp((w.surface(p.x + s * 0.7, p.z + k * 0.7, p.y) - w.surface(p.x - s * 0.7, p.z - k * 0.7, p.y)) / 1.4, -0.6, 0.6);
    const kerb = this.airborne || track ? 0 : this.kerb(dt);
    const steps = this.airborne ? null : stair(p.x, p.z, p.y) ?? quayStair(p.x, p.z, p.y);
    this.pedalling = c.pedal > 0.05; this.spring.listen(dt, c);
    if (!this.airborne) {
      const top = c.sprint ? 12.5 : 8.2, push = c.sprint ? 5.2 : 3.4;
      if (this.pedalling && this.speed < top) this.speed += c.pedal * push * Math.max(0.12, 1 - Math.max(0, this.speed) / (top * 1.08)) * dt;
      this.speed -= (track ? THREE.MathUtils.clamp(slope, -0.6, 0.6) : slope - kerb) * 6.2 * dt; // a kerb is a knock, not a hill
      this.speed -= (0.12 + 0.0035 * this.speed * Math.abs(this.speed)) * Math.sign(this.speed) * dt * (track ? 0.8 : 1.4); // who rides waves pumps with arms and legs
      if (this.pedalling && this.speed < 1.8) this.speed += (1.8 - this.speed) * dt * 3; // always makes it up the hill
      if (c.brake > 0.05) this.speed = this.speed > 0.15 ? Math.max(0, this.speed - c.brake * 9 * dt) : Math.max(-1.6, this.speed - 2 * dt);
      else if (this.speed < 0 && !this.pedalling) this.speed = Math.min(0, this.speed + 3 * dt);
      if (Math.abs(this.speed) < 0.06 && !this.pedalling && c.brake <= 0.05 && Math.abs(slope) < 0.05) this.speed = 0; // the brake held at standstill rolls backwards
      if (steps) { const most = CLIMB[slope * this.speed < 0 ? 2 : c.sprint ? 1 : 0], v = Math.abs(this.speed); if (v > most) this.speed = Math.sign(this.speed) * (most + (v - most) * Math.exp(-6 * dt)); }
      if (c.hop) { this.rise = this.spring.start(4.3, p.x, p.z); this.airborne = true; this.airTime = 0; p.y += 0.05; }
    }
    this.steer += (c.steer - this.steer) * Math.min(1, dt * 7);
    // Before the border the bike slows down by itself, only as far as it heads for it: along the border and back it runs freely.
    let held = false, aside = 0;
    if (this.speed && w.border.room(p.x, p.z) < 60) {
      const way = Math.sign(this.speed), sx = Math.sin(this.heading) * way, sz = Math.cos(this.heading) * way, most = Math.sqrt(2 * SOFT * Math.max(0, w.border.ahead(p.x, p.z, sx, sz, 50) - 0.5)) + 0.02;
      if (this.speed * way > most) {
        this.speed = way * Math.max(most, this.speed * way - 10 * dt); held = true; this.onEvent('edge', 1);
        // Who arrives at an angle is led along the border, who heads straight for it has to turn.
        const { beyond } = this; w.border.outward(p.x, p.z, beyond);
        if (way > 0 && this.pedalling) aside = Math.sign(beyond.z * sx - beyond.x * sz) * Math.min(1, Math.max(0, 1 - beyond.x * sx - beyond.z * sz) * 2.5);
      }
    }
    const pace = held && this.pedalling ? Math.max(1.2, Math.abs(this.speed)) : Math.abs(this.speed); // one can turn on the spot there
    const rate = 2.1 / (1 + pace * 0.13) * Math.min(1, pace / 1.4) * Math.sign(this.speed || 1);
    const turn = Math.max(-2.1, Math.min(2.1, this.steer * rate + aside)) * (this.airborne ? 0.5 : 1);
    // A bank carries the bike round: steering down its slope turns faster.
    const s1 = Math.cos(this.heading) * ASIDE, k1 = Math.sin(this.heading) * ASIDE, across = track && !this.airborne ? (rideOn(p.x + s1, p.z - k1) - rideOn(p.x - s1, p.z + k1)) / (2 * ASIDE) : 0;
    this.heading += turn * dt * (1 + 1.7 * Math.min(1, Math.max(0, -across * Math.sign(turn))));

    const step = this.speed * dt, nx = p.x + Math.sin(this.heading) * step, nz = p.z + Math.cos(this.heading) * step;
    if (this.free(nx, nz)) { p.x = nx; p.z = nz; this.stuck = Math.max(0, this.stuck - dt); }
    else if (!w.ready(nx + s * 0.6, nz + k * 0.6) || !w.ready(nx - s * 0.5, nz - k * 0.5)) { // the town goes on there, but it is still on its way
      this.speed *= Math.exp(-9 * dt); this.onEvent('wait', 1);
    } else if (w.border.room(nx, nz) <= 0) { // turned towards the border too late for a soft stop
      this.speed *= Math.exp(-14 * dt); this.onEvent('edge', 1);
    } else {
      const slideX = this.free(nx, p.z), slideZ = this.free(p.x, nz);
      if (Math.abs(this.speed) > 4) this.onEvent('crash', this.speed);
      if (slideX) p.x = nx; else if (slideZ) p.z = nz;
      this.speed *= slideX || slideZ ? Math.exp(-4 * dt) : -0.25;
      // The walls beside stairs lead the front wheel along: they are narrow and stand askew to the map.
      if (steps) { const way = Math.atan2(steps[0], steps[1]); let d = way - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > Math.PI / 2) d -= Math.sign(d) * Math.PI; if (Math.abs(d) < 0.9) this.heading += Math.sign(d) * Math.min(Math.abs(d), 1.6 * dt); }
      if (!w.exists(nx + s * 0.6, nz + k * 0.6)) this.onEvent('edge', 1);
      if (Math.abs(this.speed) > 0.5 || this.pedalling) this.stuck += dt * 2;
    }

    const on = onSite(p.x, p.z); this.inside = on ? this.inside + dt : 0; const h = on ? this.rests(p.x, p.z)[0] : w.surface(p.x, p.z, p.y);
    if (!this.airborne && !on && this.spring.meet(p.x, p.z, this.speed, c.brake)) { this.airborne = true; this.rise = 0; }
    if (this.spring.busy) { // on a trampoline: down with the mat, and up again
      const deep = this.spring.ride(dt, p.x, p.z); p.y = h - deep; if (!this.spring.busy) { p.y = h; this.rise = this.spring.toss(); this.airTime = 0; this.onEvent('spring', this.rise); }
    } else if (this.airborne) {
      this.airTime += dt; this.rise -= GRAVITY * dt; p.y += this.rise * dt;
      if (on && p.y <= h) this.rise -= Math.max(-6, Math.min(6, this.rests(p.x, p.z)[1] * this.speed)); // a landing on the far slope is soft
      if (p.y <= h && this.rise < 0 && this.spring.catch(p.x, p.z, -this.rise, c.brake)) p.y = h;
      else if (p.y <= h) { if (this.rise < -2) this.onEvent('land', -this.rise); p.y = h; this.airborne = false; this.rise = 0; }
    } else if (on) {
      // The wheels lie on the surface, unless it falls away faster than they can follow.
      const climb = this.rests(p.x, p.z)[1] * this.speed, drop = (this.climb - climb) / Math.max(dt, 0.004);
      this.fall += (drop - this.fall) * Math.min(1, dt * 30);
      if (track && this.fall > PRESS && this.climb > 0.9 && this.speed > 4.5) { this.airborne = true; this.airTime = 0; this.rise = Math.min(4.3, this.climb); p.y = Math.max(h, p.y + this.rise * dt); this.fall = 0; }
      else p.y += (h - p.y) * Math.min(1, dt * 22 + this.inside * 1.5); // whoever comes from outside still lags behind the slope a little
      this.climb = climb;
    } else if (p.y - h > 0.22) { this.airborne = true; this.airTime = 0; this.rise = Math.min(3, Math.max(0, -slope) * 0 + slope * this.speed); }
    else p.y += (h - p.y) * Math.min(1, dt * (steps ? 50 : 22 + (this.edge < 0.5 ? 2 * Math.abs(this.speed) : 0)));
    if (w.inWater(p.x, p.z) && p.y - w.terrain(p.x, p.z) < 0.25 && w.deck(p.x, p.z, p.y + 0.5) === null) this.onEvent('splash', 1);

    let lean = THREE.MathUtils.clamp(-turn * this.speed * 0.085, -0.55, 0.55);
    if (across) lean += (Math.atan(across) - lean) * 0.85 * THREE.MathUtils.smoothstep(Math.abs(this.speed), 0.3, 3); // on a bank the bike stands on its slope
    this.lean += (lean - this.lean) * Math.min(1, dt * 8);
    this.pitch += ((this.airborne ? -0.12 : -Math.atan(slope - kerb)) - this.pitch) * Math.min(1, dt * 12);
    this.roll += this.speed * dt / WHEEL;
    if (!this.bare) this.steps(dt);
    if (this.pedalling) this.crank += Math.max(3, Math.min(9.5, this.speed * 1.05)) * dt;
    this.braking += ((c.brake > 0.05 ? 1 : 0) - this.braking) * Math.min(1, dt * 13); this.struck += dt;
    this.turned += (this.steer * Math.min(1, 0.4 + Math.abs(this.speed) * 0.2) - this.turned) * Math.min(1, dt * 5);
    this.settle(c.sprint && this.pedalling ? 1 : 0);
  }

  /** How the bike lies on the smooth surface of the pumptrack: height between its wheels and slope along it, both from where the wheels touch. */
  private rests(x: number, z: number): [height: number, slope: number] {
    const s = Math.sin(this.heading), k = Math.cos(this.heading), a = rideOn(x + s * FRONT, z + k * FRONT), b = rideOn(x + s * REAR, z + k * REAR), slope = (a - b) / (FRONT - REAR);
    return [b - REAR * slope, slope];
  }

  /** Notes when a wheel rolls over a kerb. Returns the part of the slope below the bike that is only the step. */
  private kerb(dt: number): number {
    const w = this.world, { x, y, z } = this.position, s = Math.sin(this.heading), k = Math.cos(this.heading), v = Math.abs(this.speed), step = (f: number) => w.kerbstep(x + s * f, z + k * f, y); this.edge += dt; this.knock *= Math.exp(-11 * dt);
    [FRONT, REAR].forEach((f, i) => {
      const h = step(f), up = h - this.high[i]; this.high[i] = h; if (Math.abs(up) < 0.012 + 0.05 * v * dt || v < 0.05) return; // a ramp is no edge
      this.edge = 0; this.knock = Math.min(1, Math.abs(up) * 10) * Math.min(1, v / 9) * (up > 0 ? 1 : 0.6);
      if (up > 0 && !i) this.speed *= 1 - Math.min(0.12, up * 1.2); // the front wheel has to climb
      this.onEvent('kerb', Math.abs(up) * 10 * (0.25 + v * 0.13));
    });
    if (Math.abs(this.high[0] - this.high[1]) > 0.01) this.edge = Math.min(this.edge, 0.4); // at walking pace it takes a while until the rear wheel follows
    return (step(0.7) - step(-0.7)) / 1.4;
  }

  /** Stands the drawn bike with both wheels on the steps of a flight; seen from the saddle much softer. */
  private steps(dt: number) {
    const { x, y, z } = this.position, s = Math.sin(this.heading), k = Math.cos(this.heading), w = this.world, at = (f: number) => tread(x + s * f, z + k * f, y, WHEEL);
    const kerb = !this.airborne && this.edge < 0.5, front = this.airborne ? null : at(FRONT), rear = this.airborne ? null : at(REAR), ease = Math.min(1, dt * (this.first ? 7 : kerb ? 28 + 8 * Math.abs(this.speed) : 28)); let lift = 0, tip = 0;
    if (front !== null || rear !== null || kerb) {
      const a = front ?? w.surface(x + s * FRONT, z + k * FRONT, y), b = rear ?? w.surface(x + s * REAR, z + k * REAR, y), rise = (a - b) / (FRONT - REAR);
      lift = b - REAR * rise - y; tip = -Math.atan(rise) - this.pitch;
    }
    if (kerb) lift += 0.035 * this.knock * Math.max(0, Math.sin(this.edge * 24));
    this.jolt += (lift - this.jolt) * ease; this.tip += (tip - this.tip) * ease;
  }

  /** The thumb strikes the bell twice, as the sound does. */
  ring() { this.struck = 0; }

  get isStuck() { return this.stuck > 2.5; }

  private wrist = new THREE.Vector3(); private out = new THREE.Vector3();
  private settle(standing: number) {
    if (this.bare) return;
    if (this.parked) { this.lean = PARKED; this.shake = 0; }
    this.stand += (standing - this.stand) * 0.12;
    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.heading, 0);
    const { first, crank, stand, from, to, out } = this, step = Math.sin(crank), work = this.pedalling ? 1 : 0.25;
    // The rider's own weight rocks the bike; seen from the saddle the lean is smaller, or the street would tilt too much.
    this.frame.rotation.set(this.pitch + this.tip, 0, this.lean * (first && !this.parked ? 0.4 : 1) + (this.parked ? 0 : 1) * step * this.swing * work * (0.006 + 0.03 * stand));
    this.frame.position.y = this.shake + this.jolt;
    this.front.rotation.y = this.parked ? 0.22 : this.steer * (first ? 0.32 : 0.5) / (1 + Math.abs(this.speed) * 0.12) - step * 0.012 * work * this.swing;
    for (const w of this.wheels) w.rotation.x = this.roll;
    this.cranks.rotation.x = crank; matter.chain.value = crank * 0.0885;
    this.hands.morphTargetInfluences![0] = this.braking;
    this.hands.morphTargetInfluences![1] = this.struck > 0.6 ? 0 : Math.min(1, this.struck / 0.05) * (this.struck < 0.14 ? 1 - 0.3 * Math.max(0, Math.sin((this.struck - 0.04) / 0.1 * Math.PI)) : 1 - THREE.MathUtils.smoothstep(this.struck, 0.26, 0.58));
    // Hips stay on the saddle, shoulders sway a little against the pedals; standing up lifts everything.
    const lift = stand * 0.12, ahead = stand * 0.13, sway = step * (0.008 * work + 0.045 * stand), tilt = -step * (0.014 * work + 0.05 * stand);
    this.trunk.position.set(sway, lift, ahead); this.trunk.rotation.set(0, 0, tilt);
    this.head.rotation.set(-0.08 + stand * 0.05, this.turned * 0.38, -tilt - this.lean * 0.35);
    for (const e of [1, -1]) {
      const i = e > 0 ? 0 : 1, a = crank + (e > 0 ? 0 : Math.PI), c = Math.cos(a), s = Math.sin(a), tip = 0.16 - 0.17 * c - 0.06 * s; // heel up at the bottom
      const shoe = this.shoes[i]; shoe.position.set(e * STANCE, BOTTOM[1] + c * CRANK, BOTTOM[2] + s * CRANK); shoe.rotation.x = this.parked ? 0 : tip; if (this.parked) continue;
      from.set(e * HIP[0] + sway, HIP[1] + lift, HIP[2] + ahead);
      to.set(shoe.position.x, shoe.position.y + ANKLE[1] * Math.cos(tip) - ANKLE[2] * Math.sin(tip), shoe.position.z + ANKLE[1] * Math.sin(tip) + ANKLE[2] * Math.cos(tip));
      this.pose(i + 2, THIGH, SHIN, out.set(e * 0.16, 0.3, 1));
      if (first) from.set(e * 0.2, 1.36 + lift * 0.4, -0.3); // the eyes sit further back than in the figure, and so do the shoulders
      else from.set(e * SHOULDER[0], SHOULDER[1], SHOULDER[2]).applyMatrix4((this.trunk.updateMatrix(), this.trunk.matrix));
      // The wrist goes round the steering axis with the bar.
      const w = this.wrist, k = Math.cos(GRIP.yaw), q = Math.sin(GRIP.yaw);
      w.set(e * (GRIP.at[0] + WRIST[0] * k + WRIST[2] * q), GRIP.at[1] + WRIST[1], GRIP.at[2] - WRIST[0] * q + WRIST[2] * k);
      to.copy(w).sub(this.rake.position).applyAxisAngle(X, RAKE).applyAxisAngle(Y, this.front.rotation.y).applyAxisAngle(X, -RAKE).add(this.rake.position);
      this.pose(i, UPPER, FORE, first ? out.set(e * 0.75, -0.75, 0) : out.set(e * 0.7, -0.75, -0.3));
    }
    if (!this.parked) this.limbs.done();
  }

  /** The view from the saddle keeps bike, hands and sleeves, with `shoes` the feet as well; the rest of the rider only casts its shadow. */
  firstPerson(on: boolean, shoes = false) {
    this.first = on;
    for (const m of this.body) m.material = on && !(shoes && this.shoes.includes(m)) ? UNSEEN : this.skin;
    this.settle(0);
  }
  /** Looking over the shoulder the arms would hang in the air. */
  showArms(on: boolean) { this.arms.material = on ? this.hands.material : UNSEEN; }
  /** A point given in the frame of the bike, with its lean and slope. */
  toWorld(p: THREE.Vector3) { this.group.updateMatrixWorld(true); return p.applyMatrix4(this.frame.matrixWorld); }
  get leaning() { return this.frame.rotation.z; }
  get slope() { return this.pitch; }
  get standing() { return this.stand; }
  get cranked() { return this.crank; }
  get steering() { return this.steer; }
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
