#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Build package/contents/images from CelestiaContent (maps) and HYG v4.1 (stars).
# Decisions:   Stars are a data texture (one star per 1.4 deg cell: sub-cell position, brightness,
#              colour) rather than a picture, so they stay sharp points on a 4K screen.
#              Small sky moons share one atlas per planet to save samplers in the shader.
# Invariants:  Atlas rows follow the order of MOONS in ephemeris.mjs, 8 rows of 512x256.
#              stars.png must stay lossless and is read without filtering.
# Usage:       make_textures.py <CelestiaContent> <hygdata_v41.csv> <output dir>
# === END CONTEXT ===
import csv, pathlib, sys
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
src, hyg, out = map(pathlib.Path, sys.argv[1:4])
load = lambda n: Image.open(next(p for d in ("hires", "medres") for e in ("jpg", "png") if (p := src / "textures" / d / f"{n}.{e}").exists()))
# Dark bodies are brightened as a camera exposure would do; the maps hold true reflectance
GAIN = {"moon": 1.9, "phobos": 2.2, "deimos": 2.2, "mars": 1.25}
def rgb(n):
    im = load(n).convert("RGB")
    return im.point(lambda v, g=GAIN.get(n, 1): min(255, round(255*((v/255)**2.2*g)**(1/2.2))))
for n in ("moon mars io europa ganymede callisto mimas enceladus titan iapetus saturn miranda uranus neptune triton pluto charon"
          " jupiter-2018 earth-night").split():
    rgb(n).save(out / f"{n.removesuffix('-2018')}.jpg", quality=88)
# Voyager 2 saw only one half of these two; the rest of the maps is plain grey. Fill it with the known half,
# turned upside down - invented, but Miranda's unseen half is the sunlit one until about 2050.
for n in ("miranda", "triton"):
    a = np.asarray(rgb(n), float); lum = a.mean(2)
    empty = np.abs(lum - np.median(lum[-200:])) < 1.5
    empty = np.asarray(Image.fromarray((empty*255).astype("uint8")).filter(ImageFilter.MedianFilter(9)).resize((512, 256), Image.BOX)
                       .filter(ImageFilter.GaussianBlur(5)).resize(a.shape[1::-1], Image.BILINEAR), float)/255
    empty = (np.clip(empty*2 - 0.8, 0, 1)*(np.arange(len(a)) > len(a)*0.42)[:, None])[..., None]
    Image.fromarray((a*(1 - empty) + np.roll(a[::-1], a.shape[1]//2, 1)*empty).round().astype("uint8")).save(out / f"{n}.jpg", quality=88)
earth, clouds = load("earth").convert("RGB"), load("earth-clouds").convert("LA").resize(load("earth").size)
earth.paste(clouds.getchannel("L").convert("RGB"), (0, 0), clouds.getchannel("A"))
earth.save(out / "earth.jpg", quality=88)
# Rows 0-7 (4 px each): radial profile averaged over 2^row texels, premultiplied while averaging
def rings(n):
    prof = np.asarray(load(n).convert("RGBA"), float)[0].reshape(2048, 2, 4).mean(1)
    prof[:, :3] *= prof[:, 3:]/255
    rows = []
    for i in range(8):
        k = np.ones(2**i)/2**i
        r = np.stack([np.convolve(np.pad(prof[:, c], 2**i, mode="constant"), k, "same")[2**i:2**i + 2048] for c in range(4)], 1)
        r[:, :3] = r[:, :3]*255/np.maximum(r[:, 3:], 1)
        rows += [r]*4
    Image.fromarray(np.clip(np.array(rows), 0, 255).round().astype("uint8"), "RGBA").save(out / f"{n}.png")
rings("saturn-rings"); rings("uranus-rings")
for planet, names in {"earth": "moon", "mars": "phobos deimos", "uranus": "miranda ariel umbriel titania oberon",
                      "neptune": "triton", "pluto": "charon", "charon": "pluto", "jupiter": "io europa ganymede callisto",
                      "saturn": "mimas enceladus tethys dione rhea titan iapetus"}.items():
    atlas = Image.new("RGB", (512, 2048))
    for i, n in enumerate(names.split()):
        im = rgb("titan-clouds" if n == "titan" else n).resize((512, 256), Image.LANCZOS)
        atlas.paste(im, (0, 256*i))
    atlas.save(out / f"{planet}-moons.jpg", quality=92)

W, H, best = 256, 128, {}
for r in csv.DictReader(open(hyg)):
    mag = float(r["mag"])
    if r["proper"] == "Sol" or mag > 6.5: continue
    u, v = (float(r["ra"])/24 + 0.5) % 1 * W, (0.5 - float(r["dec"])/180) * H
    key = (int(u), min(int(v), H - 1))
    if key not in best or mag < best[key][0]:
        best[key] = (mag, u - key[0], v - key[1], float(r["ci"] or 0.6))
img = Image.new("RGB", (2*W, H)); px = img.load()
for (i, j), (mag, u, v, ci) in best.items():
    level = min(1.0, max(0.13, 10 ** (-0.4*(mag - 0.0)*0.36)))       # compressed magnitude scale
    px[i, j] = (round(u*255), round(v*255), round(level*255))
    t = max(0.0, min(1.0, (ci + 0.3)/1.9))
    a, b, c = (178, 204, 255), (255, 250, 240), (255, 190, 130)
    f = lambda x, y, k: tuple(round(p + (q - p)*k) for p, q in zip(x, y))
    px[W + i, j] = f(a, b, t/0.45) if t < 0.45 else f(b, c, (t - 0.45)/0.55)
img.save(out / "stars.png")
print(len(best), "stars")
