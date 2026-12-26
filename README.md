# VanishAR

Point a camera at yourself, photograph the empty room, then vanish behind an effect.

Apps for **Android**, **Windows** and the **web**, sharing the same effects. Camera pictures are processed on your device and are not uploaded.
Google's MediaPipe library, used to find the person, says it can send Google usage and performance metrics.

**No stable release yet.** See [docs/RELEASING.md](docs/RELEASING.md). The old one-file web app is unchanged in the
[`legacy-web-v1`](../../tree/legacy-web-v1) branch.

Effects: Bat Swarm, Mystic Portal, Ember Cloak, Shadow Smoke, Arc Lightning, Pixel Dissolve, Void Vortex,
Hand Window, Instant Vanish. Gestures (optional): wave to vanish or return, clap for the portal.

## Install
From the [Releases](../../releases) page download the `.apk` (Android 10 or newer) or `VanishAR-Setup-….exe`
(Windows 10 or 11). Android asks you to allow installing from your browser; Windows SmartScreen needs
"More info" → "Run anyway" because the installer is not code signed.

Stand the phone or webcam still, **capture the empty room**, step back in, press **Vanish**.

**Windows in video calls:** there is no built-in virtual camera yet. In VanishAR press `Ctrl+Alt+O` for a clean
picture, add it to [OBS](https://obsproject.com) with *Window Capture*, then *Start Virtual Camera*.
Hotkeys: `Ctrl+Alt+V` vanish, `Ctrl+Alt+R` restore, `Ctrl+Alt+C` capture the room.

## What has been checked
| Part | Status |
|---|---|
| Shared logic (TypeScript and Kotlin against the same vectors) | Unit tested |
| Web effects: the swap stays hidden | Pixel tested on a synthetic scene |
| Android app | CI builds it, compiles every effect and runs one vanish on an emulator |
| Android person and hand tracking | **Not tested**: the models cannot run on the CI emulator |
| Windows app | CI starts the packaged app, runs one vanish on a demo scene, installs and uninstalls it |
| Real person on a real camera, speed on real devices, hand gestures | **Not tested** |
| Upgrading from one release to the next | **Not tested** (needs two stable releases) |
| Native "VanishAR Camera" virtual camera, code signing | Not implemented |

## Run the web app

Needs [Node.js](https://nodejs.org) 22 or newer.

```
npm ci
npm run dev
```

Open the address it prints, on the same computer, and allow the camera. Then:

1. Press **Capture room in 5s** and step out of the picture.
2. Check the photo and press **Use this photo**.
3. Step back in and press **Vanish**. Press **Restore** to come back.

The first Bat Swarm downloads the person-tracking model, so it needs internet.
Add `?demo` to the address to try it without a camera.

## Develop

`npm test`, `npm run typecheck`, `npm run build`, `npm run test:render`.
Design and decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
