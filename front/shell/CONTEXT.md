# Shell

- Kind: service · state: built · after: bus/link, care/health, phone/termux-jobs · web after: chat-kit, steps, theme, kernel/clock, kernel/page, library/card-search, media/diagram, peer/mesh, voice/speak

src/android: Web (window.MeridianWeb, Custom Tab; its NavGuard.allowOpen is now Links.allowOpen) and PickActivity (the import picker), moved from the old shared Java.

## The family shell's runtime part

web/meridian-shell-runtime.js is the one copy of the shell's page runtime for Chat, Parallel, NullCloud and Gaming:
in-app dialogs (mfConfirm, mfPrompt), taps that survive the keyboard closing, the card's pinch zoom (mfZoom), short
bottom-bar labels and the keyboard's room. Each page includes it (assets.json "include") after a small script that sets
window.__FAM_APP to its own name. It used to be pasted into each index.html.

## The link badge

mshell.js's MeridianFamilyUi.linkWords(termux, opt) is the one place that names an app's links for its header: Termux
(the app's measured state, or Parallel's bond: on, off, checking, no permission, not set up, not installed) and Core
(MeridianWork.available(), or the Core link a page passes, e.g. Gaming's helper), never one "Connected" word.
linkHtml draws the two lines with their dots in a .mshell-lnk2 button. Chat and NullCloud get it through mshell's
header, Parallel passes its own words, Gaming shows its one Core line.

## Core's job records (Watch and the Deck)

Neither starts a Core job of its own. The Watch (web/meridian-watch.js) wraps MeridianPhone.startJob and
MeridianWork.start so that every Termux job any page starts, through MeridianJobs or the phone's own bridge, shows in
its small Termux window; it only adds the window and passes the call on unchanged. It reads tlm.work.<app> to show
how a job ended. The Deck (web/meridian-deck.js) reads tlm.work.<app> for every app to show the family's running work.
Starting a job and waiting for its answer is MeridianJobs' (phone/termux-jobs).

## The native confirm

`NativeConfirm` (src/main, plain Java) is the family's one place that answers ALLOW, DENY or CONFIRM for what a page asks
the native layer: Core's dispatcher (every method's argument schema), Termux jobs (Chat, Parallel, NullCloud; Parallel's
run grant for the Auto feed without Core) and NullCloud's writes (decided on the canonical path). It keeps the 10-minute
windows, one per scope. `ConfirmDialog` (src/android) shows its question and returns the owner's answer, nothing more.
The decisions, the trust boundary and the known limits are in docs/history/reviews/APPS-REVIEW.md.

## App shortcuts

Long-press an app's icon: Chat has New chat and Ask Aurora, Parallel has Coder, Fixer and Media, Core has Health and
Aurora (each app's `res/xml/shortcuts.xml`, static shortcuts). Each opens `meridian://open/<id>` on the app's own screen.
`Opener.java` (here, used by the shared MainActivity and by Core's CoreActivity) keeps that name until the page takes it
through `window.MeridianOpen`; `web/meridian-open.js` (MeridianShortcut) is the page side: the app hands in its screens
once at the end of its start, `MeridianShortcut.ready({ coder: ..., ... })`, and the shortcut opens one of them.

## Share out

`ShareOut.java` (`window.MeridianShareOut`, in every app) sends a text or a file the page made through Android's share
sheet: the work-steps sheet's Share (the run as plain text), the diagram view's Share (its picture as a PNG) and Chat's
Export (a chat as Markdown). A file goes into the app's cache/share and `ShareFiles` (a read-only provider, authority
`<package>.share`) lets only the app picked read it.

## Edge to edge and Back

`SystemBars` already draws every app edge to edge with the bars' insets (Android 15 enforces it). Back: all five apps opt
in to Android 13+'s predictive back. The page tells Java whether Back has something to do (`meridian-deck.js` →
`window.MeridianBackState.can`, from a deck layer or the app's own `meridianCanBack`); `BackGesture` registers its callback
only then, so at the first screen Android shows its own back-to-home preview.

## Page and WebView teardown

- `Page` is the shared event/script bridge. It rejects callbacks once its Activity is finishing/destroyed or the owner has closed it.
- `Page.call` checks liveness before queueing work to the UI thread and checks again immediately before `evaluateJavascript`, so a callback queued before `onDestroy` is discarded.
- `MainActivity.onDestroy` closes Page, tears down app-specific bridges, nulls `web`, stops loading, detaches the `WebView` from its parent `ViewGroup`, and calls `destroy()`.
- Regression source contract: `node tools/check/test_stations.js front/shell` (`page-lifecycle-test.js`).

## Command Deck security blocks

- `meridian-deck.js` guards `setField` (blocks `type="password"`, secret/token/key fields, and `RISKY`-labeled inputs), `press` / `goPage` / `takeGo` (blocks cross-app `deck-go` from clicking `RISKY` controls), expands `RISKY` across English and Croatian mutating verbs while keeping navigation/read labels unblocked, and passes `{ noAsk: true }` in `heardWatch` when `MeridianAurora` is absent.
- Regression coverage: `node tools/check/test_stations.js front/shell` (`deckriskytest.js`).

## The guide

`web/meridian-guide.js` (any button with `data-guide`, and Aurora's words "guide", "commands", "vodič", "komande") asks first: what do you
want to get done, and what are you (the Career Library's professions and a few everyday ones). A goal is a way of steps on the real
pages, also across the apps; its place is kept in Core's shared data (`aurora/way`), what the owner said he is in `aurora/work` and
`aurora/worksAs`, which library/pack gives to the models. `test/guidetest.js` holds the content against the pages, the Career Library
and Aurora's own rules: nothing in it may be promised and missing.

## What Meridian does (the system map)

`web/meridian-sysmap.js` (any button with `data-sysmap`: the work steps' foot, Chat's drawer, Core's Overview, Gaming's and
Parallel's Tools, NullCloud's Model page) is a list a person reads: what goes on now (who asked whom, about what, how it ended)
and the eleven things Meridian can do, each with one word how it stands. The facts come from
`web/meridian-enginemap.js`, written by `tools/gen/enginemap.py` from tools/check/engines.json, the ASKS table, each app's
assets.json and the registry; `tools/check/check.py` fails while it is stale. The live part: every ask on the page
(`MeridianEngines.listen`: its names, times and reason, never its words), the runs on the work steps, `tlm.work.<app>` for the
other apps and Core's Board for each part. What nobody looked at is "not checked yet". An engine's `page` in engines.json is the app
and the screen (a name in that app's `MeridianShortcut.ready` table); `FamilyOpen` (window.MeridianApps) opens it in another app.
