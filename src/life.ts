import * as THREE from 'three';
import { device } from './device';
import { Traffic } from './cars';
import { Crossing, Plan, type Walker } from './crossing';
import { Cyclists } from './cyclists';
import { GiveWay } from './giveway';
import { model, piece, random, tube } from './kit';
import { Asphalt, Lane, footing } from './lane';
import { bath } from './badi-plan';
import { bays } from './bays';
import { Follower, Net, Stock, WALL, WATER, hash, kept, surplus, type Scout, type Streets } from './net';
import { People, SEEN } from './people';
import { Signals } from './signals';
import { atOnce } from './slices';
import type { Layer, Tile } from './tile';
import { Trains } from './trains';
import type { Ways } from './ways';
import type { Road, World } from './world';

const v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
const front = { x: 0, y: 0, z: 0 }, rear = { x: 0, y: 0, z: 0 };

class Fleet {
  readonly mesh: THREE.InstancedMesh;
  constructor(g: THREE.BufferGeometry, n: number, colors: number[] | null, material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 })) {
    this.mesh = new THREE.InstancedMesh(g, material, n);
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    if (colors) for (let i = 0; i < n; i++) this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  }
  set(i: number, x: number, y: number, z: number, heading: number, pitch = 0) {
    q.setFromEuler(new THREE.Euler(pitch, heading, 0, 'YXZ'));
    this.mesh.setMatrixAt(i, m.compose(v.set(x, y, z), q, one));
  }
  done() { this.mesh.instanceMatrix.needsUpdate = true; }
}

/** `held`: 1 for a car that waits for a bike or somebody on foot, 0 for the others; `calm`: seconds it has waited for walkers, below 0 it goes on; `stuck`: seconds behind a bike that stands, after five it goes round it. */
interface Car { on: boolean; f: Scout; lane: Lane; level: [front: number, rear: number]; held: number; calm: number; stuck: number; speed: number; x: number; y: number; z: number; dx: number; dz: number }

const CARS = Math.round(70 * device.crowd), BUSES = 4, WALKERS = Math.round(260 * device.crowd), SWANS = 26;
/** Metres from the rider: nobody appears or disappears nearer than HIDE, nor nearer than SIGHT where one is looking; how far cars, walkers and swans are kept, and where new ones begin. */
const HIDE = 256, SIGHT = 380, CAR = { away: 560, ring: 500 }, WALK = { away: 340, ring: 312 }, SWIM = { away: 420, ring: 390 };
/** Cars to a metre of street in the town, outside it less than half. At crossings they choose in the same proportion, so that it stays like this. */
const CARS_ON: Record<string, number> = { primary: 0.018, secondary: 0.015, tertiary: 0.01, unclassified: 0.004, residential: 0.0018 };
const drive = (r: Road) => CARS_ON[r.k] ?? 0, line = (r: Road) => ['primary', 'secondary', 'tertiary'].includes(r.k) ? 0.0016 : 0;
/** People on foot to a metre; beside the streets for cars they keep to the edge. */
const FEET: Record<string, number> = { pedestrian: 0.024, living_street: 0.014, footway: 0.0115, path: 0.003, cycleway: 0.002, primary: 0.006, secondary: 0.006, tertiary: 0.005, unclassified: 0.002, residential: 0.0026, track: 0.0006 };
const foot = (r: Road) => square(r) ? FEET.pedestrian : FEET[r.k] ?? 0, walk = (r: Road, urban: number) => foot(r) * Math.max(0.1, urban), LANES = new Set(Object.keys(CARS_ON));
/** Squares where people meet although cars may cross them, like the Klosterplatz. */
const square = (r: Road) => r.k === 'living_street' && /platz$/i.test(r.n ?? '');
/** Streets where cars drive among the people; the squares are left to those. */
const rolls = (r: Road) => (r.k === 'living_street' || r.k === 'service') && !square(r);
/** Groups that stand and talk. */
const talk = (r: Road, urban: number) => (square(r) ? 0.07 : r.w > 4 || LANES.has(r.k) ? { pedestrian: 0.045, living_street: 0.007, residential: 0.0007 }[r.k] ?? 0 : 0) * urban;

const GREETINGS = ['Grüezi!', 'Hoi!', 'Schöns Velo!', 'Uff d Siite!', 'Salü!', 'Gueti Fahrt!', 'Achtung, Velo!', 'Hesch Liecht?', 'Sali zäme!'];

export class Life {
  readonly group = new THREE.Group();
  onGreet: (text: string, at: THREE.Vector3) => void = () => {};
  /** Distance from the listener to the nearest moving train. */
  get trainDistance() { return this.trains.distance; }
  private cars: Car[] = []; private giveway: GiveWay; private crossing: Crossing; private walkers: Walker[] = [];
  private traffic: Traffic; private people: People; private swans: Fleet; readonly cyclists: Cyclists; private trains: Trains;
  readonly signals: Signals; private asphalt: Asphalt; private nets: { drive: Net; line: Net; foot: Net }; private stock: { drive: Stock; line: Stock; foot: Stock; talk: Stock };
  private was = { x: 1e9, z: 0 }; private turn = 0;
  /** Everybody has just been put in their places, and `update` leaves out `renew` once: that throws dice, too. */
  private filled = false;
  /** How much of the usual traffic there is, and how many of the usual people, 0 to 1. */
  private part = { cars: 1, people: 1 };
  private swim: { x: number; z: number; a: number }[] = [];
  /** Looks at the streets of every square that is loaded. */
  readonly layer: Layer = { attach: (t: Tile) => { this.signals.look(); return this.streets.check(t); }, detach: () => {} };
  private rnd = random(42); private clock = 0;
  readonly beams = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
  get folk(): readonly { x: number; z: number }[] { return this.people.all; }
  get trainWindows() { return this.trains.windows; }

  /** `streets` and `ways` take their time and are made before, each in a part of the start of its own, like the shapes of cars and cyclists. */
  constructor(private world: World, private streets: Streets, ways: Ways) {
    const rnd = this.rnd, dice = random(7);
    this.nets = { drive: new Net(streets, drive, rnd, true), line: new Net(streets, line, dice, true), foot: new Net(streets, foot, rnd) };
    this.stock = { drive: new Stock(streets, (r, urban) => drive(r) * (0.45 + 0.55 * urban), CAR.ring, WATER), line: new Stock(streets, line, CAR.ring, WATER), foot: new Stock(streets, walk, WALK.ring, WATER | WALL), talk: new Stock(streets, talk, WALK.ring, WATER | WALL, 1) };
    for (const k of ['drive', 'line', 'foot'] as const) this.nets[k].onClosed = seg => this.stock[k].close(seg);
    this.nets.drive.full = p => { let n = 0; for (const c of this.cars) if (c.on && c.lane && Math.hypot(c.x - p.x, c.z - p.z) < p.r + 90 && c.lane.visits(p.points)) n++; return n >= p.room; };
    this.traffic = new Traffic(CARS, BUSES, (x, z) => world.blocked(x, z)); this.group.add(this.traffic.group); this.traffic.cave = (x, y, z) => world.bores.cave(x, z, y);
    this.asphalt = new Asphalt(world);
    for (let i = 0; i < CARS; i++) this.cars.push({ on: false, f: null!, lane: null!, level: [NaN, NaN], held: 0, calm: 0, stuck: 0, speed: 6, x: 1e4, y: 0, z: 1e4, dx: 0, dz: 1 });
    this.giveway = new GiveWay(this.cars, this.cars.map((_, n) => this.traffic.size(n)));
    for (let i = 0; i < WALKERS; i++) this.walkers.push({ on: false, f: null!, pace: 0.9 + rnd() * 0.7, side: rnd() - 0.5, plan: new Plan(this.nets.foot) }); // `side` is a share of the width of the way
    this.people = new People(world, this.walkers.map(w => w.pace)); this.group.add(this.people.group); for (const w of this.people.all) w.x = w.z = 1e4;
    this.crossing = new Crossing(world, streets, this.people, this.cars, this.giveway, r => LANES.has(r.k), rnd);
    this.signals = new Signals(world, this.cars, this.giveway, this.cars.map((_, n) => this.traffic.size(n).L / 2), k => LANES.has(k)); this.signals.lane = (x, y, z) => this.crossing.lane(x, y, z); this.crossing.signals = this.signals; this.group.add(this.signals.group);
    this.cyclists = new Cyclists(streets, ways); this.cyclists.light = this.signals.ahead; this.cyclists.beside = this.signals.beside; this.cyclists.crossing = this.crossing.ahead; this.people.lane = (x, y, z) => this.crossing.lane(x, y, z); this.group.add(this.cyclists.group); this.cyclists.onGreet = (text, at) => this.onGreet(text, at);
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    this.swans = new Fleet(model(piece(new THREE.SphereGeometry(0.3, 12, 8).scale(0.75, 0.6, 1.35), 0xf6f5ef, 0, 0.12), piece(tube(0.045, 0.06, 0.55), 0xf6f5ef, 0, 0.45, 0.36, 0.2),
      piece(new THREE.SphereGeometry(0.08, 8, 6), 0xf6f5ef, 0, 0.74, 0.45), piece(new THREE.ConeGeometry(0.03, 0.13, 6), 0xe07a1f, 0, 0.72, 0.56, Math.PI / 2)), SWANS, null, cloth);
    for (let i = 0; i < SWANS; i++) this.swim.push({ x: 1e4, z: 1e4, a: rnd() * 6 });
    this.group.add(this.swans.mesh);
    this.trains = new Trains(world); this.group.add(this.trains.group);
  }

  /** Whether somebody may appear or disappear at a place unseen: `near` metres away, and further in the direction of the camera. */
  private far(x: number, z: number, near: number, sight = SIGHT) { const d = Math.hypot(x - this.was.x, z - this.was.z); return d > near && (d > Math.max(near, sight) || near < HIDE || !this.cyclists.seen(x, z)); }

  /**
   * Everybody around a place, for the start and after a jump, with a break after every few of them. What is further away than HIDE comes in the next frames.
   * The `update` after it takes them as they stand, as it does after a `fill` of its own.
   */
  *filling(x: number, z: number, y = this.world.terrain(x, z)): Generator<void> {
    this.was = { x, z }; const { stock, part } = this; for (const k of Object.values(stock)) { k.look(x, z, 0, true); yield; }
    this.cars.forEach((_, i) => this.park(i)); const cars = stock.drive.room(CARS - BUSES, part.cars), buses = stock.line.room(BUSES, part.cars);
    for (let i = 0; i < CARS; i++) { if (i < BUSES ? i < buses : i - BUSES < cars) this.enter(i, 18, 30, HIDE + 20); if (i % 10 === 9) yield; }
    this.walkers.forEach((_, i) => this.leave(i)); for (const g of this.people.groups) this.people.regroup(g, -1); yield;
    const feet = stock.foot.room(WALKERS, part.people); for (let i = 0; i < feet; i++) { this.stroll(i, 6, 20); if (i % 20 === 19) yield; }
    for (let i = 0; i < 200; i++) { const g = this.people.groups.find(g => g.seg < 0); if (!g) break; this.meet(g, 8); if (i % 10 === 9) yield; }
    yield* this.cyclists.filling({ x, y, z }, this.people.all); yield;
    this.swim.forEach((s, i) => { s.x = 1e4; for (let n = 0; n < 40 && s.x > 5e3; n++) this.float(i, 6); });
    this.filled = true;
  }
  private fill(x: number, z: number, y: number) { atOnce(this.filling(x, z, y)); }

  /** Less traffic (cars, buses, cyclists) and fewer people than usual, 0 to 1. Who is too many goes at once, near by as well as far away, also out of a picture that stands still; new ones come from afar as always. */
  share(cars: number, people: number) {
    this.part = { cars, people }; const { stock, was, people: { all, groups } } = this;
    if (cars < 1) {
      const on = this.cars.flatMap((c, i) => c.on ? [i] : []), at = (i: number) => this.cars[i];
      for (const i of [...surplus(on.filter(i => i < BUSES), stock.line.room(BUSES, cars), was, at), ...surplus(on.filter(i => i >= BUSES), stock.drive.room(CARS - BUSES, cars), was, at)]) this.park(i);
      this.traffic.done();
    }
    this.cyclists.share(cars);
    if (people < 1) {
      for (const i of surplus(this.walkers.flatMap((w, i) => w.on ? [i] : []), stock.foot.room(WALKERS, people), was, i => all[i])) this.leave(i);
      for (const g of groups) if (g.seg >= 0 && !kept(g.seg, people)) this.people.regroup(g, -1);
      this.people.update(0, v.set(was.x, 0, was.z));
    }
  }

  /** As many of everybody as belong around the rider; who has got too far away begins again nearer. A few in every frame. */
  private renew(dt: number) {
    const { stock, was, part } = this, turn = this.turn++; for (const s of Object.values(stock)) s.look(was.x, was.z, dt);
    let cars = 0, buses = 0, idle = -1, bus = -1, feet = 0, still = -1;
    this.cars.forEach((c, i) => {
      if (c.on && (this.far(c.x, c.z, CAR.away, 0) || (this.far(c.x, c.z, HIDE) && !this.ready(c)))) this.park(i);
      if (i < BUSES) { if (c.on) buses++; else bus = i; } else if (c.on) cars++; else if (idle < 0 || (i * 29 + turn) % 7 === 0) idle = i;
    });
    if (bus >= 0 && buses < stock.line.room(BUSES, part.cars) && turn % 7 === 0) this.enter(bus, HIDE, 4); else if (idle >= 0 && cars < stock.drive.room(CARS - BUSES, part.cars)) this.enter(idle, HIDE, 4);
    this.walkers.forEach((w, i) => { if (!w.on) { still = i; return; } const p = this.people.all[i]; if (this.far(p.x, p.z, WALK.away, 0) || (this.far(p.x, p.z, SEEN, 0) && !this.world.ready(p.x, p.z))) this.leave(i); else feet++; });
    if (still >= 0 && feet < stock.foot.room(WALKERS, part.people)) for (let n = 0; n < 2 && !this.walkers[still].on; n++) this.stroll(still, HIDE, 3);
    const g = this.people.groups[turn % this.people.groups.length]; if (g.seg < 0) this.meet(g, SEEN); else if (this.far(g.x, g.z, WALK.away, 0)) this.people.regroup(g, -1);
    const i = turn % SWANS, s = this.swim[i]; if (this.far(s.x, s.z, SWIM.away, 0)) this.float(i, HIDE);
  }

  /** Whether the ground is there as far as a car has planned its way. */
  private ready(c: Car) { c.lane.point(Math.min(60, c.lane.end - c.lane.s), front); return this.world.ready(front.x, front.z) && this.world.ready(c.x, c.z); }

  private park(i: number) { const c = this.cars[i]; c.on = false; c.x = c.z = 1e4; c.speed = 0; this.giveway.reset(i); this.signals.reset(i); this.traffic.set(i, 1e4, 0, 1e4, 0, 0, 0, 0); }

  /** Puts a car or bus on a street, where there are the fewest of some places by chance. */
  private enter(i: number, near: number, tries: number, most = 1e9) {
    const c = this.cars[i], net = i < BUSES ? this.nets.line : this.nets.drive, stock = i < BUSES ? this.stock.line : this.stock.drive; let best = Infinity, f: Scout | null = null;
    for (let good = 0; tries > 0 && good < 3; tries--) {
      const seg = stock.pick(this.rnd); if (seg < 0) return; const { r, i: k } = this.streets.at(seg), x = r.p[k * 3], z = r.p[k * 3 + 2]; if (!this.far(x, z, near) || (i >= BUSES && net.blind(r, k))) continue;
      let crowd = 0, next = 1e9; for (const o of this.cars) if (o.on) { const d = Math.hypot(o.x - x, o.z - z); if (d < next) next = d; if (d < 120) crowd++; }
      if (next < 26) continue; good++; if (crowd < best) { best = crowd; const back = !r.o && this.rnd() < 0.5; f = { road: r, i: back ? k + 1 : k, dir: back ? -1 : 1 }; }
    }
    if (!f || Math.hypot(f.road.p[f.i * 3] - this.was.x, f.road.p[f.i * 3 + 2] - this.was.z) > most) return; const { W, axles } = this.traffic.size(i), s = f; this.giveway.reset(i);
    c.f = s; c.lane = new Lane(this.asphalt, s, net, W, -axles[1]); c.level = [NaN, NaN]; c.held = c.calm = c.stuck = 0; c.on = true; c.speed = Math.min(7, c.lane.limit()); c.lane.point(0, front); c.x = front.x; c.y = front.y; c.z = front.z;
  }

  private leave(i: number) { const w = this.people.all[i]; this.walkers[i].on = false; this.walkers[i].plan.reset(); w.seek = 0; w.x = w.z = 1e4; w.fresh = true; if (w.mate) w.mate.x = w.mate.z = 1e4; }

  private stroll(i: number, near: number, tries: number) {
    const walker = this.walkers[i], w = this.people.all[i];
    for (; tries > 0; tries--) {
      const seg = this.stock.foot.pick(this.rnd); if (seg < 0) return; const { r, i: k } = this.streets.at(seg); if (!this.far(r.p[k * 3], r.p[k * 3 + 2], near < 100 ? near : SEEN, SEEN)) continue;
      const f = walker.f = new Follower(r, walker.plan as unknown as Net), back = this.rnd() < 0.5; f.i = back ? k + 1 : k; f.dir = back ? -1 : 1; f.step(this.rnd() * 3);
      const p = f.step(0), e = LANES.has(f.road.k) ? this.crossing.beside(p, walker.side < 0 ? -1 : 1, Math.abs(walker.side)) : null; if (e ? e.mouth : this.crossing.lane(p.x, p.y, p.z)) { walker.plan.reset(); continue; } // nobody begins on a carriageway
      const off = e ? (walker.side < 0 ? -e.off : e.off) : 0; w.x = p.x - p.dz * off; w.y = p.y; w.z = p.z + p.dx * off; w.level = NaN; w.off = off; walker.plan.pace = walker.pace; w.check = 0; w.fresh = true; walker.on = true; return;
    }
  }

  /** Whether wheels may come to a place: carriageways, also where one drives at walking pace, cycle tracks, zebras and parking bays. Nobody stands there and talks. */
  private wheels(x: number, y: number, z: number) {
    const { world } = this; if (this.crossing.lane(x, y, z) || this.streets.within(x, z, y, r => r.k === 'cycleway', 0.3)) return true;
    if (world.asphalt(x, z) && !world.cobbled(x, z) && this.streets.within(x, z, y, r => rolls(r), 2.6)) return true;
    for (const t of new Set([world.tile(x, z), world.tile(x - 8, z - 8), world.tile(x + 8, z + 8)])) if (t) {
      if (bays(t).some(b => { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.heading), c = Math.cos(b.heading); return Math.abs(dx * s + dz * c) < (b.along ? 2.9 : 2.5) && Math.abs(dx * c - dz * s) < (b.along ? 1.05 : 1.25); })) return true;
      if (t.objects.zebra?.some(([a, , b, turn, w]) => { const dx = x - a, dz = z - b, c = Math.cos(turn), s = Math.sin(turn); return Math.abs(dx * c + dz * s) < w / 2 && Math.abs(dz * c - dx * s) < 2; })) return true;
    }
    return false;
  }

  /** Puts a group beside a street, in a pedestrian zone or on a square, at one of the places where people meet. */
  private meet(g: People['groups'][number], near: number) {
    const seg = this.stock.talk.pick(this.rnd); if (seg < 0 || !kept(seg, this.part.people) || this.people.groups.some(o => o.seg === seg)) return;
    const { r, i: n } = this.streets.at(seg), { p } = r, i = n * 3, dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], l = Math.hypot(dx, dz) || 1, w = r.wide[n], cars = LANES.has(r.k) || rolls(r), hand = hash(seg + 3e6) < 0.5 ? -1 : 1;
    // At the edge, on the pavement where there are cars; where that is taken on the other side, or further in where there is room to pass, else a little further along.
    for (const at of [0, 0.4, 0.7]) for (const [side, part] of [[hand, 1], [-hand, 1], [hand, 0.7], [-hand, 0.7]]) for (const out of cars ? [1.2, 1.8, 2.6] : [0]) {
      const k = (hash(seg + 2e6) + at) % 1, y = p[i + 1] + (p[i + 4] - p[i + 1]) * k, off = side * (cars ? w / 2 + out : Math.max(0.8, w / 2 - 1.1) * part), x = p[i] + dx * k - dz / l * off, z = p[i + 2] + dz * k + dx / l * off; if (part < 1 && (cars || w < 9)) break;
      // Not in the middle of a lane or at its mouth, where everybody has to pass.
      if (!cars) { const e = p.length - 3, end = Math.min(Math.hypot(p[0] - x, p[2] - z), Math.hypot(p[e] - x, p[e + 2] - z)); if (w < (end < 7 ? 9 : 5.4)) break; }
      if (this.far(x, z, near, 0) && this.people.vacant(x, z, y) && this.streets.clear(x, z, y, 2.8, r) && ![-1.1, 0, 1.1].some(a => [-1.1, 0, 1.1].some(b => this.wheels(x + a, y, z + b)))) { this.people.regroup(g, seg, x, z, y); return; }
    }
  }

  private float(i: number, near: number) {
    const s = this.swim[i], a = this.rnd() * 6.283, d = Math.sqrt(this.rnd()) * SWIM.ring, x = this.was.x + Math.sin(a) * d, z = this.was.z + Math.cos(a) * d; s.x = s.z = 1e4;
    if (this.far(x, z, near) && !bath(x, z) && [-7, 0, 7].every(a => [-7, 0, 7].every(b => this.world.inWater(x + a, z + b))) && !this.swim.some(o => Math.hypot(o.x - x, o.z - z) < 18)) { s.x = x; s.z = z; }
  }

  ring(at: THREE.Vector3) {
    this.cyclists.ring(at);
    let greeted = 0;
    for (const w of this.people.all) if (Math.hypot(w.x - at.x, w.z - at.z) < 16) {
      w.jump = 0.5; this.people.hear(w, at);
      if (greeted < 2 && this.clock - w.greeted > 6) { greeted++; w.greeted = this.clock; this.people.greet(w); this.onGreet(GREETINGS[Math.floor(this.rnd() * GREETINGS.length)], new THREE.Vector3(w.x, w.y + w.tall + 0.32, w.z)); }
    }
  }

  /** Returns the car the rider runs into, if any. */
  update(dt: number, rider: THREE.Vector3): boolean {
    this.clock += dt;
    if (Math.hypot(rider.x - this.was.x, rider.z - this.was.z) > 150) this.fill(rider.x, rider.z, rider.y); else if (!this.filled) { this.was.x = rider.x; this.was.z = rider.z; this.renew(dt); }
    this.filled = false;
    let hit = false; this.signals.update(dt, rider); this.giveway.update(dt); this.crossing.begins(dt, rider, this.cyclists.all);
    this.cars.forEach((c, i) => {
      if (!c.on) return;
      const long = this.traffic.extra(i); // buses and vans reach further than a car
      const { k } = c.lane.road, [fore, aft] = this.traffic.size(i).axles;
      let target = Math.min(c.lane.limit(), k === 'primary' ? 11.5 : k === 'residential' ? 7 : 9.5, this.giveway.cap[i]);
      const ahead = (x: number, z: number, reach: number) => { const rx = x - c.x, rz = z - c.z, f = rx * c.dx + rz * c.dz; return f > 0 && f < reach && Math.abs(rx * c.dz - rz * c.dx) < 1.7; };
      const near = (y: number) => !(Math.abs(y - c.y) > 2.5); // not what is on or below a bridge
      let held = 0; if (near(rider.y) && (ahead(rider.x, rider.z, 11 + long) || this.giveway.meets(i, rider.x, rider.z, 9.5 + long))) { target = 0; held = 1; }
      const slow = this.cyclists.behind(c.x, c.z, c.dx, c.dz, 10 + long, c.y); if (slow < target && c.stuck <= 5) { target = slow; held = 1; }
      c.stuck = c.stuck > 5 ? (c.stuck > 11 ? 0 : c.stuck + dt) : Math.max(0, c.stuck + (slow < 0.6 && c.speed < 0.6 && !this.signals.waits(i) ? dt : -dt));
      const red = this.signals.brake(i); if (red < target) { target = red; held = 1; }
      const foot = this.crossing.brake(i); if (foot < target) { target = foot; held = 1; }
      // Whoever crosses on foot is let through, but not for ever.
      if (foot < 1.5) { c.calm = Math.max(0, c.calm) + dt; if (c.calm > 12) c.calm = -8; } else if (!held && c.calm >= 0 && Math.hypot(c.x - rider.x, c.z - rider.z) < SEEN && this.walkers.some((o, n) => { const w = this.people.all[n]; return o.on && !o.plan.act && Math.abs(w.x - c.x) < 14 && Math.abs(w.z - c.z) < 14 && near(w.y) && this.giveway.meets(i, w.x, w.z, 6 + long + c.speed * 0.8); })) { target = 0; held = 1; c.calm += dt; if (c.calm > 3.5) c.calm = -8; } else c.calm = c.calm < 0 ? Math.min(0, c.calm + dt) : Math.max(0, c.calm - dt);
      c.held = held;
      c.speed += THREE.MathUtils.clamp(target - c.speed, -12 * dt, 3 * dt);
      // Both axles stand on the planned way, so a long bus keeps off the islands with all its wheels.
      c.lane.move(c.speed * dt); c.lane.point(fore, front); c.lane.point(aft, rear);
      // Only a clear direction counts: the tests below measure along it, and would hit riders anywhere in town if it shrank to nothing.
      const gap = Math.hypot(front.x - rear.x, front.z - rear.z); if (gap > 0.5) { c.dx = (front.x - rear.x) / gap; c.dz = (front.z - rear.z) / gap; }
      const share = -aft / (fore - aft); c.x = rear.x + (front.x - rear.x) * share; c.z = rear.z + (front.z - rear.z) * share;
      const [a, b] = c.level = [footing(this.world, front.x, front.z, c.level[0], front.y), footing(this.world, rear.x, rear.z, c.level[1], rear.y)], y = c.y = b + (a - b) * share;
      this.traffic.set(i, c.x, y + 0.02, c.z, Math.atan2(c.dx, c.dz), -Math.atan((a - b) / (fore - aft)), c.speed, dt);
      const rx = rider.x - c.x, rz = rider.z - c.z;
      if (Math.abs(rx * c.dx + rz * c.dz) < 2.6 + long && Math.abs(rx * c.dz - rz * c.dx) < 1.15 + long * 0.13 && Math.abs(rider.y - y) < 1.4) hit = true;
    });
    this.traffic.done();

    this.crossing.gather();
    this.walkers.forEach((walker, i) => {
      if (!walker.on) return; const w = this.people.all[i], near = Math.hypot(w.x - rider.x, w.z - rider.z), { plan } = walker; plan.rest -= dt; plan.failed -= dt;
      if (!plan.act && (plan.left -= walker.pace * dt) <= 0 && w.level === w.level) this.crossing.look(w, walker);
      if (plan.act) { this.crossing.go(w, walker, dt); return; } w.seek = 0; if (plan.turning && plan.pace < 0.1) { this.crossing.back(walker); w.check = 0; }
      const { f } = walker, { road, dir } = f, go = plan.speed(plan.turning ? 0 : walker.pace * (w.behind > 0.3 ? 0.5 : 1), dt) * dt; let p = f.step(go); // whoever is behind is waited for
      if (f.road !== road) { // over to the next line, or back where a wall is in between
        const e = dir > 0 ? road.p.length - 3 : 0;
        if (!this.people.passage(road.p[e], road.p[e + 1], road.p[e + 2], p.x, p.y, p.z)) { f.road = road; f.i = e / 3; f.dir = -dir; f.t = 0; p = f.step(go); plan.turns.length = 0; }
        else { const s = plan.passed(f.road, f.dir); if (s) walker.side = s; }
        w.check = 0;
      }
      if (f.road === road && f.dir !== dir) walker.side = -walker.side; // turned round, but not over to the other side of the street
      const car = LANES.has(f.road.k), own = walker.side * Math.max(0.6, p.w - 2), rx = w.x - p.x, rz = w.z - p.z, lost = rx * rx + rz * rz > 225; if (lost) w.check = 0;
      if (near < 3.2 || (w.check -= go) <= 0) {
        // The place a little further on counts as well, so that they turn aside before a wall begins.
        const q = f.road.p, a = { ...p }; let left = 1.2; for (let j = f.i + f.dir; left > 0 && q[j * 3] !== undefined; j += f.dir) {
          const x = q[j * 3] - a.x, y = q[j * 3 + 1] - a.y, z = q[j * 3 + 2] - a.z, l = Math.hypot(x, z); if (l < 1e-3) continue;
          const r = Math.min(1, left / l); a.x += x * r; a.y += y * r; a.z += z * r; a.dx = x / l; a.dz = z / l; left -= l;
        }
        const h = this.people.ground(p); let k = this.people.ground(a);
        if (Math.abs(k - h) > 0.9 && near > 4) { // some lines run straight up a wall: turn round there, and get away from it first
          f.i += f.dir; f.dir = -f.dir; f.t = Math.hypot(q[f.i * 3] - p.x, q[f.i * 3 + 2] - p.z); w.off = 0; w.check = 3; walker.side = -walker.side; plan.turns.length = 0; plan.left = 0;
        } else {
          if (left > 0) { a.x += a.dx * left; a.z += a.dz * left; k = this.people.ground(a); } // beyond the end of a wide bridge the next path may be narrow
          // Out of the way of the bike, but not into a wall or up a bank.
          if (car) { // on the pavement, else at the edge; never further in, also not for the bike
            const s = walker.side < 0 ? -1 : 1, e = this.crossing.beside(p, s, Math.abs(walker.side)), { mouth, off, kerb } = e; this.crossing.beside(a, s, Math.abs(walker.side)); let out = mouth ? Math.abs(w.off) : e.mouth ? off : Math.min(off, e.off);
            if (near < 3.2) { const push = Math.sign((w.x - rider.x) * -p.dz + (w.z - rider.z) * p.dx || 1) * s * (3.2 - near) * 0.9; for (let k = 1; k > 0; k -= 0.25) { const o = Math.max(kerb - 0.35, out + push * k), x = p.x - p.dz * o * s, z = p.z + p.dx * o * s; if (!this.world.blocked(x, z) && this.people.level(x, z, w.level)) { out = o; break; } } }
            w.off = out * s;
          } else w.off = (near < 3.2 && this.people.room(p, a, h, k, own + Math.sign((w.x - rider.x) * -p.dz + (w.z - rider.z) * p.dx || 1) * (3.2 - near) * 0.9)) || this.people.room(p, a, h, k, own); w.check = 0.6;
        }
      }
      // Along the line they keep up with it, across it nobody moves faster than people walk (back to it in good time before a wall), unless a bike comes.
      let along = rx * p.dx + rz * p.dz, side = rz * p.dx - rx * p.dz;
      if (lost) { along = 0; side = w.off; w.fresh = true; w.level = NaN; }
      else {
        const miss = w.off - side, walk = miss * side < 0 ? 1.8 : 0.9;
        if (near < 4) { const pace = Math.max(walk, 6 * Math.abs(miss)) * dt; side += plan.across = Math.max(-pace, Math.min(pace, miss)); plan.across = Math.max(-1, Math.min(1, plan.across / dt)); }
        else { plan.across = plan.ease(plan.across, Math.max(-walk, Math.min(walk, 1.4 * miss)), dt); side += plan.across * dt; }
        // Catching up or waiting, by and by; on the inside of a corner they are ahead and slow down.
        const lag = along + go; plan.along = plan.ease(plan.along, Math.max(-0.6 * plan.pace, Math.min(0.7, -1.2 * lag)), dt); along = lag + plan.along * dt;
      }
      if (this.world.blocked(p.x + p.dx * along - p.dz * side, p.z + p.dz * along + p.dx * side)) { const k = Math.max(0, 1 - dt * 6); along *= k; side *= k; }
      w.behind = -along; w.x = p.x + p.dx * along - p.dz * side; w.z = p.z + p.dz * along + p.dx * side;
      w.face = Math.atan2(p.dx, p.dz); w.jump = Math.max(0, w.jump - dt); this.people.settle(w, dt, p.y);
    });
    this.people.update(dt, rider);
    if (this.cyclists.update(dt, rider, this.cars, this.people.all)) hit = true;

    this.swim.forEach((s, i) => {
      if (s.x > 5e3) { this.swans.set(i, s.x, 0, s.z, 0); return; }
      s.a += Math.sin(this.clock * 0.2 + i) * 0.3 * dt;
      const nx = s.x + Math.sin(s.a) * 0.35 * dt, nz = s.z + Math.cos(s.a) * 0.35 * dt;
      if (this.world.inWater(nx + Math.sin(s.a) * 3, nz + Math.cos(s.a) * 3)) { s.x = nx; s.z = nz; } else s.a += 1.2 * dt;
      this.swans.set(i, s.x, this.world.terrain(s.x, s.z) + Math.sin(this.clock * 1.3 + i) * 0.03, s.z, s.a);
    });
    this.swans.done();

    return this.trains.update(dt, rider) || hit;
  }
}
