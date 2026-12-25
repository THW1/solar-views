#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Cost of one redraw per view, and cost of repaints caused by something else in the window.
# Decisions:   Reports CPU seconds of software OpenGL: absolute values mean nothing for a GPU, ratios
#              between versions do. The second number guards against the 0.1 bug where every foreign
#              repaint re-ran the full shader.
# Constraints: Needs PySide6 and LIBGL_ALWAYS_SOFTWARE=1. Usage: bench.py <SolarView.qml> [WxH]
# === END CONTEXT ===
import datetime as dt, sys, time
from PySide6.QtCore import QUrl
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlComponent
from PySide6.QtQuick import QQuickView

app = QGuiApplication(sys.argv[:1])
w, h = map(int, (sys.argv[2] if len(sys.argv) > 2 else "1280x720").split("x"))
def spin(sec):
    end = time.time() + sec
    while time.time() < end: app.processEvents(); time.sleep(.001)
for view, body, hour in [(0, "io", 14), (0, "io", 22), (0, "mimas", 14), (0, "ganymede", 10), (1, "io", 10), (1, "saturn", 10), (2, "titan", 10), (2, "mimas", 14),
                         (0, "moon", 14), (0, "mars", 14), (0, "miranda", 14), (0, "triton", 14), (0, "pluto", 14), (0, "charon", 14), (1, "earth", 10)]:
    v = QQuickView(); v.setResizeMode(QQuickView.SizeRootObjectToView); v.resize(w, h)
    v.setInitialProperties({"fixedTime": dt.datetime(2026, 12, 24, hour).timestamp()*1000, "body": body, "view": view, "dayRhythm": True})
    v.setSource(QUrl.fromLocalFile(sys.argv[1])); v.show(); r = v.rootObject()
    end = time.time() + 60
    while not r.property("ready") and time.time() < end: app.processEvents()
    spin(1)
    def redraw():
        r.setProperty("fixedTime", r.property("fixedTime") + 20000)
        c = time.process_time(); v.grabWindow(); return time.process_time() - c
    for _ in range(2): redraw()
    full = min(redraw() for _ in range(3))
    dot = QQmlComponent(v.engine()); dot.setData(b"import QtQuick\nRectangle { width: 5; height: 5 }", QUrl())
    o = dot.create(); o.setParentItem(r)
    def foreign(i):
        o.setX(i*9); c = time.process_time(); v.grabWindow(); return time.process_time() - c
    other = min(foreign(i) for i in range(1, 5))
    print(f"{['surface','orbit','hover'][view]:8}{body:10}{hour:02d}h  redraw {full*1000:7.0f} ms CPU   foreign repaint {other*1000:7.0f} ms CPU", flush=True)
    v.close(); v.deleteLater(); app.processEvents()
