package com.carlospeter.vanishar.core

/** What the lifecycle needs to know about an effect. */
interface Playable {
    val id: String
    val coverage: String
    val timings: Timings
}

fun liveMode(coverage: String): String? = coverage.takeIf { it == "window" || it == "hands" || it == "aura" }

/**
 * Kotlin port of packages/vfx-core/src/lifecycle.ts: the one owner of "which effect is running".
 * Choosing another effect while one runs switches to it; the newest request wins; the camera is never touched.
 * Use from one thread. Preparing is synchronous here (shaders on the GL thread).
 */
class EffectLifecycle<E : Playable>(first: E, private val hooks: Hooks<E>) {
    interface Hooks<E> {
        fun prepare(e: E)
        fun blocked(e: E): String? = null
        fun timings(e: E, restoring: Boolean): Timings? = null
        fun started(e: E, from: E?) {}
        fun failed(e: E, reason: String) {}
    }

    val machine = TransitionMachine(first.timings)
    private var selected = first
    private var running: E? = null
    private var queued: E? = null
    private var previous: E? = null
    var live: String? = null
        private set

    val effect: E get() = running ?: selected
    val choice: E get() = selected
    val active: Boolean get() = live != null || machine.frame().state != State.IDLE
    val switching: Boolean get() = queued != null

    fun select(e: E): Boolean {
        if (!active) { selected = e; return true }
        if (e.id == selected.id) return true
        return activate(e)
    }

    fun activate(e: E = selected): Boolean {
        hooks.blocked(e)?.let { hooks.failed(e, it); return false }
        val before = selected
        selected = e
        queued = null
        try {
            hooks.prepare(e)
        } catch (x: RuntimeException) {
            selected = running ?: before
            hooks.failed(e, x.message ?: x.toString())
            return false
        }
        queued = e
        advance()
        return true
    }

    fun stop(): Boolean {
        queued = null
        running?.let { selected = it }
        if (live != null) { live = null; running = null; return true }
        return restore()
    }

    fun tick(ms: Double): Frame {
        val frame = machine.tick(if (queued != null) ms * 2 else ms)
        if (frame.state == State.IDLE && live == null) {
            if (queued != null) { advance(); return machine.frame() }
            running = null
        }
        return frame
    }

    fun suspend() = machine.suspend()

    fun reset() {
        queued = null
        live = null
        running = null
        machine.reset()
    }

    private fun timingsOf(e: E, restoring: Boolean) = hooks.timings(e, restoring) ?: e.timings

    private fun restore(): Boolean {
        val r = running
        if (r != null && machine.frame().state == State.VANISHED) machine.setTimings(timingsOf(r, true))
        return machine.restore()
    }

    private fun advance() {
        val next = queued ?: return
        if (live != null) {
            if (running?.id == next.id) { queued = null; return }
            previous = running
            live = null
            running = null
        }
        val state = machine.frame().state
        if (state != State.IDLE) {
            if (running?.id == next.id && state != State.RESTORING) { queued = null; return }
            previous = running
            if (state != State.RESTORING) restore()
            return
        }
        queued = null
        val from = previous ?: running?.takeIf { it.id != next.id }
        previous = null
        running = next
        val mode = liveMode(next.coverage)
        if (mode != null) live = mode
        else {
            machine.setTimings(timingsOf(next, false))
            machine.vanish()
        }
        hooks.started(next, from)
    }
}
