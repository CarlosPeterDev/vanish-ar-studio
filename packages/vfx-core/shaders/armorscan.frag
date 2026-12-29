in vec2 vUv;
out vec4 o;
// A scan beam runs down the body leaving a wireframe, then runs back up and takes it away.
float lines(float x) { return 1.0 - smoothstep(0.03, 0.13, abs(fract(x) - 0.5)); }
void main() {
  float g = gone();
  float top = uBox.y - uBox.w - 0.06, height = 2.0 * uBox.w + 0.12;
  float down = clamp(g / 0.5, 0.0, 1.0), up = clamp((g - 0.55) / 0.4, 0.0, 1.0);
  float beamDown = top + down * height;
  float scanned = smoothstep(beamDown + 0.008, beamDown - 0.008, vUv.y) * step(0.001, down);
  float cut = mix(1.15, -0.15, up);
  float removed = step(cut, vUv.y) * step(0.001, up);
  // Wireframe wrapped round the body: lines curve as on a cylinder.
  vec2 q = (vUv - uBox.xy) / max(uBox.zw, vec2(0.05));
  float round_ = asin(clamp(q.x, -0.98, 0.98));
  float wire = max(lines(round_ * 3.2), lines(q.y * 11.0 + q.x * q.x * 2.2));
  wire = max(wire, lines(round_ * 1.6 + q.y * 5.5) * 0.6);
  vec2 px = vec2(0.005 / uAspect, 0.005);
  float edge = abs(dot(self(vUv + vec2(px.x, 0.0)) - self(vUv - vec2(px.x, 0.0)), vec3(0.33))) + abs(dot(self(vUv + vec2(0.0, px.y)) - self(vUv - vec2(0.0, px.y)), vec3(0.33)));
  float r = region(vUv);
  float contour = smoothstep(0.05, 0.4, r) * (1.0 - smoothstep(0.55, 0.98, r));
  vec3 ink = vec3(0.2, 0.85, 1.0);
  float lum = dot(self(vUv), vec3(0.3, 0.6, 0.1));
  vec3 suit = self(vUv) * 0.22 + ink * lum * 0.25 + ink * (wire * 0.6 * uIntensity + (edge * 2.6 + contour) * uEdge);
  vec3 colour = mix(mix(self(vUv), suit, scanned), room(vUv), removed);
  float live = step(0.001, g) * (1.0 - smoothstep(0.92, 1.0, g));
  float beam = exp(-pow((vUv.y - beamDown) * 55.0, 2.0)) * (1.0 - step(1.0, down)) + exp(-pow((vUv.y - cut) * 55.0, 2.0)) * step(0.001, up) * (1.0 - step(1.0, up));
  colour += (ink + 0.35) * beam * live;
  // Your hands probe the scan.
  for (int i = 0; i < 2; i++) {
    vec2 h = i == 0 ? uHands.xy : uHands.zw;
    if (h.x < 0.0) continue;
    float d = length((vUv - h) * vec2(uAspect, 1.0));
    float ping = exp(-pow((d - fract(uTime * 0.9) * 0.16) * 55.0, 2.0)) + exp(-pow((d - 0.075) * 140.0, 2.0)) * step(0.4, fract(atan(vUv.y - h.y, (vUv.x - h.x) * uAspect) * 2.0 + uTime));
    colour += ink * ping * live * uIntensity * 0.8;
  }
  o = paint(colour, body(vUv));
}
