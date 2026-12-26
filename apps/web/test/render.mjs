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
    check(s.error === 0, `${name}: no GL error`);
    return s.px;
  };
  const diff = (a, b) => a.reduce((n, v, i) => n + (i % 4 !== 3 && Math.abs(v - b[i]) > 3 ? 1 : 0), 0);
  const idle = await shot('0-live', 0, false);
  const room = await shot('5-empty', 0, true);
  check(diff(idle, room) > 3000, 'live and empty room differ (fixture sanity)');
  await shot('1-half', 0.5, false);
  const before = await shot('2-full-before-swap', 1, false);
  const after = await shot('3-full-after-swap', 1, true);
  check(diff(before, after) / before.length < 0.0005 || onlyOutside(before, after), 'swap at full coverage is invisible over the subject');
  await shot('4-dispersing', 0.45, true, { state: 'VANISHED' });
  const lost = await shot('6-tracking-lost', 1, false, { lost: true });
  const lost2 = await shot('7-tracking-lost-swapped', 1, true, { lost: true });
  check(diff(lost, lost2) === 0, 'tracking loss: full-frame cover, swap invisible');

  // Where the subject differs from the room, the two full-coverage frames must be identical.
  function onlyOutside(a, b) {
    for (let i = 0; i < a.length; i += 4) {
      const subject = Math.abs(idle[i] - room[i]) + Math.abs(idle[i + 1] - room[i + 1]) + Math.abs(idle[i + 2] - room[i + 2]) > 9;
      if (subject && (Math.abs(a[i] - b[i]) > 3 || Math.abs(a[i + 1] - b[i + 1]) > 3 || Math.abs(a[i + 2] - b[i + 2]) > 3)) return false;
    }
    return true;
  }

  // The app itself: capture, confirm, vanish, restore, and the idle bypass.
  const app = await browser.newPage();
  app.on('pageerror', (e) => { console.log('page error:', e.message); failed++; });
  await app.goto('http://localhost:5199/?demo');
  const state = (s) => app.waitForFunction((x) => document.getElementById('state').textContent === x, s, { timeout: 60000 });
  await app.click('#vanish');
  check((await app.textContent('#status')).includes('Capture the empty room'), 'app: vanish refused without a room photo');
  await app.click('#capture');
  await app.click('button[value="use"]');
  for (const id of ['bats', 'instant']) {
    await app.selectOption('#effect', id);
    await app.click('#vanish'); await state('VANISHED'); check(true, `app ${id}: vanished`);
    await app.waitForTimeout(1500);
    await app.click('#restore'); await state('IDLE');
    check(!(await app.getAttribute('#stage', 'class'))?.includes('fx'), `app ${id}: restored, idle passthrough`);
  }

  // Real MediaPipe model on a fake camera. Needs network access to fetch the model, so CI only.
  if (process.env.SEGMENTATION) {
    const cam = await browser.newPage();
    cam.on('pageerror', (e) => { console.log('page error:', e.message); failed++; });
    await cam.goto('http://localhost:5199/');
    await cam.waitForFunction(() => document.getElementById('status').textContent.includes('Camera ready'));
    await cam.click('#capture');
    await cam.waitForSelector('dialog[open]', { timeout: 90000 });
    check(!(await cam.textContent('#status')).includes('Could not check'), 'segmentation: model loaded and ran');
    await cam.click('button[value="use"]');
    await cam.click('#vanish');
    await cam.waitForFunction(() => document.getElementById('state').textContent === 'VANISHED', null, { timeout: 90000 });
    check(true, 'segmentation: bat vanish completes on a camera stream');
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
