#version 100
// Mabel dim (GStreamer glshader, GLSL 100): removes colour and darkens, a quieter background so windows stand out.
// Uniforms: darken (0..0.9), desaturate (0..1).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float darken;
uniform float desaturate;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    vec3 c = at(v_texcoord);
    gl_FragColor = vec4(mix(c, vec3(luma(c)), desaturate) * (1.0 - darken), 1.0);
}
