/**
 * The first page over the picture, from the moment the program runs: its button waits for the first picture of the table (src/prologue.ts) or, without a table, for the game.
 * It can be pressed long before there is anything to ride through; then it says so, and whoever asks `pressed` begins the ride later.
 */
const go = () => document.getElementById('go') as HTMLButtonElement;

export class Cover {
  /** Somebody wants to ride. Pressing again changes nothing. */
  pressed = false;
  private open = false; private done = false;

  /** `onPress`: inside the click or the key itself, the only moment in which a browser lets a sound begin. */
  constructor(private onPress: () => void) { go().onclick = this.press; addEventListener('keydown', this.key); }

  private press = () => {
    if (!this.open || this.pressed || this.done) return;
    this.pressed = true; this.onPress();
    // Not for whoever is on the way already: the page fades with the words it has.
    if (!this.done) { go().textContent = 'Gleich geht es los'; go().setAttribute('aria-disabled', 'true'); }
  };

  /** Enter and the space bar do it from anywhere, but for links and other buttons, which mean something else. The key is used up then: in the game the space bar hops. */
  private key = (e: KeyboardEvent) => {
    if (!this.open || !['Enter', 'Space'].includes(e.code) || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || e.target instanceof Element && e.target.closest('a, button:not(#go)')) return;
    e.preventDefault(); e.stopImmediatePropagation(); this.press();
  };

  /** There is something to see: the button can be pressed. Said again when the game is ready, for whoever had no table. */
  offer() { if (this.open || this.done) return; this.open = true; go().disabled = false; go().textContent = 'Losfahren'; }

  /** There will be no ride. */
  failed(text: string) { this.done = true; this.open = false; go().removeAttribute('aria-disabled'); go().disabled = true; go().textContent = text; }

  /** The ride begins: the page goes, and its keys belong to the game. */
  over() { this.done = true; removeEventListener('keydown', this.key); document.body.classList.remove('intro'); }
}
