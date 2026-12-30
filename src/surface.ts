import * as THREE from 'three';
import { once } from './device';
import { random } from './kit';
import { atOnce } from './slices';

const N = 512;
let shared: THREE.DataTexture | undefined;

/** Noise that repeats after `cells` steps, so that the texture tiles. */
function lattice(cells: number, seed: number) {
  const rnd = random(seed), v = Float32Array.from({ length: cells * cells }, rnd);
  return (x: number, y: number) => {
    x *= cells / N; y *= cells / N;
    const i = Math.floor(x), j = Math.floor(y), a = i % cells, b = (i + 1) % cells, c = (j % cells) * cells, d = ((j + 1) % cells) * cells;
    let s = x - i, t = y - j; s = s * s * (3 - 2 * s); t = t * t * (3 - 2 * t);
    return (v[c + a] * (1 - s) + v[c + b] * s) * (1 - t) + (v[d + a] * (1 - s) + v[d + b] * s) * t;
  };
}

/** Plaster and stone grain, made here once: slope in red and green, soft blotches in blue, fine speckle in alpha. */
export function grain(): THREE.DataTexture { return shared ?? atOnce(graining()); }
/** The same in slices: `grain` finds it done afterwards, and whoever asks before makes it at once. */
export function* graining(): Generator<void, THREE.DataTexture> {
  if (shared) return shared;
  const height = new Float32Array(N * N), out = new Uint8Array(N * N * 4), rnd = random(11);
  const fine = [[40, 0.9], [90, 0.8], [190, 0.6]].map(([c, k], i) => [lattice(c, i + 1), k] as const);
  const wide = [[4, 0.5], [9, 0.28], [21, 0.22]].map(([c, k], i) => [lattice(c, i + 20), k] as const);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let h = rnd() * 0.35;
      for (const [f, k] of fine) h += f(x, y) * k;
      height[y * N + x] = h;
    }
    if (y % 32 === 31) yield;
  }
  const at = (x: number, y: number) => height[(y & N - 1) * N + (x & N - 1)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let b = 0;
      for (const [f, k] of wide) b += f(x, y) * k;
      out.set([128 + (at(x - 1, y) - at(x + 1, y)) * 110, 128 + (at(x, y - 1) - at(x, y + 1)) * 110, Math.max(0, Math.min(255, (b - 0.5) * 420 + 128)), Math.min(255, at(x, y) / 2.65 * 255)], (y * N + x) * 4);
    }
    if (y % 32 === 31) yield;
  }
  if (shared) return shared; // somebody could not wait: all walls share one picture
  shared = once(new THREE.DataTexture(out, N, N));
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.minFilter = THREE.LinearMipmapLinearFilter; shared.magFilter = THREE.LinearFilter;
  shared.generateMipmaps = true; shared.anisotropy = 8; shared.needsUpdate = true;
  return shared;
}

/** Position on a wall in metres, from the world position and normal, and the wall's own directions. */
export const SURFACE = /* glsl */`
uniform sampler2D grainMap, plasterMap;
vec2 onWall(vec3 P, vec3 N){ return abs(N.y) > .8 ? P.xz : vec2(dot(P, normalize(vec3(N.z, 0., -N.x))), P.y); }
vec3 roughen(vec3 N, vec2 slope){ vec3 T = abs(N.y) > .8 ? vec3(1., 0., 0.) : normalize(vec3(N.z, 0., -N.x)); return normalize(N - T * slope.x - cross(N, T) * slope.y); }
/** Slope of rough plaster; fades out by itself with the distance. */
vec2 trowel(vec2 m){ return texture2D(plasterMap, m / 1.9).rg - .5; }
/** Plaster: soft clouds of colour, rain streaks that start below the eaves (drop: metres below them), splashes above the ground. */
vec3 plaster(vec3 col, vec2 m, float above, float drop, float px){
  float far = smoothstep(.05, .4, px);
  vec4 a = texture2D(grainMap, m / 1.7), b = texture2D(grainMap, m / 9.3 + .37);
  float streak = texture2D(grainMap, vec2(m.x / 5.3 + b.b * .06, m.y / 37.)).b;
  col *= .93 + .14 * b.b; col *= mix(.94 + .12 * a.a, 1., far); col *= .97 + .06 * a.b;
  col *= 1. - .09 * smoothstep(.6, .95, streak) * exp(-max(drop, 0.) * .35);
  // Stains and patches that weather leaves, at two sizes so that they do not repeat visibly.
  float worn = texture2D(plasterMap, m / 5.7 + .21).b * texture2D(plasterMap, m.yx / 13. + b.b * .02).b * 4.;
  col *= mix(1., clamp(worn, .5, 1.5), .13); col = mix(col, col * vec3(.97, .98, .95), clamp(1. - worn, 0., 1.) * .5);
  float dirt = (1. - smoothstep(0., .5 + .9 * b.b, above)) * .34;
  return mix(col, col * vec3(.66, .63, .59), dirt);
}`;
