import * as THREE from 'three';
import type { Bike } from './bike';
import type { Walker } from './walker';
import type { World } from './world';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const rad = THREE.MathUtils.degToRad;

/**
 * The view from the saddle: handlebar, hands and the street ahead. The eye sits a hand's breadth or two behind the real one, because a
 * screen shows much less than a person sees; otherwise the bar would lie below the edge of the picture.
 */
export class Eyes {
  roll = 0; fov = 66;
  private yaw = 0; private pitch = 0; private rough = 0; private way = 0; private speed = 0; private lift = 0;

  update(dt: number, bike: Bike, world: World, back: boolean, snap: boolean, aspect: number, eye: THREE.Vector3, look: THREE.Vector3) {
    const still = calm.matches, ease = (k: number) => snap ? 1 : 1 - Math.exp(-dt * k), speed = Math.abs(bike.speed);
    this.speed += (speed - this.speed) * ease(2);
    // A narrow window gets a taller picture, so that both hands stay in it.
    const wide = 2 * Math.atan(Math.tan(rad(23)) / aspect) / rad(1);
    this.fov = Math.min(88, Math.max(64, wide)) + (still ? 0 : Math.min(4, this.speed * 0.4));
    // Cobbles shake the bar by a few millimetres and the head by less.
    this.way += speed * dt;
    this.rough += ((!still && !bike.airborne && world.cobbled(bike.position.x, bike.position.z) ? Math.min(1, speed / 5) : 0) - this.rough) * ease(5);
    const w = this.way, bump = this.rough * (Math.sin(w * 4.3) + Math.sin(w * 7.1 + 1.3) * 0.7 + Math.sin(w * 11.9 + 4) * 0.35);
    bike.shake = bump * 0.0022; bike.swing = still ? 0 : 1;
    const step = still ? 0 : (bike.pedalling ? 1 : 0), a = bike.cranked;
    this.lift += (bike.standing * 0.05 - this.lift) * ease(6);
    eye.set(Math.sin(a) * 0.004 * step, 1.6 + this.lift + Math.cos(a * 2) * 0.0025 * step - bump * 0.0012, -0.4);
    bike.toWorld(eye);
    // The head turns into the curve and looks along the slope, both slower than the bike.
    this.pitch += (bike.slope * 0.8 - this.pitch) * ease(5);
    this.yaw += ((still ? 0 : bike.steering * 0.05 * Math.min(1, speed / 3)) - this.yaw) * ease(4);
    this.roll += ((still ? 0 : bike.leaning * (back ? 0.6 : -0.6)) - this.roll) * ease(7);
    const down = rad(back ? 5 : 10.5) + (back ? -1 : 1) * this.pitch, h = bike.heading + (back ? Math.PI : this.yaw);
    look.set(Math.sin(h) * Math.cos(down), -Math.sin(down), Math.cos(h) * Math.cos(down)).multiplyScalar(8).add(eye);
    bike.showArms(!back);
  }

  /** On foot: the eyes of somebody who walks. */
  walk(dt: number, walker: Walker, back: boolean, snap: boolean, aspect: number, eye: THREE.Vector3, look: THREE.Vector3) {
    this.fov = Math.min(88, Math.max(66, 2 * Math.atan(Math.tan(rad(23)) / aspect) / rad(1))); this.roll = 0;
    const h = walker.heading + (back ? Math.PI : 0), s = Math.sin(h), c = Math.cos(h), { x, y, z } = walker.position, down = rad(6); this.lift += (y - this.lift) * (snap || Math.abs(y - this.lift) > 1 ? 1 : 1 - Math.exp(-dt * 14));
    eye.set(x + s * 0.06, this.lift + (calm.matches ? 1.6 : walker.eyes), z + c * 0.06); look.set(s * Math.cos(down), -Math.sin(down), c * Math.cos(down)).multiplyScalar(8).add(eye);
  }

  /** Back to the view from behind. */
  leave(bike: Bike) { this.roll = this.lift = 0; bike.shake = 0; bike.swing = 1; bike.showArms(true); }
}
