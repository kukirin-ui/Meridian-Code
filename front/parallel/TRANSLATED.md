# Parallel — old class to new class

Old tree: Clean-Meridian `5cc46d73`, `apps/parallel/android/smali`. One `android/hardware/biometrics/BiometricPrompt$AuthenticationCallback.smali` is Android's stub. It is not in this APK. The screen is `front/shell`'s `com.meridian.shell.MainActivity`. Parallel adds `ParallelShell` and `ParallelPhone`. There is no second `MainActivity`.

## Named classes

| Old | Now |
|---|---|
| `MainActivity` | `front/shell` `com.meridian.shell.MainActivity` |
| `MainActivity$Deck` | `com.meridian.shell.ParallelPhone`. Calls go to the station that already owns them |
| `TermuxResult` | `front/shell` `com.meridian.shell.TermuxResult` |
| `FamilyPrefs` | `bus/link` `com.meridian.shell.FamilyPrefs`. Authority `com.meridian.parallel.familyprefs` |
| `FamilyPrefs$Link` | `bus/link` `FamilyPrefs.Link` |
| `NetEvidence` | `com.meridian.shell.NetEvidence` (the old `build-java`, not the smali) |
| `FamilyRun` | the manifest alias `FamilyRunEntry` targets `MainActivity`. The class is the old command entry, not a second activity |
| `CoreBridge` `CoreConn` `CoreRes` | `bus/link` `CoreLink` and `CoreElevate`, attached by the shell and `ParallelShell` |
| `BiometricPrompt$AuthenticationCallback` | dropped. The stub is not shipped |

## The bridge

`askNet` and `askNetStart` are not on `ParallelPhone`. The page's `FamilyCloud.ask` goes through `MeridianCloud` (`bus/link` `Port.attach` → `cloud/complete` `Cloud`). `loadPlatforms` / `savePlatforms` stay, so `FamilyCloud.move` can still read the old file once (`Platforms`, keystore alias `meridian.platforms`).

`bond`, `removePath` and `renamePath` are on the stations that own them (`phone/termux-jobs`, `phone/files`). The page points at station files already in Chat's map. Parallel-only scripts stay in `front/parallel/web`. `meridian-diag-tools.js` and `meridian-gen-data.js` are named by the page and are not in the old tree; the page already treats the tools as absent.

## Folded

Single-letter smali (`A`–`S`, `a`–`z`) are the old runnables: keyboard, Termux, the pdf picker (`M`, request `0x1c85`), keep-awake (`r`), speech (`S`). They are inside `ParallelPhone` and the stations it calls, not new files. `B` was the biometric signer. It is not copied.

## Pages in the scheme

These pages are drawn with `MeridianTW` (one screen per section, at most five sections, one row per setting). The family rows (Look, Feel, Internet, licences) come from `MfxFamily.parts`, which calls that same scheme. Job cards, the console, Labs and the tools desk stay as they are.

| Page | Sections |
|---|---|
| Settings | Look · Feel · Internet · Parallel · More |
| Language | Language |
| Documentation | Docs |
| Privacy | Privacy |
| About | This app · Links · Family |
| Support | Support |
| Model fit | Fit |
| Phone | Monitor · Work · Root · GPU · ADB |

