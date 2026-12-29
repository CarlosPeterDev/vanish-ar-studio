in vec2 vUv;
out vec4 o;
// Quantum jump: the body is drawn up into streams of energy, feet first.
void main() {
  float g = gone(), on = smoothstep(0.0, 0.2, g);
  float column = floor(vUv.x * uAspect * 90.0);
  float pull = smoothstep(0.1, 0.85, g);
  vec2 centre = vec2(uBox.x, uBox.y);
  vec2 p = (vUv - centre) * vec2(uAspect, 1.0);
  float twist = sin(length(p) * 22.0 - uTime * 9.0) * 0.035 * uDistort * on * pull;
  vec2 uv = vUv + vec2(twist / uAspect, pull * (0.02 + 0.22 * rnd(column)) * uDistort);
  float streak = pow(noise(vec2(column * 0.7, vUv.y * 9.0 + uTime * 7.0)), 3.0);
  vec3 energy = vec3(0.38, 0.16, 0.95) * (0.35 + dot(self(uv), vec3(0.5))) + vec3(0.3, 0.95, 0.9) * streak * 1.6 * uEdge;
  vec3 warped = mix(self(uv), energy, smoothstep(0.0, 0.65, g) * 0.9);
  float n = 0.6 * (1.0 - headDown(vUv)) + 0.4 * noise(vec2(column * 0.31, vUv.y * 14.0));
  float age = g * 1.2 - 0.07 - n;
  vec3 colour = mix(mix(self(vUv), warped, on), room(vUv), step(0.0, age));
  float live = on * (1.0 - smoothstep(0.88, 1.0, g));
  colour += vec3(0.5, 0.9, 1.0) * exp(-pow(age * 14.0, 2.0)) * uEdge * live;
  colour += vec3(0.55, 0.35, 1.0) * exp(-pow(p.x * 16.0, 2.0)) * sin(3.14159 * g) * 0.35 * live;
  o = paint(colour, body(vUv));
}
