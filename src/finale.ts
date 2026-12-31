/**
 * The end of the hunt for the golden firs, fetched only when it is needed. With the last fir of all night falls for half a minute, fireworks rise over the Aare, the bells ring and the
 * bike turns golden. With the last fir of the first round there are bells and a few rockets at the present hour. The game goes on meanwhile; nothing here touches the controls.
 */
import * as THREE from 'three';
import type { Sound } from './audio';
import { Peal } from './bells';
import type { Bike } from './bike';
import { light } from './glass';
import { matter } from './matter';
import { CONIFER } from './plants';
import { roofAt } from './roofs';
import { SEASON } from './season';
import type { Hour, Sky } from './sky';
import { Form, ROOM, Sparks, type Tint } from './sparks';
import type { World } from './world';

/** What the show needs of the game. */
export interface Stage {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; world: World; sky: Sky; sound: Sound; bike: Bike;
  /** Where the scene is drawn to. */
  target: () => THREE.WebGLRenderTarget | null;
  /** Lamps that go on with the night. */
  glows: { emissiveIntensity: number }[]; lamps: { intensity: number }[];
  /** The time of day, also to be changed. */
  hour: (to?: Hour) => Hour;
}

const GOLD: Tint = [1, 0.7, 0.26], AMBER: Tint = [1, 0.46, 0.1], GREEN: Tint = [0.2, 1, 0.38], RED: Tint = [1, 0.17, 0.13], WHITE: Tint = [1, 0.95, 0.86], LEAF: Tint = [0.16, 0.95, 0.34];
/** When it bursts, in seconds; form, colour, later colour, size; place in the picture from left (-1) to right, and from low (0) to high. */
type Cue = [when: number, form: Form, one: Tint, two: Tint, size: number, side: number, high: number];
const BIG: Cue[] = [
  // One after the other, with time to look.
  [7, Form.Willow, GOLD, AMBER, 1, 0, 0.75], [9.2, Form.Bloom, GREEN, WHITE, 1, -0.6, 0.55], [11, Form.Ring, WHITE, RED, 1, 0.6, 0.65], [12.7, Form.Glitter, GOLD, WHITE, 1, -0.15, 0.85], [14.2, Form.Bloom, RED, GOLD, 1, 0.75, 0.45], [15.4, Form.Ring, GREEN, GOLD, 0.95, -0.75, 0.6],
  // Olten's coat of arms, alone in the sky.
  [18.6, Form.Firs, LEAF, GOLD, 1.25, 0, 0.6],
  [21.8, Form.Palm, GOLD, AMBER, 1.1, -0.5, 0.7], [22.8, Form.Bloom, RED, AMBER, 0.95, 0.55, 0.5], [23.6, Form.Glitter, GREEN, WHITE, 1, 0.05, 0.85],
  // The dense finish.
  [24.5, Form.Bloom, WHITE, GREEN, 1, -0.8, 0.6], [24.95, Form.Ring, RED, GOLD, 0.9, 0.8, 0.7], [25.4, Form.Palm, GOLD, AMBER, 1, 0.2, 0.45], [25.85, Form.Bloom, GREEN, GOLD, 1.05, -0.35, 0.85], [26.3, Form.Glitter, WHITE, GOLD, 1, 0.6, 0.6], [26.7, Form.Ring, GREEN, WHITE, 0.9, -0.85, 0.4],
  [27.1, Form.Bloom, RED, GOLD, 1.05, 0.1, 0.8], [27.5, Form.Bloom, WHITE, RED, 0.9, 0.85, 0.45], [27.9, Form.Glitter, GOLD, WHITE, 1.05, -0.5, 0.7], [28.3, Form.Palm, GREEN, GOLD, 1, 0.4, 0.75], [28.7, Form.Bloom, GOLD, RED, 0.95, -0.15, 0.45],
  // Three golden curtains, below which the bike changes.
  [29.4, Form.Willow, GOLD, AMBER, 1.2, -0.6, 0.85], [29.9, Form.Willow, GOLD, AMBER, 1.2, 0.6, 0.85], [30.4, Form.Willow, GOLD, AMBER, 1.4, 0, 1],
];
/** For eyes that want little movement. */
const CALM: Cue[] = [[8, Form.Willow, GOLD, AMBER, 1, 0, 0.7], [12, Form.Bloom, GREEN, WHITE, 0.9, -0.5, 0.6], [16, Form.Firs, LEAF, GOLD, 1.25, 0, 0.6], [20.5, Form.Bloom, RED, GOLD, 0.9, 0.5, 0.6], [24.5, Form.Glitter, WHITE, GOLD, 0.9, -0.3, 0.7], [28.5, Form.Willow, GOLD, AMBER, 1.2, 0, 0.8]];
const ROUND: Cue[] = [[2.4, Form.Willow, GOLD, AMBER, 1, 0, 0.75], [4.2, Form.Bloom, GREEN, GOLD, 1, -0.6, 0.55], [5.6, Form.Ring, WHITE, RED, 1, 0.6, 0.65], [6.9, Form.Bloom, RED, GOLD, 1, 0.1, 0.85], [8.1, Form.Glitter, GREEN, WHITE, 1, -0.55, 0.7], [9.3, Form.Willow, GOLD, AMBER, 1.2, 0.25, 0.85]];
/** Seconds a burst is to be seen, and that a rocket rises. */
const LIFE: Record<Form, number> = { [Form.Bloom]: 3, [Form.Willow]: 5.4, [Form.Ring]: 3.1, [Form.Palm]: 3.9, [Form.Glitter]: 3.7, [Form.Firs]: 4.6, [Form.Shower]: 5 }, RISE = 1.9;

const { smoothstep, clamp, lerp } = THREE.MathUtils, still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Everything that makes the hour, as numbers. */
interface Air { colours: number[][]; numbers: number[]; sun: THREE.Vector3 }

export class Show {
  /** Seconds since the start; stands still while the page is in the background, because then no picture is drawn. */
  private clock = 0;
  private sparks: Sparks | null; private peal: Peal | null = null; private calm = still(); private cues: Cue[]; private late: { when: number; what: () => void }[] = []; private slot = 0;
  private lit: { from: number; at: THREE.Vector3; hue: Tint; much: number; long: number }[] = [];
  private site: { x: number; z: number } | null = null; private eye = new THREE.Vector3(); private ahead = new THREE.Vector3();
  /** The hour before; the way into the night (1) and back out of it (-1); how far. */
  private before: Hour | null = null; private way = 0; private far = 0; private from!: Air; private to!: Air; private seen = -1; private probe = 0;
  private turned = false; private over = false;
  /** The hour that comes back after the show, null when there is none to come back to. */
  get own() { return this.before; }
  /** Somebody chooses an hour, be it the night that is there already: it stays after the show. */
  choose() { this.before = null; this.way = 0; }

  constructor(private stage: Stage, private big: boolean) {
    const { scene, camera, renderer, sound, sky } = stage;
    this.cues = [...(big ? this.calm ? CALM : BIG : this.calm ? ROUND.filter((_, i) => i % 2 === 0) : ROUND)];
    this.sparks = new Sparks(camera.position.clone().round());
    // Its shaders are made while the first rocket is still waiting.
    const { mesh } = this.sparks, was = renderer.getRenderTarget(); renderer.setRenderTarget(stage.target()); void renderer.compileAsync(mesh, camera, scene).then(() => { if (this.sparks) scene.add(mesh); }); renderer.setRenderTarget(was);
    if (sound.ctx) this.peal = new Peal(sound.ctx);
    if (this.peal) this.peal.out.gain.value = sound.muted ? 0 : 1;
    document.addEventListener('visibilitychange', this.rest);
    this.to = this.air(); this.seen = sky.turns;
    if (big && stage.hour() !== 'Nacht') { this.before = stage.hour(); this.turn('Nacht', 1); }
  }

  /** In the background it is quiet; the show itself stands still by itself. */
  private rest = () => { const { ctx } = this.stage.sound; if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume()); };

  /** Called in every frame when the camera has its place. False when all is over. */
  update(dt: number): boolean {
    if (this.over) return false;
    try { return this.step(dt); } catch (e) { console.error(e); this.end(); return false; }
  }

  private step(dt: number): boolean {
    const t = this.clock += dt, { stage, big } = this, { sound } = stage;
    if (this.peal) { this.peal.out.gain.setTargetAtTime(sound.muted ? 0 : 1, this.peal.out.context.currentTime, 0.04); if (!sound.muted && sound.ctx?.state === 'running') this.peal.ring(t, big ? smoothstep(t, 0, 7) * (1 - smoothstep(t, 30, 39)) : smoothstep(t, -0.8, 2.5) * (1 - smoothstep(t, 7.5, 11))); }
    this.sky(dt);
    while (this.cues.length && this.cues[0][0] - RISE * (this.calm ? 1.5 : 1) <= t) this.launch(this.cues.shift()!);
    this.late = this.late.filter(e => { if (e.when > t) return true; e.what(); return false; });
    if (big && t > 31.2) this.gild(t - 31.2);
    this.draw(dt);
    if (t > (big ? 42 : 15.5) && !this.way && this.sparks) { this.sparks.end(); this.sparks = null; this.shine(0); }
    if (t > (big ? 47 : 20) && !this.way) { this.end(); return false; } // the last stroke has died away
    return true;
  }

  // ---- Night and day.

  /** The hour as it is now. */
  private air(): Air {
    const { sky, renderer, scene, glows, lamps } = this.stage;
    return { colours: [light.skyTop, light.skyLow, light.wallSoft].map(u => u.value.toArray()).concat([sky.hemi.color, sky.hemi.groundColor, sky.fog.color, sky.floor.value].map(c => c.toArray()), [light.skySun.value, light.wallSun.value, sky.sun.color].map(c => c.toArray())),
      numbers: [light.skyNight.value, light.night.value, light.skyMist.value, sky.hemi.intensity, sky.fog.density, renderer.toneMappingExposure, scene.environmentIntensity, ...glows.map(g => g.emissiveIntensity), ...lamps.map(l => l.intensity), sky.sun.intensity], sun: light.skyDir.value.clone() };
  }
  /** Something between two hours. The sun sinks and fades before the moon takes over, so that no shadow runs through the town. */
  private mix(k: number) {
    const { sky, renderer, scene, glows, lamps } = this.stage, { from: a, to: b } = this, down = this.way > 0, day = down ? a : b, night = down ? b : a, n = down ? k : 1 - k;
    const sun = n < 0.62, much = sun ? 1 - smoothstep(n, 0, 0.6) : smoothstep(n, 0.64, 1), of = sun ? day : night;
    const colour = (i: number, c: THREE.Color) => { const p = a.colours[i], q = b.colours[i]; c.setRGB(lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k), THREE.LinearSRGBColorSpace); return c; };
    [light.skyTop.value, light.skyLow.value, light.wallSoft.value, sky.hemi.color, sky.hemi.groundColor, sky.fog.color, sky.floor.value].forEach((c, i) => colour(i, c));
    const dusk = Math.sin(Math.PI * n) ** 2 * (1 - light.skyMist.value); light.skyLow.value.lerp(DUSK, dusk * 0.4); sky.fog.color.lerp(DUSK, dusk * 0.12);
    [light.skySun.value, light.wallSun.value, sky.sun.color].forEach((c, i) => { c.setRGB(...of.colours[7 + i] as Tint, THREE.LinearSRGBColorSpace); if (i < 2) c.multiplyScalar(much); });
    const v = a.numbers.map((x, i) => lerp(x, b.numbers[i], k)); [light.skyNight.value, light.night.value, light.skyMist.value, sky.hemi.intensity, sky.fog.density, renderer.toneMappingExposure, scene.environmentIntensity] = v;
    glows.forEach((g, i) => { g.emissiveIntensity = v[7 + i]; }); lamps.forEach((l, i) => { l.intensity = v[7 + glows.length + i]; });
    sky.sun.intensity = of.numbers[of.numbers.length - 1] * much; const d = light.skyDir.value.copy(of.sun); if (sun) { d.y *= 1 - 0.7 * smoothstep(n, 0, 0.62); d.normalize(); } sky.sun.position.copy(d);
  }
  /** Sets an hour whose light is there already, or comes slowly: nobody has to hide a jump. */
  private gently(hour: Hour) { const { sky } = this.stage; sky.gently = true; try { this.stage.hour(hour); } finally { sky.gently = false; } }
  private turn(hour: Hour, way: number) { this.from = this.air(); this.gently(hour); this.to = this.air(); this.seen = this.stage.sky.turns; this.way = way; this.far = this.probe = 0; this.mix(0); }
  private sky(dt: number) {
    const { stage } = this, { sky } = stage;
    if (sky.turns !== this.seen) { // somebody else has set it: another hour is a choice that stays; mist, season and snow go on into the night
      this.seen = sky.turns; this.to = this.air(); if (this.before && stage.hour() !== (this.way < 0 ? this.before : 'Nacht')) { this.before = null; this.way = 0; }
    }
    if (this.before && !this.way && this.clock > 34.5) { this.shine(0); const back = this.before; this.turn(back, -1); }
    if (!this.way) return;
    this.far = Math.min(1, this.far + dt / (this.way > 0 ? 6 : 7)); const k = this.far * this.far * (3 - 2 * this.far); this.mix(k);
    // What mirrors in metal and water is a picture of the sky, made anew a few times on the way.
    if ((this.probe -= dt) <= 0 || this.far >= 1) { this.probe = 0.6; sky.mirror(); }
    if (this.far >= 1) { if (this.way < 0) this.before = null; this.way = 0; this.gently(stage.hour()); this.seen = sky.turns; this.to = this.air(); }
  }

  // ---- Where the rockets rise.

  /** How high houses, hills and trees stand between the eye and a place that far away, as an angle, for a few directions. */
  private hidden(yaw: number, range: number): (turn: number, far: number) => number {
    const { world } = this.stage, { eye } = this, n = 25, step = range * 2 / (n - 1), rows: [far: number, angle: number][][] = Array.from({ length: n }, () => []), { base } = world.data;
    rows.forEach((row, i) => { const a = yaw - range + i * step, s = Math.sin(a), c = Math.cos(a); let top = -1; for (let q = 2; q < 560; q += q < 80 ? 2 : 8) { const x = eye.x + s * q, z = eye.z + c * q, h = (Math.max(roofAt(world, x, z) ?? -1e9, world.terrain(x, z)) - eye.y) / q; if (h > top) row.push([q, top = h]); } });
    for (const t of world.loaded) for (let i = 0; i < t.trees.length; i += 4) {
      if (SEASON.bare.value > 0.5 && t.treeKind[i / 4] !== CONIFER) continue; // one looks through it
      const x = t.trees[i] / 20 + t.cx - eye.x, z = t.trees[i + 2] / 20 + t.cz - eye.z, q = Math.hypot(x, z); if (q > 420 || q < 3) continue;
      let a = Math.atan2(x, z) - yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); const h = t.trees[i + 3] / 100, w = h * 0.3 / q; if (Math.abs(a) > range + w) continue;
      const top = (base + t.trees[i + 1] / 20 + h * 0.9 - eye.y) / q; for (let k = Math.max(0, Math.ceil((a - w + range) / step)); k <= Math.min(n - 1, (a + w + range) / step); k++) rows[k].push([q, top]);
    }
    return (turn, far) => { let top = -1; for (const [q, h] of rows[clamp(Math.round((turn + range) / step), 0, n - 1)]) if (q < far && h > top) top = h; return Math.atan(top); };
  }
  /** Over the Aare where it lies in the picture and is not hidden, else in the open in front of the camera. */
  private aim(side: number, high: number, size: number) {
    const { camera, world } = this.stage, { eye, ahead } = this; camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(ahead);
    const yaw = Math.atan2(ahead.x, ahead.z), pitch = Math.asin(clamp(ahead.y, -1, 1)), tall = THREE.MathUtils.degToRad(camera.fov / 2), wide = Math.atan(Math.tan(tall) * camera.aspect), range = Math.min(wide * 0.62, 0.5), broad = wide * 0.94, hidden = this.hidden(yaw, broad);
    const water = (x: number, z: number) => world.inWater(x, z) && world.inWater(x + 9, z) && world.inWater(x - 9, z) && world.inWater(x, z + 9) && world.inWater(x, z - 9);
    let best = 1e9, turn = 0, far = 220;
    for (let i = -4; i <= 4; i++) for (let q = 150; q <= 470; q += 16) {
      const a = i / 4 * range, x = eye.x + Math.sin(yaw + a) * q, z = eye.z + Math.cos(yaw + a) * q, wet = water(x, z); if (!wet && (q > 300 || q % 32 > 22)) continue;
      const score = (wet ? 0 : 3) + Math.abs(a) / range * 0.9 + Math.max(0, hidden(a, q) - 0.09) * 24 + Math.abs(q - 250) / 400 - (this.site && Math.hypot(x - this.site.x, z - this.site.z) < 70 ? 0.8 : 0);
      if (score < best) { best = score; turn = a; far = q; }
    }
    this.site = { x: eye.x + Math.sin(yaw + turn) * far, z: eye.z + Math.cos(yaw + turn) * far };
    // The burst itself, near the place that the plan wants: all of it in the picture, in portrait too, where map and buttons cover the upper edge, and in a piece of open sky.
    // Between houses that piece may be small; then the burst is made smaller rather than half hidden.
    // In a wood there is none, there it glows large behind the branches.
    const upright = camera.aspect < 1, full = Math.min(0.155 * size, wide * 0.54), edge = pitch + tall * (upright ? 0.8 : 0.9), wish = turn + side * Math.min(0.42, wide * 0.72); let round = full, a = 0, block = 0, found = false;
    for (let cut = 0; cut < 5 && !found; cut++) {
      if (cut) round *= 0.8; const reach = Math.max(0, wide - round * 1.05); let near = 1e9, least = 1e9;
      for (let i = -16; i <= 16; i++) {
        const b = i / 16 * reach; let top = -1; for (let k = -2; k <= 2; k++) top = Math.max(top, hidden(clamp(b + k * 0.4 * round, -broad, broad), far)); const off = Math.abs(b - clamp(wish, -reach, reach));
        if (edge * Math.cos(b) - top > round * 1.75 && off < near) { near = off; a = b; block = top; found = true; } else if (!found && top + off * 0.02 < least) { least = top + off * 0.02; a = b; block = top; }
      }
    }
    if (!found) round = full;
    const top = edge * Math.cos(a) - round /* towards its sides the edge of the picture lies lower */, up = lerp(Math.min(top, Math.max(block + round * 0.75, pitch + tall * 0.2, 0.07)), top, high);
    const x = eye.x + Math.sin(yaw + a) * far, z = eye.z + Math.cos(yaw + a) * far, ground = world.terrain(x, z);
    return { at: new THREE.Vector3(x, Math.max(eye.y + Math.tan(up) * far, ground + 40), z), ground, far, size: Math.tan(round) * far, facing: yaw + a, side: clamp(a / 0.5, -1, 1) };
  }

  private launch([when, form, one, two, size, side, high]: Cue) {
    const s = this.sparks; if (!s) return; const o = s.mesh.position, { at, ground, far, size: r, facing, side: ear } = this.aim(side, high, size), i = this.slot++ % (ROOM - 1); // the last one is for the bike
    const slow = this.calm ? 1.5 : 1, long = LIFE[form] * slow; s.form[i].set(form, r, long, form === Form.Firs ? facing + Math.PI : Math.random() * 6.283); s.burst[i].set(at.x - o.x, at.y - o.y, at.z - o.z, this.clock - when); s.start[i].set(at.x - o.x + (Math.random() - 0.5) * 16, ground - o.y, at.z - o.z + (Math.random() - 0.5) * 16, RISE * slow);
    s.inks[i * 2].set(...one); s.inks[i * 2 + 1].set(...two); this.lit.push({ from: when, at, hue: one, much: size, long: form === Form.Willow ? 1.5 : 0.75 });
    const sound = (delay: number, what: (p: Peal) => void) => this.late.push({ when: delay, what: () => { if (this.peal && !this.stage.sound.muted) what(this.peal); } }), later = far / 343;
    sound(when - RISE * slow + later, p => p.bang(far * 2.2, ear, 0.4)); sound(when + later, p => p.bang(far, ear, form === Form.Firs ? 0.7 : size)); if (form === Form.Glitter || form === Form.Willow) sound(when + later + 1.1, p => p.crackle(far, ear));
  }

  // ---- What the eye sees.

  private draw(dt: number) {
    const s = this.sparks; if (!s) return;
    s.burst.forEach((b, i) => { if (s.form[i].y > 0) { b.w += dt; if (b.w > s.form[i].z) s.form[i].y = 0; } });
    const u = s.mesh.material.uniforms, night = smoothstep(light.skyNight.value, 0.3, 0.95); u.day.value = 1 - night; u.mist.value = light.skyMist.value; u.power.value = lerp(0.9, 1, night); s.count();
    // The light that the bursts throw: on sky and water around them, and a little on the town. It swells within a quarter of a second.
    let sum = 0; const at = this.ahead.set(0, 0, 0), hue = [0, 0, 0];
    this.lit = this.lit.filter(l => { const t = this.clock - l.from; if (t > l.long * 5) return false; if (t <= 0) return true; const k = smoothstep(t, 0, 0.28) * Math.exp(-Math.max(0, t - 0.2) / l.long) * l.much; sum += k; at.addScaledVector(l.at, k); hue.forEach((_, i) => { hue[i] += l.hue[i] * k; }); return true; });
    if (sum > 1e-3) { light.showAt.value.copy(at.divideScalar(sum)); } this.shine(night, hue, Math.min(1, 1 / Math.max(sum, 1e-3)));
  }
  /** Lays the light of the bursts over the hour, or takes it away. */
  private shine(night: number, hue: number[] = [0, 0, 0], k = 1) {
    const { sky } = this.stage, add = (c: THREE.Color, by: number, base?: number[]) => { if (base) c.setRGB(base[0], base[1], base[2], THREE.LinearSRGBColorSpace); c.r += hue[0] * k * by; c.g += hue[1] * k * by; c.b += hue[2] * k * by; };
    light.showHue.value.setRGB(0, 0, 0); add(light.showHue.value, 0.7 * night); if (this.way) return; // while the hour changes `mix` lays its own ground each frame
    add(light.wallSoft.value, 0.05 * night, this.to.colours[2]); const base = this.to.numbers[3]; add(sky.hemi.color, 0.12 * night / Math.max(base, 0.05), this.to.colours[3]);
  }

  /** The bike turns golden within three seconds, in a shower of sparks. `t`: seconds since that began. */
  private gild(t: number) {
    const s = this.sparks, { bike, sound } = this.stage; if (!s) return;
    if (!this.turned) { this.turned = true; const i = ROOM - 1; s.form[i].set(Form.Shower, 1.05, LIFE[Form.Shower], 0); s.burst[i].set(0, 0, 0, 0); s.start[i].set(0, 0, 0, 0.01); s.inks[i * 2].set(...GOLD); s.inks[i * 2 + 1].set(...AMBER); sound.found(); }
    const b = s.burst[ROOM - 1], o = s.mesh.position; b.x = bike.position.x - o.x; b.y = bike.position.y - o.y; b.z = bike.position.z - o.z;
    matter.gold.value = Math.max(matter.gold.value > 1 ? 0 : matter.gold.value, smoothstep(t, 0.4, 3.2));
  }

  /** Stops at once and leaves the game as it was, or with what was won. */
  end() {
    if (this.over) return; this.over = true; document.removeEventListener('visibilitychange', this.rest);
    this.sparks?.end(); this.sparks = null; light.showHue.value.setRGB(0, 0, 0); this.peal?.end(); this.peal = null;
    if (this.before) { this.way = 0; this.stage.hour(this.before); this.before = null; } else this.gently(this.stage.hour());
    if (this.big) matter.gold.value = 1;
  }
}
const DUSK = new THREE.Color(0xc9622f);
