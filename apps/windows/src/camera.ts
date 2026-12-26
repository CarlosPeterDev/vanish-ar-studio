// Feeds "VanishAR Camera". The DirectShow filter is registered by the installer; this side sends it frames.
import { app, ipcMain } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import koffi from 'koffi';

export const WIDTH = 1280, HEIGHT = 720;

export function startCamera(): boolean {
  const dll = app.isPackaged ? join(process.resourcesPath, 'camera', 'softcam.dll') : join(__dirname, '..', 'camera', 'softcam.dll');
  let send: (rgba: ArrayBuffer) => boolean = () => false;
  let ready = false;
  if (process.platform === 'win32' && existsSync(dll)) {
    try {
      const lib = koffi.load(dll);
      const create = lib.func('void *scCreateCamera(int width, int height, float framerate)');
      const frame = lib.func('void scSendFrame(void *camera, const uint8_t *image)');
      const connected = lib.func('bool scIsConnected(void *camera)');
      const camera = create(WIDTH, HEIGHT, 0); // 0: send at once, never block the app
      if (camera) {
        const bgr = Buffer.alloc(WIDTH * HEIGHT * 3);
        send = (rgba) => {
          const src = new Uint8Array(rgba);
          if (src.length !== WIDTH * HEIGHT * 4) return false;
          for (let i = 0, o = 0; i < src.length; i += 4, o += 3) { bgr[o] = src[i + 2]; bgr[o + 1] = src[i + 1]; bgr[o + 2] = src[i]; }
          frame(camera, bgr);
          return connected(camera) as boolean;
        };
        ready = true;
      }
    } catch (e) {
      console.error('camera', e);
    }
  }
  ipcMain.handle('camera-frame', (_e, rgba: ArrayBuffer) => send(rgba));
  return ready;
}
