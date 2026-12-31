/**
 * What is seen while the game loads: the map of the town lies on a table that turns slowly, and the town grows out of it in a wave, at every place
 * first the houses, then the trees, then the beams over the hidden firs. A scene of its own, drawn by the renderer of the game and thrown away
 * afterwards.
 *
 * Everything is as cheap as it can be. There are no lights: every corner gets its final colour in the vertex shader, and the shadows are the
 * houses once more, pressed flat onto the paper and painted with a darker map. All colours are those of the screen (sRGB as they are, no tone
 * mapping), so nothing the game sets on the renderer meanwhile, like the exposure of the hour, is seen here.
 *
 * For whoever wants calm, and on the lowest level, everything stands from the beginning, nothing turns, and it is drawn only when something is new.
 */
import * as THREE from 'three';
import { outlines } from './buildings';
import { castleBox } from './castle';
import { device, once, settle } from './device';
import { CLEAR, FADE, FALL, GLIDE, WIDE_AT, glide, into, outOf, pose, raised, type Pose } from './dive';
import { shape } from './far-houses';
import { houses, treesInPieces } from './far-list';
import type { Post } from './post';
import { reached } from './progress';
import { BRIDGES, CHURCHES, HIGH, MAP, WIDE } from './prologue-plan';
import type { Tile } from './tile';
import type { TownFile } from './tile-worker';
import { linked } from './warm';

export { MAP };

/** map.webp as large as this device wants it and its graphics card can hold it, `most` pixels a side; unpacked beside the page. */
export async function picture(url: string, most: number): Promise<ImageBitmap> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const part = Math.min({ full: 1, phone: 1 / 2, safe: 1 / 4 }[device.kind], most / Math.max(WIDE, HIGH)), options: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  // Chrome makes it smaller on the page itself, not beside it: `high` held up an imitated phone for 0.2 s, `medium` a quarter of that, and the points differ by 0.2 of 255 on average.
  if (part < 1) Object.assign(options, { resizeWidth: Math.floor(WIDE * part), resizeHeight: Math.floor(HIGH * part), resizeQuality: 'medium' });
  return createImageBitmap(await r.blob(), options);
}

/** Heights are drawn so many times as high: from up here a real house would look like a tile. */
export const TALL = 3;
/** Degrees a second. */
export const TURN = 2;

/** Metres above the sea: the point that the opening flight of the game circles (src/main.ts), so that both cameras can meet. */
const LEVEL = 398;
/** The colour of the page behind the canvas (src/style.css): the table under the map. */
const PAGE = 0xa9bcc4;
/** Metres from the start: about as far as the picture reaches, and as far as the town does. */
const NEAR = 1700, REACH = 4000;
/** Shares of the wave: when the houses at `NEAR` and at `REACH` begin, how much later the trees and the beams of a place follow, how long one thing grows. LAST + BEAMS + GROW = 1. */
const MOST = 0.7, LAST = 0.76, TREES = 0.07, BEAMS = 0.13, GROW = 0.11;
/** Neighbours do not begin all at once, or the wave is a ring drawn with compasses: they are late by up to this, houses and trees. */
const LATE = 0.025, LATER = 0.035;
/** The wave takes at most this share of itself a second. */
const SPEED = 0.6;
/** Where the camera stands at the beginning, in radians from south towards east; how far it looks down, radians; its opening angle, degrees. */
const FROM = 0.5, DOWN = 0.87, OPEN = 32;
/** Metres of the ground that fit into a square picture. */
const VIEW = 1900;
/**
 * Milliseconds between two pictures while the game is built, on computers and on phones: every second or third picture of the screen. The table turns by a metre or two a picture, a pixel or two, and
 * nobody sees the difference, but the start gets the time back: also a picture of the page in which nothing is drawn costs a slow phone 0.4 ms, a third of a second in all. So nobody asks for more of them (src/opening.ts).
 */
const PAUSE = device.kind === 'full' ? 1000 / 30 : 1000 / 20;
/** While the game's own first picture is prepared (src/warm.ts), which needs the graphics card, it is every third everywhere. */
const THIRD = 1000 / 20, WARM = reached('first picture');
/** From here on something may be drawn into the canvas in every break, and one has to be there for every picture of the page to cover it. */
const DRAWN = reached('shaders');
/** Pictures of the screen are not quite on time. */
const EARLY = 8;
/** But after so many milliseconds there is one in any case. */
const SLOWEST = 500;
/** When the fall begins, whatever is not up yet comes up within so many seconds. */
const HASTE = 0.5;
/** What the fall tells: how thick the cloud is, 0 to 1, and how far one is in it, 1 to 4 (`Cloud.set` of src/cloud.ts). */
type Told = (much: number, near: number) => void;

const COMMON = /* glsl */`
  uniform float front, tall; uniform vec3 sun; varying vec3 tint;
  // From 0 to 1, a little too far on the way.
  float grown(float begin){ float t = clamp((front - begin) / ${GROW}, 0., 1.) - 1.; return 1. + t * t * (2.3 * t + 1.3); }
  // 1 on the table, 0 with true heights.
  float big(){ return (tall - 1.) / ${TALL - 1}.; }
  vec4 seen(vec3 p){ return projectionMatrix * viewMatrix * vec4(p.x, p.y + ${LEVEL}., p.z, 1.); }
  const vec4 GONE = vec4(2., 2., 2., 1.);
  // The sunlit side is brighter than its colour, the other one duller and a little redder.
  vec3 lit(vec3 c, vec3 n){ return c * mix(vec3(.76, .70, .70), vec3(1.16, 1.10, 1.), clamp(dot(n, sun) * 1.2 + .08, 0., 1.)); }
`;
/** Shadows lie on the paper, a metre above it so that they win. */
const CAST = /* glsl */`varying vec2 ground; vec4 laid(vec3 p){ p.xz -= sun.xz / sun.y * p.y; ground = p.xz; return seen(vec3(p.x, 1., p.z)); }`;
const PAPER = /* glsl */`uniform sampler2D map; varying vec2 ground; const vec2 corner = vec2(${MAP.x}., ${MAP.z}.), side = vec2(${WIDE * MAP.step}., ${HIGH * MAP.step}.);`;

const HOUSE = /* glsl */`
  // corner: see shape(). place: middle, begin, turn; size: half length, half width, eaves, rise; wall.a: whether the roof is a hip.
  attribute vec4 corner, place, size, wall, roof;
  vec3 body(float g){
    float top = step(1.5, corner.z), c = cos(place.w), s = sin(place.w); vec2 at = vec2(corner.x * (size.x - top * wall.a * size.y), corner.y * size.y);
    return vec3(place.x + c * at.x + s * at.y, (min(corner.z, 1.) * size.z + top * size.w) * tall * g, place.y - s * at.x + c * at.y);
  }`;

/** A beam of the height 1 and a golden fir that is stored 100 m too low, which tells them apart. The fir comes last and so covers the beam. */
function beacon(): THREE.BufferGeometry {
  const parts = [new THREE.CylinderGeometry(5, 8, 1, 8, 1, true).translate(0, 0.5, 0), ...[[18, 24, 14], [14, 22, 30], [9, 22, 46]].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 8, 1, true).translate(0, y - 100, 0))];
  const g = new THREE.BufferGeometry(), index: number[] = []; let n = 0; for (const p of parts) { index.push(...Array.from(p.index!.array, i => i + n)); n += p.getAttribute('position').count; }
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => [...p.getAttribute(name).array]), 3));
  g.setIndex(index); return g;
}

type Uniforms = Record<string, THREE.IUniform>;
type Name = 'house' | 'shade' | 'tree' | 'mark' | 'markShade' | 'beam';

/**
 * Out of the cloud. The table is gone by now, and the loop of the game draws; only the layer of the page and the zoom of the camera of the game change here,
 * which is never touched by the game itself. It ends at exactly 1. The first picture of the game may take long: the cloud waits for it.
 * What comes back ends all of it at once.
 */
function clear(to: THREE.PerspectiveCamera, cloud: Told, calm: boolean): () => void {
  let last = 0, wait = 2, time = 0, thick = true, over = false;
  const zoom = (z: number) => { to.zoom = z; to.updateProjectionMatrix(); };
  const step = (now: number) => {
    if (over) return; if (wait) wait--; else time += Math.min(0.1, Math.max(0, now - last) / 1000); last = now;
    // The cloud comes last: if it throws, the camera still gets to its end.
    if (!calm) zoom(glide(time / GLIDE));
    const [much, near] = calm ? [Math.max(0, 1 - time / FADE), 1] : outOf(time / CLEAR), was = thick; thick = much > 0;
    if (thick || !calm && time < GLIDE) requestAnimationFrame(step);
    if (was) cloud(much, near);
  };
  requestAnimationFrame(step);
  return () => { if (over) return; over = true; if (!calm) zoom(1); if (thick) cloud(0, 1); };
}

export class Table {
  readonly camera = new THREE.PerspectiveCamera(OPEN, 1, 100, 20000);
  /** Real progress, 0 to 1. The wave runs after it, never ahead. */
  progress = 0;
  /** Whether there has been a picture with the map in it. */
  drawn = false;
  /** Something is new since the last picture, or the canvas is empty: the next one does not wait. For `calm` there is none without that, unless somebody else has drawn. */
  private stale = true;
  /** Materials whose shaders have been found to work. */
  private sound = new Set<THREE.Material>();

  private scene = new THREE.Scene();
  /** Seconds since the first picture with the map in it, and the time of the picture before. */
  private clock = 0; private last = Infinity;
  /** `post.times` after the last picture of the table, and what tells when the graphics card is done with it. */
  private mine = 0; private drawing: WebGLSync | null = null;
  private size = new THREE.Vector2(); private over = false;
  private uniforms = { tall: { value: TALL }, sun: { value: new THREE.Vector3() }, map: { value: null as THREE.Texture | null }, fresh: { value: 0 }, page: { value: new THREE.Vector3() } } satisfies Uniforms;
  /** The wave over houses and trees, and the one over what comes with the tiles: each begins when its things are there and then catches up. */
  private town_ = { value: 0 }; private marks_ = { value: 0 };
  private meshes: Record<Name, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>;
  private paper: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The camera on the table, at the end of the fall, and now. */
  private from = {} as Pose; private goal = {} as Pose; private now = {} as Pose; private ahead = new THREE.Vector3();
  /** The fall while it lasts: its share that is over, and how fast the waves run meanwhile. */
  private fall: { to: THREE.PerspectiveCamera; cloud: Told; change: () => void; calm: boolean; share: number; speed: number } | null = null; private dived = false;
  /** Ends what goes on by itself after the change. */
  private rest: (() => void) | null = null;

  constructor(private renderer: THREE.WebGLRenderer, private post: Post, private at: { x: number; z: number }, private calm: boolean) {
    const { uniforms, scene } = this, page = new THREE.Color(PAGE), rgb = { r: 0, g: 0, b: 0 }; scene.background = page;
    page.getRGB(rgb, THREE.SRGBColorSpace); uniforms.page.value.set(rgb.r, rgb.g, rgb.b);
    const add = (front: { value: number }, vertexShader: string, fragmentShader = 'varying vec3 tint; void main(){ gl_FragColor = vec4(tint, 1.); }', more: THREE.ShaderMaterialParameters = {}) => {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: { ...uniforms, front }, vertexShader: COMMON + vertexShader, fragmentShader, toneMapped: false, ...more }));
      mesh.visible = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; scene.add(mesh); return mesh;
    };
    const dark = PAPER + 'void main(){ gl_FragColor = vec4(texture2D(map, (ground - corner) / side).rgb * vec3(.68, .67, .74), 1.); }';
    this.paper = add(this.town_, /* glsl */`varying vec2 ground; void main(){ ground = position.xz; gl_Position = seen(position); }`, PAPER + /* glsl */`
      uniform vec3 page, sun; uniform float fresh; varying vec3 tint;
      void main(){
        // Metres beyond the edge of the map; it ends clean, with a narrow white border, and throws a soft shadow on the table.
        vec2 far = abs(ground - corner - side * .5) - side * .5, under = abs(ground + sun.xz * 90. - corner - side * .5) - side * .5;
        float out_ = max(far.x, far.y), e = fwidth(out_); vec3 c = texture2D(map, (ground - corner) / side).rgb * vec3(1.05, 1.04, 1.02);
        c = mix(c, vec3(.97, .96, .92), clamp(.5 + (out_ + 50.) / e, 0., 1.));
        c = mix(c, page * (1. - .32 * (1. - smoothstep(-40., 130., max(under.x, under.y)))), clamp(.5 + out_ / e, 0., 1.));
        gl_FragColor = vec4(mix(page, c, fresh), 1.);
      }`);
    this.paper.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-4e4, 0, -4e4, -4e4, 0, 4e4, 4e4, 0, 4e4, 4e4, 0, -4e4], 3)); this.paper.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.meshes = {
      house: add(this.town_, HOUSE + /* glsl */`
        void main(){
          float g = grown(place.z), part = corner.w, c = cos(place.w), s = sin(place.w); if (g <= 0.) { gl_Position = GONE; return; }
          vec3 n = part < .5 ? vec3(corner.x, 0., 0.) : part < 1.5 ? vec3(0., 0., corner.y) : part < 2.5 ? vec3(0., size.y, corner.y * size.w) : vec3(corner.x * max(size.w, .01), wall.a * size.y, 0.);
          n = normalize(n); n.xz = vec2(c * n.x + s * n.z, c * n.z - s * n.x);
          // The foot of the walls is a little darker, where the house comes out of the paper.
          tint = lit(part < 1.5 || part > 2.5 && wall.a < .5 ? wall.rgb * (corner.z < .5 ? .8 : 1.) : roof.rgb, n);
          gl_Position = seen(body(g));
        }`, undefined, { side: THREE.DoubleSide }),
      shade: add(this.town_, HOUSE + CAST + 'void main(){ float g = grown(place.z); gl_Position = g <= 0. ? GONE : laid(body(g)); }', dark, { side: THREE.DoubleSide }),
      tree: add(this.town_, /* glsl */`
        attribute vec4 place; // middle, height, begin
        void main(){
          float g = grown(place.w), some = fract(place.x * .377 + place.y * .713); if (g <= 0.) { gl_Position = GONE; return; }
          vec3 n = normalize(vec3(position.x, .7, position.z)); float wide = 4.5 + place.z * .3;
          tint = lit(mix(vec3(.50, .64, .38), vec3(.66, .76, .48), some) * (.74 + .3 * position.y), n);
          gl_Position = seen(vec3(place.x, 0., place.y) + position * vec3(wide, place.z * tall * .75, wide) * g);
        }`),
      mark: add(this.marks_, /* glsl */`
        attribute vec4 paint; attribute float begin; // paint.a: 0 at the foot
        void main(){ float g = grown(begin); if (g <= 0.) { gl_Position = GONE; return; } vec3 n = dot(normal, cameraPosition - position) < 0. ? -normal : normal; tint = lit(paint.rgb * (.8 + .2 * paint.a), n); gl_Position = seen(position * vec3(1., tall * g, 1.)); }`, undefined, { side: THREE.DoubleSide }),
      markShade: add(this.marks_, CAST + 'attribute float begin; void main(){ float g = grown(begin); gl_Position = g <= 0. ? GONE : laid(position * vec3(1., tall * g, 1.)); }', dark, { side: THREE.DoubleSide }),
      beam: add(this.marks_, /* glsl */`
        attribute vec4 place; varying float up; // middle, begin, metres above the paper; position: the beam, 1 high, and below it, in metres, the fir
        void main(){
          float g = grown(place.z); if (g <= 0.) { gl_Position = GONE; return; }
          bool fir = position.y < 0.; up = fir ? 0. : position.y; tint = fir ? lit(vec3(1., .74, .16), normal) : vec3(1., .76, .18);
          // In the game a beam is 40 m high and a metre wide, and a fir about as high as a person.
          float b = big(), size = fir ? mix(.05, 1., b) * min(g, 1.) : mix(.12, 1., b);
          gl_Position = seen(vec3(place.x, 0., place.y) + vec3(position.x * size, (fir ? (position.y + 100.) * mix(.05, 1., b) : position.y * mix(40., 380., b)) * g + place.w * tall, position.z * size));
        }`,
      'varying vec3 tint; varying float up; void main(){ gl_FragColor = vec4(tint, .92 * (1. - up)); }', { transparent: true, depthWrite: false }),
    };
    this.meshes.beam.renderOrder = 1;
    // All shaders are made beside the page, and nothing is drawn before its own are there: the first use of one waits for every other that was asked for, 0.2 s where they are new, and the page
    // stands still. So those of the map come first, and the others once it has been seen. three.js makes other ones for shapes without
    // corners or normals, so the empty shapes get those that the real ones will have.
    const none = new THREE.BufferAttribute(new Float32Array(0), 3);
    for (const [name, m] of Object.entries(this.meshes)) { m.geometry.setAttribute('position', none); if (/mark|beam/.test(name)) m.geometry.setAttribute('normal', none); }
    this.place(); this.first = Promise.all([this.make(this.paper), post.compile(true)]).then(() => { this.able = 'map'; this.paper.visible = !this.over && !!uniforms.map.value; });
  }

  /** Which shaders can be used: none yet, those of the map, all. */
  private able: '' | 'map' | 'all' = ''; private made = new Set<THREE.Mesh>();
  private make(...meshes: THREE.Mesh[]) {
    const { renderer, post, camera, scene } = this, before = renderer.getRenderTarget(); renderer.setRenderTarget(post.target);
    try { return Promise.all(meshes.map(m => linked(renderer, renderer.compileAsync(m, camera, scene)))); } finally { renderer.setRenderTarget(before); }
  }
  /** `first`: the map can be drawn. `whole`, from the first picture on: so can everything else. */
  private others() { this.whole = this.make(...Object.values(this.meshes)).then(() => { this.able = 'all'; if (!this.over) for (const m of this.made) m.visible = this.stale = true; }); }
  readonly first: Promise<void>; whole: Promise<void> | null = null;

  /** The picture of the town, north up, in any size. It is closed as soon as it is on the graphics card. */
  map(picture: ImageBitmap) {
    if (this.over) { picture.close(); return; } // came too late
    const t = once(new THREE.Texture(picture)); t.flipY = false; t.generateMipmaps = true; t.anisotropy = device.direct ? 4 : 8; t.needsUpdate = true;
    this.uniforms.map.value = t; this.paper.visible = !!this.able; this.stale = true; if (this.calm) this.uniforms.fresh.value = 1;
  }

  /** When something at a place begins to grow, as a share of the wave. */
  private begin(x: number, z: number) { const far = Math.hypot(x - this.at.x, z - this.at.z); return far < NEAR ? far / NEAR * MOST : MOST + Math.min(1, (far - NEAR) / (REACH - NEAR)) * (LAST - MOST); }

  private show(name: Name, g: THREE.BufferGeometry) { settle(g); const m = this.meshes[name]; if (m.geometry !== g) m.geometry.dispose(); m.geometry = g; this.made.add(m); m.visible = this.able === 'all'; this.stale = true; }

  /** Houses and trees of far.bin. Only those of the communes grow; the neighbours are not on the map either. */
  *town(file: TownFile): Generator<void> {
    if (this.over) return; // came too late
    const list = houses(file), some: number[] = []; for (let k = 0; k < list.n; k++) if (!list.beyond[k] || castleBox(list.x[k], list.z[k])) some.push(k);
    yield; if (this.over) return;
    const n = some.length, place = new Float32Array(n * 4), size = new Float32Array(n * 4), wall = new Uint8Array(n * 4), roof = new Uint8Array(n * 4);
    // The roofs of the aerial picture are grey from haze. On paper they get back the red of their tiles, each as much as chance will have it.
    const paint = (to: Uint8Array, o: number, v: number, red: number, bright = 1) => {
      const r = (v >> 11) * 255 / 31 * bright, g = (v >> 5 & 63) * 255 / 63 * bright, b = (v & 31) * 255 / 31 * bright, l = r * 0.3 + g * 0.6 + b * 0.1;
      to[o] = Math.min(255, r + (l * 1.75 - r) * red); to[o + 1] = Math.min(255, g + (l * 1.12 - g) * red); to[o + 2] = Math.min(255, b + (l * 0.86 - b) * red);
    };
    for (let i = 0; i < n; i++) {
      const k = some[i], o = i * 4, x = list.x[k], z = list.z[k];
      place.set([x, z, this.begin(x, z) + i * 0.618 % 1 * LATE, list.turn[k]], o); size.set([list.long[k], list.wide[k], list.eaves[k], list.rise[k]], o);
      paint(wall, o, list.wall[k], 0); if (list.kind[k]) paint(roof, o, list.roof[k], 0.45 + k * 0.618 % 1 * 0.5); else paint(roof, o, list.roof[k], 0.12, 1.4); wall[o + 3] = list.kind[k] === 2 ? 255 : 0;
      if (i % 2048 === 2047) { yield; if (this.over) return; }
    }
    const base = shape(), g = new THREE.InstancedBufferGeometry(); g.setIndex(base.index); g.setAttribute('position', base.getAttribute('position')); g.setAttribute('corner', base.getAttribute('corner')); g.instanceCount = n;
    g.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4)); g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4));
    g.setAttribute('wall', new THREE.InstancedBufferAttribute(wall, 4, true)); g.setAttribute('roof', new THREE.InstancedBufferAttribute(roof, 4, true));
    this.show('house', g); this.show('shade', g);
    yield; if (this.over) return;
    if (device.kind === 'safe') return; // no trees
    // Phones: half of the trees, with fewer sides.
    const half = device.kind !== 'full', work = treesInPieces(file, 4); let part = work.next(); while (!part.done) { yield; if (this.over) return; part = work.next(); }
    const trees = part.value, step = half ? 2 : 1, m = Math.floor(trees.x.length / step), rows = new Float32Array(m * 4);
    yield; if (this.over) return;
    for (let i = 0; i < m; i++) { const k = i * step, x = trees.x[k], z = trees.z[k]; rows.set([x, z, trees.high[k], this.begin(x, z) + TREES + i * 0.618 % 1 * LATER], i * 4); if (i % 8192 === 8191) { yield; if (this.over) return; } }
    const cone = new THREE.InstancedBufferGeometry(), sides = half ? 5 : 8, ring = Array.from({ length: sides }, (_, i) => [Math.sin(i / sides * 2 * Math.PI), 0, Math.cos(i / sides * 2 * Math.PI)]);
    cone.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, ...ring.flat()], 3)); cone.setIndex(ring.flatMap((_, i) => [0, i + 1, (i + 1) % sides + 1])); cone.instanceCount = m;
    cone.setAttribute('place', new THREE.InstancedBufferAttribute(rows, 4)); this.show('tree', cone);
  }

  /** What far.bin leaves out: town hall, churches, hospital, station and others with a name, as the surveyor measured them, and the bridges. And a beam over every place in `firs`. */
  *marks(tiles: Iterable<Tile>, firs: [x: number, z: number][]): Generator<void> {
    // Phones take the walls out of the tiles soon: hold on to them now.
    const some = [...tiles].filter(t => t.buildings.some(b => b[5])).map(({ buildings, wallPos, wallId, roofPos, roofId, cx, cz, x0, z0, height }) => ({ buildings, wallPos, wallId, roofPos, roofId, cx, cz, x0, z0, height }));
    const at: number[] = [], paint: number[] = [], begin: number[] = [], normal: number[] = [];
    /** Every triangle from corner `from` on is flat. Building by building, for all at once would hold up a picture. */
    const flat = (from: number) => { for (let i = from * 3; i < at.length; i += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = at.slice(i, i + 9), ux = cx - bx, uy = cy - by, uz = cz - bz, vx = ax - bx, vy = ay - by, vz = az - bz;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; for (let k = 0; k < 3; k++) normal.push(x / l, y / l, z / l);
    } };
    yield; if (this.over) return;
    for (const t of some) for (const name of new Set(t.buildings.flatMap(b => b[5] ?? []))) {
      const { position: p, color } = outlines(t, n => n === name), from = begin.length; if (!p.length) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
      // Heights of the tile: every 2 m, centimetres, with a rim of one; the walls go down to the cellar.
      const x = t.cx + (x0 + x1) / 40, z = t.cz + (z0 + z1) / 40, ground = t.height[(Math.round((z - t.z0) / 2) + 1) * 131 + Math.round((x - t.x0) / 2) + 1] / 100, b = this.begin(x, z);
      for (let i = 0; i < p.length; i += 3) {
        const h = Math.max(0, p[i + 1] / 20 - ground); at.push(t.cx + p[i] / 20, h, t.cz + p[i + 2] / 20); begin.push(b);
        for (let k = 0; k < 3; k++) paint.push(Math.min(1, color[i + k] ** (1 / 2.2)) * 255); paint.push(h > 0 ? 255 : 0);
      }
      flat(from); yield; if (this.over) return;
    }
    const blocks = begin.length, box = shape(), index = box.index!, corner = box.getAttribute('corner'), known = new Set(some.flatMap(t => t.buildings.map(b => b[5])));
    for (const [x, z, long, wide, turn, foot, eaves, rise, wall, roof] of [...BRIDGES, ...Object.keys(CHURCHES).flatMap(name => known.has(name) ? [] : CHURCHES[name])]) {
      const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), b = this.begin(x, z);
      for (let i = 0; i < index.count; i++) {
        const k = index.getX(i), u = corner.getX(k) * long, v = corner.getY(k) * wide, level = corner.getZ(k), color = corner.getW(k) === 2 ? roof : wall;
        at.push(x + c * u + s * v, [foot, eaves, eaves + rise][level], z - s * u + c * v); paint.push(color >> 16, color >> 8 & 255, color & 255, level ? 255 : 0); begin.push(b);
      }
    }
    flat(blocks); yield; if (this.over) return;
    if (at.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); yield; if (this.over) return; g.setAttribute('paint', new THREE.Uint8BufferAttribute(paint, 4, true)); g.setAttribute('begin', new THREE.Float32BufferAttribute(begin, 1));
      yield; if (this.over) return; g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); this.show('mark', g); this.show('markShade', g);
    }
    if (firs.length) {
      /** A fir on a bridge stands on top of it. */
      const deck = (x: number, z: number) => Math.max(0, ...BRIDGES.map(([bx, bz, long, wide, turn, , eaves, rise]) => { const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), dx = x - bx, dz = z - bz; return Math.abs(c * dx - s * dz) < long && Math.abs(s * dx + c * dz) < wide ? eaves + rise : 0; }));
      const g = new THREE.InstancedBufferGeometry(), shaft = beacon();
      g.setIndex(shaft.index); g.setAttribute('position', shaft.getAttribute('position')); g.setAttribute('normal', shaft.getAttribute('normal')); g.setAttribute('place', new THREE.InstancedBufferAttribute(Float32Array.from(firs.flatMap(([x, z]) => [x, z, this.begin(x, z) + BEAMS, deck(x, z)])), 4)); g.instanceCount = firs.length;
      this.show('beam', g);
    }
  }

  /** The camera after `clock` seconds on the table: around the start, which stays at the same spot of the picture beside the title. */
  private place() {
    // On the way down the picture has the sides of the one that comes: the canvas has whole pixels only, and both have to agree to the last of them.
    const { clock, size, renderer, at, from } = this, s = renderer.getDrawingBufferSize(size), aspect = this.fall?.to.aspect ?? s.x / Math.max(1, s.y), wide = aspect > 1;
    // Where the start is seen, from the middle, in halves of the picture; and what lies there under the ray, before anything is turned.
    const t = Math.tan(OPEN * Math.PI / 360), u = wide ? 0.2 : 0, v = wide ? 0.08 : 0.2, sin = Math.sin(DOWN), cos = Math.cos(DOWN);
    const far = VIEW / Math.sqrt(aspect) / 2 / t, ray = far * sin / (sin - v * t * cos), right = ray * u * t * aspect, back = far * cos - ray * (v * t * sin + cos);
    const a = FROM + (this.calm ? 0 : clock * TURN * Math.PI / 180), sa = Math.sin(a), ca = Math.cos(a);
    from.x = at.x - right * ca - back * sa; from.y = LEVEL; from.z = at.z + right * sa - back * ca; from.far = far; from.down = DOWN; from.turn = a; from.half = t;
    // The lamp stands still beside the table, to the left of whoever looks. Whoever falls leaves the table, and then it stands still over the town.
    if (!this.fall) { this.uniforms.sun.value.set(-0.62 * ca + 0.2 * sa, 0.72, 0.62 * sa + 0.2 * ca).normalize(); this.look(from, aspect); }
    return aspect;
  }

  private look(p: Pose, aspect: number) {
    const { camera } = this, level = p.far * Math.cos(p.down), high = p.y - LEVEL + p.far * Math.sin(p.down);
    camera.position.set(p.x + Math.sin(p.turn) * level, LEVEL + high, p.z + Math.cos(p.turn) * level); camera.lookAt(p.x, p.y, p.z); camera.updateMatrixWorld();
    // As far off as the houses allow: the shadows a metre above the paper need every bit of the depth.
    const near = Math.min(100, Math.max(10, high / 8)), fov = Math.atan(p.half) * 360 / Math.PI;
    if (camera.aspect !== aspect || camera.near !== near || Math.abs(camera.fov - fov) > 1e-9) { camera.aspect = aspect; camera.near = near; camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  /**
   * Falls to the place and view of `to`, the camera of the game; `cloud` hears how thick the cloud is, 0 to 1, and how far one is in it; `change` is called
   * once, at 1, after a picture that was all white. From then on the game draws. `tick` has to go on until then; how the cloud opens again needs neither
   * it nor the table. For who wants calm, and without a map, there is no fall, only the cloud. The table may be disposed of at any moment: in `change`, as
   * it is meant, or before; then the cloud is gone at once and `change` is not called any more. What comes back ends the rest, cloud and glide, for whoever
   * cannot wait for them; before the change it does nothing. Null: this table does not fall, or does so already, and `change` will never be called for this call.
   */
  dive(to: THREE.PerspectiveCamera, cloud: Told, change: () => void): (() => void) | null {
    if (this.over || this.dived) return null;
    this.dived = true; this.progress = 1;
    this.fall = { to, cloud, change, calm: this.calm || !this.paper.visible, share: 0, speed: Math.max(SPEED, (1 - Math.min(this.town_.value, this.marks_.value)) / HASTE) };
    return () => this.rest?.();
  }

  /** One picture of the fall. False: that was all, the game is there. */
  private sink(dt: number): boolean {
    const fall = this.fall!, { to, calm, cloud } = fall;
    if (fall.share >= 1) {
      this.fall = null; this.paper.visible = false;
      if (!calm) { to.zoom = WIDE_AT; to.updateProjectionMatrix(); }
      this.rest = clear(to, cloud, calm); fall.change(); return false;
    }
    const s = fall.share = Math.min(1, fall.share + dt / (calm ? FADE : FALL)), aspect = this.place(), { goal, ahead } = this;
    if (calm) { cloud(s, 1); if (s < 1) { this.look(this.from, aspect); return true; } } else cloud(...into(s));
    // What the camera of the game looks at: the ground, or a point as far off if it hardly looks down.
    to.updateMatrixWorld(); to.getWorldDirection(ahead); const { x, y, z } = to.position;
    goal.far = ahead.y < -0.1 && y > LEVEL + 20 ? (LEVEL - y) / ahead.y : 450;
    goal.x = x + ahead.x * goal.far; goal.y = y + ahead.y * goal.far; goal.z = z + ahead.z * goal.far; goal.down = -Math.asin(ahead.y); goal.turn = Math.atan2(-ahead.x, -ahead.z); goal.half = Math.tan(to.fov * Math.PI / 360) / (calm ? 1 : WIDE_AT);
    this.uniforms.tall.value = 1 + (TALL - 1) * (calm ? 0 : raised(s)); this.look(pose(this.from, goal, s, this.now), aspect);
    return true;
  }

  /** Something has happened to the canvas: the next picture is drawn in any case. */
  refresh() { this.stale = true; }

  /** Throws if a shader of what has just been drawn does not work: three.js only says so and leaves the thing out. */
  private check() {
    const { properties } = this.renderer as unknown as { properties: { get(m: THREE.Material): { currentProgram?: { diagnostics?: { runnable: boolean } } } } };
    for (const { visible, material } of [this.paper, ...Object.values(this.meshes)]) if (visible && !this.sound.has(material)) { if (properties.get(material).currentProgram?.diagnostics?.runnable === false) throw new Error('a shader of the table does not work'); this.sound.add(material); }
  }

  /** In how many milliseconds `tick` wants to be called again; 0: with every picture of the page. */
  get pause() { return this.fall || this.progress >= DRAWN ? 0 : PAUSE; }

  /** Draws one picture; `now` in milliseconds, as the loop of the renderer hands it over. Nothing is drawn before the map is there. */
  tick = (now: number) => {
    const { uniforms, town_, marks_, meshes, calm, paper, post } = this; if (!paper.visible && !this.fall) return;
    // The last picture stays on the page, unless something else was drawn over it. A slow graphics card gets no second one before it is done with the first: a queue of them would hold up everything else.
    if (this.drawn && !this.stale && !this.fall && this.progress < 1 && post.times === this.mine && (now - this.last < (this.progress < WARM ? PAUSE : THIRD) - EARLY || now - this.last < SLOWEST && !this.finished())) return;
    // After a pause, like that of a hidden page, everything goes on where it was.
    const dt = Math.min(0.1, Math.max(0, now - this.last) / 1000); this.last = now; this.clock += dt;
    if (this.fall) { if (!this.sink(dt)) return; } else this.place();
    if (!paper.visible) return;
    uniforms.fresh.value = Math.min(1, uniforms.fresh.value + dt / 0.5);
    if (meshes.house.visible) this.follow(town_, dt, calm);
    if (meshes.mark.visible || meshes.beam.visible) this.follow(marks_, dt, calm);
    if (calm && !this.stale && post.times === this.mine) return;
    post.render(this.scene, this.camera, 1); this.mine = post.times; this.stale = false; this.check(); this.finished(true); if (!this.drawn) { this.drawn = true; this.others(); }
  };

  /** Whether the graphics card is done with the last picture. `anew`: a new one has just been drawn. */
  private finished(anew = false): boolean {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, { drawing } = this, done = !drawing || gl.isContextLost() || gl.getSyncParameter(drawing, gl.SYNC_STATUS) === gl.SIGNALED;
    if (drawing && (done || anew)) { gl.deleteSync(drawing); this.drawing = null; } if (anew && this.progress < 1) this.drawing = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    return done;
  }

  private follow(front: { value: number }, dt: number, calm: boolean) {
    const left = Math.min(1, this.progress) - front.value; if (calm) front.value = 1; else if (left > 0) front.value += Math.min((this.fall?.speed ?? SPEED) * dt, left);
  }

  /** Whatever is still being built stops at its next step. The graphics card keeps what it has until `dispose`. */
  stop() { this.over = true; }

  /** Gives everything back to the graphics card. After it `tick` draws nothing, and files that still come are ignored. */
  dispose() {
    const fall = this.fall; this.fall = null;
    for (const m of [this.paper, ...Object.values(this.meshes)]) { m.geometry.dispose(); m.material.dispose(); }
    // A picture that never got to the graphics card is still open (see `once`).
    if (this.drawing) (this.renderer.getContext() as WebGL2RenderingContext).deleteSync(this.drawing); this.drawing = null;
    const map = this.uniforms.map.value; if (map?.onUpdate) (map.image as ImageBitmap).close(); map?.dispose(); this.scene.clear(); this.over = true; this.paper.visible = false;
    fall?.cloud(0, 1);
  }
}
