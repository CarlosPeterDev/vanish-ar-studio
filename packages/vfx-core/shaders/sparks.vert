layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  float life = fract(c + uTime * (1.2 + a));
  float ang = a * 6.28318;
  float R = length(uBox.zw * vec2(uAspect, 1.0)) * smoothstep(0.0, 1.0, uCoverage);
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 pos = uBox.xy + dir * (R * (0.55 + 0.5 * b) + life * 0.2) * vec2(1.0 / uAspect, 1.0) + vec2(0.0, life * life * 0.15);
  float size = 0.003 + 0.007 * b;
  vec2 v = aPos.xy * vec2(size * 3.5, size * 0.5);            // stretched along the flight direction
  v = vec2(dir.x * v.x - dir.y * v.y, dir.y * v.x + dir.x * v.y);
  vCorner = aPos.xy;
  vColor = vec4(mix(vec3(1.0, 0.9, 0.6), vec3(0.5, 0.7, 1.0), c), (1.0 - life) * smoothstep(0.0, 0.2, uCoverage));
  gl_Position = vec4(toClip(pos + v * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0);
}
