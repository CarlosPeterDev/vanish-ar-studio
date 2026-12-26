in vec2 vUv;
out vec4 o;
// When each point of the body lets go: a ragged front sweeping across from one side.
float release(vec2 uv) { return clamp(0.55 * uv.x + 0.45 * fbm(uv * vec2(7.0 * uAspect, 7.0)), 0.0, 1.0); }
void main() {
  vec2 grid = vec2(56.0 * uAspect, 56.0);
  vec2 cell = floor(vUv * grid), cuv = (cell + 0.5) / grid;
  float inside = smoothstep(0.05, 0.3, region(vUv));
  float d = gone() * 1.2 - 0.07 - release(cuv);
  float taken = step(0.0, d);
  float warm = smoothstep(-0.14, 0.0, d);               // blocks light up before they jump
  vec3 body = self(mix(vUv, cuv, warm));
  body = mix(body, body + vec3(0.0, 0.5, 0.55), warm * step(0.55, hash(cell + floor(uTime * 12.0))));
  float a = max(taken, warm) * inside * step(0.0005, gone());
  o = vec4(mix(body, room(vUv), taken) * a, a);
}
