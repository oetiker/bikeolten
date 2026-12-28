/**
 * Seasons for plants that are drawn as coloured quads together with walls and railings: river fronts, quay, Ländiweg.
 * Such a quad carries its kind in the red of its colour, 2 for each step, so that no plant needs a mesh or an attribute of its own.
 */
import * as THREE from 'three';
import { plantTexture } from './leaves';
import { SEASONAL, seasons } from './plants';

/** TWIGS: sheds its leaves, bare twigs take their place. EVER: ivy, box, laurel. COPPER: dark red, sheds. LEAVES: leaves on branches that are drawn. POT: flowers and herbs in boxes. CROWN: closed surface of a whole crown. */
export const TWIGS = 1, EVER = 2, COPPER = 3, LEAVES = 4, POT = 5, CROWN = 6;
/** The colour with its kind; the last step, because a marked colour cannot be mixed any more. */
export const mark = (c: THREE.Color, kind: number) => { c.r += kind * 2; return c; };

/** Not `flat`, though every quad has one value: flat values make Metal keep an index list for the whole mesh. Every quad has a brightness of its own, which serves as its number. Corners follow from the order in Strips.quad. */
const SORT = /* glsl */`
varying float vKind_, vQuad; varying vec2 vCorner;
bool sorted(inout vec3 c, vec3 at){
  vKind_ = floor(c.r * .5); c.r -= vKind_ * 2.; vQuad = plantHash(c.rg * 9000.); int k = gl_VertexID % 6;
  vCorner = vec2(k == 1 || k == 2 || k == 4 ? 1. : 0., k == 2 || k == 4 || k == 5 ? 0. : 1.);
  if (vKind_ < .5) return true;
  bool copper = vKind_ == 3., ever = vKind_ == 2., pot = vKind_ == 5.; float l = dot(c, vec3(.3, .6, .1));
  if (bare > .5) {
    if (ever) c *= vec3(.8, .84, .92); else if (pot) c = l * vec3(1.15, .95, .55); else c = TWIGS * (.75 + .5 * vQuad);
    return ever || vKind_ == 6. || vQuad < (pot ? .5 : vKind_ == 4. ? .03 : .8);
  }
  if (!copper && !pot) {
    // Drawn after photos of December: what is red there is green in summer.
    if (ever || autumn < .5) c = mix(c, l * vec3(.85, 1.25, .32), smoothstep(.8, 1.15, c.r / max(c.g, .001)));
    if (!ever) { c = mix(c, l * 9. * turned(clamp(.42 + .42 * sin(at.x * .33 + at.z * .24 + at.y * .1) + (vQuad - .5) * .4, 0., 1.)), autumn * step(vQuad, .85)); c *= mix(vec3(1.), vec3(1.4, 1.4, .8), spring); }
  } else if (copper) c = mix(c, l * 9. * turned(.9), autumn * .7);
  return vKind_ != 4. || autumn < .5 || vQuad < .7;
}`;
/** Bare twigs in a quad: as dense from afar as near by. */
const THIN = /* glsl */`
uniform sampler2DArray leaves; varying float vKind_, vQuad; varying vec2 vCorner;
float thin(){ float t = texture(leaves, vec3(vCorner, vQuad < .3 ? 6. : 7.)).a; vec2 e = fwidth(vCorner) * 512.; return mix(smoothstep(.3, .5, t), min(.85, t * 1.9), smoothstep(1.3, 4., max(e.x, e.y))); }
bool twiggy(){ return bare > .5 && (abs(vKind_ - 1.) < .1 || abs(vKind_ - 3.) < .1); }`;

/** Lets the plants of a material with vertex colours follow the season; everything else in it stays as it is. */
export function seasonal<T extends THREE.Material>(m: T): T {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.alphaToCoverage = true;
  m.onBeforeCompile = (s, renderer) => {
    before.call(m, s, renderer); Object.assign(s.uniforms, seasons, { leaves: { value: plantTexture() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SEASONAL}${SORT} varying float vUp;`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvec3 leaf_ = vColor.rgb; bool there = sorted(leaf_, position); vColor.rgb = leaf_; vUp = abs(normal.y);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nif (!there) gl_Position = vec4(0., 0., -2., 1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SEASONAL}${THIN} varying float vUp;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (twiggy() || bare > .5 && vKind_ > 5.9) { diffuseColor.a = vKind_ > 5.9 ? .3 : thin(); diffuseColor.a += (plantHash(floor(gl_FragCoord.xy)) - .5) * .3 * step(diffuseColor.a, .9); if (diffuseColor.a < .1) discard; }
        if (vKind_ > .5) diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, snow * (twiggy() ? .22 : smoothstep(.1, .8, vUp) * .5 + .35 * step(.7, vQuad)));`);
  };
  m.customProgramCacheKey = () => key + ' seasonal'; return m;
}

let shade: THREE.ShaderMaterial | undefined;
/** Shadows of the same quads: set as customDepthMaterial. */
export const seasonalDepth = () => shade ??= new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { ...seasons, leaves: { value: plantTexture() } },
  vertexShader: `attribute vec3 color; ${SEASONAL}${SORT} void main(){ vec3 c = color; gl_Position = sorted(c, position) ? projectionMatrix * modelViewMatrix * vec4(position, 1.) : vec4(0., 0., -2., 1.); }`,
  fragmentShader: `${SEASONAL}${THIN} void main(){ if (twiggy() && thin() < .3) discard; gl_FragColor = vec4(1.); }`,
});
