#version 100
// Mabel light adjustments (GStreamer glshader, GLSL 100), applied in this order: dim (removes colour and darkens),
// accent tint (duotone with the accent colour, mixed with the original) and vignette (darker edges). All strengths at
// 0 return the input pixel unchanged, so the pass can stay in the chain while every adjustment is off.
// Uniforms: darken (0..0.9), desaturate (0..1), accstrength (0..1), accr/accg/accb, vigstrength (0..1).
#ifdef GL_ES
precision highp float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float darken;
uniform float desaturate;
uniform float accstrength;
uniform float accr;
uniform float accg;
uniform float accb;
uniform float vigstrength;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
    vec3 c = texture2D(tex, v_texcoord).rgb;
    if (darken == 0.0 && desaturate == 0.0 && accstrength == 0.0 && vigstrength == 0.0) {
        gl_FragColor = vec4(c, 1.0);
        return;
    }
    c = mix(c, vec3(luma(c)), desaturate) * (1.0 - darken);
    vec3 acc = vec3(accr, accg, accb);
    vec3 shadow = acc * 0.1 + vec3(0.04);
    vec3 light = mix(acc, vec3(1.0), 0.82);
    float l = smoothstep(0.03, 0.97, luma(c));
    vec3 tinted = l < 0.5 ? mix(shadow, acc, l * 2.0) : mix(acc, light, l * 2.0 - 1.0);
    c = mix(c, tinted, accstrength);
    vec2 d = (v_texcoord - 0.5) * vec2(width / height, 1.0);
    float v = smoothstep(1.05, 0.25, length(d));
    gl_FragColor = vec4(c * mix(1.0 - 0.85 * vigstrength, 1.0, v), 1.0);
}
