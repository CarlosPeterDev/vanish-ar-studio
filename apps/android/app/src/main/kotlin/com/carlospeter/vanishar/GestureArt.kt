package com.carlospeter.vanishar

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import com.carlospeter.vanishar.core.GestureDef
import com.carlospeter.vanishar.core.Hand
import com.carlospeter.vanishar.core.Point
import com.carlospeter.vanishar.core.poseHand
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

/** The tutorial picture of a gesture: the twin of tutorial.ts, drawn from the shapes the detector is tested with. */
class GestureArt(context: Context) : View(context) {
    var gesture: GestureDef? = null
        set(value) { field = value; invalidate() }

    private val skin = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#F0C9A0"); strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val crease = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#9A6A45"); style = Paint.Style.STROKE; strokeWidth = 0.08f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val gold = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FFC24D"); style = Paint.Style.STROKE; strokeWidth = 0.14f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }

    override fun onDraw(canvas: Canvas) {
        val def = gesture ?: return
        val hands = ArrayList<Pair<Hand, String>>()
        val arrows = ArrayList<Pair<FloatArray, Boolean>>()
        fun add(x: Float, fingers: String = def.fingers, left: Boolean = false) =
            hands.add(poseHand(fingers, def.dir, def.spread, def.pinch && fingers == def.fingers, x, 0f, 1f, left) to fingers)
        fun arrow(x0: Float, y0: Float, x1: Float, y1: Float, both: Boolean = false) = arrows.add(floatArrayOf(x0, y0, x1, y1) to both)
        val from = def.from
        if (from != null) {
            add(-1.7f, from); add(1.7f)
            arrow(-0.45f, -0.7f, 0.75f, -0.7f)
        } else if (def.two) {
            val apart = when (def.move) { "in" -> 2.2f; "out" -> 0.9f; else -> 1.5f }
            add(-apart, left = true); add(apart)
            if (def.move == "in") { arrow(-1.25f, -2.35f, -0.15f, -2.35f); arrow(1.25f, -2.35f, 0.15f, -2.35f) }
            if (def.move == "out") { arrow(-0.15f, -2.35f, -1.25f, -2.35f); arrow(0.15f, -2.35f, 1.25f, -2.35f) }
        } else {
            add(0f)
            when (def.move) {
                "up" -> arrow(1.55f, 0f, 1.55f, -2f)
                "down" -> arrow(1.55f, -2f, 1.55f, 0f)
                "left" -> arrow(1.1f, -2.35f, -1.1f, -2.35f)
                "right" -> arrow(-1.1f, -2.35f, 1.1f, -2.35f)
                "wave" -> arrow(-1.1f, -2.35f, 1.1f, -2.35f, true)
            }
        }
        val points = hands.flatMap { it.first } + arrows.flatMap { listOf(Point(it.first[0], it.first[1]), Point(it.first[2], it.first[3])) }
        val x0 = points.minOf { it.x } - 0.3f
        val y0 = points.minOf { it.y } - 0.3f
        val w = points.maxOf { it.x } + 0.3f - x0
        val h = points.maxOf { it.y } + 0.3f - y0
        val scale = minOf(width / w, height / h)
        canvas.save()
        canvas.translate((width - w * scale) / 2, (height - h * scale) / 2)
        canvas.scale(scale, scale)
        canvas.translate(-x0, -y0)
        for ((hand, fingers) in hands) drawHand(canvas, hand, fingers)
        for ((a, both) in arrows) drawArrow(canvas, a, both)
        canvas.restore()
    }

    private fun path(hand: Hand, ids: List<Int>) = Path().apply {
        ids.forEachIndexed { i, n -> if (i == 0) moveTo(hand[n].x, hand[n].y) else lineTo(hand[n].x, hand[n].y) }
    }

    private fun drawHand(canvas: Canvas, hand: Hand, fingers: String) {
        val palm = path(hand, listOf(0, 1, 5, 9, 13, 17)).apply { close() }
        skin.style = Paint.Style.FILL_AND_STROKE
        skin.strokeWidth = 0.36f
        canvas.drawPath(palm, skin)
        skin.style = Paint.Style.STROKE
        for (f in 0..4) {
            skin.strokeWidth = if (f > 0) 0.25f else 0.3f
            canvas.drawPath(path(hand, (0..3).map { 1 + f * 4 + it }), skin)
            // A folded finger gets a dark crease where it curls back over the palm.
            if (fingers[f] != '1') canvas.drawPath(path(hand, (1..3).map { 1 + f * 4 + it }), crease)
        }
    }

    private fun drawArrow(canvas: Canvas, a: FloatArray, both: Boolean) {
        val (x0, y0, x1, y1) = a
        canvas.drawLine(x0, y0, x1, y1, gold)
        fun head(x: Float, y: Float, fromX: Float, fromY: Float) {
            val angle = atan2(y - fromY, x - fromX)
            for (d in floatArrayOf(0.6f, -0.6f)) canvas.drawLine(x, y, x - 0.34f * cos(angle + d), y - 0.34f * sin(angle + d), gold)
        }
        head(x1, y1, x0, y0)
        if (both) head(x0, y0, x1, y1)
    }
}
