in vec2 vUv;
out vec4 o;
// The body turns to water from the head down and pours away.
void main() {
  float g = gone();
  float column = noise(vec2(vUv.x * 55.0 * uAspect, 0.0));
  float d = g * 1.3 - 0.12 - (0.75 * headDown(vUv) + 0.25 * noise(vUv * vec2(9.0 * uAspect, 9.0)));
  float liquid = smoothstep(-0.35, -0.02, d), taken = smoothstep(0.0, 0.1, d);
  vec2 flow = vec2(sin(vUv.y * 55.0 - uTime * 9.0 + column * 6.0) * 0.012 / uAspect, -liquid * (0.04 + 0.09 * column)) * liquid;
  vec3 wet = self(vUv + flow);
  wet = mix(wet, wet * vec3(0.55, 0.85, 1.1) + vec3(0.02, 0.09, 0.16), liquid);
  float shine = pow(noise(vec2(vUv.x * 70.0 * uAspect, vUv.y * 9.0 - uTime * 5.0)), 6.0);
  wet += vec3(0.75, 0.93, 1.0) * shine * liquid * 1.6;
  vec3 colour = mix(wet, room(vUv + flow * 0.5 * (1.0 - g)), taken);
  float inside = body(vUv);
  // Streams running down below what has already let go.
  float stream = smoothstep(0.68, 0.9, column) * body(vUv - vec2(0.0, 0.07)) * (1.0 - inside) * smoothstep(0.15, 0.5, g) * linger();
  stream *= step(0.45, noise(vec2(vUv.x * 90.0, vUv.y * 14.0 - uTime * 7.0)));
  colour = mix(colour, vec3(0.6, 0.84, 1.0), step(inside, 0.01));
  o = paint(colour, max(inside * max(taken, liquid), stream * 0.8));
}
