precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  float a = smoothstep(1.0, 0.55, length(vCorner)) * vColor.a;
  o = vec4(vColor.rgb * a, a);
}
