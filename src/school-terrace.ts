/**
 * The volumes of the Kantonsschule on the Hardwald and its large terrace, which one can ride on: the survey shows it level with the ground at its
 * northern corner. All other terraces are reached by stairs only. Outlines and `top` (parapets) come from swissBUILDINGS3D, `floor` from the surface raster.
 */
export interface Volume { top: number; floor: number; ring: number[]; hole?: number[] }

export const VOLUMES: Volume[] = [
  { top: 436.1, floor: 436.15, ring: [590.2, -385.1, 602.5, -403.5, 595.7, -408.1, 578.7, -381.7, 568.7, -388.2, 562.5, -378.9, 563, -378.6, 562.5, -377.8, 575.5, -369, 587.5, -386.9] },
  { top: 439.6, floor: 439.6, ring: [524.9, -436.2, 514.4, -442.9, 508, -433.1, 525.9, -421.6, 527.5, -424.2, 520.2, -428.9] },
  { top: 440.8, floor: 440.2, ring: [573.9, -421.5, 580.4, -417.3, 567.3, -396.9, 560, -401.6, 555.8, -395.1, 567.4, -387.5, 568, -388.4, 579.4, -381, 603.8, -418.7, 592.3, -426.1, 593.6, -428, 585.2, -433.5, 584.6, -432.5, 582.1, -434.1, 583, -433.2, 582.3, -432.1, 581.2, -432.8] },
  { top: 444.3, floor: 443.9, ring: [628, -497.1, 603, -513.3, 598.6, -506.4, 598.9, -506.3, 600.8, -509.4, 612.9, -501.5, 588.4, -463.6, 598.4, -457.1, 598.1, -456.6, 600.7, -454.9] },
  { top: 444.8, floor: 443.9, ring: [565.9, -424.8, 567.5, -423.8, 560.4, -412.9, 559, -413.8, 554.5, -406.8, 550.8, -409.2, 550, -408, 567.2, -396.8, 580.5, -417.3, 574, -421.5, 581.3, -432.9, 574.2, -437.5] },
  { top: 448.2, floor: 447.55, ring: [551.7, -462, 546.6, -454, 539.4, -458.7, 540, -459.7, 539.1, -460.4, 529.3, -445.4, 530.4, -444.8, 536.1, -453.6, 543.1, -449.1, 543.6, -449.9, 557.7, -440.8, 553.5, -434.4, 560.2, -430.1, 559.5, -428.9, 566.1, -424.6, 574.2, -437.3, 582.3, -432.1, 598.5, -457.2, 588.4, -463.6, 613, -501.6, 600.6, -509.6, 599.1, -507.2, 572.7, -524.3, 561.4, -506.9, 567.4, -503, 569.7, -506.5, 584.1, -497.2, 583.5, -496.4, 591.6, -491.2, 575.6, -466.5, 561.1, -475.7, 552.1, -461.7], hole: [550.8, -459, 552.5, -461.7, 553.5, -460.9, 561.2, -472, 560.1, -472.6, 561.4, -474.9, 577.2, -465, 575.4, -462.5, 574.2, -463.2, 565.5, -449.8, 564, -450.7, 564.6, -451.8, 557.2, -456.7, 556.3, -455.5] },
  { top: 451.8, floor: 451.25, ring: [518.1, -500.3, 513, -492.5, 511.8, -493.3, 504.8, -482.5, 512.9, -477.3, 512.2, -476.2, 546.6, -454, 551.7, -461.9, 552.8, -461.1, 560.1, -472.4, 559.1, -473, 557.8, -471, 544.3, -479.8, 540.1, -473.2, 525.9, -482.4, 530.9, -490.2, 529.3, -491.2, 529.8, -491.9, 525.3, -494.8, 525.7, -495.4] },
  { top: 455.6, floor: 454.95, ring: [540.8, -508.9, 529.3, -491.2, 530.8, -490.1, 525.8, -482.4, 540, -473.1, 544.3, -479.8, 543.7, -480.2, 544.4, -481.3, 536.4, -486.4, 548, -504.3] },
  { top: 455.6, floor: 454.95, ring: [519, -429.5, 527.1, -424.2, 526.5, -423.2, 553.8, -405.6, 559, -413.8, 560.4, -412.7, 567.7, -424, 559.5, -428.9, 560.2, -430.1, 553.6, -434.4, 557.8, -440.8, 543.6, -449.9, 543.1, -449.2, 535.1, -454.4] },
  { top: 458.6, floor: 458.6, ring: [547, -443.6, 540.8, -434, 547.8, -429.5, 554, -439.1] },
  { top: 470.7, floor: 469.75, ring: [560.6, -505.9, 552.3, -511.2, 536.3, -486.5, 544.3, -481.3, 543.6, -480.2, 557.9, -470.9, 560.3, -474.8, 566.9, -470.5, 567.6, -471.7, 575.6, -466.4, 591.6, -491.3, 583.6, -496.4, 584.1, -497.2, 569.6, -506.6, 567.4, -503, 561.3, -507] },
  { top: 474, floor: 473.4, ring: [547.9, -487, 562.2, -477.7, 565.5, -482.8, 573.4, -477.7, 580.4, -488.5, 558.1, -502.9] },
];

/** Height of the terrace, the corner where it meets the ground, and how far the way in reaches from there. */
export const LEVEL = 447.55, GATE = [572.7, -524.2, 4.6];
const { ring, hole } = VOLUMES.find(v => v.hole)!, RIM = 1;
const inside = (p: number[], x: number, z: number) => {
  let odd = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  return odd;
};
const near = (p: number[], x: number, z: number) => p.some((_, i) => {
  if (i & 1) return false;
  const a = p[i], b = p[i + 1], dx = p[(i + 2) % p.length] - a, dz = p[(i + 3) % p.length] - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(a + dx * t - x, b + dz * t - z) < RIM;
});
/** The ground of the world, 2 m from sample to sample, falls into a dip along the wall; the survey shows it level around this corner. */
export const APRON = 3.4;
const on = (x: number, z: number) => x > 528 && x < 614 && z > -528 && z < -423 && (inside(ring, x, z) && !inside(hole!, x, z) || Math.hypot(x - GATE[0], z - GATE[1]) < APRON);

/** Height of the terrace at a point, or null beside it. */
export const terrace = (x: number, z: number): number | null => on(x, z) ? LEVEL : null;

/** Whether parapets, walls or stairs stand there for somebody on the terrace; null for everybody else. */
export function terraceWall(x: number, z: number, y: number): boolean | null {
  if (y < LEVEL - 1.2 || y > LEVEL + 3 || !on(x, z)) return null;
  if (Math.hypot(x - GATE[0], z - GATE[1]) < GATE[2]) return false;
  // The stairs to the upper terrace stand on this one.
  const s = (x - 548.6) * 0.839 + (z + 457.3) * 0.544, d = (x - 548.6) * -0.544 + (z + 457.3) * 0.839;
  return near(ring, x, z) || near(hole!, x, z) || s > -1 && s < 11 && Math.abs(d) < 3.2;
}
