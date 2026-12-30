/** The edge of the game: how far it is, and in which direction it lies. */

/** Metres up to which distances are exact; whatever is further away counts as this far. */
const REACH = 128;
const CELL = 64;

/** A closed outline [x, z, ...] with a signed distance, positive inside. */
export class Outline {
  private x0 = Infinity; private z0 = Infinity; private cols: number; private rows: number;
  /** Sides near a cell as numbers of their first point; where there are none, only `within` counts. */
  private near: (number[] | undefined)[]; private within: Uint8Array;
  /** The sides that a line from west to east can cross, for every row of cells, as numbers of their last point: `holds` is asked for every point of the streets at the start. */
  private crossing: number[][];
  /** The nearest point of the outline, from the last question that had one. */
  private hitX = 0; private hitZ = 0;

  constructor(readonly ring: number[]) {
    let x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) { this.x0 = Math.min(this.x0, ring[i]); x1 = Math.max(x1, ring[i]); this.z0 = Math.min(this.z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]); }
    this.x0 -= REACH; this.z0 -= REACH; this.cols = Math.ceil((x1 + REACH - this.x0) / CELL); this.rows = Math.ceil((z1 + REACH - this.z0) / CELL);
    this.near = new Array<number[] | undefined>(this.cols * this.rows).fill(undefined); this.within = new Uint8Array(this.near.length);
    const cell = (v: number, from: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((v - from) / CELL)));
    for (let i = 0; i < ring.length; i += 2) {
      const [ax, az, bx, bz] = this.side(i);
      for (let r = cell(Math.min(az, bz) - REACH, this.z0, this.rows); r <= cell(Math.max(az, bz) + REACH, this.z0, this.rows); r++)
        for (let c = cell(Math.min(ax, bx) - REACH, this.x0, this.cols); c <= cell(Math.max(ax, bx) + REACH, this.x0, this.cols); c++) (this.near[r * this.cols + c] ??= []).push(i);
    }
    this.crossing = Array.from({ length: this.rows }, (_, r) => {
      const z = this.z0 + r * CELL, list: number[] = [];
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (Math.min(ring[i + 1], ring[j + 1]) < z + CELL + 1 && Math.max(ring[i + 1], ring[j + 1]) > z - 1) list.push(i); // a metre more, so that no rounding counts
      return list;
    });
    for (let k = 0; k < this.near.length; k++) if (!this.near[k]) this.within[k] = this.holds(this.x0 + (k % this.cols + 0.5) * CELL, this.z0 + (Math.floor(k / this.cols) + 0.5) * CELL) ? 1 : 0;
  }

  private side(i: number) { const { ring } = this, j = (i + 2) % ring.length; return [ring[i], ring[i + 1], ring[j], ring[j + 1]]; }

  /** Whether a point within the rows of cells is inside. */
  private holds(x: number, z: number): boolean {
    const { ring } = this; let hit = false;
    for (const i of this.crossing[Math.floor((z - this.z0) / CELL)]) {
      const j = i ? i - 2 : ring.length - 2;
      if (ring[i + 1] > z !== ring[j + 1] > z && x < (ring[j] - ring[i]) * (z - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) hit = !hit;
    }
    return hit;
  }

  /** Metres to the outline, negative outside, never more than REACH. */
  distance(x: number, z: number): number {
    const c = Math.floor((x - this.x0) / CELL), r = Math.floor((z - this.z0) / CELL);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -REACH;
    const k = r * this.cols + c, list = this.near[k]; if (!list) return this.within[k] ? REACH : -REACH;
    let best = REACH * REACH;
    for (const i of list) {
      const { ring } = this, j = i + 2 < ring.length ? i + 2 : 0, ax = ring[i], az = ring[i + 1], dx = ring[j] - ax, dz = ring[j + 1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), px = ax + dx * t, pz = az + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; this.hitX = px; this.hitZ = pz; }
    }
    return this.holds(x, z) ? Math.sqrt(best) : -Math.sqrt(best);
  }

  /** Direction to the outside at a point whose distance was just asked for. */
  outward(x: number, z: number, distance: number, to: { x: number; z: number }) {
    const l = distance || 1; to.x = (this.hitX - x) / l; to.z = (this.hitZ - z) / l;
  }
}

/** Metres before the edge of a world that has no border, only an end of its data. */
const BOX_MARGIN = 14;

/** Where the ride ends: the border of the communes, or a little before the end of a small world. */
export class Border {
  private line: Outline | null;
  constructor(ring: number[] | undefined, private box: readonly [number, number, number, number]) { this.line = ring?.length ? new Outline(ring) : null; }

  /** Metres left to ride in the direction of the nearest edge, negative beyond it; large where none is near. */
  room(x: number, z: number): number {
    const [x0, z0, x1, z1] = this.box, end = Math.min(x - x0, x1 - x, z - z0, z1 - z) - BOX_MARGIN;
    return this.line ? Math.min(end, this.line.distance(x, z)) : end;
  }

  /** Metres to the edge in the direction (dx, dz), at most `reach`. */
  ahead(x: number, z: number, dx: number, dz: number, reach: number): number {
    let s = 0, room = this.room(x, z); if (room <= 0) return this.room(x + dx, z + dz) > room ? reach : 0;
    // As far as there is room the edge cannot come: steps of that size, but not too small ones.
    while (s < reach) { const step = Math.max(1.5, room), next = this.room(x + dx * (s + step), z + dz * (s + step)); if (next <= 0) return s + step * room / (room - next); s += step; room = next; }
    return reach;
  }

  /** Unit vector to the outside. */
  outward(x: number, z: number, to: { x: number; z: number }) {
    const [x0, z0, x1, z1] = this.box, sides = [x - x0, x1 - x, z - z0, z1 - z], end = Math.min(...sides), d = this.line ? this.line.distance(x, z) : Infinity;
    if (this.line && d < end - BOX_MARGIN) { this.line.outward(x, z, d, to); return; }
    const s = sides.indexOf(end); to.x = s === 0 ? -1 : s === 1 ? 1 : 0; to.z = s === 2 ? -1 : s === 3 ? 1 : 0;
  }
}
