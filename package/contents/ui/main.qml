// === CONTEXT ===
// Purpose:     Plasma entry point; passes the settings to SolarView. Used by desktop and lock screen.
// Constraints: Plasma 6 requires WallpaperItem as root item (the lock screen rejects anything else).
// Invariants:  Without PowerState or WindowWatch the picture runs on unchanged; nothing here may depend on them.
// Related:     config/main.xml defines the keys, ui/config.qml edits them.
// Tests:       tests/test_plugin.py, tests/session.sh
// === END CONTEXT ===
import QtQuick
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root
    contextualActions: PlasmaCore.Action {
        text: "Replay Next Sky Event"
        icon.name: "media-playback-start"
        onTriggered: solar.replayNext()
    }
    SolarView {
        id: solar
        anchors.fill: parent
        view: root.configuration.View
        body: root.configuration.Body
        dayRhythm: root.configuration.TimeMode === 1
        lookWest: root.configuration.LookWest
        brightNights: root.configuration.Night === 1
        lander: root.configuration.Lander
        cyclesPerDay: root.configuration.CyclesPerDay
        tourMinutes: root.configuration.TourMinutes
        maxFps: root.configuration.MaxFps
        renderScale: root.configuration.RenderScale / 100
        events: root.configuration.Events
        replayMinutes: root.configuration.ReplayMinutes
        minInterval: power.item?.onBattery ? root.configuration.BatteryInterval * 1000 : 0
        paused: windows.item?.covered ?? false
    }
    Loader {
        id: power
        active: root.configuration.BatteryInterval > 0
        source: "PowerState.qml"
    }
    // CTX: Only the desktop gives the wallpaper a parent with screenGeometry. The lock screen does not, and there
    // the windows must not be watched: a film left running behind it would freeze the picture in front.
    // Depends: package/contents/ui/WindowWatch.qml::screen
    Loader {
        id: windows
        readonly property var screen: root.parent?.screenGeometry
        active: root.configuration.PauseCovered && screen !== undefined
        source: "WindowWatch.qml"
        Binding { target: windows.item; property: "screen"; value: windows.screen; when: windows.item !== null }
    }
}
