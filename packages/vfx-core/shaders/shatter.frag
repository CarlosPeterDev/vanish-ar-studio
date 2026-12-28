in vec2 vUv;
out vec4 o;
// Cracks run across you, then pieces drop out (the falling shards are drawn on top).
void main() {
  float g = gone(), inside = body(vUv);
  vec2 lo = uBox.xy - uBox.zw - 0.02, size = 2.0 * (uBox.zw + 0.02);
  vec2 at = (vUv - lo) / size * vec2(12.0, 22.0), cell = floor(at);
  float fallen = step(0.2 + 0.7 * hash(cell), g);
  vec2 f = fract(at);
  float edge = 1.0 - smoothstep(0.02, 0.09, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) + 0.06 * noise(at * 3.0));
  float crack = edge * step(noise(cell * 1.7), g * 4.0);
  vec3 glass = self(vUv) + vec3(0.85, 0.95, 1.0) * crack;
  o = paint(mix(glass, room(vUv), fallen), inside);
}
