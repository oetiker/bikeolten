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
| `--profile`, `--profile=main,visit` | the children of these functions instead of the times; it slows the start down | `main,loadWorld` |
| `--json`, `--json=<file>` | also stores every single run | `times-….json` in the folder for work |

`OUT` is the folder for work, `CHROME` the program, `DEBUG_PORT` the debugging port (5736); the pages are served on 5650 and 5651. The last line is `DONE`, or `BAD` with exit code 1 when the visits were not what they should be.

`serve.mjs <folder> <port> [--rate=] [--delay=] [--minutes=60]` is the server alone. It answers like GitHub Pages: html, js and css packed, everything for ten minutes from the cache. Unlike there it speaks HTTP/1.1, so Chrome asks for at most six files at a time.

## What the lines mean

- A step is what `step()` in `src/device.ts` notes, as a mark `velo:…`. `3515 +471`: began after 3515 ms, the next one came 471 ms later. Work that one step starts and does not wait for lies in later ones.
- `first picture of table` is the mark `velo:table`, 0 without one. It is no step.
- **Standstill**: a message posts the next one, all the time. The longest time between two of them is how long the page could do nothing at all. `as a long task` is what Chrome itself says about it (`longtask`) and has to be nearly the same. Everything that began before `ready` counts; what comes in the three seconds after it has its own line.
- Medians each by itself, so the columns need not add up. Place and step of the longest standstill come from the run in the middle.

## What is cold and what is not

Every visit has a browser process of its own. Before each run the browser empties its profile and is started anew. Nothing is deleted from outside, and the profile stays below 30 MB.

| | First visit | Second visit |
| --- | --- | --- |
| Files | all from the server: the line `requests` must be the same in all runs | none: anything fetched is `NOT WARM` |
| Compiled scripts | none | none either: Chrome keeps them from the second visit on, for the third |
| Shaders kept by Chrome | none | from the first visit |
| Shaders kept by macOS | **known**, unless `--new-shaders` | known |

macOS keeps what it has compiled for Chrome in a folder of its own, for all profiles, and no switch of the browser empties it. So an ordinary series has a visit that is not counted at its beginning, after which the shaders of a new version are known, too. With `--new-shaders` each run gets shaders with a number in them that was never used before; the second visit gets the same number. That costs about 10 MB in the folder of the system for each run, which is why it is not the default. **Look at it whenever the first picture or the shaders change**: the difference is many seconds.

## What `--phone` is not

393 x 852 points, touch, the name of an iPhone, the processor of the page four times slower, 1500 kB/s, 60 ms. It takes the path of a phone through the program. It is no iPhone: the browser is Chrome, only the main thread of the page is slowed and not the workers, and the graphics card and its memory are those of the computer.
