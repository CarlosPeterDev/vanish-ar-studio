import com.carlospeter.vanishar.core.*
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class CoreTest {
    private fun spec(name: String) = JSONObject(File("../../../packages/vfx-core/spec/$name").readText())

    @Test fun stateMachineVectors() {
        val s = spec("state-machine.json")
        val t = s.getJSONObject("timings")
        val vectors = s.getJSONArray("vectors")
        for (i in 0 until vectors.length()) {
            val v = vectors.getJSONObject(i)
            val m = TransitionMachine(Timings(t.getDouble("chargeMs"), t.getDouble("coverMs"), t.getDouble("holdMs"), t.getDouble("revealMs")))
            val steps = v.getJSONArray("steps")
            for (j in 0 until steps.length()) {
                val step: JSONArray = steps.getJSONArray(j)
                when (step.getString(0)) {
                    "vanish" -> m.vanish()
                    "restore" -> m.restore()
                    "tick" -> m.tick(step.getDouble(1))
                    "suspend" -> m.suspend()
                }
            }
            val e = v.getJSONObject("expect")
            val f = m.frame()
            val name = v.getString("name")
            if (e.has("state")) assertEquals(name, e.getString("state"), f.state.name)
            if (e.has("coverage")) assertEquals(name, e.getDouble("coverage"), f.coverage, 1e-6)
            if (e.has("plate")) assertEquals(name, e.getBoolean("plate"), f.plate)
        }
    }

    @Test fun versionVectors() {
        val newer = spec("updates.json").getJSONArray("newer")
        for (i in 0 until newer.length()) {
            val v = newer.getJSONArray(i)
            assertEquals(v.toString(), v.getBoolean(2), Updates.isNewer(v.getString(0), v.getString(1)))
        }
    }

    @Test fun releasesAreFiltered() {
        val base = "https://github.com/CarlosPeterDev/vanish-ar-studio/releases/download"
        fun release(tag: String, pre: Boolean = false, host: String = base) =
            """{"tag_name":"$tag","prerelease":$pre,"body":"notes $tag","assets":[{"name":"a.apk","size":5,"browser_download_url":"$host/$tag/a.apk"},{"name":"SHA256SUMS.txt","browser_download_url":"$host/$tag/SHA256SUMS.txt"}]}"""
        val json = "[${release("v2.1.0")},${release("v2.2.0")},${release("v3.0.0", pre = true)},${release("v9.0.0", host = "https://evil.example")}]"
        val u = Updates.find(json, "2.0.0")!!
        assertEquals("v2.2.0", u.version)
        assertTrue(u.notes.contains("Also new in v2.1.0"))
        assertNull(Updates.find(json, "2.2.0"))
        assertEquals("a".repeat(64), Updates.checksumFor("${"a".repeat(64)}  a.apk\n", "a.apk"))
    }

    @Test fun cooldownAndGovernor() {
        val c = Cooldown()
        assertTrue(c.tryFire(0)); assertFalse(c.tryFire(1499)); assertTrue(c.tryFire(1500))
        val g = Governor()
        repeat(30) { g.frame(50.0) }
        assertEquals(Tier.PERFORMANCE, g.tier)
    }

    private val w = 40
    private val h = 20
    private fun picture(x0: Int, x1: Int, light: Float = 1f): Plate.Photo {
        val argb = IntArray(w * h) {
            val grey = (100 * light).toInt()
            if (it % w in x0 until x1) 0xFFDC1414.toInt() else (255 shl 24) or (grey shl 16) or (grey shl 8) or grey
        }
        return Plate.Photo(argb, ByteArray(w * h) { if (it % w in x0 until x1) -1 else 0 })
    }
    private fun red(c: Int) = (c shr 16) and 255

    @Test fun roomFromPicturesTakenInDifferentPlaces() {
        val room = Plate.buildPlate(listOf(picture(2, 14), picture(24, 36, 1.2f)), w, h, 1)
        assertEquals(1.0, room.clean, 1e-9)
        for (c in room.argb) assertTrue(kotlin.math.abs(red(c) - 100) < 4)
    }

    @Test fun unseenPartsAreReportedAndFilled() {
        val room = Plate.buildPlate(listOf(picture(10, 20)), w, h, 0)
        assertEquals(0.75, room.clean, 1e-9)
        assertTrue(room.missing[15])
        assertEquals(100, red(room.argb[15]))
    }

    private val gestures: List<GestureDef> by lazy {
        val all = JSONArray(File("../../../packages/vfx-core/effects/gestures.json").readText())
        (0 until all.length()).map { all.getJSONObject(it) }.map { o ->
            fun optional(name: String) = if (o.has(name)) o.getString(name) else null
            GestureDef(
                o.getString("id"), o.getString("title"), o.getString("how"), o.getString("fingers"), o.getString("dir"),
                o.optBoolean("spread"), o.optBoolean("pinch"), o.optBoolean("two"), optional("move"), optional("from"),
            )
        }
    }

    /** Acts out a gesture the way a person would and returns what the detector heard. */
    private fun perform(def: GestureDef, aspect: Float = 16f / 9f): List<String> {
        val d = GestureDetector()
        d.aspect = aspect
        val seen = ArrayList<String>()
        var t = 0L
        fun feed(hands: List<Hand>) {
            t += 80
            d.update(hands.map { h -> h.map { Point(it.x / aspect, it.y) } }, t)?.let { seen.add(it) }
        }
        fun at(x: Float, y: Float, fingers: String = def.fingers, left: Boolean = false) =
            poseHand(fingers, def.dir, def.spread, def.pinch, x, y, 0.13f, left)
        fun two(gap: Float) = listOf(at(0.9f - gap / 2, 0.6f, left = true), at(0.9f + gap / 2, 0.6f))
        val move = def.move
        val from = def.from
        when {
            move == "in" -> { repeat(5) { feed(two(0.9f)) }; repeat(3) { feed(two(0.12f)) } }
            move == "out" -> { repeat(5) { feed(two(0.12f)) }; repeat(3) { feed(two(0.9f)) } }
            move == "wave" -> repeat(12) { i -> feed(listOf(at(0.9f + (i / 2 % 2) * 0.22f, 0.6f))) }
            move != null -> {
                val (dx, dy) = mapOf("up" to (0f to -1f), "down" to (0f to 1f), "left" to (1f to 0f), "right" to (-1f to 0f)).getValue(move)
                val x = 0.9f - dx * 0.2f
                val y = 0.6f - dy * 0.2f
                repeat(6) { feed(listOf(at(x, y))) }
                repeat(4) { i -> feed(listOf(at(x + dx * 0.11f * (i + 1), y + dy * 0.11f * (i + 1)))) }
                repeat(5) { feed(listOf(at(x + dx * 0.44f, y + dy * 0.44f))) }
            }
            from != null -> { repeat(6) { feed(listOf(at(0.9f, 0.6f, from))) }; repeat(6) { feed(listOf(at(0.9f, 0.6f))) } }
            else -> repeat(20) { feed(if (def.two) two(0.6f) else listOf(at(0.9f, 0.6f))) }
        }
        return seen
    }

    @Test fun everyGestureIsRecognisedAsItselfOnly() {
        assertTrue(gestures.size >= 30)
        for (def in gestures) {
            assertEquals(def.id, listOf(def.id), perform(def))
            if (def.move == null) assertEquals("${def.id} tall", listOf(def.id), perform(def, 9f / 16f))
        }
    }

    @Test fun aStillOpenHandDoesNothing() {
        assertEquals(emptyList<String>(), perform(GestureDef("", "", "", "11111", "up")))
        assertEquals(listOf("open"), perform(GestureDef("", "", "", "11111", "up", from = "00000")))
    }
}
