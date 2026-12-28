in vec2 vUv;
out vec4 o;
// A quiet, ragged dissolve that other particles take off from.
void main() {
  float g = gone();
  float d = g * 1.2 - 0.07 - (0.55 * headDown(vUv) + 0.45 * fbm(vUv * vec2(9.0 * uAspect, 9.0)));
  float taken = step(0.0, d);
  float edge = exp(-pow((d + 0.015) / 0.035, 2.0));
  vec3 colour = mix(self(vUv), room(vUv), taken) + vec3(1.0, 0.72, 0.8) * edge * 0.45;
  o = paint(colour, body(vUv) * max(taken, edge));
}
