layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
float release(vec2 uv) {
  float height = clamp((uv.y - (uBox.y - uBox.w)) / max(2.0 * uBox.w, 0.05), 0.0, 1.0);
  return clamp(0.7 * height + 0.3 * fbm(uv * vec2(11.0 * uAspect, 11.0)), 0.0, 1.0);
}
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 born = uBox.xy + (vec2(rnd(id + 4.0), rnd(id + 5.0)) * 2.0 - 1.0) * (uBox.zw + 0.015);
  float age = progress() * 1.22 - 0.08 - release(born);
  float here = step(0.4, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(born.y, 1.0);
  // Flakes drift up and a little sideways, swaying as they go.
  vec2 drift = vec2((a - 0.5) * 0.22 / uAspect, -0.08 - 0.34 * b);
  vec2 sway = vec2(sin(age * 9.0 + c * 6.28) / uAspect, cos(age * 7.0 + a * 6.28)) * 0.03 * age;
  vec2 pos = born + drift * age * (0.35 + age) + sway;
  float turn = uTime * (2.0 + 4.0 * a) + c * 6.28;
  float size = (0.0035 + 0.008 * c * c) * (1.0 - 0.55 * clamp(age, 0.0, 1.0));
  float glint = pow(0.5 + 0.5 * sin(turn * 1.7), 6.0);
  vec3 gold = mix(mix(vec3(0.86, 0.5, 0.02), vec3(1.0, 0.8, 0.2), b), vec3(1.0, 0.98, 0.85), glint);
  vColor = vec4(mix(self(born), gold, smoothstep(0.0, 0.07, age)), 1.0 - smoothstep(0.45, 1.0, age));
  vCorner = aPos.xy;
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (aPos.xy * vec2(1.0, 0.65));
  gl_Position = here > 0.0 ? vec4(toClip(pos + q * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
