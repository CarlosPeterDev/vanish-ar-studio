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
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };
try {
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

  const list = await page.evaluate(() => window.effects);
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

  // The app itself: capture, confirm, vanish, restore, and the idle bypass.
  const app = await browser.newPage();
  app.on('pageerror', (e) => { console.log('page error:', e.message); failed++; });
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
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
