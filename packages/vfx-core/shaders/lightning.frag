in vec2 vUv;
out vec4 o;
float bolt(vec2 p, float seed, float t) {
  float x = p.x - (fbm(vec2(p.y * 7.0 + seed, t)) - 0.5) * 0.32 - (noise(vec2(p.y * 38.0, t * 3.0 + seed)) - 0.5) * 0.035;
  return 0.0035 / (abs(x) + 0.0025);
}
void main() {
  vec2 p = (vUv - uBox.xy) * vec2(uAspect, 1.0);
  float t = floor(uTime * 18.0);
  float w = uBox.z * uAspect;
  float e = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float off = (rnd(t + fi * 7.0) * 2.0 - 1.0) * (w + 0.08);
    e += bolt(p - vec2(off, 0.0), fi * 13.0, t);
    vec2 q = p - vec2(off, (rnd(t + fi) - 0.5) * 0.6);          // side branch
    float side = rnd(t + fi * 3.0) > 0.5 ? 1.0 : -1.0;
    e += bolt(vec2(q.y - side * q.x * 0.6, q.x * side), fi * 29.0, t) * step(0.0, q.x * side) * step(q.x * side, 0.25) * 0.7;
  }
  float r = region(vUv);
  float inside = smoothstep(0.03, 0.4, r);
  float flash = grow(clamp(fbm(vUv * vec2(20.0, 12.0) + t), 0.0, 1.0)) * inside;
  float near = smoothstep(0.0, 0.3, uCoverage) * max(inside, 0.15);
  vec3 plasma = mix(vec3(0.35, 0.55, 1.0), vec3(0.95, 0.98, 1.0), smoothstep(0.25, 0.75, fbm(vUv * 12.0 - uTime * 4.0)));
  vec3 arcs = vec3(0.55, 0.75, 1.0) * e * near;
  float a = max(flash, clamp(e * near, 0.0, 1.0));
  o = vec4(plasma * flash + arcs, a);
}
