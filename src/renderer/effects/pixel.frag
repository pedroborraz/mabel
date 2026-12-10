#version 100
// Mabel pixel art (GStreamer glshader, GLSL 100): block-sized pixels, a PICO-8, Game Boy or per-channel palette,
// optional 4x4 Bayer dithering. Uniforms: block (screen px), palette (0 pico8, 1 gameboy, 2 video), dither (0/1).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float block;
uniform float palette;
uniform float dither;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
#define P(r,g,b) c = vec3(r,g,b) / 255.0; d = distance(col, c); if (d < best) { best = d; res = c; }
void main() {
    float s = max(block, 1.0);
    vec2 px = v_texcoord * vec2(width, height);
    vec2 cell = floor(px / s);
    vec3 col = atPx((cell + 0.5) * s);
    float noise = (bayer4(cell) - 0.5) * dither;
    vec3 res = vec3(0.0);
    if (palette < 0.5) {
        col += noise * 0.08;
        float best = 9.0, d; vec3 c;
        P(0,0,0) P(29,43,83) P(126,37,83) P(0,135,81) P(171,82,54) P(95,87,79) P(194,195,199) P(255,241,232)
        P(255,0,77) P(255,163,0) P(255,236,39) P(0,228,54) P(41,173,255) P(131,118,156) P(255,119,168) P(255,204,170)
    } else if (palette < 1.5) {
        float l = clamp(luma(col) + noise * 0.3, 0.0, 0.999);
        float i = floor(l * 4.0);
        res = (i < 1.0 ? vec3(15.0, 56.0, 15.0) : i < 2.0 ? vec3(48.0, 98.0, 48.0) :
            i < 3.0 ? vec3(139.0, 172.0, 15.0) : vec3(155.0, 188.0, 15.0)) / 255.0;
    } else {
        res = floor(clamp(col + noise * 0.25, 0.0, 1.0) * 4.0 + 0.5) / 4.0;
    }
    gl_FragColor = vec4(res, 1.0);
}
