package com.carlospeter.vanishar.core

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.sign

/** Kotlin port of gestures.ts. A hand is MediaPipe's 21 points in image coordinates. */
data class Point(val x: Float, val y: Float)
typealias Hand = List<Point>
enum class Gesture { WAVE, CLAP, CLOSE, OPEN }

/** Where a magic circle sits on a hand: palm centre, palm length in picture heights, and openness 0..1. */
class Palm(val x: Float, val y: Float, val r: Float, val open: Float)

object Hands {
    fun dist(a: Point, b: Point) = hypot(a.x - b.x, a.y - b.y)

    fun extended(h: Hand) = listOf(8 to 6, 12 to 10, 16 to 14, 20 to 18)
        .count { (tip, mid) -> dist(h[tip], h[0]) > dist(h[mid], h[0]) * 1.1f }

    fun isOpenPalm(h: Hand) = extended(h) >= 3

    fun palm(h: Hand, aspect: Float): Palm {
        fun at(i: Int) = Point(h[i].x * aspect, h[i].y)
        val centre = listOf(0, 5, 9, 13, 17)
        val r = dist(at(0), at(9))
        val reach = listOf(8, 12, 16, 20).map { dist(at(0), at(it)) }.average().toFloat() / (if (r > 0) r else 1f)
        return Palm(centre.map { h[it].x }.average().toFloat(), centre.map { h[it].y }.average().toFloat(), r, ((reach - 1f) / 0.8f).coerceIn(0f, 1f))
    }

    /** Erase window from the thumb and index tips of two hands: x0, y0, x1, y1, or null. */
    fun window(hands: List<Hand>): FloatArray? {
        if (hands.size < 2) return null
        val pts = hands.take(2).flatMap { listOf(it[4], it[8]) }
        val box = floatArrayOf(pts.minOf { it.x }, pts.minOf { it.y }, pts.maxOf { it.x }, pts.maxOf { it.y })
        return if (box[2] - box[0] > 0.08f && box[3] - box[1] > 0.05f) box else null
    }
}

class GestureDetector(var sensitivity: Float = 0.5f) {
    private val turns = ArrayList<Long>()
    private var lastX: Float? = null
    private var extreme = 0f
    private var dir = 0f
    private var apartAt: Long? = null
    private var seen: Boolean? = null // true = open hand, false = fist
    private var streak = 0
    private var pose: Boolean? = null
    private var poseAt = 0L

    /** One hand going open -> fist is CLOSE; fist -> open is OPEN. Each pose must hold for two readings. */
    private fun shape(hands: List<Hand>, now: Long): Gesture? {
        val n = hands.singleOrNull()?.let { Hands.extended(it) } ?: -1
        val look = if (n >= 4) true else if (n in 0..1) false else null
        streak = if (look != null && look == seen) streak + 1 else 1
        seen = look
        if (now - poseAt > 1200) pose = null
        if (look == null || streak < 2) return null
        val before = pose
        pose = look
        poseAt = now
        return if (before == true && !look) Gesture.CLOSE else if (before == false && look) Gesture.OPEN else null
    }

    fun update(hands: List<Hand>, now: Long): Gesture? {
        shape(hands, now)?.let { reset(); return it }
        if (hands.size >= 2) {
            val d = Hands.dist(hands[0][9], hands[1][9])
            val apart = apartAt
            if (d > 0.3f) apartAt = now
            else if (d < 0.08f + 0.06f * sensitivity && apart != null && now - apart < 900) { apartAt = null; reset(); return Gesture.CLAP }
        }
        val hand = hands.singleOrNull()?.takeIf { Hands.isOpenPalm(it) }
        if (hand == null) {
            if (hands.isNotEmpty() || (turns.isNotEmpty() && now - turns.last() > 600)) reset()
            return null
        }
        val x = hand[9].x
        val step = 0.09f - 0.05f * sensitivity
        if (lastX == null) { lastX = x; extreme = x; return null }
        if (dir == 0f) {
            if (abs(x - extreme) > step) { dir = sign(x - extreme); extreme = x }
        } else if ((x - extreme) * dir > 0) extreme = x
        else if (abs(x - extreme) > step) { dir = -dir; extreme = x; turns.add(now) }
        turns.removeAll { now - it >= 1300 }
        if (turns.size >= 3) { reset(); return Gesture.WAVE }
        return null
    }

    fun reset() { turns.clear(); lastX = null; dir = 0f }
}
