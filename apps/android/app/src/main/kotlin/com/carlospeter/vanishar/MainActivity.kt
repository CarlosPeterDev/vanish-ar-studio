package com.carlospeter.vanishar

import android.Manifest
import android.app.AlertDialog
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.carlospeter.vanishar.core.*
import java.util.concurrent.Executors

private const val SW = 90
private const val SH = 160

class MainActivity : ComponentActivity() {
    private val ui = Handler(Looper.getMainLooper())
    private val camera = Executors.newSingleThreadExecutor()
    private lateinit var view: GLSurfaceView
    private lateinit var renderer: Renderer
    private lateinit var effects: List<Effect>
    private lateinit var picker: Spinner
    private lateinit var status: TextView
    private lateinit var action: Button
    private lateinit var updater: AppUpdater
    private val cooldown = Cooldown()
    private val detector = GestureDetector()
    private var front = true
    private var state = "IDLE"
    private var hasPlate = false
    private var countdown = false

    // Read and written on the camera thread unless marked otherwise.
    private lateinit var vision: Vision
    @Volatile private var effect: Effect? = null
    @Volatile private var gestures = false
    @Volatile private var platePixels: IntArray? = null
    @Volatile private var captureRequested = false
    private var lastMask: Mask? = null
    private var lastBox = floatArrayOf(0.5f, 0.6f, 0.3f, 0.45f)
    private var lastGain = floatArrayOf(1f, 1f, 1f)
    private var lastHands: List<Hand> = emptyList()
    private var frames = 0
    private var handsAt = 0L
    private var warned = false

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (it) startCamera() else status.text = "Camera permission is needed. Allow it in Android settings."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        vision = Vision(applicationContext)
        effects = loadEffects(assets)
        renderer = Renderer(assets) { s -> ui.post { onState(s) } }
        updater = AppUpdater(this)
        build()
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) startCamera()
        else permission.launch(Manifest.permission.CAMERA)
        updater.start()
    }

    override fun onResume() {
        super.onResume()
        view.onResume()
        updater.resume()
    }

    override fun onPause() {
        view.queueEvent { renderer.suspend() }
        view.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null) // countdowns must not reach a closed camera thread
        camera.shutdown()
        super.onDestroy()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun build() {
        val prefs = getSharedPreferences("app", MODE_PRIVATE)
        view = GLSurfaceView(this).apply {
            setEGLContextClientVersion(3)
            preserveEGLContextOnPause = true
            setRenderer(renderer)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }
        status = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 14f; gravity = Gravity.CENTER
            text = "Stand the phone still, then capture the empty room."
        }
        picker = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, effects)
            setSelection(effects.indexOfFirst { it.id == prefs.getString("effect", "bats") }.coerceAtLeast(0))
            onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(p: AdapterView<*>?, v: View?, position: Int, id: Long) {
                    val e = effects[position]
                    effect = e
                    prefs.edit().putString("effect", e.id).apply()
                    view.queueEvent { renderer.select(e) }
                }
                override fun onNothingSelected(p: AdapterView<*>?) {}
            }
        }
        action = Button(this).apply { text = "Vanish"; setOnClickListener { toggle() } }
        val capture = Button(this).apply { text = "Capture room"; setOnClickListener { capture() } }
        val flip = Button(this).apply { text = "Flip camera"; setOnClickListener { flip() } }
        val hands = CheckBox(this).apply {
            text = "Gestures: wave, clap"; setTextColor(Color.WHITE)
            isChecked = prefs.getBoolean("gestures", false)
            gestures = isChecked
            setOnCheckedChangeListener { _, on -> gestures = on; prefs.edit().putBoolean("gestures", on).apply() }
        }
        val update = Button(this).apply { text = "Updates"; setOnClickListener { updater.checkNow() } }
        fun row(vararg views: View) = LinearLayout(this).apply {
            for (v in views) addView(v, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        }
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setBackgroundColor(Color.parseColor("#CC0B0B12"))
            addView(status)
            addView(picker)
            addView(row(capture, action))
            addView(row(flip, update))
            addView(hands)
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            addView(view, LinearLayout.LayoutParams(-1, 0, 1f))
            addView(panel, LinearLayout.LayoutParams(-1, -2))
        }
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    private fun onState(s: String) {
        if (s.startsWith("ERROR")) { status.text = s; return }
        state = s
        action.text = if (s == "IDLE") "Vanish" else "Restore"
        picker.isEnabled = s == "IDLE"
        if (s == "WINDOW") status.text = "Hold up both hands. The room shows between them."
    }

    private fun toggle() {
        if (!hasPlate) { status.text = "Capture the empty room first."; return }
        val idle = state == "IDLE"
        if (idle) { frames = 0; view.queueEvent { renderer.vanish() } }
        else view.queueEvent { renderer.restore() }
    }

    private fun flip() {
        front = !front
        forgetPlate("Camera changed. Capture the empty room again.")
        startCamera()
    }

    private fun forgetPlate(message: String) {
        hasPlate = false
        platePixels = null
        view.queueEvent { renderer.setPlate(null) }
        status.text = message
    }

    private fun capture() {
        if (countdown) return
        if (state != "IDLE") { status.text = "Restore before capturing a new room."; return }
        countdown = true
        fun tick(s: Int) {
            if (s == 0) { countdown = false; captureRequested = true; return }
            status.text = "Step out of the picture… $s"
            ui.postDelayed({ tick(s - 1) }, 1000)
        }
        tick(5)
    }

    private fun confirmPlate(shot: Bitmap, personSeen: Boolean) {
        if (isFinishing || isDestroyed || isAutotest()) return
        if (personSeen) { status.text = "Someone is still in the picture. Your previous room photo was kept."; return }
        val preview = ImageView(this).apply { setImageBitmap(shot); adjustViewBounds = true; maxHeight = dp(420) }
        AlertDialog.Builder(this)
            .setTitle("Is the room empty?")
            .setView(preview)
            .setPositiveButton("Use this") { _, _ -> usePlate(shot) }
            .setNegativeButton("Discard") { _, _ -> status.text = "Capture discarded." }
            .show()
    }

    private fun usePlate(shot: Bitmap) {
        hasPlate = true
        platePixels = pixels(shot)
        camera.execute { warned = false; lastGain = floatArrayOf(1f, 1f, 1f) }
        view.queueEvent { renderer.setPlate(shot) }
        status.text = "Empty room saved. Step back in and press Vanish."
    }

    private fun pixels(image: Bitmap): IntArray {
        val small = Bitmap.createScaledBitmap(image, SW, SH, true)
        return IntArray(SW * SH).also { small.getPixels(it, 0, SW, 0, 0, SW, SH) }
    }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            val provider = future.get()
            val analysis = ImageAnalysis.Builder()
                .setResolutionSelector(
                    ResolutionSelector.Builder().setResolutionStrategy(
                        ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER),
                    ).build(),
                )
                .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
            val mirrored = front
            analysis.setAnalyzer(camera) { image -> image.use { analyse(it, mirrored) } }
            try {
                provider.unbindAll()
                provider.bindToLifecycle(this, if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA, analysis)
            } catch (e: Exception) {
                Log.e("VanishAR", "camera", e)
                status.text = "Could not open the camera: ${e.message}"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun analyse(proxy: ImageProxy, mirrored: Boolean) {
        val raw = proxy.toBitmap()
        val turn = Matrix().apply {
            postRotate(proxy.imageInfo.rotationDegrees.toFloat())
            if (mirrored) postScale(-1f, 1f)
        }
        val image = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, turn, true)
        val now = SystemClock.elapsedRealtime()
        val e = effect
        try {
            if (captureRequested) {
                captureRequested = false
                val person = runCatching { vision.segment(image, now)?.let { Plate.personFraction(it.data) > 0.01 } }.getOrNull() == true
                ui.post { confirmPlate(image, person) }
            }
            if (renderer.needMask && frames++ % renderer.governor.tier.inferEvery == 0) findPerson(image, now)
            if (!renderer.needMask) lastMask = null
            val wantsHands = e != null && (e.coverage == "window" || e.id == "portal" && renderer.needMask)
            if ((wantsHands || gestures) && now - handsAt >= if (wantsHands) 30 else 100) {
                handsAt = now
                lastHands = vision.hands(image, now)
                if (gestures && e?.coverage != "window") {
                    detector.update(lastHands, now)?.let { g -> ui.post { onGesture(g) } }
                }
            }
        } catch (x: Throwable) { // a missing native library is an Error, not an Exception
            Log.e("VanishAR", "tracking", x)
            lastMask = null // the renderer covers the whole picture when there is no mask
            ui.post { status.text = "Tracking is not available: ${x.message}" }
        }
        val p = lastHands.take(2).map { it[9] }.sortedBy { it.x }
        val mask = lastMask
        renderer.shot = Shot(
            image, mask?.data?.direct(), mask?.width ?: 0, mask?.height ?: 0, lastBox, lastGain,
            floatArrayOf(p.getOrNull(0)?.x ?: -1f, p.getOrNull(0)?.y ?: -1f, p.getOrNull(1)?.x ?: -1f, p.getOrNull(1)?.y ?: -1f),
            Hands.window(lastHands),
        )
    }

    private fun findPerson(image: Bitmap, now: Long) {
        val next = vision.segment(image, now) ?: return
        val small = ByteArray(SW * SH) { next.data[(it / SW) * next.height / SH * next.width + (it % SW) * next.width / SW] }
        // Keep the last good mask if tracking drops.
        if (Plate.personFraction(small) > 0.01) {
            var x0 = SW; var y0 = SH; var x1 = -1; var y1 = -1
            for (i in small.indices) {
                if ((small[i].toInt() and 255) < 128) continue
                val x = i % SW
                val y = i / SW
                x0 = minOf(x0, x); x1 = maxOf(x1, x); y0 = minOf(y0, y); y1 = maxOf(y1, y)
            }
            if (x1 >= 0) {
                val b = floatArrayOf((x0 + x1) / 2f / SW, (y0 + y1) / 2f / SH, (x1 - x0) / 2f / SW, (y1 - y0) / 2f / SH)
                lastBox = if (lastMask == null) b else FloatArray(4) { (lastBox[it] + b[it]) / 2 }
            }
            lastMask = next
        }
        platePixels?.let { plate ->
            val live = pixels(image)
            lastGain = Plate.lightingGain(live, plate, small)
            if (!warned && Plate.sceneMismatch(live, plate, small) > 0.3) {
                warned = true
                ui.post { status.text = "The phone or room seems to have moved. Capture the empty room again." }
            }
        }
    }

    private fun onGesture(g: Gesture) {
        if (!hasPlate || !cooldown.tryFire(SystemClock.elapsedRealtime())) return
        if (g == Gesture.CLAP && state == "IDLE") {
            val i = effects.indexOfFirst { it.id == "portal" }
            picker.setSelection(i)
            effect = effects[i]
            view.queueEvent { renderer.select(effects[i]); renderer.vanish() }
        } else if (g == Gesture.WAVE) toggle()
    }

    // Debug builds only: drives every effect for the emulator test (see .github/workflows/android.yml).
    private fun isAutotest() = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 && intent.getBooleanExtra("autotest", false)

    override fun onPostCreate(savedInstanceState: Bundle?) {
        super.onPostCreate(savedInstanceState)
        if (!isAutotest()) return
        ui.postDelayed({
            captureRequested = true
            ui.postDelayed({
                // The emulator has no real person: the dialog is dismissed and the frame used as the room.
                view.queueEvent {
                    for (e in effects) {
                        val r = runCatching { renderer.prepare(e) }
                        Log.i("VanishARTest", if (r.isSuccess) "SHADERS_OK ${e.id}" else "SHADERS_FAIL ${e.id} ${r.exceptionOrNull()?.message}")
                    }
                }
                camera.execute {
                    val shot = renderer.shot?.image ?: return@execute
                    val seg = runCatching { vision.segment(shot, SystemClock.elapsedRealtime()) }
                    seg.exceptionOrNull()?.let { x -> generateSequence(x) { it.cause }.forEach { Log.i("VanishARTest", "CAUSE $it | ${it.stackTrace.take(3).joinToString()}") } }
                    Log.i("VanishARTest", if (seg.isSuccess) "SEGMENT_OK ${seg.getOrNull()?.width}" else "SEGMENT_FAIL ${seg.exceptionOrNull()?.message}")
                    val hands = runCatching { vision.hands(shot, SystemClock.elapsedRealtime()) }
                    Log.i("VanishARTest", if (hands.isSuccess) "HANDS_OK" else "HANDS_FAIL ${hands.exceptionOrNull()?.message}")
                    ui.post {
                        usePlate(shot)
                        ui.postDelayed({ toggle() }, 500)
                        ui.postDelayed({ Log.i("VanishARTest", "STATE $state") }, 6000)
                    }
                }
            }, 3000)
        }, 5000)
    }
}
