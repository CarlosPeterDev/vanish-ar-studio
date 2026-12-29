in vec2 vUv;
out vec4 o;
// A honeycomb shield that hugs the body and answers your hands. Live: you stay visible.
float hexEdge(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 q = abs(dot(a, a) < dot(b, b) ? a : b);
  return smoothstep(0.38, 0.49, max(q.x, dot(q, s * 0.5)));
}
void main() {
  float r = body(vUv), near = 0.0, far = 1.0;
  for (int i = 0; i < 12; i++) {
    float t = float(i) * 0.5235988;
    vec2 d = vec2(cos(t) / uAspect, sin(t));
    near = max(near, max(body(vUv + d * 0.035), 0.6 * body(vUv + d * 0.07)));
    far = min(far, body(vUv + d * 0.012));
  }
  float shell = near * (1.0 - r), rim = r * (1.0 - far);
  vec2 p = vUv * vec2(uAspect, 1.0);
  float hex = hexEdge(p * 34.0);
  float sweep = 0.55 + 0.45 * sin(vUv.y * 22.0 - uTime * 3.2 + fbm(p * 5.0 + uTime * 0.4) * 4.0);
  float touch = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 h = i == 0 ? uHands.xy : uHands.zw;
    if (h.x < 0.0) continue;
    float d = length((vUv - h) * vec2(uAspect, 1.0));
    touch += exp(-d * d * 90.0) + exp(-pow((d - fract(uTime * 1.1) * 0.45) * 28.0, 2.0)) * (1.0 - fract(uTime * 1.1));
  }
  float energy = shell * (0.25 + hex * 0.75 * uIntensity) * (sweep + touch * 1.6) + rim * uEdge * (0.7 + touch)
    + r * hex * (0.07 + touch * 0.55) * uIntensity + near * hex * touch * 0.6;
  float a = clamp(energy, 0.0, 1.0) * uCoverage;
  vec3 colour = mix(vec3(0.1, 0.65, 1.0), vec3(0.85, 0.98, 1.0), clamp(touch * 0.6 + rim * 0.5, 0.0, 1.0));
  o = vec4(colour * a, a * 0.85);
}
