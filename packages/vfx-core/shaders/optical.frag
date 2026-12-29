in vec2 vUv;
out vec4 o;
// Optical cloaking: the body turns into a bending lens, then into the room behind it.
void main() {
  float g = gone(), on = smoothstep(0.0, 0.22, g);
  float n = 0.5 * headDown(vUv) + 0.5 * fbm(vUv * vec2(uAspect, 1.0) * 3.5);
  float done = smoothstep(n - 0.12, n + 0.12, g * 1.24 - 0.12);
  vec2 wave = vec2(noise(vUv * 16.0 + uTime * 1.5), noise(vUv * 16.0 - uTime * 1.2 + 7.0)) - 0.5;
  float e = 0.012;
  vec2 slope = vec2(region(vUv + vec2(e, 0.0)) - region(vUv - vec2(e, 0.0)), region(vUv + vec2(0.0, e)) - region(vUv - vec2(0.0, e)));
  vec2 bend = (wave * 0.055 - slope * 0.045) * uDistort * (1.0 - done);
  vec3 lens = mix(self(vUv + bend), room(vUv + bend * 1.4), smoothstep(0.1, 0.7, g));
  lens.r = mix(lens.r, room(vUv + bend * 1.9).r, 0.35 * smoothstep(0.3, 0.8, g));
  vec3 colour = mix(mix(self(vUv), lens, on), room(vUv), done);
  float r = region(vUv);
  float rim = smoothstep(0.05, 0.4, r) * (1.0 - smoothstep(0.55, 0.98, r));
  float front = exp(-pow((g * 1.24 - 0.12 - n) * 13.0, 2.0));
  float ripple = 0.6 + 0.4 * sin((vUv.y + wave.x * 0.3) * 160.0 - uTime * 11.0);
  colour += vec3(0.45, 0.75, 1.0) * (rim * 0.55 + front * 0.5 * ripple) * uEdge * on * (1.0 - smoothstep(0.86, 1.0, g));
  o = paint(colour, body(vUv));
}
