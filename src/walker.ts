/** The player on foot: the person from the bike, who walks, runs and jumps. Physics first, then the body, whose gait is that of the people of the town (src/people.ts). */
import * as THREE from 'three';
import type { Bike, BikeEvent, Controls } from './bike';
import type { Body } from './character';
import { GRIP, WRIST } from './hands';
import { JETPACK, jetpackMaterial } from './jetpack';
import { packMesh } from './jetpack-flight';
import { G, gait, height, sole, swing } from './people';
import { J } from './figure';
import { ANKLE, FORE, HIP, JACKET, NECK, SHIN, SHOULDER, THIGH, torso, TROUSERS, UPPER } from './rider';
import { tread } from './school-terrace';
import { KIND, join, stretch, turned } from './sculpt';
import { Spring } from './trampoline';
import type { World } from './world';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const GRAVITY = 12;
/** m/s: walking, running, backwards; the jump goes about half a metre up. */
export const WALK = 1.6, RUN = 4, BACK = 0.8; const JUMP = 3.4;
/** Half the width of a person, for walls; narrower than the bike, so that nobody gets stuck where they rode in. */
const ROUND = 0.22, AROUND = Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4) * ROUND, Math.cos(i * Math.PI / 4) * ROUND]);
/** Who walks into a wall at an angle goes along it. */
export const ASIDE = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.35, -1.35];
/** The rider's trunk leans over the bar, by this angle it is set upright; the legs of the rider against those of the people of the town. */
const UPRIGHT = 0.366, SIZE = (THIGH + SHIN) / (J.thigh + J.shin), SOLE = 0.013, LIFT = ANKLE[1] - SOLE - J.ankle * SIZE;
/** Turn of the toes stored in the shape of a shoe, in radians, and how far ahead of the axle of the pedal it begins. */
const TOES = 0.8, BALL = 0.012;

export class Walker implements Body {
  readonly group = new THREE.Group(); readonly position = new THREE.Vector3();
  heading = 0; speed = 0; pedalling = false; airborne = false; airTime = 0; jolt = 0;
  onEvent: (e: BikeEvent, strength: number) => void = () => {};
  /** A foot has been set down. */
  onStep: (strength: number) => void = () => {};
  /** What the trampolines do; who only walks over them is not thrown. */
  readonly spring = new Spring(2.5);
  private rise = 0; private stuck = 0; private ground = 0; private turning = 0; private way = 0;
  private phase = 0; private still = 1; private lean = 0; private look = 0; private squat = 0; private side = 1; private rest = [0, 0]; private first = false;
  /** From where the person comes, seen from where they are: getting off is a step to the side, not a jump. */
  private from = new THREE.Vector3(); private come = 0;
  private trunk = new THREE.Group(); private head = new THREE.Group(); private shoes: THREE.Mesh[] = []; private hands: THREE.Mesh[] = []; private arms!: THREE.Mesh; private hem!: THREE.Mesh; private skins: [THREE.Mesh, THREE.Mesh][] = [];
  /** From the hand in the frame of the bike to one with the wrist at the origin. */
  private wrist: THREE.Matrix4[] = [];

  constructor(private world: World, private bike: Bike, private bare = false) {
    this.group.visible = false; if (bare) return;
    const p = bike.person, solid = (of: THREE.Mesh, to: THREE.Object3D, g = of.geometry) => { const m = new THREE.Mesh(g, of.material); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; to.add(m); this.skins.push([m, of]); return m; };
    solid(p.trunk, this.trunk, stretch(p.trunk.geometry, p.trunk.geometry.userData.seat as number)); solid(p.scarf, this.trunk); solid(p.head, this.head); this.head.position.set(...NECK); this.trunk.add(this.head);
    // Standing upright the jacket hangs down over the hips; the one of the rider ends where the thighs begin.
    const hem = this.hem = new THREE.Mesh(skirt(), p.skin); hem.castShadow = hem.receiveShadow = true; hem.frustumCulled = false; for (const n of ['position', 'normal']) (hem.geometry.getAttribute(n) as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); hem.position.set(0, HIP[1], HIP[2]); hem.rotation.x = UPRIGHT; this.trunk.add(hem); this.skins.push([hem, p.trunk]); this.group.add(this.trunk);
    this.arms = new THREE.Mesh(p.limbs.geometry, p.skin); this.arms.castShadow = this.arms.receiveShadow = true; this.arms.frustumCulled = false; this.group.add(this.arms);
    const whole = p.on.find(o => o.mesh === p.hands)!.on, first = whole.userData.first as number[];
    for (const i of [0, 1]) {
      const e = i ? -1 : 1, { on, off } = p.on.find(o => o.mesh === p.shoes[i])!, g = bend(stretch(on, 0, off.drawRange.start)), s = solid(p.shoes[i], this.group, g); s.morphTargetInfluences = [0]; this.shoes.push(s);
      const h = solid(p.hands, this.group, stretch(whole, first[i], first[i + 1])); h.morphTargetInfluences = [0.55, 0]; h.matrixAutoUpdate = false; this.hands.push(h);
      const at = new THREE.Matrix4().makeRotationY(e * GRIP.yaw).setPosition(e * GRIP.at[0], GRIP.at[1], GRIP.at[2]).invert(); this.wrist.push(new THREE.Matrix4().makeTranslation(-e * WRIST[0], -WRIST[1], -WRIST[2]).multiply(at));
    }
  }

  /** Set while the jetpack carries the person: how the body leans, how far the legs trail (0 to 1), m/s upwards, how near the ground is (0 to 1). */
  pilot: { lean: number; roll: number; trail: number; rise: number; low: number } | null = null;
  /** The jetpack on the back, or null; it hangs on the trunk as it fits the standing figure. */
  pack: THREE.Mesh | null = null;
  private packs: THREE.Mesh | null = null; private fit = new THREE.Matrix4(); private whole!: THREE.BufferGeometry; private plain?: THREE.BufferGeometry;
  wear(on: boolean, jets: THREE.Object3D[] = []) {
    if (this.bare) return; const [trunk] = this.skins[0]; this.whole ??= trunk.geometry; if (!this.plain) { const { geometry } = this.bike.person.trunk, { seat, bag } = geometry.userData as Record<string, number>; this.plain = stretch(geometry, seat, bag); } trunk.geometry = on ? this.plain : this.whole;
    if (on && !this.packs) {
      const turn = new THREE.Euler(-0.045 - UPRIGHT, 0, 0), at = new THREE.Vector3(0, (J.hip - 0.012) * SIZE + LIFT, 0).sub(new THREE.Vector3(0, HIP[1], HIP[2]).applyEuler(turn));
      this.fit.makeRotationFromEuler(turn).setPosition(at).invert().multiply(new THREE.Matrix4().makeTranslation(0, JETPACK.height, -JETPACK.back)); this.packs = packMesh(); this.packs.matrixAutoUpdate = false; this.packs.matrix.copy(this.fit); this.packs.add(...jets); this.trunk.add(this.packs);
    }
    if (this.packs) this.packs.visible = on; this.pack = on ? this.packs : null; for (const h of this.hands) h.morphTargetInfluences![0] = on ? 0 : 0.55; this.show(0);
  }
  /** Draws the body where somebody else has moved it; `gone`: metres on foot in this step. */
  pose(dt: number, air: boolean, gone = 0) { if (air && !this.airborne) this.airTime = 0; this.airborne = air; if (air) this.airTime += dt; else this.ground = this.position.y; this.turning = 0; this.show(dt, gone); }

  get isStuck() { return this.stuck > 2.5; }

  place(x: number, y: number, z: number, heading: number) {
    this.position.set(x, y, z); this.heading = heading; this.ground = y; this.speed = this.rise = this.stuck = this.come = this.turning = this.squat = 0; this.airborne = false; this.spring.rest(); this.still = 1; this.rest = [0, 0]; this.show(0);
  }
  /** The person appears here, coming from there. */
  begin(from?: THREE.Vector3) { this.group.visible = true; if (from) { this.from.copy(from).sub(this.position); this.come = 1; } this.show(0); }
  end() { this.group.visible = false; }

  /** How many points around somebody at a place are in something solid; from 100 on it is the middle itself. */
  private walls(x: number, z: number, y: number): number {
    let n = this.world.blocked(x, z, y) ? 100 : 0; for (const [a, b] of AROUND) if (this.world.blocked(x + a, z + b, y)) n++; return n;
  }
  private wet(x: number, z: number, h: number) { const w = this.world; return w.inWater(x, z) && h - w.terrain(x, z) < 0.25 && w.deck(x, z, h + 0.5) === null; }

  /** Whether one can stand there, coming from a height: on open ground, dry, within the border. */
  stands(x: number, z: number, y: number): boolean {
    const w = this.world; if (!w.ready(x, z)) return false; const h = w.surface(x, z, y);
    return Math.abs(h - y) < 0.45 && !this.walls(x, z, h) && !this.wet(x, z, h) && w.border.room(x, z) > 0.5;
  }

  /** Whether a step leads there. Whoever is in something already may always go where it is less. */
  private free(x: number, z: number): boolean {
    const w = this.world, p = this.position, { y } = p, h = w.surface(x, z, y), n = this.walls(x, z, y); if (!w.ready(x, z)) return false;
    if (n && n > this.walls(p.x, p.z, y)) return false;
    if (h < y - 0.02 && w.blocked(x, z, h) && !w.blocked(p.x, p.z, y)) return false; // beside a tunnel a wall may begin just below
    if (h - y > (this.airborne ? 0.3 : 0.45)) return false;
    // Nobody climbs over the railing of a bridge or steps down a wall, also not with a jump.
    const drop = this.ground - h; if (drop > 1.2 || drop > 0.5 && w.deck(p.x, p.z, y + 1) !== null) return false;
    if (this.wet(x, z, h) && !this.wet(p.x, p.z, y)) return false;
    const { border } = w, room = border.room(x, z); return room > 0.3 || room > border.room(p.x, p.z);
  }

  update(dt: number, c: Controls) {
    const w = this.world, p = this.position, s = Math.sin(this.heading), k = Math.cos(this.heading);
    const slope = this.airborne ? 0 : clamp((w.surface(p.x + s * 0.4, p.z + k * 0.4, p.y) - w.surface(p.x - s * 0.4, p.z - k * 0.4, p.y)) / 0.8, -0.7, 0.7);
    this.spring.listen(dt, c); this.pedalling = c.pedal > 0.05; const back = c.brake > 0.05;
    // Uphill slower, downhill careful; the brake stops first, then one steps backwards.
    const hill = 1 / (1 + (slope > 0 ? 0.9 : 0.5) * Math.abs(slope)), goal = back ? this.speed > 0.1 ? 0 : -BACK : this.pedalling ? (c.sprint ? RUN : WALK) * Math.min(1, 0.4 + 0.6 * c.pedal) * hill : 0;
    if (!this.airborne) { const most = (Math.abs(goal) < Math.abs(this.speed) ? 9 : 5.5) * dt; this.speed += clamp(goal - this.speed, -most, most); }
    const rate = c.steer * (this.pedalling || back ? lerp(2.5, 1.9, smoothstep(this.speed, 1.6, 4)) : 2.7); this.turning += (rate - this.turning) * Math.min(1, dt * 14); this.heading += this.turning * dt * (this.airborne ? 0.6 : 1);
    if (c.hop && !this.airborne) { this.rise = this.spring.start(JUMP, p.x, p.z); this.airborne = true; this.airTime = 0; p.y += 0.02; }

    let gone = 0; const step = this.speed * dt;
    if (step) {
      for (const turn of ASIDE) { const a = this.heading + turn, l = step * Math.cos(turn), x = p.x + Math.sin(a) * l, z = p.z + Math.cos(a) * l; if (this.free(x, z)) { p.x = x; p.z = z; gone = l; break; } }
      const ahead = Math.sign(step) * 0.5, nx = p.x + Math.sin(this.heading) * ahead, nz = p.z + Math.cos(this.heading) * ahead;
      if (Math.abs(gone) < Math.abs(step) * 0.3) {
        if (!w.ready(nx, nz)) this.onEvent('wait', 1); else if (w.border.room(nx, nz) < 0.6) this.onEvent('edge', 1); else if (this.pedalling) this.stuck += dt;
        this.speed *= Math.exp(-10 * dt);
      } else this.stuck = 0;
    } else this.stuck = Math.max(0, this.stuck - dt * 2);

    const h = w.surface(p.x, p.z, p.y);
    if (!this.airborne && this.spring.meet(p.x, p.z, this.speed, c.brake)) { this.airborne = true; this.rise = 0; }
    if (this.spring.busy) { // on a trampoline: down with the mat, and up again
      const deep = this.spring.ride(dt, p.x, p.z); p.y = h - deep; if (!this.spring.busy) { p.y = h; this.rise = this.spring.toss(); this.airTime = 0; this.onEvent('spring', this.rise); } this.squat = Math.min(0.8, deep * 4); this.ground = h;
    } else if (this.airborne) {
      this.airTime += dt; this.rise -= GRAVITY * dt; p.y += this.rise * dt;
      if (p.y <= h && this.rise < 0 && this.spring.catch(p.x, p.z, -this.rise, c.brake)) p.y = h;
      else if (p.y <= h) { if (this.rise < -2) { this.onEvent('land', -this.rise * 0.5); this.squat = Math.min(1, -this.rise / 5); } p.y = h; this.airborne = false; this.rise = 0; this.ground = h; }
    } else if (p.y - h > 0.35) { this.airborne = true; this.airTime = 0; this.rise = 0; } else { p.y += (h - p.y) * Math.min(1, dt * 20); this.ground = h; }
    this.show(dt, gone, slope);
  }

  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private d = new THREE.Vector3(); private e = new THREE.Vector3(); private f = new THREE.Vector3(); private m = new THREE.Matrix4(); private legs = [[0, 0, 0, 0], [0, 0, 0, 0]];

  /** Puts the body where its gait has got to; `gone`: metres in this step, `slope`: of the ground ahead. */
  private show(dt: number, gone = 0, slope = 0) {
    if (this.bare || !this.group.visible) return;
    const { a, b, c, d, e, f, m, trunk, legs, position: p } = this, ease = (k: number) => 1 - Math.exp(-dt * k), limbs = this.bike.person.limbs;
    this.come = Math.max(0, this.come - dt / 0.42); const come = this.come * this.come * (3 - 2 * this.come); this.group.position.copy(p).addScaledVector(this.from, come); this.group.rotation.set(0, this.heading, this.pilot ? this.pilot.roll : 0, 'YXZ'); const { pilot } = this;
    // The gait follows the way that was really made, so that a foot on the ground stays where it is.
    const real = dt ? gone / dt : 0; this.way += (real - this.way) * (dt ? ease(30) : 0); const v = Math.abs(this.way), spin = Math.min(1, Math.abs(this.turning) / 1.5), moving = v > 0.06 || this.come > 0, on = moving ? 1 : spin * 0.75;
    this.still += ((on > 0.1 ? 0 : 1) - this.still) * (dt ? ease(on > 0.1 ? 14 : 7) : 0);
    gait(Math.max(v, 0.7), false, slope * 0.6); const run = G.run, short = moving ? smoothstep(v, 0, 0.7) : 0, was = this.phase;
    const pace = moving && v > 0.3 ? Math.max(v, 0.7) * dt / G.stride * Math.sign(this.way || 1) * (v < 0.7 ? v / 0.7 : 1) : on > 0.1 ? dt * 0.85 : 0; this.phase += pace; this.phase -= Math.floor(this.phase);
    if (!this.airborne && pace) for (const o of [0, 0.5]) { const x = (this.phase + o) % 1, y = (was + o) % 1; if (pace > 0 ? x < y : x > y) this.onStep(v); }
    this.squat *= dt ? Math.exp(-dt * 7) : 1; const fly = this.airborne ? smoothstep(this.airTime, 0, 0.12) : 0, still = this.still, walk = (1 - still) * (1 - fly), s = Math.sin(this.heading), k = Math.cos(this.heading);

    // Feet first, seen from the point on the ground below the hip: [z, y, angle of the sole, bend of the toes].
    let low = 0; const mean = height(this.phase) * SIZE + LIFT + 0.01 * (1 - run);
    for (const i of [0, 1]) {
      const u = (this.phase + i * 0.5) % 1, leg = legs[i], out = u < G.duty ? sole(u / G.duty) : swing((u - G.duty) / (1 - G.duty)); let z = out[0], y = out[1], tip = out[2], toe = out[3];
      if (u >= G.duty) { const h = height(this.phase), knee = out[0] - out[1]; z = J.thigh * Math.sin(out[0]) + J.shin * Math.sin(knee); y = h - J.thigh * Math.cos(out[0]) - J.shin * Math.cos(knee); }
      // Slow or on the spot a foot is only lifted a little and set down near the body.
      y = lerp(Math.max(J.ankle + (y - J.ankle) * 0.45, J.ankle), y, short); z *= short; tip *= short; toe *= short; const g = i ? -1 : 1;
      z = z * SIZE - Math.sin(tip) * LIFT; y = y * SIZE + Math.cos(tip) * LIFT;
      z = lerp(z, g * 0.035, still) * (1 - fly) + fly * (i ? -0.16 : 0.2); y = lerp(y, ANKLE[1] - SOLE, still) * (1 - fly) + fly * (i ? 0.26 : 0.17); tip = tip * walk + fly * (i ? -0.75 : -0.25); toe *= walk;
      // The ground under this foot; on drawn steps the foot stands on one.
      const wx = p.x + s * z + k * g * 0.09, wz = p.z + k * z - s * g * 0.09, here = this.airborne ? 0 : clamp((tread(wx, wz, p.y, 0.06) ?? this.world.surface(wx, wz, p.y)) - p.y, -0.32, 0.32); this.rest[i] += (here - this.rest[i]) * (dt ? ease(u < G.duty ? 30 : 16) : 1);
      if (pilot) { // hanging from the pack: the legs trail behind and come forward before the ground
        const back = lerp(0.1 + 0.62 * pilot.trail - clamp(pilot.rise, -3, 3) * 0.03, -0.1, pilot.low * (1 - pilot.trail)) + g * 0.05 + Math.sin(this.side * 1.3 + i * 2) * 0.03, l = (THIGH + SHIN) * (0.955 - 0.05 * pilot.trail - (i ? 0.03 : 0)); z = lerp(z, -Math.sin(back) * l, fly); y = lerp(y, (J.hip - 0.012) * SIZE + LIFT - Math.cos(back) * l, fly); tip = lerp(tip, -0.5 - 0.5 * pilot.trail + 0.45 * pilot.low, fly); }
      leg[0] = z; leg[1] = y + this.rest[i]; leg[2] = tip - Math.atan(slope) * (u < G.duty ? 1 : 0.5) * (1 - fly); leg[3] = toe; low = Math.min(low, this.rest[i]);
    }
    const beat = this.phase * Math.PI * 2, arm = Math.cos(beat), breath = Math.sin((this.side += dt * 1.6)) * 0.003;
    this.lean += (clamp(-0.045 + 0.13 * run * (1 - still) + slope * 0.16 * (1 - still) + 0.2 * this.squat, -0.12, 0.35) - this.lean) * (dt ? ease(8) : 1);
    if (pilot) this.lean = pilot.lean;
    const stand = (J.hip - 0.012) * SIZE + LIFT, hip = lerp(mean, stand, Math.max(still, fly * 0.6)) + low * 0.8 - this.squat * 0.13 + breath * 0.3, sway = -Math.sin(beat + 0.35) * -0.02 * walk * (1 - run * 0.6);
    // The trunk of the rider, set upright on the hips; the shoulders turn against them.
    const twist = -arm * (0.055 + 0.05 * run) * walk * short, roll = Math.sin(beat + 0.35) * 0.018 * walk; trunk.rotation.set(this.lean - UPRIGHT, twist, roll, 'YXZ');
    trunk.position.set(sway, hip, 0).sub(a.set(0, HIP[1], HIP[2]).applyEuler(trunk.rotation)); trunk.updateMatrix();
    this.look += (clamp(this.turning * 0.28, -0.5, 0.5) - this.look) * (dt ? ease(6) : 1); this.head.rotation.set(-this.lean * 0.7 + UPRIGHT * 0.93, this.look - twist, -roll);
    for (const i of [0, 1]) {
      const g = i ? -1 : 1, [z, y, tip, toe] = legs[i], shoe = this.shoes[i], x = g * lerp(0.088 - 0.03 * walk * short, 0.098, still);
      a.set(g * HIP[0], HIP[1], HIP[2]).applyMatrix4(trunk.matrix); b.set(x, y, z);
      // A leg never gets longer: where the ground falls away the heel hangs.
      c.subVectors(b, a); const l = c.length(), most = (THIGH + SHIN) * 0.997; if (l > most) b.copy(a).addScaledVector(c, most / l);
      shoe.rotation.set(-tip, g * 0.09, 0, 'YXZ'); shoe.position.copy(b).sub(c.set(0, ANKLE[1], ANKLE[2]).applyEuler(shoe.rotation)); shoe.morphTargetInfluences![0] = clamp(toe / TOES, 0, 1.3);
      this.reach(i + 2, a, b, THIGH, SHIN, e.set(g * 0.1, 0.12, 1)); this.thighs[i * 2].copy(a); this.thighs[i * 2 + 1].copy(this.joint);

      // Arms swing against the legs, bent more when running. The hand hangs with the thumb ahead.
      const beatArm = -g * arm, far = lerp(0.36, 0.62, run) * short * walk, forward = beatArm * far - 0.02 * walk - this.lean * 0.3 + fly * 0.35, crook = lerp(lerp(0.16, 0.22 + 0.16 * beatArm, walk * short), 1.5 + 0.22 * beatArm, run * walk) + fly * 0.5, spread = 0.17 + 0.05 * run * walk + fly * 0.3;
      a.set(g * SHOULDER[0], SHOULDER[1], SHOULDER[2]).applyMatrix4(trunk.matrix);
      if (this.pack) { // hands round the grips, thumbs up
        const grip = JETPACK.grips[i]; m.multiplyMatrices(trunk.matrix, this.fit); e.set(0, 1, -0.12).transformDirection(m).multiplyScalar(-g); d.set(-g * 0.05, 0, 1).transformDirection(m); d.addScaledVector(e, -d.dot(e)).normalize(); f.crossVectors(d, e);
        c.set(grip[0], grip[1], grip[2]).applyMatrix4(m).addScaledVector(e, g * WRIST[0]).addScaledVector(f, WRIST[1]).addScaledVector(d, WRIST[2]); this.reach(i, a, c, UPPER, FORE, b.set(g * 0.55, -0.5, -0.7));
        this.hands[i].matrix.copy(m.makeBasis(e, f, d).setPosition(c)).multiply(this.wrist[i]); this.hands[i].matrixWorldNeedsUpdate = true; continue;
      }
      d.set(g * Math.sin(spread), -Math.cos(spread) * Math.cos(forward), Math.cos(spread) * Math.sin(forward)); b.copy(a).addScaledVector(d, UPPER);
      const fore = forward + crook, inward = lerp(0.03, -0.16, run * walk); d.set(g * inward, -Math.cos(fore), Math.sin(fore)).normalize(); c.copy(b).addScaledVector(d, FORE); limbs.bend(i, a, b, c);
      e.set(-g * 0.3, Math.sin(fore), Math.cos(fore)).addScaledVector(d, -e.dot(d)).normalize().multiplyScalar(-g); f.crossVectors(d, e);
      this.hands[i].matrix.copy(m.makeBasis(e, f, d).setPosition(c)).multiply(this.wrist[i]); this.hands[i].matrixWorldNeedsUpdate = true;
    }
    this.drape(); limbs.done(); for (const [to, of] of this.skins) { to.material = this.first ? UNSEEN : of === this.bike.person.hands ? of.material : this.bike.person.skin; if (of === this.bike.person.scarf) to.visible = of.visible; }
  }

  private joint = new THREE.Vector3(); private dir = new THREE.Vector3(); private out = new THREE.Vector3();
  /** Two bones from a joint to a point, bent towards `out`. */
  private reach(limb: number, from: THREE.Vector3, to: THREE.Vector3, a: number, b: number, out: THREE.Vector3) {
    const { joint, dir } = this, len = Math.min(dir.subVectors(to, from).length(), a + b - 1e-4), k = (a * a - b * b + len * len) / (2 * len), h = Math.sqrt(Math.max(1e-5, a * a - k * k)); dir.normalize();
    this.out.copy(out).addScaledVector(dir, -out.dot(dir)).normalize(); this.bike.person.limbs.bend(limb, from, joint.copy(from).addScaledVector(dir, k).addScaledVector(this.out, h), to);
  }

  /** Hip and knee on both sides, and the lower edge of the jacket as it hangs without them. */
  private thighs = [0, 1, 2, 3].map(() => new THREE.Vector3()); private hang?: Float32Array;
  /** The thighs push the lower edge of the jacket outwards, so that they never come through it. */
  private drape() {
    const g = this.hem.geometry, at = g.getAttribute('position') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute, p = at.array, q = nor.array, rows = HEM.length, count = rows * (AROUND_HEM + 1), { m, thighs, a, b } = this;
    const hang = this.hang ??= Float32Array.from(p); this.hem.updateMatrix(); m.multiplyMatrices(this.trunk.matrix, this.hem.matrix).invert(); for (const t of thighs) t.applyMatrix4(m);
    for (let n = 0; n < count; n++) {
      const x = hang[n * 3], y = hang[n * 3 + 1], z = hang[n * 3 + 2], l = Math.hypot(x, z) || 1, dx = x / l, dz = z / l, r = n % rows > 1 ? 0.099 : 0.092; let out = 0;
      for (const i of [0, 2]) {
        // How far along the way outwards the round of the thigh is left again.
        const h = thighs[i]; b.subVectors(thighs[i + 1], h).normalize(); a.set(x - h.x, y - h.y, z - h.z); const s = a.dot(b), t = dx * b.x + dz * b.z; a.addScaledVector(b, -s);
        const A = 1 - t * t, B = a.x * dx + a.z * dz, C = a.lengthSq() - r * r, D = B * B - A * C; if (C >= 0 || A < 0.05) continue;
        out = Math.max(out, Math.min(0.12, (Math.sqrt(D) - B) / A) * smoothstep(s, 0, 0.07));
      }
      p[n * 3] = x + dx * out; p[n * 3 + 2] = z + dz * out;
    }
    for (let n = 0; n < count; n++) {
      const j = n % rows, i = (n - j) / rows, u = (j ? n - 1 : n) * 3 /* the hidden row would turn the light of the visible edge */, d = (j < rows - 2 ? n + 1 : n) * 3, e = ((i ? i - 1 : AROUND_HEM - 1) * rows + j) * 3, f = ((i < AROUND_HEM ? i + 1 : 1) * rows + j) * 3;
      a.set(p[f] - p[e], p[f + 1] - p[e + 1], p[f + 2] - p[e + 2]).cross(b.set(p[d] - p[u], p[d + 1] - p[u + 1], p[d + 2] - p[u + 2])).normalize().toArray(q, n * 3);
    }
    at.needsUpdate = nor.needsUpdate = true;
  }

  /** Seen with the person's own eyes only the shadow is left of the body. */
  firstPerson(on: boolean) { this.first = on; if (this.packs) this.packs.material = on ? UNSEEN : jetpackMaterial(); this.arms.material = on ? UNSEEN : this.bike.person.skin; this.show(0); }
  /** Height of the eyes above the feet, with the little rise and fall of each step. */
  get eyes() { return 1.6 - this.squat * 0.13 + Math.cos(this.phase * Math.PI * 4) * -0.012 * (1 - this.still); }
}

/** A shoe that can bend: the part ahead of the ball turns upwards. */
function bend(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), dp = new Float32Array(p.count * 3), dn = new Float32Array(p.count * 3), y0 = 0.02, z0 = BALL;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) - y0, z = p.getZ(i) - z0, a = TOES * smoothstep(z, -0.012, 0.03); if (!a) continue; const c = Math.cos(a), s = Math.sin(a), ny = n.getY(i), nz = n.getZ(i);
    dp[i * 3 + 1] = y * c + z * s - y; dp[i * 3 + 2] = z * c - y * s - z; dn[i * 3 + 1] = ny * c + nz * s - ny; dn[i * 3 + 2] = nz * c - ny * s - nz;
  }
  g.morphAttributes = { position: [new THREE.BufferAttribute(dp, 3)], normal: [new THREE.BufferAttribute(dn, 3)] }; g.morphTargetsRelative = true; return g;
}

/** Lower edge of the jacket around the hips, pairs of radius and height; the first two lie inside. */
const HEM: [number, number][] = [[0.18, 0], [0.178, -0.06], [0.186, -0.085], [0.192, -0.082], [0.19, -0.058], [0.193, -0.056], [0.197, -0.05], [0.199, 0], [0.2, 0.045], [0.2, 0.085], [0.2, 0.125], [0.2, 0.17]], AROUND_HEM = 40;
/** How much of the shape of the jacket the upper rows take over, how far they lie outside it, and how dark they are, as the waist of the jacket is; the last one is hidden inside. */
const FIT = [[0.25, 0.004, 0.97], [0.65, 0.003, 0.88], [1, 0.001, 0.74], [1, -0.016, 0.7]];
/** It comes first, then the seat of the trousers of somebody who stands. */
function skirt(): THREE.BufferGeometry {
  const seat = turned([[0, -0.128], [0.05, -0.124], [0.1, -0.108], [0.138, -0.078], [0.156, -0.035], [0.158, 0.02]], { color: TROUSERS, rough: 0.86, kind: KIND.cloth, amount: 0.7 }, 28).scale(1, 1, 0.86).translate(0, 0, -0.014);
  const edge = turned(HEM, { color: JACKET, rough: 0.72, kind: KIND.cloth }, AROUND_HEM).scale(1, 1, 0.88).translate(0, 0, -0.012), p = edge.getAttribute('position'), ink = edge.getAttribute('color'), rows = HEM.length, c = Math.cos(UPRIGHT), s = Math.sin(UPRIGHT);
  for (let n = 0; n < p.count; n++) {
    const fit = FIT[n % rows - rows + FIT.length]; if (!fit) continue; const x = p.getX(n), y = p.getY(n), z = p.getZ(n), l = Math.hypot(x, z), at = (r: number) => torso(x / l * r, HIP[1] + y * c - z / l * r * s, HIP[2] + y * s + z / l * r * c);
    let r = 0.26; while (r > 0.05 && at(r) > 0) r -= 0.002; const to = lerp(l, r + fit[1], fit[0]) / l; p.setX(n, x * to); p.setZ(n, z * to); ink.setXYZ(n, ink.getX(n) * fit[2], ink.getY(n) * fit[2], ink.getZ(n) * fit[2]);
  }
  // The zip goes on to the hem, the seam of the trousers runs through the middle.
  for (const g of [edge, seat]) for (let n = 0, f = g.getAttribute('finish'), q = g.getAttribute('position'); n < f.count; n++) f.setY(n, g === seat || q.getZ(n) > 0 ? q.getX(n) * 10 : 1);
  return join(edge, seat);
}

const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
