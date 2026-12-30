# The town grows out of its map: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the game loads, houses grow out of a map of Olten and Trimbach; the camera then falls through a cloud into the real town. Nothing stands still for longer than 100 ms, and the game is ready no later than today.

**Architecture:** Long work becomes generators that one helper, `inSlices`, works off between pictures. Shapes and pictures that constructors make are made beforehand into caches, so the constructors stay whole and nobody ever sees half an object. The prologue is a scene of its own, drawn through `Post` by the renderer of the game. One animation loop: first the table, then the game. The cloud is a layer of the page over the canvas.

**Tech Stack:** TypeScript 7, three.js r188, Vite 8, Node 26 (`node --test`), headless Chrome through `tools/headset/chrome.mjs`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-loading-prologue-design.md`

**Before Task 1:** the map in the headset is merged (it changes `main.ts`, `vr/types.ts`, `vr/mode.ts`, too). Line numbers below are those of commit `ad3be17`; look for the names.

## Collisions between design and code, with the answer this plan takes

1. **The canvas has no depth buffer on computers** (`antialias` and `depth` are `device.direct`). Boxes drawn straight to it would lie over each other in any order. The table is drawn with `post.render(scene, camera, 1)`, which has depth and smooth edges and no occlusion.
2. **The exposure of the renderer changes in the middle of loading**: `mood()` calls `sky.set`. All materials of the table have `toneMapped: false`, and no lights.
3. **Animation frames cannot pace the loading.** `normal.mjs` holds them back until `ready`, and a hidden page gets none. The helper breaks through a `MessageChannel`; loading never waits for a picture.
4. **Random numbers**: every object of three.js takes four numbers from `Math.random` for its uuid, and `Snow` takes its flakes from there. One object more or an earlier break changes the flakes. `Snow` gets `random(…)` of `kit.ts`; after that nothing that is seen depends on the order at the start.
5. **far.bin leaves buildings out**: those of `src/town-buildings.ts` (Stadthaus, Stadtkirche, hospital, silo and others), the covered bridge, the bodies of churches; `farHouses` also skips the castle. They come from `wallPos` and `roofPos` of the first tiles, as `Buildings.plain` reads them, once `loadWorld` is through. The bridge stays flat.
6. **far.bin holds 19,667 houses, 12,650 of them beyond the communes**, without colours of their own. Only the 7,017 of the communes grow; the others stay printed on the map.
7. **Trees**: 29,923 single ones, and woods only as cells of 8 m (158,463 inside, 223,158 outside). Single trees grow, and one of four cells of wood inside; phones take half of both.
8. **Firs are in town.bin, not in far.bin.** Their beams come when the world is there. Like in the game only those not found yet; whoever has all sees none.
9. **The place of the map is in town.bin** (`box`), which comes later than the picture. `prologue.ts` holds the corner (-3816, -3976) and 2 m a pixel; a test compares them with town.bin.
10. **A house of 10 m is invisible from 5 km.** Heights are drawn about six times as high (`TALL`) and sink to the true ones during the dive; the camera looks down at 45 to 55 degrees and shows about 3 km around the start, not all 8.5 km.
11. **The map takes 49 MB unpacked**, 65 with mip levels, and is 4,242 pixels high: more than some phones accept (4,096), and at the moment when memory is tightest. Phones take a half each way (16 MB), `safe` a quarter.
12. **The flight of today does not begin above the bike** but on a circle around the old town, also with `?x=&z=`. The dive goes to the point of the circle where the game begins (`a = 2.2`, height 500); only the wave starts at `x`, `z`. "Same camera" holds there. The table lies at height 398, the point the circle looks at.
13. **Without a press the picture has to change scenes as well.** The dive runs at `ready` in any case; pressed early, the flight to the bike follows without a stop.
14. **`begin()` needs the finished game**: ride, toasts, `win()` with the golden bike. An early press is only remembered; `begin()` runs inside the cloud. But browsers start sound only within the press: `Sound` is made first, and the press calls `sound.start()`.
15. **"3D-Brille starten" is enabled before `ready` today**, and a session takes over the animation loop. With a table in that loop it would draw into the glasses. The button is enabled on arrival.
16. **Compiling both sets of shaders for the headset stays in one piece** (`Mode.prepare` switches lights around it). On the Quest the table may stand still there. Not cut in this plan; the measured time goes into the report.
17. **More to download before `ready`**: map.webp was not fetched at all, far.bin now competes with needed files: together 0.67 MB earlier than today. WebP textures should save more. Tasks 6 to 8 are published only if `ready` is not later; else Task 9, which needs none of them, goes first.
18. **The textures are not photos**: red and green hold slopes, and the JPEG files have full colour resolution. Lossy WebP halves it. See Task 9.
19. **`normal.mjs` reports every new request as a difference**, also new source files of the development server and map.webp. It gets a list of what may differ.
20. **"First picture 0.5 s after the program"** can hold on a fast line only: it needs map.webp (0.26 MB). A `preload` in `index.html` fetches it beside the program. With the slow line the time is reported, not promised.

## Order

1, 2, 3, 4, 5 (published on its own), 9 (published after Tobias has seen the pictures), 6, 7, 8 (published together), 10.

## Global Constraints

- The game after the dive is as before: `tools/headset/normal.mjs` ends with `SAME`, with only the named requests allowed to differ. `node tools/headset/{hooks,ride,menu,board,pace}.mjs` print `ALL OK`.
- `ready`: median of five runs in turns with the commit before not later than its median plus 3 %, first and second visit, Mac and imitated phone. A miss is reported with numbers, not hidden.
- UI texts: Swiss-style standard German (ss, never ß), no generic masculine. Code, comments, docs, commit messages: English. Comments in the manner of the files around them.
- `pnpm` only, no new packages, no new data files. The repository is public: no paths of this computer, no pictures of test runs.
- Order of random numbers inside each seeded generator (`random(42)` in `Life`, `random(7)` in `People`, those of the shapes) stays: slices never change the order of work inside one generator.
- Measuring alone on the computer. Server and browser of one's own, stopped by pid. Every wait has a limit. Work outside of temporary folders, commit often.

## Review Focus

1. Pressed early, then loading fails: the message of the failure is seen, nothing starts, no sound goes on. (Task 7, 8)
2. The page is hidden while it loads, or during the dive: loading goes on, and on return the dive ends in the right scene. (Tasks 2, 7)
3. far.bin or map.webp arrives after `ready`, or never: no error, no wait, nothing of the table is made afterwards. (Task 8)
4. The headset is entered in the second in which the dive runs, or the graphics context is lost there: one loop, one scene, the page for a lost context works. (Task 8)
5. After the dive `renderer.info.memory` and `renderer.info.programs` are as without a prologue, and no listener or promise still holds the arrays of the table. (Task 7)

## Files

| File | Responsibility |
|---|---|
| `tools/start/serve.mjs`, `times.mjs`, `README.md` (new) | repeatable measurement |
| `src/slices.ts` (new) | `inSlices`, `atOnce`, `lap` |
| `src/bike-parts.ts` (new), `src/plants.ts`, `src/leaves.ts`, `src/surface.ts`, `src/cars.ts`, `src/cyclist-shape.ts` | shapes and pictures made beforehand |
| `src/buildings.ts`, `src/facade.ts`, `src/town-buildings.ts` | fronts as a generator |
| `src/warm.ts` (new), `src/life.ts` | the first picture in pieces |
| `src/far-list.ts` (new), `src/prologue.ts` (new) | houses and trees of far.bin; the table |
| `src/cover.ts` (new), `index.html`, `src/style.css` | button, early press, cloud |
| `src/main.ts` | order of the start, one loop |
| `tools/start/prologue.mjs`, `tools/start/test/*.test.mjs` (new) | proof |

---

### Task 1: A measurement that can be repeated

**Files:** Create `tools/start/serve.mjs`, `tools/start/times.mjs`, `tools/start/README.md`; modify `tools/headset/normal.mjs`, `src/device.ts` (`step`)

**Interfaces, produces:**
- `serve.mjs <folder> <port> [--rate=<kB/s>] [--delay=<ms>]`: static files, gzip for html, js and css only (as GitHub Pages), `max-age=600`. The slow line is made here and not in Chrome: files of the workers must be slowed, too.
- `step(what)` also calls `performance.mark('velo:' + what)`.
- `times.mjs <folder> [<folder to compare>] [--phone] [--runs=5]`: production builds, two folders in turns, one profile per run. For first and second visit it prints medians: time of every step, `ready`, first picture of the table (0 without one), longest standstill with its time and the step it lies in, sum of all standstills over 50 ms. `--json` for later comparison.
- `--phone`: 393 x 852, touch, user agent of an iPhone, `Emulation.setCPUThrottlingRate` 4, 1,500 kB/s, 60 ms. The README says what this is not: no iPhone, the workers are not slowed, the graphics card is that of the Mac.
- `normal.mjs new [part of an address …]`: requests that contain one of them may differ and are printed as `allowed`.

- [ ] **Step 1:** Standstill: the longest gap between two messages of a `MessageChannel` that posts to itself, from a script put in before the page, checked against `PerformanceObserver` `longtask`. A test page that blocks for 300 ms must give 300 ± 20.
- [ ] **Step 2:** Print the parts of the synchronous stretch as well: with `--profile` the children of `main`, in the way of `Profiler.start` with 1 ms, names as `function@file:line`; needs a build with `--minify false`.
- [ ] **Step 3:** Five runs of the present commit, Mac and phone. Expected on the Mac: near 7.5 s and 4.0 s, `facades` 607 ms, `Life` 513, first picture 485, `Bike` 456, `Nature` 240, `Tunnels` 92. Two series of the same commit differ by less than 3 % in `ready`; if not, find out why first.
- [ ] **Step 4:** Look at what the known numbers do not name: `new World` (`lengthen`), the loop over `world.put` at the end of `loadWorld`, the longest `tiles.longestStep`. Write the table into the README.
- [ ] **Step 5:** `normal.mjs base` for all later tasks. Commit: `Start: times of the steps and the longest standstill, measured the same way every time`

### Task 2: The helper, and breaks between the parts

**Files:** Create `src/slices.ts`, `tools/start/test/slices.test.mjs`; modify `src/main.ts` (from `await loading` to `await tiles.visit`), `src/tiles.ts` (`loadWorld`, `visit`), `src/snow.ts` (flakes)

**Interfaces, produces:**
```ts
// slices.ts
/** Works a generator off and lets events and pictures through whenever `budget` milliseconds are used up. Never waits for a picture: a hidden page has none. */
export function inSlices<T>(work: Generator<void, T>, budget?: number): Promise<T>;   // 12
/** The same without a break, for tests, the robot and jumps. */
export function atOnce<T>(work: Generator<void, T>): T;
```
- The break is one message through one `MessageChannel` of the module; not `setTimeout` (4 ms each, one second in hidden pages), not `requestAnimationFrame`.
- `main()`: the declarations of lines 88 to 97 become a local generator `function* build()` with `yield` between two parts and the finished parts as its result, so that the names stay `const` in `main`. Order of the parts unchanged. `ground.far.fill`, `hills` and `badi` keep their places.
- `loadWorld`: the last loop becomes `for (…) { world.put(t); yield; }` in slices.
- `visit(…, all = true)`: after an `update` that had work a break through the channel, else 5 ms as now. Jumps while riding stay as they are.
- `playing` and what `lost(…)` reads are declared before the first `await`.

What may happen in a break, and why it does no harm: `resize` (camera, renderer, post exist), a lost context (above), files that arrive (`Far.fill` and `hills` are asked for after the parts), keys (`input.onKey` is empty). `tiles.update` must not run before `buildings.facades` is through.

- [ ] **Step 1:** Failing tests: result and errors of the generator come through; 100 steps of 2 ms with budget 12 give breaks at least every 16 ms; without `requestAnimationFrame` in the surroundings it ends; `atOnce` never breaks.
- [ ] **Step 2:** `Snow`: `Math.random` of the flakes becomes `random(96)`. Picture of falling snow before and after, by eye.
- [ ] **Step 3:** Implement. `normal.mjs new slices.ts` prints `SAME`; `times.mjs`: `ready` within the limit, longest standstill now that of the largest part, not the sum.
- [ ] **Step 4:** Commit: `Start: the page breathes between the parts of the town`

### Task 3: Bike, trees and Tunnels: shapes made beforehand

**Files:** Create `src/bike-parts.ts`; modify `src/bike.ts` (`build` only, lines 65 to 97), `src/plants.ts` (`shapes`), `src/leaves.ts` (`plantTexture`), `src/surface.ts` (`grain`), `src/main.ts` (`build`)

**Interfaces, produces:** generators that fill a cache; whoever comes without them makes the thing at once, as now.
- `bike-parts.ts`: `export function* preparing(): Generator<void>`, `export function parts(): Parts` with `frame, rear, front, hands, wheel, cranks, shoe, trunk, head, scarf`. One `yield` after each of the ten builders of `velo.ts`, `rider.ts`, `hands.ts`. `parts()` hands them out once and forgets them (the bike paints its own colours into them, `keepPaint`).
- `plants.ts`: `shapes()` keeps its result until `Nature` has taken it; `export function* growing()` makes the five kinds with a `yield` between. If one kind is still over 50 ms: `yield` every 32 rounds of the `while` in `Shape.build()`, which compares every card with every other.
- `leaves.ts`: `export function* painting()`: the body of `plantTexture()` with a `yield` after every `draw`, `bark` and `hide`. Mind `made`: set only at the end; a second caller meanwhile must get the same texture, so nobody but `main` calls during the slices.
- `surface.ts`: `export function* graining()`: `yield` every 32 rows in both loops of `grain()`. It is called first by `Tunnels.tube` and is probably most of the 92 ms there.
- `main`: these four run before the constructors that need them, in the order `graining, painting, growing, preparing`.

Complete right away, unchanged: `Walker` takes geometry, `userData` and `limbs` from `bike.person`; `Character`, `Eyes`, `Contact` take the bike; `Crows` reads `nature.group.children[0…4]` and their arrays, which are there only before the upload; `robot.ts` makes a bare `Bike` and needs none of this.

- [ ] **Step 1:** Implement one file after the other, `times.mjs --profile` after each.
- [ ] **Step 2:** A single `cast()` over 50 ms (the hands have the smallest cells, 2.4 mm): make `cast` the `atOnce` of a generator that yields between its three loops and after every 200 blocks of the first one. Otherwise leave it alone.
- [ ] **Step 3:** `Bike`, `Nature`, `Tunnels` each under 100 ms without a break on the Mac. `normal.mjs new slices.ts bike-parts.ts` prints `SAME`; a picture of the rider from near (`velo.look`), standing, riding and on foot, equal to before.
- [ ] **Step 4:** Commit: `Start: bike, trees and the grain of the walls are made in slices`

### Task 4: Life and the fronts

**Files:** Modify `src/cars.ts` (`models`, line 729), `src/cyclist-shape.ts` (`shape`, line 66), `src/cyclists.ts` (one line, `shapes`), `src/facade.ts` (constructor, line 222; `faces`, `lettering`), `src/town-buildings.ts` (constructor, line 36), `src/buildings.ts` (`facades`, line 91), `src/main.ts` (`build`, line 99)

**Interfaces, produces:**
- `cars.ts`: `export function* modelling(): Generator<void>` fills `made`: for each of the six types a `yield` after `paintCar`, after `picture.textures()` and after each of the three `geometry(shape, detail)`. `Model.geometry` finds them in `full`. `Parking` profits, too.
- `cyclist-shape.ts`: `shape(q)` keeps its result until it is taken; `export function* forming()`: for each `q` a `yield` between `bikes`, `rider` and `kit.build()`; inside `rider` between `limb`, `hands` and `head` if still over 50 ms.
- `facade.ts`: the constructor keeps the fields and `ids`; `*build(): Generator<void>` has the rest: `faces()` (as `yield*`; a `yield` every 200 triangles of its first two loops and after every face of the last one, whose `outside()` is the slow part), `findEaves()`, then a `yield` after **each front** in `for (const face of some)`, after every house, after `lettering()`, and every 40 houses in the loop that makes the meshes.
- `town-buildings.ts`: the same split; a `yield` after every group of names.
- `buildings.ts`: `*facades(tiles): Generator<void>`; `yield` after each `merge`. `detailed`, `hung`, `shaped` and `churches` are set where they are set now, before it returns.
- `main`: `await inSlices(buildings.facades([...world.loaded]))`.

Complete right away: `Life`, because `Tiles` takes `life.layer`, `mood` takes `trainWindows`, `crows.folk` and the finale take from it: its constructor stays whole. `buildings.facades` must be through before the first `tiles.update` (`attach` asks `detailed`, `onLoad` asks `hung`); `Game.fronts` looks for the group with more than 100 children afterwards. `People` already builds its bodies in slices (`body.ts`).

- [ ] **Step 1:** Cars and cyclists; then `times.mjs --profile`: what is left of `Life`? Expected suspects: `Streets` (all streets into cells), `People` (some 60 lists and their materials), `Signals`. Over 100 ms: `Streets` is made by `main` in a part of its own and handed to `Life` as a second argument.
- [ ] **Step 2:** The fronts. The order of `signs` and of the seeds in `Panes` must not change: same loops, only with `yield`.
- [ ] **Step 3:** No standstill over 100 ms up to the step `tiles`. `normal.mjs new slices.ts bike-parts.ts` prints `SAME` (the camera `old-town` looks at the fronts). With `?q=safe` `plain` still runs, and a picture of the old town is as before.
- [ ] **Step 4:** Commit: `Start: traffic, people and the fronts of the old town in slices`

### Task 5: The first picture in pieces

**Files:** Create `src/warm.ts`; modify `src/life.ts` (`fill`, `update`), `src/main.ts` (`frame`, from `step('shaders')` to `frame(0)`), `src/vr/levels.ts` (`casters` moves out)

What the 485 ms consist of, read from the code; Step 1 measures each:

| Piece | Where | Answer |
|---|---|---|
| the town is peopled | `life.update` → `fill`: 70 cars with their lanes, 260 walkers, up to 200 tries for groups, cyclists, swans | generator |
| the small map, trees around the camera | `ui.update` → `atlas.sheet`, `nature.refill` | stay; one task each |
| shaders of the shadows | not covered by `compileAsync`, which knows only `object.material`; linked at their first use, waiting | `casters` in slices |
| first use of every program | `getProgramInfoLog`, uniforms, attributes | asked for one by one after `compileAsync` |
| pictures | five surfaces, plants, grain, twelve of the cars, letters, far view, each with mip levels | `renderer.initTexture`, one a step |
| corners of all tiles, fronts, bodies | `bufferData` at the first drawing; `show()` asks for all of them | drawn group by group |

**Interfaces, produces:**
```ts
// warm.ts
/** Compiles part by part: starts a few materials, breaks, waits for all of them at the end. */
export function compiled(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null): Promise<void>;
/** Everything the first picture would do at once: programs, pictures, shadows, then one group after the other. */
export function* warming(renderer: THREE.WebGLRenderer, scene: THREE.Scene, draw: () => void): Generator<void>;
/** From src/vr/levels.ts, which now calls it at once. */
export function* casters(renderer: THREE.WebGLRenderer, scene: THREE.Scene, shadow: THREE.LightShadow): Generator<void>;
```
- `compiled`: `renderer.compileAsync(part, camera, scene)` for the children of the scene. **A part that contains a light is not handed over but its children are**: three.js would count the light twice and build other shaders (`bike.group` has the lamp). The render target is set before every part and put back after it, because the table draws in between.
- `warming`: textures are collected from the materials and their uniforms. For the groups: all meshes hidden, lights never; then shown in slices of about 40 meshes, each slice followed by `draw()`. Every object's `visible` is as before at the end, also after an error.
- `life.ts`: `*filling(x, z, y)` is the body of `fill`, with a `yield` after every 10 cars, 20 walkers, 10 groups; `fill` is `atOnce` of it. `filled = true` lets the next `update` leave out both `fill` and `renew`, or the generator `random(42)` would run differently.
- `main.ts`: `frame(dt)` is `advance(dt); draw();`. Order: `compiled`, `post.compile`, headset, `life.filling`, `advance(0)`, `warming(draw)`, `draw()`. `advance(0)` before the first drawing, as now: people and cyclists learn the place of the eye from the first picture.

- [ ] **Step 1:** Measure the six rows with `performance.mark` around them; enter the numbers in the README. Where one is under 20 ms leave it out of the work.
- [ ] **Step 2:** Implement the rows in the order of their size.
- [ ] **Step 3:** The number of `renderer.info.programs`, `memory.geometries` and `memory.textures` after `ready` is the same as before. No first use of a program in the first 300 pictures of a ride that was not there before.
- [ ] **Step 4:** Longest standstill up to `ready` 100 ms or less on the Mac; phone: number in the report. `normal.mjs` `SAME`; `ride.mjs`, `pace.mjs`, `hooks.mjs`, `trial.mjs` `ALL OK` (casters was theirs).
- [ ] **Step 5:** Commit: `Start: the first picture comes in pieces`. From here on this can be published on its own.

### Task 6: The table

**Files:** Create `src/far-list.ts`, `src/prologue.ts`, `tools/start/test/far-list.test.mjs`, `tools/start/prologue.mjs`; modify `src/far-houses.ts` (reads through `far-list.ts`, exports `shape`), `src/buildings.ts` (the reading of `plain` as a function of its own), `src/tiles.ts` (`loadWorld` takes a `Fetcher`), `src/textures.ts`, `src/post.ts` (`render`), `src/main.ts` (beginning), `index.html`, `src/style.css`

**Interfaces, produces:**
```ts
// far-list.ts, pure
export interface Houses { n: number; x: Float32Array; z: Float32Array; long: Float32Array; wide: Float32Array; turn: Float32Array; eaves: Float32Array; rise: Float32Array; kind: Uint8Array; beyond: Uint8Array; wall: Uint16Array; roof: Uint16Array }
export function houses(file: { head: unknown; arrays: Record<string, ArrayLike<number>> }): Houses;
export function trees(file: …, every: number): { x: Float32Array; z: Float32Array; high: Float32Array };   // single trees, and one of `every` cells of wood
// prologue.ts
export const MAP = { x: -3816, z: -3976, step: 2 }, TALL = 6, TURN = 2;   // TURN: degrees a second
export class Table {
  constructor(renderer: THREE.WebGLRenderer, post: Post, at: { x: number; z: number }, calm: boolean);
  readonly camera: THREE.PerspectiveCamera;
  map(picture: ImageBitmap): void;
  town(file: TownFile): Generator<void>;                                   // copies what it needs
  marks(tiles: Iterable<Tile>, firs: [x: number, z: number][]): Generator<void>; // buildings missing in far.bin, beams
  /** Real progress, 0 to 1. The wave runs after it, never ahead. */
  progress: number;
  tick(now: number): void;
  dispose(): void;
}
// post.ts
render(scene, camera, level = this.level): void
```
- Files: `map.webp` by `fetch` and `createImageBitmap` with `resizeWidth` by `device.kind` (1, 1/2, 1/4), `<link rel="preload" as="fetch" crossorigin>` in `index.html`. `far.bin` once: `const far = patient(() => fetcher.far())`, for the table and later for `ground.far.fill`. The table must not change its arrays. `loadTextures` begins when both are here, or after 1.5 s.
- One instanced mesh for houses (shape of `far-houses.ts`), one for trees (a cone of five sides on phones, eight else), one for the marks, one for beams. Shader materials of a few lines: colour times a fixed light by the normal, `toneMapped: false`, no fog. `settle()` for the rows. Beyond the paper the colour of the page, `#a9bcc4`.
- Wave: every house has its distance from `at`, 0 to 1; its height is `smoothstep(front - width, front, …)`. Trees follow 0.08 behind, beams last. `front` goes after `progress` with at most 0.6 a second and is 1 at `ready`.
- Progress from the times of Task 1, not by feeling: files, parts, fronts, tiles, shaders, first picture each with their measured share. `bar` gets the same number.
- Class `table` on the body with the first picture: hides `#bar`. In this task the table simply goes at `ready` with the fade of `.away`, so that it can be published; the button is enabled at `ready` as today.
- `renderer.setAnimationLoop(table.tick)`; at the end `setAnimationLoop` of the game takes its place. Never two loops.

- [ ] **Step 1:** Failing tests: 19,667 houses, 7,017 of them not `beyond`; first and last house equal to what `farHouses` computed before; 29,923 single trees; the corner of `MAP` equals `box` of town.bin and the size of map.webp fits.
- [ ] **Step 2:** `far-list.ts`; `farHouses` uses it: `normal.mjs` `SAME`.
- [ ] **Step 3:** The table. `prologue.mjs look`: pictures at progress 0, 0.25, 0.5, 0.75, 1, at 1280 x 800 and 393 x 852, at the Bahnhofbrücke and at `?x=-60&z=-1700`. Look at them: is the growing seen at once, is the title readable over it, do Stadthaus, churches and castle stand?
- [ ] **Step 4:** `times.mjs`: first picture of the table at most 0.5 s after the program on the Mac; `ready` within the limit; a picture of the table takes the main thread under 3 ms, else fewer pictures while loading (every second one), not fewer houses.
- [ ] **Step 5:** After `dispose`: `renderer.info.memory` and `programs` as without a table.
- [ ] **Step 6:** Commit: `While the game loads the town grows out of its map`

### Task 7: Early press, dive and cloud

**Files:** Create `src/cover.ts`; modify `src/prologue.ts` (`dive`), `src/main.ts` (`begin`, `go`, `input.onKey`, end of `main`), `src/audio.ts` (no change expected), `index.html` (`#cloud`), `src/style.css`, `tools/headset/normal.mjs`

**Interfaces, produces:**
```ts
// cover.ts
export class Cover {
  constructor(onPress: () => void);                 // button, Enter and Space, until `over`
  readonly pressed: boolean;
  offer(): void;                                    // first picture: 'Losfahren'
  failed(text: string): void; over(): void;
}
// prologue.ts
/** Falls to the place and view of `to`; `cloud` hears how thick it is, 0 to 1; `change` is called once, at 1. */
dive(to: THREE.PerspectiveCamera, cloud: (much: number) => void, change: () => void): void;
```
- `Losfahren` can be pressed from the first picture of the table on. Pressed early it reads 'Gleich geht es los' (with `aria-live="polite"`), a second press does nothing.
- The press makes the sound start (`new Sound()` is the first thing in `main`); all else of `begin()` waits for the arrival.
- `#cloud` lies between canvas and cover: white with two soft gradients, no `filter`; the dive sets `opacity` and `scale`. Fall 0.9 s, out of the cloud 0.6 s. The table keeps `TALL` until the fall and is at true heights when the cloud closes.
- `arrive()` in `main`, once: `table.dispose()`, loop of the game, `velo.arrived = true`, `begin()` if pressed. The clock of the game begins here, so it draws the same pictures as before.
- `velo.begin` (tests) arrives at once and then begins. `ready` on the body stays what it was: the town is built.
- `normal.mjs`: after `ready` it steps until `velo.arrived !== false`, then counts its 180 pictures.

- [ ] **Step 1:** `prologue.mjs press`, failing first, with real touch events (`Input.dispatchTouchEvent`) and with the mouse and Enter: early, during the dive, late, twice, not at all. Assertions: `playing` begins only after `ready`; `sound.ctx.state` is `running` after an early press by touch; without a press the camera circles for 10 s and a press then glides down; the toast 'Gute Fahrt!' comes once.
- [ ] **Step 2:** `prologue.mjs seam`: place, direction and opening of both cameras at the change agree to 1e-3; at that picture the cloud is 1.
- [ ] **Step 3:** With all firs found in `localStorage`: the toast of the golden bike comes after the arrival, the bike is golden, no error.
- [ ] **Step 4:** Implement; pictures of the dive every 0.15 s, wide and upright, by eye: no jump, no flash after the cloud.
- [ ] **Step 5:** Page hidden during loading and during the dive (`Page.setWebLifecycleState`, then back): ends in the town. `normal.mjs` `SAME`, `info.memory` and `programs` as in Task 5.
- [ ] **Step 6:** Commit: `Losfahren can be pressed at once; the camera falls through a cloud into the town`

### Task 8: Weak devices, less motion, failures, headset

**Files:** Modify `src/prologue.ts`, `src/cover.ts`, `src/main.ts`, `src/vr/types.ts`, `src/vr/mode.ts` (`prepare`), `src/headset.ts` (the same), `tools/start/prologue.mjs`

- `calm` is `device.kind === 'safe'` or `prefers-reduced-motion`: houses stand from the beginning, no turning, no dive; the table is drawn only when something has come or the size has changed. The change is a fade through `#cloud`, 0.3 s each way. Early press as everywhere. `safe` shows no trees.
- Any error of the table (making it, a picture of it, a file) goes to `fault('prologue …')`, then `dispose`, class `table` off: bar and button as today. Loading knows nothing of it. An early press stays remembered.
- `main().catch`: `cover.failed(…)` with the text of today, also after an early press; the sound is suspended.
- `Mode.offer?(): void` enables '3D-Brille starten'; `prepare` only finds out whether it can. `main` calls it in `arrive()`.
- A lost context while the table is up: `finish('lost')` and the page of today; the choice of a level works without `me`.

- [ ] **Step 1:** `prologue.mjs fail`, failing first: map.webp 404; map.webp after 20 s; far.bin 404 (asked again for ever, so: never); far.bin after `ready`; town.bin 404 with an early press; a shader of the table that does not compile; `WEBGL_lose_context` while the table is up. Each: no uncaught error, the right words on the button, and where the town can load, it rides.
- [ ] **Step 2:** `prologue.mjs calm`: `?q=safe` and `Emulation.setEmulatedMedia` with less motion: two pictures 2 s apart are the same; the ride begins.
- [ ] **Step 3:** `prologue.mjs headset`: `?vr` with the stand-in: the button is disabled until the arrival; a click right after it starts the session; the bench scripts of the headset pass unchanged. Time of `prepare` in the report.
- [ ] **Step 4:** Implement; all parts of `prologue.mjs` print `ALL OK`.
- [ ] **Step 5:** Commit: `The table on weak devices, with less motion, and when something fails`

### Task 9: Textures as WebP

Needs Task 1 only and may go before Task 6 (see collision 17).

**Files:** Modify `tools/build_textures.py` (`save`), `src/textures.ts` (names), `public/textures/*`, `README.md` if it names the files

- Made from the originals in `data/raw/textures`, not from the JPEG files. If they are not there: stop and say so.
- `cobble-color` is a picture: lossy WebP. The other four hold slopes in red and green: lossy WebP keeps colour at half resolution only. Try in this order and take the smallest that passes: lossy with `use_sharp_yuv`, near lossless, lossless; if none is smaller, the JPEG stays for that file.
- Passes: mean error of red and green against the original no larger than that of the present JPEG, and no difference seen side by side.

- [ ] **Step 1:** Table of size and error per file and variant.
- [ ] **Step 2:** Pictures side by side from 1.5 m above cobbles, asphalt, a plastered wall and a roof, by day with low sun; by eye, at full size.
- [ ] **Step 3:** `normal.mjs` will say `DIFFERS`: name the share of pixels, look at the pictures, take a new `base` afterwards. This is the only task that may change pixels, and Tobias sees the pictures before it is published.
- [ ] **Step 4:** `times.mjs`: `ready` before and after, both lines. Commit: `Textures as WebP`

### Task 10: What nobody needs at once is built after `ready`

**Files:** Modify `src/main.ts` (`build`), and the one file of each part that moves

- Rule: a part may move only if it is not seen from the circle or during the 3.2 s of the flight, nothing in `advance` or in a constructor needs it, and it costs 30 ms or more by the measurement of Task 5. It is built in slices of 4 ms a picture, and is there before anybody can use it: whoever is quicker waits for it with `atOnce`.
- To be looked at: the figure on foot (`Walker`, invisible until one gets off, but `Character` and `Jetpack` hold it), jetpack and its effects, `Stands`, gloves and scarf outside winter, shaders of what is hidden.
- Not to be moved: anything that `world.blocked` asks, tiles within `READY`, the bike.

- [ ] **Step 1:** Table: part, time, who needs it, may it move. If nothing is worth 30 ms, the task ends here with that table.
- [ ] **Step 2:** Move one part after the other; after each `normal.mjs` `SAME`, `hooks.mjs`, `ride.mjs` `ALL OK`; getting off 0.5 s after landing works.
- [ ] **Step 3:** `times.mjs`, all four series against the commit before Task 1: the final numbers for the README and for the report to Tobias, with what to look at on the iPhone and the Quest.
- [ ] **Step 4:** Commit: `Start: what is needed later is built later`
