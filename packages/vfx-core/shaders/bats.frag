precision highp float;
uniform float uCoverage;
in float vShade;
out vec4 o;
void main() {
  float a = smoothstep(0.0, 0.08, uCoverage);
  vec3 col = mix(vec3(0.01, 0.006, 0.018), vec3(0.14, 0.07, 0.22), vShade * vShade);
  o = vec4(col * a, a);
}
