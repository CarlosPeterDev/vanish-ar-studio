precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  float edge = step(0.72, max(abs(vCorner.x), abs(vCorner.y)));
  o = vec4((vColor.rgb + edge * vec3(0.1, 0.7, 0.8)) * vColor.a, vColor.a);
}
