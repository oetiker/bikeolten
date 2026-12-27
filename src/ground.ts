import * as THREE from 'three';
import { textures } from './textures';
import { patchFaces } from './tunnels';
import type { World } from './world';

const CELLS = 40;

const NOISE = /* glsl */`
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;

function texture(image: ImageBitmap, srgb: boolean): THREE.Texture {
  const t = new THREE.Texture(image);
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Distance from a point to a polyline [x, z, ...]. */
export function away(p: number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - p[i] - dx * t, z - p[i + 1] - dz * t));
  }
  return best;
}

export class Ground {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private chunks: { near: THREE.Mesh; far: THREE.Mesh; x: number; z: number }[] = [];

  constructor(world: World) {
    const { cols, rows, step, x0, z0 } = world.data;
    const [material, deck] = this.materials(world);
    for (let r = 0; r < rows - 1; r += CELLS) for (let c = 0; c < cols - 1; c += CELLS) {
      const w = Math.min(CELLS, cols - 1 - c), h = Math.min(CELLS, rows - 1 - r);
      const make = (skip: number) => {
        const mesh = new THREE.Mesh(this.patch(world, c, r, w, h, skip), material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        return mesh;
      };
      this.chunks.push({ near: make(1), far: make(5), x: x0 + (c + w / 2) * step, z: z0 + (r + h / 2) * step });
    }
    this.group.add(this.decks(world, deck), this.hills(world), ...this.pads(world, deck));
  }

  private patch(world: World, c0: number, r0: number, w: number, h: number, skip: number): THREE.BufferGeometry {
    const { step, x0, z0 } = world.data;
    const us: number[] = [], vs: number[] = [];
    for (let i = 0; i < w; i += skip) us.push(i);
    for (let i = 0; i < h; i += skip) vs.push(i);
    us.push(w); vs.push(h);
    // One extra ring, pulled down, hides cracks between levels of detail.
    us.unshift(0); us.push(w); vs.unshift(0); vs.push(h);
    const n = us.length, m = vs.length, index: number[] = [], more: number[] = [], lean: number[] = []; let pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3);
    const v = new THREE.Vector3();
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const c = c0 + us[i], r = r0 + vs[j], k = (j * n + i) * 3;
      const skirt = i === 0 || j === 0 || i === n - 1 || j === m - 1;
      pos[k] = x0 + (c + 0.5) * step;
      pos[k + 1] = world.sample(c, r) - (skirt ? 4 : 0);
      pos[k + 2] = z0 + (r + 0.5) * step;
      v.set(world.sample(c - 1, r) - world.sample(c + 1, r), 2 * step, world.sample(c, r - 1) - world.sample(c, r + 1)).normalize().toArray(nor, k);
      if (i && j) for (const t of [[(j - 1) * n + i - 1, j * n + i - 1, (j - 1) * n + i], [(j - 1) * n + i, j * n + i - 1, j * n + i]]) {
        const left = world.data.tunnels ? world.bores.trim(t.map(q => [pos[q * 3], pos[q * 3 + 2]])) : null;
        if (!left) { index.push(...t); continue; }
        // Cut exactly at the outline of a tunnel portal: new corners keep height and slope of this triangle.
        const [a, b, c] = t.map(q => q * 3), bx = pos[b] - pos[a], bz = pos[b + 2] - pos[a + 2], cx = pos[c] - pos[a], cz = pos[c + 2] - pos[a + 2], det = bx * cz - bz * cx;
        for (const p of left) {
          const at = p.map(([x, z]) => { const g = ((x - pos[a]) * cz - (z - pos[a + 2]) * cx) / det, h = (bx * (z - pos[a + 2]) - bz * (x - pos[a])) / det, mix = (f: Float32Array, e: number) => f[a + e] * (1 - g - h) + f[b + e] * g + f[c + e] * h;
            more.push(x, mix(pos, 1), z); lean.push(mix(nor, 0), mix(nor, 1), mix(nor, 2)); return n * m + more.length / 3 - 1; });
          for (let k = 1; k + 1 < at.length; k++) index.push(at[0], at[k], at[k + 1]);
        }
      }
    }
    if (more.length) { pos = new Float32Array([...pos, ...more]); nor = new Float32Array([...nor, ...lean]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(index);
    return g;
  }

  /** The streets on the bridges: same shader as the ground, but each triangle knows its surface, because the masks show what lies below. */
  private decks(world: World, material: THREE.Material): THREE.Mesh {
    const pos: number[] = [], nor: number[] = [], kinds: number[] = [], n = new THREE.Vector3();
    for (const d of world.data.decks) {
      const [, , dx, dz] = d.o, ring = [...d.ring, d.ring[0], d.ring[1]];
      const rim = (x: number, z: number) => away(ring, x, z) < 0.05 && !d.open.some(l => away(l, x, z) < 0.3);
      // On land the terrain is kept 3 cm lower; the last edge of the deck goes down to it, so that no step shows.
      const height = (x: number, z: number, end: boolean) => { const y = world.level(d, x, z); return end ? Math.min(y, Math.max(y - 0.08, world.terrain(x, z) + 0.004)) : y; };
      for (const [kind, t] of d.top) for (let i = 0; i < t.length; i += 6) {
        const mx = (t[i] + t[i + 2] + t[i + 4]) / 3, mz = (t[i + 1] + t[i + 3] + t[i + 5]) / 3;
        const along = (world.level(d, mx + dx * 0.05, mz + dz * 0.05) - world.level(d, mx - dx * 0.05, mz - dz * 0.05)) * 10;
        n.set(-along * dx - d.x * dz, 1, -along * dz + d.x * dx).normalize();
        const add = (v: number[]) => { pos.push(...v); nor.push(n.x, n.y, n.z); kinds.push(kind); };
        const c = [0, 2, 4].map(k => { const x = t[i + k], z = t[i + k + 1], end = rim(x, z); return { x, z, end, v: [x, height(x, z, end), z] }; });
        for (const q of c) add(q.v);
        // Between two of its points the edge can still hang over the ground: a flap of the same surface closes the gap.
        c.forEach((p, k) => {
          const q = c[(k + 1) % 3];
          if (!p.end || !q.end || !rim((p.x + q.x) / 2, (p.z + q.z) / 2)) return;
          const [e, f] = [p.v, q.v].map(v => [v[0], v[1] - 0.2, v[2]]);
          for (const v of [p.v, e, q.v, q.v, e, f]) add(v);
        });
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('kind', new THREE.Float32BufferAttribute(kinds, 1));
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** The ground in front of tunnel portals and on top of the free box, with the shader of the decks. */
  private pads(world: World, material: THREE.Material): THREE.Mesh[] {
    return (world.data.tunnels ?? []).flatMap(t => [...t.pads, ...(t.roof ? [t.roof] : [])]).map(p => {
      const pos: number[] = [], kinds: number[] = [];
      patchFaces(p, (kind, c) => { for (const q of c) { pos.push(...q); kinds.push(kind); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kinds, 1)); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, material); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return mesh;
    });
  }

  /** The material of the terrain and that of the bridge decks. */
  private materials(world: World): THREE.Material[] {
    const { x0, z0, cols, rows, step } = world.data;
    const uniforms = {
      maskA: { value: texture(world.maskA, false) }, maskB: { value: texture(world.maskB, false) },
      aerial: { value: texture(world.aerial, true) }, time: this.time,
      frame: { value: new THREE.Vector4(x0, z0, 1 / (cols * step), 1 / (rows * step)) },
    };
    return [false, true].map(deck => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1 });
    if (deck) m.defines = { ...m.defines, DECK: '' };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms, textures);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vN;\n#ifdef DECK\nattribute float kind; flat varying float vKind;\n#endif')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vN = normal;\n#ifdef DECK\nvKind = kind;\n#endif');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          #ifdef DECK
          flat varying float vKind;
          #endif
          // Edge of a surface: half covered is the border, blurred over one pixel; far away the coverage itself is right.
          vec3 edge(vec3 v){ vec3 e = clamp(fwidth(v) * .7, .02, .5); return smoothstep(.5 - e, .5 + e, v); }
          varying vec3 vW, vN; uniform sampler2D maskA, maskB, aerial; uniform vec4 frame; uniform float time; ${NOISE}
          // The masks have pixels of half a metre; plain filtering turns their slanted borders into waves, a cubic spline keeps them straight.
          vec3 spline(sampler2D map, vec2 uv, vec2 dx, vec2 dy){
            vec2 size = vec2(textureSize(map, 0)), q = uv * size - .5, i = floor(q), f = q - i, g = 1. - f;
            vec2 w0 = g * g * g / 6., w3 = f * f * f / 6., w1 = 2. / 3. - f * f * (1. - .5 * f), s = w0 + w1, t = 1. - s;
            vec2 a = (i + w1 / s - .5) / size, b = (i + w3 / t + 1.5) / size;
            return (textureGrad(map, a, dx, dy).rgb * s.x + textureGrad(map, vec2(b.x, a.y), dx, dy).rgb * t.x) * s.y
                 + (textureGrad(map, vec2(a.x, b.y), dx, dy).rgb * s.x + textureGrad(map, b, dx, dy).rgb * t.x) * t.y; }
          uniform sampler2D cobbleColor, cobbleMap, asphaltMap; vec3 lean = vec3(0.); float rough = 1.;
          float wet = 0.; vec2 ripple = vec2(0.);`)
        .replace('#include <color_fragment>', /* glsl */`
          vec2 p = vW.xz, uvw = (p - frame.xy) * frame.zw;
          vec3 a = vec3(0.), b = vec3(0.), photo = texture2D(aerial, uvw).rgb;
          vec2 dpx = dFdx(p), dpy = dFdy(p); // inside a branch the size of a pixel has to be given
          float px = length(fwidth(p));
          #ifdef DECK
          // Kinds: 0 road, 1 pavement, 2 island, 3 rail bed, 4 cobbles, 5 yard, 6 grass, 7 as the masks say (the ground in front of tunnel portals).
          a = vec3(vKind < .5, vKind > .5 && vKind < 2.5, vKind > 5.5); b = vec3(vKind > 2.5 && vKind < 3.5, vKind > 3.5 && vKind < 4.5, 0.);
          if (vKind > 6.5) {
            vec2 du = dpx * frame.zw, dv = dpy * frame.zw; vec3 c = textureGrad(maskB, uvw, du, dv).rgb; a = px < .6 ? spline(maskA, uvw, du, dv) : textureGrad(maskA, uvw, du, dv).rgb;
            vec3 sharp = edge(vec3(a.r, a.g + a.r + c.g, 0.)); b = vec3(edge(c).rg, 0.); a = vec3(sharp.rg, smoothstep(.36, .64, a.b)); }
          #else
          // Paving reaches below the street and the cobbles, or the bare ground would show in the joint. Only green has a soft edge.
          vec2 du = dpx * frame.zw, dv = dpy * frame.zw;
          if (px < .6) { a = spline(maskA, uvw, du, dv); b = spline(maskB, uvw, du, dv); }
          else { a = textureGrad(maskA, uvw, du, dv).rgb; b = textureGrad(maskB, uvw, du, dv).rgb; }
          float lawn = smoothstep(.36, .64, a.b), shore = smoothstep(.36, .5, b.b);
          vec3 sharp = edge(vec3(a.r, a.g + a.r + b.g, 0.)); b = edge(b); a = vec3(sharp.rg, lawn);
          #endif
          float fine = 1. - smoothstep(.04, .3, px), mid = 1. - smoothstep(.3, 2.5, px);
          float n1 = noise(p * 14.) - .5, n2 = noise(p * 1.7) - .5, n3 = noise(p * .13) - .5;
          vec3 col = mix(vec3(.34, .33, .31), photo * 1.15, .55) * (1. + n1 * .22 * fine + n2 * .12 * mid);
          vec3 grass = mix(vec3(.10, .19, .045), photo * vec3(.95, 1.15, .7), .35);
          grass *= 1. + n1 * .7 * fine + n2 * .35 * mid + n3 * .4;
          col = mix(col, grass, a.b);
          vec2 slab = abs(fract(p / .6) - .5);
          float joint = smoothstep(.47, .49, max(slab.x, slab.y)) * fine;
          col = mix(col, vec3(.27, .262, .248) * (1. + n2 * .12 * mid + n1 * .1 * fine) * (1. - joint * .25), a.g);
          vec2 kt = vec2(1., -1.) / 2.1; if (a.r > .002) { vec3 tar = textureGrad(asphaltMap, p * kt, dpx * kt, dpy * kt).rgb; float tar2 = textureGrad(asphaltMap, p.yx / 9.7, dpx.yx / 9.7, dpy.yx / 9.7).b * 2.;
          col = mix(col, vec3(.092, .093, .097) * mix(1., tar.b * 2., .8) * mix(1., tar2, .45) * (1. + n2 * .1 * mid + n3 * .25), a.r);
          lean = vec3(tar.r - .5, 0., .5 - tar.g) * .8 * a.r; rough = mix(1., .84, a.r); }
          if (b.g > .002) {
          // Cobbles laid in arcs, 4.4 x 2.2 m of them in the texture; clouds of dirt keep the repeats from showing.
          vec2 k = vec2(1., -1.) / vec2(4.4, 2.2); vec3 stone = textureGrad(cobbleColor, p * k, dpx * k, dpy * k).rgb / .22, set_ = textureGrad(cobbleMap, p * k, dpx * k, dpy * k).rgb;
          float worn = textureGrad(asphaltMap, p / 13., dpx / 13., dpy / 13.).b * 2.;
          col = mix(col, vec3(.235, .222, .205) * stone * (1. + n2 * .16 + n3 * .3) * mix(1., worn, .3), b.g);
          lean = mix(lean, vec3(set_.r - .5, 0., .5 - set_.g) * 1.5, b.g); rough = mix(rough, .95 - .25 * smoothstep(.4, .55, set_.b), b.g);
          }
          col = mix(col, vec3(.21, .175, .15) * (1. + n1 * .9 * fine + n2 * .2 * mid), b.r);
          float wall = 1. - smoothstep(.5, .68, normalize(vN).y);
          vec2 course = vec2((p.x + p.y) * .9, vW.y) / vec2(.9, .42); course.x += step(1., mod(course.y, 2.)) * .5;
          vec2 ashlar = abs(fract(course) - .5);
          col = mix(col, vec3(.36, .33, .28) * (.8 + .35 * hash(floor(course)) * fine) * (1. - .3 * smoothstep(.43, .49, max(ashlar.x, ashlar.y)) * fine), wall);
          #ifndef DECK
          wet = shore * (1. - wall);
          #endif
          if (wet > 0.) ripple = vec2(noise(p * .9 + time * vec2(.5, .8)) - noise(p * .9 + vec2(.35, 0.) + time * vec2(.5, .8)),
                          noise(p * .9 + time * vec2(.5, .8)) - noise(p * .9 + vec2(0., .35) + time * vec2(.5, .8)));
          col = mix(col, vec3(.035, .10, .085) * (1. + n3 * .5), wet);
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(rough, .09, wet);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 bump = (vec3(n1 * .08 * fine, 0., 0.) + lean * (1. - wall)) * (1. - wet) + vec3(ripple.x, 0., ripple.y) * wet * .35 * (1. - smoothstep(.2, 2., px));
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.)).xyz);`);
    };
    return m;
    });
  }

  /** The hills around the town, coarse and coloured from the air. */
  private hills(world: World): THREE.Mesh {
    const { x0, z0, n, step } = world.data.back;
    const h = world.array('backHeight'), rgb = world.array('backColor');
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), index: number[] = [];
    const c = new THREE.Color();
    for (let r = 0; r < n; r++) for (let i = 0; i < n; i++) {
      const k = r * n + i, x = x0 + (i + 0.5) * step, z = z0 + (r + 0.5) * step;
      const near = world.inside(x, z, -90);
      pos.set([x, h[k] - (near ? 3 : 0), z], k * 3);
      c.setRGB(rgb[k * 3] / 255, rgb[k * 3 + 1] / 255, rgb[k * 3 + 2] / 255, THREE.SRGBColorSpace).multiplyScalar(1.05).toArray(col, k * 3);
      if (i && r && !(world.inside(x, z, 60) && world.inside(x - step, z - step, 60)))
        index.push(k - n - 1, k - 1, k - n, k - n, k - 1, k);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  }

  update(camera: THREE.Vector3, dt: number) {
    this.time.value += dt;
    for (const c of this.chunks) {
      const near = Math.hypot(c.x - camera.x, c.z - camera.z) < 260;
      c.near.visible = near; c.far.visible = !near;
    }
  }
}
