layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 born = uBox.xy + (vec2(fract(id * 0.754877666 + 0.29), fract(id * 0.569840296 + 0.43)) * 2.0 - 1.0) * (uBox.zw + 0.01);
  float age = progress() * 1.2 - 0.07 - (0.6 * (1.0 - headDown(born)) + 0.4 * noise(vec2(floor(born.x * uAspect * 90.0) * 0.31, born.y * 14.0)));
  float here = step(0.4, region(clamp(born, 0.0, 1.0))) * step(0.0, age) * step(age, 0.35 + 0.35 * a);
  float swirl = age * 14.0 + c * 6.28 + uTime * 3.0;
  vec2 pos = born + vec2(sin(swirl) * 0.05 * age / uAspect, -(0.35 + 0.8 * b) * age);
  vec2 size = vec2(0.0022, 0.008 + 0.03 * age) * (0.6 + a);
  vColor = vec4(mix(vec3(0.5, 0.25, 1.0), vec3(0.5, 1.0, 0.95), b), (1.0 - smoothstep(0.2, 0.65, age)) * smoothstep(0.0, 0.05, age));
  vCorner = aPos.xy;
  gl_Position = here > 0.0 ? vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
