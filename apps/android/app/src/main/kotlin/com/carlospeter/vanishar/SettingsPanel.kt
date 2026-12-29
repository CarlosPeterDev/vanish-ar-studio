package com.carlospeter.vanishar

import android.app.Activity
import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.widget.*
import com.carlospeter.vanishar.core.*

/** App-wide choices, kept beside the older `effect` and `gestures` preferences. */
class AppSettings(private val prefs: SharedPreferences) {
    var quality: String get() = prefs.getString("quality", "auto")!!; set(v) = prefs.edit().putString("quality", v).apply()
    var transition: String get() = prefs.getString("transition", "effect")!!; set(v) = prefs.edit().putString("transition", v).apply()
    var transitionMs: Float get() = prefs.getFloat("transitionMs", 350f); set(v) = prefs.edit().putFloat("transitionMs", v).apply()
    var sensitivity: Float get() = prefs.getFloat("sensitivity", 0.5f); set(v) = prefs.edit().putFloat("sensitivity", v).apply()
    var maskSmoothing: Float get() = prefs.getFloat("maskSmoothing", 0.55f); set(v) = prefs.edit().putFloat("maskSmoothing", v).apply()
    var handSmoothing: Float get() = prefs.getFloat("handSmoothing", 0.35f); set(v) = prefs.edit().putFloat("handSmoothing", v).apply()
    var batterySaver: Boolean get() = prefs.getBoolean("batterySaver", false); set(v) = prefs.edit().putBoolean("batterySaver", v).apply()
    var resolution: String get() = prefs.getString("resolution", "1280x720")!!; set(v) = prefs.edit().putString("resolution", v).apply()
    fun tier(): Tier? = if (batterySaver) Tier.PERFORMANCE else Tier.entries.firstOrNull { it.name.equals(quality, ignoreCase = true) }
}

/** The settings centre. It replaces the controls under the picture, so changes can be watched as they are made. */
class SettingsPanel(private val activity: Activity, private val host: Host) {
    interface Host {
        val settings: AppSettings
        val profiles: Profiles
        val effects: List<Effect>
        val gestures: Map<String, GestureDef>
        fun chosen(): Effect
        /** Stores the profiles and hands the looks to the renderer. */
        fun saveProfiles(store: Boolean)
        fun applySettings()
        fun restartCamera()
        fun flipCamera()
        fun run(e: Effect)
        fun stop()
        fun close()
        fun diagnostics(): List<Pair<String, String>>
    }

    private val sections = listOf("General", "Camera", "Effects", "Appearance", "Animation", "Tracking", "Performance", "Presets", "Diagnostics")
    private val perEffect = listOf("Effects", "Appearance", "Animation", "Presets")
    private var section = "General"
    private var effect = host.effects[0]
    /** A preset being previewed: the effect and the look to go back to. */
    private var undo: Pair<String, Look>? = null

    private val tabs = LinearLayout(activity)
    private val body = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(4), dp(4), dp(4), dp(16)) }
    private val scroll = ScrollView(activity).apply { addView(body) }
    val view = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(Color.parseColor("#0C0A14"))
        setPadding(dp(10), dp(8), dp(10), dp(4))
        addView(LinearLayout(activity).apply {
            addView(text("Settings", 18f), LinearLayout.LayoutParams(0, -2, 1f))
            addView(button("Done") { revert(); host.close() })
        })
        addView(HorizontalScrollView(activity).apply { isHorizontalScrollBarEnabled = false; addView(tabs) })
        addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
    }

    private fun dp(v: Int) = (v * activity.resources.displayMetrics.density).toInt()
    private fun text(words: String, size: Float = 14f) = TextView(activity).apply { text = words; textSize = size; setTextColor(Color.WHITE); setPadding(0, dp(6), 0, dp(4)) }
    private fun button(label: String, onClick: () -> Unit) = Button(activity).apply { text = label; isAllCaps = false; textSize = 13f; setOnClickListener { onClick() } }
    private fun row(vararg views: android.view.View) = LinearLayout(activity).apply { for (v in views) addView(v) }

    fun open() {
        effect = host.chosen()
        render()
    }

    fun revert() {
        undo?.let { (id, look) -> host.profiles.set(id, look); host.saveProfiles(false) }
        undo = null
    }

    private fun slider(label: String, min: Float, max: Float, value: Float, onChange: (Float) -> Unit) {
        val title = text("")
        fun show(v: Float) { title.text = "$label  ·  ${"%.2f".format(v)}" }
        show(value)
        body.addView(title)
        body.addView(SeekBar(activity).apply {
            this.max = 100
            progress = ((value - min) / (max - min) * 100).toInt()
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar?, at: Int, fromUser: Boolean) {
                    if (!fromUser) return
                    val v = min + (max - min) * at / 100
                    show(v)
                    onChange(v)
                }
                override fun onStartTrackingTouch(bar: SeekBar?) {}
                override fun onStopTrackingTouch(bar: SeekBar?) {}
            })
        })
    }

    private fun choice(label: String, options: List<Pair<String, String>>, current: String, onPick: (String) -> Unit) {
        body.addView(text(label))
        body.addView(HorizontalScrollView(activity).apply {
            addView(LinearLayout(activity).apply {
                for ((value, words) in options) addView(button(if (value == current) "● $words" else words) { onPick(value); render() })
            })
        })
    }

    private fun toggle(label: String, on: Boolean, onChange: (Boolean) -> Unit) {
        body.addView(Switch(activity).apply { text = label; setTextColor(Color.WHITE); isChecked = on; setOnCheckedChangeListener { _, v -> onChange(v) } })
    }

    private fun change(look: Look) {
        undo = null
        host.profiles.set(effect.id, look)
        host.saveProfiles(true)
    }

    private fun usable() = CONTROLS.filter { applies(it, effect.coverage, effect.particles != null, effect.controls) }

    private fun controls(vararg kinds: String) {
        for (c in usable().filter { it.section in kinds }) {
            slider(c.label, c.min, c.max, host.profiles.look(effect.id)[c.key]) { change(host.profiles.look(effect.id).with(c.key, it)) }
        }
    }

    private fun effectPicker() {
        body.addView(Spinner(activity).apply {
            adapter = ArrayAdapter(activity, android.R.layout.simple_spinner_dropdown_item, host.effects.map { it.name })
            setSelection(host.effects.indexOfFirst { it.id == effect.id })
            onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(parent: AdapterView<*>?, v: android.view.View?, at: Int, id: Long) {
                    if (host.effects[at].id != effect.id) { revert(); effect = host.effects[at]; render() }
                }
                override fun onNothingSelected(parent: AdapterView<*>?) {}
            }
        })
        body.addView(row(button("▶ Try it") { host.run(effect) }, button("Stop") { host.stop() }, button("Defaults") { undo = null; host.profiles.reset(effect.id); host.saveProfiles(true); render() }))
    }

    private fun colours() {
        if (usable().none { it.key == "tint" }) { body.addView(text("${effect.name} has no colours to change.")); return }
        val swatches = listOf("#ffffff", "#38c6ff", "#2b6bff", "#7a3cff", "#d04bd8", "#ff3b6b", "#ff5a1f", "#ffb21e", "#ffe66b", "#38e08a", "#7ffff0", "#10182c")
        for ((label, get, set) in listOf(
            Triple("Main colour", { l: Look -> l.primary }, { l: Look, c: String -> l.copy(primary = c) }),
            Triple("Shadow colour", { l: Look -> l.secondary }, { l: Look, c: String -> l.copy(secondary = c) }),
            Triple("Highlight colour", { l: Look -> l.accent }, { l: Look, c: String -> l.copy(accent = c) }),
        )) {
            body.addView(text("$label  ·  ${get(host.profiles.look(effect.id))}"))
            body.addView(HorizontalScrollView(activity).apply {
                addView(LinearLayout(activity).apply {
                    for (c in swatches) addView(android.view.View(activity).apply {
                        background = GradientDrawable().apply { setColor(Color.parseColor(c)); cornerRadius = dp(8).toFloat(); setStroke(dp(if (get(host.profiles.look(effect.id)) == c) 3 else 1), Color.LTGRAY) }
                        contentDescription = "$label $c"
                        setOnClickListener {
                            var look = set(host.profiles.look(effect.id), c)
                            if (look["tint"] == 0f) look = look.with("tint", 0.7f) // picking a colour should be visible at once
                            change(look)
                            render()
                        }
                    }, LinearLayout.LayoutParams(dp(40), dp(40)).apply { marginEnd = dp(8) })
                })
            })
        }
    }

    private fun presets() {
        for (p in PRESETS) {
            val target = host.effects.first { it.id == p.effect }
            body.addView(text("${p.name} — ${target.name}. ${p.about}"))
            val buttons = mutableListOf(
                button("Preview") {
                    revert()
                    undo = p.effect to host.profiles.look(p.effect)
                    host.profiles.applyPreset(p)
                    host.saveProfiles(false)
                    effect = target
                    render()
                    host.run(target)
                },
                button("Apply") { revert(); host.profiles.applyPreset(p); effect = target; host.saveProfiles(true); render() },
            )
            if (undo?.first == p.effect) {
                buttons.add(button("Keep") { undo = null; host.saveProfiles(true); render() })
                buttons.add(button("Undo") { revert(); render() })
            }
            body.addView(row(*buttons.toTypedArray()))
        }
        body.addView(text("Your profiles for ${effect.name}", 16f))
        val name = EditText(activity).apply { hint = "Profile name"; setTextColor(Color.WHITE); setHintTextColor(Color.GRAY); isSingleLine = true }
        body.addView(name)
        val id = effect.id
        fun done() { host.saveProfiles(true); render() }
        body.addView(button("Save current settings") { undo = null; host.profiles.save(id, name.text.toString()); done() })
        for (profile in host.profiles.list(id)) {
            body.addView(text("${if (host.profiles.active(id) == profile) "● " else ""}$profile"))
            body.addView(HorizontalScrollView(activity).apply {
                addView(row(
                    button("Use") { undo = null; host.profiles.use(id, profile); done() },
                    button("Update") { host.profiles.save(id, profile); done() },
                    button("Rename") { if (host.profiles.rename(id, profile, name.text.toString()) != null) done() else name.requestFocus() },
                    button("Duplicate") { host.profiles.duplicate(id, profile); done() },
                    button("Delete") { host.profiles.remove(id, profile); done() },
                ))
            })
        }
    }

    private fun render() {
        val at = scroll.scrollY
        tabs.removeAllViews()
        for (s in sections) tabs.addView(button(if (s == section) "● $s" else s) { section = s; scroll.scrollTo(0, 0); render() })
        body.removeAllViews()
        if (section in perEffect) effectPicker()
        val s = host.settings
        when (section) {
            "General" -> {
                slider("Gesture sensitivity", 0f, 1f, s.sensitivity) { s.sensitivity = it; host.applySettings() }
                choice("Switching style", listOf("effect" to "The effect's own", "fade" to "Fade", "dissolve" to "Dissolve", "particles" to "Particles", "holographic" to "Holographic"), s.transition) { s.transition = it; host.applySettings() }
                slider("Switching duration (ms)", 100f, 1500f, s.transitionMs) { s.transitionMs = it; host.applySettings() }
                body.addView(text("Hand gestures are switched on and off below the picture; every effect has its own, shown in the tutorial."))
            }
            "Camera" -> {
                body.addView(button("🔄 Switch front / back camera") { host.flipCamera() })
                choice("Resolution", listOf("640x480" to "640 × 480", "1280x720" to "1280 × 720", "1920x1080" to "1920 × 1080"), s.resolution) { if (it != s.resolution) { s.resolution = it; host.restartCamera() } }
                body.addView(text("The camera gives the closest it can. Changing it needs a new room photo."))
            }
            "Effects" -> {
                val g = host.gestures.getValue(effect.gesture)
                body.addView(text("Gesture: ${g.title}. ${g.how}"))
                val names = usable().joinToString { it.label.lowercase() }
                body.addView(text(if (names.isEmpty()) "This effect has nothing to adjust." else "Adjustable: $names."))
            }
            "Appearance" -> { colours(); controls("appearance") }
            "Animation" -> controls("animation", "particles")
            "Tracking" -> {
                slider("Outline smoothing", 0f, 0.85f, s.maskSmoothing) { s.maskSmoothing = it; host.applySettings() }
                slider("Hand smoothing", 0f, 0.85f, s.handSmoothing) { s.handSmoothing = it; host.applySettings() }
                body.addView(text("How often the outline is measured follows the quality setting under Performance."))
            }
            "Performance" -> {
                choice("Quality", listOf("auto" to "Automatic", "ultra" to "Ultra", "high" to "High", "balanced" to "Balanced", "performance" to "Performance"), s.quality) { s.quality = it; host.applySettings() }
                toggle("Battery saver (lowest quality)", s.batterySaver) { s.batterySaver = it; host.applySettings() }
            }
            "Presets" -> presets()
            "Diagnostics" -> {
                for ((k, v) in host.diagnostics()) body.addView(text("$k:  $v"))
                body.addView(button("Refresh") { render() })
            }
        }
        scroll.post { scroll.scrollTo(0, at) }
    }
}
