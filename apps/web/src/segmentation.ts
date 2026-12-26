import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import type { Mask } from './renderer';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';

export class Segmenter {
  private constructor(private task: ImageSegmenter, readonly delegate: 'GPU' | 'CPU') {}

  static async create(): Promise<Segmenter> {
    const files = await FilesetResolver.forVisionTasks(new URL('wasm', document.baseURI).href);
    const make = (delegate: 'GPU' | 'CPU') => ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
    });
    try { return new Segmenter(await make('GPU'), 'GPU'); }
    catch { return new Segmenter(await make('CPU'), 'CPU'); }
  }

  /** Person confidence as bytes, or null if this frame produced no mask. */
  run(video: HTMLVideoElement, now: number): Mask | null {
    let out: Mask | null = null;
    this.task.segmentForVideo(video, now, (r) => {
      const m = r.confidenceMasks?.[0];
      if (!m) return;
      const f = m.getAsFloat32Array();
      const data = new Uint8Array(f.length);
      for (let i = 0; i < f.length; i++) data[i] = f[i] * 255;
      out = { data, width: m.width, height: m.height };
    });
    return out;
  }
}
