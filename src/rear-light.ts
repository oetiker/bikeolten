/** What the red lamp under the rack throws at dusk: a glow around it for whoever comes from behind, as on the bikes of the others, and a faint shine on the ground. */
import * as THREE from 'three';
import { matter } from './matter';

/** Height of the lamp and its place behind the middle of the bike, as built in src/velo.ts. */
const UP = 0.686, BACK = -0.8;

/** To be laid along the bike, its slope included; draws nothing worth while the lamps are off. */
export function rearLight(): THREE.Group {
  const group = new THREE.Group(), soft = { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { glow: matter.glow } };
  const add = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, order: number) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; o.frustumCulled = false; group.add(o); };
  add(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...soft, vertexShader: `uniform float glow; varying vec2 p; varying float much;
    void main(){ p = position.xy; vec4 q = modelViewMatrix * vec4(0., ${UP.toFixed(3)}, ${BACK.toFixed(3)}, 1.); vec3 back = normalize((modelViewMatrix * vec4(0., 0., -1., 0.)).xyz);
      much = glow * smoothstep(0., .6, dot(normalize(-q.xyz), back)); float size = .15 + length(q.xyz) * .004; q.xyz += normalize(-q.xyz) * .12; q.xy += p * size; gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'varying vec2 p; varying float much; void main(){ gl_FragColor = vec4(vec3(1., .04, .025) * pow(max(0., 1. - length(p)), 2.4) * .75 * much, 1.); }' }), 3);
  // The shine begins below the lamp and is gone after two metres.
  add(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2).translate(0, 0.03, BACK - 1), new THREE.ShaderMaterial({ ...soft, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: `varying vec2 p;
    void main(){ p = vec2(position.x, ${BACK.toFixed(3)} - position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: 'varying vec2 p; uniform float glow; void main(){ float w = .3 + max(0., p.y) * .3, a = exp(-p.x * p.x / (w * w)) * smoothstep(-.1, .45, p.y) * smoothstep(2.1, .3, p.y) * smoothstep(1.2, .8, abs(p.x)); gl_FragColor = vec4(vec3(1., .05, .03) * a * glow * .16, 1.); }' }), 2);
  return group;
}
