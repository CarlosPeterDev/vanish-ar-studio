in vec2 vUv;
out vec4 o;
// Rings spread across you like water, and you are gone when it settles.
void main() {
  float g = gone(), inside = body(vUv);
  vec2 v = (vUv - uBox.xy) * vec2(uAspect, 1.0);
  float d = length(v);
  float strength = smoothstep(0.0, 0.2, g) * (1.0 - smoothstep(0.7, 1.0, g));
  float wave = sin(d * 85.0 - uTime * 15.0);
  vec2 off = v / max(d, 0.001) * wave * 0.022 * strength / vec2(uAspect, 1.0);
  float clear = smoothstep(0.15, 0.92, g - d * 0.25 + 0.12 * smoothstep(0.8, 1.0, g));
  clear = max(clear, smoothstep(0.9, 1.0, g));
  vec3 colour = mix(self(vUv + off), room(vUv + off * (1.0 - clear)), clear);
  colour += vec3(0.7, 0.9, 1.0) * pow(max(wave, 0.0), 6.0) * strength * 0.4;
  o = paint(colour, inside);
}
