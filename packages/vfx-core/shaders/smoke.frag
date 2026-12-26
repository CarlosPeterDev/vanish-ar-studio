in vec2 vUv;
out vec4 o;
void main() {
  vec2 q = vUv * vec2(uAspect, 1.0) * 4.5;
  vec2 w = vec2(fbm(q + vec2(0.0, uTime * 0.5)), fbm(q + vec2(5.2, -uTime * 0.4)));
  float dens = fbm(q * 1.4 + w * 2.6 + vec2(0.0, uTime * 0.7));
  float r = region(vUv + (w - 0.5) * 0.09);
  float inside = smoothstep(0.03, 0.55, r);
  float a = grow(clamp((dens - 0.2) * 1.7, 0.0, 1.0)) * inside;
  float lit = fbm(q * 2.3 + w * 3.0 + vec2(-uTime * 0.3, uTime));
  vec3 col = mix(vec3(0.03, 0.035, 0.05), vec3(0.36, 0.38, 0.46), smoothstep(0.3, 0.8, lit) * dens * 1.3);
  col += vec3(0.25, 0.45, 0.8) * inside * (1.0 - smoothstep(0.5, 1.0, r)) * 0.7;
  o = vec4(col * a, a);
}
