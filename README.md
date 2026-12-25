# vanish-ar-studio

A browser-based camera effects studio built around a single self-contained `index.html`.

## Features

- **9 progressive vanish and restore effects:** bats, dissolve, portal, glitch, ink, shatter, shadow, laser, and decoy.
- **Clean-plate compositing:** the active effect progressively reveals the captured background only in the pixels it reaches; the subject remains visible elsewhere until the transition completes.
- **Phone-aware rendering:** smaller output and camera capture dimensions on narrow screens, adjustable processing scale, FPS cap, and adaptive quality tiers.
- **Segmentation options:** MediaPipe selfie segmentation with an offline colour-difference fallback.
- **Optional 3D props:** procedural Three.js overlays and an external GLB/GLTF loader, initialized only when needed.
- **Recording and snapshots:** browser-supported video recording and PNG snapshots.

## Run

Serve the page from **HTTPS or localhost** so the browser can request camera permission. Open `index.html`, allow camera access, step out of frame, and capture a clean background plate before returning to the frame.

The Auto-Inpaint control gently adapts the plate using visible background pixels; it is not a neural inpainting model and cannot reconstruct background that the camera never sees.
