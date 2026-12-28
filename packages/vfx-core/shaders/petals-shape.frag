precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  vec2 p = vCorner;
  float wide = 0.82 * sqrt(max(1.0 - p.y * p.y, 0.0)) * (0.55 + 0.45 * (p.y + 1.0) * 0.5);
  float notch = smoothstep(0.62, 1.0, p.y) * (1.0 - smoothstep(0.0, 0.28, abs(p.x)));
  float a = smoothstep(0.0, 0.12, wide - abs(p.x) - notch * 0.5) * vColor.a;
  vec3 colour = vColor.rgb * (0.65 + 0.5 * (p.y + 1.0) * 0.5) + vec3(0.25) * exp(-pow((p.x - 0.25) * 4.0, 2.0)) * 0.6;
  o = vec4(colour * a, a);
}
