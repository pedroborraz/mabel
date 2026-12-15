#version 100
// Mabel halftone (GStreamer glshader, GLSL 100): dots bigger where the picture is darker. Black ink on paper, or one
// dot screen per CMYK ink at the classic angles. Uniforms: dotsize (screen px), cmyk (0/1).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float dotsize;
uniform float cmyk;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
float screen(vec2 px, float ang, float s, int ch) {
    mat2 r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    mat2 ri = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
    vec2 q = r * px;
    vec2 cq = (floor(q / s) + 0.5) * s;
    vec3 c = atPx(ri * cq);
    float k = 1.0 - max(c.r, max(c.g, c.b));
    float v = ch == 0 ? (1.0 - c.r - k) / (1.0 - k + 1e-3) : ch == 1 ? (1.0 - c.g - k) / (1.0 - k + 1e-3)
            : ch == 2 ? (1.0 - c.b - k) / (1.0 - k + 1e-3) : k;
    float rad = sqrt(clamp(v, 0.0, 1.0)) * s * 0.6;
    return 1.0 - smoothstep(rad - 0.7, rad + 0.7, length(q - cq));
}
void main() {
    float s = max(dotsize, 2.0);
    vec2 px = v_texcoord * vec2(width, height);
    vec3 col;
    if (cmyk > 0.5) {
        col = vec3(0.97, 0.96, 0.92);
        col *= 1.0 - screen(px, 0.2618, s, 0) * vec3(1.0, 0.0, 0.0) * 0.95;
        col *= 1.0 - screen(px, 1.3090, s, 1) * vec3(0.0, 1.0, 0.0) * 0.95;
        col *= 1.0 - screen(px, 0.0, s, 2) * vec3(0.0, 0.0, 1.0) * 0.95;
        col *= 1.0 - screen(px, 0.7854, s, 3) * 0.9;
    } else {
        float a = 0.785398;
        mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
        mat2 ri = mat2(cos(a), sin(a), -sin(a), cos(a));
        vec2 q = r * px;
        vec2 cq = (floor(q / s) + 0.5) * s;
        float l = luma(atPx(ri * cq));
        float rad = sqrt(1.0 - l) * s * 0.72;
        float ink = 1.0 - smoothstep(rad - 0.8, rad + 0.8, length(q - cq));
        col = mix(vec3(0.96, 0.94, 0.88), vec3(0.08, 0.08, 0.1), ink);
    }
    gl_FragColor = vec4(col, 1.0);
}
