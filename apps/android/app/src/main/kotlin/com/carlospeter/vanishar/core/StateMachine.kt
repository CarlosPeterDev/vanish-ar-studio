package com.carlospeter.vanishar.core

/** Kotlin port of packages/vfx-core/src/stateMachine.ts; spec/state-machine.json checks both. */
enum class State { IDLE, CHARGING, COVERING, VANISHED, RESTORING }
data class Timings(val chargeMs: Double, val coverMs: Double, val holdMs: Double, val revealMs: Double)
data class Frame(val state: State, val coverage: Double, val plate: Boolean)

class TransitionMachine(private var timings: Timings) {
    private enum class Phase { IDLE, CHARGE, COVER, HOLD, REVEAL, VANISHED, RETRACT }
    private var phase = Phase.IDLE
    private var elapsed = 0.0
    private var plate = false
    private var restoring = false
    private var retractFrom = 0.0

    fun setTimings(t: Timings): Boolean {
        if (phase != Phase.IDLE && phase != Phase.VANISHED) return false
        timings = t
        return true
    }

    fun vanish(): Boolean {
        if (phase == Phase.IDLE) { begin(false); return true }
        if (restoring && plate) { retract(); return true }
        return false
    }

    fun restore(): Boolean {
        if (phase == Phase.VANISHED) { begin(true); return true }
        if (!restoring && plate && phase == Phase.REVEAL) { begin(true, coverage()); return true }
        if (!restoring && !plate && phase != Phase.IDLE) { retract(); return true }
        return false
    }

    /** Straight back to idle. Only for unrecoverable drawing errors. */
    fun reset() {
        phase = Phase.IDLE
        elapsed = 0.0
        plate = false
        restoring = false
    }

    /** App hidden or camera lost: settle without ever changing what is beneath. */
    fun suspend() {
        phase = if (plate) Phase.VANISHED else Phase.IDLE
        elapsed = 0.0
        restoring = false
    }

    fun tick(ms: Double): Frame {
        var left = maxOf(0.0, ms)
        while (phase != Phase.IDLE && phase != Phase.VANISHED) {
            val need = duration() - elapsed
            if (left < need) { elapsed += left; break }
            left -= need
            advance()
        }
        return frame()
    }

    fun frame(): Frame {
        val state = when {
            phase == Phase.IDLE -> State.IDLE
            restoring -> State.RESTORING
            phase == Phase.CHARGE -> State.CHARGING
            phase == Phase.COVER || phase == Phase.HOLD || phase == Phase.RETRACT -> State.COVERING
            else -> State.VANISHED
        }
        return Frame(state, coverage(), plate)
    }

    private fun begin(back: Boolean, fromCoverage: Double = 0.0) {
        restoring = back
        phase = if (fromCoverage > 0) Phase.COVER else Phase.CHARGE
        elapsed = fromCoverage * timings.coverMs
        tick(0.0)
    }

    private fun retract() {
        retractFrom = coverage()
        phase = Phase.RETRACT
        elapsed = 0.0
        restoring = false
        tick(0.0)
    }

    private fun duration() = when (phase) {
        Phase.CHARGE -> timings.chargeMs
        Phase.COVER -> timings.coverMs
        Phase.HOLD -> timings.holdMs
        Phase.REVEAL -> timings.revealMs
        Phase.RETRACT -> timings.revealMs * retractFrom
        else -> 0.0
    }

    private fun advance() {
        elapsed = 0.0
        when (phase) {
            Phase.CHARGE -> phase = Phase.COVER
            Phase.COVER -> phase = Phase.HOLD
            Phase.HOLD -> { plate = !restoring; phase = Phase.REVEAL }
            Phase.REVEAL, Phase.RETRACT -> { phase = if (plate) Phase.VANISHED else Phase.IDLE; restoring = false }
            else -> {}
        }
    }

    private fun coverage(): Double {
        val d = duration()
        val p = if (d > 0) minOf(1.0, elapsed / d) else 1.0
        return when (phase) {
            Phase.COVER -> p
            Phase.HOLD -> 1.0
            Phase.REVEAL -> 1 - p
            Phase.RETRACT -> retractFrom * (1 - p)
            else -> 0.0
        }
    }
}

class Cooldown(private val ms: Long = 1500) {
    private var last: Long? = null
    fun tryFire(now: Long): Boolean {
        last?.let { if (now - it < ms) return false }
        last = now
        return true
    }
}
