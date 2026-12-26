layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0);
  float life = fract(c + uTime * (0.2 + 0.25 * a));
  vec2 pos = uBox.xy + vec2((a * 2.0 - 1.0) * uBox.z, uBox.w - b * uBox.w * 1.4 - life * 0.3);
  float size = (0.03 + 0.06 * life) * clamp(uAspect, 0.6, 1.0);
  vCorner = aPos.xy;
  vColor = vec4(vec3(0.12 + 0.2 * b), 0.45 * smoothstep(0.0, 0.5, uCoverage) * sin(life * 3.14159));
  gl_Position = vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0);
}
