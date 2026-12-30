import * as THREE from 'three';
import { BIKE, CODE, HANDS, INSTANCE, PART, WHEELS, beat, extras, lit, materials, shape } from './cyclist-shape';
import { light } from './glass';
import { random } from './kit';
import { Stock, hash, surplus, type Streets } from './net';
import { CLOSED, PEDESTRIAN, Ways, riders, type Mark } from './ways';
import { type Season, current, onSeason } from './season';
import type { Road, World } from './world';

const { PI, sin, cos, hypot, atan2, max, min, abs, floor, sqrt } = Math;
const clamp = THREE.MathUtils.clamp, wrap = (a: number) => atan2(sin(a), cos(a));
type Rnd = () => number;
export interface Spot { x: number; z: number; y?: number }
export interface Moving extends Spot { dx: number; dz: number; speed: number }

const SKINS = [0xe6b999, 0xdba786, 0xe4bb9d, 0xcf9c77, 0xe6b999, 0xdcab88, 0xd39f7a, 0xe8c1a5, 0xc48f6a, 0xb57f58, 0x8a5a3c, 0x63402c, 0xdaa886], DARK = [0x8a5a3c, 0x63402c, 0xb57f58];
const HAIRS = [0x2a1d15, 0x4a3222, 0x6b4a2e, 0x14100e, 0x8a6239, 0xb48a55, 0x3a2719, 0x7c3f22], GREY = [0xb9b6b0, 0x8f8c88, 0xdedbd4];
const TOPS = [0x2b3544, 0x7a2f2a, 0xb09a72, 0x3d5a48, 0x26282c, 0xa8413a, 0xc79a34, 0x5a4a70, 0x5f7f90, 0xd8d2c2, 0x2f6470, 0x8a4a5a, 0x3a4a7a, 0xc06a3a, 0x7a8a5a], SPORT = [0xc8322e, 0x1f6fb0, 0xe0b020, 0x1c1e22, 0x2c8a6a, 0xe8e8e4, 0xd8602a];
const LEGS = [0x2c3a50, 0x3e4e66, 0x26282c, 0x5b5246, 0x8a7c66, 0x3a3c40, 0x55616b, 0x6a5a4a], SHOES = [0x1c1a19, 0x4a3323, 0xd9d6cf, 0x2d3440, 0x6b4a30, 0x8a8a88];
const HATS = [0xe9e6de, 0x202226, 0x35618a, 0xa8362e, 0x8a9a3a, 0x9a9da0, 0x2f5a4a], WARM = [0xa83c36, 0xd8a93c, 0x36506e, 0xe3ddcd, 0x5c7a5c, 0x7a4a66], BAGS = [0x3a2c22, 0x23262b, 0x7a5236, 0x37506a, 0x8c3a34, 0x5a6048, 0xc09a3a];
const FRAMES = [0x1f4f7a, 0x2c2e30, 0x7a1f24, 0x3f6a4a, 0xd8d4c8, 0x8fb0b4, 0xb8862c, 0x54606a, 0x5a2f4a, 0xc4561e], GAY = [0xe0402a, 0x2a90c8, 0xe8b820, 0x58a848, 0xd85a90], PANNIER = [0x23262b, 0xb8342c, 0x2f5f86, 0xd0a020, 0x5a6048], CRATE = [0xb98a55, 0x2f5a4a, 0xd8d2c2, 0x35618a];

const HELLO = ['Hoi!', 'Salü!', 'Grüezi!', 'Sali!', 'Schöni Fahrt!', 'Tschau zäme!', 'Adie!', 'Gäll, schön hüt!'], BACK = ['Dring, dring!', 'Ring, ring!', 'Hoi! Dring!', 'Chasch verbii!', 'Merci fürs Lüüte!', 'Ja, ja, i ghöre di!', 'Fahr nur!'], REST = ['Hoi zäme!', 'Schöns Velo!', 'Gueti Fahrt!', 'Sali!'], OUCH = ['Hee, pass uf!', 'Uiuiui!', 'Hoppla!'];

/** What someone looks like, as the shader wants it. */
interface Look { type: number; size: number; fat: number; shape: number; mask: number; code: number; ink: number[]; pace: number; child: boolean; sport: boolean }

function dress(r: Rnd, type: number, still = false): Look {
  const from = <T,>(a: T[]) => a[floor(r() * a.length)], has = (p: number) => r() < p, parts: number[] = [];
  const child = type === BIKE.child, sport = type === BIKE.racing, woman = has(0.5), old = !child && !sport && has(type === BIKE.electric ? 0.6 : 0.16), skin = from(SKINS), dark = DARK.includes(skin);
  const hair = old ? from(GREY) : dark ? from([0x14100e, 0x1d1613, 0x2a1d15]) : from(HAIRS);
  const helmet = sport || child || has(type === BIKE.electric ? 0.85 : type === BIKE.trekking ? 0.65 : 0.32), style = woman ? from(helmet ? [PART.long, PART.short, PART.tail, PART.long] : [PART.long, PART.short, PART.tail, PART.bun, PART.long]) : has(0.1) && !child ? 0 : PART.short;
  if (style === PART.tail || style === PART.bun) parts.push(PART.short); if (style) parts.push(style);
  if (helmet) parts.push(PART.helmet); else if (has(0.3) && style !== PART.bun) parts.push(has(0.6) ? PART.beanie : PART.cap);
  if (sport && has(0.75)) parts.push(PART.shades); else if (!child && has(old ? 0.5 : 0.2)) parts.push(PART.glasses);
  let code = (old ? CODE.old : 0) + (child ? CODE.child : 0) + floor(r() * 255) * CODE.seed + (!woman && !child && has(0.33) ? CODE.beard : 0);
  const summer = !still && !old && has(sport ? 0.5 : 0.2), shorts = sport ? has(0.55) : summer && has(0.6), vest = !sport && has(type === BIKE.electric ? 0.2 : 0.07);
  if (sport || (woman && has(0.3))) code += CODE.tight; if (summer) code += CODE.bare; if (shorts) code += CODE.shorts;
  code += (sport ? from([2, 2, 3]) : child ? from([1, 1, 3, 0]) : from([0, 0, 0, 1, 3, 0])) * CODE.pattern;
  if (vest) parts.push(PART.vest);
  // Luggage that goes with the bike.
  if (type === BIKE.city || (type === BIKE.electric && has(0.6))) { if (has(0.8)) parts.push(PART.basket); } else if (type === BIKE.trekking || type === BIKE.electric) { if (has(0.7)) parts.push(PART.panniers); }
  if (!sport && has(child ? 0.6 : parts.includes(PART.panniers) ? 0.12 : 0.36)) parts.push(PART.backpack); else if (!sport && !child && has(0.22)) parts.push(PART.satchel);
  const top = sport ? from(SPORT) : child ? from(GAY) : from(TOPS), legs = sport ? 0x17181b : woman && has(0.3) ? from([0x1d1d22, 0x3a2430, 0x2a3040]) : from(LEGS); let second = sport ? from(SPORT) : from([0xe4e0d6, 0x2f4a6b, 0x8c3b33, 0xc9b98a]); if (second === top) second = 0xf0eee6;
  const frame = child ? from(GAY) : from(FRAMES);
  return { type, child, sport, size: child ? 0.64 + r() * 0.08 : (woman ? 0.955 : 1.005) + (r() + r() - 1) * 0.05, fat: child || sport ? -0.004 : max(-0.007, r() ** 2 * 0.05 - 0.007 + (old ? 0.008 : 0)), shape: child ? 0 : woman ? -0.6 - r() * 0.4 : 0.4 + r() * 0.6,
    mask: parts.reduce((m, p) => m | 1 << (p - 1), 0), code, pace: child ? 0.7 : sport ? 1.28 : type === BIKE.electric ? 1.12 : type === BIKE.cargo ? 0.88 : old ? 0.82 : 0.88 + r() * 0.24,
    ink: [skin, hair, top, legs, sport ? from([0xe8e8e4, 0x1c1c1e]) : from(SHOES), parts.includes(PART.helmet) ? (child ? from(GAY) : from(HATS)) : from(WARM), from(BAGS), frame, second, type === BIKE.cargo ? from(CRATE) : from(PANNIER), shorts ? skin : legs, summer ? skin : top] };
}

/** What a cyclist puts on in winter: nothing bare, and a cap where no helmet is. */
function wearing(c: Look, winter: boolean): Pick<Look, 'mask' | 'code' | 'ink'> {
  const { mask, code, ink } = c, on = (p: number) => 1 << (p - 1); if (!winter) return { mask, code, ink };
  const free = !(mask & (on(PART.helmet) | on(PART.bun)));
  return { mask: free ? mask & ~on(PART.cap) | on(PART.beanie) : mask, code: code & ~(CODE.bare | CODE.shorts), ink: [...ink.slice(0, 10), ink[3], ink[2]] };
}

interface Rider extends Look {
  x: number; y: number; z: number; h: number; v: number;
  route: Mark[]; i: number; node: number; came: number; habit: number;
  /** Wish of the avoidance: how far beside the route, and how fast at most; `past`: seconds for which it looks past `whom`. */
  shift: number; aim: number; limit: number; wait: number; tick: number; free: number; past: number; whom?: Rider;
  crank: number; roll: number; steer: number; lean: number; pitch: number; ahead: number; foot: number; side: number; pedals: boolean;
  /** Turn and nod of the head, what the hands do and how far they have got. */
  gaze: number; nod: number; look: number; act: number; much: number; hold: number; greeted: number; mood: number; next: number;
  lead?: Rider; kid?: Rider; still?: { x: number; z: number; h: number; mate?: Rider; phone: boolean };
}

const NEAR = 10, MIDDLE = 45, STRIDE = INSTANCE.length * 4;
/** Metres from the rider: nobody appears or disappears nearer than HIDE, nor nearer than SIGHT in the picture; beyond AWAY they start again nearer. */
const HIDE = 258, SIGHT = 316, AWAY = 400, RING = 350;
/** People who stand at the edge of a street with their bike: how many to a metre. */
const resting = (r: Road, urban: number) => r.p.length > 9 && !r.o ? (/platz$/i.test(r.n ?? '') ? 0.02 : { pedestrian: 0.005, living_street: 0.0025, cycleway: 0.0008, residential: 0.0005 }[r.k] ?? 0) * urban : 0;
interface Stop { all: Rider[]; x: number; z: number; seg: number }

/** The other cyclists: where they ride, how they move and how they are drawn. */
export class Cyclists {
  readonly group = new THREE.Group();
  readonly all: Rider[] = [];
  onGreet: (text: string, at: THREE.Vector3) => void = () => {};
  /** Somebody rings back, so many metres away. */
  onBell: (distance: number) => void = () => {};
  /** Metres until somebody on foot crosses or waits at a zebra, see crossing.ts. */
  crossing: (x: number, y: number, z: number, dx: number, dz: number) => number = () => Infinity;
  /** Metres until a stop line at a red light, see signals.ts. */
  light: (x: number, y: number, z: number, dx: number, dz: number, v: number, route: readonly Mark[], i: number) => number = () => Infinity;
  /** How far to the right of its route somebody rides before a junction, for the lane of its turn, see signals.ts. */
  beside: (x: number, y: number, z: number, dx: number, dz: number, route: readonly Mark[], i: number) => number = () => 0;
  private rnd = random(2718); private ways: Ways; private clock = 0; private quiet = 0; private frame = 0;
  private riding: Rider[] = []; private stops: Stop[] = []; private stock: Stock; private places: Stock; private part = 1; private world: World;
  private levels: { data: Float32Array; buffer: THREE.InstancedInterleavedBuffer; shape: THREE.InstancedBufferGeometry; n: number }[] = [];
  private lamps: THREE.Mesh[] = [];
  private eye = new THREE.Vector3(1e9, 0, 0); private view = new THREE.Vector3(0, 0, 0);
  private me = { x: 0, y: 0, z: 0, dx: 0, dz: 0, speed: 0 };

  constructor(private streets: Streets) {
    const r = this.rnd; this.world = streets.world; this.ways = new Ways(streets, r); this.stock = new Stock(streets, riders, RING, CLOSED); this.places = new Stock(streets, resting, RING, CLOSED, 3);
    const { city, trekking, electric, racing, cargo, child } = BIKE;
    for (const type of [city, trekking, electric, racing, city, cargo, trekking, city, electric, trekking, city, racing, city, trekking, electric, city, cargo, city, trekking, racing, electric, city, trekking, city, electric, city, trekking, city, electric, city, racing, city]) this.all.push(this.rider(dress(r, type)));
    // Three of them have a child behind them.
    for (const i of [0, 9, 16]) { const lead = this.all[i], kid = this.rider(dress(r, child)); lead.kid = kid; kid.lead = lead; lead.pace = 0.72; this.all.push(kid); }
    this.riding = this.all.filter(c => !c.lead);
    // Some stand at the edge of a street: alone with a phone, or two who chat.
    const kinds = [BIKE.city, BIKE.trekking, BIKE.electric, BIKE.city, BIKE.racing, BIKE.city, BIKE.cargo, BIKE.trekking]; let count = 0;
    for (let i = 0; i < 6; i++) {
      const pair = i % 2 === 0, add = () => { const c = this.rider(dress(r, kinds[count++ % kinds.length], true)); c.still = { x: 1e4, z: 1e4, h: 0, phone: !pair }; c.foot = c.crank = 1; c.side = -1; this.all.push(c); return c; }, a = add(), all = [a];
      if (pair) { const b = add(); a.still!.mate = b; b.still!.mate = a; b.side = 1; b.crank = 1 - PI; all.push(b); }
      this.stops.push({ all, x: 1e4, z: 1e4, seg: -1 });
    }

    const own = this.all.map(c => wearing(c, false)), change = (s: Season) => this.all.forEach((c, i) => Object.assign(c, wearing({ ...c, ...own[i] }, s === 'winter'))); change(current().season); onSeason(change);
    const { show, depth } = materials(), n = this.all.length;
    const level = (g: THREE.InstancedBufferGeometry, material: THREE.Material, own = true) => {
      if (own) { const data = new Float32Array(n * STRIDE), buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE).setUsage(THREE.DynamicDrawUsage); this.levels.push({ data, buffer, shape: g, n: 0 }); }
      const l = this.levels[this.levels.length - 1]; INSTANCE.forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(l.buffer, 4, i * 4))); g.instanceCount = 0;
      const mesh = new THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>(g, material); mesh.frustumCulled = false; this.group.add(mesh); return mesh;
    };
    const shapes = ([0, 1, 2] as const).map(shape);
    for (const g of shapes) level(g, show).receiveShadow = true;
    // Simpler shapes throw the shadows; in the picture itself these lists draw nothing.
    [shapes[1], shapes[2]].forEach((g, i) => {
      const caster = level(g.clone(), show); caster.castShadow = true; caster.customDepthMaterial = depth;
      caster.onBeforeShadow = () => { caster.geometry.instanceCount = this.levels[3 + i].n; }; caster.onAfterShadow = () => { caster.geometry.instanceCount = 0; };
    });
    extras(light).forEach((e, i) => { const mesh = level(e.geometry, e.material, !i); mesh.renderOrder = e.order; if (e.lamps) this.lamps.push(mesh); this.flat.push(e.geometry); if (!i) mesh.onBeforeRender = (_r, _s, camera) => { this.eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(this.view); }; });
  }
  private flat: THREE.InstancedBufferGeometry[] = [];

  private rider(look: Look): Rider {
    const r = this.rnd;
    return { ...look, x: 1e4, y: 0, z: 1e4, h: r() * 6.28, v: 0, route: [], i: 0, node: 0, came: -1, habit: r() * 2 - 1, shift: 0, aim: 0, limit: 99, wait: 0, tick: floor(r() * 3), free: 0, past: 0, crank: r() * 6.28, roll: 0, steer: 0, lean: 0, pitch: 0, ahead: 0, foot: 0, side: r() < 0.5 ? 1 : -1, pedals: true, gaze: 0, nod: 0, look: 0, act: 0, much: 0, hold: 0, greeted: -99, mood: r() * 6.28, next: 0 };
  }

  /** Puts a resting group at one of the places for it; the same place always has the same corner of the street. */
  private rest(g: Stop, near: number, walkers: Spot[]) {
    const { world, me } = this, seg = this.places.pick(this.rnd); if (seg < 0 || this.stops.some(o => o.seg === seg)) return;
    const { r: road, i: n } = this.streets.at(seg), p = road.p, i = n * 3, k = hash(seg + 0.5e6), dx0 = p[i + 3] - p[i], dz0 = p[i + 5] - p[i + 2], l = hypot(dx0, dz0) || 1, flip = hash(seg + 1e6) < 0.5 ? 1 : -1, dx = dx0 / l * flip, dz = dz0 / l * flip;
    const off = road.wide[n] / 2 - (road.k === 'pedestrian' ? 0.75 : 0.45), x = p[i] + dx0 * k - dz * off, z = p[i + 2] + dz0 * k + dx * off, y = p[i + 1]; if (road.wide[n] < (g.all.length > 1 ? 6.6 : 4.8) || !this.far(x, z, near) || hypot(x - me.x, z - me.z) > RING) return;
    const free = [-1.6, -0.8, 0, 0.8, 1.6, 2.2].every(a => [-0.5, 0, 0.5].every(b => !world.blocked(x + dx * a - dz * b, z + dz * a + dx * b))), flatly = abs(world.surface(x + dx, z + dz, y + 0.5) - world.surface(x - dx, z - dz, y + 0.5)) < 0.12;
    if (!free || !flatly || this.stops.some(o => hypot(o.x - x, o.z - z) < 18) || walkers.some(s => hypot(s.x - x, s.z - z) < 3)) return;
    const h = atan2(dx, dz); g.x = x; g.z = z; g.seg = seg;
    g.all.forEach((c, j) => { const s = c.still!; s.x = x + (j ? dz + dx * 0.25 : 0); s.z = z + (j ? dz * 0.25 - dx : 0); s.h = h - j * 0.12; c.x = s.x; c.z = s.z; c.h = s.h; c.y = world.surface(s.x, s.z, y + 0.5); });
  }

  /** Whether a place is so far away that somebody may appear or disappear there: `near` metres, and further where one is looking. */
  private far(x: number, z: number, near: number) { const d = hypot(x - this.me.x, z - this.me.z); return d > near && (d > near + SIGHT - HIDE || !this.seen(x, z)); }
  /** Whether a place lies in the direction of the camera. */
  seen(x: number, z: number) { const dx = x - this.eye.x, dz = z - this.eye.z; return dx * this.view.x + dz * this.view.z > 0.5 * hypot(dx, dz) * hypot(this.view.x, this.view.z); }

  /** Takes someone away. */
  private leave(c: Rider) { for (const o of c.kid ? [c, c.kid] : [c]) { o.route = []; o.x = o.z = 1e4; o.v = 0; } }

  /** Puts someone onto the net, not nearer than `near` and not among others. */
  private enter(c: Rider, near: number, tries = 12) {
    const { ways, me } = this, room = near > 100 ? 22 : 12;
    for (; tries > 0; tries--) {
      const seg = this.stock.pick(this.rnd), at = seg < 0 ? -1 : ways.start(seg); if (at < 0) continue;
      const n = ways.node(at); if (!this.far(n.x, n.z, near) || this.all.some(o => o !== c && hypot(o.x - n.x, o.z - n.z) < room)) continue;
      const e = ways.pick(at, me.x - n.x, me.z - n.z, -1, me.x, me.z); if (!e) continue;
      c.route = []; c.i = 0; c.shift = c.aim = 0; c.wait = 0; ways.extend(c.route, at, e, c.habit, false); c.came = at; c.node = e.to; this.plan(c);
      if (c.route.length < 6) { this.leave(c); continue; }
      const p = c.route[0], q = c.route[1]; c.x = p.x; c.z = p.z; c.y = this.world.surface(p.x, p.z, p.y + 0.5); c.h = atan2(q.x - p.x, q.z - p.z); c.v = p.top * 0.8; c.foot = 0; c.steer = c.lean = 0; c.act = 0; c.much = 0;
      if (c.kid) { const k = c.kid; Object.assign(k, { route: c.route, i: 0, x: c.x, y: c.y, z: c.z, h: c.h, v: 0, foot: 0, shift: 0 }); c.i = min(3, c.route.length - 3); const s = c.route[c.i]; c.x = s.x; c.z = s.z; c.y = this.world.surface(s.x, s.z, s.y + 0.5); }
      return;
    }
  }

  /** Everybody around a place at once, for the start and after a jump. */
  fill(at: Spot, walkers: Spot[]) {
    const { me } = this; me.x = at.x; me.z = at.z; me.y = at.y ?? me.y; for (const c of this.riding) this.leave(c); for (const g of this.stops) this.lift(g);
    this.stock.look(at.x, at.z, 0, true); this.places.look(at.x, at.z, 0, true); const want = this.stock.room(this.riding.length, this.part);
    for (let i = 0; i < want; i++) this.enter(this.riding[i], 14, 80); for (let i = 0; i < 90 && !this.enough; i++) { const g = this.stops.find(g => g.seg < 0); if (g) this.rest(g, 14, walkers); }
  }
  private lift(g: Stop) { g.x = g.z = 1e4; g.seg = -1; for (const c of g.all) c.x = c.z = c.still!.x = c.still!.z = 1e4; }

  /** Whether as many groups rest as may, when there are fewer cyclists than usual. */
  private get enough() { const { part, stops } = this; return part < 1 && stops.filter(g => g.seg >= 0).length >= this.places.room(stops.length, part); }
  /** Fewer than usual, 0 to 1: who is too many goes at once, the furthest first. */
  share(part: number) {
    this.part = part; if (part >= 1) return;
    for (const c of surplus(this.riding.filter(c => c.route.length), this.stock.room(this.riding.length, part), this.me, c => c)) this.leave(c);
    for (const g of surplus(this.stops.filter(g => g.seg >= 0), this.places.room(this.stops.length, part), this.me, g => g)) this.lift(g);
    this.draw();
  }

  /** Who is too far away starts again nearer; as many as belong there. */
  private renew(walkers: Spot[], dt: number) {
    const { me } = this; this.stock.look(me.x, me.z, dt); this.places.look(me.x, me.z, dt); let on = 0, idle: Rider | undefined;
    for (const c of this.riding) { if (c.route.length && this.far(c.x, c.z, AWAY + HIDE - SIGHT)) this.leave(c); if (c.route.length) on++; else idle ??= c; }
    if (idle && on < this.stock.room(this.riding.length, this.part)) this.enter(idle, HIDE, 3);
    const g = this.stops[this.frame % this.stops.length]; if (g.seg >= 0) { if (this.far(g.x, g.z, AWAY)) this.lift(g); } else if (!this.enough) this.rest(g, HIDE, walkers);
  }

  /** Keeps at least 45 metres of route ahead. */
  private plan(c: Rider) {
    const { ways, me } = this, r = c.route; let from = r.length;
    for (let guard = 0; guard < 60 && r[r.length - 1].s - r[c.i].s < 60; guard++) {
      const last = r[r.length - 1], e = ways.pick(c.node, last.dx, last.dz, c.came, me.x, me.z) ?? ways.pick(c.node, -last.dx, -last.dz, -1, me.x, me.z); if (!e) break; // back where a street turned out to be closed
      ways.extend(r, c.node, e, c.habit, ways.exits(c.node) > 2); c.came = c.node; c.node = e.to;
    }
    if (from < r.length) ways.smooth(r, max(1, from - 2)); from = min(c.i, c.kid?.i ?? 1e9) - 6;
    if (from > 40) { r.splice(0, from); c.i -= from; if (c.kid) c.kid.i -= from; }
  }

  /** Someone rang: look round, make room, some ring back. */
  ring(at: THREE.Vector3) {
    let said = 0;
    for (const c of [...this.all].sort((a, b) => hypot(a.x - at.x, a.z - at.z) - hypot(b.x - at.x, b.z - at.z))) {
      const d = hypot(c.x - at.x, c.z - at.z); if (d > 18 || abs(c.y - at.y) > 4) break;
      c.look = 1.6 + this.rnd(); c.free = 2.5; // keeps to the right for a while
      if (said < 1 && this.clock - c.greeted > 5) { said++; const back = !c.still && this.rnd() < 0.6; this.say(c, c.still ? REST : back ? BACK : HELLO); if (back) this.onBell(d); else this.wave(c); }
    }
  }
  private say(c: Rider, words: string[]) { c.greeted = this.clock; this.quiet = this.clock + 9; this.onGreet(words[floor(this.rnd() * words.length)], new THREE.Vector3(c.x, c.y + 1.98 * c.size, c.z)); }
  private wave(c: Rider) { if (!c.child && c.act === 0) { c.act = HANDS.wave; c.hold = 1.5; } }

  /** How fast a car at (x, z), height y, may go behind the cyclists ahead of it. */
  behind(x: number, z: number, dx: number, dz: number, reach: number, y: number): number {
    let v = 99;
    for (const c of this.all) {
      if (c.still || abs(c.y - y) > 2.5) continue; const rx = c.x - x, rz = c.z - z; if (rx > reach || rx < -reach || rz > reach || rz < -reach) continue;
      const f = rx * dx + rz * dz; if (f <= 0 || f > reach || abs(rx * dz - rz * dx) > 1.5 || sin(c.h) * dx + cos(c.h) * dz < 0.25) continue;
      v = min(v, f < 5.5 ? c.v * 0.7 : c.v + (f - 5.5) * 0.5);
    }
    return v;
  }

  /** Moves everybody; tells whether the rider touches someone. */
  update(dt: number, rider: THREE.Vector3, cars: Moving[], walkers: Spot[]): boolean {
    beat.value = this.clock += dt; this.frame++;
    const { me } = this, step = hypot(rider.x - me.x, rider.z - me.z);
    if (dt > 0 && step < 3) { const k = min(1, dt * 8); me.dx += ((rider.x - me.x) / dt - me.dx) * k; me.dz += ((rider.z - me.z) / dt - me.dz) * k; me.speed = hypot(me.dx, me.dz); } else me.dx = me.dz = me.speed = 0;
    me.x = rider.x; me.y = rider.y; me.z = rider.z;
    this.renew(walkers, dt); let hit = false;
    for (const c of this.all) {
      if (c.x > 5e3) continue;
      if (c.still) this.stand(c, dt); else if (c.route.length > 3) this.ride(c, dt, cars, walkers);
      this.gesture(c, dt);
      if (this.touches(c, c.x, c.z)) { hit = true; if (this.clock > this.quiet - 6) { this.say(c, OUCH); c.look = 2.5; c.free = 0; } c.v = min(c.v, 0.3); }
    }
    this.draw();
    return hit;
  }

  /** Two bikes overlap: 0.45 m sideways, 0.9 m lengthwise, more in front of a cargo bike. */
  private touches(c: Rider, x: number, z: number): boolean {
    const rx = this.me.x - x, rz = this.me.z - z; if (abs(rx) > 3 || abs(rz) > 3 || abs(this.me.y - c.y) > 1.4) return false;
    const s = sin(c.h), k = cos(c.h), f = rx * s + rz * k; return f > -0.9 * c.size && f < (c.type === BIKE.cargo ? 1.9 : 0.9) * c.size && abs(rx * k - rz * s) < 0.45;
  }

  private stand(c: Rider, dt: number) { const s = c.still!; c.v = 0; c.pedals = false; c.foot = 1; c.lean += (-0.075 * c.side - c.lean) * min(1, dt * 4); c.steer += ((0.22 * c.side) - c.steer) * min(1, dt * 2); c.x = s.x; c.z = s.z; c.h = s.h; }

  /** What is in the way within the next metres, and on which side to pass it. */
  private scan(c: Rider, cars: Moving[], walkers: Spot[]) {
    const dx = sin(c.h), dz = cos(c.h), reach = 2.6 + c.v * 1.9, long = c.type === BIKE.cargo ? 1.1 : 0, here = c.route[c.i], walk = here.kind === PEDESTRIAN; let limit = 99;
    // Each obstacle as [ahead, right of me, room it needs, its speed in my direction, speed across].
    const way: number[][] = [];
    const see = (x: number, z: number, y: number | undefined, room: number, vx: number, vz: number, body: number) => {
      const rx = x - c.x, rz = z - c.z; if (rx > 16 || rx < -16 || rz > 16 || rz < -16 || (y !== undefined && abs(y - c.y) > 2)) return;
      const f = rx * dx + rz * dz - long, along = vx * dx + vz * dz, s = rz * dx - rx * dz, close = c.v - along;
      if (f < -0.9 || f > reach + max(0, -along) * 1.6 || abs(s) > 4.5 || (along > 0 && close < 0.15 && f > 2.4)) return;
      way.push([f, s, room, along, vz * dx - vx * dz]);
      if (f > 0.1 && abs(s) < body) limit = min(limit, max(along, 0) + sqrt(max(0, 2 * 1.9 * (f - body - 0.75))));
    };
    see(this.me.x, this.me.z, this.me.y, 1.1, this.me.dx, this.me.dz, 0.68);
    // Two who have come to stand nose to nose: one of them stops minding the other, until it is well past.
    for (const o of this.all) {
      if (o === c || o === c.kid || o === c.lead || (c.past > 0 && c.whom === o)) continue;
      if (c.wait > 2 && o.wait > 1.5 && !o.still && c.habit < o.habit) { const x = o.x - c.x, z = o.z - c.z; if (hypot(x, z) < 2 && x * dx + z * dz > 0 && x * sin(o.h) + z * cos(o.h) < 0) { c.past = 3; c.whom = o; } continue; } // each before the other, not one behind the other
      see(o.x, o.z, o.y, 1, sin(o.h) * o.v, cos(o.h) * o.v, 0.62);
    }
    if (hypot(c.x - this.me.x, c.z - this.me.z) < 130) for (const w of walkers) { const x = w.x - c.x, z = w.z - c.z; if (x < 14 && x > -14 && z < 14 && z > -14) see(w.x, w.z, w.y, 0.95, 0, 0, 0.58); }
    for (const o of cars) {
      const rx = o.x - c.x, rz = o.z - c.z; if (rx > 20 || rx < -20 || rz > 20 || rz < -20) continue;
      const f = rx * dx + rz * dz - long, s = rz * dx - rx * dz, same = o.dx * dx + o.dz * dz;
      if (abs(same) > 0.75) { if (f > 0 && f < reach + 5 && abs(s) < 1.45 && same > 0) limit = min(limit, sqrt(max(0, 2 * 1.9 * (f - 3.9))) + max(0, o.speed * same)); else if (f > 0 && f < 9 && abs(s) < 1.1 && same < 0) way.push([f, s, 1.6, -o.speed, 0]); continue; }
      // A car that crosses goes first: brake if both would be at the same place within two seconds.
      const vx = o.dx * o.speed - dx * c.v, vz = o.dz * o.speed - dz * c.v, v2 = vx * vx + vz * vz, t = v2 > 0.1 ? -(rx * vx + rz * vz) / v2 : -1;
      if ((t > 0 && t < 2.4 && hypot(rx + vx * t, rz + vz * t) < 2.1 && f > 1.2) || (f > 0.6 && f < 4.6 && abs(s) < 2.2)) limit = min(limit, sqrt(max(0, 2 * 2 * (f - 3.2))));
    }
    const red = sqrt(2 * 1.9 * max(0, this.light(c.x, c.y, c.z, dx, dz, c.v, c.route, c.i) - long - 1.3)); if (red < 1 && c.v < 0.3) c.wait = min(c.wait, 7);
    if (c.wait < 8) limit = min(limit, sqrt(2 * 1.9 * max(0, this.crossing(c.x, c.y, c.z, dx, dz) - long - 1.7)));
    // Try some lines beside the route and take the one with the fewest obstacles.
    let best = Infinity, aim = 0; const room = here.room, polite = c.free > 0 ? 0.35 : 0, lane = this.beside(c.x, c.y, c.z, dx, dz, c.route, c.i);
    for (const o of [0, 0.35, -0.5, 0.75, -1, -1.5, -2.1, -2.7]) {
      if (!walk && (o > 0.4 || o < -room - 0.7)) continue; const k = o + lane; let cost = abs(o - polite) * 0.35 + abs(k - c.shift) * 0.3 + (o < -room ? 0.7 : 0);
      for (const [f, s, need, along, across] of way) {
        const time = clamp(f / max(0.6, c.v - along), 0, 2.5), gap = abs(s + across * time * 0.7 - (k - c.shift)); if (gap < need) cost += (3.2 - min(2.4, f / reach * 2.4)) * (1.15 - gap / need * 0.6) * (along < -1.5 && k < 0 ? 1.4 : 1);
      }
      if (cost > best) continue;
      const m = c.route[min(c.route.length - 1, c.i + 2)], n = c.route[min(c.route.length - 1, c.i + 1)], sx = -n.dz * k, sz = n.dx * k;
      if (k && [m, n].some(p => this.world.blocked(p.x + sx * 1.15, p.z + sz * 1.15) || this.world.blocked(p.x + sx, p.z + sz) || abs(this.world.surface(p.x + sx, p.z + sz, p.y + 0.5) - this.world.surface(p.x, p.z, p.y + 0.5)) > 0.3)) continue; // nor over the edge of a bridge
      best = cost; aim = k;
    }
    // Whoever stands in front of somebody goes round them at walking pace, if there is a way beside the route.
    if (limit < 0.8 && !cars.some(o => abs(o.x - c.x) < 9 && abs(o.z - c.z) < 9 && abs((o.y ?? c.y) - c.y) < 2.5) && abs(aim - c.shift) < 0.6 && !way.some(([f, s, , along]) => f < 0.45 && f > -0.3 && abs(s) < 0.5 && along < 0.5) && way.every(([f, s, , along]) => along > 0.5 || f < 0.2 || f > 3 || abs(s - (aim - c.shift)) > 0.62)) limit = 0.8;
    c.aim = aim; c.limit = min(limit, red);
  }

  private ride(c: Rider, dt: number, cars: Moving[], walkers: Spot[]) {
    const { route } = c; if (!c.lead) this.plan(c);
    // Progress along the route.
    let a = route[c.i], b = route[c.i + 1]; if (!b) return;
    let len = max(0.01, hypot(b.x - a.x, b.z - a.z)), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, t = (c.x - a.x) * ux + (c.z - a.z) * uz;
    // At the tip of a hairpin the piece before is done as soon as one is near: past its end one never gets, but would ride round and round it.
    const tip = () => hypot(b.x - c.x, b.z - c.z) < 1.4 && [route[c.i + 2], route[c.i + 3]].some(n => n && (n.x - b.x) * ux + (n.z - b.z) * uz < 0.3 * hypot(n.x - b.x, n.z - b.z));
    while ((t > len || tip()) && c.i < route.length - 3) { c.i++; a = route[c.i]; b = route[c.i + 1]; len = max(0.01, hypot(b.x - a.x, b.z - a.z)); ux = (b.x - a.x) / len; uz = (b.z - a.z) / len; t = (c.x - a.x) * ux + (c.z - a.z) * uz; }
    if (c.i >= route.length - 3 && !c.lead && this.far(c.x, c.z, HIDE)) { this.leave(c); return; } // no way on
    const s0 = a.s + clamp(t, 0, len);
    c.free = max(0, c.free - dt); c.past = max(0, c.past - dt); if ((this.frame + c.tick) % 3 === 0) this.scan(c, cars, walkers);
    c.shift += clamp(c.aim - c.shift, -dt * (0.35 + c.v * 0.32), dt * (0.35 + c.v * 0.32));

    // How fast: the street, the corners ahead, whoever is in the way, the child behind.
    let want = min(a.top * c.pace, a.kind === PEDESTRIAN ? (c.sport ? 3.7 : 3.3) : 6.3), signal = 0;
    for (let i = c.i; i < min(route.length, c.i + 9); i++) { const m = route[i], d = max(0, m.s - s0); want = min(want, sqrt(m.max * m.max + 2 * 1.5 * d)); if (m.turn && d > 1.5 && d < 13) signal = m.turn; }
    if (c.lead) { const l = c.lead, ls = route[l.i], gap = ls.s + (l.x - ls.x) * ls.dx + (l.z - ls.z) * ls.dz - s0; want = min(want + 1.5, max(0, l.v + (gap - 2.7) * 0.9)); if (gap < 1.9) want = 0; }
    if (c.kid) { const k = c.kid, ks = route[max(0, k.i)]; if (s0 - ks.s > 8) want *= 0.35; }
    want = min(want, c.limit);
    const slope = -Math.tan(c.pitch); c.pedals = want > c.v + 0.08 || (want > c.v - 0.25 && slope > -0.025 && want > 1);
    if (slope < -0.045 && c.v > 3) c.pedals = false;
    c.v = clamp(c.v + clamp(want - c.v, -3.4 * dt, (c.sport ? 1.5 : 1.05) * dt), 0, 7);

    // Steer towards a point on the route ahead, as a rider does; the direction is an angle, so it can never shrink away.
    let reach = 1.5 + c.v * 0.55, i = c.i; const line = s0 + reach;
    while (i < route.length - 2 && route[i + 1].s < line) i++;
    const p = route[i], q = route[i + 1], k = clamp((line - p.s) / max(0.01, q.s - p.s), 0, 1), gx = p.x + (q.x - p.x) * k - p.dz * c.shift, gz = p.z + (q.z - p.z) * k + p.dx * c.shift;
    reach = max(0.8, hypot(gx - c.x, gz - c.z)); const off = wrap(atan2(gx - c.x, gz - c.z) - c.h), rate = clamp(2 * c.v * sin(clamp(off, -PI / 2, PI / 2)) / reach, -1.9, 1.9);
    // Too fast for a hairpin one would ride in circles round the point one wants to get to.
    const most = max(0.7, 0.75 * 1.9 * reach / 2 / max(0.05, sin(min(abs(off), PI / 2)))); if (c.v > most) c.v = max(most, c.v - 5 * dt);
    let h = c.h + rate * dt, go = c.v * dt, nx = c.x + sin(h) * go, nz = c.z + cos(h) * go;
    // Never into the bike of the player, whatever happened before.
    const old = c.h; c.h = h; if (this.touches(c, nx, nz)) { h = old; go = 0; nx = c.x; nz = c.z; c.v = 0; } c.h = h;
    if (go && this.world.blocked(nx, nz, this.world.depth(nx, nz, c.y))) { const m = route[min(route.length - 1, c.i + 1)], e = hypot(m.x - c.x, m.z - c.z) || 1; nx = c.x + (m.x - c.x) / e * go; nz = c.z + (m.z - c.z) / e * go; } // back to the route, which is free
    c.x = nx; c.z = nz;

    // Waiting: a foot goes down; after a long time without way they turn round, out of sight they start elsewhere.
    c.wait = c.v < 0.15 ? c.wait + dt : 0; const down = c.wait > 0.45 ? 1 : 0; c.foot += clamp(down - c.foot, -dt * 3.2, dt * 2.6);
    // A child that was cut off by a car would wait for it forever, and the car for the child: it goes on beside its parent, or tries again in sight.
    if (c.wait > 9 && c.lead) { const l = c.lead, m = route[l.i]; c.wait = 0; c.limit = 99; c.v = 0.5; if (m && this.far(c.x, c.z, HIDE) && this.far(l.x, l.z, HIDE)) { c.i = l.i; c.x = l.x - sin(l.h) * 2.2; c.z = l.z - cos(l.h) * 2.2; c.h = l.h; c.shift = l.shift; } }
    if (c.wait > 9 && !c.lead) { if (this.far(c.x, c.z, HIDE)) { this.leave(c); return; } c.limit = 99; c.wait = 0; c.v = 0.5; }

    const w = this.world, s = sin(c.h), n = cos(c.h), [zr, zf] = WHEELS[c.type].map(v => v * c.size), hint = a.y + (b.y - a.y) * clamp(t / len, 0, 1) + 0.5;
    const back = w.surface(c.x + s * zr, c.z + n * zr, hint), front = w.surface(c.x + s * zf, c.z + n * zf, hint), y = back + (front - back) * -zr / (zf - zr), rise = clamp((front - back) / (zf - zr), -0.35, 0.35);
    c.y = abs(y - c.y) > 1 ? y : c.y + (y - c.y) * min(1, dt * 16); c.pitch += (-Math.atan(rise) - c.pitch) * min(1, dt * 8);
    // Balance: lean into the curve, wobble when slow.
    const slow = max(0, 1 - c.v / 2.6) * (1 - c.foot), sway = slow * sin(this.clock * 3.1 + c.mood) * 0.5 + slow * sin(this.clock * 5.3 + c.mood * 3) * 0.3;
    c.lean += (clamp(-Math.atan(rate * c.v / 9.8), -0.45, 0.45) + sway * 0.045 - 0.075 * c.side * c.foot + (c.pedals ? sin(c.crank) * 0.008 : 0) - c.lean) * min(1, dt * 7);
    c.steer += (clamp(Math.atan(1.06 * rate / max(0.8, c.v)), -0.6, 0.6) + sway * 0.14 + 0.2 * c.side * c.foot - c.steer) * min(1, dt * 7);
    c.roll = (c.roll + c.v * dt / 0.34 / c.size) % (PI * 2 * 100);
    if (signal && c.v > 2 && !c.child && !c.much && c.act === 0 && a.kind !== PEDESTRIAN) { c.act = signal > 0 ? HANDS.right : HANDS.left; c.hold = 1.3; }
  }

  /** Legs, head and hands. */
  private gesture(c: Rider, dt: number) {
    const ease = (r: number) => 1 - Math.exp(-dt * r), { me } = this, near = hypot(me.x - c.x, me.z - c.z);
    if (c.foot > 0.02) { const to = c.side > 0 ? 1 - PI : 1; c.crank += wrap(to - c.crank) * ease(6); } // the other pedal stands ready
    else if (c.pedals) c.crank += clamp(c.v * (c.child ? 2 : c.sport ? 1.75 : 1.4), 2.6, c.sport ? 9 : 7.6) * dt;
    else { const d = ((c.crank - PI / 2) % PI + PI) % PI; if (d > 0.1) c.crank += min(PI - d, dt * 2.5); } // coasting with level pedals
    c.crank %= PI * 200;
    if (this.clock > c.next) { c.next = this.clock + 2 + this.rnd() * 4; c.mood = this.rnd() * 6.28; }
    c.look = max(0, c.look - dt); let gaze = clamp(c.steer * 1.1, -0.5, 0.5) + 0.16 * sin(c.mood), nod = 0; const T = this.clock + c.habit * 9, to = wrap(atan2(me.x - c.x, me.z - c.z) - c.h);
    if (c.still?.mate) { const o = c.still.mate, talk = sin(this.clock * 0.42 + min(c.x, o.x)) * (c.x < o.x ? 1 : -1) > 0; gaze = clamp(wrap(atan2(o.x + sin(o.h) * 0.1 - c.x, o.z + cos(o.h) * 0.1 - c.z) - c.h), -1.15, 1.15); nod = talk ? 0.05 * sin(T * 5) : 0.06 * sin(T * 6) * max(0, sin(T * 0.9)); if (talk && c.act === 0) { c.act = HANDS.talk; c.hold = 1.6; } }
    else if (c.still?.phone) { if (!c.look && c.act === 0) { c.act = HANDS.phone; c.hold = 6 + this.rnd() * 6; } if (c.act === HANDS.phone && c.much > 0.4) { nod = 0.42; gaze = -0.12; } }
    if (c.act === HANDS.left || c.act === HANDS.right) gaze = c.act === HANDS.left ? 0.75 : -0.6;
    if (c.look > 0 || c.act === HANDS.wave) { gaze = clamp(to, -1.25, 1.25); nod = 0; if (c.act === HANDS.phone) c.hold = 0; }
    else if (near < 9 && abs(to) < 1.2 && cos(c.mood) > 0.1 && !c.still?.mate) { gaze = clamp(to, -1, 1); nod = 0; }
    // A greeting now and then for someone who comes along.
    if (near < 9 && near > 2.5 && abs(to) < 0.9 && this.clock > this.quiet && this.clock - c.greeted > 40 && me.speed > 0.5 && !c.child) { c.greeted = this.clock; if (this.rnd() < 0.45) { this.say(c, c.still ? REST : HELLO); c.look = 1.4; if (this.rnd() < 0.6) this.wave(c); } }
    c.gaze += (gaze - c.gaze) * ease(5); c.nod += (nod - c.nod) * ease(5);
    c.hold = max(0, c.hold - dt); if (c.act) { c.much = clamp(c.much + (c.hold > 0 ? dt : -dt) * 2.6, 0, 1); if (!c.much && !c.hold) c.act = 0; }
    c.ahead += ((c.sport && c.v < 2 ? -0.14 : 0) + (c.pedals && c.pitch < -0.04 ? 0.12 : 0) - c.ahead) * ease(2);
  }

  private draw() {
    const { eye, view, me } = this; lit.value = THREE.MathUtils.smoothstep(light.night.value, 0.15, 0.45);
    for (const l of this.levels) l.n = 0;
    for (const c of this.all) {
      const x = c.x - eye.x, y = c.y + 1 - eye.y, z = c.z - eye.z, away = hypot(x, y, z), before = x * view.x + y * view.y + z * view.z, far = hypot(c.x - me.x, c.z - me.z);
      if (far > 900 || away > 900) continue;
      if (before > -4) { this.put(c, away < NEAR ? 0 : away < MIDDLE ? 1 : 2); this.put(c, 5); }
      if (away < 140) this.put(c, away < 25 ? 3 : 4);
    }
    this.levels.forEach((l, i) => { if (i < 3) l.shape.instanceCount = l.n; l.buffer.clearUpdateRanges(); if (l.n) { l.buffer.addUpdateRange(0, l.n * STRIDE); l.buffer.needsUpdate = true; } });
    for (const g of this.flat) g.instanceCount = this.levels[5].n;
    for (const m of this.lamps) m.visible = lit.value > 0.01;
  }

  private put(c: Rider, level: number) {
    const l = this.levels[level], o = l.data, i = l.n++ * STRIDE, foot = c.foot * c.foot * (3 - 2 * c.foot);
    o[i] = c.x; o[i + 1] = c.y; o[i + 2] = c.z; o[i + 3] = c.h; o[i + 4] = c.pitch; o[i + 5] = c.lean; o[i + 6] = c.crank; o[i + 7] = c.roll;
    o[i + 8] = c.steer; o[i + 9] = c.ahead; o[i + 10] = c.gaze; o[i + 11] = c.nod; o[i + 12] = c.size; o[i + 13] = c.fat; o[i + 14] = foot * c.side; o[i + 15] = c.act + c.much * 0.98;
    o[i + 16] = c.type; o[i + 17] = c.mask; o[i + 18] = c.code; o[i + 19] = c.shape; for (let k = 0; k < 12; k++) o[i + 20 + k] = c.ink[k];
  }
}
