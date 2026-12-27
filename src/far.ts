import * as THREE from 'three';
import { TILE, type Tile } from './tile';
import type { World } from './world';

/** Metres that the coarse surface lies lower than it should, so that it does not come through a tile that is just being built. */
const LOWER = 1.5;
const BLOCK = 64; // cells of 16 m in one mesh

/** The land without tiles: the coarse surface with the picture from the air. Where a tile is drawn it leaves a hole. */
export class Far {
  readonly group = new THREE.Group();
  private taken: THREE.DataTexture; private i0: number; private j0: number;

  constructor(world: World) {
    const { x0, z0, cols, rows, step } = world.data.far, [a, b, c, d] = world.data.core.map((v, i) => (i < 2 ? Math.floor(v / TILE) : Math.ceil(v / TILE)) * TILE), h = world.array('farHeight'), { base, tiles } = world.data;
    this.i0 = Math.min(...tiles.map(t => t[0])); this.j0 = Math.min(...tiles.map(t => t[1]));
    const w = Math.max(...tiles.map(t => t[0])) + 1 - this.i0, l = Math.max(...tiles.map(t => t[1])) + 1 - this.j0;
    this.taken = new THREE.DataTexture(new Uint8Array(w * l), w, l, THREE.RedFormat); this.taken.needsUpdate = true;
    const photo = new THREE.Texture(world.farAerial); photo.flipY = false; photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 4; photo.needsUpdate = true;
    const uniforms = { photo: { value: photo }, taken: { value: this.taken }, squares: { value: new THREE.Vector4(this.i0, this.j0, w, l) }, extent: { value: new THREE.Vector4(x0, z0, 1 / (cols * step), 1 / (rows * step)) } };
    const m = new THREE.MeshStandardMaterial({ roughness: 1 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; uniform sampler2D photo, taken; uniform vec4 squares, extent;')
        .replace('#include <color_fragment>', /* glsl */`
          vec2 q = (vP / ${TILE.toFixed(1)} - squares.xy) / squares.zw;
          vec3 seen = texture2D(photo, (vP - extent.xy) * extent.zw).rgb;
          if (q == clamp(q, 0., 1.) && texture2D(taken, q).r > .5) discard;
          // The same two mixtures as in src/ground.ts, by what looks green from the air.
          float green = smoothstep(-.004, .02, seen.g - max(seen.r, seen.b));
          diffuseColor.rgb = mix(mix(vec3(.30, .29, .275), seen * 1.15, .55), mix(vec3(.10, .19, .045), seen * vec3(.95, 1.15, .7), .35), green);`);
    };
    const at = (i: number, j: number) => base + h[Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i))] / 100;
    for (let j0 = 0; j0 < rows - 1; j0 += BLOCK) for (let i0 = 0; i0 < cols - 1; i0 += BLOCK) {
      const n = Math.min(BLOCK, cols - 1 - i0), k = Math.min(BLOCK, rows - 1 - j0), index: number[] = [], cx = x0 + (i0 + n / 2) * step, cz = z0 + (j0 + k / 2) * step;
      for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
        const x = x0 + (i0 + i + 0.5) * step, z = z0 + (j0 + j + 0.5) * step, p = j * (n + 1) + i, q = p + n + 1;
        // Nothing below the tiles of the core, which never go, and nothing beyond the border.
        if ((x >= a && x + step <= c && z >= b && z + step <= d) || x < world.minX - step || z < world.minZ - step || x > world.maxX || z > world.maxZ) continue;
        index.push(p, q, p + 1, p + 1, q, q + 1);
      }
      if (!index.length) continue;
      const pos = new Float32Array((n + 1) * (k + 1) * 3), nor = new Float32Array(pos.length), v = new THREE.Vector3();
      for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
        const o = (j * (n + 1) + i) * 3, u = i0 + i, r = j0 + j; pos[o] = x0 + (u + 0.5) * step - cx; pos[o + 1] = at(u, r) - LOWER; pos[o + 2] = z0 + (r + 0.5) * step - cz;
        v.set(at(u - 1, r) - at(u + 1, r), 2 * step, at(u, r - 1) - at(u, r + 1)).normalize().toArray(nor, o);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(index);
      const mesh = new THREE.Mesh(g, m); mesh.position.set(cx, 0, cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; this.group.add(mesh);
    }
  }

  /** Says whether the ground of a tile is drawn. */
  cover(t: Tile, on: boolean) { const { data, width } = this.taken.image as { data: Uint8Array; width: number }; data[(t.j - this.j0) * width + t.i - this.i0] = on ? 255 : 0; this.taken.needsUpdate = true; }
}
