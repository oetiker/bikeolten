# The map in the headset: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the headset B opens the map of the town; pointing and pulling the trigger brings the rider there.

**Architecture:** What the page draws on its large map moves into one method that both use; `Game` hands it to the headset mode. Section, zoom, drag and the gesture of the trigger are a pure module. The menu of `src/vr/board.ts` gets a third page: a second mesh with a canvas larger than its window, so that dragging and zooming only shift the texture and the slow drawing happens afterwards.

**Tech Stack:** TypeScript 7, three.js r188 (WebXR), Vite 8, Node 26 (`node --test`), headless Chrome with the stand-in of `tools/headset/`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-headset-map-design.md`

## Global Constraints

- The normal game stays as it is: `tools/headset/normal.mjs` ends with `SAME`, no request for a headset file, main file at most 1 kB larger (uncompressed, against the commit before Task 1).
- UI texts: Swiss-style standard German (ss, never ß), no generic masculine. Code, comments, docs, commit messages: English. Comments in the manner of the files around them.
- `pnpm` only, no new packages. The repository is public: no paths of this computer, no pictures of test runs.
- Pure modules (`chart.ts`, `choices.ts`, `words.ts`): only `import type`, no enums, no parameter properties, so that Node runs them as they are.
- Every jump goes through a dark picture. The game stands still while the board is open.
- Bench server on port 5640 from the own workspace; never 5188. Every wait has a time limit; stop only browsers you started, by pid.

## Review Focus

1. The trigger is still held from a hop when B is pressed: nothing is chosen and no jump happens until it was let go. (Task 3)
2. The map closes, or the session ends, before `map.webp` has arrived, or it never arrives: no error, the picture is not kept, streets and names are enough. (Task 3)
3. A place outside the border: the rider lands inside, and the small board says so. (Task 3)
4. Only the left controller is awake: it points, drags, zooms and jumps. (Task 3)
5. The ray leaves the map, or the controller falls asleep, while the trigger is held: no jump, and the next pull starts anew. (Tasks 2, 3)

## Files

| File | Responsibility |
|---|---|
| `src/ui.ts` | `drawMap`: map, finds, bike, names, arrow on any canvas; `openMap` uses it |
| `src/main.ts`, `src/vr/types.ts` | `Game.map` |
| `src/vr/chart.ts` (new) | pure: section of the map, limits, zoom, drag, gesture of the trigger |
| `src/vr/choices.ts`, `src/vr/words.ts` | page `map`, its cells, changed words |
| `src/vr/board.ts` | the page on the board, texture that is shifted |
| `src/vr/mode.ts` | trigger and stick to the page, jump, fetch and give back the picture |
| `tools/headset/map.mjs`, `test/chart.test.mjs` (new), `menu.mjs`, `board.mjs`, tests, `README.md` | proof |

---

### Task 1: One drawing of the map for page and headset

**Files:** Modify `src/ui.ts` (`openMap`), `src/main.ts` (`map`, `game`), `src/vr/types.ts`

**Interfaces, produces:**
- `Ui.drawMap(g: CanvasRenderingContext2D, v: View, p: THREE.Vector3, keep?: Box[]): void` draws what `draw` in `openMap` draws now up to and including the arrow: `atlas.draw`, finds, bike, names, arrow. `keep`: more rectangles that names leave free (the scale bar). Scale bar and cross stay in `openMap`. `ui.atlas` must be reachable for `show` and `hide`.
- In `types.ts`: `interface Chart { box: [minX: number, minZ: number, maxX: number, maxZ: number]; draw(g: CanvasRenderingContext2D, v: View): void; show(done: () => void): void; hide(): void; jump(x: number, z: number): void }`, and `Game.map: Chart`. `View` is a type import from `../map`.
- `jump` is the function that `main.ts` gives to `openMap` today, one function for both, with the note 'Hier ist die Gemeindegrenze'.

- [ ] **Step 1:** Before any change: `node tools/headset/normal.mjs base`; save a picture of the open map of the page (key M, 1280 x 800, at `?x=0&z=0`), once whole and once after three steps of the wheel; note the size of the main file after `pnpm build`.
- [ ] **Step 2:** Move the drawing, add `Chart` and `Game.map`.
- [ ] **Step 3:** The two pictures of the map again: byte for byte the same canvas (`toDataURL` compared). `normal.mjs new` prints `SAME`. `pnpm build` passes, size within the limit. `node tools/headset/hooks.mjs` prints `ALL OK`.
- [ ] **Step 4:** Commit: `Map: one drawing for the page and the headset`

### Task 2: Section, gesture, cells and words (pure)

**Files:** Create `src/vr/chart.ts`, `tools/headset/test/chart.test.mjs`; modify `src/vr/choices.ts`, `src/vr/words.ts` and their tests

**Interfaces, produces:**
```ts
// chart.ts. All u, v in units of PAPER from the top left of the window; scale in units per metre.
export interface Section { x: number; z: number; scale: number }              // middle of the window, metres
export interface Window { w: number; h: number }
export const RATIO = 2.2;                                                       // units per pixel of the page: names 24 units high
export const LIMITS = { most: 4 * RATIO, near: 0.22 * RATIO, drag: 40, zoom: 3 }; // drag: units, 1.4 degrees; zoom: times per second at full stick
export function whole(box: Box4, win: Window): Section;                         // all of the box in the window
export function around(x: number, z: number, box: Box4, win: Window, scale?: number): Section; // default LIMITS.near
export function kept(s: Section, box: Box4, win: Window): Section;              // scale between that of whole and most; window inside the box, or centred where the box is smaller
export function zoomed(s: Section, stick: number, dt: number, u: number, v: number, box: Box4, win: Window): Section; // stick 1: nearer; the place at u, v stays
export function moved(s: Section, du: number, dv: number, box: Box4, win: Window): Section;     // the map follows the hand
export function place(s: Section, u: number, v: number, win: Window): [x: number, z: number];
export class Grip { update(held: boolean, at: [u: number, v: number] | null): { drag: [du: number, dv: number] | null; jump: [u: number, v: number] | null }; drop(): void }
```
- `Grip`: `at` null: the ray is not on the map or there is no controller. The pull must begin on the map. Below `LIMITS.drag` from where it began nothing moves; beyond, the whole way since the beginning is made up for. Letting go without a drag gives `jump` **with the place where the pull began**, because pulling the trigger jerks the ray. `at` null while held, or `drop()`: over until let go and pulled again.
- `choices.ts`: `Page = 'map' | 'choices' | 'help'`; `Deed` gains `'map' | 'settings' | 'me' | 'whole'`; `layout(now, page: Page)`; `export const MAP = { x: 10, y: 10, w: 1260, h: 783 }` (the window). Page `map`: row 10 one line 'Abzug: hinspringen. Halten und ziehen: verschieben. Stick: vergrössern.', row 11 the cells 'Weiterfahren' (close), 'Zu mir' (me), 'Ganze Karte' (whole), 'Einstellungen' (settings). The last row of `choices` gains 'Karte' (map) after 'Weiterfahren'.
- `words.ts`: third lesson 'B: Karte und Einstellungen'; the same line in the help instead of 'B: Einstellungen'.

- [ ] **Step 1:** Failing tests in `chart.test.mjs`, box `[-2900, -4300, 2900, 4200]`, window 1260 x 783:
  - `whole`: both ends of the box lie in the window, one side fits exactly
  - `around(0, 0)`: `place` of the middle of the window is `[0, 0]`; `around(2900, 0)`: right edge of the window at 2900
  - `zoomed(s, 1, 1, u, v)`: scale times 3, `place(…, u, v)` the same to 1e-6 where no limit is met; never beyond `most` nor below `whole`
  - `moved(s, 100, 0)`: what was at u is at u + 100
  - `Grip`: pull and release 30 units further gives one `jump` at the beginning and no `drag`; 41 units give `drag` of 41 and no `jump`; held while `at` was null, then on the map: nothing; `at` null in between, then release: nothing; `drop()` while held, then release: nothing; the pull after each of these works again
- [ ] **Step 2:** Changed tests in `choices.test.mjs`, `words.test.mjs`: cells of page `map` do not overlap each other or `MAP` and lie within `PAPER`; texts as above; every page can be left with 'close' except `help`, which goes back to `choices`.
- [ ] **Step 3:** `node --test tools/headset/test/` fails for the new ones; implement; all pass; `pnpm build` passes.
- [ ] **Step 4:** Commit: `Headset map: section, gesture, cells and words`

### Task 3: The page on the board, and the jump

**Files:** Modify `src/vr/board.ts` (`Menu`), `src/vr/mode.ts` (`browse`, `shut`, `leave`); create `tools/headset/map.mjs`; modify `menu.mjs`, `board.mjs`, `README.md`

**Interfaces:**
- Consumes: all of Tasks 1 and 2.
- Produces, on `Menu`: `constructor(now: () => Choices, chart: Chart, me: () => THREE.Vector3)`; `page: Page`, `map` at every `open` by B; `section: Section`; `work(hand: Hand | null, dt: number): [x: number, z: number] | null` moves and zooms, and returns the place to jump to; `drawn: number` counts slow drawings, `slowest: number` their longest time in ms, both for tests.
- `mode.ts`: a place from `work` closes the board, calls `game.map.jump(x, z)` and `view.dim()`, in the way of `back()`.

Decisions:
- The map is a mesh of its own over the window `MAP`, canvas with a margin of a quarter of the window on each side, `ratio: RATIO`. Drag and zoom change only `offset` and `repeat` of its texture. The canvas is drawn anew when the hand rests for 0.15 s, when the margin is used up or when the scale is off by more than 1.6; at most four times a second.
- Opening: `around` the rider with `LIMITS.near`; 'Zu mir' the same; 'Ganze Karte' `whole`. `chart.show(redraw)` when the map page opens, `chart.hide()` whenever the board closes and in `leave()`, and the canvas of the map shrinks to 1 x 1 then. Going to the settings keeps section and picture.
- Trigger on a cell chooses when pulled, as now; on the map `Grip` decides. `Buttons.hush()` holds for `Grip`, too: `drop()` on opening, on a change of hand and after `waited`.
- The right stick (of the hand that points) forward is nearer, with the dead zone of `sticks.ts`.

- [ ] **Step 1:** Write `map.mjs` in the manner of `menu.mjs` (parts side by side, own port from 5760 on, own profile, last line `ALL OK`), parts and assertions:
  - `ways`: B shows page `map` and `velo` stands still; B closes; 'Einstellungen', 'Karte', 'Hilfe', 'Zurück' lead where they say; opening again shows the map
  - `jump`: aim at a street 600 m away, pull, let go: board closed, a dark picture first, then within 15 s the bike is within 40 m of the nearest way to that place; the same for a place outside the border: `world.border.room` of the bike is 0 or more and the small board shows 'Hier ist die Gemeindegrenze'
  - `hand`: drag of 300 units moves the section by 300 units and does not jump; during 72 pictures of dragging `drawn` grows by 4 at most; the stick zooms and the place under the ray stays within 2 units; trigger held before B: no jump; ray off the map while held: no jump; left controller alone does all of it
  - `memory`: `map.webp` answered late (board closed meanwhile), answered with 404, session ended with the map open: no error on the page, `ui.atlas` holds no picture afterwards; ten times open and close: `renderer.info.memory.textures` as after the first time
  - `look`: pictures map-near.jpg, map-whole.jpg, map-far-zoom.jpg, map-night.jpg; prints `slowest` for near and whole, first and later drawing
- [ ] **Step 2:** Run it: fails at `ways`.
- [ ] **Step 3:** Implement in `board.ts` and `mode.ts`.
- [ ] **Step 4:** Adapt `menu.mjs` and `board.mjs` to the new way to the settings and the new words, without weakening an assertion.
- [ ] **Step 5:** `map.mjs`, `menu.mjs`, `board.mjs`, `ride.mjs`, `pace.mjs`, `hooks.mjs` print `ALL OK`; `node --test tools/headset/test/` passes; `normal.mjs new` prints `SAME`; `pnpm build` passes.
- [ ] **Step 6:** Look at the four pictures: names readable at the size of the headset, arrow and firs easy to find, nothing squeezed in the last row of the settings. A drawing after the first longer than 60 ms on the Mac: say so in the report with what takes the time (the Quest is several times slower), do not hide it.
- [ ] **Step 7:** `README.md` of the bench: a line for `map.mjs`. Commit: `Headset: B opens the map, the trigger brings you there`
