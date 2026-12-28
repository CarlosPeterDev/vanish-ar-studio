in vec2 vUv;
out vec4 o;
// Cut into ribbons that slide away left and right.
void main() {
  float g = gone();
  float row = floor(vUv.y * 34.0);
  float side = mod(row, 2.0) * 2.0 - 1.0;
  float go = max(g * 1.4 - 0.4 * hash(vec2(row, 2.0)), 0.0);
  vec2 from = vec2(vUv.x - side * go * go * 1.25, vUv.y);
  float ribbon = (from.x > 0.0 && from.x < 1.0) ? body(from) : 0.0;
  float cut = 1.0 - smoothstep(0.0, 0.1, abs(fract(vUv.y * 34.0) - 0.02));
  vec3 piece = self(from) + vec3(0.7, 0.9, 1.0) * cut * smoothstep(0.0, 0.1, go) * 0.9;
  o = paint(mix(room(vUv), piece, ribbon), max(body(vUv), ribbon));
}
