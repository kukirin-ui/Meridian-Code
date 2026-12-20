# Pre-publication audit (2026-12-20)

The full review made before this repository went public: secrets in the whole history, licences, every check and
test, and the code itself. It was written by an AI reviewer (Claude) working under the owner's direction, on branch
integration-audited at 079d79bd. A commit hash after a finding is the commit that fixed it; "open" means not fixed yet.

## Verdict

Safe to make public as far as secrets go (none anywhere in history), and every check runs green after seven small
fixes made today. The one owner decision, the licence of 29 files that said Apache-2.0, is made and applied
(finding 8, cbbb2b40). All five important code findings and findings 14, 18 and 20 are now fixed on integration-audited
(including the picture check 2af4f6fb, Media's scene cards 6c804ee1 and the setup yes | 55b5c724, ff334450).

## Run results

- `python3 tools/check/check.py --check`: stations ok.
- `node tools/check/test_stations.js`: at the start, 155 files with 1 failed (careertest); after the seven fixes, 155 station test files, 0 failed.
- `node tools/check/test_pages.js`: 11 page tests passed, before and after the fixes.
- `gradle test --no-daemon`:
  - at the start, BUILD FAILED (update/setup, 2 of 40 failed);
  - after finding 2, BUILD SUCCESSFUL, with 176 classes, 821 tests, 0 failures and 0 skipped.
- coder benchtest: all passed, 36 cases proved, 19.4 s.
- `node tools/bench/coder/run.js --url <a do-nothing model>`: resolved 5/36 (python 1/12, js 1/8, shell 2/5, java 0/5, c 1/6), reproduced 5, 0 skipped. The 5 are learned template repairs with no model edit: c01, js01, py09, sh01 and sh03.
- router scoretest: all passed.
- `node tools/bench/router/score.js`: routed 108/120 (codegen 14/15, forge 15/15, coder 15/15, fixer 14/15, lab 14/15, media 11/15, web 14/15, chat 11/15) · by rule 56, embed 0, model 0, words 53, default 11. It was 107 before finding 5.
- `front/core/test/uefitest.js`: all passed.
- `bridge-contract-test.js`: Core Android contract PASS.
- Step 3 tests, all passed: doortest, doorsecuritytest, labrequesttest, chiptest, codertest, codersecuritytest, codernighttest, careertest, mediascenetest and rendertest (55 checks).

## Findings, most important first

1. important, proved, fixed 80defea4 (media/render/test/rendertest.js). Commit 484e76d7 had replaced the renderer's test with 4 new checks and deleted its 51 old ones, so the renderer had almost no test left. The old checks are back, with the 4 new ones added. 55 pass.

2. important, proved, fixed 0890e95e (update/setup SetupToolsSecurityTest). 3c4dab66 read its files by a path from the repository root. Gradle runs a station's tests from the station's folder, so `gradle test` failed with NoSuchFileException and stopped the build. The test now finds its files from either place.

3. important, proved, fixed 05b889be (agent/coder). e8dbb381 brought careertest, which requires the Coder, Media and the Fixer to use the Career Library's context, but it wired only Media and the Fixer. So careertest failed. The Coder now adds Career competencies after its proven cards, as feat/career-library-master 00986dc5 did. The commit also declares library/career in the Coder's station.json.

4. minor, proved, fixed 175acc50 (media/stage/web/meridian-media.js:131). e8dbb381 wrote the Career heading with a literal backslash-n, so the model saw "\n" as text.

5. important, proved, fixed 0aad1535 (meridian-door.js WORK and WEBASK; ROUTER-REVIEW 13). JavaScript's \b knows only ASCII letters. As a result "što piše na example.com/upute" went to Chat, and "želim ..." did not count as work. Both lists now use letter edges.

6. important, proved, fixed c47d7489 (meridian-door.js SMALL; ROUTER-REVIEW 15). Messages like "thanks a lot", "lol", "ok cool" and a lone emoji woke Core's embedding model, and sometimes the model too. They are now small talk.

7. medium, proved, fixed 079d79bd (meridian-door.js pastedError). "Segmentation fault (core dumped)" pasted alone did not reach the Fixer; with Core away it went to Chat. The shell's crash line alone is now the Fixer's, while "what is a segmentation fault" stays a question.

8. important, owner decision, fixed cbbb2b40; UI About/Terms and comment licence strings aligned to GPL-3.0-or-later in 0f0fa505. 30 files carried `SPDX-License-Identifier: Apache-2.0`, and NOTICE says a file's own header is its licence. The owner decided (2026-12-20) that Meridian's own 29 are GPL-3.0-or-later, like Meridian's 13 other headed files. They are:
   - core/settings FamilyPrefs and FamilyPrefsProvider;
   - peer/mesh (4 files);
   - phone/elevation's own code (23 files: aidl, cpp, CMakeLists and java).

   Only the header line changed. libadb-android (phone/elevation/src/android/java/io/github/muntashirakon/) and phone/elevation/conf/third_party/ are untouched.

   The 30th file, front/shell/web/meridian-licenses.js, lists only other people's work: Apache-2.0 appears there only inside their licence texts. It is built by tools/assemble.py, so it needed no change.

   NOTICE stays correct: libadb-android keeps "GPL-3.0-or-later OR Apache-2.0" at its path, and a file's own header still names its licence. Then the owner chose (2026-12-20) to state "or later" for the whole project, and NOTICE, README and docs/PUBLIC-PROFILE.md now say GPL-3.0-or-later, as the headers do.

   Still saying "version 3" or "GPL v3", and to be changed with the next UI work, are the apps' own About and Terms texts:
   - front/chat/web/chat-front-chat.js:154;
   - front/gaming/web/index.html:2731 and 4141;
   - front/parallel/web/index.html:2939 and 5816;
   - two source comments, in front/chat-kit/web/chat-kit.js:173 and front/shell/web/meridian-origin-move.js:11.

9. important, proved, FIXED 2af4f6fb (painted pixel HSV inspection, Croatian/English colour and shape words, on-canvas shape counts) (media/render/web/meridian-render.js:497, checkAgainst, from 484e76d7). The picture check reads the scene's ops and English words, never the painted picture. Proof:
   - "nacrtaj zeleni krug" with a red disc: ok:true (Croatian colours and shapes are not known);
   - "a green circle" with a green disc drawn at x=500 on a 96 px canvas: ok:true (nothing visible);
   - "three balls" with a disc, a rect and a poly: ok:true (it counts shape words, not the number asked for).

   So "the picture check really fails" holds only for an English colour missing from the ops. Suggested direction:
   - check the painted pixels (the colour's share of the PNG, inside the canvas);
   - add Croatian colour and shape words;
   - read a number before a shape word.

10. important, source review plus a test that cannot fail, FIXED 6c804ee1 (media/stage/web/meridian-media.js:463 and 387, from 8d1bb6b0):
    - A pass stores `text: ask` and `scene: drawn.note`. The note is the renderer's note, not the scene JSON.
    - The worked example given to the model is `h.text`, which is the old task's words.
    - So a scene card teaches nothing about how to draw it.
    - mediascenetest.js cannot fail: it calls MeridianLibrary.put itself and never runs Media's solve. Its three checks prove only the test's own lines.

    Suggested direction: store the scene JSON that passed, show it as the worked example, and test it through MeridianMedia with a stand-in renderer and library.

11. important, proved, FIXED 95464198: CODER-REVIEW 8, 9 and 10 (fix cards).
    - The card records the first changed file, not the fix.
    - A created file becomes a card with an empty "wrong".
    - A check that passes before any change still gives a proven card.

    All three reproduce today. 884ac29c added only source-text tests for these guards.

12. important, proved (contained by the feed), FIXED 95464198: CODER-REVIEW 15. In the overnight layout, the Coder may make `.meridian-expected` the fix.

13. important, source review, FIXED 55b5c724: SETUP-REVIEW 1. The tools install no longer runs yes | ; it uses pkg install -y with dpkg force-conf options. A check in tools/check/check.py fails if yes | returns anywhere in scripts or Java. SETUP-REVIEW 2, 3 and 5 (minor) also stand. 3c4dab66 refuses a second tools install, but not one started during a setup run. ff334450 also refuses a tools install during an active setup run and restores SetupToolsSecurityTest.installToolsHasGuards (:update:setup:test 73/73 passing).

14. medium, proved, FIXED a09551cd (code plus runtime error questions, including property chains, route to the Fixer; conceptual questions stay in Chat): ROUTER-REVIEW 14. Code with its error, asked as a question, goes to Chat by default. Example: "zašto mi javlja undefined is not a function kod arr.mapp(x => x)".

15. minor, proved: "error: cannot find symbol" with no file prefix, and a link given as a reference ("fix my project, the docs are at https://example.com/docs"), do not wake the model by rule; they go by meaning. With random vectors each cost one embedding and one model call. A link given as a reference never goes to NullCloud by rule, which is correct.

16. minor, source review: the Career Library inside the Mind. Score is bm25 x (1 + 0.15 x trust) x (0.5 + use) (native/retrieval/src/mind.rs:117), so SOURCE weighs 1.3 and VERIFIED 1.6. A Career record that matches the words 1.23 times better outranks a VERIFIED Mind record. Proven fixes are not affected:
    - they are fix cards in the pack;
    - the Coder, Media and the Fixer put Career text after them, labelled guidance (proved below).

    Open question: should Mind records also never be outranked?

17. minor, process (e8dbb381): "Career: bring library/career onto integration-audited" also changed Media, the Fixer, Aurora's room and three workflows. Findings 3 and 4 came from that wider scope.

18. minor, source review (95f19fb0), FIXED 1f53ddf2 (unsafe-path cases are now refused as a whole before any sandbox job runs): an overnight case with an unsafe file path silently loses that file, instead of the case being refused.

19. minor, proved: CHANGELOG.md line 104 names docs/ARCHITECTURE.md, which does not exist. It is a history line, so I left it.

20. minor, proved, FIXED: `python3 tools/integration_audit.py` reports 0 failures. Removed unused `board.peek` (Core does not load `meridian-room.js`) and duplicate `journal.find` (Deck reads `CoreJournal.find` via `FamilyDataProvider`) from `CoreActivity` and `NativeConfirm`; wired `gov.state` (Device › Governor) and `board.state` (Health › Board with forced Look again) into Core's page.

   The audit looks for each case of Core's JavaScript bridge (front/core/src/android/java/com/meridian/core/CoreActivity.java:282-285) in Core's own page files (front/core/web/*.js). Each method stands as follows.

   - `board.peek` (CoreActivity.java:283) returns the Board as Core last published it, with no new look.
     - Its comment says it is for "Aurora on Core's page". Its one caller is Aurora's room (voice/aurora/web/meridian-room.js:108), as a fallback through `MeridianCore.call` when `MeridianData` is missing.
     - But Core's page does not load meridian-room.js (front/core/web/assets.json). Chat, NullCloud and Parallel load it, and they have no `MeridianCore` bridge.
     - So the fallback cannot run anywhere today. Should use it: Aurora on Core's page, if she is meant to be there. Otherwise the case and the fallback go.
   - `board.state` (CoreActivity.java:284) makes the probes look again (owner, force) and returns the fresh Board. No page calls it; Java callers use CoreBoard.state directly (care/maintenance).
     - Should use it: Core's page, wherever it shows the Board and offers a fresh look. care/pulse says Health, Setup, the Deck, the Voice page and Aurora read the Board.
     - Today those read the published copy through `MeridianData.get("board", "state")`.
   - `gov.state` (CoreActivity.java:282) returns the Governor's state: memory, battery, network, holders and queue.
     - hardware/memory-guard/CONTEXT.md:18 and CoreGovernor.java:96 both say "the page asks gov.state", but no page does.
     - Should use it: Core's page, in a Governor view showing who holds the phone and who waits.
   - `journal.find` (CoreActivity.java:285) returns the Journal's lines.
     - The Deck's Flight recorder (front/shell/web/meridian-deck.js:1401) already reads them, through `MeridianData.call("journal.find")`, which CoreJournal answers through the family data provider (core/ledger CoreJournal.java:69). It does not go through this bridge case.
     - core/ledger/CONTEXT.md:35 says "the page asks journal.find".
     - Should use it: Core's page, if Core gets its own Journal view. Otherwise the bridge case duplicates the provider path and can go.

   Suggested direction: decide per method whether Core's page gets the view (then wire it in) or the bridge case is removed. Then the audit passes either way. The old README listed the audit as a validation step; the new README does not, until it passes.

## Phone commands

Both are already in COMMANDS.md (tools/commands/commands.json). Run them in Termux on the Galaxy S26, with Core's
models up:

    cd ~/Meridian-Code && git pull && sh ports/8084/run && node tools/bench/router/score.js --embed-url http://127.0.0.1:8084 --sweep
    cd ~/Meridian-Code && git pull && node tools/bench/coder/run.js --judge-url http://127.0.0.1:8082

After CI's build is signed and installed:
- Run Setup in Core, then open Download/Meridian/setup-report-*.txt. Its last section must be WHAT IS ON THE PHONE NOW. That section was checked here by source only (SetupReporter.ready), since it is Android code.
- In Aurora, say "lol", then "Segmentation fault (core dumped)", then "što piše na example.com". They should go to Chat with no model, then the Fixer, then NullCloud.

## What was found sound

- **Secrets.**
  - All 403,806 lines ever added were scanned. Only test fixtures (fake ghp_ and gsk_ strings) and CI throwaway keys turned up.
  - No keystore or .p12 file was ever committed.
  - The one contact address, kalyx.solutions@proton.me, is intentional.
- **Licence and docs.** LICENSE is GPL-3.0, and README and NOTICE say so. Every script named in README, CONTRIBUTING, SECURITY and COMMANDS exists, and every relative link there resolves. `python3 tools/gen/commands.py --check` reports commands ok.
- **Front door (proved by running).**
  - Questions in English and Croatian go to Chat with 0 embedding and 0 model calls.
  - Small talk does the same after finding 6.
  - Errors with a type, or with a file:line prefix, are the Fixer's by rule.
  - A link goes to NullCloud only when the rest asks to read it.
  - The receivers are filled in and run nothing.
  - A correction is kept in Core's shared data and reaches the other app. When Core is away it waits locally and moves into Core later; Core keeps the newest 500 (doortest).
- **Coder.**
  - Learned and proven fix cards work, and no card is made when the run touched its judge (codertest, codersecuritytest).
  - inspect reads an ELF (header, libraries, functions) and an APK without tools.
  - decompile asks first. Proved in "ask" mode: when the owner says no, the model is told and no Java file appears. When the owner says yes, one ask, and the output stays in decompiled/app.apk/.
  - Undo all puts every file back.
  - Proved: the Coder's prompt gives the VERIFIED card first and the Career text after it, and a broken Career Library leaves the cards unchanged.
- **Overnight coder rung.** codernighttest passed.
- **Setup.** Absent Coder tools never make a phone "not set up" (InventoryTest.theCodersToolsAreOptional, run in Gradle).
- **Career.**
  - All 12 real Career competencies are provisional, and recordOf gives every one UNVERIFIED (run).
  - A writer is capped at SOURCE in the Mind (Mind.java:94-95).
- **Media.**
  - A failure makes no card (source, line 461: only a rendered and checked pass is put).
  - The picture check does fail on a named English colour that is missing (rendertest).
- **Other branches** (all on origin, none changed). The number is commits not on integration-audited:
  - core/knowledge-model-lifecycle 0, core/work 0;
  - feat/diagnostic-knowledge-routing 0, feat/language-agnostic-diagnostics 0, feat/semantic-knowledge-tree-routing 0;
  - core/scripts 1;
  - fixer/java-kotlin-skill-routing 2;
  - docs/end-to-end-function-trace-20261217 4;
  - docs/meridian-master-and-function-trace-20261217 8;
  - feat/knowledge-retrieval-tuning 8;
  - feat/career-library-master 19 (brought over in part by e8dbb381);
  - engineering/intelligence-system-architecture 84;
  - engineering/core-audit-completion 85;
  - test-reports, three branches: 1, 15 and 1.

  The branches with 0 can be deleted when the owner says so.
