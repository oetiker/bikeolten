import * as THREE from 'three';
import { less } from './snow';
import { CAVE } from './tunnels';

/** Lamps lit (0..1) and how far the chain has run, in metres. */
export const matter = { glow: { value: 0 }, chain: { value: 0 }, cave: { value: new THREE.Vector2() }, /** 1: frame and rims of the bike are golden (src/gold.ts). */ gold: { value: 0 } };

/* ---- Pieces of shader that the walkers (body.ts) share. ---- */
export const GRAIN = /* glsl */`
      float hash3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float grain3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y),
          mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), f.x), f.y), f.z); }`;
/** Cloth: creases across the limb, the weave when close, a stitched seam where `side` (in decimetres) passes 0. Returns the height. */
export const CLOTH = /* glsl */`
      float cloth_(vec3 g, float amount, float side, float px, inout vec3 ink){
          float w = grain3(g * vec3(9., 5., 9.) + 3.);
          float a = grain3(vec3(g.x * 11., g.y * 34. + w * 5., g.z * 11.)), b = grain3(vec3(g.x * 26., g.y * 70. - w * 9., g.z * 26.) + 9.);
          float relief = amount * (.0075 * a * a + .002 * b) * (.35 + w);
          float fine = 1. - smoothstep(.0002, .0005, px);
          relief += .00006 * fine * (sin((g.x + g.z) * 3900.) + sin(g.y * 3900.));
          ink *= .84 + .2 * a + .09 * b; if (fine > 0.) ink *= 1. + .055 * (grain3(g * 900.) - .5) * fine;
          float seam = abs(side) * .1, near = 1. - smoothstep(.002, .006, px);
          relief -= .0011 * (1. - smoothstep(.0004, .0022, seam)) * near;
          ink *= 1. - .45 * (1. - smoothstep(.0003, .0016, seam)) * near;
          float stitch = (1. - smoothstep(.0004, .0008, abs(seam - .0045))) * step(.35, fract(g.y / .0045)) * (1. - smoothstep(.0006, .0016, px));
          ink = mix(ink, ink * 1.5 + .015, stitch);
          return relief;
      }`;
/** Skin: pores, blotches, creases over the finger joints. */
export const FLESH = /* glsl */`
      float flesh_(vec3 g, float amount, float side, float px, inout vec3 ink){
          float blot = grain3(g * 95.), fine = 1. - smoothstep(.0005, .002, px), relief = .0005 * grain3(g * 110.);
          ink *= mix(vec3(1.05, .98, .95), vec3(.95, 1.02, 1.03), blot);
          if (fine > 0.) {
            ink *= 1. + .16 * (grain3(g * 700.) - .5) * fine; relief += .00016 * grain3(g * 420.) * fine;
            if (amount > 0.) { float line = pow(.5 + .5 * cos(side * 100. * 2.6 + grain3(g * 260.) * 4.), 4.) * amount * fine; relief -= .00042 * line; ink *= 1. - vec3(.16, .24, .26) * line; }
          }
          return relief;
      }`;
/** After the lights, with `edge` 0 seen from the front and 1 at the outline: fluff catches light at the edge. */
export const FLUFF = 'reflectedLight.indirectDiffuse *= 1. + .7 * edge * edge * edge;';
/** Light travels a little way under the skin and comes out red. */
export const UNDERSKIN = /* glsl */`
          reflectedLight.indirectDiffuse *= vec3(1.12, .98, .92) * (1. + .25 * edge * edge);
          float lit = dot(reflectedLight.directDiffuse, vec3(.4)) / max(dot(diffuseColor.rgb, vec3(.4)), .01);
          reflectedLight.directDiffuse *= mix(vec3(1.35, .92, .8), vec3(1.), smoothstep(.0, .55, lit));`;

/* ---- Knitted gloves: the skin of the hands in wool (kind 8), a little thicker, with a ribbed cuff at the wrist. Lengths in metres in the frame of the hand (src/hands.ts), z towards the fingers. ---- */
const GLOVE_SHAPE = /* glsl */`
        #ifdef GLOVE
        if (floor(finish.z + .5) == 2.) { float z = grainAt.z; transformed += objectNormal * (.0012 + .0028 * smoothstep(-.108, -.096, z) * (1. - smoothstep(-.069, -.064, z))); }
        #endif`;
const GLOVE_INK = /* glsl */`
        #ifdef GLOVE
        if (kind == 2.) {
          kind = 8.; float dark = min(1., diffuseColor.r / .61), cuff = 1. - smoothstep(-.0675, -.0655, g.z), fine = 1. - smoothstep(.0008, .0022, px);
          // Rows of stitches along each finger, every stitch a V; ribs along the cuff.
          float along = side * .1, u = g.x / .0036, v = along / .0030, torn = 1. - smoothstep(.001, .004, fwidth(along)), arm = abs(fract(u) - .5) * 2.;
          float stitch = .5 + .5 * cos(6.283 * (v - arm * .55)), gap = smoothstep(.55, 1., arm), knit = mix(.5, stitch * (1. - gap) + .15 * gap, fine * torn);
          float rib = mix(.5, .5 + .5 * sin(g.x / .0046 * 6.283), 1. - smoothstep(.0014, .0036, px));
          relief = mix(.0011 * knit, .0018 * rib, cuff);
          diffuseColor.rgb = mix(WOOL * (.7 + .5 * knit), CUFF * (.62 + .5 * rib), cuff) * mix(.35, 1., dark) * (.93 + .14 * grain3(g * 260.));
        }
        #endif`;

/**
 * One material for bike and rider, so that each needs only a few draw calls. The attribute `finish` holds roughness,
 * metalness, kind (KIND in sculpt.ts) and strength; cloth and skin are never metal and keep a seam or crease coordinate there.
 */
export function matterMaterial(): THREE.MeshStandardMaterial {
  const m = less(new THREE.MeshStandardMaterial({ vertexColors: true }));
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, matter);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; attribute vec3 grainAt; uniform vec2 cave; varying vec2 vCave; varying vec4 vFinish; varying vec3 vGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish; vGrain = grainAt; vCave = cave;' + GLOVE_SHAPE);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec2 vCave; varying vec4 vFinish; varying vec3 vGrain; uniform float glow, chain, gold; float kind, gilt = 0., relief = 0.;
      ${GRAIN}${CLOTH}${FLESH}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        kind = floor(vFinish.z + .5);
        vec3 g = vGrain; float px = length(fwidth(g)), side = vFinish.y, amount = vFinish.w;
        ${GLOVE_INK}
        if (kind == 0. && amount > 1.5) { gilt = gold; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .48, .075), gilt); }
        if (kind == 1.) { // cloth: creases across the limb, the weave when close, a stitched seam
          relief = cloth_(g, amount, side, px, diffuseColor.rgb);
        } else if (kind == 2.) { // skin: pores, blotches, creases over the finger joints
          relief = flesh_(g, amount, side, px, diffuseColor.rgb);
        } else if (kind == 3.) { // chain: outer and inner links
          float l = fract((g.x + chain) / .0254), pin = abs(fract(l * 2.) - .5);
          diffuseColor.rgb *= mix(1., l < .5 ? 1.1 : .55, 1. - smoothstep(.004, .012, px)) * (1. - .5 * smoothstep(.34, .42, pin) * (1. - smoothstep(.002, .006, px)));
        } else if (kind == 4.) { // hair: strands
          float a = grain3(g * vec3(330., 22., 330.)), b = grain3(g * vec3(90., 9., 90.));
          diffuseColor.rgb *= .5 + .6 * a + .45 * b; relief = .0012 * a + .003 * b;
        } else if (kind == 5.) { // basket: willow rods woven around upright ones
          float row = floor(g.y / .0085), over = sin((g.x / .021 + mod(row, 2.)) * PI), v = fract(g.y / .0085) - .5;
          float near = 1. - smoothstep(.002, .007, px);
          relief = near * (.0024 + .0014 * over) * pow(cos(v * PI), 2.);
          diffuseColor.rgb *= mix(.8, (.62 + .38 * sqrt(max(0., 1. - v * v * 3.6))) * (.78 + .3 * over), near) * (.78 + .4 * grain3(vec3(g.x * 14., row * 3.7, 0.)));
        } else if (kind == 6.) { // knitted cuff
          float near = 1. - smoothstep(.0008, .0025, px);
          relief = .0011 * sin(g.x / .0042 * 6.283) * near; diffuseColor.rgb *= 1. + .16 * sin(g.x / .0042 * 6.283) * near;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kind == 8. ? .95 : mix(vFinish.x, .2, gilt); if (kind == 2.) roughnessFactor -= .1 * grain3(vGrain * 160.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kind == 1. || kind == 2. || kind == 8. ? 0. : mix(vFinish.y, 1., gilt);')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        if (kind > 0. && kind != 3. && kind != 7.) { // slope of the relief, as in three's bump map
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          vec2 dh = vec2(dFdx(relief), dFdy(relief));
          normal = normalize(max(abs(det), 1e-12) * normal - clamp(sign(det) * (dh.x * r1 + dh.y * r2), -1.3 * abs(det), 1.3 * abs(det)));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (kind == 7.) totalEmissiveRadiance += (diffuseColor.r > diffuseColor.g * 4. ? vec3(1.15, .012, .008) : diffuseColor.rgb * 6.) * glow;') // brighter, the red lamp turns orange
      // A dark sky leaves metal black: gold keeps a glow of its own, brighter where it looks up and along its edges.
      .replace('#include <opaque_fragment>', 'if (gilt > 0.) { vec3 r_ = reflect(-normalize(vViewPosition), normal); float up_ = dot(r_, viewMatrix[1].xyz); outgoingLight += gilt * (vec3(1., .46, .06) * (.035 + .3 * smoothstep(.0, .8, up_)) + vec3(1., .74, .3) * .55 * smoothstep(.72, .97, up_)); }\n#include <opaque_fragment>')
      .replace('#include <opaque_fragment>', CAVE + '#include <opaque_fragment>')
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
        if (kind == 1. || kind == 6. || kind == 8.) { ${FLUFF} }
        if (kind == 2.) { ${UNDERSKIN} }`);
  };
  return m;
}
/** The same for the hands in winter: their skin becomes gloves in the wool of the scarf, everything else stays as it is. */
export function gloveMaterial(): THREE.MeshStandardMaterial {
  const m = matterMaterial(), rgb = (c: number) => `vec3(${new THREE.Color(c).toArray().map(v => v.toFixed(4)).join(', ')})`;
  m.defines = { ...m.defines, GLOVE: '', WOOL: rgb(0x9c2f2b), CUFF: rgb(0xe6dcc6) }; return m;
}
