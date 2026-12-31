# A rocket from the trampoline

Status: approved by Tobias, 30 December 2026. His idea. Built after the prologue, whose view straight down and cloud it uses again.

## Why
For fun, and as a surprise: whoever bounces on the trampolines of the Saelischulhaus is shot into space once and comes back.

## What one sees (about 12 seconds)
1. Two ordinary bounces. The third in a row starts the rocket, by bike and on foot.
2. The view goes straight down: school, Olten and the Aare shrink very fast.
3. Through the clouds; above them Switzerland, then Europe.
4. Black sky with stars, the Earth as a small ball. About one second of stillness.
5. Back down, faster and faster, through the clouds and exactly onto the same trampoline: one short bounce, and the ride goes on.

## Decided
- By Tobias: third bounce in a row; the way up, the ball, the way back and the short bounce at the end; pictures of NASA may be downloaded.
- Proposed to him and not objected to: any key or a tap brings one down at once; not in the headset at first, there the trampolines bounce as today; wind that gets thinner, silence, wind again.

## Constraints
- Pictures: NASA Blue Marble (whole Earth, and a section of Central Europe), reduced to what is seen. Loaded only when somebody bounces for the first time, never at the start of the game. If they are not there at the third bounce, it stays an ordinary one. The source is named in the README and where the other sources are named.
- The changes between town, map from above, Europe and ball lie in clouds or haze, so that no seam is seen.
- The game stands still meanwhile; afterwards place, heading, speed and memory are as before.
- Less motion wanted by the device: no rocket, the ordinary bounce.
- Bounces count in a row only on the trampolines, without a pause on the ground.

## Approaches
- **Chosen: a small scene of its own for everything above the clouds**, after the pattern of the prologue; the town below is the real one with its far view.
- One world from the town to the ball: no change of scenes, but numbers and depth from metres to 20,000 km do not fit into one picture.
- A film: simple, but a large file, and it never starts where one really stands.

## The way through the clouds (added after Tobias saw the first flight)
The first cloud was a layer of the page whose puffs grew while it closed: the movement of falling, while one rose. Now:
- The height is one curve without a break, told in its logarithm, also between the town (1.5 km) and the Earth: an even slope is an even zoom.
- The cloud lies at real heights, as slices from 500 to 1,150 m that go over into one deck, fixed to the ground. Every slice is as large as its distance
  makes it, so all that is seen moves the way the ground does, only faster the nearer it is. Nothing is animated by itself.
- The deck goes on shrinking over the Earth and opens into fields of cloud, gone at about 1,000 km; town and Earth change below it while it is closed.
- `tools/rocket/test/path.test.mjs` holds the direction and the speed, `tools/rocket/movement.mjs` measures both in a film made by `tools/rocket/film.mjs`.

## Checks
Pictures of every stage by day, night and snow, wide and upright, by eye; third bounce by bike and on foot; skipping at every stage; a picture that arrives late or never; frame times on the way up; memory afterwards; `tools/headset/normal.mjs` stays `SAME`.
