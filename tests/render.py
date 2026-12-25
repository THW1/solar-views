#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Render SolarView.qml to PNG or JPEG at given local times; also prints frame times.
# Constraints: Needs PySide6 and an OpenGL driver (software Mesa is enough, just slow).
# Usage:       render.py out.png WxH view body rhythm|real 2026-12-24T17:30 [west|east] [scale] [bright] [lander]
#              Several jobs: separate them with "--".
# Related:     called by examples/render.sh (argument order)
# === END CONTEXT ===
import datetime as dt, pathlib, sys, time
from PySide6.QtCore import QUrl, QTimer, qInstallMessageHandler
from PySide6.QtGui import QGuiApplication
from PySide6.QtQuick import QQuickView

errors = []
qInstallMessageHandler(lambda t, c, m: (errors.append(m), print("QT:", m, file=sys.stderr)))
app = QGuiApplication(sys.argv[:1])
qml = pathlib.Path(__file__).parent.parent / "package/contents/ui/SolarView.qml"
jobs, cur = [], []
for a in sys.argv[1:] + ["--"]:
    if a == "--": jobs.append(cur); cur = []
    else: cur.append(a)
for out, size, view, body, mode, when, *rest in jobs:
    w, h = map(int, size.split("x"))
    v = QQuickView(); v.setResizeMode(QQuickView.SizeRootObjectToView); v.resize(w, h)
    v.setInitialProperties({"fixedTime": dt.datetime.fromisoformat(when).timestamp()*1000, "body": body,
        "view": ["surface", "orbit", "hover"].index(view), "dayRhythm": mode == "rhythm",
        "lookWest": "east" not in rest, "brightNights": "bright" in rest, "lander": "lander" in rest, "renderScale": next((float(r) for r in rest if r[0].isdigit()), 1.0)})
    v.setSource(QUrl.fromLocalFile(str(qml))); v.show()
    end = time.time() + 60
    while not v.rootObject().property("ready") and time.time() < end: app.processEvents()
    v.grabWindow()                                   # first frame includes shader compilation
    v.rootObject().setProperty("fixedTime", v.rootObject().property("fixedTime") + 1000)
    t = time.time(); img = v.grabWindow(); ms = (time.time() - t)*1000
    img.save(out); print(out, f"{ms:.0f} ms"); v.close(); v.deleteLater()
sys.exit(bool(errors))
