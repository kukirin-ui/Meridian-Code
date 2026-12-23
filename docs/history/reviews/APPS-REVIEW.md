# Apps review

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

4. **minor / PROVEN** — Self-Test / qa.* still match SELFTEST-SECURITY.md  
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

## Summary

Critical: none.  
Important: 1 (Core dispatcher), 5 (Parallel jobs), 9 (NullCloud writes).  
Minor: the rest.  
Self-Test / qa.* still match SELFTEST-SECURITY.md.


## Decisions (TASK1, step 1)

All open decisions above are closed. One class decides: `com.meridian.shell.NativeConfirm`
(front/shell/src/main, plain Java). It is the only place that answers ALLOW, DENY or CONFIRM for what a page asks the
native layer, and the only place that keeps what the owner allowed. Each app's Android side shows the question through
`ConfirmDialog` (front/shell/src/android), which is a dialog and nothing else: it has no rules of its own. The JVM tests
run the very class the apps run (front/shell NativeConfirmTest).

- ALLOW: a rule allows it here and now. DENY: the method, an argument, the identity or the scope is not allowed.
  CONFIRM: known and allowed, but only after the owner taps Allow in a native dialog (no answer in 30 s is No).
- A tap may open a 10-minute window for that scope only (core.ports, core.elevation, core.setup, core.care, core.data,
  core.voice, termux.job, termux.open, file.write). A confirm for one privileged operation never opens another scope.
  Windows close when the app goes to the background (`clear`) and can be closed one by one (`revoke`). Requests that
  arrive together wait for one another (a fair lock): the second sees the window the first opened.

### Trust boundary

- Native (Java in each app's process): the boundary. Core's dispatcher (`CoreActivity.Bridge.call/start` and again
  in `answer`), Parallel's and Chat's Termux bridges (`ParallelPhone`, `Deck`), NullCloud's bridge (`NcBridge`) take
  NativeConfirm's verdict before they act. Page script reaches them only through @JavascriptInterface methods.
- Core's services (Elevation, WorkService, the Caretaker): their own work never goes through a page bridge, so it needs
  no exception and none exists.
- App JavaScript: untrusted. A page-side check may exist as an extra layer (the page bus refuses kind qa from apps), never
  as the only one.

### Core: the dispatcher

Every bridge method has a schema in NativeConfirm (`CORE`): its arguments' names, types, whether each is required, and
their bounds. An unknown method, an unknown argument (such as `caller`, `trusted`, `scheduled`), a wrong type, a value
out of bounds, non-JSON or more than 131,072 characters is DENY, before `answer()` reads anything. The same 70 methods as
the old allow-list, none added or lost.

How an internal Core job is identified: it is not identified through the bridge at all. Self-Test's `qa.*` runs through
`Elevation.runOp` with Core as the caller Android names (phone/elevation `Scripts.allowed`: any other caller is refused),
and Core's scheduled work (WorkService jobs, the Caretaker's upkeep) is started by Core's own code. The bridge has no
method or argument that claims to be internal: `qa.tap` through the bridge is DENY, and `"caller":"selftest"` is DENY
as an unknown argument. When Core's native service is unavailable, the page gets "not connected"; nothing is widened.

The schemas and decisions (generated from the class by printing `NativeConfirm.CORE`):

- `health.state`: ALLOW. Arguments: none
- `gov.state`: ALLOW. Arguments: none
- `board.peek`: ALLOW. Arguments: none
- `roster`: ALLOW. Arguments: none
- `setup.state`: ALLOW. Arguments: none
- `setup.check`: ALLOW. Arguments: none
- `termux.connect`: ALLOW. Arguments: none
- `setup.permit`: ALLOW. Arguments: none
- `termux.install.state`: ALLOW. Arguments: none
- `diagnostics.run`: ALLOW. Arguments: none
- `care.last`: ALLOW. Arguments: none
- `learn.state`: ALLOW. Arguments: none
- `survival`: ALLOW. Arguments: none
- `net.probe`: ALLOW. Arguments: none
- `net.hard.state`: ALLOW. Arguments: none
- `platform.profile`: ALLOW. Arguments: none
- `platform.ensure`: ALLOW. Arguments: none
- `playbooks.state`: ALLOW. Arguments: none
- `knowledge.state`: ALLOW. Arguments: none
- `knowledge.pack`: ALLOW. Arguments: none
- `ports.state`: ALLOW. Arguments: none
- `ports.models`: ALLOW. Arguments: none
- `ports.catalog`: ALLOW. Arguments: none
- `ports.progress`: ALLOW. Arguments: none
- `search.state`: ALLOW. Arguments: none
- `ports.deep`: ALLOW. Arguments: none
- `mode.list`: ALLOW. Arguments: none
- `mode.state`: ALLOW. Arguments: none
- `tlm.phone`: ALLOW. Arguments: none
- `elev.state`: ALLOW. Arguments: none
- `aurora.state`: ALLOW. Arguments: none
- `core.info`: ALLOW. Arguments: none
- `mirror.index`: ALLOW. Arguments: none
- `theme.current`: ALLOW. Arguments: none
- `wallpaper.colour`: ALLOW. Arguments: none
- `board.state`: ALLOW. Arguments: force bool; owner str 0..80 chars matching `[A-Za-z0-9_./-]*`
- `journal.find`: ALLOW. Arguments: thisBuild bool; limit int 1..1000; kind str 0..40 chars matching `[A-Za-z0-9_.-]*`; text str 0..400 chars
- `ports.result`: ALLOW. Arguments: id str (required) 1..80 chars matching `[A-Za-z0-9_.:-]{1,80}`
- `ports.browse`: ALLOW. Arguments: url str (required) 1..2000 chars matching `https://huggingface\.co/\S*`
- `health.repair`: CONFIRM (core.care). Arguments: id str (required) 1..80 chars matching `[A-Za-z0-9_.:-]{1,80}`
- `health.leave`: CONFIRM (core.care). Arguments: id str (required) 1..80 chars matching `[A-Za-z0-9_.:-]{1,80}`
- `health.mode`: CONFIRM (core.care). Arguments: mode str (required) 1..40 chars matching `[a-z-]{1,40}`
- `care.run`: CONFIRM (core.care). Arguments: none
- `learn.run`: CONFIRM (core.care). Arguments: none
- `playbooks.check`: CONFIRM (core.care). Arguments: none
- `net.hard.enable`: CONFIRM (core.care). Arguments: none
- `net.hard.disable`: CONFIRM (core.care). Arguments: none
- `setup.run`: CONFIRM (core.setup). Arguments: none
- `setup.tools`: CONFIRM (core.setup). Arguments: none
- `termux.install`: CONFIRM (core.setup). Arguments: none
- `platform.rebuild`: CONFIRM (core.setup). Arguments: none
- `setup.removeOld`: CONFIRM (core.setup). Arguments: path str (required) 1..500 chars matching `[^\n\x00]*`
- `setup.answer`: CONFIRM (core.setup). Arguments: yes bool (required); id str 0..80 chars matching `[A-Za-z0-9_.:-]*`
- `ports.start`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535
- `ports.stop`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535
- `ports.fetch`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535
- `ports.undo`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535
- `ports.shipped`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535
- `ports.change`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535; key str (required) 1..40 chars matching `[A-Za-z0-9_.-]{1,40}`; value str 0..2000 chars matching `[^\n\x00]*`
- `ports.get`: CONFIRM (core.ports). Arguments: port int (required) 1024..65535; id str 0..200 chars matching `[A-Za-z0-9_./:-]*`; link str 0..2000 chars matching `(https://huggingface\.co/\S*)?`
- `ports.files`: CONFIRM (core.ports). Arguments: op str (required) one of [trash, restore, empty, cancel]; name str 0..180 chars matching `[A-Za-z0-9._-]*`
- `ports.fit`: ALLOW; CONFIRM (core.ports) when {op=[on, off]}. Arguments: op str one of [, read, on, off]
- `turbo`: ALLOW; CONFIRM (core.ports) unless {job=[state]}. Arguments: on bool; job str 0..40 chars matching `[a-z.-]*`
- `elev.pairStart`: CONFIRM (core.elevation). Arguments: none
- `elev.reconnect`: CONFIRM (core.elevation). Arguments: none
- `elev.usb`: CONFIRM (core.elevation). Arguments: none
- `mode.apply`: CONFIRM (core.elevation). Arguments: messaging str 0..2000 chars matching `[A-Za-z0-9._,]*`
- `mode.restore`: CONFIRM (core.elevation). Arguments: none
- `data.pub`: CONFIRM (core.data). Arguments: port str (required) one of [prm.theme]; v str (required) 2..65536 chars
- `aurora`: ALLOW; CONFIRM (core.voice) when {op=[download, unmodel, approve, rollback, reset]}. Arguments: op str (required) one of [permit, power, state, start, stop, resume, models, say, hush, preview, learn, learnstop, learnplay, keep, soundsof, wake, bargein, voicechanged, download, unmodel, learning, ptt, profile, proposals, approve, rollback, reset, ledger]; args obj

Read-only methods whose command is Core's own and fixed (setup.check, termux.connect, diagnostics.run, ports.deep,
net.probe, platform.ensure) are ALLOW: the page cannot change what they run, and they change nothing.

### NullCloud: writes and Termux

- `saveText` (Download/NullCloud) and `download` (Download/MeridianModels) are decided by `NativeConfirm.write` on the
  real target: outside NullCloud's own folders (files, cache, its external files folder), so CONFIRM in scope file.write.
  A write inside those folders is ALLOW without a question.
- Canonicalisation: the target is resolved with `File.getCanonicalFile` (symbolic links, `.`, `..` and repeated
  separators resolved by the file system) and compared with the canonical roots plus a separator. A name with a `..`
  part (either separator) is DENY before it is resolved; a path that cannot be resolved is DENY.
- No gap between check and write: both writes go through Android's MediaStore and DownloadManager with a bare file name
  checked by pattern (no separator, no `..`), so the page never supplies a path the writer opens. Java has no
  descriptor-relative `openat`; a future write into an own folder must open the canonical path NativeConfirm returned,
  as a direct child of an app-private folder (only the app can change it), or be refused. No such write exists today.
- `termux` and `termuxJob` run a script with Termux's rights, which can write anywhere Termux can, so they are no way
  around the confirm: CONFIRM in scope termux.job, every time unless that window is open. NullCloud never has a run grant.

### Parallel without Core: the run grant

Autofeed and the overnight Coder (Autofeed's last rung) are loops in Parallel's page that the owner starts with a tap.
There is no native scheduler, and this does not pretend there is one.
- When the owner taps Start and Core is absent, the page calls `MeridianPhone.beginRun()`; the native side asks once:
  "Let the Auto feed run overnight?". Only the owner's Allow makes a grant: its id is random and made natively, it lasts
  at most 10 hours, and stopping the feed ends it (`endRun`). It lives only in that process: a restart forgets it.
- Scope: during the grant, a Termux job is ALLOW only when every line of it is one of the run's fixed shapes: the
  Sandbox's upload lines into ~/meridian-sandbox/gen/run-<id>/in, `run.sh` and its wipe, the overnight Coder's project
  setup and removal under ~/meridian-sandbox/coder/<id>, and coder.py calls whose decoded argument names a project under
  ~/meridian-sandbox/coder. Anything else (another command, another path, one extra line, a `..`) is CONFIRM; an empty
  command is DENY. Installing run.sh or coder.py is not a run shape: it asks, at the start, while the owner is there.
- A page cannot set trusted, scheduled, approved or any such flag: no bridge method takes one, and text inside a command
  is just a line that does not match a shape. Core being absent never widens anything: without a grant every job asks.
- Known limit (not removed): cross-site scripting in Parallel's page during a granted run can start Sandbox jobs of the
  granted shapes until the grant ends. The Sandbox runs programs by design (ulimits, a timeout, a wiped folder, no network
  isolation), so within those shapes it can run a program of its choosing. The grant is shown, bounded to 10 hours, ended
  by Stop and forgotten by a restart.

### Tests and results

`gradle :front:shell:test` (NativeConfirmTest, 16 tests, 0 failures), `gradle :phone:elevation:test`
(ScriptsTest.task1SelfTestsQaRunsNativelyForCoreAndForNobodyElse), `gradle :care:maintenance:test`
(CareRunTest.task1CoresScheduledUpkeepRunsWithoutATap), `node front/core/test/bridge-contract-test.js` (PASS). Each case
and the result it expects:
1. An allowed dispatcher method with right arguments: ALLOW (health.state) or CONFIRM (ports.start).
2. An unknown method (elevation.run, qa.tap through the bridge): DENY.
3. An elevation or job method without approval (elev.reconnect, ports.stop, setup.run ...): CONFIRM; a No is refused.
4. Self-Test's qa.* on Core's native path: ALLOW for Core, refused for every other caller.
5. Core's scheduled upkeep: ALLOW (runs without a tap; a file-removing task waits for the owner by its own rule).
6. A page passing `caller: "selftest"`, `trusted`, `scheduled`: DENY.
7. A NullCloud write inside its own folder: ALLOW.
8. A NullCloud write outside its own folders: CONFIRM.
9. A `..` escape (either separator): DENY. A symbolic link out of an own folder: CONFIRM (the real target is outside).
10. A granted Parallel run, inside its shapes and time: ALLOW.
11. Another command, another path, one extra line, the Coder outside its folder, after 10 hours, after Stop: CONFIRM.
12. A page trying to make or claim a grant (a No to the question, a "trusted" line): no grant, CONFIRM.
Also: unknown argument, wrong type, out of bounds, non-JSON, oversized (DENY); the window per scope, its expiry,
revoke and clear; six requests at once asked once; a restart forgets the grant.

### What remains

- The run grant's XSS limit above.
- Core's page asks once per user action in each group (ports, elevation, setup, care, theme and voice-model changes)
  via `NativeConfirm.passCore`, with a title and message that name the action. Every tap on Core's page is one bridge
  call (Install everything missing is one `setup.run`), so a plain Allow covers that call only and opens no window: an
  earlier 60-second window let page script make any call in the scope after one tap (for example `setup.removeOld` on
  any path, or emptying the model trash), which widened what the page can do (REVIEW-2026-12-20). Only the owner's
  ticked 10-minute box (`WINDOW_MS`) lets later calls in one scope pass. Schema validation still runs first, unrelated
  scopes always ask, and `CoreActivity.onStop()`/`onDestroy()` clears all open windows when Core leaves the foreground.
- NullCloud's own Termux checks (its engine and model scans) now ask too (termux.job window).
- Gaming's bridge has no job or write method and was not changed.


## Shared open policy (GROK-E)
AppsBridge.open (phone/apps) is the single native open boundary. It now enforces HTTP/HTTPS only via Links.allowsHttpOrHttps. No other app-specific scheme checks.
