// Frost Magic: an icy breath round the hand, a turning snow crystal on the palm and falling flakes.
in vec2 vUv;
out vec4 o;
uniform vec4 uPalm0, uPalm1;   // centre.xy (image uv), palm length in picture heights, openness
uniform float uHandCount;
uniform vec2 uLm[42];
vec2 sq(vec2 uv) { return uv * vec2(uAspect, 1.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0.0, 1.0)); }
vec4 lay(vec4 under, vec3 colour, float alpha) { float a = clamp(alpha, 0.0, 0.97); return vec4(colour * a, a * 0.8) + under * (1.0 - a * 0.8); }

float crystal(vec2 p, float turn) {
  float d = length(p);
  if (d > 1.15) return 0.0;
  float a = atan(p.y, p.x) + turn;
  a = abs(mod(a, 1.0471976) - 0.5235988);     // six-fold
  vec2 q = vec2(cos(a), sin(a)) * d;
  float spine = seg(q, vec2(0.0), vec2(1.0, 0.0));
  for (int k = 1; k <= 3; k++) {
    float x = float(k) * 0.24;
    spine = min(spine, seg(q, vec2(x, 0.0), vec2(x + 0.17, 0.2 - float(k) * 0.03)));
  }
  return exp(-spine * spine / 0.0006) + 0.3 * exp(-spine * 14.0);
}
vec4 hand(vec4 c, vec4 palm, int base, float side) {
  float r = max(palm.z, 0.02);
  vec2 centre = sq(palm.xy), p = (sq(vUv) - centre) / r;
  if (dot(p, p) > 16.0) return c;
  float mist = fbm(p * 1.8 + vec2(uTime * 0.5 * side, uTime * 0.9));
  c = lay(c, vec3(0.55, 0.82, 1.0), exp(-dot(p, p) * 0.55) * mist * 0.85);
  // Ice creeping along the fingers.
  float ice = 1e3;
  for (int k = 0; k < 5; k++) {
    vec2 a = sq(uLm[base + 1 + k * 4]), m = sq(uLm[base + 3 + k * 4]), b = sq(uLm[base + 4 + k * 4]);
    ice = min(ice, min(seg(sq(vUv), a, m), seg(sq(vUv), m, b)));
  }
  float glint = pow(noise(p * 14.0 + floor(uTime * 6.0) * 0.37), 5.0);
  c = lay(c, vec3(0.86, 0.96, 1.0), (1.0 - smoothstep(0.08, 0.2, ice / r + (noise(p * 8.0) - 0.5) * 0.14)) * (0.35 + 1.3 * glint));
  float star = crystal(p / (0.55 + 0.75 * palm.w), uTime * 0.6 * side);
  c = lay(c, vec3(0.9, 0.98, 1.0), star * (0.35 + 0.65 * palm.w));
  return c;
}
void main() {
  vec4 c = vec4(0.0);
  if (uHandCount > 0.5) c = hand(c, uPalm0, 0, 1.0);
  if (uHandCount > 1.5) c = hand(c, uPalm1, 21, -1.0);
  // Snow drifting down around the hands.
  float near = 0.0;
  if (uHandCount > 0.5) { vec2 d = (sq(vUv) - sq(uPalm0.xy)) / max(uPalm0.z * 2.0, 0.06); near = exp(-dot(d, d)); }
  if (uHandCount > 1.5) { vec2 d = (sq(vUv) - sq(uPalm1.xy)) / max(uPalm1.z * 2.0, 0.06); near = max(near, exp(-dot(d, d))); }
  for (int layer = 0; layer < 2; layer++) {
    float n = 16.0 + float(layer) * 11.0;
    vec2 g = sq(vUv) * n + vec2(sin(vUv.y * 9.0 + uTime) * 0.4, -uTime * (1.6 + float(layer)));
    vec2 cell = floor(g), at = 0.2 + 0.6 * vec2(hash(cell), hash(cell + 9.0));
    float flake = step(0.72, hash(cell + 4.0)) * (1.0 - smoothstep(0.04, 0.16, length(fract(g) - at)));
    c = lay(c, vec3(0.95, 0.98, 1.0), flake * near);
  }
  o = c * uCoverage;
}
