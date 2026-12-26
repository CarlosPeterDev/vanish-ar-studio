import type { Mask } from './renderer';

/** Synthetic room and figure with an exact mask. Used by ?demo and by the render tests. */
export function demoScene(w = 640, h = 360) {
  const make = () => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const room = make(), live = make(), shape = make();
  const r = room.getContext('2d')!;
  r.fillStyle = '#c9b79c'; r.fillRect(0, 0, w, h);
  r.fillStyle = '#7a5c45'; r.fillRect(0, h * 0.72, w, h * 0.28);
  r.fillStyle = '#7fb2d9'; r.fillRect(w * 0.08, h * 0.14, w * 0.2, h * 0.3);
  r.fillStyle = '#3f6b4f'; r.fillRect(w * 0.76, h * 0.45, w * 0.1, h * 0.3);
  const figure = (c: CanvasRenderingContext2D, body: string, head: string) => {
    c.fillStyle = body; c.beginPath(); c.ellipse(w * 0.5, h * 0.82, w * 0.12, h * 0.36, 0, 0, 7); c.fill();
    c.fillStyle = head; c.beginPath(); c.arc(w * 0.5, h * 0.34, h * 0.13, 0, 7); c.fill();
  };
  const l = live.getContext('2d')!;
  l.drawImage(room, 0, 0); figure(l, '#d9342b', '#f0c29a');
  const s = shape.getContext('2d', { willReadFrequently: true })!;
  s.fillStyle = '#000'; s.fillRect(0, 0, w, h); figure(s, '#fff', '#fff');
  const px = s.getImageData(0, 0, w, h).data;
  const mask: Mask = { data: Uint8Array.from({ length: w * h }, (_, i) => px[i * 4]), width: w, height: h };
  return { room, live, mask };
}
