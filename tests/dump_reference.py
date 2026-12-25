#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:  Dump reference moon positions (days since J2000, planet-equator frame in km) into
#           tests/reference.json, used by tests/test_ephemeris.mjs.
# Related:  executes the part of tools/fit_moons.py above "def equinoctial" (frames, moon list; reads
#           ref.so from argv[1]). Importing it instead would start the fit.
# === END CONTEXT ===
import json, pathlib, sys
import numpy as np
src = (pathlib.Path(__file__).parent.parent / "tools/fit_moons.py").read_text()
exec(src.split("def equinoctial")[0])        # shared setup only, without running the fit
t = np.sort(np.random.default_rng(99).uniform(9200, 21800, 150)).round(2)       # before use: Io moves 2 degrees in 0.01 days
print(json.dumps({n: np.column_stack([t, states(f, i, R, t)[0]]).round(2).tolist() for n, f, i, R, _ in MOONS}))
