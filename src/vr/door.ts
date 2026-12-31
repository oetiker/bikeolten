/**
 * The way into the glasses on the page: a box with the button, and what there is to say. It is there from the first moment, as building the town takes a while, and says itself whether it works yet:
 * a red button that does nothing is taken for a broken one. A press cannot be kept for later, because a browser lets a session begin only right after one.
 */
const WAIT = '3D-Brille wird vorbereitet …', BEGIN = 'Einen Moment …';

export class Door {
  readonly box = document.createElement('section'); readonly button = document.createElement('button'); private text = document.createElement('pre');
  /** What the button says when it works. */
  label = '3D-Brille starten';

  /** `asked`: the address asks for glasses. Without that the box is shown only where the browser has some. */
  constructor(asked: boolean, private press: () => void = () => {}) {
    const { box, button, text } = this; box.id = 'headset'; button.setAttribute('aria-live', 'polite'); button.onclick = () => this.press(); text.hidden = true; this.shut(WAIT); box.append(text, button);
    if (!asked) { box.hidden = true; navigator.xr?.isSessionSupported('immersive-vr').then(yes => { box.hidden = !yes; }, () => {}); }
    document.body.append(box);
  }

  set pressed(f: () => void) { this.press = f; }
  get works() { return !this.button.disabled; }
  open() { this.button.disabled = false; this.button.textContent = this.label; }
  shut(words = BEGIN) { this.button.disabled = true; this.button.textContent = words; }
  say(words: string) { this.text.hidden = !words; this.text.textContent = words; }
}
