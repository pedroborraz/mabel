#version 100
// Mabel LED panel (GStreamer glshader, GLSL 100): one round LED per cell in the colour of the video, a soft glow,
// a dark board. Uniform: size (LED pitch in screen px).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float size;
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    float s = max(size, 2.0);
    vec2 px = v_texcoord * vec2(width, height);
    vec2 cell = floor(px / s);
    vec3 c = atPx((cell + 0.5) * s) * 1.05;
    float d = length(px - (cell + 0.5) * s) / s;
    float led = 1.0 - smoothstep(0.34, 0.42, d);
    float glow = exp(-d * d * 14.0) * 0.35;
    gl_FragColor = vec4(c * (led + glow) + vec3(0.02), 1.0);
}
