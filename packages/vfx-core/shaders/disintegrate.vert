layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
// One point for every part of the silhouette: it leaves the moment that part dissolves.
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 born = uBox.xy + (vec2(fract(id * 0.754877666 + 0.13), fract(id * 0.569840296 + 0.71)) * 2.0 - 1.0) * (uBox.zw + 0.01);
  float age = progress() * 1.2 - 0.07 - (0.55 * headDown(born) + 0.45 * fbm(born * vec2(9.0 * uAspect, 9.0)));
  float here = step(0.4, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(age, 0.45 + 0.35 * a);
  vec2 pos = born + vec2(sin(age * 9.0 + c * 6.28) * 0.03 + (a - 0.5) * 0.2 * age, -(0.06 + 0.34 * b) * age) * vec2(1.0 / uAspect, 1.0);
  float size = (0.0035 + 0.008 * c * c) * smoothstep(0.0, 0.05, age);
  vColor = vec4(mix(vec3(0.08, 0.5, 1.0), vec3(0.8, 0.97, 1.0), b * b), 1.0 - smoothstep(0.2, 0.7, age));
  vCorner = aPos.xy;
  gl_Position = here > 0.0 ? vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
