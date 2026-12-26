// What lies beneath every effect: live video, or the lighting-matched clean plate.
precision mediump float;
uniform sampler2D uVideo, uPlate;
uniform float uUsePlate;
uniform vec3 uGain;
in vec2 vUv;
out vec4 o;
void main() {
  vec3 c = uUsePlate > 0.5 ? texture(uPlate, vUv).rgb * uGain : texture(uVideo, vUv).rgb;
  o = vec4(c, 1.0);
}
