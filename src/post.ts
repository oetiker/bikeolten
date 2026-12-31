import * as THREE from 'three';
import { linked } from './warm';
import { device } from './device';

const VERTEX = 'varying vec2 uv_; void main(){ uv_ = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

/** Shared by the passes: view-space position from the depth buffer. */
const DEPTH = /* glsl */`
uniform highp sampler2D depth; uniform vec4 lens; uniform vec2 texel; varying vec2 uv_;
float far_(vec2 p){ float d = texture2D(depth, p).r * 2. - 1.; return lens.w / (lens.z + d); }
// Snapped to the pixel that is read: position and depth must belong together, or slanted walls get streaks.
vec3 at(vec2 p){ vec2 s = vec2(textureSize(depth, 0)); p = (floor(p * s) + .5) / s; float z = far_(p); return vec3((p * 2. - 1.) * lens.xy * z, -z); }`;

/**
 * Renders the scene, darkens corners and contact lines (screen-space ambient occlusion) and shows the result.
 * Below level 2 the occlusion is left out.
 */
export class Post {
  level = 2;
  /** Phones: the scene goes straight to the screen, and the targets below never get any memory. */
  private direct = device.direct;
  private scene_: THREE.WebGLRenderTarget; private half: THREE.WebGLRenderTarget; private soft: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  private camera = new THREE.Camera();
  private occlusion: THREE.ShaderMaterial; private blur: THREE.ShaderMaterial; private show: THREE.ShaderMaterial;
  private lens = new THREE.Vector4();

  constructor(private renderer: THREE.WebGLRenderer) {
    this.scene_ = new THREE.WebGLRenderTarget(4, 4, { samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType), colorSpace: THREE.SRGBColorSpace });
    // Tone mapping and sRGB belong before the multisample resolve, or bright edges get jagged. three does that only
    // for the screen and for targets with this flag.
    (this.scene_ as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.scene_.texture.internalFormat = 'RGBA8'; // the shaders write sRGB themselves
    this.half = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, format: THREE.RGFormat, type: THREE.HalfFloatType });
    this.soft = this.half.clone();
    const pass = (uniforms: Record<string, unknown>, fragmentShader: string) => new THREE.ShaderMaterial({
      uniforms: { depth: { value: this.scene_.depthTexture }, lens: { value: this.lens }, texel: { value: new THREE.Vector2() }, ...Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) },
      vertexShader: VERTEX, fragmentShader: DEPTH + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    this.occlusion = pass({}, /* glsl */`
      // Horizon search in four directions around each pixel, once for contact lines and once for corners of rooms and eaves.
      float search(vec3 p, vec3 n, float reach, float turn, float jitter){
        float size = reach / (lens.y * 2. * -p.z), sum = 0.;
        size = min(size, .22);
        if (size < texel.y * 1.5) return 0.;
        for (int i = 0; i < 4; i++) {
          float a = turn + float(i) * 1.5708; vec2 dir = vec2(cos(a) * lens.y / lens.x, sin(a)); float top = .1;
          for (int k = 0; k < 3; k++) {
            float r = (float(k) + jitter) / 3.; vec3 q = at(uv_ + dir * size * max(r * r, texel.y * 1.2 / size)) - p; float l = length(q);
            top = max(top, dot(q, n) / (l + .0001) * (1. - smoothstep(reach * .5, reach * 1.1, l)));
          }
          sum += top * top - .01; // share of the light from this side that is hidden
        }
        return sum / 4.;
      }
      void main(){
        vec3 p = at(uv_);
        if (-p.z > 160.) { gl_FragColor = vec4(1., -p.z, 0., 1.); return; }
        vec2 e = texel; vec3 l = at(uv_ - vec2(e.x, 0.)), r = at(uv_ + vec2(e.x, 0.)), d = at(uv_ - vec2(0., e.y)), u = at(uv_ + vec2(0., e.y));
        vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l, dy = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d, n = normalize(cross(dx, dy));
        vec2 c = floor(uv_ / texel); vec2 m = mod(c, 4.);
        // A 4 x 4 pattern of directions and distances; the blur covers exactly one pattern and so removes it.
        float noise = (mod(m.x + m.y, 4.) * 4. + m.x + .5) / 16., noise2 = (mod(m.y - m.x + 4., 4.) + .5) / 4.;
        p += n * -p.z * .0012;
        float o = search(p, n, .45, noise * 1.5708, .25 + .75 * noise2) * .9 + search(p, n, 2.2, noise * 1.5708, .25 + .75 * noise2) * .8;
        gl_FragColor = vec4(mix(clamp(1. - o * 1.25, 0., 1.), 1., smoothstep(60., 150., -p.z)), -p.z, 0., 1.);
      }`);
    this.blur = pass({ source: null, dir: new THREE.Vector2() }, /* glsl */`uniform sampler2D source; uniform vec2 dir;
      void main(){ vec2 m = texture2D(source, uv_).rg; float sum = m.x, w = 1.;
        for (int i = -2; i <= 2; i++) if (i != 0) { vec2 s = texture2D(source, uv_ + dir * float(i)).rg; float k = (abs(i) == 2 ? .5 : 1.) * (1. - smoothstep(.5, 1., abs(s.y - m.y) / (m.y * .03 + .05))); sum += s.x * k; w += k; }
        gl_FragColor = vec4(sum / w, m.y, 0., 1.); }`);
    this.show = pass({ color: null, ao: null, haze: 0, on: 1 }, /* glsl */`uniform sampler2D color, ao; uniform float haze, on;
      void main(){
        vec3 c = texture2D(color, uv_).rgb;
        if (on > .5) {
          // Pick the half-size samples that lie at the same depth, so that nothing glows around edges.
          float z = far_(uv_), sum = 0., w = 0.; vec2 t = texel * 2.;
          for (int i = 0; i < 4; i++) { vec2 s = texture2D(ao, uv_ + (vec2(float(i & 1), float(i >> 1)) - .5) * t).rg; float k = 1. / (.004 + abs(s.y - z) / z); sum += s.x * k; w += k; }
          float a = sum / w; a = mix(1., a, exp(-haze * haze * z * z));
          // Light sources and sunlit surfaces keep more of their brightness than shaded ones.
          float bright = dot(c, vec3(.3, .6, .1)); a = mix(a, 1., smoothstep(.55, 1., bright) * .55);
          c *= mix(vec3(pow(a, .8)), vec3(a), vec3(.75, .9, 1.) * .6 + .2);
        }
        gl_FragColor = vec4(c, 1.);
      }`);
    this.quad.frustumCulled = false;
  }

  /** Target for shader compilation; its programs differ from those for other textures. */
  get target() { return this.direct ? null : this.scene_; }

  resize() {
    if (this.direct) return;
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.scene_.setSize(s.x, s.y);
    const w = Math.ceil(s.x / 2), h = Math.ceil(s.y / 2);
    this.half.setSize(w, h); this.soft.setSize(w, h);
    this.occlusion.uniforms.texel.value.set(1 / w, 1 / h); this.blur.uniforms.texel.value.set(1 / w, 1 / h); this.show.uniforms.texel.value.set(1 / s.x, 1 / s.y);
  }

  /** Prepares the passes beside each other and without holding up the page, or the first picture would have to wait for them. `last`: only the one that brings a picture to the canvas. */
  compile(last = false) {
    if (this.direct) return Promise.resolve([]);
    const { renderer, quad } = this, before = renderer.getRenderTarget();
    const all = ([[this.occlusion, this.half], [this.blur, this.soft], [this.show, null]] as const).slice(last ? 2 : 0).map(([m, target]) => { quad.material = m; renderer.setRenderTarget(target); return linked(renderer, renderer.compileAsync(quad, this.camera)); });
    renderer.setRenderTarget(before);
    return Promise.all(all);
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m; this.renderer.setRenderTarget(target); this.renderer.render(this.quad, this.camera);
  }

  /**
   * Draws the scene to make the graphics card ready for it, without showing anything: into a target of a few pixels made like the real one, or on phones into one pixel of the canvas, which is all there is.
   * The page shows the canvas after a break, so there the next picture has to cover it.
   */
  dry(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer } = this, before = renderer.getRenderTarget();
    if (this.direct) { this.times++; const was = renderer.getScissor(new THREE.Vector4()), on = renderer.getScissorTest(); renderer.setRenderTarget(null); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); try { renderer.render(scene, camera); } finally { renderer.setScissor(was); renderer.setScissorTest(on); renderer.setRenderTarget(before); } return; }
    if (!this.small) { this.small = this.scene_.clone(); this.small.setSize(4, 4); (this.small as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true; }
    renderer.setRenderTarget(this.small); try { renderer.render(scene, camera); } finally { renderer.setRenderTarget(before); }
  }
  private small: THREE.WebGLRenderTarget | null = null;
  /** How often something was drawn into the canvas: whoever wants to leave a picture there sees whether it still is. */
  times = 0;
  /** After the last `dry`. */
  dried() { this.small?.dispose(); this.small?.depthTexture?.dispose(); this.small = null; }

  /** `level` for this picture only: src/prologue.ts wants depth and smooth edges, but never the occlusion. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, level = this.level) {
    const { renderer } = this; this.times++;
    if (this.direct) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    renderer.setRenderTarget(this.scene_); renderer.render(scene, camera);
    const { calls, triangles } = renderer.info.render, e = camera.projectionMatrix.elements;
    // Depth back to distance: ndc = -e10 + e14 / distance.
    this.lens.set(1 / e[0], 1 / e[5], e[10], e[14]);
    const u = this.show.uniforms;
    if (level > 1) {
      this.pass(this.occlusion, this.half);
      const b = this.blur.uniforms;
      b.source.value = this.half.texture; b.dir.value.set(1 / this.half.width, 0); this.pass(this.blur, this.soft);
      b.source.value = this.soft.texture; b.dir.value.set(0, 1 / this.half.height); this.pass(this.blur, this.half);
    }
    u.color.value = this.scene_.texture; u.ao.value = this.half.texture; u.on.value = level > 1 ? 1 : 0;
    u.haze.value = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0;
    this.pass(this.show, null);
    renderer.info.render.calls = calls; renderer.info.render.triangles = triangles;
  }
}
