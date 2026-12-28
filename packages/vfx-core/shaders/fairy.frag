// Fairy Dust: twinkling sparks streaming up from every fingertip.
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
  vec2 p = sq(vUv);
  for (int h = 0; h < int(uHandCount + 0.5); h++) {
    float r = max((h == 0 ? uPalm0 : uPalm1).z, 0.02);
    for (int k = 0; k < 5; k++) {
      vec2 tip = sq(uLm[h * 21 + 4 + k * 4]);
      vec2 rel = (p - tip) / r;
      if (abs(rel.x) > 1.6 || rel.y > 0.8 || rel.y < -3.2) continue;
      c = lay(c, vec3(1.0, 0.75, 0.95), exp(-dot(rel, rel) * 24.0));
      for (int i = 0; i < 11; i++) {
        float id = float(h * 55 + k * 11 + i);
        float life = fract(uTime * (0.45 + 0.35 * rnd(id + 1.0)) + rnd(id));
        vec2 at = vec2((rnd(id + 2.0) - 0.5) * 1.5 * life + 0.22 * sin(life * 8.0 + id), -life * (1.2 + 1.8 * rnd(id + 3.0)) + 0.5 * life * life);
        vec2 v = rel - at;
        float size = (0.09 + 0.1 * rnd(id + 4.0)) * (1.0 - life * 0.6);
        float twinkle = 0.55 + 0.45 * sin(uTime * 11.0 + id * 2.7);
        // A four-pointed star.
        float shape = exp(-dot(v, v) / (size * size * 0.2))
          + exp(-abs(v.x) / (size * 0.12) - abs(v.y) / (size * 0.8)) + exp(-abs(v.y) / (size * 0.12) - abs(v.x) / (size * 0.8));
        vec3 hue = rnd(id + 5.0) < 0.45 ? vec3(1.0, 0.86, 0.35) : rnd(id + 6.0) < 0.5 ? vec3(1.0, 0.55, 0.85) : vec3(0.6, 0.85, 1.0);
        c = lay(c, mix(hue, vec3(1.0), exp(-dot(v, v) / (size * size * 0.08))), shape * twinkle * (1.0 - life));
      }
    }
  }
  o = c * uCoverage;
}
