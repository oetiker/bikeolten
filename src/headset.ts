/**
 * TRIAL, to be thrown away: the ride seen through a headset (WebXR, Meta Quest browser). Loaded only with ?vr=alt in the address. It answers two questions: how many frames
 * per second at which level of detail, and how the stomach feels. Riding and looking around, nothing else.
 * ?scale=0.8 sets the resolution, ?hz=90 the refresh rate, ?level=1 the first level, ?layers=0 draws through the older XRWebGLLayer.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Bike, Controls } from './bike';
import { device } from './device';
import { light } from './glass';
import type { Life } from './life';
import type { Ground } from './ground';
import { DETAIL, type Nature } from './nature';
import { plants, scope } from './plants';
import type { Sky } from './sky';
import { linked } from './warm';
import type { Mode } from './vr/types';

/** What the game hands over. `extras` are drawn from level 2 on, `folk` from level 3 on. */
interface Game { renderer: THREE.WebGLRenderer; scene: THREE.Scene; bike: Bike; sky: Sky; ground: Ground; nature: Nature; life: Life; lamps: THREE.Light[]; snow: THREE.Group; buildings: THREE.Group; fronts: THREE.Object3D | undefined; extras: THREE.Object3D[]; folk: THREE.Object3D[]; start: () => void }
interface Level {
  name: string;
  /** Metres to the end of the world; fog hides it. 0: the real one, with the hills. */
  sight: number;
  /** Metres within which tiles are drawn, and beyond which they are taken away. */
  near: number; drop: number;
  /** Leaves: the higher, the sooner trees become simple. Share of the far trees and houses. */
  thrift: number; far: number;
  /** Metres of shadow, 0 for none, and lamps: both cost in every pixel. */
  shadow: number; lamps: boolean;
  rich: number; foveation: number;
  /** Metres of detailed ground, 0 for the usual, and by how much small parts of buildings vanish earlier. */
  soil: number; parts: number;
}
const LEVELS: Level[] = [
  { name: 'sehr leicht', sight: 200, near: 110, drop: 240, thrift: 3.2, far: 0.2, shadow: 0, lamps: false, rich: 0, foveation: 1, soil: 45, parts: 0.25 },
  { name: 'leicht', sight: 450, near: 200, drop: 310, thrift: 2.4, far: 0.45, shadow: 0, lamps: false, rich: 0, foveation: 1, soil: 130, parts: 0.5 },
  { name: 'wie Telefon', sight: 0, near: 330, drop: 400, thrift: 1.4, far: 1, shadow: 130, lamps: true, rich: 1, foveation: 0.67, soil: 0, parts: 1 },
  { name: 'weiter', sight: 0, near: 450, drop: 540, thrift: 1.1, far: 1.6, shadow: 220, lamps: true, rich: 1, foveation: 0.33, soil: 0, parts: 1.3 },
];
/** The eye in the frame of the bike, as in src/eyes.ts. */
const EYE = { up: 1.6, back: 0.4 };
const STEP = THREE.MathUtils.degToRad(30), STORE = 'velo-headset';
interface Tally { seconds: number; frames: number; worst: number; calls: number; triangles: number; shadow: number; script: number; longest: number; comfort: number }
const blank = (): Tally => ({ seconds: 0, frames: 0, worst: Infinity, calls: 0, triangles: 0, shadow: 0, script: 0, longest: 0, comfort: 0 });

const params = new URLSearchParams(location.search), number = (key: string, low: number, high: number, or: number) => { const v = parseFloat(params.get(key) ?? ''); return Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : or; };

export class Headset implements Mode {
  /** The headset draws. */
  on = false;
  /** Only the new mode (src/vr/) makes use of these. */
  readonly paused = false; poll() {} mood() {}
  level = number('level', 1, 4, 2) - 1 | 0; comfort = true;
  private session: XRSession | null = null; private rig = new THREE.Group(); private probe: THREE.PerspectiveCamera; private camera = new THREE.PerspectiveCamera();
  private centre = new THREE.Matrix4(); private wait = 0; private turn = 0; private pressed: Record<string, boolean> = {};
  private veil: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private black: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private dark = 0; private tight = 0; private was = new THREE.Vector4();
  private board: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; private ink: CanvasRenderingContext2D; private help = 14; private paddles = false;
  private tally = LEVELS.map(blank); private second = { time: 0, frames: 0 }; private recent: number[] = []; private settle = 0; private script = 0; private begun = 0; private shade = 0; private shadeTriangles = 0; private info = { calls: 0, triangles: 0, shadow: 0 };
  private normal = { density: 0, color: new THREE.Color(), near: 0, drop: 0, thrift: 1, rich: 1, cast: true }; private wrapped = new WeakSet<THREE.Object3D>();
  private button = document.createElement('button'); private text = document.createElement('pre'); private box = document.createElement('section'); private copy = document.createElement('button');
  private dome: THREE.Mesh;

  constructor(private game: Game, far: number) {
    this.probe = new THREE.PerspectiveCamera(62, 1, 0.15, far); this.rig.add(this.probe); this.rig.matrixAutoUpdate = false;
    this.dome = game.sky['dome'];
    const ring = (from: number, to: number) => { const g = new THREE.RingGeometry(from, to, 48, 6); g.deleteAttribute('normal'); g.deleteAttribute('uv'); return g; };
    // Given as directions from the eye, so both eyes see it in the same place, far away.
    const cover = (g: THREE.BufferGeometry, order: number) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: { from: { value: 2 }, much: { value: 0 } },
      vertexShader: 'varying float r; void main(){ r = length(position.xy); gl_Position = projectionMatrix * vec4(position.xy, -1., 1.); }',
      fragmentShader: 'uniform float from, much; varying float r; void main(){ gl_FragColor = vec4(0., 0., 0., much * smoothstep(from, from + .55, r)); }' })); m.frustumCulled = false; m.renderOrder = order; m.visible = false; game.scene.add(m); return m; };
    this.veil = cover(ring(0.55, 4), 998); this.black = cover(new THREE.CircleGeometry(6, 8), 999); this.black.material.uniforms.from.value = -1;
    const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 448; this.ink = canvas.getContext('2d')!;
    const paper = new THREE.CanvasTexture(canvas); paper.colorSpace = THREE.SRGBColorSpace; paper.generateMipmaps = false; paper.minFilter = THREE.LinearFilter;
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62 * 448 / 768), new THREE.MeshBasicMaterial({ map: paper, fog: false, toneMapped: false })); this.board.visible = false; this.board.renderOrder = 6; game.scene.add(this.board);
    // Calls of the shadow maps are counted apart from those of the eyes.
    const { shadowMap, info } = game.renderer as THREE.WebGLRenderer & { shadowMap: { render: (...a: unknown[]) => void } }, render = shadowMap.render;
    shadowMap.render = (...a: unknown[]) => { render.apply(shadowMap, a); this.shade = info.render.calls; this.shadeTriangles = info.render.triangles; };
    // Flakes are placed around the eye they are drawn for, which puts them infinitely far away: they belong around the head.
    game.snow.traverse(o => { const m = (o as THREE.Mesh).material; if (m instanceof THREE.ShaderMaterial && m.vertexShader.includes('viewMatrix * vec4(q, 0.)')) { m.uniforms.head = { value: this.camera.position }; m.vertexShader = m.vertexShader.replace('uniform vec3 from;', 'uniform vec3 from, head;').replace('viewMatrix * vec4(q, 0.)', 'viewMatrix * vec4(q + head - cameraPosition, 0.)'); } });
    game.renderer.domElement.addEventListener('webglcontextlost', () => { void this.session?.end().catch(() => {}); });
    this.page();
  }

  // ---------- The page: button and summary ----------
  private page() {
    const { box, button, text, copy } = this;
    box.id = 'headset'; box.style.cssText = 'position:fixed;left:50%;bottom:4vh;transform:translateX(-50%);z-index:50;max-width:min(92vw,46rem);max-height:88vh;overflow:auto;padding:1rem 1.4rem;border-radius:14px;background:#14242bf2;color:#fff;font:16px/1.45 system-ui,sans-serif;text-align:center';
    button.textContent = '3D-Brille starten'; button.style.cssText = 'font:700 24px system-ui;padding:.7em 1.4em;border:0;border-radius:12px;background:#c4252d;color:#fff;cursor:pointer';
    copy.textContent = 'Zusammenfassung kopieren'; copy.style.cssText = 'font:16px system-ui;margin-left:1em;padding:.6em 1em;border-radius:10px;border:1px solid #fff8;background:none;color:#fff;cursor:pointer'; copy.hidden = true;
    text.style.cssText = 'white-space:pre-wrap;text-align:left;font:15px/1.5 ui-monospace,monospace;margin:0 0 1em'; text.hidden = true;
    button.onclick = () => void this.enter(); copy.onclick = () => { void navigator.clipboard?.writeText(text.textContent ?? '').then(() => { copy.textContent = 'Kopiert'; }, () => { copy.textContent = 'Bitte abfotografieren'; }); };
    box.append(text, button, copy); document.body.append(box); button.disabled = true;
    if (params.has('vr')) try { const old = localStorage.getItem(STORE); if (old) this.show(old); } catch { /* private window */ }
  }
  private say(words: string) { this.text.hidden = false; this.text.textContent = words; }
  private show(words: string) { this.say(words); this.copy.hidden = false; this.copy.textContent = 'Zusammenfassung kopieren'; }

  /** The detailed fronts are a mesh for each house, 700 calls for a look over the old town. Here they become one for each square of 60 m, before anything reaches the graphics card. */
  private blocks() {
    const root = this.game.fronts; if (!root) return; const cells = new Map<string, THREE.Mesh[]>();
    for (const o of root.children) { const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material) || !m.castShadow || !m.geometry.getAttribute('position')?.array.length) continue; m.geometry.computeBoundingSphere(); const { x, z } = m.geometry.boundingSphere!.center, key = `${m.material.uuid},${Math.floor(x / 60)},${Math.floor(z / 60)}`; cells.set(key, [...cells.get(key) ?? [], m]); }
    for (const list of cells.values()) if (list.length > 1) { const g = mergeGeometries(list.map(m => m.geometry)); if (!g) continue; list[0].geometry = g; for (const first of list[0].children) (first as THREE.Mesh).geometry = g; for (const m of list.slice(1)) root.remove(m); }
  }

  /** Both sets of shaders before the start: with shadow and lamps, and without. Otherwise a change of level would stop the picture. */
  async prepare(camera: THREE.PerspectiveCamera) {
    const { renderer, scene } = this.game;
    this.blocks(); this.board.visible = this.veil.visible = this.black.visible = true;
    this.lights(false); const lean = linked(renderer, renderer.compileAsync(scene, camera)); this.lights(true); await lean; await linked(renderer, renderer.compileAsync(scene, camera));
    this.board.visible = this.veil.visible = this.black.visible = false;
    let able = false; try { able = await navigator.xr?.isSessionSupported('immersive-vr') ?? false; } catch { /* forbidden by a frame around the page */ }
    if (able) this.able = true;
    else if (!params.has('vr')) this.box.hidden = true; // nobody asked for it
    else { this.button.hidden = this.copy.hidden = true; this.say('Dieser Browser kann keine 3D-Brille ansteuern. Bitte öffne diese Seite im Browser der Meta Quest.\nOhne Brille geht es mit «Losfahren» wie gewohnt.'); }
  }
  private able = false;
  offer() { if (this.able) this.button.disabled = false; }
  private lights(on: boolean) { const { sky, lamps, bike } = this.game; sky.sun.castShadow = on; bike.light.visible = on; for (const l of lamps) l.visible = on; }

  private async enter() {
    if (this.session || this.button.disabled) return; this.button.disabled = true;
    const { renderer } = this.game, { xr } = renderer;
    try {
      const session = this.session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['layers'] });
      session.addEventListener('end', () => this.leave(), { once: true });
      if (params.get('layers') === '0' && typeof XRWebGLBinding !== 'undefined') delete (XRWebGLBinding.prototype as unknown as Record<string, unknown>).createProjectionLayer;
      xr.enabled = true; xr.cameraAutoUpdate = false; xr.setReferenceSpaceType('local'); xr.setFramebufferScaleFactor(number('scale', 0.5, 1.5, 1));
      const wish = number('hz', 60, 120, 72), rates = (session as { supportedFrameRates?: Float32Array }).supportedFrameRates;
      await xr.setSession(session); if (!this.session) return; // taken off already
      // Not waited for: the answer may come only after the first pictures.
      if (rates && Array.from(rates).includes(wish)) void (session as unknown as { updateTargetFrameRate(hz: number): Promise<void> }).updateTargetFrameRate(wish).catch(() => {});
      xr.getReferenceSpace()?.addEventListener('reset', () => { this.wait = 2; });
      this.begin();
    } catch (e) {
      const open = this.session; this.session = null; void open?.end().catch(() => {}); this.button.disabled = false;
      this.say(`Die 3D-Brille liess sich nicht starten. Bitte nochmals versuchen oder die Seite neu laden.\n(${String(e)})`);
    }
  }

  private begin() {
    const { game, normal } = this, { sky } = game;
    game.start(); // the opening flight ends here, the view goes to the saddle
    Object.assign(normal, { density: sky.fog.density, near: device.near, drop: device.far, thrift: plants.thrift.value, rich: light.rich.value }); normal.color.copy(sky.fog.color);
    this.tally = LEVELS.map(blank); this.recent = []; this.second = { time: 0, frames: 0 }; this.help = 14; this.turn = 0; this.wait = 4; this.dark = 1; this.pressed = {}; this.was.w = 0; this.centre.identity();
    this.box.hidden = true; this.on = true; this.board.visible = true; this.choose(this.level); this.write();
  }

  /** The headset was taken off or the session ended in some other way. Everything goes back to what it was. */
  private leave() {
    this.session = null; this.button.disabled = false; this.box.hidden = false; this.button.textContent = 'Nochmals starten';
    if (!this.on) return; this.on = false;
    const { game, normal } = this, { sky, renderer } = game;
    this.close(); sky.fog.density = normal.density; sky.fog.color.copy(normal.color); device.near = normal.near; device.far = normal.drop; plants.thrift.value = normal.thrift; light.rich.value = normal.rich; scope.share = 1; this.trees();
    this.lights(true); this.dome.scale.setScalar(1); for (const o of [...game.extras, ...game.folk]) o.visible = true; game.bike['trunk'].visible = game.life['people'].group.visible = true; game.bike.swing = 1;
    this.board.visible = this.veil.visible = this.black.visible = false; renderer.xr.enabled = false;
    const words = this.summary(); try { localStorage.setItem(STORE, words); } catch { /* private window */ } this.show(words); dispatchEvent(new Event('resize'));
  }

  // ---------- Levels ----------
  private choose(level: number) {
    const l = LEVELS[this.level = level], { game, normal } = this, { sky, renderer } = game;
    device.near = l.near; device.far = l.drop; plants.thrift.value = l.thrift; light.rich.value = l.rich; scope.share = Math.min(1, 1.4 / l.thrift); this.trees(); this.lights(l.lamps); renderer.xr.setFoveation(l.foveation);
    if (l.sight) { sky.fog.density = 1.9 / l.sight; sky.fog.color.copy(light.skyLow.value); } else { sky.fog.density = normal.density; sky.fog.color.copy(normal.color); }
    this.probe.far = l.sight || 12000; this.dome.scale.setScalar(l.sight ? l.sight * 0.96 / 9000 : 1);
    // Without shadows the unseen body of the rider is drawn for nothing.
    game.bike['trunk'].visible = l.shadow > 0; game.life['people'].group.visible = level > 0;
    for (const o of game.extras) o.visible = level > 0; for (const o of game.folk) o.visible = level > 1;
    this.close(); this.settle = 2.5; this.recent = []; this.hooks();
  }
  /** The trees near by are chosen anew, and the others leave out exactly those. */
  private trees() { const { nature } = this.game; for (const m of [nature['material'], nature['depth']]) m.uniforms.inner.value = DETAIL * scope.share; nature['stale'] = true; }
  /** Some objects note where the camera is while they are drawn, to choose their detail. They get the head and what both eyes see, not the last eye. */
  private hooks() {
    // Walls are drawn twice elsewhere, first for their depth alone. The chip of the headset sorts that out by itself, and every corner counts twice here because of the two eyes.
    this.game.buildings.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (o.renderOrder === -1 && m?.colorWrite === false) o.visible = false; });
    for (const root of [this.game.life.group, this.game.ground.far.group]) root.traverse(o => {
      if (!Object.hasOwn(o, 'onBeforeRender') || this.wrapped.has(o)) return; this.wrapped.add(o); const own = o.onBeforeRender;
      o.onBeforeRender = (r, s, c, ...rest) => own.call(o, r, s, this.on && (c as THREE.PerspectiveCamera).viewport ? this.camera : c, ...rest);
    });
  }

  // ---------- Every frame ----------
  private pad(hand: XRHandedness) { for (const s of this.session?.inputSources ?? []) if (s.handedness === hand && s.gamepad?.mapping === 'xr-standard') return s.gamepad; return null; }
  private once(key: string, down: boolean) { const was = this.pressed[key]; this.pressed[key] = down; return down && !was; }

  /** Adds the Touch controllers to keyboard and thumbs. */
  controls(c: Controls): Controls {
    if (!this.on) return c; this.begun = performance.now();
    const l = this.pad('left'), r = this.pad('right'), dead = (v = 0) => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85, on = (p: Gamepad | null, i: number) => p?.buttons[i]?.pressed ?? false; this.paddles = !!(l || r);
    c.pedal = Math.max(c.pedal, r?.buttons[0]?.value ?? 0, dead(l?.axes[3]) * -1); c.brake = Math.max(c.brake, l?.buttons[0]?.value ?? 0);
    c.steer = THREE.MathUtils.clamp(c.steer - dead(l?.axes[2]), -1, 1);
    const side = r?.axes[2] ?? 0, flick = Math.abs(side) > (this.pressed.turn ? 0.35 : 0.7); if (this.once('turn', flick)) { this.turn -= Math.sign(side) * STEP; }
    if (this.once('a', on(r, 4))) c.hop = true;
    if (this.once('b', on(r, 5))) { this.wait = 1; this.turn = 0; }
    if (this.once('x', on(l, 4))) { this.comfort = !this.comfort; this.write(); }
    if (this.once('y', on(l, 5))) { this.choose((this.level + 1) % LEVELS.length); this.write(); }
    return c;
  }

  /** Puts the head into the world: the rig takes place and heading of the bike, never its lean, slope or shaking. `camera` gets what both eyes see together. */
  head(camera: THREE.PerspectiveCamera, dt: number) {
    if (!this.on) return;
    const { rig, probe, centre, game: { bike, renderer: { xr } } } = this, h = bike.heading, { x, y, z } = bike.position, all = xr.getCamera() as THREE.ArrayCamera, eyes = all.cameras as THREE.PerspectiveCamera[];
    bike.shake = bike.swing = 0;
    if (!eyes.length) return; // not found yet
    if (this.wait > 0 && --this.wait === 0) { // straight ahead is where the head looks now
      const m = eyes[0].matrix.elements, last = eyes[eyes.length - 1].matrix.elements;
      centre.makeRotationY(Math.atan2(m[8], m[10])).setPosition((m[12] + last[12]) / 2, (m[13] + last[13]) / 2, (m[14] + last[14]) / 2).invert();
    }
    rig.matrix.makeRotationY(h + Math.PI + this.turn).setPosition(x - Math.sin(h) * EYE.back, y + EYE.up, z - Math.cos(h) * EYE.back).multiply(centre); rig.updateMatrixWorld(true);
    xr.updateCamera(probe);
    // One camera around both eyes, for shadows and for what is chosen by hand: three.js takes the left eye alone, and the right one would see the end of the shadows.
    let left = 0, right = 0, top = 0, low = 0; const mid = all.position.set(0, 0, 0);
    for (const e of eyes) { const m = e.projectionMatrix.elements; left = Math.min(left, (m[8] - 1) / m[0]); right = Math.max(right, (m[8] + 1) / m[0]); top = Math.max(top, (m[9] + 1) / m[5]); low = Math.min(low, (m[9] - 1) / m[5]); e.matrixWorld.decompose(e.position, e.quaternion, e.scale); mid.addScaledVector(e.position, 1 / eyes.length); }
    all.quaternion.copy(eyes[0].quaternion); const half = eyes.length > 1 ? eyes[0].position.distanceTo(eyes[1].position) / 2 : 0;
    camera.position.copy(mid); all.translateZ(half / Math.max(0.3, Math.min(-left, right))); all.scale.set(1, 1, 1); all.matrixWorld.compose(all.position, all.quaternion, all.scale); all.matrixWorldInverse.copy(all.matrixWorld).invert();
    const n = probe.near; all.projectionMatrix.makePerspective(left * n, right * n, top * n, low * n, n, probe.far); all.projectionMatrixInverse.copy(all.projectionMatrix).invert();
    camera.quaternion.copy(all.quaternion); camera.near = n; camera.far = probe.far; camera.updateMatrixWorld(); camera.projectionMatrix.copy(all.projectionMatrix); camera.projectionMatrixInverse.copy(all.projectionMatrixInverse);
    this.camera.copy(camera, false);
    this.board.position.set(x + Math.sin(h) * 0.7, y + 1.2, z + Math.cos(h) * 0.7); this.board.rotation.set(-0.62, h + Math.PI, 0, 'YXZ');
    // A jump to another place comes out of the dark; so does a part of the town that is still being fetched.
    const { was } = this, jump = was.w && Math.hypot(x - was.x, z - was.z) > 3, spin = was.w && dt > 0 ? Math.abs(Math.atan2(Math.sin(h - was.y), Math.cos(h - was.y))) / dt : 0; was.set(x, h, z, 1);
    if (jump || document.body.classList.contains('away')) this.dark = 1; else this.dark = Math.max(0, this.dark - dt / 0.6);
    this.black.visible = this.dark > 0; this.black.material.uniforms.much.value = this.dark;
    // Comfort: the edge of the view darkens with speed and turning.
    const wish = this.comfort ? Math.min(1, Math.abs(bike.speed) / 9 * 0.55 + Math.min(1, spin / 0.9) * 0.6) : 0; this.tight += (wish - this.tight) * (1 - Math.exp(-dt * 3.5));
    this.veil.visible = this.tight > 0.03; this.veil.material.uniforms.from.value = THREE.MathUtils.lerp(1.5, 0.55, this.tight); this.veil.material.uniforms.much.value = Math.min(0.94, this.tight * 1.8);
  }

  draw(camera: THREE.PerspectiveCamera) {
    const { game: { renderer, scene, sky, ground } } = this, l = LEVELS[this.level], { info } = renderer; if (!(renderer.xr.getCamera() as THREE.ArrayCamera).cameras.length) return;
    ground.far['covered'].full.value *= l.far; if (l.shadow) sky.sun.shadow.camera.far = l.shadow; this.shade = this.shadeTriangles = 0;
    if (l.soil) for (const q of ground['squares'].values()) if (!q.all?.visible) for (const c of q.patches) if (c.near.visible && Math.hypot(c.x - camera.position.x, c.z - camera.position.z) > l.soil) { c.near.visible = false; c.far.visible = true; }
    (renderer.xr.getCamera() as unknown as THREE.PerspectiveCamera).zoom = l.parts; // an LOD divides the distance by it
    renderer.render(scene, camera); // into the target that three.js chose for the headset
    const eyes = Math.max(1, (renderer.xr.getCamera() as THREE.ArrayCamera).cameras.length);
    this.info = { calls: Math.round((info.render.calls - this.shade) / eyes), triangles: Math.round((info.render.triangles - this.shadeTriangles) / eyes), shadow: this.shade }; this.script = performance.now() - this.begun;
  }
  /** Numbers of the last picture, for tests. */
  get numbers() { return { ...this.info, shadowTriangles: this.shadeTriangles, level: this.level + 1, comfort: this.comfort, turn: this.turn, rig: this.rig.matrixWorld.elements.slice(), tight: this.tight }; }

  // ---------- Measuring ----------
  /** After every frame, with the real time since the one before. True while the headset draws. */
  tick(real: number): boolean {
    if (!this.on) { if (this.copy.hidden && !this.session && !document.body.classList.contains('intro')) this.box.hidden = true; return false; } // rides without glasses
    if (this.session?.visibilityState !== 'visible' || real > 1) { this.second = { time: 0, frames: 0 }; return true; } // the menu of the headset lies over the picture
    const t = this.tally[this.level], s = this.second; this.help -= real;
    if (this.settle > 0) { this.settle -= real; if (this.settle <= 0) { this.close(); this.write(); } return true; }
    t.seconds += real; t.frames++; t.calls += this.info.calls; t.triangles += this.info.triangles; t.shadow += this.info.shadow; t.script += this.script; t.longest = Math.max(t.longest, real); if (this.comfort) t.comfort += real;
    s.time += real; s.frames++; if (s.time >= 1) { const rate = s.frames / s.time; t.worst = Math.min(t.worst, rate); this.recent.push(rate); if (this.recent.length > 10) this.recent.shift(); this.close(); this.hooks(); this.keep(); this.write(); }
    return true;
  }
  private close() { this.second = { time: 0, frames: 0 }; }
  private get hertz() { return (this.session as { frameRate?: number } | null)?.frameRate; }

  private write() {
    const { ink: c, info, recent } = this, l = LEVELS[this.level], big = (n: number) => (n / 1e6).toFixed(2).replace('.', ',');
    c.fillStyle = '#10212a'; c.fillRect(0, 0, 768, 448); c.fillStyle = '#fff'; c.textBaseline = 'top';
    const line = (s: string, y: number, size = 38, color = '#fff') => { c.font = `600 ${size}px system-ui, sans-serif`; c.fillStyle = color; c.fillText(s, 26, y, 716); };
    if (!this.paddles && this.help < 10) line('Bitte beide Controller in die Hände nehmen.', 392, 34, '#ffc93c');
    if (this.help > 0) {
      line('So fährst du', 18, 44, '#ffc93c');
      ['Rechts: Zeigefinger treten, Stick Blick drehen', 'A hüpfen, B Blick geradeaus', 'Links: Zeigefinger bremsen, Stick lenken', 'X Rand abdunkeln ein und aus', 'Y nächste Stufe (1 bis 4)', 'Wird dir unwohl: anhalten, Brille ab.'].forEach((s, i) => line(s, 82 + i * 50, 34));
    } else {
      const mean = recent.length ? recent.reduce((a, b) => a + b) / recent.length : 0;
      line(`Stufe ${this.level + 1}: ${l.name}`, 18, 44, '#ffc93c');
      if (recent.length) { line(`${mean.toFixed(0)} Bilder/s`, 78, 84, mean > (this.hertz ?? 72) * 0.95 ? '#8fe388' : mean > 55 ? '#ffc93c' : '#ff8a80'); line(`schlechteste Sekunde ${Math.min(...recent).toFixed(0)}, Brille ${this.hertz?.toFixed(0) ?? '?'} Hz`, 180); } else line('misst …', 78, 84, '#9fb4bd');
      line(`Pro Auge ${info.calls} Aufrufe, ${big(info.triangles)} Mio. Dreiecke`, 232); line(`Schatten ${info.shadow} Aufrufe`, 284); line(`Rand abdunkeln: ${this.comfort ? 'ein' : 'aus'} (X)`, 336);
    }
    (this.board.material.map as THREE.CanvasTexture).needsUpdate = true;
  }

  private summary() {
    const agent = navigator.userAgent, name = /Quest[ \w]*/.exec(agent)?.[0] ?? 'Unbekannte Brille', browser = /(OculusBrowser|Chrome|Firefox|Version)\/[\d.]+/.exec(agent)?.[0] ?? agent;
    const rows = this.tally.flatMap((t, i) => t.frames < 30 ? [] : [`Stufe ${i + 1} (${LEVELS[i].name}): ${t.seconds.toFixed(0)} s gefahren`, `  Bilder/s: ${(t.frames / t.seconds).toFixed(1)} im Mittel, ${Number.isFinite(t.worst) ? t.worst.toFixed(0) : '?'} in der schlechtesten Sekunde, längstes Bild ${(t.longest * 1000).toFixed(0)} ms`,
      `  Pro Auge ${Math.round(t.calls / t.frames)} Aufrufe, ${(t.triangles / t.frames / 1e6).toFixed(2)} Mio. Dreiecke; Schatten ${Math.round(t.shadow / t.frames)} Aufrufe; Programm ${(t.script / t.frames).toFixed(1)} ms`, `  Rand abgedunkelt: ${t.comfort > t.seconds * 0.95 ? 'ein' : t.comfort < t.seconds * 0.05 ? 'aus' : `${t.comfort.toFixed(0)} von ${t.seconds.toFixed(0)} s`}`]);
    return [`Velo Olten, Versuch mit der 3D-Brille, ${new Date().toLocaleString('de-CH')}`, `${name}, ${browser}`, `Auflösung ${number('scale', 0.5, 1.5, 1)}, ${this.pixels} Bildpunkte, ${this.rate}`, ...rows.length ? rows : ['Zu kurz gefahren, um etwas zu messen.']].join('\n');
  }
  private rate = '? Hz'; private pixels = '?';
  /** Noted while the session lives, as it is gone when the summary is written. */
  private keep() { if (this.hertz) this.rate = `${this.hertz.toFixed(0)} Hz`; const l = this.game.renderer.xr.getBaseLayer() as { textureWidth?: number; textureHeight?: number; framebufferWidth?: number; framebufferHeight?: number } | null; if (l) this.pixels = `${l.textureWidth ?? l.framebufferWidth} x ${l.textureHeight ?? l.framebufferHeight}`; }
}
