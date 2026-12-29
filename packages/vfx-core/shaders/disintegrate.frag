in vec2 vUv;
out vec4 o;
// A blue holographic body that breaks into light, head first. The particles come from disintegrate.vert.
void main() {
  float g = gone(), on = smoothstep(0.0, 0.2, g);
  vec2 px = vec2(0.004 / uAspect, 0.004);
  float lum = dot(self(vUv), vec3(0.3, 0.6, 0.1));
  float edge = abs(dot(self(vUv + vec2(px.x, 0.0)) - self(vUv - vec2(px.x, 0.0)), vec3(0.33))) + abs(dot(self(vUv + vec2(0.0, px.y)) - self(vUv - vec2(0.0, px.y)), vec3(0.33)));
  float r = region(vUv);
  float rim = smoothstep(0.05, 0.4, r) * (1.0 - smoothstep(0.55, 0.98, r));
  vec3 holo = vec3(0.02, 0.14, 0.45) + vec3(0.12, 0.55, 0.85) * lum;
  holo *= 1.0 - 0.28 * uIntensity * (0.5 + 0.5 * sin(vUv.y * 560.0 - uTime * 15.0));
  holo += vec3(0.25, 0.6, 1.0) * exp(-pow((fract(vUv.y * 1.4 - uTime * 0.55) - 0.5) * 16.0, 2.0)) * 0.45 * uIntensity;
  holo += vec3(0.55, 0.9, 1.0) * (edge * 3.0 + rim * 0.8) * uEdge;
  float n = 0.55 * headDown(vUv) + 0.45 * fbm(vUv * vec2(9.0 * uAspect, 9.0));
  float age = g * 1.2 - 0.07 - n;
  float off = step(0.0, age);
  vec3 seen = mix(self(vUv), mix(room(vUv), holo, 0.86), on);
  vec3 colour = mix(seen, room(vUv), off);
  colour += vec3(0.6, 0.93, 1.0) * exp(-pow(age * 22.0, 2.0)) * uEdge * on * (1.0 - smoothstep(0.9, 1.0, g));
  o = paint(colour, body(vUv));
}
