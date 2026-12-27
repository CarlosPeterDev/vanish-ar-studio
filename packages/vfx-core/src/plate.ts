/** Clean-plate maths on small RGBA buffers. `mask` is one byte per pixel, 255 = person. */

export function personFraction(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] > 127) n++;
  return mask.length ? n / mask.length : 0;
}

/**
 * Per-channel gain that matches the plate's lighting to the live picture. It takes the median ratio,
 * so a person or a moving object covering less than half of the picture does not pull it.
 */
export function lightingGain(live: Uint8ClampedArray, plate: Uint8ClampedArray, mask: Uint8Array): [number, number, number] {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 25) continue;
    for (let c = 0; c < 3; c++) hist[c][Math.min(255, Math.round(((live[i * 4 + c] + 1) / (plate[i * 4 + c] + 1)) * 100))]++;
    n++;
  }
  if (n < mask.length * 0.1) return [1, 1, 1];
  return hist.map((h) => {
    let seen = 0, bin = 0;
    while (bin < 255 && (seen += h[bin]) * 2 < n) bin++;
    return Math.min(1.35, Math.max(0.75, bin / 100));
  }) as [number, number, number];
}

/** 0..1 share of background pixels that no longer match the plate after lighting correction. */
export function sceneMismatch(live: Uint8ClampedArray, plate: Uint8ClampedArray, mask: Uint8Array): number {
  const g = lightingGain(live, plate, mask);
  let bad = 0, n = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 25) continue;
    let d = 0;
    for (let c = 0; c < 3; c++) d += Math.abs(live[i * 4 + c] - plate[i * 4 + c] * g[c]);
    if (d > 75) bad++;
    n++;
  }
  return n ? bad / n : 0;
}

/** One picture of the room. `mask` marks pixels that are not room (255 = person), or is null if unknown. */
export interface Photo { rgba: Uint8ClampedArray; mask: Uint8Array | null }
export interface Plate {
  rgba: Uint8ClampedArray;
  /** 255 where no picture showed the room, so it was filled from the surroundings. */
  missing: Uint8Array;
  /** 0..1 share of the picture that is real room. */
  clean: number;
}

/** Grows a person mask by `r` pixels, so hair and soft edges are not copied into the room. */
export function growMask(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const pass = (src: Uint8Array, len: number, lines: number, step: number, line: number) => {
    const out = new Uint8Array(src.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => l * line + i * step;
      let last = -Infinity;
      for (let i = 0; i < len; i++) { if (src[at(i)] > 100) last = i; if (i - last <= r) out[at(i)] = 255; }
      last = Infinity;
      for (let i = len - 1; i >= 0; i--) { if (src[at(i)] > 100) last = i; if (last - i <= r) out[at(i)] = 255; }
    }
    return out;
  };
  return pass(pass(mask, w, h, 1, w), h, w, w, 1);
}

const median = (v: number[], n: number) => {
  for (let i = 1; i < n; i++) {
    const x = v[i];
    let j = i - 1;
    for (; j >= 0 && v[j] > x; j--) v[j + 1] = v[j];
    v[j + 1] = x;
  }
  return n & 1 ? v[n >> 1] : (v[n / 2 - 1] + v[n / 2]) / 2;
};

/** A burst from one moment becomes one quiet picture: per-pixel median, and every person seen in any frame. */
export function stackBurst(frames: Photo[]): Photo {
  const n = frames.length, rgba = new Uint8ClampedArray(frames[0].rgba.length), v = new Array<number>(n);
  for (let i = 0; i < rgba.length; i++) {
    if ((i & 3) === 3) { rgba[i] = 255; continue; }
    for (let k = 0; k < n; k++) v[k] = frames[k].rgba[i];
    rgba[i] = median(v, n);
  }
  let mask: Uint8Array | null = null;
  for (const f of frames) {
    if (!f.mask) continue;
    mask ??= new Uint8Array(f.mask.length);
    for (let i = 0; i < mask.length; i++) if (f.mask[i] > mask[i]) mask[i] = f.mask[i];
  }
  return { rgba, mask };
}

/**
 * Combines several pictures into one empty room. Each pixel comes only from pictures where no person stood
 * there, so someone can stay in the frame and simply stand somewhere else in the next picture.
 */
export function buildPlate(photos: Photo[], w: number, h: number, grow = Math.round(h * 0.025)): Plate {
  const n = photos.length, size = w * h;
  const masks = photos.map((p) => (p.mask ? growMask(p.mask, w, h, grow) : null));
  const empty = new Uint8Array(size);
  // Match every picture's exposure to the first one.
  const gains = photos.map((p, k) => {
    if (!k) return [1, 1, 1];
    const both = Uint8Array.from(empty, (_, i) => Math.max(masks[0]?.[i] ?? 0, masks[k]?.[i] ?? 0));
    return lightingGain(photos[0].rgba, p.rgba, both);
  });
  const rgba = new Uint8ClampedArray(size * 4), missing = new Uint8Array(size);
  const v = [new Array<number>(n), new Array<number>(n), new Array<number>(n)], m = new Array<number>(n);
  let holes = 0;
  for (let i = 0; i < size; i++) {
    let count = 0;
    for (let k = 0; k < n; k++) {
      if (masks[k]?.[i]) continue;
      for (let c = 0; c < 3; c++) v[c][count] = photos[k].rgba[i * 4 + c] * gains[k][c];
      count++;
    }
    rgba[i * 4 + 3] = 255;
    if (!count) { missing[i] = 255; holes++; continue; }
    const mid = [0, 1, 2].map((c) => { for (let k = 0; k < count; k++) m[k] = v[c][k]; return median(m, count); });
    // Average the pictures that agree, which drops whatever only one of them saw.
    let r = 0, g = 0, b = 0, agree = 0;
    for (let k = 0; k < count; k++) {
      if (Math.abs(v[0][k] - mid[0]) + Math.abs(v[1][k] - mid[1]) + Math.abs(v[2][k] - mid[2]) > 45) continue;
      r += v[0][k]; g += v[1][k]; b += v[2][k]; agree++;
    }
    rgba[i * 4] = agree ? r / agree : mid[0];
    rgba[i * 4 + 1] = agree ? g / agree : mid[1];
    rgba[i * 4 + 2] = agree ? b / agree : mid[2];
  }
  if (holes && holes < size) fill(rgba, missing, w, h);
  return { rgba, missing, clean: 1 - holes / size };
}

/** Fills holes from the nearest real pixel in each of the four directions, the nearer counting more. */
function fill(rgba: Uint8ClampedArray, missing: Uint8Array, w: number, h: number) {
  const sum = new Float32Array(w * h * 3), weight = new Float32Array(w * h);
  const sweep = (lines: number, len: number, start: (l: number) => number, step: number) => {
    for (let l = 0; l < lines; l++) {
      let from = -1, d = 0;
      for (let k = 0; k < len; k++) {
        const i = start(l) + k * step;
        if (!missing[i]) { from = i; d = 0; continue; }
        if (from < 0) continue;
        const wt = 1 / (++d * d);
        for (let c = 0; c < 3; c++) sum[i * 3 + c] += rgba[from * 4 + c] * wt;
        weight[i] += wt;
      }
    }
  };
  sweep(h, w, (y) => y * w, 1);
  sweep(h, w, (y) => y * w + w - 1, -1);
  sweep(w, h, (x) => x, w);
  sweep(w, h, (x) => (h - 1) * w + x, -w);
  for (let i = 0; i < w * h; i++) if (missing[i] && weight[i]) for (let c = 0; c < 3; c++) rgba[i * 4 + c] = sum[i * 3 + c] / weight[i];
}
