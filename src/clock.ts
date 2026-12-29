/**
 * What the clocks of the town show. The game knows only four times of the day, told by how dark the sky is (src/sky.ts; not by the lit windows, for those are lit in the mist too);
 * each has one time: 08:36, 13:18, 19:12, 22:48. All clocks ask here, so that no two of them disagree.
 */
import * as THREE from 'three';
import { light } from './glass';

/** Hours since midnight. */
export function clockTime(): number { const n = light.skyNight.value; return n < 0.05 ? 13.3 : n < 0.3 ? 8.6 : n < 0.95 ? 19.2 : 22.8; }

/** Turns of the short and the long hand, clockwise from twelve. */
export function clockTurns(): [short: number, long: number] { const t = clockTime(); return [t / 12, t % 1]; }

/** Lets a mesh, which points to twelve and whose own z axis comes out of the face, follow the time as hand 0 (short) or 1 (long). `turn` is its angle around the vertical. */
export function followTime(hand: THREE.Object3D, i: 0 | 1, turn = 0) {
  hand.onBeforeRender = () => { const a = -clockTurns()[i] * 2 * Math.PI; if (hand.rotation.z !== a) { hand.rotation.set(0, turn, a); hand.updateMatrix(); hand.updateMatrixWorld(); } };
}
