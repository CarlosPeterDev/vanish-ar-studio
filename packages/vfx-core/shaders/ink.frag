in vec2 vUv;
out vec4 o;
// Black ink blooms through you, then clears and takes you with it.
void main() {
  float g = gone(), inside = body(vUv);
  vec2 q = vUv * vec2(uAspect, 1.0) * 6.0;
  vec2 warp = vec2(fbm(q + uTime * 0.22), fbm(q + 4.7 - uTime * 0.18));
  float n = fbm(q + warp * 2.2), m = fbm(q * 1.4 + warp.yx * 2.6 + 9.0);
  float inked = smoothstep(0.0, 0.08, g * 1.7 - 0.06 - n);
  float cleared = smoothstep(0.0, 0.07, g * 1.45 - 0.38 - m);
  cleared = max(cleared, smoothstep(0.9, 1.0, g));
  vec3 ink = vec3(0.015, 0.012, 0.04) + vec3(0.12, 0.09, 0.3) * pow(warp.x, 3.0);
  vec3 colour = mix(mix(self(vUv), ink, inked), room(vUv), cleared);
  float wisp = smoothstep(0.55, 0.8, n) * body(vUv + (warp - 0.5) * 0.14) * (1.0 - inside) * smoothstep(0.2, 0.6, g) * (1.0 - cleared) * linger();
  colour = mix(colour, ink, step(inside, 0.01));
  o = paint(colour, max(inside, wisp * 0.9));
}
