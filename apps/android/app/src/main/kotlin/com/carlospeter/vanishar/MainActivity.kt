package com.carlospeter.vanishar

import android.Manifest
import android.app.AlertDialog
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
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
private const val BURST = 5
private val ICONS = mapOf(
    "instant" to "⚡", "gold" to "✨", "cloak" to "🧥", "bats" to "🦇", "water" to "💧", "freeze" to "🧊", "shatter" to "🪞", "portal" to "🌀",
    "dust" to "💨", "sand" to "🏜️", "embers" to "🎇", "smoke" to "🌫️", "lightning" to "🌩️", "glitch" to "📺", "hologram" to "📡", "ghost" to "👻",
    "melt" to "🫠", "ripple" to "🌊", "slices" to "🔪", "beam" to "🛸", "ink" to "🖋️", "pixels" to "👾", "void" to "🕳️", "bubbles" to "🫧",
    "petals" to "🌹", "butterflies" to "🦋", "window" to "🪟", "magic" to "🛡️", "fireball" to "🔥", "electric" to "🔌", "orb" to "🔮",
    "frost" to "❄️", "galaxy" to "🌌", "fairy" to "🧚",
    "optical" to "🫥", "disintegrate" to "🧿", "armorscan" to "🦾", "teleport" to "⚛️", "shield" to "🔰", "reality" to "🧩",
)

private val PANEL = Color.parseColor("#171325")
private val CHOSEN = Color.parseColor("#2B2040")
private val LINE = Color.parseColor("#2E2748")
private val GOLD = Color.parseColor("#FFC24D")

class MainActivity : ComponentActivity(), SettingsPanel.Host, Renderer.Events {
    private val ui = Handler(Looper.getMainLooper())
    private val camera = Executors.newSingleThreadExecutor()
    private lateinit var view: GLSurfaceView
    private lateinit var renderer: Renderer
    override lateinit var effects: List<Effect>
    private lateinit var gestureDefs: Map<String, GestureDef>
    override val gestures: Map<String, GestureDef> get() = gestureDefs
    override lateinit var settings: AppSettings
    override lateinit var profiles: Profiles
    private lateinit var settingsPanel: SettingsPanel
    private lateinit var controls: View
    /** The effect whose pictures are being drawn, for the camera thread. */
    @Volatile private var running: Effect? = null
    private lateinit var hintArt: GestureArt
    private lateinit var hintText: TextView
    private lateinit var strip: HorizontalScrollView
    private var tutorial: AlertDialog? = null
    private val chips = ArrayList<Button>()
    private lateinit var status: TextView
    private lateinit var action: Button
    private lateinit var flipButton: Button
    private lateinit var captureButton: Button
    private lateinit var updater: AppUpdater
    private val cooldown = Cooldown()
    private val detector = GestureDetector()
    private var front = true
    @Volatile private var state = "IDLE"
    private var hasPlate = false
    @Volatile private var countdown = false

    // Read and written on the camera thread unless marked otherwise.
    private lateinit var vision: Vision
    @Volatile private var effect: Effect? = null
    @Volatile private var handsOn = false
    @Volatile private var platePixels: IntArray? = null
    @Volatile private var captureRequested = false
    private var lastMask: Mask? = null
    private var lastBox = floatArrayOf(0.5f, 0.6f, 0.3f, 0.45f)
    private var lastGain = floatArrayOf(1f, 1f, 1f)
    private var lastHands: List<Hand> = emptyList()
    private var frames = 0
    private var handsAt = 0L
    private var warned = false
    private var gainAt = 0L
    @Volatile private var segmentMs = 0f
    @Volatile private var handsMs = 0f
    private var smooth: List<Hand> = emptyList()
    private var handsSeen = 0L
    private var magicLevel = 0f
    private var magicAt = 0L
    private var liveWindow: FloatArray? = null
    private var windowSeen = 0L
    private val burst = ArrayList<Plate.Photo>()
    private val photos = ArrayList<Plate.Photo>()
    private var burstAt = 0L
    private var unchecked = false

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (it) startCamera() else status.text = "Camera permission is needed. Allow it in Android settings."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        vision = Vision(applicationContext)
        effects = loadEffects(assets)
        gestureDefs = loadGestures(assets)
        val prefs = getSharedPreferences("app", MODE_PRIVATE)
        settings = AppSettings(prefs)
        profiles = Profiles.parse(prefs.getString("profiles", null))
        renderer = Renderer(assets, this)
        applySettings()
        saveProfiles(false)
        updater = AppUpdater(this)
        build()
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) startCamera()
        else permission.launch(Manifest.permission.CAMERA)
        updater.start()
        // The first visit starts with the tutorial.
        if (!isAutotest() && !prefs.getBoolean("seenTutorial", false)) {
            prefs.edit().putBoolean("seenTutorial", true).apply()
            showTutorial()
        }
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

    private fun box(color: Int, radius: Int, line: Int = Color.TRANSPARENT) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat(); setStroke(dp(1), line)
    }

    private fun pill(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label; isAllCaps = false; textSize = 14f
        setTextColor(Color.WHITE); stateListAnimator = null
        background = box(PANEL, 14, LINE)
        setPadding(dp(12), dp(10), dp(12), dp(10))
        minHeight = dp(48); minimumHeight = dp(48)
        setOnClickListener { onClick() }
    }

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
            setPadding(dp(14), dp(8), dp(14), dp(8))
            background = box(Color.parseColor("#B30C0A14"), 16)
            text = "Stand the phone still, then take the room photo."
        }
        val row1 = LinearLayout(this)
        for (e in effects) {
            val chip = pill("${ICONS[e.id] ?: "✦"}\n${e.name}") { choose(e) }
            chip.textSize = 12f
            chips.add(chip)
            row1.addView(chip, LinearLayout.LayoutParams(dp(104), -2).apply { marginEnd = dp(8) })
        }
        action = pill("Vanish") { toggle() }.apply {
            textSize = 18f; typeface = Typeface.DEFAULT_BOLD
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.parseColor("#8A4DFF"), Color.parseColor("#D04BD8"), Color.parseColor("#FF9A3D")),
            ).apply { cornerRadius = dp(40).toFloat() }
            minHeight = dp(60); minimumHeight = dp(60)
        }
        captureButton = pill("📷 Room photo") { capture() }
        flipButton = pill("🔄 Flip") { flip() }
        val hands = Switch(this).apply {
            text = "Hand gestures"; setTextColor(Color.WHITE)
            isChecked = prefs.getBoolean("gestures", true)
            handsOn = isChecked
            setOnCheckedChangeListener { _, on -> handsOn = on; prefs.edit().putBoolean("gestures", on).apply() }
        }
        val update = pill("⬇ Updates") { updater.checkNow() }
        val help = pill("? Tutorial") { showTutorial() }
        val gear = pill("⚙ Settings") { openSettings() }
        // What to do with your hands for the chosen effect.
        hintArt = GestureArt(this)
        hintText = TextView(this).apply { setTextColor(Color.WHITE); textSize = 13f }
        val hint = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            background = box(PANEL, 14, LINE)
            setPadding(dp(10), dp(4), dp(10), dp(4))
            addView(hintArt, LinearLayout.LayoutParams(dp(60), dp(48)).apply { marginEnd = dp(10) })
            addView(hintText, LinearLayout.LayoutParams(0, -2, 1f))
            setOnClickListener { showTutorial() }
        }
        fun row(vararg views: Pair<View, Float>) = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            for ((v, weight) in views) addView(v, LinearLayout.LayoutParams(0, -2, weight).apply { marginStart = dp(4); marginEnd = dp(4) })
        }
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(8), dp(10), dp(8), dp(8))
            setBackgroundColor(Color.parseColor("#0C0A14"))
            addView(hint, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
            strip = HorizontalScrollView(this@MainActivity).apply { isHorizontalScrollBarEnabled = false; addView(row1) }
            addView(strip)
            addView(action, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10); bottomMargin = dp(8) })
            addView(row(captureButton to 1.4f, flipButton to 1f, update to 1.2f))
            addView(row(hands to 1.4f, help to 1f, gear to 1f), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
        }
        val stage = FrameLayout(this).apply {
            addView(view, FrameLayout.LayoutParams(-1, -1))
            addView(status, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { setMargins(dp(12), dp(12), dp(12), 0) })
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0C0A14"))
            addView(stage, LinearLayout.LayoutParams(-1, 0, 1f))
            addView(panel, LinearLayout.LayoutParams(-1, -2))
        }
        controls = panel
        settingsPanel = SettingsPanel(this, this)
        root.addView(settingsPanel.view, LinearLayout.LayoutParams(-1, 0, 1.2f))
        settingsPanel.view.visibility = View.GONE
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        choose(effects.firstOrNull { it.id == prefs.getString("effect", "gold") } ?: effects[0])
    }

    /** Choosing while another effect runs switches straight to it. */
    private fun choose(e: Effect) {
        paint(e)
        getSharedPreferences("app", MODE_PRIVATE).edit().putString("effect", e.id).apply()
        view.queueEvent { renderer.select(e) }
    }

    private fun paint(e: Effect) {
        effect = e
        effects.forEachIndexed { i, other -> chips[i].background = box(if (other.id == e.id) CHOSEN else PANEL, 14, if (other.id == e.id) GOLD else LINE) }
        label()
        val g = gestureDefs.getValue(e.gesture)
        hintArt.gesture = g
        hintText.text = "${e.name}: ${g.title}\n${g.how}"
        val chip = chips[effects.indexOf(e)]
        strip.post { strip.smoothScrollTo(chip.left - (strip.width - chip.width) / 2, 0) }
    }

    // ---- Renderer events, on the GL thread ----
    override fun state(label: String) { ui.post { onState(label) } }
    override fun started(e: Effect) { running = e; ui.post { if (state == "IDLE") status.text = e.name } }
    override fun failed(e: Effect, reason: String) {
        ui.post {
            status.text = reason
            if (state != "IDLE") running?.let { paint(it) } // the old effect carries on
        }
    }

    // ---- Settings ----
    private fun openSettings() {
        controls.visibility = View.GONE
        settingsPanel.view.visibility = View.VISIBLE
        settingsPanel.open()
    }

    override fun close() {
        settingsPanel.view.visibility = View.GONE
        controls.visibility = View.VISIBLE
    }

    override fun chosen(): Effect = effect!!
    override fun saveProfiles(store: Boolean) {
        renderer.looks = profiles.looks()
        if (store) getSharedPreferences("app", MODE_PRIVATE).edit().putString("profiles", profiles.toJson()).apply()
    }
    override fun applySettings() {
        renderer.transition = settings.transition
        renderer.transitionMs = settings.transitionMs
        renderer.governor.fixed = settings.tier()
        camera.execute { detector.sensitivity = settings.sensitivity }
    }
    override fun restartCamera() {
        forgetPlate("Camera changed. Capture the empty room again.")
        startCamera()
    }
    override fun flipCamera() = flip()
    override fun run(e: Effect) {
        paint(e)
        view.queueEvent { renderer.activate(e) }
    }
    override fun stop() { view.queueEvent { renderer.restore() } }
    override fun diagnostics(): List<Pair<String, String>> {
        val image = renderer.shot?.image
        val runtime = Runtime.getRuntime()
        return listOf(
            "State" to state,
            "Effect" to (running?.name ?: "–"),
            "Frames per second" to "%.0f".format(renderer.fps),
            "Draw time (CPU)" to "%.1f ms".format(renderer.drawMs),
            "Segmentation" to if (segmentMs > 0) "%.1f ms".format(segmentMs) else "–",
            "Hand tracking" to if (handsMs > 0) "%.1f ms".format(handsMs) else "–",
            "Quality tier" to renderer.governor.current.name.lowercase(),
            "Camera" to if (image == null) "–" else "${image.width} × ${image.height}",
            "Graphics" to renderer.graphics,
            "App memory" to "${(runtime.totalMemory() - runtime.freeMemory()) / 1_048_576} MB (Java heap)",
            "Tracking restarts" to vision.errors.toString(),
            "Graphics errors" to renderer.drawErrors.toString(),
        )
    }

    private fun showTutorial() {
        if (tutorial?.isShowing == true) return
        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(4), dp(16), dp(8))
        }
        list.addView(TextView(this).apply {
            textSize = 14f
            setPadding(0, 0, 0, dp(10))
            text = "1. Room photo: step out of the picture and take it.\n" +
                "2. Make the gesture of an effect. Hold still shapes for about a second.\n" +
                "3. Come back: repeat the gesture, or close your hand and open it.\n" +
                "4. Magic effects follow your hands. Thumbs down stops them.\n\n" +
                "Show your whole hand, in good light. Tap a card to choose its effect."
        })
        for (pair in effects.chunked(2)) {
            val line = LinearLayout(this)
            for (e in pair) {
                val g = gestureDefs.getValue(e.gesture)
                val card = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER_HORIZONTAL
                    background = box(PANEL, 14, LINE)
                    setPadding(dp(8), dp(8), dp(8), dp(8))
                    addView(GestureArt(this@MainActivity).apply { gesture = g }, LinearLayout.LayoutParams(-1, dp(72)))
                    for ((words, size) in listOf("${ICONS[e.id] ?: "✦"} ${e.name}" to 14f, g.title to 13f, g.how to 11f)) {
                        addView(TextView(this@MainActivity).apply { text = words; textSize = size; gravity = Gravity.CENTER; setTextColor(Color.WHITE) })
                    }
                    setOnClickListener { choose(e); tutorial?.dismiss() }
                }
                line.addView(card, LinearLayout.LayoutParams(0, -1, 1f).apply { setMargins(dp(4), dp(4), dp(4), dp(4)) })
            }
            if (pair.size == 1) line.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
            list.addView(line)
        }
        tutorial = AlertDialog.Builder(this)
            .setTitle("How it works")
            .setView(ScrollView(this).apply { addView(list) })
            .setPositiveButton("Got it", null)
            .show()
    }

    private fun label() {
        action.text = when {
            state == "WINDOW" || state == "MAGIC" || state == "SHIELD" -> "Stop"
            state != "IDLE" -> "Bring me back"
            effect?.coverage == "window" -> "Open window"
            effect?.coverage == "hands" -> "Start magic"
            effect?.coverage == "aura" -> "Raise shield"
            else -> "Vanish"
        }
    }

    private fun onState(s: String) {
        state = s
        label()
        val stop = if (handsOn) " Thumbs down stops." else ""
        if (s == "WINDOW") status.text = "Make an L with each hand. The empty room shows between them.$stop"
        if (s == "SHIELD") status.text = "Your shield is up. Move your hands to send energy through it.$stop"
        if (s == "MAGIC") status.text = (if (running?.id == "magic") "One open hand lights up. Two hands raise rune shields." else "${running?.name}: show your hands to the camera.") + stop
        if (s == "IDLE") status.text = "Ready."
    }

    private fun toggle() {
        val e = effect ?: return
        if (state == "IDLE") view.queueEvent { renderer.activate(e) } else view.queueEvent { renderer.restore() }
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
        if (state != "IDLE") { status.text = "Come back before capturing a new room."; return }
        camera.execute { photos.clear(); unchecked = false }
        countDown(5)
    }

    private fun countDown(seconds: Int) {
        countdown = true
        if (seconds == 0) {
            status.text = "Hold still…"
            camera.execute { burst.clear(); captureRequested = true }
            return
        }
        status.text = "Get out of the way, or stand to one side… $seconds"
        ui.postDelayed({ countDown(seconds - 1) }, 1000)
    }

    /** Camera thread: collects a short burst, then combines it with the pictures taken before. */
    private fun collect(image: Bitmap, now: Long) {
        if (now - burstAt < 110) return
        burstAt = now
        val w = image.width
        val h = image.height
        if (photos.isNotEmpty() && photos[0].argb.size != w * h) photos.clear()
        val argb = IntArray(w * h).also { image.getPixels(it, 0, w, 0, 0, w, h) }
        val found = runCatching { vision.segment(image, now) }.getOrNull()
        if (found == null) unchecked = true
        val mask = found?.let { m -> ByteArray(w * h) { i -> m.data[(i / w) * m.height / h * m.width + (i % w) * m.width / w] } }
        burst.add(Plate.Photo(argb, mask))
        if (burst.size < BURST) return
        captureRequested = false
        photos.add(Plate.stackBurst(burst))
        burst.clear()
        if (photos.size > 8) photos.removeAt(0)
        val room = Plate.buildPlate(photos, w, h)
        val shot = Bitmap.createBitmap(room.argb, w, h, Bitmap.Config.ARGB_8888)
        val tinted = IntArray(w * h) { if (room.missing[it]) room.argb[it] or 0x00B00000 else room.argb[it] }
        val preview = Bitmap.createBitmap(tinted, w, h, Bitmap.Config.ARGB_8888)
        val count = photos.size
        val checked = !unchecked
        ui.post { confirmPlate(shot, preview, count, (room.clean * 100).toInt(), checked) }
    }

    private fun confirmPlate(shot: Bitmap, preview: Bitmap, count: Int, percent: Int, checked: Boolean) {
        countdown = false
        if (isFinishing || isDestroyed) return
        val pictures = if (count == 1) "1 picture" else "$count pictures"
        val report = when {
            !checked -> "$pictures. Could not check for people, so look carefully."
            percent >= 100 -> "$pictures · the whole room is clear. Check that it really is empty."
            else -> "$pictures · $percent% of the room is clear. Red is where you were: stand somewhere else and add a picture."
        }
        val image = ImageView(this).apply { setImageBitmap(preview); adjustViewBounds = true; maxHeight = dp(380) }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
            addView(TextView(this@MainActivity).apply { text = report; textSize = 14f; setPadding(0, 0, 0, dp(10)) })
            addView(image)
        }
        status.text = "Check the room picture."
        AlertDialog.Builder(this)
            .setTitle("Room picture")
            .setView(content)
            .setCancelable(false)
            .setPositiveButton("Use this room") { _, _ -> camera.execute { photos.clear() }; usePlate(shot) }
            .setNeutralButton("Add another") { _, _ -> countDown(3) }
            .setNegativeButton("Start over") { _, _ -> camera.execute { photos.clear() }; status.text = "Capture discarded." }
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
                        ResolutionStrategy(settings.resolution.split("x").let { Size(it[0].toInt(), it[1].toInt()) }, ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER),
                    ).build(),
                )
                .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
            val mirrored = front
            camera.execute { detector.unmirrored = !mirrored }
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
            if (captureRequested && !noModels()) collect(image, now)
            if (!noModels() && renderer.needMask && frames++ % renderer.governor.current.inferEvery == 0) findPerson(image, now)
            if (!renderer.needMask) lastMask = null
            val live = state == "WINDOW" || state == "MAGIC" || state == "SHIELD"
            val id = running?.id
            // Vanishing effects that react to hands share this thread with the person finder, so they ask less often.
            val wantsHands = live || (id == "portal" || id == "armorscan") && renderer.needMask
            val every = if (live) 30 else 100
            if (!noModels() && (wantsHands || handsOn) && now - handsAt >= every) {
                handsAt = now
                val before = SystemClock.elapsedRealtime()
                lastHands = vision.hands(image, now)
                handsMs = SystemClock.elapsedRealtime() - before + 0f
                if (handsOn && !countdown) {
                    detector.aspect = image.width.toFloat() / image.height
                    detector.update(lastHands, now)?.let { g -> ui.post { onGesture(g) } }
                }
                if (live) follow(lastHands, now)
            }
            // While nobody is being tracked the saved room still has to follow the light.
            val plate = platePixels
            if (plate != null && !renderer.needMask && now - gainAt >= 500) {
                gainAt = now
                val next = Plate.lightingGain(pixels(image), plate, ByteArray(SW * SH))
                lastGain = FloatArray(3) { lastGain[it] * 0.6f + next[it] * 0.4f }
            }
        } catch (x: Throwable) { // a missing native library is an Error, not an Exception
            Log.e("VanishAR", "tracking", x)
            lastMask = null // the renderer covers the whole picture when there is no mask
            ui.post { status.text = "Tracking is not available: ${x.message}" }
        }
        val p = lastHands.take(2).map { it[9] }.sortedBy { it.x }
        val mask = lastMask
        val aspect = image.width.toFloat() / image.height
        renderer.shot = Shot(
            image, mask?.data?.direct(), mask?.width ?: 0, mask?.height ?: 0, lastBox, lastGain,
            floatArrayOf(p.getOrNull(0)?.x ?: -1f, p.getOrNull(0)?.y ?: -1f, p.getOrNull(1)?.x ?: -1f, p.getOrNull(1)?.y ?: -1f),
            liveWindow, magic(aspect, now),
        )
    }

    /** Eases the hands towards where they are now, and keeps the window up through a dropped frame. */
    private fun follow(found: List<Hand>, now: Long) {
        val next = found.take(2).sortedBy { it[9].x }
        if (next.isNotEmpty()) handsSeen = now
        if (next.isNotEmpty() || now - handsSeen >= 250) {
            smooth = if (next.size == smooth.size) next.mapIndexed { k, hand ->
                hand.mapIndexed { i, q -> val h = settings.handSmoothing
                    Point(smooth[k][i].x * h + q.x * (1 - h), smooth[k][i].y * h + q.y * (1 - h)) }
            } else next
        }
        val box = Hands.window(smooth)
        if (box != null) {
            windowSeen = now
            liveWindow = liveWindow?.let { old -> FloatArray(4) { old[it] * 0.4f + box[it] * 0.6f } } ?: box
        } else if (now - windowSeen > 350) liveWindow = null
    }

    private fun magic(aspect: Float, now: Long): Magic? {
        if (state != "MAGIC") { smooth = if (state == "WINDOW" || state == "SHIELD") smooth else emptyList(); magicLevel = 0f; magicAt = now; return null }
        magicLevel = if (smooth.isEmpty()) 0f else minOf(1f, magicLevel + (now - magicAt) / 220f)
        magicAt = now
        val landmarks = FloatArray(84)
        val palms = FloatArray(8)
        smooth.forEachIndexed { k, hand ->
            hand.forEachIndexed { i, q -> landmarks[k * 42 + i * 2] = q.x; landmarks[k * 42 + i * 2 + 1] = q.y }
            val at = Hands.palm(hand, aspect)
            floatArrayOf(at.x, at.y, at.r, at.open).copyInto(palms, k * 4)
        }
        return Magic(landmarks, palms, smooth.size, magicLevel)
    }

    private fun findPerson(image: Bitmap, now: Long) {
        val before = SystemClock.elapsedRealtime()
        val next = vision.segment(image, now) ?: return
        segmentMs = SystemClock.elapsedRealtime() - before + 0f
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
            lastMask?.takeIf { it.data.size == next.data.size }?.let { old ->
                for (i in next.data.indices) next.data[i] = maxOf(next.data[i].toInt() and 255, ((old.data[i].toInt() and 255) * settings.maskSmoothing).toInt()).toByte()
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

    /** Each effect answers to its own gesture. Repeating it, or closing and opening a hand, brings you back. */
    private fun onGesture(g: String) {
        if (countdown || tutorial?.isShowing == true) return
        val now = SystemClock.elapsedRealtime()
        if (state == "WINDOW" || state == "MAGIC" || state == "SHIELD") {
            // Other shapes are part of playing with the effect, so only one of them stops it.
            if (g == "thumb-down" && cooldown.tryFire(now)) toggle()
            return
        }
        if (state == "VANISHED" && (g == "open" || g == running?.gesture)) {
            if (cooldown.tryFire(now)) toggle()
            return
        }
        // Another effect's gesture while you are gone switches to it.
        val e = effects.firstOrNull { it.gesture == g } ?: return
        if ((state != "IDLE" && state != "VANISHED") || !cooldown.tryFire(now)) return
        status.text = "${gestureDefs.getValue(g).title}: ${e.name}"
        val idle = state == "IDLE"
        choose(e)
        if (idle) view.queueEvent { renderer.activate(e) }
    }

    // Debug builds only: drives every effect for the emulator test (see .github/workflows/android.yml).
    private fun isAutotest() = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 && intent.getBooleanExtra("autotest", false)

    // The CI emulator has no x86_64 MediaPipe library, so its test runs without the two models.
    private fun noModels() = isAutotest()

    override fun onPostCreate(savedInstanceState: Bundle?) {
        super.onPostCreate(savedInstanceState)
        if (!isAutotest()) return
        ui.postDelayed({
            ui.postDelayed({
                // The emulator has no real person: the current frame is used as the room.
                view.queueEvent {
                    for (e in effects) {
                        val r = runCatching { renderer.prepare(e) }
                        Log.i("VanishARTest", if (r.isSuccess) "SHADERS_OK ${e.id}" else "SHADERS_FAIL ${e.id} ${r.exceptionOrNull()?.message}")
                    }
                }
                val shot = renderer.shot?.image ?: return@postDelayed
                usePlate(shot)
                ui.postDelayed({ toggle() }, 500)
                ui.postDelayed({
                    Log.i("VanishARTest", "STATE $state")
                    // Switch without stopping.
                    val next = effects.first { it.id == "water" }
                    choose(next)
                    ui.postDelayed({ Log.i("VanishARTest", if (state == "VANISHED" && running?.id == next.id) "SWITCH_OK ${next.id}" else "SWITCH_FAIL $state ${running?.id}") }, 8000)
                }, 6000)
            }, 3000)
        }, 5000)
    }
}
