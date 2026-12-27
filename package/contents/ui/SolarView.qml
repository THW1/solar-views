// === CONTEXT ===
// Purpose:     The picture itself: asks ephemeris.mjs where things are and feeds the shaders.
// Decisions:   Plain QtQuick without Plasma imports, so the tests can load it outside Plasma.
//              A timer redraws only when the image has moved by about a third of a pixel. Rejected:
//              animating every display frame - the slow views would burn GPU time for nothing.
//              The result is always kept in a layer. Qt Quick redraws the whole window when anything in
//              it changes (cursor blink in the lock screen, a widget); without the layer every such
//              repaint ran the full shader again.
//              Body changes happen behind a black cover, so half-loaded maps are never visible.
//              The first use of the shaders can block the whole desktop for seconds while the driver
//              compiles them (it keeps the result on disk). So the picture waits until a note is on
//              screen. The plugin cannot tell whether the cache is filled, hence the note always shows.
//              Battery and windows are only passed in (minInterval, paused), see the first decision.
//              A sky event replaces body, viewpoint and time for a while; it comes and goes behind the
//              cover like any other change of body. Replays ignore minInterval: 90 seconds in steps of 5
//              would be 18 pictures. So on battery only replays started by hand run.
//              The tour position is derived from the clock, so all monitors and the lock screen agree.
// Constraints: ShaderEffect maps uniforms by property name; names must equal those in the shaders.
// Invariants:  stars.png needs smooth: false and mipmap: false (data texture).
//              Properties of the items bake and ground must not change with time: their maps re-render
//              on every change, and that is the expensive part.
// Related:     package/contents/code/events.mjs picks the events.
// Tests:       tests/test_view.py, tests/bench.py, tests/render.py
// === END CONTEXT ===
import QtQuick
import QtQuick.Window
import "../code/ephemeris.mjs" as Eph
import "../code/events.mjs" as Events

Item {
    id: root
    property int view: 0
    property string body: "io"
    property bool dayRhythm: true
    property bool lookWest: true
    property int cyclesPerDay: 1
    property int tourMinutes: 60
    property int maxFps: 15
    property int minInterval: 0         // ms between pictures at least, stronger than maxFps (battery)
    property bool paused: false         // the clock stands still; changed settings are still drawn
    property int events: 0              // 0 off, 1 show them when they happen, 2 also replay coming ones
    property int replayMinutes: 30
    property real renderScale: 1.0
    property bool brightNights: false   // more star light and ground light at night than is real
    property bool lander: false         // surface view: an invented lander, its lamp burns at night
    property double fixedTime: 0        // ms since epoch; > 0 freezes the clock (tests)

    // What is on screen now; follows view/body once the cover is closed
    property int shownView: 0
    property string shownBody: ""
    property var shown: null            // sky event on screen (result of Events.showAt), null = normal view
    property string shownKey: ""
    property var manual: null           // replay started by hand
    property int nextReplay: 0
    readonly property bool west: shown !== null || lookWest
    readonly property bool rhythm: shown === null && dayRhythm
    property bool changing: false
    property int planetMapWidth: 1024
    property bool started: false        // the note is on screen, the heavy work may begin
    property bool opened: false         // the first picture has been shown
    property var s: null
    readonly property var maps: [planetImg, bodyImg, extraImg, moonImg, shapeImg, demNearImg, demFarImg, starImg]
    // A missing file counts as loaded; the caption then says what to do, instead of a screen that stays black
    readonly property bool missing: maps.some(i => i.status === Image.Error)
    readonly property bool ready: started && s !== null && !changing && maps.every(i => i.status === Image.Ready || i.status === Image.Error || String(i.source) === "")
    readonly property size px: Qt.size(Math.max(1, Math.round(width * Screen.devicePixelRatio * renderScale)),
                                       Math.max(1, Math.round(height * Screen.devicePixelRatio * renderScale)))

    // CTX: Single place where time and settings turn into a picture; a new body is taken over only behind the closed cover.
    // Used-by: package/contents/ui/SolarView.qml::timer, package/contents/ui/SolarView.qml::cover
    // Invariant: changing is assigned last, because it can close the cover and so lead back here.
    // Rejected: calling this directly from the cover - with a frozen clock the cover closes at once, inside the
    // evaluation of ready, and ready then stays false for good. Hence Qt.callLater there.
    function refresh() {
        if (width < 1 || height < 1) return;
        const now = fixedTime > 0 ? fixedTime : Date.now();
        const show = Events.showAt(now, { live: events > 0, every: events > 1 && minInterval === 0 ? replayMinutes : 0, manual: manual });
        const key = show ? show.event.title + show.event.start + show.replay : "";
        const all = Eph.bodiesFor(view), v = show ? show.event.view : view;
        const b = show ? show.event.body : body === "tour" ? all[Math.floor(now / 60000 / tourMinutes) % all.length]
                                         : all.includes(body) ? body : "io";
        const other = () => b !== shownBody || v !== shownView || key !== shownKey;
        const fresh = cover.opacity === 1 && other();
        if (fresh) { shownBody = b; shownView = v; shownKey = key; }
        if (key === shownKey) shown = show;                     // otherwise the old event stands still until the cover is closed
        s = Eph.scene(new Date(shown ? shown.time : now), { body: shownBody, view: shownView, dayRhythm: rhythm, west: west, cyclesPerDay: cyclesPerDay }, width / height);
        // Only as much of the planet map as the planet fills on screen; grows, but shrinks only on a change
        const need = Math.PI * s.planetSize * px.height, w = need > 2048 ? 4096 : need > 1024 ? 2048 : 1024;
        if (fresh || w > planetMapWidth) planetMapWidth = w;
        const pxPerSecond = s.rate * (shown ? shown.speed : 1) * px.height / (2 * s.cam.tanV);
        timer.interval = Math.max(shown && shown.replay ? 0 : minInterval, Math.min(3000, Math.max(1000 / maxFps, 333 / pxPerSecond)));
        changing = other();                                     // last, see above
    }
    /** Replays the next sky event, a further call the one after it. */
    function replayNext() { manual = { began: Date.now(), index: nextReplay++ }; refresh(); }
    function v4(a, w) { return Qt.vector4d(a[0], a[1], a[2], w); }
    function life(i) { return s ? v4(s.live[i], s.live[i][3]) : Qt.vector4d(0, 0, 0, 0); }
    function moon(i) { return s && i < s.moons.length ? v4(s.moons[i], s.moons[i][3]) : Qt.vector4d(0, 0, 0, 0); }

    onViewChanged: refresh()
    onBodyChanged: refresh()
    onDayRhythmChanged: refresh()
    onLookWestChanged: refresh()
    onCyclesPerDayChanged: refresh()
    onTourMinutesChanged: refresh()
    onFixedTimeChanged: refresh()
    onPxChanged: refresh()
    onMinIntervalChanged: refresh()
    onEventsChanged: refresh()
    onReplayMinutesChanged: refresh()
    onPausedChanged: if (!paused) refresh()
    Component.onCompleted: { started = fixedTime > 0; refresh(); }
    Timer { id: timer; running: root.visible && !root.paused && root.fixedTime <= 0; repeat: true; onTriggered: root.refresh() }

    component Map: Image { visible: false; asynchronous: true; mipmap: true }
    Map { id: planetImg; source: root.s ? "../images/" + root.s.planet + ".jpg" : ""; sourceSize.width: root.planetMapWidth }
    Map { id: bodyImg; source: root.shownView !== 0 && root.terrain > 0 ? "../images/" + root.shownBody + ".jpg" : "" }
    Map { id: shapeImg; source: root.shownView !== 0 && Eph.shaped(root.shownBody) ? "../images/" + root.shownBody + "-shape.png" : ""; mipmap: false }
    Map { id: moonImg; source: root.s && root.s.names.length ? "../images/" + root.s.planet + "-moons.jpg" : "" }
    Map { id: extraImg; source: root.s && root.s.look.extra ? "../images/" + root.s.look.extra : ""; mipmap: !(root.s && root.s.look.rings) }
    // Real landing sites: measured heights
    readonly property var site: shownView === 0 ? Eph.SITES[shownBody] ?? null : null
    readonly property vector4d demInfo: site ? Qt.vector4d(site.dem[0], site.dem[1], 0, 0) : Qt.vector4d(0, 0, 0, 0)
    Map { id: demNearImg; source: root.site ? "../images/" + root.shownBody + "-near.png" : ""; mipmap: false }
    Map { id: demFarImg; source: root.site ? "../images/" + root.shownBody + "-far.png" : ""; mipmap: false }
    Map { id: starImg; source: "../images/stars.png"; mipmap: false; smooth: false }

    readonly property int terrain: Eph.terrainOf(shownBody, shownView)
    readonly property bool onGround: shownView === 0 && terrain > 0
    readonly property real bodyRadius: terrain > 0 ? Eph.radiusOf(shownBody) * 1000 : 0

    // Pass 1: terrain heights, once per body
    ShaderEffect {
        id: bake
        width: 1024; height: 1024
        visible: false
        blending: false
        property real terrainType: root.terrain
        property vector4d demInfo: root.demInfo
        property var demNear: demNearImg
        property var demFar: demFarImg
        fragmentShader: "../shaders/bake.frag.qsb"
    }
    // live: true re-renders only when the source item changes. Rejected: live: false + scheduleUpdate(),
    // which could capture the item before its shader had loaded and left a flat landscape.
    component Baked: ShaderEffectSource { width: 1; height: 1; visible: false; format: ShaderEffectSource.RGBA32F; live: true }
    Baked { id: heightMap; sourceItem: root.onGround ? bake : null; textureSize: Qt.size(1024, 1024); smooth: true }

    // The top rows show sky only; leaving them out saves 38 % of the largest texture. Whole rows, so
    // that both passes share one pixel grid.
    // Real mountains stand higher than the invented ones.
    property real groundPart: site || shownBody === "ariel" ? 0.80 : 0.62
    readonly property int groundRows: Math.max(1, Math.round(px.height * groundPart))
    readonly property real groundTop: 1 - groundRows / px.height
    // Pass 2: visible ground, once per body, direction and size
    ShaderEffect {
        id: ground
        width: root.width; height: root.height
        visible: false
        blending: false
        readonly property var g: root.onGround ? Eph.groundCamera({ view: 0, body: root.shownBody, west: root.west }, width / Math.max(1, height)) : null
        property var heightTex: heightMap
        property vector4d gRight: g ? root.v4(g.right, g.tanV) : Qt.vector4d(1, 0, 0, 1)
        property vector4d gUp: g ? root.v4(g.up, width / height) : Qt.vector4d(0, 0, 1, 1)
        property vector4d gFwd: g ? root.v4(g.fwd, root.px.height) : Qt.vector4d(0, 1, 0, 1)
        property vector4d gInfo: Qt.vector4d(root.terrain, root.bodyRadius, root.groundTop, Eph.eyeOf(root.shownBody || "io"))
        property vector4d demInfo: root.demInfo
        property var demNear: demNearImg
        property var demFar: demFarImg
        fragmentShader: "../shaders/ground.frag.qsb"
    }
    Baked { id: groundMap; sourceItem: root.onGround ? ground : null; textureSize: Qt.size(root.px.width, root.groundRows); smooth: false }

    // Pass 3: light and sky, on every tick
    // CTX: Values are packed into the w components to save uniforms; what each w means is documented once, in the shader.
    // Depends: shaders-src/view.frag::buf, package/contents/code/ephemeris.mjs::scene
    ShaderEffect {
        id: fx
        anchors.fill: parent
        blending: false
        visible: root.started
        layer.enabled: true
        layer.smooth: true
        layer.textureSize: root.px

        readonly property var c: root.s
        readonly property var zero: [0, 0, 0]
        property var planetTex: planetImg
        property var bodyTex: bodyImg
        property var extraTex: extraImg
        property var moonTex: moonImg
        property var starTex: starImg
        property var heightTex: root.shownView === 0 ? heightMap : shapeImg
        property var groundTex: groundMap
        readonly property var starM: c ? Eph.starFrame(c.planet) : [zero, zero, zero]

        property vector4d camRight: c ? root.v4(c.cam.right, c.cam.tanV) : Qt.vector4d(1, 0, 0, 1)
        property vector4d camUp: c ? root.v4(c.cam.up, width / height) : Qt.vector4d(0, 1, 0, 1)
        property vector4d camFwd: c ? root.v4(c.cam.fwd, root.px.height) : Qt.vector4d(0, 0, 1, 1)
        property vector4d sun: c ? root.v4(c.sun, c.sunRad) : Qt.vector4d(1, 0, 0, 0)
        property vector4d planetPos: c ? root.v4(c.planetPos, c.flat) : Qt.vector4d(9, 0, 0, 0)
        property vector4d planetInfo: c ? Qt.vector4d(c.spin, c.look.gas ? 1 : 0, c.sunVis, c.eclipse) : Qt.vector4d(0, 0, 0, 0)
        readonly property var rings: c && c.look.rings ? c.look.rings : zero
        property vector4d ringInfo: Qt.vector4d(rings[0], rings[1], c && c.look.extra && !c.look.rings ? 1 : 0, c && c.look.eclipseGlow ? 1 : 0)
        property vector4d haze: c && c.look.haze ? root.v4(c.look.haze, c.look.haze[3]) : Qt.vector4d(0, 0, 0, 0)
        property vector4d shine: root.v4(c ? c.look.shine : zero, 0)
        property vector4d bodyPos: c ? root.v4(c.bodyPos, root.shownView) : Qt.vector4d(9, 0, 0, 0)
        property vector4d bodyInfo: c ? Qt.vector4d(root.terrain, c.shine, c.elev, root.rhythm ? 1 : 0) : Qt.vector4d(0, 0, 0, 0)
        property vector4d axX: root.v4(c ? c.bodyAxes[0] : zero, root.bodyRadius)
        property vector4d axY: root.v4(c ? c.bodyAxes[1] : zero, root.groundTop)
        property vector4d axZ: root.v4(c ? c.bodyAxes[2] : zero, c ? c.bodyScale : 0)
        property vector4d locE: root.v4(c ? c.local[0] : zero, Eph.eyeOf(root.shownBody || "io"))
        property vector4d locN: root.v4(c ? c.local[1] : zero, root.brightNights ? 1 : 0)
        property vector4d locU: root.v4(c ? c.local[2] : zero, root.lander ? 1 : 0)
        // starFrame rows are the world axes in ICRF, which is what the shader sums over
        property vector4d starX: root.v4(starM[0], 0)
        property vector4d starY: root.v4(starM[1], 0)
        property vector4d starZ: root.v4(starM[2], 0)
        property vector4d live0: root.life(0)
        property vector4d live1: root.life(1)
        property vector4d live2: root.life(2)
        property vector4d moon0: root.moon(0)
        property vector4d moon1: root.moon(1)
        property vector4d moon2: root.moon(2)
        property vector4d moon3: root.moon(3)
        property vector4d moon4: root.moon(4)
        property vector4d moon5: root.moon(5)
        property vector4d moon6: root.moon(6)

        fragmentShader: "../shaders/view.frag.qsb"
    }

    Text {
        id: caption
        anchors { top: parent.top; right: parent.right; margins: root.height / 24 }
        visible: root.shown !== null || root.missing
        color: "#a0a0a0"
        style: Text.Outline
        horizontalAlignment: Text.AlignRight
        font.pixelSize: Math.max(12, root.height / 60)
        text: root.missing ? "Maps for " + Eph.label(root.shownBody) + " are missing.\nRun get_maps.sh and install again." : root.shown ? root.shown.event.title + "\n" + (root.shown.replay ? "Time lapse: " : "Now: ")
                           + new Date(root.shown.time).toLocaleString(Qt.locale("en_GB"), "d MMM yyyy, hh:mm") : ""
    }

    // CTX: Hides loading and body changes, and carries the note at the start.
    // Used-by: tests/test_view.py::cover
    // Invariant: last child of the root item; it has to paint over the picture, and the test finds it by position
    // (as well as caption, the child before it).
    // The note is its first child for the same reason.
    Rectangle {
        id: cover
        anchors.fill: parent
        color: "black"
        opacity: root.ready ? 0 : 1
        visible: opacity > 0
        Behavior on opacity { enabled: root.fixedTime <= 0; NumberAnimation { duration: 700 } }
        onOpacityChanged: {
            if (opacity === 1 && root.changing) Qt.callLater(root.refresh);
            if (opacity === 0) root.opened = true;
        }

        Text {
            id: note
            anchors.centerIn: parent
            visible: !root.opened && root.fixedTime <= 0
            opacity: 0
            color: "#808080"
            horizontalAlignment: Text.AlignHCenter
            font.pixelSize: Math.max(12, root.height / 54)
            text: "Preparing the view …\nThe first start can take a few seconds."
        }
        // Begins with the first frame on screen: an animation that ran before that would leave nothing to see.
        // The pause lets the finished note reach the screen before the freeze.
        SequentialAnimation {
            id: intro
            NumberAnimation { target: note; property: "opacity"; to: 1; duration: 300 }
            PauseAnimation { duration: 60 }
            ScriptAction { script: root.started = true }
        }
        Connections {
            target: root.started ? null : root.Window.window
            function onFrameSwapped() { if (!root.started && !intro.running) intro.start(); }
        }
        // Without a frame signal the picture must not stay black
        Timer { interval: 3000; running: !root.started; onTriggered: root.started = true }
    }
}
