#version 100
// Mabel vignette (GStreamer glshader, GLSL 100): darker edges. Uniform: strength (0..1).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float strength;
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    vec2 d = (v_texcoord - 0.5) * vec2(width / height, 1.0);
    float v = smoothstep(1.05, 0.25, length(d));
    gl_FragColor = vec4(at(v_texcoord) * mix(1.0 - 0.85 * strength, 1.0, v), 1.0);
}
