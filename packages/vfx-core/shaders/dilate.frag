// One separable max-filter pass that grows the person mask. uSrcFlip: 1 when uMask is a render target.
precision mediump float;
uniform sampler2D uMask;
uniform vec2 uStep;
uniform float uSrcFlip;
in vec2 vUv;
out vec4 o;
void main() {
  vec2 uv = vec2(vUv.x, mix(vUv.y, 1.0 - vUv.y, uSrcFlip));
  float m = 0.0;
  for (int i = -6; i <= 6; i++) {
    float w = 1.0 - 0.06 * float(abs(i));
    m = max(m, texture(uMask, uv + uStep * float(i)).r * w);
  }
  o = vec4(m);
}
