package com.carlospeter.vanishar.core

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sign
import kotlin.math.sin

/** Kotlin port of gestures.ts. A hand is MediaPipe's 21 points in image coordinates. */
data class Point(val x: Float, val y: Float)
typealias Hand = List<Point>

/** Where a magic circle sits on a hand: palm centre, palm length in picture heights, and openness 0..1. */
class Palm(val x: Float, val y: Float, val r: Float, val open: Float)

/** One entry of effects/gestures.json. fingers: thumb, index, middle, ring, little; '1' = out. */
data class GestureDef(
    val id: String, val title: String, val how: String, val fingers: String, val dir: String,
    val spread: Boolean = false, val pinch: Boolean = false, val two: Boolean = false,
    val move: String? = null, val from: String? = null,
)

/** The 21 points of a hand in the given shape, wrist at (x, y), y down. Draws the tutorial and tests the detector. */
fun poseHand(fingers: String, dir: String, spread: Boolean, pinch: Boolean, x: Float = 0f, y: Float = 0f, size: Float = 1f, left: Boolean = false): Hand {
    val out = fingers.map { it == '1' }
    val pts = ArrayList<Pair<Double, Double>>()
    fun add(vararg p: Double) { for (i in p.indices step 2) pts.add(p[i] to p[i + 1]) }
    add(0.0, 0.0)
    if (pinch) add(-0.3, -0.25, -0.55, -0.5, -0.62, -0.72, -0.55, -0.9)
    else if (out[0]) add(-0.3, -0.25, -0.6, -0.45, -0.87, -0.6, -1.12, -0.74)
    else add(-0.3, -0.25, -0.4, -0.55, -0.25, -0.7, -0.05, -0.72)
    val bases = listOf(-0.36 to -0.95, -0.08 to -1.0, 0.18 to -0.95, 0.42 to -0.84)
    val lean = if (spread) listOf(-0.3, 0.1, 0.18, 0.3) else listOf(-0.06, 0.0, 0.04, 0.14)
    bases.forEachIndexed { i, (bx, by) ->
        if (i == 0 && pinch) add(bx, by, -0.55, -1.22, -0.62, -1.08, -0.56, -0.92)
        else if (out[i + 1]) for (t in listOf(0.0, 0.38, 0.65, 0.92)) add(bx + sin(lean[i]) * t, by - cos(lean[i]) * t)
        else add(bx, by, bx, by - 0.24, bx, by - 0.04, bx, by + 0.22)
    }
    // Turn the hand so that the part that matters points the way the gesture asks.
    val from = if (fingers == "10000") atan2(-0.29, -0.52) else -Math.PI / 2
    val to = when (dir) { "up" -> -Math.PI / 2; "down" -> Math.PI / 2; else -> 0.0 }
    val c = cos(to - from)
    val s = sin(to - from)
    return pts.map { (px, py) ->
        val rx = px * c - py * s
        val ry = px * s + py * c
        Point((x + (if (left) -rx else rx) * size).toFloat(), (y + ry * size).toFloat())
    }
}

object Hands {
    fun dist(a: Point, b: Point) = hypot(a.x - b.x, a.y - b.y)

    private val fingers = listOf(8 to 6, 12 to 10, 16 to 14, 20 to 18)

    class Shape(val id: String, val open: Boolean, val fist: Boolean)

    /** Names the still shape of one hand. Points must be in square units (x already multiplied by the aspect). */
    fun shape(h: Hand): Shape {
        val size = dist(h[0], h[9]).takeIf { it > 0 } ?: 1f
        val up = fingers.map { (tip, mid) -> dist(h[tip], h[0]) > dist(h[mid], h[0]) * 1.12f }
        val thumb = dist(h[4], h[17]) > dist(h[2], h[17]) * 1.2f && dist(h[4], h[5]) > size * 0.5f
        val code = (listOf(thumb) + up).joinToString("") { if (it) "1" else "0" }
        fun direction(from: Point, to: Point): String {
            val dx = to.x - from.x
            val dy = to.y - from.y
            return if (abs(dx) > abs(dy) * 1.2f) "side" else if (dy < 0) "up" else "down"
        }
        val hand = direction(h[0], h[9])
        val spread = dist(h[8], h[12]) > size * 0.42f
        val id = when {
            dist(h[4], h[8]) < size * 0.28f && up[1] && up[2] && up[3] -> "ok"
            code == "01000" -> "point-" + direction(h[5], h[8])
            code == "01100" -> if (direction(h[5], h[8]) == "down") "peace-down" else if (spread) "peace" else "together"
            code == "10000" -> "thumb-" + direction(h[2], h[4])
            code == "11111" -> if (hand == "up") "" else "palm-$hand"
            else -> mapOf("01110" to "three", "01111" to "four", "01001" to "rock", "11001" to "love", "10001" to "call", "00001" to "pinky", "11000" to "gun", "11100" to "claw")[code] ?: ""
        }
        val count = up.count { it }
        return Shape(id, count == 4 && thumb, count == 0 && !thumb)
    }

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

private val PAIRS = mapOf("gun" to "frame", "point-up" to "two-point", "peace" to "two-peace", "thumb-up" to "two-thumbs", "ok" to "two-ok", "love" to "two-love", "rock" to "two-rock", "three" to "two-three", "call" to "two-call", "pinky" to "two-pinky")

/** A gesture is an id from gestures.json, or "open" (fist -> open palm), which only ever brings you back. */
class GestureDetector(var sensitivity: Float = 0.5f) {
    private val trail = ArrayList<Triple<Long, Float, Float>>()
    private val turns = ArrayList<Long>()
    private var dir = 0f
    private var extreme: Float? = null
    private var held = ""
    private var since = 0L
    private var fired = ""
    private var anchor: Point? = null
    private var openAt: Long? = null
    private var fistAt: Long? = null
    private var apartAt: Long? = null
    private var togetherAt: Long? = null
    private var quietUntil = 0L
    /** Width over height of the camera picture. */
    var aspect = 16f / 9f
    /** True when the picture given to the tracker is not mirrored, so the person's left is towards larger x. */
    var unmirrored = true

    fun update(raw: List<Hand>, now: Long): String? {
        val hands = raw.take(2).map { h -> h.map { Point(it.x * aspect, it.y) } }
        val found = motion(hands, now) ?: pose(hands, now)
        if (found != null) { quietUntil = now + 500; trail.clear(); turns.clear(); extreme = null; dir = 0f }
        return found
    }

    private fun within(t: Long?, now: Long, ms: Long) = t != null && now - t < ms

    private fun motion(hands: List<Hand>, now: Long): String? {
        if (hands.size == 2) {
            trail.clear(); extreme = null
            val d = Hands.dist(hands[0][9], hands[1][9])
            val size = (Hands.dist(hands[0][0], hands[0][9]) + Hands.dist(hands[1][0], hands[1][9])) / 2
            val together = d < size * 1.3f
            val apart = d > size * 3.2f
            // Clap: apart, then quickly together. Pull apart: together for a moment, then quickly apart.
            if (together && within(apartAt, now, 700)) { apartAt = null; togetherAt = null; return "clap" }
            if (apart && within(togetherAt, now, 700)) { togetherAt = null; apartAt = null; return "stretch" }
            if (apart) apartAt = now
            if (together) togetherAt = now
            return null
        }
        if (hands.size != 1) return null
        val s = Hands.shape(hands[0])
        val p = hands[0][9]
        if (s.fist && within(openAt, now, 900)) { openAt = null; fistAt = now; return "close" }
        if (s.open && within(fistAt, now, 1800) && now > quietUntil) { fistAt = null; return "open" }
        if (s.fist) fistAt = now
        if (!(s.open && s.id == "")) { trail.clear(); extreme = null; dir = 0f; return null }
        openAt = now
        if (now < quietUntil) return null

        val step = 0.13f - 0.07f * sensitivity
        val from = extreme
        if (from == null) extreme = p.x
        else if (dir == 0f) { if (abs(p.x - from) > step) { dir = sign(p.x - from); extreme = p.x } }
        else if ((p.x - from) * dir > 0) extreme = p.x
        else if (abs(p.x - from) > step) { dir = -dir; extreme = p.x; turns.add(now) }
        turns.removeAll { now - it >= 1400 }
        if (turns.size >= 3) return "wave"

        trail.add(Triple(now, p.x, p.y))
        trail.removeAll { now - it.first > 420 }
        val first = trail.first()
        // A swipe is a long, straight, one-way stroke that then stops.
        val last = if (trail.size >= 2) trail[trail.size - 2] else null
        val dx = p.x - first.second
        val dy = p.y - first.third
        val far = 0.34f - 0.12f * sensitivity
        if (turns.isEmpty() && last != null && hypot(p.x - last.second, p.y - last.third) < 0.05f && hypot(dx, dy) > far) {
            if (abs(dy) > abs(dx) * 1.8f) return if (dy < 0) "swipe-up" else "swipe-down"
            if (abs(dx) > abs(dy) * 1.8f) return if ((dx > 0) == unmirrored) "swipe-left" else "swipe-right"
        }
        return null
    }

    /** A shape held still. It fires once; change the shape before it can fire again. */
    private fun pose(hands: List<Hand>, now: Long): String? {
        val shapes = hands.map { Hands.shape(it) }
        var id = ""
        if (shapes.size == 1) id = shapes[0].id
        else if (shapes.size == 2) {
            val (a, b) = shapes
            id = when {
                a.fist && b.fist -> "both-fists"
                a.open && b.open && a.id == "" && b.id == "" -> "both-open"
                a.id == b.id -> PAIRS[a.id] ?: ""
                else -> ""
            }
        }
        val place = if (hands.isNotEmpty()) "$id:${hands.size}" else ""
        val moved = hands.isNotEmpty() && anchor?.let { Hands.dist(hands[0][9], it) > 0.07f } == true
        if (place != held || moved) {
            if (place != held) fired = ""
            held = place; since = now; anchor = hands.firstOrNull()?.get(9)
            return null
        }
        val hold = 900 - 500 * sensitivity
        if (id == "" || fired == place || now - since < hold) return null
        fired = place
        return id
    }

    fun reset() { trail.clear(); turns.clear(); extreme = null; dir = 0f; held = ""; fired = "" }
}
