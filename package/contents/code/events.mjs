// === CONTEXT ===
// Purpose:     Finds coming sky events that the views can show, and decides which one is on screen at a given
//              moment: live while it happens, or as a replay in time lapse.
// Decisions:   Goes from conjunction to conjunction instead of scanning time: this runs in the desktop process,
//              and a scan fine enough for a moon shadow would block it for seconds.
//              What is shown follows from the clock alone, so all monitors and the lock screen agree; only a
//              replay from the desktop menu starts by hand.
//              Moon shadows count from two at once: Io alone casts one every 1.8 days.
//              Left out: Titan's shadow on Saturn (none before the late 2030s) and Phobos in front of the Sun
//              (the Mars view sees the Sun only near the horizon), Titan in front of Saturn seen from Iapetus
//              (not before October 2030), small moons in front of Saturn (a dot).
// Constraints: As for ephemeris.mjs: pure JS, no object spread; also no generators, see KINDS.
// Invariants:  Times are ms since 1970. Events are what the pictures show, computed with the same model; light
//              travel time is ignored, so observers on Earth see the shadows on Jupiter 33-54 minutes later.
// Related:     used by package/contents/ui/SolarView.qml and package/contents/ui/config.qml
// Tests:       tests/test_events.mjs
// === END CONTEXT ===
import * as E from "./ephemeris.mjs";

const DAY = 86400000, TAU = 2*Math.PI;
export const REPLAY_MS = 90000;
const FAR = 0.3;        // radii; a miss this wide at the conjunction itself needs no closer look

const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const len = a => Math.sqrt(dot(a, a));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const pos = (name, ms) => E.moonState(name, E.daysSinceJ2000(ms)).pos;
const sunAt = (planet, ms) => E.sunDirection(planet, E.daysSinceJ2000(ms));
const lon = v => Math.atan2(v[1], v[0]);

/** Smallest value of f within t +- half, then the times (to some 10 s) on both sides where f reaches 0; null if it stays above. */
function dip(f, t, half) {
    let a = t - half, b = t + half;
    for (let i = 0; i < 14; i++) { const m = a + (b - a)/3, n = b - (b - a)/3; if (f(m) < f(n)) b = n; else a = m; }
    const peak = (a + b)/2;
    if (f(peak) >= 0) return null;
    const edge = out => { let i = peak, o = out; for (let k = 0; k < 12; k++) { const m = (i + o)/2; if (f(m) < 0) i = m; else o = m; } return i; };
    return { start: edge(peak - 2*half), peak, end: edge(peak + 2*half) };
}
/**
 * Returns a function that gives the next time from ms on, one after the other, at which angle(t) is a multiple of
 * a full turn; angle grows by a turn in about period ms.
 */
function turns(angle, period, ms) {
    const settle = t => { for (let i = 0; i < 3; i++) { const a = angle(t); t -= (a - TAU*Math.round(a/TAU))/TAU*period; } return t; };
    let t = settle(ms - period);
    return () => { const now = t; t = settle(t + period); return now; };
}

/** Shadow of a moon on its planet: distance of the shadow's axis from the planet's centre, in radii, minus 1. */
function shadowDepth(moon, ms) {
    const planet = E.MOONS[moon].planet, P = E.PLANETS[planet], squash = v => [v[0], v[1], v[2]/(1 - P.flat)];
    const s = squash(sunAt(planet, ms)), p = squash(pos(moon, ms)), along = dot(p, s)/dot(s, s);
    return along < 0 ? 9 : len(sub(p, s.map(v => v*along)))/P.r - 1;
}
function shadows(moon, ms) {
    const planet = E.MOONS[moon].planet, period = E.solarDay(moon)*DAY, depth = t => shadowDepth(moon, t);
    const next = turns(t => lon(pos(moon, t)) - lon(sunAt(planet, t)), period, ms);
    return () => { const t = next(); return Object.assign({ at: t }, depth(t) < FAR ? dip(depth, t, period*0.06) : null); };
}

// CTX: Every kind of event is a function of the starting time that returns a function "next event":
// { at, start, peak, end, ... }. An entry with only "at" means "nothing here", so that upcoming() can stop after a
// span without events.
// Rejected: generators (function*) - the JavaScript engine of Qt 6.8 crashes on them, and in the desktop process
// that takes the whole desktop down.
export const KINDS = {
    /** Earth covers the Sun completely for someone on the Moon. */
    lunar: ms => {
        const covered = t => {
            const s = E.scene(new Date(t), { body: "moon", view: E.SURFACE, dayRhythm: false, west: true }, 1.6);
            const c = s.planetPos, d = len(c);
            return { sep: Math.acos(Math.min(1, dot(s.sun, c)/d)), earth: Math.asin(1/d), sun: s.sunRad };
        };
        const gap = t => { const c = covered(t); return c.sep - c.earth - c.sun; };
        const next = turns(t => lon(pos("moon", t)) - lon(sunAt("earth", t)) + Math.PI, E.solarDay("moon")*DAY, ms);
        return () => {
            const t = next(), e = gap(t) < 0.02 ? dip(gap, t, DAY/6) : null, c = e && covered(e.peak);
            return e && c.sep < c.earth - c.sun ? Object.assign({ at: t, body: "moon", view: E.SURFACE, title: "Earth covers the Sun (lunar eclipse, seen from the Moon)" }, e) : { at: t };
        };
    },
    /** The Moon's shadow falls on Earth. */
    solar: ms => {
        const next = shadows("moon", ms);
        return () => { const e = next(); return e.start ? Object.assign({ body: "moon", view: E.HOVER, title: "The Moon's shadow crosses Earth (solar eclipse)" }, e) : e; };
    },
    /** Two or more moon shadows on Jupiter at once, seen from the outermost moon involved. */
    jupiter: ms => {
        const names = ["io", "europa", "ganymede", "callisto"], runs = names.map(n => shadows(n, ms)), ahead = runs.map(r => r());
        let open = [];
        const waiting = [];
        return () => {
            if (waiting.length) return waiting.shift();
            const i = ahead.reduce((best, e, k) => e.at < ahead[best].at ? k : best, 0), e = ahead[i];
            ahead[i] = runs[i]();
            if (!e.start) return { at: e.at };
            open = open.filter(o => o.end > e.start - DAY);
            for (const o of open) {
                const start = Math.max(o.start, e.start), end = Math.min(o.end, e.end);
                if (start < end) waiting.push({ at: e.at, start, peak: (start + end)/2, end, body: names[Math.max(i, o.i)], view: E.HOVER, title: "Two moon shadows on Jupiter" });
            }
            open.push({ i, start: e.start, end: e.end });
            return waiting.shift() ?? { at: e.at };
        };
    },
    io: passage("europa", "io", "Io passes in front of Jupiter, seen from Europa"),
    europa: passage("ganymede", "europa", "Europa passes in front of Jupiter, seen from Ganymede")
};
/** A moon passes in front of the planet, seen from a moon farther out, while the planet is well lit. */
function passage(from, passing, title) {
    return ms => {
        const planet = E.MOONS[from].planet, r = E.PLANETS[planet].r;
        const period = DAY/(1/E.solarDay(passing) - 1/E.solarDay(from));
        const depth = t => {
            const q = pos(from, t), v = sub(pos(passing, t), q), d = len(q);
            return Math.acos(Math.min(1, Math.max(-1, -dot(v, q)/len(v)/d)))/Math.asin(r/d) - 1;
        };
        const next = turns(t => lon(pos(passing, t)) - lon(pos(from, t)), period, ms);
        return () => {
            const t = next(), q = pos(from, t), lit = dot(q, sunAt(planet, t))/len(q) > 0.5, e = lit && depth(t) < FAR ? dip(depth, t, period*0.04) : null;
            return e ? Object.assign({ at: t, body: from, view: E.SURFACE, title }, e) : { at: t };
        };
    };
}

// Search spans in days. Per kind the last result is kept, because the same question comes with every redraw.
const SPAN = { lunar: 1500, solar: 400, jupiter: 120, io: 500, europa: 500 }, EACH = 2;
const known = {};

/** The next two events of every kind that are not over yet, by start. */
export function upcoming(ms) {
    const all = [];
    for (const k of Object.keys(KINDS)) {
        const c = known[k];
        if (!c || ms < c.from || ms >= c.until) {
            const list = [];
            const next = KINDS[k](ms - DAY);
            for (let e = next(); list.length < EACH && e.at < ms + SPAN[k]*DAY; e = next()) if (e.start && e.end > ms) list.push(e);
            known[k] = { from: ms, until: list.length ? Math.min(...list.map(e => e.end)) : ms + DAY, list };
        }
        all.push(...known[k].list);
    }
    return all.sort((a, b) => a.start - b.start);
}

/**
 * What is on screen at ms, null = the normal view: { event, time (ms to show), speed, replay }.
 * opt: live = show events while they happen; every = minutes from one replay to the next, 0 = none;
 * manual = { began, index } of a replay started by hand.
 */
// CTX: Order: by hand, then live, then the timed replay.
// Used-by: package/contents/ui/SolarView.qml::refresh
// Invariant: apart from "manual" the result depends on ms and the settings only, see the header.
export function showAt(ms, opt) {
    const replay = (index, began) => {
        const list = upcoming(ms), e = list[index % list.length], speed = (e.end - e.start)/REPLAY_MS;
        return { event: e, time: e.start + (ms - began)*speed, speed, replay: true };
    };
    if (opt.manual && ms >= opt.manual.began && ms < opt.manual.began + REPLAY_MS) return replay(opt.manual.index, opt.manual.began);
    if (opt.live) {
        const e = upcoming(ms).find(e => e.start <= ms && ms < e.end);
        if (e) return { event: e, time: ms, speed: 1, replay: false };
    }
    if (opt.every > 0) {
        const slot = Math.floor(ms/(opt.every*60000)), began = slot*opt.every*60000;
        if (ms < began + REPLAY_MS) return replay(slot, began);
    }
    return null;
}
