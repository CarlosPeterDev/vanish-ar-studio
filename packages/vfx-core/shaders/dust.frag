in vec2 vUv;
out vec4 o;
// When each point of the body lets go: a ragged front sweeping across from one side.
float release(vec2 uv) { return clamp(0.55 * uv.x + 0.45 * fbm(uv * vec2(7.0 * uAspect, 7.0)), 0.0, 1.0); }
void main() {
  float inside = smoothstep(0.05, 0.3, region(vUv));
  float n = release(vUv) + (hash(floor(vUv * vec2(260.0 * uAspect, 260.0))) - 0.5) * 0.09;
  float d = gone() * 1.2 - 0.07 - n;
  float taken = step(0.0, d);
  float ash = smoothstep(-0.12, 0.0, d);                                   // skin turns grey just before it goes
  vec3 body = self(vUv);
  body = mix(body, vec3(dot(body, vec3(0.3, 0.6, 0.1))) * vec3(0.7, 0.62, 0.55), ash * 0.8);
  float a = max(taken, ash) * inside * step(0.0005, gone());
  o = vec4(mix(body, room(vUv), taken) * a, a);
}
