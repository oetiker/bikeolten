# The map in the headset

Status: approved by Tobias, 30 December 2026. Stage 3 of [the headset mode](2026-12-30-headset-mode-design.md), moved forward before stage 2.

## Why
After the first real ride on the Quest: it "felt good", but the map to change position quickly was missing. Success: from anywhere to anywhere in the area within a few seconds, without taking the headset off.

## What one does
- **B** opens the board with the map; everything stands still meanwhile. B again closes it.
- The map shows the own place and heading, the golden firs (found and open), streets, border and names.
- The last row: "Weiterfahren", "Zu mir", "Ganze Karte", "Einstellungen". The settings get a way back to the map.
- **A short pull of the trigger** on the map jumps to the nearest way, through a dark picture. Outside the border: the nearest way inside, and the board above the handlebar says so, as on the page.
- **Trigger held and dragged** moves the map; **right stick forward and back** zooms at the point of the ray.

## Goals
- The headset never shows a frozen picture for a noticeable time when the map opens, moves or zooms. To be measured.
- Names can be read on the board without leaning forward.
- The jump is the one of the page (`put` in src/main.ts), including the wait for the tiles.

## Not goals
No small map on the handlebar, no routes, no list of places, no marks of one's own. The normal game stays as it is; it loads nothing new.

## Approaches
- **Chosen: B opens the map, settings one click further.** One button for everything, as designed before; the map is needed often, the settings rarely.
- Map on the left trigger, B stays with the settings: one click less for the settings, one more button to remember.
- A list of places: quick to build, but one cannot go just anywhere.

## Constraints
- `Atlas` (src/map.ts) draws the map for the page and is used here, too. The marks of the finds and the arrow are private in src/ui.ts and have to be shared, not copied.
- The picture of the whole area takes about 50 MB unpacked: fetched when the map opens, given back when it closes.
- While dragging, the finished picture is shifted; it is drawn sharply again afterwards.
- A hand in the air trembles: what counts as a drag needs a wider limit than with a mouse.
- "Einstellungen" no longer is what B says: words of the lessons and of the help change with it.

## Left to the builder
Size of the canvas, first section shown, limits of drag and zoom, look of the marks.
