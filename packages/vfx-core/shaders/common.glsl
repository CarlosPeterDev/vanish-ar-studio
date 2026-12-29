// Prepended to every cover and particle shader, on every platform.
precision highp float;
uniform sampler2D uRegion;   // dilated person mask (render target)
uniform float uCoverage, uTime, uFull, uDispersing, uAspect, uCount;
uniform vec4 uBox;           // subject centre.xy and half-size.zw, image uv
uniform vec4 uHands;         // left.xy and right.xy in image uv; negative when unseen
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rnd(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * noise(p) + 0.28 * noise(p * 2.1) + 0.15 * noise(p * 4.3) + 0.07 * noise(p * 8.7); }
uniform sampler2D uVideo, uPlate;   // the person as the camera sees them, and the empty room
uniform vec3 uGain;          // lighting match for the room
uniform float uReturning;    // 1 while restoring
uniform float uEdge, uDistort, uIntensity;   // per-effect controls, 1 is the designed look
// Runs 0 -> 2 across a whole transition, and backwards while the person comes back.
float progress() { return (uDispersing > 0.5) != (uReturning > 0.5) ? 2.0 - uCoverage : uCoverage; }
float gone() { return min(progress(), 1.0); }   // how much of the person has been taken away
vec3 self(vec2 uv) { return textureLod(uVideo, uv, 0.0).rgb; }
vec3 room(vec2 uv) { return textureLod(uPlate, uv, 0.0).rgb * uGain; }
float region(vec2 uv) { return max(textureLod(uRegion, vec2(uv.x, 1.0 - uv.y), 0.0).r, uFull); }
// Threshold reveal: exactly 0 at coverage 0 and exactly 1 at coverage 1, whatever n (0..1) is.
float grow(float n) { return smoothstep(n - 0.12, n + 0.12, uCoverage * 1.24 - 0.12); }
vec2 toClip(vec2 uv) { return vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0); }
// How much of this pixel belongs to the person.
float body(vec2 uv) { return smoothstep(0.05, 0.3, region(uv)); }
// 0 at the top of the person, 1 at the bottom.
float headDown(vec2 uv) { return clamp((uv.y - (uBox.y - uBox.w)) / max(2.0 * uBox.w, 0.05), 0.0, 1.0); }
// A premultiplied cover colour; nothing at all before the effect starts.
vec4 paint(vec3 colour, float alpha) { float a = clamp(alpha, 0.0, 1.0) * step(0.0005, gone()); return vec4(colour * a, a); }
// What an effect leaves in the air fades out after the swap.
float linger() { return 1.0 - smoothstep(1.05, 1.85, progress()); }
