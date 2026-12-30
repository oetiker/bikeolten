/** The clouds the rocket from the trampoline flies through, seen straight down: one triangle over the finished picture, the town or the Earth.
 * Slices of cloud lie at real heights (SLICES); each is as large as its distance from the eye makes it. So whoever rises comes out of haze, sees shreds, huge
 * and soft, at once grow smaller and sharper below, and then a white deck that goes on shrinking until the Earth shows between its fields; on the way down
 * just the reverse. Nothing here grows or shrinks by itself: all movement is that of the eye. */
import * as THREE from 'three';
import { NEAR, SLICES } from './rocket-path';
import { linked, picture, sheet } from './space';

/** Pixels of the noise, which is drawn once by the graphics card and repeats without a seam: density, light from the upper left, a second density. */
const SIDE = 512;
const HASH = /* glsl */`uvec3 mixed(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 dice(ivec2 c, int n){ return vec3(mixed(uvec3(uvec2(c), uint(n))) >> 12u) / 1048575.; }`;

const NOISE = /* glsl */`
varying vec2 at_; ${HASH}
ivec2 wrap(ivec2 c, int n){ return ((c % n) + n) % n; }
// Heaps: 1 in the middle of a round, 0 between them; n fields to a side.
float heaps(vec2 p, int n, int seed){
  p *= float(n); ivec2 c = ivec2(floor(p)); vec2 f = p - floor(p); float near = 1.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 to = vec2(x, y) + dice(wrap(c + ivec2(x, y), n), seed).xy - f; near = min(near, dot(to, to)); }
  return 1. - near;
}
float waves(vec2 p, int n, int seed){
  p *= float(n); ivec2 c = ivec2(floor(p)); vec2 f = p - floor(p), w = f * f * f * (f * (f * 6. - 15.) + 10.);
  #define V(i, j) dot(dice(wrap(c + ivec2(i, j), n), seed).xy - .5, f - vec2(i, j))
  return .5 + 1.5 * mix(mix(V(0, 0), V(1, 0), w.x), mix(V(0, 1), V(1, 1), w.x), w.y);
}
float cloud(vec2 p, int seed){
  // Every finer grid is turned against the one before, by a turn that still repeats without a seam (whole numbers), or one would see lines; each is 2.2 times as fine.
  const mat2 T = mat2(2., 1., -1., 2.); mat2 F = T * T, E = F * T;
  p += .05 * vec2(waves(T * p, 2, seed + 20), waves(T * p, 2, seed + 21)); // no round stays a round
  float wide = .5 * waves(p, 3, seed) + .3 * waves(T * p, 3, seed + 1) + .2 * waves(F * p, 3, seed + 2);
  float lumps = .45 * heaps(p, 7, seed + 3) + .27 * heaps(T * p, 7, seed + 4) + .17 * heaps(F * p, 7, seed + 5) + .11 * heaps(E * p, 7, seed + 6);
  return clamp((.62 * wide + .38 * lumps - .3) * 2.1, 0., 1.);
}
void main(){
  vec2 p = at_ * .5 + .5; float d = cloud(p, 1);
  gl_FragColor = vec4(d, clamp(.5 + 2.6 * (d - cloud(p + vec2(-.012, .014), 1)), 0., 1.), cloud(p, 40), 1.);
}`;

const n = SLICES.length, float = (x: number) => x.toFixed(3);
const FRAGMENT = /* glsl */`
uniform sampler2D noise; uniform vec2 lens; uniform float high, cover, moved; uniform vec3 tint; varying vec2 at_;
const float R = 6371.; // km, as all lengths here
${HASH}
vec2 ray, ahead, across; float pixel;
// The noise at a place that lies \`far\` away, \`tile\` km to a side; drawn out towards the middle by what it moved since the last picture, as a camera would.
vec3 look(vec2 at, float far, float tile, vec2 by){
  float own = pixel * far, run = length(ray) * high * moved;
  return textureGrad(noise, at / tile + by, ahead * max(own, run) / tile, across * max(own, run / 12.) / tile).rgb;
}
vec2 place(int k){ return dice(ivec2(k + 64, 7), 3).xy; }
// Fields of cloud as large as the view needs them, fixed to the ground. Every doubling of the distance the next size takes over, little by little.
vec3 fields(vec2 at, float far, int k){
  float tile = 2.6 * exp2(float(k)); vec2 by = place(k); vec3 fine = look(mat2(.86, .51, -.51, .86) * at, far, tile * .19, by.yx); // turned, so that nothing repeats
  return .7 * look(at, far, tile, by) + .3 * fine;
}

// How light it is: heaps lit from the side, dark in the hollows between them.
float body(vec3 c){ return clamp((c.g - .5) * 1.3 + .1 + .85 * c.r, 0., 1.); }

void main(){
  ray = at_ * lens; float len = max(length(ray), 1e-5); ahead = ray / len; across = vec2(-ahead.y, ahead.x); pixel = fwidth(at_.y) * lens.y;
  vec3 light = mix(tint, mix(vec3(.55, .72, 1.), vec3(1.), tint.b), .13 + .47 * tint.b * tint.b), shade = mix(tint, vec3(.365, .451, .569) * (.25 + .75 * tint.b), .5), sum = vec3(0.); float left = 1.; // left: what still shines through
  float deck = smoothstep(1.5, 3.2, high); // the slices grow into one deck
  if (deck < 1.) for (int i = 0; i < ${n}; i++) {
    float z = float[${n}](${[...SLICES].reverse().map(float).join(', ')})[i], far = high - z; if (far <= 0.) continue;
    float a = smoothstep(${NEAR.map(float).join(', ')}, far / high); if (a <= 0.) continue;
    vec3 c = look(ray * far, far, .9, place(i));
    float edge = mix(-.3, .56, smoothstep(.9, .5, z)); // torn below, whole further up
    a *= smoothstep(edge, edge + .3, c.r) * .85;
    sum += left * a * mix(shade, light, clamp(body(c) * 1.4 - .3, 0., 1.) * .85 + .15 * smoothstep(${float(SLICES[0])}, ${float(SLICES[n - 1])}, z)); left *= 1. - a;
  }
  if (deck > 0.) {
    sum *= 1. - deck; left = 1. - (1. - left) * (1. - deck);
    float far = high - ${float(SLICES[n - 1])}; vec3 d = normalize(vec3(ray, -1.));
    // Where the ray meets the globe, as in src/space.ts, so that the clouds stay over their place.
    float m = (R + far) * length(d.xy), b = -(R + far) * d.z;
    if (m < R) {
      float t = far * (2. * R + far) / (b + sqrt((R - m) * (R + m))); vec3 p = normalize(vec3(t * d.xy, R + far + t * d.z)); vec2 at = 2. * R * p.xy / (1. + p.z);
      float size = log2(far), k = floor(size), f = size - k; vec3 c = mix(fields(at, far, int(k)), fields(at, far, int(k) + 1), f);
      c = .5 + (c - .5) / sqrt(f * f + (1. - f) * (1. - f)); // two at once are paler than one
      float edge = .85 - 1.2 * pow(cover, 1.6), a = deck * smoothstep(edge, edge + .35, c.r) * smoothstep(0., .25, cover);
      sum += a * mix(shade, light, body(c)); left -= a;
    }
  }
  // Haze closes what the slices leave open: at 1 nothing at all is seen of what lies below.
  float haze = left * smoothstep(.35, 1., cover) * (cover >= 1. ? 1. : high > ${float(SLICES[n - 1])} ? smoothstep(.8, 1., cover) : 1.);
  sum += haze * mix(shade, light, .6); left -= haze;
  gl_FragColor = vec4(sum + (dice(ivec2(gl_FragCoord.xy), 1).x - .5) / 255. * (1. - left), cover >= 1. ? 1. : 1. - left);
}`;

export class Clouds {
  private quad; private noise; private camera = new THREE.Camera(); private last = 0;

  private constructor(private renderer: THREE.WebGLRenderer) {
    this.noise = new THREE.WebGLRenderTarget(SIDE, SIDE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
    this.quad = sheet(FRAGMENT, { noise: { value: this.noise.texture }, lens: { value: new THREE.Vector2() }, high: { value: 0 }, cover: { value: 0 }, moved: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) } }, { transparent: true, premultipliedAlpha: true });
  }

  /** Brings the shader and its noise to the graphics card. Rejects when it cannot, and leaves nothing behind then. */
  static async make(renderer: THREE.WebGLRenderer): Promise<Clouds> {
    const clouds = new Clouds(renderer), { quad, camera, noise } = clouds, make = sheet(NOISE, {});
    try {
      await linked(renderer, make, camera, noise); await linked(renderer, quad, camera, null); await picture();
      const before = renderer.getRenderTarget(); try { renderer.setRenderTarget(noise); renderer.render(make, camera); } finally { renderer.setRenderTarget(before); }
      return clouds;
    } catch (e) { clouds.dispose(); throw e; } finally { make.geometry.dispose(); make.material.dispose(); }
  }

  /** Before a flight; the colour as CSS writes it. */
  tint(color: string) { const c = new THREE.Color(color).getRGB(new THREE.Color(), THREE.SRGBColorSpace); this.quad.material.uniforms.tint.value.set(c.r, c.g, c.b); this.last = 0; }

  /** Over what is on the screen, from `high` metres straight down; `cover` as in src/rocket-path.ts. Costs nothing where there is no cloud. */
  draw(high: number, cover: number, camera: THREE.PerspectiveCamera) {
    const { renderer, quad, last } = this, u = quad.material.uniforms, e = camera.projectionMatrix.elements, before = renderer.getRenderTarget(), clear = renderer.autoClear; this.last = high;
    if (cover <= 0) return;
    // The shutter is open for half of the time between two pictures.
    u.high.value = high / 1000; u.cover.value = cover; u.lens.value.set(1 / e[0], 1 / e[5]); u.moved.value = last ? Math.min(0.15, Math.abs(Math.log(high / last)) / 2) : 0;
    try { renderer.autoClear = false; renderer.setRenderTarget(null); renderer.render(quad, this.camera); } finally { renderer.autoClear = clear; renderer.setRenderTarget(before); }
  }

  dispose() { this.noise.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); }
}
