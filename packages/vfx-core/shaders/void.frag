in vec2 vUv;
out vec4 o;
void main() {
  // The person's own picture is wound into a hole in the middle of their body.
  float g = gone();
  float inside = smoothstep(0.04, 0.4, region(vUv));
  vec2 p = (vUv - uBox.xy) * vec2(uAspect, 1.0);
  float R = length(uBox.zw * vec2(uAspect, 1.0)) + 0.05;
  float d = length(p) / R;
  float turn = g * g * 9.0 * (1.0 - clamp(d, 0.0, 1.0));
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p / max(1.0 - g * g, 0.001);
  vec2 from = q / vec2(uAspect, 1.0) + uBox.xy;
  float still = step(0.0, from.x) * step(from.x, 1.0) * step(0.0, from.y) * step(from.y, 1.0);
  float person = smoothstep(0.25, 0.65, region(from)) * still * (1.0 - smoothstep(0.82, 0.99, g));
  vec3 col = mix(room(vUv), self(from), person);
  float arms = fbm(vec2(atan(p.y, p.x) * 2.0 + d * 9.0 - uTime * 3.0, d * 6.0));
  float glow = sin(g * 3.14159);
  col += vec3(0.55, 0.2, 1.0) * glow * smoothstep(0.5, 0.85, arms) * (1.0 - clamp(d, 0.0, 1.0)) * 1.1;
  col = mix(col, vec3(0.0), glow * (1.0 - smoothstep(0.02, 0.16 * g + 0.02, d)));
  col += vec3(0.6, 0.35, 1.0) * glow * exp(-abs(d - 0.17 * g - 0.02) * 40.0);
  float a = inside * smoothstep(0.0, 0.04, g);
  o = vec4(col * a, a);
}
