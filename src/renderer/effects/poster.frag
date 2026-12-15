#version 100
// Mabel poster (GStreamer glshader, GLSL 100): light quantised in bands with the hue kept, a little more colour,
// optional black outlines. Uniforms: levels (2..8 bands), outline (0/1).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float levels;
uniform float outline;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
float L(vec2 o) { return luma(at(v_texcoord + o * 1.5 / vec2(width, height))); }
void main() {
    vec3 c = at(v_texcoord);
    float l = luma(c);
    float n = max(levels, 2.0);
    float q = (min(floor(l * n), n - 1.0) + 0.5) / n;
    c = c * (q / max(l, 0.02));
    c = mix(vec3(luma(c)), c, 1.3);
    float gx = -L(vec2(-1.0, -1.0)) - 2.0 * L(vec2(-1.0, 0.0)) - L(vec2(-1.0, 1.0)) + L(vec2(1.0, -1.0)) +
        2.0 * L(vec2(1.0, 0.0)) + L(vec2(1.0, 1.0));
    float gy = -L(vec2(-1.0, -1.0)) - 2.0 * L(vec2(0.0, -1.0)) - L(vec2(1.0, -1.0)) + L(vec2(-1.0, 1.0)) +
        2.0 * L(vec2(0.0, 1.0)) + L(vec2(1.0, 1.0));
    float e = smoothstep(0.25, 0.55, length(vec2(gx, gy))) * outline;
    gl_FragColor = vec4(mix(clamp(c, 0.0, 1.0), vec3(0.05), e), 1.0);
}
