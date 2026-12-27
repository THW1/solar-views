// === CONTEXT ===
// Purpose:     Noise, terrain heights and height-map access, shared by all three shaders.
// Invariants:  bake.frag, ground.frag and view.frag must see the same heights, or shading and shadows
//              detach from the shape; that is why this lives in one include.
// Limitations: The map ends 45 km from the observer (TILE). View rays stop before it; shadow rays may run
//              past it and then see the heights at the edge.
// === END CONTEXT ===
// Height map: one square tile per colour channel, all centred on the observer (half width in metres)
const float TILE[4] = float[4](250.0, 1400.0, 8000.0, 45000.0);
const float TILE_PX = 1024.0;

float sat(float x) { return clamp(x, 0.0, 1.0); }

// ---------- noise ----------
// Hash: pcg3d by M. Jarzynski and M. Olano, "Hash Functions for GPU Rendering", JCGT 2020
uint uh(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
    v ^= v >> 16u;
    v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
    return v.x ^ v.z;
}
float h1(ivec3 p) { return float(uh(uvec3(p)) >> 8u) / 16777216.0; }
vec3 h3(ivec2 p, int s) { return vec3(h1(ivec3(p, s)), h1(ivec3(p, s + 57)), h1(ivec3(p, s + 113))); }
float noise(vec2 p) {
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*f*(f*(f*6.0 - 15.0) + 10.0);
    return mix(mix(h1(ivec3(i, 0)), h1(ivec3(i + ivec2(1,0), 0)), f.x),
               mix(h1(ivec3(i + ivec2(0,1), 0)), h1(ivec3(i + ivec2(1,1), 0)), f.x), f.y);
}
float noise3(vec3 p) {
    ivec3 i = ivec3(floor(p)); vec3 f = fract(p); f = f*f*(3.0 - 2.0*f);
    vec4 a = vec4(h1(i), h1(i + ivec3(1,0,0)), h1(i + ivec3(0,1,0)), h1(i + ivec3(1,1,0)));
    vec4 b = vec4(h1(i + ivec3(0,0,1)), h1(i + ivec3(1,0,1)), h1(i + ivec3(0,1,1)), h1(i + ivec3(1,1,1)));
    vec4 c = mix(a, b, f.z); vec2 d = mix(c.xy, c.zw, f.y);
    return mix(d.x, d.y, f.x);
}
const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p, int n) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < n; i++) { s += a*(noise(p) - 0.5); p = ROT*p*2.03 + 17.3; a *= 0.5; }
    return s;                                        // about -0.5 .. 0.5
}
float ridged(vec2 p, int n) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < n; i++) { float r = 1.0 - abs(2.0*noise(p) - 1.0); s += a*r*r; p = ROT*p*2.03 + 9.1; a *= 0.5; }
    return s;
}

// ---------- terrain (metres) ----------
// One crater per grid cell, kept inside its cell so a single lookup is enough.
float craters(vec2 p, float size, float density, int seed) {
    p = p/size; ivec2 id = ivec2(floor(p)); vec2 f = fract(p) - 0.5;
    vec3 h = h3(id, seed);
    if (h.z > density) return 0.0;
    float r = 0.10 + 0.22*fract(h.z*37.7);
    vec2 v = (f - (h.xy - 0.5)*(1.0 - 3.0*r)) / r;
    float d = length(v); if (d > 1.5) return 0.0;
    d *= 1.0 + 0.16*(noise(v*2.3 + h.xy*50.0) - 0.5) + 0.07*(noise(v*7.0 + h.xy*90.0) - 0.5);   // ragged rims
    float bowl = -0.8*(1.0 - smoothstep(0.35, 1.0, d));
    float rim = exp(-pow((d - 1.0)/0.17, 2.0)) * smoothstep(1.5, 1.15, d);
    return (0.30*bowl + 0.085*rim) * r * size;
}
float manyCraters(vec2 p, float top, float density, int oct) {
    float h = 0.0, s = top;
    for (int i = 0; i < oct; i++) { h += craters(p + float(i)*311.7, s, density, i*7 + 3); p = ROT*p; s *= 0.43; }
    return h;
}

// Linear features of the ice moons: distance (m) to the i-th family of parallel lines.
// Shared by shape and colour, so stained cracks sit where the ridges are.
vec2 warpIce(int T, vec2 p) {
    return T == 2 ? p + 500.0*vec2(fbm(p/4100.0, 2), fbm(p/4100.0 + 40.0, 2))
                  : p + 380.0*vec2(fbm(p/2600.0, 3), fbm(p/2600.0 + 70.0, 3));
}
float lineDist(int T, vec2 w, int i) {
    float a = T == 2 ? 0.5 + 0.93*float(i) : 0.25 + 0.55*float(i), s = T == 2 ? 2300.0 + 1700.0*float(i) : 1900.0 + 1300.0*float(i);
    return abs(fract(dot(w, vec2(cos(a), sin(a)))/s + (T == 2 ? 0.37 : 0.21)*float(i)) - 0.5)*s;
}
float iceStain(int T, vec2 p) {
    vec2 w = warpIce(T, p); float k = 0.0;
    for (int i = 0; i < (T == 2 ? 6 : 4); i++) k = max(k, exp(-pow(lineDist(T, w, i)/(T == 2 ? 210.0 : 110.0), 2.0)));
    return k;
}

// CTX: Shape of every landscape; det is the number of noise octaves and also a switch: 5 or less leaves out the rubble.
// Used-by: shaders-src/bake.frag::main, shaders-src/ground.frag::fine
// Invariant: near the observer heights stay low (factor 0.22), far ones below the rows left out by groundPart.
// Depends: package/contents/ui/SolarView.qml::groundPart
float terrainHeight(int T, vec2 p, int det) {
    float r0 = length(p), far = smoothstep(2500.0, 14000.0, r0), h;
    if (T == 1) {                                    // Io: stacked lava plains, isolated high mountains
        float b = fbm(p/2600.0, 4), t = b*7.0;
        h = 45.0*(floor(t) + smoothstep(0.72, 1.0, fract(t))) + 18.0*fbm(p/310.0, det);
        h += far*3600.0*pow(max(ridged(p/21000.0 + 3.7, min(det, 6)) - 0.52, 0.0)*2.4, 1.6);
    } else if (T == 2) {                             // Europa: ice plains cut by double ridges
        h = 26.0*fbm(p/1500.0, det);
        vec2 w = warpIce(T, p);
        for (int i = 0; i < 6; i++) {
            float x = lineDist(T, w, i);
            h += (48.0 + 8.0*float(i))*(exp(-pow((x - 150.0)/95.0, 2.0)) - 0.35*exp(-pow(x/70.0, 2.0)));
        }
    } else if (T == 3) {                             // Ganymede: grooved terrain plus craters
        float m = smoothstep(-0.05, 0.06, fbm(p/9000.0 + 5.0, 3));
        vec2 w = p + 700.0*vec2(fbm(p/5200.0, 3), fbm(p/5200.0 + 9.0, 3));
        // blend the heights of the two groove sets, not their phases: that would create endlessly fine waves
        vec2 g = vec2(w.x*0.9 + w.y*0.45, w.y*0.95 - w.x*0.3), k = 70.0*sin(g/170.0) + 95.0*sin(g/390.0 + 1.0);
        h = mix(k.x, k.y, m) + 260.0*fbm(p/2700.0, det) + manyCraters(p, 5200.0, 0.55, min(det, 5));
        h += far*900.0*max(ridged(p/16000.0, 4) - 0.45, 0.0);
    } else if (T == 4) {                             // Callisto: worn craters and eroded knobs
        h = manyCraters(p, 7000.0, 0.8, min(det, 6))*0.8 + 200.0*fbm(p/2400.0, det);
        h += 190.0*pow(max(ridged(p/1300.0 + 2.0, 4) - 0.55, 0.0)*2.2, 2.0) + far*700.0*max(ridged(p/15000.0, 4) - 0.42, 0.0);
    } else if (T == 5) {                             // Titan: long dunes and low hills
        float w = p.y + 420.0*fbm(p/3800.0, 3);
        float s = abs(fract(w/900.0) - 0.4); s = 1.0 - (fract(w/900.0) < 0.4 ? s/0.4 : s/0.6);
        h = 70.0*s*s*(3.0 - 2.0*s)*(0.7 + noise(p/2500.0)) + 9.0*fbm(p/120.0, det) + far*900.0*max(ridged(p/14000.0 + 6.0, 5) - 0.42, 0.0);
    } else if (T == 6) {                             // Enceladus: soft snow with open fractures
        h = 210.0*fbm(p/2300.0, min(det, 5)) + 5.0*fbm(p/60.0, max(det - 4, 0));
        vec2 w = warpIce(T, p);
        for (int i = 0; i < 4; i++) {
            float x = lineDist(T, w, i);
            h += 60.0*exp(-pow((x - 190.0)/120.0, 2.0)) - 120.0*exp(-pow(x/85.0, 2.0));
        }
        h += far*700.0*max(ridged(p/11000.0, 4) - 0.45, 0.0);
    } else if (T == 9) {                             // Moon: worn plain, soft high mountains
        h = 0.55*manyCraters(p, 4200.0, 0.55, min(det, 6)) + 120.0*fbm(p/3000.0, det);
        h += far*5200.0*pow(max(fbm(p/17000.0 + 2.3, min(det, 4)) + 0.10, 0.0), 1.25);
    } else if (T == 10) {                            // Mars: rocky plain, dunes, layered mesas
        float m = fbm(p/9000.0 + 8.0, 5) + 0.06, a = smoothstep(0.02, 0.16, m)*4.0;
        h = 150.0*fbm(p/3300.0, det) + 0.45*manyCraters(p, 5200.0, 0.35, min(det, 4));
        h += far*230.0*(floor(a) + smoothstep(0.55, 1.0, fract(a)));
        float w = p.x + 160.0*fbm(p/900.0, 3), s = abs(fract(w/210.0) - 0.5)*2.0;
        h += 5.0*s*s*smoothstep(0.02, 0.2, fbm(p/1500.0 + 21.0, 3));
    } else if (T == 11) {                            // Triton: dimpled "cantaloupe" ground, low ice ridges
        h = 150.0*fbm(p/2600.0, det) + 1.15*craters(p + 420.0*fbm(p/2500.0, 2), 2600.0, 0.98, 5) + 0.8*craters(ROT*p + 900.0, 1500.0, 0.8, 9);
        h += far*650.0*max(ridged(p/9000.0, 4) - 0.4, 0.0);
    } else if (T == 12) {                            // Miranda: parallel ridges and a very high cliff
        vec2 w = p + 900.0*vec2(fbm(p/7000.0, 3), fbm(p/7000.0 + 5.0, 3));
        float g = w.x*0.7 + w.y*0.71;
        h = 85.0*(1.0 - abs(2.0*fract(g/900.0) - 1.0)) + 190.0*fbm(p/2700.0, det) + 0.7*manyCraters(p, 5200.0, 0.6, min(det, 5));
        float c = length(w + vec2(-9000.0, 5000.0)) - 21000.0;
        h += far*2300.0*smoothstep(-900.0, 900.0, c + 700.0*fbm(p/1700.0, 4));
    } else if (T == 13) {                            // Pluto: nitrogen plain with shallow troughs, water-ice mountains
        vec2 q = p/4200.0 + 0.25*vec2(fbm(p/3000.0, 2), fbm(p/3000.0 + 7.0, 2)), i = floor(q); float a = 9.0, b = 9.0;
        for (int k = 0; k < 9; k++) {                // distance to the cell borders
            vec2 o = vec2(k % 3 - 1, k / 3 - 1); vec3 r = h3(ivec2(i + o), 71); float d = length(i + o + 0.2 + 0.6*r.xy - q);
            if (d < a) { b = a; a = d; } else b = min(b, d);
        }
        h = 45.0*smoothstep(0.0, 0.16, b - a) + 26.0*fbm(p/1300.0, det);
        h += far*(1500.0*pow(max(ridged(p/7000.0 + 4.4, min(det, 6)) - 0.46, 0.0)*2.0, 1.2) + 420.0*fbm(p/1500.0, min(det, 5)));
    } else if (T == 14) {                            // Charon: resurfaced plain, craters, canyon walls
        vec2 w = p + 1300.0*vec2(fbm(p/6000.0, 4), fbm(p/6000.0 + 3.0, 4));
        h = 0.7*manyCraters(p, 5200.0, 0.5, min(det, 5)) + 170.0*fbm(p/3000.0, det);
        h += far*(900.0*smoothstep(-0.30, 0.10, sin(w.y/7600.0 + 0.9)) - 700.0*smoothstep(0.75, 0.95, sin(w.x/5200.0)) + 260.0*fbm(p/1900.0, min(det, 5)));
    } else if (T == 15) {                            // Mercury: cratered plain, long wrinkled cliff
        vec2 w = p + 2600.0*vec2(fbm(p/12000.0, 4), fbm(p/12000.0 + 3.0, 4));
        h = 0.65*manyCraters(p, 4600.0, 0.62, min(det, 6)) + 130.0*fbm(p/3200.0, det);
        h += far*(1500.0*smoothstep(-1500.0, 900.0, abs(w.x) - 15000.0 + 0.25*w.y) + 1700.0*max(ridged(p/15000.0 + 2.0, 5) - 0.50, 0.0));
    } else if (T == 16) {                            // Ceres: soft craters and one lonely, steep ice volcano (Ahuna Mons)
        h = 0.55*manyCraters(p, 5600.0, 0.6, min(det, 6)) + 170.0*fbm(p/3400.0, det) + far*700.0*max(ridged(p/16000.0, 4) - 0.44, 0.0);
        float m = length((vec2(abs(p.x), p.y) - vec2(17000.0, 4500.0)) + 700.0*vec2(fbm(p/2500.0, 4), fbm(p/2500.0 + 8.0, 4)))/7000.0;
        h += 4000.0*(1.0 - smoothstep(0.35, 1.0, m)) + 220.0*fbm(p/700.0, min(det, 5))*smoothstep(1.1, 0.8, m);
    } else if (T == 17) {                            // Phobos: thick dust, craters, parallel grooves; the horizon is one kilometre away
        float g = (p.x*0.35 + p.y*0.94 + 90.0*fbm(p/800.0, 3))/420.0;
        h = 1.1*manyCraters(p, 1500.0, 0.7, min(det, 6)) + 70.0*fbm(p/900.0, det) - 26.0*exp(-pow((fract(g) - 0.5)/0.13, 2.0))*(0.5 + noise(p/260.0));
        h += 420.0*smoothstep(900.0, 3200.0, r0)*max(ridged(p/3600.0 + 1.3, 4) - 0.38, 0.0)*2.0;
    } else if (T == 18) {                            // Comet: dust plains, boulders, broken cliffs
        float w = 80.0*fbm(p/300.0, 5), c = smoothstep(480.0, 900.0, r0 + w*2.0)*(0.25 + 1.0*smoothstep(-0.10, 0.18, fbm(p/900.0 + 6.0, 4)));
        h = 30.0*fbm(p/330.0, det) + 165.0*c + 95.0*c*(ridged(p/260.0 + 2.0, min(det, 6)) - 0.45);
        for (int i = 0; i < 3; i++) {
            float z = 90.0/pow(2.1, float(i)); vec2 q = p/z + float(i)*31.0; vec3 b = h3(ivec2(floor(q)), 91 + i);
            float s = 0.06 + 0.22*b.z*b.z, d = length(fract(q) - 0.5 - 0.4*(b.xy - 0.5))/s*(1.0 + 0.5*fbm(q*5.0, 3)); if (b.x*b.y < 0.14) h += z*s*0.95*sqrt(max(1.0 - d*d, 0.0))*(r0 < 420.0 ? 1.6 : 1.0);
        }
    } else if (T == 19) {                            // Ariel: on the smooth floor of a canyon, with a groove along its middle
        vec2 w = p + 1500.0*vec2(fbm(p/9000.0, 4), fbm(p/9000.0 + 5.0, 4)); float c = abs(w.y*0.98 + w.x*0.17 + 300.0), top = smoothstep(8700.0, 11200.0, c);
        h = 60.0*fbm(p/2600.0, det) + 0.25*manyCraters(p, 3000.0, 0.35, min(det, 5)) - 170.0*exp(-pow((c - 500.0)/420.0, 2.0));
        h += 1050.0*smoothstep(8700.0, 9600.0, c) + 1350.0*smoothstep(10000.0, 11200.0, c);
        h += top*(0.7*manyCraters(p, 5200.0, 0.8, min(det, 5)) + 260.0*fbm(p/2300.0, min(det, 6))) + 420.0*top*(1.0 - smoothstep(11200.0, 17000.0, c))*(ridged(p/2600.0, 4) - 0.4);
    } else if (T == 20) {                            // Titania: cratered ground below a long, broken fault scarp
        vec2 w = p + 1700.0*vec2(fbm(p/8000.0, 4), fbm(p/8000.0 + 5.0, 4)); float c = abs(w.x*0.87 + w.y*0.50) - 20500.0 + 900.0*fbm(p/1700.0, 4);
        h = 0.9*manyCraters(p, 6000.0, 0.75, min(det, 6)) + 180.0*fbm(p/3000.0, det);
        float b = smoothstep(-0.02, 0.10, fbm(p/6000.0 + 12.0, 3));      // blocks that slid down in front of the wall
        h += 900.0*b*smoothstep(-3600.0, -2700.0, c)*(1.0 - 0.6*smoothstep(-2700.0, -300.0, c)) + 2300.0*smoothstep(-300.0, 1500.0, c);
    } else {                                         // Mimas, Iapetus: saturated with craters
        h = manyCraters(p, 6500.0, 0.95, min(det + 1, 7)) + 330.0*fbm(p/3300.0, det) + far*1500.0*max(ridged(p/17000.0 + 1.0, 4) - 0.4, 0.0);
    }
    // Calmer ground around the observer keeps the horizon in view
    h *= mix(0.22, 1.0, T == 18 ? smoothstep(20.0, 420.0, r0)*0.7 + 0.3 : T == 17 ? smoothstep(150.0, 1500.0, r0) : smoothstep(300.0, 7000.0, r0));
    if (det <= 5) return h;                          // far tile: rubble is finer than its texels and would alias into spikes
    // Rubble and small pits; ice moons are smoother
    float rough = T == 5 ? 0.2 : T == 2 || T == 6 || T == 11 || T == 13 || T == 19 ? 0.5 : 1.0;
    h += rough*(9.0*fbm(p/85.0 + 5.0, det) + 1.8*ridged(p/14.0, max(det - 3, 1)));
    if (T != 5 && T != 6 && T != 1 && T != 10 && T != 11 && T != 13 && T != 18) h += (T == 2 || T == 19 ? 0.4 : 1.0)*manyCraters(p + 777.0, 240.0, T == 2 || T == 19 ? 0.2 : 0.6, clamp(det - 3, 1, 4));
    return h;
}

// CTX: Picks the finest tile that contains p; the limits are the TILE sizes less a small margin.
// Used-by: shaders-src/ground.frag::ground, shaders-src/view.frag::surface
// Invariant: channel i of the map belongs to TILE[i], as written by bake.frag.
// Height above the observer's level, read from the map, lowered by the curvature of the moon
float baked(sampler2D map, vec2 p, float radius) {
    float m = max(abs(p.x), abs(p.y)); int i = m < 240.0 ? 0 : m < 1380.0 ? 1 : m < 7900.0 ? 2 : 3;
    return textureLod(map, clamp(p/TILE[i]*0.5 + 0.5, 0.5/TILE_PX, 1.0 - 0.5/TILE_PX), 0.0)[i] - dot(p, p)/(2.0*radius);
}
// Height of the observer's eye: up m above the highest nearby spot, not in a pit
float eyeHeight(sampler2D map, float radius, float up) {
    float e = baked(map, vec2(0.0), radius);
    for (int i = 0; i < 6; i++) e = max(e, baked(map, 60.0*vec2(cos(float(i)*1.047), sin(float(i)*1.047)), radius));
    return e + up;
}
