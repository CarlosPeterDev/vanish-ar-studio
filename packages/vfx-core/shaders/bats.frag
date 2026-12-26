precision highp float;
uniform float uCoverage;
in float vShade;
in vec2 vLocal;
out vec4 o;
float line(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float a = smoothstep(0.0, 0.06, uCoverage);
  vec2 p = vec2(abs(vLocal.x), vLocal.y);
  // Furred body and head, thin membrane stretched over finger bones.
  float body = 1.0 - smoothstep(0.8, 1.15, length((p - vec2(0.0, -0.01)) / vec2(0.1, 0.22)));
  vec2 wrist = vec2(0.42, -0.2);
  float bone = min(line(p, vec2(0.07, -0.05), wrist), line(p, wrist, vec2(1.0, -0.1)));
  bone = min(bone, min(line(p, wrist, vec2(0.78, 0.16)), line(p, wrist, vec2(0.48, 0.22))));
  vec3 membrane = mix(vec3(0.035, 0.022, 0.028), vec3(0.14, 0.075, 0.075), smoothstep(0.1, 0.9, p.x) * vShade);
  membrane *= 0.85 + 0.3 * grain(p * 38.0);                                   // veins and skin grain
  vec3 col = mix(membrane, vec3(0.2, 0.13, 0.11) * (0.4 + 0.6 * vShade), 1.0 - smoothstep(0.008, 0.028, bone));
  vec3 fur = vec3(0.05, 0.036, 0.034) * (0.6 + 0.9 * grain(p * vec2(90.0, 45.0)));
  col = mix(col, fur, body);
  col += vec3(0.16, 0.13, 0.15) * smoothstep(-0.1, -0.27, p.y) * vShade;      // room light on the upper edge
  col += vec3(0.9, 0.45, 0.1) * (1.0 - smoothstep(0.008, 0.02, length(p - vec2(0.028, -0.19))));   // eyes
  col *= 0.6 + 0.9 * vShade;                                                  // far bats are darker, near ones catch light
  o = vec4(col * a, a);
}
