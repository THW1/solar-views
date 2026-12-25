// === CONTEXT ===
// Purpose:     Plasma entry point; passes the settings to SolarView. Used by desktop and lock screen.
// Constraints: Plasma 6 requires WallpaperItem as root item (the lock screen rejects anything else).
// Related:     config/main.xml defines the keys, ui/config.qml edits them.
// === END CONTEXT ===
import QtQuick
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root
    SolarView {
        anchors.fill: parent
        view: root.configuration.View
        body: root.configuration.Body
        dayRhythm: root.configuration.TimeMode === 1
        lookWest: root.configuration.LookWest
        cyclesPerDay: root.configuration.CyclesPerDay
        tourMinutes: root.configuration.TourMinutes
        maxFps: root.configuration.MaxFps
        renderScale: root.configuration.RenderScale / 100
    }
}
