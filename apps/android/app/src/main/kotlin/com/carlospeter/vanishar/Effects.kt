package com.carlospeter.vanishar

import android.content.res.AssetManager
import com.carlospeter.vanishar.core.GestureDef
import com.carlospeter.vanishar.core.Playable
import com.carlospeter.vanishar.core.Timings
import org.json.JSONArray
import org.json.JSONObject

data class Particles(val vert: String, val frag: String, val mesh: String, val count: Int, val minCount: Int, val additive: Boolean)
data class Effect(
    override val id: String, val name: String, val gesture: String, override val coverage: String, override val timings: Timings,
    val cover: String?, val particles: Particles?, val controls: List<String> = emptyList(),
) : Playable {
    override fun toString() = name
}

fun AssetManager.text(path: String) = open(path).bufferedReader().use { it.readText() }

fun loadEffects(assets: AssetManager): List<Effect> {
    val ids = JSONArray(assets.text("effects/index.json"))
    return (0 until ids.length()).map { i ->
        val o = JSONObject(assets.text("effects/${ids.getString(i)}.json"))
        val t = o.getJSONObject("timings")
        val p = o.optJSONObject("particles")
        Effect(
            o.getString("id"), o.getString("name"), o.getString("gesture"), o.getString("coverage"),
            Timings(t.getDouble("chargeMs"), t.getDouble("coverMs"), t.getDouble("holdMs"), t.getDouble("revealMs")),
            if (o.has("cover")) o.getString("cover") else null,
            p?.let { Particles(it.getString("vert"), it.getString("frag"), it.getString("mesh"), it.getInt("count"), it.optInt("minCount", 1), it.getString("blend") == "add") },
            o.optJSONArray("controls")?.let { a -> (0 until a.length()).map { a.getString(it) } } ?: emptyList(),
        )
    }
}

fun loadGestures(assets: AssetManager): Map<String, GestureDef> {
    val all = JSONArray(assets.text("effects/gestures.json"))
    return (0 until all.length()).map { all.getJSONObject(it) }.associate { o ->
        val id = o.getString("id")
        fun optional(name: String) = if (o.has(name)) o.getString(name) else null
        id to GestureDef(
            id, o.getString("title"), o.getString("how"), o.getString("fingers"), o.getString("dir"),
            o.optBoolean("spread"), o.optBoolean("pinch"), o.optBoolean("two"), optional("move"), optional("from"),
        )
    }
}
