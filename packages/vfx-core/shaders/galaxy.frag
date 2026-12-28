// Galaxy in Hand: a tilted spiral of stars turning above the palm.
in vec2 vUv;
out vec4 o;
uniform vec4 uPalm0, uPalm1;   // centre.xy (image uv), palm length in picture heights, openness
uniform float uHandCount;
uniform vec2 uLm[42];
vec2 sq(vec2 uv) { return uv * vec2(uAspect, 1.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0.0, 1.0)); }
vec4 lay(vec4 under, vec3 colour, float alpha) { float a = clamp(alpha, 0.0, 0.97); return vec4(colour * a, a * 0.8) + under * (1.0 - a * 0.8); }

vec4 galaxy(vec4 c, vec4 palm, float side) {
  float r = max(palm.z, 0.02);
  vec2 p = (sq(vUv) - sq(palm.xy) + vec2(0.0, r * 0.75)) / (r * (1.1 + 0.9 * palm.w));
  if (dot(p, p) > 4.0) return c;
  c = lay(c, vec3(0.01, 0.0, 0.06), exp(-dot(p * vec2(1.0, 1.5), p * vec2(1.0, 1.5)) * 1.3) * 0.62);   // night behind the stars
  vec2 q = vec2(p.x, p.y * 1.9);                 // seen at a slant
  float d = length(q), a = atan(q.y, q.x) - uTime * 0.7 * side;
  float arms = pow(0.5 + 0.5 * cos(a * 2.0 * side + log(d + 0.05) * 7.0 * side), 2.2);
  float dust = fbm(vec2(cos(a), sin(a)) * d * 5.0 + 3.0);
  float disc = exp(-d * d * 2.3);
  vec3 colour = mix(vec3(0.32, 0.12, 0.85), vec3(0.95, 0.35, 0.75), dust);
  colour = mix(colour, vec3(0.35, 0.75, 1.0), smoothstep(0.55, 0.95, d));
  c = lay(c, colour, disc * (0.2 + arms * (0.5 + dust)));
  c = lay(c, vec3(1.0, 0.9, 0.68), exp(-d * d * 26.0));
  // Stars that turn with the disc.
  vec2 s = vec2(cos(a), sin(a)) * d * 11.0, cell = floor(s);
  float star = step(0.8, hash(cell)) * (1.0 - smoothstep(0.03, 0.2, length(fract(s) - 0.5)));
  c = lay(c, vec3(1.0, 0.98, 0.95), star * exp(-d * d * 1.2) * (0.55 + 0.45 * sin(uTime * 4.0 + hash(cell) * 30.0)));
  return c;
}
void main() {
  vec4 c = vec4(0.0);
  if (uHandCount > 0.5) c = galaxy(c, uPalm0, 1.0);
  if (uHandCount > 1.5) c = galaxy(c, uPalm1, -1.0);
  o = c * uCoverage;
}
