#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Behaviour tests of SolarView.qml with a running clock.
# Decisions:   Watches the state on every frame instead of comparing screenshots: the bugs of 0.1 were
#              about order (maps not loaded yet, landscape captured too early), not about looks.
#              Also proves that no mountain reaches the rows that
#              package/contents/ui/SolarView.qml::groundPart leaves out;
#              new or higher terrain has to pass this.
# Constraints: Needs PySide6 and an OpenGL driver; software Mesa works.
# === END CONTEXT ===
import datetime as dt, pathlib, sys, time
from PySide6.QtCore import QMetaObject, Qt, QUrl, qInstallMessageHandler
from PySide6.QtGui import QGuiApplication
from PySide6.QtQuick import QQuickView

messages = []
qInstallMessageHandler(lambda t, c, m: messages.append(m))
app = QGuiApplication(sys.argv[:1])
qml = pathlib.Path(__file__).parent.parent / "package/contents/ui/SolarView.qml"

def make(**props):
    v = QQuickView(); v.setResizeMode(QQuickView.SizeRootObjectToView); v.resize(480, 270)
    v.setInitialProperties(props); v.setSource(QUrl.fromLocalFile(str(qml))); v.show()
    return v, v.rootObject()
def wait(cond, sec=60):
    end = time.time() + sec
    while not cond() and time.time() < end: app.processEvents(); time.sleep(.002)
    assert cond(), "timeout"
def luminance(v):
    im = v.grabWindow(); return [im.pixelColor(x, y).lightness() for x in range(0, 480, 8) for y in range(0, 270, 8)]

# 0. Start: the note is fully visible before the picture is drawn for the first time, and never comes back
v, r = make(body="mimas", view=0)
cover = r.childItems()[-1]; note = cover.childItems()[0]
picture = [c for c in r.childItems() if c.property("camRight")][0]
frames = []                                          # note opacity and "picture drawn" for every frame shown
v.frameSwapped.connect(lambda: frames.append((note.opacity(), picture.isVisible())), Qt.ConnectionType.DirectConnection)
wait(lambda: r.property("opened"), 120)
before = [o for o, drawn in frames if not drawn]
assert len(before) > 3 and before[-1] == 1, f"note not on screen before the picture: {before[-3:]}"
assert not note.isVisible()
r.setProperty("body", "titan"); wait(lambda: cover.opacity() == 1); assert not note.isVisible()
v.close()
print("start note ok")

# 1. Changing body or viewpoint: a new scene may only appear behind the closed cover, and must appear
v, r = make(body="io", view=2)
cover = r.childItems()[-1]
wait(lambda: r.property("ready") and cover.opacity() == 0)
seen = []
def check():
    now = (r.property("shownBody"), r.property("shownView"))
    if seen and now != seen[-1]: assert cover.opacity() == 1, f"{now} appeared at cover {cover.opacity()}"
    if not seen or now != seen[-1]: seen.append(now)
    if not r.property("ready"): assert cover.opacity() > 0 or r.property("changing"), "maps missing, cover open"
for body, view in [("titan", 2), ("titan", 0), ("saturn", 1), ("ganymede", 1)]:
    r.setProperty("body", body); r.setProperty("view", view)
    def done(): check(); return r.property("ready") and cover.opacity() == 0 and r.property("shownBody") == body
    wait(done)
assert seen == [("io", 2), ("titan", 2), ("titan", 0), ("saturn", 1), ("ganymede", 1)], seen
# 2. Changing the mind while the cover closes must end at the last choice
r.setProperty("body", "io"); app.processEvents(); r.setProperty("body", "callisto")
wait(lambda: r.property("ready") and cover.opacity() == 0)
assert r.property("shownBody") == "callisto"
v.close()
# ... also with a frozen clock, where the cover closes without a fade
v, r = make(body="io", view=2, fixedTime=dt.datetime(2026, 12, 24, 14).timestamp()*1000); wait(lambda: r.property("ready"))
for body, view in [("titan", 2), ("mimas", 0), ("saturn", 1)]:
    r.setProperty("body", body); r.setProperty("view", view)
    wait(lambda: r.property("ready") and r.property("shownBody") == body and r.property("shownView") == view)
v.close()
print("body changes ok")

# 2b. Pause and battery interval: how often the scene is worked out
v, r = make(body="jupiter", view=1, cyclesPerDay=24, maxFps=20)
wait(lambda: r.property("ready") and r.childItems()[-1].opacity() == 0)      # the first picture compiles shaders, which can take seconds
ticks = []; r.sChanged.connect(lambda: ticks.append(time.time()))
def count(sec):
    ticks.clear(); end = time.time() + sec
    while time.time() < end: app.processEvents(); time.sleep(.002)
    return len(ticks)
assert count(2) > 4
r.setProperty("minInterval", 1500); n = count(3.5); assert 1 <= n <= 3, n
r.setProperty("minInterval", 0); assert count(2) > 4
r.setProperty("paused", True); assert count(2) == 0
r.setProperty("body", "saturn"); wait(lambda: r.property("ready") and r.property("shownBody") == "saturn")   # settings still work
wait(lambda: r.childItems()[-1].opacity() == 0); assert count(1) == 0
r.setProperty("paused", False); assert len(ticks) == 1, "must catch up at once"
v.close()
print("pause and battery interval ok")

# 2c. Sky events: shown when they happen; a replay comes and goes behind the cover and leaves the old view
eclipse = dt.datetime(2027, 8, 2, 12).timestamp()*1000
for events, want in [(0, ("titan", 0)), (1, ("moon", 2))]:
    v, r = make(body="titan", view=0, events=events, fixedTime=eclipse); wait(lambda: r.property("ready"))
    assert (r.property("shownBody"), r.property("shownView")) == want
    caption = r.childItems()[-2]; assert caption.isVisible() == bool(events)
    if events: assert "solar eclipse" in caption.property("text") and "2 Aug 2027, 12:00" in caption.property("text"), caption.property("text")
    v.close()
v, r = make(body="titan", view=2, minInterval=5000)          # as on battery: a replay by hand must still run smoothly
cover = r.childItems()[-1]; caption = r.childItems()[-2]
wait(lambda: r.property("ready") and cover.opacity() == 0)
def scene_now(): return r.property("shownKey"), r.property("shownBody"), r.property("shownView")
seen = [scene_now()]
def watch():
    if scene_now() != seen[-1]: assert cover.opacity() == 1, "event appeared with the cover open"; seen.append(scene_now())
def settled(): watch(); return r.property("ready") and cover.opacity() == 0 and not r.property("changing")
QMetaObject.invokeMethod(r, "replayNext"); wait(lambda: settled() and r.property("shownKey") != "")
assert caption.isVisible() and "Time lapse" in caption.property("text")
ticks = []; r.sChanged.connect(lambda: ticks.append(r.property("s").property("days").toNumber()))
end = time.time() + 3
while time.time() < end: app.processEvents(); time.sleep(.002)
assert len(ticks) > 6 and all(a < b for a, b in zip(ticks, ticks[1:])) and ticks[-1] - ticks[0] > 0.001, ticks
first = r.property("shownKey"); QMetaObject.invokeMethod(r, "replayNext"); wait(lambda: settled() and r.property("shownKey") not in ("", first))
r.setProperty("manual", {"began": time.time()*1000 - 88000, "index": 0}); wait(lambda: settled() and r.property("shownKey") == "")
assert (r.property("shownBody"), r.property("shownView")) == ("titan", 2) and not caption.isVisible()
v.close()
print("sky events ok:", len(seen), "scenes")

# 3. The landscape is there right after start, whatever came before
noon = dt.datetime(2026, 12, 24, 14).timestamp()*1000
for body in ["io", "mimas", "europa", "mars", "triton", "mercury", "ceres", "phobos", "hadley", "gale"]:
    v, r = make(body=body, view=0, fixedTime=noon); wait(lambda: r.property("ready")); v.grabWindow()
    lum = luminance(v); rows = 34
    ground = [l for i, l in enumerate(lum) if i % rows > rows*0.8]
    assert sum(ground)/len(ground) > 60, (body, sum(ground)/len(ground))
    v.close()
print("landscape ok")
# 3a. Brighter nights change the night and only the night. The lamp is in the picture on every surface, but only at night
night = dt.datetime(2026, 12, 24, 23).timestamp()*1000
def shot(**props):
    v, r = make(view=0, **props); wait(lambda: r.property("ready")); v.grabWindow(); im = v.grabWindow(); v.close(); return im
def ground_light(im): return sum(im.pixelColor(x, y).lightness() for x in range(0, 480, 8) for y in range(220, 270, 5))/600
for body in ["mars", "gale", "titan", "hadley"]:
    dark, light = [ground_light(shot(body=body, fixedTime=night, brightNights=b)) for b in (False, True)]
    assert light > dark + 8, (body, dark, light)
    a, b = [shot(body=body, fixedTime=noon, brightNights=b) for b in (False, True)]
    assert max(abs(a.pixelColor(x, y).lightness() - b.pixelColor(x, y).lightness()) for x in range(0, 480, 5) for y in range(0, 270, 5)) <= 2, body
def lamp(**props):                                   # warm light around the place of the lander
    im = shot(**props); return max(im.pixelColor(x, y).red() for x in range(315, 348) for y in range(195, 262))
for body in ["hadley", "gale", "mercury", "ceres", "phobos", "67p", "moon", "mars", "io", "europa", "ganymede", "callisto", "titan", "enceladus", "mimas", "iapetus", "miranda", "ariel", "titania", "triton", "pluto", "charon"]:
    for west in (True, False):
        on, off = [lamp(body=body, lookWest=west, fixedTime=night, lander=l) for l in (True, False)]
        assert on > 180 and on > off + 60, f"{body} west={west}: lamp {on}, without {off}"
print("brighter nights and lander ok")
# 3b. Shapes: Phobos and the comet fill the middle of the picture, with stars or gas around them, in one piece
for body, view in [("phobos", 2), ("phobos", 1), ("67p", 1)]:
    v, r = make(body=body, view=view, fixedTime=dt.datetime(2026, 12, 25, 9).timestamp()*1000); wait(lambda: r.property("ready")); v.grabWindow()
    lum = luminance(v); bright = sum(l > 40 for l in lum)/len(lum); assert 0.05 < bright < 0.75, (body, view, bright); assert not r.property("missing")
    v.close()
print("shapes ok")
# 3c. A file that is not there leads to a message, not to a black screen
import shutil, tempfile
with tempfile.TemporaryDirectory() as d:
    shutil.copytree(qml.parent.parent, d + "/contents"); (pathlib.Path(d) / "contents/images/ceres.jpg").unlink()
    v = QQuickView(); v.setResizeMode(QQuickView.SizeRootObjectToView); v.resize(480, 270); v.setInitialProperties(dict(body="ceres", view=1))
    v.setSource(QUrl.fromLocalFile(d + "/contents/ui/SolarView.qml")); v.show(); r = v.rootObject()
    wait(lambda: r.property("ready") and r.childItems()[-1].opacity() == 0); note = r.childItems()[-2]
    assert note.isVisible() and "Ceres" in note.property("text"), note.property("text"); v.close()
messages[:] = [m for m in messages if "ceres.jpg" not in m]
print("missing map ok")
# 4. No mountain may reach the rows left out of the ground map
import itertools
from PySide6.QtGui import QImage
for (w, h), body, west in itertools.product([(960, 270), (480, 300), (300, 480)], ["hadley", "gale", "mercury", "ceres", "phobos", "67p", "moon", "mars", "io", "europa", "ganymede", "callisto", "titan", "enceladus", "mimas", "iapetus", "miranda", "ariel", "titania", "triton", "pluto", "charon"], [True, False]):
    pics = []; share = 0.80 if body in ("hadley", "gale", "ariel") else 0.62        # as in SolarView.qml::groundPart
    for part in [1.0, share]:
        v = QQuickView(); v.setResizeMode(QQuickView.SizeRootObjectToView); v.resize(w, h)
        v.setInitialProperties(dict(body=body, view=0, lookWest=west, fixedTime=noon, groundPart=part)); v.setSource(QUrl.fromLocalFile(str(qml))); v.show()
        wait(lambda: v.rootObject().property("ready")); v.grabWindow(); pics.append(v.grabWindow().convertToFormat(QImage.Format.Format_RGB32)); v.close()
    top = range(0, int(h*(1 - share)), 2)
    worst = max(abs(pics[0].pixelColor(x, y).lightness() - pics[1].pixelColor(x, y).lightness()) for y in top for x in range(0, w, 3))
    assert worst <= 3, f"{body} west={west} {w}x{h}: ground cut off (difference {worst})"
print("ground map covers all landscapes")
bad = [m for m in messages if "QML" in m or "Error" in m or "shader" in m.lower() or "loop" in m]
assert not bad, bad
print("no QML or shader messages")
