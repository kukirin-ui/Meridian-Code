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

## This unit — a removal holds the load (`c6b985f3` follow-up)

`meshLoad` and `roleStart` could start a server while `meshDrop` was still stopping one. Restart, the fixer load and a context save could also clear `X.mesh.loaded` before that stop finished. The guard is `meshBusy()` inside `meshLoad` and `roleStart`, so every caller hits it, including the Lab, Fit, adapters and a turn. The three places that cleared `loaded` first now look before they clear. A scan, an export or a chat send is not blocked.

A rejected stop used to free the id and return, without publishing and without recording which server had not answered. The rejection is taken by the next `then`'s onRejected ([MDN `Promise.prototype.then`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/then): a handler that returns a rejected promise rejects the promise `then` returned, and the following onRejected receives it). The model stays in the list. A server that already returned `STOPPED` stays down. The one that rejected is `still`. `chatFire("engine")` runs once, `ports` does not, and `meshDropId` is cleared so the removal can be tried again.

Checked: `front/chat/test/livetest.js` (load and role start during a drop, rejection before the first stop, rejection after one stop, retry). `engine/stop-port/test/stoptest.js` and `sh engine/stop-port/check`. The six older Chat page tests still pass.

## Not done

The rest of Chat, the rest of Gaming, the rest of Parallel, NullCloud, and a last pass over Core. The five unsigned APKs wait until that is finished.











