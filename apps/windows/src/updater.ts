// The PhoneUse update flow for the desktop: tell, show what is new, download on request, verify, then ask before installing.
import { app, BrowserWindow, dialog, shell } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checksumFor, findUpdate, RELEASES_URL, type Update } from '../../../packages/vfx-core/src/updates';

interface State { etag?: string; body?: string; dismissed?: string; auto?: boolean }
const file = () => join(app.getPath('userData'), 'updates.json');
const load = (): State => { try { return JSON.parse(readFileSync(file(), 'utf8')) as State; } catch { return {}; } };
const save = (s: State) => writeFileSync(file(), JSON.stringify(s));
const headers = () => ({ 'User-Agent': `VanishAR/${app.getVersion()}` });
let busy = false;

async function latest(): Promise<Update | null> {
  const s = load();
  const r = await fetch(RELEASES_URL, { headers: { ...headers(), ...(s.etag ? { 'If-None-Match': s.etag } : {}) }, signal: AbortSignal.timeout(30_000) });
  if (r.status === 403 || r.status === 429) throw new Error("GitHub's rate limit is used up. Try again later.");
  if (r.status !== 304) {
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    s.body = await r.text();
    s.etag = r.headers.get('etag') ?? undefined;
    save(s);
  }
  return findUpdate(JSON.parse(s.body ?? '[]'), app.getVersion(), '.exe');
}

async function download(win: BrowserWindow, update: Update, signal: AbortSignal): Promise<string> {
  const dir = join(app.getPath('userData'), 'updates');
  mkdirSync(dir, { recursive: true });
  const name = update.name.replace(/[^0-9A-Za-z._-]/g, '_');
  const part = join(dir, `${name}.part`);
  const have = existsSync(part) ? statSync(part).size : 0;
  const r = await fetch(update.url, { headers: { ...headers(), ...(have ? { Range: `bytes=${have}-` } : {}) }, signal });
  if (r.status !== 416) {
    if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`);
    const out = createWriteStream(part, { flags: r.status === 206 ? 'a' : 'w' });
    let done = r.status === 206 ? have : 0;
    try {
      for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
        done += chunk.length;
        if (done > 800_000_000) throw new Error('The file is far too large');
        if (!out.write(chunk)) await new Promise((res) => out.once('drain', res));
        if (update.size) win.setProgressBar(done / update.size);
      }
    } finally {
      await new Promise((res) => out.end(res));
    }
  }
  const data = readFileSync(part);
  if (update.size && data.length < update.size) throw new Error('The download was interrupted');
  const sums = await (await fetch(update.sumsUrl, { headers: headers(), signal })).text();
  const expected = checksumFor(sums, update.name);
  if ((update.size && data.length !== update.size) || !expected || createHash('sha256').update(data).digest('hex') !== expected) {
    rmSync(part);
    throw new Error('The download does not match the published checksum, so it was deleted.');
  }
  const done = join(dir, name);
  renameSync(part, done);
  return done;
}

async function offer(win: BrowserWindow, update: Update) {
  const choice = await dialog.showMessageBox(win, {
    title: 'Update available', message: `VanishAR ${update.version}`,
    detail: `Released ${update.published.slice(0, 10)}\n\n${update.notes.slice(0, 3000)}`,
    buttons: ['Download update', 'Later'], defaultId: 0, cancelId: 1,
  });
  if (choice.response !== 0) { save({ ...load(), dismissed: update.version }); return; }
  const abort = new AbortController();
  const cancel = () => abort.abort();
  win.once('closed', cancel);
  const title = win.getTitle();
  win.setTitle(`${title} (downloading update…)`);
  try {
    const installer = await download(win, update, abort.signal);
    const go = await dialog.showMessageBox(win, {
      message: 'The update is downloaded and verified.',
      detail: 'VanishAR will close and the installer will open. The installer is not code signed yet, so Windows may show a SmartScreen warning.',
      buttons: ['Install now', 'Later'], defaultId: 0, cancelId: 1,
    });
    if (go.response !== 0) return;
    const problem = await shell.openPath(installer); // lets Windows ask for administrator rights
    if (problem) throw new Error(problem);
    app.quit();
  } finally {
    if (!win.isDestroyed()) { win.setProgressBar(-1); win.setTitle(title); win.off('closed', cancel); }
  }
}

export async function checkForUpdates(win: BrowserWindow, asked: boolean) {
  if (busy) return;
  busy = true;
  try {
    if (!asked && load().auto === false) return;
    const update = await latest();
    if (win.isDestroyed()) return;
    if (update && (asked || load().dismissed !== update.version)) await offer(win, update);
    else if (asked) await dialog.showMessageBox(win, { message: `You have the latest version (${app.getVersion()}).` });
  } catch (e) {
    if (asked && !win.isDestroyed()) await dialog.showMessageBox(win, { type: 'warning', message: 'Update not completed', detail: (e as Error).message });
  } finally {
    busy = false;
  }
}

export const autoCheck = () => load().auto !== false;
export const setAutoCheck = (on: boolean) => save({ ...load(), auto: on });
