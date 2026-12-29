package com.carlospeter.vanishar.core

import org.json.JSONArray
import org.json.JSONObject

/** Kotlin port of packages/vfx-core/src/settings.ts: same keys, ranges, presets and stored JSON. */
data class Look(
    val primary: String = "#38c6ff", val secondary: String = "#7a3cff", val accent: String = "#ffffff",
    val values: Map<String, Float> = DEFAULTS,
) {
    operator fun get(key: String): Float = values[key] ?: DEFAULTS.getValue(key)
    fun with(key: String, v: Float): Look {
        val c = CONTROLS.first { it.key == key }
        return copy(values = values + (key to v.coerceIn(c.min, c.max)))
    }

    fun toJson(): JSONObject = JSONObject().put("primary", primary).put("secondary", secondary).put("accent", accent)
        .also { o -> for (c in CONTROLS) o.put(c.key, this[c.key].toDouble()) }

    companion object {
        val DEFAULTS: Map<String, Float> = mapOf(
            "tint" to 0f, "brightness" to 1f, "glow" to 0f, "opacity" to 1f, "speed" to 1f, "vanishTime" to 1f, "appearTime" to 1f,
            "particleDensity" to 1f, "particleSize" to 1f, "particleSpeed" to 1f, "spread" to 1f, "windX" to 0f, "windY" to 0f,
            "edge" to 1f, "distortion" to 1f, "intensity" to 1f,
        )
        private val COLOUR = Regex("#[0-9a-fA-F]{6}")

        /** Accepts anything and returns a usable look. */
        fun clean(o: JSONObject?): Look {
            var look = Look()
            if (o == null) return look
            fun colour(k: String, fallback: String) = o.optString(k).takeIf { COLOUR.matches(it) } ?: fallback
            look = look.copy(primary = colour("primary", look.primary), secondary = colour("secondary", look.secondary), accent = colour("accent", look.accent))
            for (c in CONTROLS) {
                val v = o.optDouble(c.key)
                if (!v.isNaN() && !v.isInfinite()) look = look.with(c.key, v.toFloat())
            }
            return look
        }
    }
}

class Control(val key: String, val label: String, val section: String, val min: Float, val max: Float, val needs: String? = null)

val CONTROLS = listOf(
    Control("tint", "Colour strength", "appearance", 0f, 1f),
    Control("brightness", "Brightness", "appearance", 0.5f, 1.6f),
    Control("glow", "Glow", "appearance", 0f, 1.5f),
    Control("opacity", "Particle and magic opacity", "appearance", 0.2f, 1f),
    Control("edge", "Edge light", "appearance", 0f, 2f, "edge"),
    Control("distortion", "Distortion", "appearance", 0f, 2f, "distortion"),
    Control("intensity", "Hologram and energy", "appearance", 0f, 2f, "intensity"),
    Control("speed", "Animation speed", "animation", 0.4f, 2f),
    Control("vanishTime", "Disappear duration", "animation", 0.4f, 2.5f),
    Control("appearTime", "Reappear duration", "animation", 0.4f, 2.5f),
    Control("particleDensity", "Particle density", "particles", 0.25f, 2f),
    Control("particleSize", "Particle size", "particles", 0.4f, 2.5f),
    Control("particleSpeed", "Particle speed", "particles", 0.3f, 2.5f),
    Control("spread", "Particle spread", "particles", 0.5f, 2f),
    Control("windX", "Drift sideways", "particles", -1f, 1f),
    Control("windY", "Drift up or down", "particles", -1f, 1f),
)

/** Whether a control does anything for an effect. */
fun applies(c: Control, coverage: String, hasParticles: Boolean, controls: Collection<String>): Boolean {
    if (coverage == "none" || coverage == "window") return (c.key == "vanishTime" || c.key == "appearTime") && coverage == "none"
    if (c.needs != null) return c.needs in controls
    if (c.section == "particles") return hasParticles
    if (coverage != "full" && (c.key == "vanishTime" || c.key == "appearTime")) return false
    if (c.key == "opacity") return hasParticles || coverage != "full"
    return true
}

class Preset(val id: String, val name: String, val effect: String, val about: String, val primary: String?, val secondary: String?, val accent: String?, val values: Map<String, Float>) {
    fun look(): Look {
        var l = Look()
        l = l.copy(primary = primary ?: l.primary, secondary = secondary ?: l.secondary, accent = accent ?: l.accent)
        for ((k, v) in values) l = l.with(k, v)
        return l
    }
}

val PRESETS = listOf(
    Preset("armor", "Armor Mode", "armorscan", "Gold and red scan of a powered suit.", "#ffb21e", "#b3140c", "#fff2c4",
        mapOf("tint" to 0.85f, "edge" to 1.5f, "intensity" to 1.3f, "speed" to 1.2f, "glow" to 0.4f, "vanishTime" to 1.2f)),
    Preset("ghost", "Ghost Mode", "ghost", "Slow, pale and drifting.", "#bfe8ff", "#24506e", "#ffffff",
        mapOf("tint" to 0.6f, "speed" to 0.6f, "vanishTime" to 1.8f, "appearTime" to 1.8f, "glow" to 0.3f)),
    Preset("hologram", "Advanced Hologram", "disintegrate", "Dense blue particles and bright scan lines.", "#28d7ff", "#0a2a8c", "#d8fbff",
        mapOf("tint" to 0.7f, "intensity" to 1.6f, "edge" to 1.6f, "particleDensity" to 1.6f, "particleSize" to 0.8f, "glow" to 0.5f, "vanishTime" to 1.4f)),
    Preset("cloak", "Cinematic Cloaking", "optical", "A long, heavy bend of light.", null, null, null,
        mapOf("distortion" to 1.5f, "edge" to 0.8f, "speed" to 0.8f, "vanishTime" to 1.7f, "appearTime" to 1.5f)),
    Preset("quantum", "Quantum Mode", "teleport", "Violet energy, fast and far.", "#a66bff", "#1c0860", "#7ffff0",
        mapOf("tint" to 0.75f, "distortion" to 1.5f, "particleDensity" to 1.5f, "particleSpeed" to 1.5f, "spread" to 1.4f, "speed" to 1.3f, "glow" to 0.5f)),
)

class Profile(var name: String, var look: Look)

/** Per effect: the look in use, the saved profiles and which one is selected. */
class Profiles {
    private class Entry(var look: Look = Look(), val profiles: MutableList<Profile> = mutableListOf(), var active: String? = null)
    private val data = LinkedHashMap<String, Entry>()
    private fun entry(effect: String) = data.getOrPut(effect) { Entry() }

    fun look(effect: String) = data[effect]?.look ?: Look()
    /** An immutable copy for the drawing thread. */
    fun looks(): Map<String, Look> = data.mapValues { it.value.look }
    fun list(effect: String) = data[effect]?.profiles?.map { it.name } ?: emptyList()
    fun active(effect: String) = data[effect]?.active
    fun set(effect: String, look: Look) { entry(effect).look = look }
    fun reset(effect: String) { val e = entry(effect); e.look = Look(); e.active = null }
    fun applyPreset(p: Preset) { val e = entry(p.effect); e.look = p.look(); e.active = null }

    private fun free(effect: String, wanted: String): String {
        val taken = list(effect)
        val base = wanted.trim().take(40).ifEmpty { "My profile" }
        var name = base
        var i = 2
        while (name in taken) name = "$base ${i++}"
        return name
    }

    fun save(effect: String, name: String): String {
        val e = entry(effect)
        val found = e.profiles.find { it.name == name.trim() }
        if (found != null) { found.look = e.look; e.active = found.name; return found.name }
        val fresh = free(effect, name)
        e.profiles.add(Profile(fresh, e.look))
        e.active = fresh
        return fresh
    }

    fun use(effect: String, name: String): Boolean {
        val e = entry(effect)
        val p = e.profiles.find { it.name == name } ?: return false
        e.look = p.look
        e.active = name
        return true
    }

    fun rename(effect: String, from: String, to: String): String? {
        val e = entry(effect)
        val p = e.profiles.find { it.name == from } ?: return null
        if (to.isBlank()) return null
        if (to.trim() == from) return from
        val name = free(effect, to)
        if (e.active == from) e.active = name
        p.name = name
        return name
    }

    fun duplicate(effect: String, from: String): String? {
        val e = entry(effect)
        val p = e.profiles.find { it.name == from } ?: return null
        val name = free(effect, "$from copy")
        e.profiles.add(Profile(name, p.look))
        return name
    }

    fun remove(effect: String, name: String) {
        val e = entry(effect)
        e.profiles.removeAll { it.name == name }
        if (e.active == name) e.active = null
    }

    fun toJson(): String {
        val looks = JSONObject()
        for ((id, e) in data) {
            val list = JSONArray()
            for (p in e.profiles) list.put(JSONObject().put("name", p.name).put("look", p.look.toJson()))
            looks.put(id, JSONObject().put("look", e.look.toJson()).put("profiles", list).put("active", e.active ?: JSONObject.NULL))
        }
        return JSONObject().put("version", 1).put("looks", looks).toString()
    }

    companion object {
        /** Damaged or missing storage gives an empty set rather than a failure. */
        fun parse(json: String?): Profiles {
            val out = Profiles()
            if (json.isNullOrEmpty()) return out
            runCatching {
                val looks = JSONObject(json).optJSONObject("looks") ?: return out
                for (id in looks.keys()) {
                    val o = looks.optJSONObject(id) ?: continue
                    val e = out.entry(id)
                    e.look = Look.clean(o.optJSONObject("look"))
                    val list = o.optJSONArray("profiles")
                    for (i in 0 until (list?.length() ?: 0)) {
                        val p = list!!.optJSONObject(i) ?: continue
                        val name = p.optString("name")
                        if (name.isNotEmpty()) e.profiles.add(Profile(name, Look.clean(p.optJSONObject("look"))))
                    }
                    e.active = o.optString("active").takeIf { a -> e.profiles.any { it.name == a } }
                }
            }
            return out
        }
    }
}
