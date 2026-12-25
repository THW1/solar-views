#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Compress satellite theories - ELP2000-82B (Moon), Lainey (Mars), L1.2 (Jupiter),
#              TASS 1.7 (Saturn), GUST86 (Uranus) - into a small table of mean elements plus a few
#              periodic terms, for package/contents/code/moons.mjs. Triton is fitted to JPL Horizons vectors.
# Decisions:   Fitted table instead of shipping the theories: the lock screen should load little JS,
#              and a wallpaper needs ~0.1 deg, not arc-seconds.
#              Fitted in equinoctial elements, because e and i are near zero for most moons and
#              the classical angles become undefined there.
#              Charon: angle and rate fitted once to tests/horizons.json, not by this script; it is
#              locked to Pluto, so they describe both (see ephemeris.mjs). The Moon gets more and faster terms: the Sun's pull shifts it by
#              more than a degree within weeks.
# Constraints: Needs ref.so built from Stellarium's sources (see README, "Rebuilding").
# Usage:       fit_moons.py ref.so [names...]   prints lines for moons.mjs
# Invariants:  Frame must match ephemeris.mjs: x = ascending node of the planet equator on the
#              ICRF equator, z = the pole about which the planet turns eastward (Uranus: IAU
#              south pole). Time unit: days from J2000 (TT).
#              tests/dump_reference.py executes this file up to the definition of equinoctial(): the
#              library, frames, MOONS and states() must stay above it, the fit itself below it.
# Related:     reads tests/horizons.json (Triton).
# Tests:       tests/test_ephemeris.mjs compares the JS result with the same theories and with Horizons.
# Limitations: Fitted over 2025-2060. Outside this span errors grow slowly.
# === END CONTEXT ===
import ctypes, json, pathlib, sys
import numpy as np
from scipy.optimize import least_squares

AU = 149597870.7
lib = ctypes.CDLL(sys.argv[1])
D3 = ctypes.c_double * 3
for f in (lib.GetL12Coor, lib.GetTass17Coor, lib.GetMarsSatCoor, lib.GetGust86Coor):
    f.argtypes = [ctypes.c_double, ctypes.c_int, D3, D3]
    f.restype = None
lib.GetElp82bCoor.argtypes, lib.GetElp82bCoor.restype = [ctypes.c_double, D3], None

def elp(jd, _, p, v):                        # ELP gives no velocity
    a, b, h = D3(), D3(), 1e-3
    lib.GetElp82bCoor(jd, p); lib.GetElp82bCoor(jd - h, a); lib.GetElp82bCoor(jd + h, b)
    v[:] = [(y - x)/(2*h) for x, y in zip(a, b)]

def frame(ra, dec):
    ra, dec, eps = np.radians([ra, dec, 23.4392911])
    z = np.array([np.cos(dec)*np.cos(ra), np.cos(dec)*np.sin(ra), np.sin(dec)])
    x = np.array([-np.sin(ra), np.cos(ra), 0.0])
    ecl2eq = np.array([[1,0,0],[0,np.cos(eps),-np.sin(eps)],[0,np.sin(eps),np.cos(eps)]])
    return np.array([x, np.cross(z, x), z]) @ ecl2eq

JUP, SAT = frame(268.057, 64.495), frame(40.589, 83.537)
EAR, MAR, URA = frame(0, 90), frame(317.681, 52.887), frame(77.311, 15.175)   # Uranus: spin pole
GMJ, GMS, GME, GMM, GMU = 126712764.1, 37940584.8, 403503.2, 42828.4, 5794556.5          # km3/s2, system values (JPL)
MOONS = [("io",lib.GetL12Coor,0,JUP,GMJ),("europa",lib.GetL12Coor,1,JUP,GMJ),
         ("ganymede",lib.GetL12Coor,2,JUP,GMJ),("callisto",lib.GetL12Coor,3,JUP,GMJ),
         ("mimas",lib.GetTass17Coor,0,SAT,GMS),("enceladus",lib.GetTass17Coor,1,SAT,GMS),
         ("tethys",lib.GetTass17Coor,2,SAT,GMS),("dione",lib.GetTass17Coor,3,SAT,GMS),
         ("rhea",lib.GetTass17Coor,4,SAT,GMS),("titan",lib.GetTass17Coor,5,SAT,GMS),
         ("iapetus",lib.GetTass17Coor,6,SAT,GMS),
         ("moon",elp,0,EAR,GME),("phobos",lib.GetMarsSatCoor,0,MAR,GMM),("deimos",lib.GetMarsSatCoor,1,MAR,GMM)] + [
         (m,lib.GetGust86Coor,i,URA,GMU) for i, m in enumerate(["miranda","ariel","umbriel","titania","oberon"])]
# terms in longitude, eccentricity, inclination and fastest rate searched (rad/day); default 3, 2, 2
TERMS = {"moon": (12, 9, 5, 0.65), "phobos": (3, 2, 2, 0.03)}

def states(fn, idx, R, t):
    P, V = np.empty((len(t),3)), np.empty((len(t),3))
    p, v = D3(), D3()
    for k, d in enumerate(t):
        fn(2451545.0 + d, idx, p, v)
        P[k], V[k] = p[:], v[:]
    return P @ R.T * AU, V @ R.T * AU / 86400

def equinoctial(P, V, mu):
    r = np.linalg.norm(P, axis=1)
    h = np.cross(P, V); h /= np.linalg.norm(h, axis=1)[:,None]
    p, q = h[:,0]/(1+h[:,2]), -h[:,1]/(1+h[:,2])       # tan(i/2) sin/cos(Omega)
    s = 1 + p*p + q*q
    f = np.stack([1-p*p+q*q, 2*p*q, -2*p], 1)/s[:,None]
    g = np.stack([2*p*q, 1+p*p-q*q, 2*q], 1)/s[:,None]
    ev = np.cross(V, np.cross(P, V))/mu - P/r[:,None]
    k, hh = (ev*f).sum(1), (ev*g).sum(1)
    a = 1/(2/r - (V*V).sum(1)/mu)
    X, Y = (P*f).sum(1), (P*g).sum(1)
    b = 1/(1+np.sqrt(1-hh*hh-k*k)); w = np.sqrt(1-hh*hh-k*k)
    cF = k + ((1-k*k*b)*X - hh*k*b*Y)/(a*w)
    sF = hh + ((1-hh*hh*b)*Y - hh*k*b*X)/(a*w)
    F = np.arctan2(sF, cF)
    return a, F + hh*cF - k*sF, k + 1j*hh, q + 1j*p

def terms(t, z, n, wmax):
    """Greedy sum of n complex exponentials A*exp(i(w t)) with refined frequencies."""
    w, out = [], None
    grid = np.linspace(-wmax, wmax, 24001)
    res = z.copy(); tc = t - t.mean()
    for _ in range(n):
        amp = np.array([abs(np.mean(res*np.exp(-1j*g*tc))) for g in grid])
        w.append(grid[amp.argmax()])
        def solve(ws):
            M = np.exp(1j*np.outer(tc, ws)); c = np.linalg.lstsq(M, z, rcond=None)[0]
            return c, z - M @ c
        fit = least_squares(lambda ws: np.r_[solve(ws)[1].real, solve(ws)[1].imag]*1e3, w, x_scale=1e-5)
        w = list(fit.x); c, res = solve(w)
    return [[float(abs(ci)), float(np.angle(ci*np.exp(-1j*wi*t.mean()))), float(wi)] for ci, wi in zip(c, w)]

out, wanted = {}, sys.argv[2:]
for name, fn, idx, R, mu in MOONS:
    if wanted and name not in wanted: continue
    n_lib, n_ecc, n_inc, w_max = TERMS.get(name, (3, 2, 2, 0.02))
    t = np.sort(np.random.default_rng(1).uniform(9132, 21915, 5000))     # 2025-2060
    P, V = states(fn, idx, R, t)
    a, lam, z, zeta = equinoctial(P, V, mu)
    # mean motion: refine from the osculating guess on a dense start, then extend the baseline
    n = np.sqrt(mu/np.median(a)**3)*86400
    tt = np.arange(9132, 21915, 0.2/n*2*np.pi)
    _, l2, _, _ = equinoctial(*states(fn, idx, R, tt), mu)
    l2 = np.unwrap(l2 - n*tt) + n*tt
    n, l0 = np.polyfit(tt, l2, 1)
    dl = np.angle(np.exp(1j*(lam - n*t - l0)))
    # libration terms: real sinusoids = conjugate pairs, so fit frequency then amplitude
    lib_terms = []
    M = [np.ones_like(t), t - t.mean()]; base = dl
    for _ in range(n_lib):
        g = np.linspace(2e-4, max(w_max, 0.03), 8000 if w_max < 0.1 else 60000)
        A = np.column_stack(M); r = base - A @ np.linalg.lstsq(A, base, rcond=None)[0]
        w0 = g[np.argmax([abs(np.mean(r*np.exp(-1j*x*t))) for x in g])]
        lib_terms.append(w0)
        def full(ws, ret=False):
            B = np.column_stack([np.ones_like(t), t] + [f(x*t) for x in ws for f in (np.sin, np.cos)])
            c = np.linalg.lstsq(B, dl, rcond=None)[0]
            return c if ret else (dl - B @ c)*1e3
        # lower bound: slower terms are indistinguishable from drift and blow up outside the span
        lib_terms = list(least_squares(full, lib_terms, x_scale=1e-5, bounds=(1.5e-4, max(0.05, 1.1*w_max))).x)
        c = full(lib_terms, True)
        base = dl; M = [np.ones_like(t), t] + [f(x*t) for x in lib_terms for f in (np.sin, np.cos)]
    L = [[float(np.hypot(c[2+2*i], c[3+2*i])), float(np.arctan2(c[3+2*i], c[2+2*i])), float(x)]
         for i, x in enumerate(lib_terms)]
    out[name] = dict(a=float(np.median(a)), l0=float((l0+c[0]) % (2*np.pi)), n=float(n+c[1]),
                     lib=L, ecc=terms(t, z, n_ecc, w_max), inc=terms(t, zeta, n_inc, w_max))
    print(name, "a=%.0f P=%.5f d  dL rms=%.3f deg" % (out[name]["a"], 2*np.pi/out[name]["n"],
          np.degrees(np.std(full(lib_terms))/1e3)), file=sys.stderr)

if not wanted or "triton" in wanted:         # circular orbit; plane precesses about Neptune's pole
    rows = np.array(json.load(open(pathlib.Path(__file__).parent.parent / "tests/horizons.json"))["triton"])
    t, eq = rows[:,0] - 2451545.0, rows[:,1:]
    eps = np.radians(23.4392911); c, s = np.cos(eps), np.sin(eps)
    P = eq @ np.array([[1,0,0],[0,c,s],[0,-s,c]]).T @ frame(299.50, 42.96).T     # to ecliptic, to planet
    def pos(x):
        l0, n, a, A, ph, w, A2, ph2 = x
        zeta = A*np.exp(1j*(ph + w*1e-5*t)) + A2*np.exp(1j*ph2); q, p = zeta.real, zeta.imag
        lam = l0 + (n0 + n*1e-6)*t; d = 1 + p*p + q*q
        f = np.stack([1-p*p+q*q, 2*p*q, -2*p], 1)/d[:,None]; g = np.stack([2*p*q, 1+p*p-q*q, 2*q], 1)/d[:,None]
        return a*1e5*(f*np.cos(lam)[:,None] + g*np.sin(lam)[:,None])
    n0, best = 2*np.pi/5.876854, None
    for l0 in np.arange(0, 6.28, 0.8):
        for ph in np.arange(0, 6.28, 0.8):
            r = least_squares(lambda x: ((pos(x) - P)/3.5e5).ravel(), [l0, 0, 3.548, 4.87, ph, 2.5, 0.0, 0])
            if best is None or r.cost < best.cost: best = r
    l0, n, a, A, ph, w, A2, ph2 = map(float, best.x)
    if a < 0: a, l0 = -a, l0 + np.pi         # same orbit, usual sign
    out["triton"] = dict(a=a*1e5, l0=l0 % (2*np.pi), n=n0 + n*1e-6, lib=[], ecc=[], inc=[[A, ph, w*1e-5], [A2, ph2, 0.0]])
    print("triton worst %.3f deg" % np.degrees(np.abs(pos(best.x) - P).max()/3.548e5), file=sys.stderr)

rnd = lambda o: [rnd(x) for x in o] if isinstance(o, list) else float("%.10g" % o)
for k, v in out.items():
    v = {a: (float("%.12g" % b) if a in ("l0", "n") else rnd(b)) for a, b in v.items()}
    print("    %s: %s," % (k, json.dumps(v).replace('"', "")))
