layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
// Square pieces of your own picture, thrown out of the blocks as they break.
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 grid = vec2(30.0 * uAspect, 30.0);
  vec2 born = uBox.xy + (vec2(fract(id * 0.754877666 + 0.57), fract(id * 0.569840296 + 0.11)) * 2.0 - 1.0) * (uBox.zw + 0.01);
  vec2 cell = floor(born * grid);
  float age = progress() * 1.2 - 0.07 - (0.35 * headDown((cell + 0.5) / grid) + 0.65 * hash(cell));
  float here = step(0.4, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(age, 0.3 + 0.35 * a);
  vec2 dir = vec2(cos(c * 6.28), sin(c * 6.28) - 0.4);
  vec2 pos = born + dir * age * (0.1 + 0.3 * b) * vec2(1.0 / uAspect, 1.0);
  float size = (0.006 + 0.011 * a) * (1.0 - smoothstep(0.2, 0.65, age));
  vColor = vec4(self(born) * 1.25, 1.0);
  vCorner = aPos.xy;
  gl_Position = here > 0.0 ? vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
