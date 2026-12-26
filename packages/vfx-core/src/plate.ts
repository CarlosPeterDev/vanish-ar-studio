/** Clean-plate maths on small RGBA buffers. `mask` is one byte per pixel, 255 = person. */

export function personFraction(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] > 127) n++;
  return mask.length ? n / mask.length : 0;
}

/** Per-channel gain that matches the plate's lighting to the live background. */
export function lightingGain(live: Uint8ClampedArray, plate: Uint8ClampedArray, mask: Uint8Array): [number, number, number] {
  const l = [0, 0, 0], p = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 25) continue;
    for (let c = 0; c < 3; c++) { l[c] += live[i * 4 + c]; p[c] += plate[i * 4 + c]; }
    n++;
  }
  if (n < mask.length * 0.1) return [1, 1, 1];
  return [0, 1, 2].map((c) => Math.min(1.35, Math.max(0.75, (l[c] + 1) / (p[c] + 1)))) as [number, number, number];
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
