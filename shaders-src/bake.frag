#version 440
#extension GL_GOOGLE_include_directive : enable
// === CONTEXT ===
// Purpose:     Render the terrain height map once per body; ground.frag and view.frag read it.
// Decisions:   The landscape is static, only light moves. Evaluating the noise during ray marching
//              cost 10-20x more per redraw in sunlight and would stall the desktop on integrated GPUs at 4K.
// Constraints: Target must be a float texture (RGBA32F); heights reach several km at < 1 m steps.
//              Alpha carries heights too, so the item must not be blended (blending: false).
// === END CONTEXT ===
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf { mat4 qt_Matrix; float qt_Opacity; float terrainType; vec4 demInfo; };
layout(binding = 1) uniform sampler2D demNear;
layout(binding = 2) uniform sampler2D demFar;
#include "terrain.glsl"
#include "dem.glsl"
void main() {
    vec2 q = qt_TexCoord0*2.0 - 1.0; int T = int(terrainType + 0.5);
    fragColor = vec4(landHeight(T, q*TILE[0], 8), landHeight(T, q*TILE[1], 6), landHeight(T, q*TILE[2], 6), landHeight(T, q*TILE[3], 5));
}
