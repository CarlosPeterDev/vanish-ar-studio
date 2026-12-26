precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  float g = max(0.0, 1.0 - length(vCorner));
  o = vec4(vColor.rgb * g * g * vColor.a * 1.8, g * vColor.a);
}
