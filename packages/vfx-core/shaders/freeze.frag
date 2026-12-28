in vec2 vUv;
out vec4 o;
// Frost creeps over the body, then the ice breaks away cell by cell.
vec3 cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = 8.0, b = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 n = vec2(x, y), c = n + vec2(hash(i + n), hash(i + n + 31.0)) - f;
    float d = dot(c, c);
    if (d < a) { b = a; a = d; id = hash(i + n + 5.0); } else if (d < b) b = d;
  }
  return vec3(sqrt(b) - sqrt(a), id, a);
}
void main() {
  float g = gone(), inside = body(vUv);
  vec3 c = cells(vUv * vec2(uAspect, 1.0) * 24.0);
  float frost = smoothstep(0.0, 0.14, g * 1.9 - fbm(vUv * vec2(7.0 * uAspect, 7.0)) - 0.08);
  vec3 own = self(vUv);
  float lum = dot(own, vec3(0.3, 0.6, 0.1));
  vec3 ice = mix(vec3(0.16, 0.36, 0.6), vec3(0.86, 0.96, 1.0), lum) + (c.y - 0.5) * 0.16;
  ice += vec3(0.8, 0.93, 1.0) * (1.0 - smoothstep(0.0, 0.09, c.x)) * 0.7;
  ice += vec3(1.0) * step(0.985, hash(floor(vUv * vec2(220.0 * uAspect, 220.0)) + floor(uTime * 6.0)));
  float broken = step(0.56 + 0.4 * c.y, g);
  float flash = step(0.5 + 0.4 * c.y, g) * (1.0 - broken);
  vec3 colour = mix(mix(own, ice, frost), vec3(1.0), flash * 0.6);
  o = paint(mix(colour, room(vUv), broken), inside);
}
