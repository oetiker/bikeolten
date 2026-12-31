// Stand-in for a headset: two views side by side on the canvas of the page, driven step by step.
// Somebody in a hurry presses the button of the headset as soon as it lets them, which must not be before the game is ready: `EARLY` counts.
window.EARLY = 0; { const hurry = setInterval(() => { if (document.body?.classList.contains('ready')) return clearInterval(hurry); const b = document.querySelector('#headset button'); if (b && !b.disabled && !b.hidden) { window.EARLY++; b.click(); } }, 1); }
(() => {
  const rad = Math.PI / 180, T = d => Math.tan(d * rad), W = 840, H = 880;
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const move = (x, y, z) => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]);
  const ry = a => { const s = Math.sin(a), c = Math.cos(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); };
  const rx = a => { const s = Math.sin(a), c = Math.cos(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); };
  const rz = a => { const s = Math.sin(a), c = Math.cos(a); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); };
  // A transform as WebXR gives it: the matrix, and the same as a place and a turn (yaw, then pitch, then roll, in degrees).
  const turn = (yaw, pitch = 0, roll = 0) => { const h = a => [Math.sin(a * rad / 2), Math.cos(a * rad / 2)], [sy, cy] = h(yaw), [sx, cx] = h(pitch), [sz, cz] = h(roll), x = cy * sx, y = sy * cx, z = -sy * sx, w = cy * cx; return { x: x * cz + y * sz, y: y * cz - x * sz, z: z * cz + w * sz, w: w * cz - z * sz }; };
  const transform = (matrix, orientation) => ({ matrix, orientation, position: { x: matrix[12], y: matrix[13], z: matrix[14], w: 1 } });
  const pad = () => ({ mapping: 'xr-standard', connected: true, buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] });
  const xr = window.XR = { head: { x: 0.3, y: 0.1, z: -0.2, yaw: 40, pitch: 0, roll: 0 }, left: pad(), right: pad(), session: null, time: 0, near: 0.1, far: 1000, supported: true, fail: false, lost: false };
  // The hands: where the controller points from, in the space of the session like the head (metres, degrees, forward is -z). At the start below and ahead of the head.
  const hand = side => ({ x: xr.head.x + side * 0.2, y: xr.head.y - 0.4, z: xr.head.z - 0.3, yaw: 0, pitch: 0 });
  xr.left.pose = hand(-1); xr.right.pose = hand(1);
  const source = (side, bare) => ({ handedness: side, targetRayMode: 'tracked-pointer', targetRaySpace: {}, ...bare ? { hand: new Map() } : { gamepad: xr[side] } });
  const all = { left: [source('left')], right: [source('right')], hands: [source('left', true), source('right', true)] };
  let sources; (xr.sources = (...names) => { sources = names.flatMap(n => all[n]); })('left', 'right');
  /** 'visible', 'visible-blurred' (a menu lies over the picture) or 'hidden' (no pictures at all). */
  xr.hide = state => { const s = xr.session; if (!s) return; s.visibilityState = state; s.dispatchEvent(new Event('visibilitychange')); };
  const aim = space => { const s = sources.find(o => o.targetRaySpace === space); if (!s) return null; const p = xr[s.handedness].pose; if (!p) return null; return { transform: transform(mul(mul(move(p.x, p.y, p.z), ry(p.yaw * rad)), rx(p.pitch * rad)), turn(p.yaw, p.pitch)) }; };
  // Quest 3, about: 54 degrees outwards, 40 inwards, 44 up, 55 down.
  const lens = eye => { const l = -T(eye ? 40 : 54), r = T(eye ? 54 : 40), t = T(44), b = -T(55), n = xr.near, f = xr.far; return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, (r + l) / (r - l), (t + b) / (t - b), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]); };
  class Session extends EventTarget {
    constructor() { super(); this.visibilityState = 'visible'; this.frameRate = 72; this.supportedFrameRates = new Float32Array([72, 90, 120]); this.enabledFeatures = []; this.renderState = {}; }
    get inputSources() { return sources; }
    async updateTargetFrameRate(r) { this.frameRate = r; }
    updateRenderState(s) { if (s.baseLayer) this.layer = s.baseLayer; if (s.depthNear) xr.near = s.depthNear; if (s.depthFar) xr.far = s.depthFar; }
    async requestReferenceSpace(type) { this.space = new EventTarget(); this.space.type = type; return this.space; }
    requestAnimationFrame(f) { this.next = f; return 1; } cancelAnimationFrame() { this.next = null; }
    async end() { if (this.over) return; this.over = true; xr.session = null; this.dispatchEvent(new Event('end')); }
  }
  // A real headset waits for its pictures. Here nobody does: after hundreds in a row the graphics process of Chrome gives up, the picture is lost and the session over, and whatever is checked then looks
  // like a game that takes no buttons any more. So one pixel is read back now and then, which waits for all that was drawn.
  let due = 36; const px = new Uint8Array(4), wait = () => { if (--due) return; due = 36; const gl = document.getElementById('view')?.getContext('webgl2'); gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  /** Draws n pictures, dt seconds apart. While the session is hidden time passes but nothing is drawn. */
  xr.step = (n = 1, dt = 1 / 72) => { for (let i = 0; i < n; i++) { const s = xr.session, f = s?.next; if (!f) return false; wait(); xr.time = Math.max(xr.time + dt * 1000, 0); if (s.visibilityState === 'hidden') continue; s.next = null; f(xr.time, { session: s, get detectedPlanes() { if (s.over) throw new DOMException('XRFrame access outside the callback that produced it', 'InvalidStateError'); return undefined; }, getPose: aim, getViewerPose: () => {
    if (xr.lost) return null; const h = xr.head, m = mul(mul(mul(mul(move(h.x, h.y, h.z), ry(h.yaw * rad)), rx(h.pitch * rad)), rz(h.roll * rad)), move(0, 0, 0));
    const q = turn(h.yaw, h.pitch, h.roll); return { transform: transform(m, q), views: [0, 1].map(e => ({ eye: e ? 'right' : 'left', projectionMatrix: lens(e), transform: transform(mul(m, move(e ? 0.032 : -0.032, 0, 0)), q) })) }; } }); } return xr.session?.visibilityState !== 'hidden'; };
  window.XRWebGLLayer = class { constructor() { this.framebuffer = null; this.framebufferWidth = 2 * W; this.framebufferHeight = H; this.fixedFoveation = 0; } getViewport(v) { return { x: v.eye === 'right' ? W : 0, y: 0, width: W, height: H }; } };
  delete window.XRWebGLBinding; WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  Object.defineProperty(navigator, 'xr', { configurable: true, value: { isSessionSupported: async () => xr.supported, requestSession: async () => { if (xr.fail) throw new DOMException('refused', 'NotAllowedError'); xr.time = performance.now(); return xr.session = new Session(); } } });
})();
