// Fireball: a ball of turbulent flame rising off each palm.
in vec2 vUv;
out vec4 o;
uniform vec4 uPalm0, uPalm1;   // centre.xy (image uv), palm length in picture heights, openness
uniform float uHandCount;
uniform vec2 uLm[42];
vec2 sq(vec2 uv) { return uv * vec2(uAspect, 1.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0.0, 1.0)); }
vec4 lay(vec4 under, vec3 colour, float alpha) { float a = clamp(alpha, 0.0, 0.97); return vec4(colour * a, a * 0.8) + under * (1.0 - a * 0.8); }

vec4 ball(vec4 c, vec4 palm, float seed) {
  float r = max(palm.z, 0.02);
  vec2 p = (vUv - palm.xy) * vec2(uAspect, 1.0) / r;
  p.y += 0.85;                                   // floats just above the palm
  if (dot(p, p) > 14.0) return c;
  float t = uTime + seed;
  // Flames stretch upwards: the higher the point, the further the noise drags it.
  vec2 q = p;
  q.y = p.y < 0.0 ? p.y / (1.0 + 1.3 * noise(vec2(p.x * 2.3 + seed, p.y * 1.4 + t * 5.0))) : p.y;
  float n = fbm(q * 2.4 + vec2(seed, t * 3.6));
  float d = length(q) + (n - 0.5) * 1.15;
  float fire = 1.0 - smoothstep(0.45, 1.05, d);
  float core = exp(-dot(p, p) * 3.2);
  vec3 colour = mix(vec3(0.75, 0.08, 0.0), vec3(1.0, 0.45, 0.02), smoothstep(0.15, 0.6, fire));
  colour = mix(colour, vec3(1.0, 0.85, 0.35), smoothstep(0.65, 1.0, fire * (0.6 + n)));
  colour = mix(colour, vec3(1.0, 0.98, 0.88), core);
  c = lay(c, vec3(1.0, 0.4, 0.04), exp(-dot(p, p) * 0.45) * 0.38 * (0.85 + 0.3 * noise(vec2(t * 8.0, 0.0))));
  c = lay(c, colour, max(fire, core));
  // Embers.
  vec2 g = vec2(p.x * 5.0 + sin(p.y * 3.0 + t) * 0.5, p.y * 5.0 + t * 7.0);
  float spark = step(0.93, hash(floor(g))) * smoothstep(0.3, 0.05, length(fract(g) - 0.5));
  return lay(c, vec3(1.0, 0.7, 0.2), spark * exp(-p.x * p.x * 1.2) * step(p.y, -0.3) * smoothstep(-3.2, -1.0, p.y));
}
void main() {
  vec4 c = vec4(0.0);
  if (uHandCount > 0.5) c = ball(c, uPalm0, 1.0);
  if (uHandCount > 1.5) c = ball(c, uPalm1, 7.0);
  o = c * uCoverage;
}
