// === CONTEXT ===
// Purpose:     Check ephemeris.mjs against independent sources and check the two time modes.
// Decisions:   Moon truth = positions from the full theories, in tests/reference.json (same
//              theories as the fit, but other dates and the full JS path), plus JPL Horizons vectors in
//              tests/horizons.json as a source independent of the fit (except Triton and Charon,
//              which are fitted to them). Sun truth and the Moon's libration = astronomy-engine.
// Constraints: Argument: path of the npm package astronomy-engine. Needs TZ=Europe/Berlin, the clock-change
//              test uses its dates.
// === END CONTEXT ===
import fs from "node:fs";
import assert from "node:assert";
import { createRequire } from "node:module";
import * as E from "../package/contents/code/ephemeris.mjs";
const A = createRequire(import.meta.url)(process.argv[2]);
const deg = (a, b) => { const x = [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    return Math.atan2(Math.hypot(...x), a[0]*b[0]+a[1]*b[1]+a[2]*b[2])*180/Math.PI; };

for (const [name, rows] of Object.entries(JSON.parse(fs.readFileSync(new URL("reference.json", import.meta.url))))) {
    let worst = 0, range = 0;
    for (const [d, ...p] of rows) {
        const q = E.moonState(name, d).pos;
        worst = Math.max(worst, deg(p, q)); range = Math.max(range, Math.abs(Math.hypot(...p)/Math.hypot(...q) - 1));
    }
    console.log(name.padEnd(10), "max angle", worst.toFixed(3), "deg   max distance", (range*100).toFixed(3), "%");
    assert(worst < 0.4 && range < (name === "moon" ? 0.015 : 0.005), name);
}
const horizons = JSON.parse(fs.readFileSync(new URL("horizons.json", import.meta.url)));
for (const name of ["triton", "charon", "miranda", "phobos"]) {
    const M = E.starFrame(E.MOONS[name].planet); let worst = 0;
    for (const [jd, ...v] of horizons[name])
        worst = Math.max(worst, deg(M.map(r => r[0]*v[0] + r[1]*v[1] + r[2]*v[2]), E.moonState(name, jd - 2451545).pos));
    console.log(name.padEnd(10), "vs JPL Horizons", worst.toFixed(3), "deg");
    assert(worst < 0.5, name);
}
for (const name of ["ceres", "67p"]) {          // direction of the Sun
    const M = E.starFrame(name); let worst = 0;
    for (const [jd, ...v] of horizons[name]) worst = Math.max(worst, deg(M.map(r => -(r[0]*v[0] + r[1]*v[1] + r[2]*v[2])), E.sunDirection(name, jd - 2451545)));
    console.log(name.padEnd(10), "Sun direction vs JPL Horizons", worst.toFixed(3), "deg");
    assert(worst < 0.4, name);
}
for (const [p, b] of [["mercury", "Mercury"], ["earth", "Earth"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"], ["uranus", "Uranus"], ["neptune", "Neptune"], ["pluto", "Pluto"]]) {
    let worst = 0;
    for (let y = 2025; y < 2050; y += 0.37) {
        const t = new Date(Date.UTC(2000,0,1,12) + (y-2000)*365.25*864e5), v = A.HelioVector(b, t);
        const w = E.starFrame(p).map(r => -(r[0]*v.x + r[1]*v.y + r[2]*v.z));
        worst = Math.max(worst, deg(w, E.sunDirection(p, E.daysSinceJ2000(t))));
    }
    console.log(p.padEnd(10), "Sun direction max error", worst.toFixed(3), "deg");
    assert(worst < 0.3);
}
{   // Where Earth stands in the lunar sky (libration), and when it covers the Sun
    let worst = 0;
    for (let i = 0; i < 900; i++) {
        const t = new Date(Date.UTC(2026, 0, 1) + i*9.7*864e5), l = A.Libration(t), s = E.moonState("moon", E.daysSinceJ2000(t));
        const p = s.pos.map(v => -v/Math.hypot(...s.pos)), c = s.axes.map(a => a[0]*p[0] + a[1]*p[1] + a[2]*p[2]);
        worst = Math.max(worst, Math.abs(Math.atan2(c[1], c[0])*180/Math.PI - l.elon), Math.abs(Math.asin(c[2])*180/Math.PI - l.elat));
    }
    console.log("moon       libration max error", worst.toFixed(3), "deg");
    assert(worst < 0.5);
    const at = t => E.scene(t, { body: "moon", view: E.HOVER, dayRhythm: false }, 1.78).eclipse;   // at the Moon's centre
    let e = A.SearchLunarEclipse(new Date(Date.UTC(2026, 0, 1))), n = 0;
    for (let i = 0; i < 60; i++, e = A.NextLunarEclipse(e.peak)) if (e.kind === "total") {
        n++; assert(at(e.peak.date) < 0.01, "Sun visible during " + e.peak); assert(at(new Date(e.peak.date.getTime() + 9*36e5)) === 1);
    }
    console.log("total lunar eclipses reproduced:", n);
}
// The list of bodies names the planet of every moon
const listed = E.bodiesFor(E.ORBIT).map(E.entry);
for (const e of ["Moon (Earth)", "Miranda (Uranus)", "Ariel (Uranus)", "Titania (Uranus)", "Triton (Neptune)", "Charon (Pluto)", "Pluto", "Mars"]) assert(listed.includes(e), e + " not in " + listed);
// Day rhythm: Sun is up at noon, down at midnight, near the horizon at 6 and 18, for every moon
for (const body of E.bodiesFor(E.SURFACE)) for (const west of [true, false]) for (const day of [1, 14, 28]) {
    const at = h => E.scene(new Date(2026, 11, day, h), { body, view: E.SURFACE, dayRhythm: true, west, cyclesPerDay: 1 }, 1.78).elev;
    // A Sun far from the equator (Uranus, Pluto) lowers noon and lifts midnight; the clock must still fit
    assert(at(12) > at(9) && at(12) > at(15) && at(0) < at(3) && at(0) < at(21) && Math.abs(at(9) - at(15)) < 0.05, body + [at(0),at(6),at(12),at(18)]);
    if (!["miranda", "ariel", "titania", "pluto", "charon", "67p"].includes(body)) assert(at(12) > 0.8 && at(0) < -0.8, body + [at(0), at(12)]);
    assert(at(12) > 0.2 && at(0) < 0, body + " has no day or no night");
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
        const dist = len(s.bodyPos), slot = s.names.indexOf(E.SITES[body]?.body ?? body);
        if (slot >= 0) assert(s.moons[slot][3] < 0, "viewed moon must cast a shadow only " + id);
        assert(s.moons.every((m, i) => i === slot || m[3] > 0), id);
        if (view === E.SURFACE) assert(Math.abs(dist - 1) < 1e-9, id);
        // Orbit tilt 28 deg plus a Sun up to 27 deg off the equator: at midnight at most 55 deg from straight below
        if (view === E.ORBIT) {
            const r = 1 + ((E.MOONS[body] ?? E.PLANETS[body]).alt ?? 0.3); assert(Math.abs(dist - r) < 1e-9, id);
            if (dayRhythm && h % 24 === 0) assert(dot(s.sun, s.bodyPos) > (["uranus", "miranda", "ariel", "titania", "pluto", "charon", "67p"].includes(body) ? -0.3 : 0.55)*r, "orbit midnight " + id);
        }
        if (view !== E.ORBIT && E.MOONS[body]) { const [z, x, y] = onScreen(s.cam, s.planetPos); assert(z > 0 && Math.abs(x) < 0.9 && Math.abs(y) < 0.9, `planet off screen ${id} ${x} ${y}`); }
        if (view === E.HOVER) { const [z, x, y] = onScreen(s.cam, s.bodyPos); assert(z > 0 && x < 0 && x > -1 && Math.abs(y) < 1, "moon off screen " + id); }
    }
{   // Dust devils: by day only, in front of the observer, moving steadily; geysers: strongest farthest from Saturn
    const opt = { body: "mars", view: E.SURFACE, dayRhythm: true, west: true, cyclesPerDay: 1 }; let seen = 0, last = null;
    for (let m = 0; m < 5*1440; m++) {
        const t = new Date(2027, 4, 1, 0, m), s = E.scene(t, opt, aspect), h = t.getHours() + t.getMinutes()/60;
        s.live.forEach((v, i) => {
            if (v[3] <= 0) return;
            seen++; assert(h > 7 && h < 19, "dust devil at " + t); assert(v[0] < -3000 && v[2] >= 25 && v[2] <= 95);
            const w = last?.[i]; if (w && w[3] > 0 && w[0] === v[0]) assert(Math.abs(v[1] - w[1]) < 14*63, "dust devil jumps");
        });
        last = s.live;
    }
    assert(seen > 200, "hardly any dust devils: " + seen);
    assert(E.scene(new Date(), Object.assign({}, opt, { view: E.ORBIT }), aspect).live.every(v => v[3] === 0));
    const g = []; for (let k = 0; k < 400; k++) { const d = 9800 + k*0.05; g.push([Math.hypot(...E.moonState("enceladus", d).pos), E.alive({ body: "enceladus", view: E.HOVER }, d, E.moonState("enceladus", d), 0).live[0][0]]); }
    g.sort((a, b) => a[0] - b[0]); assert(g[0][1] < 0.45 && g.at(-1)[1] > 1.5 && g.every((v, i) => !i || v[1] >= g[i - 1][1] - 1e-9));
    // The comet is awake in day rhythm, asleep at the end of 2026, and awake again at its perihelion in April 2028
    const gas = (t, dayRhythm) => E.scene(new Date(t), { body: "67p", view: E.ORBIT, dayRhythm, cyclesPerDay: 1 }, aspect).live[0][0];
    assert(gas("2026-12-25", true) > 0.9 && gas("2026-12-25", false) < 0.05 && gas("2028-04-09", false) > 0.9);
    // Mercury: the Sun really runs backwards for a week around perihelion, seen from its surface
    let back = 0; for (let d = 9800; d < 9800 + 88; d += 0.25) {
        const lon = x => { const w = (329.599 + 6.1385108*x)*Math.PI/180, v = E.sunDirection("mercury", x); return Math.atan2(v[1], v[0]) - w; }, w = lon(d + 0.25) - lon(d);
        if (Math.atan2(Math.sin(w), Math.cos(w)) > 0) back += 0.25;
    }
    assert(back > 6 && back < 10, "days with the Sun running backwards: " + back);
    console.log("living worlds ok, dust devil minutes in 5 days:", seen);
}
{   // Real landing sites: Earth stands where the astronauts saw it from Hadley, high in the south; the Sun rises east, sets west
    const at = (body, h, west = true) => E.scene(new Date(2026, 11, 25, h), { body, view: E.SURFACE, dayRhythm: true, west, cyclesPerDay: 1 }, aspect);
    const s = at("hadley", 12), L = len(s.planetPos), [e, n, u] = s.local.map(a => dot(s.planetPos, a)/L);
    const height = Math.asin(u)*180/Math.PI, dir = Math.atan2(e, n)*180/Math.PI;
    assert(s.planet === "earth" && height > 55 && height < 73 && Math.abs(Math.abs(dir) - 180) < 25, `Earth at ${height} deg, direction ${dir}`);
    for (const body of Object.keys(E.SITES)) {
        assert(dot(at(body, 7).sun, at(body, 7).local[0]) > 0.7 && dot(at(body, 17).sun, at(body, 17).local[0]) < -0.7, body);
        assert(E.bodiesFor(E.SURFACE).includes(body) && !E.bodiesFor(E.HOVER).includes(body) && !E.bodiesFor(E.ORBIT).includes(body));
    }
    console.log("landing sites ok, Earth from Hadley", height.toFixed(0), "deg high");
}
// The landscape is rendered once, so its camera must agree with the moving one
for (const body of E.bodiesFor(E.SURFACE)) {
    const opt = { body, view: E.SURFACE, dayRhythm: true, west: true, cyclesPerDay: 1 }, g = E.groundCamera(opt, aspect);
    const s = E.scene(new Date(2026, 5, 9, 13), opt, aspect);
    for (const k of ["right", "up", "fwd"]) s.local.forEach((ax, i) => assert(Math.abs(dot(s.cam[k], ax) - g[k][i]) < 1e-9, body + k));
}
console.log("geometry ok");
