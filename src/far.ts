import * as THREE from 'three';
import { light } from './glass';
import { once, settle } from './device';
import { farHouses, type FarHead } from './far-houses';
import { LEAVES, farTrees, reach } from './far-trees';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import type { TownFile } from './tile-worker';
import type { World } from './world';

/** Metres that the coarse surface lies lower than it should, so that it does not come through a tile that is just being built. */
const LOWER = 1.5;
const BLOCK = 64; // cells of 16 m in one mesh
const FADE = 0.9; // seconds in which houses and trees of a tile give way to the real ones
const PIECE = 3; // milliseconds a frame for building the far view

/** What the shaders of the far view ask: which squares are drawn by tiles. */
export interface Covered { uniforms: Record<string, THREE.IUniform>; glsl: string;
  /** Metres up to which everything is drawn, by the height of the eye. */
  full: { value: number } }

/** Here src/snow.ts has declared its colours. */
const AFTER = '#include <lights_physical_pars_fragment>';
/** Colour of the ground by its picture from the air: the same two mixtures as in src/ground.ts, by what looks green. */
const MIXTURE = /* glsl */`
  vec3 land(vec3 seen){ float green = smoothstep(-.004, .02, seen.g - max(seen.r, seen.b));
    return mix(mix(vec3(.34, .33, .31), seen * 1.15, .55), mix(vec3(.10, .19, .045), seen * vec3(.95, 1.15, .7), .35), green); }
  /** The year over a picture of the ground: meadows change, snow leaves streets and yards half dark. */
  vec3 yearly(vec3 c, float wet){
    if (snowfall.x <= 0. && snowfall.y > .999 && snowfall.z < .001) return c;
    float green = smoothstep(-.004, .02, c.g - max(c.r, c.b)); c = mix(c, meadow(c), green);
    return mix(c, SNOW_WHITE * .96, snowfall.x * mix(.42 + .3 * smoothstep(.12, .3, c.r), .94, green) * (1. - wet)); }`;

/**
 * The town and its valley without tiles: a coarse surface with a computed picture of the ground, boxes for houses, crowns for trees. Where a tile is
 * drawn it leaves a hole. Works without far.bin, too: then the ground has the colours of the hills. Last of the layers, so that the far houses and trees
 * of a tile go when the real ones are complete.
 */
export class Far implements Layer {
  readonly group = new THREE.Group();
  private taken: THREE.DataTexture; private i0: number; private j0: number;
  private photo = { value: new THREE.Texture() }; private shine = { value: new THREE.Texture() }; private there = { value: 0 };
  private covered: Covered; private work: Generator<void>[] = [];
  /** Colours of the hills, for the ground until its picture has come; before that the green of a meadow. */
  private tint = { value: new THREE.DataTexture(new Uint8Array([96, 104, 78, 255]), 1, 1) };
  private fading = new Set<number>(); private last = 0;
  /** Meshes of houses and trees: `reach` is half their side, `stays` says that some of it never goes. */
  private parts: { mesh: THREE.Mesh; reach: number; stays: boolean }[] = []; private changed = false;

  constructor(private world: World) {
    const { x0, z0, cols, rows, step } = world.data.far, h = world.array('farHeight'), { base, tiles, back } = world.data;
    this.i0 = Math.min(...tiles.map(t => t[0])); this.j0 = Math.min(...tiles.map(t => t[1]));
    const w = Math.max(...tiles.map(t => t[0])) + 1 - this.i0, l = Math.max(...tiles.map(t => t[1])) + 1 - this.j0;
    // Red: the ground is there; green: houses and trees are there, rising while they take over.
    this.taken = new THREE.DataTexture(new Uint8Array(w * l * 4), w, l); this.taken.needsUpdate = true;
    this.covered = { full: { value: reach(100) }, uniforms: { taken: { value: this.taken }, squares: { value: new THREE.Vector4(this.i0, this.j0, w, l) } }, glsl: /* glsl */`
      uniform sampler2D taken; uniform vec4 squares;
      /** Whether something at this place has given way to a tile; \`chance\` spreads the moment, what \`stays\` never goes. */
      bool gone(vec2 at, float chance, float stays){
        vec2 q = (at / ${TILE.toFixed(1)} - squares.xy) / squares.zw;
        return stays < .5 && q == clamp(q, 0., 1.) && textureLod(taken, q, 0.).g > chance * .98 + .01; }` };
    this.tint.value.colorSpace = THREE.SRGBColorSpace; this.tint.value.needsUpdate = true;
    const uniforms = { ...this.covered.uniforms, photo: this.photo, shine: this.shine, there: this.there, hills: this.tint, extent: { value: new THREE.Vector4(x0, z0, 1 / (cols * step), 1 / (rows * step)) }, wide: { value: new THREE.Vector4(back.x0, back.z0, 1 / (back.n * back.step), 0) } };
    const m = less(new THREE.MeshStandardMaterial({ roughness: 1 }));
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vP; uniform sampler2D photo, shine, hills, taken; uniform vec4 squares, extent, wide; uniform float there;`).replace(AFTER, AFTER + MIXTURE)
        .replace('#include <color_fragment>', /* glsl */`
          vec2 q = (vP / ${TILE.toFixed(1)} - squares.xy) / squares.zw, at = (vP - extent.xy) * extent.zw;
          if (q == clamp(q, 0., 1.) && textureLod(taken, q, 0.).r > .5) discard;
          diffuseColor.rgb = mix(land(texture2D(hills, (vP - wide.xy) * wide.z).rgb), texture2D(photo, at).rgb, there); float wet = smoothstep(.3, .7, texture2D(shine, at).r) * there; diffuseColor.rgb = yearly(diffuseColor.rgb, wet);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(1., .12, wet);')
        // The mirror as dim as that of the near water (src/ground.ts), or a pale edge shows where the tiles end.
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          if (wet > 0.) { float up = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix).y; reflectedLight.indirectSpecular *= mix(vec3(1.), mix(vec3(.20, .21, .17), vec3(.62, .68, .74), smoothstep(.10, .34, up)), wet); }`);
    };
    const at = (i: number, j: number) => base + h[Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i))] / 100;
    let whole: THREE.BufferAttribute | null = null; // the index of a full block, the same for all of them
    for (let j0 = 0; j0 < rows - 1; j0 += BLOCK) for (let i0 = 0; i0 < cols - 1; i0 += BLOCK) {
      const n = Math.min(BLOCK, cols - 1 - i0), k = Math.min(BLOCK, rows - 1 - j0), index: number[] = [], cx = x0 + (i0 + n / 2) * step, cz = z0 + (j0 + k / 2) * step;
      for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
        const x = x0 + (i0 + i + 0.5) * step, z = z0 + (j0 + j + 0.5) * step, p = j * (n + 1) + i, q = p + n + 1;
        // Nothing beyond the border.
        if (x < world.minX - step || z < world.minZ - step || x > world.maxX || z > world.maxZ) continue;
        index.push(p, q, p + 1, p + 1, q, q + 1);
      }
      if (!index.length) continue;
      const pos = new Float32Array((n + 1) * (k + 1) * 3), nor = new Int16Array((n + 1) * (k + 1) * 4), v = new THREE.Vector3();
      for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
        const o = (j * (n + 1) + i) * 3, u = i0 + i, r = j0 + j; pos[o] = x0 + (u + 0.5) * step - cx; pos[o + 1] = at(u, r) - LOWER; pos[o + 2] = z0 + (r + 0.5) * step - cz;
        v.set(at(u - 1, r) - at(u + 1, r), 2 * step, at(u, r - 1) - at(u, r + 1)).normalize().multiplyScalar(32767).toArray(nor, o / 3 * 4);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); if (index.length === BLOCK * BLOCK * 6) g.setIndex(whole ??= new THREE.BufferAttribute(new Uint16Array(index), 1)); else g.setIndex(index);
      const mesh = new THREE.Mesh(g, m); mesh.position.set(cx, 0, cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; this.group.add(mesh);
    }
  }

  /** Builds the hills as soon as the world knows them. */
  surround() { this.work.unshift(this.hills()); }

  /** The hills around the town, coarse and coloured from the air; dark green is wood and stands as high as its trees. */
  private *hills(): Generator<void> {
    const { world } = this, { x0, z0, n, step } = world.data.back, h = world.array('backHeight'), rgb = world.array('backColor');
    const four = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { four[i * 4] = rgb[i * 3]; four[i * 4 + 1] = rgb[i * 3 + 1]; four[i * 4 + 2] = rgb[i * 3 + 2]; four[i * 4 + 3] = 255; }
    const hills = once(new THREE.DataTexture(four, n, n)); hills.colorSpace = THREE.SRGBColorSpace; hills.minFilter = hills.magFilter = THREE.LinearFilter; hills.needsUpdate = true; this.tint.value = hills; yield;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 4), index: number[] = [], c = new THREE.Color();
    for (let r = 0; r < n; r++, yield) for (let i = 0; i < n; i++) {
      const k = r * n + i, x = x0 + (i + 0.5) * step, z = z0 + (r + 0.5) * step;
      c.setRGB(rgb[k * 3] / 255, rgb[k * 3 + 1] / 255, rgb[k * 3 + 2] / 255, THREE.SRGBColorSpace);
      const near = world.inside(x, z, -90), smooth = THREE.MathUtils.smoothstep, wood = (1 - smooth((c.r + c.g + c.b) / 3, 0.09, 0.14)) * smooth(c.g - Math.max(c.r, c.b), 0.004, 0.016);
      pos.set([x, h[k] - (near ? 3 : 0) + (near ? 0 : wood * 13), z], k * 3); col.set([c.r, c.g, c.b, wood], k * 4);
      if (i && r && !(world.inside(x, z, 60) && world.inside(x - step, z - step, 60))) index.push(k - n - 1, k - 1, k - n, k - n, k - 1, k);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(index); yield; g.computeVertexNormals(); yield;
    // Only the corners that are drawn: below the town there are none.
    const nor = g.getAttribute('normal').array, place = new Int32Array(n * n).fill(-1); let m = 0; for (const k of index) if (place[k] < 0) place[k] = m++;
    const at = new Float32Array(m * 3), up = new Int16Array(m * 4), seen = new Uint16Array(m * 4); yield;
    for (let k = 0; k < n * n; k++) { const q = place[k]; if (q < 0) continue; for (let i = 0; i < 3; i++) { at[q * 3 + i] = pos[k * 3 + i]; up[q * 4 + i] = nor[k * 3 + i] * 32767; } for (let i = 0; i < 4; i++) seen[q * 4 + i] = col[k * 4 + i] * 65535; }
    for (let i = 0; i < index.length; i++) index[i] = place[index[i]]; yield;
    g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 4, true)); g.setAttribute('seen', new THREE.BufferAttribute(seen, 4, true)); g.setIndex(index); yield;
    const look = less(new THREE.MeshStandardMaterial({ roughness: 1 }));
    look.onBeforeCompile = s => {
      Object.assign(s.uniforms, { wallSun: light.wallSun, skyDir: light.skyDir });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 seen; varying vec4 vSeen; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeen = seen; vP = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec4 vSeen; varying vec2 vP; uniform vec3 wallSun, skyDir;
          float chance(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
          float cloud(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y); }`)
        .replace(AFTER, AFTER + MIXTURE).replace('#include <color_fragment>', /* glsl */`
          float px = length(fwidth(vP)), crowns = cloud(vP / 5.5) - .5, wide = cloud(vP / 23.) - .5, k = 1. - smoothstep(3., 16., px), wood = smoothstep(.35, .55, vSeen.a + wide * .5 + crowns * .2 * k);
          float shade = .8 + crowns * 1.1 * k + wide * .35 * (1. - smoothstep(12., 60., px)); vec3 trees = ${LEAVES};
          if (snowfall.x > 0. || snowfall.y < .999 || snowfall.z > .001) { // beeches turn and stand bare, firs stay dark; more snow on the heights
            float high = cameraPosition.y - dot(vViewPosition, viewMatrix[1].xyz), fir = smoothstep(.42, .62, cloud(vP / 170.) * .65 + cloud(vP / 41.) * .35);
            vec3 beech = mix(mix(vec3(.088, .070, .052), vec3(.075, .118, .026), smoothstep(.15, .85, snowfall.y)), vec3(.172, .088, .026), snowfall.z);
            trees = mix(mix(beech, ${LEAVES}, smoothstep(.86, 1., snowfall.y) * (1. - snowfall.z)), vec3(.030, .052, .024), fir * (1. - smoothstep(.7, 1., snowfall.y)));
            trees = mix(trees, SNOW_WHITE * .8, snowfall.x * (.16 + .3 * smoothstep(470., 800., high)) * (.6 + .8 * smoothstep(-.3, .4, crowns)));
          }
          diffuseColor.rgb = mix(yearly(land(vSeen.rgb), 0.), trees * shade, wood); vec3 leaf_ = trees * shade * wood * (1. - .7 * snowfall.x) * smoothstep(.3, .8, snowfall.y);`)
        // Leaves let the sun through, as those of the single trees do (src/far-trees.ts).
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += leaf_ * vec3(.8, .75, .27) * wallSun * (.14 + 1.1 * pow(saturate(-dot(normalize(vViewPosition), (viewMatrix * vec4(skyDir, 0.)).xyz)), 3.));');
    };
    // Drawn after the town, which hides most of it.
    const land = new THREE.Mesh(g, look); land.renderOrder = 1; this.group.add(land);
  }

  /** Takes far.bin: the picture at once, houses and trees in pieces. */
  fill(file: TownFile) {
    const { width, height } = file.head as FarHead, bits = file.arrays.water, wide = Math.ceil(width / 8), wet = new Uint8Array(width * height);
    for (let r = 0, k = 0; r < height; r++) for (let c = 0; c < width; c++) wet[k++] = (bits[r * wide + (c >> 3)] >> (c & 7) & 1) * 255;
    const shine = once(new THREE.DataTexture(wet, width, height, THREE.RedFormat)), photo = once(new THREE.Texture(file.aerial));
    for (const t of [shine, photo]) { t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; }
    photo.colorSpace = THREE.SRGBColorSpace; this.shine.value = shine; this.photo.value = photo;
    const { world, covered } = this, add = (mesh: THREE.Mesh, reach: number, stays: boolean) => { settle(mesh.geometry); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; this.group.add(mesh); this.parts.push({ mesh, reach, stays }); this.changed = true; };
    this.work.push(farHouses(world, file, covered, add), farTrees(world, file, covered, add));
  }

  update(camera: THREE.Vector3, dt: number) {
    this.covered.full.value = reach(camera.y - this.world.coarse(camera.x, camera.z));
    if (this.photo.value.version) this.there.value = Math.min(1, this.there.value + dt * 2);
    for (const start = performance.now(); this.work.length && performance.now() - start < PIECE;) if (this.work[0].next().done) this.work.shift();
    if (this.changed) { this.changed = false; for (const p of this.parts) p.mesh.visible = p.stays || !this.hidden(p.mesh.position, p.reach); }
    const data = this.taken.image.data as Uint8Array; if (!this.fading.size) return;
    // In steps of a few frames: every change sends the small picture again.
    this.last += dt; if (this.last < 0.03) return;
    for (const k of this.fading) { data[k] = Math.min(255, data[k] + this.last / FADE * 255 + 1); if (data[k] === 255) { this.fading.delete(k); this.changed = true; } }
    this.last = 0; this.taken.needsUpdate = true;
  }

  /** What `update` would do over the next hundreds of pictures. */
  *hurry(): Generator<void> { while (this.work.length) { if (this.work[0].next().done) this.work.shift(); yield; } }

  private at(t: Tile) { return ((t.j - this.j0) * (this.taken.image.width as number) + t.i - this.i0) * 4; }
  /** Whether tiles have taken over the whole of a square. */
  private hidden({ x, z }: THREE.Vector3, reach: number): boolean {
    const { data, width, height } = this.taken.image as { data: Uint8Array; width: number; height: number }, cell = (v: number, o: number) => Math.floor(v / TILE) - o;
    for (let j = cell(z - reach, this.j0); j <= cell(z + reach - 1, this.j0); j++) for (let i = cell(x - reach, this.i0); i <= cell(x + reach - 1, this.i0); i++) if (i < 0 || j < 0 || i >= width || j >= height || data[(j * width + i) * 4 + 1] < 255) return false;
    return true;
  }

  /** Says whether the ground of a tile is drawn. */
  cover(t: Tile, on: boolean) { (this.taken.image.data as Uint8Array)[this.at(t)] = on ? 255 : 0; this.taken.needsUpdate = true; }

  /** The real houses and trees of a tile stand: the far ones go. */
  *attach(t: Tile): Generator<void> { this.fading.add(this.at(t) + 1); }
  /** Before the first picture nobody sees them go: they have gone. */
  settle() { const data = this.taken.image.data as Uint8Array; for (const k of this.fading) data[k] = 255; this.fading.clear(); this.taken.needsUpdate = this.changed = true; }
  detach(t: Tile) { const k = this.at(t) + 1; this.fading.delete(k); (this.taken.image.data as Uint8Array)[k] = 0; this.taken.needsUpdate = this.changed = true; }
}
