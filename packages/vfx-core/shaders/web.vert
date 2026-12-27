// Hand Magic with one hand: a flickering golden web wrapped round the fingers, with flames rising from it.
layout(location = 0) in vec3 aPos;
out vec2 vCorner;
out vec4 vColor;
uniform vec2 uLm[42];          // 21 landmarks per hand, image uv
uniform vec4 uPalm0;
uniform float uHandCount;
vec2 wobble(float n, float speed) {
  return vec2(noise(vec2(n, uTime * speed)), noise(vec2(uTime * speed, n + 31.0))) - 0.5;
}
void main() {
  float id = float(gl_InstanceID);
  float r = uPalm0.z;
  vec2 scale = vec2(uAspect, 1.0);
  bool flame = id > uCount * 0.68;
  vec2 from, to;
  float heat, alpha, width;
  if (!flame) {
    int i = int(rnd(id + 1.0) * 20.999);
    // Join to a neighbour: the next joint along, or the same joint on the next finger.
    float pick = rnd(id + 2.0);
    int j = pick < 0.34 ? max(i - 1, 0) : pick < 0.67 ? min(i + 4, 20) : min(i + 5, 20);   // the diagonal makes triangles
    float seed = floor(uTime * 11.0 + rnd(id) * 7.0);
    from = uLm[i] * scale + wobble(id + seed * 3.1, 2.0) * r * 0.9;
    to = uLm[j] * scale + wobble(id * 1.7 + seed, 2.0) * r * 0.9;
    if (length(to - from) > r * 1.1) to = from + normalize(to - from) * r * 1.1;
    heat = 0.55 + 0.45 * rnd(id + 3.0) * rnd(id + 6.0);
    alpha = 0.45 + 0.55 * rnd(id + 4.0);
    width = r * (0.0035 + 0.006 * rnd(id + 5.0));
  } else {
    int tips[6] = int[6](8, 12, 16, 20, 4, 9);
    vec2 base = uLm[tips[int(mod(id, 6.0))]] * scale;
    float life = fract(uTime * (0.55 + 0.5 * rnd(id + 1.0)) + rnd(id + 2.0));
    vec2 sway = wobble(id, 2.5) * r * 1.2 * life;
    from = base + vec2((rnd(id + 3.0) - 0.5) * r * 0.5, -life * r * 1.9) + sway;
    float turn = rnd(id + 4.0) * 6.28 + uTime * 3.0;
    to = from + vec2(cos(turn), sin(turn)) * r * 0.34 * (1.0 - life);
    heat = 0.6 * (1.0 - life);
    alpha = 1.0 - life * life;
    width = r * 0.008 * (1.0 - 0.6 * life);
  }
  vec2 dir = to - from;
  float len = max(length(dir), 0.0001);
  dir /= len;
  vec2 side = vec2(-dir.y, dir.x);
  vec2 pos = from + dir * (aPos.x * 0.5 + 0.5) * len + side * aPos.y * width * 2.6;
  vec3 colour = mix(mix(vec3(0.85, 0.12, 0.0), vec3(1.0, 0.55, 0.02), clamp(heat * 2.0, 0.0, 1.0)), vec3(1.0, 0.95, 0.68), clamp(heat * 2.0 - 1.0, 0.0, 1.0));
  vColor = vec4(colour, alpha * uCoverage);
  vCorner = aPos.xy;
  bool show = uHandCount > 0.5 && uHandCount < 1.5;
  gl_Position = show ? vec4(toClip(pos / scale), 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
