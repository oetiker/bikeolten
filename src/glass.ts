import * as THREE from 'three';

/** Values shared by the sky, all window panes and all walls; the sky sets them once per time of day. */
export const light = {
  skyTop: { value: new THREE.Color() }, skyLow: { value: new THREE.Color() }, skySun: { value: new THREE.Color() },
  skyDir: { value: new THREE.Vector3(0, 1, 0) }, skyNight: { value: 0 }, skyMist: { value: 0 }, skyTime: { value: 0 },
  /** Light on a wall that faces the sun, and light from everywhere else. */
  wallSun: { value: new THREE.Color() }, wallSoft: { value: new THREE.Color() },
  /** Fireworks (src/finale.ts): where the bursts are, and their light. */
  showAt: { value: new THREE.Vector3(0, 1e4, 0) }, showHue: { value: new THREE.Color(0, 0, 0) },
  /** How many windows are lit: 0 by day, 1 at night. */
  night: { value: 0 },
  /** 1 draws rooms and reflections behind the panes, 0 only a cheap tint. */
  rich: { value: 1 },
};

export const SKY = /* glsl */`
uniform vec3 skyTop, skyLow, skySun, skyDir; uniform float skyNight, skyMist, skyTime; uniform vec3 showAt, showHue;
float skyHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float skyNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(skyHash(i), skyHash(i + vec2(1, 0)), f.x), mix(skyHash(i + vec2(0, 1)), skyHash(i + vec2(1, 1)), f.x), f.y); }
/** Colour of the sky in a direction; disc is 0 without the sun itself, 1 with it. */
vec3 skyColor(vec3 v, float disc){
  float y = max(v.y, 0.);
  vec3 c = mix(skyLow, skyTop, pow(smoothstep(0., .75, y), .6));
  float s = max(dot(v, skyDir), 0.);
  c += skySun * (pow(s, 900.) * 6. * disc + pow(s, 9.) * .16) * (1. - skyMist);
  vec2 p = v.xz / (y + .12) * 1.3 + skyTime * .004;
  float f = skyNoise(p) * .5 + skyNoise(p * 2.1) * .25 + skyNoise(p * 4.3) * .125 + skyNoise(p * 8.7) * .06;
  float cloud = smoothstep(.5, .78, f) * smoothstep(.02, .25, y);
  c = mix(c, mix(skySun, vec3(1.), .5) * mix(.95, .07, skyNight), cloud * .7);
  if (skyNight > .8 && disc > 0. && y > 0.) { // one star at most per cell of a grid that hardly distorts
    vec2 q = v.xz / (1. + y) * 110., i = floor(q); float r = skyHash(i + 3.), size = .05 + .05 * fract(r * 57.);
    vec2 at = .15 + .7 * vec2(skyHash(i + 11.), skyHash(i + 29.));
    c += vec3(.9, .94, 1.) * smoothstep(size, size * .3, length(q - i - at)) * step(.86, r) * (.25 + .9 * fract(r * 91.)) * (1. - cloud) * smoothstep(0., .3, y) * smoothstep(.8, 1., skyNight);
  }
  float burst = max(dot(v, normalize(showAt - cameraPosition)), 0.);
  return mix(c, skyLow, skyMist) + showHue * (.16 * pow(burst, 60.) + .018 * pow(burst, 9.));
}`;

/**
 * Window panes. A room is a box behind the pane, found by following the view ray (interior mapping), so it needs
 * no geometry. What the pane mirrors is the row of houses across the street and the sky above it.
 */
export const GLASS = /* glsl */`
uniform vec3 wallSun, wallSoft; uniform float night, rich;
float gh(float n){ return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float gh2(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float gbox(vec2 p, vec2 a, vec2 b, float w){ vec2 d = max(a - p, p - b); return 1. - smoothstep(-w, w, max(d.x, d.y)); }
struct Pane { vec3 inside, veil, mirror; float cover, fresnel; };

/** The other side of the street, seen in the glass. */
vec3 across(vec3 P, vec3 R, vec3 N, float gap, float ground){
  vec3 T = normalize(vec3(N.z, 0., -N.x));
  float t = gap / max(dot(R, N), .04);
  vec3 q = P + R * t; float h = q.y - ground, s = dot(q, T);
  vec3 sky = skyColor(normalize(vec3(R.x, abs(R.y) + .02, R.z)), 0.);
  if (h < 0.) { // paving
    float k = (P.y - ground) / max(-R.y, .02);
    return vec3(.16, .15, .14) * (wallSoft + wallSun * .25 * smoothstep(gap * .3, gap, k)) ;
  }
  float house = floor(s / 8.3), r = gh(house), top = 10.2 + 2.6 * gh(house + 7.);
  vec3 wall = mix(vec3(.80, .76, .66), vec3(.62, .58, .50), r);
  float w = .02 + t * .0016, bay = 2.2 + r;
  vec2 c = vec2(abs(fract(s / bay) - .5) * bay, mod(h, 2.9));
  float hole = gbox(c, vec2(-1., .85), vec2(.5, 2.3), w) * step(3., h), leaf = gbox(c, vec2(.56, .85), vec2(.98, 2.3), w) * step(3., h) * step(.35, r);
  float shop = gbox(vec2(abs(fract(s / 4.15) - .5) * 4.15, h), vec2(-1., .4), vec2(1.7, 2.8), w);
  // Seen at a flat angle the windows opposite run into each other.
  float flat_ = 1. - smoothstep(22., 60., t); hole *= flat_; leaf *= flat_; shop *= flat_; wall *= mix(.68, 1., flat_);
  vec3 lit = wallSoft * .8 + wallSun * max(dot(-N, skyDir), 0.) * .75;
  vec3 col = wall * lit;
  col = mix(col, mix(vec3(.12, .26, .2), vec3(.38, .36, .32), gh(house + 3.)) * lit, leaf);
  float on = step(.55, gh2(vec2(floor(s / bay), floor(h / 2.9)) + house)) * night;
  col = mix(col, vec3(.05, .06, .07) * wallSoft + vec3(1., .6, .25) * on * .55, hole);
  col = mix(col, vec3(.09) * wallSoft + vec3(1., .66, .34) * night * .6, shop);
  float eave = 1. - smoothstep(0., w * 2., abs(h - top) - .22);
  col = mix(col, vec3(.10, .08, .07) * lit, eave);
  vec3 roof = vec3(.17, .11, .085) * (wallSoft + wallSun * .4);
  col = mix(col, roof, step(top + .22, h));
  return mix(col, sky, smoothstep(top + 2.4, top + 2.5, h - (gh(house + 11.) - .5)));
}

/** Goods on shelves: coloured boxes of different heights, w is the softness of their edges. */
vec4 goods(vec2 p, float pitch, float tall, float seed, float w){
  float i = floor(p.x / pitch), r = gh2(vec2(i, seed)), r2 = gh2(vec2(seed, i + 3.));
  float wide = pitch * (.55 + .4 * r2), x = abs(fract(p.x / pitch) - .5) * pitch;
  float a = (1. - smoothstep(-w, w, x - wide * .5)) * (1. - smoothstep(-w, w, p.y - tall * (.35 + .65 * r))) * step(0., p.y) * step(.12, r2);
  // Muted cloth, paper and leather tones with a bright piece now and then.
  vec3 c = mix(mix(vec3(.34, .27, .20), vec3(.62, .58, .50), r), mix(vec3(.16, .20, .25), vec3(.42, .16, .12), r2), step(.55, fract(r * 7.3)));
  return vec4(mix(c, vec3(.58, .42, .16), step(.93, fract(r2 * 9.1))) * (.75 + .5 * fract(r * 13.)), a);
}

/**
 * view: from eye to pane, right / up / into the house. q: position on the pane from its centre, half_: half its size.
 * room: width, height, depth, height of the pane centre above the room's floor. kind: 0 dwelling, 1 shop, 2 restaurant, -1 a hall that is never lit and has no curtains, -2 the same, deep and dark, -2.2 darker still behind brown curtains, trees in its mirror, -2.3 the same high up with more sky, -2.4 such a pane that is lit at night, -2.45 the same without curtains and with more sky, -3 a milky pane, -4 a darker one.
 */
Pane pane(vec3 view, vec2 q, vec2 half_, vec4 room, float seed, float kind, vec3 P, vec3 N, float gap, float ground){
  Pane o; vec3 V = normalize(P - cameraPosition);
  float r1 = gh(seed), r2 = gh(seed + 1.7), r3 = gh(seed + 5.3), r4 = gh(seed + 9.1);
  if (kind < -2.5) { // milky pane, lit from behind in the evening
    o.inside = vec3(1., .80, .54) * night * (.44 + .07 * r1) * (1. - .16 * abs(q.y) / half_.y); o.veil = (kind < -3.5 ? vec3(.36, .39, .37) : vec3(.80, .88, .86)) * (.95 + .05 * r2); o.cover = 1.;
    o.fresnel = (.075 + .925 * pow(1. - clamp(-dot(V, N), 0., 1.), 5.)) * .6; o.mirror = mix(vec3(.35, .33, .3) * wallSoft, skyLow, .5); return o;
  }
  bool shop = kind > .5;
  // What a shop sells: 0 books and boxes, 1 clothes, 2 a few fine things, 3 baskets above a counter.
  float ware = kind > 1.5 ? 0. : floor(gh(seed + 12.7) * 4.);
  bool hall = kind < -.5; float on = shop ? 1. : kind < -2.35 ? step(.2, r4) : hall ? 0. : step(.5, r4);
  vec3 lamp = mix(vec3(1., .62, .30), vec3(1., .80, .55), shop && kind < 1.5 ? .8 : r2);
  o.fresnel = .075 + .925 * pow(1. - clamp(-dot(V, N), 0., 1.), 5.);
  if (rich < .5) {
    o.inside = (shop ? vec3(.10, .09, .08) : vec3(.035, .04, .045)) * wallSoft + lamp * on * night * (shop ? .5 : .4);
    o.veil = vec3(.6, .58, .54); o.cover = shop || hall ? 0. : step(.6, r1) * .5; o.fresnel = o.fresnel * .6 + .08;
    o.mirror = mix(vec3(.35, .33, .3) * wallSoft, skyLow, .35);
    return o;
  }
  vec3 ray = normalize(view); ray.z = max(ray.z, .03);
  vec3 ro = vec3(q.x + room.x * .5, q.y + room.w, 0.), inv = 1. / (ray + (step(0., ray) * 2. - 1.) * 1e-4); // never sign(): it is 0 for a level ray
  float tx = (ray.x > 0. ? room.x - ro.x : -ro.x) * inv.x, ty = (ray.y > 0. ? room.y - ro.y : -ro.y) * inv.y, tz = room.z / ray.z;
  float t = min(tx, min(ty, tz)); vec3 p = ro + ray * t;
  float w = max(fwidth(q.x) + fwidth(q.y), .002) * (1. + t * .4);
  vec3 paint = shop ? mix(vec3(.72, .69, .62), vec3(.5, .47, .42), r1) : mix(mix(vec3(.70, .66, .56), vec3(.52, .58, .58), r1), vec3(.62, .48, .40), step(.72, r2));
  vec3 wood = mix(vec3(.30, .19, .11), vec3(.46, .36, .25), r3), col; float bulb = 0.;
  if (t == tz) { // back wall
    col = paint * .9;
    if (ware == 1.) { // clothes on a rail
      float i = floor(p.x / .085), a = gh2(vec2(i, seed)), b = gh2(vec2(floor(p.x / .5), seed + 4.));
      float hung = step(1.62 - .55 - .4 * b, p.y) * step(p.y, 1.62 - .03 * a) * step(.14, abs(fract(p.x / 2.1) - .5) * 2.);
      col = mix(col, mix(mix(vec3(.12, .15, .2), vec3(.6, .55, .47), a), vec3(.36, .16, .13), step(.8, b)) * (.6 + .4 * sin(fract(p.x / .085) * 3.14)), hung);
      col = mix(col, vec3(.06), gbox(p.xy, vec2(-99., 1.64), vec2(99., 1.67), w));
    } else if (ware == 2.) { // pictures on a plain wall
      vec2 c = vec2((fract(p.x / 1.5) - .5) * 1.5, p.y - 1.6); float i = floor(p.x / 1.5);
      col = mix(col, vec3(.09), gbox(c, vec2(-.42, -.32), vec2(.42, .32), w));
      col = mix(col, .42 + .22 * cos(6.283 * (gh2(vec2(i, seed)) + vec3(0., .12, .25))) + .1 * step(c.y, .1 * sin(c.x * 9. + i)), gbox(c, vec2(-.38, -.28), vec2(.38, .28), w));
    } else if (ware == 3.) {
      float shelf = .55; vec2 s = vec2(p.x, mod(p.y, shelf)); vec4 g = goods(s, .38, shelf * .5, seed + floor(p.y / shelf), w);
      float unit = step(1.1, p.y) * step(p.y, min(2.2, room.y - .5));
      col = mix(col, mix(vec3(.52, .37, .2), g.rgb, .4) * (.8 + .2 * sin(p.y * 160.)), unit * g.a);
      col = mix(col, wood, unit * gbox(s, vec2(-99., -1.), vec2(99., .04), w)); col = mix(col, wood * .8, step(p.y, 1.)); col = mix(col, vec3(.6, .57, .5), gbox(p.xy, vec2(-99., .97), vec2(99., 1.03), w));
    } else if (shop) {
      float shelf = .42; vec2 s = vec2(p.x, mod(p.y, shelf));
      vec4 g = goods(s, .11 + .07 * r3, shelf * .82, seed + floor(p.y / shelf), w);
      float unit = step(p.y, min(2.2, room.y - .6)) * step(.12, abs(fract(p.x / 1.5) - .5) * 2.) * step(r2, .8);
      col = mix(col, mix(wood * .55, g.rgb, g.a), unit * (kind > 1.5 ? .5 : 1.));
      col = mix(col, wood, unit * gbox(s, vec2(-99., -1.), vec2(99., .03), w));
    } else {
      float dx = room.x * (.2 + .5 * r3);
      col = mix(col, wood * .8, gbox(p.xy, vec2(dx, 0.), vec2(dx + .85, 2.05), w));
      vec2 f = vec2(room.x * (.75 - .5 * r3), 1.55); float pic = gbox(p.xy - f, vec2(-.32, -.24), vec2(.32, .24), w);
      col = mix(col, vec3(.08), pic); col = mix(col, .3 + .3 * cos(6.283 * (r4 + vec3(0., .3, .6))), gbox(p.xy - f, vec2(-.27, -.19), vec2(.27, .19), w));
    }
  } else if (t == ty) {
    if (ray.y < 0.) col = wood * (.8 + .3 * gh2(vec2(floor(p.x / .14), floor(p.z / 1.3 + gh(floor(p.x / .14))))));
    else {
      col = vec3(.78, .77, .74);
      if (shop) { vec2 l = vec2(abs(fract(p.x / 1.9) - .5) * 1.9, abs(fract(p.z / 1.7) - .5) * 1.7); bulb = 1. - smoothstep(-w, w, kind > 1.5 ? length(l) - .12 : max(l.x - .6, l.y - .05)); }
      else bulb = 1. - smoothstep(-w, w, length(p.xz - vec2(room.x * .5, room.z * .5)) - .2);
    }
  } else {
    col = paint * .78;
    if (shop && ware < .5) { float shelf = .42; vec4 g = goods(vec2(p.z, mod(p.y, shelf)), .22, .34, seed + floor(p.y / shelf) + 40., w); col = mix(col, mix(wood * .5, g.rgb, g.a), step(p.y, 2.1) * step(.5, p.z) * .9); }
    else if (!shop) col = mix(col, wood * .7, step(.6, r4) * gbox(vec2(p.z, p.y), vec2(1.1, 0.), vec2(2.1, 2.), w));
  }
  // Corners of the room are darker, light falls off with the distance from the window.
  float ex = t == tx ? 9. : min(p.x, room.x - p.x), ey = t == ty ? 9. : min(p.y, room.y - p.y), ez = t == tz ? 9. : room.z - p.z;
  float dim = .55 + .45 * smoothstep(0., .5, min(ex, min(ey, ez)));
  float burn = on * mix(shop ? .5 : .0, 1., night);
  vec3 near = wallSoft * (.10 + .55 * exp(-p.z * .75)), lampLight = lamp * burn * (shop ? .75 : .8) / (1. + .10 * pow(length(p - vec3(room.x * .5, room.y, room.z * .45)), 2.));
  col = col * dim * (near + lampLight) + lamp * bulb * burn * 2.2;
  // Things that stand close to the window, on planes of their own.
  if (shop && ray.z > .05) {
    for (int i = 1; i >= 0; i--) {
      float z = i == 1 ? 1.5 : .45; vec3 a = ro + ray * (z / ray.z); if (a.y < 0. || a.x < 0. || a.x > room.x) continue;
      float base = room.w - half_.y + (i == 1 ? .25 : .06);
      vec4 g = kind > 1.5 ? vec4(wood * .6, gbox(vec2(abs(fract(a.x / 1.6) - .5) * 1.6, a.y), vec2(-1., .70), vec2(.42, .76), w) + gbox(vec2(abs(fract(a.x / 1.6) - .5) * 1.6, a.y), vec2(-1., 0.), vec2(.04, .7), w) + gbox(vec2(abs(fract(a.x / .8) - .5) * .8, a.y), vec2(-1., .2), vec2(.17, 1.), w) * float(i))
        : goods(vec2(a.x + z, a.y - base), i == 1 ? .31 : .23, i == 1 ? .5 : .36, seed + z, w);
      if (ware == 1. || ware == 2.) { // busts with clothes, or vases and bowls
        float pitch = ware == 1. ? .95 : .7, n = floor((a.x + z) / pitch), k = gh2(vec2(n, seed + z)), tall = ware == 1. ? .95 : .2 + .4 * k;
        vec2 c = vec2((fract((a.x + z) / pitch) - .5) * pitch, (a.y - base) / tall);
        float wide = ware == 1. ? (c.y < .3 ? .015 : .13 + .06 * smoothstep(.45, .9, c.y) - .16 * smoothstep(.88, 1., c.y)) : (.05 + .09 * k) * (.45 + .75 * sin(clamp(c.y, 0., 1.) * 2.7));
        vec3 tone = ware == 1. ? mix(mix(vec3(.13, .17, .24), vec3(.62, .58, .5), step(.5, k)), vec3(.4, .17, .13), step(.8, k)) : mix(vec3(.5, .47, .42), vec3(.2, .3, .32), k);
        g = vec4(tone * (.55 + .6 * sqrt(max(0., 1. - c.x * c.x / (wide * wide + 1e-5)))), (1. - smoothstep(-w, w, abs(c.x) - wide)) * step(0., c.y) * step(c.y, 1.) * step(.2, fract(k * 5.7)));
      } else if (kind < 1.5) g.rgb *= .8 + .3 * clamp((a.y - base) / .6, 0., 1.);
      col = mix(col, g.rgb * (wallSoft * .55 + lamp * burn * .5), min(g.a, 1.));
      if (kind < 1.5) col = mix(col, vec3(.55, .52, .47) * (wallSoft * .5 + lamp * burn * .4), step(a.y, base) * step(base - .5, a.y));
    }
  }
  o.inside = col;
  // Curtains, nets and blinds hang right behind the glass and catch the light from outside.
  o.cover = 0.; o.veil = vec3(.66, .64, .59);
  vec2 c = q + ray.xy * (.10 / ray.z);
  if (!shop && !hall) {
    float side = half_.x * (r1 < .72 ? .24 + .3 * r2 : -1.), fold = .82 + .18 * sin(c.x * 58. + 3. * sin(c.y * 1.7 + seed));
    float drape = smoothstep(-w, w, abs(c.x) - half_.x + side + .02 * sin(c.y * 5. + seed));
    o.cover = side > 0. ? drape * .93 : 0.;
    if (r3 > .62) o.cover = max(o.cover, .62 * (r3 > .85 ? 1. : 1. - smoothstep(-w, w, c.y + half_.y * .1)));
    o.veil = mix(o.veil, .35 + .3 * cos(6.283 * (r2 + vec3(0., .1, .2))), step(.8, r4)) * fold;
    if (r1 > .86) { float down = half_.y * (1. - 2. * (.25 + .7 * r2)); o.cover = max(o.cover, smoothstep(-w, w, c.y - down)); o.veil = vec3(.62, .61, .58) * mix(.62 + .38 * smoothstep(.1, .5, fract(c.y / .05)), .9, smoothstep(.01, .04, w)); }
  }
  o.inside += o.veil * lamp * burn * .22 * o.cover; o.inside *= 1. - o.cover * .72;
  // Old panes never hang quite straight: each leaf mirrors a slightly different part of the street.
  vec2 leaf = vec2(floor(q.x / .5 + .5), floor(q.y / 1.2));
  vec3 T = normalize(vec3(N.z, 0., -N.x));
  vec2 tilt = (vec2(gh2(leaf + seed), gh2(leaf + seed + 3.)) - .5) * (shop ? .008 : .03) + (vec2(skyNoise(q * 3. + seed), skyNoise(q * 3. + seed + 9.)) - .5) * (shop ? .006 : .02);
  tilt *= clamp(-dot(V, N) * 1.6, .04, 1.);
  o.mirror = across(P, reflect(V, normalize(N + T * tilt.x + vec3(0., tilt.y, 0.))), N, gap, ground);
  if (kind < -2.1) { // the Stadthalle: almost black, folds of brown curtains, crowns of trees and some sky in the glass
    vec3 R = reflect(V, normalize(N + T * tilt.x + vec3(0., tilt.y, 0.))), crowns = vec3(.055, .075, .032) * (wallSoft + wallSun * .25);
    bool high = kind < -2.25 && kind > -2.35 || kind < -2.42;
    float a = atan(R.x, R.z), top = (high ? -.25 : 0.) + .2 + .34 * skyNoise(vec2(a * 5., 3.)) + .08 * skyNoise(vec2(a * 26., R.y * 20.));
    vec3 trees = mix(crowns * (.4 + 1.1 * skyNoise(vec2(a * 34., R.y * 30.))), skyColor(normalize(vec3(R.x, abs(R.y) + .02, R.z)), 0.), smoothstep(top - .02, top + .03, R.y));
    vec3 cloth = vec3(.05, .032, .024) * (.55 + .45 * sin(c.x * 31. + 2. * sin(c.x * 7. + seed))) * step(r1, .7) * step(-2.42, kind) * smoothstep(-1.2, 1.2, c.y + .8);
    o.inside = mix(o.inside * .07 + cloth * wallSoft, o.inside, on * night); o.mirror = mix(vec3(.07, .068, .06) * wallSoft, trees, smoothstep(-.03, .01, R.y)); if (high) { o.fresnel = min(1., o.fresnel * 1.6 + .06); o.mirror *= vec3(.72, .82, .95); }
    return o;
  }
  if (kind < -1.5) { o.inside *= .3; o.mirror *= vec3(.62, .72, .8); }
  return o;
}`;
