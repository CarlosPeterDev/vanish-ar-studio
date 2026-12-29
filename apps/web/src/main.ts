import {
  Cooldown, EffectLifecycle, GestureDetector, Governor, Profiles, TIERS, buildPlate, gestureSvg, handWindow, lightingGain, liveMode, palm, parseApp, parseSaved, personFraction, sceneMismatch, stackBurst, tierOf,
  type EffectManifest, type Frame, type Gesture, type Hand, type Photo, type Tier,
} from '@vanishar/vfx-core';
import { effects, gestureOf } from './effects';
import { Renderer, type Mask, type TransitionStyle } from './renderer';
import { handTracker, segmenter as makeSegmenter } from './segmentation';
import { settingsUi } from './settingsUi';
import { demoScene } from './demo';
import { cameraWatched, feedVirtualCamera } from './virtualCamera';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('canvas');
const stage = $<HTMLDivElement>('stage');
const picker = $<HTMLDivElement>('effect');
const quality = $<HTMLSelectElement>('quality');
const gestures = $<HTMLInputElement>('gestures');
const status = (text: string) => { $('status').textContent = text; };
const ICONS: Record<string, string> = {
  instant: '⚡', gold: '✨', cloak: '🧥', bats: '🦇', water: '💧', freeze: '🧊', shatter: '🪞', portal: '🌀', dust: '💨', sand: '🏜️',
  embers: '🎇', smoke: '🌫️', lightning: '🌩️', glitch: '📺', hologram: '📡', ghost: '👻', melt: '🫠', ripple: '🌊', slices: '🔪',
  beam: '🛸', ink: '🖋️', pixels: '👾', void: '🕳️', bubbles: '🫧', petals: '🌹', butterflies: '🦋', window: '🪟', magic: '🛡️',
  fireball: '🔥', electric: '🔌', orb: '🔮', frost: '❄️', galaxy: '🌌', fairy: '🧚',
  optical: '🫥', disintegrate: '🧿', armorscan: '🦾', teleport: '⚛️', shield: '🔰', reality: '🧩',
};
const pref = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const savePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const demo = new URLSearchParams(location.search).has('demo') ? demoScene() : null;
const app = parseApp(pref('settings'));
const profiles = new Profiles(parseSaved(pref('profiles')));
const saveSettings = () => { savePref('settings', JSON.stringify(app)); savePref('profiles', JSON.stringify(profiles.data)); };
const governor = new Governor();
const cooldown = new Cooldown();
const detector = new GestureDetector();

const SW = 160, SH = 90;
const small = Object.assign(document.createElement('canvas'), { width: SW, height: SH }).getContext('2d', { willReadFrequently: true })!;
const pixels = (src: CanvasImageSource) => { small.drawImage(src, 0, 0, SW, SH); return small.getImageData(0, 0, SW, SH).data; };
const shrink = (m: Mask) => Uint8Array.from({ length: SW * SH }, (_, i) =>
  m.data[Math.floor((Math.floor(i / SW) / SH) * m.height) * m.width + Math.floor(((i % SW) / SW) * m.width)]);

let renderer: Renderer | null = null;
const segmenter = makeSegmenter();
const tracker = handTracker();
let plate: HTMLCanvasElement | null = null;
let platePixels: Uint8ClampedArray | null = null;
let mask: Mask | null = null;
let hands: Hand[] = [];
let gain: [number, number, number] = [1, 1, 1];
let box: [number, number, number, number] = [0.5, 0.6, 0.3, 0.45];
let liveWindow: [number, number, number, number] | null = null;
let windowSeen = 0, magicLevel = 0, handsSeen = 0, gainAt = 0, capturing = false;
let handsAt = 0, foundHands: Hand[] = [], lastDraw = 0, settledBefore = false, switchedAt = -Infinity, switchStyle: TransitionStyle = 'fade';
const stats = { fps: 0, renderMs: 0, segmentMs: 0, handsMs: 0, dropped: 0, drawErrors: 0 };
const ease = (old: number, now: number) => (old ? old * 0.9 + now * 0.1 : now);
let smoothHands: Hand[] = [];
let camSize = [640, 360];
let raf = 0, last = 0, frameNo = 0, warned = false, watching = false;

const source = (): TexImageSource & CanvasImageSource => (demo ? demo.live : video);
const tier = (): Tier => (app.batterySaver ? 'performance' : tierOf(quality.value) ?? governor.tier);
const fps = () => (app.batterySaver ? Math.min(24, app.targetFps) : app.targetFps);
const canvasSize = (): [number, number] => { const k = Math.min(1, TIERS[tier()].scale); return [Math.round(camSize[0] * k), Math.round(camSize[1] * k)]; };

/** One hand tracker run shared by gestures, overlays and the portal: never more often than `maxAge`. */
function readHands(maxAge: number): Hand[] {
  const now = performance.now();
  if (demo || now - handsAt < maxAge || video.readyState < 2) return foundHands;
  handsAt = now;
  const found = tracker.run(video);
  if (tracker.ready) stats.handsMs = ease(stats.handsMs, performance.now() - now);
  return (foundHands = found ?? []);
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

function analyse() {
  const before = performance.now();
  const next = demo ? demo.mask : video.readyState >= 2 ? segmenter.run(video) : null;
  if (!demo && next) stats.segmentMs = ease(stats.segmentMs, performance.now() - before);
  if (!next) return;
  const m = shrink(next);
  // Keep the last good mask if tracking drops. With none at all, the renderer covers the whole frame.
  if (personFraction(m) > 0.01) {
    const b = subjectBox(m);
    if (b) box = mask ? box.map((v, i) => v * 0.5 + b[i] * 0.5) as typeof box : b;
    if (mask && mask.data.length === next.data.length) for (let i = 0; i < next.data.length; i++) next.data[i] = Math.max(next.data[i], mask.data[i] * app.maskSmoothing);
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
  if (demo || frameNo % TIERS[tier()].inferEvery !== 0) return;
  const found = [...readHands(25)].slice(0, 2).sort((a, b) => a[9].x - b[9].x);
  if (found.length) handsSeen = now;
  else if (now - handsSeen < 250) return; // a dropped frame should not blink the effect
  const k_ = app.handSmoothing;
  smoothHands = found.length === smoothHands.length
    ? found.map((h, k) => h.map((p, i) => ({ x: smoothHands[k][i].x * k_ + p.x * (1 - k_), y: smoothHands[k][i].y * k_ + p.y * (1 - k_) })))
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
  const live = lifecycle.live!;
  trackHands(now);
  if (live === 'window') {
    const box_ = demo ? [0.35, 0.2, 0.65, 0.9] as const : handWindow(smoothHands);
    if (box_) {
      liveWindow = liveWindow ? liveWindow.map((v, i) => v * 0.4 + box_[i] * 0.6) as typeof box : [...box_] as typeof box;
      windowSeen = now;
    } else if (now - windowSeen > 350) liveWindow = null;
    followLight(now);
  }
  if (live === 'aura') {
    if (frameNo % TIERS[tier()].inferEvery === 0) analyse();
    magicLevel = Math.min(1, magicLevel + ms / 300);
    hands = smoothHands;
  }
  frameNo++;
  draw({ state: 'VANISHED', coverage: live === 'aura' ? magicLevel : 0, plate: false }, now, liveWindow, live === 'hands' ? magic(ms) : null);
}

function handPoints(): [number, number, number, number] {
  const p = hands.slice(0, 2).map((h) => h[9]).sort((a, b) => a.x - b.x);
  return [p[0]?.x ?? -1, p[0]?.y ?? -1, p[1]?.x ?? -1, p[1]?.y ?? -1];
}

function draw(f: Frame, now: number, window_: [number, number, number, number] | null = null, overlay: ReturnType<typeof magic> | null = null) {
  const effect = lifecycle.effect, look = profiles.look(effect.id);
  const before = performance.now();
  const time = (now / 1000) * look.speed;
  renderer!.draw({
    frame: f, effect, time, video: source(), mask, gain, box, look, size: canvasSize(),
    hands: handPoints(), window: window_, magic: overlay, quality: TIERS[tier()].particles,
  });
  renderer!.blend(switchStyle, (now - switchedAt) / app.transitionMs, now / 1000);
  stats.renderMs = ease(stats.renderMs, performance.now() - before);
}

/** Shows the state, and offers whichever of vanish and bring-back makes sense now. */
function show(state: string) {
  const live = lifecycle.live;
  $('state').textContent = live ? { window: 'WINDOW', hands: 'MAGIC', aura: 'SHIELD' }[live] : state;
  const idle = !lifecycle.active;
  $('vanish').hidden = !idle;
  $('restore').hidden = idle;
  $('restore').textContent = live ? 'Stop' : 'Bring me back';
}

function step(now: number) {
  // Battery saver and the frame-rate target skip whole frames.
  if (last && now - last < 1000 / fps() - 4) return true;
  const ms = last ? now - last : 0;
  last = now;
  const f = lifecycle.tick(ms);
  if (ms) {
    governor.target = 1000 / fps();
    governor.frame(ms);
    stats.fps = ease(stats.fps, 1000 / ms);
    if (ms > 2.2 * (1000 / fps())) stats.dropped++;
  }
  if (lifecycle.live) {
    stage.classList.add('fx');
    show(f.state);
    liveFrame(now, ms);
    return true;
  }
  show(f.state);
  if (f.state === 'IDLE') return false;
  stage.classList.add('fx');
  const effect = lifecycle.effect;
  // While vanished only the plate is shown, so segmentation stops.
  const settled = f.state === 'VANISHED' && f.coverage === 0;
  if (settled) followLight(now);
  if (settledBefore && !settled) { mask = null; frameNo = 0; } // the person may have moved since
  settledBefore = settled;
  if (!settled && effect.coverage === 'full' && frameNo++ % TIERS[tier()].inferEvery === 0) {
    analyse();
    if (effect.id === 'portal' || effect.id === 'armorscan') hands = readHands(60);
  }
  draw(f, now);
  return true;
}

/** The animation loop can never die: an error returns to the plain camera and says so. */
function loop(now: number) {
  try {
    if (!step(now)) { stop(); return; }
  } catch (e) {
    console.error(e);
    stats.drawErrors++;
    const name = lifecycle.effect.name;
    lifecycle.reset();
    stop();
    status(`${name} hit a graphics error, so the plain camera is back. Try it again or pick another effect.`);
    return;
  }
  raf = requestAnimationFrame(loop);
}

const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } };

/** IDLE shows the raw <video>: no segmentation, no GPU work, no animation frame. */
function stop() {
  cancelAnimationFrame(raf);
  raf = 0; last = 0; mask = null; hands = []; smoothHands = []; liveWindow = null; magicLevel = 0; settledBefore = false;
  stage.classList.remove('fx');
  show(lifecycle.machine.frame().state);
}

const lifecycle: EffectLifecycle = new EffectLifecycle(effects.find((e) => e.id === pref('effect')) ?? effects[0], {
  blocked: (e) => !renderer ? 'The camera is not ready yet.'
    : e.coverage !== 'hands' && e.coverage !== 'aura' && !plate ? `${e.name} needs the empty room. Take the room photo first.` : null,
  async prepare(e) {
    if (!demo) {
      if (e.coverage === 'full' || e.coverage === 'aura') await segmenter.ensure().catch(() => { throw new Error('Tracking could not load. Use Instant Vanish, or check your connection.'); });
      if (e.coverage === 'window' || e.coverage === 'hands' || e.coverage === 'aura') await tracker.ensure().catch(() => { throw new Error('Hand tracking could not load. Check your connection.'); });
    }
    renderer!.prepare(e);
  },
  timings: (e, restoring) => {
    const look = profiles.look(e.id), k = restoring ? look.appearTime : look.vanishTime;
    return { chargeMs: e.timings.chargeMs * k, coverMs: e.timings.coverMs * k, holdMs: e.timings.holdMs * k, revealMs: e.timings.revealMs * k };
  },
  started(e, from) {
    // Live overlays cut in, so they always get at least a fade; vanish effects already hand over on their own.
    const style = app.transition === 'effect' ? (from && (liveMode(e) || liveMode(from)) ? 'fade' : null) : app.transition;
    if (from && style && stage.classList.contains('fx')) { renderer!.snapshot(); switchStyle = style; switchedAt = performance.now(); }
    frameNo = 0; liveWindow = null; magicLevel = 0; settledBefore = false;
    if (e.coverage !== 'full' && platePixels) gain = lightingGain(pixels(source()), platePixels, new Uint8Array(SW * SH));
    const live = liveMode(e);
    if (live) {
      const how = live === 'window' ? 'Make an L with each hand. The empty room shows between them.'
        : live === 'aura' ? 'Your shield is up. Move your hands to send energy through it.'
        : e.id === 'magic' ? 'One open hand lights up. Two hands raise rune shields.'
        : `${e.name}: show your hands to the camera.`;
      status(gestures.checked && !demo ? `${how} Thumbs down stops.` : how);
    } else status(e.name);
    run();
  },
  failed(_e, reason) { status(reason); paint(); },
});

/** Makes the page agree with the chosen effect. */
function paint() {
  const e = lifecycle.choice;
  for (const b of picker.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === e.id));
  $('vanish').textContent = e.coverage === 'window' ? 'Open window' : e.coverage === 'hands' ? 'Start magic' : e.coverage === 'aura' ? 'Raise shield' : 'Vanish';
  const g = gestureOf(e);
  $('hint-art').innerHTML = gestureSvg(g);
  $('hint-title').textContent = `${e.name}: ${g.title}`;
  $('hint-how').textContent = g.how;
  for (const b of $('lessons').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.lesson === e.id));
}

/** Choosing while another effect runs switches straight to it. */
function choose(e: EffectManifest) {
  const done = lifecycle.select(e);
  savePref('effect', e.id);
  paint();
  void done.then(() => { paint(); ui?.refresh(); });
}

const vanish = async () => { await lifecycle.activate(); paint(); };

function restore() {
  if (!lifecycle.active && !lifecycle.busy) return;
  const wasLive = lifecycle.live;
  if (!lifecycle.stop()) return;
  if (wasLive) { stop(); status('Ready.'); } else run();
  paint();
}

/** Each effect answers to its own gesture. Repeating it, or closing and opening a hand, brings you back. */
function onGesture(g: Gesture) {
  if (capturing || document.querySelector('dialog[open]:not(#settings)')) return;
  const e = effects.find((x) => x.gesture === g);
  if (lifecycle.live) {
    // Other shapes are part of playing with the effect, so only one of them stops it.
    if (g === 'thumb-down' && cooldown.tryFire(performance.now())) restore();
    return;
  }
  const state = lifecycle.machine.frame().state;
  if (state === 'VANISHED' && (g === 'open' || g === lifecycle.effect.gesture)) {
    if (cooldown.tryFire(performance.now())) restore();
    return;
  }
  // Another effect's gesture while you are gone switches to it.
  if ((state !== 'IDLE' && state !== 'VANISHED') || !e || !cooldown.tryFire(performance.now())) return;
  status(`${gestureOf(e).title}: ${e.name}`);
  choose(e);
  if (state === 'IDLE') void vanish();
}

/** Watches for gestures about ten times a second, only while the box is ticked. */
async function watchGestures() {
  if (!gestures.checked || demo || watching) return;
  watching = true;
  try { await tracker.ensure(); } catch (e) {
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
      const seen = lifecycle.live ? smoothHands : readHands(90);
      if (!lifecycle.live) hands = seen;
      detector.sensitivity = app.sensitivity;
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
  if (!demo) try { await segmenter.ensure(); } catch (e) { console.error(e); checked = false; }
  for (let i = 0; i < 5; i++) {
    c.drawImage(demo ? demo.room : video, 0, 0, w, h);
    let seen: Uint8Array | null = null;
    const found = demo || !checked ? null : segmenter.run(video);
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
  if (lifecycle.busy || !renderer) { status('Come back before capturing a new room.'); return; }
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

/** Opens the chosen camera. Settings changes call this again; effects never do. */
async function openCamera() {
  const [width, height] = app.resolution.split('x').map(Number);
  const wanted: MediaTrackConstraints = { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: app.cameraFps } };
  const old = video.srcObject as MediaStream | null;
  old?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: app.camera ? { ...wanted, deviceId: { exact: app.camera } } : wanted, audio: false });
  } catch (e) {
    if (!app.camera) throw e;
    stream = await navigator.mediaDevices.getUserMedia({ video: wanted, audio: false }); // the chosen one is gone
  }
  video.srcObject = stream;
  await video.play();
  camSize = [video.videoWidth, video.videoHeight];
  stage.style.setProperty('--ratio', String(camSize[0] / camSize[1]));
  stream.getVideoTracks()[0].onended = () => {
    status('The camera stopped. Reconnecting…');
    const retry = () => openCamera().then(() => status('Camera back.'), () => { status('No camera. Plug it in or close the app using it.'); window.setTimeout(retry, 3000); });
    window.setTimeout(retry, 1000);
  };
}

/** Loads the models and compiles every shader while nothing is happening, so no effect has to stall for it. */
function warmUp() {
  const work = effects.flatMap((e) => renderer!.programsFor(e));
  const next = () => {
    if (!renderer || !work.length) return;
    if (!lifecycle.busy) try { work.shift()!(); } catch (e) { console.error(e); }
    window.setTimeout(next, 40);
  };
  window.setTimeout(next, 500);
  if (demo) return;
  const once = (task: typeof segmenter | typeof tracker) => task.ensure().then(() => { if (!lifecycle.busy && video.readyState >= 2) task.run(video); }).catch((e) => console.warn(e));
  void once(segmenter).then(() => once(tracker));
}

async function start() {
  try {
    if (!demo) await openCamera();
    else video.poster = demo.live.toDataURL();
    [canvas.width, canvas.height] = camSize;
    stage.style.setProperty('--ratio', String(camSize[0] / camSize[1]));
    renderer = new Renderer(canvas);
    status('Camera ready. Capture the empty room.');
    show('IDLE');
    warmUp();
    void watchGestures();
  } catch (e) {
    console.error(e);
    status(`Camera unavailable: ${(e as Error).message}`);
  }
}

video.addEventListener('resize', () => {
  if (!video.videoWidth || (video.videoWidth === camSize[0] && video.videoHeight === camSize[1])) return;
  camSize = [video.videoWidth, video.videoHeight];
  stage.style.setProperty('--ratio', String(camSize[0] / camSize[1]));
  if (!plate) return;
  plate = null; platePixels = null;
  lifecycle.reset(); stop();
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
  b.onclick = () => choose(e);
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
    choose(e);
    $<HTMLDialogElement>('tutorial').close();
  };
  $('lessons').append(b);
}
paint();
const openTutorial = () => { $<HTMLDialogElement>('tutorial').showModal(); $('tutorial').scrollTop = 0; };
$('open-tutorial').onclick = openTutorial;
$('hint').onclick = openTutorial;
// The first visit starts with the tutorial.
if (!demo && !pref('seenTutorial')) { openTutorial(); savePref('seenTutorial', '1'); }
quality.value = pref('quality') === null ? 'auto' : tierOf(pref('quality')) ?? 'auto';
quality.onchange = () => savePref('quality', quality.value);
gestures.checked = pref('gestures') !== '0';
gestures.onchange = () => { savePref('gestures', gestures.checked ? '1' : '0'); void watchGestures(); };
const applyMirror = () => { stage.style.transform = app.mirror ? '' : 'none'; };
applyMirror();
const ui = settingsUi({
  app, profiles, effects, lifecycle, save: saveSettings,
  run: (e) => { choose(e); if (!lifecycle.active) void vanish(); },
  stop: restore,
  camera: () => { applyMirror(); if (!demo) void openCamera().catch((e) => status(`Camera unavailable: ${(e as Error).message}`)); },
  cameras: async () => (demo ? [] : (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, name: d.label || `Camera ${i + 1}` }))),
  diagnostics: () => {
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const ms = (v: number) => (v ? `${v.toFixed(1)} ms` : '–');
    return [
      ['State', lifecycle.live ?? lifecycle.machine.frame().state], ['Effect', lifecycle.effect.name], ['Frames per second', raf ? stats.fps.toFixed(0) : 'idle'],
      ['Draw time (CPU)', ms(stats.renderMs)], ['Segmentation', ms(stats.segmentMs)], ['Hand tracking', ms(stats.handsMs)], ['Late frames', String(stats.dropped)],
      ['Quality tier', tier()], ['Canvas', `${canvas.width}×${canvas.height}`], ['Camera', `${camSize[0]}×${camSize[1]}`], ['Graphics', renderer?.info ?? '–'],
      ...(cameraWatched === null ? [] : [['Virtual camera', cameraWatched ? 'an app is watching' : 'no app is watching']]),
      ...(heap ? [['Memory (page)', `${(heap / 1048576).toFixed(0)} MB`]] : []),
      ['Tracking restarts', String(segmenter.errors + tracker.errors)], ['Graphics errors', String(stats.drawErrors)],
    ] as [string, string][];
  },
});
$('open-settings').onclick = () => ui.open();
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lifecycle.reset(); stop(); renderer = null; status('Graphics were reset. Restoring…'); });
canvas.addEventListener('webglcontextrestored', () => { renderer = new Renderer(canvas); if (plate) renderer.setPlate(plate); status('Ready.'); warmUp(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { lifecycle.suspend(); last = 0; } });
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('sw.js');
void start();
// While an effect or the hand window runs the canvas is on screen; otherwise the plain camera is.
feedVirtualCamera(() => (stage.classList.contains('fx') ? canvas : source() as HTMLVideoElement));
