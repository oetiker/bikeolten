/** Woods and single trees as they are seen from afar: round crowns that face the eye, two triangles each. Hidden where the tiles draw the real trees. */
import * as THREE from 'three';
import type { Covered } from './far';
import type { FarHead } from './far-houses';
import { light } from './glass';
import { SEASONAL, seasons } from './plants';
import type { TownFile } from './tile-worker';
import type { World } from './world';

/** Leaves from afar, in linear light; also the woods on the hills. */
export const LEAVES = 'vec3(.054, .088, .021)';

const BLOCK = 1024, CELL = 8, SIDE = BLOCK / CELL; // metres: trees in one mesh, squares of the lists
/** Up to `full` metres every tree is drawn; further away fewer, but larger ones. In the streets, where houses hide most of it, much earlier. */
const LEAST = 0.08, LOW = 350, HIGH = 1100;

/** Share of the trees of a mesh that is drawn at a distance to its middle, and the same in the shader. */
const share = (d: number, full: number) => Math.max(LEAST, Math.min(1, (full / Math.max(d - BLOCK * 0.4, 1)) ** 1.5));
const SHARE = `clamp(pow(full / max(distance(modelMatrix[3].xz, cameraPosition.xz) - ${(BLOCK * 0.4).toFixed(1)}, 1.), 1.5), ${LEAST}, 1.)`;

function material(covered: Covered): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, alphaToCoverage: true });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, covered.uniforms, { full: covered.full }, seasons, { wallSun: light.wallSun, wallSoft: light.wallSoft, skyDir: light.skyDir });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 tree; attribute vec4 more; uniform float full; varying vec2 vP; flat varying vec3 vKind; ${covered.glsl}`)
      .replace('#include <begin_vertex>', /* glsl */`
        // tree: x, height of the top, z from the middle of the mesh, height of the tree, all in 1/16 m; more: chance, wood, stays, chance.
        vec3 transformed = vec3(tree.x / 16., tree.y / 16., tree.z / 16.); float high = tree.w / 16.;
        vec2 half_ = vec2(more.y > .5 ? max(high * .3, 5.2) : high * .34, high * .42);
        vP = position.xy; vKind = vec3(more.x, more.y, more.w);`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.); float away_ = length(mvPosition.xyz), grown = more.z > .5 ? smoothstep(60., 150., away_) : 1., size_ = pow(${SHARE}, -.42) * grown;
        mvPosition = viewMatrix * (modelMatrix * vec4(transformed, 1.) - vec4(0., high * (1. - grown) + half_.y * size_, 0., 0.));
        mvPosition.xy += position.xy * half_ * size_; mvPosition.z += half_.x * .5;
        gl_Position = projectionMatrix * mvPosition;
        if (size_ < .01 || gone(modelMatrix[3].xz + transformed.xz, more.x, more.z)) gl_Position = vec4(0., 0., -2., 1.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        ${SEASONAL} varying vec2 vP; flat varying vec3 vKind; uniform vec3 wallSun, wallSoft, skyDir;
        float chance(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float cloud(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */`
        float lump = cloud(vP * 3.1 + vKind.x * 91.), leaf = cloud(vP * 7.3 + vKind.z * 53.), r = length(vP) + (lump - .5) * .42 + (leaf - .5) * .16;
        // Conifers keep their needles: a third of the woods, few in gardens. Narrower towards the top, and darker.
        bool con = vKind.z < (vKind.y > .5 ? .34 : .12) && vKind.z > .012, copper = vKind.z < .012, none = bare > .5 && !con;
        if (con) r += .45 * abs(vP.x) * smoothstep(-.6, 1., vP.y);
        diffuseColor.a = clamp((.86 - r) / max(fwidth(length(vP)), .02) + .5, 0., 1.); if (none) diffuseColor.a *= clamp(.1 + .4 * vKind.y + .75 * leaf * smoothstep(1.1, .3, r) + .2 * lump + (plantHash(floor(gl_FragCoord.xy)) - .5) * .25, 0., .9);
        if (diffuseColor.a < .02) discard;
        float tone = .82 + .36 * vKind.x, warm = (vKind.z - .5) * .26;
        diffuseColor.rgb = ${LEAVES} * vec3(1.02 + warm, 1., .95 - warm) * tone * (.62 + .3 * lump + .3 * leaf) * mix(.55, 1.12, smoothstep(-.9, .7, vP.y));
        if (copper) diffuseColor.rgb *= vec3(2., .5, .6); // a copper beech, as in src/nature.ts
        else if (con) diffuseColor.rgb *= vec3(.62, .74, .85);
        else { diffuseColor.rgb *= mix(vec3(1.), vec3(1.45, 1.4, .8), spring); if (spring > .5 && vKind.y < .5 && fract(vKind.x * 7.3) < .14) diffuseColor.rgb = vec3(.55, .48, .47) * (.5 + .6 * leaf); }
        // Woods turn browner than the trees of a street.
        if (!con) diffuseColor.rgb = mix(diffuseColor.rgb, turned(copper ? .95 : clamp(vKind.x * (vKind.y > .5 ? .7 : 1.) + (vKind.y > .5 ? .3 : 0.) + (leaf - .5) * .3, 0., 1.)) * dot(diffuseColor.rgb, vec3(2.4, 6.2, 1.)), autumn * .85);
        if (none) diffuseColor.rgb = TWIGS * (.8 + .6 * vKind.x);
        vec3 leaf_ = diffuseColor.rgb; diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, snow * (none ? .2 : smoothstep(-.3, .8, vP.y) * smoothstep(.3, .7, leaf) * .65));`)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        vec3 normal = normalize(vec3(vP + (vec2(lump, leaf) - .5) * .7, sqrt(max(.08, 1. - dot(vP, vP)))) + (viewMatrix * vec4(0., 1., 0., 0.)).xyz * .55); vec3 nonPerturbedNormal = normal;`)
      // The light of the near trees (src/plants.ts, without shadows): around and through the crown. Lit like a wall, a crown was black with a bright rim beside them.
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        vec3 N_ = inverseTransformDirection(normal, viewMatrix), V_ = inverseTransformDirection(normalize(vViewPosition), viewMatrix); float nl_ = dot(N_, skyDir), up_ = .62 + .38 * N_.y;
        reflectedLight.directDiffuse = none ? diffuseColor.rgb * (wallSun * (saturate(nl_) * .75 + .05) + wallSoft * up_)
          : (diffuseColor.rgb * wallSun * saturate(nl_ * .68 + .32) + leaf_ * vec3(1.15, 1.06, .38) * wallSun * (.14 + 1.1 * pow(saturate(dot(-V_, skyDir)), 3.))
            + diffuseColor.rgb * vec3(1.23, 1.19, 1.05) * wallSoft * up_) * mix(vec3(.66, .75, .77), vec3(.9), snow);
        reflectedLight.indirectDiffuse = reflectedLight.directSpecular = reflectedLight.indirectSpecular = vec3(0.);`);
  };
  return m;
}

/** For an eye at this height above the ground. */
export const reach = (height: number) => LOW + (HIGH - LOW) * THREE.MathUtils.smoothstep(height, 8, 50);

const bit = (a: ArrayLike<number>, wide: number, r: number, c: number) => a[r * wide + (c >> 3)] >> (c & 7) & 1;

/** Fills the group in pieces, one mesh after the other. */
export function* farTrees(world: World, { head, arrays: a }: TownFile, covered: Covered, add: (mesh: THREE.Mesh, reach: number, stays: boolean) => void): Generator<void> {
  const { x0, z0, cols, rows } = head as FarHead, wide = Math.ceil(cols / 8), tallCols = Math.ceil(cols / 8), look = material(covered), { base } = world.data;
  const quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  // Single trees are stored row by row: where each row begins.
  const from = new Uint32Array(rows + 1); for (let r = 0; r < rows; r++) { let n = 0; for (let i = r * wide; i < (r + 1) * wide; i++) for (let v = a.tree[i]; v; v &= v - 1) n++; from[r + 1] = from[r] + n; }
  yield;
  let seed = 1; const random = () => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) / 4294967296; };
  const at = new Uint32Array(rows); at.set(from.subarray(0, rows));
  for (let r0 = 0; r0 < rows; r0 += SIDE) for (let c0 = 0; c0 < cols; c0 += SIDE) {
    const r1 = Math.min(rows, r0 + SIDE), c1 = Math.min(cols, c0 + SIDE), cx = x0 + (c0 + SIDE / 2) * CELL, cz = z0 + (r0 + SIDE / 2) * CELL, found: number[] = []; let low = Infinity, high = -Infinity;
    for (let r = r0; r < r1; r++) { if ((r & 31) === 31) yield; for (let c = c0; c < c1; c++) {
      const single = bit(a.tree, wide, r, c), wood = bit(a.wood, wide, r, c), wild = bit(a.wild, wide, r, c); if (!single && !wood && !wild) continue;
      let x = x0 + c * CELL, z = z0 + r * CELL, h: number;
      if (single) { const k = a.treeIs[at[r]++]; x += (k >> 2 & 3) * 2 + 1; z += (k >> 4 & 3) * 2 + 1; h = 7 + (k & 3) * 4 + random() * 2 - 1; }
      else { x += random() * CELL; z += random() * CELL; h = (wood ? a.tall[(r >> 3) * tallCols + (c >> 3)] || 15 : 16) * (0.72 + random() * 0.45); }
      const y = world.coarse(x, z) + h; low = Math.min(low, y - h); high = Math.max(high, y); found.push(x - cx, y - base, z - cz, h, wild && !wood && !single ? 3 : wood ? 1 : 0);
    } }
    yield;
    const n = found.length / 5; if (!n) continue;
    // In any order, so that the first part of the list is a thinner wood of the same outline.
    const order = new Uint32Array(n); for (let i = 0; i < n; i++) { const j = Math.floor(random() * (i + 1)); order[i] = order[j]; order[j] = i; }
    const tree = new Int16Array(n * 4), more = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const k = order[i] * 5, o = i * 4, kind = found[k + 4]; tree[o] = found[k] * 16; tree[o + 1] = found[k + 1] * 16; tree[o + 2] = found[k + 2] * 16; tree[o + 3] = found[k + 3] * 16; more[o] = random() * 255; more[o + 1] = kind & 1 ? 255 : 0; more[o + 2] = kind & 2 ? 255 : 0; more[o + 3] = random() * 255; }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex(index); g.setAttribute('tree', new THREE.InstancedBufferAttribute(tree, 4)); g.setAttribute('more', new THREE.InstancedBufferAttribute(more, 4, true));
    g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (low + high) / 2 - base, 0), Math.hypot(BLOCK * 0.71, (high - low) / 2) + 20);
    const mesh = new THREE.Mesh(g, look); mesh.position.set(cx, base, cz); add(mesh, BLOCK / 2, more.some((v, i) => (i & 3) === 2 && v > 0));
    mesh.onBeforeRender = (_r, _s, camera) => {
      const e = camera.matrixWorld.elements; g.instanceCount = Math.ceil(n * share(Math.hypot(e[12] - cx, e[14] - cz), covered.full.value));
    };
    yield;
  }
}
