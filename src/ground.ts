import * as THREE from 'three';
import { textures } from './textures';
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

export class Ground {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private chunks: { near: THREE.Mesh; far: THREE.Mesh; x: number; z: number }[] = [];

  constructor(world: World) {
    const { cols, rows, step, x0, z0 } = world.data;
    const material = this.material(world);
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
    this.group.add(this.hills(world));
  }

  private patch(world: World, c0: number, r0: number, w: number, h: number, skip: number): THREE.BufferGeometry {
    const { step, x0, z0 } = world.data;
    const us: number[] = [], vs: number[] = [];
    for (let i = 0; i < w; i += skip) us.push(i);
    for (let i = 0; i < h; i += skip) vs.push(i);
    us.push(w); vs.push(h);
    // One extra ring, pulled down, hides cracks between levels of detail.
    us.unshift(0); us.push(w); vs.unshift(0); vs.push(h);
    const n = us.length, m = vs.length, pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3), index: number[] = [];
    const v = new THREE.Vector3();
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const c = c0 + us[i], r = r0 + vs[j], k = (j * n + i) * 3;
      const skirt = i === 0 || j === 0 || i === n - 1 || j === m - 1;
      pos[k] = x0 + (c + 0.5) * step;
      pos[k + 1] = world.sample(c, r) - (skirt ? 4 : 0);
      pos[k + 2] = z0 + (r + 0.5) * step;
      v.set(world.sample(c - 1, r) - world.sample(c + 1, r), 2 * step, world.sample(c, r - 1) - world.sample(c, r + 1)).normalize().toArray(nor, k);
      if (i && j) index.push((j - 1) * n + i - 1, j * n + i - 1, (j - 1) * n + i, (j - 1) * n + i, j * n + i - 1, j * n + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(index);
    return g;
  }

  private material(world: World): THREE.Material {
    const { x0, z0, cols, rows, step } = world.data;
    const m = new THREE.MeshStandardMaterial({ roughness: 1 });
    const uniforms = {
      maskA: { value: texture(world.maskA, false) }, maskB: { value: texture(world.maskB, false) },
      aerial: { value: texture(world.aerial, true) }, time: this.time,
      frame: { value: new THREE.Vector4(x0, z0, 1 / (cols * step), 1 / (rows * step)) },
    };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms, textures);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vN = normal;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vW, vN; uniform sampler2D maskA, maskB, aerial; uniform vec4 frame; uniform float time; ${NOISE}
          uniform sampler2D cobbleColor, cobbleMap, asphaltMap; vec3 lean = vec3(0.); float rough = 1.;
          float wet = 0.; vec2 ripple = vec2(0.);`)
        .replace('#include <color_fragment>', /* glsl */`
          vec2 p = vW.xz, uvw = (p - frame.xy) * frame.zw;
          vec3 a = texture2D(maskA, uvw).rgb, b = texture2D(maskB, uvw).rgb, photo = texture2D(aerial, uvw).rgb;
          a = smoothstep(.36, .64, a); b = smoothstep(.36, .64, b);
          vec2 dpx = dFdx(p), dpy = dFdy(p); // inside a branch the size of a pixel has to be given
          float px = length(fwidth(p)), fine = 1. - smoothstep(.04, .3, px), mid = 1. - smoothstep(.3, 2.5, px);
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
          float shore = smoothstep(.36, .5, texture2D(maskB, uvw).b);
          wet = shore * (1. - wall);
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
