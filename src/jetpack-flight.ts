/**
 * The flight: a third body beside bike and walker, and everything that belongs to the jetpack: taking it from its dock, the clock, the way home by itself, docking.
 * While the player walks with the pack on, the walker is the body and only the clock runs here (`tick`). The figure is always drawn by the walker.
 * The way home asks nothing of walls: it rises, flies high and comes down on a square that is known, so it always arrives. Where something is above the player they are fetched out while the picture fades.
 */
import { shelterRoof } from './bus-stops-plan';
import { hedgeTop } from './gardens-plan';
import * as THREE from 'three';
import type { BikeEvent, Controls } from './bike';
import type { Body, Character, Offer } from './character';
import { device } from './device';
import { JETPACK, jetpackGeometry, jetpackMaterial } from './jetpack';
import { DOCKS, SQUARE, dockState, setDock } from './jetpack-station';
import { inStoreys, roofOver } from './hpsz-house-plan';
import { canopyRoof } from './hpsz-yard-plan';
import { inNewStoreys } from './new-house-plan';
import { roofAt } from './roofs';
import { SEASON } from './season';
import { ASIDE, type Walker } from './walker';
import type { World } from './world';
import { PLAIN } from './zementi-plan';

const { clamp, lerp, smoothstep, damp } = THREE.MathUtils;
/** Seconds of a flight, and until a pack that came back is ready again. */
export const FLIGHT = 300; const REFUEL = 20;
/** m/s: usual pace, pace with the sprint, up, down, down close to the ground, sinking by itself; metres above the ground. */
const PACE = 12, FAST = 16.6, UP = 5.5, DOWN = 4.5, SOFT = 1.3, SAG = 0.22, CEILING = 120;
/** The way home: fastest pace, its gain in m/s², height above the ground, most seconds before the rest is skipped. */
const HOME = device.near ? 60 : 72, GAIN = 14, HIGH = 55, PATIENCE = 80;
/** Room for body and pack: points around the middle. */
const R = 0.45, ROUND = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]], TALL = 1.8;

type Phase = 'free' | 'take' | 'clip' | 'out' | 'fetch' | 'home' | 'down' | 'back' | 'dock' | 'leave';
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const middle = { x: (DOCKS[0].feet.x + DOCKS[1].feet.x) / 2, z: (DOCKS[0].feet.z + DOCKS[1].feet.z) / 2 }, fx = Math.sin(SQUARE.heading), fz = Math.cos(SQUARE.heading);

export class Jetpack implements Body {
  heading = 0; speed = 0; pedalling = false; airborne = true; airTime = 0; jolt = 0; readonly isStuck = false;
  /** Dock the worn pack belongs to, or -1. */
  dock = -1; left = 0; phase: Phase = 'free';
  /** Metres above ground or roof, and how hard the nozzles blow, 0 to 1. */
  height = 0; thrust = 0;
  readonly effects = new THREE.Group();
  onEvent: (e: BikeEvent, strength: number) => void = () => {};
  /** Something to tell: taken, on the way home, picture off and on, released. */
  onTell: (what: 'taken' | 'home' | 'late' | 'fade' | 'clear' | 'free' | 'beep') => void = () => {};
  me!: Character;
  private v = new THREE.Vector3(); private yaw = 0; private roll = 0; private lean = 0; private clock = 0; private since = 0; private trip = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3(); private refuel = [0, 0]; private faded = false;
  private jets: THREE.Mesh[] = []; private puffs: Puffs; private mark: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(private world: World, private walker: Walker) {
    const flame = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, power: { value: 0 } },
      vertexShader: 'varying float d; varying vec3 n, e; void main(){ d = -position.y; vec4 q = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); e = normalize(-q.xyz); gl_Position = projectionMatrix * q; }',
      fragmentShader: 'varying float d; varying vec3 n, e; uniform float power, t; void main(){ float core = pow(abs(dot(normalize(n), normalize(e))), 1.6), a = (1. - d) * core * (.45 + .55 * power) * (.88 + .12 * sin(d * 34. - t * 60.)); gl_FragColor = vec4(mix(vec3(.75, .9, 1.4), vec3(.12, .3, 1.1), smoothstep(0., .55, d)) * a * 1.5, 1.); }' });
    for (const at of [...JETPACK.nozzles, [0.128, -0.78, -0.142], [-0.128, -0.78, -0.142]] as const) { const m = new THREE.Mesh(new THREE.ConeGeometry(at[1] > -0.5 ? 0.056 : 0.034, 1, 12, 4, true).rotateX(Math.PI).translate(0, -0.5, 0), flame); m.position.set(at[0], at[1], at[2]); m.frustumCulled = false; m.userData.long = at[1] > -0.5 ? 0.62 : 0.3; this.jets.push(m); }
    this.puffs = new Puffs(); this.effects.add(this.puffs.points);
    // Where one hangs above the ground: a soft shade with a ring, wider and fainter with the height.
    this.mark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 p; uniform float k; void main(){ float r = length(p), a = .42 * exp(-r * r * 9.), o = .5 * smoothstep(.06, .02, abs(r - .86)); gl_FragColor = vec4(vec3(o > a ? 1. : 0.), max(a, o) * k); }' })); this.mark.visible = false; this.mark.renderOrder = 1; this.effects.add(this.mark);
  }

  get group() { return this.walker.group; }
  get position() { return this.walker.position; }
  /** Whether the pack is on the player's back. */
  get worn() { return this.dock >= 0; }
  /** At the station: the camera watches from the yard. */
  get docking() { return ['take', 'clip', 'out', 'back', 'dock', 'leave'].includes(this.phase) || this.phase === 'down' && this.position.y < SQUARE.y + 6; }
  /** Whether the pack or the station moves the player. */
  get auto() { return this.phase !== 'free'; }
  place(x: number, y: number, z: number, heading: number) { this.position.set(x, y, z); this.heading = heading; this.v.set(0, 0, 0); this.yaw = this.speed = 0; }

  // ---- What the action key does.
  offer = (me: Character): Offer | null => {
    if (this.phase === 'home' && this.left > 0) return { text: 'Weiterfliegen', act: () => { this.phase = 'free'; } }; // called home by mistake
    if (this.auto) return { text: '', act: () => {} };
    if (me.state === 'fly') return { text: 'Heimfliegen', act: () => this.goHome() };
    if (me.state !== 'walk' || me.walker.airborne) return null; const p = this.position;
    if (this.worn) return Math.hypot(p.x - SQUARE.x, p.z - SQUARE.z) < 6 && Math.abs(p.y - SQUARE.y) < 2 && this.left < FLIGHT - 4 ? { text: 'Jetpack zurückgeben', act: () => this.goHome() } : { text: 'Abheben', act: () => this.lift() };
    const i = this.near(p); return i < 0 ? null : { text: 'Jetpack nehmen', act: () => this.take(i) };
  };
  private near(p: THREE.Vector3): number {
    if (PLAIN) return -1; let best = 2.3, hit = -1;
    DOCKS.forEach((d, i) => { const r = Math.hypot(d.front.x - p.x, d.front.z - p.z); if (dockState(i).lamp === 'ready' && r < best && Math.abs(p.y - d.feet.y) < 1.2) { best = r; hit = i; } }); return hit;
  }

  private begin(phase: Phase, to?: { x: number; y: number; z: number }) { this.phase = phase; this.since = 0; this.from.copy(this.position); if (to) this.to.set(to.x, to.y, to.z); }
  take(i: number) { this.dock = i; this.left = FLIGHT; this.heading = this.walker.heading; this.me.enter('fly'); this.v.set(0, 0, 0); setDock(i, true, 'busy'); this.begin('take', DOCKS[i].front); }
  /** From the ground into the air. */
  lift() { if (!this.worn || this.me.state !== 'walk') return; const { heading, speed } = this.walker; this.me.enter('fly'); this.heading = heading; this.yaw = this.roll = this.lean = 0; this.v.set(Math.sin(heading) * speed, 2.6, Math.cos(heading) * speed); this.airTime = 0; this.phase = 'free'; }
  goHome(late = false) {
    if (!this.worn || this.auto) return; if (this.me.state !== 'fly') { this.heading = this.walker.heading; this.me.enter('fly'); this.v.set(0, 0, 0); }
    this.trip = 0; this.onTell(late ? 'late' : 'home'); this.begin(this.covered() ? 'fetch' : 'home');
  }

  // ---- What is solid in the air.
  private roof(x: number, z: number) { return roofOver(x, z) ?? canopyRoof(x, z) ?? roofAt(this.world, x, z) ?? shelterRoof(x, z, (a, b) => this.world.terrain(a, b)); }
  /** Whether a body with its feet at height y would be in something at this point. */
  hard(x: number, z: number, y: number): boolean {
    const w = this.world; if (!w.ready(x, z)) return true; let r = this.roof(x, z); const wall = w.blocked(x, z, y);
    if (wall && r === null) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = this.roof(x + a, z + b); if (q !== null && (r === null || q > r)) r = q; }
    if (r !== null && y < r - 0.5) { if (wall || y + TALL > r - 0.35) return true; } else if (wall && r === null && y < w.terrain(x, z) + (hedgeTop(x, z) ?? 3)) return true;
    if (y < w.surface(x, z, y) - 0.45 || inStoreys(x, z, y, y + TALL) || inNewStoreys(x, z, y, y + TALL)) return true;
    const d = w.deck(x, z, y + TALL + 1); if (d !== null && d > y + 0.5) return true;
    if (y + TALL > w.bores.ceiling(x, z, y)) return true;
    const a = (x - middle.x) * fx + (z - middle.z) * fz, b = (x - middle.x) * fz - (z - middle.z) * fx; // roof of the station
    return a > -0.8 && a < 1 && Math.abs(b) < 2.3 && y + TALL > SQUARE.y + 2.8 && y < SQUARE.y + 3.2;
  }
  private count(x: number, z: number, y: number) { let n = 0; for (const [a, b] of ROUND) if (this.hard(x + a, z + b, y)) n += a || b ? 1 : 100; return n; }
  /** What one can stand on or hover above; water is kept clear of. */
  floor(x: number, z: number, y: number): number {
    const w = this.world, r = this.roof(x, z); let h = w.surface(x, z, y); if (w.inWater(x, z) && h - w.terrain(x, z) < 0.25) h += 1;
    const cut = hedgeTop(x, z); if (cut !== undefined && y > w.terrain(x, z) + cut - 0.5) h = Math.max(h, w.terrain(x, z) + cut + 0.05); // on a hedge one stands as on a roof
    return r !== null && r > h && y > r - 0.5 ? r : h;
  }
  /** Something is above, so one cannot simply rise. */
  private covered(): boolean {
    const { x, y, z } = this.position, w = this.world, r = this.roof(x, z), d = w.deck(x, z); return (r !== null && r > y + 0.6) || (d !== null && d > y + 0.6) || w.bores.ceiling(x, z, y) < Infinity || w.bores.cave(x, z, y)[0] > 0.02;
  }

  // ---- Every frame.
  /** Clock and docks; also while the player walks. */
  tick(dt: number) {
    this.clock += dt;
    this.refuel.forEach((r, i) => { if (r <= 0) return; this.refuel[i] = r - dt; if (this.refuel[i] <= 0) setDock(i, true, 'ready'); else setDock(i, true, Math.floor(r * 1.6) % 2 ? 'busy' : 'off'); });
    if (this.worn && !['take', 'clip', 'out', 'dock', 'leave'].includes(this.phase)) { const was = Math.ceil(this.left); this.left = Math.max(0, this.left - dt); if (this.phase === 'free' && Math.ceil(this.left) < was && was <= 11) this.onTell('beep'); if (!this.left && !this.auto) this.goHome(true); }
    const { me } = this; if (me.state !== 'fly') { this.thrust = damp(this.thrust, 0, 6, dt); this.height = 0; }
    this.show(dt);
  }

  update(dt: number, c: Controls) {
    this.airTime += dt; if (this.phase === 'free') this.fly(dt, c); else this.steer(dt);
    const { walker } = this; walker.heading = this.heading; this.height = Math.max(0, this.position.y - this.floor(this.position.x, this.position.z, this.position.y + 0.3));
    if (this.me.state !== 'fly') return; this.speed = Math.hypot(this.v.x, this.v.z);
    const afoot = ['take', 'clip', 'out', 'dock', 'leave'].includes(this.phase); walker.pilot = afoot ? null : { lean: this.lean, roll: this.roll, trail: clamp(this.speed / 16, 0, 1), rise: this.v.y, low: smoothstep(1.2 - this.height, 0, 1.2) }; if (!afoot) walker.pose(dt, true);
  }

  private fly(dt: number, c: Controls) {
    const p = this.position, w = this.world, { v } = this, pad = c.climb ?? 0, up = !!(c.hold || c.hop || pad > 0), brake = c.brake > 0.05, down = brake || pad < 0, s = Math.sin(this.heading), k = Math.cos(this.heading), along = v.x * s + v.z * k, aside = v.x * k - v.z * s; this.pedalling = c.pedal > 0.05;
    const floor = this.floor(p.x, p.z, p.y), height = p.y - floor, ground = w.coarse(p.x, p.z), room = CEILING - (p.y - Math.min(ground, w.terrain(p.x, p.z)));
    // The machine answers with a delay: thrust builds up, the way sideways is lost slowly, so that a curve is flown and not drawn.
    const goal = brake ? 0 : this.pedalling ? (c.sprint ? FAST : PACE) * c.pedal : 0, gain = goal > along ? 4.6 * clamp(1.25 - along / 22, 0.3, 1) : brake ? 7.5 : 2.4 + along * 0.12, go = along + clamp(goal - along, -gain * dt, gain * dt), slip = aside * Math.exp(-dt * 1.9);
    const rate = c.steer * lerp(1.7, 0.95, smoothstep(along, 2, FAST)); this.yaw = damp(this.yaw, rate, 4.2, dt); this.heading += this.yaw * dt;
    const slow = Math.hypot(v.x, v.z), sway = Math.sin(this.clock * 1.1) * 0.09 + Math.sin(this.clock * 0.63 + 1) * 0.07;
    let rise = up ? UP * (pad > 0 ? pad : 1) * clamp(room / 12, -0.2, 1) : pad < 0 || brake && !c.level && slow < 4 ? -lerp(SOFT, DOWN, smoothstep(height, 1.5, 9)) * (pad < 0 ? -pad : 1) : -SAG + sway; if (!up && room < 0) rise = -1.5;
    if (!down && height < 1.1 && goal) rise = Math.max(rise, (1.1 - height) * 3); // forward close above the ground one follows it
    v.y += clamp(rise - v.y, -(down ? 6 : 4.5) * dt, 7.5 * dt); v.x = s * go + k * slip; v.z = k * go - s * slip;
    // The border is a soft wall.
    const at = w.border.room(p.x, p.z); if (at < 25) { const e = 2, gx = w.border.room(p.x + e, p.z) - w.border.room(p.x - e, p.z), gz = w.border.room(p.x, p.z + e) - w.border.room(p.x, p.z - e), l = Math.hypot(gx, gz) || 1, out = -(v.x * gx + v.z * gz) / l, most = Math.max(at < 4 ? (at - 4) * 1.5 : 0, (at - 4) * 0.7); if (out > most) { v.x += gx / l * (out - most); v.z += gz / l * (out - most); if (at < 10) this.onEvent('edge', 1); } }
    this.lean = damp(this.lean, clamp(0.02 + along * 0.021 + (go - along) / Math.max(dt, 1e-3) * 0.03, -0.22, 0.5), 3.5, dt); this.roll = damp(this.roll, clamp(-this.yaw * (0.12 + along * 0.02), -0.5, 0.5) + sway * 0.12, 4, dt);
    this.thrust = damp(this.thrust, clamp(0.45 + (v.y + SAG) * 0.09 + Math.abs(go - along) / Math.max(dt, 1e-3) * 0.03 + slow * 0.012, 0.12, 1), 7, dt);
    const n = Math.max(1, Math.ceil(Math.max(slow, Math.abs(v.y)) * dt / 0.22)); for (let i = 0; i < n && this.me.state === 'fly'; i++) this.move(dt / n, down || (!up && !this.pedalling));
  }

  private move(dt: number, settle: boolean) {
    const p = this.position, w = this.world, { v } = this, way = Math.hypot(v.x, v.z) * dt, dir = Math.atan2(v.x, v.z), here = this.count(p.x, p.z, p.y);
    if (way > 1e-5) {
      let ok = false; for (const a of ASIDE) { const l = way * Math.cos(a), x = p.x + Math.sin(dir + a) * l, z = p.z + Math.cos(dir + a) * l, q = p.y < this.floor(x, z, p.y) ? this.floor(x, z, p.y) : p.y, n = this.count(x, z, q); if (w.border.room(x, z) < Math.min(1, w.border.room(p.x, p.z)) || n && n >= here) continue; if (a) { const f = Math.cos(a) * Math.exp(-dt * 5), g = Math.hypot(v.x, v.z) * f; v.x = Math.sin(dir + a) * g; v.z = Math.cos(dir + a) * g; } p.x = x; p.z = z; ok = true; break; }
      if (!ok) { const hit = Math.hypot(v.x, v.z); if (!w.ready(p.x + Math.sin(dir) * 0.6, p.z + Math.cos(dir) * 0.6)) this.onEvent('wait', 1); else if (hit > 4) this.onEvent('crash', hit * 0.4); v.x *= -0.15; v.z *= -0.15; }
    }
    const y = p.y + v.y * dt, floor = this.floor(p.x, p.z, p.y);
    if (v.y > 0 && this.count(p.x, p.z, y) > this.count(p.x, p.z, p.y)) { // an eave or a bridge above: slide out from below it
      v.y *= Math.exp(-12 * dt); for (let i = 0; i < 8; i++) { const a = this.heading + i * Math.PI / 4, x = p.x + Math.sin(a) * 1.2, z = p.z + Math.cos(a) * 1.2; if (!this.count(x, z, p.y + 0.6) && !this.count(x, z, p.y)) { v.x += Math.sin(a) * dt * 9; v.z += Math.cos(a) * dt * 9; break; } }
    } else p.y = y;
    if (p.y > floor) return; const hit = -v.y; p.y = floor; v.y = Math.max(0, v.y); if (!settle && Math.hypot(v.x, v.z) > 4) return;
    // Down on open ground one stands on one's own feet; on a roof one stands, too, but goes on with the pack.
    if (w.surface(p.x, p.z, p.y) > floor - 0.05 && this.walker.stands(p.x, p.z, p.y) && this.airTime > 0.6) { this.onEvent('land', hit); const pace = Math.min(3, this.speed); this.me.enter('walk'); this.walker.place(p.x, p.y, p.z, this.heading); this.walker.speed = pace; return; }
    v.x *= Math.exp(-6 * dt); v.z *= Math.exp(-6 * dt); if (!w.inWater(p.x, p.z) && here && !this.roof(p.x, p.z)) v.y = 0.5; // beside a bench or a fence: hang above it
  }

  // ---- The pack or the station moves the player.
  /** On foot along the straight line to `to`, looking to `face` in the end; true when there. */
  private stride(dt: number, pace: number, face: number | null, backwards = false): boolean {
    const p = this.position, dx = this.to.x - p.x, dz = this.to.z - p.z, d = Math.hypot(dx, dz), l = Math.min(d, pace * dt); if (d > 1e-4) { p.x += dx / d * l; p.z += dz / d * l; }
    const want = face ?? (d > 0.05 ? Math.atan2(dx, dz) : this.heading), rest = turn(this.heading, want), t = clamp(rest, -5 * dt, 5 * dt); this.heading += t; p.y = damp(p.y, this.to.y, 14, dt);
    this.walker.pilot = null; this.walker.heading = this.heading; this.walker.pose(dt, false, d > 0.02 ? l * (backwards ? -1 : 1) : 0); this.v.set(0, 0, 0); return (d < 0.03 && Math.abs(rest) < 0.05) || this.since > 5;
  }

  private steer(dt: number) {
    this.since += dt; const p = this.position, w = this.world, { v } = this, d = DOCKS[Math.max(0, this.dock)];
    switch (this.phase) {
      case 'take': if (this.stride(dt, 1.4, Math.hypot(this.to.x - p.x, this.to.z - p.z) < 0.25 ? d.heading : null)) this.begin('clip', d.feet); break;
      case 'clip': if (this.stride(dt, 0.7, d.heading, true) && this.since > 1.1) { if (!this.walker.pack) { this.walker.wear(true, this.jets); setDock(this.dock, false, 'busy'); this.onEvent('crash', 1.6); } if (this.since > 1.6) { setDock(this.dock, false); this.begin('out', SQUARE); this.onTell('taken'); } } break;
      case 'out': case 'leave': if (this.stride(dt, 1.5, d.heading)) { const free = this.phase === 'leave'; this.phase = 'free'; if (free) this.dock = -1; this.me.enter('walk'); this.walker.place(p.x, w.surface(p.x, p.z, p.y), p.z, this.heading); if (free) this.onTell('free'); } break;
      case 'fetch': { // picture off, out into the open, picture on
        if (!this.faded) { this.faded = true; this.onTell('fade'); } v.set(0, 0, 0); if (this.since < 0.4) break; if (this.trip > PATIENCE) { p.set(SQUARE.x, SQUARE.y + 14, SQUARE.z); this.faded = false; this.onTell('clear'); this.begin('down'); break; }
        search: for (let r = 0; r < 160; r += 3) for (let i = 0; i < (r ? 12 : 1); i++) { p.set(this.from.x + Math.sin(i * Math.PI / 6) * r, 0, this.from.z + Math.cos(i * Math.PI / 6) * r); p.y = Math.max(w.terrain(p.x, p.z), w.deck(p.x, p.z) ?? -1e4, this.roof(p.x, p.z) ?? -1e4) + 3; if (!this.covered() && w.border.room(p.x, p.z) > 0) break search; }
        this.faded = false; this.onTell('clear'); this.begin('home'); break;
      }
      case 'home': {
        this.trip += dt; const dx = SQUARE.x - p.x, dz = SQUARE.z - p.z, far = Math.hypot(dx, dz), ux = dx / (far || 1), uz = dz / (far || 1); if (this.trip > PATIENCE) { this.begin('fetch'); break; }
        // As high as everything on the next stretch of the way needs; it comes down in a slope before the school.
        const need = (x: number, z: number) => { let h = w.terrain(x, z) + 14; const o = far < 30 ? 3 : 8; for (const [a, b] of [[0, 0], [o, 0], [-o, 0], [0, o], [0, -o]]) h = Math.max(h, (this.roof(x + a, z + b) ?? -1e4) + 6); return h; }; let high = need(p.x, p.z), next = high;
        for (let q = 12; q <= 260 && q < far; q += q < 60 ? 12 : 25) { const x = p.x + ux * q, z = p.z + uz * q, h = need(x, z); if (q < 45) next = Math.max(next, h); high = Math.max(high, h, Math.min(w.coarse(x, z) + HIGH, SQUARE.y + 14 + (far - q) * 0.45)); }
        const lowest = far < 30 ? Math.max(SQUARE.y + 12, next) : high, goal = clamp((lowest - p.y) * 0.9, far < 260 ? -14 : -9, 15); v.y += clamp(goal - v.y, -14 * dt, 14 * dt); p.y = Math.max(p.y + v.y * dt, w.surface(p.x, p.z, p.y) + 0.05);
        const wait = w.ready(p.x + ux * 150, p.z + uz * 150) || far < 150 ? 1 : 0.7, pace = p.y < next - 3 ? 0 : Math.min(HOME * wait, Math.sqrt(2 * 8 * Math.max(0, far - 0.4)) + 0.3, 4 + (p.y - next + 3) * 9), was = Math.hypot(v.x, v.z), now = was + clamp(pace - was, -13 * dt, GAIN * dt), step = Math.min(far, now * dt);
        v.x = ux * now; v.z = uz * now; p.x += ux * step; p.z += uz * step;
        const t = clamp(turn(this.heading, far > 25 ? Math.atan2(dx, dz) : SQUARE.heading) * 2.2, -1.9, 1.9); this.yaw = damp(this.yaw, t, 5, dt); this.heading += this.yaw * dt; this.lean = damp(this.lean, clamp(now / HOME * 0.75 - (now > pace + 1 ? 0.35 : 0), -0.25, 0.7), 3, dt); this.roll = damp(this.roll, clamp(-this.yaw * 0.25, -0.4, 0.4), 4, dt); this.thrust = damp(this.thrust, clamp(0.6 + v.y * 0.03 + now * 0.004, 0.3, 1), 6, dt);
        if (far < 0.5) this.begin('down'); break;
      }
      case 'down': {
        const h = p.y - SQUARE.y; p.x = damp(p.x, SQUARE.x, 3, dt); p.z = damp(p.z, SQUARE.z, 3, dt); v.x = v.z = 0; v.y = damp(v.y, -clamp(h * 0.9, 0.5, 7), 4, dt); p.y = Math.max(SQUARE.y + 0.25, p.y + v.y * dt); this.settle(dt, d.heading);
        if (h < 0.35 && Math.abs(turn(this.heading, d.heading)) < 0.05 || this.since > 12) { this.heading = d.heading; this.begin('back', { x: d.feet.x, y: d.feet.y, z: d.feet.z }); } break;
      }
      case 'back': { const k = smoothstep(this.since, 0, 3), was = p.z; p.lerpVectors(this.from, this.to, k); p.y = lerp(this.from.y, d.feet.y, smoothstep(this.since, 1.8, 3.1)); v.set(0, 0, 0); this.settle(dt, d.heading); this.lean = damp(this.lean, was === p.z ? 0 : -0.1, 3, dt); if (this.since > 3.1) { setDock(this.dock, false, 'busy'); this.begin('dock', d.feet); this.onEvent('crash', 2); } break; }
      case 'dock': this.stride(dt, 1, d.heading); this.thrust = damp(this.thrust, 0, 8, dt); if (this.since > 0.7 && this.walker.pack) { this.walker.wear(false); setDock(this.dock, true, 'busy'); this.refuel[this.dock] = REFUEL; } if (this.since > 1.2) this.begin('leave', SQUARE); break;
    }
  }
  private settle(dt: number, heading: number) { this.heading += clamp(turn(this.heading, heading), -1.6 * dt, 1.6 * dt); this.lean = damp(this.lean, 0, 3, dt); this.roll = damp(this.roll, Math.sin(this.clock * 1.7) * 0.03, 3, dt); this.thrust = damp(this.thrust, 0.5, 4, dt); }

  // ---- Flames, vapour, dust, mark on the ground.
  private show(dt: number) {
    const { jets, thrust, puffs, mark, position: p } = this, on = this.worn && thrust > 0.04; const m = jets[0].material as THREE.ShaderMaterial; m.uniforms.t.value = this.clock; m.uniforms.power.value = thrust;
    for (const j of jets) { j.visible = on; j.scale.set(1, (j.userData.long as number) * (0.25 + thrust) * (0.93 + Math.random() * 0.14), 1); }
    const flying = this.me.state === 'fly' && this.airTime > 0.05 && !['take', 'clip', 'out', 'dock', 'leave'].includes(this.phase), s = Math.sin(this.heading), k = Math.cos(this.heading), floor = p.y - this.height;
    if (on && flying) {
      for (const e of [1, -1]) if (Math.random() < dt * 22) puffs.add(p.x + k * e * 0.41 - s * 0.29, p.y + 0.75, p.z - s * e * 0.41 - k * 0.29, this.v.x * 0.5, this.v.y * 0.3 - 3.2, this.v.z * 0.5, 0.16, 0.8, 0.13, 0xe8eef2);
      if (this.height < 5) for (let i = 0; i < 3; i++) if (Math.random() < dt * 26 * (1 - this.height / 5) * thrust * 1.5) { const a = Math.random() * 6.283, snow = SEASON.snow.value > 0.3, wet = this.world.inWater(p.x, p.z), q = 2 + Math.random() * 2.5; puffs.add(p.x + Math.sin(a) * 0.4, floor + 0.1 - (wet ? 0.9 : 0), p.z + Math.cos(a) * 0.4, Math.sin(a) * q, 0.4 + Math.random() * 0.7, Math.cos(a) * q, 0.22, 1.3, snow ? 0.5 : 0.2, snow || wet ? 0xf4f8fb : 0xb3a68d); }
    }
    puffs.update(dt); mark.visible = flying && this.height > 0.4; if (mark.visible) { const r = 0.7 + Math.min(this.height, 60) * 0.045; mark.position.set(p.x, floor + 0.05, p.z); mark.scale.set(r, 1, r); mark.material.uniforms.k.value = clamp(1.1 - this.height / 90, 0.35, 1); }
  }
}

/** Little clouds: a ring of points that grow and fade. */
class Puffs {
  readonly points: THREE.Points; private n = 72; private next = 0; private at = new Float32Array(this.n * 3); private look = new Float32Array(this.n * 4); private size = new Float32Array(this.n); private p = Array.from({ length: this.n }, () => ({ vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 0, a: 0 })); private color = new THREE.Color(); private live = 0;
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.at, 3)); g.setAttribute('look', new THREE.BufferAttribute(this.look, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); for (const a of Object.values(g.attributes)) (a as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); // these change, so they are not given away after the upload
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 look; attribute float size; varying vec4 c; void main(){ c = look; vec4 q = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * q; gl_PointSize = min(160., size * projectionMatrix[1][1] * 500. / max(.4, -q.z)); }',
      fragmentShader: 'varying vec4 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c.rgb, c.a * smoothstep(1., .1, r)); if (gl_FragColor.a < .004) discard; }' })); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 4;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, a: number, color: number) { const i = this.next++ % this.n; Object.assign(this.p[i], { vx, vy, vz, age: 0, life, size, a }); this.at.set([x, y, z], i * 3); this.color.setHex(color); this.look.set([this.color.r, this.color.g, this.color.b, 0], i * 4); this.live = 2; }
  update(dt: number) {
    this.live -= dt; this.points.visible = this.live > 0; if (this.live <= 0) return;
    this.p.forEach((q, i) => { q.age += dt; const u = q.age / q.life, slow = Math.exp(-dt * 2.2); q.vx *= slow; q.vy *= slow; q.vz *= slow; this.at[i * 3] += q.vx * dt; this.at[i * 3 + 1] += q.vy * dt; this.at[i * 3 + 2] += q.vz * dt; this.look[i * 4 + 3] = u < 1 ? q.a * Math.min(1, u * 8) * (1 - u) : 0; this.size[i] = q.size * (1 + u * 3.5); });
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }
}

/** The mesh for the back of the wearer. */
export const packMesh = () => { const m = new THREE.Mesh(jetpackGeometry(device.kind !== 'full'), jetpackMaterial()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; };
