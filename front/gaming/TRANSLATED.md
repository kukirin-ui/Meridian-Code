# Gaming — old class to new class

Old tree: Clean-Meridian `5cc46d73`, `apps/gaming/android/smali`. 55 classes under `com.meridian.shell`, 6 under `io.nayuki.qrcodegen`. A single-letter class is a folded runnable, callback, or desugar bridge. It is not a new Java file.

The screen is `front/shell`'s `com.meridian.shell.MainActivity`. Gaming adds `GamingShell` and the bridge. There is no second `MainActivity` and no second `Deck` (Chat already has `com.meridian.shell.Deck`). The old `MainActivity$Deck` is `GamingPhone`.

## Named classes

| Old | Now |
|---|---|
| `MainActivity` | covered by `front/shell` `com.meridian.shell.MainActivity` (window, keyboard, WebView, family pull, Termux receiver wiring) |
| `MainActivity$Deck` | `com.meridian.shell.GamingPhone` plus the stations that class calls |
| `TermuxResult` | covered by `front/shell` `com.meridian.shell.TermuxResult` |
| `FamilyPrefs` | covered by `bus/link` `com.meridian.shell.FamilyPrefs`. Authority in this manifest is `com.meridian.shell.gaming.familyprefs` |
| `FamilyPrefs$Link` | covered by `bus/link` `FamilyPrefs.Link` |
| `ProfileWatchService` | `com.meridian.shell.ProfileWatchService` |
| `GameBubbleService` | `com.meridian.shell.GameBubbleService` |
| `GameScan` | not smali. Old `build-java`, kept as `com.meridian.shell.GameScan` |

## Folded into a class that exists

| Old | Now |
|---|---|
| `C` `s` `t` `u` `v` `x` `y` | covered by `front/shell` `MainActivity` (insets, network callback, `meridianSignal` / `meridianLinked`, global layout, back-press callback, chrome client, view client) |
| `q` `r` | desugar bridges (insets, thermal, usage stats, window). Inlined at the call |
| `a` | desugar bridges (`SignalStrength`, keystore, cutout). Inlined at the call |
| `A` `B` `w` | Termux permission, "checking"/"timeout", and the blocked-command text. Covered by `phone/termux-jobs` `TermuxBridge`. Not copied |
| `S` `T` `Q` `P` `U` | show keyboard, hide keyboard, the delayed hide, clipboard, haptic. Covered by `phone/device-actions` `DeviceBridge` |
| `H` | launch-intent open. Covered by `phone/apps` `AppsBridge.openApp` |
| `N` | `ACTION_VIEW`. `GamingPhone.open` |
| `O` | `ACTION_SEND`. `GamingPhone.share` |
| `M` `W` `p` | settings fallback, write-settings / DND, `game_profiles`. `GamingPhone` profiles methods and `ProfileWatchService` |
| `Y` `X` | kill list and its comparator. Covered by `hardware/task-killer`. Not copied |
| `g` `e` `f` `b` | elevation bind, service connection, the result holder, rish / Termux bash / su. `GamingShellRun` once. `b` also held device-fact strings; those are `GamingRead.deviceFacts` |
| `d` `c` `D` `E` | bench engine, worker, heat, the error runnable that the caller discards. `GamingBench` and `GamingPhone.benchNativeStart` |
| `F` `z` `l` | create-document, write the card, `onBenchSaved`. `GamingPhone.saveBenchCard` / `result`. `l` also carried the bubble's gfxinfo probe; that part is `GameBubbleService` |
| `K` `L` | GitHub release page count and `onDownloads`. `GamingPhone.loadDownloads` |
| `J` | Cloudflare speed sample. `GamingSpeed` |
| `G` | development-settings intent. `GameBubbleService` (refresh-rate guide) |
| `m` `n` `o` | fps probe thread, drag, button clicks. `GameBubbleService` |
| `h` `i` `j` | downloads, open pairing, Core state, the familyprefs URI. Covered by `bus/link` `CoreLink` |
| `k` | family-prefs changed receiver. Covered by `FamilyPrefs.Link` |

## QR

Not translated from smali. Upstream Nayuki Java (MIT) in `third/qrcodegen`:

| Old | Now |
|---|---|
| `QrCode` | `io.nayuki.qrcodegen.QrCode` |
| `QrCode$Ecc` | `QrCode.Ecc` |
| `QrSegment` | `io.nayuki.qrcodegen.QrSegment` |
| `QrSegment$Mode` | `QrSegment.Mode` |
| `BitBuffer` | `io.nayuki.qrcodegen.BitBuffer` |
| `DataTooLongException` | `io.nayuki.qrcodegen.DataTooLongException` |

`GamingPhone.qrMatrix` calls `QrCode.encodeText`. `@SuppressWarnings("serial")` is on the exception so this repo's `-Werror` accepts the upstream class. No other edit.

## Readings

`GamingRead` is `Deck.probe`, `Deck.status`, `signalBars`, `networkName`, `networkPosture`, `deviceFacts`, `installedApps`. `sysRead` is `hardware/system` `SysFiles.read`. `batteryTemp` is `hardware/battery` `BatteryTemp.read` (int, tenths of a degree, `-1000` unknown).

What the smali does, including the parts that look unfinished:

- Probe cache is 80 ms, on `GamingRead`, not on the shared activity.
- Thermal zones are `GamingBench.thermalZones()` (`MainActivity.R`): `{name, c}`. The page's `benchProbeSnap` reads `z.temp`, so that average stays 0. That is the old pair of files, not a new key.
- The GL strings stay empty. The smali stores `EGL_NO_DISPLAY` and never calls `eglGetDisplay`, then still has the `glGetString` block underneath. It does not run.
- `signalBars` failure is `{"kind":"none","level":0}`.
- `networkPosture` puts `error=posture` on the object it already filled, and still returns that object.

Not called from here: `hardware/profiles` `GamePosture`. The watcher still runs `cmd game mode 2` / `cmd game mode 1`. The bubble's "Run kill list" starts `MainActivity` with `run_kill_list`. Nothing in the old tree reads that extra, so `KillerAndroid` is not called from the bubble.

## Pages in the scheme

These pages are drawn with `MeridianTW` (one screen per section, at most five sections, one row per setting). The family rows (Look, Feel, Internet, licences) come from `MfxFamily.parts`, which calls that same scheme.

| Page | Sections |
|---|---|
| Settings | Look · Feel · Internet · Gaming · More |
| Language | Language |
| System | Device · OS |
| Hardware | Processor · GPU · Display · Memory · Storage |
| Battery | Charge · Thermals |
| Security | Posture · Listening |
| Documentation | Docs |
| Privacy | Privacy |
| About | This app · Family |
| Support | Support |
