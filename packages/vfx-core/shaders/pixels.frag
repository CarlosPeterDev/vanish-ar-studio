in vec2 vUv;
out vec4 o;
void main() {
  vec2 grid = vec2(48.0 * uAspect, 48.0);
  vec2 cell = floor(vUv * grid), f = fract(vUv * grid);
  vec2 cuv = (cell + 0.5) / grid;
  float inside = step(0.04, region(cuv));
  float n = clamp(0.6 * hash(cell) + 0.4 * cuv.y, 0.0, 1.0);
  float on = step(0.001, grow(n) - 0.5 * step(uCoverage, 0.999) * hash(cell + floor(uTime * 14.0)) * 0.6) * inside;
  if (uCoverage >= 0.999) on = inside;
  float h = hash(cell + floor(uTime * 9.0));
  vec3 col = h > 0.93 ? vec3(0.9, 1.0, 1.0) : mix(vec3(0.01, 0.09, 0.13), vec3(0.0, 0.75, 0.7), h * h * h);
  float edge = step(0.08, f.x) * step(0.08, f.y);
  col *= 0.55 + 0.45 * edge;
  o = vec4(col * on, on);
}
