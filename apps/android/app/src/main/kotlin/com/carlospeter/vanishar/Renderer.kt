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
class Renderer(private val assets: AssetManager, private val onState: (String) -> Unit) : GLSurfaceView.Renderer {
    @Volatile var shot: Shot? = null
    /** Tells the camera thread whether it needs to find the person. */
    @Volatile var needMask = false
    val governor = Governor()
    private var machine: TransitionMachine? = null
    private var effect: Effect? = null
    private var live: String? = null // "window" or "hands": overlays outside the vanish timeline
    private var plateImage: Bitmap? = null
    private var plateDirty = false
    private var uploaded: Shot? = null
    private var last = 0L
    private var reported = ""
    private var width = 1
    private var height = 1

    private val programs = HashMap<String, Int>()
    private val textures = IntArray(5) // video, plate, mask, dilate A, dilate B
    private val fbos = IntArray(2)
    private val vaos = IntArray(3) // empty, bat, quad
    private val counts = IntArray(3)

    fun select(e: Effect): Boolean {
        val m = machine ?: TransitionMachine(e.timings).also { machine = it }
        if (live != null || !m.setTimings(e.timings)) return false
        effect = e
        return true
    }

    fun setPlate(image: Bitmap?) {
        plateImage = image
        plateDirty = image != null
        if (image == null) { machine = effect?.let { TransitionMachine(it.timings) }; live = null }
    }

    fun vanish() {
        val e = effect ?: return
        if (e.coverage != "hands" && plateImage == null) return
        if (e.coverage == "window" || e.coverage == "hands") live = e.coverage
        else {
            try { prepare(e) } catch (x: RuntimeException) { Log.e("VanishAR", "shader", x); onState("ERROR ${x.message}"); return }
            machine?.vanish()
        }
        needMask = e.coverage == "full"
    }

    fun restore() {
        if (live != null) { live = null; return }
        val m = machine ?: return
        if (m.frame().state == State.VANISHED) uploaded = null // the person may have moved since
        if (m.restore()) needMask = effect?.coverage == "full"
    }

    fun suspend() { machine?.suspend(); last = 0 }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        programs.clear()
        uploaded = null
        plateDirty = plateImage != null
        glGenTextures(5, textures, 0)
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
        val now = SystemClock.elapsedRealtime()
        val ms = if (last == 0L) 0.0 else (now - last).toDouble()
        last = now
        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        glDisable(GL_BLEND)
        glViewport(0, 0, width, height)
        glClearColor(0f, 0f, 0f, 1f)
        glClear(GL_COLOR_BUFFER_BIT)
        val s = shot ?: return
        val e = effect ?: return
        val frame = if (live != null) Frame(State.VANISHED, 0.0, false) else machine?.tick(ms) ?: return
        val running = frame.state != State.IDLE && !(frame.state == State.VANISHED && frame.coverage == 0.0)
        if (running && live == null && ms > 0) governor.frame(ms)
        if (live == null && !running) needMask = false
        val label = when (live) { "window" -> "WINDOW"; "hands" -> "MAGIC"; else -> frame.state.name }
        if (label != reported) { reported = label; onState(label) }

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

        // Letterbox to the camera's shape.
        val aspect = s.image.width.toFloat() / s.image.height
        val vw = minOf(width, (height * aspect).roundToInt())
        val vh = minOf(height, (width / aspect).roundToInt())
        val vx = (width - vw) / 2
        val vy = (height - vh) / 2
        glViewport(vx, vy, vw, vh)
        glBindVertexArray(vaos[0])
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, textures[0])
        val scene = program("fullscreen.vert", "scene.frag", false, false)
        glUseProgram(scene)
        sampler(scene, "uVideo", 0)
        sampler(scene, "uPlate", 1)
        f(scene, "uUsePlate", if (frame.plate) 1f else 0f)
        f(scene, "uAspect", aspect)
        v3(scene, "uGain", s.gain)
        v4(scene, "uWindow", if (live == "window") s.window ?: NONE else NONE)
        glDrawArrays(GL_TRIANGLES, 0, 3)
        if (live == "hands") { drawMagic(e, s, aspect, now); return }
        if (frame.coverage <= 0 || e.coverage != "full") return

        // Grow the mask. With no usable mask (tracking lost) the cover takes the whole picture.
        val hasMask = s.mask != null
        if (hasMask) {
            val dilate = program("fullscreen.vert", "dilate.frag", false, false)
            glUseProgram(dilate)
            sampler(dilate, "uMask", 0)
            glViewport(0, 0, RW, RH)
            for (pass in 0..1) {
                glBindFramebuffer(GL_FRAMEBUFFER, fbos[pass])
                glBindTexture(GL_TEXTURE_2D, textures[if (pass == 0) 2 else 3])
                glUniform2f(glGetUniformLocation(dilate, "uStep"), if (pass == 0) GROW / 6 / aspect else 0f, if (pass == 0) 0f else GROW / 6)
                f(dilate, "uSrcFlip", pass.toFloat())
                glDrawArrays(GL_TRIANGLES, 0, 3)
            }
        }

        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        glViewport(vx, vy, vw, vh)
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)
        glActiveTexture(GL_TEXTURE2)
        glBindTexture(GL_TEXTURE_2D, textures[0])
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, textures[4])
        val dispersing = frame.coverage < 1 && frame.plate == (frame.state != State.RESTORING)
        fun uniforms(p: Int) {
            sampler(p, "uRegion", 0)
            sampler(p, "uVideo", 2)
            sampler(p, "uPlate", 1)
            v3(p, "uGain", s.gain)
            f(p, "uReturning", if (frame.state == State.RESTORING) 1f else 0f)
            f(p, "uCoverage", frame.coverage.toFloat())
            f(p, "uTime", (now % 100_000) / 1000f)
            f(p, "uFull", if (hasMask) 0f else 1f)
            f(p, "uAspect", aspect)
            v4(p, "uBox", s.box)
            v4(p, "uHands", s.hands)
            f(p, "uDispersing", if (dispersing) 1f else 0f)
        }
        e.cover?.let {
            val p = program("fullscreen.vert", it, false, true)
            glUseProgram(p)
            uniforms(p)
            glDrawArrays(GL_TRIANGLES, 0, 3)
        }
        e.particles?.let {
            val count = maxOf(it.minCount, (it.count * governor.tier.particles).roundToInt())
            val mesh = if (it.mesh == "bat") 1 else 2
            if (it.additive) glBlendFunc(GL_ONE, GL_ONE)
            glBindVertexArray(vaos[mesh])
            val p = program(it.vert, it.frag, true, false)
            glUseProgram(p)
            uniforms(p)
            f(p, "uCount", count.toFloat())
            glDrawArraysInstanced(GL_TRIANGLES, 0, counts[mesh], count)
        }
    }

    private fun drawMagic(e: Effect, s: Shot, aspect: Float, now: Long) {
        val m = s.magic ?: return
        if (m.count == 0) return
        glEnable(GL_BLEND)
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)
        fun use(p: Int, n: Int) {
            glUseProgram(p)
            f(p, "uCoverage", m.level)
            f(p, "uTime", (now % 100_000) / 1000f)
            f(p, "uAspect", aspect)
            f(p, "uCount", n.toFloat())
            f(p, "uHandCount", m.count.toFloat())
            glUniform4fv(glGetUniformLocation(p, "uPalm0"), 1, m.palms, 0)
            glUniform4fv(glGetUniformLocation(p, "uPalm1"), 1, m.palms, 4)
            glUniform2fv(glGetUniformLocation(p, "uLm[0]"), 42, m.landmarks, 0)
        }
        use(program("fullscreen.vert", e.cover ?: return, false, true), 0)
        glDrawArrays(GL_TRIANGLES, 0, 3)
        val parts = e.particles ?: return
        val count = maxOf(parts.minCount, (parts.count * governor.tier.particles).roundToInt())
        val mesh = if (parts.mesh == "bat") 1 else 2
        glBindVertexArray(vaos[mesh])
        use(program(parts.vert, parts.frag, true, false), count)
        glDrawArraysInstanced(GL_TRIANGLES, 0, counts[mesh], count)
    }

    /** Compiles what an effect needs, so the first frame of a transition does not stall. */
    fun prepare(e: Effect) {
        program("fullscreen.vert", "scene.frag", false, false)
        program("fullscreen.vert", "dilate.frag", false, false)
        e.cover?.let { program("fullscreen.vert", it, false, true) }
        e.particles?.let { program(it.vert, it.frag, true, false) }
    }

    private fun program(vert: String, frag: String, commonVert: Boolean, commonFrag: Boolean): Int = programs.getOrPut("$vert|$frag") {
        val p = glCreateProgram()
        for ((type, name, common) in listOf(Triple(GL_VERTEX_SHADER, vert, commonVert), Triple(GL_FRAGMENT_SHADER, frag, commonFrag))) {
            val src = "#version 300 es\n" + (if (common) assets.text("shaders/common.glsl") else "") + assets.text("shaders/$name")
            val s = glCreateShader(type)
            glShaderSource(s, src)
            glCompileShader(s)
            val ok = IntArray(1)
            glGetShaderiv(s, GL_COMPILE_STATUS, ok, 0)
            check(ok[0] != 0) { "$name: ${glGetShaderInfoLog(s)}" }
            glAttachShader(p, s)
        }
        glLinkProgram(p)
        val ok = IntArray(1)
        glGetProgramiv(p, GL_LINK_STATUS, ok, 0)
        check(ok[0] != 0) { "$vert|$frag: ${glGetProgramInfoLog(p)}" }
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

    private fun sampler(p: Int, n: String, unit: Int) = glUniform1i(glGetUniformLocation(p, n), unit)
    private fun f(p: Int, n: String, v: Float) = glUniform1f(glGetUniformLocation(p, n), v)
    private fun v3(p: Int, n: String, v: FloatArray) = glUniform3fv(glGetUniformLocation(p, n), 1, v, 0)
    private fun v4(p: Int, n: String, v: FloatArray) = glUniform4fv(glGetUniformLocation(p, n), 1, v, 0)
}
