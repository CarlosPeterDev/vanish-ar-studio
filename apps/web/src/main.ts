import {
  Cooldown, GestureDetector, Governor, TIERS, TransitionMachine, handWindow, lightingGain, personFraction, sceneMismatch,
  type EffectManifest, type Frame, type Gesture, type Hand, type Tier,
} from '@vanishar/vfx-core';
import { effects } from './effects';
import { Renderer, type Mask } from './renderer';
import { Hands, Segmenter } from './segmentation';
import { demoScene } from './demo';
import { feedVirtualCamera } from './virtualCamera';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('canvas');
const stage = $<HTMLDivElement>('stage');
const select = $<HTMLSelectElement>('effect');
const quality = $<HTMLSelectElement>('quality');
const gestures = $<HTMLInputElement>('gestures');
const sensitivity = $<HTMLInputElement>('sensitivity');
const status = (text: string) => { $('status').textContent = text; };
for (const e of effects) select.add(new Option(e.name, e.id));
const pref = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const savePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const demo = new URLSearchParams(location.search).has('demo') ? demoScene() : null;
const current = (): EffectManifest => effects.find((e) => e.id === select.value)!;
const machine = new TransitionMachine(current().timings);
const governor = new Governor();
const cooldown = new Cooldown();
const detector = new GestureDetector();

const SW = 160, SH = 90;
const small = Object.assign(document.createElement('canvas'), { width: SW, height: SH }).getContext('2d', { willReadFrequently: true })!;
const pixels = (src: CanvasImageSource) => { small.drawImage(src, 0, 0, SW, SH); return small.getImageData(0, 0, SW, SH).data; };
const shrink = (m: Mask) => Uint8Array.from({ length: SW * SH }, (_, i) =>
  m.data[Math.floor((Math.floor(i / SW) / SH) * m.height) * m.width + Math.floor(((i % SW) / SW) * m.width)]);

let renderer: Renderer | null = null;
let segmenter: Segmenter | null = null;
let tracker: Hands | null = null;
let segmenterLoading: Promise<void> | null = null;
let trackerLoading: Promise<void> | null = null;
let plate: HTMLCanvasElement | null = null;
let platePixels: Uint8ClampedArray | null = null;
let mask: Mask | null = null;
let hands: Hand[] = [];
let gain: [number, number, number] = [1, 1, 1];
let box: [number, number, number, number] = [0.5, 0.6, 0.3, 0.45];
let windowOn = false;
let camSize = [640, 360];
let raf = 0, last = 0, frameNo = 0, warned = false;

const source = (): TexImageSource & CanvasImageSource => (demo ? demo.live : video);
const tier = (): Tier => (quality.value === 'auto' ? governor.tier : (quality.value as Tier));

async function ensureSegmenter() {
  if (demo || segmenter) return;
  segmenterLoading ??= Segmenter.create().then((s) => { segmenter = s; }).catch((e) => { segmenterLoading = null; throw e; });
  await segmenterLoading;
}
async function ensureTracker() {
  if (demo || tracker) return;
  trackerLoading ??= Hands.create().then((t) => { tracker = t; }).catch((e) => { trackerLoading = null; throw e; });
  await trackerLoading;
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
  const next = demo ? demo.mask : segmenter?.run(video, now);
  if (!next) return;
  const m = shrink(next);
  // Keep the last good mask if tracking drops. With none at all, the renderer covers the whole frame.
  if (personFraction(m) > 0.01) {
    const b = subjectBox(m);
    if (b) box = mask ? box.map((v, i) => v * 0.5 + b[i] * 0.5) as typeof box : b;
    if (mask && mask.data.length === next.data.length) for (let i = 0; i < next.data.length; i++) next.data[i] = Math.max(next.data[i], mask.data[i] * 0.55);
    mask = next;
  }
  if (platePixels) {
    const live = pixels(source());
    gain = lightingGain(live, platePixels, m);
    if (!warned && sceneMismatch(live, platePixels, m) > 0.3) { warned = true; status('The camera or room seems to have changed. Capture the empty room again.'); }
  }
}

function handPoints(): [number, number, number, number] {
  const p = hands.slice(0, 2).map((h) => h[9]).sort((a, b) => a.x - b.x);
  return [p[0]?.x ?? -1, p[0]?.y ?? -1, p[1]?.x ?? -1, p[1]?.y ?? -1];
}

function draw(f: Frame, now: number, window_: [number, number, number, number] | null = null) {
  renderer!.draw({
    frame: f, effect: current(), time: now / 1000, video: source(), mask, gain, box,
    hands: handPoints(), window: window_, quality: TIERS[tier()].particles,
  });
}

function loop(now: number) {
  const ms = last ? now - last : 0;
  const f = machine.tick(ms);
  last = now;
  if (ms) governor.frame(ms);
  if (windowOn) {
    if (tracker && frameNo++ % TIERS[tier()].inferEvery === 0) hands = tracker.run(video, now);
    draw({ state: 'VANISHED', coverage: 0, plate: false }, now, demo ? [0.35, 0.2, 0.65, 0.9] : handWindow(hands));
    raf = requestAnimationFrame(loop);
    return;
  }
  $('state').textContent = f.state;
  select.disabled = f.state !== 'IDLE';
  if (f.state === 'IDLE') { stop(); return; }
  stage.classList.add('fx');
  // While vanished only the plate is shown, so segmentation stops.
  const settled = f.state === 'VANISHED' && f.coverage === 0;
  if (!settled && current().coverage === 'full' && frameNo++ % TIERS[tier()].inferEvery === 0) {
    analyse(now);
    if (tracker && current().id === 'portal') hands = tracker.run(video, now);
  }
  draw(f, now);
  raf = requestAnimationFrame(loop);
}

/** IDLE shows the raw <video>: no segmentation, no GPU work, no animation frame. */
function stop() {
  cancelAnimationFrame(raf);
  raf = 0; last = 0; mask = null; hands = []; windowOn = false;
  stage.classList.remove('fx');
  select.disabled = false;
  $('state').textContent = machine.frame().state;
}

async function vanish() {
  if (!plate || !renderer) { status('Capture the empty room first.'); return; }
  const e = current();
  try {
    if (e.coverage === 'full') await ensureSegmenter();
    if (e.coverage === 'window') await ensureTracker();
  } catch (err) {
    console.error(err);
    status('Tracking could not load. Use Instant Vanish, or check your connection.');
    return;
  }
  renderer.prepare(e);
  const scale = TIERS[tier()].scale;
  canvas.width = Math.round(camSize[0] * scale); canvas.height = Math.round(camSize[1] * scale);
  if (e.coverage !== 'full' && platePixels) gain = lightingGain(pixels(source()), platePixels, new Uint8Array(SW * SH));
  frameNo = 0;
  if (e.coverage === 'window') {
    windowOn = true;
    stage.classList.add('fx');
    select.disabled = true;
    $('state').textContent = 'WINDOW';
    status('Hold up both hands. The room shows between them.');
    if (!raf) raf = requestAnimationFrame(loop);
    return;
  }
  if (machine.vanish() && !raf) raf = requestAnimationFrame(loop);
}

function restore() {
  if (windowOn) { stop(); return; }
  frameNo = 0;
  if (machine.frame().state === 'VANISHED') mask = null; // the person may have moved since
  if (machine.restore() && !raf) raf = requestAnimationFrame(loop);
}

function onGesture(g: Gesture) {
  if (!cooldown.tryFire(performance.now())) return;
  const idle = !windowOn && machine.frame().state === 'IDLE';
  if (g === 'clap' && idle) {
    select.value = 'portal';
    machine.setTimings(current().timings);
    void vanish();
  } else if (g === 'wave') void (idle ? vanish() : restore());
}

/** Watches for gestures about ten times a second, only while the box is ticked. */
async function watchGestures() {
  if (!gestures.checked || demo) return;
  try { await ensureTracker(); } catch (e) {
    console.error(e);
    gestures.checked = false;
    status('Hand tracking could not load, so gestures are off.');
    return;
  }
  const tick = () => {
    if (!gestures.checked) return;
    if (!document.hidden && !windowOn && video.readyState >= 2) {
      hands = tracker!.run(video, performance.now());
      detector.sensitivity = +sensitivity.value;
      const g = detector.update(hands, performance.now());
      if (g) onGesture(g);
    }
    window.setTimeout(tick, 100);
  };
  tick();
}

async function capture(delay: number) {
  if (windowOn || machine.frame().state !== 'IDLE' || !renderer) { status('Restore before capturing a new room.'); return; }
  for (let s = delay; s > 0; s--) { status(`Step out of the picture… ${s}`); await new Promise((r) => setTimeout(r, 1000)); }
  const shot = Object.assign(document.createElement('canvas'), { width: camSize[0], height: camSize[1] });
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
      camSize = [video.videoWidth, video.videoHeight];
    } else {
      video.poster = demo.live.toDataURL();
    }
    [canvas.width, canvas.height] = camSize;
    stage.style.aspectRatio = `${camSize[0]} / ${camSize[1]}`;
    renderer = new Renderer(canvas);
    status('Camera ready. Capture the empty room.');
    void watchGestures();
  } catch (e) {
    console.error(e);
    status(`Could not start: ${(e as Error).message}`);
  }
}

// A rotated or switched camera makes the saved room photo wrong.
video.addEventListener('resize', () => {
  if (!renderer || (video.videoWidth === camSize[0] && video.videoHeight === camSize[1])) return;
  machine.suspend(); stop(); plate = null; platePixels = null;
  camSize = [video.videoWidth, video.videoHeight];
  [canvas.width, canvas.height] = camSize;
  stage.style.aspectRatio = `${camSize[0]} / ${camSize[1]}`;
  status('The camera picture changed shape. Capture the empty room again.');
});

$('capture').onclick = () => capture(0);
$('countdown').onclick = () => capture(5);
$('vanish').onclick = vanish;
$('restore').onclick = restore;
select.value = pref('effect') && effects.some((e) => e.id === pref('effect')) ? pref('effect')! : effects[0].id;
machine.setTimings(current().timings);
select.onchange = () => {
  if (!machine.setTimings(current().timings)) status('Wait for the effect to finish.');
  savePref('effect', select.value);
};
quality.value = pref('quality') ?? 'auto';
quality.onchange = () => savePref('quality', quality.value);
gestures.checked = pref('gestures') === '1';
gestures.onchange = () => { savePref('gestures', gestures.checked ? '1' : '0'); void watchGestures(); };
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); machine.suspend(); stop(); renderer = null; status('Graphics were reset. Reload the page.'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { machine.suspend(); last = 0; } });
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('sw.js');
void start();
// While an effect or the hand window runs the canvas is on screen; otherwise the plain camera is.
feedVirtualCamera(() => (stage.classList.contains('fx') ? canvas : source() as HTMLVideoElement));
