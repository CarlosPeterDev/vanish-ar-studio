precision highp float;
uniform float uCoverage;
in float vShade;
in vec2 vLocal;
out vec4 o;
void main() {
  float a = smoothstep(0.0, 0.06, uCoverage);
  // Lit leading edge and wing bones so overlapping bats still read as separate animals.
  float rim = smoothstep(-0.07, -0.27, vLocal.y);
  float bone = 1.0 - smoothstep(0.0, 0.025, abs(fract(abs(vLocal.x) * 3.4) - 0.5) * 0.3);
  vec3 col = mix(vec3(0.015, 0.012, 0.025), vec3(0.13, 0.085, 0.17), vShade * vShade);
  col += vec3(0.25, 0.14, 0.36) * rim * (0.35 + 0.65 * vShade) + vec3(0.06, 0.04, 0.09) * bone;
  o = vec4(col * a, a);
}
