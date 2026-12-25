#!/usr/bin/env bash
# === CONTEXT ===
# Purpose:     Runs the wallpaper in a real Plasma session (KWin without a display, plasmashell, lock screen)
#              and checks the parts that only exist there: installing, battery, full-screen windows.
# Decisions:   Counts redraws from outside: the installed copy gets one extra line that logs each of them.
#              The battery is a stand-in for UPower on a private system bus (python-dbusmock).
# Constraints: Needs plasma-desktop, plasma-workspace, kwin (Wayland), kpackagetool6, python3 with dbusmock and
#              PySide6. Own HOME and own buses, so it does not touch the session it is started from. The maps
#              must have been built (get_maps.sh).
# === END CONTEXT ===
set -euo pipefail
src=$(cd "$(dirname "$0")/.." && pwd)
if [ -z "${SOLAR_SESSION:-}" ]; then
    export SOLAR_SESSION=$(mktemp -d)
    trap 'rm -rf "$SOLAR_SESSION"' EXIT
    export HOME=$SOLAR_SESSION/home XDG_RUNTIME_DIR=$SOLAR_SESSION/run
    unset DISPLAY WAYLAND_DISPLAY XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME
    mkdir -p "$HOME/.config" "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
    export LANG=C.UTF-8 XDG_CURRENT_DESKTOP=KDE XDG_SESSION_TYPE=wayland LIBGL_ALWAYS_SOFTWARE=1 QT_FORCE_STDERR_LOGGING=1
    dbus-daemon --session --print-address --nofork --nopidfile > "$SOLAR_SESSION/bus" & bus=$!
    while [ ! -s "$SOLAR_SESSION/bus" ]; do sleep .1; done
    export DBUS_SYSTEM_BUS_ADDRESS=$(cat "$SOLAR_SESSION/bus")
    trap 'kill $bus; rm -rf "$SOLAR_SESSION"' EXIT
    dbus-run-session -- kwin_wayland --virtual --width 640 --height 400 --no-lockscreen --exit-with-session "$src/tests/session.sh" \
        > "$SOLAR_SESSION/kwin.log" 2>&1 || true
    cat "$SOLAR_SESSION/result" 2>/dev/null || { echo "session did not start"; tail -40 "$SOLAR_SESSION/kwin.log"; exit 1; }
    grep -q "^all ok$" "$SOLAR_SESSION/result" || { echo "--- shell log"; grep -v -iE "pipewire|pw.conf|udisks" "$SOLAR_SESSION/shell.log" | tail -40; exit 1; }
    exit 0
fi

# From here on inside the session
log=$SOLAR_SESSION/shell.log
exec > "$SOLAR_SESSION/result" 2>&1
fail() { echo "FAILED: $*"; exit 1; }
upower() { gdbus call --address "$DBUS_SYSTEM_BUS_ADDRESS" -d org.freedesktop.UPower -o /org/freedesktop/UPower -m "org.freedesktop.DBus.Mock.$1" "${@:2}" >/dev/null; }
shellcall() { gdbus call --session -d org.kde.plasmashell -o /PlasmaShell -m org.kde.PlasmaShell.evaluateScript "$1"; }
count() { grep -c "SOLAR redraw" "$log" || true; }
redraws() { local n; n=$(count); sleep "$1"; echo $(($(count) - n)); }

python3 -m dbusmock --system --template upower --parameters '{"OnBattery": false}' > /dev/null 2>&1 & sleep 1
upower AddDischargingBattery BAT0 "Test battery" 50.0 3600
$(find /usr/lib* -name org_kde_powerdevil 2>/dev/null | head -1) > "$SOLAR_SESSION/power.log" 2>&1 & sleep 2
cp -r "$src/package" "$SOLAR_SESSION/package"
sed -i 's|^    function refresh() {|&\n        console.warn("SOLAR redraw", view, dayRhythm, minInterval, paused);|' "$SOLAR_SESSION/package/contents/ui/SolarView.qml"
kpackagetool6 -t Plasma/Wallpaper -i "$SOLAR_SESSION/package" || fail "not installable"
plasmashell --no-respawn > "$log" 2>&1 & shell=$!
for i in $(seq 60); do sleep 1; shellcall "print(desktops().length)" 2>/dev/null | grep -q "'1" && break; done
# Fast settings, so that a pause shows quickly
shellcall 'for (const d of desktops()) { d.wallpaperPlugin = "io.github.thw1.solarviews";
    d.currentConfigGroup = ["Wallpaper", "io.github.thw1.solarviews", "General"];
    d.writeConfig("View", 1); d.writeConfig("CyclesPerDay", 24); d.writeConfig("MaxFps", 4); d.writeConfig("BatteryInterval", 3);
    d.writeConfig("RenderScale", 50); d.writeConfig("Events", 0); d.reloadConfig(); }' > /dev/null
for i in $(seq 60); do sleep 1; [ "$(count)" -gt 20 ] && break; done
n=$(redraws 6); echo "mains: $n redraws in 6 s"; [ "$n" -ge 8 ] || fail "picture does not run"
upower UpdateProperties org.freedesktop.UPower '{"OnBattery": <true>}'
sleep 2; n=$(redraws 6); echo "battery: $n redraws in 6 s"; [ "$n" -ge 1 ] && [ "$n" -le 3 ] || fail "battery not noticed"
upower UpdateProperties org.freedesktop.UPower '{"OnBattery": <false>}'
sleep 2; n=$(redraws 6); echo "mains again: $n redraws in 6 s"; [ "$n" -ge 8 ] || fail "stays slow on mains"
window() { QT_QPA_PLATFORM=wayland python3 -c "
import sys
from PySide6.QtGui import QGuiApplication, QRasterWindow
a = QGuiApplication(sys.argv); w = QRasterWindow(); w.resize(300, 200); w.$1(); a.exec()" & win=$!; sleep 3; }
window showMaximized;  n=$(redraws 6); kill $win; echo "maximized window: $n redraws in 6 s"; [ "$n" -ge 8 ] || fail "pauses too early"
window showFullScreen; n=$(redraws 6); kill $win; echo "full-screen window: $n redraws in 6 s"; [ "$n" -eq 0 ] || fail "does not pause"
sleep 2; n=$(redraws 6); echo "closed again: $n redraws in 6 s"; [ "$n" -ge 8 ] || fail "does not resume"
# The lock screen must run on while a full-screen window is behind it
cat > "$HOME/.config/kscreenlockerrc" <<END
[Greeter]
WallpaperPlugin=io.github.thw1.solarviews
[Greeter][Wallpaper][io.github.thw1.solarviews][General]
View=1
CyclesPerDay=24
MaxFps=4
RenderScale=50
Events=0
END
kill $shell; window showFullScreen
$(find /usr/lib* -name kscreenlocker_greet 2>/dev/null | head -1) --testing >> "$log" 2>&1 & lock=$!
n=$(count); for i in $(seq 40); do sleep 1; [ "$(count)" -gt $((n + 10)) ] && break; done
n=$(redraws 6); kill $win $lock; echo "lock screen over a full-screen window: $n redraws in 6 s"; [ "$n" -ge 8 ] || fail "lock screen stands still"
! grep -E "solarviews.*(Error|not a type|not installed|Unable|undefined)" "$log" || fail "QML messages"
echo "all ok"
