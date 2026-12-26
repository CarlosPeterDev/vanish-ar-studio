# VanishAR

Point a camera at yourself, photograph the empty room, then vanish behind an effect.

**v2 is being rebuilt and is not ready for release.** The previous one-file web app, with all of its effects,
is unchanged in the [`legacy-web-v1`](../../tree/legacy-web-v1) branch.

## What works today

| Feature | Status |
|---|---|
| Shared state machine, effect manifests, clean-plate maths, cooldown | Implemented and tested |
| Web: Bat Swarm and Instant Vanish | Tested with rendered frames on a synthetic scene |
| Web: room capture, confirmation, restore | Tested on the synthetic scene |
| Web: real camera and person segmentation | CI runs the model on a fake camera; not tried with a real person |
| Web: lighting match, moved-camera warning | Maths tested; not tried on a real camera |
| Other five effects, gestures, quality tiers, PWA, icons | Not implemented |
| Android, Windows, virtual camera | Not implemented |
| Signed releases and auto-update | Not implemented |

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
