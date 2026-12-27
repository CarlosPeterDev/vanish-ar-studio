package com.carlospeter.vanishar.core

import kotlin.math.abs
import kotlin.math.roundToInt

/** Clean-plate maths on small ARGB pixel arrays. `mask` is one byte per pixel, 255 = person. */
object Plate {
    fun personFraction(mask: ByteArray): Double =
        if (mask.isEmpty()) 0.0 else mask.count { (it.toInt() and 255) > 127 }.toDouble() / mask.size

    private fun channel(argb: Int, c: Int) = (argb shr (16 - 8 * c)) and 255

    /**
     * Per-channel gain that matches the plate's lighting to the live picture. It takes the median ratio,
     * so a person or a moving object covering less than half of the picture does not pull it.
     */
    fun lightingGain(live: IntArray, plate: IntArray, mask: ByteArray): FloatArray {
        val hist = Array(3) { IntArray(256) }
        var n = 0
        for (i in mask.indices) {
            if ((mask[i].toInt() and 255) > 25) continue
            for (c in 0..2) hist[c][minOf(255, ((channel(live[i], c) + 1f) / (channel(plate[i], c) + 1f) * 100).roundToInt())]++
            n++
        }
        if (n < mask.size * 0.1) return floatArrayOf(1f, 1f, 1f)
        return FloatArray(3) {
            var seen = 0
            var bin = 0
            while (bin < 255) {
                seen += hist[it][bin]
                if (seen * 2 >= n) break
                bin++
            }
            (bin / 100f).coerceIn(0.75f, 1.35f)
        }
    }

    /** 0..1 share of background pixels that no longer match the plate after lighting correction. */
    fun sceneMismatch(live: IntArray, plate: IntArray, mask: ByteArray): Double {
        val g = lightingGain(live, plate, mask)
        var bad = 0
        var n = 0
        for (i in mask.indices) {
            if ((mask[i].toInt() and 255) > 25) continue
            var d = 0f
            for (c in 0..2) d += abs(channel(live[i], c) - channel(plate[i], c) * g[c])
            if (d > 75) bad++
            n++
        }
        return if (n == 0) 0.0 else bad.toDouble() / n
    }

    /** One picture of the room. `mask` marks pixels that are not room (255 = person), or is null if unknown. */
    class Photo(val argb: IntArray, val mask: ByteArray?)

    /** `missing` marks pixels no picture showed (filled from around); `clean` is the share that is real room. */
    class Room(val argb: IntArray, val missing: BooleanArray, val clean: Double)

    /** Grows a person mask by `r` pixels, so hair and soft edges are not copied into the room. */
    fun growMask(mask: ByteArray, w: Int, h: Int, r: Int): ByteArray {
        fun pass(src: ByteArray, len: Int, lines: Int, step: Int, line: Int): ByteArray {
            val out = ByteArray(src.size)
            for (l in 0 until lines) {
                var last = -1_000_000
                for (i in 0 until len) {
                    val at = l * line + i * step
                    if ((src[at].toInt() and 255) > 100) last = i
                    if (i - last <= r) out[at] = -1
                }
                last = 1_000_000
                for (i in len - 1 downTo 0) {
                    val at = l * line + i * step
                    if ((src[at].toInt() and 255) > 100) last = i
                    if (last - i <= r) out[at] = -1
                }
            }
            return out
        }
        return pass(pass(mask, w, h, 1, w), h, w, w, 1)
    }

    private fun median(v: IntArray, n: Int): Int {
        for (i in 1 until n) {
            val x = v[i]
            var j = i - 1
            while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j-- }
            v[j + 1] = x
        }
        return if (n % 2 == 1) v[n / 2] else (v[n / 2 - 1] + v[n / 2]) / 2
    }

    private fun argb(r: Int, g: Int, b: Int) = (255 shl 24) or (r shl 16) or (g shl 8) or b

    /** A burst from one moment becomes one quiet picture: per-pixel median, and every person seen in any frame. */
    fun stackBurst(frames: List<Photo>): Photo {
        val n = frames.size
        val v = IntArray(n)
        val out = IntArray(frames[0].argb.size) { i ->
            var colour = 0
            for (c in 0..2) {
                for (k in 0 until n) v[k] = channel(frames[k].argb[i], c)
                colour = (colour shl 8) or median(v, n)
            }
            colour or (255 shl 24)
        }
        var mask: ByteArray? = null
        for (f in frames) {
            val m = f.mask ?: continue
            val all = mask ?: ByteArray(m.size).also { mask = it }
            for (i in all.indices) if ((m[i].toInt() and 255) > (all[i].toInt() and 255)) all[i] = m[i]
        }
        return Photo(out, mask)
    }

    /**
     * Combines several pictures into one empty room. Each pixel comes only from pictures where no person stood
     * there, so someone can stay in the frame and simply stand somewhere else in the next picture.
     */
    fun buildPlate(photos: List<Photo>, w: Int, h: Int, grow: Int = (h * 0.025).roundToInt()): Room {
        val n = photos.size
        val size = w * h
        val masks = photos.map { p -> p.mask?.let { growMask(it, w, h, grow) } }
        // Match every picture's exposure to the first one.
        val gains = photos.mapIndexed { k, p ->
            if (k == 0) return@mapIndexed floatArrayOf(1f, 1f, 1f)
            val both = ByteArray(size) { i -> if ((masks[0]?.get(i)?.toInt() ?: 0) != 0 || (masks[k]?.get(i)?.toInt() ?: 0) != 0) -1 else 0 }
            lightingGain(photos[0].argb, p.argb, both)
        }
        val out = IntArray(size)
        val missing = BooleanArray(size)
        val v = Array(3) { IntArray(n) }
        val sorted = IntArray(n)
        val mid = IntArray(3)
        var holes = 0
        for (i in 0 until size) {
            var count = 0
            for (k in 0 until n) {
                if ((masks[k]?.get(i)?.toInt() ?: 0) != 0) continue
                for (c in 0..2) v[c][count] = minOf(255, (channel(photos[k].argb[i], c) * gains[k][c]).roundToInt())
                count++
            }
            if (count == 0) { missing[i] = true; holes++; out[i] = argb(0, 0, 0); continue }
            for (c in 0..2) { v[c].copyInto(sorted, 0, 0, count); mid[c] = median(sorted, count) }
            // Average the pictures that agree, which drops whatever only one of them saw.
            var r = 0
            var g = 0
            var b = 0
            var agree = 0
            for (k in 0 until count) {
                if (abs(v[0][k] - mid[0]) + abs(v[1][k] - mid[1]) + abs(v[2][k] - mid[2]) > 45) continue
                r += v[0][k]; g += v[1][k]; b += v[2][k]; agree++
            }
            out[i] = if (agree == 0) argb(mid[0], mid[1], mid[2]) else argb(r / agree, g / agree, b / agree)
        }
        if (holes in 1 until size) fill(out, missing, w, h)
        return Room(out, missing, 1.0 - holes.toDouble() / size)
    }

    /** Fills holes from the nearest real pixel in each of the four directions, the nearer counting more. */
    private fun fill(out: IntArray, missing: BooleanArray, w: Int, h: Int) {
        val sum = FloatArray(w * h * 3)
        val weight = FloatArray(w * h)
        fun sweep(lines: Int, len: Int, start: (Int) -> Int, step: Int) {
            for (l in 0 until lines) {
                var from = -1
                var d = 0
                for (k in 0 until len) {
                    val i = start(l) + k * step
                    if (!missing[i]) { from = i; d = 0; continue }
                    if (from < 0) continue
                    d++
                    val wt = 1f / (d.toFloat() * d)
                    for (c in 0..2) sum[i * 3 + c] += channel(out[from], c) * wt
                    weight[i] += wt
                }
            }
        }
        sweep(h, w, { it * w }, 1)
        sweep(h, w, { it * w + w - 1 }, -1)
        sweep(w, h, { it }, w)
        sweep(w, h, { (h - 1) * w + it }, -w)
        for (i in 0 until w * h) if (missing[i] && weight[i] > 0) {
            out[i] = argb((sum[i * 3] / weight[i]).roundToInt(), (sum[i * 3 + 1] / weight[i]).roundToInt(), (sum[i * 3 + 2] / weight[i]).roundToInt())
        }
    }
}
