import { TransitionMachine, lightingGain, personFraction, sceneMismatch, validateManifest, type EffectManifest } from '@vanishar/vfx-core';
import batsJson from '../../../packages/vfx-core/effects/bats.json';
import instantJson from '../../../packages/vfx-core/effects/instant.json';
import { Renderer, type Mask } from './renderer';
import { Segmenter } from './segmentation';
import { demoScene } from './demo';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const effects = [batsJson, instantJson].map(validateManifest);
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('canvas');
const stage = $<HTMLDivElement>('stage');
const select = $<HTMLSelectElement>('effect');
const status = (text: string) => { $('status').textContent = text; };
for (const e of effects) select.add(new Option(e.name, e.id));

const demo = new URLSearchParams(location.search).has('demo') ? demoScene() : null;
const current = (): EffectManifest => effects.find((e) => e.id === select.value)!;
const machine = new TransitionMachine(current().timings);

const SW = 160, SH = 90;
const small = Object.assign(document.createElement('canvas'), { width: SW, height: SH }).getContext('2d', { willReadFrequently: true })!;
const pixels = (src: CanvasImageSource) => { small.drawImage(src, 0, 0, SW, SH); return small.getImageData(0, 0, SW, SH).data; };
const shrink = (m: Mask) => Uint8Array.from({ length: SW * SH }, (_, i) =>
  m.data[Math.floor((Math.floor(i / SW) / SH) * m.height) * m.width + Math.floor(((i % SW) / SW) * m.width)]);

let renderer: Renderer | null = null;
let segmenter: Segmenter | null = null;
let segmenterLoading: Promise<void> | null = null;
let plate: HTMLCanvasElement | null = null;
let platePixels: Uint8ClampedArray | null = null;
let mask: Mask | null = null;
let gain: [number, number, number] = [1, 1, 1];
let box: [number, number, number, number] = [0.5, 0.6, 0.3, 0.45];
let raf = 0, last = 0, frameNo = 0, warned = false;

function source(): TexImageSource & CanvasImageSource { return demo ? demo.live : video; }

async function ensureSegmenter() {
  if (demo || segmenter) return;
  segmenterLoading ??= Segmenter.create()
    .then((s) => { segmenter = s; })
    .catch((e) => { segmenterLoading = null; throw e; });
  await segmenterLoading;
}

function segment(now: number): Mask | null {
  if (demo) return demo.mask;
  return segmenter?.run(video, now) ?? null;
}

function subjectBox(m: Uint8Array): typeof box | null {
  let x0 = SW, y0 = SH, x1 = -1, y1 = -1;
  for (let i = 0; i < m.length; i++) {
    if (m[i] < 128) continue;
    const x = i % SW, y = (i / SW) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 < 0 ? null : [(x0 + x1) / 2 / SW, (y0 + y1) / 2 / SH, (x1 - x0) / 2 / SW, (y1 - y0) / 2 / SH];
}

function analyse(now: number) {
  const next = segment(now);
  if (!next) return;
  const m = shrink(next);
  const b = subjectBox(m);
  // Keep the last good mask if tracking drops. With none at all, the renderer covers the whole frame.
  if (personFraction(m) > 0.01) mask = next;
  if (b) box = box.map((v, i) => v * 0.5 + b[i] * 0.5) as typeof box;
  if (platePixels) {
    const live = pixels(source());
    gain = lightingGain(live, platePixels, m);
    if (!warned && sceneMismatch(live, platePixels, m) > 0.3) { warned = true; status('The camera or room seems to have changed. Capture the empty room again.'); }
  }
}

function loop(now: number) {
  const f = machine.tick(last ? now - last : 0);
  last = now;
  $('state').textContent = f.state;
  select.disabled = f.state !== 'IDLE';
  if (f.state === 'IDLE') { stop(); return; }
  stage.classList.add('fx');
  // While vanished only the plate is shown, so inference stops.
  const settled = f.state === 'VANISHED' && f.coverage === 0;
  if (!settled && current().coverage === 'full' && frameNo++ % 2 === 0) analyse(now);
  renderer!.draw({ frame: f, effect: current().id, time: now / 1000, video: source(), mask, gain, box });
  raf = requestAnimationFrame(loop);
}

/** IDLE shows the raw <video>: no inference, no GPU work, no animation frame. */
function stop() {
  cancelAnimationFrame(raf);
  raf = 0; last = 0; mask = null;
  stage.classList.remove('fx');
  select.disabled = false;
}

async function vanish() {
  if (!plate || !renderer) { status('Capture the empty room first.'); return; }
  try {
    if (current().coverage === 'full') await ensureSegmenter();
  } catch (e) {
    console.error(e);
    status('Person tracking could not load. Use Instant Vanish, or check your connection.');
    return;
  }
  if (current().coverage === 'none' && platePixels) gain = lightingGain(pixels(source()), platePixels, new Uint8Array(SW * SH));
  frameNo = 0;
  if (machine.vanish() && !raf) raf = requestAnimationFrame(loop);
}

function restore() {
  frameNo = 0;
  if (machine.frame().state === 'VANISHED') mask = null; // the person may have moved since
  if (machine.restore() && !raf) raf = requestAnimationFrame(loop);
}

async function capture(delay: number) {
  if (machine.frame().state !== 'IDLE' || !renderer) { status('Restore before capturing a new room.'); return; }
  for (let s = delay; s > 0; s--) { status(`Step out of the picture… ${s}`); await new Promise((r) => setTimeout(r, 1000)); }
  const shot = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
  shot.getContext('2d')!.drawImage(demo ? demo.room : video, 0, 0, shot.width, shot.height);
  try {
    await ensureSegmenter();
    const found = demo ? null : segmenter!.run(video, performance.now());
    if (found && personFraction(shrink(found)) > 0.01) { status('Someone is still in the picture. Your previous room photo was kept.'); return; }
  } catch (e) {
    console.error(e);
    status('Could not check for people. Make sure the picture is empty before you accept it.');
  }
  const dialog = $<HTMLDialogElement>('confirm');
  $<HTMLImageElement>('preview').src = shot.toDataURL('image/jpeg', 0.85);
  dialog.returnValue = '';
  dialog.showModal();
  dialog.onclose = () => {
    if (dialog.returnValue !== 'use') { status('Capture discarded.'); return; }
    plate = shot; platePixels = new Uint8ClampedArray(pixels(shot)); warned = false; gain = [1, 1, 1];
    renderer!.setPlate(shot);
    status('Empty room saved. Step back in and press Vanish.');
  };
}

async function start() {
  try {
    if (!demo) {
      video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      await video.play();
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    } else {
      canvas.width = 640; canvas.height = 360;
      video.poster = demo.live.toDataURL();
    }
    stage.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    renderer = new Renderer(canvas);
    status('Camera ready. Capture the empty room.');
  } catch (e) {
    console.error(e);
    status(`Could not start: ${(e as Error).message}`);
  }
}

// A rotated or switched camera makes the saved room photo wrong.
video.addEventListener('resize', () => {
  if (!renderer || (video.videoWidth === canvas.width && video.videoHeight === canvas.height)) return;
  machine.suspend(); stop(); plate = null; platePixels = null;
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  stage.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
  $('state').textContent = 'IDLE';
  status('The camera picture changed shape. Capture the empty room again.');
});

$('capture').onclick = () => capture(0);
$('countdown').onclick = () => capture(5);
$('vanish').onclick = vanish;
$('restore').onclick = restore;
select.onchange = () => {
  if (!machine.setTimings(current().timings)) status('Wait for the effect to finish.');
};
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); machine.suspend(); stop(); renderer = null; status('Graphics were reset. Reload the page.'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { machine.suspend(); last = 0; } });
void start();
