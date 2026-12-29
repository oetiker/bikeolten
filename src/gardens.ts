/** Cut hedges of the gardens, one closed surface for each tile: places and sizes in src/gardens-plan.ts. The leaves come from the picture of the trees, so they need no texture of their own. */
import * as THREE from 'three';
import { WALL, WALLS, along, hedges, rows, sheds, walls, type Post } from './gardens-plan';
import { Pace } from './kit';
import { plantTexture } from './leaves';
import { SEASONAL, seasons } from './plants';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';

/** What a corner belongs to, in the alpha of its colour: sheds its leaves, keeps them, is made of boards or of stone. */
const SHEDS = 0, EVER = 0.5, BOARDS = 0.85, STONE = 1;
/** Outline across a hedge: share of the half width, share of the height; the edges at the top are cut round. */
const CUT: [number, number][] = [[1, -0.12], [1.02, 0.45], [0.97, 0.9], [0.72, 1], [-0.72, 1], [-0.97, 0.9], [-1.02, 0.45], [-1, -0.12]];
const SLAB: [number, number][] = [[1, -0.3], [1, 0.82], [1.25, 0.82], [1.25, 1], [-1.25, 1], [-1.25, 0.82], [-1, 0.82], [-1, -0.3]];
/** A shed: boards, and a flat roof that stands out a little. Rows in the beds: round, without an edge. */
const SHED: [number, number][] = [[1, -0.1], [1, 0.94], [1.12, 0.94], [1.12, 1], [-1.12, 1], [-1.12, 0.94], [-1, 0.94], [-1, -0.1]], ROW: [number, number][] = [[1, -0.1], [0.9, 0.6], [0.3, 1], [-0.3, 1], [-0.9, 0.6], [-1, -0.1]];
const { hypot, floor, sin, max, min } = Math;
/** The same number between 0 and 1 for the same place, always. */
const chance = (x: number, z: number, k: number) => { const v = sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - floor(v); };

function look(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, seasons, { leaves: { value: plantTexture() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 face; varying vec2 vFace; varying float vUp, vHigh; attribute float high;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vUp = normal.y; vHigh = high;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vFace; varying float vUp, vHigh; uniform sampler2DArray leaves; ${SEASONAL} float deep = 1.;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec3 own = vColor.rgb * 1.4; diffuseColor.a = 1.;
        if (vColor.a > .75) { diffuseColor.rgb = own; float plank = abs(fract(vFace.x / .16) - .5), px = fwidth(vFace.x / .16); if (vColor.a < .92 && vHigh < 1.9) diffuseColor.rgb *= 1. - .45 * smoothstep(.44 - px, .47, plank) * (1. - smoothstep(.3, 1., px)); }
        else {
          bool ever = vColor.a > .25; vec2 q = vFace / .62;
          // Two sizes of the same picture on top of each other: its repeats would show along twenty metres of hedge.
          vec4 t = texture(leaves, vec3(q, 4.)), t2 = texture(leaves, vec3(q.yx * .37 + .3, 4.));
          float l = dot(t.rgb, vec3(.3, .6, .1)), wide = dot(t2.rgb, vec3(.3, .6, .1)), cloud = .5 + .5 * sin(vFace.x * 1.7 + 2. * sin(vFace.x * .43)) * sin(vFace.y * 2.3 + vFace.x * .31);
          vec3 c = t.rgb * mix(.7, 1.3, smoothstep(.02, .12, wide)) * own;
          if (!ever) {
            c *= mix(vec3(1.), vec3(1.5, 1.45, .8), spring);
            c = mix(c, l * 6. * turned(clamp(cloud * .8 + (wide - .06) * 3., 0., 1.)), autumn * smoothstep(.15, .5, cloud + l * 2.));
            // Hornbeam and beech keep many of their dry leaves when they are cut; between them one looks into dark twigs.
            if (bare > .5) { float twig = texture(leaves, vec3(q * .8, 6.)).a; c = mix(TWIGS * (.35 + 5. * l), vec3(.6, .33, .17) * l * 3.4, step(.42, cloud * .4 + l * 4.)); c = mix(c, TWIGS * 1.7, smoothstep(.35, .7, twig) * .8); }
          } else if (bare > .5) c *= vec3(.82, .84, .88);
          deep = smoothstep(0., .07, l); c *= mix(.55, 1., clamp(smoothstep(-.1, .5, vUp) + smoothstep(-.1, .5, vHigh), 0., 1.));
          diffuseColor.rgb = c;
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        // Leaves look into all directions: without that a hedge would shine like a painted board.
        if (vColor.a > .75) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        else { vec3 e = texture(leaves, vec3(vFace / .62, 4.)).rgb - texture(leaves, vec3(vFace / .62 + vec2(.006, .006), 4.)).rgb; normal = normalize(normal + vec3(e.g * 3., -e.r * 3., 0.) + (deep - .6) * vec3(0., .25, 0.)); }`);
  };
  m.customProgramCacheKey = () => 'gardens'; return m;
}

export class Gardens implements Layer {
  readonly group = new THREE.Group();
  private made = new Map<Tile, THREE.Mesh>(); private material?: THREE.MeshStandardMaterial;
  constructor(private world: World) {}

  *attach(tile: Tile): Generator<void> {
    const pace = new Pace(), pos: number[] = [], nor: number[] = [], col: number[] = [], face: number[] = [], tall: number[] = [], index: number[] = [], { cx, cz } = tile;
    const here = (a: Post, b: Post) => floor((a[0] + b[0]) / 2 / TILE) === tile.i && floor((a[1] + b[1]) / 2 / TILE) === tile.j;
    /** One line of posts with the outline `cut`; pieces of other tiles are left to them. */
    const pull = (posts: Post[], cut: [number, number][], tint: THREE.Color, kind: number, rough: number) => {
      const n = cut.length, sharp = kind > EVER; let way = 0;
      const ring = (i: number, end = 0): number => {
        const [x, z, half, high] = posts[i], a = posts[max(0, i - 1)], b = posts[min(posts.length - 1, i + 1)], d = hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / d, tz = (b[1] - a[1]) / d, first = pos.length / 3;
        const y = this.world.terrain(x, z); let up = 0;
        cut.forEach(([o, h], k) => {
          const bump = rough * (chance(x, z, k) - 0.5), side = (o + bump * 0.5) * half * (end ? 0.8 : 1), top = h > 0.8 ? h * high + bump * 0.09 : h * high;
          const px = x - tz * side + tx * end * 0.12 * (1 - 0.6 * (h > 0.95 ? 1 : 0)), pz = z + tx * side + tz * end * 0.12 * (1 - 0.6 * (h > 0.95 ? 1 : 0)), foot = this.world.terrain(px, pz);
          pos.push(px - cx, (h > 0.5 ? y : foot) + top, pz - cz);
          const flat = h > 0.95 ? 1 : h > 0.85 ? 0.55 : 0.08, out = end ? 0.35 : 1, l = hypot(flat, out * (1 - flat * 0.8)) || 1, s = Math.sign(o) * out * (1 - flat * 0.8);
          nor.push((-tz * s + tx * end * 0.9) / l, flat / l, (tx * s + tz * end * 0.9) / l);
          col.push(tint.r / 1.4, tint.g / 1.4, tint.b / 1.4, kind);
          if (k) up += hypot((o - cut[k - 1][0]) * half, (h - cut[k - 1][1]) * high); face.push(...(end ? [way + o * half, h * high] : [way, up])); tall.push(h * high); // the picture is laid around the hedge like a cloth
        }); return first;
      };
      const cap = (r: number, turn: boolean) => { for (let k = 1; k + 1 < n; k++) index.push(...(turn ? [r, r + k + 1, r + k] : [r, r + k, r + k + 1])); };
      const strip = (p: number, q: number) => { for (let k = 0; k + 1 < n; k++) index.push(p + k, q + k, p + k + 1, q + k, q + k + 1, p + k + 1); };
      let last = -1;
      for (let i = 1; i < posts.length; i++) {
        const a = posts[i - 1], b = posts[i]; if (!here(a, b)) { last = -1; way += hypot(b[0] - a[0], b[1] - a[1]); continue; }
        if (last < 0) { const start = i === 1 ? ring(0, -1) : -1; last = ring(i - 1); if (start >= 0) { cap(start, false); strip(start, last); } }
        way += hypot(b[0] - a[0], b[1] - a[1]); const next = ring(i, 0);
        strip(last, next); last = next; if (sharp && i + 1 < posts.length) last = ring(i);
        if (i === posts.length - 1) { const stop = ring(i, 1); strip(next, stop); cap(stop, true); }
      }
    };
    for (const { posts, ever } of hedges) {
      const [x, z] = posts[0], a = chance(x, z, 1), b = chance(x, z, 2), light = 0.85 + a * 0.35;
      pull(along(posts, 0.55), CUT, ever ? new THREE.Color(light * 0.68, light * 0.8, light * 0.72) : new THREE.Color(light * (0.98 + b * 0.2), light * 1.08, light * 0.85), ever ? EVER : SHEDS, 1); yield* pace.rest();
    }
    rows.forEach((p, i) => pull(along(p, 0.45), ROW, new THREE.Color([0x9fc078, 0xc3d08a, 0x86a878][i % 3]), SHEDS, 1.4)); yield* pace.rest();
    for (const p of sheds) pull(p, SHED, new THREE.Color(0x7a6a58), BOARDS, 0);
    if (WALLS) for (const w of walls) { pull(along(w.map(([x, z]): Post => [x, z, WALL.half, WALL.high]), 1.5), SLAB, new THREE.Color(0x9a958b), STONE, 0); yield* pace.rest(); }
    if (!index.length) return;
    const g = new THREE.BufferGeometry(); g.setIndex(pos.length / 3 > 65535 ? index : new THREE.Uint16BufferAttribute(index, 1));
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(nor, v => Math.round(v * 127)), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col, v => Math.round(min(1, v) * 255)), 4, true)); g.setAttribute('face', new THREE.Float32BufferAttribute(face, 2)); g.setAttribute('high', new THREE.Float32BufferAttribute(tall, 1));
    const mesh = new THREE.Mesh(g, this.material ??= look()); mesh.position.set(cx, 0, cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true;
    this.made.set(tile, mesh); this.group.add(mesh); show(mesh);
  }

  detach(tile: Tile) { const m = this.made.get(tile); if (!m) return; this.made.delete(tile); this.group.remove(m); m.geometry.dispose(); }
}
