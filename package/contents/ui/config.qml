// === CONTEXT ===
// Purpose:     Settings page, shown both in the desktop wallpaper dialog and for the lock screen.
// Invariants:  Property names are cfg_<Key> with the keys of config/main.xml; Plasma binds them by name.
// === END CONTEXT ===
import QtQuick
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import "../code/ephemeris.mjs" as Eph
import "../code/events.mjs" as Events

Kirigami.FormLayout {
    id: root
    twinFormLayouts: parentLayout
    property alias formLayout: root

    property alias cfg_TimeMode: timeMode.currentIndex
    property alias cfg_View: view.currentIndex
    property string cfg_Body
    property alias cfg_TourMinutes: tour.value
    property alias cfg_LookWest: west.checked
    property alias cfg_Night: night.currentIndex
    property alias cfg_Lander: lander.checked
    property alias cfg_CyclesPerDay: cycles.value
    property alias cfg_MaxFps: fps.value
    property alias cfg_RenderScale: scale.value
    property alias cfg_Events: events.currentIndex
    property alias cfg_ReplayMinutes: replay.value
    property alias cfg_BatteryInterval: battery.value
    property alias cfg_PauseCovered: covered.checked

    QQC2.ComboBox {
        id: timeMode
        Kirigami.FormData.label: "Time:"
        model: ["Realistic (real time)", "Day rhythm (follows your clock)"]
    }
    QQC2.SpinBox {
        id: cycles
        Kirigami.FormData.label: "Local days per Earth day:"
        enabled: timeMode.currentIndex === 1
        from: 1; to: 24
    }
    QQC2.ComboBox {
        id: view
        Kirigami.FormData.label: "Viewpoint:"
        model: ["On the surface", "Low orbit", "Hovering at a moon"]
    }
    QQC2.ComboBox {
        id: body
        readonly property var ids: Eph.bodiesFor(view.currentIndex).concat("tour")
        Kirigami.FormData.label: "Body:"
        model: ids.map(k => k === "tour" ? "Tour through all" : Eph.label(k))
        currentIndex: Math.max(0, ids.indexOf(ids.includes(root.cfg_Body) ? root.cfg_Body : "io"))
        // CTX: A choice by hand replaces the currentIndex binding; it is set again so that the entry still follows
        // the list, which is shorter for "surface" and "hovering" than for "orbit".
        onActivated: index => {
            root.cfg_Body = ids[index];
            currentIndex = Qt.binding(() => Math.max(0, ids.indexOf(ids.includes(root.cfg_Body) ? root.cfg_Body : "io")));
        }
    }
    QQC2.SpinBox {
        id: tour
        Kirigami.FormData.label: "Change body every (min):"
        enabled: root.cfg_Body === "tour"
        from: 1; to: 1440
    }
    QQC2.CheckBox {
        id: west
        Kirigami.FormData.label: "Surface view:"
        text: "Look west (sunset side) instead of east"
        enabled: view.currentIndex === 0
    }
    QQC2.ComboBox {
        id: night
        Kirigami.FormData.label: "Night:"
        model: ["Natural", "Brighter (more light than is real)"]
    }
    QQC2.CheckBox {
        id: lander
        text: "Lander with a lamp, on the surface"
        enabled: view.currentIndex === 0
    }
    QQC2.ComboBox {
        id: events
        Kirigami.FormData.label: "Sky events:"
        model: ["Off", "Show when they happen", "Also replay coming ones in time lapse"]
    }
    QQC2.SpinBox {
        id: replay
        Kirigami.FormData.label: "Replay one every (min):"
        enabled: events.currentIndex === 2
        from: 5; to: 1440
    }
    QQC2.Label {
        Kirigami.FormData.label: "Coming up:"
        enabled: events.currentIndex > 0
        // The next one of each kind
        text: Events.upcoming(Date.now()).filter((e, i, all) => all.findIndex(o => o.title === e.title) === i).map(e => new Date(e.start).toLocaleString(Qt.locale("en_GB"), "d MMM yyyy, hh:mm") + "  " + e.title).join("\n")
    }
    QQC2.SpinBox {
        id: fps
        Kirigami.FormData.label: "Maximum frames per second:"
        from: 1; to: 60
    }
    QQC2.SpinBox {
        id: scale
        Kirigami.FormData.label: "Render resolution (%):"
        from: 25; to: 200; stepSize: 25
    }
    QQC2.SpinBox {
        id: battery
        Kirigami.FormData.label: "On battery, seconds between pictures:"
        from: 0; to: 60
        textFromValue: value => value === 0 ? "no limit" : String(value)
        valueFromText: text => parseInt(text) || 0
    }
    QQC2.CheckBox {
        id: covered
        Kirigami.FormData.label: "Full-screen windows:"
        text: "Pause while one covers the desktop"
    }
}
