# Headset mode, stage 1 (riding for real) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With `?vr=neu` one rides through Olten in a headset with one stick, a board that tells what one needs to know, a settings menu, a level of detail that chooses itself, and a calm view.

**Architecture:** A new folder `src/vr/`, loaded as a file of its own only for `?vr=neu`, stands beside the trial `src/headset.ts`, which stays as it is until the user has approved the stage. What can be decided without a picture (sticks, pace, menu layout, texts) lives in pure modules tested by `node --test`; the rest is tested in a headless Chrome with a stand-in for the headset. Shared files get small hooks only.

**Tech Stack:** TypeScript 7, three.js r188 (WebXR), Vite 8, Node 26 (`node --test`, runs TypeScript directly), headless Chrome over its debugging port. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-headset-mode-design.md`

## Global Constraints

- Stage 1 only: no getting off, walking, map or jetpack in the headset. A does nothing but "Zurück auf die Strasse" when stuck, and the board never mentions an action that is not there.
- `?vr`, and a Quest without parameters, get the trial, unchanged. `?vr=neu` gets the new mode.
- The normal game loads and shows nothing of this: no request for a headset file, same pictures, main file at most 3 kB larger (uncompressed, 1,959,337 bytes before).
- UI texts: Swiss-style standard German (ss, never ß), no generic masculine. Code, comments, docs, commit messages: English. Comments in the manner of the files around them.
- `pnpm` only. No new packages. The repository is public: no paths of this computer, no photos, no pictures of test runs.
- Horizon always level: no roll, pitch, shaking or change of the opening angle from the game.
- Aim 50 pictures a second in "ausgewogen", 72 in "flüssiger", 40 in "schöner".
- Pure modules (`sticks.ts`, `pace.ts`, `choices.ts`, `words.ts`): only `import type`, no enums, no parameter properties, so that Node runs them as they are.
- Work in the workspace, not in the main checkout: port 5188 serves that one.

## Review Focus

1. Fog chosen in the menu while a light level shortens the sight: the thicker of the two fogs must win, or "Nebel" shows no fog. (Task 4)
2. Only one controller awake, or hands without controllers: the ray comes from the hand that is there; with none the bike rolls out and the board says "Bitte die Controller nehmen". (Tasks 5, 6)
3. The menu of the Quest opens during a ride with the stick held forward: everything waits, and nothing rushes off or counts as a bad second afterwards. (Tasks 4, 7)
4. Storage that is full, forbidden or holds nonsense from another version: the defaults apply, no error. (Task 2)
5. A jump to a part of the town that has to be fetched ("Zurück auf die Strasse", falling into the Aare): dark until it is there, and the eye does not glide there through houses. (Task 4)

## Files

| File | Responsibility |
|---|---|
| `src/vr/types.ts` | `Mode`, what main.ts expects of either headset; `Game`, what main.ts hands over; `Switches` |
| `src/vr/sticks.ts` | pure: sticks and buttons to `Controls` and to wishes |
| `src/vr/pace.ts` | pure: chooses the level from pictures a second |
| `src/vr/choices.ts` | pure: settings, defaults, storage format, layout of the menu, hit test |
| `src/vr/words.ts` | pure: what stands on the small board |
| `src/vr/levels.ts` | table of levels, applying one to the game and undoing it |
| `src/vr/view.ts` | rig, cameras of the eyes, damping, darkening |
| `src/vr/board.ts` | canvas boards: the small one and the menu with its ray |
| `src/vr/mode.ts` | session, page, wires the parts together |
| `src/main.ts`, `ui.ts`, `life.ts`, `cyclists.ts`, `bike.ts`, `device.ts` | hooks |
| `tools/headset/` | stand-in, Chrome driver, tests, README |

---

### Task 1: Test bench in the repository

**Files:**
- Create: `tools/headset/{stand-in.js,chrome.mjs,trial.mjs,normal.mjs,README.md}`
- Source: the scripts of the trial (path in the brief of the agent, not here); `trial.mjs` is their `check.mjs`

**Interfaces:**
- Produces: `chrome(port?)` from `chrome.mjs` with `{ send, run, until, sleep, seen, stop, go, shot, eyes }` as today; `window.XR` as today plus `XR.left.pose`, `XR.right.pose` (`{ x, y, z, yaw, pitch }` in the space of the session) and `XR.hide(state)`, which sets `visibilityState` and fires `visibilitychange`; `XR.sources(...names)`, which leaves only the named controllers (`'left'`, `'right'`, `'hands'` for sources without gamepad).
- Environment: `BASE` (default `http://127.0.0.1:5188/`), `OUT` for pictures and the profile (default `data/raw/work/headset/`, ignored by git), `CHROME` for the program.

- [ ] **Step 1:** Copy the scripts, replace the fixed address by `BASE` and the folders by `OUT`. Clear `localStorage` at the start of every run, as the profile is kept.
- [ ] **Step 2:** Give each source a `targetRaySpace`, and the frame a `getPose(space, base)` that returns the pose of that controller. Add `XR.hide` and `XR.sources`.
- [ ] **Step 3:** Start a server in the workspace on port 5640 with a `cacheDir` of its own (the one behind node_modules belongs to the main checkout). Run `BASE=http://127.0.0.1:5640/ node tools/headset/trial.mjs`. Expected: last line `ALL OK`.
- [ ] **Step 4:** Run `normal.mjs base` for the untouched game; it stores three pictures, `velo.info()` for each, and the list of requests. Task 8 compares against them. Run it twice: what differs between two runs of the same code is the noise of the comparison; note it in the README.
- [ ] **Step 5:** README: what the stand-in is, how to run each script, that speed and comfort can only be judged on a real headset. Commit.

### Task 2: The parts that need no picture

**Files:**
- Create: `src/vr/{sticks,pace,choices,words}.ts`
- Test: `tools/headset/test/{sticks,pace,choices,words}.test.mjs`, run by `node --test tools/headset/test/`

**Interfaces, produced:**

```ts
// sticks.ts. x, y as the gamepad gives them: right and back are positive.
export interface Pads { left: Hand | null; right: Hand | null }
export interface Hand { x: number; y: number; trigger: boolean; low: boolean; high: boolean } // low: X or A, high: Y or B
export interface Ride { pedal: number; brake: number; steer: number; sprint: boolean } // steer: left is positive, as in Controls
export function ride(hand: Hand | null, sprinting: boolean): Ride;
export interface Wishes { act: boolean; menu: boolean; bell: boolean; ahead: boolean; hop: boolean; turn: number } // turn: radians, left is positive
export class Buttons { read(pads: Pads, dt: number, smooth: boolean): Wishes; hush(): void }

// pace.ts
export type Picture = 'fluent' | 'balanced' | 'rich';
export const AIMS: Record<Picture, { low: number; high: number; most: number }>;
export class Pace { level: number; constructor(level: number); second(rate: number, picture: Picture): number }

// choices.ts
export interface Choices { hour: 'Morgen' | 'Tag' | 'Abend' | 'Nacht'; season: 'spring' | 'summer' | 'autumn' | 'winter'; mist: boolean; snow: boolean; traffic: 0 | 1 | 2; people: 1 | 2; look: 'steps' | 'smooth'; follow: 'smooth' | 'steps'; edge: 0 | 1 | 2; picture: Picture; sound: boolean }
export const DEFAULTS: Pick<Choices, 'traffic' | 'people' | 'look' | 'follow' | 'edge' | 'picture' | 'sound'>; // 2, 2, 'steps', 'smooth', 1, 'balanced', true
export function parse(text: string | null): Partial<Choices>; // drops every unknown key and value
export type Deed = 'road' | 'help' | 'leave' | 'back';
export interface Cell { x: number; y: number; w: number; h: number; text: string; group?: string; on?: boolean; set?: Partial<Choices>; deed?: Deed }
export const PAPER: { w: 1280; h: 960 };
export function layout(now: Choices, page: 'choices' | 'help'): Cell[]; // cells without set and deed are plain text
export function hit(cells: Cell[], u: number, v: number): Cell | null; // u, v from 0 to 1, from the top left

// words.ts
export interface Facts { act: string | null; street: string; speed: number; found: number; all: number; note: { title: string; text: string } | null; controllers: boolean; lesson: 0 | 1 | 2 | null; info: string | null }
export interface Line { text: string; size: number; tone: 'plain' | 'gold' | 'warn' }
export function lines(f: Facts): Line[];
export class Lessons { now: 0 | 1 | 2 | null; update(dt: number, did: { rode: boolean; looked: boolean; opened: boolean }): void }
```

- [ ] **Step 1: Write the failing tests**, with these values:
  - `ride`: nothing within 0.15 of the middle; `y = -1` gives pedal 1 and sprint; sprint begins at 0.95 of the way to the rim and ends below 0.85, and only with more than 0.7 forward; `x = 1, y = 0` gives steer -1 and neither pedal nor brake; `x = 1, y = 0.3` (a thumb that sinks while steering) does not brake; `y = 1` gives brake 1; `null` gives all zero.
  - `Buttons`: every button fires once per press, also when held for 100 frames; after `hush()` whatever is held has to be let go before it fires again. Right trigger: hop. A: act. B: menu. X: bell. Y: ahead. Right stick, steps: past 0.7 one turn of 30 degrees, again only after coming back below 0.35, right is negative; smooth: at the rim 90 degrees a second.
  - `Pace`, levels 0 to 3: "balanced" `{ low: 47, high: 62, most: 3 }`, "fluent" `{ low: 64, high: 71, most: 2 }`, "rich" `{ low: 38, high: 50, most: 3 }`. Two seconds in a row below `low`: one level down; one bad second between good ones: no change. Ten seconds in a row at or above `high`: one up. The three seconds after a change do not count. A level left downwards within 60 seconds of reaching it is barred for 5 minutes: with a made-up device that gives 65 at level 1 and 40 at level 2, no more than 3 changes up in 10 minutes. Changing to "fluent" on level 3 gives level 2 at the next second.
  - `parse`: `null`, `''`, `'{'`, `'[]'`, `'{"traffic":7,"edge":"x","foo":1}'` give `{}`; a full set comes back equal.
  - `layout`: every row of the table "Settings and map" of the spec is there with exactly its words; exactly one cell of each group is on; cells do not overlap, lie within the paper, and are at least 70 high; `hit` in the middle of each cell finds it, between cells `null`. No text contains "ß".
  - `lines`: with `controllers: false` the first line is `Bitte die Controller nehmen`; a note comes before street and speed; `act` appears as `A ` and the text in the largest size; `info` is absent when `null`.
  - `Lessons`: 0 the left stick, 1 the right stick, 2 B; each goes when done once; all over after 60 seconds.
- [ ] **Step 2:** Run `node --test tools/headset/test/`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Implement. Steering has the curve of the thumb pad, power 1.35 (`src/input.ts`); a brake needs `y > max(0.2, 0.4 * |x|)`. Texts of the lessons: `Linker Stick: nach vorn fahren, zur Seite lenken, zurück bremsen`, `Rechter Stick: Blick drehen`, `B: Einstellungen`. The help page lists: left stick, `ganz nach vorn: schneller`, right stick, right trigger `hüpfen`, X `klingeln`, Y `Blick geradeaus`, B `Einstellungen`, and `Wird dir unwohl: anhalten und die Brille abnehmen.`
- [ ] **Step 4:** Run again. Expected: PASS. `pnpm build` passes, too. Commit.

### Task 3: Hooks in the game

**Files:**
- Create: `src/vr/types.ts`
- Modify: `src/main.ts`, `src/ui.ts` (`toast`, `count`), `src/life.ts` (`fill`, `renew`), `src/cyclists.ts`, `src/bike.ts` (`firstPerson`), `src/device.ts`
- Test: `tools/headset/hooks.mjs`

**Interfaces, produced:**

```ts
export interface Mode { on: boolean; readonly paused: boolean; poll(dt: number): void; controls(c: Controls): Controls; head(camera: THREE.PerspectiveCamera, dt: number): void; draw(camera: THREE.PerspectiveCamera): void; tick(real: number): boolean; prepare(camera: THREE.PerspectiveCamera): Promise<void>; mood(): void }
export interface Switches { hour: Hour; mist: boolean; muted: boolean } // getters and setters in main.ts; setting one runs mood() where needed, without a note
export interface Game { /* the fields of the trial, and: */ switches: Switches; road(): void; bell(): void; street(): string; firs(): [found: number, all: number]; notes(f: ((title: string, text: string, seconds: number) => void) | null): void }
// life.ts:     share(cars: number, people: number): void    0 to 1; acts at once, also while the game stands still
// cyclists.ts: share(part: number): void                    called by Life.share with the part of the cars
// bike.ts:     firstPerson(on: boolean, shoes = false)      with shoes they keep their material
// ui.ts:       onToast: ((title, text, seconds) => void) | null    called in addition to the note on the page
// device.ts:   export const vrNew: boolean                  the address says vr=neu
```

- [ ] **Step 1: Write the failing test** `hooks.mjs`, on `?q=phone` without a headset: `life.share(0, 1)` leaves no car, bus or cyclist on, and none comes within 20 s of `frame(0.05)`; `share(0.4, 1)` gives between 1 and 0.4 of the usual number of cars, rounded up; `share(1, 0.35)` reduces the walkers likewise; `share(1, 1)` brings all back within 30 s. `ui.onToast` gets title, text and seconds. `switches.hour = 'Nacht'` darkens the sky without a note.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** In main.ts:
  - `let headset: Mode | null` moves above `mood`: that function runs once before the present place of the declaration. `mood` ends with `headset?.mood()`.
  - First line of `frame`: `headset?.poll(dt)`, because `controls` is not called while the game waits. `open` becomes `dialog open || headset?.paused === true`.
  - `vrNew` loads `./vr/mode`, otherwise `./headset`. The trial gets `paused = false` and empty `poll` and `mood`, nothing else.
  - The deeds of keys and buttons stay as they are.
- [ ] **Step 4:** Run `hooks.mjs`, then `trial.mjs`. Expected: both `ALL OK`. `pnpm build` passes (create `src/vr/mode.ts` with a `Mode` that does nothing, so that the import resolves). Commit.

### Task 4: Session, view, levels, comfort

**Files:**
- Create: `src/vr/{levels,view}.ts`; Modify: `src/vr/mode.ts`
- Test: `tools/headset/ride.mjs` on `?vr=neu&season=summer`

**Interfaces:**
- Consumes: `ride`, `Buttons`, `Mode`, `Game`.
- Produces: `class HeadsetMode implements Mode` with, for tests, `numbers` as in the trial plus `view: { heading: number; y: number; dark: number; edge: number }`; `class View { place(bike, turn, choices, dt): void; frame(camera): void; dim(): void; readonly rig: THREE.Group }`, where `dim()` makes the picture dark at once and lets it come back; `class Levels { apply(level: number): void; mood(): void; undo(): void; readonly now: number }`.

Take from the trial what is proven: one camera around both eyes, world places of the eye cameras, wrapped `onBeforeRender`, fronts as one mesh per block, no pass for depth, snow around the head, recentring, foveation, the two compilations before the start.

- [ ] **Step 1: Write the failing test** `ride.mjs`:
  - From the trial: recentred at the start, eyes 64 mm apart, the head moves nothing on the bike, level horizon during 60 s of riding (tilt below 1e-6), end and start again.
  - The stick alone rides, steers, brakes and rolls back; triggers do not pedal or brake. The right trigger hops, X rings, Y looks straight ahead.
  - Eye: during the ride, over kerbs and on a hop its height never changes by more than 4 cm from one picture to the next (72 a second), and it is never more than 30 cm from bike + 1.6 m.
  - `follow: 'smooth'`: the heading of the view is within 10 degrees of the bike in a steady curve and settles without going past. `'steps'`: it changes only in steps of 30 degrees, each in a picture that is fully dark, and is never more than 30 degrees off.
  - `edge` 0, 1, 2 at 8 m/s: no veil, a weak one, a strong one (0 < light < strong).
  - `game.road()` from 60 m beside a street, and a jump of 2 km: dark in the first picture after the jump, the eye is at the new place at once.
  - `XR.hide('visible-blurred')` with the stick forward: bike, cars and people stand still for 100 pictures; back to `visible` they go on, without a jump of more than 0.5 m.
  - Mist on at each level: `fog.density` is at least 0.0095. Mist off: back to the value of the level. The same after a change of season.
  - In a road tunnel (take one of `velo.world.bores.all`) at each level: the lamp of the bike is on, and the number of programs does not grow on the way in.
  - After the end: fog, `device.near`, `device.far`, thrift, light, hour, mist, sound, shares and shadow are what they were; season and snow stay as chosen.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Decisions:
  - Eye height follows with rate 9 a second, held within 0.3 m; a difference of more than 2 m, or more than 3 m sideways in one picture, is a jump: dark, and no gliding.
  - Heading of the view: smooth with rate 6 a second. Steps: dark within 0.08 s, turn by 30 degrees towards the bike once it is 30 degrees off, light again within 0.12 s.
  - Edge: the veil of the trial times 0, 0.6 or 1.1.
  - Levels: the table of the trial, but the lightest sees 450 m, too, with `near` 110 and `drop` 240; gardens, kerbs, bus stops and walkers (half as many on the lightest) at every level; crows from the third on. The lamp of the bike belongs to every level and to both compilations; shadow and the four street lights from the third on.
  - Fog: `density = max(mood, 1.9 / sight)`; the colour is that of the mood when its fog is the thicker one, else `light.skyLow`. `Levels.mood()` notes the new values of the sky and applies the level again.
  - Paused: the menu is open, or `visibilityState` is not `'visible'`. Coming back calls `Buttons.hush()`.
- [ ] **Step 4:** Run `ride.mjs`, `trial.mjs`, `hooks.mjs`. Expected: `ALL OK` each. Look at the pictures of both eyes at each level, straight ahead, down at the bar and shoes, and behind. Commit.

### Task 5: The small board

**Files:**
- Create: `src/vr/board.ts`; Modify: `src/vr/mode.ts`
- Test: `tools/headset/board.mjs`

**Interfaces:**
- Consumes: `lines`, `Lessons`, `Game.notes`, `Game.street`, `Game.firs`.
- Produces: `class Board { readonly mesh: THREE.Mesh; show(lines: Line[]): void; readonly text: string }`; `text` is what stands there, for tests.

- [ ] **Step 1: Write the failing test** `board.mjs`: the board shows street, speed and firs; a note of the page (`velo.ui.toast('Probe', 'Text', 2)`) appears and goes after 2 s; notes named `Gute Fahrt!` and `Festgefahren?` never appear, because they speak of keys; the lessons come one after the other; `XR.sources()` and `XR.sources('hands')` show `Bitte die Controller nehmen`, and the bike rolls out; with the bike against a wall until it is stuck, `A Zurück auf die Strasse` appears, and A brings it to a way in the dark; no numbers about pictures without `?info`; the canvas is sent to the graphics card at most 4 times a second while riding; no `dialog[open]` at any time.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Place as in the trial, above the handlebar, but carried by the calm view instead of the bike. Drawn only when a line has changed. "Stuck" stays on offer until used or until the bike is 3 m away.
- [ ] **Step 4:** Run it. Expected: `ALL OK`. Look at the board in the picture: readable at 25 pixels per degree, and it does not hide the way. Commit.

### Task 6: The menu

**Files:**
- Modify: `src/vr/board.ts`, `src/vr/mode.ts`
- Test: `tools/headset/menu.mjs`

**Interfaces:**
- Consumes: `layout`, `hit`, `parse`, `Switches`, `Life.share`, `setSeason`.
- Produces: `class Menu { open(rig, view): void; close(): void; point(ray: THREE.Ray | null): void; choose(): Cell | null; readonly opened: boolean }`.

- [ ] **Step 1: Write the failing test** `menu.mjs`: B opens, everything stands still, B closes. A helper points a controller at the middle of a cell and pulls the trigger. Every cell of the layout, once: the choice is on, and the game shows it (hour, season, snow, fog, share of cars and people, sound, edge, turning, aim of the pace). The trigger that chooses does not hop after closing. With `XR.sources('left')` the left hand points and chooses with its trigger. A miss chooses nothing. "Hilfe" shows the page and comes back. "Zurück auf die Strasse" closes and jumps in the dark. "3D-Brille verlassen" ends the session. After a reload of the page all choices are there again; with `localStorage` throwing on every access all of it works, only without memory.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** The board is 0.95 m wide, stands 1.15 m ahead of the eye where the view heads when it opens, 0.25 m below eye height, tilted towards the eye. Pose of the controllers: `renderer.xr.getFrame().getPose(source.targetRaySpace, renderer.xr.getReferenceSpace())`, placed by the matrix of the rig; not `getController`, which hangs on events. A thin ray and a dot, the cell under it lit. The veil is off while the menu is open. Kept under `velo-headset-wahl`, only what was chosen by hand, except season and snow, which `src/season.ts` keeps. Pieces of the picture that a new hour or season compiles are compiled in the dark, not in view.
- [ ] **Step 4:** Run it. Expected: `ALL OK`. Look at both pages of the menu by day, at night and in the fog. Commit.

### Task 7: Level by itself, page, lost picture

**Files:**
- Modify: `src/vr/mode.ts`
- Test: `tools/headset/pace.mjs`

**Interfaces:** Consumes `Pace`, `Levels.apply`, `showInfo`, `restart`.

- [ ] **Step 1: Write the failing test** `pace.mjs`: pictures 1/40 s apart bring the level down after 2 s, and pictures 1/72 s apart up after 10 s more; a pause (menu, `XR.hide`) and the time while a part of the town is fetched count neither way; one gap of 2 s does not count as a bad second. After the end the page shows `Nochmals starten` and no summary; with `?info` the summary of the trial. A lost picture ends the session and leaves the note on the page; the next start begins one level lower; after the second loss in a row the button is gone and a link leads to the game without glasses (`?flat`); a ride of 60 s that ends in order forgets the losses. A refused session gives the message of the trial. A browser without a headset says so.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** The first level is the second lightest, afterwards the one reached last (kept under `velo-headset-stufe`, and the losses with it). Losses are counted from `webglcontextlost` during a session only, never from a page that was closed. Text after the second: `Das Bild ist zweimal verloren gegangen. Ohne Brille geht es weiter:` and the link `Ohne Brille fahren`.
- [ ] **Step 4:** Run it. Expected: `ALL OK`. Commit.

### Task 8: Numbers, comparison, handover

**Files:**
- Create: `tools/headset/places.mjs`
- Modify: `tools/headset/README.md`, `README.md` (one line on `?vr`)

- [ ] **Step 1:** `places.mjs`: draw calls and triangles per eye at six places (Bahnhofbrücke, old town, Hauptgasse, Hagmatt, Postkreuzung, Trimbach centre) in eight directions, each level; prints mean and highest as a table. Limits of the spec: 150 calls and 1.0 million in the lightest level, 250 and 1.5 million in the second. Correct `thrift`, `far`, `soil` and `parts` of the table to come as near as the look allows. What stays above is reported, not hidden: lighter ground and streets are no condition for this stage.
- [ ] **Step 2:** Memory: ten times start, 20 s of riding, menu, end. Geometries, textures and programs after the tenth are those after the second, within 5%.
- [ ] **Step 3:** `normal.mjs new` against `base` of Task 1: same requests, no headset file, `velo.info()` equal, pictures equal within the noise noted there. Main file at most 3 kB larger. The controls on the phone and with keys: the ready scripts named in the brief.
- [ ] **Step 4:** All scripts once more, and `node --test tools/headset/test/`. Expected: all pass. Commit. Write the handover: what is done, what was measured, what is a guess.
- [ ] **Step 5 (controller):** join, build, look at the pictures, publish, compare the published files, and ask the user for a ride at `?vr=neu&info`.
