// What lies beneath every effect: live video, or the lighting-matched clean plate.
precision mediump float;
uniform sampler2D uVideo, uPlate;
uniform float uUsePlate, uAspect;
uniform vec3 uGain;
uniform vec4 uWindow;       // two opposite corners (image uv) of the erase window; negative = none
in vec2 vUv;
out vec4 o;
void main() {
  float plate = uUsePlate;
  if (uWindow.x >= 0.0) {
    vec2 centre = (uWindow.xy + uWindow.zw) * 0.5, halfSize = abs(uWindow.zw - uWindow.xy) * 0.5;
    vec2 q = (abs(vUv - centre) - halfSize) * vec2(uAspect, 1.0) + 0.04;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.04;   // rounded rectangle, soft edge, no outline
    plate = max(plate, 1.0 - smoothstep(-0.015, 0.015, d));
  }
  o = vec4(mix(texture(uVideo, vUv).rgb, texture(uPlate, vUv).rgb * uGain, plate), 1.0);
}
