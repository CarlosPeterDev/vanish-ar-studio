package com.carlospeter.vanishar

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.opengl.GLES30.*
import android.opengl.GLSurfaceView
import android.opengl.GLUtils
import android.os.SystemClock
import android.util.Log
import com.carlospeter.vanishar.core.*
import org.json.JSONArray
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.roundToInt

/** One camera frame with what was found in it. Image coordinates have their origin top left. */
class Shot(
    val image: Bitmap,
    val mask: ByteBuffer?, val maskW: Int, val maskH: Int,
    val box: FloatArray, val gain: FloatArray,
    val hands: FloatArray, val window: FloatArray?,
    val magic: Magic? = null,
)

/** Hand Magic: both hands' landmarks (84 floats) and palms (x, y, length, openness), and how far it has faded in. */
class Magic(val landmarks: FloatArray, val palms: FloatArray, val count: Int, val level: Float)

private const val RW = 192
private const val RH = 192
private const val GROW = 0.028f // margin around the person, as a share of picture height
private val NONE = floatArrayOf(-1f, -1f, -1f, -1f)

/** GLES 3.0 twin of apps/web/src/renderer.ts, running the same shader files. Everything here is on the GL thread. */
class Renderer(private val assets: AssetManager, private val events: Events) : GLSurfaceView.Renderer {
    /** Called on the GL thread. */
    interface Events {
        fun state(label: String)
        fun started(e: Effect)
        fun failed(e: Effect, reason: String)
    }

    @Volatile var shot: Shot? = null
    /** Tells the camera thread whether it needs to find the person. */
    @Volatile var needMask = false
    val governor = Governor()
    /** Person's settings, replaced as a whole by the UI thread. */
    @Volatile var looks: Map<String, Look> = emptyMap()
    @Volatile var transition = "effect"
    @Volatile var transitionMs = 350f
    /** For the diagnostics panel. */
    @Volatile var fps = 0f
    @Volatile var drawMs = 0f
    @Volatile var graphics = "–"
    @Volatile var drawErrors = 0

    private var lifecycle: EffectLifecycle<Effect>? = null
    private var plateImage: Bitmap? = null
    private var plateDirty = false
    private var uploaded: Shot? = null
    private var last = 0L
    private var reported = ""
    private var width = 1
    private var height = 1
    private var auraLevel = 0f
    private var switchedAt = -1_000_000L
    private var switchStyle = 0
    private var switchFrom: Effect? = null
    private var hasPrevious = false

    /** What was drawn last, so it can be drawn again to blend away from. */
    private class Drawn(val effect: Effect, val frame: Frame, val live: String?)
    private var drawn: Drawn? = null

    private val programs = HashMap<String, Int>()
    private val locations = HashMap<Long, Int>()
    private val textures = IntArray(6) // video, plate, mask, dilate A, dilate B, previous picture
    private val fbos = IntArray(2)
    private val vaos = IntArray(3) // empty, bat, quad
    private val counts = IntArray(3)

    private val hooks = object : EffectLifecycle.Hooks<Effect> {
        override fun prepare(e: Effect) = this@Renderer.prepare(e)
        override fun blocked(e: Effect): String? =
            if (e.coverage != "hands" && e.coverage != "aura" && plateImage == null) "${e.name} needs the empty room. Take the room photo first." else null
        override fun timings(e: Effect, restoring: Boolean): Timings {
            val k = look(e)[if (restoring) "appearTime" else "vanishTime"].toDouble()
            val t = e.timings
            return Timings(t.chargeMs * k, t.coverMs * k, t.holdMs * k, t.revealMs * k)
        }
        override fun started(e: Effect, from: Effect?) {
            // Live overlays cut in, so they always get at least a fade; vanish effects hand over on their own.
            val style = if (transition != "effect") transition else if (from != null && (liveMode(e.coverage) != null || liveMode(from.coverage) != null)) "fade" else null
            if (from != null && style != null) { switchStyle = listOf("fade", "dissolve", "particles", "holographic").indexOf(style); switchFrom = from }
            auraLevel = 0f
            updateNeeds()
            events.started(e)
        }
        override fun failed(e: Effect, reason: String) = events.failed(e, reason)
    }

    private fun look(e: Effect) = looks[e.id] ?: Look()

    /** Chooses an effect; while another runs this switches to it. */
    fun select(e: Effect) {
        val l = lifecycle ?: EffectLifecycle(e, hooks).also { lifecycle = it }
        l.select(e)
    }

    fun activate(e: Effect) {
        val l = lifecycle ?: EffectLifecycle(e, hooks).also { lifecycle = it }
        l.activate(e)
    }

    fun setPlate(image: Bitmap?) {
        plateImage = image
        plateDirty = image != null
        if (image == null) lifecycle?.reset()
    }

    fun restore() {
        val l = lifecycle ?: return
        if (l.live == null && l.machine.frame().state == State.VANISHED) uploaded = null // the person may have moved since
        l.stop()
        updateNeeds()
    }

    fun suspend() { lifecycle?.suspend(); last = 0 }

    private fun updateNeeds() {
        val l = lifecycle ?: return
        val frame = l.machine.frame()
        val settled = frame.state == State.IDLE || (frame.state == State.VANISHED && frame.coverage == 0.0)
        needMask = l.live == "aura" || (l.live == null && l.effect.coverage == "full" && !settled)
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        programs.clear()
        locations.clear()
        hasPrevious = false
        graphics = glGetString(GL_RENDERER) ?: "–"
        uploaded = null
        plateDirty = plateImage != null
        glGenTextures(6, textures, 0)
        for (t in textures) {
            glBindTexture(GL_TEXTURE_2D, t)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE)
        }
        glGenFramebuffers(2, fbos, 0)
        for (i in 0..1) {
            glBindTexture(GL_TEXTURE_2D, textures[3 + i])
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, RW, RH, 0, GL_RGBA, GL_UNSIGNED_BYTE, null)
            glBindFramebuffer(GL_FRAMEBUFFER, fbos[i])
            glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, textures[3 + i], 0)
        }
        glGenVertexArrays(3, vaos, 0)
        val bat = JSONArray(assets.text("meshes/bat.json"))
        mesh(1, FloatArray(bat.length()) { bat.getDouble(it).toFloat() })
        mesh(2, floatArrayOf(-1f, -1f, 0f, 1f, -1f, 0f, 1f, 1f, 0f, -1f, -1f, 0f, 1f, 1f, 0f, -1f, 1f, 0f))
    }

    override fun onSurfaceChanged(gl: GL10?, w: Int, h: Int) { width = w; height = h }

    override fun onDrawFrame(gl: GL10?) {
        try {
            frame()
        } catch (x: RuntimeException) {
            // Back to the plain camera rather than a frozen or broken picture.
            Log.e("VanishAR", "draw", x)
            drawErrors++
            val e = lifecycle?.effect
            lifecycle?.reset()
            updateNeeds()
            drawn = null
            switchFrom = null
            if (e != null) events.failed(e, "${e.name} hit a graphics error, so the plain camera is back.")
        }
    }

    private fun frame() {
        val now = SystemClock.elapsedRealtime()
        val ms = if (last == 0L) 0.0 else (now - last).toDouble()
        last = now
        if (ms > 0) fps = if (fps == 0f) (1000 / ms).toFloat() else fps * 0.95f + (1000 / ms).toFloat() * 0.05f
        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        glDisable(GL_BLEND)
        glViewport(0, 0, width, height)
        glClearColor(0f, 0f, 0f, 1f)
        glClear(GL_COLOR_BUFFER_BIT)
        val s = shot ?: return
        val l = lifecycle ?: return
        val started = System.nanoTime()
        val ticked = l.tick(ms)
        val live = l.live
        val e = l.effect
        if (live == "aura") auraLevel = minOf(1f, auraLevel + (ms / 300).toFloat())
        val frame = when (live) {
            null -> ticked
            "aura" -> Frame(State.VANISHED, auraLevel.toDouble(), false)
            else -> Frame(State.VANISHED, 0.0, false)
        }
        val running = frame.state != State.IDLE && !(frame.state == State.VANISHED && frame.coverage == 0.0)
        if (running && live == null && ms > 0) governor.frame(ms)
        updateNeeds()
        val label = when (live) { "window" -> "WINDOW"; "hands" -> "MAGIC"; "aura" -> "SHIELD"; else -> frame.state.name }
        if (label != reported) { reported = label; events.state(label) }

        upload(s)

        // Letterbox to the camera's shape.
        val aspect = s.image.width.toFloat() / s.image.height
        val vw = minOf(width, (height * aspect).roundToInt())
        val vh = minOf(height, (width / aspect).roundToInt())
        val view = intArrayOf((width - vw) / 2, (height - vh) / 2, vw, vh)

        // Android does not keep the last picture, so draw the old one once more to blend away from it.
        if (switchFrom != null) {
            drawn?.let { render(it.effect, it.frame, it.live, s, view, aspect, now); snapshot(view); switchedAt = now }
            switchFrom = null
        }
        render(e, frame, live, s, view, aspect, now)
        drawn = if (live != null || frame.state != State.IDLE) Drawn(e, frame, live) else null
        blend(view, aspect, now)
        drawMs = drawMs * 0.95f + ((System.nanoTime() - started) / 1_000_000f) * 0.05f
    }

    private fun upload(s: Shot) {
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, textures[0])
        if (uploaded !== s) {
            GLUtils.texImage2D(GL_TEXTURE_2D, 0, s.image, 0)
            s.mask?.let {
                glBindTexture(GL_TEXTURE_2D, textures[2])
                glPixelStorei(GL_UNPACK_ALIGNMENT, 1)
                glTexImage2D(GL_TEXTURE_2D, 0, GL_R8, s.maskW, s.maskH, 0, GL_RED, GL_UNSIGNED_BYTE, it.rewind())
            }
            uploaded = s
        }
        glActiveTexture(GL_TEXTURE1)
        glBindTexture(GL_TEXTURE_2D, textures[1])
        if (plateDirty) { GLUtils.texImage2D(GL_TEXTURE_2D, 0, plateImage!!, 0); plateDirty = false }
    }

    private fun snapshot(view: IntArray) {
        glActiveTexture(GL_TEXTURE3)
        glBindTexture(GL_TEXTURE_2D, textures[5])
        glCopyTexImage2D(GL_TEXTURE_2D, 0, GL_RGB, view[0], view[1], view[2], view[3], 0)
        hasPrevious = true
    }

    private fun blend(view: IntArray, aspect: Float, now: Long) {
        val amount = (now - switchedAt) / transitionMs
        if (!hasPrevious || amount >= 1f) return
        glViewport(view[0], view[1], view[2], view[3])
        glBindVertexArray(vaos[0])
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)
        glActiveTexture(GL_TEXTURE3)
        glBindTexture(GL_TEXTURE_2D, textures[5])
        val p = program("fullscreen.vert", "transition.frag")
        glUseProgram(p)
        sampler(p, "uPrev", 3)
        sampler(p, "uStyle", switchStyle)
        f(p, "uT", amount)
        f(p, "uTime", (now % 100_000) / 1000f)
        f(p, "uAspect", aspect)
        glDrawArrays(GL_TRIANGLES, 0, 3)
    }

    private fun render(e: Effect, frame: Frame, live: String?, s: Shot, view: IntArray, aspect: Float, now: Long) {
        val look = look(e)
        val time = (now % 100_000) / 1000f * look["speed"]
        glDisable(GL_BLEND)
        glViewport(view[0], view[1], view[2], view[3])
        glBindVertexArray(vaos[0])
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, textures[0])
        val scene = program("fullscreen.vert", "scene.frag")
        glUseProgram(scene)
        sampler(scene, "uVideo", 0)
        sampler(scene, "uPlate", 1)
        f(scene, "uUsePlate", if (frame.plate) 1f else 0f)
        f(scene, "uAspect", aspect)
        v3(scene, "uGain", s.gain)
        v4(scene, "uWindow", if (live == "window") s.window ?: NONE else NONE)
        glDrawArrays(GL_TRIANGLES, 0, 3)
        if (e.coverage == "hands") { if (live == "hands") drawMagic(e, look, s, aspect, time); return }
        val aura = e.coverage == "aura"
        val hasMask = s.mask != null
        if (frame.coverage <= 0 || (e.coverage != "full" && !aura) || (aura && !hasMask)) return

        // Grow the mask. With no usable mask (tracking lost) the cover takes the whole picture.
        if (hasMask) {
            val dilate = program("fullscreen.vert", "dilate.frag")
            glUseProgram(dilate)
            sampler(dilate, "uMask", 0)
            glViewport(0, 0, RW, RH)
            for (pass in 0..1) {
                glBindFramebuffer(GL_FRAMEBUFFER, fbos[pass])
                glActiveTexture(GL_TEXTURE0)
                glBindTexture(GL_TEXTURE_2D, textures[if (pass == 0) 2 else 3])
                glUniform2f(location(dilate, "uStep"), if (pass == 0) GROW / 6 / aspect else 0f, if (pass == 0) 0f else GROW / 6)
                f(dilate, "uSrcFlip", pass.toFloat())
                glDrawArrays(GL_TRIANGLES, 0, 3)
            }
        }

        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        glViewport(view[0], view[1], view[2], view[3])
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)
        glActiveTexture(GL_TEXTURE2)
        glBindTexture(GL_TEXTURE_2D, textures[0])
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, textures[4])
        val dispersing = frame.coverage < 1 && frame.plate == (frame.state != State.RESTORING)
        val covering = e.coverage == "full" && e.cover == null
        fun uniforms(p: Int) {
            sampler(p, "uRegion", 0)
            sampler(p, "uVideo", 2)
            sampler(p, "uPlate", 1)
            v3(p, "uGain", s.gain)
            f(p, "uReturning", if (frame.state == State.RESTORING) 1f else 0f)
            f(p, "uCoverage", frame.coverage.toFloat())
            f(p, "uTime", time)
            f(p, "uFull", if (hasMask) 0f else 1f)
            f(p, "uAspect", aspect)
            v4(p, "uBox", s.box)
            v4(p, "uHands", s.hands)
            f(p, "uDispersing", if (dispersing) 1f else 0f)
            lookUniforms(p, look, covering)
        }
        e.cover?.let {
            val p = cover(e)
            glUseProgram(p)
            uniforms(p)
            glDrawArrays(GL_TRIANGLES, 0, 3)
        }
        e.particles?.let {
            val count = count(e, look)
            val mesh = if (it.mesh == "bat") 1 else 2
            if (it.additive) glBlendFunc(GL_ONE, GL_ONE)
            glBindVertexArray(vaos[mesh])
            val p = particles(e)
            glUseProgram(p)
            uniforms(p)
            f(p, "uCount", count.toFloat())
            glDrawArraysInstanced(GL_TRIANGLES, 0, counts[mesh], count)
        }
    }

    private fun count(e: Effect, look: Look): Int {
        val p = e.particles!!
        val covering = e.coverage == "full" && e.cover == null
        val wanted = (p.count * governor.current.particles * look["particleDensity"]).roundToInt()
        return minOf(20000, maxOf(if (covering) maxOf(p.minCount, p.count) else p.minCount, wanted))
    }

    private fun rgb(hex: String) = FloatArray(3) { hex.substring(1 + it * 2, 3 + it * 2).toInt(16) / 255f }

    private fun lookUniforms(p: Int, look: Look, covering: Boolean) {
        v3(p, "uPrimary", rgb(look.primary))
        v3(p, "uSecondary", rgb(look.secondary))
        v3(p, "uAccent", rgb(look.accent))
        f(p, "uTint", look["tint"])
        f(p, "uBright", look["brightness"])
        f(p, "uGlow", look["glow"])
        f(p, "uOpacity", if (covering) 1f else look["opacity"])
        f(p, "uEdge", look["edge"])
        f(p, "uDistort", look["distortion"])
        f(p, "uIntensity", look["intensity"])
        f(p, "uPace", look["particleSpeed"])
        f(p, "uSize", if (covering) maxOf(1f, look["particleSize"]) else look["particleSize"])
        f(p, "uSpread", if (covering) 1f else look["spread"])
        glUniform2f(location(p, "uWind"), if (covering) 0f else look["windX"], if (covering) 0f else look["windY"])
    }

    private fun drawMagic(e: Effect, look: Look, s: Shot, aspect: Float, time: Float) {
        val m = s.magic ?: return
        if (m.count == 0) return
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)
        fun use(p: Int, n: Int) {
            glUseProgram(p)
            f(p, "uCoverage", m.level)
            f(p, "uTime", time)
            f(p, "uAspect", aspect)
            f(p, "uCount", n.toFloat())
            f(p, "uHandCount", m.count.toFloat())
            v4(p, "uBox", s.box)
            lookUniforms(p, look, false)
            glUniform4fv(location(p, "uPalm0"), 1, m.palms, 0)
            glUniform4fv(location(p, "uPalm1"), 1, m.palms, 4)
            glUniform2fv(location(p, "uLm[0]"), 42, m.landmarks, 0)
        }
        use(cover(e), 0)
        glDrawArrays(GL_TRIANGLES, 0, 3)
        val parts = e.particles ?: return
        val count = count(e, look)
        val mesh = if (parts.mesh == "bat") 1 else 2
        glBindVertexArray(vaos[mesh])
        use(particles(e), count)
        glDrawArraysInstanced(GL_TRIANGLES, 0, counts[mesh], count)
    }

    /** Compiles what an effect needs, so the first frame of a transition does not stall. */
    fun prepare(e: Effect) {
        program("fullscreen.vert", "scene.frag")
        program("fullscreen.vert", "dilate.frag")
        program("fullscreen.vert", "transition.frag")
        if (e.cover != null) cover(e)
        if (e.particles != null) particles(e)
    }

    private fun shader(name: String) = assets.text("shaders/$name")

    private fun cover(e: Effect): Int {
        val overlay = e.coverage != "full"
        return link("${e.cover}|$overlay", { "#version 300 es\n" + shader("fullscreen.vert") },
            { ShaderWrap.cover(shader("common.glsl"), shader("grade.glsl"), shader(e.cover!!), overlay) })
    }

    private fun particles(e: Effect): Int {
        val p = e.particles!!
        return link("${p.vert}|${p.frag}", { ShaderWrap.particles(shader("common.glsl"), shader(p.vert)) },
            { ShaderWrap.sprite(shader("grade.glsl"), shader(p.frag)) })
    }

    /** Scene, dilate and transition shaders stand alone. */
    private fun program(vert: String, frag: String) =
        link("$vert|$frag", { "#version 300 es\n" + shader(vert) }, { "#version 300 es\n" + shader(frag) })

    private fun link(key: String, vert: () -> String, frag: () -> String): Int = programs.getOrPut(key) {
        val p = glCreateProgram()
        for ((type, source) in listOf(GL_VERTEX_SHADER to vert(), GL_FRAGMENT_SHADER to frag())) {
            val s = glCreateShader(type)
            glShaderSource(s, source)
            glCompileShader(s)
            val ok = IntArray(1)
            glGetShaderiv(s, GL_COMPILE_STATUS, ok, 0)
            check(ok[0] != 0) { "$key: ${glGetShaderInfoLog(s)}" }
            glAttachShader(p, s)
        }
        glLinkProgram(p)
        val ok = IntArray(1)
        glGetProgramiv(p, GL_LINK_STATUS, ok, 0)
        check(ok[0] != 0) { "$key: ${glGetProgramInfoLog(p)}" }
        p
    }

    private fun mesh(slot: Int, data: FloatArray) {
        val buffer = ByteBuffer.allocateDirect(data.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
        buffer.put(data).rewind()
        val id = IntArray(1)
        glGenBuffers(1, id, 0)
        glBindVertexArray(vaos[slot])
        glBindBuffer(GL_ARRAY_BUFFER, id[0])
        glBufferData(GL_ARRAY_BUFFER, data.size * 4, buffer, GL_STATIC_DRAW)
        glEnableVertexAttribArray(0)
        glVertexAttribPointer(0, 3, GL_FLOAT, false, 0, 0)
        counts[slot] = data.size / 3
    }

    private fun location(p: Int, n: String): Int = locations.getOrPut((p.toLong() shl 32) or n.hashCode().toLong().and(0xffffffffL)) { glGetUniformLocation(p, n) }
    private fun sampler(p: Int, n: String, unit: Int) = glUniform1i(location(p, n), unit)
    private fun f(p: Int, n: String, v: Float) = glUniform1f(location(p, n), v)
    private fun v3(p: Int, n: String, v: FloatArray) = glUniform3fv(location(p, n), 1, v, 0)
    private fun v4(p: Int, n: String, v: FloatArray) = glUniform4fv(location(p, n), 1, v, 0)
}
