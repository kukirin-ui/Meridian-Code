# Shell: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Navigation guards answer as the old ones; Chat opens only its sites and the support mail  
   Checked by: LinksTest.theOldNavGuardCasesAllPass, chatOpensOnlyItsSitesAndTheSupportMail
2. Bars keep their space; the keyboard replaces the navigation bar  
   Checked by: PageInsetTest.barsKeepTheirSpace, theKeyboardReplacesTheNavigationBar
3. An app shortcut (long-press the icon) or Core's Aurora tile opens its screen once: Opener takes only
   meridian://open/<a short lower-case word>, keeps it until the page has started, delivers it at once to an open app,
   and never twice; a name the app does not have is ignored. Every shortcut in Chat's, Parallel's and Core's
   shortcuts.xml has its icon, its labels and a screen its page hands in.  
   Checked by: node tools/check/test_stations.js front/shell (shortcuttest.js)
4. Sharing out goes only through Android's share sheet, to the app the owner picks: a text, or a file written into the
   app's own cache/share (at most 20 MB, a plain file name with Croatian letters made plain, removed after an hour) and
   served read-only by ShareFiles, which is not exported and gives only that file to the app the share grants it to.  
   Checked by: ShareOut.safeName and ShareFiles.named/tidy (src/android, compiled with each app; checked against
   stand-in Android classes, no JVM test); the users' tests: front/steps sharetest.js, media/diagram diagramtest.js,
   front/chat exporttest.js
5. Back: on Android 13+ the page goes back while it has somewhere to go back to (a deck layer, an open sheet, a screen
   below the first: the app's meridianCanBack); at its first screen Android's own predictive back-to-home preview runs.
   Before Android 13 the same back runs from onBackPressed. All five apps opt in (enableOnBackInvokedCallback).  
   Checked by: node tools/check/test_stations.js front/shell (backtest.js)
6. Every app starts with Android's own start screen (SplashScreen API, Android 12+): its icon on Meridian's dark ground
   (#04060B, the theme's --mf-bg); older Android gets the same ground from the first frame. No app adds a second splash.  
   Checked by: node tools/check/test_stations.js front/shell (splashtest.js)
7. What's new: the first open after an update shows one card with up to three of the version's highlights
   (docs/highlights/<version>.md, the release's own file, put in each app as whatsnew.json by the build), once; the very
   first open and a version without highlights show nothing.  
   Checked by: node tools/check/test_stations.js front/shell (whatsnewtest.js)

8. Page callbacks never evaluate JavaScript after the owning Activity begins teardown. Calls check liveness before enqueue and again on the UI thread; MainActivity closes Page before dependent bridges are destroyed.  
   Checked by: `node tools/check/test_stations.js front/shell` (`page-lifecycle-test.js`); WebView process destruction still requires device validation.

9. One native confirm decides for every app (NativeConfirm, src/main, plain Java): ALLOW, DENY or CONFIRM for Core's
   dispatcher (each method's argument schema; unknown methods, unknown arguments, wrong types and out-of-bounds values are
   DENY), Termux jobs (Parallel's run grant: the Auto feed's fixed Sandbox shapes only, at most 10 hours, ended by Stop,
   forgotten by a restart) and NullCloud's writes (decided on the canonical path). A 10-minute window is per scope.
   ConfirmDialog (src/android) only shows the question; it has no rules. No page argument can claim an identity.  
   Checked by: NativeConfirmTest (gradle :front:shell:test); docs/history/reviews/APPS-REVIEW.md "Decisions (TASK1, step 1)"
10. What Meridian does (the system map) is one readable list from the repository's own tables, the same in all five apps; it never says a part
   is fine when nobody looked, never shows what was asked or answered, reads nothing while it is closed, and each line's
   button leads to a screen that exists.  
   Checked by: node tools/check/test_stations.js front/shell (sysmaptest.js); tools/gen/enginemap.py --check (in tools/check/check.py)
11. The guide promises nothing that is not there: its buttons are on the pages it names, every profession is in the Career Library or its own
   list, and Aurora understands every sentence it offers.  
   Checked by: node tools/check/test_stations.js front/shell (guidetest.js)
