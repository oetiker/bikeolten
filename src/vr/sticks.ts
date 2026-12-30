/** What the two controllers of the headset mean. x, y as the gamepad gives them: right and back are positive. */
export interface Pads { left: Hand | null; right: Hand | null }
export interface Hand { x: number; y: number; trigger: boolean; low: boolean; high: boolean } // low: X or A, high: Y or B
export interface Ride { pedal: number; brake: number; steer: number; sprint: boolean } // steer: left is positive, as in Controls
export interface Wishes { act: boolean; menu: boolean; bell: boolean; ahead: boolean; hop: boolean; turn: number } // turn: radians, left is positive

/** A stick at rest is not quite in the middle. */
const DEAD = 0.15;
export const dead = (v: number) => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - DEAD) / (1 - DEAD));
/** Beyond FLICK the right stick turns by one STEP, and again only after it was back within REST. */
const FLICK = 0.7, REST = 0.35, STEP = Math.PI / 6, SMOOTH = Math.PI / 2;

/** The left stick on the bike. */
export function ride(hand: Hand | null, sprinting: boolean): Ride {
  if (!hand) return { pedal: 0, brake: 0, steer: 0, sprint: false };
  const { x, y } = hand;
  return {
    pedal: Math.max(0, dead(-y)),
    brake: y > Math.max(0.2, 0.4 * Math.abs(x)) ? dead(y) : 0, // a thumb that steers sideways sinks a little
    steer: 0 - Math.sign(x) * Math.abs(dead(x)) ** 1.35, // the curve of the thumb pad; no -0
    sprint: -y > 0.7 && Math.hypot(x, y) >= (sprinting ? 0.85 : 0.95),
  };
}

export class Buttons {
  private down: Partial<Record<keyof Wishes, boolean>> = {}; // held at the last look

  /** What was asked for since the last call, dt seconds ago. */
  read(pads: Pads, dt: number, smooth: boolean): Wishes {
    const { left: l, right: r } = pads;
    // A controller that sleeps tells nothing: what it held stays held until it is seen let go.
    const once = (key: keyof Wishes, hand: Hand | null, down: boolean | undefined) => {
      if (!hand) return false;
      const was = this.down[key]; this.down[key] = down; return !!down && !was;
    };
    const wishes = { act: once('act', r, r?.low), menu: once('menu', r, r?.high), bell: once('bell', l, l?.low), ahead: once('ahead', l, l?.high), hop: once('hop', r, r?.trigger), turn: 0 };
    if (r) {
      const side = Math.abs(r.x);
      if (side < REST) this.down.turn = false;
      if (!this.down.turn) {
        if (smooth) wishes.turn = 0 - dead(r.x) * SMOOTH * dt;
        else if (side > FLICK) { wishes.turn = -Math.sign(r.x) * STEP; this.down.turn = true; }
      }
    }
    return wishes;
  }

  /** After a pause or a menu: whatever is held has to be let go before it counts again. */
  hush() { this.down = { act: true, menu: true, bell: true, ahead: true, hop: true, turn: true }; }
}
