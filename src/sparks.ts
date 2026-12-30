/**
 * Every spark, trail, glow and wisp of smoke of the show in src/finale.ts: one instanced draw call. A spark is a narrow strip of the size it has in the world, bent along the way
 * it has flown in the last moments; the vertex shader works out all movement from the time since the burst, so nothing is sent to the graphics card but a few numbers a frame.
 */
import * as THREE from 'three';
import { device } from './device';

/** What a burst looks like. Bloom: a ball that changes its colour. Willow: gold that hangs down for long. Ring: around a small ball. Palm: a few thick arms. Glitter: twinkles at its end. Firs: the three of Olten. Shower: around the bike. */
export const enum Form { Bloom, Willow, Ring, Palm, Glitter, Firs, Shower }
/** Bursts at a time, and sparks in one. */
export const ROOM = 18; const EACH = device.kind === 'full' ? 330 : device.kind === 'phone' ? 210 : 120;
/** Of these: one glow, some smoke, and what trails behind the rocket on its way up. */
const PUFFS = 7, TRAIL = 60, ROWS = 6;
export type Tint = [r: number, g: number, b: number];

/** Points along the outline of three firs, about two units wide and high; the third number is 0 green, 1 golden trunk, 2 white tip. */
function firs(n: number): Float32Array {
  const half = [[0, 1], [0.3, 0.6], [0.15, 0.6], [0.41, 0.22], [0.19, 0.22], [0.52, -0.2], [0.09, -0.2], [0.09, -0.46]], line = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
  const long = line.slice(1).map(([x, y], i) => Math.hypot(x - line[i][0], y - line[i][1])), whole = long.reduce((a, b) => a + b), out = new Float32Array(n * 3);
  const trees = [[0, 1.06, 0.06, 0.38], [-0.93, 0.8, -0.13, 0.31], [0.93, 0.8, -0.13, 0.31]]; // middle, size, foot, share of the points
  let k = 0; trees.forEach(([mx, size, my, share], t) => {
    const m = t < 2 ? Math.floor(n * share) : n - k;
    for (let i = 0; i < m; i++, k++) {
      let d = (i + 0.5) / m * whole, s = 0; while (s < long.length - 1 && d > long[s]) d -= long[s++]; const f = d / long[s], a = line[s], b = line[s + 1], x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
      out.set([mx + x * size, my + y * size, y > 0.93 ? 2 : y < -0.21 ? 1 : 0], k * 3);
    }
  });
  return out;
}

export class Sparks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** burst: place and seconds since; start: where the rocket leaves and how long it rises; form: Form, size in metres, life in seconds, direction in which the firs are seen. */
  readonly burst: THREE.Vector4[]; readonly start: THREE.Vector4[]; readonly form: THREE.Vector4[]; readonly inks: THREE.Vector3[];

  constructor(at: THREE.Vector3) {
    const many = (n: number) => Array.from({ length: n }, () => new THREE.Vector4()); this.burst = many(ROOM); this.start = many(ROOM); this.form = many(ROOM); this.inks = Array.from({ length: ROOM * 2 }, () => new THREE.Vector3());
    const g = new THREE.InstancedBufferGeometry(), strip: number[] = [], index: number[] = [];
    for (let r = 0; r < ROWS; r++) { strip.push(-1, r / (ROWS - 1), 0, 1, r / (ROWS - 1), 0); if (r) { const a = r * 2; index.push(a - 2, a - 1, a, a, a - 1, a + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3)); g.setIndex(index);
    const seed = new Uint16Array(ROOM * EACH * 4), tree = new Float32Array(ROOM * EACH * 3), points = firs(EACH - PUFFS); for (let i = 0; i < seed.length; i++) seed[i] = Math.random() * 65535;
    for (let s = 0; s < ROOM; s++) tree.set(points, (s * EACH + PUFFS) * 3);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4, true)); g.setAttribute('tree', new THREE.InstancedBufferAttribute(tree, 3)); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
      // Added to a dark sky; before a bright one the colour takes the place of what is behind it, or it would only turn white.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { burst: { value: this.burst }, start: { value: this.start }, form: { value: this.form }, inks: { value: this.inks }, day: { value: 0 }, mist: { value: 0 }, power: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec4 seed; attribute vec3 tree;
        uniform vec4 burst[${ROOM}], start[${ROOM}], form[${ROOM}]; uniform vec3 inks[${ROOM * 2}]; uniform float mist;
        varying vec2 p; varying vec4 ink; varying float len, soft, hot;
        vec4 B, S, F; vec3 aim; float drag, fall, quick; int own;
        vec3 way(float t){ // where this spark is, t seconds after the burst
          int kind = int(F.x + .5);
          if (B.w < 0.) { // sparks that the rocket loses on its way up, and the rocket itself
            float up = clamp((t + S.w) / S.w, 0., 1.), k = 1. - (1. - up) * (1. - up), w = up * 9. + F.w * 3.;
            vec3 q = mix(S.xyz - B.xyz, vec3(0.), k); return q + vec3(sin(w), 0., cos(w * 1.3)) * .012 * F.y * (1. - up);
          }
          t = max(t, 0.);
          if (kind == ${Form.Shower}) { // around the bike, turning and rising
            float a = seed.x * 6.283 + t * (1.1 + seed.y), h = fract(seed.z + t * (.16 + .1 * seed.w)), r = .55 + .45 * seed.y + .12 * sin(a * 3. + seed.w * 6.);
            return vec3(sin(a) * r, h * 1.75, cos(a) * r) * F.y;
          }
          float e = 1. - exp(-drag * t), sink = fall * (t - e / drag);
          return aim * F.y * quick * e - vec3(0., sink * F.y, 0.);
        }
        void main(){
          int slot = gl_InstanceID / ${EACH}; own = gl_InstanceID - slot * ${EACH}; B = burst[slot]; S = start[slot]; F = form[slot];
          float t = B.w; int kind = int(F.x + .5); gl_Position = vec4(0., 0., -2., 1.); p = vec2(0.); ink = vec4(0.); len = soft = hot = 0.;
          if (F.y <= 0. || t > F.z || t < -S.w || (t < 0. && own >= ${PUFFS + TRAIL})) return;
          vec3 one = inks[slot * 2], two = inks[slot * 2 + 1]; vec2 q = vec2(position.x, 1. - position.y * 2.);
          if (own < ${PUFFS}) { // soft round ones: the glow of the burst, then its smoke
            if (kind == ${Form.Shower} || (t < 0. && own > 0)) return;
            vec3 at = vec3(0.); float size, much;
            if (t < 0.) { at = way(t); size = F.y * .11; much = .5 * smoothstep(-S.w, -S.w + .3, t) * smoothstep(0., -.25, t); one = vec3(1., .72, .4); }
            else if (own == 0) { size = F.y * (.75 + .5 * (1. - exp(-t * 2.))) * (1. + mist); much = (.30 + .2 * mist) * smoothstep(0., .24, t) * exp(-t * (kind == ${Form.Willow} ? .7 : 1.5)) * (kind == ${Form.Firs} ? .45 : 1.); }
            else { float e = 1. - exp(-t * 1.6); vec3 d = seed.xyz * 2. - 1.; at = d * F.y * .55 * e + vec3(t * .9, -t * .25, t * .4); size = F.y * (.34 + .3 * seed.w) * (.5 + .7 * e + t * .05); much = .055 * smoothstep(.15, 1.1, t) * smoothstep(F.z, F.z * .45, t); one = mix(one, vec3(.62, .64, .7), smoothstep(.2, 2.2, t) * .75); }
            vec4 v = modelViewMatrix * vec4(B.xyz + at, 1.); v.xy += q * size; p = q; ink = vec4(one, much); soft = own == 0 ? 1. : 2.; gl_Position = projectionMatrix * v; return;
          }
          // The direction from the burst, evenly over a ball.
          float up = seed.x * 2. - 1., a = seed.y * 6.283, strength, lag, wide = .028; vec3 ball = vec3(sqrt(1. - up * up) * vec2(sin(a), cos(a)), up).xzy, hue; aim = ball; drag = 2.3; fall = .11; quick = .86 + .14 * seed.z; lag = .2;
          float life = clamp(t / F.z, 0., 1.), swell = smoothstep(0., .2, t), gone = 1. - smoothstep(.5, .92, life + (seed.w - .5) * .3), late = smoothstep(.3, .6, life), twinkle = .5 + .5 * sin(t * (9. + 9. * seed.z) + seed.x * 40.);
          strength = swell * gone; hue = mix(one, two, smoothstep(.22, .5, life + (seed.z - .5) * .1)); hot = exp(-t * 2.6);
          if (t < 0.) { // the later the number, the longer ago it was lost
            float s = float(own - ${PUFFS}) / ${TRAIL}.; lag = s < .02 ? .1 : .05; t -= s * s * 1.1; float ago = B.w - t; if (t < -S.w) return;
            strength = (1. - s) * (s < .02 ? 1. : .55 * (.4 + .6 * twinkle)) * smoothstep(0., .25, B.w - t + .25) * smoothstep(0., -.12, B.w); hue = vec3(1., .66, .3); hot = .4 * (1. - s); wide = .016; B.xyz += (seed.xyz - .5) * ago * F.y * .09 - vec3(0., ago * ago * F.y * .05, 0.);
          }
          else if (kind == ${Form.Willow}) { drag = 1.3; fall = .25; quick = .3 + .7 * sqrt(seed.z); lag = 1.5 * smoothstep(0., 1.5, t); wide = .017; hue = mix(one, two, smoothstep(.1, .8, life)); strength *= mix(1., .45 + .55 * twinkle, late) * .8; aim.y = aim.y * .85 + .12; }
          else if (kind == ${Form.Ring}) {
            if (own % 5 < 2) { quick = .4 * pow(seed.z, .33); hue = two; } // the ball within
            else { float b = float(own) * 2.39996; vec3 n = normalize(vec3(sin(F.w) * .75, .8, cos(F.w) * .75)), u = normalize(cross(n, vec3(.3, .1, 1.))), w = cross(n, u); aim = u * sin(b) + w * cos(b); quick = .96 + .04 * seed.z; hue = one; }
          }
          else if (kind == ${Form.Palm}) { // arms of many sparks each, one behind the other
            float arm = float(own % 15), up_ = 1. - (arm + .5) / 15. * 1.55, b = arm * 2.39996 + F.w; aim = vec3(sqrt(max(0., 1. - up_ * up_)) * sin(b), up_, sqrt(max(0., 1. - up_ * up_)) * cos(b)) + (seed.xyz - .5) * .09; aim.y += .18;
            quick = .3 + .7 * pow(seed.w, .6); drag = 1.7; fall = .2; lag = .55 * smoothstep(0., .5, t); wide = .026; hue = mix(one, two, smoothstep(.25, .75, life)); strength *= .7;
          }
          else if (kind == ${Form.Glitter}) { lag = .42 * smoothstep(0., .45, t); fall = .14; drag = 1.8; hue = mix(one, two, late); strength *= mix(1., .25 + twinkle, late); wide = mix(.024, .02, late); }
          else if (kind == ${Form.Firs}) {
            float s = sin(F.w), c = cos(F.w); aim = vec3(c * tree.x, tree.y, -s * tree.x) + (seed.xyz - .5) * .02; quick = 1.; drag = 3.; fall = .035; lag = .03; wide = .03; hot = .5 * exp(-t * 2.);
            hue = tree.z > 1.5 ? vec3(1., .98, .9) : tree.z > .5 ? two : one; strength = swell * (1. - smoothstep(.62, .97, life + (seed.w - .5) * .16)) * (.82 + .18 * twinkle) * (tree.z > 1.5 ? 1.2 : 1.);
          }
          else if (kind == ${Form.Shower}) { lag = .1; wide = .009; hue = mix(one, two, seed.w); float h = fract(seed.z + t * (.16 + .1 * seed.w)); strength = smoothstep(0., 1., t) * (1. - smoothstep(.6, 1., life)) * (.25 + .75 * twinkle) * smoothstep(0., .12, h) * smoothstep(1., .7, h); hot = .1; if (own > ${PUFFS + 110}) return; }
          if (B.w > 0. && kind != ${Form.Shower}) strength *= mix(.2, 1., smoothstep(0., .5, t)); // while they are still close together they would be one white disc
          if (strength < .004) return;
          // A strip along the way flown in the last moments, turned towards the eye, with round ends.
          vec4 head = modelViewMatrix * vec4(B.xyz + way(t), 1.), here = modelViewMatrix * vec4(B.xyz + way(t - lag * position.y), 1.), on = modelViewMatrix * vec4(B.xyz + way(t - lag * position.y - .02), 1.), tail = modelViewMatrix * vec4(B.xyz + way(t - lag), 1.);
          vec2 along = here.xy * on.z - on.xy * here.z; along = here.z < 0. ? -along : along; along = dot(along, along) > 1e-9 ? normalize(along) : vec2(0., 1.);
          float w = max(F.y * wide * (1. + mist * .6), -head.z * .0021); vec2 span = head.xy / head.z - tail.xy / tail.z; len = length(span) * -head.z / w;
          vec4 v = here; v.xy += (vec2(along.y, -along.x) * position.x + along * (position.y < .01 ? 1. : position.y > .99 ? -1. : 0.)) * w;
          p = vec2(position.x, position.y < .01 ? 1. : position.y > .99 ? -len - 1. : -len * position.y); ink = vec4(hue, strength); gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */`
        uniform float day, power; varying vec2 p; varying vec4 ink; varying float len, soft, hot;
        void main(){
          vec3 c; float much;
          if (soft > .5) { float r = max(0., 1. - dot(p, p)); much = ink.a * r * r * (soft > 1.5 ? 1. : .35 + .65 * r * r); c = ink.rgb; much *= 1. - day * (soft > 1.5 ? 0. : .75); }
          else {
            float back = max(0., -p.y), y = p.y > 0. ? p.y : p.y < -len ? p.y + len : 0., r = max(0., 1. - p.x * p.x - y * y), tail = 1. - clamp(back / max(len, .001), 0., 1.) * min(1., len * .5), core = smoothstep(.62, .98, r);
            much = ink.a * tail * tail * (core * .95 + r * r * r * .42); c = mix(ink.rgb, vec3(1., .97, .9), core * clamp(hot + .1 * tail, 0., 1.) * (1. - day * .7));
          }
          much *= power; gl_FragColor = vec4(c * mix(1., .92, day) * much, min(1., much * (soft > 1.5 ? 1. : 1.25)) * day);
        }` }));
    this.mesh.position.copy(at); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }

  /** Draws no more than is needed. */
  count() { let last = 0; this.form.forEach((f, i) => { if (f.y > 0) last = i + 1; }); this.mesh.geometry.instanceCount = last * EACH; this.mesh.visible = last > 0; }
  end() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
