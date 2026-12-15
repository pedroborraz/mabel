#version 100
// Mabel glitch / VHS (GStreamer glshader, GLSL 100): torn horizontal bands, colour channels apart, bleeding chroma,
// a tracking line, noise. Uniforms: frequency (0..1, how many bands tear; 0 = none), intensity (0..1), timeoffset
// (seconds added to the buffer time so the effect keeps going when the video loops), still (1 = frozen at timeoffset).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float time;
uniform float frequency;
uniform float intensity;
uniform float timeoffset;
uniform float still;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 at(vec2 uv) { return texture2D(tex, uv).rgb; }
vec3 atPx(vec2 px) { return texture2D(tex, px / vec2(width, height)).rgb; }
void main() {
    float t = still > 0.5 ? timeoffset : time + timeoffset;
    float k = intensity * 2.0;
    vec2 uv = v_texcoord;
    float band = floor(uv.y * 48.0);
    float h = hash(vec2(band, floor(t * 6.0)));
    if (h > 1.0 - frequency * 0.466)
        uv.x += (hash(vec2(band, 3.0)) - 0.5) * 0.06 * k;
    uv.x += sin(uv.y * 40.0 + t * 3.0) * 0.0008 * k;
    float o = 4.0 * k / width;
    vec3 c = vec3(at(uv + vec2(o, 0.0)).r, at(uv).g, at(uv - vec2(o * 1.5, 0.0)).b);
    vec3 bleed = vec3(0.0);
    for (int i = 0; i < 8; i++)
        bleed += at(uv - vec2(float(i) * 2.0 * k / width, 0.0));
    bleed /= 8.0;
    float l = luma(c);
    c = vec3(l) + (bleed - vec3(luma(bleed)));
    c = mix(vec3(luma(c)), c, 0.8);
    float track = smoothstep(0.012, 0.0, abs(uv.y - 0.86));
    c += track * (hash(vec2(floor(uv.x * width / 3.0), t)) * 0.6) * k;
    c += (hash(uv * vec2(width, height) + t) - 0.5) * 0.09 * k;
    c *= 0.92 + 0.08 * sin(uv.y * height * 3.14159 / 2.0);
    gl_FragColor = vec4(c, 1.0);
}
