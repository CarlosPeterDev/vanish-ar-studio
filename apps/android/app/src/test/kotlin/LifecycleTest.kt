import com.carlospeter.vanishar.core.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File

/** The same behaviour as packages/vfx-core/test/lifecycle.test.ts. */
class LifecycleTest {
    private data class Fx(override val id: String, override val coverage: String = "full") : Playable {
        override val timings = if (coverage == "full") Timings(100.0, 500.0, 100.0, 400.0) else Timings(0.0, 0.0, 0.0, 0.0)
    }

    private class Rig(val fail: Set<String> = emptySet(), val blocked: Set<String> = emptySet()) {
        val log = mutableListOf<String>()
        val life = EffectLifecycle(Fx("portal"), object : EffectLifecycle.Hooks<Fx> {
            override fun prepare(e: Fx) { check(e.id !in fail) { "boom" } }
            override fun blocked(e: Fx) = if (e.id in blocked) "no room" else null
            override fun started(e: Fx, from: Fx?) { log.add("${from?.id ?: "-"}>${e.id}") }
            override fun failed(e: Fx, reason: String) { log.add("fail ${e.id} $reason") }
        })
        fun run(ms: Int) { repeat(ms / 16) { life.tick(16.0) } }
        val state get() = life.machine.frame().state
    }

    @Test fun switchesWithoutStopping() {
        val r = Rig()
        r.life.activate()
        r.run(3000)
        r.life.select(Fx("gold"))
        assertEquals("portal", r.life.effect.id)
        assertEquals(State.RESTORING, r.state)
        r.run(4000)
        assertEquals(State.VANISHED, r.state)
        assertEquals("gold", r.life.effect.id)
        assertEquals(listOf("->portal", "portal>gold"), r.log)
    }

    @Test fun rapidSwitchingEndsOnTheLastChoice() {
        val r = Rig()
        r.life.activate()
        val order = listOf(Fx("gold"), Fx("window", "window"), Fx("magic", "hands"), Fx("shield", "aura"), Fx("water"))
        for (i in 0 until 60) { r.life.select(order[i % order.size]); r.run(48 + (i % 5) * 200) }
        r.life.select(Fx("teleport"))
        r.run(8000)
        assertEquals("teleport", r.life.effect.id)
        assertEquals(State.VANISHED, r.state)
        assertNull(r.life.live)
    }

    @Test fun failureAndBlockingKeepTheRunningEffect() {
        val r = Rig(fail = setOf("gold"), blocked = setOf("water"))
        r.life.activate()
        r.run(3000)
        assertFalse(r.life.select(Fx("gold")))
        assertFalse(r.life.select(Fx("water")))
        r.run(1000)
        assertEquals("portal", r.life.effect.id)
        assertEquals("portal", r.life.choice.id)
        assertEquals(State.VANISHED, r.state)
    }

    @Test fun stopAndReset() {
        val r = Rig()
        r.life.activate()
        r.run(3000)
        assertTrue(r.life.stop())
        r.run(3000)
        assertEquals(State.IDLE, r.state)
        r.life.activate(Fx("shield", "aura"))
        assertEquals("aura", r.life.live)
        r.life.reset()
        assertFalse(r.life.active)
    }

    @Test fun profilesRoundTrip() {
        val p = Profiles()
        p.set("portal", Look().copy(primary = "#ff0000").with("tint", 5f).with("speed", -1f))
        p.save("portal", "Red")
        assertEquals("Red copy", p.duplicate("portal", "Red"))
        assertEquals("Red 2", p.rename("portal", "Red copy", "Red 2"))
        val back = Profiles.parse(p.toJson())
        assertEquals("#ff0000", back.look("portal").primary)
        assertEquals(1f, back.look("portal")["tint"])
        assertEquals(0.4f, back.look("portal")["speed"])
        assertEquals("Red", back.active("portal"))
        back.remove("portal", "Red")
        assertEquals(listOf("Red 2"), back.list("portal"))
        for (bad in listOf(null, "", "{", "[]", """{"looks":{"gold":null}}""")) assertEquals(Look(), Profiles.parse(bad).look("gold"))
    }

    @Test fun shaderWrappingMatchesTheSharedVectors() {
        val v = JSONObject(File("../../../packages/vfx-core/spec/shader-wrap.json").readText())
        val e = v.getJSONObject("expect")
        assertEquals(e.getString("cover"), ShaderWrap.cover(v.getString("common"), v.getString("grade"), v.getString("cover"), false))
        assertEquals(e.getString("overlay"), ShaderWrap.cover(v.getString("common"), v.getString("grade"), v.getString("cover"), true))
        assertEquals(e.getString("particles"), ShaderWrap.particles(v.getString("common"), v.getString("vert")))
        assertEquals(e.getString("sprite"), ShaderWrap.sprite(v.getString("grade"), v.getString("frag")))
    }
}
