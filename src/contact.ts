import * as THREE from 'three';
import type { World } from './world';

/** Soft shadow right below the bike, or below the feet of somebody on foot, so that it stands on the ground in shaded streets too. */
export class Contact {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(foot = false) {
    this.mesh = new THREE.Mesh((foot ? new THREE.PlaneGeometry(1.1, 1.1) : new THREE.PlaneGeometry(1.1, 2.5)).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { strength: { value: 1 } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      // Two tyres, and the wide faint shade of frame and rider.
      fragmentShader: foot ? 'varying vec2 p; uniform float strength; void main(){ vec2 f = p * vec2(4.6, 3.8), w = p * vec2(2.6, 2.6); float a = .5 * exp(-dot(f, f)) + .26 * exp(-dot(w, w) * 1.4); gl_FragColor = vec4(0., 0., 0., a * strength * smoothstep(.55, .4, length(p))); }' : /* glsl */`varying vec2 p; uniform float strength;
        void main(){ vec2 f = (p - vec2(0., .54)) * vec2(7.5, 3.6), b = (p + vec2(0., .52)) * vec2(7.5, 3.6), w = p * vec2(2.1, .95);
          float a = .62 * max(exp(-dot(f, f)), exp(-dot(b, b))) + .36 * exp(-dot(w, w) * 1.6);
          a *= smoothstep(.55, .35, abs(p.x)) * smoothstep(1.25, .95, abs(p.y));
          gl_FragColor = vec4(0., 0., 0., a * strength); }`,
    }));
    this.mesh.renderOrder = 1;
  }

  update(bike: { position: THREE.Vector3; heading: number }, world: World, seen = true) {
    this.mesh.visible = seen; if (!seen) return;
    const { x, y, z } = bike.position, s = Math.sin(bike.heading), c = Math.cos(bike.heading), h = world.surface(x, z, y);
    const rise = world.surface(x + s * 0.6, z + c * 0.6, y) - world.surface(x - s * 0.6, z - c * 0.6, y);
    this.mesh.position.set(x, h + 0.02, z);
    this.mesh.rotation.set(-Math.atan2(THREE.MathUtils.clamp(rise, -0.8, 0.8), 1.2), bike.heading, 0, 'YXZ');
    this.mesh.material.uniforms.strength.value = Math.max(0, 1 - Math.max(0, y - h) * 1.6);
  }
}
