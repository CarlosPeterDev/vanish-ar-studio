layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0), d = rnd(id + 4.0);
  vec2 born = uBox.xy + (vec2(a, b) * 2.0 - 1.0) * (uBox.zw + 0.05);
  float life = fract(c + uTime * (0.5 + 0.8 * d));
  vec2 pos = born + vec2(sin(uTime * 3.0 + a * 20.0) * 0.03 + life * (b - 0.3) * 0.2, -life * (0.18 + 0.35 * d));
  float size = (0.0025 + 0.006 * c * c) * (1.0 - life * 0.6) * step(0.5, region(clamp(born, 0.0, 1.0)))
    * step(abs(1.0 - born.y - (gone() * 1.3 - 0.37)), 0.14);      // only along the burning front
  float show = smoothstep(0.0, 0.25, uCoverage) * (1.0 - life);
  vCorner = aPos.xy;
  vColor = vec4(mix(vec3(1.0, 0.85, 0.4), vec3(1.0, 0.25, 0.02), life), show);
  gl_Position = vec4(toClip(pos + aPos.xy * size * vec2(1.0 / uAspect, 1.6)), 0.0, 1.0);
}
