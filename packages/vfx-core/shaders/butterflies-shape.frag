precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  vec2 p = vec2(abs(vCorner.x), vCorner.y);
  float upper = length((p - vec2(0.48, 0.34)) / vec2(0.52, 0.5));
  float lower = length((p - vec2(0.36, -0.38)) / vec2(0.38, 0.42));
  float shape = min(upper, lower);
  float wing = smoothstep(1.04, 0.94, shape);
  float body = smoothstep(0.09, 0.05, p.x) * smoothstep(0.7, 0.55, abs(p.y));
  vec3 colour = mix(vColor.rgb, vColor.rgb * 0.5 + 0.5, smoothstep(0.55, 0.0, shape));
  colour = mix(colour, vec3(0.05, 0.02, 0.04), max(smoothstep(0.72, 0.9, shape), body));
  colour += vec3(1.0) * step(0.94, fract(sin(dot(floor(p * 9.0), vec2(12.9898, 78.233))) * 43758.5453)) * smoothstep(0.75, 0.9, shape);
  float a = max(wing, body) * vColor.a;
  o = vec4(colour * a, a);
}
