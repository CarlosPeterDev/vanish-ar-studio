in vec2 vUv;
out vec4 o;
// Your part of reality breaks: rows slip, colours split, then blocks drop out one by one.
void main() {
  float g = gone(), on = smoothstep(0.0, 0.2, g);
  vec2 grid = vec2(30.0 * uAspect, 30.0);
  vec2 cell = floor(vUv * grid);
  float n = 0.35 * headDown((cell + 0.5) / grid) + 0.65 * hash(cell);
  float age = g * 1.2 - 0.07 - n;
  float unstable = smoothstep(-0.45, 0.0, age);
  float row = floor(vUv.y * 38.0), beat = floor(uTime * 11.0);
  float slip = (hash(vec2(row, beat)) - 0.5) * step(0.62 - 0.3 * g, hash(vec2(row + 17.0, beat))) * 0.16 * uDistort * on * (0.35 + unstable);
  vec2 uv = vUv + vec2(slip / uAspect, 0.0);
  float split = (0.006 + 0.018 * unstable) * on * uDistort / uAspect;
  vec3 broken = vec3(self(uv + vec2(split, 0.0)).r, self(uv).g, self(uv - vec2(split, 0.0)).b);
  broken += (hash(cell + beat) - 0.5) * 0.35 * unstable;
  float off = step(0.0, age);
  vec3 colour = mix(mix(self(vUv), broken, on), room(vUv), off);
  float live = on * (1.0 - smoothstep(0.88, 1.0, g));
  vec2 f = fract(vUv * grid);
  float border = 1.0 - smoothstep(0.02, 0.14, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  vec3 neon = hash(cell + 3.0) > 0.5 ? vec3(1.0, 0.15, 0.7) : vec3(0.1, 0.95, 1.0);
  colour += neon * border * exp(-pow(age * 9.0, 2.0)) * uEdge * live;
  float inside = max(body(vUv), body(uv) * (1.0 - off) * on);
  o = paint(colour, inside);
}
