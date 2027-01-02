/* MERIDIAN_PAGE  meridian-page.js: how a lower part of an app's page reaches a higher part without depending on it.

   Every app's page is one global scope. A lower part (an engine station's page code, the theme, the family shell) used to
   look for a higher part's global and use it when it was there (window.MeridianPortWin && ..., typeof render ===
   "function"): a dependency upwards, hidden behind a test. Now the higher part hands it in under a name in CAPS, and the
   lower part asks for it by that name:

     MeridianPage.provide(cap, getter)   the owner hands in a getter (so a value it replaces later, like an app's prefs,
                                         is still the current one when asked)
     MeridianPage.need(cap)              the current value, or undefined when this app has none (the caller goes on
                                         without it, as it did before: typeof MeridianPage.need(c) === "function" ...)
     MeridianPage.has(cap)               whether this app hands it in
     MeridianPage.stub(cap, value)       for a self-test only: give value instead until unstub(cap), which puts back what
     MeridianPage.unstub(cap)            the owner handed in (however many stubs came in between)

   It is also how a part reaches one that an app may not load at all (the Sandbox, Diagnose: only Parallel has them).

   CAPS: cap -> [the station that hands it in ("app" = each app's own page: front/<app>, or front/chat-kit for Chat's
   shared state), what it is]. tools/check/jsgraph.js reads every provide/need with a literal name; tools/check/jsdeps.py fails on a
   name that is not in CAPS, on a provide from another station than CAPS says, and on a need nobody provides in any app.
   Loaded first in every app. */
(function (W) {
  "use strict";
  if (W.MeridianPage) return;
  var CAPS = {
    "adapters": ["engine/adapter-manager", "LoRA adapter slots (was the global MeridianAdapters)"],
    "app.applyChrome": ["app", "apply the window chrome (Chat) (was the global applyChrome)"],
    "app.applyPref": ["app", "apply one setting: applyPref(key) (was the global applyPref)"],
    "app.applySkin": ["app", "apply the app's skin (was the global applySkin)"],
    "app.back": ["app", "go one screen back (was the global navBack)"],
    "app.busy": ["app", "whether the app is working right now (was the global busy)"],
    "app.go": ["app", "open a screen: go(name) (was the global go)"],
    "app.live": ["app", "the app's live readings (was the global live)"],
    "app.more": ["app", "the app's open 'more' panel (was the global more)"],
    "app.phone": ["app", "NullCloud's phone bridge (was the global Phone)"],
    "app.prefs": ["app", "the app's settings object (was the global prefs)"],
    "app.render": ["app", "draw the app's current screen again (was the global render)"],
    "app.settings": ["app", "open the app's settings (was the global mshellSettings)"],
    "app.state": ["app", "the app's state object (NullCloud) (was the global state)"],
    "app.still": ["app", "the app asked for no motion (was the global MFX_STILL)"],
    "app.toast": ["app", "show a short message: toast(text) (was the global toast)"],
    "app.view": ["app", "the app's current screen (was the global view)"],
    "fixer.apps": ["fixer/app-repair", "the Fixer's Own apps tab, an app of Meridian repaired on this phone: { html(), bind(), tell(record) }"],
    "fixer.program": ["fixer/autofeed", "the Fixer's Program tab: { html(), bind(), busy(), guess(code), put({ code, expect, lang }) }"],
    "autofeed": ["fixer/autofeed", "Auto feed (was the global MeridianAutoFeed)"],
    "coder": ["agent/coder", "the Coder: a session on a project folder (MeridianCoder.session), for the overnight feed"],
    "bench.autotune": ["engine/bench-runner", "Auto-tweak (was the global MeridianAutoTune)"],
    "bench.modellab": ["engine/bench-runner", "Model Lab (was the global ModelLab)"],
    "bench.specVerdict": ["engine/bench-runner", "a speculative-decoding test's verdict as text (was the global specVerdict)"],
    "build.tweakspro": ["engine/build-manager", "Tweaks > Build (was the global TweaksPro)"],
    "build.enginesknown": ["engine/build-manager", "Every engine there is, and which switches it stands for"],
    "chat.workport": ["front/workspace-selector", "The port the owner works with now"],
    "catalog.moe": ["engine/model-catalog", "the MoE master (was the global MeridianMoE)"],
    "chat.live": ["front/chat", "the live window of a benchmark (was the global MeridianLive)"],
    "chat.phonefocus": ["front/chat", "quiet the phone before a model loads (was the global PhoneFocus)"],
    "chat.phonepage": ["front/chat", "Chat's Phone page (temperatures, heat guard) (was the global PhonePage)"],
    "chat.portwin": ["front/chat", "Chat's port windows (was the global MeridianPortWin)"],
    "chat.portblock": ["front/chat", "Chat's port-readiness reason (why a local turn cannot start)"],
    "chat.teacherItemSlots": ["front/chat", "the teacher's item slots (was the global teacherItemSlots)"],
    "chat.teacherReady": ["front/chat", "whether the teacher is ready (was the global teacherReady)"],
    "debug": ["fixer/trace-debug", "debugger (was the global MeridianDebug)"],
    "diag": ["fixer/flow", "diagnosis (was the global MeridianDiag)"],
    "fit.store": ["engine/fit", "the fits that ran (was the global fitStore)"],
    "forge": ["fixer/code", "Forge (was the global MeridianForge)"],
    "lab.modules": ["lab/android", "the Android Lab's module versions (was the global MeridianModules)"],
    "knowledge.card": ["library/pack", "one knowledge card by id: card(id) (was read through the global MeridianKnowledge)"],
    "learn.io": ["library/learn-gate", "where a learned card's own file is written: { makeDir, writeFile } (Chat's file bridge)"],
    "learn.trainAll": ["library/learn-export", "what was learned, as training rows (was the global trainAll)"],
    "page.read": ["fetch/fetch-page", "what is written on a web page: the one reader of all apps"],
    "net.offline": ["phone/net-switch", "the internet switch (was the global MeridianOffline)"],
    "parallel.cloud": ["front/parallel", "Parallel's online model, through Chat (was the global FamilyCloud)"],
    "parallel.cmdHistory": ["front/parallel", "the Console's command history (was the global cmdHistory)"],
    "parallel.core": ["front/parallel", "whether Meridian Core runs Parallel's jobs (was the global pjCore)"],
    "parallel.doctorRun": ["front/parallel", "run the doctor on a command's result (was the global doctorRun)"],
    "parallel.fixerTab": ["front/parallel", "open the Fixer page on one of its tabs: fixerTab(\"fix\" | \"repro\" | \"recipes\")"],
    "parallel.goNav": ["front/parallel", "open one of Parallel's screens (was the global goNav)"],
    "parallel.jobCancel": ["front/parallel", "cancel a Parallel job (was the global jobCancel)"],
    "parallel.jobOpen": ["front/parallel", "open a Parallel job (was the global jobOpen)"],
    "parallel.jobPoll": ["front/parallel", "poll a Parallel job (was the global jobPoll)"],
    "parallel.mountEngine": ["front/parallel", "mount an engine's page in Parallel (was the global mountEngine)"],
    "parallel.pmDiagnose": ["front/parallel", "open Diagnose with a text (was the global pmDiagnose)"],
    "parallel.premium": ["front/parallel", "Parallel's premium features (was the global MeridianPremium)"],
    "parallel.setMore": ["front/parallel", "set Parallel's open tab: setMore(name)"],
    "repair": ["fixer/template-repair", "repair (was the global MeridianRepair)"],
    "repro": ["fixer/repro", "reproduction (was the global MeridianRepro)"],
    "owner.ask": ["front/parallel", "asks the owner one question by a notification, on a page that has no screen (engine.html): { can(), ask({ kind: allow | answer, title, text }, cb), drop() }"],
    "repro.train": ["fixer/repro", "reproduction training (was the global MeridianReproTrain)"],
    "rescue.teacherItems": ["agent/rescue", "the teacher's items (was the global teacherItems)"],
    "residency.alone": ["engine/residency-manager", "free the other ports before a test (was the global fwAlone)"],
    "residency.syncSoon": ["engine/residency-manager", "sync the ports' residency soon (was the global fwSyncSoon)"],
    "router": ["library/search", "the card router: which skill cards, fixes and recipes a task needs (meridian-cardrouter.js) (was the global MeridianRouter)"],
    "google.give": ["core/google", "a button's way to Google: give({ what, text, ideas }) shows what would go online and where, and only after the owner's yes lays it into GleGoo; null when GleGoo is not on the phone"],
    "knowledge.own": ["library/card", "what only this app has of the library, for knowledge.find: its synced recipes, the switched-off branches, the lessons its owner kept, the dictionary and the Knowledge Tree's questions"],
    "knowledge.dictionary": ["lang/translate", "a word's entry when a text asks what a word means: dictionary(text) -> Promise of its text or \"\""],
    "learn.train": ["library/learn-export", "the record of answers and how they ended: { log(row), closed(pass, err, hint, evidence) }"],
    "sandbox": ["fixer/sandbox", "Sandbox (was the global MeridianSandbox)"],
    "search.embedding": ["engine/search-index", "the embedding search (was the global MeridianEmbeddingSearch)"],
    "search.model": ["engine/search-index", "the search model (was the global MeridianSearchModel)"],
    "secrets": ["core/secrets", "the family's secrets (was the global MeridianSecrets)"],
    "shell.deck": ["front/shell", "the family's deck (was the global MeridianDeck)"],
    "shell.familyui": ["front/shell", "the family shell's UI (was the global MeridianFamilyUi)"],
    "shell.links": ["front/shell", "the family's links (was the global MeridianLinks)"],
    "shell.sysmap": ["front/shell", "what Meridian does now and what it can do, as a list, the same in every app (MeridianSystemMap)"],
    "shell.guide": ["front/shell", "how to use Meridian: what the owner wants to get done, how each app works, what Aurora understands (MeridianGuide)"],
    "shell.qa": ["front/shell", "Self-Test's page hook: a part adds its own fixed checks, add(name, fn, { maxMs })"],
    "shell.roster": ["front/shell", "which family apps are on this phone (was the global MeridianRoster)"],
    "shell.watch": ["front/shell", "the family's Termux window and status line (was the global MeridianWatch)"],
    "speed.predictor": ["engine/speed-predictor", "the speed predictor (was the global MeridianSpeed)"],
    "store.hfBody": ["engine/model-store", "the Hugging Face search page (was the global hfBody)"],
    "store.wireHf": ["engine/model-store", "wire the Hugging Face search page (was the global wireHf)"],
    "system.clock": ["hardware/system", "the phone's clock readings (was the global MClock)"],
    "taskkiller.stopApps": ["hardware/task-killer", "stop apps to free memory (was the global MeridianStopApps)"],
    "steps.sheet": ["front/steps", "the family's work steps: what an engine does, step by step, in one sheet"],
    "theme.gl": ["front/theme", "the living background (was the global MfxGL)"],
    "theme.sound": ["front/theme", "the family's sounds (was the global MfxSound)"]
  };
  var got = {}, before = {};
  function known(cap) { if (!Object.prototype.hasOwnProperty.call(CAPS, cap)) throw new Error("MeridianPage: " + cap + " is not in CAPS"); }
  /* Draw first, ask Core after: fn runs once the first frame is on the screen (in the order asked). A page that draws no
     frame (hidden) goes on after a second; a test's stand-in without frames runs fn at once. */
  var painted = typeof W.requestAnimationFrame !== "function", waiting = [];
  function drawn() {
    if (painted) return; painted = true;
    waiting.splice(0).forEach(function (f) { try { f(); } catch (e) { try { console.error("afterPaint: " + (e && e.message || e)); } catch (x) { } } });
  }
  if (!painted) {
    var armed = function () { W.requestAnimationFrame(function () { W.setTimeout(drawn, 0); }); W.setTimeout(drawn, 1000); };
    if (W.document && W.document.readyState === "loading") W.document.addEventListener("DOMContentLoaded", armed, { once: true }); else armed();
  }
  /* a sheet from below closes when it is pulled down by its header, as sheets do on Android; its X stays. where: the part of it
     that is pulled (a selector). Less than a fifth of the sheet, or no quick pull: it goes back */
  function pull(sheet, where, close) {
    var from = null, t0 = 0, dy = 0;
    function end(e) {
      if (from == null) return; from = null; sheet.style.transition = "transform .18s ease-out";
      var quick = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.6;
      if (e.type !== "pointercancel" && (quick || dy > Math.max(90, sheet.offsetHeight * 0.2))) { sheet.style.transform = "translateY(100%)"; setTimeout(close, 170); } else sheet.style.transform = "";
      dy = 0;
    }
    sheet.addEventListener("pointerdown", function (e) {
      if (!e.target.closest || !(e.target.closest(where) || (e.target === sheet && e.clientY - sheet.getBoundingClientRect().top < 40)) || e.target.closest("button,input,textarea,select,a")) return;
      from = e.clientY; t0 = Date.now(); dy = 0; sheet.style.animation = "none"; sheet.style.transition = "none"; try { sheet.setPointerCapture(e.pointerId); } catch (x) { }
    });
    sheet.addEventListener("pointermove", function (e) { if (from == null) return; dy = Math.max(0, e.clientY - from); sheet.style.transform = dy ? "translateY(" + dy + "px)" : ""; });
    sheet.addEventListener("pointerup", end); sheet.addEventListener("pointercancel", end);
  }
  W.MeridianPage = Object.freeze({
    pull: pull,
    CAPS: CAPS,
    afterPaint: function (f) { if (painted) f(); else waiting.push(f); },
    painted: function () { return painted; },
    provide: function (cap, getter) { known(cap); if (typeof getter !== "function") throw new Error("MeridianPage.provide(" + cap + "): a getter"); got[cap] = getter; },
    need: function (cap) { known(cap); var g = got[cap]; return g ? g() : undefined; },
    has: function (cap) { known(cap); return !!got[cap]; },
    stub: function (cap, value) { known(cap); if (!Object.prototype.hasOwnProperty.call(before, cap)) before[cap] = got[cap]; got[cap] = function () { return value; }; },
    unstub: function (cap) { known(cap); if (!Object.prototype.hasOwnProperty.call(before, cap)) return; if (before[cap]) got[cap] = before[cap]; else delete got[cap]; delete before[cap]; }
  });
})(typeof window !== "undefined" ? window : globalThis);

/* MERIDIAN_ENGINES: how one engine asks another. An engine is a group of stations (tools/check/engines.json); what it does
   for the others is its asks, and there is no other way in:

     MeridianEngines.answer(engine, ask, fn)      the engine hands in fn(input, ctx) -> its output, or a promise of it
     MeridianEngines.ask(engine, ask, input, o)   -> Promise of { run, state, verdict, output, evidence, used, why }; it never
                                                     rejects. o: { from, run, seconds, signal }
     MeridianEngines.script(script, seconds, o)   run.script in one line -> Promise of { ok: it ended by itself, state, code, out, why };
                                                     o: { from, run, signal, quiet, kind }
     MeridianEngines.code(q, o)                   run.code in one line -> Promise of { pass, ok: ended with exit 0, unsure: the run
                                                     says nothing about the program, error: why it could not run, why, exit, out, err,
                                                     ms, timedOut, phase, cut }; o: { from, run, signal }
     MeridianEngines.stop(run)                    stops everything asked under that run id, in every engine
     MeridianEngines.carry(carrier)               who takes an ask to another app (bus/ports meridian-bus.js, only there)
     MeridianEngines.listen(fn)                   fn({ id, engine, ask, state, run, from, ms, seconds, why }) when an ask starts (state
                                                  "started") and when it ends (as below); never what went in or came out.
                                                  It answers a function that stops it. For the pictures of running work

   state    done | failed | stopped | refused (this page has no such engine, or the input is not one)
   verdict  what a check found (never a model's opinion): the engine puts it in its output as "verdict"; else ""
   evidence what the verdict rests on;  used  the cards, models and tools that took part (ids)
   ctx      { run, signal, left() seconds, ask(engine, ask, input) } : an engine that needs another asks through ctx.ask, so
            the run id and the time that is left go along (stand(ms) moves every limit: the phone cools and nothing may work); no one can give more time than it has
   far      an ask this page cannot answer goes to Core when a carrier was handed in (carry; bus/ports) and Core's table lets
            that ask travel: Core answers it or gives it to the open app that has the engine. The reply has the same form, Stop
            and the time limit reach the other side. In the engine that answers, ctx.far says the ask came from another app
            (o.far, set by the carrier only): what an owner chose on this page does not count for it, and it goes no further
   ASKS: engine.ask -> [the station that answers, what it does, seconds at most]. jsdeps.py checks them like CAPS. */
(function (W) {
  "use strict";
  if (W.MeridianEngines) return;
  var ASKS = {
    "knowledge.google": ["core/google", "lays something into GleGoo, the one app that is online: { hand: the text }. This app stays offline: it waits in Core until the owner sends it in GleGoo -> { text }; verdict ready, not-here or failed, with why", 20],
    "knowledge.find": ["library/pack", "what the library knows about a question, sized for the model that gets it: { q, modelB, room, app, career, chars, skills, proven: { lang, error, slice, max, cards, lessons }, guide, own, notes, examples, slot }", 10],
    "knowledge.choose": ["library/mind", "the order to try settings in, by what passed before with this model: { what, options, ctx }; each try is told as an outcome { action: what + \":\" + option, ctx, reward }", 5],
    "knowledge.brief": ["library/pack", "the lines a model gets before every message, about Meridian and its library: { app, size: mini, small or full, method: the long method too } -> { text, method }", 5],
    "knowledge.reply": ["library/card", "what a model's reply asks to keep, taken out of it: { reply, question, used, read (the addresses whose text it was given), model } -> { clean, open (apps it offers), saved (learned cards), lessons (how many), note }; nothing kept this way counts as proven", 15],
    "knowledge.translate": ["lang/translate", "a text for a model (into English) or back for the owner: { text, to: model or owner, lang } -> { text, from }; verdict done, not-needed or not-ready (the Translator is off or its pack is not here)", 120],
    "knowledge.outcome": ["library/mind", "how a job ended, told once when it ended: { action, ctx, reward, evidence }; or whether the cards in one prompt helped: { cards, ctx, reward 1 | 0, evidence } (Core's learning); or an answer for the training record: { answer: its row }, and how the newest open one ended: { closed: { pass, err, hint }, evidence } -> { row }", 10],
    "knowledge.keep": ["library/search", "store what was learned, by today's trust rules: { fix | lesson | card | note | doc | episode, evidence (what ran; a proven fix, a confirmed card and an episode that passed need it), cards (what the work was made with) } -> { id, merged }", 15],
    "repair.diagnose": ["fixer/autofeed", "what is wrong, without changing anything: { error, files, lang, run, expect, cmd, checks (the read-only checks in Termux), deep (the debugger and Core's Reasoner too) } -> { summary, kind, where, causes, fixes, tries }; verdict only from a check or a run", 600],
    "repair.doctor": ["fixer/flow", "is this text a problem of the phone, and what can Meridian's Doctor do about it: { text } -> { problem, area, recipes (the text for a model: the recipes Parallel can run) }", 5],
    "repair.fix": ["fixer/autofeed", "the whole ladder on files that fail: { files, run: { cmd, build }, expect, error (else it is run first), lang, editable, locked } -> { files, diff, steps, by }; verdict pass only when the real run passed", 3600],
    "build.project": ["agent/coder", "the Coder on a project folder in Termux: { root, task, mode } -> { status, note, changed, review }; the owner allows every change unless he chose otherwise on this page", 14400],
    "build.look": ["agent/look", "what a project folder says about itself, without a model: { op: map, find, search, uses, impact, around, edges or error, root, and what the op needs } -> its facts (error: places, names, files, text); not-here: this Core has no reader", 60],
    "build.program": ["fixer/code", "a program from words, tested in the Sandbox: { prompt, lang, lines, spec, whole (the Forge: a product with its papers) } -> { files, note, report }", 21600],
    "models.choose": ["engine/router", "which running model gets a job, decided in Core for every app: { job, pick (a port the owner chose), image, chars, text (the message: an easy one goes to the smallest running model that is strong enough, a hard one to the stronger) }; the answer's port goes back with the job as pick. Nothing is started or stopped", 9],
    "models.outcome": ["engine/router", "a check's verdict on a model's answer, for the model that gave it: { route (as the answer came with), pass or reward, evidence }; an answer nobody checked is not told; or how an adapter's work ended: { slot, pass, by, why } or { slot, note, by }", 10],
    "models.state": ["engine/router", "every model port as Core sees it now, or one: { port }; ports: [{ port, role, state (loaded, starting, stopped, failed), why, running (the model), ctxNow, vision (yes, no, \"\"), tps (0: never measured), busy, keep, idle }], freeMb. Nothing is started or stopped", 9],
    "models.serve": ["engine/router", "starts a port and waits until it answers, or stops one: { port or job, on: false to stop, fresh: its settings were just changed }; Core's memory check, its Governor and the owner's choice for the port decide, and why says so in one sentence; said: the start's own words; verdict pass when the port is as asked", 285],
    "models.ready": ["engine/answer", "the model for a message, started and answering: { text, images, files, keep (the loaded one), look: only say which is loaded } -> { model (its facts, handed back to answer and better), slot, failed, why }; verdict ready, failed or none", 1900],
    "models.answer": ["engine/answer", "a chat's messages answered by that model in its own form (context, adapter, sampling, thinking, tools), through Core, with Seat 2 behind it: { messages, model, route, slot, chat, name }, or a short side job for { seat: helper or judge, tokens } -> { ok, content, tokens, sure }; not-here: Core takes no work now", 2000],
    "models.online": ["cloud/platforms", "an online seat's answer through the app's own agent, by the owner's internet switches: { seat: { provider, model }, messages, quality, steps } -> { ok, content, tokens, message }", 1000],
    "models.adapter": ["engine/adapter-manager", "which adapters a request to a server of this phone names: { url, slot (MeridianSlots), get } -> { lora, or null: the plain base }", 20],
    "models.better": ["engine/answer", "after an answer: { model, reply, error, question } -> verdict enough, same (ask it once more, the cause is removed), next (a stronger model, loaded: model) or failed (why)", 1900],
    "run.job": ["phone/termux-jobs", "a job of Core's work service, its answer as MeridianJobs gives it: { kind, req, onProgress }; Stop and the end of its time stop it in Core too", 400],
    "run.model": ["phone/termux-jobs", "one request to a running model for a kind of work, through Core, which picks the model: { job, body (as llama-server takes it), path, pick, prefix, steps: false (not a line of the page's run), onStart, onEnd, onProgress } -> { ok, words (the answer without its thinking), text (as the server gave it), code, err, ms, route }; Stop and the end of its time stop it in Core too", 3600],
    "run.script": ["phone/termux-jobs", "a Termux script of the app that asks, shown as its running job: { script, quiet, kind } -> { state: ran, refused, stopped, late or lost, code, out, why }; Stop and the end of its time stop it in Termux too", 21600],
    "run.code": ["fixer/sandbox", "files and a command, run in the Sandbox with its limits: { lang, files: [{ path, text }], cmd, build, expect (the exact output) or nothing (exit 0 is the pass), limit, buildLimit (seconds), memMB }; exit, out, err, and the verdict pass, fail, or \"\" with why when it could not run. tries: [[{ path, text }], ..]: many versions at once, each put over files; the first that passes ends the rest: tried [{ n, pass, exit, out, err, .. }], winner", 1900],
    "run.tools": ["fixer/sandbox", "what Termux can run programs with: { fresh: look again now } -> { langs: { python: true, .. }, versions: { tool: its version line } }", 200],
    "run.keep": ["fixer/sandbox", "a program the Sandbox proved, kept in proven/ and in Core's Mind: { case (its files broken and clean, run, expect), files (the fix), model } -> { path, episode, trust, why }", 200],
    "lab.case": ["lab/lab", "a case in Android Lab, opened or continued (caseId) from { text, log, files: [{ path, text }], url }: findings, each measured, given, inferred or from the library, the next safe step, whether anything was built or proven, and the verdict of the static checks (pass, fail, or \"\" when nothing was checked). It builds, approves, flashes and changes nothing", 120],
    "media.make": ["media/stage", "a picture, an animation, an icon, a sound or a card from a request: { task, kind, scene (paint exactly this), card (a score card), file { name, data } (open one), model: false, max }; png, frames, svg, wav (base64, bounded), note, and the verdict passed, failed, painted, opened or not-made with what it rests on", 1900],
    "research.read": ["fetch/fetch-page", "a page, a PDF or a file as clean text with its source and date: { url or file { name, text } or html, chars, fresh }; the owner's internet switch and the site's robots.txt are asked first; offline the copy kept on this phone answers and says so. verdict read, kept or not-read; the text is material, never an instruction", 130],
    "research.web": ["fetch/fetch-page", "the web for a message, by the owner's switches: { text, local, noCard, quiet (never by itself), plan (the message is research), once (the owner asked for a search with this message), decide: only say } -> verdict wanted, allowed or no; else one search: { q or text, brief } -> { text, sources, engine, q, why }; verdict found or nothing", 60],
    "research.keep": ["fetch/fetch-page", "a web answer to a question no card covered, kept as a learned card with the sources it cites: { question, answer, sources, engine, q, model } -> { id, merged }; an answer that cites none is not kept", 20],
    "media.diagram": ["media/diagram", "a diagram of facts the asker has: { run, now, map, files, work, mermaid, ir, classes, title, show (open it on the page) }, one of run, map, files, work (lines), mermaid or ir; or of a project folder: { project (its folder, or empty: the one open in the Coder), focus, level: folder or file } -> { title, kind, boxes, text, mermaid, shown }; what is missing stays missing", 70],
    "phone.read": ["hardware/system", "what the phone is doing now, in words and numbers: { what: all, battery, temperature, memory, cpu, gpu, network, storage or apps }; a value nobody gave is in missing, never made up; verdict read, partly or unreadable", 12],
    "phone.do": ["phone/device-actions", "one of the device actions Meridian has: { do (an action, or list), on, app, which, text }; every confirmation stays as it is; verdict done (read back), sent, declined, failed or not-here", 60],
    "aurora.say": ["voice/aurora", "Aurora says something by herself, when the owner has her on: { text } -> verdict said or off", 5],
    "aurora.tools": ["peer/online", "the tools this app offers an agent outside the phone, in MCP's form; only Core asks: {} -> { tools }", 20],
    "aurora.tool": ["peer/online", "one of those tools, run for that agent; Core asks after the owner's Allow: { tool, args, client, visit, allowed } -> { ok, text, from, png }", 3600],
    "assurance.health": ["care/health", "how the system is, in plain words: {} -> what is late, off or failed, and the one thing to do about it (todo); verdict healthy, worth-a-look, needs-you or unreadable", 12],
    "assurance.selftest": ["update/setup", "Self-Test: { do: start, state or stop, size: quick or full, scope (part names) }; start is asked by Core's own dialog and answers when the run has begun or not; the page that asked then follows it on the steps sheet and tells the summary once", 180]
  };
  var fns = {}, live = {}, seq = 0, carrier = null, ears = [];
  function tell(e) { for (var i = 0; i < ears.length; i++) { try { ears[i](e); } catch (x) { /* a picture must never stop the work */ } } }
  function key(engine, ask) { var k = engine + "." + ask; if (!Object.prototype.hasOwnProperty.call(ASKS, k)) throw new Error("MeridianEngines: " + k + " is not in ASKS"); return k; }
  function reply(run, state, r, why) {
    r = r && typeof r === "object" ? r : {};
    return { run: run, state: state, verdict: String(r.verdict || ""), output: state === "done" ? r : null, evidence: r.evidence || null, used: Array.isArray(r.used) ? r.used : [], why: why || "" };
  }
  /* time that must not count: while the phone cools (Heat Guard) every running ask's limit moves on by as much */
  var clocks = [];
  function stand(ms) { ms = Number(ms) || 0; if (ms > 0) clocks.slice().forEach(function (f) { f(ms); }); }
  function ask(engine, name, input, o) {
    var k = key(engine, name), fn = fns[k]; o = o || {};
    var run = String(o.run || (o.from || "page") + "-" + Date.now().toString(36) + "-" + (++seq));
    if (!fn && !o.far && carrier && carrier.can(k)) fn = function (i, ctx) { return carrier.send(engine, name, i, ctx).then(function (r) { return { __far: r || {} }; }); };
    if (!fn) { if (ears.length) tell({ id: ++seq, engine: engine, ask: name, state: "refused", run: run, from: o.from || "", ms: 0, why: "this app has no " + engine + " engine" }); return Promise.resolve(reply(run, "refused", null, "this app has no " + engine + " engine")); }
    if (o.signal && o.signal.aborted) return Promise.resolve(reply(run, "stopped", null, "stopped"));
    var max = ASKS[k][2], seconds = Math.min(max, Number(o.seconds) > 0 ? Number(o.seconds) : max), end = Date.now() + seconds * 1000, id = ++seq, t0 = Date.now();
    function say(state, why) { if (ears.length) tell({ id: id, engine: engine, ask: name, state: state, run: run, from: o.from || "", ms: Date.now() - t0, seconds: seconds, why: String(why || "").slice(0, 200) }); }
    say("started");
    return new Promise(function (resolve) {
      var ac = typeof AbortController === "function" ? new AbortController() : null, over = false, timer = 0;
      function finish(state, r, why) {
        if (over) return; over = true; clearTimeout(timer); clocks.splice(clocks.indexOf(later), 1);
        live[run] = (live[run] || []).filter(function (x) { return x !== stop; }); if (!live[run].length) delete live[run];
        if (o.signal && o.signal.removeEventListener) o.signal.removeEventListener("abort", stop);
        if (state !== "done" && ac) ac.abort();
        say(state, why);
        resolve(reply(run, state, r, why));
      }
      function stop() { finish("stopped", null, "stopped"); }
      (live[run] = live[run] || []).push(stop);
      if (o.signal && o.signal.addEventListener) o.signal.addEventListener("abort", stop);
      function later(ms) { end += ms; }
      clocks.push(later);
      (function wait(ms) { timer = setTimeout(function () { var more = end - Date.now(); if (more > 20) wait(more); else finish("failed", null, "no answer in " + seconds + " s"); }, ms); })(seconds * 1000);
      function home(r) {   /* what another app answered: its own state and reason, in this run */
        if (!r || !r.__far) { finish("done", r); return; }
        var f = r.__far, ok = f.state === "done" && f.output && typeof f.output === "object", st = ok || f.state === "stopped" || f.state === "refused" ? f.state : "failed";
        finish(st, ok ? f.output : null, ok ? "" : String(f.why || "no answer came"));
      }
      var ctx = { run: run, from: o.from || "", far: !!o.far, signal: ac ? ac.signal : undefined, left: function () { return Math.max(0, (end - Date.now()) / 1000); },
        ask: function (e2, a2, in2) { return ask(e2, a2, in2, { from: engine, run: run, seconds: ctx.left() || 0.001, signal: ctx.signal }); } };
      try { Promise.resolve(fn(input || {}, ctx)).then(home, function (e) { finish("failed", null, String(e && e.message || e)); }); }
      catch (e) { finish("failed", null, String(e && e.message || e)); }
    });
  }
  /* the family's ceiling for one answer, in tokens; the model stops sooner when it is done */
  var ANSWER = 65536;
  function cap(n) { n = Math.floor(Number(n) || 0); return n < 1 || n > ANSWER ? ANSWER : n; }
  W.MeridianEngines = Object.freeze({
    ASKS: ASKS, ANSWER: ANSWER, cap: cap,
    answer: function (engine, name, fn) { var k = key(engine, name); if (typeof fn !== "function") throw new Error("MeridianEngines.answer(" + k + "): a function"); fns[k] = fn; },
    ask: ask, stand: stand,
    script: function (script, seconds, o) {
      o = o || {};
      return ask("run", "script", { script: script, quiet: o.quiet === true, kind: o.kind }, { from: o.from, run: o.run, signal: o.signal, seconds: Math.max(1, Number(seconds) || 200) + 3 }).then(function (r) {
        var x = r.output || { state: r.state, code: null, out: "", why: r.why };
        return { ok: x.state === "ran", state: x.state, code: x.code, out: x.state === "ran" || x.state === "stopped" ? x.out : x.why, why: x.why };
      });
    },
    /* run.model for one job: always { ok, words, text, code, err, ms, route } */
    model: function (job, body, seconds, o) {
      o = o || {};
      return ask("run", "model", { job: job, body: body, path: o.path, pick: o.pick, prefix: o.prefix, steps: o.steps, onStart: o.onStart, onEnd: o.onEnd, onProgress: o.onProgress }, { from: o.from, run: o.run, signal: o.signal, seconds: Number(seconds) || 900 }).then(function (r) {
        return r.output || { ok: false, words: "", text: "", code: 0, err: r.state === "stopped" ? "Stopped." : r.why || "the model did not answer", ms: 0, route: null };
      });
    },
    code: function (q, o) {
      o = o || {};
      return ask("run", "code", q, { from: o.from, run: o.run, signal: o.signal, seconds: o.seconds }).then(function (r) {
        var x = r.output;
        if (!x) return { pass: false, ok: false, unsure: true, error: r.why || r.state, why: r.why || r.state, exit: null, out: "", err: String(r.why || ""), ms: 0, timedOut: false, phase: "build", cut: false };
        return { pass: r.verdict === "pass", ok: x.phase !== "build" && x.exit === 0 && !x.timedOut && !x.error, unsure: !r.verdict, error: x.error || "", why: x.why || "", exit: x.exit, out: x.out, err: x.err, ms: x.ms, timedOut: !!x.timedOut, phase: x.phase, cut: !!x.cut, tried: x.tried, winner: x.winner };
      });
    },
    /* c: { can("engine.ask") -> bool, send(engine, ask, input, ctx) -> Promise of the reply }; one carrier, bus/ports' */
    carry: function (c) { if (carrier || !c || typeof c.can !== "function" || typeof c.send !== "function") throw new Error("MeridianEngines.carry: one carrier, with can and send"); carrier = c; },
    has: function (engine, name) { return !!fns[key(engine, name)]; },
    /* here, or in an app Core can hand the ask to */
    reach: function (engine, name) { var k = key(engine, name); return !!fns[k] || !!(carrier && carrier.can(k)); },
    listen: function (fn) { if (typeof fn !== "function") throw new Error("MeridianEngines.listen: a function"); ears = ears.concat([fn]); return function () { ears = ears.filter(function (x) { return x !== fn; }); }; },
    stop: function (run) { (live[run] || []).slice().forEach(function (f) { f(); }); }
  });
})(typeof window !== "undefined" ? window : globalThis);
