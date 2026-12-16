> **Historical audit work log.** Entries below record earlier work and may refer to an old workspace path, branch head or environment. They are evidence of individual work units, not a current completion report. Use `docs/REPOSITORY_STATUS.md` and `docs/REPOSITORY_AUDIT.md` for current repository orientation.

# Audit progress

Repo: `/workspace/m402`, branch `integration-audited`. Not a claim that the five apps are finished.

## Closed

- `211a86fd` Core Setup packages.
- `7eefc729` Search index and kit download. `InventoryTest`: 14 JUnit tests, OK.
- `3d14ff5d` Termux:API Install, Run setup on builds and the index, Aurora download polled.
- `44265789` Core Knowledge opens the existing pack browser. `uefitest.js` passed.

## This unit — Core Security and Health (`12651956`)

- Reconnect set the note to "reconnecting…" and never read the helper again. USB already re-read. Reconnect now uses that same wait, then drops the stuck note and shows the helper's state.
- A Health repair stored its result and the Health page never drew it. The page now shows the outcome in words (`PASS: sample repair`), not the raw JSON.

Checked: `uefitest.js` all passed.

## This unit — Gaming tuning (`5d6304b1`)

Apply already read `MERIDIAN_NOACCESS` and `MERIDIAN_REFUSED`. Reset and Reset all always said they were done. They now use that same check (`tuneFail`). A refused reset is not called done, and Reset all does not scan again after a refusal.

Checked: `front/gaming/test/tuneopstest.js` all passed. The page loader needed `acorn`, `eslint-scope` and `globals` from `tools/package.json`. Installed here, not committed.

## This unit — Gaming Isolate (`8ac7f990`)

A refused `iso.run` still drew 0 GB before and after and "Nothing else was running", then started the watch. It now says Core did not run it, and does not start the watch. A refused `iso.stop` no longer clears the watch. A refused watch is named on the result; the RAM reading from the run that did happen stays.

Checked: `front/gaming/test/tuneopstest.js` all passed.

## This unit — Gaming chained operations

Reset all is `tune.resetAll`, then `sysfs.restoreAll`. `gameOps` ran the next operation even when the previous answer was a refusal. It now stops on `tuneFail`, the same check Apply and Reset already use. A chain that is not refused still runs every step.

Checked: `front/gaming/test/tuneopstest.js` all passed.

## This unit — Parallel phone control (`6d1f3acb`)

Restore is `tune.resetAll`, then `sysfs.restoreAll`. `phoneOps` already stopped when Core did not answer, but a `MERIDIAN_REFUSED` or `MERIDIAN_NOACCESS` answer still started the next operation. It now stops, and the page still shows the refusal it already knew how to read.

Checked: `front/parallel/test/phoneopstest.js` all passed. `front/gaming/test/tuneopstest.js` still passed after the Gaming chain change.

## This unit — Gaming helper chains (`ea87d4c5`)

Full offload ran Isolate, then opened the game and saved the profile even when Isolate was refused or Core was not there. It now uses the same `isoRan` / `isoFail` as the Isolate screen, and the game stays closed.

A refused recording list still asked for the recorder, and a refused chunk still asked for the next chunk. Both stop on `tuneFail`.

A fingerprint measurement that Core refused or did not return still started the next run and the next CPU group. It stops, and a failed run is not stored as the phone's fingerprint.

Checked: `front/gaming/test/tuneopstest.js` all passed (refusal, Core absent, and a finished Isolate).

## This unit — Chat live benchmark (`41f01388`)

Auto-tweak and the search-model sweep run through `MeridianLive.run`. A job that ended `EXIT 1` was reported as a success. The exit code is now the result: 0 is success, anything else is not. If Termux does not answer at the start, or a later read comes back empty, the window does not keep watching a job that is not running.

Checked: `front/chat/test/livetest.js` (no answer, exit 1, exit 0).

## This unit — start.sh does not KILL a reused pid (`8fc81684` follow-up)

`start.sh` waited with `kill -0` and then sent `KILL`. Signal 0 only means some process holds the number ([kill(2)](https://man7.org/linux/man-pages/man2/kill.2.html)). A pid can be reused after the old server exits ([Stack Overflow, 2024](https://stackoverflow.com/questions/78719974/how-to-avoid-races-with-process-ids-when-reading-proc)).

`pidfd_open` would close that race, but Termux's `pkill` dies with `SIGSYS` when procps calls it, because Android's seccomp blocks the syscall ([termux/termux-packages#31800](https://github.com/termux/termux-packages/issues/31800), 2026-09-21). A second native stop path is not added. The same command-line check as `stop.sh` runs before `TERM` and before `KILL`. The health wait uses that check too, so a reused pid is not treated as a server that is still loading. The gap between the read and the signal stays.

Checked: `engine/start-port/test/killtest.js` (reused pid is not KILL'd, a missing command line is not signalled, the same server is KILL'd). `sh -n` on `start.sh`. The phone's `start.sh` and the Gradle start-port test were not run.

## This unit — the load holds the port (`8fc81684`)

Core starts a port (`MeridianEngine.start` asks Core's wake, or the same `start.sh` when Core is absent). `X.mesh.loaded` is only Chat's memory of the last `READY`. It is not the process.

`meshLoad` checked `meshBusy()` and then waited in `quietFirst()` without claiming the port. A removal could begin in that gap, and the load still started afterwards. `roleBusy` already does this for a helper or judge: it is set before the wait. The main load now sets `loadBusy` the same way, and both re-check `meshBusy()` after the wait, before `MeridianEngine.start`. `meshDrop` refuses while `meshStarting()` is set. `termuxFree` reads those same functions. No new service.

Restart, the fixer load and a context save no longer clear `loaded` to mean "the process is gone". `start.sh` kills the old server only after `MISSING`, `NOBUILD` and `ARCH_UNKNOWN` have already returned. A `FAIL`, `SLOW` or `BADMODEL` line is the confirmation that the old server was stopped, and only then is `loaded` cleared and the phase set to `stopped`. Anything else leaves the last confirmed id and sets `unknown`. The card shows starting, stopping, running, stopped or not confirmed. `brainState` publishes `phase` on `prm.engine` for Core and NullCloud. Gaming and Parallel do not read `X.mesh.loaded`. A context change during an answer sets `dirty` instead of clearing `loaded`; the next turn reloads because of that flag.

Checked: `front/chat/test/livetest.js` (claim during Quiet, removal refused, NOCORE keeps the id, FAIL clears it, helper held, MISSING keeps `up`). `engine/stop-port/test/stoptest.js` and `sh engine/stop-port/check`. The six older Chat page tests still pass. A direct call of `termuxFree` with `loadBusy` set returns false. The live test's earlier stub replaces `termuxFree`, so that assertion uses `meshStarting()`.

Not run on a phone: Core's wake, a real `start.sh`, Gaming, Parallel and NullCloud screens.

## This unit — the TERM gap stays open (`17080d75` follow-up)

The cmdline check does not make the first signal safe. `same()` reads the line and returns. `env kill` runs after that. `killtest.js` case `gap` changes the command line in that window. TERM is still delivered to pid 4242 after the line is `sleep 1`. KILL is not sent, because the next read sees the new line. The test records the hole. It does not close it.

`pidfd_send_signal(2)` (man-pages 6.20, 2026-02-08) accepts a descriptor from `open("/proc/PID")`. That open is allowed. The send is a different syscall. Termux's killall does not call it on Android (`psmisc` patch, `!defined __ANDROID__`, 2023-01-05). `pidfd_open` is blocked for app processes (termux#31800, 2026-09-21; Go disables pidfd on Android after SIGSYS, termux#21265). A shell cannot make the call. An NDK helper is not added: where the syscall is blocked the helper dies with SIGSYS and the stop does not happen. X had no posts on this. Reddit hits were about other seccomp errors, not this syscall.

Checked: `engine/start-port/test/killtest.js` (reuse, gap, gone, stuck) and `engine/stop-port/test/stoptest.js`. Not run on a phone.

## This unit — a failed restore and a failed section are not success (`14956d8f` follow-up)

Chat's reconnect and context reload cleared `X.mesh.loaded` before `meshLoad`. A start that never reached the kill (`NOCORE`, `MISSING`) then looked like no model, even though `meshLoad` itself keeps the last confirmed id. Those two assignments are gone. `meshLoad` still clears the id only on `FAIL`, `SLOW` or `BADMODEL`.

A saved slot that did not restore was still stored as this chat's slot, so the next message never tried again. The question is still asked. The slot is recorded only when no restore was needed, or the restore finished.

NullCloud `write` returned `ok: true` after a section the model did not write, and the button only toasts when `ok` is false. A stopped write now returns `ok: false` and the topic stays `stopped`. The sections that were written stay in the draft.

Checked: `front/chat/test/livetest.js` all passed. `front/nullcloud/test/savetexttest.js` all passed. `library/mind/test/oneenginetest.js` all passed. Not run on a phone.

## This unit — a turn that stops, and a report that is not finished (`f6960e2f` follow-up)

Chat, after the first model reply:

- Stop or heat during the one web search does not start another answer. The message is "Stopped by you." It is not saved as a lesson, a web card, a training row, or a command.
- A bigger model that fails to load does not replace the answer the smaller model already gave. The note says the bigger one did not start.
- An empty completion is not an answer. `agentTurn` throws "The model wrote no answer." A real completion is returned as written.

NullCloud Write:

- A stopped draft stays on the page. `putDoc` and `addToLibrary` run only after every section is written.
- A finished report is one inferred Mind document, then the library.
- If Mind refuses, the library is not given that report, the draft stays, and the reason is shown.

Checked: `front/chat/test/livetest.js` all passed. `front/nullcloud/test/savetexttest.js` all passed. `library/mind/test/oneenginetest.js` all passed. The turn tests drive `sendMessage` and `agentTurn` with the page loaded; the model and the search engine are the edges under test, not a second turn manager. Not run on a phone.

Web extraction was not replaced. Trafilatura leads published article benchmarks (Sandia SAND2024-10208, mean F1 0.937; a 2026-10-14 ScrapingHub rerun, F1 0.955) and Readability is close. Both are Python or a large DOM port. NullCloud already scores a node by words capped at 350, paragraph lines, and link density, and learns the winning rule per site in Core. A second extractor is not justified on the phone.

PDF text stays Android `PdfRenderer.getTextContents` (API 35). No OCR model was added. A scan still returns "no readable text". A document cut at 400,000 characters was not yet marked as cut; the next unit does that.

## This unit — a tool result stays in the turn, a cut PDF stays cut, a stopped crawl stays stopped

Chat, same turn, Me mode, through the existing Termux job (`jobStart` / `MeridianJobs.run("termux")`). No second executor.

- A safe command runs, its real exit and output go back to the model, and the model answers again in that turn. A later reply may ask for another safe command. Three commands is the limit. A fourth stays in the answer for a tap and is not started.
- Empty output with exit 0 is a result. A non-zero exit is returned and is not a success. Two safe commands in one reply both run before the model continues.
- A command that needs a tap (`meHold`, including `rm`) stays in the answer. It is not run and it is not given an exit code.
- Termux not taking the job, and Core answering "did not take the request", are not results. They are not lessons and not training rows.
- Stop before a command does not start it. Stop during it cancels the job and does not ask again. Stop after it keeps the output and drops the next answer. Heat Guard cancels the job and says "Stopped: CPU".
- A job that is no longer this chat's, and a job that does not answer within 2 minutes, are cancelled and are not results.
- Invalid tool arguments and an unknown tool are not turned into a block. A valid `run_command` becomes the one ```termux block. `write_file` and `build_program` stay on the existing confirm path.
- Hiding the page does not cancel a job Core already took, and the result is still saved. Closing the WebView while Core keeps running the job is not watched here: nothing writes a success after the page is gone, and the job is not cancelled by a second watcher.

NullCloud PDF:

- `NcPdf.extract` reads up to 120 pages and 400,000 characters, then sets `truncated`. An exact fill that finishes the document is not truncated. A throw after 20 characters of text keeps that text, sets `truncated`, and says the text is incomplete. A short complete document, including a scan with no text layer, stays "no readable text". No OCR.
- The bridge, Family Ask, the reader, and the text the model sees carry that flag. The model-window cut (`t("cut")`) stays a different sentence from extraction truncation (`t("incomplete")`).

NullCloud Learn and Scrape:

- Canonical form drops the fragment and uses the URL parser for host case and the default port. The query, a trailing slash, and `www` stay. `https://example.com` and `https://example.com/` are the same serialization.
- A redirect is stored once under the final URL. Both URLs are seen, so the target is not fetched again. The same page already stored by Learn is not fetched or stored again by Scrape.
- A truncated download, status 0, and a connection error go to `retry`, not Mind. HTTP 404 and a thin page are remembered in `missed` and are not a success. Mind `ok: false` leaves the topic stopped.
- A topic is `done` only when the crawl was not stopped, nothing is left to retry, and something was kept (or was already stored). Otherwise it is `stopped`.

Checked: `node /tmp/run-cjs.cjs front/chat/test/livetest.js` all passed. `front/nullcloud/test/learntest.js` all passed (includes a compiled `bodyShort`). `front/nullcloud/test/savetexttest.js` all passed. `library/mind/test/oneenginetest.js` all passed. Not run on a phone: `PdfRenderer`, a real Termux job, and a real HTTP body. GitHub Actions was not run.

## This unit — both Google licences, then the download

`42f7cc6b` is on `origin/integration-audited`, on top of `87df1303` and `53485085`. The two commits that were said to apply a v3 licence patch onto `90d23149` are not in this clone and were not rebased. `42f7cc6b` still asked before Debian's packages, stored timestamps, linked Android Studio's terms page for the SDK licence, and retried NDK r31 whenever clang was missing. This commit replaces that. It is not a force-push.

What may run before a yes: Termux `pkg` (`proot-distro`, `aapt2`), `proot-distro install debian`, and Debian `apt` (Java, Python, CMake, Ninja, make, git, unzip, curl, aidl). Those are not Google's SDK. Rust is not Google's SDK either, but it is installed only after the Google packages, because `env.sh` describes a finished kit. A refusal therefore does not download Rust.

The first Google fetch is `repository2-3.xml` inside `phone-kit-guest.sh`, after `google_gate`. The outer script does not write the marker and does not turn a missing answer into `MF_SDK_LICENCE=accepted`. It only passes the variable through, because `proot-distro login` drops the caller's environment.

Acceptance is the marker `~/meridian-kit/.sdk-licence-accepted` containing both lines `android-sdk-license 24333f8a63b6825ea9c5514f83c2829b004d1fee` and `android-sdk-preview-license 84831b9409646a918e30573bab4c9c91346d8abd`. A timestamp, an empty file, or only the older SDK hash `d56f5187…` is not enough. `MF_SDK_LICENCE` counts only when it is exactly `accepted` (Labs sets that after the checkbox). Any other value refuses and does not fall through to the terminal. A terminal accepts `y` or `Y` only, after printing [the package list that contains both texts](https://dl.google.com/android/repository/repository2-3.xml). [Android Studio's terms page](https://developer.android.com/studio/terms) is a different document and is not linked. The env word is a claim by the launching process, not a signature. Anyone who can write the marker file can forge it; the file records which hashes were accepted, it does not prove who typed them. The marker is written when the yes is recorded, so a failed download does not ask again and is not reported as success.

NDK `31.0.16996043` is r31 beta 1 (`ndkVersion` on the [release](https://github.com/android/ndk/releases/tag/r31-beta1)), Linux arm64 zip `android-ndk-r31-beta1-linux-arm64.zip` (687475634 bytes, sha1 `be1d2d5505fcee614bb81e43b77abf06b8751be3`). This session's copy of repository2-3.xml has that package on `channel-1`, `uses-license` `android-sdk-preview-license`, host-arch `aarch64`. [sdkmanager](https://developer.android.com/tools/sdkmanager) says channel 0 is stable, 1 is beta, and a channel includes every lower one. The example there puts `--channel=` after `--install`. The guest tries `ndk;31.0.16996043` on the stable channel first. It retries once with `--channel=1` only when the log contains `Failed to find package 'ndk;31.0.16996043'`. A network error or a licence prompt does not fall through. `android-sdk.sh` still does not pre-seed the preview hash (CI must not accept that text silently). The phone guest writes both hashes into `$ANDROID_HOME/licenses` only after the gate.

The raw XML bodies hash to `efa68a6b3c661d18699d5c026771d5911cdc2f83` and `e0f3013d4f888a0e0618add69f4e372959d5dc35`. Those are not what sdkmanager compares. AOSP `License.getLicenseHash` is SHA-1 of the licence value's bytes. The SDK hash above is the one `android-sdk.sh` already records. The preview hash above is the value long published for `android-sdk-preview-license`. This sandbox has no sdkmanager binary, so `--licenses` was not re-run against that hash here. A `--licenses` run that did start in this session listed `android-googletv-license` among the unaccepted texts; a blanket yes would accept agreements this phone does not use, and that path is not taken. If the preview text has changed, sdkmanager still prompts and the guest stops with "the licence text may have changed". It does not type `y` for a new text. The 687 MB zip was not downloaded and clang was not run.

Labs links the repository XML, one checkbox for both licences, Install disabled until the repo is present and the box is ticked (or both hashes are already in the marker). The checkbox state lives on `KIT.agree`, so a repaint keeps it. A second tap while busy does not start another job. A failure stays in the log.

Checked: `sh tools/build/test/phone-kit-licence.sh` all passed (no tty, bad env values, `accepted`, both-hash replay, old hash, timestamp, terminal `n`, terminal `yes`, terminal `y`, apt failure before any curl, apt success then refusal, failed Google download keeps the marker, NDK network / stable / beta / both-fail / beta licence refusal, repeated run, outer script stops on this x86_64 host before `pkg`). `node /tmp/run-cjs.cjs lab/lab/test/labstest.js` all passed. `sh -n` on the three shell scripts. Not run: a phone, proot, real apt, sdkmanager `--install`, the NDK zip, clang, GitHub Actions. `sdkmanager` is deprecated in favour of `android sdk`; the kit still vendors the command-line tools.

## This unit — a confirm-path refusal is not a command result

Same-turn Me mode already treats "Meridian Core did not take the request" as not a result (`toolExec` in [chat-agent-actions.js](agent/actions/web/chat-agent-actions.js)). Tap Run, and a Me-mode file write, use `runTermux` instead. `jobStart` still returns an id when Core is installed, then `MeridianJobs.run` resolves `ok: false` with that sentence and code 0. `jobStart` stores it as exit 1 (`r.code || 1`) plus the sentence. `runTermux` then set the draft to `Output of … (exit 1)` and called `send`, and `trainOutcome` marked the open row `fail`. The command had not run.

`runTermux` now uses the same two sentences as `toolExec`. It toasts the reason and returns before `trainOutcome`, the teacher, and `send`. A real exit 0 and a real exit 1 still go back to the model. `write_file` and `build_program` stay on this confirm path. A command that needs a tap is still not started by the model.

The Chat page test's timer queue had spliced the running interval out before `clearInterval`, so a finished callback kept being queued. The queue now marks the interval that is inside its callback. That is the test, not the phone.

Checked: `node /tmp/run-cjs.cjs front/chat/test/livetest.js` all passed. Before the `runTermux` change, the new case failed: one draft `Output of \`write notes.txt …\` (exit 1)` containing `Meridian Core did not take the request` and `Continue with this output`, and the training row's outcome was `fail`. After the change that draft is empty, the toast is the refusal, and the outcome stays null. Exit 1 `no such file` and exit 0 `hello-from-termux` still continue. Not run on a phone. GitHub Actions was not run.

Gaming `gameOps` and Parallel `phoneOps` still stop on `MERIDIAN_REFUSED` / `MERIDIAN_NOACCESS`. NullCloud `write` still returns `ok: false` when Mind or the library refuses, and a stopped draft is not stored. Those paths were read, not changed. Parallel's Playbook Lab still labels a Sandbox pass as `pass` when `Mind.outcome` does not accept the reward; the row's why says Core did not take it. Not changed.

## This unit — the teacher's fix is not an exit when Core did not take it

`runTermux` no longer asks the teacher about a command Core refused. The teacher is still asked when a command did run and failed. Its own fix goes through `jobRun` in [chat-agent-rescue.js](agent/rescue/web/chat-agent-rescue.js). That runner treated the same refusal as a finished job: `done: true`, exit 1, output `Meridian Core did not take the request.` `teacherRescue` then said `its fix failed too (exit 1)`. It did not send that text on, and it did not write a training row. The command had not run, so it is not a failed fix.

`jobRun` now returns `done: false` and the sentence, with no exit code, for the same two sentences `toolExec` already refuses. `teacherRescue` returns that sentence and does not call it a failed fix. A real exit 1 is still `its fix failed too`. A real exit 0 is still sent back to the model.

Checked: `node /tmp/run-cjs.cjs front/chat/test/livetest.js` all passed. Before the change, the new case failed: `{"done":true,"out":"Meridian Core did not take the request.\\nexit 1","code":1}` and the rescue why was `its fix failed too (\`echo hi\`, exit 1)`. After the change, `done` is false, the why is the refusal, trains stay 0, and nothing is sent on. Exit 1 `no such file` is still a failed fix. Exit 0 `hello-from-termux` is still sent on. `node /tmp/run-cjs.cjs agent/rescue/test/rescuetest.js` all passed. Not run on a phone. GitHub Actions was not run.

## This unit — a failed or unaccepted result is not a success

Parallel Playbook Lab, `check` in [meridian-playbooks.js](front/parallel/web/meridian-playbooks.js). A Sandbox drill that printed the expected lines called `Mind.outcome` with reward 1. The row was `result: "pass"` even when that call returned `ok: false`. The Lab summary counted it as passed. The card stayed SOURCE. A pass is now only a reward Core accepted (`ok`). A refusal is `not recorded`, trust stays SOURCE, and the summary counts it with the failures. A failed drill stays `fail`. If Core also refuses that failure record, the why says so. The fallback line in Parallel's `playbookCheck` uses the same two counts.

Gaming Apply, Reset, Reset all and `gameOps` share `tuneFail`. It already stopped on `MERIDIAN_NOACCESS` and `MERIDIAN_REFUSED`. A result that ended `exit 2` with no such token was still "Applied" or "done", and the next operation still started, because a missing `NOW=` counted as a match. `tuneFail` now treats a trailing non-zero exit as not done. `exit 0` is unchanged, including when an earlier line contains `exit 1`.

Parallel `phoneOps` stopped on those two tokens only. `phoneOp` did not look at `ok` or `code`. A step `{ ok: false, code: 1, out: "permission denied" }` started the next operation. It now stops, and the text of the failed step is still returned. Two steps that return `ok: true` and code 0 still both run. Callers that only read the text are unchanged.

Parallel Plan, `exec` then `runStep` / `startAgent` in [index.html](front/parallel/web/index.html). A step whose first line is a screen command (`proot-distro login`, an editor, `htop`) was opened in the Termux app and reported as exit 0. The card said Done, and with "Fix failed steps and go on" the next step still started. The handoff is exit 126 and does not say exit 0. The plan stops, and later steps stay "Not run". A command that is not a screen command is unchanged. The same exit is what a family run request and a Diagnose fix receive, so they do not record the handoff as a finished success.

NullCloud `addToLibrary`. `saveLibrary` dropped items until `setItem` worked, then the button always said "Saved to library". A single item that does not fit is popped and the empty list is what gets stored. The toast is now "Not saved" and the function returns false. `write` in [nullcloud-studio.js](front/nullcloud/web/nullcloud-studio.js) already returned `ok: false` when Mind refused or the library threw. A `false` return is the same refusal: the draft stays, and the topic is not `done`.

Checked: `node /tmp/run-cjs.cjs front/parallel/test/playbookstest.js` all ok (accepted drills stay OBSERVED and `pass`; `disk full` is `not recorded` and stays SOURCE; a refused failure record stays `fail`). `node /tmp/run-cjs.cjs front/parallel/test/phoneopstest.js` all passed. `node /tmp/run-cjs.cjs front/gaming/test/tuneopstest.js` all passed. `node /tmp/run-cjs.cjs front/parallel/test/plansteptest.js` all passed (login is opened, the next step is not started, `echo` is not a handoff). `node /tmp/run-cjs.cjs front/nullcloud/test/savetexttest.js` all passed (an item that fits is saved; one that does not fit is not; a library `false` is not a finished report). Not run on a phone. GitHub Actions was not run.

Read and not changed. Core turbo (`WorkService.turbo`): a restart that does not answer is state `error` with the reason in `err`. The page sets the switch only when state is `done`, and the state job still requires a line starting `on `. `diagnostics.run` sets `ok` from the collector's exit code, so "The check finished" is that exit, not a claim that every probe passed. NullCloud `write` already returned `ok: false` for a stopped draft and for a Mind refusal. Doctor and Recipe runners append an exit line, and `clipOut` keeps the tail, so a missing exit line is not what those callers see. The `start.sh` TERM gap was still open here; the next unit closes it for a server `start.sh` itself starts.

## This unit — a started server is stopped by its parent

`start.sh` read `/proc/<pid>/cmdline` and then called `env kill`. The read returning did not make the signal safe. A pid recycled in that gap still received TERM. `killtest.js` recorded that. Another `/proc` read would leave the same window.

`pidfd_send_signal(2)` (man-pages 6.20, 2026-02-08) would name the process by a file descriptor, including one from `open("/proc/PID")`. The send is a separate syscall. Termux's killall does not call it on Android (`psmisc`, `!defined __ANDROID__`, 2023-01-05). `pidfd_open` is blocked by the app seccomp filter ([termux/termux-packages#31800](https://github.com/termux/termux-packages/issues/31800), 2026-09-21). An NDK helper is not added: where the syscall is blocked the helper dies with SIGSYS and the stop does not happen.

The owned path is parenthood. `wait(2)` (man-pages 6.20, 2026-06-05) keeps a terminated child as a zombie, and the kernel keeps that pid, until the parent waits. `kill(2)` on the same page: signal 0 only tests that some process holds the number, and a pid below -1 is the process group. `start.sh` writes `meridian-hold` into the port directory and leaves it as the parent. The holder does not wait until it has signalled its child. Stop is `stop.req`, or TERM to the holder while `start.sh` still has not waited for it. The holder uses the shell's `kill`, not `env kill`, and signals the child's process group so a launcher that backgrounded the real server (the litert bin) is stopped with it. A holder that finds its child in state `Z` waits without signalling. It removes `hold.pid` only when that file is still its own pid.

A server that is already running cannot be adopted. `stop.sh` still reads the command line and then calls `env kill` for that one. The window remains there. `PortHealthTest` starts stand-ins with no holder; that path is what stops them.

Checked here, not on a phone: `node /tmp/run-cjs.cjs engine/stop-port/test/stoptest.js` all passed (owned stop and `all` do not call the PATH kill; a reused unowned pid is not KILL'd; a stuck server is STILL). `node /tmp/run-cjs.cjs engine/start-port/test/killtest.js` all passed (owned command line changes, PATH kill log empty; residual with no holder, TERM still delivered to the replaced line; an unreaped child stays state `Z` until `wait`; a real stand-in reaches READY, the same preset is UP, stop ends it with an empty PATH-kill log, a second stop is NONE, a changed preset replaces it the same way, and a server started with no holder is stopped through `env kill`). `sh -n` on both scripts. `sh engine/stop-port/check` printed `READY stop-port`. Gradle is not in this sandbox, so `StartPortTest` and `PortHealthTest` were not run. procps is not installed here; the live test supplied its own `pgrep` for those processes only.

## Not done (this note is not the end of the file)

The rest of Chat, the rest of Gaming (the live screen against a phone), the rest of Parallel, NullCloud, and a last pass over Core. The five unsigned APKs wait until that is finished. A server `start.sh` did not start can still receive TERM if its pid is recycled after the command-line read and before `env kill`. A server `start.sh` did start is stopped by its parent. Neither path was run on a phone. Units after this one were reviewed later. The current remainder is the last "Not done" in this file.

## This unit — a failed recording is not an imported session

Gaming's helper `op` in [gaming-helper.js](front/gaming/web/gaming-helper.js) kept Core's text and dropped the exit code. `tuneFail` only sees a refusal token or a trailing `exit N`, so a part that exited 1 was stored, and `importNew` set `done` for that file. It is not read again. The helper now keeps the code on the last line, the same shape `gameOp` uses. A missing code is 1. A failed size or part returns nothing and the file stays not imported. An empty pid still means the recorder is not writing: the exit line is stripped before that check, so a finished file is still read.

A fingerprint listing that exits non-zero does not start a measurement. A later `fp.run` that fails does not start the next thread and does not save the fingerprint. Restrict says "Restricted" only when the answer is not a failure and the body contains the word `ignore`. `gameOp` no longer writes `exit undefined` when the code is missing.

Checked here, not on a phone: `node /tmp/run-cjs.cjs front/gaming/test/tuneopstest.js` all passed. GitHub Actions was not run.

## This unit — a job with no code is not a success

Parallel's console, in [index.html](front/parallel/web/index.html) `exec`, took the exit code from the last line of the output and used 0 when that line was missing. Termux's job record uses -1 when it has no code (`RunCommand`: the exit is -1 when none). The page's match did not accept a minus, so `exit -1` became exit 0, and a plan step was Done. The code on the job record is now the result. -1 and a missing line are exit 1. A trailing `exit 0` printed by the command does not override a non-zero record.

A session saved while the block still said `Connecting to Termux.` was rewritten, on the next open, as exit 0 ("Termux may still have finished it"). That text no longer started with `Connecting to Termux`, so it also counted as proof the Termux link had worked (`markLinked`). The block is now exit 1: the app closed before Termux reported a result. It does not mark the link.

Doctor steps go through `doctorRun`. A Core result with no numeric code was `Number(r.code || 0)`, which is 0. A missing code is exit 1. A real 0 stays 0. Core not answering is still not a finished step.

`stop all` and `stop one job` ignored the scheduler's exit. The stop-all script exited 0 when `termux-job-scheduler` was not installed, then deleted `$HOME/.meridian/jobs/*.meta` and said every job was cancelled. One job did the same: cancel, delete the meta file, `echo stopped`, and the page always said stopped. `termux-job-scheduler` ([termux-api-package scripts/termux-job-scheduler.in](https://github.com/termux/termux-api-package/blob/master/scripts/termux-job-scheduler.in), `set -e`) and `JobSchedulerAPI.runCancelJobAction` print `No job N found` and return normally when that id is not pending, so a cancel of an id that was never scheduled is still exit 0. A non-zero cancel (the tool missing, or `timeout` 124) no longer deletes the meta file and the page says it failed. The tool missing is the same `MERIDIAN_NO_JOBAPI` / exit 3 the schedule path already uses.

The Termux job script in [PageJob.java](phone/termux-jobs/src/main/java/meridian/phone/termuxjobs/PageJob.java) ended with `exit ${status:-0}`. A code file left by an earlier command was read after this run, so a runner that failed before writing a new code still exited 0. The old file is removed before the run. A missing or non-numeric code exits 1. A command that writes 3 still exits 3.

Checked here, not on a phone: `node /tmp/run-cjs.cjs front/parallel/test/jobexittest.js` all passed. `node /tmp/run-cjs.cjs front/parallel/test/plansteptest.js` all passed. `node /tmp/run-cjs.cjs front/parallel/test/phoneopstest.js` all passed. `org.junit.runner.JUnitCore meridian.phone.termuxjobs.PageJobTest` OK (9 tests), including a stale code file and a missing code. Gradle was not run. GitHub Actions was not run.

## This unit — a missing exit line is not a finished Doctor step or recipe

An earlier note in this file said Doctor and Recipe runners append an exit line, so a missing line is not what those callers see. That is true only for the phone job runner, which writes `\nexit N` when a command finishes. A caller that hands back a body with no such line was still treated as exit 0. Doctor `exitCode` in [meridian-doctor.js](fixer/flow/web/meridian-doctor.js) returned 0 when the match failed. Recipe `exitOf` in [meridian-recipes.js](fixer/recipes/web/meridian-recipes.js) did the same whenever the body was not null. `runRecipe` then set `ok: true`. A recipe step, post-test, and syntax check did the same, so a runner that never reported a code was a finished step.

`exitCode` and `exitOf` now return -1 when the line is missing. `runRecipe` is done only when that code is 0. A null answer is still unavailable, not done. A recipe precondition that fails does not call `Mind.outcome` and does not change the proof counts. A run Core refuses (`outcome` returns `ok: false`) does not increment `proofs.ok`, does not store the skill, and the result is `ok: false` with "Not recorded", not "Done". A real failure still increments `proofs.fail`. If Core also refuses that failure record, the why says Core did not keep it. Three accepted clean runs and no failure are still what makes a recipe proven.

Checked here, not on a phone: `node /tmp/run-cjs.cjs fixer/flow/test/doctorexittest.js` all passed (no exit line is not done, exit 1 is not done, exit 0 is done, a null answer is unavailable). `node /tmp/run-cjs.cjs fixer/recipes/test/recipestest.js` all passed (a body with no exit line is not a finished step; a refused reward is not a proven run and the skill is not stored; a failed precondition is not sent as a reward). GitHub Actions was not run.

## Where this is written

This file is the ledger. Source files do not carry a second copy of what was reviewed, what is left, or the rule. A comment in a function says what that function does. It does not list the audit.

The rule for a result: a run that did not finish, a handoff, a missing exit line, and a reward or card Core did not take are not a success. Say what did happen (the Sandbox passed, the command was opened in Termux, Core refused). Do not say Done, kept, Applied, or recorded unless that part confirmed.

## This unit — a card Core did not take is not kept

Fixer Forge, `learn` in [meridian-forge.js](fixer/code/web/meridian-forge.js). The learn stage called `Mind.outcome` for every finished stage and then always wrote "N stage outcomes for the Learning Kernel" with status ok. The return was ignored. A refusal is now not that sentence. None taken is "Core did not take the N stage outcomes", status warn. Some taken names how many, and the rest as refused. All taken is the old sentence. A recipe card and the report document were already added to the evidence only when `put` returned ok. No Core is still "standalone: no Core to learn into". The product's own ok is still the Sandbox build, not this stage.

Labs practice cases, `oneCase` in [meridian-android-gen.js](lab/lab/web/meridian-android-gen.js). A case the checks passed wrote "kept: a card in Core's library" and marked the last stage done before `MeridianLibrary.put` answered. No library, a refusal, and a put that rejects did not change that line. The note is now written after the answer. An id with `ok` not false is "kept". Anything else is stage "Not kept" and "The checks passed. Core did not keep the card." The case can still be `fixed`: that word is the checks, not the card.

Checked here, not on a phone: `node /tmp/run-cjs.cjs fixer/code/test/forgelearntest.js` (refused, all taken, one of two, no Core). `node /tmp/run-cjs.cjs lab/lab/test/gencardtest.js` (a fixed vibrator case whose put returns disk full is not "kept"; the same seed whose put returns an id is). GitHub Actions was not run.

## This unit — a failed Doctor step is not "fixed"

Parallel's plan result is the boolean Chat and NullCloud print as "fixed" or "Parallel fixed it." `maybeFinish` in [meridian-doctor.js](fixer/flow/web/meridian-doctor.js) sent that boolean from the area checks alone. A step could exit 1, the log kept the ✗, and the headline was still fixed once the same checks passed. A failed check did the same when the area had already been OK.

The headline is now false when a step in this plan failed, and the text says the checks pass and a step did not. A step that exits 0 and whose checks then pass is still "fixed it". Skipping when the checks already pass is still OK: nothing failed. A step that ran and left the problem in place is still not fixed.

Checked here, not on a phone: `node /tmp/run-cjs.cjs fixer/flow/test/doctorexittest.js` (no exit line, exit 1, exit 0, no answer; a failed step whose checks then pass is not fixed; a step that exits 0 and whose checks pass is; a failed check is not fixed because the area was already OK; a skip while the checks pass stays OK). GitHub Actions was not run.

Closed, not a lie, not changed. Codegen `runCode` returns the Sandbox's ok, and the note says the tests passed in the Sandbox. It does not say Core kept the reward. Forge build evidence counts library ids from `putCards`. A queued put has no id, so it is not called kept. A refusal that still carried an id was not seen. Labs `toCore` sets `run.core` from the episode only. The test screen's PASS and FAIL are the test results. It does not say each outcome was recorded. Recipes already refuse an unaccepted proof (`716591b6`). Those four were closed as not a lie. It is not a sign-off of Fixer or Lab.

## This unit — a Sandbox pass is not a stored card

Parallel's Auto feed, step 4 in [index.html](front/parallel/web/index.html) (`cardOf` / `applyVerdict`, drawn by `stageHtml`). The Auto feed emits `pass` when the Sandbox matches. It sets `kept` only after `MeridianSandbox.keep`, and `stored` only when `MeridianLibrary.put` returns ok. The page ignored both and wrote "Stored as a proven card" and "Kept as a card" from `pass` alone. A refusal that still carried an id was also added to the recent fixes.

The step now says "Stored as a proven card" only when `stored` is true and there is a card id. A pass that was kept on disk but not taken by Core says the Sandbox passed and Core did not take the card. A pass that was not kept says it was not kept. A failure still says nothing was stored. The verdict line stays "Fixed, proven in the Sandbox": that sentence is the Sandbox, and the Auto feed's Fixed counter is the same count (`bump("fixed")` before keep). They were not relabelled.

Read in this pass, not changed. Auto feed's own `cycle` already emits `kept` and `stored` separately, and a missing library says the fix is in proven/ only. Diagnose `judgeChecks`: a probe that is not done is unknown, not a pass. Repro's card and export lines already say when Core has not taken the proof. Sandbox `keep` is ok only when the kept marker is in the output. Audit `auditSave` is ok only after `setItem`. A model edit in `meridian-diag-fix.js` says "Not verified yet." Trace counts recorded, written, and lost apart. Repair's search returns a candidate the Sandbox still has to judge. `dgRunFix` does not call a non-zero fix verified.

Not opened. The Java stations have no page that names a card stored: causes, checks, code-slice, ddmin, diag-tools, error-facts, evidence, families, fingerprint, hitting-sets, isisnot, ladder, localize, model-record, model-repair, program, sbfl, struct, system-model, templates. Thirty directories sit under `fixer/`. This unit is one page line, not a sign-off of them.

Checked here, not on a phone: `node /tmp/run-cjs.cjs front/parallel/test/feedcardtest.js` (a refused put with an id is not stored; a pass that was not kept says so; a failure stores nothing; a taken card is stored and the Sandbox line stays; stored without an id is not kept). GitHub Actions was not run.

## Not done

Chat, NullCloud, Gaming, Parallel, and Core stay open: this file's units are the paths that were read, not a sign-off of an app. Fixer and Lab are the same. The Java stations named above were not opened. The five unsigned APKs wait. Nothing in this unit was run on a phone. A server `start.sh` did not start can still receive TERM if its pid is recycled after the command-line read and before `env kill`. The preview-licence hash was not re-checked against sdkmanager.


## This unit — Fixer Java source review and cause-ranking repeatability

Reviewed the Fixer station inventory and the Java implementation around evidence, checks, cause ranking, code slicing, templates and model repair. The current inventory has 30 station directories and 30 entries marked built in fixer/ORDER; the generated inventory block in fixer/CONTEXT.md agrees. Two prose claims did not: fixer/ROADMAP.md said 22 stations, and the top-level fixer/CONTEXT.md described model-repair as proposed even though fixer/model-repair/station.json, fixer/ORDER, and the Java implementation mark and implement it as built. Those two docs are corrected. "Built" is now explicitly distinguished from audit or device sign-off.

A behavioral defect was found in CauseRanker.rank: when a HIGH cause lacked a required PASS check, ranking called lower on the caller's original Cause object. A later ranking of that same cause with the required check passing could not restore HIGH confidence, because the first call had permanently mutated the proposed input. Ranking now makes a per-call copy before lowering confidence. A regression test covers UNKNOWN followed by PASS on the same proposed cause and asserts the input remains HIGH. The existing tests for contradiction filtering, unknown fallback, ordering, deduplication and the three-item cap remain in place.

Verification limitation: this sandbox has Java/Javac but no Gradle executable and no JUnit jar found in the standard local locations. The focused JUnit test and Gradle suite have therefore NOT been run here. The earlier python3 tools/check/check.py attempt timed out; it is not recorded as passed. The source change is covered by a new regression test, but runtime verification remains pending.

Scope boundary: this is a focused Fixer Java/documentation unit, not a sign-off of all 30 stations. The full Java source tree is approximately 5,205 lines across 35 main-source files. Remaining work includes the other Java stations and their tests, all Fixer scripts and integration callers, the read-only guard's adversarial coverage, generated dependency checks, the broader Chat/Gaming/Parallel/NullCloud/Core/Lab audit, phone validation, and APK checks.

Focused verification follow-up: compiled the changed Cause, CauseRanker, Check and ReadOnlyGuard classes with javac (including the Js compatibility dependency), then ran a standalone Java smoke test against the same cause object twice. It passed: UNKNOWN downgraded only the returned result, the proposed input stayed HIGH, and a later PASS produced a HIGH confirmed result. This does not replace the JUnit station test or full Gradle suite.

## This unit — ReadOnlyGuard blocks ip netns command execution

A focused adversarial review found that the guard's previous ip rule rejected common mutating verbs such as set/add/flush but allowed unrecognized subcommands by default. In particular, `ip netns exec` can launch an arbitrary program, so the guard could approve a check that executes a second program despite the top-level `ip` command being allowlisted. The ip branch is now a positive allowlist: only read-only address, route, link, neighbor and rule queries (with show/list/get/help actions) are admitted. Unknown objects such as netns and xfrm are refused. Added regression cases for `ip netns exec` and `ip xfrm state add`, plus a positive `ip -4 route get` case. Updated the station rules and context to describe the actual boundary.

Verification in the local audit copy: compiled ReadOnlyGuard with javac and ran a standalone Java harness. `ip netns exec`, `ip netns list`, `ip route add` and `ip xfrm state add` were refused; `ip addr`, `ip -br a`, `ip route show table all`, `ip link show` and `ip -4 route get` were accepted. This is a focused smoke test, not the station's JUnit suite. Gradle/JUnit and phone execution remain unrun. The guard remains a conservative parser, not a complete shell interpreter; continued adversarial review is required.

## This unit — Checks station adversarial review and generated inventory evidence

A second review of ReadOnlyGuard found an allowlist gap: its former ip rule blocked common mutating verbs but default-allowed other subcommands. `ip netns exec` can launch another program, so it could cross the check's read-only boundary. The guard now positively allows only the diagnostic read queries needed for address, route, link, neighbor and rule objects, and rejects unknown objects/actions. Regression cases cover `ip netns exec`, `ip xfrm state add`, and a positive `ip -4 route get`. The station's RULES.md and CONTEXT.md now state this restriction. A standalone javac harness confirmed the dangerous forms are refused and existing query forms remain accepted. The full JUnit station test remains unrun because this environment has no Gradle/JUnit installation.

The generated inventory check exposed one stale evidence label: engine/stop-port has page tests under its own test directory, but docs/INVENTORY.md called its evidence `script`. The generator's output was inspected in a disposable local copy and only that row changed. The matching line on this audit branch now says `page tests`. No generated code or station metadata was changed.

Generator/check results run individually in the local archive: registry (169 stations), ports, secrets, SoC presets, manual (303 cards / 169 stations), backup rules, diagnostic copy, art, Termux bundle, topology assets, CI paths, and duplicate-function scan all passed. `genstations.py --check` initially identified the one inventory row above; after aligning the branch's inventory row, its expected output matches. `jsdeps.py --check` and `doctor_steps.js --check` could not run because the archive/runtime lacks the declared tools dependencies `acorn`, `eslint-scope`, and `globals` under tools/node_modules; no dependency installation was attempted. The all-in-one tools/check/check.py run was not completed within the available execution window, so it is not marked passed.

## This unit — Evidence redaction covers inline assignments, named facts and working paths

Reviewing Redactor against Snapshot's actual fields found three gaps in the documented "secrets never stay" boundary. Secret-named assignments were only recognized at the beginning of a line, so a command such as `env MY_SESSION_ID=... command` could retain the value. Snapshot facts were redacted by value alone, so a plain value stored under a secret-bearing name such as API_TOKEN could remain. Snapshot.cwd was copied without redaction. Redactor now recognizes secret-named assignments after non-identifier boundaries, exposes a name-aware redaction overload for fact values, and Snapshot redacts cwd as well as command/output/facts. EvidenceTest adds regressions for all three cases. RULES.md and CONTEXT.md now describe the actual behavior.

Verification in the local audit copy: javac compiled ErrorReader, Redactor and Snapshot; a standalone Java harness confirmed `env MY_SESSION_ID=...`, a `COOKIE=...` path segment, and an API_TOKEN fact are replaced with `[redacted]`, while ordinary command text and PATH=/usr/bin remain. The full EvidenceTest JUnit suite was not run because JUnit/Gradle are unavailable. Redaction remains pattern-based and cannot guarantee detection of every possible secret format; the code and docs should not imply cryptographic or exhaustive secret detection.

Evidence follow-up: a second Snapshot edge case was found. The old body-strip regex removed any text ending in `exit N`, even when it was prose (`the process reported exit 2`) and no standalone exit record had been parsed. It now recognizes and removes only a standalone `exit N` line. The missing-evidence descriptions are also passed through Redactor before being stored. EvidenceTest covers both. Local javac smoke tests confirm a prose suffix is preserved with a null exit, while an appended standalone exit line is parsed and removed; secret-bearing missing text is redacted. JUnit remains pending.

## This unit — Program masking offsets and Bash quoted text

Program.mask is used by Localize and Templates to identify names, calls and operators without mistaking string/comment contents for code. Its stated contract is same-length masking. The Java implementation had two edge cases: a backslash at the end of a quoted line emitted two mask characters for one source character, shifting offsets; and Bash double quotes were not tracked, so a `#` inside a double-quoted string could be treated as the start of a comment even though Bash keeps that text as code. The mask now emits one placeholder for a trailing escape and tracks Bash double-quote boundaries while preserving the quoted content. Added ProgramTest cases for both behaviors and for ordinary Python string/comment offsets. Program's inventory evidence is updated from downstream coverage to direct tests, and CONTEXT/RULES now describe the invariants.

Verification in the local audit copy: javac compiled Js and Program; a standalone harness confirmed identical lengths for all three cases, preserved `# $name` inside Bash double quotes, and masked Python string/comment contents without changing offsets. JUnit/Gradle were not available, so ProgramTest was not run by the test runner. The same-as-old suite and full downstream repair tests remain pending.

Checks guard follow-up: the adversarial review continued beyond ip. Awk's command-execution check used the literal substring `system(`, but awk accepts whitespace before the parenthesis. `awk 'BEGIN { system ("id") }'` and a tab-separated equivalent were therefore admitted. Gawk's `@include` source directive was also not blocked. The guard now matches `system` followed by optional whitespace and `(`, and refuses both `@include` and `@load`. Regression cases were added. Local javac smoke tests confirm the whitespace and tab forms plus `@include` are refused, while a normal read-only awk print program remains accepted. The guard's JUnit suite and Gradle tests remain pending.

Checks guard follow-up: the allowlisted `sort` command also had a hidden execution option. GNU sort's `--compress-program` can launch an external compressor when temporary runs are needed; explicit temporary-directory options also create side effects outside the check's read path. The guard now refuses `--compress-program`, `-T` and `--temporary-directory` in addition to output-file options. Added regressions for both `--compress-program=...` and separate-argument forms, plus temporary-directory forms. A javac harness confirmed these are refused while ordinary `sort -n` and `sort -k2` remain accepted. The station JUnit suite remains pending.


## This unit — Fixer cause and family definitions own their input collections

A focused object-lifecycle review found that Cause and Family exposed unmodifiable list wrappers but retained the caller's original mutable list as the backing store. A caller could therefore change a constructed cause's required checks/contradictions, or a family's classifier signs, after registration without touching the model object. That makes diagnostic behavior depend on external mutable state and undermines the apparent immutability of these definitions.

Cause now makes defensive copies of its `requires` and `contradicts` inputs before wrapping them as unmodifiable lists. Family does the same for `signs` and treats a null signs list as empty. Regression tests mutate the original lists after construction and attempt to mutate the exposed lists; they assert that the stored definitions remain unchanged and that the exposed lists reject mutation.

Verification limitation: the tests were added on the audit branch but were not run through JUnit/Gradle in this environment. No phone validation was performed. This closes only the input-collection ownership defect in these two model classes; it is not a sign-off of the Cause or Family stations.


Focused verification follow-up: the unpacked archive predates this branch patch, so compiling its unmodified Cause/Family files initially exercised the old behavior and failed the new ownership assertion. That result was not attributed to the branch patch. A temporary source overlay with the exact defensive-copy changes from the branch compiled with javac, and a standalone smoke test passed for Cause and Family: later mutations of constructor lists did not affect the objects, exposed lists rejected mutation, and a null Family signs list became empty. This overlay check is not a JUnit/Gradle run and does not replace compiling the fetched branch tree.


## This unit — Fixer program snapshots and incomplete check verdicts fail closed

A focused review of Program.File and Check.ran found two state-boundary defects.

Program.File exposed the caller's mutable line list directly. Program.functions caches its parsed function list on the File instance, so an external mutation could change the source lines after the cache was populated and leave function scopes stale. No in-repository caller was found mutating File.L directly; Templates creates separate working lists for proposed edits. File now takes a defensive copy and exposes it as an unmodifiable list, making its cached function map consistent with its source snapshot. ProgramTest now verifies that later caller-list changes do not affect the file, the parsed function name remains the original one, and direct mutation is rejected.

Check.ran trusted the Judge to return a non-null Verdict with a non-null Result. A faulty judge could therefore crash the investigation with a NullPointerException instead of preserving the rule that uncertain evidence is UNKNOWN. A null verdict or null result now produces UNKNOWN with an explanatory note; it is never promoted to PASS. ReadOnlyGuardTest adds both cases.

Verification in the disposable local archive: javac compiled Js, Program, ReadOnlyGuard and Check. A standalone Java smoke test passed for immutable Program.File snapshots, stable function parsing, rejected direct mutation, and both null-judge cases returning UNKNOWN. The new JUnit tests and Gradle suite were not run. No phone validation was performed. The change closes these specific model-boundary defects, not the full Program or Checks station audit.

## This unit — merge of `audit/documentation-alignment-2026-12-15` into the Core navigation branch, and what it needed

The audit branch (53 commits, 23 files, all under `fixer/` plus `docs/`) is brought in whole. What it inserts:

- **Read-only guard** (`ReadOnlyGuard`, `Check`): `ip netns` and other `ip` subcommands that can run a program are refused; `awk` system calls written with whitespace are refused; `sort` options that call an external compressor or a temp path are refused; a null verdict or result from a judge is UNKNOWN, not a crash.
- **Evidence** (`Redactor`, `Snapshot`): secret assignments in paths, arguments and named facts are redacted; only a standalone `exit N` line is read as an exit code, prose ending in `exit 2` stays prose.
- **Program** (`Program`): masking keeps bash quoted code and masks comments by language; a trailing escape no longer changes the mask length; `Program.File` keeps an immutable copy of its lines.
- **Causes and Families** (`Cause`, `CauseRanker`, `Family`): ranking no longer mutates the proposed causes; model collections are copied defensively.
- **Docs**: `fixer/CONTEXT.md`, `ROADMAP.md`, station `CONTEXT.md` / `RULES.md`, `docs/INVENTORY.md` and this log.

Three things in it did not hold up when run, and are corrected here:

1. `Snapshot.java` line 31, `Redactor.java` line 37 and `EvidenceTest.java` line 13 held a literal backslash-n instead of a line break, so `fixer/evidence` did not compile (14 javac errors). They are real line breaks now.
2. `ProgramTest.ordinaryQuotedStringsAndCommentsKeepTheirPositions` looked for the word `literal` in the masked line. String text is masked, so `indexOf` was -1 and the test threw. It now asserts that the string text and the trailing comment are both blanked and no `#` is left. The mask itself was right.
3. `docs/manual/manual.json` (and its copy under `library/refresh`) was regenerated, because the station `CONTEXT.md` edits feed it.

Checked here: all 30 JUnit classes of `fixer/` and `kernel/` pass (`RustCoreTest` is not run: it needs the native library); the nine pure-Java classes of `phone/elevation` pass (they cover 39 tests). `front/core/test/uefitest.js` passes. `tools/integration_audit.py` has 0 failures. Not checked: the Android-side Java (`Elevation.java`, `CoreActivity.java`) was only parsed, since this machine has no `android.jar`; nothing was run on a phone. `check.py` still reports the `phone/termux-jobs` jsdeps loop and a stale `docs/JS_COUPLING.md`, which were there before.
