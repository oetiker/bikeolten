/**
 * Finds places where one can look into a house: renders the streets with every detailed wall that is seen from its
 * inside marked. Development only; run `await velo.leaks()` in the browser console.
 */
import * as THREE from 'three';
import type { World } from './world';

export interface Leak { x: number; z: number; pixels: number; from: [number, number] }

export async function leaks(world: World, scene: THREE.Scene, renderer: THREE.WebGLRenderer, reach = 330, budget = 40): Promise<{ views: number; finished: boolean; share: number; leaks: Leak[] }> {
  const W = 320, H = 240, target = new THREE.WebGLRenderTarget(W, H), camera = new THREE.PerspectiveCamera(80, W / H, 0.2, 400), pixels = new Uint8Array(W * H * 4);
  // Position of the wall in red and green (metres from the middle), blue marks an inside.
  const inside = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 p; void main(){ p = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p; void main(){ gl_FragColor = gl_FrontFacing ? vec4(0.) : vec4(fract((p.xz + 512.) / 1024.), 1., 1.); }` });
  const plain = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide }), old = new Map<THREE.Mesh, [THREE.Material | THREE.Material[], boolean]>();
  scene.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    old.set(o, [o.material, o.visible]);
    const g = o.geometry as THREE.BufferGeometry, solid = !!g.attributes.skin, big = solid || !!g.attributes.paint || !!g.attributes.misc || o.receiveShadow;
    if (o instanceof THREE.InstancedMesh || !big || (o.material as THREE.Material).colorWrite === false) o.visible = false; else o.material = solid ? inside : plain;
  });
  const found = new Map<string, Leak>(), start = performance.now(), auto = renderer.shadowMap.autoUpdate; let views = 0, marked = 0, finished = true;
  renderer.shadowMap.autoUpdate = false;
  scan: for (const r of world.data.roads) for (let i = 0; i < r.p.length; i += 9) {
    const x = r.p[i], z = r.p[i + 2];
    if (r.k === 'steps' || Math.hypot(x + 110, z - 30) > reach || world.blocked(x, z)) continue;
    if (performance.now() - start > budget * 1000) { finished = false; break scan; }
    for (let a = 0; a < 4; a++) {
      camera.position.set(x, r.p[i + 1] + 1.7, z); camera.lookAt(x + Math.sin(a * Math.PI / 2 + 0.4) * 10, r.p[i + 1] + 4.5, z + Math.cos(a * Math.PI / 2 + 0.4) * 10);
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.readRenderTargetPixels(target, 0, 0, W, H, pixels); views++;
      for (let k = 0; k < pixels.length; k += 4) if (pixels[k + 2] > 250) {
        marked++; const px = Math.round(pixels[k] / 255 * 1024 - 512), pz = Math.round(pixels[k + 1] / 255 * 1024 - 512), key = `${Math.round(px / 8)},${Math.round(pz / 8)}`, l = found.get(key);
        if (l) l.pixels++; else found.set(key, { x: px, z: pz, pixels: 1, from: [Math.round(x), Math.round(z)] });
      }
    }
    if (views % 40 === 0) await new Promise(f => setTimeout(f));
  }
  renderer.shadowMap.autoUpdate = auto; renderer.setRenderTarget(null); target.dispose();
  for (const [o, [m, v]] of old) { o.material = m; o.visible = v; }
  return { views, finished, share: marked / (views * W * H || 1), leaks: [...found.values()].filter(l => l.pixels > 40).sort((a, b) => b.pixels - a.pixels) };
}
