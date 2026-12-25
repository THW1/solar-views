// === CONTEXT ===
// Purpose:     Check ephemeris.mjs against independent sources and check the two time modes.
// Decisions:   Moon truth = L1.2/TASS 1.7 positions dumped by tests/dump_reference.py (same theories
//              as the fit, but other dates and the full JS path). Sun truth = astronomy-engine.
// Constraints: needs ../ref (reference.json, astronomy-engine); not needed at runtime.
// === END CONTEXT ===
import fs from "node:fs";
import assert from "node:assert";
import { createRequire } from "node:module";
import * as E from "../package/contents/code/ephemeris.mjs";
const [ref, eng] = process.argv.slice(2);
const A = createRequire(import.meta.url)(eng);
const deg = (a, b) => { const x = [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    return Math.atan2(Math.hypot(...x), a[0]*b[0]+a[1]*b[1]+a[2]*b[2])*180/Math.PI; };

for (const [name, rows] of Object.entries(JSON.parse(fs.readFileSync(ref)))) {
    let worst = 0, range = 0;
    for (const [d, ...p] of rows) {
        const q = E.moonState(name, d).pos;
        worst = Math.max(worst, deg(p, q)); range = Math.max(range, Math.abs(Math.hypot(...p)/Math.hypot(...q) - 1));
    }
    console.log(name.padEnd(10), "max angle", worst.toFixed(3), "deg   max distance", (range*100).toFixed(3), "%");
    assert(worst < 0.4 && range < 0.005, name);
}
for (const [p, b] of [["jupiter", "Jupiter"], ["saturn", "Saturn"]]) {
    let worst = 0;
    for (let y = 2025; y < 2050; y += 0.37) {
        const t = new Date(Date.UTC(2000,0,1,12) + (y-2000)*365.25*864e5), v = A.HelioVector(b, t);
        const w = E.starFrame(p).map(r => -(r[0]*v.x + r[1]*v.y + r[2]*v.z));
        worst = Math.max(worst, deg(w, E.sunDirection(p, E.daysSinceJ2000(t))));
    }
    console.log(p.padEnd(10), "Sun direction max error", worst.toFixed(3), "deg");
    assert(worst < 0.3);
}
// Day rhythm: Sun is up at noon, down at midnight, near the horizon at 6 and 18, for every moon
for (const body of E.bodiesFor(E.SURFACE)) for (const west of [true, false]) for (const day of [1, 14, 28]) {
    const at = h => E.scene(new Date(2026, 11, day, h), { body, view: E.SURFACE, dayRhythm: true, west, cyclesPerDay: 1 }, 1.78).elev;
    assert(at(12) > 0.8 && at(0) < -0.8 && Math.abs(at(6)) < 0.2 && Math.abs(at(18)) < 0.2, body + [at(0),at(6),at(12),at(18)]);
}
// ... and simulated time never runs backwards or jumps, except at the documented restarts
for (const body of E.bodiesFor(E.HOVER)) for (const cyclesPerDay of [1, 4]) {
    let last = null; const P = E.solarDay(body);
    for (let m = 0; m < 30*24*60; m += 7) {
        const d = E.simulatedDays(new Date(2026, 5, 1, 0, m), { body, view: E.HOVER, dayRhythm: true, cyclesPerDay });
        const restart = 31*cyclesPerDay*P > 3650 && m % 1440 < 7;       // slow moon, first step after midnight
        if (last !== null && !restart) assert(d > last && d - last < 1.3*P*cyclesPerDay*7/1440, `${body} ${m} ${d-last}`);
        last = d;
    }
}
// ... not even when the clocks change (needs TZ=Europe/Berlin), and noon stays noon a day later
for (const [y, m, dd] of [[2026, 9, 24], [2027, 2, 27]]) for (const body of ["io", "callisto"]) {
    const opt = { body, view: E.HOVER, dayRhythm: true, cyclesPerDay: 1 }, P = E.solarDay(body);
    const t0 = new Date(y, m, dd).getTime(); let last = null;
    for (let i = 0; i < 3*1440; i++) {
        const d = E.simulatedDays(new Date(t0 + i*60000), opt);
        if (last !== null) assert(d > last && d - last < 1.3*P/1440, `clock change ${body} ${new Date(t0 + i*60000)}`);
        last = d;
    }
    const off = E.localDays(new Date(y, m, dd + 2, 12)) % 1;
    assert(Math.abs(off - 0.5) < 1e-9);
}
// ... and never runs more than ten years ahead of the calendar
for (const body of E.bodiesFor(E.HOVER)) for (const cyclesPerDay of [1, 5, 24]) for (const day of [1, 15, 31]) {
    const t = new Date(2026, 11, day, 23, 59);
    const ahead = E.simulatedDays(t, { body, view: E.HOVER, dayRhythm: true, cyclesPerDay }) - E.daysSinceJ2000(t);
    assert(Math.abs(ahead) < 3650 + 90, `${body} x${cyclesPerDay}: ${ahead} days ahead`);
}
console.log("day rhythm ok");

// Geometry of all viewpoints, over two days, in both time modes
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2], len = a => Math.sqrt(dot(a, a)), aspect = 16/9;
const onScreen = (cam, p) => { const z = dot(p, cam.fwd); return [z, dot(p, cam.right)/z/cam.tanV/aspect, dot(p, cam.up)/z/cam.tanV]; };
for (const view of [E.SURFACE, E.ORBIT, E.HOVER]) for (const body of E.bodiesFor(view)) for (const dayRhythm of [true, false])
    for (const west of [true, false]) for (let h = 0; h < 48; h += 5) {
        const opt = { body, view, dayRhythm, west, cyclesPerDay: 1 }, id = `${view} ${body} ${dayRhythm} ${h}`;
        const s = E.scene(new Date(2026, 11, 3, h), opt, aspect), { right, up, fwd } = s.cam;
        for (const [a, b, want] of [[right, right, 1], [up, up, 1], [fwd, fwd, 1], [right, up, 0], [right, fwd, 0], [up, fwd, 0]])
            assert(Math.abs(dot(a, b) - want) < 1e-9, "camera basis " + id);
        assert([s.sunVis, s.eclipse, s.shine, s.rate].every(Number.isFinite), id);
        const dist = len(s.bodyPos), slot = s.names.indexOf(body);
        if (slot >= 0) assert(s.moons[slot][3] < 0, "viewed moon must cast a shadow only " + id);
        assert(s.moons.every((m, i) => i === slot || m[3] > 0), id);
        if (view === E.SURFACE) assert(Math.abs(dist - 1) < 1e-9, id);
        // Orbit tilt 28 deg plus a Sun up to 27 deg off the equator: at midnight at most 55 deg from straight below
        if (view === E.ORBIT) {
            assert(Math.abs(dist - 1.3) < 1e-9, id);
            if (dayRhythm && h % 24 === 0) assert(dot(s.sun, s.bodyPos) > 0.55*1.3, "orbit midnight " + id);
        }
        if (view !== E.ORBIT) { const [z, x, y] = onScreen(s.cam, s.planetPos); assert(z > 0 && Math.abs(x) < 0.9 && Math.abs(y) < 0.9, `planet off screen ${id} ${x} ${y}`); }
        if (view === E.HOVER) { const [z, x, y] = onScreen(s.cam, s.bodyPos); assert(z > 0 && x < 0 && x > -1 && Math.abs(y) < 1, "moon off screen " + id); }
    }
// The landscape is rendered once, so its camera must agree with the moving one
for (const body of E.bodiesFor(E.SURFACE)) {
    const opt = { body, view: E.SURFACE, dayRhythm: true, west: true, cyclesPerDay: 1 }, g = E.groundCamera(opt, aspect);
    const s = E.scene(new Date(2026, 5, 9, 13), opt, aspect);
    for (const k of ["right", "up", "fwd"]) s.local.forEach((ax, i) => assert(Math.abs(dot(s.cam[k], ax) - g[k][i]) < 1e-9, body + k));
}
console.log("geometry ok");
