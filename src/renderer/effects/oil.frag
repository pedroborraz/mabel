#version 100
// Mabel oil painting (GStreamer glshader, GLSL 100): Kuwahara filter, four quadrants around the pixel, keeping the
// mean of the one with the lowest variance. Runs at half resolution. Uniform: radius (px of this size, 1..7).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float radius;
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    vec2 tx = 1.0 / vec2(width, height);
    float r = clamp(radius, 1.0, 7.0);
    vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
    vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
    for (int j = 0; j <= 7; j++) {
        if (float(j) > r)
            break;
        for (int i = 0; i <= 7; i++) {
            if (float(i) > r)
                break;
            vec2 o = vec2(float(i), float(j));
            vec3 c;
            c = at(v_texcoord + vec2(-o.x, -o.y) * tx); m0 += c; s0 += c * c;
            c = at(v_texcoord + vec2( o.x, -o.y) * tx); m1 += c; s1 += c * c;
            c = at(v_texcoord + vec2( o.x,  o.y) * tx); m2 += c; s2 += c * c;
            c = at(v_texcoord + vec2(-o.x,  o.y) * tx); m3 += c; s3 += c * c;
        }
    }
    float n = (floor(r) + 1.0) * (floor(r) + 1.0);
    m0 /= n; m1 /= n; m2 /= n; m3 /= n;
    float v0 = dot(abs(s0 / n - m0 * m0), vec3(1.0)), v1 = dot(abs(s1 / n - m1 * m1), vec3(1.0));
    float v2 = dot(abs(s2 / n - m2 * m2), vec3(1.0)), v3 = dot(abs(s3 / n - m3 * m3), vec3(1.0));
    vec3 c = m0;
    float mv = v0;
    if (v1 < mv) { mv = v1; c = m1; }
    if (v2 < mv) { mv = v2; c = m2; }
    if (v3 < mv) { mv = v3; c = m3; }
    gl_FragColor = vec4(c, 1.0);
}
