#version 100
// Mabel CRT (GStreamer glshader, GLSL 100): curved glass, RGB shadow mask, scanlines, colour fringing, vignette.
// Uniforms: curvature (0..0.09, bulge of the glass), scanlines (0..1, depth of the dark lines).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float curvature;
uniform float scanlines;
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    vec2 uv = v_texcoord * 2.0 - 1.0;
    uv *= 1.0 + curvature * dot(uv.yx, uv.yx);
    vec2 t = uv * 0.5 + 0.5;
    if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }
    float o = 1.4 / width;
    vec3 col = vec3(at(t + vec2(o, 0.0)).r, at(t).g, at(t - vec2(o, 0.0)).b);
    col = pow(col, vec3(1.15)) * 1.35;
    vec2 px = t * vec2(width, height);
    col *= 1.0 - scanlines * 0.63 * (1.0 - pow(abs(sin(px.y * 3.14159 / 3.0)), 1.6));
    float m = mod(floor(px.x), 3.0);
    col *= m < 1.0 ? vec3(1.0, 0.72, 0.72) : m < 2.0 ? vec3(0.72, 1.0, 0.72) : vec3(0.72, 0.72, 1.0);
    vec2 v = t * (1.0 - t);
    col *= pow(v.x * v.y * 16.0, 0.22);
    gl_FragColor = vec4(col, 1.0);
}
