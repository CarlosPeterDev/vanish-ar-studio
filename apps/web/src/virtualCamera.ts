/** Desktop only: mirrors what VanishAR shows into the "VanishAR Camera" device, unmirrored, as others see you. */
interface Sink { send(rgba: ArrayBuffer): Promise<boolean> }

/** For diagnostics: null outside the Windows app. */
export let cameraWatched: boolean | null = null;

export function feedVirtualCamera(picture: () => CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number }) {
  const sink = (window as unknown as { vanishCamera?: Sink }).vanishCamera;
  if (!sink) return;
  const W = 1280, H = 720;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!;
  const tick = async () => {
    const started = performance.now();
    let watched = false;
    try {
      const src = picture();
      const w = src.videoWidth || src.width || 0, h = src.videoHeight || src.height || 0;
      if (w && h) {
        const k = Math.min(W / w, H / h);
        c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
        c.drawImage(src, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
        watched = await sink.send(c.getImageData(0, 0, W, H).data.buffer);
        cameraWatched = watched;
      }
    } catch (e) { console.error('virtual camera', e); }
    // Full rate only while an app is watching.
    window.setTimeout(tick, watched ? Math.max(0, 33 - (performance.now() - started)) : 250);
  };
  void tick();
}
