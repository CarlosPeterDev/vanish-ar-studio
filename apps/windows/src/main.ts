// VanishAR for Windows: the web app's engine and effects in a desktop shell, fully offline apart from update checks.
import { app, BrowserWindow, globalShortcut, Menu, net, protocol, session } from 'electron';
import { writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startCamera } from './camera';
import { autoCheck, checkForUpdates, setAutoCheck } from './updater';

const smoke = process.argv.includes('--smoke');
// CI: show the demo scene, then vanish, holding each long enough for another program to read the camera.
const cameraTest = process.argv.includes('--camera-test');
const web = app.isPackaged ? join(process.resourcesPath, 'web') : join(__dirname, '..', '..', 'web', 'dist');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let win: BrowserWindow;
let clean = false;
let cleanCss = '';
const click = (id: string) => void win.webContents.executeJavaScript(`document.getElementById('${id}').click()`);

/** Camera picture only, for window capture in OBS (and from there OBS Virtual Camera). */
async function cleanOutput(on: boolean) {
  clean = on;
  win.setMenuBarVisibility(!on);
  if (on) cleanCss = await win.webContents.insertCSS('header,nav{display:none!important} body{grid-template-rows:1fr;overflow:hidden} main{padding:0} #stage{border-radius:0;box-shadow:none}');
  else await win.webContents.removeInsertedCSS(cleanCss);
  menu();
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'VanishAR', submenu: [
      { label: 'Vanish', accelerator: 'Ctrl+Alt+V', click: () => click('vanish') },
      { label: 'Restore', accelerator: 'Ctrl+Alt+R', click: () => click('restore') },
      { label: 'Capture room in 5 seconds', accelerator: 'Ctrl+Alt+C', click: () => click('countdown') },
      { type: 'separator' },
      { label: 'Clean output (for OBS)', type: 'checkbox', checked: clean, accelerator: 'Ctrl+Alt+O', click: () => void cleanOutput(!clean) },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { label: 'Updates', submenu: [
      { label: 'Check for updates…', click: () => void checkForUpdates(win, true) },
      { label: 'Check automatically', type: 'checkbox', checked: autoCheck(), click: (i) => setAutoCheck(i.checked) },
    ] },
  ]));
}

async function smokeTest() {
  const run = (js: string) => win.webContents.executeJavaScript(js);
  const until = async (js: string, ms = 30_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) if (await run(js)) return;
    throw new Error(`timed out: ${js} (status: ${await run("document.getElementById('status').textContent")})`);
  };
  await until("document.getElementById('status').textContent.startsWith('Camera ready')");
  await run("document.getElementById('capture').click()");
  await until("document.getElementById('confirm').open");
  await run("document.querySelector('#confirm button[value=use]').click()");
  await until("document.getElementById('status').textContent.startsWith('Empty room saved')");
  await run("document.getElementById('vanish').click()");
  await until("document.getElementById('state').textContent === 'VANISHED'");
  writeFileSync('smoke.png', (await win.webContents.capturePage()).toPNG());
  console.log('SMOKE OK');
}

async function runCameraTest() {
  const run = (js: string) => win.webContents.executeJavaScript(js);
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await pause(5000);
  await run("document.getElementById('capture').click()");
  await pause(3000);
  await run("document.querySelector('#confirm button[value=use]').click()");
  console.log('READY');
  await pause(30_000);
  await run("document.getElementById('vanish').click()");
  await pause(6000);
  console.log('GONE ' + await run("document.getElementById('state').textContent"));
  await pause(30_000);
}

app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());

void app.whenReady().then(async () => {
  protocol.handle('app', (request) => {
    const path = normalize(join(web, decodeURIComponent(new URL(request.url).pathname)));
    if (!path.startsWith(web + sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(path).toString());
  });
  // Only our own pages may use the camera, and nothing else may be asked for.
  session.defaultSession.setPermissionRequestHandler((wc, permission, done) => done(permission === 'media' && wc.getURL().startsWith('app://')));
  const camera = startCamera();
  if (cameraTest) console.log('CAMERA ' + camera);
  win = new BrowserWindow({
    width: 1100, height: 850, backgroundColor: '#0b0a12', title: 'VanishAR',
    webPreferences: { backgroundThrottling: false, preload: join(__dirname, 'preload.cjs') },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  menu();
  // If the page's process dies (a graphics driver reset, for one), bring it back. The virtual camera stays.
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('render process gone', details.reason);
    if (details.reason !== 'clean-exit') setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload(); }, 1000);
  });
  // Hotkeys work even while another app (a video call, OBS) has focus.
  if (!smoke && !cameraTest) for (const [keys, id] of [['Ctrl+Alt+V', 'vanish'], ['Ctrl+Alt+R', 'restore'], ['Ctrl+Alt+C', 'countdown']]) globalShortcut.register(keys, () => click(id));
  await win.loadURL(`app://vanishar/index.html${smoke || cameraTest ? '?demo' : ''}`);
  if (cameraTest) { await runCameraTest(); app.exit(0); }
  else if (smoke) {
    try { await smokeTest(); app.exit(0); } catch (e) { console.error('SMOKE FAIL', (e as Error).message); app.exit(1); }
  } else setTimeout(() => void checkForUpdates(win, false), 4000);
});
