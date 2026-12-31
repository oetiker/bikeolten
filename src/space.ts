/** The Earth as the rocket from the trampoline sees it, from 160 km up to a small ball: one triangle over the whole picture whose shader
 * meets the globe for each point, colours it from the four squares of public/space/earth.webp (tools/earth.py), and puts air and stars around it. */
import * as THREE from 'three';
import { device, once } from './device';

/** Pixels of one square in the file. */
const SIDE = 1024;

const FRAGMENT = /* glsl */`
precision highp sampler2D; // dark colours on phones; the rest is highp by the material
uniform sampler2D maps[4]; uniform vec2 lens; uniform float high, least; uniform vec3 sun; varying vec2 at_;
const float R = 6371.; // km, as all lengths here
const vec3 AIR = vec3(.27, .49, .92);

// soft: how many mip levels coarser than the finest it may be at best.
vec3 look(sampler2D map, float side, float soft, vec2 at, vec2 dx, vec2 dy){
  float wide = max(1., 2. * side / float(textureSize(map, 0).x) * exp2(soft) / max(length(dx), length(dy))); if (soft > 0.) { dx *= wide; dy *= wide; }
  vec2 s = vec2(.5, -.5) / side; return textureGrad(map, at * s + .5, dx * s, dy * s).rgb;
}
// The finest square that holds the place, over the outer 15 % of its half side going over into the next, which is four times as coarse: from half way
// on it loses its sharpness little by little, or one would see the square. Its last pixels do not count: the packing of the file has mixed them with the neighbour.
#define SQUARE(k, side) if (e < side) { float w = 1. - smoothstep(.85, .985, e / side); vec3 c = look(maps[k], side, 2. * smoothstep(.45, .92, e / side), at, dx, dy); return w < 1. ? mix(look(maps[k + 1], side * 4., 0., at, dx, dy), c, w) : c; }
vec3 ground(vec2 at){
  vec2 dx = dFdx(at), dy = dFdy(at), f = at * at; float e = sqrt(length(f)); // a square with round corners; the slopes before any branch, or lines show where the squares meet
  SQUARE(0, 256.) SQUARE(1, 1024.) SQUARE(2, 4096.)
  return look(maps[3], 16384., 0., at, dx, dy);
}

uvec3 mixed(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
// The sky as a cube with 32 x 32 cells to a side; every fourth one has a star, some 1,500 in all. Whole numbers: the same sky on every device.
float stars(vec3 d, float pixel){
  vec3 a = abs(d); int side = a.z >= max(a.x, a.y) ? 2 : a.y >= a.x ? 1 : 0; float w = side == 2 ? d.z : side == 1 ? d.y : d.x;
  vec2 f = ((side == 2 ? d.xy : side == 1 ? d.xz : d.yz) / abs(w) + 1.) * 16., cell = min(floor(f), 31.);
  uvec3 n = mixed(uvec3(uvec2(cell), uint(side * 2 + (w < 0. ? 1 : 0)))); if ((n.x & 1023u) > 250u) return 0.;
  vec3 r = vec3(n >> 12u) / 1048575.; // where in its cell, and how bright
  float size = max(pixel, .0011) * (.62 + .5 * r.z * r.z * r.z), away = length(f - cell - .2 - .6 * r.xy) / 16.;
  return exp(-away * away / (size * size)) * (.12 + .88 * pow(r.z, 4.));
}

void main(){
  vec3 d = normalize(vec3(at_ * lens, -1.)); float pixel = fwidth(at_.y) * lens.y;
  // m: how close to the middle of the Earth the ray passes. b * b - high * (2 R + high) is the same as (R - m) (R + m), and that keeps its digits from far away too.
  float m = (R + high) * length(d.xy), b = -(R + high) * d.z, t = m < R ? high * (2. * R + high) / (b + sqrt((R - m) * (R + m))) : b;
  vec3 p = normalize(vec3(t * d.xy, R + high + t * d.z)); // beside the globe: the place of its rim that is nearest
  vec3 c = ground(2. * R * p.xy / (1. + p.z));
  float day = smoothstep(-.1, .35, dot(p, sun)), light = max(least, day), slant = max(0., 1. - dot(p, -d)); // never below 0: it gets a power
  // The sea of the picture is a chart of its depths; seen from up there it is dark, and the sun shines back from it.
  float sea = smoothstep(1.3, 1.9, (c.b + .001) / (c.g + .0005)); // almost black is sea too
  c = mix(c, c * vec3(.4, .36, .3) + vec3(.002, .009, .026), sea);
  c = 1. - exp(-c * 1.9);
  c = mix(dot(c, vec3(.3, .6, .1)) * vec3(.4, .7, 1.4), c, .15 + .85 * day) * light;
  // A wide shine that gets brighter towards its middle, warm when the sun is low: one step of brightness alone looks like a grey spot.
  float back = max(0., dot(p, normalize(sun - d))); c += sea * day * mix(vec3(1., .66, .4), vec3(1., .97, .88), smoothstep(.15, .6, sun.z)) * (.05 * pow(back, 24.) + .1 * pow(back, 160.) + .3 * pow(back, 1400.));
  c = mix(c, AIR * light, .25 * exp(-high / 400.) + .6 * pow(slant, 3.));
  float out_ = max(0., m - R) / (.015 * R); // 1 where the air ends
  vec3 sky = AIR * light * .7 * exp(-3. * out_) * (1. - smoothstep(.5, 1., out_));
  if (m > R) sky += stars(d, pixel) * vec3(.95, .97, 1.);
  gl_FragColor = vec4(mix(sky, c, clamp((R - m) / max(fwidth(m), 1e-6) + .5, 0., 1.)), 1.);
  #include <colorspace_fragment>
}`;

/** The next picture, or a tenth of a second where none comes: in a hidden page. */
export const picture = () => new Promise<void>(r => { requestAnimationFrame(() => r()); setTimeout(r, 100); });
/** Seconds after which the file, or the shader (never ready once the context is lost), counts as missing. */
const PATIENCE = 20, COMPILE = 10;

/** One triangle over the whole picture; `at_` runs from -1 to 1. */
export function sheet(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters = {}) {
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
    uniforms, vertexShader: 'varying vec2 at_; void main(){ at_ = position.xy; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader,
    precision: 'highp', depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...more }));
  quad.frustumCulled = false; return quad;
}
type Sheet = ReturnType<typeof sheet>;
/** Its program ready for the screen (null) or a target, which differ. three.js only notes a broken shader, so it is asked for here. */
export async function linked(renderer: THREE.WebGLRenderer, quad: Sheet, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null) {
  const before = renderer.getRenderTarget(), gl = renderer.getContext(); let ready: Promise<unknown>;
  try { renderer.setRenderTarget(target); ready = renderer.compileAsync(quad, camera); } finally { renderer.setRenderTarget(before); }
  await Promise.race([ready, new Promise((_, no) => setTimeout(no, COMPILE * 1000, new Error('shader of the rocket too late')))]);
  const { currentProgram } = renderer.properties.get(quad.material) as { currentProgram?: { program: WebGLProgram } };
  if (gl.isContextLost() || !currentProgram || !gl.getProgramParameter(currentProgram.program, gl.LINK_STATUS)) throw new Error('shader of the rocket ' + (currentProgram ? gl.getAttachedShaders(currentProgram.program)?.map(s => gl.getShaderInfoLog(s)).join('').slice(0, 300) : ''));
}

/** Draws once where nobody sees it: only then is all of it really on the card, and the first picture of the flight does not stall. */
export function rehearse(draw: (one: THREE.WebGLRenderTarget) => void) {
  const one = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace });
  // The target takes colours as the screen does (see Post).
  one.texture.internalFormat = 'RGBA8'; (one as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  try { draw(one); } finally { one.dispose(); }
}

export class Space {
  private quad: Sheet;
  private camera = new THREE.Camera();

  private constructor(private renderer: THREE.WebGLRenderer, private maps: THREE.Texture[]) {
    this.quad = sheet(FRAGMENT, { maps: { value: maps }, lens: { value: new THREE.Vector2() }, high: { value: 0 }, least: { value: 0.3 }, sun: { value: new THREE.Vector3(0, 0, 1) } });
  }

  /** Fetches the picture, cuts it into its four squares and brings them and the shader to the graphics card, one thing a picture. Rejects when anything is missing, and leaves nothing behind then. */
  static async make(renderer: THREE.WebGLRenderer): Promise<Space> {
    const space = new Space(renderer, []), { quad, camera, maps } = space, stop = new AbortController(), late = setTimeout(() => stop.abort(new Error('earth.webp too late')), PATIENCE * 1000);
    let whole: ImageBitmap | null = null;
    try {
      const answer = await fetch(import.meta.env.BASE_URL + 'space/earth.webp', { signal: stop.signal }); if (!answer.ok) throw new Error('earth.webp ' + answer.status);
      const blob = await answer.blob(), side = device.kind === 'full' ? SIDE : SIDE / 2, plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;
      clearTimeout(late);
      // Unpacked once and cut from that; where a browser cannot, each square from the file.
      whole = await createImageBitmap(blob, plain).catch(() => null);
      for (let k = 0; k < 4; k++) {
        const t = once(new THREE.Texture(await createImageBitmap(whole ?? blob, (k & 1) * SIDE, (k >> 1) * SIDE, SIDE, SIDE, { ...plain, resizeWidth: side, resizeHeight: side, resizeQuality: 'high' })));
        t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; maps.push(t);
        await picture(); renderer.initTexture(t);
      }
      whole?.close(); await picture();
      await linked(renderer, quad, camera, null);
      await picture(); rehearse(one => space.draw(4e5, new THREE.PerspectiveCamera(), one));
      return space;
    } catch (e) { space.dispose(); throw e; } finally { clearTimeout(late); whole?.close(); }
  }

  /** Unit vector to the sun, x east, y north, z up over Olten; `least`: light on the dark side, 0 to 1. */
  sun(to: THREE.Vector3, least: number) { const u = this.quad.material.uniforms; u.sun.value.copy(to); u.least.value = least; }

  /** Straight down from `high` metres over the trampoline, north up, straight to the screen; of the camera only the opening counts. */
  draw(high: number, camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget | null = null) {
    const { renderer, quad } = this, u = quad.material.uniforms, e = camera.projectionMatrix.elements, before = renderer.getRenderTarget();
    u.high.value = high / 1000; u.lens.value.set(1 / e[0], 1 / e[5]);
    try { renderer.setRenderTarget(target); renderer.render(quad, this.camera); } finally { renderer.setRenderTarget(before); }
  }

  dispose() {
    for (const t of this.maps) { (t.image as ImageBitmap | null)?.close?.(); t.dispose(); }
    this.quad.geometry.dispose(); this.quad.material.dispose();
  }
}
