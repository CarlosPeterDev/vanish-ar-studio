in vec2 vUv;
out vec4 o;
// You fade to a pale spirit that lifts out of you and drifts away.
void main() {
  float g = gone(), inside = body(vUv);
  float fade = smoothstep(0.0, 0.85, g);
  vec3 colour = mix(self(vUv), room(vUv), fade);
  float spirit = 0.0;
  for (int i = 1; i <= 3; i++) {
    float k = float(i);
    vec2 up = vec2(sin(uTime * 2.3 + k * 2.0 + vUv.y * 9.0) * 0.016 / uAspect, 0.075 * k * g);
    spirit += body(vUv + up) * (0.34 - 0.07 * k);
  }
  spirit *= smoothstep(0.02, 0.3, g) * linger() * (0.65 + 0.35 * fbm(vUv * 9.0 + vec2(0.0, uTime)));
  colour = mix(colour, vec3(0.78, 0.9, 1.0), clamp(spirit, 0.0, 0.8));
  o = paint(colour, max(inside, spirit * 1.4));
}
