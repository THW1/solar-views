// === CONTEXT ===
// Purpose:     Tells whether the computer runs on battery.
// Decisions:   Same source as the battery display of KDE's own lock screen, so it works there too.
//              Rejected: the older "powermanagement" data source - it lives on only in a porting library.
// Constraints: A private module of plasma-workspace. Hence a file of its own behind a Loader in ui/main.qml:
//              if the import breaks one day, only the saving is lost, not the picture.
// Tests:       tests/session.sh runs it in a real Plasma, tests/test_plugin.py against stand-ins.
// === END CONTEXT ===
import QtQuick
import org.kde.plasma.private.battery

Item {
    readonly property bool onBattery: battery.hasCumulative && !battery.pluggedIn
    BatteryControlModel { id: battery }
}
