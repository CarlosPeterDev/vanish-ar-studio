layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 born = uBox.xy + (vec2(rnd(id + 4.0), rnd(id + 5.0)) * 2.0 - 1.0) * uBox.zw;
  float age = progress() * 1.2 - 0.07 - (0.55 * headDown(born) + 0.45 * fbm(born * vec2(9.0 * uAspect, 9.0)));
  float here = step(0.35, region(clamp(born, 0.0, 1.0))) * step(-0.08, age);
  float t = max(age, 0.0);
  vec2 heading = vec2((a - 0.5) * 1.1 / uAspect, -0.3 - 0.5 * b);
  vec2 pos = born + heading * t * (0.4 + 0.6 * t) + vec2(sin(uTime * 3.0 + c * 6.28) / uAspect, cos(uTime * 4.0 + a * 6.28)) * 0.025 * min(t * 4.0, 1.0);
  float flap = 0.18 + 0.82 * abs(sin(uTime * (9.0 + 5.0 * b) + c * 6.28));
  float size = (0.026 + 0.024 * c) * smoothstep(-0.08, 0.14, age);
  float tilt = (a - 0.5) * 0.9;
  vec3 wing = b < 0.45 ? vec3(1.0, 0.55, 0.04) : b < 0.75 ? vec3(0.1, 0.55, 1.0) : vec3(0.75, 0.3, 0.95);
  vColor = vec4(wing, 1.0 - smoothstep(0.55, 0.95, age));
  vCorner = aPos.xy;
  vec2 q = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * (aPos.xy * vec2(flap, 0.8));
  gl_Position = here > 0.0 ? vec4(toClip(pos + q * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
