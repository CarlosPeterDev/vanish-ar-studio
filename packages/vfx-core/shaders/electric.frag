// Electric Hands: arcs crawling between the fingertips, and leaping from hand to hand.
in vec2 vUv;
out vec4 o;
uniform vec4 uPalm0, uPalm1;   // centre.xy (image uv), palm length in picture heights, openness
uniform float uHandCount;
uniform vec2 uLm[42];
vec2 sq(vec2 uv) { return uv * vec2(uAspect, 1.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0.0, 1.0)); }
vec4 lay(vec4 under, vec3 colour, float alpha) { float a = clamp(alpha, 0.0, 0.97); return vec4(colour * a, a * 0.8) + under * (1.0 - a * 0.8); }

// Distance to a jagged path from a to b that redraws itself many times a second.
float bolt(vec2 p, vec2 a, vec2 b, float seed, float amp) {
  vec2 d = b - a;
  float len = max(length(d), 1e-4);
  vec2 x = d / len, q = vec2(dot(p - a, x), dot(p - a, vec2(-x.y, x.x)));
  float s = clamp(q.x / len, 0.0, 1.0);
  float frame = floor(uTime * 16.0 + seed);
  float off = (noise(vec2(s * 7.0 + seed, frame)) - 0.5) * 2.0 + (noise(vec2(s * 23.0, frame + seed)) - 0.5) * 0.8;
  off *= amp * sin(s * 3.14159);
  return length(vec2(q.x - s * len, q.y - off));
}
float light(float d, float w) { return exp(-d * d / (w * w)) + 0.35 * exp(-d / (w * 6.0)); }
void main() {
  vec4 c = vec4(0.0);
  int hands = int(uHandCount + 0.5);
  vec2 p = sq(vUv);
  float white = 0.0, blue = 0.0;
  for (int h = 0; h < hands; h++) {
    int base = h * 21;
    vec4 palm = h == 0 ? uPalm0 : uPalm1;
    float r = max(palm.z, 0.02);
    vec2 centre = sq(palm.xy);
    float seed = float(h) * 17.0 + floor(uTime * 9.0);
    for (int k = 0; k < 5; k++) {
      vec2 tip = sq(uLm[base + 4 + k * 4]);
      // Between neighbouring tips, and from the palm out to each tip.
      vec2 next = sq(uLm[base + 4 + ((k + 1) % 5) * 4]);
      if (rnd(seed + float(k)) > 0.45) white += light(bolt(p, tip, next, seed + float(k), r * 0.22), r * 0.012);
      if (rnd(seed + float(k) + 5.0) > 0.35) white += 0.7 * light(bolt(p, centre, tip, seed + float(k) * 3.0, r * 0.18), r * 0.01);
      blue += exp(-length(p - tip) / (r * 0.13));
    }
    blue += 0.45 * exp(-dot(p - centre, p - centre) / (r * r * 0.7));
  }
  if (hands == 2) {
    float r = (uPalm0.z + uPalm1.z) * 0.5;
    for (int k = 0; k < 5; k++) {
      vec2 a = sq(uLm[4 + k * 4]), b = sq(uLm[25 + k * 4]);
      float fade = 1.0 - smoothstep(r * 4.0, r * 7.0, length(b - a));
      white += fade * light(bolt(p, a, b, float(k) * 9.0, min(length(b - a) * 0.16, r * 0.9)), r * (k == 2 ? 0.02 : 0.009));
    }
  }
  c = lay(c, vec3(0.15, 0.45, 1.0), blue * 0.5);
  c = lay(c, mix(vec3(0.25, 0.6, 1.0), vec3(0.93, 0.97, 1.0), smoothstep(0.45, 1.1, white)), white);
  o = c * uCoverage * (0.85 + 0.15 * noise(vec2(uTime * 22.0, 3.0)));
}
