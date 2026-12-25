# Solar Views 0.2

Plasma 6 wallpaper that also serves as lock screen ("screensaver"): views from the moons of Jupiter and Saturn.

## Install

    sudo dnf install git python3-numpy python3-pillow
    git clone https://github.com/THW1/solar-views && cd solar-views
    ./get_maps.sh                                      # once: downloads the maps and the star catalogue
    kpackagetool6 -t Plasma/Wallpaper -i package       # update: -u instead of -i

- **Background:** right-click the desktop > Desktop and Wallpaper > Wallpaper type "Solar Views"
- **Screensaver:** System Settings > Screen Locking > Appearance, same wallpaper type. It has its own settings.
- **Test the lock screen safely:** `/usr/libexec/kscreenlocker_greet --testing`
- **Remove:** `kpackagetool6 -t Plasma/Wallpaper -r io.github.thw1.solarviews`

If the picture does not change after an update: `systemctl --user restart plasma-plasmashell`.

## Settings

| Setting | Meaning |
|---|---|
| Time | *Realistic*: real positions, now. *Day rhythm*: one local solar day = 24 h, noon at your noon |
| Local days per Earth day | Day rhythm only: 1-24 cycles per day |
| Viewpoint | Surface, low orbit (0.3 radii up), hovering at a moon |
| Body | Io, Europa, Ganymede, Callisto, Mimas, Enceladus, Titan, Iapetus; Jupiter and Saturn in orbit view; or a tour |
| Look west / east | Surface view: planet and Sun at sunset or at sunrise |
| Max. frames per second | Upper limit; reached in real-time orbit or at many cycles per day; otherwise a redraw every 0.3-3 s |
| Render resolution | Lower this first if the desktop stutters; 200 % = antialiasing |

## What is real, what is staged

- Real: positions of planet, moons, Sun and stars; phases, eclipses, moon and ring shadows; libration.
- In day rhythm the same model runs at another speed. It restarts on the 1st of each month (every midnight for
  slow moons at many cycles per day), so the *other* moons jump once then. Clock changes blend in over a day. In orbit view the camera's own orbit is locked to the clock.
- Landscapes near the ground are invented, in the style of each moon.
- Night ground, stars and planetshine are brighter than a camera would show.
- Titan: in realistic mode the haze hides everything from the ground. Day rhythm thins it so Saturn shows.
- From all these moons except Iapetus the rings are seen edge-on, as a thin line.
- The Red Spot moves at roughly the right speed, but its longitude is arbitrary.

Accuracy against the L1.2 / TASS 1.7 theories, 2025-2060: 0.06 deg or better, Enceladus 0.14, Mimas 0.32
(as seen from the planet). Sun direction: 0.15 deg.

## Performance

A surface view is drawn in three passes: terrain heights (once per moon), visible ground (once per moon,
direction and size), then light, shadows and sky on each redraw. Changes to 0.1, 1280x720, CPU time of software OpenGL
(only the ratios carry over to a GPU, and only roughly):

| | 0.1 | 0.2 |
|---|---|---|
| Surface, day | 1410-1770 ms | 240-260 ms |
| Surface, night | 1420 ms | 60 ms |
| Orbit, hover | 90-150 ms | 100-155 ms |
| Something else in the window repaints | same as a redraw | about 10 ms |

Memory at 4K is about the same (-8 to +14 %): the stored picture and ground cost what smaller maps save.
Lowering the render resolution reduces both.

## Development

    ./build.sh                                    # after editing shaders-src/
    python3 tests/render.py out.png 1920x1080 surface io rhythm 2026-12-24T16:00
    python3 tests/test_view.py                    # body changes, landscapes; needs PySide6
    python3 tests/bench.py package/contents/ui/SolarView.qml
    TZ=Europe/Berlin node tests/test_ephemeris.mjs <reference.json> <path to astronomy-engine>

Rebuilding the orbit table: compile `l12.c tass17.c elliptic_to_rectangular.c calc_interpolated_elements.c`
from Stellarium (`src/core/planetsephems`) to `ref.so`, then `tools/fit_moons.py ref.so` (JSON for `moons.mjs`)
and `tests/dump_reference.py ref.so` (test reference).

## Licence

The code is under the [MIT licence](LICENSE). The maps and star data are **not** part of this repository and not
covered by it; `get_maps.sh` downloads them from their sources. Building them for yourself is one thing, passing on
the finished package or its images is another: check these terms first.

| Data | Source | Terms |
|---|---|---|
| Saturn, Ganymede | A. Anpilogov, B. Jónsson, B. Swift (Ganymede), NASA/JPL/USGS | CC BY 3.0 |
| Titan (surface) | A. Anpilogov, P. Garcia, AstroChara and others | CC BY 3.0 |
| Titan (clouds) | G. Ugarković, K. M. Gill, ShadowDragon777, AstroChara | CC BY 4.0 |
| Io | ItzImcool, AstroChara, USGS, JunoCam contributors | CC BY 4.0 |
| Jupiter | A. Anpilogov, from Hubble OPAL and B. Jónsson | none stated |
| Saturn's rings | FarGetaNik, from data by B. Jónsson | none stated |
| Europa; Callisto | J. van Vliet; A. Anpilogov after J. van Vliet | none stated |
| Mimas, Enceladus, Tethys, Dione, Rhea, Iapetus | FarGetaNik, from maps by P. Schenk and others | none stated |
| Stars | HYG database v4.1, D. Nash | CC BY-SA 4.0 |

All maps come from [CelestiaContent](https://github.com/CelestiaProject/CelestiaContent), whose README and `.license`
files hold the full credits.

The orbit table is fitted to the satellite theories L1.2 (Lainey, Vienne, Duriez) and TASS 1.7 (Vienne, Duriez).
Stellarium's C versions of them (L1.2: GPL-2.0-or-later, TASS 1.7: MIT) are needed only to repeat the fit and are
not included here.
