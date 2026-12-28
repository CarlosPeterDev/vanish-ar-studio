layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  vec2 born = uBox.xy + (vec2(rnd(id + 4.0), rnd(id + 5.0)) * 2.0 - 1.0) * (uBox.zw + 0.01);
  float age = progress() * 1.2 - 0.07 - (0.55 * headDown(born) + 0.45 * fbm(born * vec2(9.0 * uAspect, 9.0)));
  float here = step(0.4, region(clamp(born, 0.0, 1.0))) * step(-0.05, age);
  float t = max(age, 0.0);
  vec2 pos = born + vec2((sin(t * 6.0 + c * 6.28) * 0.09 + (a - 0.5) * 0.3 * t) / uAspect, -0.14 * t + (0.25 + 0.35 * b) * t * t);
  float turn = c * 6.28 + uTime * (1.0 + 3.0 * a);
  float flip = 0.35 + 0.65 * abs(cos(uTime * (2.0 + 3.0 * b) + c * 6.28));
  float size = (0.014 + 0.016 * c) * smoothstep(-0.05, 0.1, age);
  vec3 rose = mix(vec3(0.72, 0.02, 0.14), vec3(1.0, 0.42, 0.55), b * b);
  vColor = vec4(rose, 1.0 - smoothstep(0.55, 1.0, age));
  vCorner = aPos.xy;
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (aPos.xy * vec2(flip, 1.0));
  gl_Position = here > 0.0 ? vec4(toClip(pos + q * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
