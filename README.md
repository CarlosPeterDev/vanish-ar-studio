# VanishAR

Point a camera at yourself, photograph the empty room, then vanish behind an effect.

Apps for **Android**, **Windows** and the **web**, sharing the same effects. Camera pictures are processed on your device and are not uploaded.
Google's MediaPipe library, used to find the person, says it can send Google usage and performance metrics.

Download from the [latest release](../../releases/latest). The old one-file web app is unchanged in the
[`legacy-web-v1`](../../tree/legacy-web-v1) branch.

40 effects, each with its own hand gesture. The apps have a tutorial that draws every one.

| Effect | Gesture | Effect | Gesture |
|---|---|---|---|
| Instant Vanish | Close your hand | Gold Dust | Swipe up |
| Invisible Cloak | Flat hand sideways | Bat Swarm | Wave |
| Liquid Body | Open hand down | Deep Freeze | Two fists |
| Glass Shatter | Pull apart | Mystic Portal | Clap |
| Dust Snap | OK sign | Sandstorm | Swipe left |
| Ember Cloak | Thumbs up | Shadow Smoke | Swipe down |
| Arc Lightning | Rock sign | Digital Glitch | Swipe right |
| Hologram Off | Four fingers | Ghost Fade | Peace sign |
| Melt Away | Thumbs down | Water Ripple | Two fingers together |
| Sliced Away | Point sideways | Light Beam | Point up |
| Ink Bleed | Point down | Pixel Teleport | Three fingers |
| Cosmic Void | Two index fingers | Bubble Burst | Little finger |
| Rose Petals | Double peace | Butterflies | Love sign |
| Hand Window | Two L frames | Hand Magic | Both palms up |
| Fireball | L shape | Electric Hands | Three with thumb |
| Energy Orb | Two thumbs up | Frost Magic | Peace upside down |
| Galaxy in Hand | Thumb sideways | Fairy Dust | Call me |
| Optical Cloaking | Double OK | Hologram Disintegration | Double love sign |
| Armor Scan | Double rock sign | Quantum Teleport | Double three |
| Energy Shield | Double call me | Reality Break | Two little fingers |

To come back, repeat the effect's gesture, or close your hand and open it. Thumbs down stops the live effects
(hand window, hand magic and Energy Shield). Choose another effect at any time: it takes over from the running one.

**Settings** change colours, speed, durations and particles per effect, and keep named profiles. Not every control
applies to every effect; only those that do are shown. Particle lifetime and emission rate are not adjustable.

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
| Effect switching, failed loading, profiles | Unit tested; switching also tested in a browser |
| Portal freeze | Reproduced in CI, then tested in CI with the real models on a fake camera (web engine, which the Windows app uses) |
| Web effects: the swap stays hidden | Pixel tested on a synthetic scene |
| Android app | CI builds it, compiles every effect and runs one vanish on an emulator |
| Android person and hand tracking | **Not tested**: the models cannot run on the CI emulator |
| Windows app | CI starts the packaged app and runs one vanish on a demo scene |
| Windows virtual camera | CI installs it, another program reads the live and the vanished picture from it, uninstall removes it. Not tried in Zoom or a browser |
| The 40 gestures | Each is told apart from the others using computer-generated hand shapes only |
| Real person on a real camera, speed on real devices, gestures with real hands | **Not tested** |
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

`npm test`, `npm run typecheck`, `npm run build`, `npm run test:render`, and `node apps/web/test/camera.mjs`
(needs the models: `node scripts/fetch-models.mjs apps/web/public/models`).
Design and decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
