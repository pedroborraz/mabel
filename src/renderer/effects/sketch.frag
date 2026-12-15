#version 100
// Mabel pencil sketch (GStreamer glshader, GLSL 100): Sobel edges as graphite lines, diagonal hatching in the dark
// areas, on light or dark paper. Uniforms: hatching (0..1, strength), dark (0 light paper, 1 dark paper).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float hatching;
uniform float dark;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
float L(vec2 o) { return luma(at(v_texcoord + o / vec2(width, height))); }
void main() {
    float gx = -L(vec2(-1.0, -1.0)) - 2.0 * L(vec2(-1.0, 0.0)) - L(vec2(-1.0, 1.0)) + L(vec2(1.0, -1.0)) +
        2.0 * L(vec2(1.0, 0.0)) + L(vec2(1.0, 1.0));
    float gy = -L(vec2(-1.0, -1.0)) - 2.0 * L(vec2(0.0, -1.0)) - L(vec2(1.0, -1.0)) + L(vec2(-1.0, 1.0)) +
        2.0 * L(vec2(0.0, 1.0)) + L(vec2(1.0, 1.0));
    float e = smoothstep(0.08, 0.5, length(vec2(gx, gy)));
    vec2 px = v_texcoord * vec2(width, height);
    float l = L(vec2(0.0));
    // On dark paper the chalk lines mark the bright areas instead.
    float tone = dark > 0.5 ? 1.0 - l : l;
    float h1 = tone < 0.55 ? step(mod(px.x + px.y, 7.0), 1.0) : 0.0;
    float h2 = tone < 0.3 ? step(mod(px.x - px.y, 7.0), 1.0) : 0.0;
    float g = clamp(e + hatching * max(h1, h2), 0.0, 1.0);
    float grain = (hash(px) - 0.5) * 0.04;
    vec3 paper = dark > 0.5 ? vec3(0.1, 0.1, 0.12) + grain : vec3(0.95, 0.93, 0.88) + grain;
    vec3 line = dark > 0.5 ? vec3(0.85, 0.85, 0.8) : vec3(0.18, 0.18, 0.2);
    gl_FragColor = vec4(mix(paper, line, g), 1.0);
}
