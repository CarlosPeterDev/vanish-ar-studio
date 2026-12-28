layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 born = uBox.xy + (vec2(rnd(id + 4.0), rnd(id + 5.0)) * 2.0 - 1.0) * (uBox.zw + 0.01);
  float age = progress() * 1.2 - 0.07 - (0.55 * headDown(born) + 0.45 * fbm(born * vec2(9.0 * uAspect, 9.0)));
  float here = step(0.4, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(age, 0.55 + 0.35 * a);
  vec2 pos = born + vec2(sin(age * 7.0 + c * 6.28) * 0.04 / uAspect, -(0.08 + 0.3 * b) * age);
  float size = (0.008 + 0.028 * c * c) * smoothstep(0.0, 0.18, age);
  vColor = vec4(self(born), 1.0 - smoothstep(0.45, 0.9, age));
  vCorner = aPos.xy;
  gl_Position = here > 0.0 ? vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
