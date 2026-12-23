# Self-Test: how it is written, and what the next upgrade should do

For the agent that takes Self-Test over. Read docs/audit/SELFTEST-RECON.md and AGENTS.md first. Everything below was
read from the code on 2026-12-21. "Not checked" marks what was not verified.

## Where it lives

- `update/setup/src/main/java/meridian/update/setup/SelfTest.java` (about 900 lines). The logic only, plain Java and
  no Android. It holds the scenarios, the step runner, the verdicts, the evidence and the report.
- `update/setup/src/android/java/com/meridian/core/setup/SelfTestRun.java` (about 225 lines). The Android side: the
  `Device` that does the work on the phone through Core's helper and its Core-only `qa.*` entries, the `Sink` that
  stores each step as it ends, and the report copied to `Download/Meridian` (`SetupReporter.exportToDownloads`).
- `update/setup/src/test/java/meridian/update/setup/SelfTestTest.java`. JVM tests against a stand-in device with
  recorded screen dumps.
- UI: Core › System › Self-Test (`front/core/web/core-page.js`). Started by `selftest.start` with size `quick` or
  `full`, and read by `selftest.state`. NativeConfirm gates the start with a confirm (`core.selftest`).

## The model

- A **scenario** is a list of **Parts**: Core, Ports, Embedding, Knowledge, Chat, Fixer, Coder, Labs, Media, Aurora,
  NullCloud, Gaming, Recovery, Touch, Setup. Each Part names its app package.
- A Part is a fixed list of **Steps**. A Step has an id, a kind, the sentence that must be true after it, a time
  limit, and arguments. `.quick()` marks a step that runs in Quick as well as in Full; every other step runs in Full only.
  There are 59 `new Step(` calls in the file.
- **Step kinds** (the `case` labels in the runner): `helper`, `screen`, `services`, `bus`, `governor`, `inventory`,
  `port`, `ports`, `model`, `embedSize`, `embedNear`, `launch`, `hook`, `tap`, `tapIf`, `text`, `type`, `send`, `wait`,
  `answer`, `bounds`, `class`, `nsCard`, `projectMake`, `projectCheck`, `projectRemove`, `recover`.
- **Device** interface: `helper()`, `op(name, args...)`, `port(port)`, `chatModel()`, `now()`, `sleep(ms)`.
  The `op` names include `qa.key`, `qa.screen`, `qa.tap`, `qa.text`, `qa.dump`, `qa.log`, `qa.stop`.
  So Self-Test **can already tap and type**. It finds a control in the accessibility dump by id, then by its words, and
  never taps blind: a page whose nodes the dump cannot see is BLOCKED.
- **Verdicts**: PASS, FAIL, BLOCKED, SKIPPED, each with its time. A FAIL ends the run after its evidence is taken: the
  dump, a screenshot and the app's log lines. A BLOCKED precondition ends the run. A BLOCKED part (no chat model, for
  example) skips only that part. At the end the phone is sent HOME.
- **Advisor** (Core's model) is asked "why" only after a FAIL. Its answer is kept as a suggestion, never as the verdict.
  The model never drives the run.
- **hook** steps call a page's own test hook inside an app, for example `chat.ask` "2+2" expecting 4, `library.find`,
  or `fixer.diagnose`. They answer on the bus (`evr.qa`).

## What the owner wants next (2026-12-21)

"Self-Test must be able to type and do everything, in Core and in Chat, and every function." Concretely:

1. **Coverage of every visible control.** Today the Parts cover chosen paths. Generate the steps from the apps
   themselves: every page in Core (`core-page.js` sections and panels) and Chat (Tweaks sections, sheets, header,
   drawers). Each button, toggle, picker and field gets one step: open the page, find the control, use it, check the
   visible result, then put it back. The owner's rule is that "check everything" means every app as packaged in the APK,
   every button and what the user sees.
2. **Typing everywhere it matters.** Chat's message box, the port picker (`#xport`), Tweaks fields, Core's Setup and
   Knowledge (the new list from 2026-12-21: kind filter, Newer/Older, Export all), and the Termux connect flow.
3. **Functions end to end.** Model load and stop per port, a download with the new top progress bar (MeridianSteps
   `progress`), Connect Termux (the `echo MERIDIAN_TERMUX_OK` check is no longer asked, see NativeConfirm
   `CONNECTION_CHECK`), Setup's "Chat's own model" (Install / Not now / Download), the knowledge export file.
4. **Write-safety.** Any step that changes something must undo it, as Recipes do (`fixer/recipes`). It must never
   delete user files, models or releases.
5. **One report** a person can read: what passed, what failed, with the screenshot. This already exists; keep it.

6. **Aurora runs the testing (the owner's direction, 2026-12-21).** Aurora knows every part of the project, so Aurora
   is the one that tests: it decides what to test (everything, one app, one page, or what a change touched), drives it,
   and tells the owner the result. Self-Test stops being a separate thing the owner starts from Core. It becomes Aurora's
   hands: the existing runner (`SelfTest.java` steps, `qa.tap` / `qa.text` / `qa.dump`, evidence, the undo) is what
   Aurora calls. Keep one safety rule from today's design: Aurora picks and orders the steps, but PASS or FAIL comes
   from the measured check (the screen dump, the port's answer, the file), never from the model's opinion. Today's
   "Aurora" Part in Self-Test (open Parallel, route a request to the Coder) moves into that and is not kept twice.
   The Self-Test entry in Core › System then opens Aurora's test run instead of its own page.

7. **Aurora in Core.** Aurora shows in Chat, Gaming, Parallel and NullCloud, but not in Core. Core's page
   (`front/core/web/index.html`) loads 21 scripts and has never loaded `meridian-aurora.js` or `meridian-door.js`;
   `tools/build/assemble_chat.py --app core` assembles 28 files and none of Aurora's. `meridian-aurora.js` already
   knows Core (`APP` defaults to "core", NAMES and PKG have it). To do:
   - load Aurora on Core's page, with everything she needs, the same set Chat loads: `voice/aurora` web_after
     (kernel/clock, kernel/page, media/diagram, speak) and the bus and data globals she reads (MeridianBus,
     MeridianData, MeridianJobs, MeridianPage);
   - inside Core she talks to Core directly, not through the bus as the other apps do;
   - Core › Voice › Aurora keeps only her settings; she herself appears as in the other apps;
   - a test that opens Core's page and shows Aurora answering, which fails without the change.

## Rules the next agent must keep

- AGENTS.md: work only on `integration-audited`. Author `Alen Požun <kalyx.solutions@proton.me>`, with the agent's own
  `Co-Authored-By` line. Run `python3 tools/check/check.py --check`, which must end with `stations ok` before a push.
  No APK builds unless the owner asks.
- A user-visible function gets its line in `tools/capabilities/capabilities.json`, and a phone command goes in
  `tools/commands/commands.json`. Then regenerate (`tools/gen/*.py`).
- Tests run real code and fail without the fix. A test's own time limit is at most 30 s.
- Never state a guess about the owner's phone or files as fact. Check, or say it is unchecked.

## Not checked

- Which Steps currently pass on the owner's Galaxy S26 (no recent report was read).
- How many of Core's and Chat's controls the existing Parts already reach.
