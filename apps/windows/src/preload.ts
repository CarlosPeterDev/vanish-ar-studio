// The only thing the page can do in the desktop shell beyond a browser: hand a picture to the virtual camera.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('vanishCamera', {
  /** Sends one RGBA frame. Resolves true while another app is watching the camera. */
  send: (rgba: ArrayBuffer): Promise<boolean> => ipcRenderer.invoke('camera-frame', rgba),
});
