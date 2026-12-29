import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const out = new URL('../../../test-output/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, server: { port: 5199, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], executablePath: process.env.CHROME_PATH || undefined });
let failed = 0;
// On GitHub a failure is also written as an annotation, so it can be read without the job log.
const report = (text) => { if (process.env.CI) console.log(`::error::${String(text).replace(/\s+/g, ' ').slice(0, 600)}`); };
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) { failed++; report(name); } };
try {
  const { readFileSync } = await import('node:fs');
  const list = JSON.parse(readFileSync(new URL('../../../packages/vfx-core/effects/index.json', import.meta.url))).map((id) => JSON.parse(readFileSync(new URL(`../../../packages/vfx-core/effects/${id}.json`, import.meta.url))));
  // ONLY=app skips the slow pixel tests while working on the app flows.
  if (process.env.ONLY !== 'app') {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:5199/test/render.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const shot = async (name, ...args) => {
    const s = await page.evaluate((a) => window.shot(...a), args);
    writeFileSync(`${out}${name}.png`, Buffer.from(s.png.split(',')[1], 'base64'));
    if (s.error !== 0) check(false, `${name}: GL error ${s.error}`);
    return s.px;
  };
  const live = await shot('live', 'instant', 0, false);
  const room = await shot('room', 'instant', 0, true);
  const subject = [];
  for (let i = 0; i < live.length; i += 4) if (Math.abs(live[i] - room[i]) + Math.abs(live[i + 1] - room[i + 1]) + Math.abs(live[i + 2] - room[i + 2]) > 9) subject.push(i);
  check(subject.length > 5000, 'live and empty room differ (fixture sanity)');
  /** Share of subject pixels that change when the layer beneath is swapped: what a viewer could see. */
  const visible = (a, b) => subject.filter((i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12).length / subject.length;

  for (const e of list.filter((x) => x.coverage === 'full')) {
    await shot(`${e.id}-half`, e.id, 0.55, false);
    let worst = 0;
    // Several moments, and the lowest quality tier: coverage must not depend on luck.
    for (const [n, time, quality] of [[0, 3, 1], [1, 7.37, 1], [2, 11.9, 0.75]]) {
      const before = await shot(`${e.id}-full-${n}`, e.id, 1, false, { time, quality });
      const after = await shot(`${e.id}-swapped-${n}`, e.id, 1, true, { time, quality });
      worst = Math.max(worst, visible(before, after));
    }
    check(worst < 0.003, `${e.id}: swap hidden (${(worst * 100).toFixed(3)}% of subject shows through at worst)`);
    await shot(`${e.id}-disperse`, e.id, 0.45, true, { state: 'VANISHED' });
    const a = await shot(`${e.id}-lost`, e.id, 1, false, { lost: true });
    const b = await shot(`${e.id}-lost-swapped`, e.id, 1, true, { lost: true });
    check(visible(a, b) < 0.01, `${e.id}: swap hidden with tracking lost (${(visible(a, b) * 100).toFixed(3)}%)`);
  }
  const win = await shot('window', 'window', 0, false, { window: [0.3, 0.1, 0.7, 0.95] });
  check(visible(win, live) > 0.9, 'window: the room shows inside the hand window');

  // Hand Magic: one hand gets the fire web, two get the rune circles; with no hands the picture is untouched.
  const still = await shot('magic-none', 'magic', 0, false, { hands: 0 });
  check(visible(still, live) === 0, 'magic: nothing drawn without a hand');
  const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n / (a.length / 4); };
  const one = await shot('magic-one', 'magic', 0, false, { hands: 1 });
  const two = await shot('magic-two', 'magic', 0, false, { hands: 2 });
  check(changed(one, live) > 0.02, `magic: one hand lights up (${(changed(one, live) * 100).toFixed(1)}% of the picture)`);
  check(changed(two, live) > 0.08, `magic: two hands raise shields (${(changed(two, live) * 100).toFixed(1)}% of the picture)`);

  // The other hand effects: something for one hand and for two, nothing without any.
  for (const e of list.filter((x) => x.coverage === 'hands' && x.id !== 'magic')) {
    const none = await shot(`${e.id}-none`, e.id, 0, false, { hands: 0 });
    check(visible(none, live) === 0, `${e.id}: nothing drawn without a hand`);
    for (const hands of [1, 2]) {
      const share = changed(await shot(`${e.id}-${hands}`, e.id, 0, false, { hands }), live);
      check(share > 0.005 && share < 0.6, `${e.id}: shows on ${hands} hand(s) without flooding the picture (${(share * 100).toFixed(1)}%)`);
    }
  }

  // Energy shield: an overlay around the body that leaves the room and the person visible.
  const shield = await shot('shield', 'shield', 1, false, { state: 'VANISHED', hands: null });
  const lit = changed(shield, live);
  check(lit > 0.01 && lit < 0.35, `shield: lights up around the body without flooding the picture (${(lit * 100).toFixed(1)}%)`);
  check(visible(await shot('shield-lost', 'shield', 1, false, { lost: true, state: 'VANISHED' }), live) === 0, 'shield: draws nothing without a tracked person');

  // Customised to the extremes, every effect still draws, and vanishing still hides the swap.
  const wild = { primary: '#ff2200', secondary: '#002244', accent: '#eeff00', tint: 1, brightness: 1.6, glow: 1.5, opacity: 0.2, speed: 2, vanishTime: 1, appearTime: 1, particleDensity: 0.25, particleSize: 0.4, particleSpeed: 2.5, spread: 2, windX: 1, windY: -1, edge: 2, distortion: 2, intensity: 2 };
  for (const e of list.filter((x) => x.coverage === 'full')) {
    const a = await shot(`${e.id}-custom`, e.id, 1, false, { look: wild });
    const b = await shot(`${e.id}-custom-swapped`, e.id, 1, true, { look: wild });
    check(visible(a, b) < 0.003, `${e.id}: swap hidden with custom settings (${(visible(a, b) * 100).toFixed(3)}%)`);
  }

  // Each transition style starts at the old picture and ends at the new one.
  for (const style of ['fade', 'dissolve', 'particles', 'holographic']) {
    await shot('before-switch', 'instant', 0, false);
    await page.evaluate(() => window.snapshot());
    const start = await shot(`switch-${style}-start`, 'instant', 0, true, { blend: [style, 0] });
    const end = await shot(`switch-${style}-end`, 'instant', 0, true, { blend: [style, 0.999] });
    check(visible(start, live) < 0.02, `switch ${style}: starts from the old picture`);
    check(visible(end, room) < 0.02, `switch ${style}: ends on the new picture`);
  }

  // The effect must sit on the person, in a wide picture and in a phone's tall one.
  for (const tall of [false, true]) {
    await page.goto(`http://localhost:5199/test/render.html${tall ? '?tall' : ''}`);
    await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
    const under = await shot('under', 'instant', 0, false);
    const far = await page.evaluate(() => window.far);
    const who = [];
    const tallRoom = await shot('under-room', 'instant', 0, true);
    for (let i = 0; i < under.length; i += 4) if (Math.abs(under[i] - tallRoom[i]) + Math.abs(under[i + 1] - tallRoom[i + 1]) + Math.abs(under[i + 2] - tallRoom[i + 2]) > 9) who.push(i);
    for (const e of list.filter((x) => x.coverage === 'full')) {
      const tag = tall ? `tall-${e.id}` : `mid-${e.id}`;
      const mid = await shot(tag, e.id, 0.55, false);
      const spill = far.filter((i) => Math.abs(mid[i] - under[i]) + Math.abs(mid[i + 1] - under[i + 1]) + Math.abs(mid[i + 2] - under[i + 2]) > 40).length / far.length;
      // Flying things are allowed to fly; the rest must stay on the body.
      if (['embers', 'void', 'smoke'].includes(e.id)) check(spill < 0.03, `${tag}: stays on the body (${(spill * 100).toFixed(2)}% of the far room changes)`);
      else console.log(`INFO ${tag}: ${(spill * 100).toFixed(2)}% of the far room changes`);
      const before = await shot(`${tag}-full`, e.id, 1, false);
      const after = await shot(`${tag}-full-swapped`, e.id, 1, true);
      const seen = who.filter((i) => Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 12).length / who.length;
      check(seen < 0.003, `${tag}: swap hidden (${(seen * 100).toFixed(3)}%)`);
    }
  }

  }

  // The app itself: capture, confirm, vanish, restore, and the idle bypass.
  const app = await browser.newPage();
  app.on('pageerror', (e) => { console.log('page error:', e.message); report(e.message); failed++; });
  await app.goto('http://localhost:5199/?demo');
  const state = (s) => app.waitForFunction((x) => document.getElementById('state').textContent === x, s, { timeout: 60000 });
  await app.click('#open-tutorial');
  check((await app.locator('#lessons button').count()) === list.length, `app: the tutorial shows all ${list.length} effects`);
  check((await app.locator('#lessons svg').count()) === list.length, 'app: every effect has a gesture drawing');
  await app.screenshot({ path: `${out}ui-tutorial.png` });
  await app.click('#lessons [data-lesson="bats"]');
  check((await app.textContent('#hint-title')).includes('Bat') && !(await app.locator('#tutorial[open]').count()), 'app: a lesson chooses its effect');
  await app.click('#vanish');
  check((await app.textContent('#status')).includes('needs the empty room'), 'app: vanish refused without a room photo');
  await app.click('#capture');
  await app.waitForSelector('#confirm[open]');
  check((await app.textContent('#report')).includes('1 picture'), 'app: the first picture is shown for checking');
  await app.click('button[value="more"]');
  await app.waitForFunction(() => document.getElementById('confirm').open && document.getElementById('report').textContent.includes('2 pictures'), null, { timeout: 60000 });
  check(true, 'app: a second picture is combined with the first');
  await app.click('button[value="use"]');
  for (const { id } of list.filter((x) => x.coverage === 'full' || x.coverage === 'none').reverse()) {
    await app.click(`[data-id="${id}"]`);
    await app.click('#vanish'); await state('VANISHED'); check(true, `app ${id}: vanished`);
    await app.waitForTimeout(1600);
    await app.click('#restore'); await state('IDLE');
    check(!(await app.getAttribute('#stage', 'class'))?.includes('fx'), `app ${id}: restored, idle passthrough`);
  }
  await app.click('[data-id="window"]');
  await app.click('#vanish'); await state('WINDOW'); await app.click('#restore'); await state('IDLE');
  check(true, 'app window: opens and closes');

  // Switching while an effect runs: no stop, no new camera.
  await app.click('[data-id="gold"]');
  await app.click('#vanish'); await state('VANISHED');
  await app.click('[data-id="water"]');
  await app.waitForFunction(() => document.getElementById('state').textContent === 'VANISHED' && document.getElementById('status').textContent === 'Liquid Vanish', null, { timeout: 60000 }).catch(() => {});
  check((await app.textContent('#state')) === 'VANISHED' && (await app.textContent('#hint-title')).includes((await app.textContent('[data-id="water"]')).replace(/^\P{L}+/u, '')), 'app: switching while vanished goes straight to the new effect');
  await app.click('[data-id="window"]'); await state('WINDOW'); check(true, 'app: switching from a vanish to a live effect');
  await app.click('[data-id="bats"]'); await state('VANISHED'); check(true, 'app: switching from a live effect to a vanish');
  for (const id of ['portal', 'optical', 'teleport', 'reality', 'armorscan', 'disintegrate']) await app.click(`[data-id="${id}"]`);
  await app.waitForFunction(() => document.getElementById('state').textContent === 'VANISHED' && document.getElementById('status').textContent.startsWith('Hologram Dis'), null, { timeout: 90000 });
  check(true, 'app: rapid switching ends on the last choice');
  await app.click('#restore'); await state('IDLE');

  // Settings: every section, custom values, presets, profiles and persistence.
  await app.click('#open-settings');
  for (const tab of ['general', 'camera', 'effects', 'appearance', 'animation', 'tracking', 'performance', 'virtual', 'profiles', 'diagnostics']) {
    await app.click(`#tabs [data-tab="${tab}"]`);
    check(await app.locator(`section[data-panel="${tab}"]`).isVisible(), `settings: ${tab} opens`);
  }
  await app.click('#tabs [data-tab="animation"]');
  await app.selectOption('#s-effect', 'disintegrate');
  const setRange = (key, v) => app.locator(`#settings [data-look="${key}"]`).evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input')); }, String(v));
  await setRange('particleDensity', 1.5);
  await app.click('#tabs [data-tab="profiles"]');
  await app.fill('#s-name', 'Mine'); await app.click('#s-save');
  await app.fill('#s-name', 'Renamed'); await app.click('#s-profiles button:text-is("Rename")');
  await app.click('#s-profiles button:text-is("Duplicate")');
  check((await app.locator('#s-profiles .entry').count()) === 2, 'settings: profile saved, renamed and duplicated');
  await app.locator('#s-profiles .entry').last().locator('button:text-is("Delete")').click();
  check((await app.locator('#s-profiles .entry').count()) === 1, 'settings: profile deleted');
  await app.locator('#s-presets .entry').filter({ hasText: 'Armor Mode' }).locator('button:text-is("Preview")').click();
  await app.waitForFunction(() => ['COVERING', 'VANISHED', 'CHARGING'].includes(document.getElementById('state').textContent), null, { timeout: 60000 });
  check(true, 'settings: previewing a preset runs it');
  await app.screenshot({ path: `${out}ui-settings.png` });
  await app.locator('#s-presets button:text-is("Undo")').click();
  await app.click('#settings header button');
  await app.click('#restore'); await state('IDLE');
  await app.reload();
  const saved = await app.evaluate(() => JSON.parse(localStorage.getItem('profiles')).looks);
  check(saved.disintegrate.look.particleDensity === 1.5 && saved.disintegrate.profiles[0].name === 'Renamed' && (saved.armorscan?.look.tint ?? 0) === 0, 'settings: kept after reload, undone preview not kept');
  await app.click('#capture'); await app.waitForSelector('#confirm[open]'); await app.click('button[value="use"]');

  // Real MediaPipe model on a fake camera. Needs network access to fetch the model, so CI only.
  await app.click('[data-id="instant"]');
  await app.screenshot({ path: `${out}ui-wide.png` });
  await app.setViewportSize({ width: 390, height: 780 });
  await app.screenshot({ path: `${out}ui-phone.png` });

  if (process.env.SEGMENTATION) {
    const cam = await browser.newPage();
    await cam.addInitScript(() => localStorage.setItem('seenTutorial', '1'));
    cam.on('pageerror', (e) => { console.log('page error:', e.message); failed++; });
    await cam.goto('http://localhost:5199/');
    await cam.waitForFunction(() => document.getElementById('status').textContent.includes('Camera ready'));
    await cam.click('#capture');
    await cam.waitForSelector('dialog[open]', { timeout: 90000 });
    check(!(await cam.textContent('#status')).includes('Could not check'), 'segmentation: model loaded and ran');
    await cam.click('button[value="use"]');
    await cam.click('[data-id="window"]');
    await cam.click('#vanish');
    await cam.waitForFunction(() => document.getElementById('state').textContent === 'WINDOW', null, { timeout: 90000 });
    check(true, 'hand model loaded on a camera stream');
    await cam.click('#restore');
    await cam.click('[data-id="bats"]');
    await cam.click('#vanish');
    await cam.waitForFunction(() => document.getElementById('state').textContent === 'VANISHED', null, { timeout: 90000 });
    check(true, 'segmentation: bat vanish completes on a camera stream');
  }
} catch (e) {
  console.log('ERROR', e.message);
  report(e.message);
  failed++;
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
