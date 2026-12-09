# Core

Meridian Core: the family's IDE page, the manifest, and the stations the manifest names.

- Kind: app · state: planned · home: core
- Package `com.meridian.core`, minSdk 26, targetSdk 35. versionCode is in conf/version.properties and must stay above 163.
- Build: `sh tools/build-core.sh` (that is `tools/build-app.sh core`). CI: `.github/workflows/core.yml`.

## Not ported (do not add them until they exist)

- `app.meridian.core.OpenPairing` — the activity-alias the other apps used to open pairing. Not in this manifest.
- `app.meridian.core.install.InstallStatusReceiver` — the install-status receiver. Not in this manifest.
- `app.meridian.core.MainActivity` — the old Compose screens. The IDE page replaced them.
- `com.meridian.hub.LearnDaily` — library/learn-export replaces it. Not a component of this manifest.

## Connected later (the method bodies)

`com.meridian.core.CoreActivity` loads `assets/www/index.html` and exposes `MeridianCore.call` / `MeridianCore.start`. Both answer `{"ok":false,"why":"not connected"}`. The page's panels are wired to the method names; the Java behind them is not written here. `?mock=1` runs the page without that Java.

`phone/elevation`'s `libmeridian_spake2` (src/android/cpp, boringssl prefab) is not built by `tools/build-app.sh`. The boringssl pin is checked; the `.so` is not in the APK until that cmake build is added. Pairing that loads `Spake2Context` needs it.

## Page

`web/assets.json` points at front/theme, front/shell's watch and core/secrets. It does not copy those files. Secrets are loaded before the watch.
