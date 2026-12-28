layout(location = 0) in vec3 aPos;
out vec2 vSource;
out vec2 vCorner;
out float vAlpha;
void main() {
  float id = float(gl_InstanceID);
  vec2 cell = vec2(mod(id, 12.0), floor(id / 12.0));
  vec2 lo = uBox.xy - uBox.zw - 0.02, size = 2.0 * (uBox.zw + 0.02) / vec2(12.0, 22.0);
  vec2 born = lo + (cell + 0.5) * size;
  float age = progress() - (0.2 + 0.7 * hash(cell));
  float here = step(0.45, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(age, 0.8);
  float a = rnd(id + 1.0), turn = (rnd(id + 2.0) - 0.5) * 9.0 * age;
  vec2 pos = born + vec2((born.x - uBox.x) * 0.9 * age + (a - 0.5) * 0.12 * age, -0.08 * age + 1.5 * age * age);
  vec2 local = aPos.xy * size * 0.5;
  vec2 square = local * vec2(uAspect, 1.0);
  square = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * square;
  vSource = born + local;
  vCorner = aPos.xy;
  vAlpha = 1.0 - smoothstep(0.35, 0.8, age);
  gl_Position = here > 0.0 ? vec4(toClip(pos + square / vec2(uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
