import * as THREE from 'three';
import { Traffic } from './cars';
import { Cyclists } from './cyclists';
import { GiveWay } from './giveway';
import { box, model, piece, random, tube } from './kit';
import { Asphalt, Lane, cut, footing } from './lane';
import { People } from './people';
import type { Road, World } from './world';

const v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
const front = { x: 0, y: 0, z: 0 }, rear = { x: 0, y: 0, z: 0 };

/** Lets something follow road polylines and pick a new road at every end. */
class Follower {
  i = 0; dir = 1; t = 0;
  constructor(public road: Road, private net: Net) {}
  /** Advance and return position and direction. */
  step(d: number): { x: number; y: number; z: number; dx: number; dz: number; w: number } {
    for (let guard = 0; guard < 20; guard++) {
      const p = this.road.p, a = this.i * 3, b = (this.i + this.dir) * 3;
      if (b < 0 || b >= p.length) { this.net.next(this); continue; }
      const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], len = Math.hypot(dx, dz) || 1e-3;
      if (this.t + d < len) {
        this.t += d;
        const k = this.t / len;
        return { x: p[a] + dx * k, y: p[a + 1] + (p[b + 1] - p[a + 1]) * k, z: p[a + 2] + dz * k, dx: dx / len, dz: dz / len, w: this.road.wide[a / 3] * (1 - k) + this.road.wide[b / 3] * k };
      }
      d -= len - this.t; this.t = 0; this.i += this.dir;
    }
    const p = this.road.p, a = Math.min(Math.max(0, this.i * 3), p.length - 3);
    return { x: p[a], y: p[a + 1], z: p[a + 2], dx: 0, dz: 1, w: this.road.w };
  }
}

class Net {
  private bins = new Map<string, [Road, number][]>();
  /** `wheels`: for cars, which do not take sharp corners if there is another way. */
  constructor(readonly roads: Road[], private rnd: () => number, private wheels = false) {
    for (const r of roads) for (let i = 0; i < r.p.length / 3; i++) {
      const key = this.key(r.p[i * 3], r.p[i * 3 + 2]);
      (this.bins.get(key) ?? this.bins.set(key, []).get(key)!).push([r, i]);
    }
  }
  private key(x: number, z: number) { return Math.floor(x / 5) + ',' + Math.floor(z / 5); }
  /** Direction of a road at a point, over a few metres. */
  private toward(p: number[], i: number, dir: number) { let j = i; do j += dir; while (p[(j + dir) * 3] !== undefined && Math.hypot(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]) < 4); return Math.atan2(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]); }
  next(f: { road: Road; i: number; dir: number }) {
    const old = f.road, i = Math.min(old.p.length / 3 - 1, Math.max(0, f.i)), x = old.p[i * 3], y = old.p[i * 3 + 1], z = old.p[i * 3 + 2];
    let options: [Road, number, number][] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [r, j] of this.bins.get(this.key(x + a * 5, z + b * 5)) ?? []) {
      if (r === old || Math.hypot(r.p[j * 3] - x, r.p[j * 3 + 2] - z) > 3 || Math.abs(r.p[j * 3 + 1] - y) > 1.5) continue;
      if (j < r.p.length / 3 - 1) options.push([r, j, 1]);
      if (j > 0 && !r.o) options.push([r, j, -1]);
    }
    if (this.wheels) {
      options = options.filter(([r, j, d]) => !cut(r.p, j, j + d));
      const back = this.toward(old.p, i, -f.dir), easy = options.filter(([r, j, d]) => Math.cos(this.toward(r.p, j, d) - back) < 0.4);
      if (easy.length) options = easy;
    }
    const pick = options[Math.floor(this.rnd() * options.length)];
    if (pick) [f.road, f.i, f.dir] = pick; else { f.i = i; f.dir = -f.dir; }
    if (f instanceof Follower) f.t = 0;
  }
}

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

/** `held`: 1 for a car that waits for a bike, 0 for the others. */
interface Car { f: { road: Road; i: number; dir: number }; lane: Lane; level: [front: number, rear: number]; held: number; speed: number; x: number; y: number; z: number; dx: number; dz: number }
/** `side` is a share of the width of the way, -0.5 to 0.5. */
interface Walker { f: Follower; pace: number; side: number }

const GREETINGS = ['Grüezi!', 'Hoi!', 'Schöns Velo!', 'Uff d Siite!', 'Salü!', 'Gueti Fahrt!', 'Achtung, Velo!', 'Hesch Liecht?', 'Sali zäme!'];

export class Life {
  readonly group = new THREE.Group();
  onGreet: (text: string, at: THREE.Vector3) => void = () => {};
  /** Distance from the listener to the nearest moving train. */
  trainDistance = Infinity;
  private cars: Car[] = []; private giveway: GiveWay; private walkers: Walker[] = [];
  private traffic: Traffic; private people: People; private swans: Fleet; readonly cyclists: Cyclists;
  private trains: { path: Float32Array; length: number; s: number; speed: number; wait: number; dir: number; cars: THREE.Mesh[] }[] = [];
  private swim: { x: number; z: number; a: number }[] = [];
  private rnd = random(42); private clock = 0;
  readonly beams = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
  readonly trainWindows = new THREE.MeshStandardMaterial({ color: 0x15191d, roughness: 0.15, emissive: 0xffd9a0, emissiveIntensity: 0 });

  constructor(private world: World) {
    const rnd = this.rnd, roads = world.near;
    const drive = new Net(roads.filter(r => ['primary', 'secondary', 'tertiary', 'unclassified', 'residential'].includes(r.k)), rnd, true);
    const main = drive.roads.filter(r => r.p.length > 18);
    const starts: [Road, number, Net][] = [];
    for (let i = 0; i < 70; i++) { const road = main[Math.floor(rnd() * main.length)]; starts.push([road, Math.floor(rnd() * (road.p.length / 3 - 1)), drive]); }
    // Buses keep to the through roads; they have their own dice, so that everybody else stays where they were.
    const dice = random(7), through = new Net(roads.filter(r => ['primary', 'secondary', 'tertiary'].includes(r.k)), dice, true), long = through.roads.filter(r => r.p.length > 12);
    for (let i = 0; i < 4 && long.length; i++) { const road = long[Math.floor(dice() * long.length)]; starts[i] = [road, Math.floor(dice() * (road.p.length / 3 - 1)), through]; }
    this.traffic = new Traffic(starts.length, 4, (x, z) => world.blocked(x, z)); this.group.add(this.traffic.group); this.traffic.cave = (x, y, z) => world.bores.cave(x, z, y);
    const asphalt = new Asphalt(world);
    starts.forEach(([road, i, net], n) => {
      const f = { road, i, dir: 1 }, { W, axles } = this.traffic.size(n);
      this.cars.push({ f, lane: new Lane(asphalt, f, s => net.next(s), W, -axles[1]), level: [NaN, NaN], held: 0, speed: 6, x: 1e4, y: NaN, z: 1e4, dx: 0, dz: 1 });
    });
    this.giveway = new GiveWay(this.cars, starts.map((_, n) => this.traffic.size(n)));

    const foot = new Net(roads.filter(r => ['pedestrian', 'footway', 'living_street'].includes(r.k)), rnd);
    const lively = foot.roads.filter(r => r.k === 'pedestrian' || (r.k === 'living_street' && r.p.length > 12) || (r.k === 'footway' && r.p.length > 30));
    for (let i = 0; i < 260; i++) {
      const road = lively[Math.floor(rnd() * lively.length)], f = new Follower(road, foot);
      f.i = Math.floor(rnd() * (road.p.length / 3 - 1)); f.dir = rnd() < 0.5 ? 1 : -1;
      this.walkers.push({ f, pace: 0.9 + rnd() * 0.7, side: rnd() - 0.5 }); rnd();
    }
    this.people = new People(world, this.walkers.map(w => w.pace), lively.filter(r => r.k !== 'footway' && r.w > 4)); this.group.add(this.people.group);
    this.cyclists = new Cyclists(world, this.people.all); this.group.add(this.cyclists.group); this.cyclists.onGreet = (text, at) => this.onGreet(text, at);
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    this.swans = new Fleet(model(piece(new THREE.SphereGeometry(0.3, 12, 8).scale(0.75, 0.6, 1.35), 0xf6f5ef, 0, 0.12), piece(tube(0.045, 0.06, 0.55), 0xf6f5ef, 0, 0.45, 0.36, 0.2),
      piece(new THREE.SphereGeometry(0.08, 8, 6), 0xf6f5ef, 0, 0.74, 0.45), piece(new THREE.ConeGeometry(0.03, 0.13, 6), 0xe07a1f, 0, 0.72, 0.56, Math.PI / 2)), 26, null, cloth);
    const [minX, minZ, maxX, maxZ] = world.data.core;
    for (let tries = 0; this.swim.length < 26 && tries < 60000; tries++) {
      const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
      if ([-7, 0, 7].every(a => [-7, 0, 7].every(b => world.inWater(x + a, z + b)))) this.swim.push({ x, z, a: rnd() * 6 });
    }
    this.group.add(this.swans.mesh);
    this.makeTrains();
  }

  /** Join rail pieces into long smooth paths and put a train on the longest ones. */
  private makeTrains() {
    const lines = this.world.data.rails.filter(r => r.m).map(r => r.p), used = new Set<number>();
    const at = (p: number[], end: boolean) => { const i = end ? p.length - 3 : 0, j = end ? p.length - 6 : 3; return { x: p[i], z: p[i + 2], dx: p[i] - p[j], dz: p[i + 2] - p[j + 2] }; };
    const flip = (p: number[]) => { const o: number[] = []; for (let i = p.length - 3; i >= 0; i -= 3) o.push(p[i], p[i + 1], p[i + 2]); return o; };
    const grow = (path: number[]): number[] => {
      for (;;) {
        const e = at(path, true); let best = 0.94, pick = -1, rev = false;
        lines.forEach((p, i) => {
          if (used.has(i)) return;
          for (const r of [false, true]) {
            const s = at(p, r); if (Math.hypot(s.x - e.x, s.z - e.z) > 1.5) continue;
            const cos = -(s.dx * e.dx + s.dz * e.dz) / (Math.hypot(s.dx, s.dz) * Math.hypot(e.dx, e.dz) || 1);
            if (cos > best) { best = cos; pick = i; rev = r; }
          }
        });
        if (pick < 0) return path;
        used.add(pick); path = path.concat((rev ? flip(lines[pick]) : lines[pick]).slice(3));
      }
    };
    const paths: number[][] = [];
    for (const i of lines.map((_, i) => i).sort((a, b) => lines[b].length - lines[a].length)) {
      if (used.has(i)) continue;
      used.add(i); paths.push(flip(grow(flip(grow(lines[i])))));
    }
    const length = (p: number[]) => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); return l; };
    const red = 0xc31d24, body = 0xe9e9e6, dark = 0x2d3033;
    const wagon = (head: boolean) => model(piece(box(2.8, 2.5, 23.6), body, 0, 2.45), piece(box(2.84, 0.5, 23.62), red, 0, 1.35), piece(box(2.4, 0.4, 23), dark, 0, 3.85), piece(box(2.3, 0.7, 20), dark, 0, 0.8),
      ...[-7.5, 0, 7.5].map(z => piece(box(2.86, 2, 1.3), red, 0, 2.2, z)), ...(head ? [piece(box(2.7, 2.6, 1.6), red, 0, 2.3, 12.3), piece(box(2.72, 0.9, 1.2), 0x111418, 0, 3, 12.6)] : []));
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 });
    paths.map(p => ({ p, l: length(p) })).sort((a, b) => b.l - a.l).slice(0, 4).filter(x => x.l > 350).forEach(({ p, l }, k) => {
      const cars: THREE.Mesh[] = [], n = Math.min(6, Math.floor(l / 90));
      for (let i = 0; i < n; i++) {
        const car = new THREE.Mesh(wagon(i === 0 || i === n - 1), paint); car.castShadow = car.receiveShadow = true;
        car.add(new THREE.Mesh(new THREE.BoxGeometry(2.87, 0.85, 22), this.trainWindows)); car.children[0].position.y = 2.85;
        cars.push(car); this.group.add(car);
      }
      this.trains.push({ path: new Float32Array(p), length: l, s: n * 25 + (l - n * 25) * ((k * 0.37 + 0.2) % 1), speed: 13 + k * 2, wait: 0, dir: 1, cars });
    });
  }

  private onPath(path: Float32Array, s: number, out: THREE.Vector3): THREE.Vector3 {
    for (let i = 0; i + 5 < path.length; i += 3) {
      const l = Math.hypot(path[i + 3] - path[i], path[i + 5] - path[i + 2]);
      if (s <= l || i + 8 >= path.length) { const k = s / l; return out.set(path[i] + (path[i + 3] - path[i]) * k, path[i + 1] + (path[i + 4] - path[i + 1]) * k, path[i + 2] + (path[i + 5] - path[i + 2]) * k); }
      s -= l;
    }
    return out;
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
    let hit = false; this.giveway.update(dt);
    this.cars.forEach((c, i) => {
      const long = this.traffic.extra(i); // buses and vans reach further than a car
      const { k } = c.lane.road, [fore, aft] = this.traffic.size(i).axles;
      let target = Math.min(c.lane.limit(), k === 'primary' ? 11.5 : k === 'residential' ? 7 : 9.5, this.giveway.cap[i]);
      const ahead = (x: number, z: number, reach: number) => { const rx = x - c.x, rz = z - c.z, f = rx * c.dx + rz * c.dz; return f > 0 && f < reach && Math.abs(rx * c.dz - rz * c.dx) < 1.7; };
      const near = (y: number) => !(Math.abs(y - c.y) > 2.5); // not what is on or below a bridge
      let held = 0; if (near(rider.y) && (ahead(rider.x, rider.z, 11 + long) || this.giveway.meets(i, rider.x, rider.z, 9.5 + long))) { target = 0; held = 1; }
      const slow = this.cyclists.behind(c.x, c.z, c.dx, c.dz, 10 + long, c.y); if (slow < target) { target = slow; held = 1; }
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

    this.walkers.forEach((walker, i) => {
      const w = this.people.all[i], near = Math.hypot(w.x - rider.x, w.z - rider.z);
      const { f } = walker, { road, dir } = f, go = walker.pace * dt * (w.behind > 0.3 ? 0.5 : 1); let p = f.step(go); // whoever is behind is waited for
      if (f.road !== road) { // over to the next line, or back where a wall is in between
        const e = dir > 0 ? road.p.length - 3 : 0;
        if (!this.people.passage(road.p[e], road.p[e + 1], road.p[e + 2], p.x, p.y, p.z)) { f.road = road; f.i = e / 3; f.dir = -dir; f.t = 0; p = f.step(go); }
        w.check = 0;
      }
      const own = walker.side * Math.max(0.6, p.w - 2), rx = w.x - p.x, rz = w.z - p.z, lost = rx * rx + rz * rz > 64; if (lost) w.check = 0;
      if (near < 3.2 || (w.check -= go) <= 0) {
        // The place a little further on counts as well, so that they turn aside before a wall begins.
        const q = f.road.p, a = { ...p }; let left = 1.2; for (let j = f.i + f.dir; left > 0 && q[j * 3] !== undefined; j += f.dir) {
          const x = q[j * 3] - a.x, y = q[j * 3 + 1] - a.y, z = q[j * 3 + 2] - a.z, l = Math.hypot(x, z); if (l < 1e-3) continue;
          const r = Math.min(1, left / l); a.x += x * r; a.y += y * r; a.z += z * r; a.dx = x / l; a.dz = z / l; left -= l;
        }
        const h = this.people.ground(p); let k = this.people.ground(a);
        if (Math.abs(k - h) > 0.9 && near > 4) { // some lines run straight up a wall: turn round there, and get away from it first
          f.i += f.dir; f.dir = -f.dir; f.t = Math.hypot(q[f.i * 3] - p.x, q[f.i * 3 + 2] - p.z); w.off = 0; w.check = 3;
        } else {
          if (left > 0) { a.x += a.dx * left; a.z += a.dz * left; k = this.people.ground(a); } // beyond the end of a wide bridge the next path may be narrow
          // Out of the way of the bike, but not into a wall or up a bank.
          w.off = (near < 3.2 && this.people.room(p, a, h, k, own + Math.sign((w.x - rider.x) * -p.dz + (w.z - rider.z) * p.dx || 1) * (3.2 - near) * 0.9)) || this.people.room(p, a, h, k, own); w.check = 0.6;
        }
      }
      // Along the line they keep up with it, across it nobody moves faster than people walk (back to it in good time before a wall), unless a bike comes.
      let along = rx * p.dx + rz * p.dz, side = rz * p.dx - rx * p.dz;
      if (lost) { along = 0; side = w.off; w.fresh = true; w.level = NaN; }
      else {
        const miss = w.off - side, walk = miss * side < 0 ? 1.8 : 0.9, pace = (near < 4 ? Math.max(walk, 6 * Math.abs(miss)) : walk) * dt;
        side += Math.max(-pace, Math.min(pace, miss));
        along = along < 0 ? Math.min(0, along + go + 0.7 * dt) : along + 0.4 * Math.min(go, along); // on the inside of a corner they are ahead and slow down
      }
      if (this.world.blocked(p.x + p.dx * along - p.dz * side, p.z + p.dz * along + p.dx * side)) { const k = Math.max(0, 1 - dt * 6); along *= k; side *= k; }
      w.behind = -along; w.x = p.x + p.dx * along - p.dz * side; w.z = p.z + p.dz * along + p.dx * side;
      w.face = Math.atan2(p.dx, p.dz); w.jump = Math.max(0, w.jump - dt); this.people.settle(w, dt, p.y);
    });
    this.people.update(dt, rider);
    if (this.cyclists.update(dt, rider, this.cars, this.people.all)) hit = true;

    this.swim.forEach((s, i) => {
      s.a += Math.sin(this.clock * 0.2 + i) * 0.3 * dt;
      const nx = s.x + Math.sin(s.a) * 0.35 * dt, nz = s.z + Math.cos(s.a) * 0.35 * dt;
      if (this.world.inWater(nx + Math.sin(s.a) * 3, nz + Math.cos(s.a) * 3)) { s.x = nx; s.z = nz; } else s.a += 1.2 * dt;
      this.swans.set(i, s.x, this.world.terrain(s.x, s.z) + Math.sin(this.clock * 1.3 + i) * 0.03, s.z, s.a);
    });
    this.swans.done();

    this.trainDistance = Infinity;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const t of this.trains) {
      const need = t.cars.length * 25;
      if (t.wait > 0) t.wait -= dt;
      else {
        const room = t.dir > 0 ? t.length - t.s : t.s - need;
        t.s += t.dir * Math.min(t.speed, Math.max(0.5, room * 0.12)) * dt;
        if (room < 1) { t.dir = -t.dir; t.wait = 12; }
      }
      t.cars.forEach((car, i) => {
        this.onPath(t.path, Math.max(0, t.s - i * 25 - 3), a); this.onPath(t.path, Math.max(0, t.s - i * 25 - 21), b);
        car.position.copy(a).add(b).multiplyScalar(0.5);
        const f = i === t.cars.length - 1 ? b.sub(a) : a.sub(b);
        if (f.lengthSq() > 0.01) car.rotation.set(0, Math.atan2(f.x, f.z), 0);
        if (t.wait <= 0) this.trainDistance = Math.min(this.trainDistance, car.position.distanceTo(rider));
        // Trains are solid too.
        const rx = rider.x - car.position.x, rz = rider.z - car.position.z, l = Math.hypot(f.x, f.z) || 1, ux = f.x / l, uz = f.z / l;
        if (f.lengthSq() > 0.01 && Math.hypot(rx, rz) < 13 && Math.abs(rx * ux + rz * uz) < 12.5 && Math.abs(rx * uz - rz * ux) < 1.8 && Math.abs(rider.y - car.position.y) < 3) hit = true;
      });
    }
    return hit;
  }
}
