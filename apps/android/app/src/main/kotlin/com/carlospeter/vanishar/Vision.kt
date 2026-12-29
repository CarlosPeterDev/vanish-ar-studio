package com.carlospeter.vanishar

import android.content.Context
import android.graphics.Bitmap
import com.carlospeter.vanishar.core.Hand
import com.carlospeter.vanishar.core.Point
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.framework.image.ByteBufferExtractor
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.vision.imagesegmenter.ImageSegmenter
import java.nio.ByteBuffer
import java.nio.ByteOrder

class Mask(val data: ByteArray, val width: Int, val height: Int)

/**
 * Both models ship inside the app and pictures stay on the device. Use from one thread.
 * CPU only: the GPU delegate can load and then fail on the first frame, and these models are small.
 */
class Vision(private val context: Context) {
    private var time = 0L
    private fun stamp(now: Long): Long { time = maxOf(time + 1, now); return time }

    private var segmenter: ImageSegmenter? = null
    private var landmarker: HandLandmarker? = null
    /** Times a task failed and was thrown away. A MediaPipe task stays broken after any error. */
    @Volatile var errors = 0

    private fun newSegmenter() = ImageSegmenter.createFromOptions(
        context,
        ImageSegmenter.ImageSegmenterOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("models/selfie_segmenter.tflite").setDelegate(Delegate.CPU).build())
            .setRunningMode(RunningMode.VIDEO).setOutputConfidenceMasks(true).setOutputCategoryMask(false).build(),
    )

    private fun newLandmarker() = HandLandmarker.createFromOptions(
        context,
        HandLandmarker.HandLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("models/hand_landmarker.task").setDelegate(Delegate.CPU).build())
            .setRunningMode(RunningMode.VIDEO).setNumHands(2).build(),
    )

    /** Person confidence as bytes, or null if this frame produced no mask. */
    fun segment(image: Bitmap, now: Long): Mask? {
        val task = segmenter ?: newSegmenter().also { segmenter = it }
        try {
            val result = task.segmentForVideo(BitmapImageBuilder(image).build(), stamp(now))
            val mp = result.confidenceMasks().orElse(null)?.firstOrNull() ?: return null
            val floats = ByteBufferExtractor.extract(mp).order(ByteOrder.nativeOrder()).asFloatBuffer()
            val data = ByteArray(mp.width * mp.height) { (floats.get(it) * 255).toInt().toByte() }
            return Mask(data, mp.width, mp.height)
        } catch (e: RuntimeException) {
            errors++
            segmenter = null
            runCatching { task.close() }
            throw e
        }
    }

    fun hands(image: Bitmap, now: Long): List<Hand> {
        val task = landmarker ?: newLandmarker().also { landmarker = it }
        try {
            return task.detectForVideo(BitmapImageBuilder(image).build(), stamp(now)).landmarks()
                .map { hand -> hand.map { Point(it.x(), it.y()) } }
        } catch (e: RuntimeException) {
            errors++
            landmarker = null
            runCatching { task.close() }
            throw e
        }
    }
}

fun ByteArray.direct(): ByteBuffer = ByteBuffer.allocateDirect(size).also { it.put(this); it.rewind() }
