# A rocket from the trampoline: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The third bounce in a row on the trampolines of the Säli school shoots one through the clouds until the Earth is a small ball, and brings one back onto the same mat, in about twelve seconds.

**Architecture:** The game stands still as it does during a jump to another part of the town (`away`), and the rocket only moves the camera. Below the clouds the real town is drawn by the usual path. Above them one triangle over the whole canvas draws Earth, air and stars: its shader meets the globe by calculation, so there are no depths and no numbers from metres to thousands of kilometres. A white layer of the page hides the one change between the two. Everything is loaded at the first bounce and thrown away after the landing.

**Tech Stack:** TypeScript 7, three.js r188, Vite 8, Node 26 (`node --test` reads .ts), Python with numpy and Pillow for the picture, headless Chrome through `tools/headset/chrome.mjs`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-trampoline-rocket-design.md`

Line numbers are those of commit `b2e815b`; look for the names. "The prologue" is `docs/superpowers/plans/2026-12-30-loading-prologue.md`, built at the same time; nothing here waits for it.

## Collisions between design and code, with the answer this plan takes

**What is seen**

1. **How high the real town looks good.** The mats lie at (901, 554). The detailed far view ends at x = 1,976, only 1,076 m to the east; beyond it the ground has cells of 40 m instead of 4 m. With 62 degrees of opening at 16:9 that edge comes into the picture at 1,000 m, on wider screens at 770 m. The end of the hills (5,900 m to the east) would come at 5,500 m. So the cloud closes between 700 and 1,400 m and the town ends at 1,500 m. The first number may only go down after looking.
2. **From 1.5 km to 160 km in one step.** NASA has 500 m a pixel at best. Below 160 km one pixel of it would cover more than three of the screen. The jump lies inside the closed cloud. "Map from above" of the design is therefore not a stage of its own.
3. **Whole Earth plus one section is not enough**: at the edge of any section the next picture would be ten to twenty times too coarse. Instead four square pictures lie in each other around the trampoline, each four times as wide as the one before (half sides 256, 1,024, 4,096, 16,384 km; 1,024 pixels each). They blend softly, in one file. So the seams between Europe and ball do not need to be hidden at all.
4. **Fog, far plane, dome**: nothing to do. The camera of the game reaches 12,000 m, and the ground covers all of the picture up to the cloud. By day the fog takes little; on winter mornings it hides 45 % at 1,500 m, with `mist` everything from about 250 m. That is right: one leaves the fog of Olten.
5. **Shadows** reach only `reach` metres from the camera (130 while riding) and seen from straight above all of them would vanish at once. During the rocket: `130 + 1.25 * height`.
6. **Occlusion** ends at 160 m by itself. Above the clouds `Post` is not used at all: a triangle over the whole canvas needs neither depth nor smooth edges, so it is drawn straight to the screen. `src/post.ts` stays untouched, and the new `level` argument of the prologue is not needed.
7. **Exposure and tone mapping** belong to the town (ACES, by hour and snow). The shader of space has `toneMapped: false` and its own light. The jump in brightness lies inside the closed cloud, which is part of the page and has the colour of the hour: a white cloud at night would be a flash.
8. **Night, season, snow, mist**: the town below is as it is. The Earth has sunlight by the hour; at night Switzerland lies in the dark with a bright crescent at the rim, and enough blue light stays to see Europe. The picture is always that of July; no lights of cities, no clouds on the globe.
9. **One's own body** would stay on the mat, a second self seen from above. It leaves the picture upwards within 0.3 s, is not drawn during the flight, and falls back into the picture 0.3 s before the end. **The group of the bike must not be hidden**: it holds the lamp, and one light less makes three.js build every shader of the town anew. `bike.show(false)` hides only the frame. On foot `walker.group.visible`. From the player's own eyes the body is hidden at once.
10. **Which way is up**: the town keeps the direction of the ride, above the clouds north is up, or nobody recognises Switzerland. The turn lies inside the cloud.

**What stands still**

11. **`away` already does most of it**: `me.update` (with the clock of the jetpack), life and traffic lights, crows, `tiles.update` (so nothing is loaded or dropped because the camera is high) and `put` all wait for it. `badi.update(0, …)` runs in the other branch. The rocket sets the variable, not the class `away` on the body, which would fade the canvas. `thrown` is only reached from `me.update`, so `away` can never be true already.
12. **`nature.update` fills its set anew every 3 m of the camera, height included**: during the rise in every picture. Measured in Task 6; above 90 m the sets are empty. Only if it costs over 1 ms: call it below 120 m only.
13. **Adaptive quality** would take away passes for good because of two seconds over the town. The loop does not judge while the rocket is on, and `slow` starts at 0 after it.
14. **Sound**: `sound.update` gets a made-up speed for the wind (0 to 12 m/s), and `Infinity` for the train, whose frozen distance would hum all the way to space. `src/audio.ts` stays untouched. No new noise.
15. **Toasts and buttons**: the timers of the page run on, and 'Trampolin!' is still up at the third bounce. `ui.hush()` at the start; the class `rocket` hides hud, thumbs, offer, toast and bubbles.
16. **Keys and buttons of the game** (T, M, E, Esc and so on) do nothing meanwhile: one line in `act`. Getting off that was asked for just before goes on after the landing, as `Character.halt` waits, too.
17. **Fireworks** (`show`) change hour and light: no rocket while they run. None either during the glide at the start (`flight`), nor with the jetpack on the back, where the jump key lifts off anyway.
18. **A hidden page** gets no pictures, but the wind would blow on: `visibilitychange` lands at once. **A lost context**: the page of today opens as a dialog above everything; the rocket hears the event too and takes its layer away. The place is that of the mat, since `me.position` never changed. **Resize**: opening and shape are read from the camera in every picture.

**Counting and keys**

19. **What counts**: every time the mat throws somebody, the moment of the sound and of the toast 'Trampolin!' (`Spring.toss`). The first hop from standing does not count, it is one's own. The mats beside each other are one: in a row over two of them counts.
20. **What ends a row**: any landing that no mat takes (`Spring.catch` answers false: beside it, with the brake, too slow), and being put elsewhere (`rest`). Rolling slowly onto a mat throws three times by itself (2.8, 2.2, 1.8 m/s), so somebody who presses nothing may be surprised as well. Meant so.
21. **Holding the key would start a rocket every three bounces for ever.** After a flight nothing counts until one has stood on the ground once.
22. **The picture is late**: the third bounce is an ordinary one, and the sixth asks again.
23. **The short bounce at the end** is the third throw itself: `toss` answers 3 m/s (0.4 m high) instead of up to 8, and the ride goes on with it after the landing. Speed, heading, place and lean are never touched, so there is nothing to restore.
24. **Whoever bounces by pressing in time** presses again just after the start and would end the surprise at once. For the first 1.5 s presses do nothing.
25. **A press that skips must not steer.** `Input` listens at the window while the event rises; the rocket listens at the window while it descends and stops it. That key stays swallowed until it is let go, also after the landing, because `Input` takes repeats as well. The same for a finger, with the click that follows. Keys and fingers that were down before the start stay with `Input`, and so does letting go of them. `input.read()` is called and thrown away in every picture, so that a gamepad has nothing left to say.
26. **Buttons of the thumbs** have `pointer-events: auto` themselves: the class must take it from the children too. The cloud lies over everything and takes the taps, also while it is clear.

**Around it**

27. **Random numbers**: every object of three.js takes four from `Math.random`. Nothing is made before the first bounce, and the generators of `Life` and `People` stand still, so `normal.mjs` stays `SAME`. `main.ts` may import only types: a new file at the start would be a new request.
28. **Headset**: not armed when `vr` of `src/device.ts` is true. That covers both modes, also before the session begins, and nothing is loaded.
29. **Memory**: 22 MB of textures on computers, 6 MB on phones and `safe` (half the points each way). All of it goes with the landing; the file comes from the cache of the browser the next time. Whoever bounces once and rides away keeps it until the next flight. `safe` flies as well. `step('rocket')` leaves a trace for a crash.
30. **Two clones, one bench**: `normal.mjs` and `hooks.mjs` use one fixed debugging port, and the server one fixed port. Here the server runs on 5660 (`BASE`), the scripts of the rocket on a debugging port of their own (5761), and those two scripts only alone (`measure`).

## Touch points in shared files

| File | Place | Change | Beside the prologue |
|---|---|---|---|
| `src/main.ts` | types at the top | `import type { Rocket } from './rocket';` | other lines |
| | after `const party = …` | block `thrown`, `land` (Task 5) | not touched there |
| | `const act = …`, first statement | `if (rocket?.on) return;` | not touched |
| | `frame`, right after `if (tripod) {…}` | `if (rocket?.on) { input.read(); rocket.view(dt, camera); }` | that line moves into `advance`; take it along |
| | `frame`, `sky.update(…)` | `rocket?.on ? rocket.reach :` before the reach | in `advance` |
| | `frame`, `if (headset?.paused) quiet(); else …` | `else if (rocket?.on) sound.update(0, rocket.wind, false, Infinity);` between | in `advance` |
| | `frame`, last line | `else if (rocket?.above) rocket.draw(camera);` before `post.render` | in `draw`; the one place where both edit the same line |
| | loop, after `if (headset?.tick(real)) return;` | `if (rocket?.on) { slow = 0; return; }` | the loop is moved there, not changed |
| | `velo` of the development server | `rocket: () => rocket` | same long line: keep both |
| `src/style.css` | end of file | blocks `#cloud` and `.rocket` | theirs for `#cloud` falls away |
| `src/cloud.ts` | new | Task 1 | Task 7 of the prologue uses it instead of a `#cloud` of its own |
| `index.html` | text of the sources in `#help` | one sentence | other lines |
| `README.md` | list at the top, Checks, Data | three lines | other lines |

Untouched: `post.ts`, `life.ts`, `bike.ts`, `walker.ts`, `character.ts`, `input.ts`, `audio.ts`, `device.ts`, `vr/`. If the prologue is merged first, main is merged into this branch before Task 5 and `normal.mjs base` is taken anew.

## Global Constraints

- About 12 seconds; two ordinary bounces, the third in a row starts, by bike and on foot; about one second of stillness at the ball.
- Pictures: NASA Blue Marble only. Asking Tobias before any other source. Loaded only at the first bounce, never at the start of the game. Not there at the third bounce: an ordinary one.
- In the game `earth.webp` at most 600 kB, the code of the rocket at most 15 kB, the code as it is sent, packed.
- Any key or a tap brings one down: on the mat at most 1.8 s later. The first 1.5 s are left out (collision 24).
- `prefers-reduced-motion: reduce`: no rocket, nothing loaded. Not in the headset.
- `tools/headset/normal.mjs` ends with `SAME`, without any request allowed to differ. `hooks.mjs` ends with `ALL OK`.
- `pnpm` only, no new packages. UI texts: Swiss-style standard German (ss), no generic masculine. Code, comments, commit messages: English, in the manner of the files around them.
- The repository is public: no paths of this computer, no pictures of test runs, no large originals (`data/raw` is ignored).
- No script and nobody deletes files; what is no longer needed is named in the report.
- Every run of a browser and every build goes through the lock of the controller: `python3 quiet.py work <limit in s> <command>`, every timing and every `normal.mjs` or `hooks.mjs` through `python3 quiet.py measure <limit in s> <command>` (the controller says where it lies). Every wait has a limit. Own server and browser, stopped by pid. Work outside of temporary folders, commit often.

## Review Focus

1. Jump pressed in rhythm, or held through the whole flight: no skip by accident, no second rocket right after the landing. (Tasks 3, 5)
2. A key or finger that skips and stays down until after the landing: neither steering nor a hop nor a button. (Task 5)
3. The page is hidden, the phone turned or the graphics context lost at any stage: the game afterwards is on the mat and answers. (Task 6)
4. The picture or the code arrives in the middle of a row, or fails and comes at the next try. (Task 6)
5. Bounced at night, by bike with the lamp on: no pause at the start or the landing because shaders are built. (Task 6)

## Files

| File | Responsibility |
|---|---|
| `src/cloud.ts` (new) | the cloud over the canvas, for prologue and rocket |
| `tools/earth.py` (new), `public/space/earth.webp` (new) | four pictures of the Earth in one |
| `src/rocket-path.ts` (new, pure) | how high, how cloudy, how windy at every moment; skipping |
| `src/trampoline.ts` | counts bounces in a row |
| `src/space.ts` (new) | Earth, air and stars |
| `src/rocket.ts` (new) | loads, moves the camera, hears keys and taps, cleans up |
| `tools/rocket/*.mjs`, `tools/rocket/test/*.test.mjs` (new) | proof |

Order: 1, 2 and 3 are independent of each other; 4 needs 2; 5 needs 1, 3, 4; 6 last.

---

### Task 1: The cloud

**Files:** Create `src/cloud.ts`, `tools/rocket/cloud.mjs`; modify `src/style.css` (end)

**Interfaces, produces:**
```ts
// cloud.ts; no imports
/** The cloud through which one falls or rises: a layer of the page right above the canvas, below the start page and all dialogs. Only `opacity` and `transform` change, so it costs no picture. */
export class Cloud {
  /** Makes the layer right after #view, or takes the one that is there. */
  constructor();
  /** 0: clear, 1: nothing of the canvas is seen. `near`: how far one is in it, 1 to 3; puffs grow with it. */
  set(much: number, near?: number): void;   // near = 1 + 2 * much
  /** CSS colour; white without a call. */
  tint(color: string): void;
  /** Takes the layer out of the page. A later `set` puts it back. */
  gone(): void;
}
```
- For the prologue: `table.dive(camera, much => cloud.set(much), arrive)`, then `cloud.gone()`; the fade for less motion is `set` with `near` 1.
- `<div id="cloud" aria-hidden="true"><i></i><i></i><b></b></div>`: two layers of puffs from soft radial gradients, different in size and growing at different speeds, `opacity` `smoothstep(0, .6, much)`; `<b>` is the plain colour, `opacity` `smoothstep(.4, 1, much)`. At `much` 1 the opacity of `<b>` is exactly `1`.
- No `filter`. `pointer-events: none`; the rocket turns them on by its own class.
- `#hud`, `#touch` and `#cover` come later in the page and stay above it.

- [ ] **Step 1:** `cloud.mjs`, failing first: opens the game on the development server, imports `/src/cloud.ts` in the page. Asserts: at `set(1)` the middle of `Page.captureScreenshot` has exactly the tint; at `set(0)` the picture equals the one without the layer; `document.elementFromPoint` of the middle and of `#go` answer the same with and without the layer; after `gone()` there is no `#cloud`; two `new Cloud()` make one layer. Pictures at 0.2, 0.4, 0.6, 0.8 in white and in `#161d2e`, 1280 x 800 and 393 x 852.
- [ ] **Step 2:** Run it: `quiet.py work 90 node tools/rocket/cloud.mjs`. Expected: fails, no such file.
- [ ] **Step 3:** Implement. Look at the pictures: a cloud and not a veil, no edges of the gradients.
- [ ] **Step 4:** The same command ends with `ALL OK`. Commit: `A cloud over the canvas, for whoever flies through one`

Tell the controller at once: the prologue can take this commit by itself.

### Task 2: The Earth, small

**Files:** Create `tools/earth.py`, `public/space/earth.webp`; modify `README.md` (Data), `index.html` (sources in `#help`)

Sources, July 2004, "Blue Marble: Next Generation w/ Topography and Bathymetry", from the page <https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry>. Folder of the files: `https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/`

| File | Pixels | Bytes | For |
|---|---|---|---|
| `world.topo.bathy.200407.3x21600x21600.C1.jpg` | 21,600 x 21,600 (0 to 90 E, 0 to 90 N, 500 m) | 87,763,762 | the innermost picture |
| `world.topo.bathy.200407.3x21600x10800.jpg` | 21,600 x 10,800 (whole Earth, 2 km) | 27,201,049 | the three others |

Terms (<https://www.nasa.gov/nasa-brand-center/images-and-media/>): in general no copyright in the United States, NASA is to be named as the source, no appearance of an endorsement, no use of its emblems. Named as `NASA Earth Observatory`.

**Interfaces, produces:** `public/space/earth.webp`, 2,048 x 2,048, four squares of 1,024: k = 0 top left, 1 top right, 2 bottom left, 3 bottom right. North up. Square k shows a stereographic plane that touches the Earth (sphere of R = 6,371 km) at 47.3454 N, 7.9164 E, with half side `E[k]` = 256, 1,024, 4,096, 16,384 km. For a unit vector p with x east, y north, z away from the centre at that place: `(x, y) = 2 R p.xy / (1 + p.z)` in km. `src/space.ts` uses the same numbers.

- The header of `earth.py` names both addresses, and that they go into `data/raw/earth` (as in `tools/build_textures.py`). The script does not download.
- For every pixel 4 x 4 points between, bilinear, mean in linear light. Longitude wraps. Pillow refuses pictures this large: `Image.MAX_IMAGE_PIXELS = None`; the large file takes 1.4 GB unpacked, so it is cropped and let go before the other is opened.
- WebP, quality 78 downwards until the file has at most 600,000 bytes; the script prints quality and size.
- README, Data: `- The Earth from above: Blue Marble Next Generation, NASA Earth Observatory`. In `#help`, before `3D-Technik`: `Erde aus dem Weltraum: NASA Earth Observatory (Blue Marble).`

- [ ] **Step 1:** Download both files with `curl --fail --retry 3 -m 600`, compare the bytes with the table.
- [ ] **Step 2:** `earth.py --check`, written first: the colour of the finished picture at five places, worked out by the formula above: lake of Geneva (46.45 N, 6.55 E) darker and bluer than Olten; Po plain (45.1 N, 10 E) greener than Mont Blanc (45.83 N, 6.86 E); 0 N, 30 W is sea in square 3; Sahara (23 N, 10 E) in squares 2 and 3 alike within 12 of 255; the middles of squares 0 and 1 alike within 12.
- [ ] **Step 3:** Make the picture, `--check` prints `ALL OK`, look at all four squares. Commit: `The Earth around Olten in four pictures, from the Blue Marble of NASA`

### Task 3: The path, and counting bounces

**Files:** Create `src/rocket-path.ts`, `tools/rocket/test/path.test.mjs`, `tools/rocket/test/row.test.mjs`; modify `src/trampoline.ts`

**Interfaces, produces:**
```ts
// rocket-path.ts, pure, no imports
export interface Moment {
  above: boolean;   // the Earth is drawn, not the town
  high: number;     // metres above the mat
  cloud: number;    // 0 to 1
  down: number;     // 0: the view of the game, 1: straight down
  lift: number;     // metres by which one's own body is above the mat, Infinity: not drawn
  wind: number;     // m/s for sound.update
  over: boolean;
}
export const TOP = 1500, LOW = 160_000, DEAF = 1.5;
/** Metres at which the ball takes 0.35 of the shorter side; `fov` upright in degrees. */
export function ballHeight(fov: number, aspect: number): number;
export class Path {
  constructor(ball: number);
  step(dt: number): Moment;
  /** False during the first DEAF seconds and when one is on the way down below the clouds already. */
  skip(): boolean;
}
// trampoline.ts, in Spring
/** Asked at every throw with the number of throws in a row; true: this one goes to space, and the mat gives only a short bounce for afterwards. */
thrown: (row: number) => boolean = () => false;
```

| Stage | Seconds | Height | Cloud |
|---|---|---|---|
| up over the town | 2.4 | `TOP * (e^(5s) - 1) / (e^5 - 1)`, s from 0 to 1 | `smoothstep(700, 1400, high)` |
| in the cloud | 0.15 | `above` changes in the middle | 1 |
| up to the ball | 3.6 | logarithm of the height from `LOW` to `ball`, `1 - (1 - s)^2.2` | `1 - smoothstep(170 km, 300 km, high)` |
| stillness | 1.2 | `ball` | 0 |
| down to the cloud | 2.6 | back, `s^2.2` | as on the way up |
| in the cloud | 0.1 | | 1 |
| down to the mat | 1.5 | the first stage backwards | as on the way up |

- `down`: 0 to 1 from 0.3 to 0.9 s, back in the last 0.6 s. `lift`: `90 t²` for 0.3 s, then `Infinity`; at the end the same backwards.
- `wind`: `12 * smoothstep(0, 200, high)` below the clouds; above them `12 * (1 - smoothstep(160 km, 1500 km, high))`.
- Skipping over the town on the way up: the last stage from the present height. Above the clouds: the cloud closes in 0.35 s while the height falls to `LOW` in 0.5 s, then the last stage in 1.1 s.
- `Spring`: a private `row`. `ride` keeps `there` up to date. `toss` raises `row`; on a mat (`there`) and with `thrown(row)` true it sets `row = -Infinity` and returns 3. `catch` answering false and `rest` set `row = 0`. `most` still limits everything.

- [ ] **Step 1:** Failing tests, `path.test.mjs`: steps of 1/60 and of 0.05 s: total time 11 to 12 s; `above` changes exactly twice and only at `cloud === 1`; the ball stands still for at least 1 s; between two steps of 1/60 `high + 20` never changes by more than 10 % (without a skip) except where `above` changes; at the end `high`, `down`, `lift`, `wind` are 0 and `over` is true. `skip` at every tenth of a second: false before 1.5 s, afterwards `over` at most 1.8 s later, and the same rule for `above`. `ballHeight(62, 16/9)` is 24,586 km ± 1 %, `ballHeight(62, 9/19.5)` 59,576 km ± 1 %.
- [ ] **Step 2:** Failing tests, `row.test.mjs`, with a bare `Spring` and small steps of its own physics on the mat (900.35, 552.9): held jump asks with 1, 2, 3; the answer true at 3 gives 3 m/s, and the throws after it never ask with a positive number until a `catch` beside the mat; brake, `rest` and a landing beside the mat begin at 1 again; the default answers as before the change: 200 throws give the numbers recorded before the change. Node cannot load `trampoline.ts` as it is: its imports have no ending, for which the test has a small resolver (`registerHooks` of `node:module`: try again with `.ts`), and it does not know `constructor(private from: number)`. So this line first becomes a field and an assignment, nothing else; then the series is recorded into the test; then the counting comes. `rocket-path.ts` avoids that form, too.
- [ ] **Step 3:** Run `node --test tools/rocket/test/`: fails. Implement. Run again: passes; `pnpm exec tsc --noEmit` is quiet.
- [ ] **Step 4:** Commit: `The path of the rocket, and trampolines count bounces in a row`

### Task 4: The Earth and the stars

**Files:** Create `src/space.ts`, `tools/rocket/space.mjs`

**Interfaces, produces:**
```ts
// space.ts
export class Space {
  /** Fetches space/earth.webp, cuts it into four textures, compiles the shader and brings everything to the graphics card, one thing a picture. Rejects when anything is missing. */
  static make(renderer: THREE.WebGLRenderer): Promise<Space>;
  /** Unit vector to the sun, x east, y north, z up over Olten; `least`: light on the dark side, 0 to 1. */
  sun(to: THREE.Vector3, least: number): void;
  /** Straight down from `high` metres over the trampoline, north up, straight to the screen. */
  draw(high: number, camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}
```
- Picture: `fetch(import.meta.env.BASE_URL + 'space/earth.webp')`, four times `createImageBitmap(blob, sx, sy, 1024, 1024, { resizeWidth, resizeHeight, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })`, side 1,024, or 512 unless `device.kind` is `full`. `flipY` false, sRGB, mip levels, anisotropy 4, `once()` of `src/device.ts`.
- One triangle as `Post.quad`, `depthTest`, `depthWrite`, `toneMapped`, `fog` false, `#include <colorspace_fragment>`. `draw` sets the render target to `null`, and restores the one that was set.
- Meeting the globe without losing digits, in km, eye at (0, 0, R + h), `d` the ray (east, north, up):
```glsl
float b = -(R + h) * d.z, q = b * b - h * (2. * R + h);   // q < 0: past it
float t = h * (2. * R + h) / (b + sqrt(q)); vec3 p = vec3(t * d.xy, R + h + t * d.z) / R;
vec2 at = 2. * R * p.xy / (1. + p.z);                      // km in the plane of tools/earth.py
```
- The finest square that holds `at` counts; over the outer 15 % of its half side it blends into the next.
- Light: `max(least, smoothstep(-.1, .35, dot(p, sun)))`; at the dark side the colour goes towards blue. Air: a thin blue light at the rim that fades outwards within 1.5 % of R, and a veil over the ground that falls with the height (`.25 * exp(-h / 400)`). The rim is smoothed over one pixel with `fwidth`.
- Stars only where the ray misses: a hash of the cell of `d`, some 1,500 over the whole sky, a few sizes, no twinkling, no `Math.random`.

- [ ] **Step 1:** `space.mjs`, failing first: game on the development server, `renderer.setAnimationLoop(null)`, import `/src/space.ts`, `make`, `draw`, `gl.readPixels` in the same task. Asserts: at the height of the ball its width is 0.35 ± 0.02 of the shorter side at 1280 x 800 and 393 x 852, and the corner is darker than 40 of 255; at 400 km the middle of the lake of Geneva lies within 6 pixels of where the formula puts it; no shader error; after `dispose()` `renderer.info.memory` and `programs.length` are as before `make`.
- [ ] **Step 2:** Implement. `quiet.py work 110 node tools/rocket/space.mjs` ends with `ALL OK`.
- [ ] **Step 3:** Pictures at 160, 300, 600, 1,200, 2,500, 5,000, 10,000 km and the ball, both shapes, with sun from the east, high, west and from behind; the same with `?q=phone`. By eye: Switzerland recognised at 300 km, no ring where the squares blend, no steps at the rim.
- [ ] **Step 4:** Commit: `The Earth from above Olten, and stars`

### Task 5: The flight

**Files:** Create `src/rocket.ts`, `tools/rocket/flight.mjs`; modify `src/main.ts` (table above), `src/style.css` (end)

**Interfaces:**
- Consumes: `Cloud` (Task 1), `Path`, `ballHeight`, `Spring.thrown` (Task 3), `Space` (Task 4), `Body` of `src/character.ts`.
- Produces:
```ts
// rocket.ts
export interface Trip {
  body: Body;
  /** Shows or hides one's own body, without touching any light. */
  show: (on: boolean) => void;
  eyes: boolean;      // first person: the body is hidden at once
  hour: Hour;
  /** Called once, whatever ends the flight. */
  land: () => void;
}
export class Rocket {
  static make(renderer: THREE.WebGLRenderer): Promise<Rocket>;
  on: boolean; above: boolean; wind: number; reach: number;
  start(trip: Trip, camera: THREE.PerspectiveCamera): void;
  /** The game has placed its camera; the rocket moves it. */
  view(dt: number, camera: THREE.PerspectiveCamera): void;
  draw(camera: THREE.PerspectiveCamera): void;
}
```
```ts
// main.ts, after `party`
// The third bounce in a row leads to space (src/rocket.ts), fetched at the first one.
let rocket: Rocket | null = null, asked = false;
const land = () => { rocket = null; asked = away = false; snap = true; document.body.classList.remove('rocket'); quiet(); step('ride'); };
const thrown = (row: number) => {
  if (row < 1 || jet.worn || matchMedia('(prefers-reduced-motion: reduce)').matches) return false; // below 1: just back from a flight
  if (!asked) { asked = true; void import('./rocket').then(m => m.Rocket.make(renderer)).then(r => { rocket = r; }, () => { asked = false; }); }
  if (!rocket || rocket.on || row % 3 || show || flight > 0) return false;
  away = true; ui.hush(); document.body.classList.add('rocket'); step('rocket');
  rocket.start({ body: me.body, show: on => { if (me.riding) bike.show(on); else walker.group.visible = on; }, eyes: firstPerson, hour, land }, camera); return true;
};
if (!vr) bike.spring.thrown = walker.spring.thrown = thrown;
```
- `quiet` is declared further down as a `const`; it is only called later, which is allowed.
- `view`: G is the camera as the game has set it. Position: from G raised by `high` to the point `high + 1.7` m above the mat, by `down`; direction: `slerp` from G to straight down with the heading of G upwards. While `above` it stays at `TOP`. The opening is not touched. The body: `group.position.y = position.y + lift`, hidden at `Infinity` and put back on the mat meanwhile. `reach = 130 + 1.25 * min(high, TOP)`.
- Any error in `view` or `draw`: `fault('rocket …')`, then the end as at the landing.
- The end, always the same way: body shown and in place, `cloud.gone()`, `space.dispose()`, listeners off, `land()` once. Called by `over`, by an error, by `visibilitychange` to hidden, by `webglcontextlost`. Only the ear for keys and fingers that are still down stays until they are up or the window loses the focus.
- Tint by hour, to be judged by eye: Morgen `#f1ebe6`, Tag `#f5f8fa`, Abend `#dcbfae`, Nacht `#161d2e`. Sun of the ball: `light.skyDir` as (x, -z, y), `least` 0.3; at night azimuth 300, elevation -20 degrees, `least` 0.22.
- Skips: `keydown` with a `code` that `Input` would take (no Meta, Ctrl or Alt, no media keys), not a repeat; `pointerdown` of any kind; a button of a gamepad that was not down in the picture before. In capture at the window with `stopImmediatePropagation` and `preventDefault`. During `DEAF` they are swallowed without effect.
- `style.css`: `.rocket #hud, .rocket #touch, .rocket #offer, .rocket #toast, .rocket #bubbles { opacity: 0; pointer-events: none; } .rocket #hud *, .rocket #touch * { pointer-events: none !important; } .rocket #cloud { z-index: 1; pointer-events: auto; touch-action: none; }`

- [ ] **Step 1:** `flight.mjs`, failing first, on the development server with `?x=901&z=552&season=summer`, then `velo.me.place` onto the mat (900.35, 552.9). Keys by `Input.dispatchKeyEvent`, fingers by `Input.dispatchTouchEvent` with `?q=phone` and touch emulation. Parts, each callable alone:
  - `bike`, `foot`: jump held by a real key (by a real finger on `#hop` on the phone): no request for `rocket.ts` or `earth.webp` before the first throw; `rocket().on` at the third and not before; `rocket().above` true once; the landing after 11 to 13 s of game time; then position within 1 mm on the ground plan, heading, speed, state and `jet.left` as at the start, `rise` 3 m/s or less, all walkers and cars where they were.
  - `row`: two bounces, a stand on the ground, two bounces: no rocket. After a landing with the key still held for 10 s: no second one. After one stand on the ground: three more start one.
  - `skip`: one press at 0.5, 2.0, 2.45, 4, 7, 9.5 and 11 s: at 0.5 nothing, else on the mat within 1.8 s. The key is W, held until 1 s after the landing: `speed` stays 0; let go and pressed again it rides. Space: no hop. T, M, E, Escape: hour, dialog and state as before. A tap where `#menu`, `#act` and `#mini` lie: nothing opens. A finger that holds the steering pad all along still steers after the landing, a second one skips.
  - `off`: `Emulation.setEmulatedMedia` with less motion, and `?vr`: ten bounces, no request, no rocket. With the jetpack on the back: none.
- [ ] **Step 2:** Implement `rocket.ts`, then the lines in `main.ts`.
- [ ] **Step 3:** `quiet.py work 280 env LIMIT=270 node tools/rocket/flight.mjs` ends with `ALL OK`.
- [ ] **Step 4:** `quiet.py measure 200 node tools/headset/normal.mjs new` prints `SAME` against a `base` taken from the commit before this branch, `quiet.py measure 200 node tools/headset/hooks.mjs` `ALL OK`.
- [ ] **Step 5:** Commit: `The third bounce in a row leads to space and back`

### Task 6: Looked at, measured, broken on purpose

**Files:** Create `tools/rocket/look.mjs`, `tools/rocket/README.md`; modify `tools/rocket/flight.mjs` (part `fail`), `README.md`, and the numbers in the files of Tasks 1 to 5 where the pictures ask for it

- [ ] **Step 1:** `flight.mjs fail`, failing where it does: `fetch` wrapped before the page loads so that `earth.webp` is refused, comes after 6 s, or is refused once and then comes. Expected: ordinary bounces without an error on the page; the sixth starts it when it has come; the next row asks again after a failure. At 1, 2.45, 5 and 10 s each: page hidden (`document.hidden` overridden and `visibilitychange` fired), size changed from upright to wide, `WEBGL_lose_context`. Expected: on the mat with W riding again and no wind while hidden (`sound.wind.gain`), the ball round after turning, the dialog 'Das Bild ist weg' readable and its buttons hit.
- [ ] **Step 2:** `look.mjs`: `Page.captureScreenshot`, so that the cloud is in it, at 0, 0.2, 0.5, 1, 1.5, 2, 2.3, 2.7, 3, 3.5, 4.5, 6.5, 8.5, 9.6, 10.2, 11, 11.4 and 12 s; Tag, Nacht, Morgen in winter with snow, `mist`; 1680 x 900 and 393 x 852 with `?q=phone`; by bike and once on foot and from the player's own eyes. One sheet for each. Looked at in full size for: the edge of the far view and pale plain (then the cloud begins lower), shadows that end in a line, a flash or a jump in brightness at the clouds, a second self on the mat, the direction on landing. Tobias sees the sheets for Tag and Nacht.
- [ ] **Step 3:** `look.mjs time`, only through `measure`: frame times during the rise on computer and phone settings against the opening flight at 500 m in the same run; allowed 20 % more at the median. The longest standstill from the first bounce to the start: under 50 ms. The first 30 pictures after start and landing at night with the lamp on: no new program in `renderer.info.programs`. If the rise is too slow: collision 12 first, then the cloud lower.
- [ ] **Step 4:** Memory: `renderer.info.memory`, `programs.length` and the number of elements in the page after three flights are as before the first bounce, and `velo.tiles.info()` has the same `loaded` and `attached`.
- [ ] **Step 5:** A build: sizes of the new chunk and of `earth.webp` against the limits; the start of the game asks for neither. `node --test tools/rocket/test/`, `cloud.mjs`, `space.mjs`, `flight.mjs` `ALL OK`, `normal.mjs` `SAME`, `hooks.mjs` `ALL OK`.
- [ ] **Step 6:** `README.md`: one line in the list at the top (`src/rocket.ts`, loaded only at the first bounce), one under Checks. `tools/rocket/README.md`: what each script proves, port and variables. Commit: `Rocket: pictures of every stage, times, and what happens when something fails`
