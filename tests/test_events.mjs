// === CONTEXT ===
// Purpose:     Check events.mjs against an independent calculation, and check what is shown when.
// Decisions:   Truth = astronomy-engine (VSOP87 and its own Moon and Jupiter moon models): its eclipse search for
//              Earth and Moon, and for Jupiter a plain scan of the shadows in 1-minute steps.
// Constraints: Argument: path of the npm package astronomy-engine.
// === END CONTEXT ===
import assert from "node:assert";
import { createRequire } from "node:module";
import * as E from "../package/contents/code/ephemeris.mjs";
import * as V from "../package/contents/code/events.mjs";
const A = createRequire(import.meta.url)(process.argv[2]);
const DAY = 864e5, MIN = 6e4, from = Date.UTC(2026, 11, 26), iso = t => new Date(t).toISOString().slice(0, 16);
const take = (kind, until) => { const l = [], next = V.KINDS[kind](from); for (let e = next(); e.at < until; e = next()) if (e.start && e.start > from) l.push(e); return l; };
{   // Solar eclipses whose shadow axis meets Earth. Where it just grazes the rim, both answers are fine.
    const until = Date.UTC(2050, 0, 1), truth = [], ours = take("solar", until);
    for (let e = A.SearchGlobalSolarEclipse(new Date(from)); e.peak.date < until; e = A.NextGlobalSolarEclipse(e.peak)) truth.push(e);
    let worst = 0, grazing = 0;
    for (const e of truth) {
        const o = ours.find(o => Math.abs(o.peak - e.peak.date) < DAY/2);
        if (Math.abs(e.distance - 6378) < 100) { grazing++; continue; }
        assert.equal(!!o, e.distance < 6378, iso(e.peak.date));
        if (o) worst = Math.max(worst, Math.abs(o.peak - e.peak.date)/MIN);
    }
    assert(ours.every(o => truth.some(e => Math.abs(o.peak - e.peak.date) < DAY/2)));
    console.log("solar   ", ours.length, "events,", grazing, "grazing; largest time error", worst.toFixed(1), "min"); assert(worst < 40);
}
{   // Lunar eclipses that are total; seen from one place on the Moon the middle is shifted, and a short one may miss it
    const until = Date.UTC(2050, 0, 1), truth = [], ours = take("lunar", until);
    for (let e = A.SearchLunarEclipse(new Date(from)); e.peak.date < until; e = A.NextLunarEclipse(e.peak)) if (e.kind !== "penumbral") truth.push([e.kind, e.peak.date.getTime(), e.sd_total]);
    let worst = 0;
    for (const e of ours) { const t = truth.find(t => Math.abs(t[1] - e.peak) < DAY/6); assert(t, "no eclipse at " + iso(e.peak)); worst = Math.max(worst, Math.abs(t[1] - e.peak)/MIN); }
    const missed = truth.filter(t => t[0] === "total" && !ours.some(e => Math.abs(t[1] - e.peak) < DAY/6));
    const partial = ours.filter(e => truth.find(t => Math.abs(t[1] - e.peak) < DAY/6)[0] !== "total").length;
    console.log("lunar   ", ours.length, "events,", partial, "of them partial from Earth; largest time difference", worst.toFixed(1), "min; total ones not shown:", missed.map(t => iso(t[1]) + " (" + (2*t[2]).toFixed(0) + " min)").join(", ") || "none");
    assert(worst < 45 && missed.every(t => t[2] < 30));
}
{   // Two shadows on Jupiter
    const until = from + 500*DAY, P = E.PLANETS.jupiter, M = E.starFrame("jupiter"), rot = v => M.map(r => r[0]*v.x + r[1]*v.y + r[2]*v.z);
    const truth = [];
    let on = false, start;
    for (let t = from; t < until; t += MIN) {
        const time = A.MakeTime(new Date(t)), h = A.HelioVector("Jupiter", time), m = A.JupiterMoons(time);
        const sq = v => [v[0], v[1], v[2]/(1 - P.flat)], s = sq(rot(h).map(v => -v/h.Length()));
        const n = [m.io, m.europa, m.ganymede, m.callisto].filter(q => {
            const p = sq(rot(q).map(v => v*149597870.7)), a = (p[0]*s[0] + p[1]*s[1] + p[2]*s[2])/(s[0]**2 + s[1]**2 + s[2]**2);
            return a > 0 && Math.hypot(...p.map((v, i) => v - a*s[i])) < P.r;
        }).length;
        if (n >= 2 && !on) start = t;
        if (n < 2 && on) truth.push([start, t]);
        on = n >= 2;
    }
    const ours = take("jupiter", until).filter(e => e.end < until - DAY).sort((a, b) => a.start - b.start), known = truth.filter(t => t[1] < until - DAY);
    const near = (e, t) => Math.abs(e.start - t[0]) < 20*MIN && Math.abs(e.end - t[1]) < 20*MIN;
    // Very short overlaps may exist on one side only
    const extra = ours.filter(e => !known.some(t => near(e, t))), missed = known.filter(t => !ours.some(e => near(e, t)));
    const worst = Math.max(...ours.flatMap(e => { const t = known.find(t => near(e, t)); return t ? [Math.abs(e.start - t[0]), Math.abs(e.end - t[1])] : [0]; }))/MIN;
    console.log("jupiter ", ours.length, "events,", known.length, "expected; largest error of start or end", worst.toFixed(1), "min; only on one side:", extra.length + missed.length);
    assert(extra.every(e => e.end - e.start < 20*MIN) && missed.every(t => t[1] - t[0] < 20*MIN), JSON.stringify([extra.map(e => iso(e.start)), missed.map(t => iso(t[0]))]));
}
for (const [kind, body, passing] of [["io", "europa", "io"], ["europa", "ganymede", "europa"]]) {      // the passing moon is in front, and in the picture
    const l = take(kind, from + 400*DAY); assert(l.length > 5);
    for (const e of l) for (const t of [e.start + MIN, e.peak, e.end - MIN]) {
        const s = E.scene(new Date(t), { body, view: e.view, dayRhythm: false, west: true }, 1.6), m = s.moons[s.names.indexOf(passing)];
        const dist = Math.hypot(...m.slice(0, 3)), dp = Math.hypot(...s.planetPos);
        const sep = Math.acos((m[0]*s.planetPos[0] + m[1]*s.planetPos[1] + m[2]*s.planetPos[2])/dist/dp);
        assert(dist < dp && sep < 1.1*Math.asin(1/dp), `${kind} ${iso(t)}`);
    }
    console.log(kind.padEnd(8), l.length, "passages in 400 days, all in front of the planet");
}
{   // What is shown when
    const list = V.upcoming(from), first = list[0], quiet = first.start - 10*MIN;
    assert(list.length >= 8 && list.every((e, i) => e.end > from && e.title && (!i || e.start >= list[i - 1].start)));
    assert.equal(V.showAt(quiet, { live: true, every: 0 }), null);
    const live = V.showAt(first.peak, { live: true, every: 5 }); assert(live.event.start === first.start && live.time === first.peak && !live.replay);
    assert.equal(V.showAt(first.peak, { live: false, every: 0 }), null);
    const slot = Math.floor(quiet/(30*MIN))*30*MIN;
    const a = V.showAt(slot, { live: true, every: 30 }), b = V.showAt(slot + V.REPLAY_MS - 1, { live: true, every: 30 }), c = V.showAt(slot + V.REPLAY_MS, { live: true, every: 30 });
    assert(a.replay && a.time === a.event.start && Math.abs(b.time - b.event.end) < 1000 && b.event === a.event && c === null);
    assert(V.showAt(slot + 30*MIN, { live: false, every: 30 }).event !== a.event, "replays must take turns");
    const hand = V.showAt(first.peak + 1000, { live: true, every: 0, manual: { began: first.peak, index: 3 } }); assert(hand.replay);
    const t0 = performance.now(); for (let i = 0; i < 1000; i++) V.upcoming(quiet + i); assert(performance.now() - t0 < 200, "the list must come from memory");
    console.log("selection ok");
}
