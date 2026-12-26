package com.carlospeter.vanishar.core

/** Clean-plate maths on small ARGB pixel arrays. `mask` is one byte per pixel, 255 = person. */
object Plate {
    fun personFraction(mask: ByteArray): Double =
        if (mask.isEmpty()) 0.0 else mask.count { (it.toInt() and 255) > 127 }.toDouble() / mask.size

    private fun channel(argb: Int, c: Int) = (argb shr (16 - 8 * c)) and 255

    /** Per-channel gain that matches the plate's lighting to the live background. */
    fun lightingGain(live: IntArray, plate: IntArray, mask: ByteArray): FloatArray {
        val l = DoubleArray(3)
        val p = DoubleArray(3)
        var n = 0
        for (i in mask.indices) {
            if ((mask[i].toInt() and 255) > 25) continue
            for (c in 0..2) { l[c] += channel(live[i], c).toDouble(); p[c] += channel(plate[i], c).toDouble() }
            n++
        }
        if (n < mask.size * 0.1) return floatArrayOf(1f, 1f, 1f)
        return FloatArray(3) { ((l[it] + 1) / (p[it] + 1)).coerceIn(0.75, 1.35).toFloat() }
    }

    /** 0..1 share of background pixels that no longer match the plate after lighting correction. */
    fun sceneMismatch(live: IntArray, plate: IntArray, mask: ByteArray): Double {
        val g = lightingGain(live, plate, mask)
        var bad = 0
        var n = 0
        for (i in mask.indices) {
            if ((mask[i].toInt() and 255) > 25) continue
            var d = 0f
            for (c in 0..2) d += kotlin.math.abs(channel(live[i], c) - channel(plate[i], c) * g[c])
            if (d > 75) bad++
            n++
        }
        return if (n == 0) 0.0 else bad.toDouble() / n
    }
}
