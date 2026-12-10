#version 100
// Mabel accent tint (GStreamer glshader, GLSL 100): duotone with the accent colour, shadows near black, mid-tones in
// the accent, highlights a light tint of it, mixed with the original. Uniforms: strength (0..1), accr/accg/accb.
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float strength;
uniform float accr;
uniform float accg;
uniform float accb;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    vec3 src = at(v_texcoord);
    vec3 acc = vec3(accr, accg, accb);
    vec3 shadow = acc * 0.1 + vec3(0.04);
    vec3 light = mix(acc, vec3(1.0), 0.82);
    float l = smoothstep(0.03, 0.97, luma(src));
    vec3 tinted = l < 0.5 ? mix(shadow, acc, l * 2.0) : mix(acc, light, l * 2.0 - 1.0);
    gl_FragColor = vec4(mix(src, tinted, strength), 1.0);
}
