import {
  Cooldown, GestureDetector, Governor, TIERS, TransitionMachine, buildPlate, gestureSvg, handWindow, lightingGain, palm, personFraction, sceneMismatch, stackBurst,
  type EffectManifest, type Frame, type Gesture, type Hand, type Photo, type Tier,
} from '@vanishar/vfx-core';
import { effects, gestureOf } from './effects';
import { Renderer, type Mask } from './renderer';
import { Hands, Segmenter } from './segmentation';
import { demoScene } from './demo';
import { feedVirtualCamera } from './virtualCamera';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('canvas');
const stage = $<HTMLDivElement>('stage');
const picker = $<HTMLDivElement>('effect');
const quality = $<HTMLSelectElement>('quality');
const gestures = $<HTMLInputElement>('gestures');
const sensitivity = $<HTMLInputElement>('sensitivity');
const status = (text: string) => { $('status').textContent = text; };
const ICONS: Record<string, string> = {
  instant: '⚡', gold: '✨', cloak: '🧥', bats: '🦇', water: '💧', freeze: '🧊', shatter: '🪞', portal: '🌀', dust: '💨', sand: '🏜️',
  embers: '🎇', smoke: '🌫️', lightning: '🌩️', glitch: '📺', hologram: '📡', ghost: '👻', melt: '🫠', ripple: '🌊', slices: '🔪',
  beam: '🛸', ink: '🖋️', pixels: '👾', void: '🕳️', bubbles: '🫧', petals: '🌹', butterflies: '🦋', window: '🪟', magic: '🛡️',
  fireball: '🔥', electric: '🔌', orb: '🔮', frost: '❄️', galaxy: '🌌', fairy: '🧚',
};
const pref = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const savePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const demo = new URLSearchParams(location.search).has('demo') ? demoScene() : null;
let chosen = effects[0].id;
const current = (): EffectManifest => effects.find((e) => e.id === chosen)!;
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
/** The live overlays (hand window, hand magic) run outside the vanish timeline. */
let live: 'window' | 'hands' | null = null;
let liveWindow: [number, number, number, number] | null = null;
let windowSeen = 0, magicLevel = 0, handsSeen = 0, gainAt = 0, capturing = false;
let smoothHands: Hand[] = [];
let camSize = [640, 360];
let raf = 0, last = 0, frameNo = 0, warned = false, watching = false;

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

/** Keeps the saved room matched to the light while the person is not being tracked. */
function followLight(now: number) {
  if (!platePixels || now - gainAt < 500) return;
  gainAt = now;
  const next = lightingGain(pixels(source()), platePixels, new Uint8Array(SW * SH));
  gain = gain.map((g, i) => g * 0.6 + next[i] * 0.4) as typeof gain;
}

/** Finds the hands and eases them towards where they are now, so overlays do not jitter. */
function trackHands(now: number) {
  if (!tracker || frameNo++ % TIERS[tier()].inferEvery !== 0) return;
  const found = tracker.run(video, now).slice(0, 2).sort((a, b) => a[9].x - b[9].x);
  if (found.length) handsSeen = now;
  else if (now - handsSeen < 250) return; // a dropped frame should not blink the effect
  smoothHands = found.length === smoothHands.length
    ? found.map((h, k) => h.map((p, i) => ({ x: smoothHands[k][i].x * 0.35 + p.x * 0.65, y: smoothHands[k][i].y * 0.35 + p.y * 0.65 })))
    : found;
}

function magic(ms: number) {
  const count = smoothHands.length;
  magicLevel = count ? Math.min(1, magicLevel + ms / 220) : 0;
  const landmarks = new Float32Array(84), palms = new Float32Array(8);
  smoothHands.forEach((h, k) => {
    h.forEach((p, i) => landmarks.set([p.x, p.y], k * 42 + i * 2));
    const at = palm(h, camSize[0] / camSize[1]);
    palms.set([at.x, at.y, at.r, at.open], k * 4);
  });
  return { landmarks, palms, count, level: magicLevel };
}

function liveFrame(now: number, ms: number) {
  trackHands(now);
  if (live === 'window') {
    const box_ = demo ? [0.35, 0.2, 0.65, 0.9] as const : handWindow(smoothHands);
    if (box_) {
      liveWindow = liveWindow ? liveWindow.map((v, i) => v * 0.4 + box_[i] * 0.6) as typeof box : [...box_] as typeof box;
      windowSeen = now;
    } else if (now - windowSeen > 350) liveWindow = null;
    followLight(now);
  }
  draw({ state: 'VANISHED', coverage: 0, plate: false }, now, liveWindow, live === 'hands' ? magic(ms) : null);
}

function handPoints(): [number, number, number, number] {
  const p = hands.slice(0, 2).map((h) => h[9]).sort((a, b) => a.x - b.x);
  return [p[0]?.x ?? -1, p[0]?.y ?? -1, p[1]?.x ?? -1, p[1]?.y ?? -1];
}

function draw(f: Frame, now: number, window_: [number, number, number, number] | null = null, overlay: ReturnType<typeof magic> | null = null) {
  renderer!.draw({
    frame: f, effect: current(), time: now / 1000, video: source(), mask, gain, box,
    hands: handPoints(), window: window_, magic: overlay, quality: TIERS[tier()].particles,
  });
}

/** Shows the state, and offers whichever of vanish and bring-back makes sense now. */
function show(state: string) {
  $('state').textContent = state;
  const idle = state === 'IDLE';
  $('vanish').hidden = !idle;
  $('restore').hidden = idle;
  $('restore').textContent = live ? 'Stop' : 'Bring me back';
  for (const b of picker.querySelectorAll('button')) b.disabled = !idle;
}

function loop(now: number) {
  const ms = last ? now - last : 0;
  const f = machine.tick(ms);
  last = now;
  if (ms) governor.frame(ms);
  if (live) {
    liveFrame(now, ms);
    raf = requestAnimationFrame(loop);
    return;
  }
  show(f.state);
  if (f.state === 'IDLE') { stop(); return; }
  stage.classList.add('fx');
  // While vanished only the plate is shown, so segmentation stops.
  const settled = f.state === 'VANISHED' && f.coverage === 0;
  if (settled) followLight(now);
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
  raf = 0; last = 0; mask = null; hands = []; smoothHands = []; live = null; liveWindow = null; magicLevel = 0;
  stage.classList.remove('fx');
  show(machine.frame().state);
}

async function vanish() {
  const e = current();
  if (!renderer || live) return;
  if (e.coverage !== 'hands' && !plate) { status(`${e.name} needs the empty room. Take the room photo first.`); return; }
  try {
    if (e.coverage === 'full') await ensureSegmenter();
    if (e.coverage === 'window' || e.coverage === 'hands') await ensureTracker();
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
  if (e.coverage === 'window' || e.coverage === 'hands') {
    live = e.coverage;
    stage.classList.add('fx');
    show(live === 'window' ? 'WINDOW' : 'MAGIC');
    const how = live === 'window' ? 'Make an L with each hand. The empty room shows between them.'
      : e.id === 'magic' ? 'One open hand lights up. Two hands raise rune shields.'
      : `${e.name}: show your hands to the camera.`;
    status(gestures.checked && !demo ? `${how} Thumbs down stops.` : how);
    if (!raf) raf = requestAnimationFrame(loop);
    return;
  }
  if (machine.vanish() && !raf) raf = requestAnimationFrame(loop);
}

function restore() {
  if (live) { stop(); status('Ready.'); return; }
  frameNo = 0;
  if (machine.frame().state === 'VANISHED') mask = null; // the person may have moved since
  if (machine.restore() && !raf) raf = requestAnimationFrame(loop);
}

function choose(id: string) {
  chosen = id;
  for (const b of picker.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  const coverage = current().coverage;
  $('vanish').textContent = coverage === 'window' ? 'Open window' : coverage === 'hands' ? 'Start magic' : 'Vanish';
  const g = gestureOf(current());
  $('hint-art').innerHTML = gestureSvg(g);
  $('hint-title').textContent = `${current().name}: ${g.title}`;
  $('hint-how').textContent = g.how;
  for (const b of $('lessons').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.lesson === id));
  return machine.setTimings(current().timings);
}

/** Each effect answers to its own gesture. Repeating it, or closing and opening a hand, brings you back. */
function onGesture(g: Gesture) {
  if (capturing || document.querySelector('dialog[open]')) return;
  const state = machine.frame().state;
  const e = effects.find((x) => x.gesture === g);
  if (live) {
    // Other shapes are part of playing with the effect, so only one of them stops it.
    if (g === 'thumb-down' && cooldown.tryFire(performance.now())) restore();
    return;
  }
  if (state === 'VANISHED') {
    if ((g === 'open' || g === current().gesture) && cooldown.tryFire(performance.now())) restore();
    return;
  }
  if (state !== 'IDLE' || !e || !cooldown.tryFire(performance.now())) return;
  choose(e.id);
  savePref('effect', e.id);
  status(`${gestureOf(e).title}: ${e.name}`);
  void vanish();
}

/** Watches for gestures about ten times a second, only while the box is ticked. */
async function watchGestures() {
  if (!gestures.checked || demo || watching) return;
  watching = true;
  try { await ensureTracker(); } catch (e) {
    console.error(e);
    watching = false;
    gestures.checked = false;
    status('Hand tracking could not load, so gestures are off.');
    return;
  }
  const tick = () => {
    if (!gestures.checked) { watching = false; return; }
    if (!document.hidden && video.readyState >= 2) {
      // The live overlays already track the hands every frame.
      const seen = live ? smoothHands : tracker!.run(video, performance.now());
      if (!live) hands = seen;
      detector.sensitivity = +sensitivity.value;
      detector.aspect = camSize[0] / camSize[1];
      const g = detector.update(seen, performance.now());
      if (g) onGesture(g);
    }
    window.setTimeout(tick, 100);
  };
  tick();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const canvasOf = (rgba: Uint8ClampedArray, w: number, h: number) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return c;
};

/** A short burst, merged into one low-noise picture with everyone in it marked. */
async function takePicture(w: number, h: number): Promise<{ photo: Photo; checked: boolean }> {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
  const frames: Photo[] = [];
  let checked = true;
  try { await ensureSegmenter(); } catch (e) { console.error(e); checked = false; }
  for (let i = 0; i < 5; i++) {
    c.drawImage(demo ? demo.room : video, 0, 0, w, h);
    let seen: Uint8Array | null = null;
    const found = demo || !segmenter ? null : segmenter.run(video, performance.now());
    if (found) seen = Uint8Array.from({ length: w * h }, (_, k) =>
      found.data[Math.floor((Math.floor(k / w) * found.height) / h) * found.width + Math.floor(((k % w) * found.width) / w)]);
    frames.push({ rgba: c.getImageData(0, 0, w, h).data, mask: seen });
    await sleep(110);
  }
  return { photo: stackBurst(frames), checked };
}

/** Takes pictures until the person is happy with the combined room. Nothing is replaced before they accept. */
async function capture(delay: number) {
  if (capturing) return;
  if (live || machine.frame().state !== 'IDLE' || !renderer) { status('Come back before capturing a new room.'); return; }
  capturing = true;
  const photos: Photo[] = [];
  const [w, h] = camSize;
  const dialog = $<HTMLDialogElement>('confirm');
  const next = async (wait: number) => {
    for (let s = wait; s > 0; s--) { status(`Get out of the way, or stand to one side… ${s}`); await sleep(1000); }
    status('Hold still…');
    const { photo, checked } = await takePicture(w, h);
    photos.push(photo);
    if (photos.length > 8) photos.shift();
    const room = buildPlate(photos, w, h);
    const preview = canvasOf(room.rgba, w, h);
    const ctx = preview.getContext('2d')!;
    const tint = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < room.missing.length; i++) if (room.missing[i]) tint.data[i * 4] = Math.min(255, tint.data[i * 4] + 140);
    ctx.putImageData(tint, 0, 0);
    $<HTMLImageElement>('preview').src = preview.toDataURL('image/jpeg', 0.85);
    const percent = Math.floor(room.clean * 100);
    const count = `${photos.length} picture${photos.length > 1 ? 's' : ''}`;
    $('report').textContent = !checked ? `${count}. Could not check for people, so look carefully before you accept.`
      : percent >= 100 ? `${count} · the whole room is clear. Check that it really is empty.`
      : `${count} · ${percent}% of the room is clear. The red part is where you were: stand somewhere else and add a picture.`;
    $('more').className = checked && percent < 100 ? 'primary' : '';
    $('use').className = checked && percent < 100 ? '' : 'primary';
    status('Check the room picture.');
    dialog.returnValue = '';
    dialog.onclose = () => {
      if (dialog.returnValue === 'more') { void next(3).catch(fail); return; }
      capturing = false;
      if (dialog.returnValue !== 'use') { status('Capture discarded.'); return; }
      plate = canvasOf(room.rgba, w, h); platePixels = new Uint8ClampedArray(pixels(plate)); warned = false; gain = [1, 1, 1];
      renderer!.setPlate(plate);
      status('Empty room saved. Step back in and press Vanish.');
    };
    dialog.showModal();
  };
  const fail = (e: unknown) => { capturing = false; console.error(e); status(`Could not take the picture: ${(e as Error).message}`); };
  await next(delay).catch(fail);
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
    stage.style.setProperty('--ratio', String(camSize[0] / camSize[1]));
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
  stage.style.setProperty('--ratio', String(camSize[0] / camSize[1]));
  status('The camera picture changed shape. Capture the empty room again.');
});

$('capture').onclick = () => capture(0);
$('countdown').onclick = () => capture(5);
$('vanish').onclick = vanish;
$('restore').onclick = restore;
for (const e of effects) {
  const b = document.createElement('button');
  b.dataset.id = e.id;
  const icon = document.createElement('i');
  icon.textContent = ICONS[e.id] ?? '✦';
  b.append(icon, e.name);
  b.onclick = () => {
    if (!choose(e.id)) status('Wait for the effect to finish.');
    savePref('effect', e.id);
  };
  picker.append(b);
}
for (const e of effects) {
  const g = gestureOf(e);
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.lesson = e.id;
  b.innerHTML = gestureSvg(g);
  for (const [tag, text] of [['b', `${ICONS[e.id] ?? '✦'} ${e.name}`], ['span', g.title], ['small', g.how]]) {
    const el = document.createElement(tag);
    el.textContent = text;
    b.append(el);
  }
  b.onclick = () => {
    if (choose(e.id)) savePref('effect', e.id);
    $<HTMLDialogElement>('tutorial').close();
  };
  $('lessons').append(b);
}
choose(effects.some((e) => e.id === pref('effect')) ? pref('effect')! : effects[0].id);
const openTutorial = () => { $<HTMLDialogElement>('tutorial').showModal(); $('tutorial').scrollTop = 0; };
$('open-tutorial').onclick = openTutorial;
$('hint').onclick = openTutorial;
// The first visit starts with the tutorial.
if (!demo && !pref('seenTutorial')) { openTutorial(); savePref('seenTutorial', '1'); }
$('open-settings').onclick = () => $<HTMLDialogElement>('settings').showModal();
quality.value = pref('quality') ?? 'auto';
quality.onchange = () => savePref('quality', quality.value);
gestures.checked = pref('gestures') !== '0';
gestures.onchange = () => { savePref('gestures', gestures.checked ? '1' : '0'); void watchGestures(); };
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); machine.suspend(); stop(); renderer = null; status('Graphics were reset. Reload the page.'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { machine.suspend(); last = 0; } });
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('sw.js');
void start();
// While an effect or the hand window runs the canvas is on screen; otherwise the plain camera is.
feedVirtualCamera(() => (stage.classList.contains('fx') ? canvas : source() as HTMLVideoElement));
