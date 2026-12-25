#!/usr/bin/env bash
# === CONTEXT ===
# Purpose:     Download the planet, moon and star data and build package/contents/images.
# Decisions:   The maps are not in this repository: several have no stated licence and most others are
#              CC BY, CC BY-SA or CC BY-NC-SA, so they cannot be offered under MIT (table in README.md). Each user fetches them instead.
#              Pinned commits, so that a change upstream cannot alter or break the result.
# Constraints: Needs git, python3 with numpy, scipy and Pillow, and network access. Run once before installing.
# Related:     calls tools/make_textures.py
# === END CONTEXT ===
set -euo pipefail
cd "$(dirname "$0")"

fetch() {   # directory, url, commit, paths...
    local dir=.maps-cache/$1 url=$2 commit=$3; shift 3
    [ -d "$dir/.git" ] || git init -q "$dir"
    git -C "$dir" sparse-checkout set --no-cone "$@"
    git -C "$dir" fetch -q --depth 1 --filter=blob:none "$url" "$commit"
    git -C "$dir" config remote.origin.url "$url"       # lets checkout load the selected files on demand
    git -C "$dir" config remote.origin.promisor true
    git -C "$dir" checkout -q FETCH_HEAD
}
maps=()
for n in mercury ceres 67p moon earth earth-clouds earth-night mars phobos deimos uranus uranus-rings miranda ariel umbriel titania oberon \
         neptune triton pluto charon jupiter-2018 saturn saturn-rings io europa ganymede callisto mimas enceladus tethys dione rhea titan titan-clouds iapetus; do
    maps+=("/textures/*/$n.jpg" "/textures/*/$n.png")
done
maps+=(/models/phobos.cmod /models/67p.cmod)
echo "Fetching maps (CelestiaContent) ..."
fetch celestia https://github.com/CelestiaProject/CelestiaContent b361bb6d993a48a6e3cbe0284c71585d8de9e5f9 "${maps[@]}"
echo "Fetching stars (HYG database) ..."
fetch hyg https://github.com/astronexus/HYG-Database c7f7f883fe678cc7680169a50ccd7dcc49b060ce /hyg/CURRENT/hygdata_v41.csv
echo "Fetching landing sites (NASA 3D Resources, 100 MB) ..."
sites=("Apollo 15 - Landing Site" "Moon - Mount Hadley" "Gale Crater" "Mars - Gale Crater")
fetch nasa https://github.com/nasa/NASA-3D-Resources 11ebb4ee043715aefbba6aeec8a61746fad67fa7 "${sites[@]/#//3D Printing/}"
mkdir -p package/contents/images
python3 tools/make_textures.py .maps-cache/celestia .maps-cache/hyg/hyg/CURRENT/hygdata_v41.csv .maps-cache/nasa package/contents/images
echo "Done. .maps-cache can be deleted."
