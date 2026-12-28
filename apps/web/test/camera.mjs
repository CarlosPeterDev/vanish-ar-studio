// Effects on a (fake) camera stream with the real MediaPipe models, gestures on: nothing may freeze.
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { port: 5198, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let failed = 0;
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };
try {
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem('seenTutorial', '1'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.replace(/\s+/g, ' ')));
  page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 900)); });
  const state = () => page.textContent('#state');
  const reaches = (s, ms = 60_000) => page.waitForFunction((want) => document.getElementById('state').textContent === want, s, { timeout: ms }).then(() => true, () => false);
  await page.goto('http://localhost:5198/');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Camera ready'));
  await page.click('#capture');
  await page.waitForSelector('#confirm[open]', { timeout: 90_000 });
  await page.click('#confirm button[value=use]');
  // Give the gesture watcher time to load the hand model; it is on by default.
  await page.waitForTimeout(8000);
  for (let i = 1; i <= 8; i++) {
    await page.click('[data-id="portal"]');
    await page.click('#vanish');
    const gone = await reaches('VANISHED', 45_000);
    check(gone, `portal run ${i}: finishes vanishing (state ${await state()})`);
    if (!gone) break;
    await page.click('#restore');
    const back = await reaches('IDLE', 45_000);
    check(back, `portal run ${i}: comes back (state ${await state()})`);
    if (!back) break;
    await page.waitForTimeout(700);
  }
  for (const e of errors.slice(0, 5)) console.log('page error:', e.slice(0, 1200));
  check(errors.length === 0, `no page errors (${errors.length})`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
