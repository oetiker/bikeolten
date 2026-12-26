import type { Controls } from './bike';

const TYPING = ['INPUT', 'TEXTAREA'];

export class Input {
  private down = new Set<string>();
  private touch = { x: 0, y: 0, stop: false };
  private hop = false;
  private padHop = false;
  onKey: (code: string) => void = () => {};

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey || TYPING.includes((e.target as HTMLElement).tagName) || document.querySelector('dialog[open]')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) { if (e.code === 'Space') this.hop = true; this.onKey(e.code); }
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    const stick = document.getElementById('stick')!, knob = stick.firstElementChild as HTMLElement;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y));
      this.touch.x = x / l; this.touch.y = y / l; knob.style.transform = `translate(${x / l * 42}px, ${y / l * 42}px)`;
    };
    stick.onpointerdown = e => { stick.setPointerCapture(e.pointerId); move(e); };
    stick.onpointermove = e => { if (stick.hasPointerCapture(e.pointerId)) move(e); };
    stick.onpointerup = stick.onpointercancel = () => { this.touch.x = this.touch.y = 0; knob.style.transform = ''; };
    document.getElementById('hop')!.onpointerdown = () => { this.hop = true; };
    const stop = document.getElementById('stop')!;
    stop.onpointerdown = () => { this.touch.stop = true; }; stop.onpointerup = stop.onpointerleave = stop.onpointercancel = () => { this.touch.stop = false; };
    canvas.addEventListener('pointerdown', () => canvas.focus());
  }

  held(...codes: string[]) { return codes.some(c => this.down.has(c)); }

  read(): Controls {
    const pad = navigator.getGamepads?.().find(p => p?.connected), axis = pad && Math.abs(pad.axes[0]) > 0.12 ? pad.axes[0] : 0;
    const press = pad?.buttons[0]?.pressed ?? false;
    if (press && !this.padHop) this.hop = true;
    this.padHop = press;
    const c: Controls = {
      pedal: Math.max(this.held('KeyW', 'ArrowUp') ? 1 : 0, -this.touch.y, pad?.buttons[7]?.value ?? 0),
      brake: Math.max(this.held('KeyS', 'ArrowDown') || this.touch.stop ? 1 : 0, this.touch.y > 0.6 ? 1 : 0, pad?.buttons[6]?.value ?? 0),
      steer: Math.max(-1, Math.min(1, (this.held('KeyA', 'ArrowLeft') ? 1 : 0) - (this.held('KeyD', 'ArrowRight') ? 1 : 0) - this.touch.x - axis)),
      sprint: this.held('ShiftLeft', 'ShiftRight') || this.touch.y < -0.93 || (pad?.buttons[1]?.pressed ?? false),
      hop: this.hop,
    };
    this.hop = false;
    return c;
  }
}
