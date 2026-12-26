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
        assertEquals(Tier.ULTRA_LITE, g.tier)
    }
}
