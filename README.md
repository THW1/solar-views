# Solar Views 0.10

Plasma 6 wallpaper that also serves as lock screen ("screensaver"): views from Mercury, the Moon, Mars and
Phobos, Ceres, the moons of the outer planets and a comet, in real time or following your day.

![Blue sunset on Mars](examples/mars-sunset.jpg)

More pictures and the settings behind them: [examples](examples/README.md).

Sister project: [Star Views](https://github.com/THW1/star-views), the night sky of nearby star systems.

## Install

    sudo dnf install git python3-numpy python3-scipy python3-pillow
    git clone https://github.com/THW1/solar-views && cd solar-views
    ./get_maps.sh                                      # maps, 3D shapes, landscapes, stars; run again when updating from 0.9 or older
    kpackagetool6 -t Plasma/Wallpaper -i package       # update: -u instead of -i

- **Background:** right-click the desktop > Desktop and Wallpaper > Wallpaper type "Solar Views"
- **Screensaver:** System Settings > Screen Locking > Appearance, same wallpaper type. It has its own settings.
- **Test the lock screen safely:** `/usr/libexec/kscreenlocker_greet --testing`
- **Remove:** `kpackagetool6 -t Plasma/Wallpaper -r io.github.thw1.solarviews`

If the picture does not change after an update: `systemctl --user restart plasma-plasmashell`.

The very first start can freeze the desktop for a few seconds while the graphics driver prepares the shaders. It
keeps the result, so later starts are faster.

## Settings

| Setting | Meaning |
|---|---|
| Time | *Realistic*: real positions, now. *Day rhythm*: one local solar day = 24 h, noon at your noon |
| Local days per Earth day | Day rhythm only: 1-24 cycles per day |
| Viewpoint | Surface, low orbit (0.3 radii up; higher at Phobos and the comet), hovering at a moon |
| Body | Mercury, Ceres, Mars, Comet 67P (not hovering), Moon, Phobos, Io, Europa, Ganymede, Callisto, Mimas, Enceladus, Titan, Iapetus, Miranda, Ariel, Titania, Triton, Pluto, Charon; in orbit also Earth, Jupiter, Saturn, Uranus, Neptune; the two landing sites below on the surface; or a tour |
| Look west / east | Surface view: planet and Sun at sunset or at sunrise |
| Night | *Natural*, or *Brighter*: several times the star light, and enough light on the ground to make out the hills. Days stay as they are |
| Lander with a lamp | Surface view: a small lander stands in the picture, and its lamp burns at night |
| Sky events | *When they happen*: the view switches to an event while it lasts, in real time. *Also replay*: in addition, one of the coming events every so many minutes as a time lapse of 90 seconds (not on battery) |
| Max. frames per second | Upper limit; reached in real-time orbit or at many cycles per day; otherwise a redraw every 0.3-3 s |
| On battery, seconds between pictures | At least this long between two redraws while on battery (default 5). Hardly visible, except in the fast real-time orbit, which then moves in steps. 0 = no limit |
| Full-screen windows | Stops redrawing on the screen that a full-screen window covers; the picture catches up afterwards. The lock screen always runs |
| Render resolution | Lower this first if the desktop stutters; 200 % = antialiasing |

## Real landing sites

Surface views from measured ground instead of an invented one:

- **Hadley Rille (Apollo 15):** on the rim of the rille. "West" looks over it to Mons Hadley Delta and the setting Sun, "east" to
  Mons Hadley. Earth stands 55 to 71 degrees high in the south, above the picture.
- **Gale Crater (Curiosity):** in the foothills of Mount Sharp, below Gediz Vallis. "East" looks up the mountain, "west"
  along its foot to the crater rim.

The heights come from relief models that NASA publishes for 3D printing, with 14 m (Hadley) and 20 m (Gale) between points close by
and 120 to 400 m farther out. They carry no coordinates; place and scale were found by fitting the detailed model of each
site into its overview. Mons Hadley then stands 4.0 km above the plain (4.1-4.5 in the literature) and Mount Sharp 5.1 km above the
crater floor (5.5), so heights are good to about 10 %. Anything finer than the data, such as stones and small craters, is invented,
and so are the colours.

## Sky events

- the Moon's shadow crosses Earth (solar eclipse, seen from beside the Moon)
- Earth covers the Sun (lunar eclipse, seen from the Moon's surface; the next total one is on 31 December 2028)
- two moon shadows on Jupiter at once
- Io or Europa passes in front of Jupiter, seen from the next moon out

The settings page lists the next one of each kind. **Right-click the desktop > Replay Next Sky Event** shows it at
once; choose it again for the one after. A line in the top right corner says what you see, with the time in your time zone.

Checked against [astronomy-engine](https://github.com/cosinekitty/astronomy): every solar eclipse until 2050 whose
central shadow meets Earth (within 15 minutes; cases that just graze the rim aside), every total lunar eclipse until
2050, and all 44 double shadows on Jupiter of the next 500 days (within 4 minutes). From one place on the Moon the
middle of a lunar eclipse can differ by up to 43 minutes from the time in an almanac, and a few eclipses that are partial from Earth are
total there. The times for Jupiter are those on the spot; telescopes on Earth see them 33-54 minutes later.

## Living worlds

- **Io:** eight volcanic plumes at their real places, 90 to 385 km high, in orbit and hovering view. On the night side their
  tops still catch the Sun. None of them can be seen from the landing sites, so the one on the horizon there is invented.
  All of them erupt all the time; in reality many rest for years.
- **Enceladus:** the geysers at the south pole, in orbit and hovering view. They shine when the Sun is behind them, and grow
  stronger the farther Enceladus is from Saturn. The hovering view has south at the top to keep them in the picture.
- **Mars:** dust devils cross the plain, mostly in the hours around 13 h. Each one lives for 18 minutes.

## What is real, what is staged

- Real: positions of planet, moons, Sun and stars; phases, eclipses, moon and ring shadows; libration.
- In day rhythm the same model runs at another speed. It restarts on the 1st of each month (every midnight for
  slow moons at many cycles per day), so the *other* moons jump once then. Clock changes blend in over a day. In orbit view the camera's own orbit is locked to the clock.
- Landscapes near the ground are invented, in the style of each moon, except at the two landing sites.
- Night ground, stars and planetshine are brighter than a camera would show, even with nights set to *Natural*. *Brighter* adds
  a faint light from one side that does not exist.
- The lander is invented, and its lamp casts no shadows. It is about 5 m high, on the comet much smaller.
- Titan: in realistic mode the haze hides everything from the ground. Day rhythm thins it so Saturn shows.
- Saturn's rings are a thin line from Enceladus and Titan, which circle almost exactly in their plane. From Mimas
  they are a narrow band, and from Iapetus they open up.
- The clouds of the giant planets turn at roughly the right speed, but their position is arbitrary. Earth's
  clouds are one fixed picture.
- Mars: its day is only 40 minutes longer than ours, so the realistic mode also gives a full day and night. The sky
  is computed: dusty by day, blue around the setting Sun.
- Moon: during a total lunar eclipse Earth covers the Sun, and the ground turns red. Earth sways by several degrees
  over a month, as it really does.
- Uranus lies on its side: until its equinox around 2050 the Sun stays on one side of Miranda's sky and never gets
  high at the landing site; the same goes for Ariel and Titania. Voyager 2 saw little more than one half of Miranda, Ariel,
  Titania and Triton; the rest is invented.
- Pluto and Charon always show each other the same face, so each hangs still in the other's sky.
- Phobos and Comet 67P are drawn from their measured shapes. Seen from Mars, its moons are drawn as spheres, and Deimos is no
  viewpoint.
- Comet 67P: *realistic* shows it as active as it is at its distance from the Sun. At the moment it is a dark rock far out;
  it comes closest on 9 April 2028. *Day rhythm* plays around that perihelion, with gas and jets. The places of the jets are
  invented, and the rotation is the one Rosetta measured in 2014, so its phase is arbitrary.
- Mercury: a day lasts 176 Earth days. Around its closest point to the Sun, the Sun runs backwards for about a week. Day
  rhythm therefore follows the mean Sun, and the real one is up to 1.6 hours ahead or behind.
- Ariel shows a canyon with a smooth floor, Titania cratered ground below a long fault scarp: both kinds of landscape are in
  Voyager's pictures, but these places are invented. Umbriel and Oberon are no viewpoints, as too little of their ground is known.
- Ceres: the lonely mountain is modelled after Ahuna Mons, its place in the picture is invented.

Largest errors 2025-2060, seen from the planet: 0.15 deg or better, except Miranda 0.26, our Moon 0.30, Mimas 0.32
(against JPL Horizons and the full theories). Sun direction: 0.15 deg, Ceres 0.34. Earth's place in the lunar sky: 0.5 deg.
All 24 total lunar eclipses from 2026 on that were tested are reproduced.

## Performance

A surface view is drawn in three passes: terrain heights (once per moon), visible ground (once per moon,
direction and size), then light, shadows and sky on each redraw. Version 0.2 against 0.1, 1280x720, CPU time of
software OpenGL (only the ratios carry over to a GPU, and only roughly). The bodies new in 0.3 need 200-320 ms.

| | 0.1 | 0.2 |
|---|---|---|
| Surface, day | 1410-1770 ms | 240-260 ms |
| Surface, night | 1420 ms | 60 ms |
| Orbit, hover | 90-150 ms | 100-155 ms |
| Something else in the window repaints | same as a redraw | about 10 ms |

Memory at 4K is about the same (-8 to +14 %): the stored picture and ground cost what smaller maps save.
Lowering the render resolution reduces both.

## Development

    examples/render.sh                            # renders the scenes of examples/scenes.txt
    ./build.sh                                    # after editing shaders-src/
    python3 tests/render.py out.png 1920x1080 surface io rhythm 2026-12-24T16:00
    python3 tests/test_view.py                    # start, body changes, pause, landscapes; needs PySide6
    python3 tests/test_plugin.py                  # settings; runs without the KDE modules
    node tests/test_events.mjs <path to the npm package astronomy-engine>
    tests/session.sh                              # in a separate, invisible Plasma session: battery, windows, lock screen
    python3 tests/bench.py package/contents/ui/SolarView.qml
    TZ=Europe/Berlin node tests/test_ephemeris.mjs <path to the npm package astronomy-engine>

GitHub runs these tests on every push (`.github/workflows/tests.yml`), the Plasma session on Fedora 45.

Rebuilding the orbit table: compile `l12.c tass17.c elp82b.c marssat.c gust86.c elliptic_to_rectangular.c
calc_interpolated_elements.c` from Stellarium (`src/core/planetsephems`) to a shared library `ref.so`, then run
`tools/fit_moons.py ref.so [names]` (prints lines for `moons.mjs`) and `tests/dump_reference.py ref.so > tests/reference.json` (test reference).

## Licence

The code is under the [MIT licence](LICENSE). The pictures in `examples` have their own credits and licences, see
[there](examples/README.md). The maps and star data are **not** part of this repository and not
covered by it; `get_maps.sh` downloads them from their sources. Building them for yourself is one thing, passing on
the finished package or its images is another: check these terms first.

| Data | Source | Terms |
|---|---|---|
| Moon; Earth with clouds and night lights | FarGetaNik and others, from NASA data | none stated |
| Mars | FarGetaNik, from USGS and MSSS data | none stated |
| Mercury; Ceres | CelestiaContent, from USGS maps; NASA maps with gaps filled by SevenSpheres | none stated |
| Phobos; Deimos | A. Anpilogov after P. Stooke; P. Stooke | CC BY 3.0; CC0 |
| Ground at Hadley Rille and Gale Crater | [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources): Ames Research Center, JPL (D. Ellison) | "free and without copyright" |
| Overview of Gale Crater, from the same place | ESA/DLR/FU Berlin (Mars Express HRSC: K. Gwinner, J. Oberst, R. Jaumann, G. Neukum) | credit requested |
| Shape of Phobos | [Ernst et al. 2023](https://doi.org/10.1186/s40623-023-01814-7) | CC BY 4.0 |
| Shape of Comet 67P | ESA/Rosetta/NAVCAM | CC BY-SA 3.0 IGO |
| Map of Comet 67P | ItzImcool; ESA/Rosetta/NAVCAM; ESA/Rosetta/MPS for OSIRIS Team MPS/UPD/LAM/IAA/SSO/INTA/UPM/DASP/IDA | CC BY-SA 4.0 |
| Uranus; Pluto and Charon | A. Anpilogov, B. Jónsson (Uranus) | CC BY-NC-SA 3.0 |
| Rings of Uranus | E. O. Mendes, NASA/PDS | CC0 |
| Miranda, Ariel, Umbriel, Titania, Oberon | ItzImcool, P. Schenk, T. Stryk and others | CC BY-SA 4.0 |
| Neptune | ItzImcool, NASA/JPL | CC BY 4.0 |
| Triton | A. Anpilogov, USGS | CC BY 3.0 |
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

The orbit table is fitted to the satellite theories ELP2000-82B (Chapront-Touzé, Chapront), Lainey's Mars theory,
L1.2 (Lainey, Vienne, Duriez), TASS 1.7 (Vienne, Duriez) and GUST86 (Laskar, Jacobson), and for Triton, Charon and
Ceres to positions from JPL Horizons, which also gives the orbit of Comet 67P. Stellarium's C versions of the theories (L1.2: GPL-2.0-or-later, the others: MIT) are
needed only to repeat the fit and are not included here.
