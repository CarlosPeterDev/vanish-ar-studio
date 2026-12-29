precision highp float;
uniform sampler2D uPrev;     // the picture as it was before the switch
uniform float uT, uTime, uAspect;
uniform int uStyle;          // 0 fade, 1 dissolve, 2 particles, 3 holographic
in vec2 vUv;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);      // the snapshot is a framebuffer copy: bottom row first
  float keep = 1.0 - uT;
  vec3 extra = vec3(0.0);
  vec2 p = vUv * vec2(uAspect, 1.0);
  if (uStyle == 1) keep = step(uT, hash(floor(p * 90.0)) * 0.98 + 0.01);
  if (uStyle == 2) {
    vec2 cell = floor(p * 45.0), f = fract(p * 45.0) - 0.5;
    float size = clamp((hash(cell) * 0.5 + 0.5 - uT) * 2.0, 0.0, 1.0);
    keep = 1.0 - smoothstep(size * 0.75 - 0.05, size * 0.75, length(f));
    if (uT <= 0.0) keep = 1.0;
  }
  if (uStyle == 3) {
    float line = uT * 1.2 - 0.1;
    keep = step(line, vUv.y);
    float beam = exp(-pow((vUv.y - line) * 45.0, 2.0)) + 0.25 * step(0.6, fract(vUv.y * 90.0 - uTime * 6.0)) * exp(-pow((vUv.y - line) * 9.0, 2.0));
    extra = vec3(0.2, 0.75, 1.0) * beam * (1.0 - smoothstep(0.85, 1.0, uT));
  }
  o = vec4(texture(uPrev, uv).rgb * keep + extra, max(keep, max(extra.b, extra.g) * 0.6));
}
