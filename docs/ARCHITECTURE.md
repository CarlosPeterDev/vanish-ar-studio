# VanishAR v2: investigation and architecture

Labels: **[V]** verified (inspected, run or documented) · **[A]** assumption · **[H]** unverified hypothesis · **[P]** needs a prototype first.

## 1. What v1 was
- [V] One `index.html` (about 100 KB), Canvas2D, nine effects, Three.js overlays, MediaPipe selfie segmentation. No tests, CI, releases, issues or licence.
- [V] Masks were processed pixel by pixel in JavaScript, and effects revealed the plate through growing shapes, so the swap happened while the person was still partly visible.
- [V] "Auto-Estimate" could save the current frame, person included, as the room; auto-inpaint kept changing the saved plate.
- Reused: the ideas (idle bypass, capture countdown, lazy model loading). Rewritten: all rendering, state and gesture code.
- Not in the v2 list, so only in `legacy-web-v1`: dissolve, glitch, ink, shatter, laser, decoy, 3D props, recording, snapshots.

## 2. Decisions

| Problem | Alternatives | Choice and trade-off | Would be invalidated by |
|---|---|---|---|
| Share VFX across platforms | Shared C++/WASM engine; game engine; per-platform rewrite | Share GLSL ES 3.00 sources, manifests, assets and JSON test vectors. Each platform has a small native host. Logic is ported, not linked. | Ports drifting despite the vectors |
| Hide the swap | Particles only; alpha cross-fade | A cover layer grown from the person mask that is opaque at coverage 1, with particles on top. The plate changes only inside that hold. | Segmentation missing a limb by more than the growth margin |
| Flock | Boids in transform feedback; CPU sprites | Stateless instanced mesh: position is a function of (bat, time). Cheap and repeatable, but bats do not react to each other. | Flight looking too regular on real footage |
| Web rendering | WebGPU; Three.js | Plain WebGL2: one dependency fewer and the same shader dialect as Android. No compute shaders. | An effect that needs compute |
| Android | Flutter; Vulkan | Kotlin, CameraX, OpenGL ES 3.0, MediaPipe Tasks, as specified. Flutter would add a texture bridge for no gain here. | |
| Windows inference | Building MediaPipe C++; Windows ML | ONNX Runtime with a converted selfie model (DirectML, CPU fallback). [H] Conversion keeps quality. | [P] Conversion failing. Hand tracking needs two more models. |
| Windows rendering | Direct3D 11 with HLSL; ANGLE | Desktop OpenGL 3.3, same shader bodies with another `#version` line. CPU readback to the camera. | [P] Weak OpenGL drivers |
| Virtual camera | DirectShow filter; kernel driver | `MFCreateVirtualCamera` with a user-mode COM media source. No kernel driver. **Windows 11 only** [V]; Windows 10 would use OBS Virtual Camera. | [P] Target apps not listing it |
| Installer | WiX | Inno Setup. [V] Its authors ask commercial users to buy a licence; the licence text does not require it. | |

## 3. Pipelines
Rendering: camera → scene (live, or plate × lighting gain) → effect cover (grown mask) → particles → screen.
In IDLE the raw video is shown and nothing else runs.

Vision: 160×90 analysis buffer; segmentation every second frame during transitions only; box smoothing;
last good mask kept when tracking drops; full-frame cover when there has never been one.
Gestures (planned): hand landmarker run at low rate while armed. Frame differencing alone cannot tell a wave from other movement.

States: `IDLE → CHARGING → COVERING → VANISHED → RESTORING → IDLE`. See `packages/vfx-core/spec/state-machine.json`.

## 4. Structure
`packages/vfx-core` (shaders, manifests, spec, core logic) · `apps/web` · later `apps/android`, `apps/windows` · `docs` · `.github/workflows`.

## 5. The hard questions
- Comparable quality: [H] yes for Web and Android; Windows depends on the model conversion.
- Weak GPUs: [A] cover and about 200 bats are affordable; no device has been measured. Tiers will scale bat count, mask size and inference rate.
- No GPU: live passthrough and Instant Vanish only. (Today the web app requires WebGL2.)
- Clean plate: it cannot reconstruct what the camera never saw. Per-channel gain handles mild lighting change; moving the camera needs a new photo. Neural inpainting is too slow per frame [A].
- Preview during heavy effects: web inference still runs on the main thread. A worker is planned if real devices stutter.

## 6. Windows virtual camera
- [V] The media source DLL is registered under HKLM, so installation needs administrator rights; it is loaded by the Camera Frame Server service.
- [H] Frames go from the app to the service through shared memory with an explicit access list; the service side creates it.
- [H] DirectShow-only apps also see it.
- [P] Build the smallest source that shows a test pattern, confirm it is listed in the Camera app, a browser and Zoom, then connect the renderer. CI can check registration and enumeration if the runner supports it; a real Windows 11 PC is still needed.

## 7. Releases, signing, updates
- **Play cannot self-update.** [V] A Play build may not replace itself or use `REQUEST_INSTALL_PACKAGES` for that. Two flavours: `play` (In-App Updates) and `github` (checksum and certificate check, then the system installer).
- **One signing identity.** [V] By default Google signs Play installs with its own key. To move between Play and GitHub APKs, supply your own app signing key to Play App Signing **before the first upload**.
- Keys live only in GitHub Actions secrets. Application id: `com.carlospeter.vanishar` (proposed).
- Windows signing: [V] Azure Artifact Signing admits individuals only in the US and Canada. SignPath Foundation is free but needs an open-source licence and an existing release. Until then the installer is unsigned and SmartScreen will warn.
- Updater: GitHub `releases/latest` (skips drafts and prereleases; 60 anonymous requests per hour per IP), a release manifest with size and SHA-256, never installs without consent.

## 8. Testing
Unit tests and conformance vectors · pixel tests of rendered frames (the swap must be invisible) · real model on a fake camera in CI ·
later: instrumented Android tests, Windows enumeration, and manual device checks that CI cannot replace.

## 9. Dependencies and licences
MediaPipe Tasks (Apache-2.0), Vite and Vitest (MIT), TypeScript and Playwright (Apache-2.0); ONNX Runtime (MIT, planned).
Bat mesh and shaders are original. The repository itself has no licence yet.

## 10. Order of work
1. Backup, foundation, core, web bats and instant (done)
2. Web: remaining effects, two-hand window, gestures, tiers, PWA, icons (icons come before any release)
3. Android (builds on GitHub Actions)
4. Windows virtual camera prototype, then renderer and desktop app
5. Release pipeline and updaters, then verification with two versions
