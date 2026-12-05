# TUNNEL for iOS and Android

A native shell (Capacitor 7) around the TUNNEL web app. The app opens the live site, so every feature, fix and language
works in the app the moment it ships on the web — there is nothing app-only and nothing web-only.

Status: **scaffold ready, not yet built or tested on a device.** The Android SDK and Xcode are not available in the
cloud workspace where this was prepared.

## What's here
- `capacitor.config.json` — app id `il.co.tunnel.app`, name `TUNNEL`, opens `server.url`.
  Change `server.url` to the production domain before a store build.
- `www/index.html` — offline screen bundled inside the app (Hebrew, Arabic, English).
- `android/`, `ios/` — native projects with the TUNNEL icon (Cassis `#351E28` + Cool Blue `#D7EFFF`) and splash.
- The web app itself is an installable PWA (manifest, icons, service worker, offline page) — see `e2e/pwa.py`.

## Native features prepared
- Plugins: `@capacitor/push-notifications`, `@capacitor/camera`, `@capacitor/app` (synced into both projects).
- Permissions: Android `POST_NOTIFICATIONS`, `CAMERA`; iOS camera and photo-library usage descriptions.
- The web app's `NativeBridge` (src/components/pwa/native-bridge.tsx) runs only inside the app: after sign-in it asks
  for notification permission, saves the device token (`register_push_device`, migration M65) and opens a
  notification's page when tapped. Tested with a simulated Capacitor bridge in `e2e/native_bridge.py`.
- Still needed to actually send: `google-services.json` (Firebase) in `android/app/`, an APNs key in Firebase or a
  push service, and a server job that sends to `push_devices` — none are connected yet.

## Build (on a developer machine)
1. `cd apps/mobile && npm install && npx cap sync`
2. Android: install Android Studio → `npx cap open android` → Build › Generate Signed Bundle (AAB).
3. iOS: macOS with Xcode → `npx cap open ios` → set the team and bundle id → Archive.

## Needed before store release (Nader's decisions / accounts)
- Apple Developer Program ($99/year) and Google Play Console ($25 once).
- Final production domain for `server.url` and `allowNavigation`.
- Store listing texts, screenshots, privacy policy URL (`/legal/privacy`), support URL.
- Push notifications: Firebase (Android) and APNs key (iOS) — not set up yet.
- Approval to switch Production to brand v2 (the app icon already uses it).

## Store review notes
Apple may reject apps that only wrap a website (guideline 4.2). TUNNEL's app should add native value before
submission, e.g. push notifications for order updates and the camera for uploading print files. Plan these with
the push setup.
