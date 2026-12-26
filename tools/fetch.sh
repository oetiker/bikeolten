#!/usr/bin/env bash
# Fetch the open geodata for the Olten starter area (about 47 MB).
# Each download gets its own directory; existing files are kept.
set -euo pipefail
raw="$(cd "$(dirname "$0")/.." && pwd)/data/raw"
base=https://data.geo.admin.ch
get() { # subdir url
  local out="$raw/$1/$(basename "$2")"
  [ -s "$out" ] && return 0
  mkdir -p "$raw/$1"
  curl -fsS --retry 3 -m 300 -o "$out.part" "$2" && mv "$out.part" "$out"
}
pids=()
for s in 1088-42 1088-44; do
  n=swissbuildings3d_3_0_2024_$s
  get "buildings-$s" "$base/ch.swisstopo.swissbuildings3d_3_0/$n/${n}_2056_5728.gdb.zip" & pids+=($!)
done
for e in 2634 2635; do for n in 1243 1244 1245; do
  t=$e-$n
  get "terrain-$t" "$base/ch.swisstopo.swissalti3d/swissalti3d_2025_$t/swissalti3d_2025_${t}_2_2056_5728.tif" & pids+=($!)
  get "image-$t" "$base/ch.swisstopo.swissimage-dop10/swissimage-dop10_2024_$t/swissimage-dop10_2024_${t}_2_2056.tif" & pids+=($!)
done; done
for p in "${pids[@]}"; do wait "$p"; done
