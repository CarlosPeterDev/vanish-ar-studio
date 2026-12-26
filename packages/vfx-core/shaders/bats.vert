// Instanced, stateless flight: position is a pure function of (instance, time), so it is deterministic.
precision highp float;
layout(location = 0) in vec3 aPos;   // x, y, wing weight (0 body .. 1 tip)
uniform float uTime, uCoverage, uDispersing, uAspect, uCount;
uniform vec4 uBox;                   // subject centre.xy and half-size.zw, image uv
out float vShade;
float h(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
void main() {
  float id = float(gl_InstanceID);
  float a = h(id + 1.0), b = h(id + 2.0), c = h(id + 3.0), d = h(id + 4.0);
  // Home position: a sunflower spread over the subject box, so coverage is even.
  float r = sqrt((id + 0.5) / uCount), th = id * 2.39996 + uTime * (0.5 + a) * (b > 0.5 ? 1.0 : -1.0);
  vec2 home = uBox.xy + vec2(cos(th), sin(th)) * r * uBox.zw * 1.15;
  home += vec2(sin(uTime * (2.0 + c * 3.0) + a * 6.28), cos(uTime * (2.4 + d * 2.0) + b * 6.28)) * 0.035;
  float ang = c * 6.28318 + (uTime * 0.3);
  vec2 away = uBox.xy + vec2(cos(ang), sin(ang) * 0.8 - 0.25 * d) * (1.25 + 0.5 * a);
  float t = smoothstep(a * 0.35, 0.65 + a * 0.35, uCoverage);
  vec2 bend = vec2(-sin(ang), cos(ang)) * sin(t * 3.14159) * (0.18 + 0.2 * b) * (uDispersing > 0.5 ? -1.0 : 1.0);
  vec2 centre = mix(away, home, t) + bend;
  float size = (0.045 + 0.075 * d * d) * (0.75 + 0.45 * t);
  float flap = sin(uTime * (13.0 + 9.0 * b) + a * 6.28);
  float w = aPos.z;
  vec2 v = vec2(aPos.x * (1.0 - 0.28 * w * abs(flap)), aPos.y - flap * w * w * 0.55);
  float roll = sin(uTime * 1.7 + c * 6.28) * 0.35;
  v = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * v;
  vec2 uv = centre + v * size * vec2(1.0 / uAspect, 1.0);
  vShade = d;
  gl_Position = vec4(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
}
