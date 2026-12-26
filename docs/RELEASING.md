# Releasing

## Test builds
GitHub → **Actions** → **Release** → **Run workflow**, leave the version empty. This publishes a pre-release
called **Test build** with a debug-signed APK and the Windows installer. Never upload it to a store. The apps'
updaters ignore pre-releases.

## Stable releases
1. Add four repository secrets (**Settings → Secrets and variables → Actions**). The same values used for
   PhoneUse work:
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
2. Add a `## x.y.z` section to `CHANGELOG.md` containing `What's new:` and `Fixed:`. The apps show it to users.
3. Run the **Release** workflow with the version `x.y.z`, or push the tag `vx.y.z`.

It publishes the APK, the Play bundle (AAB), the Windows installer and `SHA256SUMS.txt`.
Keep the keystore safe: without it, installed apps can never be updated.

## Google Play
Before the first upload, choose **use your own app signing key** in Play App Signing and give it the same
key. Otherwise Play installs and GitHub APKs cannot update each other. The `play` bundle has no self-updater.

## Signing Windows
The installer is not code signed, so SmartScreen warns on first run ("More info" → "Run anyway").
The update check still verifies the SHA-256 published with the release.

## Testing an upgrade
Release `2.0.0`, install it, release `2.0.1`, then use **Updates** inside each app.
