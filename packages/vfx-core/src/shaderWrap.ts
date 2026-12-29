/**
 * Adds the person's adjustments around an effect's shaders without editing each one.
 * At the default settings every wrapper is an identity. Android builds the same text (Renderer.kt).
 */
const VERSION = '#version 300 es\n';
const RENAMED = 'void effectMain()';
const PACE = 'uniform float uPace;\n#define uTime (uTime * uPace)\n';

/** Full-screen effect shader. A vanish cover only re-colours what differs from both you and the room. */
export function wrapCover(common: string, grade: string, source: string, overlay: boolean): string {
  const main = overlay
    ? 'void main() {\n  effectMain();\n  float m = max(o.a, max(o.r, max(o.g, o.b)));\n  if (m > 0.0) o.rgb = grade(o.rgb / m) * m;\n  o *= uOpacity;\n}\n'
    : 'void main() {\n  effectMain();\n  if (o.a > 0.0 && (uTint > 0.0 || uBright != 1.0 || uGlow > 0.0)) {\n    vec3 c = o.rgb / o.a;\n    float w = smoothstep(0.03, 0.2, min(distance(c, self(vUv)), distance(c, room(vUv))));\n    o.rgb = mix(c, grade(c), w) * o.a;\n  }\n}\n';
  return `${VERSION}${common}${grade}${source.replace('void main()', RENAMED)}\n${main}`;
}

/** Particle vertex shader: size, spread, drift and speed. */
export function wrapParticles(common: string, source: string): string {
  const body = source
    .replace('layout(location = 0) in vec3 aPos;', 'layout(location = 0) in vec3 aPosIn;\nvec3 aPos;')
    .replace('void main()', RENAMED);
  return `${VERSION}${common}${PACE}uniform float uSize, uSpread;\nuniform vec2 uWind;\n${body}
void main() {
  aPos = vec3(aPosIn.xy * uSize, aPosIn.z);
  effectMain();
  if (gl_Position.x < 1.9) {
    vec2 centre = toClip(uBox.xy);
    gl_Position.xy = centre + (gl_Position.xy - centre) * uSpread + vec2(uWind.x, uWind.y) * 0.35 * clamp(progress(), 0.0, 1.5);
  }
}
`;
}

/** Particle fragment shader: colours, brightness, glow and opacity. */
export function wrapSprite(grade: string, source: string): string {
  const [head, rest] = source.includes('precision highp float;') ? ['precision highp float;\n', source.replace('precision highp float;', '')] : ['precision highp float;\n', source];
  return `${VERSION}${head}${grade}${rest.replace('void main()', RENAMED)}
void main() {
  effectMain();
  float m = max(o.a, max(o.r, max(o.g, o.b)));
  if (m > 0.0) o.rgb = grade(o.rgb / m) * m;
  o *= uOpacity;
}
`;
}
