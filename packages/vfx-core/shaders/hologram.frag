in vec2 vUv;
out vec4 o;
// You turn into a failing hologram and switch off line by line.
void main() {
  float g = gone(), on = smoothstep(0.0, 0.25, g);
  float line = floor(vUv.y * 70.0);
  float jitter = step(0.86 - 0.3 * g, hash(vec2(line, floor(uTime * 14.0))));
  vec2 uv = vUv + vec2((hash(vec2(line, floor(uTime * 20.0))) - 0.5) * 0.09 * jitter * on / uAspect, 0.0);
  float lum = dot(self(uv), vec3(0.3, 0.6, 0.1));
  vec3 holo = vec3(0.05, 0.5, 0.75) + vec3(0.25, 0.75, 0.6) * lum;
  holo *= 0.72 + 0.28 * sin(vUv.y * 620.0 - uTime * 18.0);
  holo += vec3(0.6, 1.0, 1.0) * exp(-pow((fract(vUv.y * 1.3 - uTime * 0.6) - 0.5) * 18.0, 2.0)) * 0.5;
  float solid = 0.5 + 0.25 * sin(uTime * 37.0) * g;
  vec3 seen = mix(room(vUv), holo, solid);
  float off = step(0.32 + 0.45 * hash(vec2(floor(vUv.y * 46.0), 4.0)) + 0.2 * (1.0 - vUv.y), g);
  vec3 colour = mix(mix(self(vUv), seen, on), room(vUv), off);
  float inside = max(body(vUv), body(uv) * jitter * (1.0 - off) * on);
  o = paint(colour, inside);
}
