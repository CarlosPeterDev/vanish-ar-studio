// Real MediaPipe models on a (fake) camera stream with gestures on: nothing may freeze.
// Needs the models in public/models, so it runs in CI. Regression test for the Portal freeze.
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { port: 5198, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], executablePath: process.env.CHROME_PATH || undefined });
let failed = 0;
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) { failed++; if (process.env.CI) console.log(`::error::${name}`); } };
try {
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('seenTutorial', '1'));
  const errors = [], rebuilt = [];
  page.on('pageerror', (e) => errors.push(e.message.replace(/\s+/g, ' ')));
  page.on('console', (m) => {
    if (m.text().includes('vision task failed')) rebuilt.push(m.text().replace(/\s+/g, ' '));
    if (m.type() === 'error') console.log('console:', m.text().replace(/\s+/g, ' ').slice(0, 900));
  });
  const state = () => page.textContent('#state');
  const reaches = (s, ms = 90_000) => page.waitForFunction((want) => document.getElementById('state').textContent === want, s, { timeout: ms }).then(() => true, () => false);
  await page.goto('http://localhost:5198/');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Camera ready'));
  await page.click('#capture');
  await page.waitForSelector('#confirm[open]', { timeout: 90_000 });
  await page.click('#confirm button[value=use]');
  // The gesture watcher loads the hand model; it is on by default.
  await page.waitForTimeout(8000);
  const track = () => page.evaluate(() => document.getElementById('video').srcObject.getVideoTracks()[0].id);
  const camera = await track();
  for (let i = 1; i <= 8; i++) {
    await page.click('[data-id="portal"]');
    await page.click('#vanish');
    const gone = await reaches('VANISHED');
    check(gone, `portal run ${i}: finishes vanishing (state ${await state()})`);
    if (!gone) break;
    await page.click('#restore');
    const back = await reaches('IDLE');
    check(back, `portal run ${i}: comes back (state ${await state()})`);
    if (!back) break;
    await page.waitForTimeout(700);
  }
  // Switch straight from one effect to the next, across every kind.
  await page.click('[data-id="portal"]');
  await page.click('#vanish');
  for (const [id, want] of [['shield', 'SHIELD'], ['portal', 'VANISHED'], ['magic', 'MAGIC'], ['armorscan', 'VANISHED'], ['window', 'WINDOW'], ['portal', 'VANISHED']]) {
    await page.click(`[data-id="${id}"]`);
    check(await reaches(want), `switch to ${id} (state ${await state()})`);
    await page.waitForTimeout(500);
  }
  check((await track()) === camera, 'the camera was never restarted');
  for (const e of errors.slice(0, 5)) console.log('page error:', e.slice(0, 1200));
  for (const e of rebuilt.slice(0, 3)) console.log('tracking rebuilt:', e.slice(0, 1200));
  check(errors.length === 0, `no page errors (${errors.length})`);
  check(rebuilt.length === 0, `tracking never had to be rebuilt (${rebuilt.length})`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
