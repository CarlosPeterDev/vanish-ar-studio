package com.carlospeter.vanishar.core

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.sign

/** Kotlin port of gestures.ts. A hand is MediaPipe's 21 points in image coordinates. */
data class Point(val x: Float, val y: Float)
typealias Hand = List<Point>
enum class Gesture { WAVE, CLAP }

object Hands {
    fun dist(a: Point, b: Point) = hypot(a.x - b.x, a.y - b.y)

    fun isOpenPalm(h: Hand) = listOf(8 to 6, 12 to 10, 16 to 14, 20 to 18)
        .count { (tip, mid) -> dist(h[tip], h[0]) > dist(h[mid], h[0]) * 1.1f } >= 3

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

    fun update(hands: List<Hand>, now: Long): Gesture? {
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
