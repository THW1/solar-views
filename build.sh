#!/usr/bin/env bash
# === CONTEXT ===
# Purpose:     Compile the shaders and pack the installable wallpaper archive.
# Constraints: Needs qsb (Fedora: dnf provides "*/qsb*") or pyside6-qsb. Only needed after shader edits;
#              the archive already contains the compiled file.
# Invariants:  GLSL 330 / ES 300 are the minimum, view.frag uses integer hashing.
# === END CONTEXT ===
set -euo pipefail
cd "$(dirname "$0")"
QSB=${QSB:-$(command -v qsb || command -v qsb-qt6 || command -v pyside6-qsb)}
for f in bake ground view; do
    "$QSB" --glsl "300 es,330" -o package/contents/shaders/$f.frag.qsb shaders-src/$f.frag
done
