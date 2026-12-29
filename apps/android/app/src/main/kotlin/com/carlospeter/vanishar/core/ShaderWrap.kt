package com.carlospeter.vanishar.core

/** The same text as packages/vfx-core/src/shaderWrap.ts builds; spec/shader-wrap.json checks both. */
object ShaderWrap {
    private const val VERSION = "#version 300 es\n"
    private const val RENAMED = "void effectMain()"
    private const val PACE = "uniform float uPace;\n#define uTime (uTime * uPace)\n"

    fun cover(common: String, grade: String, source: String, overlay: Boolean): String {
        val main = if (overlay)
            "void main() {\n  effectMain();\n  float m = max(o.a, max(o.r, max(o.g, o.b)));\n  if (m > 0.0) o.rgb = grade(o.rgb / m) * m;\n  o *= uOpacity;\n}\n"
        else
            "void main() {\n  effectMain();\n  if (o.a > 0.0 && (uTint > 0.0 || uBright != 1.0 || uGlow > 0.0)) {\n    vec3 c = o.rgb / o.a;\n    float w = smoothstep(0.03, 0.2, min(distance(c, self(vUv)), distance(c, room(vUv))));\n    o.rgb = mix(c, grade(c), w) * o.a;\n  }\n}\n"
        return VERSION + common + grade + source.replaceFirst("void main()", RENAMED) + "\n" + main
    }

    fun particles(common: String, source: String): String {
        val body = source
            .replaceFirst("layout(location = 0) in vec3 aPos;", "layout(location = 0) in vec3 aPosIn;\nvec3 aPos;")
            .replaceFirst("void main()", RENAMED)
        return VERSION + common + PACE + "uniform float uSize, uSpread;\nuniform vec2 uWind;\n" + body + "\n" +
            "void main() {\n  aPos = vec3(aPosIn.xy * uSize, aPosIn.z);\n  effectMain();\n  if (gl_Position.x < 1.9) {\n" +
            "    vec2 centre = toClip(uBox.xy);\n    gl_Position.xy = centre + (gl_Position.xy - centre) * uSpread + vec2(uWind.x, uWind.y) * 0.35 * clamp(progress(), 0.0, 1.5);\n  }\n}\n"
    }

    fun sprite(grade: String, source: String): String {
        val rest = source.replaceFirst("precision highp float;", "")
        return VERSION + "precision highp float;\n" + grade + rest.replaceFirst("void main()", RENAMED) + "\n" +
            "void main() {\n  effectMain();\n  float m = max(o.a, max(o.r, max(o.g, o.b)));\n  if (m > 0.0) o.rgb = grade(o.rgb / m) * m;\n  o *= uOpacity;\n}\n"
    }
}
