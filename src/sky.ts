import * as THREE from 'three';
import { device } from './device';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SKY, light } from './glass';

// Surfaces that face away from the sun are dark anyway: skip the costly soft edge of the shadow there.
const chunk = 'lights_fragment_begin', test = '( directLight.visible && receiveShadow ) ? getSunShadow(';
if (!THREE.ShaderChunk[chunk].includes(test)) console.warn('three.js changed its sun shadow code; see src/sky.ts');
THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(test, '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getSunShadow(');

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
export const HOURS = Object.keys(MOODS) as Hour[];

export class Sky {
  readonly sun = new SunLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x6a6250, 1);
  readonly fog = new THREE.FogExp2(0xffffff, 0.0002);
  night = 0;
  private dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pmrem: THREE.PMREMGenerator;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { ...light, probe: { value: 0 }, floor_: { value: new THREE.Color() } },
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
    const m = MOODS[hour], u = this.dome.material.uniforms;
    const e = THREE.MathUtils.degToRad(m.elevation), a = THREE.MathUtils.degToRad(m.azimuth), toSun = light.skyDir.value;
    toSun.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    const grey = new THREE.Color(hour === 'Nacht' ? 0x161a24 : 0xc3c7c8), top = light.skyTop.value.setHex(m.top), low = light.skyLow.value.setHex(m.low);
    light.skySun.value.setHex(m.sun);
    if (mist) { low.lerp(grey, 0.85); top.lerp(grey, 0.8); }
    light.skyNight.value = this.night = m.night; light.skyMist.value = mist ? 0.92 : 0;
    light.night.value = Math.max(m.night, mist ? 0.45 : 0);
    this.sun.color.setHex(m.sun); this.sun.intensity = m.power * (mist ? 0.25 : 1); this.sun.position.copy(toSun);
    this.hemi.color.copy(top).lerp(new THREE.Color(0xfff6ea), 0.8); this.hemi.intensity = m.ambient * (mist ? 1.5 : 1);
    this.fog.color.copy(low); if (m.haze && !mist) this.fog.color.setHex(m.haze); this.fog.density = mist ? 0.0095 : m.fog;
    this.renderer.toneMappingExposure = m.exposure;
    // Light that the ground throws back, and what mirrors in the windows.
    const direct = this.sun.color.clone().multiplyScalar(this.sun.intensity / Math.PI);
    const soft = top.clone().lerp(low, 0.6).multiplyScalar(m.env).add(this.hemi.color.clone().multiplyScalar(this.hemi.intensity / Math.PI));
    light.wallSun.value.copy(direct); light.wallSoft.value.copy(soft);
    u.floor_.value.copy(direct).multiplyScalar(Math.sin(e) * 0.6).add(soft).multiply(new THREE.Color(0.2, 0.185, 0.165));
    const bare = new THREE.Scene(), old = this.dome.position.clone();
    bare.add(this.dome); this.dome.position.set(0, 0, 0); u.probe.value = 1;
    this.scene.environment?.dispose();
    this.scene.environment = this.pmrem.fromScene(bare, 0, 1, 20000).texture;
    this.scene.environmentIntensity = m.env;
    this.scene.add(this.dome); this.dome.position.copy(old); u.probe.value = 0;
  }

  /** `reach`: how far away shadows are needed, in metres. */
  update(camera: THREE.Vector3, reach: number, dt: number) {
    this.dome.position.copy(camera);
    light.skyTime.value += dt;
    this.sun.shadow.camera.far = reach;
  }
}

