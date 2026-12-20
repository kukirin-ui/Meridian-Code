# Self-Test recon: what exists, before anything is built

An AI reviewer, 2026-12-20, `integration-audited`. Read from the source. "Ran here" marks what this box could run.
Everything that needs the phone is marked as such: nothing here was run on a phone.

## Answer in short

Self-Test can be wired from what exists, without a new large station:
- **act():** a Core-only `qa.*` family in `phone/elevation` Scripts.java, next to the Core-only `mode.*` family that
  already works the same way.
- **The run itself:** belongs in Core's Java, in `update/setup`, beside the setup recorder that already keeps a run's
  steps in Core's files and copies its report to Download/Meridian.
- **Where results go:** one line per step into Core's journal (`core/ledger` CoreJournal), which the Deck's Flight
  recorder already shows.

Two gaps decide how it is built:
1. **The owner must pair Core's helper once.** No `input`, dump or screenshot is possible before that.
2. **The runner cannot be JavaScript in Core's page.** `CoreActivity.onPause` calls `web.onPause(); web.pauseTimers()`
   (front/core/src/android/java/com/meridian/core/CoreActivity.java:147). The moment a step opens Chat, Core's page
   stops, and a page-side runner would freeze mid-scenario. So the runner is Java in Core's process. Its logic is
   plain Java with a Device interface, so it is tested here on the JVM against recorded dumps (a Gradle test, as CI
   runs it), not in node. This is a deviation from the task's "node test"; see the questions at the end.

## 1. phone/elevation: the helper and its catalog

### Can a Core-only `qa.*` family be added? Yes.

- `Scripts.allowed(op, caller)` returns true for Core (`com.meridian.core`) first. Every other family has an owner
  line; an op with no line is refused for every other app.
  - `mode.*` (Workstation) is already Core-only, and Core's page reaches it through CoreActivity's bridge
    (`mode.state`, `mode.apply`, `mode.restore`), which calls `Elevation.get(c).runOp("com.meridian.core", op, args)`.
  - `qa.*` can follow the same path, with an explicit `if (op.startsWith("qa.")) return false;` for any other caller.
- Every entry is fixed text. Arguments reach it only as `$1..` through `set -- 'a' 'b'`. A quote or newline in an
  argument is refused before its whole-value pattern is tried (`Scripts.command`). No entry takes a free command.
- The helper runs as the shell user (uid 2000), or as root where su exists (`HelperMode`). The shell user may run the
  commands the plan needs:
  - `input tap X Y`, `input text`, `input keyevent`, `input swipe`;
  - `uiautomator dump FILE`;
  - `screencap -p FILE`;
  - `am force-stop PKG`;
  - `logcat -d`.

  These are the commands `adb shell` runs, and the helper is started over ADB as that same user. Whether each one
  works on this Android build is a phone check.
- Already there and reusable:
  - `app.launch PKG` opens an app's launcher activity (monkey). It is Gaming's family, but Core may call every entry,
    so `qa.*` needs no launch entry of its own.
  - `logs.collect` (Core and Parallel) returns 8000 log lines of all apps, 3000 kernel lines and the properties. For
    one app, a narrower `qa.log PKG` (that package's pid, else its name in the log) keeps the report small.
- **Reading a dump back:** one entry can dump to a file under the helper's HOME (`/data/local/tmp/.meridian`, set by
  PRELUDE), print the file and remove it. The helper's answer is capped at 2 MB (ElevationServer MAX_OUTPUT), and a
  dump is usually tens to a few hundred KB.
- **A screenshot is binary.** It stays a file. The shell user can write `/sdcard/Download/Meridian/<name>.png`, and the
  report names that file instead of carrying the bytes. A file the shell user writes may need a media scan before a
  file manager lists it; the path is in the report either way.
- **Two more needs the plan has:**
  - The screen must be on and unlocked, or every tap lands on the lock screen. A read-only `qa.screen` entry is needed:
    `dumpsys power` wakefulness and the keyguard state. With it, a locked phone is BLOCKED with that reason.
  - `KEYCODE_WAKEUP` goes through `qa.key`.

### How does a session start?

- **Once:** the owner pairs Core with the phone's own wireless debugging: Settings › Developer options › Wireless
  debugging › Pair with code, with the code typed into Core's notification (PairNotify; CoreActivity `elev.pairStart`).
  Core keeps its ADB key (AdbKeyStore), connects, and starts the helper (HelperStarter). The helper answers on a local
  socket with a token (ElevationServer, TokenCheck).
- **Each run:** `Elevation.liveState()` attaches to the saved helper if Core's process was restarted (`ensureAttached`;
  no Wi-Fi is needed for that). State 2 is "running". A Self-Test run checks this first and stops BLOCKED when the
  helper is not running.
- **After a reboot:** the helper is started again while wireless debugging is on (`Elevation.reconnect`, `elev.reconnect`).
  If wireless debugging is off, the owner turns it on, or uses USB `adb tcpip 5555` (`elev.usb`).

### What happens when the helper or Core is killed mid-run?

- **The helper dies:** the next `runOp` fails (requireHelper has no helper). The result comes back with exit ≠ 0 and the
  reason; nothing is retried blindly. The runner checks `liveState()` before each step, so the rest of the run is
  BLOCKED "helper not running", not FAIL. A taps-only step that did happen cannot be undone; the runner's safe stop
  presses HOME (`qa.key KEYCODE_HOME`) when the helper still answers.
- **Core dies:** the runner thread dies with it. What it wrote stays, because the recorder writes each step to a file in
  Core's own storage as it happens (SetupRecord's pattern: `record.log`, appended per event, 2 MB cap). On the next
  start, a run whose last line is not "end" is reported as interrupted at its last step. Nothing restarts a
  half-finished scenario by itself.
- **The helper outlives Core:** it usually does, since it is a separate shell process. A Core that restarts attaches to
  it again (`ensureAttached`).

### How are results kept today?

- Every elevation call is logged with caller, op, exit and time in Core's no-backup files:
  `elevation/commands.log` (CommandLog).
- Self-Test's own results go to the places named in section 2. Nothing new is invented.

## 2. What already observes and reports, and what a test run writes into

- **The setup recorder (`update/setup`):**
  - **SetupRecord** is plain Java: `begin`, `event`, `job`, `note`, `report`, `finished`; a file, one line per entry,
    2 MB cap. Already JVM-tested (SetupRecordTest).
  - **SetupReporter.exportToDownloads** copies a report to `Download/Meridian/` through MediaStore (Android 10+, no
    permission needed for Core's own file). Today its name is fixed to `setup-report-<time>.txt` and its URI cache is
    in MeridianSetup's prefs.
  - **A Self-Test run uses its own SetupRecord instance** in its own file (`files/selftest/record.log`). The export
    takes the name as a parameter (`selftest-<time>.txt`): a small change, no second copier.
  - **Write into: yes.**
- **Core's journal (`core/ledger` CoreJournal):** `CoreJournal.write(c, kind, subject, from, to, words, detail)` keeps
  the newest 20 000 lines and 30 days. The Deck's Flight recorder reads it (`journal.find` through the family data
  provider). Each step becomes one line of kind `selftest`: subject the step, to PASS/FAIL/BLOCKED, words the reason.
  **Write into: yes.**
- **Health's pulse and the Board (`care/pulse`, `care/health`):** probes look at the phone and publish facts; Health
  lists problems with repairs. A self-test is not a probe, because a probe must not tap the screen. **Write into: no.**
  Later, a SelfTestProbe could publish only "last run: when, passed or not", read from the record.
- **The steps sheet (`front/steps`):** a page-side sheet with Stop in a notification, driven by a page engine. The
  runner is Java and Core's page is paused during a run. **Write into: no.**
- **Overlap to know about (retired 2026-12-20; Self-Test is the device acceptance now): `tools/check/run-device-acceptance.sh`.** A Termux script that drives the phone through
  Termux's own `adb`, which needs a second pairing in Termux. It launches each Meridian app and asks the owner to type
  PASS or FAIL. It also still requires the branch `engineering/core-audit-completion`, so on `integration-audited` it
  stops at its first check. Self-Test supersedes its launch part. Whether to retire it or fix its branch line is a
  question below, not changed here.

## 3. What each app exposes for a test to check

- **Model ports 8080–8085:** llama-server answers `GET /health` with 200 and `{"status":"ok"}` when ready, and 503
  while loading. 8084 is the embedding model and 8085 the reranker, and 8086 (the search index) answers `/health` with
  JSON (ready, index, dim, count; see engine/search-index).
  - **A port is down until Core starts it for a job.** The setup report already says so ("A port is down until Core
    starts it for a job: that is normal right after setup", SetupReporter.ready). So a sleeping port is not a FAIL:
    the step reads Core's own port state (engine/port-health: UP, BUSY, LOADING, DOWN) and records a down port as
    BLOCKED "asleep, starts on demand".
- **Core's bridge methods:**
  - `ports.get`, `ports.files`, `ports.fit`, `elev.state`, `mode.*`, `journal.find`, `board.peek`, `board.state`,
    `gov.state` are the page's.
  - The Java runner calls the same classes directly in Core's process (CorePorts, CoreBoard, CoreGovernor,
    Elevation), not through the page bridge.
- **MeridianJobs (`phone/termux-jobs/web/meridian-jobs.js`):** a page module, so the Java runner cannot use it. A
  question to a model goes through Chat itself, by tapping, which is what is under test.
- **The pages' controls, as a dump would show them:**
  - **Chat:** the message box `<textarea id="draft" aria-label="Message">`, placeholder "Ask anything…"; the send
    button `id="send" aria-label="Send"`; messages in `id="msgs"`.
  - **Parallel's Fixer:**
    - the Diagnose box `<textarea id="dgin">`, placeholder "$ the command (optional) / the error text it printed";
    - the button `id="dggo"` "Diagnose";
    - the report in `id="dgres"`, starting "PARALLEL DIAGNOSTIC #…" or "PARALLEL CODE CHECK #…".
  - **How a WebView shows up in a dump is the open phone check.** uiautomator reads the accessibility tree, and inside
    a WebView that tree comes from Chromium. Text and `aria-label` normally appear as `text` and `content-desc`. An
    HTML `id` showing up as `resource-id` is not something to rely on. Older reports show dumps with only the WebView
    node.
  - So a step finds a node by its visible text or content-desc first and by id only as a second try. The first run on
    the phone records Core's own page dump. If that dump has no nodes inside the WebView, every tap step is BLOCKED
    with that reason instead of tapping blind.

## The smallest honest way, per gap

- **Not paired:** the run stops at its first step with BLOCKED "pair Core's helper first: Core › Elevation › Pair".
  Nothing is tried around it (no Termux adb, no root guess).
- **Screen locked or off:** BLOCKED "unlock the phone and keep it on". Self-Test sends `KEYCODE_WAKEUP` once and does
  not try to unlock.
- **No model installed:** the Chat step is BLOCKED "no chat model on 8080", read from Core's port state and model
  catalog, not guessed from a missing answer.
- **WebView nodes not in the dump:** the tap steps are BLOCKED with the dump attached.

## Where Step 4 goes (files)

- `phone/elevation` Scripts.java: the `qa.*` entries (step 3), with ScriptsTest and an ElevationPolicyTest case.
- `update/setup`:
  - `src/main/java/meridian/update/setup/SelfTest.java`: the scenario as data, the step kinds, the dump reader, PASS /
    FAIL / BLOCKED, the safe stop, the report text, and a Device interface.
  - `src/test/.../SelfTestTest.java`: the first scenario against a stand-in device with recorded dumps.
  - `src/android/.../SelfTestRun.java`: the Device on the phone (Elevation.runOp with `qa.*`, Core's port state,
    SetupRecord in `files/selftest/`, CoreJournal lines, the Download/Meridian copy).
- `front/core` CoreActivity: no bridge case. The Termux line opens Core with the action `com.meridian.core.SELFTEST`.
  The activity is exported, so the intent alone never starts taps: Core shows its own dialog (Run / Not now), and Run
  starts the run.
- `tools/commands/commands.json`: the one Termux line. `tools/capabilities/capabilities.json`: Self-Test's line.

As built (step 4):
- The report goes to `files/selftest/report.txt` and to `Download/Meridian/selftest-<time>.txt`, through
  SetupReporter's one copier, which now takes the file name.
- The run's steps go to `files/selftest/record.log` and to Core's journal (kind `selftest`).
- `update/setup` now also lists `phone/elevation` and `core/ledger` in `after`. The generated dependency records
  (four apps' `web_after`), ORDER, INVENTORY, ATLAS and the organism registry were regenerated by their tools.

## After the first run: the two outcomes, planned, not built

The first run on the phone decides whether uiautomator sees the controls inside the apps' WebViews. Nothing below is
built until that run's report is read. One thing was built so the report can decide it: a page step that is BLOCKED
because the dump shows nothing inside the page now keeps the same evidence as a FAIL (the dump, a screenshot, the
app's log lines), and asks no model (SelfTest PAGE_STEPS, SelfTestTest).

How to read the report:
- **Outcome A, it sees them:** `chat.box`, `fixer.box` and the taps after them are PASS, or FAIL for another reason
  with a dump that lists `draft`, `send`, `dgin`, `dggo` (or their texts).
- **Outcome B, it does not:** `chat.box` (and `fixer.tab` or `fixer.box`) is BLOCKED "the dump shows nothing inside
  the page", and the dump in its evidence ends at the `android.webkit.WebView` node.
- **Mixed:** nodes appear with text but without ids. The finder already falls back from `id:` to `desc:` and `text:`, so
  that is outcome A with weaker selectors. The report's `tapped "…"` lines show which form matched.

### Outcome A: uiautomator sees the controls

Nothing new for the taps. Then, in order:
1. Replace the stand-in dumps in `update/setup/src/test/resources/selftest/` with real ones from the phone.
   - A passing run keeps no dump today, so this needs one small switch: keep each part's first dump in the report
     (or as `selftest-<time>-<part>.xml` next to it).
   - That switch is the only change. SelfTestTest then runs against what the phone really shows.
2. Pin each step to the selector form that matched on the phone (id where the dump has ids), so a renamed label
   cannot silently pass through a looser form.
3. Add the next scenarios only on that footing: Gaming's bench card, NullCloud reading one page, Labs opening.

### Outcome B: uiautomator does not see them (the fallback)

The page's own test hook, reached through Core, by DOM id. The bridge is Core's family data provider and the
`cmd.<app>` ports (bus/ports), not a new channel. Until it exists, those steps stay BLOCKED with the reason and the dump
as evidence, and the report's Result stays BLOCKED, never PASS.

1. **Who may ask.**
   - Today any family app may write a `cmd.<app>` port (bus/ports PortRules).
   - A new message kind `qa` is accepted only when the writer Android reports is Core. FamilyDataProvider already reads
     `getCallingPackage()` before any namespace rule.
   - PortRules gets one rule: `kind: "qa"` from anything but Core is refused before it is stored.
   - Test: PortRulesTest refuses it from Chat, Parallel, Gaming, NullCloud and an unknown caller.
2. **What a page does with it.** One small handler in the shared shell page (front/shell), the same for every app.
   - It acts only while its page is in front: Self-Test has just opened it, so its timers run.
   - It reads `cmd.<app>` for `kind: "qa"` and does exactly one of:
     - `read`: the text of a listed id;
     - `fill`: sets a listed text box's value and fires its `input` event;
     - `click`: fires `click` on a listed button.
   - It answers on its own `tlm.qa.<app>` reading (owner-written, keyed by the request id).
   - Its id list is fixed per app in that app's station (Chat: `draft`, `send`, `msgs`; Parallel: `dgin`, `dggo`,
     `dgres`). An id not on the list is refused, and the handler never runs text as code.
   - Test: a node test in front/shell, like test_pages, with a stand-in bus: a listed id works, an unlisted id,
     another writer and a script in the text are refused.
3. **What Self-Test does with it.**
   - A step whose dump shows an empty page asks the page hook instead, through a Device method next to `op`.
   - It records the step as PASS with "by the page's hook, not by touch", because a hook proves the page logic, not
     that a finger can reach the control.
   - The report keeps that distinction in its Result line.
   - Test: SelfTestTest with a stand-in hook, plus the empty-page case still BLOCKED when no hook answers.
4. **What it does not do.**
   - No `evaluateJavascript` into another app: Core cannot, and must not, run code in Chat's WebView.
   - No turning on an accessibility service to see deeper.
   - No WebView debugging port.
   - No model choosing what to tap.

Either way, the next step waits for the owner's first report from `Download/Meridian/selftest-<time>.txt`.

## The whole family (built after the plan above)

Self-Test now covers every area in two sizes: Quick (each area's most important check, about 5 minutes) and Full (every
check, about 30 minutes). Core's dialog offers both; the Termux lines in COMMANDS.md pass quick or full. One runner
(SelfTest, SelfTestRun), one report, the same journal lines.

How each area is checked, most reliable first:
- Core's own Java, no screen (SelfTest.Device.core, phone side CoreChecks): Core's services, the Governor, the model ports
  8080-8085 (started only through Core's wake job, stopped through engine/stop-port; Fit's no is BLOCKED; load time,
  tokens per second, free RAM before and after; what residency stopped to make room is started again), the embedding port,
  a test card in namespace selftest.lib, setup's inventory, the test project ~/selftest/calc.
- The page hook (outcome B's plan, built now because it works in both outcomes): Core sends kind qa on cmd.<app>; the bus
  refuses it from anyone but Core; the page runs one of its own registered checks (front/shell meridian-qa.js) and answers
  on evr.qa. A PASS by the hook says "by the page's hook, not by touch". The checks: Chat (2+2, one more question, the
  Library's search), Parallel (Diagnose, template repair, the Coder, Labs' read-only checks, AVF, Media, Aurora's front
  door), NullCloud (a pasted text summarised without the internet), Gaming (live readings), and ping and state in every app.
- Touch (uiautomator), Full only: the first scenario's taps, as the area Touch. Its result still decides outcome A or B.

The run's rules: a FAIL keeps its evidence (masked) and ends only its area; a BLOCKED says what is missing and the one
action that unblocks it; a guard pauses the run while the battery is under 20 % or the phone is hot; everything the run
makes is listed with its removal, and anything left is LEFT BEHIND in the summary; clean-up steps run even after a FAIL.

What the owner does once: pair Core's helper (Core › Elevation › Pair); allow Core to run commands in Termux (setup's
connection check); keep the phone unlocked and charged above 20 % for the run.

## Questions

1. The task asks for a node test against a stand-in device. The runner has to be Java (Core's page pauses its timers
   when another app is in front), so the stand-in test is a JVM test that Gradle and CI run. Is that acceptable, or
   should a JS copy of the scenario exist only for a node test? I would not do that: two copies of one logic.
   Answered: yes, a Java runner in Core with JVM tests; one implementation.
2. `tools/check/run-device-acceptance.sh` requires the old branch `engineering/core-audit-completion`, and asks for
   typed PASS/FAIL per app. Retire it once Self-Test runs, or change its branch line now?
   Answered: retired. Self-Test is the device acceptance; the script is removed.
3. Starting from Termux: CoreActivity is exported, so `am start` with a Self-Test action from Termux can open Core, but
   any app could send the same intent. Proposal: the intent only opens Core's Self-Test panel; the owner taps Run.
   Is one tap acceptable, or must the Termux line start the run with no tap?
   Answered: one tap stays. Any app can send the intent, so the owner's tap is the guard. The dialog says in one line
   what will run and that the phone must stay unlocked.
