// The person's own colours, brightness, glow and opacity. Identity at the default settings.
uniform vec3 uPrimary, uSecondary, uAccent;
uniform float uTint, uBright, uGlow, uOpacity;
vec3 grade(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 own = l < 0.5 ? mix(uSecondary, uPrimary, l * 2.0) : mix(uPrimary, uAccent, l * 2.0 - 1.0);
  c = mix(c, own, uTint) * uBright;
  return clamp(c + c * c * uGlow, 0.0, 1.0);
}
