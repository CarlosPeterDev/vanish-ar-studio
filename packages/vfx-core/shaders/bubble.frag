precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 o;
void main() {
  float d = length(vCorner);
  if (d > 1.0) discard;
  float rim = smoothstep(0.55, 0.97, d);
  vec3 sheen = 0.6 + 0.4 * cos(vec3(0.0, 2.1, 4.2) + atan(vCorner.y, vCorner.x) * 2.0 + d * 6.0);
  float glint = exp(-dot(vCorner - vec2(-0.38, 0.42), vCorner - vec2(-0.38, 0.42)) * 34.0);
  vec3 colour = mix(vColor.rgb, sheen, 0.35 + 0.65 * rim) + glint;
  float a = clamp(0.14 + rim * 0.72 + glint, 0.0, 1.0) * vColor.a * smoothstep(1.0, 0.94, d);
  o = vec4(colour * a, a);
}
