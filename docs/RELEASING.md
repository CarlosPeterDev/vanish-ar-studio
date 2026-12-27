# Releasing

## Signing
The Android key is `apps/android/signing/vanishar.keystore`, committed on purpose so that every build has the
same signature and installs over the one before. **The key is public**: anyone can sign an APK that Android
accepts as an update of VanishAR, so only install APKs from this repository's releases. Never replace the key;
installed apps could no longer be updated. Do not publish this package to a store with this key.

The Windows installer is not code signed, so SmartScreen warns on first run ("More info" → "Run anyway").
Its update check verifies the SHA-256 published with the release.

## Stable releases
1. Add a `## x.y.z` section to `CHANGELOG.md` containing `What's new:` and `Fixed:`. The apps show it to users.
2. Run the **Release** workflow with the version `x.y.z`, or push the tag `vx.y.z`.

It publishes the APK, the Windows installer and `SHA256SUMS.txt`. Installed apps find it under **Updates**.

## Test builds
Run the **Release** workflow and leave the version empty. It publishes a pre-release called **Test build**,
which the apps' updaters ignore.
