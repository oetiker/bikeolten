/**
 * The person who is played, in one of several states: riding, walking or flying (src/jetpack-flight.ts). All of the game asks here where the player is and hands the controls over here;
 * only this file knows which body moves. A further state is a further `Body` in `bodies`, a case in `may` and `change`, and an entry in `offers` for the place where it begins.
 */
import * as THREE from 'three';
import type { Bike, BikeEvent, Controls } from './bike';
import type { Jetpack } from './jetpack-flight';
import type { Stands } from './stands';
import type { Walker } from './walker';
import type { World } from './world';

/** What moves through the town and is followed by the camera. */
export interface Body {
  readonly group: THREE.Group; readonly position: THREE.Vector3;
  heading: number; speed: number; pedalling: boolean; airborne: boolean; airTime: number;
  /** Metres by which the drawn body is lifted from its smooth way, on steps. */
  jolt: number; readonly isStuck: boolean;
  place(x: number, y: number, z: number, heading: number): void;
  update(dt: number, c: Controls): void;
  onEvent: (e: BikeEvent, strength: number) => void;
}
export type State = 'ride' | 'walk' | 'fly';
/** What the action key does at this place: a short text for the hint and the button, and the deed. */
export interface Offer { text: string; act: () => void }

/** m/s up to which one gets off; faster, the brakes are pulled first. */
const SLOW = 1.6;
/** Metres from which a bike can be taken, and how far away one that was left behind is still drawn and remembered. */
const GRASP = 1.9, NEAR = 160, MOST = 3;

export class Character {
  state: State = 'ride';
  readonly bodies: Record<State, Body>;
  /** Asked in turn for what the action key does here; the first answer counts. Others may add their own places in front. */
  readonly offers: ((me: Character) => Offer | null)[] = [me => me.state === 'ride' ? { text: 'Absteigen', act: () => me.getOff() } : null, me => me.jet.offer(me), me => me.bikeHere()];
  /** Bikes from the stands that were left somewhere: at most three. */
  readonly left = new THREE.Group();
  onChange: (state: State) => void = () => {};
  /** There is no room for the bike here. */
  onRefuse: () => void = () => {};
  /** Somebody with the jetpack on their back has come to a bike, which they cannot take now; told once for each time the pack is on. */
  onLaden: () => void = () => {};
  private told = false; private close = true;
  private halt = 0;

  constructor(private world: World, readonly bike: Bike, readonly walker: Walker, private stands: Stands, readonly jet: Jetpack) { this.bodies = { ride: bike, walk: walker, fly: jet }; jet.me = this; }

  get body(): Body { return this.bodies[this.state]; }
  get riding() { return this.state === 'ride'; }
  get position() { return this.body.position; }
  get heading() { return this.body.heading; } set heading(h: number) { this.body.heading = h; }
  get speed() { return this.body.speed; } set speed(v: number) { this.body.speed = v; }
  /** Somewhere else at once: whoever flies stands there on the ground, with the pack on. */
  place(x: number, y: number, z: number, heading: number) { this.halt = 0; if (this.state === 'fly') this.enter('walk'); this.body.place(x, y, z, heading); }

  /** Whether the state may change now. */
  may(to: State): boolean { return to !== this.state && !this.body.airborne; }

  private change(to: State) {
    if (this.first) this.show(false); this.state = to; this.halt = 0;
    this.bike.park(to !== 'ride'); if (to === 'ride') this.walker.end();
    this.first = this.wish; this.show(this.first); this.onChange(to);
  }

  /** Between walking and flying; the jetpack knows when. */
  enter(to: 'walk' | 'fly') { this.walker.pilot = null; if (to !== this.state) this.change(to); }

  /** The action key. */
  act() { this.offer()?.act(); }
  offer(): Offer | null { for (const f of this.offers) { const o = f(this); if (o) return o; } return null; }

  update(dt: number, c: Controls) {
    if (this.halt > 0) { // on the way to a stop before getting off
      this.halt -= dt; c = { ...c, pedal: 0, brake: 1, hop: false, sprint: false };
      if (this.riding && Math.abs(this.speed) <= SLOW && this.may('walk')) { this.getOff(); return; }
    }
    if (this.state === 'walk' && this.jet.worn && (c.hop || c.hold || (c.climb ?? 0) > 0) && !this.walker.airborne) this.jet.lift(); // with the pack on a jump becomes a flight, also when the key was pressed before the pack was ready
    this.body.update(dt, c); this.jet.tick(dt); this.laden();
    const p = this.position, far = (o: THREE.Vector3) => Math.hypot(o.x - p.x, o.z - p.z); this.bike.show(this.riding || far(this.bike.position) < NEAR);
    for (const o of this.left.children) if (far(o.position) > NEAR) { this.left.remove(o); break; }
  }

  getOff() {
    const { bike, walker } = this; if (!this.riding) return;
    if (Math.abs(bike.speed) > SLOW || !this.may('walk')) { // too fast or in the air: as soon as the bike stands
      this.halt = this.halt > 0 ? 0 : 2.5; return; }
    const [x, z] = this.beside(), { y } = bike.position, from = bike.position.clone(); from.y += 0.12;
    this.change('walk'); walker.place(x, this.world.surface(x, z, y), z, bike.heading); walker.begin(from);
  }

  /** Free ground beside the bike: on the left, where people get off, else on the right, behind, ahead; at last over the bike itself, which can never be in a wall. */
  private beside(): [number, number] {
    const { x, y, z } = this.bike.position, s = Math.sin(this.bike.heading), c = Math.cos(this.bike.heading);
    for (const [l, f] of [[0.62, -0.1], [-0.62, -0.1], [0.55, -0.45], [-0.55, -0.45], [0.55, 0.3], [-0.55, 0.3], [0, -1.15], [0.8, -0.8], [-0.8, -0.8], [0, 1.25], [0, -0.8], [0.4, -0.3], [-0.4, -0.3], [0, -0.5]]) {
      const dx = s * f + c * l, dz = c * f - s * l; let ok = this.walker.stands(x + dx, z + dz, y);
      for (let k = 0.25; ok && k < 1; k += 0.25) ok = !this.world.blocked(x + dx * k, z + dz * k, y) && Math.abs(this.world.surface(x + dx * k, z + dz * k, y) - y) < 0.45;
      if (ok) return [x + dx, z + dz];
    }
    return [x, z];
  }

  /** Whoever puts the pack on beside a bike is not told; only coming to one counts. */
  private laden() {
    if (!this.jet.worn) { this.told = false; this.close = true; return; } if (this.told || this.jet.auto) return;
    const here = this.state === 'walk' && !this.walker.airborne && this.reach() !== null; if (here && !this.close) { this.told = true; this.onLaden(); } this.close = here;
  }

  private bikeHere(): Offer | null { const act = this.state !== 'walk' || this.walker.airborne || this.jet.worn ? null : this.reach(); return act && { text: 'Velo nehmen', act }; }
  /** Takes the bike within reach, if there is one: the own one, one that was left behind, one in a stand. */
  private reach(): (() => void) | null {
    const p = this.position, own = this.bike.position, near = (o: { x: number; y: number; z: number }) => Math.abs(o.y - p.y) < 1.5 ? Math.hypot(o.x - p.x, o.z - p.z) : Infinity;
    let best = near(own), act = () => this.getOn(); 
    for (const o of this.left.children) if (near(o.position) < best) { best = near(o.position); act = () => this.takeLeft(o); }
    if (best > GRASP) { const spot = this.stands.nearest(p); if (!spot) return null; act = () => this.takeFrom(spot); }
    return act;
  }

  private getOn() { if (this.may('ride')) this.change('ride'); }

  /** The bike that was used so far stays behind where it is, if it is near enough to be seen again. */
  private leave() {
    const { bike, left } = this, p = this.position; if (Math.hypot(bike.position.x - p.x, bike.position.z - p.z) > NEAR) return;
    const o = bike.copy(); o.userData = { color: bike.color, heading: bike.heading, at: bike.position.clone() }; left.add(o); if (left.children.length > MOST) left.remove(left.children[0]);
  }
  private takeLeft(o: THREE.Object3D) {
    if (!this.may('ride')) return; const { color, heading, at } = o.userData as { color: number; heading: number; at: THREE.Vector3 }; this.leave(); this.left.remove(o);
    this.bike.paint(color); this.bike.place(at.x, at.y, at.z, heading); this.change('ride');
  }
  /** Out of the stand and onto the way: where there is room for a bike nearest to the person, best straight behind it. */
  private takeFrom(spot: { x: number; y: number; z: number; turn: number; color: number; take: () => void }) {
    if (!this.may('ride')) return; const p = this.position; let best = Infinity, to: [number, number, number] = [p.x, p.z, this.heading];
    for (let r = 0; r < 4 && best === Infinity; r += 0.4) for (let i = 0; i < (r ? 12 : 1); i++) for (let k = 0; k < 8; k++) {
      const a = i * Math.PI / 6, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, h = this.heading + k * Math.PI / 4, away = Math.cos(Math.atan2(x - spot.x, z - spot.z) - h), cost = 0.4 * (1 - away) + r * 0.2 + (k ? 0.1 : 0) + this.narrow(x, z, p.y, h);
      if (cost < best && this.bike.fits(x, z, p.y, h)) { best = cost; to = [x, z, h]; }
    }
    if (best === Infinity) { this.onRefuse(); return; }
    this.leave(); spot.take(); this.bike.paint(spot.color); this.bike.place(to[0], this.world.surface(to[0], to[1], p.y), to[1], to[2]); this.change('ride');
  }

  /** What stands where the camera will be, behind the bike: 0 for open ground. */
  private narrow(x: number, z: number, y: number, h: number) { let n = 0; for (let q = 0.9; q < 4.6; q += 0.4) if (this.world.blocked(x - Math.sin(h) * q, z - Math.cos(h) * q, y)) n += 0.25; return n; }

  private wish = false; private first = false;
  /** The view with the player's own eyes. */
  firstPerson(on: boolean) { this.wish = this.first = on; this.show(on); }
  private show(on: boolean) { if (this.riding) this.bike.firstPerson(on); else this.walker.firstPerson(on); }
}
