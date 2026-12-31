/** The eyes of the headset mode: where the head is in the world, how it follows the bike, and everything that makes the picture dark. */
import * as THREE from 'three';
import type { Bike } from '../bike';
import type { Choices } from './choices';

/** The eye in the frame of the bike, as in src/eyes.ts. */
const EYE = { up: 1.6, back: 0.4 };
/** Metres and radians in one picture beyond which it is a jump and no ride: aside, up or down, turned. */
const JUMP = { aside: 3, up: 2, turn: 0.5 };
/** Height of the eye: rate a second, how much it grows with every metre behind, most metres a second, most metres off. Without the last three the landing of a hop would be a knock. */
const RISE = { rate: 9, more: 20, most: 2.8, room: 0.3 };
/** The same for the heading: without `more` it would hang back by more than 10 degrees in a narrow curve. */
const SWING = { rate: 6, more: 40 };
/** The view that turns in steps: how far, and seconds to get dark and light again. */
const STEP = Math.PI / 6, SHUT = 0.08, OPEN = 0.12;
/** Seconds in which it gets light after a jump and after a change of the town. */
const ARRIVE = 0.6, BLINK = 0.3;
/** Seconds in the dark at most, after a jump, until the far trees and houses there have given way to the real ones: they would stand right before the eyes. */
const PATIENCE = 2;
/** The veil at the edge of the view, for the three choices. */
const EDGE = [0, 0.6, 1.1];

const { abs, min, max, sin, cos, exp, atan2, hypot } = Math;
const wrap = (a: number) => atan2(sin(a), cos(a));
/** The part of a gap that is closed in dt seconds; it never goes past. */
const ease = (gap: number, dt: number, { rate, more }: { rate: number; more: number }) => gap * (1 - exp(-dt * (rate + more * abs(gap))));

export class View {
  readonly rig = new THREE.Group();
  /** What both eyes see together, for whatever asks where the camera is. */
  readonly camera = new THREE.PerspectiveCamera();
  /** Heading of the view as far as it follows the bike, and what the right stick has added. */
  heading = 0; turn = 0;
  /** The place of the eye above the bike, in the world: where the head is when it looks as at the start. */
  readonly eye = new THREE.Vector3();
  /** Metres to the end of the world. */
  far: number;
  private probe: THREE.PerspectiveCamera; private centre = new THREE.Matrix4(); private wait = 0;
  private high = 0; private was: { x: number; y: number; z: number; h: number } | null = null;
  private dark = 0; private back = ARRIVE; private held = false; private late = 0; private steps = false; private tight = 0;
  private veil: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private black: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  /** `settled`: nothing far away is giving way to something near any more. */
  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, snow: THREE.Object3D, far: number, private settled: () => boolean) {
    this.far = far; this.probe = new THREE.PerspectiveCamera(62, 1, 0.15, far); this.rig.add(this.probe); this.rig.matrixAutoUpdate = false;
    const ring = (from: number, to: number) => { const g = new THREE.RingGeometry(from, to, 48, 6); g.deleteAttribute('normal'); g.deleteAttribute('uv'); return g; };
    // Given as directions from the eye, so both eyes see it in the same place, far away.
    const cover = (g: THREE.BufferGeometry, from: number, order: number) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: { from: { value: from }, much: { value: 0 } },
        vertexShader: 'varying float r; void main(){ r = length(position.xy); gl_Position = projectionMatrix * vec4(position.xy, -1., 1.); }',
        fragmentShader: 'uniform float from, much; varying float r; void main(){ gl_FragColor = vec4(0., 0., 0., much * smoothstep(from, from + .55, r)); }' }));
      m.frustumCulled = false; m.renderOrder = order; m.visible = false; scene.add(m); return m;
    };
    this.veil = cover(ring(0.45, 4), 2, 998); this.black = cover(new THREE.CircleGeometry(6, 8), -1, 999);
    // Flakes are placed around the eye they are drawn for, which puts them infinitely far away: they belong around the head.
    snow.traverse(o => {
      const m = (o as THREE.Mesh).material; if (!(m instanceof THREE.ShaderMaterial && m.vertexShader.includes('viewMatrix * vec4(q, 0.)'))) return;
      m.uniforms.head = { value: this.camera.position }; m.vertexShader = m.vertexShader.replace('uniform vec3 from;', 'uniform vec3 from, head;').replace('viewMatrix * vec4(q, 0.)', 'viewMatrix * vec4(q + head - cameraPosition, 0.)');
    });
  }

  private get eyes() { return (this.renderer.xr.getCamera() as THREE.ArrayCamera).cameras as THREE.PerspectiveCamera[]; }
  /** For tests. */
  get numbers() { return { heading: this.heading, y: this.high + EYE.up, dark: this.dark, edge: this.tight }; }
  /** Hides what lies over the picture, after the end. */
  uncover() { this.veil.visible = this.black.visible = false; }

  /** A new session: everything from the bike anew, out of the dark. */
  reset() { this.was = null; this.tight = 0; this.steps = false; this.centre.identity(); this.ahead(4); }
  /** Straight ahead is where the head looks some pictures from now, when its pose is certain; dark until then. three.js keeps the eyes of an earlier pose, of the last session too, and they would pass for a new one: where later pictures count, it makes its list anew with the next real one. */
  ahead(pictures = 1) { if (pictures > 1) this.eyes.length = 0; this.turn = 0; this.wait = pictures; if (this.was) this.heading = this.was.h; this.dim(this.was ? BLINK : ARRIVE); }
  /** The next picture is dark, and it gets light again. */
  dim(back = BLINK) { this.back = this.held ? max(this.back, back) : back; this.held = true; this.steps = false; this.dark = 1; }

  /** The rig takes place and heading of the bike, never its lean, slope or shaking. `turn`: radians the right stick asks for, left is positive. */
  place(bike: Bike, turn: number, choices: Pick<Choices, 'follow' | 'look' | 'edge'>, dt: number) {
    const { was, centre, eyes } = this, h = bike.heading, { x, y, z } = bike.position; this.turn = wrap(this.turn + turn);
    if (!was || hypot(x - was.x, z - was.z) > JUMP.aside || abs(y - was.y) > JUMP.up || abs(wrap(h - was.h)) > JUMP.turn) { this.high = y; this.heading = h; this.late = PATIENCE; this.dim(ARRIVE); }
    else if (document.body.classList.contains('away')) { this.late = PATIENCE; this.dim(ARRIVE); } // a part of the town is still being fetched
    else if (this.late > 0) { this.late = this.settled() ? 0 : this.late - dt; if (this.late > 0) this.held = true; }
    this.was = { x, y, z, h };
    const rise = RISE.most * dt; this.high = min(y + RISE.room, max(y - RISE.room, this.high + min(rise, max(-rise, ease(y - this.high, dt, RISE)))));

    if (this.wait > 0 && eyes.length && --this.wait === 0) {
      const m = eyes[0].matrix.elements, last = eyes[eyes.length - 1].matrix.elements;
      centre.makeRotationY(atan2(m[8], m[10])).setPosition((m[12] + last[12]) / 2, (m[13] + last[13]) / 2, (m[14] + last[14]) / 2).invert();
    } else if (this.wait > 0) this.held = true;

    const off = wrap(h - this.heading); let spin = choices.look === 'smooth' ? abs(turn) : 0;
    if (choices.follow === 'smooth') { const swing = ease(off, dt, SWING); this.heading += swing; spin += abs(swing); }
    this.shade(dt, off, choices.follow === 'steps');
    this.eye.set(x - sin(h) * EYE.back, this.high + EYE.up, z - cos(h) * EYE.back);
    this.rig.matrix.makeRotationY(this.heading + Math.PI + this.turn).setPosition(this.eye).multiply(centre); this.rig.updateMatrixWorld(true);

    // Comfort: the edge of the view darkens with speed and turning.
    const wish = EDGE[choices.edge] * min(1, abs(bike.speed) / 9 * 0.55 + (dt > 0 ? min(1, spin / dt / 0.9) * 0.6 : 0)); this.tight = wish || this.tight > 0.01 ? this.tight + (wish - this.tight) * (1 - exp(-dt * 3.5)) : 0;
    this.veil.visible = this.tight > 0.03; this.veil.material.uniforms.from.value = THREE.MathUtils.lerp(1.5, 0.55, this.tight); this.veil.material.uniforms.much.value = min(0.94, this.tight * 1.8);
  }

  private off = 0;
  /** How dark this picture is. In steps the view turns only in a dark one, which begins so early that the bike is never more than one step off. */
  private shade(dt: number, off: number, steps: boolean) {
    const fast = dt > 0 ? max(0, abs(off) - abs(this.off)) / dt : 0; this.off = off;
    if (this.held) { this.held = false; this.dark = 1; if (steps && abs(off) >= STEP / 2) this.step(off); return; }
    if (steps && abs(off) + fast * (SHUT + dt) >= STEP) this.steps = true;
    if (!this.steps) { this.dark = max(0, this.dark - dt / this.back); return; }
    this.dark = abs(off) >= STEP ? 1 : min(1, this.dark + dt / SHUT);
    if (this.dark === 1) { this.step(off); this.steps = false; this.back = OPEN; }
  }
  private step(off: number) { this.heading += Math.sign(off) * STEP; this.off = wrap(off - Math.sign(off) * STEP); }

  /** The cameras of both eyes, and `camera` as one around them: three.js takes the left eye alone for shadows, and the right one would see their end. */
  frame(camera: THREE.PerspectiveCamera) {
    this.black.visible = this.dark > 0; this.black.material.uniforms.much.value = this.dark;
    const { renderer: { xr }, probe, eyes } = this, all = xr.getCamera() as THREE.ArrayCamera; if (!eyes.length) return; // not found yet
    probe.far = this.far; xr.updateCamera(probe);
    let left = 0, right = 0, top = 0, low = 0; const mid = all.position.set(0, 0, 0);
    for (const e of eyes) { const m = e.projectionMatrix.elements; left = min(left, (m[8] - 1) / m[0]); right = max(right, (m[8] + 1) / m[0]); top = max(top, (m[9] + 1) / m[5]); low = min(low, (m[9] - 1) / m[5]); e.matrixWorld.decompose(e.position, e.quaternion, e.scale); mid.addScaledVector(e.position, 1 / eyes.length); }
    all.quaternion.copy(eyes[0].quaternion); const half = eyes.length > 1 ? eyes[0].position.distanceTo(eyes[1].position) / 2 : 0;
    camera.position.copy(mid); all.translateZ(half / max(0.3, min(-left, right))); all.scale.set(1, 1, 1); all.matrixWorld.compose(all.position, all.quaternion, all.scale); all.matrixWorldInverse.copy(all.matrixWorld).invert();
    const n = probe.near; all.projectionMatrix.makePerspective(left * n, right * n, top * n, low * n, n, probe.far); all.projectionMatrixInverse.copy(all.projectionMatrix).invert();
    camera.quaternion.copy(all.quaternion); camera.near = n; camera.far = probe.far; camera.updateMatrixWorld(); camera.projectionMatrix.copy(all.projectionMatrix); camera.projectionMatrixInverse.copy(all.projectionMatrixInverse);
    this.camera.copy(camera, false);
  }
}
