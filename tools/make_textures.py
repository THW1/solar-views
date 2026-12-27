#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Build package/contents/images from CelestiaContent (maps) and HYG v4.1 (stars).
# Decisions:   Stars are a data texture (one star per 1.4 deg cell: sub-cell position, brightness,
#              colour) rather than a picture, so they stay sharp points on a 4K screen.
#              Small sky moons share one atlas per planet to save samplers in the shader.
# Invariants:  Atlas rows follow the order of MOONS in ephemeris.mjs, 8 rows of 512x256.
#              stars.png must stay lossless and is read without filtering.
#              <name>-shape.png: 128 slices of 128x128, 12 per row, of a cube of 2.6 body radii; distance to the
#              surface in body radii, -0.25..0.25 in 16 bits (red high, green low). Read by view.frag::shapeAt.
#              <site>-near.png, <site>-far.png: heights around a real landing site, 1024x1024, north up, observer in
#              the middle; 16 bits (red high, green low) over a fixed range, blue = share of coarse data. Read by dem.glsl.
# Usage:       make_textures.py <CelestiaContent> <hygdata_v41.csv> <NASA-3D-Resources> <output dir>
# === END CONTEXT ===
import csv, pathlib, struct, sys
import numpy as np
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import gaussian_filter, label, map_coordinates
from scipy.spatial import cKDTree
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
src, hyg, nasa, out = map(pathlib.Path, sys.argv[1:5])
load = lambda n: Image.open(next(p for d in ("hires", "medres") for e in ("jpg", "png") if (p := src / "textures" / d / f"{n}.{e}").exists()))
# Dark bodies are brightened as a camera exposure would do; the maps hold true reflectance
GAIN = {"moon": 1.9, "phobos": 2.2, "deimos": 2.2, "mars": 1.25, "mercury": 1.3, "ceres": 1.5, "67p": 1.3}
def rgb(n):
    im = load(n).convert("RGB")
    return im.point(lambda v, g=GAIN.get(n, 1): min(255, round(255*((v/255)**2.2*g)**(1/2.2))))
for n in ("mercury ceres phobos 67p moon mars io europa ganymede callisto mimas enceladus titan iapetus saturn miranda ariel titania uranus neptune triton pluto charon"
          " jupiter-2018 earth-night").split():
    rgb(n).save(out / f"{n.removesuffix('-2018')}.jpg", quality=88)
# Voyager 2 saw only one half of these four; the rest of the maps is plain grey. Fill it with the known half,
# turned upside down - invented, but around Uranus the unseen half is the sunlit one until about 2050.
# Titania's known part ends before the equator; its copy is stretched to close the gap.
for n in ("miranda", "ariel", "titania", "triton"):
    a = np.asarray(rgb(n), float); lum = a.mean(2)
    empty = np.abs(lum - np.median(lum[-200:])) < 1.5
    empty = np.asarray(Image.fromarray((empty*255).astype("uint8")).filter(ImageFilter.MedianFilter(9)).resize((512, 256), Image.BOX)
                       .filter(ImageFilter.GaussianBlur(5)).resize(a.shape[1::-1], Image.BILINEAR), float)/255
    empty = (np.clip(empty*2 - 0.8, 0, 1)*(np.arange(len(a)) > len(a)*0.42)[:, None])[..., None]
    Image.fromarray((a*(1 - empty) + np.roll(a[(np.arange(len(a))[::-1]*(0.8 if n == "titania" else 1)).astype(int)], a.shape[1]//2, 1)*empty).round().astype("uint8")).save(out / f"{n}.jpg", quality=88)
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

# 3D shapes: triangles of a Celestia model -> distance field
def model(path):
    b, p, verts, faces, size = path.read_bytes(), 16, [], [], {0: 4, 1: 8, 2: 12, 3: 16, 4: 4}
    def get(f):
        nonlocal p; x = struct.unpack_from("<" + f, b, p); p += struct.calcsize("<" + f); return x[0]
    while p < len(b):
        t = get("h")
        if t in (1003, 1004, 1005, 1008): p += 14                   # colours
        elif t in (1006, 1007): p += 6                              # numbers
        elif t == 1011:                                             # vertex layout; position comes first
            fmt = []
            while get("h") != 1012: fmt.append(size[get("h")])
        elif t == 1013:
            n = get("I"); a = np.frombuffer(b, np.uint8, n*sum(fmt), p).reshape(n, -1); p += a.size
            base = sum(map(len, verts)); verts.append(np.frombuffer(a[:, :12].tobytes(), "<f4").reshape(n, 3))
        elif t == 0:
            get("I"); n = get("I"); faces.append(np.frombuffer(b, "<u4", n, p).reshape(-1, 3).astype(int) + base); p += 4*n
        elif t not in (1001, 1002, 1009, 1010): raise ValueError(f"{path}: unknown token {t}")
    return np.concatenate(verts).astype(float), np.concatenate(faces)
# CTX: radius = r of the body in ephemeris.mjs; N, the rows of 12 and the factors 1.3 and 0.25 are fixed in view.frag too.
# Used-by: shaders-src/view.frag::shapeAt
def shape(name, radius, N=128):
    v, f = model(src / "models" / f"{name}.cmod")
    v = np.stack([-v[:, 0], v[:, 2], v[:, 1]], 1)/radius            # model: y = north, map centre at -x
    a, b, c = (v[f[:, i]] for i in range(3))
    n = np.cross(b - a, c - a); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    w = np.array([[4, 1, 1], [1, 4, 1], [1, 1, 4], [2, 2, 2]])/6    # four points on every triangle
    pts = np.concatenate([a*i + b*j + c*k for i, j, k in w]); n = np.tile(n, (4, 1))
    x = ((np.arange(N) + 0.5)/N*2 - 1)*1.3
    z, y, xx = np.meshgrid(x, x, x, indexing="ij"); q = np.stack([xx, y, z], -1).reshape(-1, 3)
    d, i = cKDTree(pts).query(q, workers=-1)
    plane = ((q - pts[i])*n[i]).sum(1)
    # Inside or outside: near the surface its normal tells, elsewhere being connected to a corner of the cube does.
    # The normal alone fails at sharp edges and leaves splinters floating beside the comet.
    near = (d < 0.022).reshape(N, N, N); parts, _ = label(~near)
    sign = np.where(near, np.sign(plane).reshape(N, N, N), np.where(parts == parts[0, 0, 0], 1, -1))
    d = np.where(d < 0.03, np.abs(plane), d).reshape(N, N, N)*sign
    val = np.clip((d + 0.25)/0.5*65535, 0, 65535).round().astype(int)
    img = np.zeros((11*N, 12*N, 3), "uint8")
    for k in range(N):
        r, col = k//12*N, k % 12*N
        img[r:r + N, col:col + N, 0], img[r:r + N, col:col + N, 1] = val[k] >> 8, val[k] & 255
    Image.fromarray(img).save(out / f"{name}-shape.png")
shape("phobos", 11.1); shape("67p", 2.65)

# Real landing sites: printable relief models from NASA's 3D Resources
def relief(name, floor=None):
    b = (nasa / "3D Printing" / name / f"{name}.stl").read_bytes(); n = int.from_bytes(b[80:84], "little")
    v = np.frombuffer(np.frombuffer(b, np.uint8, 50*n, 84).reshape(n, 50)[:, 12:48].tobytes(), "<f4").reshape(-1, 3).astype(float)
    v = np.unique(v.round(3), axis=0)
    return v if floor is None else v[v[:, 2] > floor]              # without the base plate of the print
# CTX: The models come without place or scale. Both were found by fitting the detailed model of each site into its
# overview (correlation 0.98 and 0.998): tile = width (m) and centre (m east, north of the overview's centre), and
# the line that turns its height units into metres of the overview. Checks: Mons Hadley 4.0 km above the plain (4.1-4.5 in the
# literature), Mount Sharp 5.1 km (5.5). The overview of Gale is 1:1.9 million with heights stretched three times.
# Used-by: shaders-src/dem.glsl::demHeight (ranges), package/contents/code/ephemeris.mjs::SITES (half widths)
def site(name, far, near, eye, half):
    (v, metres, up), (w, turn, width, centre, a, b) = far, near
    mid = (v[:, :2].min(0) + v[:, :2].max(0))/2
    size = np.ptp(v[:, :2], axis=0)*metres; cell = size.min()/512; gx, gy = (np.arange(0, s, cell) - s/2 for s in size)
    grid = gaussian_filter(LinearNDInterpolator((v[:, :2] - mid)*metres, v[:, 2]*up, fill_value=np.median(v[:, 2])*up)(*np.meshgrid(gx, gy)), 1.0)
    F = lambda x, y: map_coordinates(grid, [(y + size[1]/2)/cell, (x + size[0]/2)/cell], order=3, mode="nearest")   # steps of 12 m in the Apollo data
    side = np.ptp(w[:, 0]); G = LinearNDInterpolator((w[:, :2] - (w[:, :2].min(0) + side/2))*turn*width/side + centre, w[:, 2]*a + b)
    def height(half):
        x = ((np.arange(1024) + 0.5)/512 - 1)*half; X, Y = np.meshgrid(x + eye[0], -x + eye[1])
        h, g = F(X, Y), G(X, Y)
        edge = np.clip((width/2 - 60 - np.maximum(np.abs(X - centre[0]), np.abs(Y - centre[1])))/700, 0, 1)
        edge = np.where(np.isnan(g), 0, edge*edge*(3 - 2*edge)); return h + np.nan_to_num(g - h)*edge, edge
    zero = float(height(20.0)[0].mean())
    for part, r, lo, hi in (("near", half[0], -2500, 2500), ("far", half[1], -6000, 10000)):
        h, fine = height(r); k = np.clip((h - zero - lo)/(hi - lo)*65535, 0, 65535).round().astype(int)
        Image.fromarray(np.stack([k >> 8, k & 255, (255*(1 - fine)).astype(int)], -1).astype("uint8")).save(out / f"{name}-{part}.png")
site("hadley", (relief("Apollo 15 - Landing Site", 1.0), 60000/255.5, 60000/255.5), (relief("Moon - Mount Hadley", -20), -1, 9456, (-3289, -1987), 32.096, 1334.1),
     (-3289 + 2900, -1987 + 2480), (6000, 32000))
site("gale", (relief("Gale Crater", 0.5), 1900, 1900/3), (relief("Mars - Gale Crater", -20), 1, 8741, (-18040, 46800), 39.298, 1708.9),
     (-18040 - 600, 46800 + 600), (6000, 45000))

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
