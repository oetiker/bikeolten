/**
 * Traffic lights. Where they stand, which streams there are and when each has green comes from signals.json (tools/signals.py); the state follows
 * from the clock alone, nothing is stored. Cars, cyclists and people on foot ask here whether they may go; the posts look for the kerb themselves
 * as soon as the ground is there. An installation whose streets are not in the world is left out: there everything is as without lights.
 */
import * as THREE from 'three';
import { device, once } from './device';
import type { GiveWay, Mover } from './giveway';
import { approaches, middle, turning } from './lanes';
import DATA from './signals.json';
import type { Road, World } from './world';

const { abs, floor, hypot, max, min, sqrt } = Math;
/** Red, amber, green, and red with amber just before green. */
export const RED = 0, AMBER = 1, GREEN = 2, READY = 3;
const YELLOW = 3, SOON = 1; // seconds of amber, and of red with amber

/** When something has green, seconds of the cycle, and what it shows now. */
interface Light { at: Place; from: number; to: number; now: number }
/**
 * An approach: the middle of the street at the stop line, the direction of travel, half the width of the carriageway; for every lane its arrows and its light. Lanes that always have
 * green together share one; the approach itself has that of straight on. `heads`: the different lights from the left, each with the arrows of its lanes.
 */
interface Stop extends Light { x: number; y: number; z: number; dx: number; dz: number; half: number; turns: string[]; lanes: Light[]; heads: { of: Light; turns: string }[]; key: [number, number] }
/** A crossing: its middle, the direction of the street, half its length; `clear`: seconds after green until cars may come. */
export interface Walk { x: number; y: number; z: number; dx: number; dz: number; half: number; at: Place; from: number; to: number; clear: number; now: number }
interface Place { x: number; z: number; r: number; look: string; cycle: number; shift: number; stops: Stop[]; walks: Walk[]; lights: Light[]; done: boolean }
/** What a car has before it: the next stop line, metres along its lane (`line`: that of the whole approach, it may lie further on); whether it has to wait there; the one it has passed last. */
interface Next { stop: Stop | null; light: Light | null; s: number; line: number; hold: boolean; age: number; done: Stop | null }

/** Said to whoever rides over red: a wink, never a penalty. */
const REMARKS: [string, string][] = [
  ['Das war jetzt eher dunkelorange, oder?', 'Die Ampel hat es gesehen. Sie sagt es nicht weiter.'],
  ['Rot ist auch eine schöne Farbe.', 'Man darf sie ruhig etwas länger anschauen.'],
  ['Olten läuft nicht davon.', 'Auch nicht während einer Rotphase.'],
  ['Hoppla, das war Rot!', 'Die nächste Ampel freut sich auf deinen Besuch.'],
  ['Sportlich!', 'Beim nächsten Rot gibt es eine Pause gratis.'],
  ['Kurz verschnaufen wäre erlaubt gewesen.', 'Die Beine hätten merci gesagt.'],
  ['Die Ampel meinte eigentlich dich.', 'Sie ist nicht nachtragend.'],
  ['Rot, Gelb, Grün.', 'Die Reihenfolge ist Geschmackssache. Fast.'],
];
const PAUSE = 60; // seconds between two remarks

export class Signals {
  readonly group = new THREE.Group();
  readonly places: Place[] = [];
  /** Somebody rides over red. */
  onRemark: (title: string, text: string) => void = () => {};
  /** Whether a place is part of a carriageway, see crossing.ts. Streets without cars do not count there; the posts keep off all asphalt. */
  lane: (x: number, y: number, z: number) => boolean = () => false;
  private clock = 0; private next: Next[] = []; private spot = { x: 0, y: 0, z: 0 }; private me = { x: 1e9, z: 0 }; private over: { stop: Stop; reds: Light[] } | null = null; private quiet = 0; private off = 0; private line = floor(Math.random() * REMARKS.length);
  private posts: Posts;

  constructor(private world: World, private cars: (Mover & { on: boolean })[], private giveway: GiveWay, sizes: number[], isCar: (kind: string) => boolean) {
    for (const d of DATA) {
      const at: Place = { x: d.x, z: d.z, r: 0, look: d.look, cycle: d.cycle, shift: d.shift, stops: [], walks: [], lights: [], done: false }, near = this.around([...d.stops, ...d.walks] as unknown as [number, number][], isCar), snap = (x: number, z: number, dx: number, dz: number) => this.snap(x, z, dx, dz, near);
      for (const [x, z, dx, dz, from, to, turns, own] of d.stops as [number, number, number, number, number, number, string, [number, number][]?][]) {
        const q = snap(x, z, dx, dz); if (!q) continue; const s: Stop = { ...q, turns: turns.split('|'), lanes: [], heads: [], at, from, to, now: RED, key: [x, z] }; at.stops.push(s); at.lights.push(s);
        s.turns.forEach((t, i) => {
          const [a, b] = own?.[i] ?? [from, to]; let h = s.heads.find(h => h.of.from === a && h.of.to === b); if (!h) { h = { of: a === from && b === to ? s : { at, from: a, to: b, now: RED }, turns: '' }; s.heads.push(h); if (h.of !== s) at.lights.push(h.of); }
          s.lanes.push(h.of); h.turns = ['l', 't', 'r'].filter(c => (h.turns + t).includes(c)).join('');
        });
      }
      for (const [x, z, dx, dz, from, to, clear] of d.walks) { const q = snap(x, z, dx, dz); if (q) at.walks.push({ ...q, at, from, to, clear, now: RED }); }
      if (!at.stops.length) continue;
      for (const s of at.stops) at.r = max(at.r, hypot(s.x - at.x, s.z - at.z)); this.places.push(at);
    }
    for (let i = 0; i < cars.length; i++) this.next.push({ stop: null, light: null, s: 0, line: 0, hold: false, age: i % 8, done: null });
    this.sizes = sizes; this.posts = new Posts(world, this.places, (x, y, z) => world.asphalt(x, z) || this.lane(x, y, z)); this.group.add(this.posts.group); this.tick(0);
  }
  private sizes: number[];

  /** The pieces of the streets for cars that pass within 5 m of the box around some points, in their order: `snap` would go through the whole town for each point. */
  private around(points: [x: number, z: number, ...unknown[]][], isCar: (kind: string) => boolean): [r: Road, i: number][] {
    const xs = points.map(p => p[0]), zs = points.map(p => p[1]), x0 = min(...xs) - 5, x1 = max(...xs) + 5, z0 = min(...zs) - 5, z1 = max(...zs) + 5, out: [Road, number][] = [];
    for (const r of this.world.data.roads) if (isCar(r.k) || r.k === 'service' || r.k === 'living_street') for (let i = 0, { p } = r; i + 5 < p.length; i += 3)
      if (min(p[i], p[i + 3]) <= x1 && max(p[i], p[i + 3]) >= x0 && min(p[i + 2], p[i + 5]) <= z1 && max(p[i + 2], p[i + 5]) >= z0) out.push([r, i]);
    return out;
  }

  /** The nearest street for cars in that direction, of the pieces `near`; null where there is none. */
  private snap(x: number, z: number, dx: number, dz: number, near: [r: Road, i: number][]) {
    let best = 5, out: { x: number; y: number; z: number; dx: number; dz: number; half: number } | null = null;
    for (const [r, i] of near) {
      const { p } = r; if (abs(p[i] - x) > 80 && abs(p[i + 3] - x) > 80) continue; const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l = hypot(ex, ez); if (l < 0.01) continue; const dot = (ex * dx + ez * dz) / l; if (abs(dot) < 0.8) continue;
      const t = max(0, min(1, ((x - p[i]) * ex + (z - p[i + 2]) * ez) / (l * l))), d = hypot(p[i] + ex * t - x, p[i + 2] + ez * t - z); if (d >= best) continue; best = d; const s = dot < 0 ? -1 : 1;
      out = { x: p[i] + ex * t, y: p[i + 1] + (p[i + 4] - p[i + 1]) * t, z: p[i + 2] + ez * t, dx: ex / l * s, dz: ez / l * s, half: (r.wide[i / 3] * (1 - t) + r.wide[i / 3 + 1] * t) / 2 };
    }
    return out;
  }

  /** Seconds since the last green began. */
  private since(s: { at: Place; from: number }) { const c = s.at.cycle; return (((this.clock + s.at.shift - s.from) % c) + c) % c; }
  private tick(dt: number) {
    this.clock += dt;
    for (const p of this.places) {
      for (const s of p.lights) { const u = this.since(s), g = s.to - s.from; s.now = u < g ? GREEN : u < g + YELLOW ? AMBER : u > p.cycle - SOON ? READY : RED; }
      for (const w of p.walks) w.now = this.since(w) < w.to - w.from ? GREEN : RED;
    }
  }

  /** Before the cars move: what the lights mean for each of them. */
  update(dt: number, rider: { x: number; y: number; z: number }) {
    this.tick(dt); const { cars, giveway, next } = this;
    cars.forEach((c, i) => {
      const n = next[i]; giveway.halt[i] = 1e9; if (!c.on) { n.stop = n.done = null; n.hold = false; return; }
      const front = c.lane.s + this.sizes[i]; if (n.stop && front > n.s + 0.3) { n.done = n.stop; n.stop = null; } // over the line
      if (n.done && front > n.line + 6) n.done = null;
      if (!n.stop && ++n.age % 8 === 0) this.find(c, n, front); const { stop } = n; if (!stop || !n.light) { n.hold = false; return; }
      const d = n.s - front, v = c.speed, { now } = n.light; n.hold = now === GREEN ? d < 14 && this.jammed(i, n) : now === AMBER ? n.hold || d > v * v / 8 : true;
      if (n.hold) giveway.halt[i] = n.s;
    });
    this.watch(dt, rider); this.posts.update(rider);
  }
  /** Forgets the line a car was coming to. */
  reset(i: number) { this.next[i].stop = this.next[i].done = null; this.next[i].hold = false; }

  /** Looks along the way of a car for the next stop line. */
  private find(c: Mover, n: Next, front: number) {
    const { spot } = this, { lane } = c;
    for (const p of this.places) {
      if (hypot(p.x - c.x, p.z - c.z) > p.r + 50) continue; const far = min(front + 42, lane.end - 0.5); lane.point(front - lane.s, spot); const was = p.stops.map(s => (spot.x - s.x) * s.dx + (spot.z - s.z) * s.dz);
      for (let s = front + 1; s <= far && !(n.stop && s > n.line + 1); s++) {
        lane.point(s - lane.s, spot);
        for (let k = 0; k < was.length; k++) {
          const q = p.stops[k], a = (spot.x - q.x) * q.dx + (spot.z - q.z) * q.dz, b = (spot.z - q.z) * q.dx - (spot.x - q.x) * q.dz; // before the line, and to the right of the middle
          if (q !== n.done && was[k] < 0 && a >= 0 && a - was[k] > 0.5 && b > -3.5 && b < q.half + 2 && abs(spot.y - q.y) < 2.5 && (!n.stop || s - a < n.line)) { const g = lane.gate(...q.key); n.stop = q; n.light = (g && q.lanes[g.track]) ?? q; n.line = s - a; n.s = n.line - (g?.at.tracks[g.track].back ?? 1); }
          was[k] = a;
        }
      }
    }
  }

  /** Whether somebody stands where a car would have to stop within the junction. */
  private jammed(i: number, n: Next) {
    const { cars, spot } = this, c = cars[i], { at } = n.stop!, room = 2 * this.sizes[i] + 2.5; let over = n.line + 6; // the end of the junction on its way
    for (; over < c.lane.end; over++) { c.lane.point(over - c.lane.s, spot); if (hypot(spot.x - at.x, spot.z - at.z) > at.r + 2) break; }
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j]; if (j === i || !o.on || o.speed > 1 || abs(o.x - c.x) > 75 || abs(o.z - c.z) > 75 || abs(o.y - c.y) > 3) continue;
      for (let s = n.s + 1; s < min(over + room + this.sizes[j], c.lane.end); s += 1.5) { c.lane.point(s - c.lane.s, spot); if (hypot(spot.x - o.x, spot.z - o.z) < 1.6) { if (this.next[j].stop === n.stop) break; return true; } }
    }
    return false;
  }

  /** How fast car `i` may go for the sake of the lights. */
  brake(i: number) { const n = this.next[i], c = this.cars[i]; return n.hold ? sqrt(2 * 3 * max(0, n.s - c.lane.s - this.sizes[i] - 0.8)) : 99; }
  /** Whether a car stands or drives before a red light: whoever is behind a bike there does not go round it. */
  waits(i: number) { const n = this.next[i]; return n.stop !== null && n.light!.now !== GREEN; }

  /** The light for a turn (l, t, r) at an approach: that of the lanes with this arrow; without one that of the outermost lane on that side. */
  private light(s: Stop, turn: string): Light { const i = s.turns.findIndex(t => t.includes(turn)); return s.lanes[i >= 0 ? i : turn === 'l' ? 0 : s.lanes.length - 1]; }

  /** Metres until a cyclist comes to a stop line where it has to wait; `route`: where it rides from its point `i` on, for the light of its turn. */
  readonly ahead = (x: number, y: number, z: number, dx: number, dz: number, v: number, route: readonly { x: number; z: number; dx: number; dz: number }[], i: number): number => {
    for (const p of this.places) {
      if (abs(p.x - x) > p.r + 30 || abs(p.z - z) > p.r + 30) continue;
      for (const s of p.stops) {
        if (s.heads.length < 2 && s.now === GREEN) continue; const rx = x - s.x, rz = z - s.z, a = -(rx * s.dx + rz * s.dz), b = rz * s.dx - rx * s.dz; if (a < 0.2 || a > 25 || b < (s.heads.length < 2 ? -2.5 : -s.half - 1) || b > s.half + 1.2 || abs(s.y - y) > 2.5 || dx * s.dx + dz * s.dz < 0.6) continue;
        const { now } = s.heads.length < 2 ? s : this.light(s, this.leaves(s, route, i)); if (now === GREEN || a < v * v / (now === AMBER ? 5 : 9)) continue; return a;
      }
    }
    return Infinity;
  };
  /** Where lanes have lights of their own nobody may wait before red in a lane that has green: how far to the right of its route a cyclist has to ride for the lane of its turn; 0 where it stays at the edge. */
  readonly beside = (x: number, y: number, z: number, dx: number, dz: number, route: readonly { x: number; z: number; dx: number; dz: number }[], i: number): number => {
    for (const p of this.places) {
      if (abs(p.x - x) > p.r + 40 || abs(p.z - z) > p.r + 40) continue;
      for (const s of p.stops) {
        if (s.heads.length < 2) continue; const rx = x - s.x, rz = z - s.z, a = -(rx * s.dx + rz * s.dz), b = rz * s.dx - rx * s.dz; if (a < 0 || a > 36 || abs(b) > s.half + 2 || abs(s.y - y) > 2.5 || dx * s.dx + dz * s.dz < 0.6) continue;
        const turn = this.leaves(s, route, i), of = this.light(s, turn), n = s.lanes.lastIndexOf(of), t = approaches.find(q => q.x === s.key[0] && q.z === s.key[1])?.tracks[n]; if (!t || n === s.lanes.length - 1) return 0;
        const m = this.spot, q = route[i]; middle(t, a, m); return (m.z - q.z) * q.dx - (m.x - q.x) * q.dz + 0.6;
      }
    }
    return 0;
  };
  /** Which turn a route takes at the junction behind a stop line. */
  private leaves(s: Stop, route: readonly { x: number; z: number; dx: number; dz: number }[], i: number) {
    for (; i < route.length - 1; i++) { const p = route[i]; if ((p.x - s.x) * s.dx + (p.z - s.z) * s.dz > 3 && hypot(p.x - s.at.x, p.z - s.at.z) > s.at.r + 1) break; }
    const p = route[i]; return turning(s.dx, s.dz, p.dx, p.dz);
  }

  /** The crossing with lights that somebody uses who walks from (ax, az) to (bx, bz); null if there is none. */
  walk(ax: number, az: number, bx: number, bz: number): Walk | null {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, l = hypot(bx - ax, bz - az) || 1;
    for (const p of this.places) if (abs(p.x - mx) < p.r + 20 && abs(p.z - mz) < p.r + 20) for (const w of p.walks) {
      const rx = mx - w.x, rz = mz - w.z; if (abs(rx * w.dx + rz * w.dz) < 4.5 && abs(rz * w.dx - rx * w.dz) < w.half + 2 && abs((bx - ax) * w.dx + (bz - az) * w.dz) / l < 0.7) return w;
    }
    return null;
  }
  /** Whether one may start to walk, or walk on from an island: then it is enough to get across before the cars come. */
  free(w: Walk, seconds: number, island: boolean) { const left = w.to - w.from - this.since(w); return left > 0 ? left + w.clear > seconds : island && left + w.clear > seconds; }

  /**
   * Whether the rider goes over red into the junction, on the carriageway. Where all lanes have red that is clear as soon as one is well within it; where only some
   * have it, the turn decides, and that is known when one leaves the junction. Whoever gets off or waits in the middle, to turn left in two steps say, hears nothing.
   */
  private watch(dt: number, r: { x: number; y: number; z: number }) {
    const { me, world } = this, road = () => world.asphalt(r.x, r.z) || this.lane(r.x, r.y, r.z), gx = r.x - me.x, gz = r.z - me.z, go = hypot(gx, gz); me.x = r.x; me.z = r.z; this.quiet = max(0, this.quiet - dt); if (go > 3 || dt <= 0) { this.over = null; return; }
    const red = (l: Light) => l.now === RED && this.since(l) >= l.to - l.from + YELLOW + 0.4;
    if (this.over) { // on a cycle track to the right or back onto the pavement: that was nothing
      const { stop: s, reds } = this.over, a = (r.x - s.x) * s.dx + (r.z - s.z) * s.dz, b = (r.z - s.z) * s.dx - (r.x - s.x) * s.dz, all = reds.length === s.heads.length; this.off = road() ? 0 : this.off + go;
      if (a < -1 || this.off > 1.5 || (all && b > s.half + 1)) { this.over = null; return; }
      if (!all && go / dt < 0.8 && a > 2) { this.over = null; return; }
      if (all ? a > min(12, s.at.r * 0.7) : hypot(r.x - s.at.x, r.z - s.at.z) > s.at.r + 1 && a > 3) {
        this.over = null; const bend = (k: number) => this.light(s, turning(s.dx, s.dz, gx - gz * k, gz + gx * k)); if (!all && !(reds.includes(bend(0.2)) && reds.includes(bend(-0.2)))) return; // between two turns: not clear
        this.quiet = PAUSE; const t = REMARKS[this.line++ % REMARKS.length]; this.onRemark(t[0], t[1]);
      }
      return;
    }
    if (this.quiet || go / dt < 1.4) return;
    for (const p of this.places) if (abs(p.x - r.x) < p.r + 5 && abs(p.z - r.z) < p.r + 5) for (const s of p.stops) {
      const reds = s.heads.map(h => h.of).filter(red); if (!reds.length) continue; const a = (r.x - s.x) * s.dx + (r.z - s.z) * s.dz, b = (r.z - s.z) * s.dx - (r.x - s.x) * s.dz, was = a - gx * s.dx - gz * s.dz;
      if (was < 0 && a >= 0 && gx * s.dx + gz * s.dz > 0.6 * go && b > -1 && b < s.half + 0.3 && abs(s.y - r.y) < 2 && road()) { this.over = { stop: s, reds }; this.off = 0; return; }
    }
  }

  /** The posts of a square whose ground has come. */
  look() { this.posts.look(); }
}

/** A box of a post: middle, size, colour, direction. */
type Box = [x: number, y: number, z: number, w: number, h: number, d: number, color: number, turn: number];
/** A lamp or a plate: middle, size, direction, what it shows; `of`: the light it follows, `when`: the states in which it is lit. */
interface Face { x: number; y: number; z: number; w: number; turn: number; hue: number; sign: number; of: { now: number } | null; when: number }
const GREY = 0x9aa1a4, BLACK = 0x15181a, WHITE = 0xe9ebea, HOT = 0xf0b400;
const REDS = 1 << RED | 1 << READY, AMBERS = 1 << AMBER | 1 << READY, GREENS = 1 << GREEN;
const DISC = 0, UP = 1, LEFT = 2, RIGHT = 3, STAND = 4, STEP = 5, BIKE = 6, HALT = 7, GO = 8, NOLEFT = 9, SIGNS = 10;
const ARROW: Record<string, number> = { l: LEFT, t: UP, r: RIGHT };

/** Everything that stands: one box and one square, many times over. */
class Posts {
  readonly group = new THREE.Group();
  /** Where the posts are, for the tests. */
  readonly feet: { x: number; y: number; z: number; what: string }[] = [];
  private boxes: Box[][] = []; private faces: Face[][] = []; private near: number[] = []; private at = { x: 1e9, z: 0 }; private shown: Face[] = [];
  private box: THREE.InstancedMesh; private face: THREE.InstancedMesh; private state: THREE.InstancedBufferAttribute; private lit: Uint8Array = new Uint8Array(0); private m = new THREE.Matrix4(); private c = new THREE.Color();

  constructor(private world: World, private places: Place[], private lane: (x: number, y: number, z: number) => boolean) {
    this.box = this.boxMesh(16); this.state = null!; this.face = this.faceMesh(16);
  }
  private boxMesh(n: number) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 }), n); m.setColorAt(0, this.c.set(GREY)); return this.put(m, true); }
  private put(m: THREE.InstancedMesh, shadow: boolean) { m.count = 0; m.visible = false; m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(); m.castShadow = shadow; m.receiveShadow = shadow; this.group.add(m); return m; }
  private faceMesh(n: number) {
    const g = new THREE.PlaneGeometry(1, 1); this.state = new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4); this.state.setUsage(THREE.DynamicDrawUsage); g.setAttribute('state', this.state);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.5, map: signs() });
    m.onBeforeCompile = s => {
      // state: colour (0 red, 1 amber, 2 green, 3 white, 4 a plate), what it shows, lit or not. Far away a lamp that is lit grows, so that it can still be seen.
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 state;\nvarying vec4 vState;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vState = state; float away = length((modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz); transformed.xy *= 1. + state.z * clamp(away / 60. - 1., 0., 2.2);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vState;').replace('#include <map_fragment>', `
        vec2 q = vMapUv - .5; vec4 sign = texture2D(map, vec2((vState.y + clamp(vMapUv.x, .02, .98)) / ${SIGNS}., vMapUv.y));
        bool plate = vState.x > 3.5; if (plate ? sign.a < .5 : dot(q, q) > .25) discard;
        vec3 hue = vState.x < .5 ? vec3(1., .05, .03) : vState.x < 1.5 ? vec3(1., .5, .02) : vState.x < 2.5 ? vec3(.03, 1., .42) : vec3(1.);
        float shape = vState.y < .5 ? 1. : 1. - sign.r; diffuseColor.rgb = plate ? sign.rgb : hue * .035 * (.4 + shape);`)
        .replace('#include <emissivemap_fragment>', 'if (!plate) totalEmissiveRadiance += hue * shape * vState.z * 2.2;');
    };
    return this.put(new THREE.InstancedMesh(g, m, n), false);
  }

  /** Builds what has its ground by now. */
  look() {
    const { world } = this; this.places.forEach((p, i) => {
      if (p.done || !world.ready(p.x, p.z) || ![...p.stops, ...p.walks].every(s => [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]].every(([a, b]) => world.ready(s.x + a, s.z + b)))) return;
      p.done = true; this.boxes[i] = []; this.faces[i] = []; this.build(p, this.boxes[i], this.faces[i]); this.at.x = 1e9;
    });
  }

  /** Height of the ground beside a street. */
  private ground(x: number, y: number, z: number) { return this.world.surface(x, z, y + 0.5); }

  /** The edge of the carriageway beside a stop line or crossing, `along` metres on in the direction of travel, to the right (1) or left (-1): the first good place. */
  private kerb(s: Stop | Walk, along: number, side: number, back = 0.5): { x: number; y: number; z: number } {
    // Beyond the islands between the lanes, if there is anything there.
    for (const far of [max(1, s.half - 2.8), 1]) for (const a of [0, 0.8, -0.8, 1.6, -1.6, 2.6, -2.6]) {
      const at = (o: number) => ({ x: s.x + s.dx * (along + a) - s.dz * o * side, z: s.z + s.dz * (along + a) + s.dx * o * side });
      for (let o = far; o < s.half + 7; o += 0.25) { const e = at(o), f = at(o + 0.7); if (this.lane(e.x, s.y, e.z) || this.lane(f.x, s.y, f.z)) continue; const g = at(o + back), y = this.ground(g.x, s.y, g.z); if (abs(y - s.y) < 0.6 && !this.world.blocked(g.x, g.z) && !this.lane(g.x, s.y, g.z)) return { ...g, y }; break; }
    }
    const x = s.x + s.dx * along - s.dz * (s.half + 0.4) * side, z = s.z + s.dz * along + s.dx * (s.half + 0.4) * side; return { x, y: this.ground(x, s.y, z), z };
  }

  private build(p: Place, boxes: Box[], faces: Face[]) {
    const posts: { x: number; z: number; y: number }[] = [];
    /** Puts boxes and faces at a place, u metres to the right as one looks at it from the front, v up, f to the front. */
    const at = (o: { x: number; y: number; z: number }, dx: number, dz: number) => { // (dx, dz): where it looks
      const turn = Math.atan2(dx, dz), P = (u: number, f: number) => [o.x + dz * u + dx * f, o.z - dx * u + dz * f];
      return { box: (u: number, v: number, f: number, w: number, h: number, d: number, c: number) => { const [x, z] = P(u, f); boxes.push([x, o.y + v, z, w, h, d, c, turn]); },
        face: (u: number, v: number, f: number, w: number, hue: number, sign: number, of: Face['of'], when: number) => { const [x, z] = P(u, f); faces.push({ x, y: o.y + v, z, w, turn, hue, sign, of, when }); } };
    };
    type Kit = ReturnType<typeof at>;
    const post = (o: { x: number; y: number; z: number }, h: number, w: number, what: string) => { boxes.push([o.x, o.y + h / 2, o.z, w, h, w, GREY, 0]); posts.push(o); this.feet.push({ ...o, what }); };
    /** Three lamps on a black board with a white rim; below it a plate with an arrow. */
    const head = (k: Kit, u: number, v: number, f: number, size: number, of: Light, plate: string) => {
      const w = 0.42 * size, h = 1.06 * size, l = 0.3 * size; k.box(u, v, f, w, h, 0.05, WHITE); k.box(u, v, f + 0.012, w * 0.88, h * 0.95, 0.05, BLACK); k.box(u, v, f - 0.09, w * 0.6, h * 0.85, 0.16, BLACK);
      ([[0, REDS], [1, AMBERS], [2, GREENS]] as const).forEach(([c, when], n) => { const y = v + (1 - n) * l * 1.06, arrow = plate.length === 1 ? ARROW[plate] : DISC; k.face(u, y, f + 0.05, l * 0.8, c, c === 1 ? DISC : arrow, of, when); k.box(u, y + l * 0.43, f + 0.09, l * 0.8, 0.015, 0.14, BLACK); });
      if (plate) { const y = v - h / 2 - 0.17 * size; k.box(u, y, f, 0.34 * size, 0.32 * size, 0.03, WHITE); [...plate].forEach((c, n) => k.face(u + (n - (plate.length - 1) / 2) * 0.15 * size, y, f + 0.03, (plate.length > 1 ? 0.17 : 0.27) * size, 4, ARROW[c], null, 0)); }
    };
    const small = (k: Kit, u: number, v: number, of: { now: number }, lamps: [hue: number, sign: number, when: number][], size = 0.13) => { const h = lamps.length * size * 1.25 + 0.05; k.box(u, v, 0.1, size * 1.6, h, 0.16, BLACK); lamps.forEach(([c, s, when], n) => k.face(u, v + ((lamps.length - 1) / 2 - n) * size * 1.25, 0.19, size * 1.15, c, s, of, when)); };
    const button = (k: Kit) => k.box(0, 1.05, 0.1, 0.11, 0.2, 0.08, HOT);

    for (const s of p.stops) {
      const { turns, lanes, heads } = s, n = turns.length, apart = heads.length > 1, final = apart ? heads[heads.length - 1].turns : turns[n - 1], zebra = min(14, ...p.walks.map(w => { const a = (w.x - s.x) * s.dx + (w.z - s.z) * s.dz, b = abs((w.z - s.z) * s.dx - (w.x - s.x) * s.dz); return a > 0 && a < 12 && b < 5 ? a : 99; })), arms = p.look === 'arms' && n > 1;
      const foot = this.kerb(s, arms && zebra < 13 ? zebra + 2.8 : 0.5, 1), k = at(foot, -s.dx, -s.dz);
      const off = (o: { x: number; z: number }) => (o.z - s.z) * s.dx - (o.x - s.x) * s.dz; // to the right of the middle
      if (arms) {
        // As at the City-Kreuzung: a square post behind the zebra, a long arm, one head above each lane, one at eye height, small ones for bus and bicycle.
        const right = off(foot), high = 5.6, wide = min(3.2, (right - 0.6) / n), over = turns.map((_, i) => 0.6 + wide * (n - i - 0.5)), end = over[0] + 0.5;
        // Seen from the front the lanes lie to the left of the post; two lanes for the same way share a head.
        post(foot, high + 0.1, 0.2, 'arm'); k.box(-end / 2, high, 0, end, 0.18, 0.16, GREY);
        turns.forEach((t, i) => { if (i < n - 1 || n < 3) head(k, -over[i], high + 0.35, 0.16, 1.3, lanes[i], t || 't'); });
        if (n > 1 && !turns.some(t => t.includes('l'))) { const u = -(over[0] + over[1]) / 2; k.box(u, high, 0.1, 0.1, 0.5, 0.04, GREY); k.face(u, high, 0.14, 0.72, 4, NOLEFT, null, 0); }
        head(k, 0, 3, 0.18, 1, lanes[n - 1], turns[n - 1] || 't'); small(k, 0.38, 2.75, s, [[3, HALT, REDS | 1 << AMBER], [3, GO, GREENS]], 0.2); button(k);
        // One for the bicycles of each light, side by side in the order of the lanes, below it an arrow.
        (apart ? heads : [{ of: s, turns: final.slice(-1) || 't' }]).forEach((h, i, all) => {
          const u = -0.25 * (all.length - 1 - i), l = h.turns.length; small(k, u, 1.75, h.of, [[0, BIKE, REDS], [1, BIKE, AMBERS], [2, BIKE, GREENS]]);
          k.box(u, 1.42, 0.12, 0.16 + 0.06 * (l - 1), 0.14, 0.02, WHITE); [...h.turns].forEach((c, j) => k.face(u + (j - (l - 1) / 2) * 0.1, 1.42, 0.14, 0.12, 4, ARROW[c], null, 0));
        });
        continue;
      }
      // Where lanes have lights of their own every head shows its arrow, and all of them hang beside each other on the right, where bicycles ride.
      const plate = p.look === 'plates' || apart, tall = plate ? 3.2 : 2.75; post(foot, plate ? 3.9 : 3.3, 0.11, 'post'); head(k, 0, tall, 0.13, 1, apart ? heads[heads.length - 1].of : s, plate ? final : '');
      heads.slice(0, -1).reverse().forEach((h, i) => { const u = -0.5 * (i + 1); head(k, u, tall, 0.13, 1, h.of, h.turns); k.box(u + 0.25, tall + 0.3, 0, 0.5, 0.05, 0.05, GREY); });
      if (p.look === 'plates') small(k, 0.4, 3.3, s, [[3, HALT, REDS | 1 << AMBER], [3, GO, GREENS]], 0.18);
      if (n < 2) continue;
      // Islands to the left of the lanes and between them carry more of them; between the lanes one for each side.
      const islands: { x: number; y: number; z: number; o: number }[] = [];
      for (const a of [0.5, 2, 3.5, 5, -1, 7]) for (let o = -3.5, from = NaN; o < s.half - 2.5; o += 0.25) {
        const x = s.x + s.dx * a - s.dz * o, z = s.z + s.dz * a + s.dx * o; if (!this.lane(x, s.y, z)) { if (from !== from) from = o; continue; } if (from !== from) continue;
        const m = (from + o - 0.25) / 2, wide = o - 0.25 - from; from = NaN; if (wide < 0.7 || islands.some(i => abs(i.o - m) < 3)) continue; const i = { x: s.x + s.dx * a - s.dz * m, y: 0, z: s.z + s.dz * a + s.dx * m, o: m }; i.y = this.ground(i.x, s.y, i.z); if (abs(i.y - s.y) < 0.6 && !this.world.blocked(i.x, i.z)) islands.push(i);
      }
      islands.sort((a, b) => a.o - b.o).slice(0, 2).forEach((i, m, all) => {
        const q = at(i, -s.dx, -s.dz); post(i, plate ? 3.9 : 3.3, 0.11, 'island');
        if (plate && m === all.length - 1) { head(q, -0.24, tall, 0.13, 1, lanes[0], apart ? heads[0].turns : turns[0]); head(q, 0.24, tall, 0.13, 1, lanes[n - 1], final); } else head(q, 0, tall, 0.13, 1, lanes[0], !plate ? '' : apart ? heads[0].turns : turns[0]);
      });
    }
    for (const w of p.walks) for (const side of [1, -1]) {
      const o = this.kerb(w, 2.6 * ((p.x - w.x) * w.dx + (p.z - w.z) * w.dz > 0 ? -1 : 1), side, 0.45), old = posts.find(q => hypot(q.x - o.x, q.z - o.z) < 1.6), foot = old ?? o, to = side; // looks over the street
      if (!old) post(foot, 2.7, 0.1, 'walk'); const k = at(foot, w.dz * to, -w.dx * to); small(k, 0, 2.3, w, [[0, STAND, REDS], [2, STEP, GREENS]], 0.2); button(k);
    }
  }

  /** What is near is put into the lists when the rider has moved on a little; lamps change with their lights. */
  update(rider: { x: number; z: number }) {
    if (hypot(rider.x - this.at.x, rider.z - this.at.z) > 40) {
      this.at.x = rider.x; this.at.z = rider.z; const reach = device.kind === 'full' ? 520 : 330, near = this.places.map((_, i) => i).filter(i => this.places[i].done && hypot(this.places[i].x - rider.x, this.places[i].z - rider.z) < reach);
      if (near.join() !== this.near.join() || !this.lit.length) { this.near = near; this.fill(); }
    }
    let changed = false; const a = this.state.array; this.shown.forEach((f, i) => { const on = f.of && f.when >> f.of.now & 1 ? 1 : 0; if (this.lit[i] !== on) { this.lit[i] = on; a[i * 4 + 2] = on; changed = true; } }); if (changed) this.state.needsUpdate = true;
  }

  private fill() {
    const boxes = this.near.flatMap(i => this.boxes[i]), faces = this.shown = this.near.flatMap(i => this.faces[i]), { m } = this, q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    if (boxes.length > this.box.instanceMatrix.count) { const old = this.box; this.box = this.boxMesh(boxes.length + 40); this.drop(old); }
    if (faces.length > this.face.instanceMatrix.count) { const old = this.face; this.face = this.faceMesh(faces.length + 40); this.drop(old); }
    boxes.forEach(([x, y, z, w, h, d, c, turn], i) => { this.box.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, turn), s.set(w, h, d))); this.box.setColorAt(i, this.c.set(c)); });
    faces.forEach((f, i) => { this.face.setMatrixAt(i, m.compose(p.set(f.x, f.y, f.z), q.setFromAxisAngle(up, f.turn), s.set(f.w, f.w, 1))); (this.state.array as Uint8Array).set([f.hue, f.sign, 0, 0], i * 4); });
    this.lit = new Uint8Array(faces.length); for (const o of [this.box, this.face]) { o.count = o === this.box ? boxes.length : faces.length; o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; } this.box.instanceColor!.needsUpdate = true; this.state.needsUpdate = true;
  }
  private drop(m: THREE.InstancedMesh) { this.group.remove(m); m.dispose(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
}

let sheet: THREE.Texture | null = null;
/** The pictures on lamps and plates, side by side: black on white; nothing where there is no plate. */
function signs(): THREE.Texture {
  if (sheet) return sheet; const S = 64, c = document.createElement('canvas'); c.width = S * SIGNS; c.height = S; const g = c.getContext('2d')!; g.lineCap = 'butt'; g.lineJoin = 'miter';
  const cell = (n: number, draw: () => void, disc = false) => { g.save(); g.translate(n * S + S / 2, S / 2); g.fillStyle = '#fff'; if (disc) { g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); } else g.fillRect(-32, -32, 64, 64); g.fillStyle = g.strokeStyle = '#000'; draw(); g.restore(); };
  const arrow = () => { g.lineWidth = 7; g.beginPath(); g.moveTo(0, 22); g.lineTo(0, -16); g.moveTo(-15, -3); g.lineTo(0, -19); g.lineTo(15, -3); g.stroke(); };
  const line = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }, dot = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  cell(DISC, () => {}); cell(UP, arrow); cell(LEFT, () => { g.rotate(-Math.PI / 2); arrow(); }); cell(RIGHT, () => { g.rotate(Math.PI / 2); arrow(); });
  cell(STAND, () => { dot(0, -20, 6); line(12, 0, -12, 0, 6); line(5, -4, 4, -4, 26); line(5, 4, 4, 4, 26); line(4, -8, -11, -9, 6); line(4, 8, -11, 9, 6); });
  cell(STEP, () => { dot(2, -21, 6); line(10, 1, -13, -1, 5); line(5, 0, 3, 8, 13, 10, 25); line(5, -2, 3, -4, 14, -13, 24); line(4, 3, -10, 12, 0); line(4, -2, -10, -10, 1); });
  cell(BIKE, () => { for (const x of [-14, 14]) { g.lineWidth = 4; g.beginPath(); g.arc(x, 8, 10, 0, 7); g.stroke(); } line(4, -14, 8, -6, -8, 9, -8, 0, 8, -14, 8); line(4, 0, 8, -8, -13); line(4, 14, 8, 7, -15, 14, -15); });
  cell(HALT, () => { for (const x of [-18, 0, 18]) dot(x, 0, 7); }); cell(GO, () => { for (const y of [-18, 0, 18]) dot(0, y, 7); });
  cell(NOLEFT, () => { g.translate(2, 2); line(7, 9, 20, 9, -4, -8, -4); line(5, -4, -13, -14, -4, -4, 5); g.translate(-2, -2); g.strokeStyle = '#c4161c'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 27, 0, 7); g.stroke(); line(5, -19, -19, 19, 19); }, true);
  const t = sheet = once(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return t;
}
