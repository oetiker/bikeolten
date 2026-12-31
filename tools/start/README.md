# How long the start takes

`times.mjs` opens a production build in a headless Chrome, twice, and says when each step of the start began, when the button was ready and how long the page stood still. It is made to compare two versions on one computer. **How long a visitor waits it does not say**: that depends on their line, their processor and their graphics card.

## Running

Build into a folder of its own for each version. The first form is for times, the second for `--profile`, which needs the names of the functions:

    node_modules/.bin/vite build --configLoader native --emptyOutDir=false --outDir data/raw/work/start/new
    node_modules/.bin/vite build --configLoader native --emptyOutDir=false --outDir data/raw/work/start/new-plain --minify false --sourcemap

    node tools/start/times.mjs --check                                               # the tool against a page that stands still for 300 ms
    node tools/start/times.mjs data/raw/work/start/new                               # one version
    node tools/start/times.mjs data/raw/work/start/new data/raw/work/start/old       # two in turns, with the change of `ready` in per cent
    node tools/start/times.mjs data/raw/work/start/new data/raw/work/start/old --phone
    node tools/start/times.mjs data/raw/work/start/new --new-shaders --runs=3        # as for somebody who has never been here
    node tools/start/times.mjs data/raw/work/start/new-plain --profile --runs=3      # which function takes how long

| Option | Meaning | Default |
| --- | --- | --- |
| `--runs=` | first and second visits of each folder | 5 |
| `--phone` | imitates a phone, see below | |
| `--rate=`, `--delay=` | the line: kB/s for everything together, ms before each answer; 0: no limit | 3000 and 20, with `--phone` 1500 and 60 |
| `--new-shaders` | the first visit has shaders this computer has never compiled | |
| `--profile`, `--profile=main,visit` | the children of these functions instead of the times; it slows the start down | `main,build,loadWorld` |
| `--json`, `--json=<file>` | also stores every single run | `times-….json` in the folder for work |

`OUT` is the folder for work, `CHROME` the program, `DEBUG_PORT` the debugging port (5736), `LIMIT` the seconds to wait for `ready` (90, with `--phone` 180); the pages are served on 5650 and 5651, or on `PORT` and the one after it.

The last line is `DONE` only when every visit was what it should be. Otherwise the exit code is 1, and the times are worth nothing:

| | |
| --- | --- |
| `NOT COLD` | a first visit did not get the page and its program whole from the server, or something was only asked about (304) |
| `NOT WARM` | a second visit asked for something |
| `NOT ALWAYS THE SAME` | the first visits of a folder did not ask for the same number of files |
| `PAGE ERRORS` | an error or a warning on the page, or a file that was not served: a version that breaks half way is quick |
| `WRONG LEVEL` | the game started as `phone` or `safe` where it should have been `full`, or the other way round |
| `FAILED` | ends at once: the browser refused to empty its profile, or `ready` never came; then with the last marks and the errors of the page |

`serve.mjs <folder> <port> [--rate=] [--delay=] [--minutes=60]` is the server alone. It answers like GitHub Pages: html, js and css packed, everything for ten minutes from the cache. Unlike there it speaks HTTP/1.1, so Chrome asks for at most six files at a time.

`watch.mjs <folder>` shows the same start instead of measuring it: `--film=<file.mp4>` and `--sheet=<file.jpg>`, a picture every half second, by the clock and over the same made-up line; `--phone`, `--second`, `--query=` and more are at its top. Needs ffmpeg. The table alone, stage by stage, is what `prologue.mjs` shows.

## What the lines mean

- A step is what `step()` in `src/device.ts` notes, as a mark `velo:…`. `3515 +471`: began after 3515 ms, the next one came 471 ms later. Work that one step starts and does not wait for lies in later ones.
- `first picture of table` is the mark `velo:table`, 0 without one. It is no step.
- **Standstill**: a message posts the next one, all the time. The longest time between two of them is how long the page could do nothing at all. `as a long task` is what Chrome itself says about it (`longtask`) and has to be nearly the same. Everything that began before `ready` counts; what comes in the three seconds after it has its own line.
- Medians each by itself, so the columns need not add up. Place and step of the longest standstill come from the run in the middle.

## What is cold and what is not

Every visit has a browser process of its own. Before each run the browser empties its profile and is started anew. Nothing is deleted from outside, and the profile does not grow from run to run.

| | First visit | Second visit |
| --- | --- | --- |
| Files | all from the server | none |
| Compiled scripts | none | none either: Chrome keeps them from the second visit on, for the third |
| Shaders kept by Chrome | none | from the first visit |
| Shaders kept by macOS | **known**, unless `--new-shaders` | known |

macOS keeps what it has compiled for Chrome in a folder of its own, for all profiles, and no switch of the browser empties it. So an ordinary series has a visit that is not counted at its beginning, after which the shaders of a new version are known, too. With `--new-shaders` each run gets shaders with a number in them that was never used before; the second visit gets the same number. That costs about 10 MB in the folder of the system for each run, which is why it is not the default. **Look at it whenever the first picture or the shaders change**: the difference is many seconds.

## What `--phone` is not

393 x 852 points, touch, the name of an iPhone, the processor of the page four times slower, 1500 kB/s, 60 ms. It takes the path of a phone through the program. It is no iPhone: the browser is Chrome, only the main thread of the page is slowed and not the workers, and the graphics card and its memory are those of the computer.

## How exact it is

The same build, five runs, twice one after the other (M1 Max, Chrome 159, 30 December 2026):

| `ready`, median | One series | The other | Difference |
| --- | --- | --- | --- |
| Mac, first visit | 6520 | 6425 | 1.5 % |
| Mac, second visit | 4219 | 4135 | 2.0 % |
| Phone, first visit | 19887 | 20015 | 0.6 % |
| Phone, second visit | 15445 | 15461 | 0.1 % |

In turns within one call, the build against itself, on the Mac: 0.1 % at the first visit and 0.4 % at the second.

What is busy beside it counts: with a fifth of the processors at other work the runs took 1 to 2 % longer than with a tenth. So nothing else may run, two versions are measured in turns by one call and not one today and one tomorrow, and `busy` stands behind every visit. The message that measures the standstills changes `ready` by nothing that could be seen: with it and without it, in turns, five runs on the Mac, 6444 and 6462 at the first visit, 4177 and 4189 at the second. A Mac that nobody touches falls asleep and spoils the run; the scripts keep it awake, but not with a closed lid.

The first visits depend on the line, which is made up: with 3000 kB/s the first visit comes near the 7.5 s that were measured by hand before. Nobody has measured such a line.

## Before anything was changed

Medians of five runs (three with new shaders) in ms, the commit before the prologue. How long each step lasts:

| | Mac, first | second | first, new shaders | Phone, first | second | first, new shaders |
| --- | --- | --- | --- | --- | --- | --- |
| before `files` | 312 | 75 | 315 | 689 | 151 | 694 |
| `files` | 2617 | 565 | 2671 | 5919 | 2070 | 5900 |
| `layers` | 1540 | 1546 | 1566 | 5924 | 5909 | 5814 |
| `fronts` | 538 | 543 | 838 | 2134 | 2177 | 2397 |
| `tiles` | 784 | 778 | 780 | 3379 | 3397 | 3356 |
| `shaders` | 216 | 227 | 3083 | 701 | 699 | 3107 |
| `first picture` | 420 | 420 | 5899 | 1056 | 1055 | 5672 |
| **`ready`** | **6425** | **4135** | **15107** | **19887** | **15445** | **26923** |
| longest standstill | 2492 | 2489 | 6071 | 9596 | 9560 | 9682 |
| where | end of `files` to `tiles` | the same | `first picture` | end of `files` to `tiles` | the same | the same |
| sum over 50 ms | 3346 | 3342 | 9327 | 13556 | 13429 | 18292 |

On a graphics card that has never seen the game the first picture alone takes six seconds, and the page stands still for all of it. Every other number hides that.

Where it goes, `--profile` on the Mac, second visit, medians of three runs. All of these but the last three belong to the one long standstill:

| Part | ms | | Part | ms |
| --- | --- | --- | --- | --- |
| `Buildings.facades` | 534 | | `Riverfront` | 63 |
| `Life` | 455 | | `Laendiweg` | 42 |
| `Bike` | 423 | | `Ground` | 37 |
| **`world.put`, all 31 tiles at the end of `loadWorld`** | **378** | | `hammer` | 36 |
| `Nature` | 225 | | first picture (`frame`) | 435 |
| `Tunnels` | 89 | | `World` with `lengthen`, when town.bin is there | 87 |
| `Toulouse` | 79 | | `compileAsync` | 78 |

`world.put` and `World` are called by `loadWorld` and not by `main`, so a look at the children of `main` misses them: the loop over `world.put` alone is one seventh of the standstill. `Tiles.visit` takes 0.5 s in pieces of 25 ms and a little; its longest single step was 34 to 37 ms (`velo.tiles.info().longestStep`, development server, four starts). `shapes` of `src/body.ts`, 236 ms, comes in pieces already.

The parts of the town are made by `build` inside of `main`. Other functions are called `build`, too, and their children stand in the same list (`buildHead`, `computeVertexNormals`). What runs in slices (`inSlices`) hangs at the root after its first break, so `world.put` shows there and not below `loadWorld`.

At the root of a profile, `(program)` is what the browser does itself or waits for, and `c.port1.onmessage` is the message that measures the standstills.

## What the first picture is made of

`src/warm.ts` and `Life.filling` take it apart. In one piece it was 426 ms, on the development server with the profiler, shaders known, medians of four starts between `first picture` and `ready`:

| Part | ms | Now |
| --- | --- | --- |
| the town is peopled (`Life.fill`) | 152 | `filling`, while the graphics card is at the shaders |
| first use of every program (`onFirstUse`) | 139 | one by one, before anything is drawn |
| pictures | 22 | one by one |
| corners | 13 | with the objects, a few at a time |
| the rest of the drawing | 67 | the same |
| small map; ground | 3 each | as before |

Trees around the camera are under 2 ms. Where the shaders are new, the parts are others:

- `getProgramInfoLog` blocks, not because of its own program: it waits until the browser has done with everything asked of it before. While others are still being linked that is all of them (2.0 to 2.4 s), after a drawing it is what the drawing needs. So all programs are waited for with `COMPLETION_STATUS` first, then asked, then drawn.
- The first drawing with a program costs the graphics card 80 ms, up to 0.3 s for some, one after the other, 5 to 6 s in all. Nothing but drawing brings it about, and it cannot be split below one kind of object with its shadow. It holds up no script any more, but every picture of the page: `Pace` waits after each few objects with a fence, so gaps between two pictures stay at that length.

## What is seen meanwhile

`prologue.mjs` checks the table and the way into the town, `watch.mjs` films a whole start of a build; what each part does stands at their beginning. `prologue.mjs` needs the server of `tools/headset/vite.config.mjs` (`BASE`), and `DEBUG` is its debugging port; for `watch.mjs` they are `PORT` and `DEBUG_PORT`.

    LIMIT=280 node tools/start/prologue.mjs fall       # the fall by itself: uneven pictures, ended half way, errors in what it calls
    LIMIT=280 node tools/start/prologue.mjs press      # the button in the real game: early, on the way, late, twice; hidden page, headset. A name runs one part
    LIMIT=900 node tools/start/prologue.mjs fail       # files that do not come, shaders that do not work, classes that throw, a lost picture; then `calm` and `headset`
    node tools/start/prologue.mjs seam                 # both cameras at the change of the scenes
    node tools/start/watch.mjs data/raw/work/start/new --press=1 --after=7 --film=data/raw/work/start/press.mp4

- A sound may begin only after a press. Whatever goes through `run` of `tools/headset/chrome.mjs` counts as one, so `press.mjs` asks the page in another way.
- A page that nobody sees is made by a second tab in front. `Page.setWebLifecycleState` freezes it as well, but a headless Chrome says `hidden` for ever after, and the development server loads the page anew.

## With the table

The commit before the table against the one with it, in turns, medians of five runs (three with new shaders), 31 December 2026:

| `ready` | without | with | |
| --- | --- | --- | --- |
| Mac, first visit | 6334 | 5966 | -5.8 % |
| Mac, second visit | 4027 | 4101 | +1.8 % |
| Mac, first visit, new shaders | 14646 | 14557 | -0.6 % |
| Phone, first visit | 19403 | 19084 | -1.6 % |
| Phone, second visit | 14808 | 15222 | +2.8 % |

The first visits gain because the surfaces no longer take the line from the town. What the table costs, and what was in the way before:

- **Every picture of the page costs, also an empty one.** On the imitated phone a loop at 60 a second took a third of a second of the whole start without drawing anything. So the table asks for its pictures by a timer, 30 a second on computers, 20 on phones.
- **`createImageBitmap` makes pictures smaller where it is called**, only the unpacking is beside the page: the map in half took 0.2 s of the phone with `high`, 0.05 s with `medium`. The surfaces of phones go to a worker for it.
- **The bar** was a new layout for each of 4000 steps. Behind the table it is left alone.
- **A slow graphics card**: `Pace` in `src/warm.ts` counted the pictures of the table as its own time. With a table made to take about 20 ms a picture its portions stayed at one object, and the first picture of the game took up to 17 s instead of 0.4 s, not every time. Now it waits for what others have drawn before it begins to count, and the table draws nothing while its last picture is still being worked on.
