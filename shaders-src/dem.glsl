// === CONTEXT ===
// Purpose:     Ground of a surface view: invented (terrain.glsl) or measured, for the real landing sites.
// Decisions:   The measured heights have 14 to 400 m between points; the invented rubble and small craters fill in
//              what is finer. Smoothed with a cubic B-spline: straight interpolation would show flat facets in low light.
// Constraints: The including shader declares demNear, demFar and the uniform demInfo (half widths in m, 0 = no
//              measured ground) and includes terrain.glsl first.
// Related:     tools/make_textures.py::site writes the images; included by bake.frag and ground.frag, which must agree.
// === END CONTEXT ===
float demTexel(sampler2D s, ivec2 i) { vec2 v = texelFetch(s, clamp(i, ivec2(0), ivec2(1023)), 0).rg; return (v.r*65280.0 + v.g*255.0)/65535.0; }
// CTX: Cubic B-spline over 4 x 4 single texels. Rejected: four filtered reads - drivers may round the filtered value
// of an 8-bit image to 8 bits, and one step of the high byte is 20 m of height.
float demSmooth(sampler2D s, vec2 uv) {
    vec2 x = uv*1024.0 - 0.5, f = fract(x), g = 1.0 - f; ivec2 i = ivec2(floor(x)); float h = 0.0;
    vec2 w[4] = vec2[4](g*g*g/6.0, 2.0/3.0 - f*f*(1.0 - 0.5*f), 2.0/3.0 - g*g*(1.0 - 0.5*g), f*f*f/6.0);
    for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) h += w[a].x*w[b].y*demTexel(s, i + ivec2(a - 1, b - 1));
    return h;
}
// CTX: Metres above the observer's ground at p (east, north). The ranges are those of the images.
// Depends: tools/make_textures.py::site
float demHeight(vec2 p) {
    float m = max(abs(p.x), abs(p.y)), k = smoothstep(0.80, 0.97, m/demInfo.x), h = 0.0; vec2 d = vec2(p.x, -p.y);
    if (k < 1.0) h += (1.0 - k)*(demSmooth(demNear, 0.5 + 0.5*d/demInfo.x)*5000.0 - 2500.0);
    if (k > 0.0) h += k*(demSmooth(demFar, clamp(0.5 + 0.5*d/demInfo.y, 0.002, 0.998))*16000.0 - 6000.0);
    return h;
}
float landHeight(int T, vec2 p, int det) {
    if (demInfo.x <= 0.0) return terrainHeight(T, p, det);
    bool near = max(abs(p.x), abs(p.y)) < 0.95*demInfo.x; vec2 uv = 0.5 + 0.5*vec2(p.x, -p.y)/(near ? demInfo.x : demInfo.y);
    float h = demHeight(p), coarse = near ? textureLod(demNear, uv, 0.0).b : textureLod(demFar, clamp(uv, 0.002, 0.998), 0.0).b;
    if (T == 9) h += coarse*0.35*manyCraters(p, 1700.0, 0.5, min(det - 2, 4)) + mix(5.0, 30.0, coarse)*fbm(p/420.0, det);
    else h += mix(7.0, 60.0, coarse)*fbm(p/380.0, det) + coarse*90.0*(ridged(p/1500.0, 4) - 0.4);
    if (det <= 5) return h;
    h += T == 9 ? 2.6*fbm(p/60.0 + 5.0, det) + 0.7*ridged(p/11.0, max(det - 3, 1)) + 0.75*manyCraters(p + 777.0, 90.0, 0.7, clamp(det - 3, 1, 4))
                : 3.0*fbm(p/45.0 + 5.0, det) + 1.6*ridged(p/9.0, max(det - 3, 1)) + 1.1*pow(noise(p/2.6), 6.0)*smoothstep(0.45, 0.6, noise(p/40.0));
    return h;
}
