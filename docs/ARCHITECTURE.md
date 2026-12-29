# VanishAR v2: investigation and architecture

Labels: **[V]** verified (inspected, run or documented) · **[A]** assumption · **[H]** unverified hypothesis · **[P]** needs a prototype first.

## 1. What v1 was
- [V] One `index.html` (about 100 KB), Canvas2D, nine effects, Three.js overlays, MediaPipe selfie segmentation. No tests, CI, releases, issues or licence.
- [V] Masks were processed pixel by pixel in JavaScript, and effects revealed the plate through growing shapes, so the swap happened while the person was still partly visible.
- [V] "Auto-Estimate" could save the current frame, person included, as the room; auto-inpaint kept changing the saved plate.
- Reused: the ideas (idle bypass, capture countdown, lazy model loading). Rewritten: all rendering, state and gesture code.
- Not in the v2 list, so only in `legacy-web-v1`: dissolve, glitch, ink, shatter, laser, decoy, 3D props, recording, snapshots.

## 2. Decisions

| Problem | Choice | Trade-off |
|---|---|---|
| Share VFX | GLSL ES 3.00 files, manifests, meshes and JSON test vectors; logic is ported to Kotlin | Ports can drift where no vector covers them |
| Hide the swap | Each full effect is opaque at coverage 1; the plate changes only inside that hold | A limb missed by more than the growth margin shows |
| Bats | A dense grid of bats racing across the person, with no cover layer behind them | About 1100 instances are needed even on the lowest tier |
| Android | Kotlin, CameraX, OpenGL ES 3.0, MediaPipe Tasks | MediaPipe has no x86_64 library (arm and 32-bit x86 only) |
| Windows | Electron shell around the web engine, offline | Larger download than a native app, but the same tested effects. Replaces the earlier C++ plan |
| Virtual camera | DirectShow filter from softcam (MIT), renamed, registered by the installer, fed from the app | Works on Windows 10 and 11 in DirectShow apps; Media Foundation only apps do not list it |
| Updates | As in PhoneUse: GitHub releases, notes, Later, checksum (plus signer on Android), system confirmation | Windows is unsigned, so only the checksum protects it |

## 3. Pipelines
Rendering: camera → scene (live, or plate × lighting gain) → effect cover (grown mask) → particles → screen.
In IDLE the raw video is shown and nothing else runs.

Vision: 160×90 analysis buffer; segmentation every second frame during transitions only; box smoothing;
last good mask kept when tracking drops; full-frame cover when there has never been one.
Gestures: hand landmarker at about ten frames a second, only when switched on.

States: `IDLE → CHARGING → COVERING → VANISHED → RESTORING → IDLE`. See `packages/vfx-core/spec/state-machine.json`.

## 3a. Switching and recovery (2.3)
`EffectLifecycle` (TypeScript and Kotlin) is the only owner of the running effect. A request while another effect
runs loads the new one, retracts the old one at double speed, then starts the new one; the newest request wins and a
failed load leaves the old one running. The camera is not part of it.

Each MediaPipe task has its own clock that only moves forward, and is rebuilt after an error, because it rejects an
earlier timestamp and stays broken after any error. That was the Portal freeze: the frame loop passed the animation
frame time and the gesture watcher passed `performance.now()` to the same hand tracker, and the thrown error ended
the frame loop. The loop now also catches errors and returns to the plain camera.

Shaders are compiled one at a time while idle. A person's adjustments are added around the effect shaders at compile
time (`shaderWrap`), so the designed look is unchanged at default settings and the swap stays hidden at any setting.

## 4. Structure
`packages/vfx-core` · `apps/web` · `apps/android` · `apps/windows` · `docs` · `.github/workflows` · `ci`.

## 5. Limits
- A clean plate cannot show what the camera never saw. Lighting gain handles mild change; a moved camera needs a new photo.
- No device performance has been measured. Quality tiers scale particles and how often the person is detected.
- MediaPipe Tasks, Vite, TypeScript and Electron are Apache-2.0 or MIT. Meshes and shaders are original.
  The repository has no licence yet.

Releases and signing: [RELEASING.md](RELEASING.md).
