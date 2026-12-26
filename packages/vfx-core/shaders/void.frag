in vec2 vUv;
out vec4 o;
void main() {
  vec2 p = (vUv - uBox.xy) * vec2(uAspect, 1.0);
  float d = length(p), a = atan(p.y, p.x);
  float r = region(vUv);
  float inside = smoothstep(0.04, 0.5, r);
  float twist = a + d * 9.0 - uTime * 2.5;
  float arm = fbm(vec2(cos(twist), sin(twist)) * 2.0 + d * 5.0);
  float al = grow(clamp(d / (length(uBox.zw * vec2(uAspect, 1.0)) + 0.1), 0.0, 1.0)) * inside;
  vec3 col = mix(vec3(0.015, 0.0, 0.05), vec3(0.45, 0.12, 0.85), smoothstep(0.45, 0.8, arm));
  col += vec3(0.1, 0.7, 0.9) * smoothstep(0.68, 0.9, arm);
  vec2 sp = vec2(a * 22.0, d * 30.0 + uTime * 5.0);
  col += step(0.985, hash(floor(sp))) * smoothstep(0.45, 0.0, length(fract(sp) - 0.5));
  float rim = inside * (1.0 - smoothstep(0.5, 1.0, r));
  col += vec3(0.7, 0.3, 1.0) * rim;
  o = vec4(col * al, al);
}
