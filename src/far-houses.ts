/** The houses as they are seen from afar: boxes with roofs from far.bin, hidden where the tiles draw the real ones. */
import * as THREE from 'three';
import { castleBox } from './castle';
import type { Covered } from './far';
import { light } from './glass';
import type { TownFile } from './tile-worker';
import type { World } from './world';

export interface FarHead { x0: number; z0: number; cols: number; rows: number; ox: number; oz: number; squares: number; houses: number; width: number; height: number }

const SQUARE = 128, BLOCK = 2048; // metres: squares of the list, houses in one mesh

/** Walls, roof and gables with the length along x: corner -1 / 1, corner -1 / 1, level (0 ground, 1 eaves, 2 ridge), part (0, 1 walls, 2 roof, 3 gable). */
function shape(): THREE.BufferGeometry {
  const v: number[] = [], index: number[] = [], quad = (...c: number[][]) => { const n = v.length / 4; for (const i of c.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) index.push(n + i); v.push(...c.flat()); };
  for (const s of [-1, 1]) {
    quad([s, s, 0, 0], [s, -s, 0, 0], [s, -s, 1, 0], [s, s, 1, 0]);
    quad([-s, s, 0, 1], [s, s, 0, 1], [s, s, 1, 1], [-s, s, 1, 1]);
    quad([-s, s, 1, 2], [s, s, 1, 2], [s, 0, 2, 2], [-s, 0, 2, 2]);
    quad([s, s, 1, 3], [s, -s, 1, 3], [s, 0, 2, 3]);
  }
  const g = new THREE.BufferGeometry(); g.setIndex(index); g.setAttribute('position', new THREE.Float32BufferAttribute(new Array<number>(v.length / 4 * 3).fill(0), 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(v, 4));
  return g;
}

function material(covered: Covered): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, covered.uniforms, { night: light.night });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 corner, place, size, wall, roof; varying vec3 vTint; varying vec2 vAt; flat varying vec2 vHouse; ${covered.glsl}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        // place: middle and height of the eaves; size: half length, half width, rise of the ridge, how far a hip goes in; wall.a: turn, roof.a: depth of the ground below the eaves.
        float turn = wall.a * 3.14159265, part = corner.w; mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        vec3 objectNormal = part < .5 ? vec3(corner.x, 0., 0.) : part < 1.5 ? vec3(0., 0., corner.y) : part < 2.5 ? vec3(0., size.y, corner.y * size.z) : vec3(corner.x * max(size.z, .01), size.w, 0.);
        objectNormal = normalize(objectNormal); objectNormal.xz = spin * objectNormal.xz;`)
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 at = vec3(corner.x * (size.x - (corner.z > 1.5 ? size.w : 0.)), corner.z < .5 ? -roof.a : corner.z > 1.5 ? size.z : 0., corner.y * size.y);
        vAt = part < .5 ? vec2(at.z, at.y + roof.a - 3.) : part < 1.5 ? vec2(at.x, at.y + roof.a - 3.) : vec2(0., -9.);
        vTint = part < 1.5 || (part > 2.5 && size.w < .01) ? wall.rgb : roof.rgb; vHouse = place.xy + place.zw;
        vec3 transformed = vec3(place.x, place.y, place.z) + vec3(spin * at.xz, at.y).xzy;
        if (gone(modelMatrix[3].xz + place.xz, fract(place.x * 7.31 + place.z * 3.17), place.w)) transformed = vec3(0., -1e4, 0.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTint; varying vec2 vAt; flat varying vec2 vHouse; uniform float night;
        float chance(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', /* glsl */`
        diffuseColor.rgb = vTint;
        // Rows of windows; where they are smaller than a pixel only their share of the wall is left.
        vec2 w = vAt / vec2(2.7, 2.9), cell = floor(w), d = abs(fract(w) - vec2(.5, .55)) - vec2(.22, .25), e = max(fwidth(w), .001);
        float fine = 1. - smoothstep(.25, .8, max(e.x, e.y)), glass = mix(.22, clamp(.5 - d.x / e.x, 0., 1.) * clamp(.5 - d.y / e.y, 0., 1.), fine) * step(0., vAt.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .06, .07), glass * .8); diffuseColor.rgb *= .92;
        float house = chance(vHouse), lit = mix(.55 * step(.45, house) * house, step(.72, chance(cell + vHouse)), fine) * glass * night;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(vec3(1., .55, .22), vec3(1., .74, .45), fract(house * 7.)) * lit * 1.3;');
  };
  return m;
}

/** Fills the group in pieces, one mesh after the other. */
export function* farHouses(world: World, { head, arrays: a }: TownFile, covered: Covered, add: (mesh: THREE.Mesh, reach: number, stays: boolean) => void): Generator<void> {
  const { ox, oz, squares, houses } = head as FarHead, base = shape(), look = material(covered), wall = a.houseWall as Uint16Array, roof = a.houseRoof as Uint16Array, own = wall.length;
  const blocks = new Map<number, number[]>(), x = new Float32Array(houses), z = new Float32Array(houses);
  for (let q = 0, k = 0; q < a.houseCount.length; q++) for (let n = a.houseCount[q]; n; n--, k++) {
    x[k] = ox + q % squares * SQUARE + a.houseX[k] / 2; z[k] = oz + Math.floor(q / squares) * SQUARE + a.houseZ[k] / 2; if (castleBox(x[k], z[k])) continue;
    const key = Math.floor(x[k] / BLOCK) * 64 + Math.floor(z[k] / BLOCK), list = blocks.get(key); if (list) list.push(k); else blocks.set(key, [k]);
  }
  // Colours are stored for the houses of the town only; the neighbours get those of some house in it.
  const colour = new Uint32Array(houses); for (let k = 0, n = 0; k < houses; k++) colour[k] = a.houseKind[k] & 4 ? (k * 7919 + 13) % own : n++;
  const c = new THREE.Color(), paint = (to: Float32Array, i: number, v: number, dim: number) => { c.setRGB((v >> 11) / 31, (v >> 5 & 63) / 63, (v & 31) / 31, THREE.SRGBColorSpace).multiplyScalar(dim); to[i] = c.r; to[i + 1] = c.g; to[i + 2] = c.b; };
  yield;
  for (const list of blocks.values()) {
    list.sort((p, q) => a.houseL[q] * a.houseW[q] - a.houseL[p] * a.houseW[p]); // the small ones can be left out
    const n = list.length, place = new Float32Array(n * 4), size = new Float32Array(n * 4), walls = new Float32Array(n * 4), roofs = new Float32Array(n * 4), box = new THREE.Box3(), p = new THREE.Vector3();
    const cx = (Math.floor(x[list[0]] / BLOCK) + 0.5) * BLOCK, cz = (Math.floor(z[list[0]] / BLOCK) + 0.5) * BLOCK;
    list.forEach((k, i) => {
      const o = i * 4, eaves = a.houseEaves[k] / 4, y = world.coarse(x[k], z[k]) + eaves, kind = a.houseKind[k] & 3, l = a.houseL[k] / 4, w = a.houseW[k] / 4, across = kind === 3, r = kind ? a.houseRise[k] / 8 : 0;
      place.set([x[k] - cx, y, z[k] - cz, a.houseKind[k] >> 2], o); size.set([across ? w : l, across ? l : w, r, kind === 2 ? w : 0], o);
      paint(walls, o, wall[colour[k]], 1); paint(roofs, o, roof[colour[k]], 0.9);
      // Angles are stored counterclockwise as in the map, z points south.
      walls[o + 3] = a.houseTurn[k] / 256 + (across ? 0.5 : 0); roofs[o + 3] = eaves + 3; box.expandByPoint(p.set(x[k] - cx, y, z[k] - cz));
    });
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(base.index); g.setAttribute('position', base.getAttribute('position')); g.setAttribute('corner', base.getAttribute('corner')); g.instanceCount = n;
    for (const [name, v] of [['place', place], ['size', size], ['wall', walls], ['roof', roofs]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(v, 4));
    g.boundingSphere = box.expandByScalar(60).getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, look); mesh.position.set(cx, 0, cz);
    mesh.onBeforeRender = (_r, _s, camera) => { const e = camera.matrixWorld.elements; g.instanceCount = Math.ceil(n * Math.max(0.3, Math.min(1, covered.full.value * 3.5 / Math.max(1, Math.hypot(e[12] - cx, e[14] - cz) - BLOCK / 2)))); };
    add(mesh, BLOCK / 2, list.some(k => a.houseKind[k] & 4));
    yield;
  }
}
