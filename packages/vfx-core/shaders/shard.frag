precision highp float;
uniform sampler2D uVideo;
in vec2 vSource;
in vec2 vCorner;
in float vAlpha;
out vec4 o;
void main() {
  // A piece of your own picture with a bright broken edge.
  float edge = smoothstep(0.72, 1.0, max(abs(vCorner.x), abs(vCorner.y)));
  vec3 colour = textureLod(uVideo, vSource, 0.0).rgb * 1.08 + vec3(0.8, 0.92, 1.0) * edge * 0.7;
  o = vec4(colour * vAlpha, vAlpha);
}
