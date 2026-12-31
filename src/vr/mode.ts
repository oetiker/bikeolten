/**
 * The headset mode (WebXR, Meta Quest browser), loaded with ?vr and on a Quest: riding. This file holds the session and the button on the page, and connects sticks, view, levels and the board with the game.
 * ?scale=0.8 sets the resolution, ?hz=90 the refresh rate, ?level=1 holds one level, ?layers=0 draws through the older XRWebGLLayer.
 */
import * as THREE from 'three';
import type { Controls } from '../bike';
import { device, fault, lighter } from '../device';
import { onLost } from '../info';
import { current, setSeason } from '../season';
import { inSlices } from '../slices';
import { linked, trickled } from '../warm';
import { Board, Menu } from './board';
import { DEFAULTS, parse, type Choices } from './choices';
import type { Door } from '../door';
import { Levels, MOST, blocks, rich } from './levels';
import { ended, fell, flat, hopeless, parse as recall, type Memory } from './memory';
import { Buttons, ride, type Hand, type Pads } from './sticks';
import { Pace } from './pace';
import type { Game, Mode, Switches } from './types';
import { View } from './view';
import { Lessons, lines } from './words';

const params = new URLSearchParams(location.search), number = (key: string, low: number, high: number, or: number) => { const v = parseFloat(params.get(key) ?? ''); return Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : or; };
/** What the choices of traffic and people mean for src/life.ts. */
const CARS = [0, 0.4, 1], PEOPLE = { 1: 0.35, 2: 1 };
/** Notes of the page that speak of keys: the headset has none. */
const KEYS = ['Gute Fahrt!', 'Festgefahren?'];
/** The lower edge of the board, from the eye: metres ahead and below, and how it leans back. Where the trial has it, above the handlebar. */
const BOARD = { ahead: 1, below: 0.55, tilt: -0.62 };
/** The way out of a corner, offered until it is used or the bike is this many metres away. */
const STUCK = { act: 'Zurück auf die Strasse', away: 3 };
/** m/s: a trampoline throws no higher than a metre, for the sake of the stomach. */
const TOSS = 5;
/** Seconds between two drawings of the board at least: each one is sent to the graphics card. */
const REDRAW = 0.25;
/** What was chosen by hand, except season and snow, which src/season.ts keeps. */
const STORE = 'velo-headset-wahl';
/** The level reached last and the lost pictures, see memory.ts. */
const REACHED = 'velo-headset-stufe';
const ONCE = 'Dein Gerät hat dem Spiel den Grafikspeicher weggenommen. Mit weniger Einzelheiten geht es am selben Ort weiter, auch mit der 3D-Brille. Deine Funde bleiben erhalten.', TWICE = 'Das Bild ist zweimal verloren gegangen. Ohne Brille geht es weiter:';
/** Seconds after the end of a session in which a lost picture still belongs to it: the page hears of the two by different ways. */
const LATE = 5;
/** Choices that change the whole picture. */
const DARK = ['hour', 'season', 'mist', 'snow'];
/** The address names a level, for a test: it stays, and what is stored under REACHED is neither used nor changed. */
const HELD = params.has('level');

type Spot = { x: number; z: number; h: number };

export class HeadsetMode implements Mode {
  /** The headset draws. */
  on = false;
  private memory: Memory; private level: number;
  /** The picture was lost during a session, at this place if the ride had begun. */
  private lost: { at?: Spot } | null = null;
  /** The session that has just ended, as if in order: what was remembered before, the place, and until when a lost picture still counts for it. */
  private just: { memory: Memory; level: number; at?: Spot; until: number } | null = null;
  /** Counts the pictures and finds the level this headset can afford. */
  private pace: Pace;
  private board = new Board(); private lessons = new Lessons(); private note: { title: string; text: string; left: number } | null = null; private stuck: THREE.Vector3 | null = null; private due = 0; private measured: string | null = null;
  private view: View; private levels: Levels; private buttons = new Buttons(); private session: XRSession | null = null; private camera: THREE.PerspectiveCamera | null = null;
  /** Chosen in the headset, now or on an earlier visit; the rest is as the game or DEFAULTS have it. */
  private chosen: Partial<Choices> = {}; private stored = '{}';
  private settings: Menu; private next: Partial<Choices> | null = null; private again = 0; private side: 'left' | 'right' = 'right';
  private before: { switches: Switches; near: number; far: number; toss: number; end: () => void } | null = null;
  private pads: Pads = { left: null, right: null }; private hop = false; private turn = 0; private sprint = false; private waited = false;
  private info = { calls: 0, triangles: 0, shadow: 0, shadowTriangles: 0 }; private shade = { calls: 0, triangles: 0 };
  private ridden = false;

  constructor(readonly game: Game, private far: number, private door: Door) {
    let reached: string | null = null; if (!HELD) try { reached = localStorage.getItem(REACHED); } catch { /* private window: every start is the first */ }
    this.memory = recall(reached, MOST, Date.now()); this.level = Math.floor(number('level', 1, MOST, this.memory.level)) - 1; this.pace = new Pace(this.level, this.top);
    this.settings = new Menu(() => this.choices, game.map, () => game.bike.position); this.view = new View(game.renderer, game.scene, game.snow, far, () => !game.ground.far['fading'].size); this.levels = new Levels(game, this.view.camera);
    game.scene.add(this.board.mesh, this.view.rig); this.view.rig.add(this.settings.group);
    try { this.chosen = parse(localStorage.getItem(STORE)); } catch { /* private window: chosen anew for every visit */ } delete this.chosen.season; delete this.chosen.snow; this.stored = JSON.stringify(this.chosen);
    // Calls of the shadow maps are counted apart from those of the eyes.
    const { shadowMap, info } = game.renderer as THREE.WebGLRenderer & { shadowMap: { render: (...a: unknown[]) => void } }, render = shadowMap.render;
    shadowMap.render = (...a: unknown[]) => { render.apply(shadowMap, a); this.shade = { calls: info.render.calls, triangles: info.render.triangles }; };
    // First of all who hear of it: main.ts opens the dialog, which asks what to say.
    game.renderer.domElement.addEventListener('webglcontextlost', () => this.lose(), { capture: true }); onLost(() => this.lost && { words: hopeless(this.memory) ? TWICE : ONCE, link: hopeless(this.memory) ? this.way() : null });
    game.renderer.domElement.addEventListener('webglcontextlost', () => { void this.session?.end().catch(() => {}); });
    door.pressed = () => void this.enter();
  }

  // ---------- The page and the session ----------
  private say(words: string) { this.door.say(words); }

  private remember(m: Memory) { if (HELD) return; this.memory = m; try { localStorage.setItem(REACHED, JSON.stringify(m)); } catch { /* private window: lasts for this visit */ } }
  /** The graphics card gave up during a session. Counted at once, since the page is dead and may be closed: the next start is a new load, and a lighter one. */
  private lose() {
    const of = this.session ? { memory: this.memory, level: this.level, at: this.at } : this.just && performance.now() < this.just.until ? this.just : null; if (HELD || this.lost || !of) return;
    this.lost = { at: of.at }; this.remember(fell(of.memory, of.level + 1, Date.now())); lighter();
  }
  /** While `session` is still known: it is over, or could not be begun. True if the picture is lost already; the event that tells of it may come later, and so may the loss. */
  private over() {
    const dead = this.game.renderer.getContext().isContextLost(); if (dead) this.lose(); else if (this.session) this.just = { memory: this.memory, level: this.level, at: this.at, until: performance.now() + LATE * 1000 };
    return dead;
  }
  private get at(): Spot | undefined { const { position: { x, z }, heading: h } = this.game.bike; return this.on ? { x, z, h } : undefined; }
  /** The highest level allowed after a loss, from 0. */
  private get top() { return (this.memory.top ?? MOST) - 1; }
  /** Into the game without glasses. */
  private way() {
    const a = document.createElement('a'); a.href = flat(location.href, this.lost?.at); a.textContent = 'Ohne Brille fahren';
    a.style.cssText = 'display:inline-block;font:700 20px system-ui;padding:.7em 1.4em;border-radius:12px;background:#c4252d;color:#fff;text-decoration:none'; return a;
  }

  // ---------- The shaders ----------
  // There are two sets: with shadows and street lights, which the page and the richer levels take, and without. On a headset one of them takes ten seconds. So there is only one before the button
  // works, that of the level the headset will begin with, and the page is drawn with it too; the other one follows beside the page. No change of level may need a shader that is not there.
  /** Asked early, the answer takes a moment. */
  private asked = (async () => { try { return await navigator.xr?.isSessionSupported('immersive-vr') ?? false; } catch { return false; /* forbidden by a frame around the page */ } })();
  /** Where nobody can put on glasses, the page is as always. */
  async dress() {
    const { levels } = this; this.able = await this.asked && !hopeless(this.memory); levels.built[!this.able || rich(this.level) ? 'rich' : 'plain'] = true; levels.lights(true);
  }
  /** Both sets are there: every level can be shown as it is meant. */
  get whole() { const { rich, plain } = this.levels.built; return rich && plain; }

  /** Does something with the lights of one set and seen from the saddle, as in the headset. Pictures of the page may come afterwards: they find everything as it was. */
  private as<T>(rich: boolean, work: () => T): T {
    const { game: { renderer, bike }, levels } = this, first = bike['first'], target = renderer.getRenderTarget(), was = levels.counted; bike.firstPerson(true, true); levels.count(rich); renderer.setRenderTarget(null);
    try { return work(); } finally { levels.count(was); renderer.setRenderTarget(target); bike.firstPerson(first); }
  }
  /**
   * The sets that are there, for all that stands there now. Otherwise the first picture or a change of level would stop the headset.
   * `session`: the one that is being started, null before the first. When it has ended, the rest is left out.
   */
  private async shaders(session: XRSession | null = null) {
    const { game: { renderer, scene }, levels, camera } = this, { rich, plain } = levels.built;
    const build = (lit: boolean, shadows: boolean) => this.as(lit, () => { const ready = linked(renderer, renderer.compileAsync(scene, camera!)); if (shadows) { levels.count(true); levels.casters(); } return ready; });
    if (plain) { await build(false, rich); if (this.session !== session) return; } if (rich) await build(true, !plain);
  }
  /** The other set, a few shaders at a time, for as long as no session is being started or runs. Then the page has its lights, whatever it had before. */
  private async others() {
    if (this.working || this.whole) return; this.working = true; try { await this.follow(); } finally { this.working = false; }
  }
  private working = false;
  private async follow() {
    const { game: { renderer, scene }, levels, camera, door } = this, other = levels.built.rich ? 'plain' : 'rich', gone = () => !!this.lost || renderer.getContext().isContextLost();
    const free = async () => {
      while (!gone() && (this.session || !door.works || renderer.xr.isPresenting)) await new Promise(go => { setTimeout(go, 200); });
      return !gone() && !(other === 'plain' && door.box.hidden); // who rides without glasses needs no other levels
    };
    await trickled(renderer, scene, camera!, work => this.as(other === 'rich', work), free, () => {
      this.as(false, () => { renderer.compile(new THREE.Group(), camera!, scene); levels.count(true); levels.casters(); }); levels.built[other] = true; levels.lights(true);
    });
  }

  async prepare(camera: THREE.PerspectiveCamera) {
    this.camera = camera; if (hopeless(this.memory)) { this.door.button.hidden = true; this.say(TWICE); this.door.box.append(this.way()); return; } // no shaders for glasses either
    blocks(this.game.fronts); if (this.able) await this.shaders();
    if (this.able) { try { this.settings.prepare(); } catch { /* it only saves time later; thrown on, it would tell the visitor that Olten could not be loaded */ } if (device.kind === 'safe') this.say('Vor Kurzem ging das Bild verloren. Das Spiel ist darum bis morgen einfacher.'); } else if (!params.has('vr')) this.door.box.hidden = true; /* nobody asked for it */ else { this.door.button.hidden = true; this.say('Dieser Browser kann keine 3D-Brille ansteuern. Bitte öffne diese Seite im Browser der Meta Quest.\nOhne Brille geht es mit «Losfahren» wie gewohnt.'); }
  }

  private able = false; private stays = false;
  /** `riding`: the ride without glasses begins now, for somebody who has pressed its button before this one worked. That was no choice against the glasses, so the way to them stays. */
  offer(riding: boolean) { if (!this.able) return; this.stays = riding; this.door.open(); this.others().catch((e: unknown) => { fault('other shaders: ' + String(e)); }); }

  private async enter() {
    if (this.session || !this.door.works) return;
    const { bike } = this.game, walks = () => { if (bike.parked) this.say('Bitte zuerst aufs Velo steigen.'); return bike.parked; }; if (walks()) return; // whoever got off after a ride
    this.door.shut(); const { xr } = this.game.renderer;
    // The session may end while something here is waited for, and another one may be asked for at once: then this start has nothing left to do.
    let session: XRSession | null = null;
    try {
      const mine = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['layers'] }); session = this.session = mine;
      mine.addEventListener('end', () => this.leave(), { once: true });
      // Without pictures nobody asks `paused`: the noise has to stop here.
      mine.addEventListener('visibilitychange', () => { if (mine.visibilityState !== 'visible') { this.waited = true; this.game.quiet(); } });
      if (params.get('layers') === '0' && typeof XRWebGLBinding !== 'undefined') delete (XRWebGLBinding.prototype as unknown as Record<string, unknown>).createProjectionLayer;
      // For what has come since the page was loaded. First what is still to come of the distance: it has shaders of its own, and would need them in the middle of the ride.
      await inSlices(this.game.ground.far.hurry()); if (this.session !== session) return; await this.shaders(mine); if (this.session !== session) return;
      if (bike.parked) { await session.end().catch(() => {}); walks(); return; } // got off while the headset was asking: nothing is drawn into it
      xr.enabled = true; xr.cameraAutoUpdate = false; xr.setReferenceSpaceType('local'); xr.setFramebufferScaleFactor(number('scale', 0.5, 1.5, 1));
      const wish = number('hz', 60, 120, 72), rates = (session as { supportedFrameRates?: Float32Array }).supportedFrameRates;
      await xr.setSession(session); if (this.session !== session) return; // taken off already
      // Not waited for: the answer may come only after the first pictures.
      if (rates && Array.from(rates).includes(wish)) void (session as unknown as { updateTargetFrameRate(hz: number): Promise<void> }).updateTargetFrameRate(wish).catch(() => {});
      xr.getReferenceSpace()?.addEventListener('reset', () => { this.view.ahead(2); this.again = 3; });
      if (bike.parked) { await session.end().catch(() => {}); walks(); return; } // and here, got off while the session was handed over
      this.begin();
    } catch (e) {
      if (this.session !== session) return;
      this.over(); this.session = null; void session?.end().catch(() => {}); this.door.open();
      this.say(`Die 3D-Brille liess sich nicht starten. Bitte nochmals versuchen oder die Seite neu laden.\n(${String(e)})`);
    }
  }

  private begin() {
    const { game: { switches: { hour, mist, muted }, bike }, camera } = this;
    this.note = this.stuck = this.measured = null; this.due = 0; this.game.notes(this.hear); this.board.mesh.visible = true; // before the start, which may have something to say
    this.before = { switches: { hour, mist, muted }, near: camera!.near, far: camera!.far, toss: bike.spring.most, end: this.game.start() }; bike.firstPerson(true, true); bike.spring.most = TOSS;
    this.say(''); this.door.box.hidden = true; this.waited = this.sprint = false; this.next = null; this.buttons.hush(); this.view.reset();
    this.on = this.ridden = true; this.crowd(); this.pace = new Pace(this.level, this.top, this.levels.limit); this.choose(this.pace.level); this.apply(this.chosen);
  }

  /** The headset was taken off or the session ended in some other way. Everything goes back to what it was; season and snow stay, as src/season.ts keeps them, and are chosen on the page from now on. */
  private leave() {
    // The end may come before the event that tells of a lost picture. Then the dialog says how to go on, and nothing here can be started any more.
    // Or the browser has given the picture back meanwhile: the page is dead all the same.
    const dead = this.over() || !!this.lost;
    this.session = null; this.door.label = 'Nochmals starten'; this.door.open(); this.door.box.hidden = dead; this.game.renderer.xr.enabled = false;
    setTimeout(() => dispatchEvent(new Event('resize'))); // three.js ends its part of the session after this one, and only then the page has its size; after a start that failed early even that is 0 x 0
    const { before, game, camera, pace } = this; if (!this.on || !before) return;
    if (pace.more && !HELD) this.level++; if (!dead) this.remember(ended(this.memory, this.level + 1, pace.rode));
    this.late(); this.keep(); this.on = false; this.settings.close();
    game.notes(null); this.board.mesh.visible = false; this.levels.undo(); this.view.uncover(); Object.assign(game.switches, before.switches); game.bike.spring.most = before.toss; before.end();
    Object.assign(camera!, { near: before.near, far: before.far });
  }

  // ---------- The board ----------
  /** A note of the page; one of 0 seconds takes it away before its time. */
  private hear = (title: string, text: string, seconds: number) => { if (!KEYS.includes(title)) this.note = seconds > 0 ? { title, text, left: seconds } : null; };

  /** Carried by the calm view, not by the bike. */
  private tell(dt: number) {
    const { board: { mesh }, view: { eye, heading }, game } = this, { bike } = game;
    mesh.position.set(eye.x + Math.sin(heading) * BOARD.ahead, eye.y - BOARD.below, eye.z + Math.cos(heading) * BOARD.ahead); mesh.rotation.set(BOARD.tilt, heading + Math.PI, 0, 'YXZ');
    // The menu needs its place, but nobody can work it without a controller.
    const ready = !!(this.pads.left || this.pads.right); mesh.visible = !this.menu || !ready; this.settings.group.visible = this.menu && ready;
    if (bike.isStuck) (this.stuck ??= new THREE.Vector3()).copy(bike.position); else if (this.stuck && this.stuck.distanceTo(bike.position) > STUCK.away) this.stuck = null;
    if ((this.due -= dt) > 0) return; this.due = REDRAW;
    const [found, all] = game.firs();
    this.board.show(lines({ act: this.stuck && STUCK.act, street: game.street(), speed: bike.speed, found, all, note: this.note, controllers: ready, lesson: this.lessons.now, info: this.measured }));
  }

  // ---------- Choices and levels ----------
  /** All settings as they are now. */
  get choices(): Choices { const { hour, mist, muted } = this.game.switches; return { ...DEFAULTS, ...this.chosen, ...current(), hour, mist, sound: !muted }; }
  /** Shows at once in the game, and is kept for the next start. */
  set(change: Partial<Choices>) { Object.assign(this.chosen, change); if (this.on) { this.apply(change); this.keep(); } }
  /** A choice of the menu that waited for a dark picture. */
  private late() { const { next } = this; this.next = null; if (next) this.set(next); }
  /** What a key has changed during the ride counts as chosen like the rest: the newer one wins. */
  private keep() {
    const { chosen, before, game: { switches: { hour, mist, muted } } } = this; if (!before) return; const was = before.switches; delete chosen.season; delete chosen.snow;
    if ('hour' in chosen || hour !== was.hour) chosen.hour = hour; if ('mist' in chosen || mist !== was.mist) chosen.mist = mist; if ('sound' in chosen || muted !== was.muted) chosen.sound = !muted;
    const text = JSON.stringify(chosen); if (text === this.stored) return; this.stored = text; try { localStorage.setItem(STORE, text); } catch { /* private window: lasts for this visit */ }
  }
  /** Only what is different: setting the sky anew takes time and a dark picture. */
  private apply(change: Partial<Choices>) {
    const { switches } = this.game, now = current(), { season = now.season, snow = now.snow, hour = switches.hour, mist = switches.mist, sound = !switches.muted } = change;
    if (season !== now.season || snow !== now.snow) setSeason(season, snow);
    if (hour !== switches.hour) switches.hour = hour; if (mist !== switches.mist) switches.mist = mist; if (sound === switches.muted) switches.muted = !sound;
    if ('traffic' in change || 'people' in change) this.crowd();
  }
  private crowd() { const { traffic, people } = this.choices; this.levels.chosen(CARS[traffic], PEOPLE[people]); }

  /** From 0. People, trees and shadows change at once: in a dark picture nobody sees them jump. */
  choose(level: number) { this.level = level = Math.min(level, this.levels.limit); if (!this.on) return; this.levels.apply(level); this.view.far = this.levels.sight || this.far; this.view.dim(); }
  /** The same for light and leaves, whoever changed them, unless they change slowly. */
  mood() { this.levels.mood(); if (this.on && !this.game.sky.gently) this.view.dim(); }

  // ---------- The menu ----------
  /** An own menu is open: the game waits. */
  get menu() { return this.settings.opened; }

  /** With the menu open the right controller works it, the left one only when it is alone. */
  private browse(dt: number) {
    const { settings, view, pads } = this; if (this.again > 0 && --this.again === 0) settings.open(view.rig, view.camera); // straight ahead was set anew: it comes along
    const side = pads.right ? 'right' : 'left'; if (side !== this.side) { this.side = side; this.buttons.hush(); settings.hush(); } // what the other one holds was not meant for the menu
    const blind = view.numbers.dark === 1; if (blind) settings.hush(); // nobody sees what a pull in the dark would hit
    const w = this.buttons.read({ left: null, right: pads[side] }, dt, true); if (w.menu) { this.shut(); return; }
    const place = settings.work(pads[side], dt); if (place) { this.shut(); this.go(...place); return; } if (!w.hop || blind) return;
    const cell = settings.choose(); if (!cell) return;
    // The glasses show the last picture until a new one is ready, and new shaders take their time: that picture has to be a dark one already.
    if (cell.set && !cell.on && DARK.includes(cell.group!)) { this.next = cell.set; view.dim(); } else if (cell.set) this.set(cell.set);
    if (cell.deed === 'close') this.shut(); else if (cell.deed === 'road') { this.shut(); this.back(); } else if (cell.deed === 'leave') { const { session } = this; setTimeout(() => { void session?.end().catch(() => {}); }); } // after the picture: three.js still asks its frame for more, which throws once the session is over
  }
  private shut() { this.settings.close(); this.waited = true; }
  /** To the street. Where the way is near, the jump is too small to be taken for one: dark all the same. */
  private back() { this.stuck = null; this.game.road(); this.view.dim(); }
  /** To the street nearest to a place on the map; the view stays dark while the town there is being fetched. */
  private go(x: number, z: number) { this.stuck = null; this.game.map.jump(x, z); this.view.dim(); }

  /** The ray of the controller that works the menu, in the world. three.js knows it only from events that not every browser sends. */
  private aim(): THREE.Ray | null {
    const { side, game: { renderer: { xr } } } = this, space = xr.getReferenceSpace(); if (!space || this.session?.visibilityState !== 'visible') return null;
    for (const { handedness, gamepad, targetRaySpace } of this.session.inputSources) if (handedness === side && gamepad) {
      const pose = xr.getFrame().getPose(targetRaySpace, space); if (!pose) return null;
      return new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1)).applyMatrix4(new THREE.Matrix4().fromArray(pose.transform.matrix).premultiply(this.view.rig.matrixWorld));
    }
    return null;
  }

  // ---------- Every picture ----------
  get paused() { return this.on && (this.menu || this.session?.visibilityState !== 'visible'); }

  poll(dt: number) {
    this.hop = false; this.turn = 0; if (!this.on) return; this.late();
    const hand = (side: XRHandedness): Hand | null => {
      for (const { handedness, gamepad: g } of this.session?.inputSources ?? []) if (handedness === side && g?.mapping === 'xr-standard') { const down = (i: number) => g.buttons[i]?.pressed ?? false; return { x: g.axes[2] ?? 0, y: g.axes[3] ?? 0, trigger: down(0), low: down(4), high: down(5) }; }
      return null;
    };
    this.pads = { left: hand('left'), right: hand('right') };
    if (this.session?.visibilityState !== 'visible') { this.waited = true; return; }
    if (this.waited) { this.waited = this.sprint = false; this.buttons.hush(); this.settings.hush(); } // what is held on the way back was not meant for the ride, nor for the menu
    if (this.menu) { this.browse(dt); return; }
    const w = this.buttons.read(this.pads, dt, this.choices.look === 'smooth'); this.hop = w.hop; this.turn = w.turn;
    if (w.act && this.stuck) this.back();
    const r = ride(this.pads.left, false); this.lessons.update(dt, { rode: !!(r.pedal || r.brake || r.steer), looked: w.turn !== 0, opened: w.menu });
    if (this.note && (this.note.left -= dt) <= 0) this.note = null;
    if (w.bell) this.game.bell(); if (w.ahead) this.view.ahead();
    if (w.menu) { this.waited = true; this.again = 0; this.settings.open(this.view.rig, this.view.camera); }
  }

  /** Adds the left stick to keyboard and thumbs. */
  controls(c: Controls): Controls {
    if (!this.on) return c; const r = ride(this.pads.left, this.sprint); this.sprint = r.sprint;
    return { ...c, pedal: Math.max(c.pedal, r.pedal), brake: Math.max(c.brake, r.brake), steer: THREE.MathUtils.clamp(c.steer + r.steer, -1, 1), sprint: c.sprint || r.sprint, hop: c.hop || this.hop, hold: c.hold || !!this.pads.right?.trigger };
  }

  head(camera: THREE.PerspectiveCamera, dt: number) {
    const { view, game: { bike }, choices } = this; if (!this.on) { view.camera.position.copy(camera.position); return; } // the snow asks for it, without glasses as well
    bike.shake = bike.swing = 0; bike.showArms(true); // whatever the eyes of the page have just done
    view.place(bike, this.turn, this.paused ? { ...choices, edge: 0 } : choices, dt); view.frame(camera); this.tell(dt); if (this.menu) this.settings.point(this.aim());
  }

  draw(camera: THREE.PerspectiveCamera) {
    const { renderer, scene } = this.game, { render } = renderer.info, eyes = (renderer.xr.getCamera() as THREE.ArrayCamera).cameras.length; if (!eyes) return;
    this.levels.frame(camera.position); this.shade = { calls: 0, triangles: 0 }; renderer.render(scene, camera); // into the target that three.js chose for the headset
    const { calls, triangles } = this.shade; this.info = { calls: Math.round((render.calls - calls) / eyes), triangles: Math.round((render.triangles - triangles) / eyes), shadow: calls, shadowTriangles: triangles };
  }

  tick(real: number): boolean {
    if (!this.on) { if (!this.ridden && !this.stays && !this.session && !document.body.classList.contains('intro')) this.door.box.hidden = true; return this.working; } // rides without glasses; while shaders are made, the pictures say nothing about the page
    const { pace } = this; if (!pace.frame(real, !this.paused && !document.body.classList.contains('away'))) return true; // away: a part of the town is still being fetched
    const { more } = pace, level = HELD ? this.level : pace.second(pace.rate, this.choices.picture), changed = level !== this.level; if (changed) this.choose(level); if (changed || pace.more && !more) this.remember({ ...this.memory, level: level + (pace.more ? 2 : 1) });
    // Numbers of pictures only for whoever asks with ?info.
    if (params.has('info')) { const { calls, triangles } = this.info; this.measured = `${Math.round(pace.rate)}/s, Stufe ${this.level + 1}, ${calls} Aufrufe, ${(triangles / 1e6).toFixed(2).replace('.', ',')} Mio.`; }
    this.levels.trim(); this.keep(); return true;
  }

  /** Numbers of the last picture, for tests. */
  get numbers() { const { view } = this; return { ...this.info, level: this.level + 1, turn: view.turn, rig: view.rig.matrixWorld.elements.slice(), view: view.numbers }; }
}
