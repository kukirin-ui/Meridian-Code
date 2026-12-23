# Chat (the page)

Chat's page, on the map: every web file it loads lives once, in the station it belongs to, and is put together into the
app's www/ from front/chat/web/assets.json.

- Kind: app · state: built · after: agent/turn, bus/link, care/health, cloud/complete, cloud/platforms, core/secrets, engine/model-store, fetch/fetch-page, front/shell, front/theme, hardware/system, phone/apps, phone/device-actions, phone/files, phone/net-switch, phone/termux-jobs, update/setup, voice/ears · web after: agent/actions, agent/rescue, engine/adapter-manager, engine/answer, engine/build-manager, engine/model-catalog, engine/search-index, engine/stop-port, fixer/flow, chat-kit, workspace-selector, hardware/task-killer, kernel/clock, kernel/page, library/card, library/learn-export, peer/mesh, voice/speak
- web/index.html: the old page; its one `<script src="chat.js">` is replaced by the moved pieces, in chat.load.json's order.
- web/chat-main.js: the page's state, data and start-up from the old chat.js (207 statements, their old order), loaded last.
- web/chat-front-chat.js: the old chat.js's page functions (rendering, rooms, sheets, settings, storage).
- web/chat.css, live-gadget.js, port-windows.js, phone-page.js: moved unchanged.

How the old chat.js (5,016 lines, 379 functions) was moved: tools/split_chatjs.js puts each top-level function, byte for
byte, into the station tools/chatjs_map.json names (<station>/web/chat-<area>-<station>.js, 37 stations); everything else
into chat-main.js. The other 50 scripts the page loads (apps/chat/web and shared/web) were placed whole, unchanged, by
tools/place_web.py (removed with the other move tools on 2026-12-14): each lives in one station, for every app that loads it.

Proofs of the move (true at commit 763ffad, when the page was moved and nothing changed yet):
- node tools/split_chatjs.js <clean-meridian> --check: the pieces hold every statement of chat.js exactly once, unchanged.
- node tools/check_chatjs_load.js <clean-meridian>: the old file and the pieces, loaded the same way, leave the same 447
  global functions and the start-up runs through in both.
- python3 tools/build/assemble_chat.py <dir> --compare <clean-meridian>:
  every one of the 51 files the old page loads is the same, byte for byte.

Chat's Android shell is Java since the move (front/chat/src/android, front/shell); no Smali file is in the repository or in a
build, and tools/check/check.py refuses one. The page is put together by tools/build/assemble_chat.py (below).

Since the move the page is changed one duplicate at a time (the duplicate list kept during the move, removed on 2026-12-14). After each change:
node tools/check_chatjs_load.js <clean-meridian> <functions meant to be gone>: the old page and the page now load the
same way, and only the named functions are gone.
- 2026-12-08, starting a server: every start goes through engine/start-port (engine-start.js: the port's preset, made by
  preset-from-page.js from the page's settings, written to ~/.meridian/ports/PORT/preset.env, started by start.sh).
  Gone: roleScript, semScript; the wake's files are presets now. update/setup's engine-install.js puts the engine's
  scripts into Termux (they ship in the app as engine/...). meshScript stays only for the benches, until their merge.
- 2026-12-08, Core manages the starts: with Core, the page hands it the preset and asks for "wake" (Core's WorkService:
  the Fit, then start.sh); without Core it runs the same start in Termux. meridian-jobs.js gained run(kind, req) for
  Core's work kinds (termux, wake). The speculative and context-fit tests go through engine/bench-runner (engine-bench.js,
  bench.sh now also reports prompt tokens, peak memory and drafted tokens). Gone: meshScript, srvThen, startFile,
  slotSaveBeforeKill, specOpts, memOpts, killMain. No page code starts a llama-server any other way now.

The page is assembled by tools/build/assemble_chat.py from web/assets.json ("www": every shipped file and where it lives;
"include": the files index.html takes in with /*#include x#*/). The old tools/assemble.py steps are kept for Chat: the
includes, meridian-start.js (front/shell) before every other script file, every script file accounted for (LAZY:
skill-trees.js by meridian-router.js, meridian-licenses.js by index.html), and the Content-Security-Policy with the
SHA-256 of each inline script. Compared with the old assembly: the same files except chat.js (its pieces), the three
merged files (port-windows.js, meridian-jobs.js, autotune.js), and config.json and sandbox-sets/, which nothing in Chat
reads (only the old meshConfig, which no page calls, and Parallel).

The app (src/android): MainActivity (the old one's screen, window, keyboard, lifecycle and bridges, from its smali),
Deck (window.MeridianPhone: every call a page makes, each to its station), TermuxResult (the manifest's receiver),
AndroidManifest.xml (the old package, permissions, queries and component names, so it installs over the old app) and
res (the old icon and xml). conf/version.properties: versionCode 164 (the old app is 163), versionName 4.0.0.
Built by tools/build/build-chat.sh (javac, d8, aapt2) from the stations tools/build/chat_sources.py lists; .github/workflows/chat.yml
builds it on every push and signs a test copy with a throwaway key.

## Jobs

Chat's page starts no Core job of its own and has no wait loop on tlm.work.chat: its turns go through MeridianJobs,
and a turn that outlived the page is picked up with MeridianJobs.wait (agent/turn). armJobs in web/chat-main.js wraps
MeridianPhone.startJob, the phone bridge's own single Termux job (not Core's work service), only to label that job and
keep the last one's answer for the job panel; the call itself passes on unchanged.

## Share

Android's Share sheet lists two Meridian targets: "Meridian Chat" (text, pictures, any file, several at once) and "Ask
Aurora" (text and links; an activity alias of the same screen). `ChatShare.java` waits until the page calls
`MeridianShare.ready()`, then sends a `share-text` event for text and reads each file with Files' attachment reader, so a
shared file becomes the same `attach-picked` event as a picked one: the big rounded preview, the image shrink, the zip and
text rules, Chat's own storage. The intent is marked as delivered (action back to MAIN), so turning the phone does not
paste it twice. Nothing goes out: the text waits in the box until Send.

## The empty chat: drawers and the aurora (2026-12-13)

An empty chat shows three drawers on the left, top to bottom (`drawers()`): Start (the starters below), Status (the four
tiles: Model, llama.cpp, Core, Project) and This morning (the Morning Radar's top three, `MeridianPulse.radar(3)`; a tap
puts the news in the message box). One is open at a time, remembered in `x-shelf`. Behind the page the aurora lives
(meridian-fx.js draws it on `#mfx-field`; `MFX_STILL = "entrance"` keeps only the entrance still); the old still slit
and edge glow are gone, the family's living glow (meridian-nav.css) is the edge.

## Starters in an empty chat

In the Start drawer, an empty chat lists up to four real things to try, each only when it works now: Explain this photo,
Fix my code (opens Parallel at the Fixer through `MeridianPhone.openScreen`), How is my battery?, Show me around
(Aurora's tour). A tap fills the message box or opens the place; you send it yourself.

## Accessibility (measured 2026-12-13, headless Chrome at 412 × 915, every app's first screen)

- Labels: every button and field on the five first screens has a name TalkBack reads (aria-label, title or its words).
- Touch areas: Chat's header and composer buttons, the family header's buttons and Aurora's orb, Speak and Send now
  answer within 48 × 48. Core's EZ/ADV switch is 48 dp wide with a 48 dp touch area (4 px more room under Core's header)
  and Aurora's window header buttons are 36 px, 12 apart, each answering within 48 × 48 (owner's yes, 2026-12-13).
  Still under 48: Core's tab row (MAIN, PLATFORM, …), about 25 dp tall.
- 200% font size (WebView follows Android's font scale): no page becomes wider than the screen; Chat's tiles were pushed
  off the right edge and now stay on screen with their words cut by …. Long header titles are cut the same way.
- Contrast: no text under WCAG AA in the theme's colours; two hits ("Set up", "Open Model") were dark text on the accent
  gradient, which the measure could not read as a background.

Native network paths in Deck (PageReader, WebGet, OpenRouter catalog) call the shared Net.check gate. HfBridge receives the same gate from ChatShell. Direct Agent completions use ChatClient with the same network gate and the shared OnlinePolicy; no alternate network-policy path is permitted.

`ChatShell` tracks per-Activity bridge sessions in `Map<Activity, Session>` so an old `onDestroy()` after Activity recreation never tears down a newer Activity's bridges or clears a newer Activity's `AgentPhone.host`.
## Native confirmation on file mutations

- `Deck` gates both `makeDir` and `writeFile` with `NativeConfirm.ownPath` and `confirm.ask("file.write", ...)`, returning `{"ok":false,"error":"cancelled"}` when declined.
- Regression coverage: `node tools/check/test_stations.js front/chat` (`fileconfirmtest.js`).
