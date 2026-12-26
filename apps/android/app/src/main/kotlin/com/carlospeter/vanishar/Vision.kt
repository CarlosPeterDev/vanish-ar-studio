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

private fun <T> gpuThenCpu(make: (Delegate) -> T): T = runCatching { make(Delegate.GPU) }.getOrElse { make(Delegate.CPU) }

/** Both models ship inside the app, so nothing is sent anywhere and no network is needed. Use from one thread. */
class Vision(private val context: Context) {
    private var time = 0L
    private fun stamp(now: Long): Long { time = maxOf(time + 1, now); return time }

    private val segmenter by lazy {
        gpuThenCpu { delegate ->
            ImageSegmenter.createFromOptions(
                context,
                ImageSegmenter.ImageSegmenterOptions.builder()
                    .setBaseOptions(BaseOptions.builder().setModelAssetPath("models/selfie_segmenter.tflite").setDelegate(delegate).build())
                    .setRunningMode(RunningMode.VIDEO).setOutputConfidenceMasks(true).setOutputCategoryMask(false).build(),
            )
        }
    }
    private val landmarker by lazy {
        gpuThenCpu { delegate ->
            HandLandmarker.createFromOptions(
                context,
                HandLandmarker.HandLandmarkerOptions.builder()
                    .setBaseOptions(BaseOptions.builder().setModelAssetPath("models/hand_landmarker.task").setDelegate(delegate).build())
                    .setRunningMode(RunningMode.VIDEO).setNumHands(2).build(),
            )
        }
    }

    /** Person confidence as bytes, or null if this frame produced no mask. */
    fun segment(image: Bitmap, now: Long): Mask? {
        val result = segmenter.segmentForVideo(BitmapImageBuilder(image).build(), stamp(now))
        val mp = result.confidenceMasks().orElse(null)?.firstOrNull() ?: return null
        val floats = ByteBufferExtractor.extract(mp).order(ByteOrder.nativeOrder()).asFloatBuffer()
        val data = ByteArray(mp.width * mp.height) { (floats.get(it) * 255).toInt().toByte() }
        return Mask(data, mp.width, mp.height)
    }

    fun hands(image: Bitmap, now: Long): List<Hand> =
        landmarker.detectForVideo(BitmapImageBuilder(image).build(), stamp(now)).landmarks()
            .map { hand -> hand.map { Point(it.x(), it.y()) } }
}

fun ByteArray.direct(): ByteBuffer = ByteBuffer.allocateDirect(size).also { it.put(this); it.rewind() }
