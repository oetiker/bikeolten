/**
 * Snow that lies, snow that falls, and the colours of the land over the year.
 *
 * Every MeshStandardMaterial gets its snow here, in one place: whatever looks up is white, by its normal, without geometry or textures. A material
 * takes less or none of it with `less(material, share)`. The ground (src/ground.ts, src/far.ts) knows its surfaces and lays its own.
 */
import * as THREE from 'three';
import { device } from './device';
import { light } from './glass';
import { random } from './kit';
import { SEASON } from './season';
import type { World } from './world';

/** What the shaders read: snow that lies (it comes and goes within a second or two), green, autumn. A plain object, because three.js copies vectors for every material but hands on objects. */
const year = { x: SEASON.snow.value, y: SEASON.green.value, z: SEASON.autumn.value, w: 0 };

/**
 * Places below a roof where things stand that look up: middle x and z, direction of the length; half length, half width, lowest and highest point.
 * The ground does not need them, it sees all roofs in its masks. Alte Brücke, train shed, roofs of the platforms, Stadthaus, underpass at the Ländiweg, link below the station Hammer, overhang of the Kantonsspital.
 */
const ROOFED: [x: number, z: number, dx: number, dz: number, long: number, wide: number, low: number, high: number][] = [
  [46.3, 100.4, 0.957, 0.291, 42.6, 4.2, 392, 397.7], [263.4, -186.3, 0.1037, -0.9946, 101, 20.4, 390, 403.6],
  [130.61, -94.14, -0.3035, 0.9528, 8.4, 1.6, 389, 394.4], [-47.51, -711.73, 0.9903, 0.1391, 3.6, 8.1, 395, 405.5],
  [-517.4, 208.1, -0.53186, 0.84683, 34, 7, 397, 402],
  [91.48, 113.72, 0.957, 0.2902, 6.4, 3.65, 386, 393.7], // the two arches of the Alte Brücke
  [757.76, 355.54, -0.7363, 0.6766, 5.2, 1.2, 414, 428], // porch of the Friedenskirche
  [-532.92, -196.88, 0.5016, 0.8651, 15.9, 16.5, 405, 410.7], // open ground floor of the Pauluskirche
  [670.98, 280.30, 0.8331, 0.5531, 4.7, 4.7, 405, 412.6], // canopy of the Marienkirche
];
const roofed = new Float32Array(ROOFED.flat());
/** Small roofs that only the falling flakes know, which costs the other materials nothing: hall and shelter of the station of Trimbach. */
const SMALL: typeof ROOFED = [[-27.4, -1739.28, -0.8728, 0.4882, 2.3, 1.75, 422, 426.3], [-45.19, -1728.99, -0.8728, 0.4882, 3.9, 1.8, 423, 426.7]];
const EVERY = [...ROOFED, ...SMALL];

const COLOURS = /* glsl */`
uniform vec4 snowfall; uniform vec4 roofed[${ROOFED.length * 2}];
const vec3 SNOW_WHITE = vec3(.77, .82, .89);
float snowThin = 0.; // a material may set it: where the snow lies thinner, 0 to 1
float snowFree = 0.; // 1 where none lies: below a roof, or swept
float snowHash(vec2 p){ p = fract(mod(p, 509.) * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float snowNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x), mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y); }`;
const UNDER = /* glsl */`
bool underRoof(vec3 at){
  for (int i = 0; i < ${ROOFED.length}; i++) { vec4 a = roofed[i * 2], b = roofed[i * 2 + 1]; vec2 q = at.xz - a.xy;
    if (abs(dot(q, a.zw)) < b.x && abs(a.z * q.y - a.w * q.x) < b.y && at.y > b.z && at.y < b.w) return true; }
  return false; }`;
/** Colour of a meadow: as given in summer, fresh in spring, dull in autumn, pale in winter. */
const MEADOW = /* glsl */`
vec3 meadow(vec3 c){
  if (snowfall.y > .999 && snowfall.z < .001) return c;
  float l = dot(c, vec3(.3, .6, .1));
  vec3 out_ = mix(l * vec3(1.42, 1.22, .58), c * vec3(1.1, 1.22, .8), smoothstep(.15, .85, snowfall.y));
  out_ = mix(out_, c, smoothstep(.86, 1., snowfall.y));
  return mix(out_, l * vec3(1.32, 1.1, .46), snowfall.z * .75); }`;

const pars = 'lights_physical_pars_fragment', body = 'lights_physical_fragment';
THREE.ShaderChunk[pars] = COLOURS + UNDER + MEADOW + THREE.ShaderChunk[pars];
if (!THREE.ShaderChunk[body].includes('diffuseColor.rgb')) console.warn('three.js changed its physical material; see src/snow.ts');
THREE.ShaderChunk[body] = /* glsl */`
#ifndef SNOW
#define SNOW 1.
#endif
if (snowfall.x > 0. && SNOW > 0. && snowFree < .5) {
	float up_ = dot(nonPerturbedNormal, viewMatrix[1].xyz); if (dot(nonPerturbedNormal, vViewPosition) < 0.) up_ = -up_; // some faces are wound the wrong way round
	if (up_ > .2) {
		vec3 at_ = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz; float away_ = dot(vViewPosition, vViewPosition);
		if (away_ > 1e6 || !underRoof(at_)) {
			// Steep roofs keep less: there the tiles show in patches. Far away the patches become an even veil.
			float patch_ = away_ > 6e4 ? .5 : mix(snowNoise(at_.xz * .8 + at_.y * .5) * .45 + snowNoise(at_.xz * 3.7 + at_.y * 1.3) * .55, .5, smoothstep(1e4, 6e4, away_));
			float even_ = smoothstep(.88, .97, up_), lies_ = smoothstep(-.05, .96, up_) + (patch_ - .5) * .62 + even_ * .5 - snowThin * (1. - even_);
			lies_ = smoothstep(.32, .98, lies_) * snowfall.x * SNOW;
			diffuseColor.rgb = mix(diffuseColor.rgb, SNOW_WHITE * (.93 + .12 * patch_), lies_);
			roughnessFactor = mix(roughnessFactor, .95, lies_); metalnessFactor *= 1. - lies_;
			normal = normalize(mix(normal, nonPerturbedNormal, lies_ * .75));
		}
	}
}
` + THREE.ShaderChunk[body];
Object.assign(THREE.ShaderLib.physical.uniforms, { snowfall: { value: year }, roofed: { value: roofed } });

/** Gives a material only a share of the snow, or none: what moves, what is swept, what is driven on. */
export function less<T extends THREE.MeshStandardMaterial>(m: T, share = 0): T { m.defines = { ...m.defines, SNOW: share.toFixed(2) }; return m; }

const SIDE = 26; // metres: the box of flakes that goes with the eye
const TRACK = 220, STEP = 0.3; // points of the tyre track and metres between them

/** Falling flakes and the track of the tyres. */
export class Snow {
  readonly group = new THREE.Group();
  private flakes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> | null = null; private drift = new THREE.Vector3(); private clock = 0; private open = 0;
  private track: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private head = 0; private last = { x: 1e9, z: 0 }; private was = false;

  constructor(private world: World) {
    const count = device.kind === 'safe' ? 0 : device.kind === 'phone' ? 700 : 2600;
    if (count) {
      const g = new THREE.InstancedBufferGeometry(), seed = new Uint16Array(count * 4), r = random(96); for (let i = 0; i < seed.length; i++) seed[i] = r() * 65535;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4, true)); g.instanceCount = count;
      this.flakes = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
        uniforms: { from: { value: new THREE.Vector3() }, clock: { value: 0 }, share: { value: 0 }, tone: { value: new THREE.Color() }, roofed: { value: new Float32Array(EVERY.flat()) } },
        vertexShader: /* glsl */`attribute vec4 seed; uniform vec3 from; uniform float clock, share; uniform vec4 roofed[${EVERY.length * 2}]; varying vec2 p; varying float strength; ${UNDER.replace(`< ${ROOFED.length};`, `< ${EVERY.length};`)}
          void main(){
            vec3 q = mod(seed.xyz * ${SIDE.toFixed(1)} + from + vec3(0., -clock * (seed.w * .5), 0.) + .35 * sin(clock * (.6 + seed.yzx) + seed.zxy * 40.) * vec3(1., .15, 1.), ${SIDE.toFixed(1)}) - ${(SIDE / 2).toFixed(1)};
            vec4 v = viewMatrix * vec4(q, 0.); float d = length(q), size = .008 + .014 * fract(seed.w * 7.3), least = d / (projectionMatrix[1][1] * 420.);
            strength = smoothstep(.5, 1.6, d) * smoothstep(${(SIDE * 0.5).toFixed(1)}, ${(SIDE * 0.32).toFixed(1)}, d) * min(1., size / least) * .85;
            if (fract(seed.w * 31.7) > share || underRoof(q + cameraPosition)) strength = 0.;
            p = position.xy; v.w = 1.; v.xy += position.xy * max(size, least); gl_Position = strength > 0. ? projectionMatrix * v : vec4(0., 0., -2., 1.); }`,
        fragmentShader: /* glsl */`uniform vec3 tone; varying vec2 p; varying float strength;
          void main(){ gl_FragColor = vec4(tone, strength * smoothstep(1., .25, length(p)));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` }));
      this.flakes.frustumCulled = false; this.flakes.renderOrder = 5; this.group.add(this.flakes);
    }
    // Two corners for every point; `mark` holds the side, whether the tyre touched snow there, and the number of the point.
    const g = new THREE.BufferGeometry(), index: number[] = []; for (let i = 0; i < TRACK; i++) { const a = i * 2, b = (i + 1) % TRACK * 2; index.push(a, a + 1, b, b, a + 1, b + 1); }
    for (const name of ['position', 'mark']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(TRACK * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(index);
    this.track = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { head: { value: 0 }, snow: { value: 0 } },
      vertexShader: 'attribute vec3 mark; uniform float head; varying float side, on; void main(){ side = mark.x; float age = head - mark.z; on = mark.y * smoothstep(' + (TRACK - 4).toFixed(1) + ', ' + (TRACK * 0.6).toFixed(1) + ', age); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float snow; varying float side, on; void main(){ gl_FragColor = vec4(.10, .13, .19, on * snow * .42 * smoothstep(1., .45, abs(side))); }' }));
    this.track.frustumCulled = false; this.track.renderOrder = 1; this.group.add(this.track); this.group.visible = year.x > 0;
  }

  /** `ride`: where the bike is, null while nobody rides. */
  update(dt: number, eye: THREE.Vector3, ride: { position: THREE.Vector3; heading: number; airborne: boolean } | null) {
    const wish = SEASON.snow.value; year.x += THREE.MathUtils.clamp(wish - year.x, -dt / 1.5, dt / 1.5); year.y = SEASON.green.value; year.z = SEASON.autumn.value;
    this.group.visible = year.x > 0; if (!this.group.visible) return;
    if (this.flakes) {
      const { world } = this, u = this.flakes.material.uniforms, { x, y, z } = eye, wrap = (v: number) => (v % SIDE + SIDE) % SIDE;
      const inside = world.bores.ceiling(x, z, y) < Infinity || EVERY.some(([a, b, dx, dz, long, wide, low, high]) => Math.abs((x - a) * dx + (z - b) * dz) < long && Math.abs((z - b) * dx - (x - a) * dz) < wide && y > low && y < high) || (world.deck(x, z) ?? -1e9) > y + 1;
      this.open += THREE.MathUtils.clamp((inside ? 0 : 1) - this.open, -dt * 3, dt * 3); this.clock = (this.clock + dt) % 3600;
      const gust = 0.5 + 0.5 * Math.sin(this.clock * 0.21); this.drift.x = wrap(this.drift.x + dt * (0.35 + 0.5 * gust)); this.drift.y = wrap(this.drift.y - dt * 0.95); this.drift.z = wrap(this.drift.z + dt * 0.25 * gust);
      (u.from.value as THREE.Vector3).set(wrap(this.drift.x - x), wrap(this.drift.y - y), wrap(this.drift.z - z)); u.clock.value = this.clock; u.share.value = year.x * this.open;
      (u.tone.value as THREE.Color).copy(light.wallSoft.value).multiplyScalar(1.1).add(new THREE.Color().copy(light.wallSun.value).multiplyScalar(0.35)).addScalar(0.03); this.flakes.visible = u.share.value > 0;
    }
    const t = this.track.material.uniforms; t.snow.value = year.x; this.track.visible = ride !== null; if (!ride) return;
    const { position: p, heading } = ride, far = Math.hypot(p.x - this.last.x, p.z - this.last.z); if (far < STEP) return;
    const s = Math.sin(heading), c = Math.cos(heading), x = p.x - s * 0.5, z = p.z - c * 0.5, y = this.world.surface(x, z, p.y) + 0.012, g = this.track.geometry, at = g.getAttribute('position') as THREE.BufferAttribute, mark = g.getAttribute('mark') as THREE.BufferAttribute;
    const on = !ride.airborne && far < 3 && this.lies(x, z, p.y), k = this.head % TRACK;
    for (const e of [0, 1]) { const w = (e * 2 - 1) * 0.034; at.setXYZ(k * 2 + e, x + c * w, y, z - s * w); mark.setXYZ(k * 2 + e, e * 2 - 1, on && this.was ? 1 : 0, this.head); }
    // The strip is a ring: its next piece would lead back to the oldest point.
    const n = (k + 1) % TRACK; for (const e of [0, 1]) { at.setXYZ(n * 2 + e, x, y, z); mark.setXYZ(n * 2 + e, 0, 0, this.head); }
    at.needsUpdate = mark.needsUpdate = true; this.was = on; this.last = { x: p.x, z: p.z }; t.head.value = ++this.head;
  }

  /** Whether snow lies at a place: not on streets, on cobbles, on bridges and below roofs. */
  private lies(x: number, z: number, y: number): boolean {
    const { world } = this; if (!world.tile(x, z) || world.deck(x, z, y + 1) !== null || world.bores.ceiling(x, z, y + 1) < Infinity) return false;
    return !world.asphalt(x, z) && !world.cobbled(x, z) && !world.inWater(x, z);
  }
}
