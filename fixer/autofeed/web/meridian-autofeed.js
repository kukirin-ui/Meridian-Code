/* Meridian AutoFeed: the generator feeds Diagnose on its own, and every fix the Sandbox proves becomes a card.
   One cycle:  MeridianGen.make -> the fix ladder (below), every step's fix checked by the Sandbox (run.code)
               pass -> run.keep (proven/<id>/) + knowledge.keep (a fix card, source "generator"), no questions
               fail -> recorded (counters, the recent-failures list, and Core's lessons: what the models tried)
               then wait intervalS and start the next case.
   The fix ladder (2.6.31), cheapest first, each step only when the one before did not pass:
     1. the fix templates and math (MeridianRepair.repair): Core's proven cards replayed, then patterns ranked by what this
        phone learned; each candidate is a real Sandbox run. A run that got really further is handed on (see repair).
     2. the debugger (meridian-debug.js) runs the failing program once and reads the real values where it fails; a program
        that does not build skips it and the compiler's message goes on instead (there is nothing to run).
     2b. 3.0.00: Core's Reasoner (no model) names the three likeliest causes and the check that tells them apart; the models
        get it with the debugger's view, and a case nobody fixes ends with it. The Sandbox's verdict teaches it.
     3. model line 1 (the fixer, 8080): up to WIDE small patches, each verified as it arrives.
        The order of lines 1 to 3 is learned per failure family and set of models (knowledge.choose, after 6 results); a
        line that keeps failing there is mostly left out. Steps 1 to 2b always come first.
        With Parallel's helper off (Core > Helpers): no templates, debugger, Reasoner or ladder learning; the models still run.
     4. model line 2 (the helper, 8081) with the debugger's view of the best failed attempt.
     5. model line 3 (the judge, 8082).
     Steps 1 and 2 are tools that need no model and always run. The model seats are optional, in this order; an empty
     seat is skipped and nothing stands in for it. With no model at all the debugger's findings are shown with the verdict.
     Every failed attempt goes to the next line (what it changed, what the run printed), and a reply that repeats one is
     not run again. One model line is in memory at a time (MeridianDiag.fix.line): a phone that cannot hold three models
     still runs all of them, one after the other; line 1 is put back when the queue of cases is empty. When every step
     fails the case is "Not fixed": nothing is ever called fixed that the Sandbox did not pass.
   Knowledge goes through Meridian Core: proven fixes (kind "fix") and lessons (kind "lesson", what a model tried that the
   Sandbox failed) are read from the library before the ladder and written to it after; Core decides what it keeps (a fix
   for the same change retires its lessons). The template ranking stays on the phone (meridian-repair.js says why).
   The card says which step made it: tools.repair = "template:<pattern>" or "model:<model>".
   Up to three cycles run side by side (the Sandbox runs up to 8 sessions at once, 1 without Meridian Core, and queues the
   rest); the models take one case at a time. A card is written only for a fix verify() passed: stdout byte-for-byte the
   clean program's, exit 0.
   API (window.MeridianAutoFeed): start({ langs, size, files, faults, intervalS, cycles }), stop(), status(), on(event, fn)
   2.6.30: runOwn({ lang, code, expect }, onStep) and stopOwn(): your own code through the same path (see "your own code" below).
   Events: "case" (a new case), "try" (a step's progress, with a note), "fix" (the fix to verify: by template or Diagnose),
   "trace" (the debugger's view), "verdict" (pass or fail, with by: "template"|"fixer"|"helper"|"judge" and steps), "error"
   (a step could not run), "idle" (the loop ended). Each listener gets one object; the same objects go out as the DOM event
   "meridian-autofeed".
   Counters (cases, fixed, byTemplate, byModel = byFixer + byHelper + byJudge, failed, errors, by language, and per language
   and fault kind for the generator's steering) and the last failures are kept in localStorage. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("autofeed", function () { return window.MeridianAutoFeed; });
(function (W) {
  "use strict";

  var STORE = "md-autofeed-v1", FAIL_MAX = 30, WORKERS = 3, WIDE = 12;
  var SIZES = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];   /* MeridianGen's sizes: below 100 lines it writes one-file snippets */
  var listeners = {}, run = null;

  /* ---------- counters ---------- */
  function load() {
    var s = null; try { s = JSON.parse(localStorage.getItem(STORE) || "null"); } catch (e) { s = null; }
    if (!s || typeof s !== "object") s = {};
    s.cases = s.cases || 0; s.fixed = s.fixed || 0; s.failed = s.failed || 0; s.errors = s.errors || 0;
    s.byTemplate = s.byTemplate || 0; s.byModel = s.byModel || 0;
    s.byFixer = s.byFixer || 0; s.byHelper = s.byHelper || 0; s.byJudge = s.byJudge || 0; s.byCoder = s.byCoder || 0;   /* byModel split by ladder step */
    s.byLang = s.byLang || {}; s.failures = Array.isArray(s.failures) ? s.failures : [];
    s.kinds = s.kinds && typeof s.kinds === "object" ? s.kinds : {};
    return s;
  }
  function save(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { /* no storage: the feed's place is not kept */ } }
  function bump(field, lang, extra) {
    var s = load(); s[field]++;
    var b = s.byLang[lang] = s.byLang[lang] || { cases: 0, fixed: 0, failed: 0, errors: 0 }; b[field] = (b[field] || 0) + 1;
    if (field === "fixed" && extra && extra.by) {
      var k = extra.by === "template" ? "byTemplate" : "byModel"; s[k]++; b[k] = (b[k] || 0) + 1;
      if (k === "byModel") { var k2 = extra.by === "helper" ? "byHelper" : extra.by === "judge" ? "byJudge" : extra.by === "coder" ? "byCoder" : "byFixer"; s[k2] = (s[k2] || 0) + 1; b[k2] = (b[k2] || 0) + 1; }
      extra = null;
    }
    if (extra) { s.failures.unshift(extra); s.failures = s.failures.slice(0, FAIL_MAX); }
    save(s);
  }

  /* What became of each generated case, per language and fault kind: "cases", then one of "template" (a template fixed
     it), "model" (a model line did), "failed". The generator is steered by it (steer() below). Counts are halved past
     KIND_MAX cases, so old results fade and a fault kind that got hard again (a new Core, other models) shows it. */
  var KIND_MAX = 200;
  function tally(c, field) {
    var kinds = {}; (c.faults || []).forEach(function (f) { if (f && f.kind) kinds[f.kind] = 1; });
    var ks = Object.keys(kinds); if (!ks.length || c.own) return;
    var s = load();
    ks.forEach(function (k) {
      var x = s.kinds[c.lang + "|" + k] = s.kinds[c.lang + "|" + k] || { cases: 0, template: 0, model: 0, failed: 0 };
      x[field] = (x[field] || 0) + 1;
      if (x.cases > KIND_MAX) Object.keys(x).forEach(function (f) { x[f] = Math.floor(x[f] / 2); });
    });
    save(s);
  }
  /* How much the generator should feed of a language and its fault kinds: a kind the templates always fix is mastered
     (weight near FLOOR, still fed now and then, so a regression shows), one that needs a model is worth more, one that
     stays unfixed the most; an unseen one sits in the middle. w = FLOOR + (failed + model / 2 + 1) / (decided + 2). */
  var FLOOR = 0.15;
  function weightOf(x) { var d = (x.template || 0) + (x.model || 0) + (x.failed || 0); return FLOOR + ((x.failed || 0) + (x.model || 0) / 2 + 1) / (d + 2); }
  function steer(langs) {
    var kinds = load().kinds, byLang = {}, out = { langs: {}, kinds: {} };
    Object.keys(kinds).forEach(function (key) {
      var i = key.indexOf("|"), lang = key.slice(0, i), w = weightOf(kinds[key]);
      (out.kinds[lang] = out.kinds[lang] || {})[key.slice(i + 1)] = w;
      (byLang[lang] = byLang[lang] || []).push(w);
    });
    (langs || []).forEach(function (l) { var ws = byLang[l]; out.langs[l] = ws ? ws.reduce(function (a, b) { return a + b; }, 0) / ws.length : FLOOR + 0.5; });
    return out;
  }
  function pickWeighted(items, w, rnd) {
    items = items || [];
    var t = 0; items.forEach(function (x) { t += w(x); });
    var u = rnd() * t; for (var i = 0; i < items.length; i++) { u -= w(items[i]); if (u < 0) return items[i]; }
    return items[items.length - 1];
  }

  /* ---------- events ---------- */
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return function () { listeners[ev] = (listeners[ev] || []).filter(function (f) { return f !== fn; }); }; }
  /* each case is one run in the family's steps sheet (front/steps, reached as steps.sheet): its templates tried, the
     model's fix, errors and the verdict are its steps, so the sheet draws it as a molecule like every other engine */
  var stepRuns = {}, stepInto = {};
  function stepsOn(ev, d) {
    var Sh = W.MeridianPage && W.MeridianPage.need ? W.MeridianPage.need("steps.sheet") : null, id = d && d.id ? String(d.id) : "";
    if (!Sh || !id || /^own-/.test(id)) return;
    if (ev === "case") { if (stepRuns[id]) try { stepRuns[id].end(false, "a new case took its place"); } catch (e) { /* the old card may not close: the new case still starts */ } stepRuns[id] = Sh.begin("Auto feed", "Case " + id + (d.lang ? " (" + d.lang + ")" : "")); if (stepRuns[id].holds) stepRuns[id].holds("Fixer"); delete stepInto[id]; return; }
    var r = stepRuns[id]; if (!r) return;
    if (ev === "verdict") { r.end(!!d.pass, (d.pass ? "Fixed: the Sandbox passed it" : "Not fixed") + (d.steps ? ". " + d.steps : "")); delete stepRuns[id]; delete stepInto[id]; return; }
    (stepInto[id] = stepInto[id] || stepsInto(r))(ev, d);
  }
  /* a case that ended without a verdict (stopped, an error of the Sandbox): its card closes too */
  function stepsOff(id, why) { var r = stepRuns[id]; if (!r) return; delete stepRuns[id]; delete stepInto[id]; try { r.end(false, String(why).slice(0, 200)); } catch (e) { /* the card may not close: the case is still forgotten */ } }
  /* one ladder's steps on a work-steps run, with what its diagram draws (front/steps): the stage, who wrote the patch, its
     change, the cards it was made with, and the Sandbox's own word on it. A patch is a step that runs until it is judged. */
  function stepsInto(r) {
    var patch = "", seat = { template: "Templates", fixer: "Fixer", helper: "Helper", judge: "Judge", coder: "Coder" };
    return function (ev, d) {
      if (ev === "try") r.note(d.pattern ? "Template: " + String(d.desc || d.pattern).slice(0, 80) : String(d.stage || "try") + (d.note ? ": " + String(d.note).slice(0, 80) : ""), d.diff || d.note || "", d.pattern ? !!d.pass : true, d.pattern ? "tool" : "note",
        d.pattern ? { lane: "Templates", judged: typeof d.pass === "boolean" ? d.pass : undefined, undone: d.pass === false } : null);
      else if (ev === "fix") {
        var more = { lane: seat[d.by] || d.by || "Fixer", by: d.model || d.pattern || "", diff: d.diff, cards: d.cards }, title = "Patch by " + (d.by === "template" ? "a template" : "the " + (d.by || "model"));
        if (patch) { r.done(patch, false, "it was not judged"); patch = ""; }
        if (d.changed === false) r.note("No patch from the " + (d.by || "model"), d.note || "", false, "model", more);
        else if (typeof d.judged === "boolean") r.note(title, d.note || "", d.judged, "tool", Object.assign(more, { judged: d.judged }));
        else patch = r.step("model", title, d.note || "", more);
      }
      else if (ev === "judged" && patch) {
        r.done(patch, !!d.pass, d.error ? "The Sandbox could not judge it: " + d.error : d.pass ? "The Sandbox ran it: passed" : "The Sandbox ran it: did not pass. It was put back.", d.error ? null : { judged: !!d.pass, undone: !d.pass, out: d.out }); patch = "";
      }
      else if (ev === "trace" && d.view) r.note("What the debugger read", d.view, true, "tool", { lane: "Debugger", out: d.view });
      else if (ev === "error") r.note("Error at " + (d.stage || "a step"), d.message || "", false, "note");
    };
  }
  function emit(ev, data) {
    data = Object.assign({ event: ev, at: Date.now() }, data || {});
    try { stepsOn(ev, data); } catch (e) { /* the step card must not stop the event */ }
    /* 2.6.30: the steps of your own code go to its own listener, not to the generator's counters and live view */
    if (/^own-/.test(String(data.id || ""))) { if (ownFn) try { ownFn(data); } catch (e) { /* your own listener must not stop the event */ } return; }
    (listeners[ev] || []).slice().forEach(function (fn) { try { fn(data); } catch (e) { /* one listener must not stop the others */ } });
    try { if (W.document && W.CustomEvent) W.document.dispatchEvent(new W.CustomEvent("meridian-autofeed", { detail: data })); } catch (e) { /* no page event: the listeners already ran */ }
  }

  /* ---------- the card ---------- */
  /* 2.6.27: a skill id with its title from the skill tree (skill-trees.js), and how many proven fixes each skill holds */
  function skillName(id) {
    try { var T = typeof SKILL_TREES !== "undefined" ? SKILL_TREES : W.SKILL_TREES; for (var k in T) { var hit = (T[k].skills || []).filter(function (x) { return x.id === id; })[0]; if (hit) return id + " " + hit.title; } } catch (e) { /* no skill tree: the id is the name */ }
    return id;
  }
  var XP_KEY = "meridian-skill-xp";
  function skillXp() { try { return JSON.parse(localStorage.getItem(XP_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function addXp(ids) { var x = skillXp(); (ids || []).forEach(function (id) { x[id] = (x[id] || 0) + 1; }); try { localStorage.setItem(XP_KEY, JSON.stringify(x)); } catch (e) { /* no storage: the skill count stays for this page */ } }
  /* error signature: the key line with what changes from case to case taken out (numbers, paths, quoted names) */
  function signature(c) {
    var t = String((c.error && c.error.text) || ""), key = "";
    try { key = W.MeridianDiag && W.MeridianDiag.readError ? W.MeridianDiag.readError(t).keyLine : ""; } catch (e) { key = ""; }
    if (!key) key = t.split("\n").filter(function (l) { return l.trim(); }).pop() || "";
    return (c.lang + ": " + key).replace(/(?:\/[\w.-]+)+\/([\w.-]+)/g, "$1").replace(/(["'`‘])[^"'`’\n]{1,80}(["'`’])/g, "$1…$2").replace(/\b0x[0-9a-f]+\b/gi, "0x…").replace(/\d+/g, "N").replace(/\s+/g, " ").trim().slice(0, 300);
  }
  function hash(text) {
    var s = String(text);
    try {
      if (W.crypto && W.crypto.subtle && W.TextEncoder) return W.crypto.subtle.digest("SHA-256", new W.TextEncoder().encode(s)).then(function (buf) {
        return "sha256:" + Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
      });
    } catch (e) { /* no WebCrypto: a short hash is used instead */ }
    var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }   /* no WebCrypto: FNV-1a */
    return Promise.resolve("fnv1a:" + ("0000000" + h.toString(16)).slice(-8));
  }
  function toolsFor(lang, versions) {
    var names = { python: ["python3", "python"], c: ["clang", "gcc", "cc"], cpp: ["clang++", "g++", "c++"], javascript: ["node"], typescript: ["tsc", "tsx", "node"],
                  bash: ["bash"], go: ["go"], rust: ["rustc"], lua: ["lua5.4", "lua", "lua5.3", "luajit"], ruby: ["ruby"] }[lang] || [], out = {};
    names.some(function (n) { if (versions[n]) { out[n] = versions[n]; return true; } return false; });
    return out;
  }
  /* store something learned (knowledge.keep: its trust rules, the versions of the cards it was made with, the recheck when one of
     them changes) -> the engine's reply */
  function keepIt(what) { return MeridianEngines.ask("knowledge", "keep", what, { from: "fixer" }); }
  function makeCard(c, fixed, versions, via) {
    var r = W.MeridianRepair && W.MeridianRepair.change ? W.MeridianRepair.change(c.files, fixed) : null;   /* the changed lines of the first file that changed */
    if (!r) return Promise.resolve(null);
    var test = (c.run && c.run.cmd) || "";
    return hash(test + "\n" + String(c.expect || "")).then(function (h) {
      var M = W.MeridianRepair, sk = M && M.skillsFor ? M.skillsFor(c.lang, M.errClass(c.error), via) : [];
      return { kind: "fix", tier: "proven", lang: c.lang, skills: sk, error: { signature: signature(c), text: String((c.error && c.error.text) || "").slice(0, 2000) },
               wrong: r.wrong, fixed: r.fixed, file: r.file, line: r.line, lines: r.lines, test: { cmd: test, hash: h },
               tools: Object.assign(toolsFor(c.lang, versions || {}), via ? { repair: via } : {}), source: "generator", app: "parallel", at: new Date().toISOString(),
               /* ICM (Core keeps it on every card, and writes it itself when an app leaves it out) */
               icm: { intent: "Fix a " + c.lang + " program that fails with: " + signature(c), skills: sk.map(skillName).join(", "),
                      context: c.lang + ", " + (c.size || "?") + " lines in " + ((c.files || []).length || 1) + " file(s); the fault at " + r.file + ":" + r.line + "; tested by: " + test,
                      method: (via || "fix") + (c.steps ? " (" + c.steps + ")" : "") + "; rewrite " + r.file + " lines " + r.lines[0] + "-" + r.lines[1] + "; proven when the test passes in the Sandbox" } };
    });
  }

  /* ---------- one cycle ---------- */
  function sleep(ms, r) {
    return new Promise(function (res) {
      var end = function () { clearTimeout(t); r.wake = r.wake.filter(function (f) { return f !== end; }); res(); }, t = setTimeout(end, ms);
      r.wake.push(end);
    });
  }
  function pickSize(o, n) { return Array.isArray(o.size) ? o.size[(n - 1) % o.size.length] : o.size; }
  /* 2.6.20: no repeats. A case's shape (language, fault kinds, the broken program with its numbers masked) is remembered
     across runs; a case seen before is made again with another seed, and after 4 repeats at one size the next size up is
     used, at most 3 sizes above the chosen one. Small sizes hold only a few programs, so the feed grows out of them by
     itself instead of feeding the same 'never closed' bracket again. */
  var SEEN_KEY = "meridian-gen-seen", SEEN_MAX = 3000, seen = null;
  function seenSet() {
    if (seen) return seen;
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch (e) { seen = []; }
    if (!Array.isArray(seen)) seen = [];
    return seen;
  }
  function shapeOf(c) {
    var t = c.lang + "|" + (c.faults || []).map(function (f) { return f.kind; }).sort().join(",") + "|"
      + (c.files || []).map(function (f) { return String(f.broken || "").replace(/\d+(\.\d+)?/g, "#").replace(/\s+/g, " "); }).join("\u0000");
    var h = 2166136261; for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }   /* FNV-1a */
    return h.toString(36);
  }
  function remember(k) {
    var s = seenSet(); s.push(k); if (s.length > SEEN_MAX) s.splice(0, s.length - SEEN_MAX);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch (e) { /* no storage: a repeated case may be shown again */ }
  }
  function makeFresh(r, n, lang, size, weights) {
    var o = r.opts, start = SIZES.indexOf(size), at = start, dupes = 0, k = 0;
    var once = function () {
      var seed = (Date.now() + n * 7919 + k++ * 104729) % 2147483647, sz = SIZES[at];
      return W.MeridianGen.make({ lang: lang, size: sz, files: o.files, faults: o.faults, seed: seed, weights: weights }).then(function (cs) {
        if (!cs || !cs.id) throw new Error("The generator returned no case.");
        var key = shapeOf(cs);
        if (!r.on) throw { stopped: true };   /* stopped meanwhile: it was never fed, so it is not seen */
        if (seenSet().indexOf(key) < 0) { remember(key); if (at !== start) cs.grown = SIZES[start]; return cs; }
        if (++dupes >= 4 && at < SIZES.length - 1 && at - start < 3) { at++; dupes = 0; }
        else if (dupes >= 4) { remember(key); return cs; }   /* nothing new left even 3 sizes up: take it */
        return once();
      });
    };
    return once();
  }
  function cycle(r, n) {
    var o = r.opts, live = o.langs.filter(function (l) { return !r.skip || !r.skip[l]; }), size = pickSize(o, n), c = null, fix = null, stage = "make", tTries = 0;
    r.rest = 0;
    if (!live.length) {   /* every language of this run was left out: nothing can be made any more */
      if (r.on) { r.on = false; r.nolang = true; r.wake.slice().forEach(function (f) { f(); }); emit("error", { n: n, stage: "make", message: "None of the chosen languages has its tools in Termux: the run ends." }); }
      return Promise.resolve();
    }
    /* 2.6.31: the languages and fault kinds the ladder finds hard come more often, mastered ones less (steer()) */
    var st = steer(live), lang = pickWeighted(live, function (l) { return st.langs[l]; }, Math.random);
    return makeFresh(r, n, lang, size, st.kinds[lang] || null)
      .then(function (cs) {
        c = cs; bump("cases", lang); tally(c, "cases"); emit("case", { n: n, id: c.id, lang: c.lang, size: c.size, grownFrom: c.grown || 0, faults: (c.faults || []).length, error: c.error });
        if (!r.on) throw { stopped: true };
        stage = "repair";
        /* 3.0.00: Parallel's helper switched off in Core's Helpers: no templates, no debugger, no Reasoner, no ladder learning;
           the model seats still get the case, so the run goes on */
        if (!helperOn()) { emit("try", { id: c.id, stage: "repair", note: "Parallel's helper is off: the templates and the debugger are skipped" }); return knowledge(c).then(function (k) { return { fix: null, tries: 0, lessons: k.lessons, off: true }; }); }
        return templates(r, n, c);
      })
      .then(function (t) {
        tTries = t.tries; stage = "fix";
        return afterTemplates(r, n, c, t).then(function (m) {
          fix = m.fix;
          /* the last rung (start({ coder: true })): what the ladder did not fix goes to the Coder, the whole agent */
          if (!o.coder || !m.v || m.v.pass || m.v.error || !r.on) return m.v;
          stage = "coder";
          return withModels(r, c, function () { return coderFix(r, n, c, t.best); }).then(function (cf) {
            if (!cf) return m.v;
            if (cf.v.pass) { fix = cf.fix; return cf.v; }
            if (cf.v.error) {   /* it could not work or not be judged: that is no verdict on the Coder */
              emit("error", { n: n, id: c.id, stage: "coder", message: cf.v.error });
              if (fix) fix.steps = (fix.steps || "") + " · Coder could not run"; return m.v;
            }
            if (fix) fix.steps = (fix.steps || "") + " · Coder ✗"; m.v.diff = (m.v.diff || "Not fixed.") + "\nThe Coder did not fix it either: " + cf.fix.note;
            return m.v;
          });
        });
      })
      .then(function (v) {
        if (v.error) { var e = new Error(v.error); e.stage = "verify"; throw e; }   /* the Sandbox did not run: not a verdict on the fix */
        var verdict = { n: n, id: c.id, lang: c.lang, size: c.size, pass: !!v.pass, diff: v.diff || "", ms: v.ms, by: fix && fix.by || "model", steps: fix && fix.steps || "" };
        tally(c, !v.pass ? "failed" : verdict.by === "template" ? "template" : "model");
        if (!v.pass) { bump("failed", c.lang, { id: c.id, lang: c.lang, size: c.size, diff: v.diff || "", note: fix && fix.note || "", model: fix && fix.model || "", templateRuns: tTries,
                                                 steps: fix && fix.steps || "", at: new Date().toISOString() }); emit("verdict", verdict); return; }
        bump("fixed", c.lang, { by: verdict.by });
        c.cards = fix.cards || [];   /* what the model that fixed it had read (none for a template): into proven/<id>/case.json and the library card */
        if (fix.pattern) verdict.pattern = fix.pattern;
        /* a pass is announced once, after it is kept and stored, with where it went (kept, card id, merged) */
        stage = "keep";
        return Promise.all([MeridianEngines.ask("run", "keep", { "case": c, files: fix.files, model: fix.by === "template" ? "template:" + fix.pattern : (fix.model || "model") }, { from: "fixer" }), MeridianEngines.ask("run", "tools", {}, { from: "fixer" })]).then(function (ans) {
          var kp = ans[0].output || {}, res = [{ ok: ans[0].verdict === "kept", episode: kp.episode, core: kp.core, error: kp.why || ans[0].why }, ans[1].output ? ans[1].output.versions : {}];
          verdict.kept = !!res[0].ok; verdict.episode = res[0].episode || ""; verdict.core = res[0].core || "";
          if (!res[0].ok) emit("error", { n: n, id: c.id, stage: "keep", message: res[0].error || "Not kept in proven/." });
          stage = "library";
          var via = fix.by === "template" ? "template:" + fix.pattern : "model:" + (fix.model || "unknown"); c.steps = fix.steps || "";
          return makeCard(c, fix.files, res[1], via).then(function (card) {
            if (!card) { emit("verdict", verdict); return; }
            card.case = c.id;
            return keepIt({ fix: card, evidence: "the Sandbox ran it: the output is the clean program's", cards: c.cards }).then(function (k) {
              var p = k.output || {}; verdict.card = p.id; verdict.merged = !!p.merged; verdict.stored = k.state === "done";
              if (verdict.stored) addXp(card.skills);   /* a skill grows from what was really kept */
              /* this phone already learned from this fix: the card is not seeded into its ranking again */
              if (p.id && W.MeridianRepair && W.MeridianRepair.counted) W.MeridianRepair.counted(p.id);
              if (k.state !== "done") emit("error", { n: n, id: c.id, stage: "library", message: "The proven fix is kept in proven/ only: " + k.why });
              emit("verdict", verdict);
            });
          });
        });
      })
      .catch(function (e) {
        if (e && e.stopped) { if (c) stepsOff(c.id, "Stopped"); return; }
        /* 2.6.22: a language without its tools (TypeScript without tsc) is left out for the rest of the run, not retried */
        if (stage === "make" && /needs tsc|not installed|tools are not/i.test(String(e && e.message || e))) {
          r.skip = r.skip || {}; r.skip[lang] = 1;
          emit("error", { n: n, stage: "make", message: lang + " is left out of this run: " + String(e && e.message || e) });
          return;
        }
        bump("errors", lang);
        emit("error", { n: n, id: c && c.id, stage: (e && e.stage) || stage, message: String(e && e.message || e) });
        if (c) stepsOff(c.id, String(e && e.message || e));
        if (e && e.outage) r.rest = 30000;   /* Termux is away: do not ask again at once */
      });
  }
  /* ---------- the Coder as the last rung (start({ coder: true })) ----------
     The case becomes a project folder in Termux (~/meridian-sandbox/coder/<id>: its files, MERIDIAN.md whose Check builds
     and runs it and compares the output with .meridian-expected) and a Coder session works on it with every change
     automatic: gather, reproduce, locate, learned fixes, patches, the model's own turns, the check, the review. The Coder
     keeps no card itself (cards: false): its fixed files go to the Sandbox's verify, the same judge as every rung, and
     only a pass is kept and becomes a card here (tools.repair "model:coder"). The folder is removed when it ends. */
  function safeCasePath(p) {
    if (typeof p !== "string" || !p) return false;
    if (p.charAt(0) === "/" || p.charAt(0) === "~") return false;
    if (/["'`$\n\r\0\\]/.test(p) ) return false;
    var parts = p.split("/");
    for (var i = 0; i < parts.length; i++) if (!parts[i] || parts[i].charAt(0) === "-" || parts[i] === "." || parts[i] === "..") return false;
    return true;
  }
  function coderFix(r, n, c, best) {
    var rn = c.run || {};
    if (!MeridianEngines.has("build", "project") || !MeridianEngines.has("run", "script") || !rn.cmd) return Promise.resolve(null);
    var files = (c.files || []).map(function (f) { return { path: String(f && f.path != null ? f.path : ""), text: String(f && f.broken != null ? f.broken : (f && f.text) || "") }; });
    /* the templates fixed a part of it: the Coder goes on from there, not from the start */
    (best && Array.isArray(best.files) ? best.files : []).forEach(function (b) { files.forEach(function (f) { if (b && b.path === f.path) f.text = String(b.text); }); });
    var bad = files.filter(function (f) { return !safeCasePath(f.path); })[0];
    if (bad) {
      emit("try", { id: c.id, stage: "coder", note: "Refused overnight case with unsafe file path: " + bad.path });
      return Promise.resolve({ fix: { changed: false, by: "coder", model: "coder", refused: true, note: "unsafe file path: " + bad.path, steps: "Coder: refused" }, v: { pass: false, refused: true, diff: "Refused overnight case with unsafe file path: " + bad.path } });
    }
    var id = ("c" + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6)).slice(0, 10), rel = "meridian-sandbox/coder/" + id, dir = HOME + "/" + rel;
    var check = (rn.build ? "(" + rn.build + ") > .meridian-build 2>&1 || { tail -n 30 .meridian-build; echo 'the build failed'; exit 1; }\n" : "")
      + "(" + rn.cmd + ") > .meridian-out 2> .meridian-err; code=$?\n"
      + "if [ $code -ne 0 ]; then tail -n 30 .meridian-err; echo \"exit $code\"; exit 1; fi\n"
      + "if cmp -s .meridian-expected .meridian-out; then echo PASS; else echo 'the output differs from .meridian-expected (- expected, + printed):'; diff .meridian-expected .meridian-out | head -n 40; exit 1; fi\n";
    var notes = "# A generated " + c.lang + " program from the overnight feed\nIt must print exactly what .meridian-expected holds and exit 0.\nCheck: sh .meridian-check.sh\n";
    var put = files.concat([{ path: ".meridian-expected", text: String(c.expect == null ? "" : c.expect) }, { path: ".meridian-check.sh", text: check }, { path: "MERIDIAN.md", text: notes }])
      .map(function (f) { return 'mkdir -p "$(dirname "' + f.path + '")" && printf %s \'' + b64(f.text) + '\' | base64 -d > "' + f.path + '"'; }).join("\n");
    var gone = function () { return shell('rm -rf "' + dir + '"', 20).catch(function () { /* the folder may already be gone */ }); };
    emit("try", { id: c.id, stage: "coder", note: "The ladder did not fix it: the Coder works on it as a project (" + rel + ")" });
    return shell('mkdir -p "' + dir + '" && cd "' + dir + '" || exit 3\n' + put, 30).then(function (j) {
      if (j.code) throw new Error("the project folder could not be written (exit " + j.code + ")");
      var task = "This " + c.lang + " program does not do what it should: it must print exactly what .meridian-expected holds and exit 0." + (c.error && c.error.text ? " Now it fails with:\n" + String(c.error.text).slice(0, 800) : "") + "\nFix the program; never change .meridian-expected or .meridian-check.sh.";
      var ac = new AbortController(), tick = W.MeridianClock.every(2, function () { if (!r.on) ac.abort(); }, { name: "fixer.coder-stop", hidden: true });
      return MeridianEngines.ask("build", "project", { root: "~/" + rel, task: task, mode: "all", keep: false }, { from: "fixer", signal: ac.signal }).then(function (a) { tick.stop(); return a; }, function (e) { tick.stop(); throw e; }).then(function (a) {
        if (!r.on) throw { stopped: true };
        if (!a.output) throw new Error(a.why);
        var st = a.output;
        var read = files.map(function (f) { return 'printf "@@F %s\\n" "' + f.path + '"; [ -f "' + f.path + '" ] && printf "=%s\\n" "$(base64 -w0 "' + f.path + '")"'; }).join("\n");
        return shell('cd "' + dir + '" || exit 3\n' + read, 30).then(function (j) {
          var got = {}, cur = null;
          String(j && j.out || "").split("\n").forEach(function (l) { var m = /^@@F (.+)$/.exec(l); if (m) { cur = m[1]; return; } if (cur != null && l.charAt(0) === "=") { try { got[cur] = decodeURIComponent(escape(atob(l.slice(1).trim()))); } catch (e) { /* a bad file line is skipped */ } cur = null; } });
          var fixed = files.map(function (f) { return { path: f.path, text: got.hasOwnProperty(f.path) ? got[f.path] : f.text }; });
          var note = st && st.note ? String(st.note).slice(0, 300) : "the Coder ended";
          if (!fixed.some(function (f, i) { return f.text !== files[i].text; })) return { fix: { changed: false, by: "coder", model: "coder", note: note, steps: "Coder: no change" }, v: { pass: false, diff: "The Coder changed nothing: " + note } };
          emit("fix", { n: n, id: c.id, changed: true, note: note, by: "coder", model: "coder", diff: diffOf(c.files || [], fixed) });
          return prove(c, fixed).then(function (v) { emit("judged", { n: n, id: c.id, by: "coder", pass: !!v.pass, error: v.error || "", out: v.pass ? "" : String(v.diff || v.err || "").slice(0, 4000) }); return { fix: { changed: true, by: "coder", model: "coder", files: fixed, note: note, steps: "Coder (" + (st.endedIn || "") + ", " + st.changes + " changes)" }, v: v }; });
        });
      });
    }).catch(function (e) {
      if (e && e.stopped) return gone().then(function () { throw e; });
      var why = "The Coder could not run: " + String(e && e.message || e);
      return { fix: { changed: false, by: "coder", model: "coder", note: why, steps: "Coder: error" }, v: { pass: false, error: why, diff: why } };
    }).then(function (res) { return gone().then(function () { return res; }); });
  }

  /* ---------- the debugger's view (2.6.13) ----------
     D(f): the failed attempt runs once under the real debugger of Parallel's Debugger (meridian-debug.js: pdb, node
     inspect, lldb or gdb) to the line that matters, and the call stack and local variables there come back as text for
     the next step. The line: where the error points in the main file, else the first line the attempt changed, else the
     last line. Bash has no debugger: it gets bash -x (each command with its real values). One job; any problem means no
     view, never a failed case. The files go to ~/meridian-sandbox/dbg/<id>, removed when the job ends. */
  var HOME = "/data/data/com.termux/files/home", dbgTools = {};
  function b64(t) { return btoa(unescape(encodeURIComponent(String(t)))); }
  function mainOf(c) {
    var cmd = String((c.run && c.run.cmd) || ""), m = cmd.match(/(?:python3?|node)\s+(?:-(?:[XWr]|-require|-import)\s+\S+\s+|-[\w-]+(?:=\S+)?\s+)*(\S+\.(?:py|m?js|cjs))/), fs = c.files || [];
    if (m) return m[1];
    var src = fs.filter(function (f) { return /\.(c|cc|cpp|cxx)$/.test(f.path); });
    return src.length === 1 ? src[0].path : "";
  }
  /* a short Termux script of the feed's own (run.script) -> { out, code }; rejects when it did not run */
  function shell(cmd, seconds) { return MeridianEngines.script(cmd, seconds, { from: "fixer", quiet: true }).then(function (r) { if (!r.ok) throw new Error(r.why); return { out: r.out, code: r.code }; }); }
  function prove(c, files) { return W.MeridianRepair.check(c, files); }
  function textsFor(c, files) { return (c.files || []).map(function (f) { var g = (files || []).filter(function (x) { return x.path === f.path; })[0]; return { path: f.path, text: g ? String(g.text) : String(f.broken || "") }; }); }
  function lineFor(c, all, main, errText) {
    var D = W.MeridianDiag, L = (all.filter(function (f) { return f.path === main; })[0] || { text: "" }).text.split("\n");
    try { var at = D && D.fix && D.fix.locate ? D.fix.locate(errText, all).filter(function (x) { return x.file === main; })[0] : null; if (at && at.line >= 1 && at.line <= L.length) return at.line; } catch (e) { /* the locator may fail: the line is unknown */ }
    var b = String((c.files || []).filter(function (f) { return f.path === main; }).map(function (f) { return f.broken; })[0] || "").split("\n"), k = 0;
    while (k < L.length && k < b.length && L[k] === b[k]) k++;
    if (k < L.length && k !== b.length) return k + 1;
    for (var i = L.length; i >= 1; i--) if (L[i - 1].trim()) return i;
    return 1;
  }
  function toolFor(lang) {
    var MD = W.MeridianDebug, t = MD && MD.toolsFor(lang);
    if (!t) return Promise.resolve(null);
    if (t.debuggers.length === 1 && !t.needs.length) return Promise.resolve(t.debuggers[0]);
    if (dbgTools[lang] !== undefined) return Promise.resolve(dbgTools[lang]);
    return shell(MD.probeScript(lang), 30).then(function (r) { var p = MD.parseProbe(lang, r.out); dbgTools[lang] = p.ok ? p.tool : null; return dbgTools[lang]; }, function () { return null; });
  }
  function viewText(s, line) {
    var v = s.view, cut = function (x) { x = String(x); return x.length > 90 ? x.slice(0, 87) + "..." : x; };
    var stack = (v.stack || []).filter(function (f) { return !f.lib; }).slice(0, 6).map(function (f) { return f.func + (f.file ? " (" + String(f.file).replace(/^.*\//, "") + (f.line ? ":" + f.line : "") + ")" : ""); });
    var vars = (v.locals || []).slice(0, 30).map(function (l) { return l.name + " = " + cut(l.value); });
    if (!stack.length && !vars.length) {
      var out = String(v.output || "").trim().split("\n").slice(-6).join("\n");
      return v.status === "finished" ? "The debugger did not stop at line " + line + " of " + s.base + "; the program ran to its end." + (out ? " It printed:\n" + out : "") : "";
    }
    return MDTOOL[s.tool] + " stopped at " + s.base + ":" + (v.line || line) + (v.func ? " in " + v.func + "()" : "") + ", before that line ran.\n" +
      (vars.length ? "Variables there: " + vars.join(", ") : "No local variables there.") + (stack.length ? "\nCall stack (innermost first): " + stack.join(" < ") : "");
  }
  var MDTOOL = { pdb: "pdb", node: "node inspect", lldb: "lldb", gdb: "gdb" };
  /* what a model seat gets beside the code: the project's own facts about the error (build.look: who defines the missing name, or the
     nearest one; needs the case's folder, c.root), then what a debugger run saw. Both come without a model, and Diagnose shows them too */
  function projectSays(c, errText) {
    if (!c.root || !MeridianEngines.has("build", "look")) return Promise.resolve("");
    return MeridianEngines.ask("build", "look", { op: "error", root: c.root, error: String(errText || c.error && c.error.text || "") }, { from: "fixer" }).then(function (r) { return r.verdict === "found" && r.output.text ? "The project's own files say:\n" + r.output.text : ""; });
  }
  function debugView(c, files, errText) {
    return Promise.all([projectSays(c, errText), noBuild(c) ? "" : debugRun(c, files, errText)]).then(function (x) { return x.filter(Boolean).join("\n\n"); });
  }
  function debugRun(c, files, errText) {
    var MD = W.MeridianDebug, all = textsFor(c, files);
    if (!MeridianEngines.has("run", "script") || all.some(function (f) { return !safeCasePath(f.path); })) return Promise.resolve("");
    var id = ("v" + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6)).slice(0, 10), dir = HOME + "/meridian-sandbox/dbg/" + id;
    var put = all.map(function (f) { return 'mkdir -p "$(dirname "' + f.path + '")" && printf %s \'' + b64(f.text) + '\' | base64 -d > "' + f.path + '"'; }).join("\n");
    var head = 'DBGD="' + dir + '"; trap \'rm -rf "$DBGD"\' EXIT; mkdir -p "$DBGD" && cd "$DBGD" || exit 3\n' + put + "\n";
    if (c.lang === "bash") {
      /* only "bash FILE plain words": the case's command runs in the Sandbox; here only its trace is read, and nothing else may ride along */
      var m = String((c.run && c.run.cmd) || "").match(/^\s*(?:ba)?sh\s+(\S+)((?:[ \t]+[\w@%+=:,.\/-]+)*)\s*$/);
      var script = m ? m[1].replace(/^\.\//, "") : "";
      if (!safeCasePath(script) || !all.some(function (f) { return f.path === script; })) return Promise.resolve("");
      return shell(head + "PS4='+${LINENO}: ' timeout 30 bash -x -- '" + script + "'" + m[2] + " 2>&1 >/dev/null | tail -n 60", 60).then(function (r) {
        var t = String(r.out || "").split("\n").filter(function (l) { return /^\++(\d+: | )/.test(l); }).slice(-40);
        return t.length ? "bash -x, each command with its real values (the last " + t.length + "):\n" + t.join("\n") : "";
      }, function () { return ""; });
    }
    var main = mainOf(c); if (!MD || !main) return Promise.resolve("");
    var lang = c.lang === "cpp" || c.lang === "c" || c.lang === "javascript" || c.lang === "python" ? c.lang : MD.langOf(main);
    return toolFor(lang).then(function (tool) {
      if (!tool) return "";
      var src = (all.filter(function (f) { return f.path === main; })[0] || { text: "" }).text, line = lineFor(c, all, main, errText);
      var s = MD.createSession({ id: id, file: dir + "/" + main, lang: lang, source: src, tool: tool });
      if (!s || s.error) return "";
      var a = MD.snapshotScript(s, line, { secs: 40 }); if (!a || a.error) return "";
      return shell(head + a.script, 120).then(function (r) {
        try { MD.readAnswer(s, r.out); MD.readSession(s, r.out); } catch (e) { return ""; }
        return viewText(s, line);
      }, function () { return ""; });
    }).catch(function () { return ""; });
  }

  /* ---------- the models' part of the ladder (2.6.31) ----------
       f_k   = F(x, e, D(x), T)      seat 1, the fixer, with the templates: up to WIDE small patches   V(f_k) = 1 -> fixed
       h     = H(x, e, T, D(f*))     seat 2, the helper: the problem seen anew                         V(h) = 1   -> fixed
       j     = J(x, e, T, D(h*))     seat 3, the judge                                                  V(j) = 1   -> fixed, else not fixed
     x the program, e its error, V the Sandbox verdict, D(x) the debugger's view of the program (taken before any model,
     see afterTemplates), T every distinct failed attempt so far plus Core's lessons, f* / h* the last failed attempt.
     Only the seats Chat has a model for run, in order; an empty seat is skipped. Each seat is loaded on its own
     (MeridianDiag.fix.line), stopping the others first only when memory is short. A seat that cannot load is skipped with
     its reason in the steps. Resolves { fix, v } with v the verdict of the last verify; fix.steps says what each step did. */
  /* 2.6.21: one case at a time with the models. Templates run in up to 3 workers, but each llama-server answers one
     request at a time: three cases with three candidates each queued nine requests on model 1 and every one ran out of
     time while it waited. Now the next case waits its turn here, and its deadline starts when its own request starts.
     2.6.31: when no case is waiting any more, line 1 is put back in memory if the ladder moved past it (Chat uses it). */
  var modelQ = Promise.resolve(), modelWait = 0;
  function withModels(r, c, fn) {
    if (modelWait++) emit("try", { id: c.id, stage: "wait", note: "Templates did not fix it: waiting for the models (another case is with them)" });
    var turn = modelQ.then(function () {
      if (!r.on) throw { stopped: true };
      return fn();
    });
    var after = function () { if (--modelWait) return; var D = W.MeridianDiag; if (D && D.fix && D.fix.lineDone) return D.fix.lineDone().then(function (x) { if (!x.ok) emit("try", { id: c.id, stage: "line", note: "Line 1 could not be put back: " + x.why }); }); };
    modelQ = turn.then(after, after).then(function () { }, function () { });
    return turn;
  }
  /* CASE_MS (2.6.33): the models' whole time for one case, every seat together. Cases with the models go one at a time
     (withModels), so a case without a limit held every other case back; a request never runs past it (p.deadline), and
     a seat that would start after it is skipped with that reason. IDLE: seat 1 stops after this many replies in a row that
     changed nothing (no block, the program back unchanged, a repeat); more of them only cost minutes. */
  /* ---------- 3.0.00: the Technician's switch, the Core Reasoner and the learned ladder ---------- */
  function helperOn() { try { return !W.MeridianMind || !MeridianMind.helperOn || MeridianMind.helperOn("parallel"); } catch (e) { return true; } }
  /* the failure family: the language and the kind of error (TypeError, segmentation fault...), never the generator's own labels */
  function familyOf(c) {
    var t = String((c.error && c.error.text) || "");
    var m = t.match(/\b([A-Z][A-Za-z]*(?:Error|Exception))\b/) || t.match(/(segmentation fault|undefined reference|syntax error|timed? ?out)/i);
    return c.lang + ":" + (m ? m[1].toLowerCase().replace(/\s+/g, "-") : c.error && c.error.phase === "build" ? "build" : "wrong-output");
  }
  function reasonFor(c, t, errText) {
    var MM = W.MeridianMind; if (!MM || typeof MM.reason !== "function") return null;
    var locs = [];
    try { var D = W.MeridianDiag; locs = D && D.fix && D.fix.locate ? D.fix.locate(errText, textsFor(c, null)) || [] : []; } catch (e) { locs = []; }
    var places = locs.slice(0, 8).map(function (x) { return x.file + ":" + x.line; });
    var attempts = t && t.best && t.best.chain ? [{ id: "templates " + t.best.chain.join("+"), edits: t.best.chain, progress: 0.5 }] : [];
    var res = null;
    try { res = MM.reason({ family: familyOf(c), text: (signature(c) + " " + errText.slice(-600)).slice(0, 2000), conflicts: places.length ? [places] : [],
      checks: places.map(function (k) { return { id: "debugger at " + k, component: k, cost: 1 }; }), attempts: attempts }); } catch (e) { res = null; }
    return res && res.ok ? res : null;
  }
  function reasonText(rs) {
    if (!rs) return "";
    if (rs.off) return "Core's Reasoner is switched off.";
    var lines = (rs.top || []).map(function (h, i) { return (i + 1) + ". " + Math.round(h.p * 100) + "% " + h.why + (h.check ? " (check: " + h.check + ")" : ""); });
    return lines.length ? "Core Reasoner (" + rs.status + "):\n" + lines.join("\n") + (rs.next ? "\nCheck first: " + rs.next.id : "") : "";
  }
  var LINE = { fixer: 1, helper: 2, judge: 3 }, REFINE = 3, REFINE_RUNS = 8, CASE_MS = 240000, SEAT_MIN_MS = 30000, IDLE = 2;
  /* what a failed run says: "build", "timeout", "crash" or "output" (Core's lesson outcomes) */
  function outcomeOf(v) { return v.phase === "build" ? "build" : v.timedOut ? "timeout" : v.exit !== 0 ? "crash" : "output"; }
  /* the program does not build (the build step failed) or does not parse (MeridianRepair's syntax class): nothing to run
     under a debugger, and the compiler's or parser's message already says where */
  function noBuild(c) {
    var e = c.error || {}, MR = W.MeridianRepair;
    return e.phase === "build" || !!(MR && MR.errClass && MR.errClass(e) === "syntax");
  }
  function seats() { var D = W.MeridianDiag; return D && D.fix && D.fix.roles ? D.fix.roles() : { fixer: false, helper: false, judge: false }; }
  function modelFix(r, n, c, lessons, view0, helperOff) {
    var D = W.MeridianDiag, MR = W.MeridianRepair, hist = [], steps = [], keys = {}, repeats = 0, R = seats(), seen = {};
    var compiled = !noBuild(c), deadline = Date.now() + CASE_MS;
    var late = function () { return Date.now() > deadline - SEAT_MIN_MS; };
    var outOfTime = "the models' " + Math.round(CASE_MS / 60000) + " minutes for this case ran out";
    /* 3.0.00: the owner's opt-in training trace gets the Sandbox's verdict for each model attempt (meridian-trace.js) */
    var trace = function (fx, v, by) { try { if (!c.benchmark && W.MeridianTrace && fx && fx.trace) W.MeridianTrace.record(c, fx, v, by, why(fx, v)); } catch (e) { /* the trace may not be kept: the verdict stands */ } };
    /* every verdict on a model's patch also teaches how to ask this model (MeridianDiag.fix.modelIntelligence.wayOutcome) */
    var tryOne = function (fx, by, view) {
      return runOne(fx, by, view).then(function (v) { try { W.MeridianDiag.fix.modelIntelligence.wayOutcome(fx, v); } catch (e) { /* no model part here: templates only */ } return v; });
    };
    var runOne = function (fx, by, view) {
      fx = fx || {};
      fx.by = by;
      emit("fix", { n: n, id: c.id, changed: !!fx.changed, note: fx.note, slice: fx.slice, model: fx.model, by: by, cards: fx.cards, diff: fx.changed && Array.isArray(fx.files) ? diffOf(c.asGiven || c.files || [], fx.files) : "" });
      var word = function (v) { emit("judged", { n: n, id: c.id, by: by, pass: !!v.pass, error: v.error || "", out: v.pass ? "" : String(v.diff || v.err || "").slice(0, 4000) }); };
      if (fx.repeat) repeats++;
      if (!fx.changed) { var nv = { pass: false, diff: "No fix: " + (fx.note || "Diagnose changed nothing."), skipped: true }; trace(fx, nv, by); return Promise.resolve(nv); }
      /* A repair response is not a fix until it supplies a non-empty files array. Fail closed instead of crashing AutoFeed. */
      if (!Array.isArray(fx.files) || !fx.files.length) {
        var invalid = { pass: false, skipped: true, diff: "Invalid repair result: missing files array." };
        emit("error", { n: n, id: c.id, stage: "fix", message: "Repair returned changed=true without a non-empty files array; ignored." }); word({ error: "the repair result has no files" }); trace(fx, invalid, by); return Promise.resolve(invalid);
      }
      if (c.locked && c.locked.length && fx.files.some(function (f) { var o = (c.files || []).filter(function (x) { return x.path === f.path; })[0]; return c.locked.indexOf(f.path) >= 0 && o && String(o.broken) !== String(f.text); })) {
        var lk = { pass: false, skipped: true, diff: "The reply changed a locked file (a locked test); it is not run." }; word({ error: "it changed a locked test, so it was not run" }); trace(fx, lk, by); return Promise.resolve(lk);
      }
      if (!r.on) return Promise.reject({ stopped: true });
      return prove(c, fx.files).then(function (v) {
        word(v); trace(fx, v, by);
        /* the seat's own verdict: it passed once, or every patch of it that really ran failed */
        if (!v.error) seen[by] = { pass: !!(v.pass || (seen[by] && seen[by].pass)), cards: fx.cards || [] };
        if (!v.error && !v.pass) {
          var ch = MR && MR.change ? MR.change(c.files, fx.files) : null, k = ch ? MR.changeKey(ch.wrong, ch.fixed) : "";
          if (k && !keys[k]) {
            keys[k] = 1;
            hist.push({ by: "line " + LINE[by] + " (" + (fx.model || by) + ")", files: fx.files, error: v.diff || v.err || "" });
            lesson(c, ch, v, fx, view);
          }
        }
        return v;
      });
    };
    var why = function (fx, v) {   /* 2.6.22: why a step failed, so the counters can be read */
      if (v.pass) return "";
      if (v.error) return " (Sandbox error)";
      if (v.skipped) return fx.repeat ? " (repeated a failed change)" : /in time|timeout/i.test(String(fx.note || "")) ? " (no answer in time)" : " (no change)";
      if (v.timedOut) return " (program too slow)";
      if (v.phase === "build") return " (does not build)";
      if (v.exit !== 0 && String(v.err || "").trim()) { var l = String(v.err).trim().split("\n").pop().trim(); return " (crashes: " + (l.length > 70 ? l.slice(0, 67) + "..." : l) + ")"; }
      return " (wrong output)";
    };
    var done = function (fx, v, word, tries) {
      steps.push(word + (fx && fx.pattern ? " + template " + fx.pattern : "") + (tries > 1 ? " ×" + tries : "") + (v.pass ? " ✓" : " ✗" + why(fx, v)));
      /* Calibration learns only from the Sandbox verdict, never from the model's confidence or its own claims. */
      try {
        var D = W.MeridianDiag, MI = D && D.fix && D.fix.modelIntelligence;
        if (!c.benchmark && MI && typeof MI.recordOutcome === "function" && fx && fx.changed && fx.model && !fx.pattern && v && !v.error && !v.skipped) {
          /* Only a real Sandbox execution of a model-produced candidate counts. Missing answers, template-only
             repairs, repeated patches and Sandbox infrastructure errors must not train model calibration. */
          var role = word === "1" ? "fixer" : word === "2" ? "helper" : word === "3" ? "judge" : String(word || "fixer");
          MI.recordOutcome({ role: role, model: fx.model, passed: v.pass === true, changed: true, tries: tries || 1 });
          /* and the Models engine: which running model gets the next job like this one */
          if (fx.route) MeridianEngines.ask("models", "outcome", { route: fx.route, pass: v.pass === true, evidence: "the Sandbox ran the patch: " + (v.pass ? "passed" : "failed") }, { from: "fixer" });
        }
      } catch (e) { /* advisory metrics must never interrupt a verified repair */ }
      fx.steps = steps.join(" · ") + (repeats ? " · " + repeats + " repeat" + (repeats > 1 ? "s" : "") + " not run" : ""); return { fix: fx, v: v };
    };
    var skipped = function (prev, word, reason) {
      steps.push(word + " skipped (" + reason + ")"); emit("try", { id: c.id, stage: "line", note: word + " is skipped: " + reason });
      if (prev) { prev.fix.steps = steps.join(" · "); return prev; }
      var none = { changed: false, note: "No model could try it: " + reason, steps: steps.join(" · ") };
      return { fix: none, v: { pass: false, diff: "Not fixed: " + reason, skipped: true } };
    };
    /* load one line, with what it means for memory in the status line */
    var load = function (role) {
      var k = LINE[role];
      emit("try", { id: c.id, stage: "line", line: k, note: "Loading model seat " + k + " (other seats are stopped first only when memory is short)" });
      return D.fix && D.fix.line ? D.fix.line(role) : Promise.resolve({ ok: true });
    };
    /* the debugger's view of a failed attempt (the original program's view, view0, came before any model) */
    var look = function (files, errText, stage) {
      if (!compiled || !files) return Promise.resolve(files ? "" : view0);
      emit("try", { id: c.id, stage: stage, note: "The debugger runs the best failed attempt and reads the real values where it fails" });
      return debugView(c, files, errText).then(function (view) { emit("trace", { n: n, id: c.id, lines: view ? view.split("\n").length : 0, stage: stage, view: view }); return view || view0; });
    };
    /* seat 2 or 3: one patch, with every attempt that failed before and the debugger's view of the last one */
    var seat = function (role, prev) {
      if (!r.on) return Promise.reject({ stopped: true });
      var word = String(LINE[role]), last = hist[hist.length - 1];
      if (late()) return Promise.resolve(skipped(prev, word, outOfTime));
      return load(role).then(function (w) {
        if (!w.ok) return skipped(prev, word, w.why);
        return look(last ? last.files : null, last ? last.error : "", role).then(function (view) {
          emit("try", { id: c.id, stage: role, note: "Model seat " + LINE[role] + " tries, knowing the " + hist.length + " failed attempt" + (hist.length === 1 ? "" : "s") + " before it" });
          return D.fixCase(c, { role: role, history: hist, lessons: lessons, debug: view, deadline: deadline, editable: c.editable, careerContext: c.careerContext, benchmark: !!c.benchmark }).then(function (fx) {
            if (view) fx.note = (fx.note || "") + " Seat " + word + " had the debugger's view.";
            return tryOne(fx, role, view).then(function (v) { return done(fx, v, word); });
          });
        });
      });
    };
    /* seat 1: up to WIDE small patches (one line or one expression each, rising temperature), each checked by the Sandbox
       as it arrives, stopping at the first pass; the templates refine each failed one (see refine) */
    var seatOne = function (prev) {
      if (late()) return Promise.resolve(skipped(prev, "1", outOfTime));
      return load("fixer").then(function (w) {
        if (!w.ok) return skipped(prev, "1", w.why);
        emit("try", { id: c.id, stage: "fixer", note: "Model seat 1 tries up to " + WIDE + " small fixes with the templates, each checked in the Sandbox" });
        var win = null, lastFx = null, lastV = null, tried = 0, refined = 0, idle = 0;
        var each = function (fx) {
          tried++;
          return tryOne(fx, "fixer", view0).then(function (v) {
            lastFx = fx; lastV = v;
            if (v.pass || v.error) { win = { fx: fx, v: v }; return true; }
            if (!r.on || late()) return true;
            idle = fx.changed ? 0 : idle + 1;
            if (idle >= IDLE || (!fx.changed && /in time|stopped before it finished/i.test(String(fx.note || "")))) return true;
            if (!fx.changed || v.skipped || refined >= REFINE) return false;
            refined++;
            return refine(fx, v).then(function (x) { if (x) { win = x; seen.fixer.pass = true; return true; } return !r.on; });
          });
        };
        return D.fixCandidates(c, WIDE, { wide: true, minimal: true, maxLines: 3, history: hist, lessons: lessons, debug: view0, deadline: deadline, onEach: each, careerContext: c.careerContext, benchmark: !!c.benchmark }).then(function () {
          if (win) return done(win.fx, win.v, "1", tried);
          if (lastFx) return done(lastFx, lastV, "1", tried);
          var none = { changed: false, note: "Model seat 1 gave no small fix." };
          return tryOne(none, "fixer").then(function (v) { return done(none, v, "1", 0); });
        });
      });
    };
    /* The model's patch shows the place and the kind of change; the templates finish it from there (its new error
       localizes them): a patch that fixed the call but left an off-by-one, or one fault of two, is completed instead of
       thrown away. REFINE patches, REFINE_RUNS runs each. */
    var refine = function (fx, v) {
      var M = W.MeridianRepair; if (!M || typeof M.repair !== "function") return Promise.resolve(null);
      var byPath = {}; (Array.isArray(fx.files) ? fx.files : []).forEach(function (f) { if (f && f.path != null) byPath[f.path] = f.text; });
      var mc = Object.assign({}, c, { files: c.files.map(function (f) { return Object.assign({}, f, { broken: byPath.hasOwnProperty(f.path) ? byPath[f.path] : f.broken }); }),
                                      error: Object.assign({ tool: "diff", exit: v.exit, text: v.diff || v.err || "" }, v.phase === "build" ? { phase: "build" } : {}) });
      emit("try", { id: c.id, stage: "fixer", note: "The templates refine model seat 1's patch" });
      return Promise.resolve(M.repair(mc, { budget: REFINE_RUNS, lessons: lessons, locked: c.locked, stop: function () { return !r.on; } })).then(function (res) {
        if (!res || !res.ok) return null;
        var both = Object.assign({}, fx, { files: res.files, by: "fixer", pattern: res.pattern, note: (fx.note || "") + " The templates finished it: " + res.desc + "." });
        emit("fix", { n: n, id: c.id, changed: true, note: both.note, by: "template", pattern: res.pattern, judged: true, diff: diffOf(c.asGiven || c.files || [], res.files || []) });
        return { fx: both, v: { pass: true, diff: "", ms: res.ms } };   /* repair() returns only what the Sandbox passed */
      }, function () { return null; });
    };
    /* the seats; an empty seat is not there, and nothing stands in for it. Their order, and which one is not worth its time, is
       learned per kind of failure (MeridianDiag.fix.modelIntelligence.seatOrder); with Parallel's helper off, and in a
       benchmark, it stays as it is */
    var have = ["fixer", "helper", "judge"].filter(function (role) { return R[role]; }), MI = D.fix && D.fix.modelIntelligence, learn = !!MI && !helperOff && !c.benchmark;
    return (learn ? MI.seatOrder(familyOf(c), have) : Promise.resolve({ order: have, skip: {} })).then(function (o) {
      return o.order.reduce(function (pr, role) {
        return pr.then(function (res) {
          if (res && (res.v.pass || res.v.error)) return res;
          if (o.skip[role]) return skipped(res, String(LINE[role]), o.skip[role]);
          return (role === "fixer" ? seatOne(res) : seat(role, res)).then(function (x) {
            var s = seen[role]; if (!s || c.benchmark || !MI) return x;   /* nothing of it ran in the Sandbox: nothing is known */
            if (learn) MI.seatOutcome(o.key, role, s.pass);
            MI.cardsOutcome(s.cards, c.lang, s.pass);
            return x;
          });
        });
      }, Promise.resolve(null));
    });
  }
  /* Core's lesson for one failed model attempt on a generated case: the change, how it failed, and the debugger's view.
     Core keeps it unless a proven fix of the same change exists, and drops it when such a fix arrives. Your own code
     gives none (it is not stored anywhere). */
  function lesson(c, ch, v, fx, view) {
    if (c.own || c.benchmark || !ch) return;
    keepIt({ lesson: { tier: "failed", lang: c.lang, error: { signature: signature(c), text: String((c.error && c.error.text) || "").slice(0, 2000) },
      wrong: ch.wrong, tried: ch.fixed, file: ch.file, line: ch.line, lines: ch.lines, outcome: outcomeOf(v), by: String(fx.model || fx.by || "model").slice(0, 64),
      view: String(view || "").slice(0, 2000), source: "generator", app: "parallel", case: c.id, at: new Date().toISOString() } });
  }
  /* Core's knowledge for this error, through the Knowledge engine: whole proven fixes (replayed by the templates) and lessons
     (never tried again) */
  function knowledge(c) {
    return MeridianEngines.ask("knowledge", "find", { proven: { lang: c.lang, error: { text: c.error && c.error.text, signature: signature(c) }, cards: 12, lessons: 20 } }, { from: "fixer" })
      .then(function (r) { return { cards: r.output && r.output.fixes || [], lessons: r.output && r.output.lessons || [] }; });
  }
  /* Fix templates (meridian-repair.js): resolves { fix, tries, best, lessons }; fix is set only when a candidate passed
     verify, else the models get the case. A missing module or a Sandbox error is not a verdict: the models still get
     their turn. */
  function templates(r, n, c) {
    var M = W.MeridianRepair;
    return knowledge(c).then(function (k) {
      if (!M || typeof M.repair !== "function") return { fix: null, tries: 0, lessons: k.lessons };
      /* 2.6.26: Core's proven cards for this kind of error go with the templates (replayed first, and they seed the ranking) */
      var o = { cards: k.cards, lessons: k.lessons, locked: c.locked, stop: function () { return !r.on; }, onTry: function (t) { emit("try", Object.assign({ id: c.id }, t, { cycle: n })); }, onStep: function (d) { emit("duel", { id: c.id, duel: d, note: duelSays(d) }); } };
      /* work for the owner is fought over by two circles (meridian-duel.js); a practice case, whose right answer is known, needs one */
      return Promise.resolve(r.own && typeof M.duel === "function" ? M.duel(c, o) : M.repair(c, o)).then(function (res) {
        if (!res || !res.ok) { if (res && res.error) emit("error", { n: n, id: c.id, stage: "repair", message: res.error }); return { fix: null, tries: res && res.tries || 0, best: res && res.best || null, lessons: k.lessons }; }
        if (!Array.isArray(res.files) || !res.files.length) { emit("error", { n: n, id: c.id, stage: "repair", message: "Template repair reported success but returned no files array; ignored." }); return { fix: null, tries: res.tries || 0, best: res.best || null, lessons: k.lessons }; }
        return { tries: res.tries, lessons: k.lessons, fix: { files: res.files, changed: true, duel: res.sure ? { sure: res.sure, why: res.why, rounds: res.rounds, ask: res.ask, by: res.by, desc: res.desc, tries: res.tries, ms: res.ms } : null, by: "template", pattern: res.pattern, model: "", tries: res.tries,
                 note: "Fix template " + res.pattern + ": " + res.desc + " (" + res.tries + " Sandbox runs).",
                 verdict: { pass: true, diff: "", ms: res.ms } } };   /* repair() returns only what the Sandbox passed */
      }, function (e) { emit("error", { n: n, id: c.id, stage: "repair", message: String(e && e.message || e) }); return { fix: null, tries: 0, lessons: k.lessons }; });
    });
  }
  function duelSays(d) {
    var who = d.circle === "reader" ? "The reader" : "The prober";
    return d.at === "claim" ? who + " has a repair: " + d.desc : d.at === "nothing" ? who + " found nothing more" : d.at === "refuted" ? who + "'s repair is out: " + d.why : d.at === "fight" ? "Both repairs get inputs neither has seen"
      : d.at === "round" ? "Round " + d.n + ": " + d.why : d.at === "fell" ? who + " fell over" + (d.again ? " and is started again" : "; the other one goes on alone") : String(d.why || "");
  }
  /* after the templates: their pass, or the models (one case at a time). When the templates got really further (one of
     two faults fixed, see MeridianRepair's progress), the models get that program and its error, not the original. */
  function afterTemplates(r, n, c, t) {
    if (t.fix) { emit("fix", { n: n, id: c.id, changed: true, note: t.fix.note, by: "template", pattern: t.fix.pattern, tries: t.fix.tries, judged: true, diff: diffOf(c.files || [], t.fix.files || []) }); return Promise.resolve({ fix: t.fix, v: t.fix.verdict }); }
    if (!r.on) return Promise.reject({ stopped: true });
    var part = t.best, mc = c;
    if (part && Array.isArray(part.files) && part.files.length && part.error) {
      var byPath = {}; part.files.forEach(function (f) { if (f && f.path != null) byPath[f.path] = f.text; });
      mc = Object.assign({}, c, { asGiven: c.files, error: part.error, files: c.files.map(function (f) { return Object.assign({}, f, { broken: byPath.hasOwnProperty(f.path) ? byPath[f.path] : f.broken }); }) });
      emit("try", { id: c.id, stage: "part", note: "Templates fixed part of it (" + part.chain.join(" + ") + "): the models get the rest" });
    }
    var pre = t.off ? "Parallel's helper off" : "templates ✗" + (part && part.chain ? " (part: " + part.chain.join("+") + ")" : "");
    /* the debugger is a tool of its own: it runs whether models exist or not, and what it found is shown */
    var errText = String((mc.error && mc.error.text) || "");
    var dbg = t.off ? Promise.resolve("") : noBuild(mc) ? (emit("try", { id: c.id, stage: "debugger", note: "The program does not build: no debugger run; the compiler's message is the finding, with what the project's files say" }), debugView(mc, null, errText))
      : (emit("try", { id: c.id, stage: "debugger", note: "The debugger runs the program and reads the real values where it fails" }), debugView(mc, null, errText));
    return dbg.then(function (view) {
      emit("trace", { n: n, id: c.id, lines: view ? view.split("\n").length : 0, stage: "debugger", view: view });
      if (!t.off) pre += " · debugger " + (noBuild(mc) ? "skipped (does not build)" : view ? "ran" : "found nothing");
      /* 3.0.00: the Core Reasoner, no model: the three likeliest causes and the check that tells them apart. The models get it
         with the debugger's view; a case nobody fixes ends with it instead of a bare "Not fixed" */
      var rs = t.off ? null : reasonFor(mc, t, errText), rt = reasonText(rs);
      if (rs) { pre += rs.off ? " · Reasoner off" : " · Reasoner " + rs.status; emit("try", { id: c.id, stage: "reasoner", note: rt || "The Reasoner had nothing to add" }); }
      var learnRs = function (v) { if (!c.benchmark && rs && !rs.off && rs.top && rs.top.length && v && !v.error && !v.skipped) {
        /* what is learned from a verdict never takes the verdict away */
        try { if (W.MeridianMind && typeof W.MeridianMind.reasonLearn === "function") Promise.resolve(W.MeridianMind.reasonLearn({ family: familyOf(mc), strategy: rs.top[0].strategy, ok: !!v.pass, evidence: "sandbox" })).then(null, function () { }); } catch (e) { /* a lesson must not take the verdict away */ }
      } };
      var R = seats();
      if (!R.fixer && !R.helper && !R.judge) {
        var finding = view || (noBuild(mc) ? errText.split("\n").filter(function (l) { return l.trim(); }).slice(-3).join("\n") : "");
        var D0 = W.MeridianDiag, cause = t.off ? "Parallel's helper is off" : (D0 && D0.fix && D0.fix.seatsWhy ? D0.fix.seatsWhy() : "") || "no model is reachable";
        var none = { changed: false, by: "template", note: "No model could try it: " + cause + ". The templates and the debugger did not fix it alone.", steps: pre + " · no model (" + cause + ")" };
        return { fix: none, v: { pass: false, skipped: true, diff: "Not fixed. " + none.note + (finding ? "\nWhat the debugger found:\n" + finding : "") + (rt ? "\n" + rt : "") } };
      }
      return withModels(r, c, function () { return modelFix(r, n, mc, t.lessons, rt ? (view ? view + "\n\n" : "") + rt : view, t.off); }).then(function (m) {
        if (m.fix) m.fix.steps = pre + " · " + (m.fix.steps || "");
        learnRs(m.v);
        if (m.v && !m.v.pass && !m.v.error && rt) m.v.diff = (m.v.diff || "Not fixed.") + "\n" + rt;
        return m;
      });
    });
  }
  /* 3.0.00: the Caretaker's moment (tlm.care): the next case waits while a game is in front or the phone is busy or hot,
     and starts by itself when that passes (Stop still ends the run at once) */
  function careBusy() { try { var e = W.MeridianBus && MeridianBus.read("tlm.care"), d = e && e.data; return !!d && (d.focus === "gaming" || Number(d.load) >= 0.8); } catch (x) { return false; } }
  function careWait(r) {
    if (!r.on || !careBusy()) return Promise.resolve();
    emit("try", { stage: "wait", note: "Waiting: the Caretaker says the phone is busy (a game, or heat); the next case starts when that passes" });
    return sleep(60000, r).then(function () { return careWait(r); });
  }
  function worker(r) {
    if (!r.on || (r.opts.cycles > 0 && r.started >= r.opts.cycles)) return Promise.resolve();
    var n = ++r.started;
    return cycle(r, n).then(function () {
      r.done++;
      if (!r.on || (r.opts.cycles > 0 && r.started >= r.opts.cycles)) return;
      return sleep(Math.max(r.opts.intervalS * 1000, r.rest || 0), r).then(function () { return careWait(r); }).then(function () { return worker(r); });
    });
  }

  /* ---------- public ---------- */
  function missing() {
    var m = [];
    if (!W.MeridianGen || typeof W.MeridianGen.make !== "function") m.push("MeridianGen (meridian-gen.js)");
    if (!W.MeridianDiag || typeof W.MeridianDiag.fixCase !== "function") m.push("MeridianDiag.fixCase (meridian-diag-fix.js)");
    if (!MeridianEngines.has("run", "code")) m.push("the Sandbox (meridian-sandbox.js)");
    return m;
  }
  function start(opts) {
    if (run && run.on) return status();
    var miss = missing();
    if (miss.length) { emit("error", { stage: "start", message: "Not loaded: " + miss.join(", ") + "." }); emit("idle", { reason: "missing" }); return status(); }
    opts = opts || {};
    var langs = Array.isArray(opts.langs) && opts.langs.length ? opts.langs.slice() : (W.MeridianGen.langs ? W.MeridianGen.langs() : []);
    if (!langs.length) { emit("error", { stage: "start", message: "No language to generate." }); emit("idle", { reason: "nolang" }); return status(); }
    var size = Array.isArray(opts.size) ? opts.size.filter(function (s) { return SIZES.indexOf(Number(s)) >= 0; }).map(Number) : SIZES.indexOf(Number(opts.size)) >= 0 ? Number(opts.size) : 100;
    if (Array.isArray(size) && !size.length) size = 100;
    var o = { langs: langs, size: size, files: Math.max(1, Math.min(3, Number(opts.files) || 1)), faults: Math.max(1, Math.min(3, Number(opts.faults) || 1)),
              intervalS: Math.max(0, Number(opts.intervalS) >= 0 ? Number(opts.intervalS) : 30), cycles: Math.max(0, Math.floor(Number(opts.cycles) || 0)), coder: !!opts.coder };
    nativeRun(true);
    var r = run = { on: true, opts: o, started: 0, done: 0, wake: [], since: Date.now() };
    var lim = W.MeridianJobs && !W.MeridianJobs.available() ? 1 : WORKERS, k = Math.max(1, Math.min(lim, o.cycles || WORKERS)), ws = [];   /* without Core Termux runs one job at a time */
    for (var i = 0; i < k; i++) ws.push(worker(r));
    Promise.all(ws).then(function () { if (run === r) { r.on = false; nativeRun(false); } emit("idle", { reason: r.stopped ? "stopped" : r.nolang ? "nolang" : "finished", cycles: r.done }); }, function (e) {
      if (run === r) { r.on = false; nativeRun(false); }
      emit("error", { stage: "worker", message: String(e && e.message || e || "AutoFeed worker failed") });
      emit("idle", { reason: r.stopped ? "stopped" : "error", cycles: r.done });
    });
    return status();
  }
  /* Parallel without Core runs the Sandbox through its own Termux bridge, which asks before every job. When the owner
     starts the feed, Parallel's native layer asks once whether its fixed Sandbox job shapes may run without a tap (at most
     10 hours); stopping ends that grant. With Core, Core's own job path runs them and nothing is asked here.
     (front/shell NativeConfirm.beginRun; docs/history/reviews/APPS-REVIEW.md) */
  function nativeRun(on) {
    try {
      var P = W.MeridianPhone, core = W.MeridianWork && typeof MeridianWork.available === "function" && String(MeridianWork.available()) === "1";
      if (!P || core) return;
      if (on && typeof P.beginRun === "function") P.beginRun();
      else if (!on && typeof P.endRun === "function") P.endRun();
    } catch (e) { /* the one-tap grant may fail: the feed still runs */ }
  }
  function stop() {
    if (!run || !run.on) return status();
    run.on = false; run.stopped = true; nativeRun(false);
    run.wake.splice(0).forEach(function (f) { f(); });   /* a waiting worker ends now; a running cycle ends after its current step */
    return status();
  }
  function status() {
    var s = load();
    return { running: !!(run && run.on), started: run ? run.started : 0, done: run ? run.done : 0, since: run ? run.since : null, opts: run ? run.opts : null,
             counters: { cases: s.cases, fixed: s.fixed, byTemplate: s.byTemplate, byModel: s.byModel, byFixer: s.byFixer || 0, byHelper: s.byHelper || 0, byJudge: s.byJudge || 0, byCoder: s.byCoder || 0, failed: s.failed, errors: s.errors, byLang: s.byLang }, failures: s.failures.slice(0, 10) };
  }

  /* ---------- your own code (2.6.30) ----------
     Code pasted in Diagnose goes the way a generated case goes: one real Sandbox run as it is, then the fix templates,
     then the models (the same ladder, one case at a time with them), and every fix is checked by the Sandbox (run.code):
     it passes only when a real run prints exactly the expected output and exits with 0. Without an expected output the
     code runs once and the run is shown: nothing can be proven then. Your code is not counted in the generator's
     counters, not kept in proven/ and not made into a card (there is no clean copy of it to keep).
     runOwn({ lang, code, expect, maxLines }, onStep) -> Promise<{ pass, already, ranOnly, first, verdict, fix, stopped }>
     onStep gets the same step objects the generator's listeners get ("try", "fix", "trace", "error", "verdict"). */
  var OWN = {   /* one file, its build and its run, for every language the Sandbox knows; the first four are the generator's own */
    python: { path: "main.py", build: "", cmd: "python3 main.py", tool: "python3", memMB: 512 },
    javascript: { path: "main.js", build: "", cmd: "node main.js", tool: "node", memMB: 1024 },
    c: { path: "main.c", build: "clang -std=c11 -O0 -o app main.c -lm", cmd: "./app", tool: "app", buildTool: "clang", memMB: 1024 },
    cpp: { path: "main.cpp", build: "clang++ -std=c++17 -O0 -o app main.cpp", cmd: "./app", tool: "app", buildTool: "clang++", memMB: 1536 },
    java: { path: "Main.java", build: "javac Main.java", cmd: "java Main", tool: "java", buildTool: "javac", memMB: 1024 },
    kotlin: { path: "main.kt", build: "kotlinc main.kt -include-runtime -d app.jar", cmd: "java -jar app.jar", tool: "java", buildTool: "kotlinc", memMB: 2048 },
    rust: { path: "main.rs", build: "rustc -o app main.rs", cmd: "./app", tool: "app", buildTool: "rustc", memMB: 1536 },
    go: { path: "main.go", build: "go build -o app main.go", cmd: "./app", tool: "app", buildTool: "go", memMB: 1024 },
    typescript: { path: "main.ts", build: "tsc --strict --target es2020 --module commonjs main.ts", cmd: "node main.js", tool: "node", buildTool: "tsc", memMB: 1024 },
    bash: { path: "main.sh", build: "", cmd: "bash main.sh", tool: "bash", memMB: 512 },
    ruby: { path: "main.rb", build: "", cmd: "ruby main.rb", tool: "ruby", memMB: 512 }
  };
  var own = null, ownFn = null;
  /* the first run's real result in the generator's error shape (meridian-gen.js errorOf) */
  function ownError(o, v, want) {
    var a = want.split("\n"), b = String(v.out || "").split("\n"), i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    var diff = "stdout differs from the expected output at line " + (i + 1) + "\nexpected: " + (a[i] === undefined ? "(end of output)" : a[i]) +
      "\ngot:      " + (b[i] === undefined ? "(end of output)" : b[i]);
    var tool = v.phase === "build" ? o.buildTool : o.tool;
    if (v.timedOut) return { tool: tool, exit: v.exit, text: ("timed out\n" + (v.err || "")).slice(-4000) };
    if (v.phase === "build") return { tool: tool, exit: v.exit, phase: "build", text: ((v.err || "") + (v.out || "")).slice(-4000) };
    if (v.exit === 0) return { tool: "diff", exit: 0, text: "exit 0, but " + diff };
    if (v.err && String(v.err).trim()) return { tool: tool, exit: v.exit, text: String(v.err).slice(-4000) };
    return { tool: tool, exit: v.exit, text: ("exit " + v.exit + ", " + diff + "\n--- stdout (end) ---\n" + String(v.out || "").slice(-3000)) };
  }
  function runOwn(spec, onStep) {
    spec = spec || {};
    var o = OWN[spec.lang];
    if (own && own.on) return Promise.reject(new Error("Your code is already in the Sandbox. Stop it first."));
    if (!MeridianEngines.has("run", "code")) return Promise.reject(new Error("The Sandbox is not in this app."));
    if (!o) return Promise.reject(new Error("The Sandbox cannot run this language from one file."));
    var code = String(spec.code == null ? "" : spec.code).replace(/\r\n?/g, "\n");
    if (!code.trim()) return Promise.reject(new Error("Paste the code first."));
    if (!/\n$/.test(code)) code += "\n";
    var lines = code.split("\n").length - 1, cap = Math.max(1, Math.min(5000, Number(spec.maxLines) || 5000));
    if (lines > cap) return Promise.reject(new Error("This code has " + lines + " lines; the Sandbox takes up to " + cap + " here."));
    /* the expected output as print() writes it: the same text, ending with one line break */
    var given = spec.expect != null && String(spec.expect).trim() !== "";
    var want = given ? String(spec.expect).replace(/\r\n?/g, "\n").replace(/\n+$/, "") + "\n" : "";
    var r = own = { on: true, wake: [], opts: { intervalS: 0, cycles: 1 }, own: true };
    ownFn = typeof onStep === "function" ? onStep : function () { };
    var c = { id: "own-" + spec.lang + "-" + Date.now().toString(36), lang: spec.lang, size: lines, own: true,
              files: [{ path: o.path, broken: code }], run: { build: o.build, cmd: o.cmd, memMB: o.memMB }, expect: want, faults: [], created: new Date().toISOString() };
    var first = null, fix = null;
    var end = function (res) { if (own === r) r.on = false; if (ownFn && res.verdict) emit("verdict", Object.assign({ id: c.id }, res.verdict)); ownFn = null; return res; };
    emit("try", { id: c.id, stage: "run", note: "The Sandbox runs your code as it is" + (o.build ? " (build, then run)" : "") });
    var firstRun = given ? prove(c, null)
      : MeridianEngines.code({ lang: c.lang, files: [{ path: o.path, text: code }], build: o.build, cmd: o.cmd, memMB: o.memMB }, { from: "fixer" }).then(function (x) {
          return { pass: false, out: x.out, err: x.err, ms: x.ms, exit: x.exit, timedOut: x.timedOut, phase: x.phase, error: x.error, cut: x.cut };
        });
    return firstRun.then(function (v) {
      if (v.error) throw new Error("The Sandbox could not run: " + v.error);
      first = { exit: v.exit, out: v.out || "", err: v.err || "", ms: v.ms, timedOut: !!v.timedOut, phase: v.phase, diff: v.diff || "" };
      if (!given) return end({ ranOnly: true, pass: false, first: first });
      if (v.pass) return end({ already: true, pass: true, first: first, verdict: { pass: true, ms: v.ms, by: "", diff: "" } });
      if (/more than the Sandbox keeps/.test(v.diff || "")) return end({ pass: false, first: first, verdict: { pass: false, diff: v.diff, by: "" } });
      if (!r.on) throw { stopped: true };
      c.error = ownError(o, v, want);
      return templates(r, 1, c).then(function (t) {
        var D = W.MeridianDiag;
        if (!t.fix && (!D || typeof D.fixCase !== "function")) return { pass: false, diff: "The fix templates did not fix it, and Diagnose's model step (meridian-diag-fix.js) is not loaded." };
        return afterTemplates(r, 1, c, t).then(function (m) { fix = m.fix; return m.v; });
      }).then(function (v2) {
        if (v2.error) throw new Error("The Sandbox could not run the fix: " + v2.error);
        var ok = !!v2.pass && !!fix;
        return end({ pass: ok, first: first,
          verdict: { pass: ok, ms: v2.ms, diff: v2.diff || "", by: fix ? fix.by || "model" : "", out: ok ? (v2.out != null ? v2.out : want) : v2.out },
          fix: fix ? { duel: fix.duel || null, by: fix.by || "model", pattern: fix.pattern || "", model: fix.model || "", note: fix.note || "", steps: fix.steps || "",
                       files: (fix.files || []).map(function (f) { return { path: f.path, text: String(f.text) }; }) } : null });
      });
    }).catch(function (e) {
      if (e && e.stopped) return end({ stopped: true, pass: false, first: first });
      if (own === r) r.on = false; ownFn = null; throw e;
    });
  }
  /* 3.0.20 THE Fixer entry point for every caller (Code on request, Labs, Build, Forge): the same ladder as the Fixer's own
     cases (knowledge from Core, templates, debugger, Core's Reasoner, the model lines in Core's order), nothing re-implemented.
     caseObj: { id?, lang, files: [{ path, broken }], run: { build, cmd, timeoutS?, memMB? }, expect?, pass?: "exit",
                error: { tool, exit, text }, locked?: [paths never changed], editable?: [paths Diagnose may change], from }
     -> Promise<{ pass, fix: { files, by, pattern, model, note, steps } | null, diff, trace: { from, input, mirror, helper,
                  seats, steps: [{ stage, note, pass?, pattern?, by? }] } }>
     The trace is the same for the same case and the same Core knowledge whoever calls; it goes to Core as an episode. */
  var fixing = 0;
  function inputHash(c) { var t = c.lang + "\n" + (c.files || []).map(function (f) { return f.path + "\n" + f.broken; }).join("\n") + "\n" + String((c.error && c.error.text) || ""); var h = 2166136261; for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
  function fixCase(caseObj, o) {
    o = o || {};
    if (!MeridianEngines.has("run", "code")) return Promise.reject(new Error("The Sandbox is not in this app."));
    var c = Object.assign({ id: "fx-" + Date.now().toString(36) + "-" + (++fixing), expect: "", faults: [] }, caseObj || {}), r = { on: true, wake: [], opts: { intervalS: 0, cycles: 1 }, own: true };
    if (o.careerContext === "off" || o.careerContext === "on") c.careerContext = o.careerContext;
    c.benchmark = o.benchmark === true;
    var mirror = ""; try { var mm = W.MeridianMind && MeridianMind.mirror && MeridianMind.mirror(); mirror = mm && mm.version != null ? String(mm.version) : ""; } catch (e) { /* no mirror: the case still runs */ }
    var R = seats(), trace = { from: String(c.from || o.from || ""), input: inputHash(c), mirror: mirror, helper: helperOn(), seats: { fixer: !!R.fixer, helper: !!R.helper, judge: !!R.judge }, steps: [] };
    var off = on("try", function (e) { if (e && e.id === c.id) trace.steps.push({ stage: e.stage || (e.pattern ? "template" : "step"), note: String(e.note || e.desc || "").slice(0, 200), pass: e.pass, pattern: e.pattern }); });
    var off2 = on("fix", function (e) { if (e && e.id === c.id) trace.steps.push({ stage: "fix", by: e.by, pattern: e.pattern, note: String(e.note || "").slice(0, 200) }); });
    if (typeof o.stop === "function") { var tick = W.MeridianClock.every(1, function () { if (o.stop()) { r.on = false; r.wake.splice(0).forEach(function (f) { f(); }); tick.stop(); } }, { name: "fixer.stop", hidden: true }); }
    var quit = function () { r.on = false; r.wake.splice(0).forEach(function (f) { f(); }); };
    if (o.signal) { if (o.signal.aborted) quit(); else o.signal.addEventListener("abort", quit); }
    function done(x) { off(); off2(); if (o.signal) o.signal.removeEventListener("abort", quit); if (tick && tick.stop) tick.stop(); return x; }
    var helper = helperOn();
    var start = helper ? templates(r, 1, c) : (trace.steps.push({ stage: "helper", note: "Parallel's helper is off in Core: templates, debugger and Reasoner skipped" }), knowledge(c).then(function (k) { return { fix: null, tries: 0, lessons: k.lessons, off: true }; }));
    return start.then(function (t) {
      return afterTemplates(r, 1, c, t).then(function (m) {
        var fx = m.fix, v = m.v || {}, pass = !!v.pass && !!fx && fx.changed !== false;
        var res = { pass: pass, diff: v.diff || "", noModel: !!(v.skipped && fx && /No model could try it/.test(fx.note || "")), trace: trace,
          fix: pass ? { files: (fx.files || []).map(function (f) { return { path: f.path, text: String(f.text) }; }), by: fx.by || "model", pattern: fx.pattern || "", model: fx.model || "", note: fx.note || "", steps: fx.steps || "", cards: fx.cards || [] } : null, steps: fx && fx.steps || "", note: fx && fx.note || "" };
        trace.steps.push({ stage: "verdict", pass: pass, by: pass ? res.fix.by : "", note: pass ? (res.fix.pattern || res.fix.model || "") : String(res.diff).split("\n")[0].slice(0, 200) });
        /* 3.0.32 the pulse (organism node parallel.fixer): the Fixer worked; a case it could not fix is not a fault of the Fixer */
        try { if (!c.benchmark && W.MeridianBus && MeridianBus.beat) MeridianBus.beat("parallel.fixer", true, 0, pass ? "fixed (" + (res.fix.by || "model") + ")" : "no fix found"); } catch (e) { /* the pulse may not hear: the verdict stands */ }
        /* every decision goes to Core: the route and its verdict are one episode of the Fixer's work */
        try {
          if (!c.benchmark) {
            var slot = W.MeridianSlots.code(c.lang) || "fixer-shell";
            keepIt({ cards: fx && fx.cards, episode: { slot: slot, prompt: "Repair (" + (trace.from || "fixer") + ", " + c.lang + "): " + String((c.error && c.error.text) || "").slice(0, 1500),
              reply: JSON.stringify({ route: trace, fix: res.fix ? { by: res.fix.by, pattern: res.fix.pattern, model: res.fix.model } : null }).slice(0, 6000),
              model: res.fix ? (res.fix.by === "template" ? "template:" + res.fix.pattern : res.fix.model || "model") : "none", reward: pass ? 1 : 0, evidence: pass ? "sandbox: verify passed" : "sandbox: not fixed" } });
          }
        } catch (e) { /* the episode may not be kept: the verdict returns */ }
        return done(res);
      });
    }, function (e) { done(null); throw e; }).catch(function (e) { if (e && e.stopped) return done({ pass: false, stopped: true, fix: null, diff: "Stopped.", trace: trace }); done(null); throw e; });
  }
  /* ---------- repair.fix and repair.diagnose: the Repair engine's asks (MeridianEngines, meridian-page.js) ----------
     One ladder for everyone: Code on request and the Forge, Labs, Repro, Aurora and, through Core, the other apps.
     in   files [{ path, text }]; run { cmd, build, timeoutS, memMB } (a lone Python, C, C++ or JavaScript file needs none); expect (what
          it must print; without it the program has to end with exit 0); error (the text, or { text, tool, exit }: without one the
          Sandbox runs the program first); lang; editable or locked (paths); careerContext, benchmark; templates: N (only the fix templates, at most N runs of the
          program, no debugger and no model; nothing is learned from it)
     fix      -> { verdict "pass" | "fail", files (all of them, fixed), changed [paths], diff, steps (the ladder in one line), trail (each
              step), by, pattern, model, note, already (it works as it is), noModel, trace }. pass only when the real run passed.
     diagnose -> { verdict "confirmed" (a check proved the cause) | "fails" | "passes" (the Sandbox ran it) | "", summary, kind, family,
              where [{ file, line, w, text }], causes, fixes (the steps to take, smallest first, with their undo), tries (the rewrites the
              templates would run), checks, view (the debugger), reason, missing }. It changes nothing; an error text alone is
              enough, cmd says what was run. Core answers this one itself when Parallel is closed (core/fixer Diagnosis). */
  var EXT = { py: "python", c: "c", h: "c", cpp: "cpp", cc: "cpp", js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", sh: "bash", go: "go", rs: "rust", lua: "lua", rb: "ruby", java: "java", kt: "kotlin" };
  function errText(e) { return String(e && typeof e === "object" ? e.text || "" : e || ""); }
  function caseOf(i) {
    var files = (i.files || []).map(function (f) { return { path: String(f && f.path || ""), broken: String(f && (f.text != null ? f.text : f.broken) || "") }; });
    if (!files.length) return null;
    var bad = files.filter(function (f) { return !safeCasePath(f.path); })[0]; if (bad) throw new Error("The file name \"" + bad.path.slice(0, 80) + "\" cannot be used: a path inside the program, without quotes or \"..\"");
    var lang = String(i.lang || EXT[((/\.(\w+)$/.exec(files[0].path) || [])[1] || "").toLowerCase()] || ""), o = OWN[lang], run = i.run && i.run.cmd ? i.run : null;
    if (!run && o && files.length === 1) run = { build: o.build.split(o.path).join(files[0].path), cmd: o.cmd.split(o.path).join(files[0].path), memMB: o.memMB };
    var given = i.expect != null && String(i.expect) !== "", paths = files.map(function (f) { return f.path; });
    var c = { root: String(i.root || ""), id: "ask-" + Date.now().toString(36) + "-" + (++fixing), lang: lang, files: files, run: run, expect: given ? String(i.expect).replace(/\r\n?/g, "\n") : "", faults: [], from: String(i.from || "") };
    if (!given) c.pass = "exit";
    if (Array.isArray(i.editable)) { c.editable = i.editable.map(String); c.locked = paths.filter(function (p) { return c.editable.indexOf(p) < 0; }); }
    if (Array.isArray(i.locked)) { c.locked = (c.locked || []).concat(i.locked.map(String)); c.editable = (c.editable || paths).filter(function (p) { return c.locked.indexOf(p) < 0; }); }   /* named in both: locked */
    if (errText(i.error).trim()) c.error = Object.assign({ tool: "run", exit: 1 }, typeof i.error === "object" ? i.error : {}, { text: errText(i.error) });
    return c;
  }
  /* the program as it is, once in the Sandbox: { pass, text } and the case's error when it fails */
  function runFirst(c) {
    if (!MeridianEngines.has("run", "code")) return Promise.reject(new Error("The Sandbox is not in this app"));
    if (!c.run || !c.run.cmd) return Promise.reject(new Error("Say how to run it: run.cmd"));
    return prove(c, null).then(function (v) {
      if (v.error) throw new Error("The Sandbox could not run it: " + v.error);
      if (!v.pass) c.error = c.pass === "exit" ? { tool: v.phase === "build" ? "build" : "run", exit: v.exit, text: (v.timedOut ? "timed out\n" : "") + String(v.err || v.out || v.diff || "exit " + v.exit).slice(-4000) } : ownError({ tool: "run", buildTool: "build" }, v, c.expect);
      if (!v.pass && v.phase === "build") c.error.phase = "build";
      return v;
    });
  }
  /* one hunk a file: what lies between the lines both have at the start and at the end, with 3 lines around it */
  function diffOf(before, after) {
    return after.map(function (f) {
      var o = before.filter(function (x) { return x.path === f.path; })[0], a = String(o ? o.broken : "").split("\n"), b = String(f.text).split("\n"), s = 0, x = a.length, y = b.length;
      if (o && a.join("\n") === b.join("\n")) return "";
      if (a[a.length - 1] === "" && b[b.length - 1] === "") { a.pop(); b.pop(); x--; y--; }   /* the last line break ends a line, it is none of its own */
      while (s < x && s < y && a[s] === b[s]) s++;
      while (x > s && y > s && a[x - 1] === b[y - 1]) { x--; y--; }
      var p = Math.max(0, s - 3), q = Math.min(a.length, x + 3), tail = a.slice(x, q);
      return "--- a/" + f.path + "\n+++ b/" + f.path + "\n@@ -" + (p + 1) + "," + (q - p) + " +" + (p + 1) + "," + (y + tail.length - p) + " @@\n" +
        a.slice(p, s).map(function (l) { return " " + l; }).concat(a.slice(s, x).map(function (l) { return "-" + l; }), b.slice(s, y).map(function (l) { return "+" + l; }), tail.map(function (l) { return " " + l; })).join("\n") + "\n";
    }).filter(Boolean).join("");
  }
  function fixAsk(i, ctx) {
    var c = caseOf(i); if (!c) throw new Error("There are no files to fix. For an error text alone ask repair.diagnose");
    var Sh = MeridianPage.need("steps.sheet"), st = null;
    try { st = Sh ? Sh.begin("Repair", "Fix " + c.files[0].path + (ctx.from ? " (for " + ctx.from + ")" : "")) : null; if (st) { stepRuns[c.id] = st; if (st.holds) st.holds("Fixer"); if (st.onStop) st.onStop(function () { MeridianEngines.stop(ctx.run); }); } } catch (e) { st = null; }
    function end(ok, note) { delete stepRuns[c.id]; delete stepInto[c.id]; if (st) try { st.end(ok, note); } catch (e) { /* the card may not close: the repair is still done */ } }
    return (c.error ? Promise.resolve(null) : runFirst(c)).then(function (v) {
      var texts = c.files.map(function (f) { return { path: f.path, text: f.broken }; });
      if (v && v.pass) { end(true, "It works as it is"); return { verdict: "pass", already: true, files: texts, changed: [], diff: "", steps: "", trail: [], by: "", note: "It works as it is: nothing was changed.", evidence: "the Sandbox ran " + c.run.cmd + " and it passed", used: [] }; }
      if (!c.run || !c.run.cmd) throw new Error("Say how to run it: run.cmd");
      if (Number(i.templates) > 0 && !(W.MeridianRepair && typeof W.MeridianRepair.repair === "function")) throw new Error("The fix templates (meridian-repair.js) are not in this app");
      if (Number(i.templates) > 0) return W.MeridianRepair.repair(c, { budget: Number(i.templates), locked: c.locked, stop: function () { return !!(ctx.signal && ctx.signal.aborted); } }).then(function (t) {
        var all = texts.map(function (x) { return (t.ok ? t.files : []).filter(function (f) { return f.path === x.path; })[0] || x; }), why = t.ok ? "" : String(t.error || t.diff || "No template fixed it.");
        end(t.ok, t.ok ? "Fixed: the Sandbox passed it" : why.split("\n")[0]);
        return { verdict: t.ok ? "pass" : "fail", files: all, changed: t.ok ? all.filter(function (x, k) { return x.text !== texts[k].text; }).map(function (x) { return x.path; }) : [], diff: t.ok ? diffOf(c.files, all) : "", by: t.ok ? "template" : "", pattern: t.pattern || "", tries: t.tries || 0, ms: t.ms || 0, partial: !!t.best,
          steps: "", trail: [], note: t.desc || "", why: why, error: c.error, evidence: t.ok ? "the Sandbox ran " + c.run.cmd + " with the change and it passed" : "no change passed the real run", used: t.ok ? ["template:" + t.pattern] : [] };
      });
      return fixCase(c, { signal: ctx.signal, benchmark: i.benchmark === true, careerContext: i.careerContext }).then(function (r) {
        var f = r.fix, all = f ? texts.map(function (t) { return f.files.filter(function (x) { return x.path === t.path; })[0] || t; }) : texts, why = r.pass ? "" : r.stopped ? "stopped" : String(r.diff || "It was not fixed.").slice(0, 4000);
        end(r.pass, r.pass ? "Fixed: the Sandbox passed it" : why.split("\n")[0]);
        return { verdict: r.pass ? "pass" : "fail", files: all, changed: f ? all.filter(function (t, k) { return t.text !== texts[k].text; }).map(function (t) { return t.path; }) : [], diff: f ? diffOf(c.files, all) : "",
          steps: r.steps || "", trail: r.trace.steps, trace: r.trace, by: f ? f.by : "", pattern: f ? f.pattern : "", model: f ? f.model : "", note: f ? f.note : r.note || "", why: why, noModel: !!r.noModel, error: c.error,
          evidence: r.pass ? "the Sandbox ran " + c.run.cmd + " with the change and it passed" : "no change passed the real run", used: f ? (f.cards || []).map(function (x) { return x.id; }).concat(f.model || (f.pattern ? "template:" + f.pattern : [])) : [] };
      });
    }).catch(function (e) { end(false, String(e && e.message || e)); throw e; });
  }
  var KIND = { diff: "The program runs but prints something else than expected", syntax: "The code does not parse", timeout: "The program did not end in time", name: "A name is used that nothing defines", "import": "A module or a file it needs is not found", type: "A value has another type than the code expects" };
  function diagnoseAsk(i, ctx) {
    var D = W.MeridianDiag, MR = W.MeridianRepair, c = caseOf(i), text = errText(i.error);
    if (!D || !D.snapshot) throw new Error("Diagnose is not in this app");
    if (!c && !text.trim()) throw new Error("Give the error text, or the files and how to run them");
    return (c && !c.error ? runFirst(c) : Promise.resolve(null)).then(function (v) {
      if (v && v.pass) return { verdict: "passes", summary: "It runs and passes: there is no failure to explain.", kind: "", family: "", where: [], causes: [], fixes: [], tries: [], checks: [], evidence: "the Sandbox ran " + c.run.cmd, used: [], by: "parallel" };
      var err = c ? c.error : { text: text, exit: typeof i.error === "object" && i.error.exit != null ? i.error.exit : null }, cmd = String(i.cmd || c && c.run && c.run.cmd || "");
      var snap = D.snapshot({ cmd: cmd, cwd: i.cwd || "", out: err.text + (err.exit != null ? "\nexit " + err.exit : ""), exitKnown: err.exit != null }), cls = D.classify(snap), plan = D.planChecks(snap, cls);
      /* the checks only read, each has its own time limit; they run when the asker wants them */
      var probe = i.checks === true && MeridianEngines.has("run", "script") ? shell(D.probeScript(snap, plan), 60).then(function (r) { return D.parseProbe(r.out); }, function () { return null; }) : Promise.resolve(undefined);
      return Promise.all([probe, projectSays({ root: String(i.root || i.cwd || "") }, err.text)]).then(function (got) {
        var p = got[0];
        if (p !== undefined) D.applyEvidence(snap, p);
        var checks = p === undefined ? [] : D.judgeChecks(plan, p, snap), an = D.analyse(snap, cls, checks), causes = an.finding.causes, where = [], tries = [], kind = MR && MR.errClass ? MR.errClass(err) : "";
        if (c && MR) {
          var like = { lang: c.lang, files: c.files, expect: c.expect };
          try { where = MR.localize(like, err).slice(0, 6).map(function (w) { var f = c.files.filter(function (x) { return x.path === w.file; })[0]; return { file: w.file, line: w.line, w: w.w, text: f ? String(f.broken.split("\n")[w.line - 1] || "").trim() : "" }; }); } catch (e) { where = []; }
          try { tries = MR.candidates(like, err).slice(0, 8).map(function (k) { return { file: k.file, line: k.line, desc: k.desc, pattern: k.pattern }; }); } catch (e) { tries = []; }
          if (where.length && causes[0] && causes[0].id === "unrecognised") causes = [{ id: "program", family: "program", confidence: "medium", confirmed: false, text: (KIND[kind] || "The program stops with an error") + "; look first at " + where[0].file + " line " + where[0].line + ".", evidence: ["error line: " + snap.keyLine] }];
        }
        var out = { verdict: causes.some(function (x) { return x.confirmed; }) && checks.length ? "confirmed" : v ? "fails" : "", summary: snap.keyLine, kind: kind, family: cls.primary, lang: c ? c.lang : "", where: where, causes: causes.map(function (x) { return { text: x.text, confidence: x.confidence, confirmed: x.confirmed === true && checks.length > 0, stated: !!x.stated, evidence: x.evidence }; }),
          fixes: an.fixes.map(function (f) { return { title: f.title, level: f.level, cmd: f.cmd || "", changes: f.changes || "", why: f.why || "", risk: f.risk || "", verify: f.verify || "", undo: f.undo || "", manual: !!f.manual }; }), tries: tries,
          checks: checks.map(function (k) { return { label: k.label, result: k.result, note: k.note }; }), missing: snap.missing.slice(0, 12), project: got[1], used: [], by: "parallel" };
        out.evidence = [v ? "the Sandbox ran " + c.run.cmd : "", checks.length ? checks.filter(function (k) { return k.result !== "unknown"; }).length + " of " + checks.length + " read-only checks answered" : ""].filter(Boolean).join("; ") || "read from the error" + (c ? " and the code" : "") + "; nothing was run";
        if (!i.deep || !c || !helperOn() || ctx.signal && ctx.signal.aborted) return out;
        return debugView(c, null, err.text).then(function (view) { out.view = view; var rs = reasonFor(c, null, err.text); out.reason = reasonText(rs); if (view) out.evidence += "; the debugger read the real values"; return out; });
      });
    });
  }
  MeridianEngines.answer("repair", "fix", fixAsk);
  MeridianEngines.answer("repair", "diagnose", diagnoseAsk);

  function stopOwn() {
    if (!own || !own.on) return false;
    own.on = false; own.wake.splice(0).forEach(function (f) { f(); });   /* the step that runs now ends first */
    return true;
  }

  W.MeridianAutoFeed = { start: start, stop: stop, status: status, on: on, fixCase: fixCase, _coderFix: coderFix, skillXp: function () { var x = skillXp(); return Object.keys(x).map(function (id) { return { id: id, name: skillName(id), fixes: x[id] }; }).sort(function (a, b) { return b.fixes - a.fixes; }); },
                         reset: function () { save({}); return status(); },
                         runOwn: runOwn, stepsInto: stepsInto, stopOwn: stopOwn, ownLangs: function () { return Object.keys(OWN); }, ownRun: function (l) { return OWN[l] || null; },
                         steer: function () { return steer(W.MeridianGen && W.MeridianGen.langs ? W.MeridianGen.langs() : []); },
                         _card: makeCard, _mainOf: mainOf, _caseOf: caseOf, _debugView: debugView, _signature: signature,
                         /* the ladder after the templates (debugger, then the model seats) for one case, outside a run (tests): { fix, v } */
                         _ladder: function (c, lessons) { var r = { on: true, wake: [] }; return afterTemplates(r, 1, c, { fix: null, lessons: lessons || [] }); } };
})(typeof window !== "undefined" ? window : globalThis);
