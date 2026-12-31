import * as THREE from 'three';
import { Facades, type Town } from './facade';
import { GLASS, SKY, light } from './glass';
import { Pace, four, occlude } from './kit';
import { castleHouses } from './castle';
import { Churches } from './churches';
import { OLD_TILES, taken } from './landmarks';
import { SURFACE, grain } from './surface';
import { textures } from './textures';
import type { Layer, Tile } from './tile';
import { show } from './tiles';
import { TownBuildings } from './town-buildings';
import type { World } from './world';

const SHUTTERS = [0x4f6b52, 0x6b3b2c, 0x7c8a8f, 0x3f5666, 0x8a6b46, 0x5b6f4a];

/** Colour as RGB565, so that a front fits into one vertex attribute; 0 means none. */
const pack = (c: number) => c < 0 ? 0 : (c >> 19 & 31) << 11 | (c >> 10 & 63) << 5 | c >> 3 & 31;

const FACADE = /* glsl */`
float h1(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float edge(float d, float w){ return 1. - smoothstep(-w, w, d); }
vec3 unpack(int c){ return pow(vec3(c >> 11 & 31, c >> 5 & 63, c & 31) / vec3(31., 63., 31.), vec3(2.2)); }
float rect(vec2 p, vec2 half_, float w){ vec2 d = abs(p) - half_; return edge(max(d.x, d.y), w); }
`;

/**
 * Fronts of the blocks of Olten SuedWest ("ground": bands, bands-glazed, calm, calm-glazed, single in tools/facades.json). Storeys are counted from the eaves
 * down, so that the bands of neighbours meet; windows reach round the corners. `banded` says which window a point belongs to, `lined` paints a passage.
 */
const BANDS = /* glsl */`
void banded(int band, float u, float w, float v, float H, float floors, float seed, float ro, float bw, inout float ch, inout vec2 cell, inout float r, inout vec2 at, inout vec2 size,
  out float below, out float rail, out float shut, out bool passage, inout bool door) {
  bool single = band == 5, calm = band > 2, glazed = band == 2 || band == 4; door = false; ch = 2.72;
  float down = H - 1. - v, k = clamp(floor(down / 2.72), 0., floors - 1.); below = down - k * 2.72; rail = 0.; shut = 0.;
  bool low = k > floors - 1.5; float last = floor(w / bw + .5) - 1., way_in = floor(ro * (last + 1.)), to = below + v; // to: from the lintel to the ground
  cell = vec2(clamp(floor(u / bw), 0., last), floors - 1. - k); float x = u - cell.x * bw; vec2 c = cell + seed * 3.17;
  passage = low && !single && w > 12. && abs(cell.x - way_in) < .5;
  float a = .12, b = bw - .12, tall = 1.5;
  if (passage) { a = .4; b = bw - .4; tall = to; }
  else if (single) {
    float half_ = min(.95, bw * .36); a = cell.x < .5 ? .12 : cell.x > last - .5 ? bw - .12 - 2. * half_ : bw * .5 - half_; b = a + 2. * half_;
    if (low && abs(cell.x - way_in) < .5) tall = to;
  } else if (glazed && low) { a = calm && cell.x > .5 ? .45 : .06; tall = to - .08; }
  else {
    if (cell.x > .5) a = calm ? .55 : h1(c + 7.) > .62 ? .6 : .12;
    float cut = mix(a, bw, .42 + .2 * h1(c + 13.)); bool second = x > cut; if (second) a = cut + .12; else b = cut - .12; if (second) c += 31.;
    if (!calm && h1(c + 3.) < (second ? .22 : .42)) { tall = 2.45; rail = 1.; }
  }
  r = h1(c); at = vec2(x - (a + b) * .5, tall * .5 - below); size = vec2((b - a) * .5, tall * .5);
  float s = h1(c + 5.); if (!passage) shut = s < .4 ? tall : s < .55 ? tall * .4 : 0.;
}
/** A passage 5 m deep, open on the other side only for the light: walls and ceiling in one colour, letter boxes at the back. eye: view direction along the wall, up, inwards. */
vec3 lined(vec3 eye, vec2 p, vec2 size, vec3 paint) {
  vec3 d = eye / max(length(eye), 1e-4); d += vec3(equal(d, vec3(0.))) * 1e-4; d.z = max(d.z, 1e-3);
  float tx = (sign(d.x) * size.x - p.x) / d.x, ty = (sign(d.y) * size.y - p.y) / d.y, tz = 5. / d.z, t = min(tx, min(ty, tz)); vec3 e = vec3(p, 0.) + d * t;
  vec3 c = ty < min(tx, tz) && d.y < 0. ? vec3(.09, .09, .095) : paint;
  if (tz <= min(tx, ty)) c = mix(paint, vec3(.24, .25, .27), step(abs(e.x + size.x * .35), size.x * .5) * step(e.y, 1.7 - size.y));
  return c * mix(.75, .3, clamp(e.z / 5., 0., 1.));
}
`;

/** Marked buildings that even the device `safe` draws by hand: one rides below the canopy of the Stadthaus, where the surveyed box has a wall. */
const PLAIN: readonly string[] = ['stadthaus', 'hospital-ward'];

/**
 * The walls and then the roofs of those buildings of a tile that have a name and are `wanted`: corners as the tile stores them (1/20 m from its
 * middle, above the base of the world), three numbers each, and for each corner its colour in linear light.
 */
export function outlines(tile: Pick<Tile, 'buildings' | 'wallPos' | 'wallId' | 'roofPos' | 'roofId'>, wanted: (name: string) => boolean): { position: number[]; color: number[] } {
  const position: number[] = [], color: number[] = [], c = new THREE.Color();
  const take = (from: Int16Array, id: Uint16Array, which: 0 | 1) => id.forEach((v, i) => {
    const b = tile.buildings[v & 0x7fff]; if (!b[5] || !wanted(b[5])) return;
    position.push(from[i * 3], from[i * 3 + 1], from[i * 3 + 2]); color.push(...c.setHex(b[which]).toArray());
  });
  take(tile.wallPos, tile.wallId, 0); take(tile.roofPos, tile.roofId, 1);
  return { position, color };
}

export class Buildings implements Layer {
  readonly group = new THREE.Group();
  private meshes = new Map<Tile, THREE.Mesh[]>();
  /** Town numbers of the houses that src/facade.ts draws. */
  private detailed: ReadonlySet<number> = new Set();
  private walls = this.wallMaterial(); private roofs = this.roofMaterial();
  /** Which marked buildings src/town-buildings.ts draws; without the detailed fronts (device `safe`) only those of PLAIN, the tiles go on drawing the others. */
  private shaped: (special: string | undefined) => boolean = () => false;
  /** Churches that come and go with their tile; not on the device `safe`, where the tiles draw them as surveyed. */
  private churches: Churches | null = null;
  /** Device `safe`: the marked buildings of a tile as plain boxes, seen while the tile is not drawn, because far.bin leaves these buildings out. */
  private boxes = new Map<string, THREE.Mesh>();
  /** Signs that hang on the detailed fronts. */
  private hung = new Set<string>();
  /** Rectangles around the tunnels, where cellars must not hang into the tube. */
  private bored: number[][];

  constructor(private world: World) {
    this.bored = world.bores.all.map(t => { const x = t.p.filter((_, i) => i % 3 === 0), z = t.p.filter((_, i) => i % 3 === 2); return [Math.min(...x) - 24, Math.min(...z) - 24, Math.max(...x) + 24, Math.max(...z) + 24]; });
  }

  /**
   * Builds the fronts with real geometry, once and before the first `attach`: they look at the walls across tile borders, so they need
   * all their tiles together. Takes the signs that hang on them out of the tiles. In slices, but whole before the first `attach` all the same.
   */
  *facades(tiles: Tile[]): Generator<void> {
    const own = tiles.filter(t => t.buildings.some(b => b[4]?.[7])), some = tiles.filter(t => own.some(o => Math.abs(o.i - t.i) < 2 && Math.abs(o.j - t.j) < 2));
    const town = merge(some), all = town.signs, fronts = new Facades(this.world, town); yield; yield* fronts.build(); const left = new Set(town.signs);
    for (const s of all) if (!left.has(s)) this.hung.add(name(s));
    for (const t of some) this.known(t);
    this.detailed = fronts.ids; this.group.add(fronts.group);
    const special = tiles.filter(t => t.buildings.some(b => b[5] && !Churches.draws(b[5])));
    this.shaped = special => special !== undefined; this.churches = new Churches(this.world); this.group.add(this.churches.group);
    if (special.length) { yield; const whole = merge(special); yield; const shapes = new TownBuildings(this.world, whole); yield* shapes.build(); this.group.add(shapes.group); }
  }

  /** For a tile that has just come: takes the signs out that hang on the detailed fronts. */
  known(t: Tile) { if (this.hung.size) t.signs = t.signs.filter(s => !this.hung.has(name(s))); }

  /** Instead of `facades` where there are no detailed fronts: keeps the marked buildings in sight beyond the tiles. */
  plain(tiles: Tile[]) {
    const shaped = tiles.filter(t => t.buildings.some(b => b[5] && (PLAIN.includes(b[5]) || b[5] === 'hospital-entrance'))); // the entrance stands for the grounds of the hospital
    if (shaped.length) { this.group.add(new TownBuildings(this.world, merge(shaped), PLAIN).group); this.shaped = special => special !== undefined && PLAIN.includes(special); }
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true, vertexColors: true, side: THREE.DoubleSide });
    for (const t of tiles) {
      const { position: pos, color: col } = outlines(t, name => !Churches.draws(name) && !this.shaped(name)); if (!pos.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(g, m); mesh.scale.setScalar(0.05); mesh.position.set(t.cx, this.world.data.base, t.cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      this.boxes.set(`${t.i},${t.j}`, mesh); this.group.add(mesh);
    }
  }

  *attach(tile: Tile): Generator<void> {
    const { buildings: list, houseId, wallId: all } = tile, pace = new Pace(), { base } = this.world.data, gone = new Set([...taken(tile), ...castleHouses(tile)]); this.meshes.set(tile, []);
    const special = list.some(b => this.shaped(b[5])); if (special && this.churches) yield* this.churches.attach(tile);
    /** Whether src/town-buildings.ts draws something else in place of the triangle that corner i belongs to. */
    const other = (pos: Int16Array, id: Uint16Array, i: number) => { const t = i - i % 3; const name = list[id[i] & 0x7fff][5]; return this.shaped(name) && (Churches.draws(name) || TownBuildings.hides(name, base + Math.max(pos[t * 3 + 1], pos[t * 3 + 4], pos[t * 3 + 7]) * 0.05)); };
    const plain = Uint8Array.from(houseId, (id, i) => this.detailed.has(id) || gone.has(i) ? 0 : 1), keep = new Uint32Array(all.length); let n = 0;
    for (let i = 0; i < all.length; i++) if (plain[all[i] & 0x7fff] && !(special && other(tile.wallPos, all, i))) keep[n++] = i;
    if (n) {
      const at = new Int16Array(n * 3), face = new Uint16Array(n * 4), side = new Int16Array(n * 2), color = new Uint8Array(n * 4), extra = new Uint8Array(n * 4), looks = new Uint16Array(n * 4);
      /** Corners of one wall follow each other and share their colours: takes over those of the corner before. */
      const again = (i: number, ...to: (Uint8Array | Uint16Array)[]) => { for (const a of to) for (let k = i * 4; k < i * 4 + 4; k++) a[k] = a[k - 4]; };
      for (let i = 0; i < n; i++) {
        const from = keep[i], wall = all[from];
        for (let k = 0; k < 3; k++) at[i * 3 + k] = tile.wallPos[from * 3 + k];
        for (let k = 0; k < 4; k++) face[i * 4 + k] = tile.wallInfo[from * 4 + k];
        if (!(i & 1023)) yield* pace.rest();
        if (i && wall === all[keep[i - 1]]) { again(i, color, extra, looks); continue; }
        // Colours follow the number in the whole town, so they do not depend on the tiles.
        const [c, , style, front, look] = list[wall & 0x7fff], id = houseId[wall & 0x7fff], s = look && look[4] >= 0 ? look[4] : SHUTTERS[id % SHUTTERS.length];
        color.set([c >> 16, c >> 8 & 255, c & 255, style], i * 4);
        extra.set([s >> 16, s >> 8 & 255, s & 255, front | wall >> 15 << 1 | (id * 37 & 63) << 2], i * 4);
        if (look) looks.set([look[0] | (look[4] >= 0 ? 8 : 0) | look[3] << 4, Math.round(look[1] * 20) << 8 | Math.round(look[2] * 50), pack(look[5]), pack(look[6])], i * 4);
      }
      yield* pace.rest();
      this.lift(at, tile);
      yield* pace.rest();
      // Horizontal direction across each wall, twice the area long before it is cut to 1.
      for (let i = 0; i < n; i += 3) {
        const p = i * 3, ax = at[p + 3] - at[p], ay = at[p + 4] - at[p + 1], az = at[p + 5] - at[p + 2], bx = at[p + 6] - at[p], by = at[p + 7] - at[p + 1], bz = at[p + 8] - at[p + 2];
        const x = ay * bz - az * by, z = ax * by - ay * bx, l = Math.hypot(x, z) || 1, nx = Math.round(x / l * 32767), nz = Math.round(z / l * 32767);
        for (let k = i * 2; k < i * 2 + 6; k += 2) { side[k] = nx; side[k + 1] = nz; }
      }
      yield* pace.rest();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(four(at), 4)); g.setAttribute('face', new THREE.BufferAttribute(face, 4)); g.setAttribute('side', new THREE.BufferAttribute(side, 2, true));
      g.setAttribute('paint', new THREE.BufferAttribute(color, 4)); g.setAttribute('trim', new THREE.BufferAttribute(extra, 4)); g.setAttribute('look', new THREE.BufferAttribute(looks, 4));
      this.add(tile, g, this.walls, base);
      yield;
    }

    // Without the roofs of what src/landmarks.ts, src/castle.ts and src/town-buildings.ts draw.
    const left = (_: number, i: number) => !gone.has(tile.roofId[i]) && !(special && other(tile.roofPos, tile.roofId, i)), all_ = !gone.size && !special;
    const roofId = all_ ? tile.roofId : tile.roofId.filter(left), roofPos = all_ ? tile.roofPos : tile.roofPos.filter((_, i) => left(0, i / 3 | 0));
    const m = roofId.length; if (!m) return;
    const tint = new Uint8Array(m * 4), under = new Uint8Array(m * 4), hsl = { h: 0, s: 0, l: 0 }, c = new THREE.Color(), late = new Pace();
    for (let i = 0; i < m; i++) {
      if (!(i & 1023)) yield* late.rest();
      if (i && roofId[i] === roofId[i - 1]) { for (let k = i * 4; k < i * 4 + 4; k++) { tint[k] = tint[k - 4]; under[k] = under[k - 4]; } continue; }
      const [, roof, style, , look] = list[roofId[i]], soffit = look?.[7]?.soffit ?? [0xb9ab92, 0x8b7256, 0xcfc8b8, 0x9a8468][houseId[roofId[i]] * 7 % 4];
      under.set([soffit >> 16, soffit >> 8 & 255, soffit & 255, look && look[3] > 2 ? 255 : 0], i * 4);
      c.setHex(style === 8 ? OLD_TILES : roof).getHSL(hsl, THREE.SRGBColorSpace);
      // Aerial colours are washed out by haze; bring the tiles back.
      c.setHSL(hsl.h, Math.min(1, hsl.s * 1.35), Math.min(0.62, Math.max(0.2, hsl.l * 0.85)), THREE.SRGBColorSpace);
      const hex = c.getHex(THREE.SRGBColorSpace);
      tint.set([hex >> 16, hex >> 8 & 255, hex & 255, style], i * 4);
    }
    const planes = yield* roofPlanes(roofPos, roofId, late);
    yield* late.rest();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(four(roofPos), 4)); g.setAttribute('paint', new THREE.BufferAttribute(tint, 4)); g.setAttribute('under', new THREE.BufferAttribute(under, 4));
    g.setAttribute('tile', new THREE.BufferAttribute(planes.tile, 2)); g.setAttribute('plane', new THREE.BufferAttribute(four(planes.plane), 4, true));
    this.add(tile, g, this.roofs, base);
    const box = this.boxes.get(`${tile.i},${tile.j}`); if (box) box.visible = false;
  }

  detach(tile: Tile) {
    this.churches?.detach(tile);
    for (const mesh of this.meshes.get(tile) ?? []) { this.group.remove(mesh); mesh.geometry.dispose(); }
    this.meshes.delete(tile);
    const box = this.boxes.get(`${tile.i},${tile.j}`); if (box) box.visible = true;
  }

  /** `Bores.lift` for corners measured from the middle of a tile. */
  private lift(at: Int16Array, tile: Tile) {
    const ox = tile.cx * 20, oz = tile.cz * 20; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < at.length; i += 3) { const x = at[i], z = at[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (!this.bored.some(b => (x1 + ox) * 0.05 >= b[0] && (x0 + ox) * 0.05 <= b[2] && (z1 + oz) * 0.05 >= b[1] && (z0 + oz) * 0.05 <= b[3])) return;
    const town = Int32Array.from(at, (v, i) => v + (i % 3 === 0 ? ox : i % 3 === 2 ? oz : 0));
    this.world.bores.lift(town, 0.05, this.world.data.base, (x, z) => this.world.terrain(x, z));
    for (let i = 1; i < at.length; i += 3) at[i] = town[i];
  }

  private add(tile: Tile, g: THREE.BufferGeometry, material: THREE.Material, base: number) {
    const mesh = new THREE.Mesh(g, material), p = g.getAttribute('position').array, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    g.boundingSphere = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)).getBoundingSphere(new THREE.Sphere());
    mesh.scale.setScalar(0.05); mesh.position.set(tile.cx, base, tile.cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = true;
    occlude(mesh);
    this.meshes.get(tile)!.push(mesh); this.group.add(mesh); show(mesh);
  }

  private wallMaterial(): THREE.Material {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, light, textures, { grainMap: { value: grain() } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 face, paint, trim, look; attribute vec2 side; flat varying vec2 vSide; flat varying ivec4 vLook; varying vec4 vFace; varying vec3 vPaint, vTrim; varying float vY; flat varying ivec2 vKind; varying vec3 vW, vEye;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFace = face * .01; vPaint = paint.rgb / 255.; vTrim = trim.rgb / 255.; vKind = ivec2(paint.a + .5, trim.a + .5); vY = position.y * .05; vLook = ivec4(look + .5); vW = (modelMatrix * vec4(position, 1.)).xyz; vEye = position * .05 + (modelMatrix[3].xyz - cameraPosition); vSide = side;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec4 vFace; varying vec3 vPaint, vTrim; varying float vY; flat varying ivec2 vKind; flat varying ivec4 vLook; flat varying vec2 vSide; varying vec3 vW, vEye; ${FACADE} ${BANDS} ${SKY} ${GLASS} ${SURFACE}
          float glass = 0.; vec3 glow = vec3(0.); Pane view; vec2 bend = vec2(0.); vec3 wn; vec2 onW;`)
        .replace('#include <color_fragment>', /* glsl */`
          int style = vKind.x; bool front = (vKind.y & 1) == 1, party = (vKind.y & 2) == 2; float seed = float(vKind.y >> 2);
          float u = vFace.x, w = vFace.y, v = vY - vFace.z, H = vFace.w - vFace.z;
          vec3 paint = pow(vPaint, vec3(2.2)), trim = pow(vTrim, vec3(2.2));
          float aa = max(length(fwidth(vec2(u, v))) * .7, .004), far = smoothstep(.25, 1.1, aa);
          // The winding of the walls is not reliable: the side that faces the camera is the outside.
          // Its direction comes with the corners: found from differences between pixels it would shake, and with it, kilometres from ORIGIN, the
          // place on the wall. Such differences are also taken from vEye, measured from the camera, because world coordinates are too coarse.
          wn = normalize(vec3(vSide.x, 0., vSide.y) + 1e-6); if (dot(wn, vEye) > 0.) wn = -wn;
          onW = onWall(vW, wn); float px = max(length(fwidth(onWall(vEye, wn))), 1e-4);
          if (vLook.x >> 4 == 7 && vLook.w > 0 && abs(wn.x + wn.z) > 1.) paint = unpack(vLook.w); // "single": the sides to the south-east and north-west have the colour of "base"
          vec3 col = plaster(paint, onW, v, H - v, px); bend = (texture2D(grainMap, onW / 1.1).rg - .5) * .3 * (1. - smoothstep(.004, .03, px)) + trowel(onW) * 1.1;
          if (style == 1 || style == 0) col = mix(col, paint * .62, edge(v - .55, aa));
          if (style == 5 || style == 6) {
            vec2 b = vec2(u, v) / vec2(.9, .42); b.x += step(1., mod(b.y, 2.)) * .5;
            vec2 j = abs(fract(b) - .5);
            float blocks = style == 6 ? 1. : edge(v - 1.2, aa);
            col *= mix(1., (.86 + .22 * h1(floor(b))) * (1. - .22 * smoothstep(.44, .49, max(j.x, j.y)) * (1. - far)), blocks);
          }
          float storey = style == 3 ? 3.4 : style == 4 ? 4.2 : style == 5 ? 9. : style == 6 ? 7.5 : 2.85;
          float bay = style == 3 ? 2.6 : style == 4 ? 4. : style == 5 ? 4.2 : style == 6 ? 5. : style == 1 ? 2.35 : 2.9;
          float floors = floor((H - .35) / storey + .25), bays = floor(w / bay + .15), gh = H / max(floors, 1.), sh = gh;
          bool real = vLook.x > 0, wings = style < 2; int ground = 0; float wide = .96; int band = 0; // band: 1-4 storeys as bands, 5 rows of single windows, see "ground" in README.md
          if (real) { // a front described in tools/facades.json
            wings = (vLook.x & 8) != 0; ground = vLook.x >> 4; if (ground > 2) { band = ground - 2; ground = 0; wings = false; }
            wide = float(vLook.y & 255) / 50.; bays = max(1., floor(w / (float(vLook.y >> 8) / 20.) + .5));
            floors = min(float(vLook.x & 7), max(1., floor(H / 2.2)));
            gh = floors < 1.5 ? H : ground > 0 ? min(3.9, H * .4) : (H - .5) / floors;
            sh = floors < 1.5 ? H : (H - .5 - gh) / (floors - 1.);
            if (vLook.w > 0 && band == 0) col = mix(col, unpack(vLook.w) * (.88 + .2 * texture2D(grainMap, onW / 3.1).b), edge(v - gh, aa));
          }
          if (style != 7 && !party && floors >= 1. && bays >= 1. && w > 1.2 && v > 0. && v < H) {
            float row = v < gh ? 0. : 1. + floor((v - gh) / sh);
            if (ground > 0 && row < .5) bays = max(1., floor(w / 3.4 + .5));
            float bw = w / bays, ch = row < .5 ? gh : sh;
            vec2 cell = vec2(floor(u / bw), row);
            vec2 q = vec2(u - (cell.x + .5) * bw, row < .5 ? v - gh * .5 : v - gh - (row - .5) * sh);
            float r = h1(cell + seed * 3.17), ro = h1(vec2(seed, 5.));
            vec2 size = style == 3 ? vec2(bw * .46, .95) : style == 4 ? vec2(bw * .36, .7) : style == 5 ? vec2(.62, sh * .33)
              : style == 6 ? vec2(.28, .75) : style == 2 ? vec2(.72, .72) : vec2(.48, .68);
            if (real) size = vec2(min(wide * .5, bw * .44), min(.74, ch * .29));
            vec2 at = q - vec2(0., style == 4 && !real ? sh * .2 : .12);
            bool shop = cell.y < .5 && (real ? ground == 1 : front && style != 5 && style != 6 && style != 0);
            bool arch = real && ground == 2 && cell.y < .5;
            bool door = !shop && !arch && cell.y < .5 && (real || style < 4) && abs(cell.x - floor(ro * bays)) < .5;
            if (shop) { size = vec2(bw * .44, min(1.2, ch * .4)); at = q + vec2(0., .1); }
            if (door) { size = vec2(.55, 1.08); at = vec2(q.x, v - 1.08); }
            if (arch) { size.x = min(bw * .38, 1.35); size.y = max(.3, (gh - .75 - size.x) * .5); at = vec2(q.x, v - .15 - size.y); }
            bool shown = row < floors - .5;
            if (!shown) size = vec2(-9.);
            float below = 0., rail = 0., shut = 0.; bool passage = false; // of a banded front: metres below the lintel, railing, blinds let down
            if (band > 0) banded(band, u, w, v, H, floors, seed, ro, bw, ch, cell, r, at, size, below, rail, shut, passage, door);
            float hole = rect(at, size, aa);
            float frame = rect(at, size + .1, aa);
            if ((style == 5 || arch) && shown) {
              vec2 t = at - vec2(0., size.y); float round_ = length(t), up = step(0., t.y);
              hole = max(hole, edge(round_ - size.x, aa) * up); frame = max(frame, edge(round_ - size.x - (arch ? .22 : .1), aa) * up);
            }
            float post = real && size.x > .65 ? (abs(fract(at.x / .72) - .5) - .5) * -.72 : abs(at.x);
            float bars = (style == 5 && !real || shop || arch || passage) ? 0. : smoothstep(aa + .035, .035 - aa * .5, post) * (1. - far);
            if (wings && !shop && !arch && shown) {
              float leaf = real ? clamp((bw * .5 - size.x - .1) * .5, .1, .24) : .22;
              float wing = rect(vec2(abs(at.x) - size.x - leaf - .08, at.y), vec2(leaf, size.y), aa) * (door ? 0. : 1.) * (real ? 1. : step(.25, ro));
              float slats = .85 + .15 * step(.5, fract(at.y * 9.)) * (1. - far);
              col = mix(col, trim * slats, wing);
            }
            col = mix(col, real ? unpack(vLook.z) : style == 1 ? vec3(.46, .42, .36) : vec3(.7, .69, .66), passage ? 0. : frame);
            vec3 pane_ = trim * .6; vec3 eye = vEye;
            float body = arch ? size.y + size.x * .5 : size.y, up = arch ? size.x * .5 : 0.; float way = dot(vec2(wn.z, -wn.x), vec2(dFdx(vEye.x), dFdx(vEye.z)) * dFdx(u) + vec2(dFdy(vEye.x), dFdy(vEye.z)) * dFdy(u)) < 0. ? -1. : 1.; vec2 q2 = vec2(at.x * way, at.y - up);
            if (passage) { frame = 0.; pane_ = lined(vec3(dot(eye, vec3(wn.z, 0., -wn.x)), eye.y, -dot(eye, wn)), q2, size, unpack(vLook.w)); }
            else if (!door && shown && hole > 0.) {
              view = pane(vec3(dot(eye, vec3(wn.z, 0., -wn.x)), eye.y, -dot(eye, wn)), q2, vec2(size.x, body), vec4(max(bw, 2. * size.x + .3), max(ch, 2. * body + .3), 3. + 2. * r, shop || arch ? body + .1 : .85 + body), seed * 3.1 + cell.x * 2.7 + cell.y * 7.3, shop || arch ? 1. + step(.75, r) : 0., vW, wn, 11., vW.y - v);
              pane_ = view.veil * view.cover * .8;
              // The upper and one side edge of a recessed pane lie in shade.
              float shadeEdge = 1. - .55 * (1. - smoothstep(0., .16, size.y - at.y + (arch ? 9. : 0.))) - .25 * (1. - smoothstep(0., .1, size.x - at.x)); view.inside *= shadeEdge; pane_ *= shadeEdge;
            }
            hole *= 1. - bars;
            col = mix(col, pane_, hole);
            glass = door || passage ? 0. : hole;
            if (band > 0 && !passage) { // blinds, and the railing of the French windows
              float slat = .84 + .16 * smoothstep(.1, .3, abs(fract(below * 13.) - .5)), drawn = hole * edge(below - shut, aa);
              col = mix(col, trim * mix(slat, .94, smoothstep(.012, .035, aa)), drawn); glass *= 1. - drawn;
              if (rail > 0.) {
                float d = max(abs(at.x) - size.x - .06, abs(below - 1.95) - .52), sticks = mix(1. - smoothstep(.012, .03, abs(fract(at.x / .12) - .5) * .12), .38, smoothstep(.02, .08, aa));
                float bar = edge(d, aa) * max(sticks, edge(.47 - abs(below - 1.95), aa)); col = mix(col, vec3(.2, .21, .225), bar); glass *= 1. - bar;
              }
            }
            if (style == 2 && !real && cell.y > .5 && ro > .45) { // balconies
              float rail = rect(vec2(q.x, q.y + sh * .5 - .5), vec2(bw * .47, .5), aa) * step(.5, fract(cell.x * .5 + .25));
              col = mix(col, vec3(.4, .41, .42), rail * .9); glass *= 1. - rail; glow *= 1. - rail;
            }
          }
          if (style == 6 && w > 3.5) { // the clock of the town tower
            vec2 k = vec2(u - w * .5, v - 25.5); float d = length(k), an = atan(k.x, k.y);
            float dial = edge(d - 1.55, aa), tick = step(1.18, d) * step(d, 1.42) * step(.86, abs(fract(an / 6.28318 * 12. + .5) - .5) * 2.);
            float hands = max(rect(k - vec2(0., .5), vec2(.06, .62), aa), rect(vec2(k.x * .5 - k.y * .866, k.x * .866 + k.y * .5) - vec2(0., .32), vec2(.08, .42), aa));
            vec3 face_ = mix(vec3(.05, .09, .2), vec3(.85, .65, .2), max(max(tick, hands), edge(abs(d - 1.5) - .05, aa)));
            col = mix(col, face_, dial); glass *= 1. - dial; glow = mix(glow, face_ * night * .8, dial);
          }
          col *= mix(.8, 1., smoothstep(-.1, 1.3, v)) * mix(1., .78, smoothstep(H - .7, H, v) * step(v, H + .02));
          bend *= 1. - glass; diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, glass);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(roughen(wn, bend) - wn, 0.)).xyz);')
        .replace('#include <opaque_fragment>', `if (glass > .001) outgoingLight = mix(outgoingLight, (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + view.inside) * (1. - view.fresnel) + view.mirror * view.fresnel, glass);
          #include <opaque_fragment>`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;');
    };
    return m;
  }

  private roofMaterial(): THREE.Material {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, textures);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 paint, under; attribute vec3 plane; attribute vec2 tile; varying vec3 vPaint, vEye; varying vec4 vUnder; varying vec2 vTile; flat varying vec3 vPlane;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = paint.rgb / 255.; vUnder = under / 255.; vEye = position * .05 + (modelMatrix[3].xyz - cameraPosition); vTile = tile; vPlane = plane;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vPaint, vEye; varying vec4 vUnder; varying vec2 vTile; flat varying vec3 vPlane; uniform sampler2D tileMap, asphaltMap; vec3 lean = vec3(0.); float rough = .9; ${FACADE}`)
        .replace('#include <color_fragment>', /* glsl */`
          vec3 n = normalize(vPlane); float steep = length(n.xz);
          vec3 col = pow(vPaint, vec3(2.2));
          if (steep > .12) { // clay tiles, 2.9 m of them in the texture; a second look at it further away hides the repeats
            vec3 k = texture2D(tileMap, vTile / 2.9).rgb; float wide = texture2D(asphaltMap, vTile / 11.).b * texture2D(tileMap, vTile / 17.3).b * 4.;
            col *= mix(1., k.b * 2., .85) * mix(1., clamp(wide, .5, 1.5), .3);
            vec3 T = normalize(vec3(n.z, 0., -n.x)); lean = ((k.r - .5) * T + (k.g - .5) * cross(n, T)) * 1.7; rough = .8;
            snowThin = mix(.05, .5 * (1. - k.b * 1.3) + .1, 1. - smoothstep(.02, .15, fwidth(vTile.y))); // the edges of the tiles show in the snow
          } else col *= mix(1., texture2D(asphaltMap, vTile / 1.6).b * texture2D(asphaltMap, vTile / 9.).b * 4., .5); // gravel
          if (vUnder.a > .5 && steep < .12) { // planted: moss, dry grass and stonecrop in patches
            float a = texture2D(asphaltMap, vTile / 13.).b, b = texture2D(asphaltMap, vTile / 3.1).b;
            col *= mix(vec3(1.25, .98, .72), vec3(.72, .98, .72), smoothstep(.42, .58, a)) * mix(.75, 1.3, smoothstep(.35, .65, b)); rough = 1.;
          }
          // Seen from below: the boarded underside of the eaves with its rafters.
          if (dot(vEye, n) > 0. && n.y > .15) {
            vec2 b = vTile; lean = vec3(0.); rough = .9;
            float seen = 1. - smoothstep(.02, .12, fwidth(b.y)), board = abs(fract(b.y / .19) - .5) * 2., beam = abs(fract(b.x / .8) - .5) * .8;
            col = pow(vUnder.rgb, vec3(2.2)) * (.72 + .14 * h1(vec2(floor(b.y / .19), 3.))) * (1. - .4 * smoothstep(.9, .97, board) * seen);
            col *= 1. - .3 * smoothstep(.09, .05, beam) * (1. - smoothstep(.05, .3, fwidth(b.x)));
          }
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(lean, 0.)).xyz);');
    };
    return m;
  }
}

/**
 * Directions of the roof planes and positions on them in metres: along the eaves and up the slope. Triangles of a building
 * that face almost the same way share one direction, or the rows of tiles would break along every triangle.
 */
function* roofPlanes(pos: ArrayLike<number>, id: ArrayLike<number>, pace: Pace): Generator<void, { tile: Float32Array<ArrayBuffer>; plane: Int16Array<ArrayBuffer> }> {
  const n = id.length, tile = new Float32Array(n * 2), plane = new Int16Array(n * 3);
  let house = -1, ox = 0, oy = 0, oz = 0, first = 0, groups: { x: number; y: number; z: number; list: number[] }[] = [];
  const flush = () => {
    for (const g of groups) {
      const l = Math.hypot(g.x, g.y, g.z) || 1, x = g.x / l, y = g.y / l, z = g.z / l, steep = Math.hypot(x, z);
      for (const t of g.list) for (let i = t; i < t + 3; i++) {
        const px = (pos[i * 3] - ox) * 0.05, py = (pos[i * 3 + 1] - oy) * 0.05, pz = (pos[i * 3 + 2] - oz) * 0.05;
        tile[i * 2] = steep > 0.12 ? (px * z - pz * x) / steep : px; tile[i * 2 + 1] = steep > 0.12 ? py / steep : pz;
        plane[i * 3] = Math.round(x * 32767); plane[i * 3 + 1] = Math.round(y * 32767); plane[i * 3 + 2] = Math.round(z * 32767);
      }
    }
    groups = [];
  };
  for (let i = 0; i < n; i += 3) {
    if (id[i] !== house) { yield* pace.rest(); flush(); house = id[i]; first = i * 3; ox = pos[first]; oy = pos[first + 1]; oz = pos[first + 2]; }
    const d = (a: number, k: number) => pos[(i + a) * 3 + k] - pos[i * 3 + k];
    let x = d(1, 1) * d(2, 2) - d(1, 2) * d(2, 1), y = d(1, 2) * d(2, 0) - d(1, 0) * d(2, 2), z = d(1, 0) * d(2, 1) - d(1, 1) * d(2, 0);
    if (y < 0) { x = -x; y = -y; z = -z; }
    const l = Math.hypot(x, y, z) || 1, g = groups.find(q => (q.x * x + q.y * y + q.z * z) / (Math.hypot(q.x, q.y, q.z) || 1) / l > 0.985);
    if (g) { g.x += x; g.y += y; g.z += z; g.list.push(i); } else groups.push({ x, y, z, list: [i] });
  }
  flush();
  return { tile, plane };
}

const name = ([trade, x, y, z]: Tile['signs'][number]) => `${trade} ${x} ${y} ${z}`;

/** The houses of some tiles as src/facade.ts reads them. */
function merge(tiles: Tile[]): Town {
  const count = (of: (t: Tile) => ArrayLike<number>) => tiles.reduce((n, t) => n + of(t).length, 0), walls = count(t => t.wallId), roofs = count(t => t.roofId);
  const town: Town = { buildings: [], signs: tiles.flatMap(t => t.signs), wallPos: new Int32Array(walls * 3), wallInfo: new Uint16Array(walls * 4), wallId: new Uint16Array(walls), roofPos: new Int32Array(roofs * 3), roofId: new Uint16Array(roofs) };
  let w = 0, r = 0;
  for (const t of tiles) {
    const move = [t.cx * 20, 0, t.cz * 20], { houseId, wallPos, wallId, roofPos, roofId } = t;
    t.buildings.forEach((b, k) => { town.buildings[houseId[k]] = b; });
    for (let i = 0; i < wallPos.length; i++) town.wallPos[w * 3 + i] = wallPos[i] + move[i % 3];
    for (let i = 0; i < roofPos.length; i++) town.roofPos[r * 3 + i] = roofPos[i] + move[i % 3];
    town.wallInfo.set(t.wallInfo, w * 4);
    for (const id of wallId) town.wallId[w++] = houseId[id & 0x7fff] | id & 0x8000;
    for (const id of roofId) town.roofId[r++] = houseId[id];
  }
  return town;
}
