/** Keyboard, gamepad and touch controls. Which of keyboard and touch was used last decides what is shown and what the texts speak of. */
import type { Controls } from './bike';

const TYPING = ['INPUT', 'TEXTAREA'];
const page = document.documentElement;
/** Class `touch` on the page: controls for the thumbs, texts without keys. */
export const touching = () => page.classList.contains('touch');
let changed: () => void = () => {};
export const onSwitch = (f: () => void) => { changed = f; };
const by = (touch: boolean) => { if (touching() !== touch) { page.classList.toggle('touch', touch); changed(); } };
page.classList.toggle('touch', matchMedia('(pointer: coarse)').matches);
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') by(true); }, true);
// On-screen keyboards and the volume keys of some phones send events without a code. A mouse alone changes nothing: it can press the touch controls, too.
addEventListener('keydown', e => { if (e.code && !/^(Audio|Media|Power)/.test(e.code)) by(false); }, true);
document.addEventListener('gesturestart', e => e.preventDefault()); // Safari's own way to zoom

const within = (el: Element, e: PointerEvent, more = 0) => { const r = el.getBoundingClientRect(); return e.clientX > r.left - more && e.clientX < r.right + more && e.clientY > r.top - more && e.clientY < r.bottom + more; };
/** No click, no magnifier, no zoom from this element; pointer events still come. */
const quiet = (el: Element) => el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
/** A button. Browsers send no click while another finger is down, so fingers are followed here; the click stays for mouse, keyboard and screen readers. */
export function press(el: HTMLElement, act: () => void) {
  let last = -1e9; quiet(el);
  el.addEventListener('pointerup', e => { if (e.pointerType === 'touch' && within(el, e, 8)) { last = performance.now(); act(); } });
  el.onclick = () => { if (performance.now() - last > 600) act(); };
}

/** Way of the thumb from the middle to the full lock and to the full brake, in pixels. */
const REACH = 54;
/** Way ahead, in pixels: where it begins, where all the strength is reached, where the sprint begins and ends again; no further than `most` from the middle. */
const AHEAD = { from: 10, full: 34, sprint: 64, calm: 52, most: 72 };
/** Way of the right thumb up or down from the middle of its pad, in pixels. */
const RISE = 56;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export class Input {
  private down = new Set<string>();
  /** Left thumb: where its pad has the middle, and how far it can be pulled back before the screen ends. */
  private thumb: { id: number; x: number; y: number; low: number } | null = null;
  private steer = 0; private pedal = 0; private brake = 0; private sprint = false; private look = -1;
  /** Right thumb, only with the jetpack: up 1, down -1. */
  private climb = 0;
  /** The space bar is still down from before the ride. */
  private stale = false;
  private hop = false; private high = -1; private rising = -1;
  private padHop = false; private padAct = false;
  private show: () => void = () => {};
  onKey: (code: string) => void = () => {};
  /** Any finger on the thumb controls. */
  onTouch: () => void = () => {};

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey || TYPING.includes((e.target as HTMLElement).tagName) || document.querySelector('dialog[open]')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space') { if (e.repeat && this.stale) return; this.stale = false; }
      if (!e.repeat) { if (e.code === 'Space') this.hop = true; this.onKey(e.code); }
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.release(); });
    this.thumbs();
    canvas.addEventListener('pointerdown', () => canvas.focus());
  }

  private thumbs() {
    const $ = (id: string) => document.getElementById(id)!, zone = $('steer'), stick = $('stick'), knob = $('knob'), pad = $('climb'), grip = $('grip'), hop = $('hop'), back = $('look');
    this.show = () => {
      if (!this.thumb) { stick.style.transform = knob.style.transform = ''; this.steer = this.pedal = this.brake = 0; this.sprint = false; }
      if (this.rising < 0) { grip.style.transform = ''; this.climb = 0; }
      stick.classList.toggle('on', this.thumb !== null); stick.classList.toggle('fast', this.sprint); stick.classList.toggle('stop', this.brake > 0); pad.classList.toggle('on', this.rising >= 0);
      page.classList.toggle('back', this.look >= 0);
    };
    // Left thumb, all four directions: the pad comes to where it lands and follows when it goes too far, so that the way back is always short.
    const move = (e: PointerEvent) => {
      const t = this.thumb!; t.x = clamp(t.x, e.clientX - REACH, e.clientX + REACH); t.y = clamp(t.y, e.clientY - t.low, e.clientY + AHEAD.most);
      const dx = e.clientX - t.x, up = t.y - e.clientY, x = Math.abs(dx) / REACH, dead = 0.05 + 0.1 * Math.min(1, Math.abs(up) / REACH); // nobody pushes quite straight ahead
      this.steer = Math.sign(dx) * (Math.max(0, x - dead) / (1 - dead)) ** 1.35;
      this.pedal = up > AHEAD.from ? clamp(0.3 + 0.7 * (up - AHEAD.from) / (AHEAD.full - AHEAD.from), 0.3, 1) : 0;
      this.brake = -up > Math.max(12, Math.abs(dx) * 0.4) ? clamp((-up - 10) / (t.low - 10), 0.25, 1) : 0; // a thumb that steers sideways sinks a little
      this.sprint = up > (this.sprint ? AHEAD.calm : AHEAD.sprint);
      knob.style.transform = `translate(${dx}px, ${-up}px)`; this.show();
    };
    zone.onpointerdown = e => {
      if (this.thumb) return; this.onTouch(); zone.setPointerCapture(e.pointerId); this.thumb = { id: e.pointerId, x: e.clientX, y: e.clientY, low: clamp(innerHeight - e.clientY - 10, 26, REACH) };
      stick.style.transform = ''; const r = stick.getBoundingClientRect(), z = zone.getBoundingClientRect();
      stick.style.transform = `translate(${clamp(e.clientX, z.left + r.width / 2 + 4, z.right - r.width / 2) - r.left - r.width / 2}px, ${clamp(e.clientY, z.top + r.height / 2, z.bottom - r.height / 2 - 4) - r.top - r.height / 2}px)`;
      move(e);
    };
    zone.onpointermove = e => { if (this.thumb?.id === e.pointerId) move(e); };
    // Right thumb, up and down: this pad stays where it is, so a tap on its upper end climbs at once.
    const rise = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect(), v = clamp((r.top + r.height / 2 - e.clientY) / RISE, -1, 1), far = Math.abs(v);
      this.climb = far > 0.18 ? Math.sign(v) * (0.35 + 0.65 * (far - 0.18) / 0.82) : 0; grip.style.transform = `translateY(${-v * RISE}px)`; this.show();
    };
    pad.onpointerdown = e => { if (this.rising >= 0) return; this.onTouch(); pad.setPointerCapture(e.pointerId); this.rising = e.pointerId; rise(e); };
    pad.onpointermove = e => { if (this.rising === e.pointerId) rise(e); };
    const lift = (e: PointerEvent) => {
      if (this.thumb?.id === e.pointerId) this.thumb = null; if (this.rising === e.pointerId) this.rising = -1; if (this.look === e.pointerId) this.look = -1;
      this.show();
    };
    back.onpointerdown = e => { back.setPointerCapture(e.pointerId); this.look = e.pointerId; this.show(); };
    for (const el of [zone, pad, back]) { quiet(el); el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift); el.addEventListener('lostpointercapture', lift); }
    hop.onpointerdown = e => { this.high = e.pointerId; this.onTouch(); this.hop = true; hop.classList.add('on'); }; quiet(hop);
    hop.onpointerup = hop.onpointerleave = hop.onpointercancel = () => { this.high = -1; hop.classList.remove('on'); };
    // Nothing stays pressed when the phone is turned, a call comes in or the page goes to the background.
    const all = () => this.release();
    document.addEventListener('visibilitychange', all); addEventListener('pagehide', all); matchMedia('(orientation: portrait)').addEventListener('change', all);
    for (const type of ['touchend', 'touchcancel'] as const) addEventListener(type, e => { if (!e.touches.length) all(); });
  }

  /** Lets go of everything the fingers hold; a finger that is still down has to be lifted first. */
  release() { this.high = this.rising = this.look = -1; this.thumb = null; this.show(); }

  /** The ride begins: what the space bar did before was meant for the first page. It counts again when it has been let go. */
  begin() { this.hop = false; this.stale = true; this.down.delete('Space'); }

  held(...codes: string[]) { return codes.some(c => this.down.has(c)); }
  /** Looking over the shoulder. */
  get back() { return this.held('KeyQ') || this.look >= 0; }

  read(): Controls {
    const pad = navigator.getGamepads?.().find(p => p?.connected), axis = pad && Math.abs(pad.axes[0]) > 0.12 ? pad.axes[0] : 0;
    const pushed = pad?.buttons[0]?.pressed ?? false;
    if (pushed && !this.padHop) this.hop = true;
    this.padHop = pushed; const act = pad?.buttons[3]?.pressed ?? false; if (act && !this.padAct) this.onKey('KeyE'); this.padAct = act;
    const c: Controls = {
      pedal: Math.max(this.held('KeyW', 'ArrowUp') ? 1 : this.pedal, pad?.buttons[7]?.value ?? 0),
      brake: Math.max(this.held('KeyS', 'ArrowDown') ? 1 : this.brake, pad?.buttons[6]?.value ?? 0),
      steer: Math.max(-1, Math.min(1, (this.held('KeyA', 'ArrowLeft') ? 1 : 0) - (this.held('KeyD', 'ArrowRight') ? 1 : 0) - this.steer - axis)),
      sprint: this.held('ShiftLeft', 'ShiftRight') || this.sprint || (pad?.buttons[1]?.pressed ?? false),
      hop: this.hop, climb: this.climb, level: this.brake > 0, hold: this.held('Space') || this.high >= 0 || pushed,
    };
    this.hop = false;
    return c;
  }
}
