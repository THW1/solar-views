#!/usr/bin/env bash
# === CONTEXT ===
# Purpose:     Render the scenes of scenes.txt to examples/out/.
# Decisions:   Only pictures whose maps have a licence that allows it are committed; the others are
#              rendered locally from this list (see README.md).
# Constraints: Needs PySide6, the maps (get_maps.sh) and an OpenGL driver. Times are local; the
#              realistic scenes assume Europe/Berlin.
# Usage:       render.sh [WxH] [name...]     default 1920x1080, all scenes
# === END CONTEXT ===
set -euo pipefail
cd "$(dirname "$0")"
size=1920x1080
if [[ ${1:-} =~ ^[0-9]+x[0-9]+$ ]]; then size=$1; shift; fi
mkdir -p out
args=()
while read -r name view body mode moment side; do
    [[ -z $name || $name == \#* ]] && continue
    [[ $# -gt 0 && " $* " != *" $name "* ]] && continue
    args+=("out/$name.jpg" "$size" "$view" "$body" "$mode" "$moment" "$side" 2.0 --)
done < scenes.txt
[[ ${#args[@]} -gt 0 ]] || { echo "No such scene" >&2; exit 1; }
unset 'args[-1]'                    # no job after the last separator
TZ=Europe/Berlin exec "${PYTHON:-python3}" ../tests/render.py "${args[@]}"
