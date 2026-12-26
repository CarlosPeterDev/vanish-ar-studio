in vec2 vUv;
out vec4 o;
float glyph(vec2 p, float seed) {             // p in 0..1: a few hashed strokes
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 a = vec2(rnd(seed + fi), rnd(seed + fi + 3.1)), b = vec2(rnd(seed + fi + 6.2), rnd(seed + fi + 9.3));
    a = 0.2 + 0.6 * a; b = 0.2 + 0.6 * b;
    vec2 pa = p - a, ba = b - a;
    float d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0));
    v = max(v, 1.0 - smoothstep(0.035, 0.08, d));
  }
  return v;
}
float ring(vec2 p, float r, float spin) {
  float d = length(p), a = atan(p.y, p.x) / 6.28318 + uTime * spin;
  float lines = (1.0 - smoothstep(0.003, 0.012, abs(d - r))) + (1.0 - smoothstep(0.002, 0.008, abs(d - r * 0.84)));
  float band = (d - r * 0.855) / (r * 0.125);
  if (band > 0.0 && band < 1.0) lines += glyph(vec2(fract(a * 26.0), band), floor(fract(a) * 26.0) + r * 50.0);
  return lines;
}
void main() {
  vec2 p = (vUv - uBox.xy) * vec2(uAspect, 1.0);
  float full = length(uBox.zw * vec2(uAspect, 1.0)) + 0.1;
  full = mix(full, 2.2, uFull);
  float R = full * smoothstep(0.0, 1.0, uCoverage);
  float d = length(p), ang = atan(p.y, p.x);
  float inside = 1.0 - smoothstep(R * 0.98, R * 1.02 + 0.002, d);
  inside *= step(0.001, uCoverage);
  float swirl = fbm(vec2(cos(ang + d * 4.0 - uTime), sin(ang + d * 4.0 - uTime)) * 2.6 + d * 7.0 - uTime);
  vec3 col = mix(vec3(0.12, 0.025, 0.0), vec3(1.0, 0.45, 0.04), pow(swirl, 1.8));
  col += vec3(1.0, 0.8, 0.35) * pow(max(0.0, fbm(vec2(cos(ang - uTime * 0.5), sin(ang - uTime * 0.5)) * 6.0 + d * 18.0)), 5.0) * 3.0;
  float fade = smoothstep(0.0, 0.08, uCoverage);
  float g = ring(p, max(R, 0.02) * 1.04, 0.06) + ring(p, max(R, 0.02) * 0.7, -0.11);
  // Two smaller rings anchored on the hands.
  for (int i = 0; i < 2; i++) {
    vec2 h = i == 0 ? uHands.xy : uHands.zw;
    if (h.x >= 0.0) g += ring((vUv - h) * vec2(uAspect, 1.0), 0.11, i == 0 ? 0.2 : -0.2);
  }
  float glow = exp(-abs(d - R) * 22.0) * 0.8;
  vec3 gold = vec3(1.0, 0.68, 0.16);
  float a = inside;
  o = vec4(col * a + gold * (g + glow) * fade, max(a, min(1.0, g + glow * 0.5) * fade));
}
