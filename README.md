# TMG Android

Standalone Android edition of **TMG Studio** (by Time And Time Studio) — a mobile-first game & script IDE with built-in **TME** / **TSL** engine, **Pixel Editor**, **Tile Map**, and **Tile Set** tools, built entirely via manual Android SDK CLI (`aapt2` -> `javac` -> `d8` -> `zipalign` -> `apksigner`) with no Android Studio and no Gradle.

## Features

- **Offline Local Engine & Server:** Embedded Java HTTP server (`LocalHttpServer` + `ApiRouter`) and WebView-backed JS engine bridge (`JsEngineBridge`) running locally on `localhost`.
- **Documents Storage:** Projects are stored in the device's `Documents/TMG` directory (`Environment.DIRECTORY_DOCUMENTS/TMG`). Creating or opening projects requires All Files Access permission.
- **Mobile IDE Layout:**
  - Responsive portrait and landscape layouts with touch-drag panel resizing and portrait camera-cutout safe top padding.
  - Separate in-app **TMG Preview** tab (`PreviewActivity`) visible in Android Recents alongside the editor.
  - Collapsible, draggable floating toolbar (starts collapsed at bottom-right; tap to expand/collapse, drag to move even while collapsed) with Undo, Redo, Outdent, Indent, Enter, Hold-to-Delete, Find, Keyboard toggle, Rotate, and Custom Toolbar ordering.
  - Responsive Spotify bar (dedicated bar above the path bar in portrait, merged into the status bar in wide landscape).
- **Built-in Creative Tools:**
  - **Pixel Editor** (`tool/pixel`) with collapsible Size, Color, Layers, and Frames panels.
  - **Tile Map** (`tool/map`) and **Tile Set** (`tool/tileset`) with collapsible sections and mobile-friendly menus.
- **In-App GitHub Release Update Checker** (`/api/app-update/check`).

## Project Structure

- `android/src/com/timeandtimestudio/tmg/` — Native Android Java source (`MainActivity`, `PreviewActivity`, `LocalHttpServer`, `ApiRouter`, `ProjectManager`, `AssetExtractor`, `JsEngineBridge`, `MimeTypes`).
- `android/assets-extra/` — Mobile UI enhancements (`android.css`, `android-ui.js`, `android-tool.css`, `android-tool.js`, `android-update.js`).
- `android/build-apk.sh` — Full manual CLI build & signing script.
- `android/setup-sdk.sh` — Downloads minimal Android SDK CLI (`build-tools/35.0.0`, `platforms/android-35`, `platform-tools`).
- `public/` — TMG IDE web frontend and documentation.
- `tool/` — Pixel Editor, Tile Map, and Tile Set tools.
- `TME/`, `TSL/` — Game engine and scripting libraries.
- `.github/workflows/android-release.yml` — Automated signed APK build & GitHub Release workflow.

## Manual CLI Build

1. Install the minimal Android SDK CLI tools (once):

```bash
./android/setup-sdk.sh
```

2. Build and sign the release APK:

```bash
./android/build-apk.sh --release
```

Output APK: `dist/android/tmg-1.0.0-release.apk`

3. Install on a connected Android device via ADB:

```bash
./android/.sdk/platform-tools/adb push dist/android/tmg-1.0.0-release.apk /data/local/tmp/tmg.apk
./android/.sdk/platform-tools/adb shell pm install -r /data/local/tmp/tmg.apk
./android/.sdk/platform-tools/adb shell rm -f /data/local/tmp/tmg.apk
```
