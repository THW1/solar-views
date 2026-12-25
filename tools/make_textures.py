#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Build contents/images from CelestiaContent (maps) and HYG v4.1 (stars).
# Decisions:   Stars are a data texture (one star per 1.4 deg cell: sub-cell position, brightness,
#              colour) rather than a picture, so they stay sharp points on a 4K screen.
#              Small sky moons share one atlas per planet to save samplers in the shader.
# Invariants:  Atlas rows follow the order of MOONS in ephemeris.mjs, 8 rows of 512x256.
#              stars.png must stay lossless and is read without filtering.
# Usage:       make_textures.py <CelestiaContent> <hygdata_v41.csv> <output dir>
# === END CONTEXT ===
import csv, pathlib, sys
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, hyg, out = map(pathlib.Path, sys.argv[1:4])
hires = src / "textures/hires"
load = lambda n: Image.open(next(p for e in ("jpg", "png") if (p := hires / f"{n}.{e}").exists()))
for n in "io europa ganymede callisto mimas enceladus titan iapetus saturn".split() + ["jupiter-2018"]:
    load(n).convert("RGB").save(out / f"{n.split('-')[0]}.jpg", quality=88)
# Rows 0-7 (4 px each): radial profile averaged over 2^row texels, premultiplied while averaging
prof = np.asarray(load("saturn-rings").convert("RGBA"), float)[0].reshape(2048, 2, 4).mean(1)
prof[:, :3] *= prof[:, 3:]/255
rows = []
for i in range(8):
    k = np.ones(2**i)/2**i
    r = np.stack([np.convolve(np.pad(prof[:, c], 2**i, mode="constant"), k, "same")[2**i:2**i + 2048] for c in range(4)], 1)
    r[:, :3] = r[:, :3]*255/np.maximum(r[:, 3:], 1)
    rows += [r]*4
Image.fromarray(np.clip(np.array(rows), 0, 255).round().astype("uint8"), "RGBA").save(out / "rings.png")
for planet, names in {"jupiter": "io europa ganymede callisto",
                      "saturn": "mimas enceladus tethys dione rhea titan iapetus"}.items():
    atlas = Image.new("RGB", (512, 2048))
    for i, n in enumerate(names.split()):
        im = load("titan-clouds" if n == "titan" else n).convert("RGB").resize((512, 256), Image.LANCZOS)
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
