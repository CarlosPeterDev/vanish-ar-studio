// Hand Magic: a turning rune circle on each palm when two hands are up; a warm glow behind a single hand.
in vec2 vUv;
out vec4 o;
uniform vec4 uPalm0, uPalm1;   // centre.xy (image uv), palm length in picture heights, openness
uniform float uHandCount;
float ring(float d, float at, float w) { float x = (d - at) / w; return exp(-x * x); }
float square(vec2 p, float turn, float size) {
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p;
  return ring(max(abs(q.x), abs(q.y)), size, 0.008);
}
float runes(float d, float angle, float from, float to, float count) {
  float v = (d - from) / (to - from), u = angle / 6.2831853 * count;
  if (v <= 0.0 || v >= 1.0) return 0.0;
  float cell = mod(floor(u), count);
  vec2 g = vec2(fract(u) * 1.5 - 0.25, v * 1.3 - 0.15);
  if (g.x <= 0.0 || g.x >= 1.0 || g.y <= 0.0 || g.y >= 1.0) return 0.0;
  vec2 s = floor(g * vec2(3.0, 4.0)), f = fract(g * vec2(3.0, 4.0));
  float lit = step(0.5, hash(vec2(cell * 13.0 + s.x, s.y + count)));
  float upright = step(0.5, hash(vec2(cell + s.y * 7.0, s.x)));
  return lit * (1.0 - smoothstep(0.2, 0.34, abs(mix(f.y, f.x, upright) - 0.5)));
}
vec4 shield(vec4 palm, float side) {
  float open = smoothstep(0.2, 0.6, palm.w);
  float radius = palm.z * mix(0.85, 2.1, palm.w);
  vec2 p = (vUv - palm.xy) * vec2(uAspect, 1.0) / max(radius, 0.01);
  float d = length(p);
  if (d > 1.45) return vec4(0.0);
  float angle = atan(p.y, p.x), t = uTime * side;
  float lines = ring(d, 1.0, 0.014) + ring(d, 0.945, 0.008) + ring(d, 0.73, 0.012) + ring(d, 0.5, 0.009)
    + 0.8 * ring(d, 0.3, 0.02);
  lines += square(p, t * 0.7, 0.5) + square(p, t * 0.7 + 0.785, 0.5) + 0.6 * square(p, -t * 1.1, 0.34);
  lines += runes(d, angle + t * 0.55, 0.77, 0.92, 34.0) + 0.8 * runes(d, angle - t * 0.9, 0.55, 0.68, 22.0);
  float spoke = abs(fract((angle - t * 0.35) / 6.2831853 * 16.0) - 0.5);
  lines += 0.7 * smoothstep(0.47, 0.5, spoke) * step(0.5, d) * step(d, 0.73);
  lines *= open;
  // Sparks thrown off the rim; a closed fist has only these.
  float dash = hash(vec2(floor((angle - t * 3.0) * 14.0), floor(d * 26.0) + floor(uTime * 12.0)));
  float sparks = step(0.82, dash) * ring(d, 1.07, 0.09) * (0.7 + 0.3 * (1.0 - open));
  float core = exp(-d * d * 22.0) * (0.55 + 0.45 * open);
  float glow = exp(-abs(d - 0.97) * 7.0) * 0.45 * open + 0.14 * open * step(d, 1.0) + exp(-d * d * 3.0) * 0.3;
  float power = lines + sparks + core + glow;
  vec3 colour = mix(vec3(0.95, 0.28, 0.0), vec3(1.0, 0.66, 0.12), clamp(lines + sparks, 0.0, 1.0));
  colour = mix(colour, vec3(1.0, 0.96, 0.8), clamp(core * 1.4 + (lines - 0.9), 0.0, 1.0));
  float alpha = clamp(power, 0.0, 0.94);
  return vec4(colour * alpha, alpha * 0.82);
}
void main() {
  o = vec4(0.0);
  if (uHandCount > 1.5) {
    vec4 a = shield(uPalm0, 1.0), b = shield(uPalm1, -1.0);
    o = a + b * (1.0 - a.a);
  } else if (uHandCount > 0.5) {
    vec2 p = (vUv - uPalm0.xy) * vec2(uAspect, 1.0) / max(uPalm0.z, 0.01);
    float flicker = 0.85 + 0.3 * noise(vec2(uTime * 7.0, 0.0));
    float glow = exp(-dot(p, p) * 1.3) * 0.4 * flicker;
    o = vec4(vec3(1.0, 0.55, 0.08) * glow, glow * 0.45);
  }
  o *= uCoverage;
}
