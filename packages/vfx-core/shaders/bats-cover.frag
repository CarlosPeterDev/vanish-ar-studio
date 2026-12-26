// Bat effect body: a roiling dark mass that is fully opaque over the whole region at uCoverage == 1.
precision highp float;
uniform sampler2D uRegion;   // dilated person mask (render target)
uniform float uCoverage, uTime, uFull;
in vec2 vUv;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1) + 0.15 * noise(p * 4.3); }
void main() {
  // Ragged, moving edge. The offset stays well inside the dilation margin, so the person stays covered.
  vec2 warp = vec2(fbm(vUv * 11.0 + uTime), fbm(vUv * 11.0 - uTime + 19.0)) - 0.5;
  vec2 uv = vUv + warp * 0.07;
  float region = max(texture(uRegion, vec2(uv.x, 1.0 - uv.y)).r, uFull);
  float inside = smoothstep(0.05, 0.6, region);
  float n = fbm(vUv * 7.0 + vec2(uTime * 0.7, -uTime * 0.45));
  // Threshold dissolve: guarantees alpha 0 at coverage 0 and alpha 1 (inside) at coverage 1.
  float a = smoothstep(n - 0.12, n + 0.12, uCoverage * 1.24 - 0.12) * inside;
  float wisps = fbm(vUv * 16.0 - vec2(uTime * 1.3, uTime));
  vec3 col = mix(vec3(0.012, 0.008, 0.025), vec3(0.09, 0.045, 0.15), wisps * wisps);
  float rim = smoothstep(0.05, 0.35, region) * (1.0 - smoothstep(0.35, 0.9, region));
  col += vec3(0.28, 0.1, 0.45) * rim * (0.4 + 0.6 * n);
  o = vec4(col * a, a);
}
