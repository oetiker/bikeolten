import * as THREE from 'three';
import { device } from './device';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SKY, light } from './glass';
import { current, type Season } from './season';

// Surfaces that face away from the sun are dark anyway: skip the costly soft edge of the shadow there.
const chunk = 'lights_fragment_begin', test = '( directLight.visible && receiveShadow ) ? getSunShadow(';
if (!THREE.ShaderChunk[chunk].includes(test)) console.warn('three.js changed its sun shadow code; see src/sky.ts');
THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(test, '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getSunShadow(');

// The far one of the two shadow maps has four times coarser pixels than the near one. With the same small bias every flat roof and square beyond some 35 m shaded
// itself in fine curved lines. Its bias grows with the size of its pixels: some 0.4 m on the largest map, too little to be seen from that far.
const pars = 'shadowmap_pars_fragment', bias = 'sunLightShadow.shadowBias,';
if (!THREE.ShaderChunk[pars].includes(bias)) console.warn('three.js changed its sun shadow code; see src/sky.ts');
THREE.ShaderChunk[pars] = THREE.ShaderChunk[pars].replace(bias, 'sunLightShadow.shadowBias - float( i ) * 2.4 / sunLightShadow.shadowMapSize.x,');

// Haze lies in the valley: besides the even fog of three.js there is a part that thins out with height, so that hills and spires stand out in
// layers above the town. It depends on the density of the fog: little by day, more in the morning and in the evening.
const LOW = '395.', DEEP = '45.'; // height above sea where it is full, height over which it falls to a third
// Worked out per corner and hidden in the distance, so that no shader needs another varying.
THREE.ShaderChunk.fog_pars_vertex = THREE.ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;', /* glsl */`varying float vFogDepth;
	uniform float fogDensity;
	float valleyFog(vec3 at) { // in view coordinates; mean density along the line of sight times its length
		float a = max((cameraPosition.y - ${LOW}) / ${DEEP}, 0.), b = clamp(a + dot(viewMatrix[1].xyz, at) / ${DEEP}, 0., 40.), d = b - a, far = clamp(-at.z, 0., 2e4);
		float low = clamp(fogDensity - .0001, 0., .0001) * 7. * far * (abs(d) < .01 ? exp(-a) : (exp(-a) - exp(-b)) / d);
		return sqrt(at.z * at.z + low / max(fogDensity * fogDensity, 1e-12));
	}`);
THREE.ShaderChunk.fog_vertex = THREE.ShaderChunk.fog_vertex.replace('- mvPosition.z', 'valleyFog(mvPosition.xyz)');

export type Hour = 'Morgen' | 'Tag' | 'Abend' | 'Nacht';
interface Mood { elevation: number; azimuth: number; sun: number; power: number; top: number; low: number; ambient: number; fog: number; night: number; haze?: number; exposure: number; env: number }
const MOODS: Record<Hour, Mood> = {
  Morgen: { elevation: 17, azimuth: 105, sun: 0xffd9ae, power: 3.2, top: 0x4f86bd, low: 0xe8d5c0, ambient: 0.45, fog: 0.00026, haze: 0xb3bfcd, night: 0.1, exposure: 1.12, env: 0.8 },
  Tag: { elevation: 48, azimuth: 165, sun: 0xfff0d6, power: 3.7, top: 0x2f73bd, low: 0xbdd6e8, ambient: 0.7, fog: 0.00013, night: 0, exposure: 1.06, env: 0.95 },
  Abend: { elevation: 11, azimuth: 262, sun: 0xffa862, power: 3.3, top: 0x40629b, low: 0xf6bf8f, ambient: 0.45, fog: 0.0002, night: 0.55, exposure: 1.05, env: 0.8 },
  Nacht: { elevation: 35, azimuth: 210, sun: 0x9db7ff, power: 0.35, top: 0x05091a, low: 0x1c2438, ambient: 0.3, fog: 0.0003, night: 1, exposure: 1.25, env: 0.8 },
};
/** What the season changes: the sun stands lower and shines warmer than in summer. */
const YEAR: Partial<Record<Season, Partial<Record<Hour, Partial<Mood>>>>> = {
  spring: { Tag: { elevation: 43 } },
  autumn: { Morgen: { elevation: 12, fog: 0.00033 }, Tag: { elevation: 30, sun: 0xffe6c0, power: 3.5, low: 0xc6d5df }, Abend: { elevation: 8 } },
  // Light mist lies over the town on winter mornings.
  winter: { Morgen: { elevation: 9, azimuth: 122, sun: 0xffcf9e, power: 2.7, fog: 0.00052, haze: 0xbac4d0 }, Tag: { elevation: 21, sun: 0xffe2b8, power: 3.4, top: 0x3f7cbc, low: 0xc9d8e4, fog: 0.00016 }, Abend: { elevation: 6, azimuth: 238, sun: 0xff9a5c, power: 2.9 } },
};
/** With snow: brighter and paler by day, blue in the evening. `pale` is mixed into the sky by the share `veil`, at the horizon by `rim`; `sun` and `soft` multiply the lights, `eye` the exposure. */
const WHITE: Record<Hour, { pale: number; veil: number; rim: number; sun: number; soft: number; eye: number }> = {
  Morgen: { pale: 0xd6dce6, veil: 0.35, rim: 0.14, sun: 0.85, soft: 1.1, eye: 0.88 }, Tag: { pale: 0xdbe5ee, veil: 0.45, rim: 0.18, sun: 0.9, soft: 1, eye: 0.84 }, Abend: { pale: 0x6f8fc4, veil: 0.62, rim: 0.68, sun: 0.55, soft: 1.25, eye: 0.95 }, Nacht: { pale: 0x1b2a48, veil: 0.35, rim: 0.14, sun: 1.3, soft: 1.5, eye: 1 },
};
export const HOURS = Object.keys(MOODS) as Hour[];

export class Sky {
  readonly sun = new SunLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x6a6250, 1);
  readonly fog = new THREE.FogExp2(0xffffff, 0.0002);
  night = 0;
  /** Light that the ground throws back, and how often `set` was called: for src/finale.ts, which fades from one hour to another. */
  readonly floor = { value: new THREE.Color() }; turns = 0;
  /** An hour is being set that changes nothing at once, as the show of the last fir does on its slow way into the night and back. */
  gently = false;
  private dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pmrem: THREE.PMREMGenerator; private mirrored?: THREE.WebGLRenderTarget;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { ...light, probe: { value: 0 }, floor_: this.floor },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`varying vec3 d; uniform float probe; uniform vec3 floor_; ${SKY}
        void main(){ vec3 v = normalize(d);
          vec3 c = skyColor(v, 1. - probe);
          // As a light source the sky counts with less blue; the eye corrects for that in shaded streets.
          c = mix(c, vec3(dot(c, vec3(.25, .6, .15))) * vec3(1.04, 1., .95), probe * .72);
          c = mix(c, floor_, probe * smoothstep(.03, -.06, v.y));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.frustumCulled = false;
    this.sun.castShadow = true;
    // Two shadow maps: a fine one near the camera, so that sills and shutters cast shadows, and a coarse one behind it.
    this.sun.shadow.bias = -0.0002; this.sun.shadow.normalBias = 0.03;
    this.shadows(device.shadow);
    scene.add(this.dome, this.sun, this.hemi);
    scene.fog = this.fog;
  }

  /** Side of one shadow map. Made here and not by three.js, which would add four bytes a pixel of colour that nobody looks at. */
  shadows(side: number) {
    const s = this.sun.shadow; if (s.map && s.mapSize.x === side) return;
    s.mapSize.set(side, side); s.map?.depthTexture?.dispose(); s.map?.dispose();
    const { x, y } = s.getFrameExtents(), wide = side * x, high = side * y, map = new THREE.WebGLRenderTarget(wide, high, { format: THREE.RedFormat }), depth = new THREE.DepthTexture(wide, high, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter; map.depthTexture = depth; s.map = map; s.camera.updateProjectionMatrix();
  }

  set(hour: Hour, mist: boolean) {
    this.turns++; const { season, snow } = current(), m: Mood = { ...MOODS[hour], ...YEAR[season]?.[hour] }, w = snow ? WHITE[hour] : null;
    const e = THREE.MathUtils.degToRad(m.elevation), a = THREE.MathUtils.degToRad(m.azimuth), toSun = light.skyDir.value;
    toSun.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    const grey = new THREE.Color(hour === 'Nacht' ? 0x161a24 : 0xc3c7c8), top = light.skyTop.value.setHex(m.top), low = light.skyLow.value.setHex(m.low);
    light.skySun.value.setHex(m.sun);
    if (w) { const pale = new THREE.Color(w.pale); top.lerp(pale, w.veil); low.lerp(pale, w.rim); m.power *= w.sun; m.ambient *= w.soft; m.env *= w.soft; m.exposure *= w.eye; }
    if (mist) { low.lerp(grey, 0.85); top.lerp(grey, 0.8); }
    light.skyNight.value = this.night = m.night; light.skyMist.value = mist ? 0.92 : 0;
    light.night.value = Math.max(m.night, mist ? 0.45 : 0);
    this.sun.color.setHex(m.sun); this.sun.intensity = m.power * (mist ? 0.25 : 1); this.sun.position.copy(toSun);
    this.hemi.color.copy(top).lerp(new THREE.Color(0xfff6ea), 0.8); this.hemi.intensity = m.ambient * (mist ? 1.5 : 1);
    this.hemi.groundColor.setHex(w ? 0xb4bcc8 : 0x6a6250);
    this.fog.color.copy(low); if (m.haze && !mist) this.fog.color.setHex(m.haze); this.fog.density = mist ? 0.0095 : m.fog;
    this.renderer.toneMappingExposure = m.exposure;
    // Light that the ground throws back, and what mirrors in the windows.
    const direct = this.sun.color.clone().multiplyScalar(this.sun.intensity / Math.PI);
    const soft = top.clone().lerp(low, 0.6).multiplyScalar(m.env).add(this.hemi.color.clone().multiplyScalar(this.hemi.intensity / Math.PI));
    light.wallSun.value.copy(direct); light.wallSoft.value.copy(soft);
    this.floor.value.copy(direct).multiplyScalar(Math.sin(e) * 0.6).add(soft).multiply(w ? new THREE.Color(0.48, 0.5, 0.54) : new THREE.Color(0.2, 0.185, 0.165));
    this.scene.environmentIntensity = m.env; this.mirror();
  }

  /** The sky as it is now, for everything that mirrors it. */
  mirror() {
    const old = this.dome.position.clone(), u = this.dome.material.uniforms, bare = this.bare();
    this.mirrored?.dispose(); this.mirrored = this.pmrem.fromScene(bare, 0, 1, 20000); // the target, not only its texture, or its memory stays
    this.scene.environment = this.mirrored.texture;
    this.scene.add(this.dome); this.dome.position.copy(old); u.probe.value = 0; this.rehearsed?.(); this.rehearsed = null;
  }
  /** The dome alone, as it is mirrored; whoever takes it brings it back. */
  private bare() { const bare = new THREE.Scene(); bare.add(this.dome); this.dome.position.set(0, 0, 0); this.dome.material.uniforms.probe.value = 1; return bare; }
  private rehearsed: (() => void) | null = null;
  /**
   * Has the three shaders of `mirror` made beforehand, beside other work: three.js offers no way to it and would wait for each, 0.3 s in one piece where they are new.
   * So it goes through the same motions once with a renderer that compiles instead of drawing. What that has made is kept until `mirror` has found the programs.
   */
  rehearse() {
    const { renderer, dome, scene } = this, old = dome.position.clone();
    const pmrem = new THREE.PMREMGenerator(new Proxy(renderer, { get: (r, k) => { if (k === 'render') return (o: THREE.Object3D, c: THREE.Camera) => { r.compile(o, c); }; const v = Reflect.get(r, k) as unknown; return typeof v === 'function' ? v.bind(r) as unknown : v; } }));
    const target = pmrem.fromScene(this.bare(), 0, 1, 20000); scene.add(dome); dome.position.copy(old); dome.material.uniforms.probe.value = 0;
    this.rehearsed = () => { target.dispose(); pmrem.dispose(); };
  }

  /** `reach`: how far away shadows are needed, in metres. */
  update(camera: THREE.Vector3, reach: number, dt: number) {
    this.dome.position.copy(camera);
    light.skyTime.value += dt;
    this.sun.shadow.camera.far = reach;
  }
}

