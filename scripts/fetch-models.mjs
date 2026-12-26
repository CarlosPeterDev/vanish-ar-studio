// Downloads the MediaPipe models so builds work offline. Usage: node scripts/fetch-models.mjs <folder>
import { mkdirSync, writeFileSync } from 'node:fs';
const base = 'https://storage.googleapis.com/mediapipe-models/';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
for (const path of ['image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite', 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task']) {
  const r = await fetch(base + path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  writeFileSync(`${out}/${path.split('/').pop()}`, Buffer.from(await r.arrayBuffer()));
}
