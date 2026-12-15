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

## Not done

The rest of Chat, the rest of Gaming, the rest of Parallel, NullCloud, and a last pass over Core. The five unsigned APKs wait until that is finished. The documented gap in `start.sh` (a recycled pid can still receive TERM) is unchanged.














