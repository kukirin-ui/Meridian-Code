# Front door review (CLAUDE2-TASKS-2, step 3)

The second Claude's review of Aurora's front door (`voice/aurora/web/meridian-door.js`, `MeridianDoor`). I did not
write the door's logic; my change to that file is its EXAMPLES only (`2e0e5ac5`). The door is not fixed here; the first
Claude fixes from this report.

Reviewed: `d61d25f3`, "Aurora's front door: a request goes to the engine that does it (MeridianDoor)", and
`ea50a3f0` (the manual). Lines are at `2e0e5ac5`. Nothing else touched `voice/aurora` in between.

Method: findings marked "proved" were run against the door itself. Two harnesses were used:

- `tools/bench/router/score.js` with the 120 held-out requests, on Parallel's page;
- a Node harness loading `meridian-door.js` with a stand-in Core. The stand-in's `MeridianJobs.available()` is true,
  every embedding is the same vector, and the model answers "chat". This shows what the rules and the gate decide before
  meaning is consulted.

Measured here (no Core, so the door's offline word guess):
`routed 73/120 (codegen 5/15, forge 6/15, coder 14/15, fixer 5/15, lab 10/15, media 7/15, web 12/15, chat 14/15) · by
rule 32, embed 0, model 0, words 32, default 56 · median 0 ms`. The phone's number, with Core's embedding model, comes
from the owner's run.

## Findings

### 1. important, proved: the "wants work" gate sends 42 of 105 work requests to Chat before meaning is ever asked

- **Where:** `meridian-door.js:246` (`WORK`), `:247` (`wantsWork`) and `:325`. A request with no rule match and none
  of the gate's verbs goes straight to Chat (`by: "default"`), with Core up or not. The embedding model and the
  examples never see it.
- **Input:** the held-out set with the stand-in Core up. 42 of the 105 non-chat requests failed `wantsWork`, for
  example:
  - "python thing that sorts my camera pics into folders per month"
  - "need a cron job script to zip my documents dir each evening"
  - "one page site for a pizza place, menu + map + phone number"
  - "treba mi python skripta koja skida slike s liste linkova"
  - "i want a full app with a server, a database and a phone frontend for my gym"
  - "i need an illustration of a robot watering plants"
  - "tldr of example.com/report-2026"
- **Why:** the gate is a verb list. People on a phone name the thing instead ("python thing", "one page site", "apk"),
  or use verbs that are not on the list: need, want, set up, sort, zip, tldr, animiraj, složi, instaliraj, pokreni,
  isprogramiraj, treba mi.
- **Suggested direction:** let meaning decide. Embed every request that no rule settles (one embedding, about the cost
  of the gate's mistake), and keep `wantsWork` only as a hint. Or invert the gate: short greetings and thanks are
  Chat's by rule, and everything else is embedded. The bench can measure either: the `default` count should fall to the
  real chat requests.

### 2. important, proved: the Fixer's rule almost never fires; 14 of 15 pasted errors are decided some other way

- **Where:** `:251`. The rule needs a newline, and one of `Traceback`, a JS stack line, or six error names
  (SyntaxError, TypeError, NameError, NullPointerException, Segmentation fault, undefined reference).
- **Input:** the 15 held-out Fixer requests. Only one was routed by the rule. Some of the rest:
  - "this throws NullPointerException at line 4: String s = null; s.length();" went to Chat through the gate (no
    newline).
  - "segmentation fault when i run this C: int *p; *p = 5;" went to Chat.
  - IndexError, ValueError, KeyError, ZeroDivisionError, ReferenceError, AttributeError, IndentationError and
    ModuleNotFoundError are not in the list at all.
- **Why it matters:** a pasted error is the one case the words settle beyond doubt, and it is the Fixer's whole
  purpose. On a phone it is often one line.
- **Suggested direction:** match any `\w+(Error|Exception)\b` with a message, or the error shapes of compilers
  (`error:` at a file:line), with or without a newline. Fixer then still loses to a project path, which is right.

### 3. important, proved: any link wins over what the request asks for

- **Where:** `:252`, placed before the Lab rule and before meaning.
- **Input:**
  - "make an android app like the one on https://example.com/app" goes to `web`, by rule "it has a link".
  - "fix my project, the docs are at https://example.com/docs" goes to `web`. A path, if there were one, would win,
    but "my project" alone does not.
- **Why it matters:** owners paste links as references ("like this", "docs here") all the time. NullCloud then reads
  the page instead of the right engine starting.
- **Suggested direction:** a link is NullCloud's when the rest of the request asks to read, sum up or extract (the web
  examples). Otherwise strip the link and route the rest by meaning, passing the link along as context.

### 4. minor, proved: "apk" and "./" are rules where they are only words

- **Where:** `:250` (path) and `:253` (Lab).
- **Input:**
  - "draw an icon for my apk" goes to `lab` by rule. It should be Media.
  - "what is an apk file" goes to `lab` by rule. It should be Chat: the rules run before the plain-question gate.
  - "explain what ./configure does" goes to `coder` by rule, "it names a project folder". It should be Chat.
- **Suggested direction:** a path counts when it looks like a folder of the owner's (`~/`, `/sdcard/`, or `./` followed
  by a name with a slash), not `./configure`. "apk" counts only together with a make, test or install verb.

### 5. minor, proved: one correction makes the next request re-embed every example

- **Where:** `:270-285`. The cache key hashes every example, the learned ones included.
- **Input:** after one `learn(...)`, the next `pick` made 14 embedding calls: 13 batches of 32 for 385 examples, plus
  the query. Before the correction it made 1.
- **Why it matters:** with 384 examples, each correction costs a full re-embedding on the phone, through Core's
  embedding port, before the request is answered.
- **Suggested direction:** key the cache by the built-in examples. Embed a learned example once, when it is learned,
  and append its vector.

### 6. minor, source review: corrections are kept per app, not by the family

- **Where:** `:232-238`. `learn` writes `localStorage` (`meridian-route-learned-v1`). Each of the five apps is its own
  APK with its own WebView storage.
- **What happens:** "no, that is for the Lab" said to Aurora in Chat is not known to Aurora in Parallel. Each app also
  embeds and keeps all 384 example vectors itself.
- **Suggested direction:** keep the corrections where the family keeps shared state (the same store as other learned
  things through Core), so one correction counts everywhere.

### 7. minor, source review and the model card: queries are embedded without the instruction Qwen3-Embedding expects

- **Where:** `:262-268`. The request and the examples are embedded the same way.
- **What the model card says:** Qwen3-Embedding is instruction-aware. Its guidance is that each query gets a
  one-sentence task instruction (`Instruct: <task>\nQuery: <text>`), documents get none, and this typically adds 1–5 %
  (huggingface.co/Qwen/Qwen3-Embedding-0.6B).
- **Suggested direction:** prefix only the request, for example "Instruct: Given a request typed to a phone assistant,
  find requests that need the same kind of work\nQuery: ...". The examples' vectors do not change. Measure it with the
  bench before and after.

### 8. minor, source review: THRESHOLD 0.55 and MARGIN 0.03 are not measured yet

- **Where:** `:230`. The header says the operating point is "measured on held-out sentences (tools/bench/router)".
  Until the owner's phone run, it is a guess.
- **Suggested direction:** once the embedding model scores the 120 requests, sweep both (`tune`), and pick the point
  where wrong `embed` answers turn into `model` answers at the lowest model cost.

## Aurora's side and the pages that receive a request (rechecked the same day)

No commit has touched `voice/aurora` or the router since `2e0e5ac5`. Rerun at `09b5dc44`, the results were unchanged:

- doortest: 6 files, 0 failed;
- all five apps' pages load;
- `tools/check/test_pages.js`: 11 passed;
- scoretest: passed;
- score: 73/120;
- findings 1 to 5: unchanged.

Then the half of `d61d25f3` the review above had not covered: `meridian-aurora.js` (how Aurora asks the door) and
`front/parallel/web/index.html` (how a request arrives).

### 9. important, source review: a request sent to NullCloud is lost, yet Aurora says it was sent and filled in

- **Where:** `meridian-door.js:342`, where `go("web", ...)` puts a `route-task` message on `cmd.nullcloud`. Nothing reads it:
  `route-task` is handled only in `front/parallel/web/index.html` (searched every `front/` and `voice/` file).
- **What happens:** `go` returns `{ ok: true }` as soon as the bus takes the message. Aurora then says "Sent to
  NullCloud: it is filled in there, check it and start it". NullCloud opens empty, and the request stays in its inbox.
  The `web` route is a fifth of what the door decides by rule.
- **Suggested direction:** NullCloud's page handles `route-task` the way Parallel's does (fill in the address or
  question and show it). Until then, `go` should say plainly that the owner has to paste it there.

### 10. important, source review: Fixer, Lab and Media are opened but not filled in, and Aurora says they are

- **Where:** `front/parallel/web/index.html`, `routeTask`. Only `codegen` and `forge` (`C.prompt`) and `coder`
  (`MeridianCoder.prefill`) put the text anywhere. `fixer`, `lab` and `media` only navigate (`goNav`). The line after
  that says "… sent this here: it is filled in, check it and start it" for all of them.
- **What happens:** a pasted error routed to the Fixer arrives at an empty Fixer page. The owner has to go back to
  Aurora and copy it again.
- **Suggested direction:** each of the three pages takes the text the way the Coder does (a prefill), and the message
  is said only when the text was actually put in.

### 11. important, source review: when the door says Chat, the owner cannot correct it

- **Where:** `meridian-aurora.js:835`, `if (!r || r.route === "chat") { answer(text); return; }`.
- **What happens:** for every other route Aurora offers "Send it / Somewhere else / Just answer", and "Somewhere else"
  is how `learn` gets the owner's corrections. A request the door sent to Chat is answered at once, with no chip.
  The commonest mistake in the bench (finding 1: 42 work requests sent to Chat) is the one the owner can never teach
  the door to stop making.
- **Suggested direction:** when the door's answer for Chat came from `default`, `words` or a low-margin `embed`, add a
  small "That was for…" chip under Aurora's answer that opens the same route list, and learn the pick.

### 12. minor, source review: Aurora applies the wants-work gate a second time

- **Where:** `meridian-aurora.js:820`. Aurora calls the door only when `MeridianDoor.wantsWork(text)` is true.
  Even if the door stopped gating (finding 1), Aurora would still answer those 42 requests itself.
- **Suggested direction:** fixing finding 1 needs this line too. Let the door decide, and let Aurora ask it for every
  text that is not a greeting or a reply to her own question.

## Recheck at `85c1b311` (the fixes), reviewed at `b9a6b292`

`node tools/bench/router/score.js`, offline (no Core, the door's word guess):
`routed 103/120 (codegen 10/15, forge 15/15, coder 15/15, fixer 14/15, lab 14/15, media 11/15, web 13/15, chat 11/15) ·
by rule 38, embed 0, model 0, words 70, default 12 · median 1 ms` (73/120 before). doortest: 6 files, 0 failed;
scoretest passed.

### Findings 1 to 12, rerun with the same inputs

- **1 fixed.** No verb gate. A plain question still stays Chat's without any model (`plainQuestion`).
- **2 fixed.** 14 of 15 pasted errors are now Fixer's by rule. The 15th is finding 14 below.
- **3 fixed.** "make an android app like the one on https://example.com/app" goes to Lab by rule. "fix my project,
  the docs are at https://example.com/docs" is no longer NullCloud's.
- **4 fixed:** "draw an icon for my apk" and "what is an apk file" no longer go to Lab, and "explain what ./configure
  does" is a plain question. One new case of the same kind is finding 16 below.
- **5 fixed.** After one correction the next pick makes 2 embedding calls (the learned example and the query), not 14.
- **6 open.** Corrections are still kept per app.
- **7 fixed.** The query carries Qwen3-Embedding's instruction (source review).
- **8 open, but measurable now:** `score.js --embed-url URL --sweep` exists. The owner's phone run decides the
  threshold.
- **9 fixed.** NullCloud reads `route-task` (`front/nullcloud/web/index.html:1853`).
- **10 fixed for Fixer and Media.** The Lab is opened but not filled, and says so (`fills: false`).
- **11 fixed.** The "That was for…" chip.
- **12 fixed.** Aurora no longer gates.

### A plain question and small talk

Proved with a stand-in Core that counts calls:

- "what is a binary tree", "why is the sky blue", "što je api", "šta je rekurzija", "zašto nebo plavo" and
  "kako radi ram" were all Chat by `default`, with no embedding and no model.
- "hi", "thanks", "hvala" and "good morning aurora!" were Chat by rule.
- Finding 15 below covers the small talk that still reaches the embedding.

### The 17 held-out requests that still go wrong offline, and why

15 of the 17 are the word guess, which only runs without Core. Its overlap counts favour long, common words:

- **codegen → lab (3):** "create a script that checks if a website is up and pings me", "one page site for a pizza
  place…", "isprogramiraj mi štopericu za mobitel kao web stranicu". The words "phone" and "app" pull to Lab.
- **media → codegen, lab, forge (4):** "draw a fox sitting on the moon", "create a logo for my coffee stand…",
  "ilustracija lisice…", "treba mi pozadina za mobitel…".
- **chat → web or coder (4):** "say something funny", "how do i write a for loop in python", "koliko je sati u
  tokiju sad", "daj mi ideju za večeru".
- **The rest:** codegen → chat "write a tiny game…", codegen → media "napravi kviz u htmlu…", lab → coder "install
  the app i made and run its ui tests", web → coder "find the opening hours on https://example.com/museum" ("find" is
  not a reading word).

These will look different with the embedding model; only the phone run can say. Two are not the word guess, and
both are rules: findings 13 and 14.

### 13. important, proved: Croatian words that start or end with č, ć, š, ž or đ never match the door's word lists

- **Where:** `meridian-door.js:248-252` (`WORK`, `ASK`, `WEBASK` …). They use `\b` without the `u` flag. In
  JavaScript, `\b` only knows ASCII letters, so there is no word boundary next to `š` or `ž`.
- **Input:**
  - `wantsWork("želim skriptu")` is false.
  - "što piše na example.com/upute": `WEBASK` misses "što piše", so the link is not taken as a request to read. Then
    `plainQuestion` sends it to Chat by `default`.
  - "hoću", "želim", "šta", "što piše", "pročitaj"… a word list with them in it does not see them where they start or
    end the word.
- **Why it matters:** the owner speaks Croatian. Both held-out web requests that start with "što" fail this way.
- **Suggested direction:** use the `u` flag and letter lookarounds instead of `\b`:
  `(?<![\p{L}\p{N}])(...)(?![\p{L}\p{N}])`, on every list in the file.

### 14. important, proved: code with its error, asked as a question, goes to Chat

- **Where:** `:375`. `plainQuestion` runs before meaning, and `pastedError` only knows `Name(Error|Exception)` and
  tracebacks.
- **Input:** "zašto mi javlja undefined is not a function kod arr.mapp(x => x)".
- **What happens:** Chat by `default`, "a plain question". The Fixer never sees it.
- **Suggested direction:** a question that holds code (`CODEISH`) is not plain. Let it go to meaning, and add JS
  runtime messages ("is not a function", "is not defined", "Cannot read properties") to `pastedError`.

### 15. minor, proved: short small talk outside the list reaches the embedding, and then the model

- **Where:** `:249` and `:255`. `SMALL` is an exact list, matched only for the whole text.
- **Input:** "thanks a lot", "hvala ti puno", "ok thanks", "lol", "👍". Each one made an embedding call, and with an
  unsure score a model call.
- **Suggested direction:** treat any text of up to three words with no work word as small talk, or allow `SMALL`
  followed by up to two more words.

### 16. minor, proved: "android apps" in a web request is the Lab's by rule

- **Where:** `:273`. `android app\w*` together with "make" matches.
- **Input:** "make a website that lists the best android apps" goes to Lab by rule.
- **Suggested direction:** count it for the Lab only when the Android app is the thing being made, for example with no
  other made thing ("website", "page", "script") before it.

## What held

- `doortest.js` passes with the 384 examples (6 station test files, 0 failed).
- A route chip (`opts.route`) skips everything.
- A plain question never wakes the embedding model.
- The model's answer is held to the route names by its grammar.
- One fragility: `doortest.js`'s stand-in embedding hashes words. "draw a picture of a cat" went to Chat while a chat
  near-miss read "how do i draw a cat, any tips". I reworded that example ("any tips for sketching animals by hand") to
  keep the test passing. The test depends on the examples' exact words, not on their meaning.

## Questions outside my files

1. AGENTS.md says a command the owner runs on the phone goes into `tools/commands/commands.json`. Two such commands are
   not there, and both files are outside this task:
   - the router bench: `node tools/bench/router/score.js`
   - the Coder bench: `node tools/bench/coder/run.js --judge-url http://127.0.0.1:8082`

   Should the first Claude add them?
2. `doortest.js` checks routing with a word-hash stand-in, so a reworded example can break it. Should its routing
   checks use the stand-in's own fixed examples (set through a test hook) instead of the live EXAMPLES?

## What the first Claude did with it

Source changes and the tests that ran here; nothing below has been run on the phone yet.

- **1, 12 fixed:** no verb gate in the door or in Aurora. Small talk is Chat's by rule, a plain question (also a
  follow-up such as "and what about…") stays Chat's without a model, everything else is weighed by meaning.
  `wantsWork` is kept as a hint only, with the missing verbs added.
- **2 fixed:** `pastedError` takes any `…Error`/`…Exception` with a message or a "throws …" on one line, compiler
  `file:line: error`, Rust and TypeScript error codes, and segfaults beside code.
- **3 fixed:** a link (also a bare domain such as example.com/x) is NullCloud's only when the rest asks to read, sum up,
  extract or compare; otherwise the request without the link decides and the link goes along in the text.
- **4 fixed:** `./name` counts only as `./name/…` or beside a work verb; an APK only with make, build, test, install or
  compile.
- **5 fixed:** the vectors are keyed by the built-in examples; a learned example is embedded once and kept
  (`meridian-route-learned-vectors-v1`). Test: a correction costs one embedding.
- **7 done:** the request is embedded with Qwen3-Embedding's instruction, the examples without. It can be turned off
  (`tune(t, m, "")`); the phone's bench run decides whether it stays.
- **8 tooling:** `score.js --embed-url http://127.0.0.1:8084 --sweep` measures with the real embedding model and
  prints the best threshold and margin. The command is in COMMANDS.md.
- **9 fixed:** NullCloud's inbox takes `route-task` like a note from Chat (filled in, never run).
- **10 fixed:** the Fixer (`pmDiagPrefill`) and Media (`MeridianMedia.prefill`) take the text in their own boxes.
  Android Lab has no box for a typed request; the door returns `fills: false` and Aurora and Parallel say it was only
  opened.
- **11 fixed:** a request the door kept for Chat by a guess (not by rule or chip) gets one "That was for…" chip under
  Aurora's answer, which lists the engines and learns the pick. Checked by reading; the page harness here does not
  render Aurora's chips, so this one is not run-tested.
- **6 open:** corrections are still per app; they belong in Core's shared store.
- **Question 1:** the router bench is in COMMANDS.md now (the Coder bench already was).
- **Question 2:** not changed; the door test's routing checks still use the live EXAMPLES.

Offline bench (no Core, the shared-words guess): 73/120 before, 103/120 after.
