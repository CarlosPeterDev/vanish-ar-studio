in vec2 vUv;
out vec4 o;
// The picture of you breaks into shifting, colour-split blocks that drop out.
void main() {
  float g = gone();
  float tick = floor(uTime * 12.0);
  vec2 block = floor(vUv * vec2(14.0 * uAspect, 30.0));
  float band = step(0.72, hash(vec2(block.y, tick)));
  float shift = (hash(vec2(block.y, tick + 3.0)) - 0.5) * 0.16 * band * smoothstep(0.0, 0.3, g) * (1.0 - g * 0.6) / uAspect;
  vec2 uv = vUv + vec2(shift, 0.0);
  float split = 0.018 * g * (1.0 + band);
  vec3 broken = vec3(self(uv + vec2(split, 0.0)).r, self(uv).g, self(uv - vec2(split, 0.0)).b);
  broken += vec3(0.0, 0.8, 0.7) * step(0.965, hash(block + tick)) * g;
  float gonePiece = step(hash(block + 17.0) + 0.04, g * 1.12);
  float inside = max(body(vUv), body(uv) * band * (1.0 - gonePiece) * step(g, 0.9));
  o = paint(mix(broken, room(vUv), gonePiece), inside);
}
