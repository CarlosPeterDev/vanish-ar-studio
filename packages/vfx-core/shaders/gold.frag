in vec2 vUv;
out vec4 o;
// The body lets go from the head down, with a ragged edge.
float release(vec2 uv) {
  float height = clamp((uv.y - (uBox.y - uBox.w)) / max(2.0 * uBox.w, 0.05), 0.0, 1.0);
  return clamp(0.7 * height + 0.3 * fbm(uv * vec2(11.0 * uAspect, 11.0)), 0.0, 1.0);
}
void main() {
  float inside = smoothstep(0.05, 0.3, region(vUv));
  float grain = hash(floor(vUv * vec2(150.0 * uAspect, 150.0)));
  float d = gone() * 1.22 - 0.08 - release(vUv) - (grain - 0.5) * 0.1;
  float taken = step(0.0, d);
  float edge = exp(-pow((d + 0.02) / 0.045, 2.0)) * step(0.0005, gone());
  vec3 gold = mix(vec3(1.0, 0.62, 0.08), vec3(1.0, 0.93, 0.62), grain);
  vec3 colour = mix(self(vUv), room(vUv), taken);
  float spark = step(0.55, hash(floor(vUv * vec2(150.0 * uAspect, 150.0)) + floor(uTime * 9.0)));
  colour = mix(colour, gold, edge * (0.55 + 0.45 * spark));
  float a = max(taken, edge) * inside * step(0.0005, gone());
  o = vec4(colour * a, a);
}
