#version 440
#extension GL_GOOGLE_include_directive : enable
// === CONTEXT ===
// Purpose:     Draw one frame: stars, Sun, planet with rings, moons, and either procedural terrain
//              (surface view) or the textured body (orbit / hover view).
// Decisions:   One fragment shader with ray casting instead of Qt Quick 3D: no extra package on the
//              target, pixel-exact spheres, analytic ring/eclipse shadows, works in the lock screen.
//              Terrain is procedural because global maps have ~1-3 km per pixel, useless on foot.
//              Three passes: heights (bake.frag) and the visible ground (ground.frag) are rendered
//              once per place, this pass adds light, shadows and sky. A single pass cost several times
//              more per redraw for the same picture.
//              textureLod with a computed level, not texture(): automatic derivatives break at the
//              +-180 deg map seam and draw a line there.
// Constraints: ShaderEffect has no uniform arrays, hence moon0..moon6. Integer hashes need
//              GLSL 330 / ES 300 (see build.sh).
// Invariants:  Uniform names equal the QML properties in ui/SolarView.qml. Lengths are planet radii
//              except bodyPos (radii of the viewed body) and terrain (metres).
//              Moon maps: centre = planet-facing side, east to the right.
//              Phobos and the comet are distance fields of measured shapes, not spheres with bumps: the comet's
//              lobes overhang its neck, which no height map can hold.
// Related:     shaders-src/terrain.glsl, bake.frag, ground.frag; package/contents/code/ephemeris.mjs::scene
//              supplies the geometry, its PLANETS table the looks (shine, haze, rings, extra).
// Limitations: Io's vents all erupt at once and all the time; in reality most rest for years.
//              Brightness is staged: night ground, stars and planetshine are lifted above
//              photographic values, otherwise half of every cycle would be a black screen. The setting
//              "Brighter" lifts them further; its faint light from one side is invented, because even
//              light from everywhere leaves the hills flat. The lander is invented as well, its lamp casts no shadows.
// === END CONTEXT ===
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec4 camRight;      // w = tan(vertical fov / 2)
    vec4 camUp;         // w = aspect ratio
    vec4 camFwd;        // w = pixel height of the target
    vec4 sun;           // w = angular radius
    vec4 planetPos;     // w = polar flattening, -1 = there is no globe (comet)
    vec4 planetInfo;    // x spin (rad), y 1 = gas planet, z Sun visibility, w eclipse (1 = none)
    vec4 ringInfo;      // x inner, y outer radius (0 = no rings), z 1 = extraTex holds night lights, w glow of the ground in an eclipse
    vec4 haze;          // rim of a thin atmosphere: colour, w height (0 = none)
    vec4 shine;         // colour of planetshine
    vec4 bodyPos;       // w = view (0 surface, 1 orbit, 2 hover)
    vec4 bodyInfo;      // x terrain type (0 = the planet itself), y planetshine, z Sun height, w 1 = day rhythm
    vec4 axX; vec4 axY; vec4 axZ;           // body axes; axX.w = radius of the viewed body (m),
                                            // axY.w = part of the picture above the ground map,
                                            // axZ.w = radius of the viewed body in planet radii
    vec4 locE; vec4 locN; vec4 locU;        // observer's east, north, up; locE.w = height of the eye (m),
                                            // locN.w 1 = brighter nights, locU.w 1 = lander
    vec4 starX; vec4 starY; vec4 starZ;     // world axes in ICRF
    vec4 live0; vec4 live1; vec4 live2;     // what moves on the viewed body, see ephemeris.mjs::alive
    vec4 moon0; vec4 moon1; vec4 moon2; vec4 moon3; vec4 moon4; vec4 moon5; vec4 moon6;  // w = radius, negative = shadow only
};
layout(binding = 1) uniform sampler2D planetTex;
layout(binding = 2) uniform sampler2D bodyTex;
layout(binding = 3) uniform sampler2D extraTex;     // ring profile or night lights, see PLANETS in ephemeris.mjs
layout(binding = 4) uniform sampler2D moonTex;
layout(binding = 5) uniform sampler2D starTex;
layout(binding = 6) uniform sampler2D heightTex;    // seen from outside: 3D shape of the body, if it has one
layout(binding = 7) uniform sampler2D groundTex;

const float PI = 3.14159265;
float pix;                                           // angular size of a pixel

vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

int terrain() { return int(bodyInfo.x + 0.5); }
// Night in the brighter setting: 0 by day or with the natural setting, 1 at night or when the Sun is eclipsed; up = Sun height
float brighter(float up) { return locN.w*(1.0 - planetInfo.w*smoothstep(-0.12, 0.05, up)); }

#include "terrain.glsl"
// ---------- sky ----------
// CTX: Decodes the star data texture; the picture itself is not meant to be looked at.
// Depends: tools/make_textures.py::best
// Invariant: 256x128 cells, right ascension 0 in the middle, colours 256 texels to the right of the positions.
vec3 stars(vec3 rd) {
    vec3 e = starX.xyz*rd.x + starY.xyz*rd.y + starZ.xyz*rd.z;
    // starTex: 256x128 equirect cells; left half = offset u, offset v, brightness; right half = colour
    vec2 uv = vec2(atan(e.y, e.x)/(2.0*PI) + 0.5, 0.5 - asin(clamp(e.z, -1.0, 1.0))/PI) * vec2(256.0, 128.0);
    ivec2 id = min(ivec2(uv), ivec2(255, 127));
    vec3 s = texelFetch(starTex, id, 0).rgb, col = vec3(0.0);
    if (s.z > 0.0) {
        vec2 w = (vec2(id) + s.xy)/vec2(256.0, 128.0); float ra = (w.x - 0.5)*2.0*PI, de = (0.5 - w.y)*PI;
        float d = length(cross(e, vec3(cos(de)*cos(ra), cos(de)*sin(ra), sin(de))));
        float m = s.z*s.z, r = max(pix, camRight.w/600.0)*(0.75 + 0.9*m);   // same apparent size at any resolution
        col = lin(texelFetch(starTex, id + ivec2(256, 0), 0).rgb) * m * 2.2*exp(-d*d/(r*r));
    }
    // Milky Way: glow along the galactic equator, brighter towards the centre; weaker in a telephoto
    // view, where it would look like fog, and lifted less than the stars in brighter nights for the same reason
    vec3 g = vec3(dot(e, vec3(-0.0549,-0.8734,-0.4838)), dot(e, vec3(0.4941,-0.4448,0.7470)), dot(e, vec3(-0.8677,-0.1981,0.4560)));
    float n = noise3(g*7.0)*0.6 + noise3(g*19.0)*0.3 + noise3(g*43.0)*0.15;
    float band = exp(-pow(g.z/(0.13 + 0.09*sat(g.x)), 2.0))*(0.35 + 0.65*sat(0.5 + 0.5*g.x));
    float dust = smoothstep(0.45, 0.75, n + 0.25*exp(-pow(g.z/0.035, 2.0)));
    return col + vec3(0.030,0.029,0.034)*(1.0 - 0.5*brighter(bodyInfo.z))*clamp(3.0*camRight.w, 0.25, 1.0)*band*(0.3 + n)*(1.0 - 0.75*dust);
}

// CTX: Reads the prefiltered ring profile; the texture layout is a contract with the script that builds it.
// Depends: tools/make_textures.py::rings
// Invariant: 2048 texels wide, 8 rows, row n averaged over 2^n texels.
vec4 ringAt(float r, float width) {                  // width: radial extent covered by a pixel or penumbra
    if (ringInfo.y == 0.0) return vec4(0.0);
    float span = ringInfo.y - ringInfo.x, x = (r - ringInfo.x)/span;
    if (x <= 0.0 || x >= 1.0) return vec4(0.0);
    // Rows of the profile hold the profile averaged over 2^row texels; mipmaps of a one-pixel-high image are unreliable
    float lod = clamp(log2(max(width*2048.0/span, 1.0)), 0.0, 7.0), l0 = floor(lod);
    vec4 t = mix(textureLod(extraTex, vec2(x, (l0 + 0.5)/8.0), 0.0), textureLod(extraTex, vec2(x, (min(l0 + 1.0, 7.0) + 0.5)/8.0), 0.0), lod - l0);
    return vec4(lin(t.rgb/max(t.a, 0.004)), t.a);    // Qt delivers premultiplied alpha
}
// CTX: One light function for planet, rings, moons and the viewed globe, so all of them agree in an eclipse.
// Used-by: shaders-src/view.frag::planet, shaders-src/view.frag::ringRay, shaders-src/view.frag::moonDisc, shaders-src/view.frag::bodyGlobe
// Invariant: the 0.01 below keeps the rings from shadowing themselves; at 0 they turn into noise.
// Sunlight reaching a planet-centred point: planet shadow, optional ring shadow
float lightAt(vec3 p, bool self) {
    float s = 1.0;
    if (!self && planetPos.w >= 0.0) {
        float b = dot(p, sun.xyz);
        if (b < 0.0) { vec3 q = p - b*sun.xyz; q.z /= 1.0 - 0.7*planetPos.w; s = smoothstep(-1.0, 1.0, (length(q) - 1.0)/max(-b*sun.w, 0.002)); }
    }
    if (ringInfo.y > 0.0 && abs(sun.z) > 1e-4) {
        float t = -p.z/sun.z;
        if (t > 0.01) s *= 1.0 - 0.92*ringAt(length((p + t*sun.xyz).xy), 0.002).a;
    }
    return s;
}
float moonShadow(vec3 p, vec4 m) {                   // p, m relative to the camera
    float rad = abs(m.w); if (rad == 0.0) return 1.0;
    vec3 v = m.xyz - p; float b = dot(v, sun.xyz);
    if (b < 0.0) return 1.0;
    return mix(1.0, smoothstep(-1.0, 1.0, (length(v - b*sun.xyz) - rad)/(b*sun.w)), min(1.0, pow(rad/(b*sun.w), 2.0)));
}

// Returns premultiplied colour; t = distance
vec4 planet(vec3 rd, out float t) {
    t = 0.0; if (planetPos.w < 0.0) return vec4(0.0);
    float k = 1.0/(1.0 - planetPos.w);
    vec3 o = -planetPos.xyz*vec3(1.0, 1.0, k), d = rd*vec3(1.0, 1.0, k);
    float dl = length(d); d /= dl;
    float b = dot(o, d); vec3 q = o - b*d; float r = length(q); t = -b/dl;
    float edge = pix*max(-b, 0.05);
    if (b > 0.0) return vec4(0.0);
    // With the Sun behind the planet its air shows the colours of a sunset all around
    vec3 air = mix(haze.rgb, vec3(1.0,0.40,0.14), 0.85*sat(1.0 - planetInfo.w)*step(0.001, haze.w));
    vec4 rim = vec4(0.0);
    if (haze.w > 0.0 && r > 1.0 - 2.0*edge && r < 1.0 + 8.0*haze.w) {
        vec3 m = normalize(q); float lit = smoothstep(-0.20, 0.35, dot(m, sun.xyz)) + 1.5*pow(sat(dot(rd, sun.xyz)), 40.0);
        float a = 0.75*exp(-max(r - 1.0, 0.0)/haze.w); rim = vec4(air*lit*a, 0.6*a*sat(lit));
    }
    if (r > 1.0 + edge) return rim;
    float hh = sqrt(max(1.0 - r*r, 0.0)); t = (-b - hh)/dl;
    vec3 u = o + (-b - hh)*d, p = u/vec3(1.0, 1.0, k), n = normalize(u*vec3(1.0, 1.0, k));
    float lon = atan(u.y, u.x) - planetInfo.x, lat = asin(clamp(u.z/length(u), -1.0, 1.0));
    float mu = max(dot(n, -rd), 0.0);
    vec2 uv = vec2(fract(lon/(2.0*PI) + 0.5), 0.5 - lat/PI);
    float footprint = pix*t/max(mu, 0.25);
    float dt = 1.0 - smoothstep(0.0002, 0.004, footprint); bool gas = planetInfo.y > 0.5;
    if (dt > 0.0 && gas) {                                  // close-up: stir the map so clouds do not look like a blurred photo
        vec3 w = vec3(cos(lon)*cos(lat), sin(lon)*cos(lat), sin(lat)*3.0)*40.0;
        uv += dt*vec2(noise3(w) - 0.5, 0.35*(noise3(w + 9.0) - 0.5))*0.004 + dt*vec2(noise3(w*3.7) - 0.5, 0.3*(noise3(w*3.7 + 5.0) - 0.5))*0.0016;
    }
    vec3 c = lin(textureLod(planetTex, uv, log2(max(footprint*float(textureSize(planetTex, 0).x)/(2.0*PI), 1.0))).rgb);
    if (dt > 0.0 && ringInfo.z < 0.5) { vec3 w = vec3(cos(lon)*cos(lat), sin(lon)*cos(lat), sin(lat)*(gas ? 4.0 : 1.0)); c *= 1.0 + dt*0.35*(0.55*noise3(w*170.0) + 0.3*noise3(w*430.0) + 0.15*noise3(w*1100.0) - 0.5); }
    float ndl = dot(n, sun.xyz);
    float l = pow(sat((ndl + 0.02)/1.02), 0.85) * lightAt(p, true) * mix(gas ? 0.62 : 0.92, 1.0, pow(mu, 0.45));
    vec3 pc = p + planetPos.xyz;
    l *= moonShadow(pc, moon0)*moonShadow(pc, moon1)*moonShadow(pc, moon2)*moonShadow(pc, moon3)*moonShadow(pc, moon4)*moonShadow(pc, moon5)*moonShadow(pc, moon6);
    c = c*l*1.25 + c*(0.0013 + (terrain() == 0 ? 0.012*locN.w : 0.0));        // in a moon's sky it stays natural
    if (ringInfo.z > 0.5) c += 0.55*lin(textureLod(extraTex, uv, log2(max(footprint*float(textureSize(extraTex, 0).x)/(2.0*PI), 1.0))).rgb)*smoothstep(0.02, -0.12, ndl);
    if (haze.w > 0.0) c = mix(c, haze.rgb*smoothstep(-0.12, 0.5, ndl)*lightAt(p, true), 0.65*pow(1.0 - mu, 3.0));
    // Sun behind the planet: refracted light glows along the limb
    float back = pow(sat(dot(rd, sun.xyz)), 24.0);
    c += vec3(1.0,0.45,0.18)*back*0.8*exp(-(1.0 - r)*140.0) * sat(1.0 - planetInfo.w);
    return mix(rim, vec4(c, 1.0), smoothstep(-edge, edge, 1.0 - r));
}
vec4 ringRay(vec3 rd, out float t) {
    t = -1.0;
    if (ringInfo.y == 0.0 || abs(rd.z) < 1e-7) return vec4(0.0);
    t = planetPos.z/rd.z;
    if (t <= 0.0) return vec4(0.0);
    vec3 p = rd*t - planetPos.xyz; float r = length(p.xy);
    // foreshortening: the pixel footprint is stretched by the grazing angle along the view direction only
    vec4 g = ringAt(r, pix*t*mix(1.0, 1.0/max(abs(rd.z), 0.01), pow(abs(dot(normalize(rd.xy), p.xy/r)), 2.0)));
    if (g.a <= 0.0) return g;
    bool lit = (-planetPos.z)*sun.z > 0.0;           // camera on the sunlit side?
    float b = lit ? 0.95 : 0.55*(1.0 - g.a) + 0.05;  // unlit side: only light leaking through thin parts
    return vec4(g.rgb*b*sqrt(sat(abs(sun.z)*4.0 + 0.25))*lightAt(p, false), 1.0)*g.a;
}
// Seen from their own plane (all regular moons except Iapetus) the rings are thinner than a pixel:
// average several rays across it, otherwise the line breaks up into dots.
vec4 rings(vec3 rd, out float t) {
    if (ringInfo.y > 0.0 && abs(rd.z) < 40.0*pix) {
        vec4 a = vec4(0.0); float ti; t = -1.0;
        for (int i = 0; i < 12; i++) {
            vec4 c = ringRay(rd + vec3(0, 0, pix*((float(i) + 0.5)/12.0 - 0.5)*1.6), ti);
            a += c/12.0; if (c.a > 0.0) t = ti;
        }
        return a;
    }
    return ringRay(rd, t);
}
vec4 moonDisc(vec3 rd, vec4 m, int slot, out float t) {
    t = dot(m.xyz, rd);
    if (m.w <= 0.0 || t < 0.0) return vec4(0.0);
    vec3 q = t*rd - m.xyz; float r = length(q)/m.w, edge = pix*t/m.w;
    if (r > 1.0 + edge) return vec4(0.0);
    vec3 n = q/m.w - rd*sqrt(max(1.0 - r*r, 0.0));
    vec3 pc = m.xyz - planetPos.xyz, x = normalize(-pc), y = normalize(cross(vec3(0,0,1), x)), z = cross(x, y);
    vec2 uv = vec2(atan(dot(n, y), dot(n, x))/(2.0*PI) + 0.5, 0.5 - asin(clamp(dot(n, z), -1.0, 1.0))/PI);
    float lod = clamp(log2(edge*512.0/(2.0*PI)), 0.0, 3.0), pad = 0.5*exp2(lod)/256.0;
    uv.y = (float(slot) + clamp(uv.y, pad, 1.0 - pad))/8.0;
    vec3 c = lin(textureLod(moonTex, uv, lod).rgb);
    float l = pow(sat(dot(n, sun.xyz)), 0.7)*lightAt(pc + n*m.w, false);
    return vec4(c*l*1.3 + c*0.004, 1.0)*smoothstep(-edge, edge, 1.0 - r);
}
void under(inout vec4 acc, vec4 c) { acc += (1.0 - acc.a)*c; }

// The seven moons, either nearer or farther than distance tp
void moonLayer(inout vec4 acc, vec3 rd, float tp, bool nearer) {
    float t; vec4 c;
    #define M(i) c = moonDisc(rd, moon##i, i, t); if (c.a > 0.0 && (t < tp) == nearer) under(acc, c);
    M(0) M(1) M(2) M(3) M(4) M(5) M(6)
}
// The disc belongs to the sky, behind planet and moons; the glare arises in the eye, in front of everything
vec4 sunDisc(vec3 rd) {
    float d = acos(clamp(dot(rd, sun.xyz), -1.0, 1.0)), r = max(sun.w, 1.2*pix);
    return vec4(6.0,5.76,5.4,1.0)*smoothstep(r + pix, r - pix, d);
}
vec3 sunGlow(vec3 rd) {
    float d = acos(clamp(dot(rd, sun.xyz), -1.0, 1.0));
    vec2 s = vec2(dot(rd, camRight.xyz) - dot(sun.xyz, camRight.xyz), dot(rd, camUp.xyz) - dot(sun.xyz, camUp.xyz));
    float a = atan(s.y, s.x), rays = 0.6 + 0.4*pow(abs(cos(3.0*a + 0.4)), 18.0);
    float k = camRight.w;                            // glare scales with the field of view, as in a lens
    return vec3(1.0,0.96,0.90)*(0.9*exp(-d/(0.022*k)) + rays*0.055*exp(-d/(0.16*k)) + 0.003*exp(-d/(0.7*k)));
}
vec3 sky(vec3 rd, float starLevel) {
    vec4 acc = vec4(0.0); float tp, tr;
    vec4 pl = planet(rd, tp), rg = rings(rd, tr);
    float split = pl.a > 0.0 ? tp : length(planetPos.xyz);
    moonLayer(acc, rd, split, true);
    if (tr > 0.0 && tr < split) under(acc, rg);
    under(acc, pl);
    if (tr >= split) under(acc, rg);
    moonLayer(acc, rd, split, false);
    under(acc, sunDisc(rd));
    if (acc.a < 0.999) under(acc, vec4(stars(rd)*starLevel, 1.0));
    return acc.rgb;
}

// ---------- orbit / hover: the body itself, in units of its own radius ----------
vec4 bodyGlobe(vec3 rd, float shineLevel) {
    float t = dot(bodyPos.xyz, rd); vec3 q = t*rd - bodyPos.xyz; float r = length(q);
    int T = terrain(); vec4 halo = vec4(0.0);
    float edge = pix*max(t, 0.02);
    if (T == 5 && t > 0.0 && r > 1.0 - 2.0*edge) {              // Titan's haze seen edge-on, with the detached blue layer
        vec3 n = q/r; float l = smoothstep(-0.25, 0.35, dot(n, sun.xyz)) + 0.6*pow(sat(dot(rd, sun.xyz)), 8.0);
        float a = exp(-max(r - 1.0, 0.0)/0.022), b = exp(-pow((r - 1.115)/0.012, 2.0))*0.22;
        halo = vec4((vec3(0.80,0.42,0.12)*a + vec3(0.35,0.42,0.75)*b)*l, sat(a));
    }
    if (t < 0.0 || r > 1.0 + edge) return halo;
    float hh = sqrt(max(1.0 - r*r, 0.0)), d = t - hh;
    vec3 n = q - rd*hh, b = vec3(dot(n, axX.xyz), dot(n, axY.xyz), dot(n, axZ.xyz));
    float mu = max(dot(n, -rd), 0.02), foot = pix*d/max(mu, 0.2);
    vec2 uv = vec2(atan(b.y, b.x)/(2.0*PI) + 0.5, 0.5 - asin(clamp(b.z, -1.0, 1.0))/PI);
    vec3 c = lin(textureLod(bodyTex, uv, log2(max(foot*float(textureSize(bodyTex, 0).x)/(2.0*PI), 1.0))).rgb);
    // Relief below the map's resolution, faded in only where pixels are fine enough to show it
    float rough = T == 2 || T == 6 || T == 11 || T == 13 ? 0.28 : T == 5 ? 0.0 : T >= 9 ? 0.5 : 0.8;
    vec3 g = vec3(0.0); float f = 90.0, amp = 0.16*rough, tone = 0.0;
    for (int i = 0; i < 6 && rough > 0.0; i++) {
        float k = 1.0 - smoothstep(0.15, 0.5, foot*f); if (k <= 0.0) break;
        vec3 p = b*f + float(i)*7.0; float n0 = noise3(p);
        g += amp*k*(vec3(noise3(p + vec3(0.35,0,0)), noise3(p + vec3(0,0.35,0)), noise3(p + vec3(0,0,0.35))) - n0)/0.35;
        tone += amp*k*(n0 - 0.5); f *= 2.1; amp *= 0.86;
    }
    g -= b*dot(g, b);
    vec3 nn = normalize(n - (axX.xyz*g.x + axY.xyz*g.y + axZ.xyz*g.z)*1.5);
    c *= 1.0 + tone;
    float ndl = dot(n, sun.xyz);
    float l = pow(sat(dot(nn, sun.xyz)), 0.75)*smoothstep(-0.02, 0.08, ndl);
    // Shadow of the planet, point by point: its curved edge crosses the moon during an eclipse
    float free = lightAt((bodyPos.xyz + n)*axZ.w - planetPos.xyz, false); l *= free;
    vec3 pd = normalize(planetPos.xyz);
    vec3 red = vec3(0.95,0.26,0.07)*0.14*ringInfo.w*(1.0 - free)*sat(dot(nn, sun.xyz));
    vec3 col = c*(1.35*l + red + shine.rgb*shineLevel*sat(dot(nn, pd)) + 0.0014 + 0.012*locN.w);
    if (T == 5) {
        float haze = 1.0 - exp(-(bodyInfo.w > 0.5 ? 0.45 : 1.5)/max(mu, 0.12));
        float hl = smoothstep(-0.22, 0.9, ndl)*1.05 + 0.25*pow(sat(dot(rd, sun.xyz)), 8.0)*(1.0 - mu);
        col = mix(c*2.2*l, vec3(0.80,0.44,0.13)*(hl*planetInfo.w + 0.03*locN.w), haze);
    }
    float cov = smoothstep(-edge, edge, 1.0 - r);
    return mix(halo, vec4(col, 1.0), cov);
}

// ---------- bodies that are no globes ----------
bool shaped() { return terrain() == 17 || terrain() == 18; }
// CTX: Distance to the surface at b (body axes, body radii), from slices of a cube of 2.6 radii, 128 x 128 x 128.
// Depends: tools/make_textures.py::shape
// Invariant: high and low byte are filtered separately, which is exact because filtering is linear.
float slice(float k, vec2 c) {
    vec2 v = textureLod(heightTex, (vec2(mod(k, 12.0), floor(k/12.0))*128.0 + c + 0.5)/vec2(1536.0, 1408.0), 0.0).rg;
    return (v.r*65280.0 + v.g*255.0)/65535.0*0.5 - 0.25;
}
float shapeAt(vec3 b) {
    vec3 q = (b/1.3*0.5 + 0.5)*128.0 - 0.5, c = clamp(q, 0.0, 127.0); float k = floor(c.z);
    return mix(slice(k, c.xy), slice(min(k + 1.0, 127.0), c.xy), c.z - k) + length(q - c)*2.6/128.0;
}
vec3 toBody(vec3 v) { return vec3(dot(v, axX.xyz), dot(v, axY.xyz), dot(v, axZ.xyz)); }
// t = distance of the surface, far away where the ray misses
vec4 shapeGlobe(vec3 rd, float shineLevel, out float t) {
    t = 1e6;
    vec3 o = -toBody(bodyPos.xyz), d = toBody(rd), s = toBody(sun.xyz);
    float m = -dot(o, d), h = 1.69 - dot(o, o) + m*m; if (h < 0.0 || m < 0.0) return vec4(0.0);
    float a = max(m - sqrt(h), 0.0), b = m + sqrt(h), near = 1e6, at = a, x;
    for (int i = 0; i < 120 && a < b; i++) {
        x = shapeAt(o + d*a); float r = x/(pix*a);
        if (r < near) { near = r; at = a; }
        if (r < 0.25) break;
        a += max(x*0.9, 0.3*pix*a);
    }
    float cov = 1.0 - smoothstep(0.25, 1.0, near); if (cov <= 0.0) return vec4(0.0);
    t = at; vec3 p = o + d*at; const vec2 e = vec2(0.016, 0.0);
    vec3 g = vec3(shapeAt(p + e.xyy) - shapeAt(p - e.xyy), shapeAt(p + e.yxy) - shapeAt(p - e.yxy), shapeAt(p + e.yyx) - shapeAt(p - e.yyx));
    vec3 n = normalize(g), u = normalize(p), k = vec3(0.0); float foot = pix*at/max(dot(n, -d), 0.25), f = 34.0, amp = 0.13, tone = 0.0;
    for (int i = 0; i < 6; i++) {                    // relief below the resolution of the model
        float w = 1.0 - smoothstep(0.15, 0.5, foot*f); if (w <= 0.0) break;
        vec3 q = p*f + float(i)*7.0; float n0 = noise3(q);
        k += amp*w*(vec3(noise3(q + vec3(0.35,0,0)), noise3(q + vec3(0,0.35,0)), noise3(q + vec3(0,0,0.35))) - n0)/0.35;
        tone += amp*w*(n0 - 0.5); f *= 2.1; amp *= 0.86;
    }
    vec3 nn = normalize(n - (k - n*dot(k, n))*1.4);
    vec2 uv = vec2(atan(u.y, u.x)/(2.0*PI) + 0.5, 0.5 - asin(clamp(u.z, -1.0, 1.0))/PI);
    vec3 c = lin(textureLod(bodyTex, uv, log2(max(foot*float(textureSize(bodyTex, 0).x)/(2.0*PI), 1.0))).rgb)*(1.0 + tone)*(terrain() == 17 ? 1.5 : 1.25);
    float sh = smoothstep(-0.02, 0.06, dot(n, s));
    if (sh > 0.0) for (float q = 0.03, i = 0.0; i < 28.0 && q < 2.4; i++) {
        float y = shapeAt(p + n*0.012 + s*q); sh = min(sh, sat(0.5 + 22.0*y/q)); if (sh <= 0.0) break;
        q += clamp(y, 0.025, 0.24);
    }
    float l = pow(sat(dot(nn, s)), 0.8)*sh;
    l *= lightAt((bodyPos.xyz + axX.xyz*p.x + axY.xyz*p.y + axZ.xyz*p.z)*axZ.w - planetPos.xyz, false);
    float gas = terrain() == 18 ? 0.018*live0.x : 0.0;                                       // glowing gas brightens the night side
    vec3 pl = planetPos.w < 0.0 ? vec3(0.0) : toBody(normalize(planetPos.xyz));
    return vec4(c*(1.35*l + shine.rgb*shineLevel*sat(dot(nn, pl)) + gas*(0.6 + 0.4*dot(nn, s)) + 0.004 + 0.012*locN.w), 1.0)*cov;
}
// Gas and dust of an active comet: a glow around the nucleus, longer away from the Sun, and jets from the sunlit side
vec3 coma(vec3 rd, float tMax) {
    vec3 P = bodyPos.xyz; float t = clamp(dot(P, rd), 0.0, tMax); vec3 q = rd*t - P;
    float away = sat(-dot(normalize(q), sun.xyz)), r = length(q);
    float sum = (0.007 + 0.010*away*away)/(r*r + 0.25)*(tMax < 1e5 ? 0.35 : 1.0);
    for (int i = 0; i < 22; i++) {
        float z = 1.0 - 2.0*(float(i) + 0.5)/22.0, a = 2.39996*float(i) + 0.7, w = sqrt(1.0 - z*z);
        vec3 D = axX.xyz*w*cos(a) + axY.xyz*w*sin(a) + axZ.xyz*z; float lit = smoothstep(-0.10, 0.45, dot(D, sun.xyz)); if (lit <= 0.0) continue;
        vec3 B = P + 0.30*D; float c = dot(rd, D), d = -dot(rd, B), e = -dot(D, B);
        float s = max((e - c*d)/max(1.0 - c*c, 0.02), 0.0); t = dot(rd, B + s*D);
        if (t <= 0.0 || t > tMax) continue;
        w = 0.030 + 0.085*s; float x = length(rd*t - B - s*D)/w;
        sum += lit*0.0048*(0.25 + 1.5*h1(ivec3(i, 9, 4)))/w*exp(-x*x - s/1.1);
    }
    return vec3(0.92,0.95,1.0)*sum*live0.x*(1.0 + 1.2*pow(sat(dot(rd, sun.xyz)), 6.0));
}

// ---------- living worlds: plumes, geysers, dust devils ----------
// Sunlight at a point p above the viewed body (from its centre, in its radii): not in its own shadow, not in the planet's
float aboveShadow(vec3 p) { float b = dot(p, sun.xyz); return b > 0.0 ? 1.0 : smoothstep(0.99, 1.01, length(p - b*sun.xyz)); }
float lightAbove(vec3 p) { return aboveShadow(p)*lightAt((bodyPos.xyz + p)*axZ.w - planetPos.xyz, false); }
// Distance to the globe along the ray, or far away
float globeHit(vec3 rd) {
    float t = dot(bodyPos.xyz, rd), h = 1.0 - dot(bodyPos.xyz, bodyPos.xyz) + t*t;
    return bodyPos.w > 0.5 && t > 0.0 && h > 0.0 ? t - sqrt(h) : 1e6;
}
// Vents of Io: east longitude, latitude (deg), height (km), strength. Places: IAU names; heights: Voyager, Galileo, Cassini
const vec4 VENT[8] = vec4[8](
    vec4(206.1, -1.5, 100.0, 1.0),   // Prometheus
    vec4(104.7, -18.7, 300.0, 0.7),  // Pele
    vec4(245.3, 24.5, 95.0, 0.8),    // Amirani
    vec4(57.4, 18.2, 200.0, 0.6),    // Loki
    vec4(150.3, -29.3, 110.0, 0.8),  // Marduk
    vec4(186.0, 18.0, 90.0, 0.8),    // Zamama
    vec4(304.0, -45.0, 90.0, 0.7),   // Masubi
    vec4(237.0, 63.0, 385.0, 0.4));  // Tvashtar
// CTX: Ballistic fountain. Everything thrown out at one speed stays below the parabola H - x^2/4H and piles up
// along it, which gives the umbrella; streaks run outwards in the time a particle needs for its flight.
// Depends: package/contents/code/ephemeris.mjs::alive (live0.x = flights since the start)
vec4 plumeAt(vec3 rd, vec3 v, float H, float strength, float tMax) {
    vec3 c = bodyPos.xyz + v*(1.0 + 0.4*H); float t0 = dot(c, rd), R = 2.05*H, m = R*R - dot(c, c) + t0*t0;
    if (m <= 0.0) return vec4(0.0);
    float half_ = sqrt(m), a = max(t0 - half_, 0.0), b = min(t0 + half_, tMax); if (b <= a) return vec4(0.0);
    vec3 x = normalize(cross(v, vec3(0.31, 0.17, 0.93))), y = cross(v, x); const int N = 30;
    float ds = (b - a)/float(N), tau = 0.0;
    for (int i = 0; i < N; i++) {
        vec3 q = rd*(a + (float(i) + 0.3 + 0.4*h1(ivec3(gl_FragCoord.xy, 11)))*ds) - bodyPos.xyz;
        float z = (length(q) - 1.0)/H, u = length(q - v*dot(q, v))/H, e = 1.0 - 0.25*u*u - z;   // e = depth below the canopy
        if (z < 0.0 || e < 0.0) continue;
        vec2 az = vec2(dot(q, x), dot(q, y))/(H*max(u, 0.05));
        float streak = pow(noise3(vec3(az*7.0, 1.4*(u + z) - 2.0*live0.x)), 1.5)*1.7 + 0.25;
        tau += ds/H*aboveShadow(q)*(1.3*smoothstep(0.0, 0.06, e)*exp(-e*e/0.012)*streak*smoothstep(0.0, 0.5, z + 0.12) + 0.10*streak*exp(-1.5*e) + 1.8*exp(-u*u/(0.003 + 0.012*z))*(1.0 - 0.6*z));
    }
    if (tau <= 0.0) return vec4(0.0);
    float fwd = pow(sat(dot(rd, sun.xyz)), 4.0), k = 1.0 - exp(-0.30*strength*tau);
    float l = lightAt((bodyPos.xyz + v*(1.0 + 0.75*H))*axZ.w - planetPos.xyz, false)*(0.50 + 1.6*fwd);
    return vec4(vec3(0.66, 0.80, 1.0)*l*k, 0.25*k*l);
}
vec4 ioPlumes(vec3 rd) {
    vec4 acc = vec4(0.0);
    if (bodyPos.w < 0.5) {                           // no known vent is in view from the landing sites: an invented one behind the horizon
        vec3 f = normalize(camFwd.xyz - locU.xyz*dot(camFwd.xyz, locU.xyz)), v = normalize(f - 0.62*camRight.w*camUp.w*camRight.xyz);
        return plumeAt(rd, cos(0.20)*locU.xyz + sin(0.20)*v, 0.055, 1.0, 1e6);
    }
    float tMax = globeHit(rd);
    for (int i = 0; i < 8; i++) {
        vec2 a = radians(VENT[i].xy);
        vec4 c = plumeAt(rd, axX.xyz*cos(a.x)*cos(a.y) + axY.xyz*sin(a.x)*cos(a.y) + axZ.xyz*sin(a.y), VENT[i].z/1821.6, VENT[i].w, tMax);
        acc += (1.0 - acc.a)*c;
    }
    return acc;
}
// Geysers of Enceladus: jets along four parallel fractures at the south pole, inside a wide veil. Their ice grains
// scatter light forwards, so they are faint with the Sun behind you and shine against it.
vec3 geysers(vec3 rd) {
    float tMax = globeHit(rd), sum = 0.0;
    for (int i = 0; i < 13; i++) {
        vec2 g = vec2((float(i % 4) - 1.5)*0.139, (float(i / 4) - 1.0)*0.19 + 0.05*sin(float(i)*2.4));   // 35 km apart, 130 km long
        if (i == 12) g = vec2(0.0);
        vec3 b = normalize(axX.xyz*(0.77*g.x - 0.64*g.y) + axY.xyz*(0.64*g.x + 0.77*g.y) - axZ.xyz);
        vec3 D = normalize(b + 0.16*vec3(sin(float(i)*5.1), sin(float(i)*3.7 + 1.0), 0.0)*(i == 12 ? 0.0 : 1.0)), P = bodyPos.xyz + b;
        float c = dot(rd, D), d = -dot(rd, P), e = -dot(D, P), den = max(1.0 - c*c, 0.02);
        float s = max((e - c*d)/den, 0.0), t = dot(rd, P + s*D);
        if (t <= 0.0 || t > tMax) continue;
        float w = i == 12 ? 0.16 + 0.42*s : 0.010 + 0.075*s, q = length(rd*t - P - s*D)/w;
        float power = i == 12 ? 0.085 : 0.006 + 0.010*h1(ivec3(i, 3, 8));
        sum += power/w*exp(-q*q - s/(i == 12 ? 0.95 : 0.55))*lightAbove(b + s*D);
    }
    float fwd = sat(0.5 + 0.5*dot(rd, sun.xyz));
    return vec3(0.80,0.90,1.0)*sum*live0.x*(0.10 + 1.5*pow(fwd, 5.0));
}
// Dust devil m: east, north (m from the observer), radius (m), strength. l = light, far = distance of the ground (m, < 0 = sky)
void dustDevil(inout vec3 c, vec3 d, vec4 m, float far, vec3 s, float l) {
    float dist = length(m.xy); if (m.w <= 0.0) return;
    vec2 to = m.xy/dist; float toward = dot(d.xy, to); if (toward <= 0.0) return;
    float t = dist/toward; if (far > 0.0 && far < dist) return;
    float base = baked(heightTex, m.xy, axX.w), H = m.z*9.0, z = (eyeHeight(heightTex, axX.w, locE.w) + d.z*t - base)/H;
    if (z < -0.02 || z > 1.0) return;
    float x = (d.x*to.y - d.y*to.x)*t/m.z - 2.2*z*z - 0.35*sin(5.0*z + m.x*0.002);         // leans with the wind
    float w = 0.40 + 1.1*z, q = x/w; if (abs(q) > 1.6) return;
    float n = noise3(vec3(q*2.2, z*9.0 - 0.0008*(m.x + m.y), m.x*0.004));
    float a = m.w*exp(-1.8*q*q)*(0.45 + 0.9*n)*smoothstep(-0.02, 0.03, z)*(1.0 - smoothstep(0.35, 1.0, z));
    a += m.w*0.5*exp(-pow(x/1.5, 2.0) - z*z*180.0);                                          // skirt of raised dust
    vec3 dust = vec3(0.86,0.56,0.36)*l*(0.80 + 0.45*pow(sat(dot(d, s)), 3.0) - 0.25*q*sign(dot(vec2(to.y, -to.x), s.xy)));
    c = mix(c, dust, sat(a)*0.75*exp(-t/24000.0));
}

// ---------- surface view ----------
vec4 groundAt(vec2 uv) {
    return uv.y < axY.w ? vec4(0.0, 0.0, -1.0, 0.0) : textureLod(groundTex, vec2(uv.x, (uv.y - axY.w)/(1.0 - axY.w)), 0.0);
}
// Share of the Sun not hidden by hills: look up the ground at the Sun's place in the picture.
float sunAboveHills() {
    float z = dot(sun.xyz, camFwd.xyz); if (z <= 0.0) return 1.0;
    vec2 q = vec2(dot(sun.xyz, camRight.xyz)/camUp.w, -dot(sun.xyz, camUp.xyz))/(z*camRight.w)*0.5 + 0.5;
    if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 1.0;
    float v = 0.0;
    for (int i = -2; i <= 2; i++) v += groundAt(q + vec2(0.0, float(i)*0.0012)).z < 0.0 ? 0.2 : 0.0;
    return v;
}
// Dusty Martian sky for a view direction d and Sun direction s (both local). The dust scatters blue
// light forward, hence the blue glow around a low Sun; the rest of the sky is butterscotch.
vec3 marsSky(vec3 d, vec3 s) {
    float up = sqrt(sat(d.z)), day = smoothstep(-0.20, 0.30, s.z), low = 1.0 - smoothstep(0.0, 0.45, s.z);
    float g = acos(clamp(dot(d, s), -1.0, 1.0));
    vec3 c = mix(vec3(0.62,0.42,0.26), vec3(0.34,0.22,0.15), up)*day*(0.55 + 0.45*exp(-g/0.9));
    c += mix(vec3(0.50,0.40,0.30), vec3(0.16,0.42,0.80), low)*exp(-g/mix(0.30, 0.24, low))*smoothstep(-0.16, 0.06, s.z)*0.85;
    c.r *= 1.0 - 0.45*low*exp(-g/0.35);
    return c;
}
void devils(inout vec3 c, vec3 d, float far, vec3 s) {
    if (live0.w + live1.w + live2.w <= 0.0) return;
    float l = smoothstep(-0.05, 0.5, s.z);
    dustDevil(c, d, live0, far, s, l); dustDevil(c, d, live1, far, s, l); dustDevil(c, d, live2, far, s, l);
}
// ---------- lander ----------
vec3 local(vec3 v) { return vec3(dot(v, locE.xyz), dot(v, locN.xyz), dot(v, locU.xyz)); }
// CTX: Where the lander stands, in metres from the eye: on the ground seen at a fixed spot of the picture.
// Rejected: a fixed distance - on flat ground that lies below the edge of the picture.
vec3 landerFoot() {
    vec2 spot = vec2(0.69, 0.86); if (groundAt(spot).z < 0.0) spot.y = 0.94;                    // the comet's horizon is lower
    vec2 q = (spot*2.0 - 1.0)*vec2(camUp.w, -1.0)*camRight.w;
    return local(normalize(camFwd.xyz + q.x*camRight.xyz + q.y*camUp.xyz))*groundAt(spot).z;
}
// Metres per unit of its shape: smaller where the ground is close, or it would tower over the comet's boulders
float landerSize(vec3 foot) { return min(length(foot)/60.0, 1.0); }
const vec3 LAMP = vec3(0.0, 0.0, 5.2), LAMP_COLOUR = vec3(1.0, 0.72, 0.38);
float rod(vec3 p, vec3 a, vec3 b, float r) { p -= a; b -= a; return length(p - b*sat(dot(p, b)/dot(b, b))) - r; }
// Distance to the lander, p from its foot, all in its own units; thin = least radius, so that rods do not break up far away
float landerAt(vec3 p, float thin) {
    p.xy = vec2(0.88*p.x - 0.47*p.y, 0.47*p.x + 0.88*p.y); vec3 a = vec3(abs(p.xy), p.z);
    float y = length(max(abs(p - vec3(0.0, 0.0, 2.0)) - vec3(1.0, 1.0, 0.5), 0.0)) - 0.2;      // body
    y = min(y, rod(a, vec3(1.0, 1.0, 2.0), vec3(2.3, 2.3, -0.6), max(0.10, thin)));            // legs, a little into the ground
    return min(y, rod(p, vec3(0.0, 0.0, 2.5), LAMP, max(0.07, thin)));                         // mast
}
// Along a ray from o (seen from its foot): distance, or -1 for a miss
float landerHit(vec3 o, vec3 d, float thin) {
    vec3 m = o - vec3(0.0, 0.0, 2.4); float b = dot(m, d), h = b*b - dot(m, m) + 14.0; if (h < 0.0 || b > sqrt(h)) return -1.0;
    float t = max(-b - sqrt(h), 0.0), end = -b + sqrt(h);
    for (int i = 0; i < 48 && t < end; i++) { float y = landerAt(o + d*t, thin); if (y < 0.02) return t; t += y; }
    return -1.0;
}
// Puts the lander and the glow of its lamp into the picture; t = distance of the ground, < 0 = sky
vec3 lander(vec3 c, vec3 rd, float t) {
    vec3 d = local(rd), s = local(sun.xyz), F = landerFoot(); float size = landerSize(F); F /= size; t /= size;
    vec3 L = F + LAMP; float D = length(L), thin = 0.6*pix*D;
    float on = 1.0 - planetInfo.w*smoothstep(-0.10, 0.0, s.z), hit = landerHit(-F, d, thin);
    if (hit > 0.0 && (t < 0.0 || hit < t)) {
        vec3 p = d*hit - F; vec2 e = vec2(0.05, 0.0); float y = landerAt(p, thin);
        vec3 n = normalize(vec3(landerAt(p + e.xyy, thin), landerAt(p + e.yxy, thin), landerAt(p + e.yyx, thin)) - y);
        vec3 alb = p.z > 1.2 && p.z < 2.75 && length(p.xy) < 1.75 ? vec3(0.62,0.42,0.16) : vec3(0.45), v = LAMP - p;
        float l = sat(dot(n, s))*planetInfo.z*(landerHit(p + n*0.1, s, 0.0) < 0.0 ? 1.0 : 0.0);
        c = alb*(1.3*l + 0.004 + (0.10 + 0.10*n.z)*smoothstep(-0.05, 0.3, s.z) + 0.03*brighter(s.z) + LAMP_COLOUR*on*0.9*sat(dot(n, normalize(v)) + 0.15));
    }
    if (t > 0.0 && t < D*0.9) return c;
    float a = length(cross(d, L/D)), u = max(pix, camRight.w/600.0);
    return mix(c, vec3(0.8), exp(-a*a/(4.0*u*u))*(1.0 - on)) + LAMP_COLOUR*on*(3.0*exp(-a*a/(5.0*u*u)) + 0.10*exp(-a/(14.0*u)));
}
vec3 surface(vec3 rd, float starLevel, float shineLevel) {
    vec3 d = local(rd), s = local(sun.xyz);
    vec3 pd = normalize(planetPos.xyz), pl = vec3(dot(pd, locE.xyz), dot(pd, locN.xyz), dot(pd, locU.xyz));
    float up = brighter(s.z);
    bool titan = terrain() == 5; float vis = planetInfo.z, ecl = planetInfo.w;

    vec4 G = groundAt(qt_TexCoord0); float t = G.z;

    float hazeDay = smoothstep(-0.30, 0.5, s.z)*ecl;
    vec3 haze = vec3(0.86,0.47,0.15)*(0.85*hazeDay + 0.012 + 0.020*up) * (1.0 + 0.7*pow(sat(dot(d, s)), 5.0)) * mix(1.12, 0.75, sat(d.z*2.0));
    float glare = titan || vis <= 0.0 ? 0.0 : vis*sunAboveHills();
    bool mars = terrain() == 10;
    if (t < 0.0) {
        vec3 c = sky(rd, starLevel);
        if (mars) {
            c = c*exp(-mix(0.35, 0.12, up)/max(d.z + 0.05, 0.05)) + marsSky(d, s);
            devils(c, d, t, s);
            return c + sunGlow(rd)*glare*mix(vec3(0.55,0.75,1.0), vec3(1.0), sat(s.z*3.0))*0.7;
        }
        if (terrain() == 1) { vec4 p = ioPlumes(rd); c = c*(1.0 - p.a) + p.rgb; }
        c += sunGlow(rd)*glare;
        if (terrain() == 18) c += vec3(0.85,0.93,1.0)*0.006*live0.x*(1.0 + 3.0*pow(sat(dot(rd, sun.xyz)), 3.0));      // inside the comet's gas
        if (titan) c = c*(bodyInfo.w > 0.5 ? 0.30 : 0.0) + haze;    // real haze is opaque; thinned only in day rhythm
        return c;
    }
    vec3 foot = locU.w > 0.5 ? landerFoot() : vec3(1.0); float size = landerSize(foot);
    uint k = uint(G.w); vec3 alb = vec3(k & 255u, k >> 8u & 255u, k >> 16u)/255.0; alb *= alb;
    vec3 n = vec3(G.xy, sqrt(max(1.0 - dot(G.xy, G.xy), 0.0)));

    float sh = 1.0;
    if (s.z > -0.02 && vis > 0.0 && dot(n, s) > 0.0 && !titan) {
        vec2 p = d.xy*t; vec3 o = vec3(p, baked(heightTex, p, axX.w) + 0.5 + 0.0008*t);
        float q = 1.5 + t*0.003;
        for (int i = 0; i < 260; i++) {
            vec3 a = o + s*q; float k = a.z - baked(heightTex, a.xy, axX.w);
            sh = min(sh, 0.5 + 90.0*k/q); if (sh < 0.0) break;
            q += clamp(k*0.6, 1.0 + q*0.022, 700.0 + q*0.022); if (q > 45000.0) break;
        }
        sh = smoothstep(0.0, 1.0, sat(sh));
        if (locU.w > 0.5 && landerHit((d*t - foot)/size + vec3(0.0, 0.0, 0.05), s, 0.0) >= 0.0) sh = 0.0;
    }
    // Rough, dusty ground: flatter than Lambert, so a high Sun does not wash out into a disc
    float l = pow(sat(dot(n, s)), 0.8)*sh*vis;
    vec3 c = alb*(1.30*l*vec3(1.0,0.97,0.93) + shine.rgb*shineLevel*sat(dot(n, pl)) + (0.004 + 0.016*sat(s.z + 0.05)*ecl)*(0.5 + 0.5*n.z));
    c += alb*up*0.050*vec3(0.80,0.90,1.10)*(0.25 + sat(dot(n, normalize(vec3(0.6, 0.35, 0.45)))));
    // Moon inside Earth's shadow: all sunrises and sunsets of Earth shine on it at once
    c += alb*vec3(0.95,0.26,0.07)*0.45*ringInfo.w*(1.0 - ecl)*sat(dot(n, pl));
    if (mars) {
        c += alb*vec3(1.0,0.72,0.50)*0.26*smoothstep(-0.20, 0.35, s.z)*(0.5 + 0.5*n.z);       // light from the sky
        c = mix(marsSky(normalize(vec3(d.xy, 0.02)), s)*0.9, c, exp(-t/24000.0));
        devils(c, d, t, s);
    }
    if (titan) {
        c = alb*vec3(1.0,0.66,0.34)*1.5*(hazeDay*(0.45 + 0.55*n.z) + 0.02 + 0.03*up);
        c = mix(haze, c, exp(-t/9000.0));
    }
    if (locU.w > 0.5) {
        vec3 v = LAMP - (d*t - foot)/size; float q = dot(v, v);
        c += alb*LAMP_COLOUR*(1.0 - ecl*smoothstep(-0.10, 0.0, s.z))*500.0/(q + 60.0)*sat(0.9*dot(n, v)/sqrt(q) + 0.1);
    }
    return c + sunGlow(rd)*glare*0.05;
}

void main() {
    vec2 s = (qt_TexCoord0*2.0 - 1.0)*vec2(camUp.w, -1.0)*camRight.w;
    pix = 2.0*camRight.w/camFwd.w;
    vec3 rd = normalize(camFwd.xyz + s.x*camRight.xyz + s.y*camUp.xyz);
    bool rhythm = bodyInfo.w > 0.5;
    // Sunlit ground in view washes out the stars; day rhythm keeps some for looks
    bool mars = terrain() == 10;
    float day = planetInfo.z*smoothstep(-0.02, 0.25, bodyInfo.z);
    float starLevel = mix(1.0, rhythm && !mars ? 0.45 : 0.06, day);
    starLevel *= 1.0 + 4.0*locN.w*(1.0 - day);
    float shineLevel = sqrt(bodyInfo.y)*(rhythm ? 1.9 : 0.75);  // root: also distant planets give some light
    vec3 c;
    if (bodyPos.w < 0.5) { c = surface(rd, starLevel, shineLevel); if (locU.w > 0.5) c = lander(c, rd, groundAt(qt_TexCoord0).z); }
    else {
        c = sky(rd, starLevel);
        if (shaped()) {
            float t; vec4 g = shapeGlobe(rd, shineLevel, t); c = g.rgb + (1.0 - g.a)*c;
            if (terrain() == 18) c += coma(rd, t);
        } else if (terrain() > 0) { vec4 g = bodyGlobe(rd, shineLevel); c = g.rgb + (1.0 - g.a)*c; }
        if (terrain() == 1) { vec4 p = ioPlumes(rd); c = c*(1.0 - p.a) + p.rgb; }
        if (terrain() == 6) c += geysers(rd);
        c += sunGlow(rd)*planetInfo.z;
    }
    c = c*(1.0 + c*0.12)/(1.0 + c);                  // soft shoulder for highlights
    c = max(mix(vec3(dot(c, vec3(0.21, 0.72, 0.07))), c, 1.35), 0.0);
    c = pow(c*1.08, vec3(1.0/2.2));
    c += (h1(ivec3(gl_FragCoord.xy, 5)) - 0.5)/255.0;  // dither: dark gradients would band otherwise
    fragColor = vec4(clamp(c, 0.0, 1.0), 1.0)*qt_Opacity;
}
