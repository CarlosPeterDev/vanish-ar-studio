package com.carlospeter.vanishar.core

/** particles: share of each effect's count. inferEvery: camera frames per tracking run. */
enum class Tier(val particles: Float, val inferEvery: Int) { PERFORMANCE(0.75f, 3), BALANCED(0.9f, 2), HIGH(1f, 1), ULTRA(1.4f, 1) }

/** Moves one tier at a time, down quickly when frames are slow and up only after a long good run. Never picks Ultra. */
class Governor(@Volatile var tier: Tier = Tier.BALANCED) {
    private var slow = 0.0
    private var fast = 0.0
    /** Set when the person chose a tier. */
    @Volatile var fixed: Tier? = null
    val current: Tier get() = fixed ?: tier

    fun frame(ms: Double): Tier {
        when {
            ms > 40 -> { slow += ms; fast = 0.0 }
            ms < 20 -> { fast += ms; slow = 0.0 }
            else -> { slow = 0.0; fast = 0.0 }
        }
        val i = tier.ordinal
        if (slow > 800 && i > 0) { tier = Tier.entries[i - 1]; slow = 0.0 }
        if (fast > 6000 && i < Tier.HIGH.ordinal) { tier = Tier.entries[i + 1]; fast = 0.0 }
        return tier
    }
}
