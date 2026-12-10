#version 100
// Mabel blur, horizontal pass (GStreamer glshader, GLSL 100): Gaussian, separable. Runs at half resolution.
// Uniform: radius (px of this size, up to 32; sigma is half of it).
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
    float r = clamp(radius, 1.0, 32.0);
    float sigma = max(r * 0.5, 0.5);
    vec3 acc = vec3(0.0);
    float wsum = 0.0;
    for (int i = -32; i <= 32; i++) {
        float o = float(i);
        if (abs(o) > r)
            continue;
        float w = exp(-o * o / (2.0 * sigma * sigma));
        acc += at(v_texcoord + vec2(o / width, 0.0)) * w;
        wsum += w;
    }
    gl_FragColor = vec4(acc / wsum, 1.0);
}
