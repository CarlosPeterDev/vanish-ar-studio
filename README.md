# VanishAR

Point a camera at yourself, photograph the empty room, then vanish behind an effect.

Apps for **Android**, **Windows** and the **web**, sharing the same effects. Camera pictures are processed on your device and are not uploaded.
Google's MediaPipe library, used to find the person, says it can send Google usage and performance metrics.

Download from the [latest release](../../releases/latest). The old one-file web app is unchanged in the
[`legacy-web-v1`](../../tree/legacy-web-v1) branch.

Effects: Gold Dust, Instant Vanish, Hand Magic, Hand Window, Bat Swarm, Dust Snap, Mystic Portal, Ember Cloak,
Shadow Smoke, Arc Lightning, Pixel Teleport, Cosmic Void.

Gestures (on by default): close your open hand to vanish and open it to come back; wave toggles; clap starts the portal.

## Install
From the [Releases](../../releases) page download the `.apk` (Android 10 or newer) or `VanishAR-Setup-….exe`
(Windows 10 or 11). Android asks you to allow installing from your browser; Windows SmartScreen needs
"More info" → "Run anyway" because the installer is not code signed.

Stand the phone or webcam still, take the **room photo**, step back in, press **Vanish**. You can take several
pictures, standing somewhere else in each: they are combined into one room without you.

**Updating from a test build:** uninstall the old test app once. Later releases install over each other.
The Android signing key is public on purpose, so only install APKs from this repository (see [docs/RELEASING.md](docs/RELEASING.md)).

**Windows in video calls:** choose **VanishAR Camera** as the camera in Zoom, Chrome, Discord or OBS while VanishAR
is running. Restart an app that was already open. Setup asks for administrator rights to add the camera. It is a
DirectShow camera (built from [softcam](https://github.com/tshino/softcam), MIT), 64-bit only; apps that only use
Windows Media Foundation, such as the built-in Camera app, do not list it.
Hotkeys: `Ctrl+Alt+V` vanish, `Ctrl+Alt+R` restore, `Ctrl+Alt+C` capture the room, `Ctrl+Alt+O` clean output.

## What has been checked
| Part | Status |
|---|---|
| Shared logic (TypeScript and Kotlin against the same vectors) | Unit tested |
| Web effects: the swap stays hidden | Pixel tested on a synthetic scene |
| Android app | CI builds it, compiles every effect and runs one vanish on an emulator |
| Android person and hand tracking | **Not tested**: the models cannot run on the CI emulator |
| Windows app | CI starts the packaged app and runs one vanish on a demo scene |
| Windows virtual camera | CI installs it, another program reads the live and the vanished picture from it, uninstall removes it. Not tried in Zoom or a browser |
| Real person on a real camera, speed on real devices, hand gestures | **Not tested** |
| Upgrading from one release to the next | **Not tested** (needs two stable releases) |
| Code signing for Windows | Not implemented |

## Run the web app

Needs [Node.js](https://nodejs.org) 22 or newer.

```
npm ci
npm run dev
```

Open the address it prints, on the same computer, and allow the camera. Then:

1. Press **Room photo** and step out of the picture, or stand to one side.
2. Check the picture. Add another if part of it is red, then press **Use this room**.
3. Step back in and press **Vanish**. Press **Bring me back** to return.

The first vanish downloads the person-tracking model, so it needs internet.
Add `?demo` to the address to try it without a camera.

## Develop

`npm test`, `npm run typecheck`, `npm run build`, `npm run test:render`.
Design and decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
