import { FilesetResolver, HandLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import type { Hand } from '@vanishar/vfx-core';
import type { Mask } from './renderer';

const REMOTE = 'https://storage.googleapis.com/mediapipe-models/';
const SEGMENTER = 'image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const HANDS = 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/** The copy bundled at build time works offline; otherwise fetch from Google. */
async function model(path: string): Promise<string> {
  const local = new URL(`models/${path.split('/').pop()}`, document.baseURI).href;
  try {
    const r = await fetch(local, { method: 'HEAD' });
    if (r.ok && !r.headers.get('content-type')?.includes('text/html')) return local;
  } catch { /* offline and not bundled */ }
  return REMOTE + path;
}

const files = () => FilesetResolver.forVisionTasks(new URL('wasm', document.baseURI).href);
async function gpuThenCpu<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try { return await make('GPU'); } catch { return make('CPU'); }
}

export class Segmenter {
  private constructor(private task: ImageSegmenter) {}

  static async create(): Promise<Segmenter> {
    const [fs, path] = [await files(), await model(SEGMENTER)];
    return new Segmenter(await gpuThenCpu((delegate) => ImageSegmenter.createFromOptions(fs, {
      baseOptions: { modelAssetPath: path, delegate },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
    })));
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

export class Hands {
  private constructor(private task: HandLandmarker) {}

  static async create(): Promise<Hands> {
    const [fs, path] = [await files(), await model(HANDS)];
    return new Hands(await gpuThenCpu((delegate) => HandLandmarker.createFromOptions(fs, {
      baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', numHands: 2,
    })));
  }

  run(video: HTMLVideoElement, now: number): Hand[] {
    return this.task.detectForVideo(video, now).landmarks;
  }
}
