/**
 * The jetpack: two slim tanks, a pipe from the middle over each shoulder down to a nozzle, straps, two arm rests with grips. One model, for the docks at the
 * Zementi (src/jetpack-station.ts) and for the back of whoever flies.
 *
 * AXES as in src/figure.ts: y up, +z the way the wearer looks, +x their left hand; metres. ORIGIN: in the middle between the shoulders, at the height of the
 * shoulder joints (1.43 m above the soles of the standing figure), on the BACK of the clothes. Everything hard lies at z < 0; only straps, belt, arm rests
 * and grips reach forward. On the standing figure the origin is at (0, JETPACK.height, -JETPACK.back). It hangs from y = -0.86 to y = 0.27, 0.96 wide.
 */
import * as THREE from 'three';
import { model, piece } from './kit';
import { less } from './snow';

export const JETPACK = {
  /** Height of the origin above the soles, and its distance behind the middle axis of the body (jacket included). */
  height: 1.43, back: 0.15,
  /** Mouths of the nozzles, for flame and smoke, which leave them downwards; first the wearer's left. */
  nozzles: [[0.41, -0.33, -0.14], [-0.41, -0.33, -0.14]] as [number, number, number][],
  /** Middle of the grips (upright, 0.12 long) and of the rests below the forearms; first the wearer's left. */
  grips: [[0.29, -0.2, 0.44], [-0.29, -0.2, 0.44]] as [number, number, number][], rests: [[0.28, -0.32, 0.18], [-0.28, -0.32, 0.18]] as [number, number, number][],
} as const;

const RED = 0xb4262c, WHITE = 0xece9e2, STEEL = 0xaab1b4, DARK = 0x2c3033, BLACK = 0x17181a, YELLOW = 0xe9b51d, STRAP = 0x3a4147, COPPER = 0xb0764a, HOT = 0x57504c;
type V = [number, number, number];

const lathe = (rings: [number, number][], color: number, x: number, z: number, n: number) => piece(new THREE.LatheGeometry(rings.map(([r, y]) => new THREE.Vector2(r, y)), n), color, x, 0, z);
const pipe = (at: V[], r: number, color: number, steps: number, n = 7) => piece(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at.map(p => new THREE.Vector3(...p)), false, 'centripetal'), steps, r, n), color);
const block = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0, rz = 0) => piece(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, 0, rz);

/** Flat strap along points, `wide` across: the direction of its width for each point. */
function ribbon(at: V[], across: V, wide: number, color: number, steps: number) {
  const curve = new THREE.CatmullRomCurve3(at.map(p => new THREE.Vector3(...p)), false, 'centripetal'), w = new THREE.Vector3(...across).normalize(), pos: number[] = [], thick = 0.006;
  const ring = Array.from({ length: steps + 1 }, (_, i) => { const p = curve.getPoint(i / steps), t = curve.getTangent(i / steps), a = w.clone().addScaledVector(t, -w.dot(t)).normalize(), n = t.clone().cross(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([k, j]) => p.clone().addScaledVector(a, k * wide / 2).addScaledVector(n, j * thick)); });
  for (let i = 0; i < steps; i++) for (let k = 0; k < 4; k++) { const l = (k + 1) % 4, [a, b, c, d] = [ring[i][k], ring[i][l], ring[i + 1][l], ring[i + 1][k]]; for (const p of [a, b, c, a, c, d]) pos.push(p.x, p.y, p.z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return piece(g, color);
}

/** The whole pack as one geometry with colours at its corners; about 5000 triangles, 2600 with `coarse`. The caller disposes of it. */
export function jetpackGeometry(coarse = false): THREE.BufferGeometry {
  const n = coarse ? 10 : 18, parts: THREE.BufferGeometry[] = [], both = (f: (e: 1 | -1) => THREE.BufferGeometry[]) => { parts.push(...f(1), ...f(-1)); };
  // Back plate with pads, the box between the tanks: valve block, gauge, plate with a stripe of warning.
  parts.push(block(0.34, 0.5, 0.03, DARK, 0, -0.24, -0.045), block(0.26, 0.08, 0.03, DARK, 0, 0.04, -0.045), block(0.3, 0.09, 0.03, BLACK, 0, -0.43, -0.016), block(0.1, 0.42, 0.12, STEEL, 0, -0.2, -0.13), block(0.075, 0.13, 0.02, WHITE, 0, -0.12, -0.195));
  parts.push(piece(new THREE.CylinderGeometry(0.03, 0.03, 0.02, n), BLACK, 0, -0.27, -0.198, Math.PI / 2), piece(new THREE.CylinderGeometry(0.023, 0.023, 0.024, n), WHITE, 0, -0.27, -0.199, Math.PI / 2), block(0.004, 0.02, 0.004, RED, 0.004, -0.264, -0.212, 0, -0.5));
  both(e => {
    const x = e * 0.128, z = -0.142, r = 0.079, out: THREE.BufferGeometry[] = [block(0.09, 0.34, 0.025, BLACK, e * 0.085, -0.16, -0.0165)];
    // Tank: red, white band, yellow and black foot, steel cap with its valve.
    out.push(lathe([[r, -0.5], [r, -0.13]], RED, x, z, n), lathe([[r + 0.001, -0.13], [r + 0.001, -0.02]], WHITE, x, z, n), lathe([[r, -0.02], [r, 0.03], [r * 0.93, 0.065], [r * 0.74, 0.095], [r * 0.42, 0.115], [0.02, 0.12]], RED, x, z, n));
    for (let i = 0; i < 4; i++) out.push(lathe([[r + 0.002, -0.58 + i * 0.02], [r + 0.002, -0.56 + i * 0.02]], i % 2 ? BLACK : YELLOW, x, z, n)); out.push(lathe([[0.02, -0.66], [r * 0.5, -0.655], [r * 0.82, -0.63], [r, -0.58]], STEEL, x, z, n), lathe([[0.026, 0.115], [0.026, 0.15], [0.038, 0.152], [0.038, 0.168], [0, 0.17]], STEEL, x, z, 10));
    for (const y of [-0.4, -0.07]) out.push(lathe([[r + 0.006, y - 0.012], [r + 0.006, y + 0.012]], STEEL, x, z, n));
    // Small nozzle below the tank, for show and for steering.
    out.push(lathe([[0.022, -0.66], [0.018, -0.7], [0.03, -0.74], [0.047, -0.79]], HOT, x, z, n), lathe([[0.042, -0.788], [0.02, -0.72], [0, -0.715]], BLACK, x, z, n));
    // The big pipe: up from the middle, over the shoulder, down to the nozzle beside the arm.
    out.push(pipe([[e * 0.02, 0.0, -0.15], [e * 0.028, 0.15, -0.155], [e * 0.1, 0.235, -0.16], [e * 0.24, 0.235, -0.155], [e * 0.36, 0.17, -0.145], [e * 0.405, 0.06, -0.14], [e * 0.41, -0.07, -0.14]], 0.026, STEEL, coarse ? 14 : 26, coarse ? 6 : 9));
    out.push(lathe([[0.036, -0.02], [0.036, 0.0], [0.027, 0.002]], COPPER, e * 0.41, -0.14, n), lathe([[0.066, -0.33], [0.055, -0.27], [0.038, -0.2], [0.027, -0.14], [0.034, -0.1], [0.04, -0.06], [0.036, -0.02]], HOT, e * 0.41, -0.14, n), lathe([[0.066, -0.33], [0.061, -0.33], [0.045, -0.26], [0.02, -0.16], [0, -0.155]], BLACK, e * 0.41, -0.14, n), lathe([[0.068, -0.335], [0.068, -0.318], [0.063, -0.31]], COPPER, e * 0.41, -0.14, n));
    out.push(pipe([[e * 0.14, -0.3, -0.06], [e * 0.29, -0.2, -0.09], [e * 0.385, -0.1, -0.13]], 0.011, DARK, 6, 6));
    // Arm rest: tube from the plate, pad, grip with a red button, lever.
    out.push(pipe([[e * 0.13, -0.38, -0.05], [e * 0.24, -0.38, -0.045], [e * 0.29, -0.365, 0.03], [e * 0.29, -0.352, 0.2], [e * 0.29, -0.335, 0.4], [e * 0.29, -0.3, 0.44], [e * 0.29, -0.26, 0.44]], 0.0145, DARK, coarse ? 12 : 20, 7));
    out.push(block(0.075, 0.028, 0.23, BLACK, e * 0.285, -0.328, 0.16, -0.05), block(0.014, 0.05, 0.2, BLACK, e * 0.327, -0.31, 0.16, -0.05), piece(new THREE.CylinderGeometry(0.0175, 0.02, 0.125, n), BLACK, e * 0.29, -0.2, 0.44, -0.12), piece(new THREE.CylinderGeometry(0.022, 0.018, 0.018, n), YELLOW, e * 0.29, -0.13, 0.432, -0.12), piece(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 8), RED, e * 0.29, -0.115, 0.43, -0.12), block(0.008, 0.07, 0.014, STEEL, e * 0.29, -0.2, 0.476, -0.25));
    // Strap over the shoulder, down the chest and back under the arm; its buckle.
    out.push(ribbon([[e * 0.09, 0.0, -0.03], [e * 0.105, 0.075, 0.015], [e * 0.115, 0.095, 0.09], [e * 0.115, 0.06, 0.19], [e * 0.105, -0.06, 0.262], [e * 0.1, -0.2, 0.27], [e * 0.13, -0.31, 0.235], [e * 0.19, -0.37, 0.12], [e * 0.165, -0.4, -0.03]], [1, 0, 0], 0.05, STRAP, coarse ? 14 : 24), block(0.06, 0.035, 0.012, YELLOW, e * 0.102, -0.13, 0.278));
    return out;
  });
  // Strap across the chest, belt with its buckle.
  parts.push(ribbon([[-0.1, -0.1, 0.272], [0, -0.1, 0.285], [0.1, -0.1, 0.272]], [0, 1, 0], 0.03, STRAP, 6), block(0.05, 0.04, 0.014, RED, 0, -0.1, 0.29));
  parts.push(ribbon([[0.12, -0.45, -0.03], [0.185, -0.46, 0.03], [0.195, -0.47, 0.12], [0.14, -0.475, 0.225], [0, -0.48, 0.26], [-0.14, -0.475, 0.225], [-0.195, -0.47, 0.12], [-0.185, -0.46, 0.03], [-0.12, -0.45, -0.03]], [0, 1, 0], 0.05, STRAP, coarse ? 16 : 28), block(0.085, 0.06, 0.016, STEEL, 0, -0.48, 0.266));
  const g = model(...parts); g.computeBoundingSphere(); return g;
}

let shared: THREE.MeshStandardMaterial | undefined;
/** One material for all packs; it stays. No snow lies on them: they hang below a roof or fly. */
export const jetpackMaterial = () => shared ??= less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25, side: THREE.DoubleSide }));
