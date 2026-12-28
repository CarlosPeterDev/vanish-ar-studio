in vec2 vUv;
out vec4 o;
// An invisibility cloak: the body turns to bending glass, then to nothing.
void main() {
  float g = gone(), inside = body(vUv);
  float see = smoothstep(0.05, 0.5, g), bend = 1.0 - smoothstep(0.55, 1.0, g);
  vec2 e = vec2(0.02 / uAspect, 0.02);
  vec2 slope = vec2(region(vUv + vec2(e.x, 0.0)) - region(vUv - vec2(e.x, 0.0)), region(vUv + vec2(0.0, e.y)) - region(vUv - vec2(0.0, e.y)));
  vec2 ripple = vec2(noise(vUv * 16.0 + uTime * 1.7), noise(vUv * 16.0 - uTime * 1.9 + 7.0)) - 0.5;
  vec2 off = (slope * 0.06 + ripple * 0.035) * bend;
  vec3 glass = vec3(room(vUv + off * 1.25).r, room(vUv + off).g, room(vUv + off * 0.75).b);
  float rim = clamp(length(slope), 0.0, 1.0) * bend * see;
  glass += vec3(0.55, 0.8, 1.0) * rim * (0.5 + 0.5 * sin(uTime * 7.0 + vUv.y * 30.0)) * 0.55;
  o = paint(mix(self(vUv + off * 0.4 * see), glass, see), inside);
}
