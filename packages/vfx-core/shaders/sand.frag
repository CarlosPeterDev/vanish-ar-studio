in vec2 vUv;
out vec4 o;
// A wind from one side strips the body into streaming sand.
float release(vec2 uv) { return clamp(0.65 * (1.0 - clamp((uv.x - uBox.x + uBox.z) / max(2.0 * uBox.z, 0.05), 0.0, 1.0)) + 0.35 * fbm(uv * vec2(14.0 * uAspect, 14.0)), 0.0, 1.0); }
void main() {
  float g = gone(), p = progress(), inside = body(vUv);
  vec2 cell = floor(vUv * vec2(240.0 * uAspect, 240.0));
  float grain = hash(cell);
  float d = g * 1.22 - 0.08 - release(vUv) - (grain - 0.5) * 0.12;
  float taken = step(0.0, d), dry = smoothstep(-0.2, 0.0, d);
  vec3 sand = mix(vec3(0.62, 0.45, 0.24), vec3(0.93, 0.78, 0.5), grain);
  vec3 colour = mix(mix(self(vUv), sand, dry), room(vUv), taken);
  float alpha = inside * max(taken, dry);
  // Grains blown downwind of where they came from.
  float blown = 0.0;
  for (int i = 1; i <= 6; i++) {
    float far = float(i) * 0.055;
    float row = floor(vUv.y * 200.0);
    vec2 from = vUv + vec2(far / uAspect * (0.7 + 0.6 * hash(vec2(row, 3.0))), far * 0.18 * (hash(vec2(row, 9.0)) - 0.3));
    float age = p * 1.22 - 0.08 - release(from) - far * 0.9;
    float fleck = step(0.8 + 0.028 * float(i), hash(vec2(floor(vUv.x * 130.0 * uAspect + uTime * 34.0), row)));
    blown = max(blown, body(from) * step(0.0, age) * step(age, 0.3) * fleck);
  }
  colour = mix(colour, sand, blown * linger());
  o = paint(colour, max(alpha, blown * linger()));
}
