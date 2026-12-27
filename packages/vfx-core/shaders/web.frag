precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  // A thin hot line inside a soft halo.
  float y = abs(vCorner.y);
  float line = smoothstep(0.42, 0.2, y), halo = pow(max(1.0 - y, 0.0), 2.0) * 0.45;
  float a = clamp(line + halo, 0.0, 1.0) * vColor.a;
  o = vec4(vColor.rgb * a, a * 0.75);
}
