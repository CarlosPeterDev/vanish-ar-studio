// Energy Orb: a sphere of swirling light; it grows as the hands move apart.
in vec2 vUv;
out vec4 o;
uniform vec4 uPalm0, uPalm1;   // centre.xy (image uv), palm length in picture heights, openness
uniform float uHandCount;
uniform vec2 uLm[42];
vec2 sq(vec2 uv) { return uv * vec2(uAspect, 1.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0.0, 1.0)); }
vec4 lay(vec4 under, vec3 colour, float alpha) { float a = clamp(alpha, 0.0, 0.97); return vec4(colour * a, a * 0.8) + under * (1.0 - a * 0.8); }

void main() {
  vec4 c = vec4(0.0);
  if (uHandCount < 0.5) { o = c; return; }
  vec2 centre; float r, size;
  if (uHandCount > 1.5) {
    vec2 a = sq(uPalm0.xy), b = sq(uPalm1.xy);
    centre = (a + b) * 0.5;
    size = (uPalm0.z + uPalm1.z) * 0.5;
    r = clamp(length(b - a) * 0.27, size * 0.45, size * 2.4);
  } else {
    size = uPalm0.z; r = size * 0.62;
    centre = sq(uPalm0.xy) - vec2(0.0, size * 1.05);
  }
  r = max(r, 0.02);
  vec2 p = (sq(vUv) - centre) / r;
  float d = length(p);
  if (d < 3.0) {
    // Wrap a turning noise field round a ball.
    float z = sqrt(max(1.0 - d * d, 0.0));
    vec2 s = p / (0.55 + z);
    float turn = uTime * 1.6 + d * 3.0;
    s = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * s;
    float n = fbm(s * 2.6 + vec2(uTime * 0.7, -uTime));
    float veins = pow(1.0 - abs(n * 2.0 - 1.0), 7.0);
    float inside = 1.0 - smoothstep(0.93, 1.06, d);
    float rim = exp(-abs(d - 1.0) * 11.0);
    c = lay(c, vec3(0.1, 0.55, 1.0), exp(-d * d * 0.7) * 0.45);
    c = lay(c, mix(vec3(0.05, 0.2, 0.75), vec3(0.35, 0.85, 1.0), n), inside * (0.45 + 0.35 * d * d));
    c = lay(c, vec3(0.8, 0.97, 1.0), inside * veins * 0.85 + rim * 0.75 + exp(-d * d * 9.0) * 0.95);
  }
  // Threads of light drawn in from each palm.
  for (int h = 0; h < int(uHandCount + 0.5); h++) {
    vec4 palm = h == 0 ? uPalm0 : uPalm1;
    vec2 from = sq(palm.xy), q = sq(vUv);
    for (int k = 0; k < 3; k++) {
      vec2 dir = centre - from;
      float s = clamp(dot(q - from, dir) / max(dot(dir, dir), 1e-6), 0.0, 1.0);
      vec2 side = vec2(-dir.y, dir.x) / max(length(dir), 1e-4);
      float wave = sin(s * 9.0 - uTime * 9.0 + float(k) * 2.1) * palm.z * 0.3 * sin(s * 3.14159);
      float dist = length(q - (from + dir * s + side * wave));
      c = lay(c, vec3(0.55, 0.9, 1.0), exp(-dist / (size * 0.025)) * 0.5 * step(r, length(q - centre)));
    }
  }
  o = c * uCoverage;
}
