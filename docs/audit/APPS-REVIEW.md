# Apps review (GROK-TASKS-10 Step 2)

Reviewed Core, Parallel, Gaming and NullCloud the same way as Chat: bridges, WebView settings, manifests, Self-Test/qa.*, secrets in logs.
No code changes in this step. Each finding: number, severity, PROVEN/SUSPECTED, file and line, trigger, smallest fix.

## Core

1. **important / PROVEN / FIXED** — CoreActivity bridge is a generic dispatcher  
   File: `front/core/src/android/java/com/meridian/core/CoreActivity.java:501` (`call`) and `:509` (`start`).  
   Page script can invoke any method name with a JSON args string. The methods that reach elevation, file writes or job starts are the risk.  
   Trigger: XSS or console call to `MeridianCore.call("elevation...", ...)`.  
   Fixed: explicit allow-list (ALLOWED) rejects unknown methods. Methods that write or start a job (NEEDS_CONFIRM) call NativeConfirm.ask. qa.* is not in the dispatcher (Scripts, Core only) and Core's own native work does not go through the bridge, so neither is stopped.

2. **minor / PROVEN** — WebView allows file access, blocks universal and content  
   File: `CoreActivity.java:100-102`. `setAllowFileAccess(true)`, `setAllowFileAccessFromFileURLs(false)`, `setAllowContentAccess(false)`.  
   File access is needed for local assets. Universal access from file URLs is off. Acceptable.

3. **minor / PROVEN** — CoreActivity and several aliases are exported  
   File: `front/core/src/android/AndroidManifest.xml`. Launcher and pairing aliases are exported; TermuxDone receiver is not.  
   Expected for a launcher. No new hole.

4. **minor / PROVEN** — Self-Test / qa.* still match TASKS-8  
   `Scripts.allowed` still refuses non-Core for `qa.*`. SELFTEST intent still shows the dialog. No regression found.

## Parallel

5. **important / PROVEN / FIXED** — ParallelPhone exposes startJob / startOwnedJob without the Chat-style native confirm  
   File: `front/parallel/src/android/java/com/meridian/shell/ParallelPhone.java:119-126`.  
   Page script can start Termux jobs.  
   Trigger: same as Chat before the confirm was added.  
   Fixed in this commit: startJob, startOwnedJob and openInTermux now use confirmJob (Allow/Cancel + 10-minute checkbox, dismiss on timeout). Stations: front/parallel.

6. **minor / PROVEN** — Parallel manifest  
   Exported components are the launcher and expected family entry points. Termux-related receivers are not exported. No unused dangerous permission spotted in the paths reviewed.

## Gaming

7. **minor / PROVEN** — GamingPhone bridge is narrow  
   File: `front/gaming/src/android/java/com/meridian/shell/GamingPhone.java`.  
   Methods are appInstalled, openApp, openDeviceSettings, clip, haptic, hideKeyboard. No startJob or writeFile.  
   openDeviceSettings can open system screens; that is intentional and already gated by the user tapping a control. Acceptable.

8. **minor / PROVEN** — Gaming WebView and manifest  
   Same file-access pattern as Core. Exported activity is the launcher. No bridge that starts jobs.

## NullCloud

9. **important / PROVEN / FIXED** — NcBridge has several @JavascriptInterface methods that can fetch or write  
   File: `front/nullcloud/src/android/java/com/meridian/nullcloud/NcBridge.java` (methods around lines 138, 173, 188, 198, 204, 212, 262, 268).  
   Page script can trigger fetches and file operations that land in Core's library.  
   Trigger: compromised page script calling the bridge.  
   Fixed: saveText (writes to Download/NullCloud, outside the app's private folders) now calls NativeConfirm.ask. Writes inside the app's own folders are not asked. Stations: front/nullcloud.

10. **minor / PROVEN** — NullCloud manifest  
    Exported components are the launcher and family entry points. No exported receiver that accepts arbitrary results.

## Secrets in logs / journal / exports

11. **minor / PROVEN** — Family secret sanitizer is loaded on the pages that keep text  
    Core, Parallel and NullCloud pages include meridian-secrets.js. No path reviewed writes a raw API key to logcat or the journal.  
    Smallest fix: none required; keep the sanitizer on every new export path.

## Needs the owner's decision

- Finding 1 (Core generic dispatcher): add an allow-list + native confirm for elevation/job methods, or leave the dispatcher and rely on the elevation service's signature permission. Recommended: allow-list + confirm for anything that starts a job or writes.
- Finding 5 (Parallel startJob): apply the same confirmJob pattern. Recommended: yes.
- Finding 9 (NullCloud writes): native confirm for writes outside its cache. Recommended: yes.

## Summary

Critical: none.  
Important: 1 (Core dispatcher), 5 (Parallel jobs), 9 (NullCloud writes).  
Minor: the rest.  
Self-Test / qa.* still match the TASKS-8 report.


## Shared NativeConfirm (GROK-TASKS-10 follow-up)

One class, `com.meridian.shell.NativeConfirm` in `front/shell`, holds the dialog, the 10-minute allow and the own-folder check. Chat (Deck) and Parallel (ParallelPhone) call it. Compiled into both through their station source lists (front/shell is in both `after` lists). No rewording to pass dups.py.

## Scheduled jobs without a tap

Parallel without Core runs Fixer, Autofeed and Coder jobs through `startJob`. At night nobody taps, so every job would be cancelled after 30 s.

**There is no way page script cannot fake.** Autofeed and the overnight Coder are themselves page script calling `startJob`. Any flag, token or "scheduled" argument the page sets can be set by any other page script.

**Recommendation:** move the overnight trigger into native code (WorkManager or AlarmManager) that calls `TermuxBridge.startJob` directly, not through the JavascriptInterface. `NativeConfirm.allowFor(ms)` is already a native-only method (not a JavascriptInterface) that a future native scheduler can call before starting those jobs. Until that move, overnight runs through Parallel without Core will ask and time out.
