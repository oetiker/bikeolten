import * as THREE from 'three';
import { Strips } from './kit';

/**
 * Where tracks enter a tunnel: `p` [x, y, z] in the middle of them at the level of the rails, `d` [x, z] into the tunnel, `w` half the width
 * of the opening, `top` the height of the wall above the rails. Behind the opening it is dark; there is no tube to go into.
 */
export interface Mouth { p: [number, number, number]; d: [number, number]; w: number; top: number }

const DEEP = 1, WING = 2.4, FOOT = 1.5, RING = 0.55, STEPS = 20;
/** Height of the opening at the walls and in the middle, by half its width. */
export const arch = (w: number) => ({ wall: 3.9, crown: w > 3.5 ? 7 : 6 });

/** Portals in the concrete of the road tunnels: a wall with an arched opening, a ring around it, coping and railing. */
export function mouths(all: Mouth[], material: () => THREE.Material): THREE.Group {
  const group = new THREE.Group(), grey = new THREE.Color(0x9b978e), cap = new THREE.Color(0xaaa69c), shade = new THREE.Color(0x827f79), iron = new THREE.Color(0x59646a), dark = new THREE.Color(0.004, 0.004, 0.005);
  if (!all.length) return group;
  const m = material();
  for (const { p, d: [dx, dz], w, top } of all) {
    const s = new Strips(p[0], p[2]), { wall, crown } = arch(w), side = w + WING;
    // `a` across, to the right of the way in; `y` above the rails; `b` into the hill.
    const at = (a: number, y: number, b: number) => [p[0] - dz * a + dx * b, p[1] + y, p[2] + dx * a + dz * b];
    const curve = (grow: number) => Array.from({ length: STEPS + 1 }, (_, i) => { const t = Math.PI * (1 - i / STEPS); return [Math.cos(t) * (w + grow), wall + Math.sin(t) * (crown - wall + grow)]; });
    const line = [[-w, -FOOT], ...curve(0), [w, -FOOT]], outer = [[-w - RING, -FOOT], ...curve(RING), [w + RING, -FOOT]];
    // Quads show their front to the side from which their corners run counterclockwise.
    for (const e of [-1, 1]) { const [l, r] = e < 0 ? [-side, -w] : [w, side]; s.quad(at(l, -FOOT, 0), at(r, -FOOT, 0), at(r, top, 0), at(l, top, 0), grey); s.quad(at(e * side, -FOOT, e < 0 ? DEEP : 0), at(e * side, -FOOT, e < 0 ? 0 : DEEP), at(e * side, top, e < 0 ? 0 : DEEP), at(e * side, top, e < 0 ? DEEP : 0), grey); }
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]], [e, f] = [outer[i], outer[i + 1]], o = -0.07;
      if (b[0] - a[0] > 1e-6) s.quad(at(a[0], a[1], 0), at(b[0], b[1], 0), at(b[0], top, 0), at(a[0], top, 0), grey);
      s.quad(at(a[0], a[1], o), at(a[0], a[1], DEEP), at(b[0], b[1], DEEP), at(b[0], b[1], o), shade); // the reveal
      s.quad(at(a[0], a[1], o), at(b[0], b[1], o), at(f[0], f[1], o), at(e[0], e[1], o), cap); // the ring
      s.quad(at(e[0], e[1], o), at(f[0], f[1], o), at(f[0], f[1], 0), at(e[0], e[1], 0), cap);
      if (b[0] - a[0] > 1e-6) s.quad(at(a[0], -FOOT, DEEP - 0.1), at(b[0], -FOOT, DEEP - 0.1), at(b[0], b[1], DEEP - 0.1), at(a[0], a[1], DEEP - 0.1), dark);
    }
    s.quad(at(-side, -FOOT, DEEP), at(-side, top, DEEP), at(side, top, DEEP), at(side, -FOOT, DEEP), grey);
    const mid = at(0, top, DEEP / 2); s.box(mid[0], mid[1], mid[1] + 0.22, mid[2], dx, dz, DEEP / 2 + 0.07, side + 0.07, cap);
    const rail = [...at(-side, top + 0.22, DEEP / 2), ...at(side, top + 0.22, DEEP / 2)];
    s.ribbon(rail, 0.03, 0, 0.92, iron, 0.05); s.ribbon(rail, 0.012, 0, 0.5, iron, 0.025); s.ribbon(rail, 0.012, 0, 0.12, iron, 0.025);
    for (let k = 0, n = Math.round(side); k <= n; k++) { const q = at(-side + 2 * side * k / n, top + 0.22, DEEP / 2); s.box(q[0], q[1], q[1] + 0.9, q[2], dx, dz, 0.025, 0.025, iron); }
    const mesh = new THREE.Mesh(s.build(), m); mesh.position.set(p[0], 0, p[2]); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
