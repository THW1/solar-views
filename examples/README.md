# Examples

Set these in the wallpaper settings to get the same view. *Day rhythm* scenes repeat every day around the given
time; *realistic* scenes happen once, at the given date (Central European Time).

| | |
|---|---|
| ![Blue sunset on Mars](mars-sunset.jpg) | **Blue sunset on Mars**<br>On the surface, Mars, day rhythm, look west, around 17:45 |
| ![Layered hills on Mars](mars-mesas.jpg) | **Morning on Mars**<br>On the surface, Mars, day rhythm, look east, around 9:30 |
| ![Orange haze on Titan](titan-surface.jpg) | **Noon on Titan**<br>On the surface, Titan, realistic, for example on 31 December 2026, 19:00: dunes under thick haze |
| ![Triton and Neptune](triton-neptune.jpg) | **Triton and Neptune**<br>Hovering, Triton, day rhythm, around 14:00 |
| ![Low over Io](io-orbit.jpg) | **Low over Io**<br>Low orbit, Io, day rhythm, around 9:00 |
| ![Haze layers of Titan](titan-orbit.jpg) | **Titan's haze layers**<br>Low orbit, Titan, day rhythm, around 16:00 |

## More scenes to render yourself

These use maps without a stated licence or with one that does not fit here, so their pictures are not in the
repository:

| Scene | Settings |
|---|---|
| `moon-eclipse` | Surface, Moon, realistic, 31 December 2028, 17:52: Earth covers the Sun, the ground glows red |
| `io-two-shadows` | Hovering, Io, realistic, 26 December 2026, 2:08: the shadows of two moons on Jupiter |
| `moon-earth` | Hovering, Moon, day rhythm, around 9:30 |
| `io-sunset` | Surface, Io, day rhythm, look west, around 16:00: the Sun nears Jupiter |
| `ganymede-jupiter` | Surface, Ganymede, day rhythm, look west, around 10:00 |
| `mimas-saturn` | Hovering, Mimas, day rhythm, around 14:00 |
| `saturn-orbit` | Low orbit, Saturn, day rhythm, around 10:00 |
| `earth-orbit` | Low orbit, Earth, day rhythm, around 9:00 |
| `miranda-uranus` | Surface, Miranda, day rhythm, look west, around 14:00 |
| `pluto-charon` | Surface, Pluto, day rhythm, look west, around 13:00 |
| `charon-pluto` | Hovering, Charon, day rhythm, around 14:00 |

    ./get_maps.sh                                  # once, in the main directory
    pip install PySide6-Essentials
    examples/render.sh                             # all scenes of scenes.txt into examples/out/
    examples/render.sh 3840x2160 moon-eclipse      # one scene in 4K

In day rhythm the other moons and the phases differ from day to day; `scenes.txt` holds the exact moments.

## Picture credits

Rendered by Solar Views; the maps were changed by lighting, projection and added detail.

- Mars and Titan's surface: no planet maps, landscape and sky are computed.
- Triton: map by Askaniy Anpilogov, based on USGS, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/);
  the half that Voyager 2 did not see is invented.
- Neptune: map by ItzImcool from Voyager 2 images, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Io: map by ItzImcool and AstroChara from USGS and JunoCam data, CC BY 4.0.
- Titan from orbit: map by Askaniy Anpilogov, Pedro Garcia, AstroChara and others, CC BY 3.0.
- Stars: HYG database v4.1 by David Nash, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
