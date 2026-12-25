#!/usr/bin/env python3
# === CONTEXT ===
# Purpose:     Checks main.qml and the settings without Plasma: every key exists in all three places, and the
#              picture runs when the KDE modules behind PowerState.qml and WindowWatch.qml are missing.
# Decisions:   Only WallpaperItem and the menu action are replaced by stand-ins; leaving the other modules out is the point here.
#              The real modules are tested by tests/session.sh.
# Constraints: Needs PySide6 and an OpenGL driver; software Mesa works.
# === END CONTEXT ===
import pathlib, re, sys, tempfile, time
import xml.etree.ElementTree as ET
from PySide6.QtCore import QUrl, qInstallMessageHandler
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlPropertyMap
from PySide6.QtQuick import QQuickView

contents = pathlib.Path(__file__).parent.parent / "package/contents"
entries = [e for e in ET.parse(contents / "config/main.xml").iter() if e.tag.endswith("entry")]
kinds = {"Int": int, "Bool": lambda v: v == "true", "String": str}
defaults = {e.get("name"): kinds[e.get("type")](next(c.text for c in e if c.tag.endswith("default"))) for e in entries}
main, config = (contents / "ui/main.qml").read_text(), (contents / "ui/config.qml").read_text()
assert set(defaults) == set(re.findall(r"configuration\.(\w+)", main)) == set(re.findall(r"cfg_(\w+)[:\n]", config))
print("settings ok:", ", ".join(defaults))

messages = []
qInstallMessageHandler(lambda t, c, m: messages.append(m))
app = QGuiApplication(sys.argv[:1])
stubs = tempfile.TemporaryDirectory(); d = pathlib.Path(stubs.name) / "org/kde/plasma/plasmoid"; d.mkdir(parents=True)
(d / "qmldir").write_text("module org.kde.plasma.plasmoid\nWallpaperItem 1.0 WallpaperItem.qml\n")
(d / "WallpaperItem.qml").write_text("import QtQuick\nItem { property var configuration; property list<QtObject> contextualActions }\n")
core = d.parent / "core"; core.mkdir()
(core / "qmldir").write_text("module org.kde.plasma.core\nAction 1.0 Action.qml\n")
(core / "Action.qml").write_text("import QtQml\nQtObject { component Icon: QtObject { property string name }\n property string text; property Icon icon: Icon {}\n signal triggered }\n")
# A parent with screenGeometry, as on the desktop, so that both loaders try
(d.parent / "Desktop.qml").write_text(f'''import QtQuick
Item {{ property rect screenGeometry: Qt.rect(0, 0, 480, 270); property var configuration
    Loader {{ anchors.fill: parent; Component.onCompleted: setSource("{(contents / "ui/main.qml").as_uri()}", {{ configuration: parent.configuration, parent: parent }}) }} }}''')
v = QQuickView(); v.setResizeMode(QQuickView.SizeRootObjectToView); v.resize(480, 270); v.engine().addImportPath(stubs.name)
v.setInitialProperties({"configuration": defaults}); v.setSource(QUrl.fromLocalFile(str(d.parent / "Desktop.qml"))); v.show()
def picture(item):
    return item if item.property("shownBody") is not None else next((p for c in item.childItems() if (p := picture(c))), None)
end = time.time() + 60
while time.time() < end and not ((p := picture(v.rootObject())) and p.property("ready")): app.processEvents(); time.sleep(.002)
assert p and p.property("ready"), messages
missing = [m for m in messages if "is not installed" in m]
assert any("battery" in m for m in missing) and any("taskmanager" in m for m in missing), f"modules were not missing: {messages}"
assert not [m for m in messages if m not in missing and ("Error" in m or "unavailable" not in m and "ui/" in m)], messages
assert p.property("minInterval") == 0 and not p.property("paused")
print("runs without the KDE modules")
