# Project context: Solar Views
Verified-at: ff78528

## Purpose
Plasma 6 wallpaper plugin that also serves as lock screen. Shows views from moons and planets, either in real
time or with one local day mapped onto the user's day. User documentation: `README.md`.

## Layout (load-bearing files only)
```
package/                     the installable plugin (what kpackagetool6 gets)
  metadata.json              plugin id, version
  contents/config/main.xml   settings: keys, defaults, limits
  contents/ui/main.qml       Plasma entry point, passes settings on
  contents/ui/config.qml     settings page
  contents/ui/{PowerState,WindowWatch}.qml  battery and full-screen windows, only loaded if Plasma offers them
  contents/ui/SolarView.qml  the picture: timer, texture loading, three render passes
  contents/code/ephemeris.mjs  bodies, positions, time modes, cameras
  contents/code/moons.mjs    orbit table, generated
  contents/code/events.mjs   sky events: search, and which one is on screen when
  contents/shaders/*.qsb     compiled shaders, committed
  contents/images/           NOT in git, built by get_maps.sh
shaders-src/                 shader sources: bake, ground, view + shared terrain.glsl and dem.glsl (measured ground)
tools/                       fit_moons.py (orbit table), make_textures.py (images)
tests/                       orbit and geometry tests, display tests, real Plasma session, benchmark, renderer
.github/workflows/tests.yml  runs the tests on every push
examples/                    pictures, scene list, render script
```

## Flow
```mermaid
flowchart LR
  S[main.xml settings] --> M[main.qml] --> V[SolarView.qml::refresh]
  T[timer] --> V
  W[PowerState, WindowWatch] --> M
  V --> X[events.mjs::showAt: event or normal view] --> E[ephemeris.mjs::scene]
  E --> F[view.frag: light and sky, every redraw]
  E2[ephemeris.mjs::groundCamera] --> G[ground.frag: visible ground, once per place]
  B[bake.frag: heights, once per body] --> G --> F
  B --> F
  F --> L[cached layer] --> C[cover] --> P[desktop or lock screen]
```
Build time: `get_maps.sh` → `tools/make_textures.py` → `contents/images`; `tools/fit_moons.py` → (pasted) `moons.mjs`;
`build.sh` → `contents/shaders`.

## Relationships
Couplings that no import shows:
- package/contents/config/main.xml:Body → package/contents/ui/config.qml::cfg_Body → package/contents/ui/main.qml (same for every key)
- package/contents/code/ephemeris.mjs::scene → package/contents/ui/SolarView.qml::fx (field names)
- package/contents/ui/SolarView.qml::fx → shaders-src/view.frag::buf (uniform names, meaning of the w components)
- package/contents/code/ephemeris.mjs::MOONS → shaders-src/terrain.glsl::terrainHeight, shaders-src/ground.frag::terrainAlbedo (terrain numbers)
- package/contents/code/ephemeris.mjs::MOONS → tools/make_textures.py::atlas (order of the moons)
- package/contents/code/ephemeris.mjs::PLANETS → package/contents/images (file names: planet id, `extra`)
- tools/make_textures.py::shape → shaders-src/view.frag::shapeAt (layout of the 3D shapes, body axes); its radius argument = r in package/contents/code/ephemeris.mjs
- tools/make_textures.py::site → shaders-src/dem.glsl::demHeight (height ranges, blue channel), package/contents/code/ephemeris.mjs::SITES (half widths)
- shaders-src/ground.frag::main → shaders-src/view.frag::surface (packing of the ground map)
- package/contents/code/ephemeris.mjs::alive → shaders-src/view.frag::devils, shaders-src/view.frag::geysers, shaders-src/view.frag::plumeAt (meaning of live0 to live2)
- tools/make_textures.py::rings → shaders-src/view.frag::ringAt; tools/make_textures.py::best → shaders-src/view.frag::stars
- tools/fit_moons.py::frame → package/contents/code/ephemeris.mjs::starFrame (same world frame)
- tests/dump_reference.py → tools/fit_moons.py::equinoctial (executes the file up to there)
- examples/render.sh → tests/render.py (argument order)
- shaders-src/view.frag::landerFoot → tests/test_view.py::lamp (place of the lander in the picture)
- package/contents/code/events.mjs::showAt → package/contents/ui/SolarView.qml::shown (field names event, time, speed, replay)
- package/contents/ui/main.qml::windows → package/contents/ui/WindowWatch.qml::screen; package/contents/ui/main.qml::power → package/contents/ui/PowerState.qml::onBattery (through a Loader, by name)
- tests/session.sh → package/contents/ui/SolarView.qml::refresh (adds a log line after the line that opens it)
- tests/test_view.py → package/contents/ui/SolarView.qml::cover, package/contents/ui/SolarView.qml::note, package/contents/ui/SolarView.qml::caption (position among the children)

A body that is no globe also needs a shape (tools/make_textures.py::shape, package/contents/code/ephemeris.mjs::shaped, shaders-src/view.frag::shaped).
Adding a body touches: PLANETS or MOONS and LANDINGS in `ephemeris.mjs`, an orbit in `moons.mjs`, a branch in
`terrain.glsl` and `ground.frag`, file lists in `get_maps.sh` and `make_textures.py`, the lists in `tests/test_view.py`,
and the credits in `README.md`.

## Run and test
See "Development" in `README.md`. Without a GPU: `LIBGL_ALWAYS_SOFTWARE=1 QSG_RHI_BACKEND=opengl` under `xvfb-run`.
The npm package `astronomy-engine` for the orbit test is not in the repository.

## Conventions
- `.qsb` files are committed; a shader edit without `build.sh` has no effect.
- Maps never enter git, and pictures only if their maps allow it (header of `get_maps.sh`, `examples/README.md`).
- Brightness and landscapes are staged, positions are not; `README.md` tells users which is which.
- No generator functions in the `.mjs` files: Qt 6.8 crashes on them, and with it the desktop.
- Nor flatMap: Qt lacks it. Constants used by a function above their declaration make Qt warn, and the Python tests hang on that warning.
- Angles are radians; degrees appear only as literals and tables and are converted with `RAD` where they are used.

## Known limitations
- Confirmed in a real Plasma session (Fedora, Radeon 880M) as wallpaper and lock screen. GPU load there is not
  measured; the automated tests and all timings use software OpenGL.
- `PowerState.qml` and `WindowWatch.qml` use private KDE modules; tested with Plasma 6.7 and 6.8.
- Accuracy and simplifications: header of `ephemeris.mjs`; staged brightness: header of `view.frag`.
- Fit range of the orbits: header of `tools/fit_moons.py`.
