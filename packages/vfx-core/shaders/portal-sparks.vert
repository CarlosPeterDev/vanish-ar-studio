layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  float life = fract(c + uTime * (1.0 + a));
  float full = mix(length(uBox.zw * vec2(uAspect, 1.0)) + 0.1, 2.2, uFull);
  float R = full * smoothstep(0.0, 1.0, uCoverage) * 1.04;
  float ang = a * 6.28318 + uTime * 2.0;
  vec2 radial = vec2(cos(ang), sin(ang)), tang = vec2(-radial.y, radial.x);
  vec2 p = radial * R + (tang * 0.14 + radial * 0.08 * b) * life;
  vec2 pos = uBox.xy + p * vec2(1.0 / uAspect, 1.0);
  vec2 v = aPos.xy * vec2(0.022, 0.0025);
  v = tang * v.x + radial * v.y;
  vCorner = aPos.xy;
  vColor = vec4(1.0, 0.55 + 0.35 * b, 0.1, (1.0 - life) * smoothstep(0.0, 0.1, uCoverage));
  gl_Position = vec4(toClip(pos + v * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0);
}
