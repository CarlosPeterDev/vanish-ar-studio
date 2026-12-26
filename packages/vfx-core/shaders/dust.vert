layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
// When each point of the body lets go: a ragged front sweeping across from one side.
float release(vec2 uv) { return clamp(0.55 * uv.x + 0.45 * fbm(uv * vec2(7.0 * uAspect, 7.0)), 0.0, 1.0); }
void main() {
  float id = float(gl_InstanceID);
  const float COLS = 80.0, ROWS = 130.0;
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 cell = vec2(mod(id, COLS), floor(id / COLS));
  vec2 born = uBox.xy + ((cell + vec2(a, b)) / vec2(COLS, ROWS) * 2.0 - 1.0) * (uBox.zw + 0.02);
  float age = progress() * 1.2 - 0.07 - release(born);          // time since this piece broke off
  float here = step(0.45, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(born.y, 1.0);
  // Carried off by a gusting wind, rising and tumbling.
  vec2 wind = vec2((0.3 + 0.5 * a) / uAspect, -0.12 - 0.3 * b);
  vec2 swirl = vec2(sin(age * 11.0 + c * 6.28 + born.y * 9.0), cos(age * 9.0 + a * 6.28)) * 0.035 * age;
  vec2 pos = born + wind * age * age * 1.4 + wind * age * 0.1 + swirl;
  float size = (0.0022 + 0.0045 * c * c) * (1.0 - 0.5 * clamp(age, 0.0, 1.0));
  vec3 own = self(born);
  vColor = vec4(mix(own, own * vec3(0.55, 0.47, 0.4), smoothstep(0.0, 0.5, age)), 1.0 - smoothstep(0.35, 0.9, age));
  vCorner = aPos.xy;
  gl_Position = here > 0.0 ? vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
