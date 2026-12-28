/**
 * Crows: on meadows, squares and platforms, on ridges, lamps and in the trees; in the evening a flock over the trees where it sleeps.
 *
 * Every tile brings its places by rule (`Haunt`): spots on open ground, seats on roofs, lamps and branches, and the best group of trees for the night. Birds come from one small
 * pool and belong to the places around the rider. They never get in the way: nothing here is asked for collisions.
 */
import * as THREE from 'three';
import { castleHouses } from './castle';
import { crowMaterials, crowShape } from './crow-shape';
import { device } from './device';
import { Pace, random } from './kit';
import { taken } from './landmarks';
import { CONIFER, SHRUB, plants } from './plants';
import type { Hour } from './sky';
import { TILE, type Layer, type Tile } from './tile';
import type { World } from './world';

const POOL = { full: 84, phone: 46, safe: 8 }[device.kind], FLOCK = { full: 48, phone: 24, safe: 0 }[device.kind], FLIES = device.kind !== 'safe';
/** Metres: where birds take their places, where they give them up, where the coarse shape begins, how far they are drawn sitting and flying. */
const COME = { full: 175, phone: 140, safe: 80 }[device.kind], GO = COME + 30, FINE = { full: 26, phone: 16, safe: 0 }[device.kind], SEEN = GO + 10, SKY = 620;
const CELL = 32, LOW = 4, SEAT = 8, TAU = Math.PI * 2;

const LANES = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential']);

const enum Kind { Roof, Lamp, Low, Rail, Tree }
/** Seats of a square where a crow is at home, by kind. */
const HOMES: Record<Kind, number> = { [Kind.Roof]: 3, [Kind.Lamp]: 1, [Kind.Low]: 1, [Kind.Rail]: 1, [Kind.Tree]: 3 };

/** Open ground where some of them look for food. `off`: seconds until they dare to come back. */
interface Spot { x: number; z: number; r: number; count: number; seed: number; paved: boolean; /** On asphalt, far from every lane. */ yard: boolean; birds: Bird[]; off: number }
/** What a tile offers. `seats`: x, y, z, kind, and for trees foot x and z, height and number of the branch. `tops`: decimetres above base that a flight has to clear, squares of 4 m. */
interface Haunt { tile: Tile; spots: Spot[]; seats: Float32Array; used: Set<number>; homes: number[]; roost: { x: number; y: number; z: number; score: number; seats: number[] } | null; tops: Uint16Array }
interface Seat { h: Haunt; i: number }
interface Path { x: Float64Array; y0: number; y1: number; high: number; long: number; u: number; s: number; from: number; face: number }
type Mode = 'idle' | 'sit' | 'fly' | 'ring';
interface Bird {
  mode: Mode; x: number; y: number; z: number; face: number; rook: number; bold: number; size: number; dice: number;
  /** Whose place it is: a spot, a seat, the flock, or only passing through. */
  home: Spot | Seat | 'flock' | 'pass' | null; seat: Seat | null; path: Path | null; then: (() => void) | null;
  vx: number; vy: number; vz: number; bank: number;
  wait: number; act: 'look' | 'walk' | 'hop' | 'peck' | 'call'; tx: number; tz: number; near: number; fright: number; age: number;
  open: number; phase: number; beat: number; tilt: number; nod: number; yaw: number; step: number; stride: number; legs: number; bill: number; drawn: number; hop: number; glide: number;
}

const { cos, sin, hypot, floor, round, max, min, abs, atan2, PI } = Math;
const turnTo = (a: number, b: number) => atan2(sin(b - a), cos(b - a)), ease = (from: number, to: number, k: number) => from + (to - from) * min(1, k), smooth = THREE.MathUtils.smoothstep;
/** As in src/nature.ts: size and turn of a tree follow from its place. */
const hash = (x: number, z: number, k: number) => { const s = sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - floor(s); };

/** Places on the branches of every kind of tree, for a tree one metre high: x, y, z in rows. Read from the shapes before they go to the graphics card. */
function branches(nature: THREE.Object3D): number[][] {
  return nature.children.slice(0, 5).map((mesh, kind) => {
    const g = (mesh as THREE.Mesh).geometry as THREE.BufferGeometry | undefined, at = g?.getAttribute('position')?.array, off = g?.getAttribute('off')?.array, info = g?.getAttribute('info')?.array, out: number[] = [];
    if (kind === SHRUB || !at?.length || !off?.length || !info?.length) return out;
    if (kind === CONIFER) return [0, 0.965, 0];
    let lx = 9, ly = 9;
    for (let i = 0; i * 3 < at.length; i++) {
      const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]], thick = hypot(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]), last = info[i * 4 + 2];
      if (info[i * 4 + 3] < 5.5 || last < 60 || last > 90 || y < 0.5 || thick > 0.006 || (abs(x - lx) < 1e-5 && abs(y - ly) < 1e-5)) continue; // limbs only: twigs are not drawn from afar
      lx = x; ly = y; out.push(x, y + thick * 0.8, z);
    }
    return out;
  });
}

export class Crows {
  readonly group = new THREE.Group();
  /** A bird calls: metres from the ear, -1 left to 1 right, rook or crow, how often. */
  onCaw: (distance: number, side: number, rook: boolean, times: number) => void = () => {};
  readonly layer: Layer = { attach: t => this.attach(t), detach: t => this.detach(t) };
  /** People on foot, whom the birds avoid as well. */
  folk: readonly { x: number; z: number }[] = [];
  private haunts = new Map<Tile, Haunt>(); private birds: Bird[] = []; private limbs: number[][]; private meshes: THREE.InstancedMesh[] = [];
  private rnd = random(1871); private hour: Hour = 'Morgen'; private clock = 0; private turn = 0; private call = 4; private pass = 12; private swap = 3; private stale = true;
  private was = { x: 0, z: 0, vx: 0, vz: 0 }; private roost: Haunt['roost'] = null; private roostOf: Haunt | null = null;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private at = new THREE.Vector3(); private size = new THREE.Vector3(); private look = new THREE.Vector3();

  constructor(private world: World, nature: THREE.Object3D) {
    this.limbs = branches(nature); const { show, depth } = crowMaterials(), { rnd } = this;
    for (const fine of FINE ? [true, false] : [false]) {
      const g = crowShape(fine), mesh = new THREE.InstancedMesh(g, show, POOL);
      for (const name of ['wings', 'head', 'more']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4).setUsage(THREE.DynamicDrawUsage));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = fine; mesh.receiveShadow = fine; mesh.customDepthMaterial = depth; this.meshes.push(mesh); this.group.add(mesh);
    }
    for (let i = 0; i < POOL; i++) this.birds.push({ mode: 'idle', x: 0, y: 0, z: 0, face: rnd() * TAU, rook: rnd() < 0.35 ? 1 : 0, bold: 0.75 + rnd() * 0.5, size: 0.96 + rnd() * 0.1, dice: rnd(), home: null, seat: null, path: null, then: null, vx: 0, vy: 0, vz: 0, bank: 0,
      wait: rnd() * 2, act: 'look', tx: 0, tz: 0, near: 1e9, fright: -1, age: 0, open: 0, phase: rnd() * TAU, beat: 0, tilt: 0.4, nod: 0, yaw: 0, step: 0, stride: 0, legs: 1, bill: 0, drawn: 0, hop: 0, glide: 0 });
  }

  // ---- Places ----

  private *attach(tile: Tile): Generator<void> {
    const { world } = this, pace = new Pace(), { base } = world.data, rnd = random((tile.i * 7919 + tile.j) * 31 + 5), seats: number[] = [], tops = new Uint16Array((TILE / LOW) ** 2), spots: Spot[] = [], homes: number[] = [], mask = tile.maskA, rails = tile.maskB;
    const top = (x: number, z: number, y: number) => { const c = floor((x - tile.x0) / LOW), r = floor((z - tile.z0) / LOW); if (c >= 0 && r >= 0 && c < TILE / LOW && r < TILE / LOW) { const k = r * TILE / LOW + c, v = max(1, round((y - base) * 10)); if (v > tops[k]) tops[k] = v; } };
    const seat = (x: number, y: number, z: number, kind: Kind, a = 0, b = 0, c = 0, d = 0) => { seats.push(x, y, z, kind, a, b, c, d); };

    if (mask && rails) {
      const wide = Math.sqrt(mask.length / 4), k = wide / 528, on = (m: Uint8Array, x: number, z: number, channel: number) => m[(floor(((z - tile.z0) * 2 + 8) * k) * wide + floor(((x - tile.x0) * 2 + 8) * k)) * 4 + channel] > 127;
      const ways: number[] = [], tracks: number[] = [], lanes: number[] = [], pick = (p: number[], half: number, to: number[]) => { for (let i = 0; i + 5 < p.length; i += 3) if (abs(p[i] - tile.cx) < TILE / 2 + 30 && abs(p[i + 2] - tile.cz) < TILE / 2 + 30) to.push(p[i], p[i + 2], p[i + 3], p[i + 5], half); };
      for (const r of world.data.roads) { pick(r.p, r.w / 2, ways); if (LANES.has(r.k)) pick(r.p, r.w / 2, lanes); } yield* pace.rest(); for (const r of world.data.rails) pick(r.p, 0, tracks); yield* pace.rest();
      const crowd = new Uint8Array((TILE / CELL) ** 2); for (let i = 0; i < tile.treeKind.length; i++) crowd[min(7, max(0, floor((tile.trees[i * 4 + 2] / 20 + 128) / CELL))) * 8 + min(7, max(0, floor((tile.trees[i * 4] / 20 + 128) / CELL)))]++;
      for (let j = 0; j < TILE / CELL; j++) for (let i = 0; i < TILE / CELL; i++) for (let n = 0; n < 8; n++) {
        yield* pace.rest(); const x = tile.x0 + (i + 0.1 + rnd() * 0.8) * CELL, z = tile.z0 + (j + 0.1 + rnd() * 0.8) * CELL, luck = rnd(), y = world.terrain(x, z); // Next to the tracks only what is level: platforms, whose edge is a step.
        const track = on(rails, x, z, 0), arm = track ? 1.3 : 2.4; let green = 0, paved = 0, bare = 0, ok = true;
        for (const [a, b] of [[0, 0], [arm, 0], [-arm, 0], [0, arm], [0, -arm]]) {
          if (on(mask, x + a, z + b, 0)) bare++; else if (on(mask, x + a, z + b, 2)) green++; else if (on(mask, x + a, z + b, 1) || (track && on(rails, x + a, z + b, 0))) paved++;
          if ((!track && on(rails, x + a, z + b, 0)) || world.inWater(x + a, z + b) || world.blocked(x + a, z + b) || world.deck(x + a, z + b) !== null || abs(world.terrain(x + a, z + b) - y) > (track ? 0.12 : 0.7)) { ok = false; break; }
        }
        if (!ok || green + paved + bare < 4 || !world.rideable(x, z, 8)) continue; const stone = paved + bare > 2, near = (list: number[], share: (half: number) => number) => {
          let way = 1e9; for (let q = 0; q < list.length; q += 5) { const ax = list[q], az = list[q + 1], bx = list[q + 2] - ax, bz = list[q + 3] - az, t = min(1, max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))), d = hypot(x - ax - bx * t, z - az - bz * t) - share(list[q + 4]); if (d < way) way = d; } return way; };
        // Beside the ways, on asphalt well off every lane; on other squares a little off the middle of the way is enough.
        const way = near(ways, half => stone && !bare ? min(1.6, half) : half), rail = near(tracks, half => half); if (way < (bare ? 1.6 : 0.9) || rail < 2.4 || (bare && near(lanes, half => half) < 7)) continue;
        // Where a way is near they are seen; in the wood there are fewer. At the water they like to be.
        const bank = [0, 1, 2, 3, 4, 5].some(a => world.inWater(x + sin(a) * 14, z + cos(a) * 14)), chance = (way < 12 ? 0.65 : 0.14) * (stone ? 1.8 : 1) * (bank ? 1.7 : 1) * (crowd[j * 8 + i] > 5 ? 0.35 : 1) * (track ? 0.6 : 1);
        if (luck < chance) spots.push({ x, z, r: min(5, stone ? min(2.6, rail - 1.6) : 2 + way * 0.5), count: luck < chance * 0.25 ? 1 : 2 + floor(rnd() * rnd() * 6), seed: rnd(), paved: stone, yard: bare > 0, birds: [], off: 0 });
        break;
      }
    }
    yield* pace.rest();

    // Roofs: the highest edges of every house, and what a flight has to clear.
    const { roofPos: p, roofId: id } = tile, gone = new Set([...taken(tile), ...castleHouses(tile)]), X = (k: number) => tile.cx + p[k * 3] * 0.05, Y = (k: number) => base + p[k * 3 + 1] * 0.05, Z = (k: number) => tile.cz + p[k * 3 + 2] * 0.05;
    for (let a = 0, b = 0; a < id.length; a = b) {
      let high = -1e9; for (b = a; b < id.length && id[b] === id[a]; b++) high = max(high, Y(b));
      let best = 1.2, from = -1, to = -1;
      for (let t = a; t + 2 < b + 0.5; t += 3) {
        const y = max(Y(t), Y(t + 1), Y(t + 2)), x0 = min(X(t), X(t + 1), X(t + 2)), x1 = max(X(t), X(t + 1), X(t + 2)), z0 = min(Z(t), Z(t + 1), Z(t + 2)), z1 = max(Z(t), Z(t + 1), Z(t + 2)); if (x1 - x0 < 90 && z1 - z0 < 90) for (let x = x0; x < x1 + LOW; x += LOW) for (let z = z0; z < z1 + LOW; z += LOW) top(min(x, x1), min(z, z1), y);
        for (const [u, v] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) if (Y(u) > high - 0.12 && Y(v) > high - 0.12) { const l = hypot(X(u) - X(v), Z(u) - Z(v)); if (l > best) { best = l; from = u; to = v; } }
      }
      if (from >= 0 && !gone.has(id[a]) && !tile.buildings[id[a]]?.[5]) for (let n = 0; n < min(3, 1 + floor(best / 5)); n++) { const t = 0.04 + rnd() * 0.92; seat(X(from) + (X(to) - X(from)) * t, Y(from) + (Y(to) - Y(from)) * t, Z(from) + (Z(to) - Z(from)) * t, Kind.Roof); }
      yield* pace.rest();
    }
    const { lamp = [], bin = [], bench = [], signal = [] } = tile.objects;
    for (const [x, y, z, a = 0] of lamp) seat(x - sin(a) * 0.3, y + 6.05, z + cos(a) * 0.3, Kind.Lamp);
    for (const [x, y, z] of signal) seat(x, y + 3.225, z, Kind.Lamp);
    for (const [x, y, z] of bin) seat(x + 0.2, y + 0.95, z, Kind.Low);
    for (const [x, y, z, a = 0] of bench) { const u = rnd() * 1.4 - 0.7; seat(x + cos(a) * u + sin(a) * 0.27, y + 0.94, z + sin(a) * u - cos(a) * 0.27, Kind.Low); }
    for (const d of world.data.decks) if (d.k === 'road') for (const l of d.open) for (let i = 0; i + 3 < l.length; i += 2) {
      const [ax, az, bx, bz] = [l[i], l[i + 1], l[i + 2], l[i + 3]], long = hypot(bx - ax, bz - az), n = floor(long / 7); for (let k = 0; k < n; k++) { const t = (k + 0.2 + rnd() * 0.6) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (floor(x / TILE) !== tile.i || floor(z / TILE) !== tile.j) continue;
        seat(x + (bz - az) / long * d.rim / 2, world.level(d, x, z) + 1.2, z - (bx - ax) / long * d.rim / 2, Kind.Rail); } }
    yield* pace.rest();

    // Trees: tall ones offer some branches; the best group of them is where a flock sleeps.
    const tall = new Float32Array(64), { trees: t, treeKind } = tile, place = (i: number) => ({ x: tile.cx + t[i * 4] / 20, y: base + t[i * 4 + 1] / 20 - 0.1, z: tile.cz + t[i * 4 + 2] / 20, h: t[i * 4 + 3] / 100 });
    for (let i = 0; i < treeKind.length; i++) {
      const { x, y, z, h } = place(i); if (h > 5) for (const [a, b] of [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]]) top(x + a * h, z + b * h, y + h * 0.95);
      if (h > 9 && treeKind[i] !== SHRUB) tall[min(7, max(0, floor((z - tile.z0) / CELL))) * 8 + min(7, max(0, floor((x - tile.x0) / CELL)))] += treeKind[i] === CONIFER ? 0.5 : 1;
    }
    yield* pace.rest();
    let roost: Haunt['roost'] = null; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = tile.x0 + (i + 0.5) * CELL, z = tile.z0 + (j + 0.5) * CELL, n = tall[j * 8 + i]; if (n < 4) continue;
      const river = [0, 1, 2, 3, 4, 5, 6, 7].some(a => world.inWater(x + sin(a * PI / 4) * 45, z + cos(a * PI / 4) * 45)), score = min(n, 14) + (river ? 9 : 0); if (!roost || score > roost.score) roost = { x, y: world.terrain(x, z), z, score, seats: [] };
    }
    for (let i = 0; i < treeKind.length; i++) {
      if (!(i & 127)) yield* pace.rest(); const { x, y, z, h } = place(i), kind = treeKind[i], limb = this.limbs[kind]; if (h < 6 || !limb?.length) continue;
      const sleep = roost !== null && hypot(x - roost.x, z - roost.z) < 26 && roost.seats.length < 90; if (!sleep && hash(x, z, 9) > 0.16) continue;
      const wide = h * (0.85 + hash(x, z, 1) * 0.4), a = hash(x, z, 2) * 6.283, c = cos(a), s = sin(a), n = limb.length / 3, some = n === 1 ? 1 : sleep ? 6 : 2;
      for (let k = 0; k < some; k++) { const b = floor(hash(x, z, 20 + k) * n), u = limb[b * 3] * wide, w = limb[b * 3 + 2] * wide; if (sleep) roost!.seats.push(seats.length / SEAT); seat(x + u * c + w * s, y + limb[b * 3 + 1] * h, z - u * s + w * c, Kind.Tree, x, z, h, kind * 1000 + b); }
    }
    // Some seats have an owner. All others are for those who fly up.
    const count = seats.length / SEAT; for (const kind of [Kind.Roof, Kind.Lamp, Kind.Low, Kind.Rail, Kind.Tree]) { const all: number[] = []; for (let i = 0; i < count; i++) if (seats[i * SEAT + 3] === kind) all.push(i); for (let n = 0; n < HOMES[kind] && all.length; n++) homes.push(...all.splice(floor(rnd() * all.length), 1)); }
    this.haunts.set(tile, { tile, spots, seats: Float32Array.from(seats), used: new Set(), homes, roost, tops });
  }

  private detach(tile: Tile) {
    const h = this.haunts.get(tile); if (!h) return; this.haunts.delete(tile);
    for (const b of this.birds) if (b.seat?.h === h || (b.home && typeof b.home === 'object' && ('h' in b.home ? b.home.h === h : h.spots.includes(b.home)))) this.drop(b);
    if (this.roostOf === h) { this.roost = this.roostOf = null; }
  }

  /** Height that a flight has to clear. */
  private over(x: number, z: number): number {
    const t = this.world.tile(x, z), h = t && this.haunts.get(t), y = this.world.terrain(x, z); if (!h) return y;
    const v = h.tops[floor((z - t.z0) / LOW) * TILE / LOW + floor((x - t.x0) / LOW)]; return v ? max(y, this.world.data.base + v / 10) : y;
  }

  // ---- Who is where ----

  /** The hour changed at once; so do the places of the birds. */
  time(hour: Hour) { if (hour !== this.hour) { this.hour = hour; this.stale = true; } }

  private drop(b: Bird) { this.stand(b, null); if (b.home && typeof b.home === 'object' && 'birds' in b.home) b.home.birds.splice(b.home.birds.indexOf(b), 1); b.home = null; b.path = null; b.then = null; b.mode = 'idle'; }
  /** Takes a seat and gives up the old one. */
  private stand(b: Bird, seat: Seat | null) { b.seat?.h.used.delete(b.seat.i); b.seat = seat; seat?.h.used.add(seat.i); }
  private spare() { return this.birds.find(b => b.mode === 'idle'); }
  private settle(b: Bird, x: number, y: number, z: number, face: number) { Object.assign(b, { mode: 'sit', x, y, z, face, open: 0, beat: 0, tilt: 0.42, legs: 1, wait: this.rnd() * 2, act: 'look', vx: 0, vy: 0, vz: 0, bank: 0, fright: -1, path: null, then: null, age: 0, hop: 0, stride: 0 }); }

  /** A free place on the ground around a spot. */
  private ground(s: Spot, b?: Bird): [number, number] | null {
    for (let n = 0; n < 8; n++) {
      const a = this.rnd() * TAU, d = Math.sqrt(this.rnd()) * s.r, x = s.x + sin(a) * d, z = s.z + cos(a) * d;
      if (this.clear(x, z, s.yard) && abs(this.world.terrain(x, z) - this.world.terrain(s.x, s.z)) < (s.paved ? 0.25 : 1.2) && !s.birds.some(o => o !== b && hypot((o.mode === 'fly' ? o.tx : o.x) - x, (o.mode === 'fly' ? o.tz : o.z) - z) < 0.7)) return [x, z];
    }
    return null;
  }
  private clear(x: number, z: number, paved = false) { const { world } = this; return !world.blocked(x, z) && (paved || !world.asphalt(x, z)) && !world.inWater(x, z) && !world.blocked(x + 0.3, z) && !world.blocked(x - 0.3, z) && !world.blocked(x, z + 0.3) && !world.blocked(x, z - 0.3); }

  /** One square in every frame: birds come to the places that got near, and leave those far behind. */
  private populate(all: boolean) {
    const { was, rnd } = this, night = this.hour === 'Nacht', list = [...this.haunts.values()]; if (!list.length) return;
    const step = (h: Haunt) => {
      if (abs(h.tile.cx - was.x) > TILE / 2 + GO + 60 || abs(h.tile.cz - was.z) > TILE / 2 + GO + 60) return;
      for (const s of h.spots) {
        const d = hypot(s.x - was.x, s.z - was.z); if (d > GO || night) { if (d > GO) s.off = 0; for (const b of [...s.birds]) if (b.mode !== 'fly' || d > GO + 60) this.drop(b); continue; }
        if (d > COME || s.birds.length || s.off > 0 || s.seed > (this.hour === 'Abend' ? 0.55 : 1) || (device.kind === 'safe' && s.count < 3)) continue;
        for (let n = 0; n < s.count; n++) { const b = this.spare(), at = b && this.ground(s); if (!b || !at) break; this.settle(b, at[0], this.world.surface(at[0], at[1], this.world.terrain(at[0], at[1])), at[1], rnd() * TAU); b.home = s; s.birds.push(b); }
      }
      for (const i of h.homes) {
        const x = h.seats[i * SEAT], z = h.seats[i * SEAT + 2], kind = h.seats[i * SEAT + 3], d = hypot(x - was.x, z - was.z); if (d > COME || h.used.has(i) || (night && kind !== Kind.Tree) || (!FLIES && kind !== Kind.Tree && kind !== Kind.Roof)) continue;
        if (this.birds.some(b => b.home && typeof b.home === 'object' && 'i' in b.home && b.home.h === h && b.home.i === i)) continue; const b = this.spare(); if (!b) return;
        const seat = { h, i }; this.stand(b, seat); this.settle(b, x, h.seats[i * SEAT + 1], z, rnd() * TAU); b.home = seat;
      }
    };
    if (all) { list.sort((a, b) => hypot(a.tile.cx - was.x, a.tile.cz - was.z) - hypot(b.tile.cx - was.x, b.tile.cz - was.z)); for (const h of list) step(h); } else step(list[this.turn % list.length]);
    const b = this.birds[this.turn % this.birds.length]; if (b.mode === 'sit' && b.home !== 'flock' && hypot(b.x - was.x, b.z - was.z) > GO) this.drop(b);
  }

  /** The trees of the night: the best within reach, and those as long as the rider is not far away. */
  private gather(all: boolean) {
    if (!FLOCK) return; const { was, rnd } = this, late = this.hour === 'Abend' || this.hour === 'Nacht'; if (!late) return;
    if (this.roost && hypot(this.roost.x - was.x, this.roost.z - was.z) > 420) { this.roost = this.roostOf = null; for (const b of this.birds) if (b.home === 'flock') this.drop(b); }
    if (!this.roost) {
      let best = 0; for (const h of this.haunts.values()) if (h.roost && h.roost.seats.length > 20) { const d = hypot(h.roost.x - was.x, h.roost.z - was.z), v = h.roost.score / (60 + max(d, 50)); if (d < 330 && (all || d > 200) && v > best) { best = v; this.roost = h.roost; this.roostOf = h; } }
      if (!this.roost) return; all = true;
    }
    const { roost, roostOf } = this, have = this.birds.reduce((n, b) => n + (b.home === 'flock' ? 1 : 0), 0);
    for (let n = have; n < (all ? FLOCK : have + 1) && n < FLOCK; n++) {
      const b = this.spare(); if (!b) return; b.home = 'flock';
      if (this.hour === 'Nacht' || rnd() < 0.3) { const i = roost!.seats.find((s, k) => !roostOf!.used.has(s) && (k * 7 + n) % 3 === 0) ?? roost!.seats.find(s => !roostOf!.used.has(s)); if (i === undefined) { b.home = null; return; } const seat = { h: roostOf!, i }, q = roostOf!.seats; this.stand(b, seat); this.settle(b, q[i * SEAT], q[i * SEAT + 1], q[i * SEAT + 2], rnd() * TAU); }
      else { const a = rnd() * TAU, r = this.radius(b); this.settle(b, roost!.x + sin(a) * r, this.height(b), roost!.z + cos(a) * r, a + PI / 2); b.mode = 'ring'; b.vx = cos(a) * 8; b.vz = -sin(a) * 8; b.legs = 0; b.open = 1; }
    }
  }
  private radius(b: Bird) { return 9 + 21 * b.dice + 5 * sin(this.clock * 0.19 + b.dice * 40); }
  private height(b: Bird) { return this.roost!.y + 21 + 13 * ((b.dice * 7.3) % 1) + 3 * sin(this.clock * 0.33 + b.dice * 60); }

  // ---- Flying ----

  /** Plans a way through the air that clears roofs and trees; false if there is none. */
  private depart(b: Bird, x: number, y: number, z: number, then: () => void, hurry = 0): boolean {
    const dx = x - b.x, dz = z - b.z, d = hypot(dx, dz); if (d < 3) return false; const speed = hypot(b.vx, b.vz), aloft = b.mode !== 'sit'; let best: Path | null = null, least = 1e9;
    for (let n = 0; n < 6; n++) {
      const bow = (this.rnd() - 0.5) * (0.5 + n * 0.25), ux = dx / d, uz = dz / d; let ax = ux - uz * bow, az = uz + ux * bow; if (aloft && speed > 2) { ax = b.vx / speed; az = b.vz / speed; }
      const k = d * (aloft ? 0.4 : 0.33), ex = ux + uz * bow, ez = uz - ux * bow, p = Float64Array.of(b.x, b.z, b.x + ax * k, b.z + az * k, x - ex * k, z - ez * k, x, z);
      let high = aloft ? 0 : min(9, 1 + d * 0.07) * (hurry ? 1 : 0.8); const path: Path = { x: p, y0: b.y, y1: y, high: 0, long: d * 1.06, u: 0, s: 0, from: max(2.4, speed), face: 0 };
      const steps = min(24, 6 + floor(d / 6)), marks: [u: number, need: number, f: number, solid: boolean][] = [];
      for (let i = 1; i < steps; i++) { const u = i / steps, [px, pz] = this.course(path, u), f = this.rise(u), need = this.over(px, pz); marks.push([u, need, f, this.world.blocked(px, pz)]); if (f > 0.5) high = max(high, (need + 2.2 - b.y - (y - b.y) * u) / f); }
      path.high = min(high, 60); let bad = high > d * 0.75 + 8 ? high - d * 0.75 : 0;
      for (const [u, need, f, solid] of marks) { const low = need + 0.2 - (b.y + (y - b.y) * u + path.high * f), far = min(u, 1 - u) * d; if (low > 0 && far > (solid ? 1.6 : 4)) bad += solid ? low * 3 : low; }
      if (bad < least) { least = bad; best = path; } if (!bad) break;
    }
    if (!best || least > (hurry ? 1.5 : 0.6)) return false;
    b.path = best; b.then = then; b.mode = 'fly'; b.age = 0; b.act = 'look'; b.stride = 0; b.hop = 0; this.stand(b, null); return true;
  }
  /** Up in the first third, down in the last. */
  private rise(u: number) { return smooth(u, 0, 0.36) * (1 - smooth(u, 0.62, 1)); }
  private course(p: Path, u: number): [number, number] { const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u, q = p.x; return [a * q[0] + b * q[2] + c * q[4] + d * q[6], a * q[1] + b * q[3] + c * q[5] + d * q[7]]; }

  /** A seat some way off, not towards the rider. */
  private refuge(b: Bird, least: number, most: number, kinds: (k: Kind) => boolean): Seat | null {
    const list = [...this.haunts.values()].filter(h => abs(h.tile.cx - b.x) < TILE / 2 + most && abs(h.tile.cz - b.z) < TILE / 2 + most), { was, rnd } = this, ax = b.x - was.x, az = b.z - was.z; let best: Seat | null = null, score = 1e9;
    for (let n = 0; n < 60 && list.length; n++) {
      const h = list[floor(rnd() * list.length)], i = floor(rnd() * h.seats.length / SEAT); if (!h.seats.length || h.used.has(i) || !kinds(h.seats[i * SEAT + 3])) continue;
      const x = h.seats[i * SEAT] - b.x, z = h.seats[i * SEAT + 2] - b.z, d = hypot(x, z); if (d < least || d > most || hypot(h.seats[i * SEAT] - was.x, h.seats[i * SEAT + 2] - was.z) < 16) continue;
      const v = d * (1.5 - (x * ax + z * az) / (d * (hypot(ax, az) || 1))) + max(0, h.seats[i * SEAT + 1] - b.y) * 1.5; if (v < score) { score = v; best = { h, i }; }
    }
    return best;
  }
  private toSeat(b: Bird, seat: Seat, hurry = 0): boolean {
    const q = seat.h.seats, i = seat.i * SEAT; if (!this.depart(b, q[i], q[i + 1], q[i + 2], () => { b.wait = 0.6; }, hurry)) return false;
    this.stand(b, seat); return true;
  }
  /** Up and away, to a roof or a tree or to the ground further on. */
  private flee(b: Bird) {
    b.fright = -1; if (!FLIES || b.mode !== 'sit') return;
    for (let n = 0; n < 5; n++) { const seat = this.refuge(b, 18, 60 + n * 15, k => k !== Kind.Rail && k !== Kind.Low); if (seat && this.toSeat(b, seat, 1)) return; }
    const { was } = this, a = atan2(b.x - was.x, b.z - was.z); // nowhere to sit: over the next roofs and out of sight
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6]) { const x = b.x + sin(a + turn) * 150, z = b.z + cos(a + turn) * 150; if (this.depart(b, x, this.over(x, z) + 14, z, () => this.drop(b), 1)) return; }
  }

  private fly(b: Bird, dt: number) {
    const p = b.path!, left = p.long * (1 - p.u), v = min(9.2, p.from + p.s * 0.75, 1.5 + left * 0.62), [x0, z0] = this.course(p, p.u), [x1, z1] = this.course(p, p.u + 0.01), slope = hypot(x1 - x0, z1 - z0, (this.rise(min(1, p.u + 0.01)) - this.rise(p.u)) * p.high + (p.y1 - p.y0) * 0.01) * 100;
    p.u = min(1, p.u + v * dt / max(1, slope)); p.s += v * dt; const [x, z] = this.course(p, p.u), y = p.y0 + (p.y1 - p.y0) * p.u + p.high * this.rise(p.u), up = (y - b.y) / dt;
    const old = b.face, going = hypot(x - b.x, z - b.z); if (going > 1e-4) b.face += turnTo(b.face, atan2(x - b.x, z - b.z)) * min(1, dt * 9);
    b.bank = ease(b.bank, THREE.MathUtils.clamp(-turnTo(old, b.face) / dt * v * 0.09, -0.7, 0.7), dt * 5); b.vx = (x - b.x) / dt; b.vy = up; b.vz = (z - b.z) / dt; b.x = x; b.y = y; b.z = z; b.age += dt;
    const start = 1 - smooth(p.s, 2, 9), end = 1 - smooth(left, 1.5, 8), rest = b.glide > 0 && up < 0.8 && !end && !start; b.glide = b.glide > -4 - b.dice * 3 ? b.glide - dt : 1.2 + b.dice * 1.6;
    b.open = ease(b.open, 1, dt * 14); b.beat = ease(b.beat, rest ? 0 : 0.72 + 0.4 * max(start, end) + (up > 1.5 ? 0.15 : 0), dt * 5); b.phase += dt * TAU * (3.5 + 1.7 * max(start, end * 0.8) + b.dice * 0.4);
    b.tilt = ease(b.tilt, end * 0.85 + start * 0.45 + THREE.MathUtils.clamp(up * 0.05, -0.2, 0.3) * (1 - end), dt * 7); b.nod = ease(b.nod, -b.tilt * 0.9, dt * 8); b.yaw = ease(b.yaw, 0, dt * 8); b.legs = ease(b.legs, p.s < 1.5 || left < 4 ? 1 : 0, dt * 7); b.drawn = ease(b.drawn, 0, dt * 6);
    if (p.u >= 1) { const then = b.then; b.path = null; b.then = null; b.mode = 'sit'; b.vx = b.vy = b.vz = 0; b.x = p.x[6]; b.z = p.x[7]; b.y = p.y1; b.wait = 0.5; then?.(); }
  }

  /** Round and round over the trees: everybody steers by his own circle. */
  private ring(b: Bird, dt: number) {
    const o = this.roost; if (!o) { this.drop(b); return; } const cx = o.x + sin(this.clock * 0.06) * 17, cz = o.z + sin(this.clock * 0.043 + 1) * 17, dx = b.x - cx, dz = b.z - cz, r = hypot(dx, dz) || 1, way = b.dice < 0.84 ? 1 : -1, pull = THREE.MathUtils.clamp((r - this.radius(b)) / 14, -0.9, 1.4), speed = 7.4 + 1.6 * sin(b.dice * 90 + this.clock * 0.4);
    let wx = dz / r * way - dx / r * pull, wz = -dx / r * way - dz / r * pull; const l = hypot(wx, wz); wx *= speed / l; wz *= speed / l; const k = min(1, dt * 1.5);
    b.vx += (wx - b.vx) * k; b.vz += (wz - b.vz) * k; b.vy += (THREE.MathUtils.clamp((max(this.height(b), this.over(b.x + b.vx, b.z + b.vz) + 4, this.over(b.x + b.vx * 2.5, b.z + b.vz * 2.5) + 4) - b.y) * 0.7, -2.2, 4) - b.vy) * k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const old = b.face; b.face += turnTo(b.face, atan2(b.vx, b.vz)) * min(1, dt * 6); b.bank = ease(b.bank, THREE.MathUtils.clamp(-turnTo(old, b.face) / dt * 0.75, -0.75, 0.75), dt * 4);
    b.glide = b.glide > -2.5 - b.dice * 3 ? b.glide - dt : 1.5 + b.dice * 2; b.open = ease(b.open, 1, dt * 10); b.beat = ease(b.beat, b.glide > 0 && b.vy < 0.7 ? 0 : 0.74, dt * 4); b.phase += dt * TAU * (3.3 + b.dice * 0.5); b.tilt = ease(b.tilt, b.vy * 0.05, dt * 4); b.nod = ease(b.nod, -b.tilt, dt * 4); b.yaw = ease(b.yaw, sin(this.clock * 0.7 + b.dice * 50) * 0.3, dt * 3); b.legs = ease(b.legs, 0, dt * 6);
  }

  // ---- On their feet ----

  private sit(b: Bird, dt: number, rider: THREE.Vector3) {
    const { was, rnd, world } = this, asleep = this.hour === 'Nacht', spot = b.home && typeof b.home === 'object' && 'birds' in b.home && !b.seat ? b.home : null, dx = rider.x - b.x, dz = rider.z - b.z, d = hypot(dx, dz), pace = hypot(was.vx, was.vz);
    b.open = ease(b.open, 0, dt * 9); b.beat = ease(b.beat, 0, dt * 10); b.bank = ease(b.bank, 0, dt * 8); b.legs = ease(b.legs, 1, dt * 10); b.drawn = ease(b.drawn, asleep ? 1 : 0, dt * 2); b.age += dt;
    let tilt = 0.44, nod = 0, bill = 0, stride = 0;
    if (b.fright >= 0 && (b.fright -= dt) < 0) { this.flee(b); if (b.mode !== 'sit') return; }
    if (!asleep && spot && FLIES) {
      const closing = d < b.near - 0.02 * dt, fear = (2.8 + min(5, pace * 0.62)) * b.bold; b.near = d;
      if (d < fear && b.fright < 0 && abs(rider.y - b.y) < 4) { b.fright = rnd() * 0.15; for (const o of spot.birds) if (o !== b && o.mode === 'sit' && o.fright < 0 && rnd() < 0.8) o.fright = 0.1 + rnd() * 0.7; spot.off = 22 + rnd() * 25; if (this.call > 0.6 && rnd() < 0.5) this.call = 0.3; }
      else if (d < fear + 6 && closing && pace > 0.4 && b.act !== 'walk') { // out of the way, on foot
        const s = (dx * was.vz - dz * was.vx) > 0 ? 1 : -1, x = b.x - was.vz / pace * s * 2 + (rnd() - 0.5), z = b.z + was.vx / pace * s * 2 + (rnd() - 0.5); if (this.clear(x, z, spot.yard)) { b.act = 'walk'; b.tx = x; b.tz = z; b.wait = 2.5; } else if (b.act === 'peck') b.wait = 0;
      }
    }
    if (spot && !asleep && this.folk.length && (this.turn + floor(b.dice * 997)) % 10 === 0) for (const w of this.folk) { const a = b.x - w.x, c = b.z - w.z; if (abs(a) < 1.9 && abs(c) < 1.9) { const l = hypot(a, c) || 1; if (l < 0.75) { if (b.fright < 0) b.fright = 0; } else if (l < 1.9) { const x = b.x + a / l * 1.6, z = b.z + c / l * 1.6; if (this.clear(x, z, spot.yard)) { b.act = 'walk'; b.tx = x; b.tz = z; b.wait = 2; } else if (l < 1.2 && b.fright < 0) b.fright = 0.1; } break; } }

    if ((b.wait -= dt) < 0 && !asleep) {
      const luck = rnd(); b.act = 'look'; b.wait = 0.5 + rnd() * 2.2;
      if (spot) {
        if (luck < 0.42) { b.act = 'peck'; b.wait = 0.45 + rnd() * 1.1; } else if (luck < 0.76) { const at = this.ground(spot, b); if (at && this.clear((at[0] + b.x) / 2, (at[1] + b.z) / 2, spot.yard) && abs(world.surface(at[0], at[1], b.y + 0.5) - b.y) < 0.8) { b.act = 'walk'; [b.tx, b.tz] = at; b.wait = 7; } }
        else if (luck < 0.86) { const x = b.x + sin(b.face) * 0.7, z = b.z + cos(b.face) * 0.7; if (this.clear(x, z, spot.yard) && hypot(x - spot.x, z - spot.z) < spot.r + 1) { b.act = 'hop'; b.tx = x; b.tz = z; b.wait = 1.2; } }
      } else {
        b.wait = 1 + rnd() * 3.5; if (luck < 0.14) b.face += (rnd() - 0.5) * 2.4;
        // Now and then to another place; those who were driven away go back to their meadow.
        if (FLIES && b.home && typeof b.home === 'object') {
          if ('birds' in b.home) { const s = b.home; if (s.off <= 0 && hypot(s.x - rider.x, s.z - rider.z) > 24 && hypot(s.x - was.x, s.z - was.z) < COME) { const at = this.ground(s, b); if (at) { [b.tx, b.tz] = at; if (this.depart(b, at[0], world.surface(at[0], at[1], world.terrain(at[0], at[1])), at[1], () => {})) return; } } }
          else if (luck > 0.965 && d < 120) { const seat = this.refuge(b, 12, 70, k => k !== Kind.Low); if (seat && this.toSeat(b, seat)) return; }
        }
      }
      if (b.home === 'flock' && this.hour === 'Abend' && luck > 0.9) { b.act = 'call'; b.wait = 1; }
      if (b.act === 'look') { b.yaw = (rnd() - 0.5) * 2; b.nod = -0.2 + rnd() * 0.25 - b.tilt; } // the head turns with a jerk
    }
    if (b.act === 'walk' || b.act === 'hop') {
      const tx = b.tx - b.x, tz = b.tz - b.z, l = hypot(tx, tz), speed = (b.act === 'hop' ? 1.1 : d < 12 && pace > 0.4 ? 0.72 : 0.34);
      if (l < 0.06) { b.act = 'look'; b.wait = 0.2 + rnd(); } else {
        const off = turnTo(b.face, atan2(tx, tz)); b.face += off * min(1, dt * 7); const go = speed * dt * max(0, cos(off));
        if (b.act === 'hop') { b.hop = (b.hop + dt * 3.1) % 1; } else { b.step += go / 0.17 * PI; stride = 0.047; }
        b.x += sin(b.face) * go; b.z += cos(b.face) * go; if (l < go * 1.5) { b.x = b.tx; b.z = b.tz; }
      }
      tilt = 0.3; nod = -0.3; b.yaw = ease(b.yaw, 0, dt * 6);
    } else if (b.act === 'peck') { const t = sin(b.wait * 9); tilt = -0.34 - 0.05 * t; nod = -0.62 - 0.22 * t; b.yaw = ease(b.yaw, 0.15 * sin(b.dice * 60), dt * 8); }
    else if (b.act === 'call') { const t = max(0, sin(b.wait * 11)); bill = t; tilt = 0.22 - 0.1 * t; nod = 0.12; b.yaw = ease(b.yaw, 0, dt * 8); }
    else if (asleep) { tilt = 0.62; nod = -0.75; b.yaw = ease(b.yaw, b.dice < 0.5 ? 0.8 : -0.8, dt * 3); }
    else nod = b.nod;
    if (b.act !== 'hop' && b.hop) { b.hop += dt * 3.1; if (b.hop >= 1) b.hop = 0; }
    b.stride = ease(b.stride, stride, dt * 8); b.bill = ease(b.bill, bill, dt * 25); b.tilt = ease(b.tilt, tilt, dt * (b.act === 'peck' ? 11 : 6)); b.nod = ease(b.nod, nod, dt * 14);
    if (b.seat) this.sway(b); else if (b.act === 'walk' || b.act === 'hop' || b.near < 40 || !b.y) b.y = world.surface(b.x, b.z, b.y + 0.3);
  }

  /** Branches move in the wind, and whoever sits on them: the same sum as in src/plants.ts. */
  private sway(b: Bird) {
    const { h, i } = b.seat!, q = h.seats, k = i * SEAT; b.x = q[k]; b.y = q[k + 1]; b.z = q[k + 2]; if (q[k + 3] !== Kind.Tree || !plants.wind.value) return;
    const fx = q[k + 4], fz = q[k + 5], high = q[k + 6], kind = floor(q[k + 7] / 1000), n = q[k + 7] % 1000 * 3, p = this.limbs[kind], t = plants.clock.value, a = fx * 0.05 + fz * 0.037, gust = 0.55 + 0.45 * sin(t * 0.37 + a * 0.6), lift = smooth(p[n + 1], 0.2, 1), s = high * 0.011 * lift * lift * gust * (sin(t * 1.15 + a * 7) + 0.6), f = high * 0.004 * lift * gust;
    b.x += 0.8 * s + f * sin(1.7 * t + p[n + 2] * 21 + a); b.y += f * sin(2.3 * t + p[n] * 21 + a); b.z += 0.45 * s + f * sin(1.9 * t + p[n + 1] * 21 + a);
  }

  /** The bell: whoever is near flies up, on roofs only some. */
  bell(at: THREE.Vector3) {
    if (this.hour === 'Nacht') return;
    for (const b of this.birds) if (b.mode === 'sit' && b.fright < 0) { const d = hypot(b.x - at.x, b.y - at.y, b.z - at.z), ground = !b.seat; if (d < (ground ? 20 : 13) && (ground || this.rnd() < 0.5)) { b.fright = 0.08 + d * 0.02 + this.rnd() * 0.5; if (b.home && typeof b.home === 'object' && 'birds' in b.home) b.home.off = 25 + this.rnd() * 25; } }
  }

  // ---- Every frame ----

  update(dt: number, rider: THREE.Vector3, camera: THREE.Camera) {
    if (!this.haunts.size || dt <= 0) return; const { was, rnd } = this, jump = hypot(rider.x - was.x, rider.z - was.z) > 60; this.clock += dt; this.turn++;
    if (jump) { was.vx = was.vz = 0; this.stale = true; } else { was.vx = ease(was.vx, (rider.x - was.x) / dt, dt * 6); was.vz = ease(was.vz, (rider.z - was.z) / dt, dt * 6); } was.x = rider.x; was.z = rider.z;
    const fresh = this.stale; if (fresh) { this.stale = false; for (const b of this.birds) if (b.mode !== 'idle') this.drop(b); for (const h of this.haunts.values()) { h.used.clear(); for (const s of h.spots) s.off = 0; } this.roost = this.roostOf = null; }
    this.gather(fresh); this.populate(fresh); for (const h of this.haunts.values()) for (const s of h.spots) if (s.off > 0) s.off -= dt;
    // Some only fly past, high up. In the evening some of the flock settle and others rise.
    if (FLIES && this.hour !== 'Nacht' && (this.pass -= dt) < 0) { this.pass = 14 + rnd() * 26; this.cross(); }
    if (this.roost && this.hour === 'Abend' && (this.swap -= dt) < 0) {
      this.swap = 0.8 + rnd() * 2.6; const flock = this.birds.filter(b => b.home === 'flock'), b = flock[floor(rnd() * flock.length)], free = this.roost.seats.filter(s => !this.roostOf!.used.has(s)), up = flock.reduce((n, o) => n + (o.mode === 'ring' ? 1 : 0), 0);
      if (b?.mode === 'ring' && up > flock.length * 0.5 && free.length) this.toSeat(b, { h: this.roostOf!, i: free[floor(rnd() * free.length)] });
      else if (b?.mode === 'sit' && up < flock.length * 0.8) { const a = rnd() * TAU, r = this.radius(b); this.depart(b, this.roost.x + sin(a) * r, this.height(b), this.roost.z + cos(a) * r, () => { b.mode = 'ring'; b.vx = sin(b.face) * 7; b.vz = cos(b.face) * 7; }); }
    }
    for (const b of this.birds) if (b.mode === 'fly') this.fly(b, dt); else if (b.mode === 'ring') this.ring(b, dt); else if (b.mode === 'sit') this.sit(b, dt, rider);
    this.voice(dt, camera); this.draw(camera);
  }

  private cross() {
    const { was, rnd } = this, a = rnd() * TAU, side = (rnd() - 0.5) * 110, far = COME + 60, n = 1 + floor(rnd() * 3), s = sin(a), c = cos(a);
    for (let k = 0; k < n; k++) { const b = this.spare(); if (!b) return; const w = side + k * 5 * (rnd() - 0.3), x = was.x - s * (far + k * 7) + c * w, z = was.z - c * (far + k * 7) - s * w, ex = was.x + s * far + c * w, ez = was.z + c * far - s * w, y = this.over(x, z) + 18 + rnd() * 6;
      this.settle(b, x, y, z, a); b.home = 'pass'; b.mode = 'ring'; b.vx = s * 8; b.vz = c * 8; b.open = 1; b.legs = 0; if (!this.depart(b, ex, this.over(ex, ez) + 20, ez, () => this.drop(b), 1)) this.drop(b); }
  }

  private voice(dt: number, camera: THREE.Camera) {
    if (this.hour === 'Nacht' || (this.call -= dt) > 0) return; const { rnd } = this, evening = this.hour === 'Abend' && this.roost; this.call = evening ? 0.5 + rnd() * 2.4 : 5 + rnd() * 13;
    const e = camera.matrixWorld.elements, heard = this.birds.filter(b => b.mode !== 'idle' && b.act !== 'peck').map(b => ({ b, d: hypot(b.x - e[12], b.y - e[13], b.z - e[14]) })).filter(o => o.d < (evening ? 260 : 95)); if (!heard.length) return;
    const { b, d } = heard[floor(rnd() * heard.length)], times = evening ? 1 + floor(rnd() * 2) : 2 + floor(rnd() * 3); if (b.mode === 'sit' && b.act !== 'walk') { b.act = 'call'; b.wait = times * 0.57; }
    this.onCaw(d, ((b.x - e[12]) * e[0] + (b.z - e[14]) * e[2]) / max(1, d), b.rook === 1, times);
  }

  private draw(camera: THREE.Camera) {
    const e = camera.matrixWorld.elements, { m, q, at, size, look } = this, count = this.meshes.map(() => 0); look.set(-e[8], -e[9], -e[10]);
    for (const b of this.birds) {
      if (b.mode === 'idle') continue; const dx = b.x - e[12], dy = b.y - e[13], dz = b.z - e[14], d = hypot(dx, dy, dz); if (d > (b.mode === 'sit' && b.home !== 'flock' ? SEEN : SKY) || (d > 9 && dx * look.x + dy * look.y + dz * look.z < d * 0.2)) continue;
      const l = this.meshes.length - 1 && d < FINE ? 0 : this.meshes.length - 1, mesh = this.meshes[l], n = count[l]++, g = mesh.geometry, wings = g.getAttribute('wings').array, head = g.getAttribute('head').array, more = g.getAttribute('more').array, k = n * 4, puff = b.size * (1 + 0.1 * b.drawn);
      this.e.set(0, b.face, b.bank); m.compose(at.set(b.x, b.y + (b.hop ? 0.09 * sin(b.hop * PI) : 0), b.z), q.setFromEuler(this.e), size.set(puff, b.size, b.size)); m.toArray(mesh.instanceMatrix.array, n * 16);
      wings[k] = b.open; wings[k + 1] = b.phase % TAU; wings[k + 2] = b.beat; wings[k + 3] = b.tilt; head[k] = b.nod; head[k + 1] = b.yaw; head[k + 2] = b.step % TAU; head[k + 3] = b.stride; more[k] = b.legs; more[k + 1] = b.bill; more[k + 2] = b.rook; more[k + 3] = b.drawn;
    }
    this.meshes.forEach((mesh, l) => { const n = count[l]; mesh.count = n; mesh.visible = n > 0; if (!n) return; for (const a of [mesh.instanceMatrix, ...['wings', 'head', 'more'].map(k => mesh.geometry.getAttribute(k) as THREE.InstancedBufferAttribute)]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } });
  }
}
