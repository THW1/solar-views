// === CONTEXT ===
// Purpose:     Tells whether a full-screen window covers the wallpaper on one screen.
// Decisions:   KWin keeps sending frame signals to a wallpaper that is completely covered (KDE bug 492924),
//              so the plugin has to look at the windows itself. Maximized windows do not count: the panel
//              and translucent windows can still show the wallpaper there.
// Constraints: org.kde.taskmanager is not a public interface. Hence a file of its own behind a Loader in
//              ui/main.qml: if the import breaks one day, only the pause is lost, not the picture.
// Tests:       tests/session.sh runs it in a real Plasma, tests/test_plugin.py against stand-ins.
// === END CONTEXT ===
import QtQuick
import QtQml.Models
import org.kde.taskmanager as TaskManager

Item {
    id: root
    property rect screen
    property bool covered: false

    TaskManager.ActivityInfo { id: activities }
    TaskManager.VirtualDesktopInfo { id: desktops }
    TaskManager.TasksModel {
        id: tasks
        groupMode: TaskManager.TasksModel.GroupDisabled
        screenGeometry: root.screen
        filterByScreen: true
        activity: activities.currentActivity
        filterByActivity: true
        filterMinimized: true
        // CTX: Since Plasma 6.7 every screen can show its own virtual desktop; older versions lack the property.
        Component.onCompleted: {
            if ("filterByCurrentVirtualDesktop" in tasks) {
                tasks.filterByCurrentVirtualDesktop = true;
            } else {
                tasks.virtualDesktop = Qt.binding(() => desktops.currentDesktop);
                tasks.filterByVirtualDesktop = true;
            }
        }
    }
    Instantiator {
        id: windows
        model: tasks
        delegate: QtObject {
            required property var model
            readonly property bool full: model.IsFullScreen === true
            onFullChanged: Qt.callLater(root.update)
        }
        onObjectAdded: Qt.callLater(root.update)
        onObjectRemoved: Qt.callLater(root.update)
    }
    function update() {
        let any = false;
        for (let i = 0; i < windows.count; i++) any = any || windows.objectAt(i)?.full === true;
        covered = any;
    }
}
