in vec2 vUv;
out vec4 o;
// You melt like wax: you slump from the head down, run in drips and spread into a pool that sinks away.
void main() {
  float g = gone();
  float base = min(uBox.y + uBox.w, 1.0);
  float column = noise(vec2(vUv.x * 11.0 * uAspect, 1.0)) * 0.7 + noise(vec2(vUv.x * 31.0 * uAspect, 7.0)) * 0.3;
  // What is left of the height in this column; the slow columns hang on as long drips.
  float height = max(1.0 - smoothstep(0.0, 0.92, g) * (0.62 + 0.55 * column), 0.02);
  float up = max(base - vUv.y, 0.0) / height;
  vec2 from = vec2(vUv.x, base - up);
  // The lower it gets, the wider it spreads.
  float spread = 1.0 + 1.1 * g * exp(-(base - vUv.y) * 7.0);
  from.x = uBox.x + (from.x - uBox.x) / spread + sin(vUv.y * 30.0 + column * 9.0) * 0.006 * g / uAspect;
  float wax = from.y > 0.0 && vUv.y <= base ? body(from) : 0.0;
  wax *= 1.0 - smoothstep(0.8, 0.99, g);
  vec3 soft = self(from);
  float gloss = pow(noise(vec2(vUv.x * 55.0 * uAspect, from.y * 5.0)), 6.0);
  soft = soft * (1.0 - 0.22 * g) + vec3(1.0, 0.96, 0.9) * gloss * smoothstep(0.0, 0.3, g) * 0.8;
  vec3 colour = mix(room(vUv), soft, wax);
  o = paint(colour, max(body(vUv), wax));
}
