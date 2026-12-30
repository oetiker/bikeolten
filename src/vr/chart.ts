/** The map on the menu of the headset mode, without the picture: what section of the town its window shows, and what the trigger means on it. u, v in units of PAPER from the top left of the window, scale in units per metre. */
export type Box4 = [minX: number, minZ: number, maxX: number, maxZ: number];
export interface Section { x: number; z: number; scale: number } // the middle of the window, metres
export interface Window { w: number; h: number }
/** Units per pixel of the page: names are 24 units high. */
export const RATIO = 2.2;
/** drag: units, 1.4 degrees; zoom: times per second at full stick. */
export const LIMITS = { most: 4 * RATIO, near: 0.22 * RATIO, drag: 40, zoom: 3 };

/** All of the box in the window. */
export function whole([x0, z0, x1, z1]: Box4, win: Window): Section {
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, scale: Math.min(win.w / (x1 - x0), win.h / (z1 - z0)) };
}

/** Within the limits: not farther than the whole box, the window inside the box or, where the box is smaller, the box in its middle. */
export function kept(s: Section, box: Box4, win: Window): Section {
  const scale = Math.max(whole(box, win).scale, Math.min(LIMITS.most, s.scale));
  const inside = (v: number, min: number, max: number, size: number) => {
    const half = size / 2 / scale;
    return max - min <= 2 * half ? (min + max) / 2 : Math.max(min + half, Math.min(max - half, v));
  };
  return { x: inside(s.x, box[0], box[2], win.w), z: inside(s.z, box[1], box[3], win.h), scale };
}

export function around(x: number, z: number, box: Box4, win: Window, scale: number = LIMITS.near): Section { return kept({ x, z, scale }, box, win); }

/** The place in the town at u, v. */
export function place(s: Section, u: number, v: number, win: Window): [x: number, z: number] {
  return [s.x + (u - win.w / 2) / s.scale, s.z + (v - win.h / 2) / s.scale];
}

/** Stick 1: nearer. The place at u, v stays there, as far as the limits allow. */
export function zoomed(s: Section, stick: number, dt: number, u: number, v: number, box: Box4, win: Window): Section {
  const scale = kept({ ...s, scale: s.scale * LIMITS.zoom ** (stick * dt) }, box, win).scale, [x, z] = place(s, u, v, win);
  return kept({ x: x - (u - win.w / 2) / scale, z: z - (v - win.h / 2) / scale, scale }, box, win);
}

/** The map follows the hand. */
export function moved(s: Section, du: number, dv: number, box: Box4, win: Window): Section {
  return kept({ x: s.x - du / s.scale, z: s.z - dv / s.scale, scale: s.scale }, box, win);
}

/** What the window shows of a larger sheet, `size` units, on which the section `drawn` was drawn in the middle: shares of the sheet from its top left. Below 0 or beyond 1 the sheet is at its end. */
export function part(s: Section, drawn: Section, win: Window, size: Window): { x: number; y: number; w: number; h: number } {
  const k = drawn.scale / s.scale, w = win.w * k / size.w, h = win.h * k / size.h;
  return { x: (s.x - drawn.x) * drawn.scale / size.w + (1 - w) / 2, y: (s.z - drawn.z) * drawn.scale / size.h + (1 - h) / 2, w, h };
}

export type At = [u: number, v: number];
/** The trigger on the map: a short pull jumps, held and dragged it moves the map. */
export class Grip {
  private from: At | null = null; private last: At | null = null; private dragging = false; // of the pull that runs
  private off = false; // until the trigger is let go

  /** `at`: where the ray points on the map; null: not on it, or there is no controller. `drag`: the way since the last call. */
  update(held: boolean, at: At | null): { drag: [du: number, dv: number] | null; jump: At | null } {
    const none = { drag: null, jump: null };
    if (!held) {
      // The place where the pull began, because pulling the trigger jerks the ray.
      const jump = at && !this.dragging ? this.from : null;
      this.end(); this.off = false; return { drag: null, jump };
    }
    if (this.off) return none;
    if (!at) { this.drop(); return none; } // the pull must begin on the map and stay there
    if (!this.from) { this.from = this.last = [at[0], at[1]]; return none; } // a copy: the caller may write the next place into the same one
    if (!this.dragging && Math.hypot(at[0] - this.from[0], at[1] - this.from[1]) < LIMITS.drag) return none;
    const last = this.last!; this.dragging = true; this.last = [at[0], at[1]];
    return { drag: [at[0] - last[0], at[1] - last[1]], jump: null };
  }

  /** The pull that runs, or the trigger as it is held now, counts no more. */
  drop() { this.end(); this.off = true; }

  private end() { this.from = this.last = null; this.dragging = false; }
}
