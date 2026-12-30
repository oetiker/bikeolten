/** The headset mode (WebXR, Meta Quest browser). Loaded only with ?vr=neu. Still a stub: the page works, the headset shows nothing. */
import type * as THREE from 'three';
import type { Controls } from '../bike';
import type { Game, Mode } from './types';

export class HeadsetMode implements Mode {
  on = false; readonly paused = false;
  constructor(readonly game: Game, readonly far: number) {}
  poll(_dt: number) {}
  controls(c: Controls) { return c; }
  head(_camera: THREE.PerspectiveCamera, _dt: number) {}
  draw(_camera: THREE.PerspectiveCamera) {}
  tick(_real: number) { return false; }
  async prepare(_camera: THREE.PerspectiveCamera) {}
  mood() {}
}
