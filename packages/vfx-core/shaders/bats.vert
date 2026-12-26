layout(location = 0) in vec3 aPos;   // x, y, wing weight (0 body .. 1 tip)
out float vShade;
out vec2 vLocal;
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 2.0), c = rnd(id + 3.0), d = rnd(id + 4.0);
  // The flock: a grid of bats racing sideways across the subject. Even spacing keeps it gap-free at any speed.
  const float COLS = 9.0, ROWS = 30.0, LAYERS = 4.0;
  float cell = floor(id / LAYERS), layer = mod(id, LAYERS);
  float col = mod(cell, COLS), row = floor(cell / COLS);
  bool stray = row >= ROWS;                       // the rest buzz freely around the flock
  vec2 halfBox = uBox.zw + vec2(0.035 / uAspect, 0.03);
  float dir = mod(row + layer, 2.0) < 1.0 ? 1.0 : -1.0;
  float speed = 0.55 + 0.75 * rnd(row * 7.0 + layer);
  float x = fract((col + layer / LAYERS) / COLS + dir * uTime * speed);
  vec2 cellSize = 2.0 * halfBox * vec2(uAspect / COLS, 1.0 / ROWS);   // in picture-height units
  vec2 home = uBox.xy - halfBox + 2.0 * halfBox * vec2(x, (row + 0.5 + layer / LAYERS - 0.5) / ROWS);
  home.y += 0.014 * sin(x * 11.0 + uTime * 9.0 + row * 0.7 + layer);
  float scale = clamp(uAspect, 0.6, 1.0);        // smaller bats on a tall (phone) picture
  float size = clamp(max(cellSize.y * 1.78, cellSize.x * 1.0), 0.038 * scale, 0.14 * scale) * (0.85 + 0.4 * d);
  if (stray) {
    float th = a * 6.2831 + uTime * (2.5 + 3.0 * b) * (c > 0.5 ? 1.0 : -1.0);
    home = uBox.xy + vec2(cos(th), sin(th * 1.3)) * halfBox * (1.05 + 0.4 * d);
    size = (0.03 + 0.04 * c) * scale;
  }
  // Smaller at the outline, so the swarm keeps the shape of the body.
  if (!stray) size *= mix(0.6, 1.0, smoothstep(0.35, 0.95, region(clamp(home, 0.0, 1.0))));
  // Fly in from off screen on a curved path; fly out the other way while dispersing.
  float ang = c * 6.2831;
  // They burst out from close around the body and leave the same way, so the room stays visible.
  vec2 away = uBox.xy + vec2(cos(ang), sin(ang) - 0.3 * d) * (uBox.zw * 1.35 + vec2(0.07 / uAspect, 0.08));
  float t = smoothstep(a * 0.4, 0.6 + a * 0.4, uCoverage);
  vec2 bend = vec2(-sin(ang), cos(ang)) * sin(t * 3.14159) * (0.05 + 0.08 * b) * (uDispersing > 0.5 ? -1.0 : 1.0);
  vec2 centre = mix(away, home, t) + bend;
  // Only the part of the grid that lies over the person forms the swarm.
  if (!stray) size *= smoothstep(0.02, 0.25, region(clamp(home, 0.0, 1.0)));
  size *= smoothstep(0.0, 0.25, t);             // appear as they arrive, vanish as they leave
  float flap = sin(uTime * (22.0 + 14.0 * b) + a * 6.28);
  float w = aPos.z;
  vec2 v = vec2(aPos.x * (1.0 - 0.18 * w * abs(flap)), aPos.y - flap * w * w * 0.5);
  float roll = sin(uTime * 4.0 + c * 6.28) * 0.3 + (stray ? 0.0 : -0.18 * dir);
  v = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * v;
  vLocal = aPos.xy;
  vShade = d;
  gl_Position = vec4(toClip(centre + v * size * vec2(1.0 / uAspect, 1.0)), 0.0, 1.0);
}
