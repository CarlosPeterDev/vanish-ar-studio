layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
// When each point of the body lets go: a ragged front sweeping across from one side.
float release(vec2 uv) { return clamp(0.55 * uv.x + 0.45 * fbm(uv * vec2(7.0 * uAspect, 7.0)), 0.0, 1.0); }
void main() {
  float id = float(gl_InstanceID);
  const float COLS = 40.0, ROWS = 66.0;
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 cell = vec2(mod(id, COLS), floor(id / COLS));
  vec2 born = uBox.xy + ((cell + vec2(a, b)) / vec2(COLS, ROWS) * 2.0 - 1.0) * (uBox.zw + 0.02);
  float age = progress() * 1.2 - 0.07 - release(born);          // time since this piece broke off
  float here = step(0.45, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(born.y, 1.0);
  // Each block of the body keeps its colour, jumps upward and shrinks to a spark.
  vec2 pos = born + vec2((a - 0.5) * 0.12 * age / uAspect, -age * age * (0.35 + 0.5 * b) - age * 0.04);
  pos.x = mix(pos.x, floor(pos.x * 56.0 * uAspect + 0.5) / (56.0 * uAspect), step(c, 0.5));
  float size = 0.0085 * (1.0 - clamp(age, 0.0, 0.85));
  vec3 own = self(born);
  vColor = vec4(mix(own, vec3(0.45, 1.0, 1.0), smoothstep(0.15, 0.7, age)), 1.0 - smoothstep(0.45, 0.95, age));
  vCorner = aPos.xy;
  gl_Position = here > 0.0 ? vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
