in vec2 vUv;
out vec4 o;
void main() {
  float inside = smoothstep(0.05, 0.3, region(vUv));
  // The body itself burns away from the feet up: skin and cloth glow, char and leave the room behind.
  float n = clamp(0.5 * fbm(vUv * vec2(9.0 * uAspect, 9.0)) + 0.5 * (1.0 - vUv.y), 0.0, 1.0);
  float d = gone() * 1.3 - 0.12 - n;                       // > 0: already burnt
  float burnt = smoothstep(0.0, 0.02, d);
  float charred = smoothstep(-0.16, -0.02, d);
  float flicker = fbm(vUv * vec2(40.0 * uAspect, 40.0) - vec2(0.0, uTime * 3.0));
  float edge = smoothstep(-0.055, -0.005, d) * (1.0 - burnt);
  vec3 body = self(vUv);
  body = mix(body, body * vec3(0.16, 0.09, 0.07), charred);
  body += vec3(1.0, 0.42, 0.04) * edge * (0.5 + 1.1 * flicker) + vec3(1.0, 0.85, 0.45) * edge * edge * step(0.55, flicker);
  float a = max(burnt, charred) * inside * step(0.0005, gone());
  o = vec4(mix(body, room(vUv), burnt) * a, a);
}
