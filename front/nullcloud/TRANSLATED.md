# NullCloud — old class to new class

Old tree: Clean-Meridian `5cc46d73`, `apps/nullcloud/android/smali` and `smali_classes2`. 33 classes. The screen is `front/shell`'s `com.meridian.shell.MainActivity`. NullCloud adds `NullShell`, `NullPhone` and the moved Java. There is no second `MainActivity`. `FamilyAsk` and `NcFamily` read Chat's brain through `bus/link` `BrainLink.shared`. They do not query that provider themselves.

## Named classes

| Old | Now |
|---|---|
| `MainActivity` | `front/shell` `com.meridian.shell.MainActivity`. A share while the screen is open is `ShellApp.newIntent` |
| `MainActivity$Bridge` | `com.meridian.nullcloud.NullPhone`, as `window.MeridianPhone`. Calls go to the station that already owns them |
| `FamilyPrefs` | `bus/link` `com.meridian.shell.FamilyPrefs`. Authority `com.meridian.nullcloud.familyprefs` |
| `FamilyPrefs$Link` | `bus/link` `FamilyPrefs.Link`, attached by the shell as `MeridianFamily` |
| `b` | `bus/link` `CoreLink`, attached by the shell as `MeridianCoreLink` |
| `FamilyAsk` | `com.meridian.nullcloud.FamilyAsk`. Authority `com.meridian.nullcloud.ask` |
| `NcFamily` | `com.meridian.nullcloud.NcFamily`. `brain` is `BrainLink.shared` |
| `NcBridge` and `NcBridge$1`–`$7` | `com.meridian.nullcloud.NcBridge`, as `window.NC`. The shell owns the activity |
| `NcPdf` `NcPdf$Result` | `com.meridian.nullcloud.NcPdf` |
| `NcPrompts` | `com.meridian.nullcloud.NcPrompts` |
| `NcNet` `NcRadar` `NcStudio` | the old `build-java`, same package. `NcStudio` is `window.MeridianStudio` |

`NcNet` and `NcRadar` were not in the 33. They are the old `build-java`, moved with the rest.

## The bridge

`NullPhone` keeps what the page calls: `haptic`, `copy`, `hideKeyboard` (`phone/device-actions`), `openApp` (`phone/apps`, still only `com.meridian.*`), `openUrl` (`front/shell` `Links.allowOpen`), `share`, `version`, `ready`. `ready` delivers a shared text (`window.ncShared`) or PDF.

Not on `NullPhone`: `hasToken`, `setToken`, `server`, `setServer`, `request`, `termux`, `termuxSettings`, `pickPdf`, `appInstalled`, `sysRead`, `batteryTemp`. The page does not call them. Termux, the PDF picker and "is this package installed" are `NC`. The Python server those methods talked to is gone.

## Folded

| Old | What it was |
|---|---|
| `a` | Core open and Downloads. `CoreLink` |
| `c` | `content://com.meridian.core.familyprefs/state`. `CoreLink` |
| `d` `j` `o` `p` `i` | the old `request()` to NullCloud's own server (`ncChunk`, `ncDone`). Not copied |
| `e` `g` `m` `n` | runnables: the share, the UI thread, haptics, open, share sheet. Inside `NullPhone` and `Page` |
| `f` | family-prefs change. `FamilyPrefs.Link` |
| `h` | `ValueCallback` for script. `Page.call` |
| `k` | `WebViewClient` (`onRenderProcessGone`, `shouldOverrideUrlLoading`). The shell's `Crash` and `LinkGuard` |
| `l` | the old Termux result (`ncTermux`, the token server). `NC.termux` answers `ncTermuxResult`; the shell's `TermuxResult` is the shared receiver |

## Pages in the scheme

These pages are drawn with `MeridianTW` (one screen per section, at most five sections, one row per setting). The family rows (Look, Feel, Internet, licences) come from `MfxFamily.parts`, which calls that same scheme. Studio settings are the same rows, from `NcStudio.settingsHtml`. Home, Read, Library and the model page stay as they are.

| Page | Sections |
|---|---|
| Settings | Look · Feel · Internet · Studio · More |
| About | This app · Links · Family |
| Privacy | Privacy |


The page points at station files already in Chat's map. NullCloud-only files stay in `front/nullcloud/web`: `index.html`, `nullcloud-studio.js`, `img/bg/nullcloud.js`, `shared.lock.json`.
