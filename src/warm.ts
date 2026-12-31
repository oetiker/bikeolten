/**
 * What the first picture would otherwise do in one go, 0.5 s on a quick computer and 6 s where the shaders are new to the graphics card: here it comes in pieces, with breaks for `inSlices`.
 * Another picture may be drawn with the same renderer in every break. So nothing of the renderer is different there from what it was before the piece.
 */
import * as THREE from 'three';
import { fault } from './device';
import { REST, breath, inSlices, type Break } from './slices';

type Drawn = THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;
type Program = { isReady(): boolean; getUniforms(): { map: Record<string, unknown> } };
const drawn = (o: THREE.Object3D): o is Drawn => { const { isMesh, isPoints, isLine, isSprite } = o as THREE.Mesh & THREE.Points & THREE.Line & THREE.Sprite; return !!(isMesh || isPoints || isLine || isSprite); };
/** Everything about an object, apart from the lights, that leads to a program of its own for the material `m`, or to another way to read its corners. */
const kind = (o: Drawn, m: THREE.Material | THREE.Material[] = o.material) => {
  const { attributes, morphAttributes } = o.geometry, { isInstancedMesh, instanceColor, isSkinnedMesh } = o as THREE.InstancedMesh & THREE.SkinnedMesh;
  return [o.type, [m].flat().map(a => a.uuid), !!isInstancedMesh, !!instanceColor, !!isSkinnedMesh, Object.entries(attributes).map(([name, a]) => name + a.itemSize), Object.entries(morphAttributes).map(([name, list]) => name + list.length)].join();
};

/** An object seen with another material: three.js asks it for everything else as always, and nothing is copied. */
const dressed = (o: Drawn, material: THREE.Material): Drawn => Object.create(o, { material: { value: material } }) as Drawn;
/** Which side counts for a shadow, as three.js has it (WebGLShadowMap.js). */
const BEHIND = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
/**
 * Dresses `dark` for the shadow of something made of `m`, as three.js does it before every drawing. With a material of the game's own (`customDepthMaterial`) it writes the same into that one, so it has to be there
 * before the shader is asked for, or another one is made. For everything else it has a material that it shows to nobody, but equal materials share their program.
 */
function shade(m: THREE.Material, dark: THREE.Material = new THREE.MeshDepthMaterial()): THREE.MeshDepthMaterial {
  const { map, alphaMap, alphaTest, alphaToCoverage, displacementMap, wireframe } = m as THREE.MeshStandardMaterial;
  return Object.assign(dark as THREE.MeshDepthMaterial, { side: m.shadowSide ?? BEHIND[m.side], map: map ?? null, alphaMap: alphaMap ?? null, alphaTest: alphaToCoverage ? 0.5 : alphaTest, displacementMap: displacementMap ?? null, wireframe: wireframe ?? false });
}

/** Some objects as if they were a part of the scene without lights: `compile` counts those of the part and of the scene, and with a lamp counted twice there would be other shaders. */
class Few extends THREE.Object3D {
  constructor(private few: Drawn[]) { super(); }
  override traverse(f: (o: THREE.Object3D) => void) { this.few.forEach(f); }
  override traverseVisible() { /* no lights here */ }
}

/** Seconds without a word about any shader after which nobody waits any more. Some drivers never say that one is ready, and the game would never come; asked for a picture they draw it all the same, only the page stands still meanwhile. */
const PATIENCE = 20;
/** So it is with this driver. */
let silent = false;
/** What lets go of everybody who waits. */
const waiting = new Set<() => void>();
const reported = new WeakSet<Program>(); let watched = false;
/**
 * Looks after the shaders for as long as anybody waits. Only silence counts: a slow graphics card may take minutes, as long as one shader after the other is ready. Nor does the time count in which nobody
 * sees the page, when the browser may put the work off, or in which the page itself stood still.
 */
function watch(renderer: THREE.WebGLRenderer) {
  if (watched) return; watched = true; let quiet = 0, last = performance.now();
  const look = () => {
    if (!waiting.size) { watched = false; return; }
    const now = performance.now(); let news = document.hidden; for (const p of programs(renderer)) if (!reported.has(p) && p.isReady()) { reported.add(p); news = true; }
    quiet = news ? 0 : quiet + Math.min(now - last, 1000); last = now; if (quiet < PATIENCE * 1000) { setTimeout(look, 250); return; }
    silent = true; watched = false; fault(`shaders: no answer in ${PATIENCE} s`); for (const go of [...waiting]) go(); waiting.clear();
  };
  look();
}
/** Waits for `compileAsync` of three.js, which has no limit of its own. */
export const linked = (renderer: THREE.WebGLRenderer, work: Promise<unknown>): Promise<void> => new Promise((done, fail) => {
  if (silent) { done(); return; } waiting.add(done); watch(renderer);
  work.then(() => { waiting.delete(done); done(); }, (e: unknown) => { waiting.delete(done); fail(e as Error); });
});

/** Some objects whose shaders are begun in one go: as they stand in the scene, or with the materials of their shadows. */
interface Portion { few: Drawn[]; shadow: boolean }
/**
 * Everything in the scene that needs shaders, one object of each kind, in portions of `many`, and how to begin one of them. The shaders of the shadows come along if a light casts any: `compile` of
 * three.js leaves them out, and they would be made at the first picture, one after the other, while the page stands still. Kinds in `seen` are left out, new ones are noted there.
 */
function portions(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, many = 4, seen = new Set<string>()) {
  const kinds: Drawn[] = [], shadows: Drawn[] = [], looks = new Map<Drawn, THREE.Material>(), own: THREE.Material[] = []; let casts = false;
  const fresh = (key: string) => !seen.has(key) && !!seen.add(key);
  scene.traverse(o => { if (drawn(o) && o.material && fresh(kind(o))) kinds.push(o); });
  scene.traverseVisible(o => { if ((o as THREE.Light).isLight && o.castShadow) casts = true; });
  if (renderer.shadowMap.enabled && casts) scene.traverseVisible(o => {
    if (!(o as THREE.Mesh).isMesh || !o.castShadow) return; const { customDepthMaterial, material } = o as THREE.Mesh;
    for (const m of [material].flat()) {
      const d = shade(m, customDepthMaterial), { side, map, alphaMap, alphaTest } = d; if (!fresh('shadow ' + kind(o as THREE.Mesh, []) + [customDepthMaterial?.uuid, side, map?.uuid, alphaMap?.uuid, alphaTest > 0])) continue;
      const s = dressed(o as THREE.Mesh, d); shadows.push(s); if (customDepthMaterial) looks.set(s, m); else own.push(d);
    }
  });
  const list: Portion[] = []; for (let i = 0; i < kinds.length; i += many) list.push({ few: kinds.slice(i, i + many), shadow: false });
  // One by one: a material of the game's own may serve things of two looks, and has to have the right one just then.
  for (const s of shadows) list.push({ few: [s], shadow: true });
  // The shaders of a shadow know neither fog nor the colours of the screen: a target of its own, never drawn into.
  const map = new THREE.WebGLRenderTarget(1, 1);
  const begin = ({ few, shadow }: Portion) => {
    for (const o of few) { const m = looks.get(o); if (m) shade(m, o.material as THREE.Material); }
    const before = renderer.getRenderTarget(), { fog } = scene; if (shadow) scene.fog = null;
    try { renderer.setRenderTarget(shadow ? map : target); renderer.compile(new Few(few), camera, scene); } finally { scene.fog = fog; renderer.setRenderTarget(before); }
  };
  return { list, begin, release: () => { for (const m of own) m.dispose(); map.dispose(); } };
}
/** Waits until these are ready, all of them before anybody uses the first: a question about one waits until the browser has done with every other, 2 s where they are new, and the page stands still. */
async function readied(renderer: THREE.WebGLRenderer, list: Program[]) {
  const lost = () => renderer.getContext().isContextLost(), here = () => { /* `silent` is asked below */ }; waiting.add(here); watch(renderer);
  try { await inSlices(function* (): Generator<Break> { for (const p of list) while (!silent && !p.isReady() && !lost()) yield REST; }()); } finally { waiting.delete(here); }
}

/** Compiles part by part: starts a few materials, breaks, waits for all of them at the end. `meanwhile` is work that needs no shader: it begins once all have been started and fills the wait. */
export async function compiled(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, meanwhile?: Generator<Break>): Promise<void> {
  const { list, begin, release: done } = portions(renderer, scene, camera, target);
  await inSlices(function* (): Generator<Break> { for (const p of list) { begin(p); yield; } }()); if (meanwhile) await inSlices(meanwhile);
  // Not material by material: one that is used in two ways knows only the last of its programs.
  await readied(renderer, programs(renderer)); release.set(renderer, done);
}
/** Draws into one pixel of the canvas. The page shows the canvas after a break, so the next picture has to cover it. */
export function speck(renderer: THREE.WebGLRenderer, draw: () => void) {
  const before = renderer.getRenderTarget(), was = renderer.getScissor(new THREE.Vector4()), on = renderer.getScissorTest(); renderer.setRenderTarget(null); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
  try { draw(); } finally { renderer.setScissor(was); renderer.setScissorTest(on); renderer.setRenderTarget(before); }
}
/** A layer of three.js that nothing else uses, for `trickled`. */
const ALONE = 29;
/**
 * Shaders for another state of the scene, on a page that is in use: a few are begun, and only when they are ready the next. Then each is drawn with once, as in `warming`, or the first picture that needs
 * them all would stop everything for seconds. `as` puts the scene into that state while it does something, and back.
 * `free` is asked before each step and may take its time; false: enough. True if everything has its shaders; then `last` was called, with the materials of the shadows still there.
 */
export async function trickled(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, as: <T>(work: () => T) => T, free: () => Promise<boolean>, last: () => void): Promise<boolean> {
  const seen = new Set<string>(), done: (() => void)[] = [], pace = new Pace(renderer.getContext() as WebGL2RenderingContext), eye = new THREE.PerspectiveCamera(), none: Portion = { few: [], shadow: true };
  try {
    for (;;) { // until nothing new has come meanwhile
      if (!await free()) return false; const { list, begin, release } = as(() => portions(renderer, scene, camera, null, 2, seen)), queue: Portion[] = []; done.push(release); if (!list.length) { last(); return true; }
      for (const p of list) {
        if (!await free()) return false; const before = new Set(programs(renderer)); as(() => begin(p));
        // Begun once more as the page has it, where nothing is new: otherwise its next picture would wait for these shaders, and draw its shadows with the wrong number of lights.
        const fresh = programs(renderer).filter(q => !before.has(q)); begin(p.shadow ? none : p); if (!fresh.length) { await breath(); continue; }
        await readied(renderer, fresh); if (!await free()) return false; for (const q of fresh) q.getUniforms(); // as in `warming`
        if (!p.shadow) queue.push(p);
      }
      // After all of them, because the shadow of an object is drawn along with it.
      const there = new Map<string, Drawn>(); if (queue.length) as(() => scene.traverseVisible(o => { if (drawn(o) && (o as THREE.InstancedMesh).count !== 0) { const k = kind(o); if (!there.has(k)) there.set(k, o); } }));
      for (const p of queue) {
        const few = p.few.flatMap(o => there.get(kind(o)) ?? []); if (!few.length) continue; if (!await free()) return false;
        as(() => { begin(none); eye.copy(camera, false); eye.layers.set(ALONE); alone(scene, few, () => speck(renderer, () => renderer.render(scene, eye))); }); begin(p); await inSlices(pace.settled(false));
      }
    }
  } finally { for (const f of done) f(); }
}
/** Only these objects, wherever they are, and the lights are on the layer ALONE while `draw` runs. */
function alone(scene: THREE.Scene, few: Drawn[], draw: () => void) {
  const culled = few.map(o => o.frustumCulled), on: THREE.Object3D[] = [...few]; scene.traverseVisible(o => { if ((o as THREE.Light).isLight) on.push(o); });
  try { for (const o of on) o.layers.enable(ALONE); for (const o of few) o.frustumCulled = false; draw(); } finally { for (const o of on) o.layers.disable(ALONE); few.forEach((o, i) => { o.frustumCulled = culled[i]; }); }
}
/** The materials of the shadows hold their programs until three.js has taken them for its own, which is after the first picture. */
const release = new WeakMap<THREE.WebGLRenderer, () => void>();
const programs = (renderer: THREE.WebGLRenderer) => [...renderer.info.programs ?? []] as unknown as Program[];

/**
 * How much may be asked of the graphics card before the page waits for it. It does one thing after the other, also for the browser: whatever it has not done yet holds up every picture of the page.
 * So it begins with one object, and there are more as long as they are quick, as they are where nothing is new. The time of a portion is only its own: what others have drawn in a break, like the table of
 * src/prologue.ts, is waited for before the next one begins. Counted along, pictures of 20 ms kept the portions at one object, and the first picture took 15 s instead of half a second.
 */
class Pace {
  many = 1; private deaf = false;
  constructor(private gl: WebGL2RenderingContext) {}
  /** Waits until everything is done. Not on a hidden page: nobody misses a picture there, and timers take a second. Nor for ever: where one fence does not report within 2 s, the others will not either, and nobody waits again. `counts`: how long it took decides about the next portion. */
  *settled(counts = true): Generator<Break> {
    const { gl } = this, since = performance.now(), sync = this.deaf ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!sync) return; gl.flush();
    while (!document.hidden && !gl.isContextLost() && performance.now() < since + 2000 && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) yield REST;
    gl.deleteSync(sync); const took = performance.now() - since; this.deaf = took >= 2000; if (!counts) return; if (took < 16) this.many *= 2; else if (took > 40) this.many = Math.max(1, this.many >> 1);
  }
}

/**
 * Everything the first picture would do at once, for all that `camera` and the shadows see of the scene: programs, pictures, then the objects a few at a time, with their corners and their shadows.
 * `draw` draws the scene for `camera` without showing it, into something with the same formats as the real target: the graphics card makes ready for each program and each format when it first draws
 * with them, 80 ms each where they are new, and nothing but drawing brings that about. It goes on by itself in the meantime, so after every few objects their end is waited for.
 * What is not to be drawn yet is on no layer. `visible` stays as it is: the distances of an LOD change it in the middle of drawing.
 */
export function* warming(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, draw: () => void): Generator<Break> {
  const pace = new Pace(renderer.getContext() as WebGL2RenderingContext), { properties } = renderer as unknown as { properties: { get(m: THREE.Material): { uniforms?: Record<string, THREE.IUniform>; programs?: Map<string, Program> } } };
  for (const p of programs(renderer)) { p.getUniforms(); yield; } // asks for errors and for the names of everything, and each question waits for all that was drawn before: so before anything is
  const masks = new Map<Drawn, number>();
  try {
    scene.traverse(o => { if (drawn(o)) { masks.set(o, o.layers.mask); o.layers.mask = 0; } }); draw(); yield;
    // Now matrices, distances and the light are up to date.
    const views = [new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))], first: Drawn[] = [], rest: Drawn[] = [], kinds = new Set<string>(), pictures = new Set<THREE.Texture>();
    scene.traverseVisible(o => { if ((o as THREE.DirectionalLight).isLight && o.castShadow) { const shadow = (o as THREE.DirectionalLight).shadow as THREE.LightShadow & { getFrustum(map?: number): THREE.Frustum }; for (let i = 0; i < shadow.getViewportCount(); i++) views.push(shadow.getFrustum(i)); } }); // the sun has two maps, near and far
    scene.traverseVisible(o => {
      const m = o as Drawn; if (!masks.get(m) || m.frustumCulled && !views.some((v, i) => (!i || m.castShadow) && m.intersectsFrustum(v))) return;
      const k = kind(m); (kinds.has(k) ? rest : first).push(m); if (kinds.has(k)) return; kinds.add(k);
      for (const a of [m.material].flat()) { const { uniforms, programs } = properties.get(a); if (uniforms && programs) for (const p of programs.values()) for (const name of Object.keys(p.getUniforms().map)) for (const t of [uniforms[name]?.value ?? (a as unknown as Record<string, unknown>)[name]].flat()) /* `map` and its like go from the material to the uniform only when it is drawn */ if ((t as THREE.Texture | null)?.isTexture && !(t as THREE.DepthTexture).isDepthTexture && !(t as THREE.Texture).isRenderTargetTexture) pictures.add(t as THREE.Texture); }
    });
    yield; for (const t of pictures) { renderer.initTexture(t); yield; }
    // One of each kind first, then the others, which need nothing new.
    const queue = [...first, ...rest], { render } = renderer.info; let mine = -1; for (let i = 0; i < queue.length;) {
      if (render.frame !== mine) yield* pace.settled(false);
      const few = queue.slice(i, i += i < first.length ? Math.min(pace.many, first.length - i) : Math.max(40, pace.many)); for (const o of few) o.layers.mask = masks.get(o)!;
      draw(); mine = render.frame; for (const o of few) o.layers.mask = 0; yield* pace.settled(); yield; // no break between the drawing and the fence behind it
    }
  } finally { for (const [o, mask] of masks) o.layers.mask = mask; release.get(renderer)?.(); release.delete(renderer); }
}
