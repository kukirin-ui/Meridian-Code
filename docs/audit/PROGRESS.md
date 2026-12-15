# Audit progress

Repo: `/workspace/m402`, `kukirin-ui/Meridian-Code`, branch `integration-audited`.
This file is the running register. It is not a claim that the five apps are finished.

## Closed units

- `211a86fd` Core Setup packages. Install starts `setup.run`. A running step is what the page follows.
- `7eefc729` Search index and the kit download. The index prints each card count and can fail. The kit writes sizes and `sdkmanager` output while they run.
- `3d14ff5d` Core actions. Termux:API has Install. Out-of-date builds and the search index have Run setup. Aurora's download is read every second while it runs. `InventoryTest`: 14 tests, JUnit 4.13.2, OK (compiled and run here; there is no `gradlew`).

## This unit — Core Knowledge

Core's Knowledge page showed counts only. The pack browser already exists (`library/pack/web/meridian-knowledge.js`) and Chat, Parallel and NullCloud open it. Core's page did not load it, and its WebView has `MeridianCore` rather than `MeridianData`, so the browser could not read the pack. The page now loads that same file. `knowledge.pack` returns `Pack.text()`, the one pack the mirror already serves. The button is Open the pack. There is no second tree.

Checked: `uefitest.js` all passed, including a card from that pack drawn by the existing browser.

Two agent runs were started for Chat and for Gaming, in separate worktrees. Both returned only an opening sentence and no diff. Those apps are not audited. The work above was done in this tree.

## Not done

- The rest of Core's pages, then Chat, Gaming, Parallel and NullCloud.
- The five unsigned APKs wait until that scope is finished.
