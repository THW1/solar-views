#version 440
#extension GL_GOOGLE_include_directive : enable
// === CONTEXT ===
// Purpose:     Render what never changes in a surface view, once: for each pixel the distance,
//              surface normal and colour of the ground. view.frag then only adds light and sky.
// Decisions:   The camera of the surface view is fixed to the ground, so ray marching and normals give
//              the same result in every frame; redoing them took most of the time of a redraw.
// Constraints: Output must be RGBA32F: colour is packed as a 24-bit integer, which a half float cannot hold.
// Invariants:  Same pixel grid as view.frag's target minus the top rows (sky only), read back without filtering.
//              Uniforms must not depend on time, or this expensive pass runs on every tick.
// Related:     package/contents/code/ephemeris.mjs::groundCamera, shaders-src/bake.frag,
//              shaders-src/view.frag::surface
// === END CONTEXT ===
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;             // normal.xy, distance (m, -1 = sky), packed colour
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec4 gRight;        // camera in east/north/up; w = tan(vertical fov / 2)
    vec4 gUp;           // w = aspect ratio
    vec4 gFwd;          // w = pixel height
    vec4 gInfo;         // x terrain type, y moon radius (m), z part of the picture above this map, w height of the eye (m)
    vec4 demInfo;       // measured ground: half widths of the two height images (m), 0 = none
};
layout(binding = 1) uniform sampler2D heightTex;
layout(binding = 2) uniform sampler2D demNear;
layout(binding = 3) uniform sampler2D demFar;
#include "terrain.glsl"
#include "dem.glsl"

vec3 terrainAlbedo(int T, vec2 p, vec3 n, float h) {
    float a = fbm(p/900.0, 5) + 0.5, b = fbm(p/170.0 + 31.0, 4) + 0.5, c = fbm(p/5200.0 + 11.0, 4) + 0.5;
    float flatness = smoothstep(0.80, 0.97, n.z);
    if (T == 1) {
        vec3 k = mix(vec3(0.62,0.47,0.16), vec3(0.80,0.70,0.36), smoothstep(0.35, 0.65, a));
        k = mix(k, vec3(0.86,0.84,0.74), smoothstep(0.55, 0.66, c)*flatness);
        k = mix(k, vec3(0.44,0.17,0.07), smoothstep(0.52, 0.68, b)*smoothstep(0.55, 0.42, c));
        return mix(vec3(0.16,0.12,0.09), k, 0.25 + 0.75*flatness);
    }
    if (T == 2) return mix(mix(vec3(0.44,0.47,0.50), vec3(0.68,0.72,0.76), smoothstep(0.30, 0.65, 0.5*a + 0.5*c)), vec3(0.36,0.21,0.13), 0.8*iceStain(T, p)*(0.6 + 0.6*b));
    if (T == 3) return mix(vec3(0.17,0.145,0.12), vec3(0.55,0.53,0.50), smoothstep(0.38, 0.62, 0.6*c + 0.4*b)) * mix(1.25, 1.0, flatness);
    if (T == 4) return mix(vec3(0.17,0.14,0.12), vec3(0.70,0.68,0.64), sat(smoothstep(0.60, 0.72, b)*0.35 + (1.0 - flatness)*smoothstep(-40.0, 160.0, h)));
    if (T == 5) return mix(vec3(0.20,0.12,0.06), vec3(0.42,0.27,0.14), smoothstep(0.35, 0.65, a));
    if (T == 6) return mix(mix(vec3(0.60,0.68,0.74), vec3(0.80,0.83,0.86), 0.5*a + 0.5*flatness), vec3(0.28,0.52,0.66), 0.85*iceStain(T, p));
    if (T == 9) return mix(vec3(0.30,0.29,0.275), vec3(0.50,0.49,0.47), 0.7*a + 0.5*(1.0 - flatness));
    if (T == 10) {
        vec3 k = mix(vec3(0.32,0.17,0.09), vec3(0.50,0.30,0.17), smoothstep(0.30, 0.68, 0.6*a + 0.4*c));
        k = mix(k, vec3(0.20,0.13,0.10), 0.7*smoothstep(0.54, 0.70, b));                      // dark sand and rock
        return mix(vec3(0.30,0.16,0.09)*(0.8 + 0.4*fract(h/57.0)), k, 0.3 + 0.7*flatness);    // layers show on steep walls
    }
    if (T == 11) return mix(mix(vec3(0.52,0.40,0.36), vec3(0.80,0.76,0.74), smoothstep(0.32, 0.62, a)), vec3(0.26,0.22,0.22), 0.6*smoothstep(0.60, 0.72, fbm(p*vec2(0.3, 1.0)/900.0 + 4.0, 4) + 0.5));
    if (T == 12) return mix(vec3(0.36,0.36,0.37), vec3(0.72,0.73,0.75), 0.6*a + 0.5*(1.0 - flatness));
    if (T == 19) return mix(vec3(0.42,0.415,0.41), vec3(0.80,0.79,0.78), 0.45*a + 0.6*(1.0 - flatness));       // bright ice on the scarps
    if (T == 20) return mix(vec3(0.27,0.255,0.24), vec3(0.58,0.555,0.53), 0.6*a + 0.5*(1.0 - flatness));
    if (T == 13) {
        vec3 k = mix(vec3(0.72,0.66,0.57), vec3(0.88,0.84,0.77), a);
        k = mix(k, vec3(0.34,0.17,0.09), 0.85*smoothstep(0.55, 0.68, c)*smoothstep(2500.0, 9000.0, length(p)));   // tholins
        return mix(vec3(0.52,0.45,0.40), k, 0.2 + 0.8*flatness);
    }
    if (T == 14) return mix(vec3(0.30,0.29,0.29), vec3(0.54,0.53,0.52), 0.7*a + 0.4*(1.0 - flatness));
    if (T == 15) return mix(vec3(0.24,0.215,0.19), vec3(0.45,0.42,0.38), 0.7*a + 0.45*(1.0 - flatness));
    if (T == 16) {                                   // dark clay, white salt where brine came up
        vec3 k = mix(vec3(0.20,0.20,0.20), vec3(0.35,0.345,0.34), 0.7*a + 0.4*(1.0 - flatness));
        return mix(k, vec3(0.86,0.87,0.88), 0.9*smoothstep(0.66, 0.74, c)*smoothstep(0.42, 0.56, b)*flatness);
    }
    if (T == 17) return mix(vec3(0.17,0.145,0.125), vec3(0.31,0.275,0.24), 0.6*a + 0.4*b);
    if (T == 18) return mix(mix(vec3(0.17,0.16,0.15), vec3(0.32,0.30,0.28), 0.5*b + 0.6*flatness - 0.2*a), vec3(0.62,0.68,0.74), 0.7*smoothstep(0.70, 0.76, fbm(p/60.0 + 3.0, 3) + 0.5));   // patches of ice
    if (T == 8) return mix(vec3(0.10,0.075,0.055), vec3(0.62,0.58,0.52), smoothstep(0.42, 0.56, c + 0.25*n.y));
    return mix(vec3(0.34,0.33,0.32), vec3(0.58,0.57,0.56), a);
}

float ground(vec2 p) { return baked(heightTex, p, gInfo.y); }
float fine(vec2 p, int det) { return landHeight(int(gInfo.x + 0.5), p, det) - dot(p, p)/(2.0*gInfo.y); }

// CTX: Writes normal, distance and packed colour; the light pass unpacks them in the same order.
// Used-by: shaders-src/view.frag::surface, shaders-src/view.frag::groundAt
// Depends: package/contents/code/ephemeris.mjs::groundCamera
// Invariant: colour is sqrt-encoded here and squared there; distance -1 means sky.
void main() {
    int T = int(gInfo.x + 0.5); float pix = 2.0*gRight.w/gFwd.w;
    vec2 s = (vec2(qt_TexCoord0.x, mix(gInfo.z, 1.0, qt_TexCoord0.y))*2.0 - 1.0)*vec2(gUp.w, -1.0)*gRight.w;
    vec3 d = normalize(gFwd.xyz + s.x*gRight.xyz + s.y*gUp.xyz);
    fragColor = vec4(0.0, 0.0, -1.0, 0.0);

    float eye = eyeHeight(heightTex, gInfo.y, gInfo.w), t = 4.0, dh = 0.0, tMax = 44000.0; bool hit = false;
    float t0 = t;
    for (int i = 0; i < 900; i++) {
        dh = eye + d.z*t - ground(d.xy*t);
        if (dh < 0.0) { hit = true; break; }
        if (i == 899) hit = true;                    // still skimming the ground: call it ground
        t0 = t; t += max(dh*0.35, 0.0035*t); if (t > tMax) break;
    }
    if (hit) for (int i = 0; i < 9; i++) {           // bisect down to the exact crossing
        float m = 0.5*(t0 + t); if (eye + d.z*m < ground(d.xy*m)) t = m; else t0 = m;
    }
    if (!hit) return;
    vec2 p = d.xy*t; float e = max(0.12, t*pix*1.0); int det = t < 1500.0 ? 9 : t < 8000.0 ? 7 : 5;
    float h0 = fine(p, det), hx = fine(p + vec2(e, 0), det), hy = fine(p + vec2(0, e), det);
    vec3 n = normalize(vec3(h0 - hx, h0 - hy, e));
    vec3 alb = terrainAlbedo(T, p, n, landHeight(T, p, 4));
    float g = noise(p/0.9)*0.5 + noise(p/3.1)*0.5; alb *= 0.86 + 0.28*mix(g, 0.5, smoothstep(200.0, 900.0, t));
    uvec3 k = uvec3(clamp(sqrt(alb), 0.0, 1.0)*255.0 + 0.5);   // sqrt: finer steps in dark tones
    fragColor = vec4(n.xy, t, float(k.x | k.y << 8u | k.z << 16u));
}
