in vec2 vUv;
out vec4 o;
void main() {
  float inside = smoothstep(0.05, 0.5, region(vUv + (vec2(fbm(vUv * 14.0 + uTime), fbm(vUv * 14.0 - uTime)) - 0.5) * 0.05));
  // Burns upward: the feet catch first.
  float n = clamp(0.55 * fbm(vUv * vec2(9.0 * uAspect, 9.0) + vec2(0.0, uTime * 0.6)) + 0.45 * (1.0 - vUv.y), 0.0, 1.0);
  float a = grow(n) * inside;
  float heat = fbm(vUv * vec2(16.0, 11.0) + vec2(0.0, uTime * 2.4));
  vec3 col = mix(vec3(0.07, 0.015, 0.01), vec3(0.75, 0.16, 0.0), smoothstep(0.38, 0.68, heat));
  col = mix(col, vec3(1.0, 0.78, 0.25), smoothstep(0.66, 0.85, heat));
  float front = a * (1.0 - a) * 4.0;
  o = vec4(col * a + vec3(1.0, 0.55, 0.1) * front * inside, max(a, front * inside * 0.7));
}
