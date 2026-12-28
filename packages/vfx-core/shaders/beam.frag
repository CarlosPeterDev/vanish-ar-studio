in vec2 vUv;
out vec4 o;
// A column of light takes you: you brighten, stretch thin and are beamed up.
void main() {
  float g = gone(), p = progress();
  float bright = smoothstep(0.02, 0.4, g), thin = smoothstep(0.3, 0.9, g);
  float x = (vUv.x - uBox.x) / max(1.0 - thin, 0.04) + uBox.x;
  vec2 from = vec2(x, vUv.y + thin * thin * 0.5);
  float you = (from.x > 0.0 && from.x < 1.0 && from.y < 1.0) ? body(from) : 0.0;
  you *= 1.0 - smoothstep(0.85, 1.0, g);
  vec3 lit = mix(self(from), vec3(0.75, 0.93, 1.0) + 0.25 * step(0.6, noise(vec2(from.x * 90.0 * uAspect, from.y * 40.0 + uTime * 20.0))), bright);
  vec3 colour = mix(room(vUv), lit, you);
  float across = (vUv.x - uBox.x) * uAspect / max(uBox.z * uAspect * (1.15 - 0.75 * thin), 0.02);
  float column = exp(-across * across * 2.2) * smoothstep(0.05, 0.35, p) * linger();
  float streak = 0.6 + 0.4 * noise(vec2(vUv.x * 130.0 * uAspect, vUv.y * 3.0 + uTime * 6.0));
  float spark = step(0.992, hash(floor(vec2(vUv.x * 150.0 * uAspect, vUv.y * 90.0 + uTime * 50.0)))) * column * 2.0;
  float light = clamp(column * streak * 0.75 + spark, 0.0, 0.92);
  float inside = body(vUv);
  float a = max(max(inside, you), light);
  colour = mix(mix(room(vUv), colour, max(inside, you)), vec3(0.72, 0.92, 1.0), light);
  o = paint(colour, a);
}
