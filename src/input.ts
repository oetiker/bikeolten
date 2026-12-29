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

/** Way of the thumb from the middle to the full lock, in pixels. */
const REACH = 54;
/** A tap: shorter than `tap` ms. Pressed again within `gap` ms it is a double tap. */
const TWICE = { tap: 280, gap: 320 };

export class Input {
  private down = new Set<string>();
  private steer = 0; private thumb: { id: number; middle: number } | null = null;
  /** Fingers on the two large buttons. */
  private feet = new Map<number, 'ride' | 'stop'>();
  private sprint = false; private look = -1; /** How far the left thumb is pushed upwards: climbing without the right one. */ private push = 0; private thumbY = 0; private began = 0; private ended = 0; private tapped = false;
  private hop = false; private high = -1;
  private padHop = false; private padAct = false;
  private show: () => void = () => {};
  onKey: (code: string) => void = () => {};
  /** Any finger on the thumb controls. */
  onTouch: () => void = () => {};

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey || TYPING.includes((e.target as HTMLElement).tagName) || document.querySelector('dialog[open]')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) { if (e.code === 'Space') this.hop = true; this.onKey(e.code); }
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.release(); });
    this.thumbs();
    canvas.addEventListener('pointerdown', () => canvas.focus());
  }

  private thumbs() {
    const $ = (id: string) => document.getElementById(id)!, zone = $('steer'), stick = $('stick'), knob = $('knob'), feet = $('feet'), ride = $('ride'), stop = $('stop'), hop = $('hop'), back = $('look');
    this.show = () => {
      const on = [...this.feet.values()], going = on.includes('ride'); if (!going) this.sprint = false;
      ride.classList.toggle('on', going); ride.classList.toggle('fast', this.sprint); stop.classList.toggle('on', on.includes('stop'));
      stick.classList.toggle('on', this.thumb !== null); if (!this.thumb) { stick.style.transform = knob.style.transform = ''; this.steer = 0; }
      page.classList.toggle('back', this.look >= 0);
    };
    // Left thumb: the pad comes to where it lands and follows when it goes further than the full lock, so that the way back is always short.
    const move = (e: PointerEvent) => {
      const t = this.thumb!, way = e.clientX - t.middle; if (Math.abs(way) > REACH) t.middle = e.clientX - Math.sign(way) * REACH;
      const x = Math.max(-1, Math.min(1, (e.clientX - t.middle) / REACH)); this.steer = Math.sign(x) * Math.max(0, Math.abs(x) - 0.05) ** 1.35 / 0.95 ** 1.35;
      knob.style.transform = `translateX(${x * (stick.clientWidth / 2 - 31)}px)`;
    };
    zone.onpointerdown = e => {
      if (this.thumb) return; this.onTouch(); zone.setPointerCapture(e.pointerId); this.thumb = { id: e.pointerId, middle: e.clientX }; this.thumbY = e.clientY; this.push = 0;
      stick.style.transform = ''; const r = stick.getBoundingClientRect(), z = zone.getBoundingClientRect(), hold = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      stick.style.transform = `translate(${hold(e.clientX, z.left + r.width / 2 + 4, z.right - r.width / 2) - r.left - r.width / 2}px, ${hold(e.clientY, z.top + r.height / 2, z.bottom - r.height / 2 - 4) - r.top - r.height / 2}px)`;
      move(e); this.show();
    };
    zone.onpointermove = e => { if (this.thumb?.id === e.pointerId) { move(e); this.push = (this.thumbY - e.clientY) / REACH; } };
    // Right thumb: whoever rolls from one button to the other changes over, whoever slides off keeps the button.
    const at = (e: PointerEvent) => within(ride, e) ? 'ride' : within(stop, e) ? 'stop' : undefined;
    feet.onpointerdown = e => {
      const on = at(e); if (!on) return; this.onTouch(); feet.setPointerCapture(e.pointerId); this.feet.set(e.pointerId, on);
      if (on === 'ride') { const now = performance.now(); this.sprint = this.tapped && now - this.ended < TWICE.gap; this.began = now; }
      this.show();
    };
    feet.onpointermove = e => { const was = this.feet.get(e.pointerId), on = was && at(e); if (on && on !== was) { this.feet.set(e.pointerId, on); this.tapped = false; this.show(); } };
    const lift = (e: PointerEvent) => {
      if (this.thumb?.id === e.pointerId) { this.thumb = null; this.push = 0; }
      if (this.feet.get(e.pointerId) === 'ride') { this.ended = performance.now(); this.tapped = !this.sprint && this.ended - this.began < TWICE.tap; }
      if (this.look === e.pointerId) this.look = -1;
      this.feet.delete(e.pointerId); this.show();
    };
    back.onpointerdown = e => { back.setPointerCapture(e.pointerId); this.look = e.pointerId; this.show(); };
    for (const el of [zone, feet, back]) { quiet(el); el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift); el.addEventListener('lostpointercapture', lift); }
    hop.onpointerdown = e => { this.high = e.pointerId; this.onTouch(); this.hop = true; hop.classList.add('on'); }; quiet(hop);
    hop.onpointerup = hop.onpointerleave = hop.onpointercancel = () => { this.high = -1; this.push = 0; hop.classList.remove('on'); };
    // Nothing stays pressed when the phone is turned, a call comes in or the page goes to the background.
    const all = () => this.release();
    document.addEventListener('visibilitychange', all); addEventListener('pagehide', all); matchMedia('(orientation: portrait)').addEventListener('change', all);
    for (const type of ['touchend', 'touchcancel'] as const) addEventListener(type, e => { if (!e.touches.length) all(); });
  }

  /** Lets go of everything the fingers hold; a finger that is still down has to be lifted first. */
  release() { this.high = -1; this.push = 0; if (!this.thumb && !this.feet.size && this.look < 0) return; this.thumb = null; this.feet.clear(); this.look = -1; this.tapped = false; this.show(); }

  held(...codes: string[]) { return codes.some(c => this.down.has(c)); }
  /** Looking over the shoulder. */
  get back() { return this.held('KeyQ') || this.look >= 0; }

  read(): Controls {
    const pad = navigator.getGamepads?.().find(p => p?.connected), axis = pad && Math.abs(pad.axes[0]) > 0.12 ? pad.axes[0] : 0;
    const pushed = pad?.buttons[0]?.pressed ?? false, feet = [...this.feet.values()];
    if (pushed && !this.padHop) this.hop = true;
    this.padHop = pushed; const act = pad?.buttons[3]?.pressed ?? false; if (act && !this.padAct) this.onKey('KeyE'); this.padAct = act;
    const c: Controls = {
      pedal: Math.max(this.held('KeyW', 'ArrowUp') || feet.includes('ride') ? 1 : 0, pad?.buttons[7]?.value ?? 0),
      brake: Math.max(this.held('KeyS', 'ArrowDown') || feet.includes('stop') ? 1 : 0, pad?.buttons[6]?.value ?? 0),
      steer: Math.max(-1, Math.min(1, (this.held('KeyA', 'ArrowLeft') ? 1 : 0) - (this.held('KeyD', 'ArrowRight') ? 1 : 0) - this.steer - axis)),
      sprint: this.held('ShiftLeft', 'ShiftRight') || this.sprint || (pad?.buttons[1]?.pressed ?? false),
      hop: this.hop, lift: this.push > 0.5, hold: this.held('Space') || this.high >= 0 || pushed,
    };
    this.hop = false;
    return c;
  }
}
