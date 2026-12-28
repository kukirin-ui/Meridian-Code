/* Meridian Project (3.0.32): several programs that work together, written one by one in Parallel's Code on request.
   1. Plan    the model reads the request (and the owner's own files) and lists the programs: name, language, its job, its
              interface (what it reads, writes, prints, serves) and which programs it needs. Nothing is written yet.
   2. Confirm the owner sees the plan, can drop a program, change a language or a size, and starts it (or plans again).
   3. Write   program by program, in the order the needs give, each through MeridianCodegen.write (its own tests in the
              Sandbox, its fix rounds), each told the interfaces and the public code of the programs it needs.
   4. Together run_all.sh, written by the model for the project folder, runs the programs together in the Sandbox and must
              print PROJECT OK; one fix round on the script when it does not. Said plainly when it still does not.
   5. Save    everything in ~/meridian-builds/project-<name>-<date>/ (one folder per program, the owner's files, run_all.sh).
   window.MeridianProject: pane() -> html, wire(root), state(), parsePlan(text), order(plan), promptFor(plan, p, done),
   plan(), start(), stop(). The owner's own files go in as they are (path and text), never changed by the model. */
(function (W) {
  "use strict";
  if (W.MeridianProject) return;
  var D = document, MAXP = 8, NAME_RX = /^[a-z][a-z0-9_-]{1,30}$/;
  var S = fresh();
  function fresh() { return { step: "idle", prompt: "", own: [], plan: null, err: "", cur: -1, res: {}, integ: null, live: null, t0: 0, stop: false, via: "", saved: "", inst: null, dropAsk: -1, ownPath: "", ownText: "" }; }
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function CG() { return W.MeridianCodegen || null; }
  function say(m) { try { if (MeridianPage.need("app.toast")) MeridianPage.need("app.toast")(m); } catch (e) { /* no toast: the project still changes */ } }
  function via() { var c = CG(), s = c ? c.sources() : {}; return S.via === "online" && s.online ? "online" : s.local ? "local" : s.online ? "online" : ""; }
  function fence(t) { var m = String(t || "").match(/```[\w+-]*\n([\s\S]*?)```/); return m ? m[1] : String(t || ""); }

  /* ---------------------------------------------------------------- the plan */
  function planMessages() {
    var langs = (CG() && CG().langs()) || ["python"];
    var own = S.own.length ? "\n\nThe owner's own files (keep them as they are; programs may use them):\n" + S.own.map(function (f) { return "--- " + f.path + "\n" + String(f.text).slice(0, 3000); }).join("\n") : "";
    return [{ role: "system", content: "You plan software projects made of several small programs that work together. Reply with one JSON object only:\n"
      + '{"goal": "one sentence", "programs": [{"name": "lowercase-name", "lang": "one of ' + langs.join("|") + '", "lines": 50-1000, "role": "what it does", '
      + '"interface": "exactly what it reads, writes, prints or serves (files, formats, command-line arguments, ports)", "needs": ["names of programs it uses"]}], '
      + '"together": "how the programs work together, step by step"}\nAt most ' + MAXP + " programs; fewer is better. Every program runs on its own and is tested on its own. No network calls to the internet." },
      { role: "user", content: String(S.prompt).slice(0, 6000) + own }];
  }
  function parsePlan(text) {
    var t = String(text || ""), a = t.indexOf("{"), b = t.lastIndexOf("}"), o = null;
    if (a < 0 || b <= a) return { err: "The model did not answer with a plan." };
    try { o = JSON.parse(t.slice(a, b + 1)); } catch (e) { return { err: "The plan was not readable JSON." }; }
    var langs = (CG() && CG().langs()) || ["python"], seen = {};
    var nameOf = function (raw) {   /* the naming rule, the same for a program and for a link to it */
      var n = String(raw == null ? "" : raw).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
      return (/^[a-z]/.test(n) ? n : "p-" + n).slice(0, 31).replace(/-+$/, "");
    };
    var ps = (Array.isArray(o.programs) ? o.programs : []).slice(0, MAXP).map(function (p) {
      p = p || {}; var n = nameOf(p.name);
      if (seen[n]) return null; seen[n] = 1;   /* the same name twice is a slip of the plan: the first one stays */
      return { name: n, lang: langs.indexOf(String(p.lang || "").toLowerCase()) >= 0 ? String(p.lang).toLowerCase() : "python", lines: Math.max(20, Math.min(2000, Math.round(Number(p.lines) || 150))),
        role: String(p.role || "").slice(0, 600), iface: String(p.interface || p.iface || "").slice(0, 900), needs: (Array.isArray(p.needs) ? p.needs : []).map(nameOf) };
    }).filter(function (p) { return p && NAME_RX.test(p.name) && p.role; });
    if (!ps.length) return { err: "The plan had no programs." };
    var names = ps.map(function (p) { return p.name; });
    ps.forEach(function (p) { p.needs = p.needs.filter(function (n) { return n !== p.name && names.indexOf(n) >= 0; }); });
    return { goal: String(o.goal || "").slice(0, 400), together: String(o.together || "").slice(0, 1500), programs: ps };
  }
  /* 3.0.32 the plan's rules, checked before anything is written: what breaks one blocks Write and says what to change */
  var RULES = ["At most " + MAXP + " programs; fewer is better.", "Names: lowercase letters, digits, - and _, starting with a letter.",
    "Each program 20 to 2000 lines; a bigger one gets a longer time limit in the Sandbox.", "Each program runs on its own and passes its own tests in the Sandbox before the next is written.",
    "A program is written after the programs it uses, and sees their interfaces and public code.", "No program may need itself through others (a loop): drop one of the links.",
    "Only languages installed in Termux can be tested; others are blocked until installed.", "No calls to the internet. Your own files are never changed.",
    "At the end run_all.sh runs them together and must print PROJECT OK."];
  function cycles(plan) {
    var by = {}, out = [], seen = {}; plan.programs.forEach(function (p) { by[p.name] = p; });
    function walk(n, path) {
      var k = path.indexOf(n); if (k >= 0) { var c = path.slice(k).concat([n]), key = c.slice(0, -1).slice().sort().join(","); if (!seen[key]) { seen[key] = 1; out.push(c); } return; }
      var p = by[n]; if (!p) return; p.needs.forEach(function (m) { walk(m, path.concat([n])); });
    }
    plan.programs.forEach(function (p) { walk(p.name, []); });
    return out;
  }
  /* 3.0.32 a language Termux lacks is offered for install (Termux's packages, as Code on request's contract names them) */
  function eng() { return W.MeridianCodeEngine || null; }
  function installCmd(lang) { var c = eng() ? eng().install(lang) : ""; return c ? "{ " + c + "; } 2>&1 | tail -n 4" : ""; }
  /* does Termux have it: true, false, or null when that is not known yet */
  function has(lang) { var k = eng() ? eng().runsOn(lang) : lang; return S.inst && typeof S.inst[k] === "boolean" ? S.inst[k] : null; }
  function install(lang) {
    var cmd = installCmd(lang); if (!cmd) { say("This language cannot be installed from here."); return; }
    S.installing = lang; S.instOut = ""; paint();
    MeridianEngines.script(cmd, 900, { from: "code" }).then(function (r) { S.instOut = String(r.out || r.why || ""); return MeridianEngines.ask("run", "tools", { fresh: true }, { from: "code" }); }).then(function (a) {
        var o = a.output ? a.output.langs : {};
        S.inst = o; var okd = has(lang) === true;
        S.installing = ""; S.err = okd ? "" : lang + " is still not installed: " + (S.instOut.split("\n").filter(Boolean).slice(-2).join(" ") || "Termux gave no answer");
        try { if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").say(okd ? lang + " installed in Termux" : lang + " did not install", okd ? "info" : "warn"); } catch (e) { /* the status line may miss an install */ }
        paint();
      }).catch(function (e) { S.installing = ""; S.err = lang + " could not be installed: " + String(e && e.message || e); paint(); });
  }
  function problems(plan) {
    var P = [];
    if (!plan || !plan.programs.length) return [{ text: "The plan has no programs.", block: true }];
    if (plan.programs.length > MAXP) P.push({ text: "More than " + MAXP + " programs: drop some.", block: true });
    plan.programs.forEach(function (p, k) {
      if (!NAME_RX.test(p.name)) P.push({ k: k, text: p.name + ": the name breaks the naming rule.", block: true });
      if (p.lines < 20 || p.lines > 2000) P.push({ k: k, text: p.name + ": size must be 20 to 2000 lines.", block: true });
      if (has(p.lang) === false) P.push({ k: k, text: p.name + ": " + p.lang + " is not installed in Termux, so it cannot be tested. Install it here, or pick an installed language.", block: true, lang: p.lang });
      if (!String(p.iface || "").trim()) P.push({ k: k, text: p.name + ": no interface (what it reads, writes or prints); the programs that use it will guess.", block: false });
    });
    plan.programs.forEach(function (p, k) { if (S.own.some(function (f) { return f.path.split("/")[0] === p.name; })) P.push({ k: k, text: p.name + ": one of your own files has the same name as its folder. Remove that file or plan again.", block: true }); });
    cycles(plan).forEach(function (c) { P.push({ text: "A loop: " + c.join(" → ") + ". Drop one of these links (× next to it).", block: true }); });
    return P;
  }
  /* the order the needs give (a program after those it uses); a loop keeps the plan's own order for what is left */
  function order(plan) {
    var left = plan.programs.slice(), out = [];
    while (left.length) {
      var k = left.findIndex(function (p) { return p.needs.every(function (n) { return out.some(function (o) { return o.name === n; }); }); });
      if (k < 0) k = 0;
      out.push(left.splice(k, 1)[0]);
    }
    return out;
  }
  /* what one program is told: the project, its own job and interface, and the programs it needs as they were written */
  function promptFor(plan, p, done) {
    var L = ["This program is one part of a project: " + (plan.goal || S.prompt.slice(0, 300)),
      "The program's name: " + p.name + " (" + p.lang + "). Its job: " + p.role,
      "Its interface (follow it exactly, the other programs rely on it): " + (p.iface || "as its job says"),
      "The project's programs live in sibling folders: " + plan.programs.map(function (x) { return x.name + "/"; }).join(", ") + ". This one is " + p.name + "/."];
    p.needs.forEach(function (n) {
      var q = plan.programs.filter(function (x) { return x.name === n; })[0], r = done[n];
      if (!q) return;
      L.push("It uses " + q.name + " (" + q.lang + "): " + q.role + "\nInterface of " + q.name + ": " + q.iface);
      if (r && r.files && r.files.length) {
        /* the program's own main file; a page is its script, not its style sheet */
        var L0 = CG() && CG().layout ? CG().layout(q.lang) : null;
        var code = r.files.filter(function (f) { return !(L0 && L0.isTest && L0.isTest.test(f.path)) && !/(^|\/)test/.test(f.path); });
        var main = code.filter(function (f) { return L0 && f.path === L0.main; })[0] || code[0];
        if (main) L.push("The code of " + q.name + "/" + main.path + " (first lines):\n" + String(main.text).split("\n").slice(0, 60).join("\n"));
      }
    });
    if (S.own.length) L.push("The owner's files are in the project too (do not rewrite them): " + S.own.map(function (f) { return f.path; }).join(", "));
    return L.join("\n\n");
  }

  /* ---------------------------------------------------------------- running */
  function plan() {
    var c = CG(); if (!c) return;
    if (!String(S.prompt).trim()) { say("Describe the project first."); return; }
    S.step = "planning"; S.err = ""; S.plan = null; S.res = {}; S.integ = null; S.saved = ""; paint();
    c.ask(planMessages(), { via: via(), json: true, maxTokens: 1800, temperature: 0.2 }).then(function (a) {
      if (!a.ok) { S.step = "idle"; S.err = a.err || "The model did not answer."; paint(); return; }
      var pl = parsePlan(a.text);
      if (pl.err) { S.step = "idle"; S.err = pl.err; paint(); return; }
      S.plan = pl; S.step = "plan"; S.dropAsk = -1; paint();
      /* which languages Termux has: a program in one it lacks cannot be tested, so it blocks Write */
      MeridianEngines.ask("run", "tools", {}, { from: "code" }).then(function (a) { if (a.output) { S.inst = a.output.langs; paint(); } });
    });
  }
  function start() {
    var c = CG(); if (!c || !S.plan) return;
    var blk = problems(S.plan).filter(function (x) { return x.block; }); if (blk.length) { S.err = blk[0].text; paint(); return; }
    S.step = "writing"; S.stop = false; S.res = {}; S.integ = null; S.saved = ""; S.t0 = Date.now();
    var list = order(S.plan), i = 0;
    var next = function () {
      if (S.stop) { S.step = "done"; S.err = "Stopped."; paint(); return; }
      if (i >= list.length) { together(); return; }
      var p = list[i++]; S.cur = S.plan.programs.indexOf(p); S.live = { step: "write", part: p.name, text: "" }; paint();
      c.write(promptFor(S.plan, p, S.res), { lang: p.lang, maxLines: p.lines, via: via(), engine: true,
        onLive: function (v) { S.live = Object.assign({}, v, { part: p.name + (v.part ? " · " + v.part : "") }); livePaint(); },
        onProgress: function (x) { if (x && x.step && x.step !== "result") { S.live = Object.assign({}, S.live || {}, { step: x.step === "stage" ? "stage" : x.step, name: x.name || "" }); livePaint(); } }
      }).then(function (r) { S.res[p.name] = r; paint(); next(); }, function (e) { S.res[p.name] = { ok: false, files: [], report: { note: String(e && e.message || e) } }; paint(); next(); });
    };
    next();
  }
  function allFiles(script) {
    var out = [];
    S.plan.programs.forEach(function (p) { var r = S.res[p.name]; (r && r.files || []).forEach(function (f) { out.push({ path: p.name + "/" + f.path, text: f.text }); }); });
    S.own.forEach(function (f) { out.push({ path: f.path, text: f.text }); });
    if (script) out.push({ path: "run_all.sh", text: script });
    return out;
  }
  function scriptAsk(fix) {
    var tree = allFiles("").map(function (f) { return f.path; }).join("\n");
    var msgs = [{ role: "system", content: "You write one POSIX sh script, run_all.sh, run from the project folder. It builds what needs building, runs the programs together the way the project says, checks the result they give together, and prints PROJECT OK as its last line only when it is right; any failure exits non-zero. No internet. Reply with only the script in one ```sh block." },
      { role: "user", content: "Project: " + (S.plan.goal || S.prompt) + "\n\nHow they work together: " + S.plan.together + "\n\nPrograms:\n" + S.plan.programs.map(function (p) { return "- " + p.name + " (" + p.lang + "): " + p.role + "\n  interface: " + p.iface; }).join("\n") + "\n\nFiles:\n" + tree }];
    if (fix) msgs.push({ role: "assistant", content: "```sh\n" + fix.script + "\n```" }, { role: "user", content: "Running it gave (exit " + fix.exit + "):\n" + String(fix.out).slice(-1500) + "\nFix run_all.sh only. Reply with only the script in one ```sh block." });
    return CG().ask(msgs, { via: via(), maxTokens: 1500, temperature: 0.2 });
  }
  function runAll(script) {
    return MeridianEngines.code({ lang: "bash", files: allFiles(script), cmd: "sh run_all.sh", limit: 180 }, { from: "code" }).then(function (r) {
      var out = String(r.out || "") + (r.err ? "\n" + r.err : ""), ok = r.exit === 0 && /PROJECT OK\s*$/.test(String(r.out || "").trim());
      return { ok: ok, out: out, exit: r.exit, error: r.error };
    });
  }
  function together() {
    var bad = S.plan.programs.filter(function (p) { return !(S.res[p.name] && S.res[p.name].ok); });
    S.step = "integrating"; S.live = { step: "together", part: "run_all.sh", text: "" }; paint();
    if (bad.length) { S.integ = { ok: false, out: "Not run: " + bad.map(function (p) { return p.name; }).join(", ") + (bad.length === 1 ? " does" : " do") + " not pass its own tests yet." }; S.step = "done"; paint(); return; }
    scriptAsk(null).then(function (a) {
      if (!a.ok) return { ok: false, out: a.err || "No script." };
      var sc = fence(a.text);
      if (S.stop) return { ok: false, out: "Stopped.", script: sc };
      return runAll(sc).then(function (r) {
        r.script = sc; if (r.ok || S.stop) return r;
        return scriptAsk({ script: sc, out: r.out, exit: r.exit }).then(function (a2) { if (!a2.ok || S.stop) return r; var sc2 = fence(a2.text); return runAll(sc2).then(function (r2) { r2.script = sc2; r2.fixed = true; return r2; }); });
      });
    }).catch(function (e) { return { ok: false, out: "It could not be run together: " + String(e && e.message || e) }; }).then(function (r) { S.integ = r; S.step = "done"; S.live = null; paint(); });
  }
  function save() {
    var Sv = W.MeridianCodegenSave; if (!Sv || !W.MeridianPhone) { say("Saving needs Termux."); return; }
    /* a new folder every time: what was saved before, and changed since, is never written over */
    var d = new Date(), pad = function (x) { return (x < 10 ? "0" : "") + x; }, stamp = "-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes());
    var name = "meridian-builds/project-" + (S.plan.programs[0] ? S.plan.programs.map(function (p) { return p.name; }).join("-").slice(0, 40) : "") + stamp;
    Sv.save(allFiles(S.integ && S.integ.script || ""), name, W.MeridianPhone).then(function (s) { S.saved = s.shown; paint(); say("Saved in " + s.shown); }, function (e) { say(String(e && e.message || e)); });
  }
  function stop() { S.stop = true; try { if (CG()) CG().cancel(); } catch (e) { /* cancel may miss: the project is still marked stopped */ } }

  /* ---------------------------------------------------------------- the pane */
  function liveHtml() {
    var v = S.live || {}, txt = String(v.text || ""), code = txt.replace(/^[\s\S]*?```[\w+-]*\n?/, ""), lines = code ? code.split("\n") : [], sec = Math.round((Date.now() - S.t0) / 1000);
    var cell = function (k, x) { return '<div><span>' + E(k) + '</span><b>' + E(x) + '</b></div>'; };
    var ok = S.plan ? S.plan.programs.filter(function (p) { return S.res[p.name] && S.res[p.name].ok; }).length : 0;
    return '<div class="cglive"><div class="cglh"><i class="on"></i><b>' + E(S.step === "integrating" ? "Running them together" : "Writing " + (v.part || "")) + '</b>' + (v.round ? '<span>round ' + v.round + '</span>' : "")
      + '<em>' + Math.floor(sec / 60) + ":" + ("0" + sec % 60).slice(-2) + '</em></div>'
      + '<div class="cgln">' + cell("programs", ok + " / " + (S.plan ? S.plan.programs.length : 0)) + cell("tokens/s", v.tps ? (Math.round(v.tps * 10) / 10).toFixed(1) : "–") + cell("lines", String(lines.length)) + cell("tokens", String(v.tokens || 0)) + '</div>'
      + '<pre class="cgcode">' + (code ? E(lines.slice(-28).join("\n")) : '<span class="cgwait">' + E(v.name || "Waiting for the model…") + '</span>') + '<i class="cgcur"></i></pre></div>';
  }
  function progRow(p, k, all) {
    var r = S.res[p.name], st = r ? (r.ok ? "ok" : "er") : S.step === "writing" && S.cur === k ? "now" : "un";
    var editable = S.step === "plan", probs = editable ? all.filter(function (x) { return x.k === k; }) : [];
    return '<li class="pj-p ' + st + '"><i>' + (st === "ok" ? "✓" : st === "er" ? "✗" : st === "now" ? "…" : String(k + 1)) + '</i><div><b>' + E(p.name) + '</b>'
      + (editable ? '<span class="pj-ed"><label>Language<select data-pjlang="' + k + '">' + (CG() ? CG().langs() : [p.lang]).map(function (l) { var no = has(l) === false; return '<option value="' + E(l) + '"' + (l === p.lang ? " selected" : "") + '>' + E(l + (no ? " (not installed)" : "")) + '</option>'; }).join("") + '</select></label>'
        + '<label>Size<input data-pjlines="' + k + '" type="number" min="20" max="2000" value="' + p.lines + '" aria-label="lines"> lines</label>'
        + '<button type="button" class="ghost mbsmall' + (S.dropAsk === k ? " pj-sure" : "") + '" data-pjdrop="' + k + '">' + (S.dropAsk === k ? "Tap again to drop " + E(p.name) : "Drop") + '</button></span>'
        : '<small>' + E(p.lang + " · ~" + p.lines + " lines") + (r && r.report ? " · " + E(r.ok ? "its tests pass" : (r.report.failures || []).length ? "its tests fail" : r.report.note || "not working") : "") + '</small>')
      + '<p>' + E(p.role) + '</p><p class="pj-if"><b>Interface:</b> ' + E(p.iface || "none given") + '</p>'
      + (p.needs.length ? '<p class="pj-if"><b>Uses:</b> ' + p.needs.map(function (n) { return E(n) + (editable ? '<button type="button" class="pj-x" data-pjneed="' + k + '|' + E(n) + '" aria-label="' + E(p.name + " no longer uses " + n) + '">×</button>' : ""); }).join(" ") + '</p>' : "")
      + probs.map(function (x) { return '<p class="pj-prob' + (x.block ? " block" : "") + '">' + E(x.text)
        + (x.lang && installCmd(x.lang) ? '<br><button type="button" class="ghost mbsmall" data-pjinst="' + E(x.lang) + '"' + (S.installing ? " disabled" : "") + '>' + (S.installing === x.lang ? "Installing " + E(x.lang) + "… (a few minutes)" : "Install " + E(x.lang)) + '</button><code class="pj-cmd">' + E(eng().install(x.lang)) + '</code>' : "") + '</p>'; }).join("")
      + (r && (r.files || []).length ? '<details><summary>' + E(r.files.length + " files") + '</summary>' + r.files.map(function (f) { return '<details><summary>' + E(f.path) + '</summary><pre>' + E(f.text) + '</pre></details>'; }).join("") + '</details>' : "")
      + '</div></li>';
  }
  function pane() {
    var c = CG(), s = c ? c.sources() : {}, v = via(), busy = S.step === "planning" || S.step === "writing" || S.step === "integrating";
    if (!c) return '<p class="pmfine">Projects need meridian-codegen.js.</p>';
    var h = '<div class="pj" id="pjpane"><p class="pmfine">Several programs that work together. The model plans them first and you confirm; then they are written one by one, each tested on its own in the Sandbox, and at the end run together.</p>'
      + '<textarea id="pjprompt" autocomplete="off" spellcheck="false"' + (busy ? " disabled" : "") + ' placeholder="e.g. a sensor logger in C that writes CSV, a Python script that summarises the CSV, and a bash script that runs both every minute">' + E(S.prompt) + '</textarea>'
      + '<details class="pj-own"' + (S.own.length || S.ownPath || S.ownText ? " open" : "") + '><summary>Your own files · ' + S.own.length + '</summary>'
      + S.own.map(function (f, k) { return '<div class="pj-of"><code>' + E(f.path) + '</code><small>' + String(f.text).split("\n").length + ' lines</small><button type="button" class="ghost mbsmall" data-pjownrm="' + k + '"' + (busy ? " disabled" : "") + '>Remove</button></div>'; }).join("")
      + '<input id="pjownpath" placeholder="path in the project, e.g. data/config.json" autocapitalize="off" value="' + E(S.ownPath) + '"><textarea id="pjowntext" placeholder="paste the file" spellcheck="false">' + E(S.ownText) + '</textarea><button type="button" class="ghost" data-pjownadd="1"' + (busy ? " disabled" : "") + '>Add the file</button></details>'
      + '<div class="gnseg" role="group"><button type="button" data-pjvia="local" class="' + (v === "local" ? "on" : "") + '"' + (s.local ? "" : " disabled") + '>Local · ' + E(s.local ? s.local.name : "none") + '</button>'
      + '<button type="button" data-pjvia="online" class="' + (v === "online" ? "on" : "") + '"' + (s.online ? "" : " disabled") + '>Online · ' + E(s.online ? s.online.name : "none") + '</button></div>';
    if (S.err) h += '<p class="gnnote">' + E(S.err) + '</p>';
    if (S.step === "idle" || S.step === "planning") h += '<div class="gnfoot"><button class="btn" type="button" data-pjplan="1"' + (busy || !v ? " disabled" : "") + '>' + (S.step === "planning" ? "Planning…" : "Plan the project") + '</button></div>';
    if (S.plan) {
      var pb = S.step === "plan" ? problems(S.plan) : [];   /* once for the whole plan, not once a row */
      h += '<div class="dgsec"><h3>' + (S.step === "plan" ? "The plan · check it before anything is written" : "The project") + '</h3>' + (S.plan.goal ? '<p class="gnnote">' + E(S.plan.goal) + '</p>' : "")
        + '<ol class="pj-list">' + S.plan.programs.map(function (p, k) { return progRow(p, k, pb); }).join("") + '</ol>' + (S.plan.together ? '<p class="pj-if"><b>Together:</b> ' + E(S.plan.together) + '</p>' : "") + '</div>';
      if (S.step === "plan") {
        var blk = pb.filter(function (x) { return x.block; }), gen = pb.filter(function (x) { return x.k == null; });
        h += '<p class="pj-if"><b>Writing order:</b> ' + E(order(S.plan).map(function (p) { return p.name; }).join(" → ")) + '</p>'
          + gen.map(function (x) { return '<p class="pj-prob' + (x.block ? " block" : "") + '">' + E(x.text) + '</p>'; }).join("")
          + '<details class="pj-rules"><summary>The rules (' + RULES.length + ')</summary><ol>' + RULES.map(function (r) { return '<li>' + E(r) + '</li>'; }).join("") + '</ol>'
          + (S.inst ? '<p class="pj-if">Installed in Termux: ' + E(Object.keys(S.inst).filter(function (l) { return S.inst[l]; }).join(", ") || "none found") + '</p>' : '<p class="pj-if">Checking which languages Termux has…</p>') + '</details>'
          + '<div class="gnfoot"><button class="btn" type="button" data-pjgo="1"' + (blk.length ? " disabled" : "") + '>' + (blk.length ? "Fix " + blk.length + (blk.length === 1 ? " problem" : " problems") + " first" : "Write the " + S.plan.programs.length + (S.plan.programs.length === 1 ? " program" : " programs")) + '</button><button class="ghost" type="button" data-pjplan="1">Plan again</button></div>';
      }
    }
    if (busy && S.step !== "planning") h += '<div id="pjlive">' + liveHtml() + '</div><div class="gnfoot"><button class="ghost" type="button" data-pjstop="1">Stop</button></div>';
    if (S.integ) h += '<div class="dgsec"><h3>Together</h3><p class="dgst ' + (S.integ.ok ? "ok" : "er") + '">' + E(S.integ.ok ? "The programs work together: run_all.sh printed PROJECT OK" + (S.integ.fixed ? " (after one fix of the script)" : "") + "." : "Not proven together yet.") + '</p>'
      + (S.integ.out ? '<details' + (S.integ.ok ? "" : " open") + '><summary>output</summary><pre>' + E(S.integ.out) + '</pre></details>' : "") + (S.integ.script ? '<details><summary>run_all.sh</summary><pre>' + E(S.integ.script) + '</pre></details>' : "") + '</div>';
    if (S.step === "done") h += '<div class="gnfoot"><button class="btn" type="button" data-pjsave="1">' + (S.saved ? "Saved in " + E(S.saved) : "Save the project to Termux") + '</button><button class="ghost" type="button" data-pjnew="1">New project</button></div>';
    return h + '</div>';
  }
  /* a repaint comes at any moment (an answer from Termux, a timer): what is being typed and where the cursor stands stay */
  function paint() {
    var el = D.getElementById("pjpane"); if (!el) return;
    var a = D.activeElement, id = a && a.id && el.contains(a) ? a.id : "", from = 0, to = 0; try { from = a.selectionStart; to = a.selectionEnd; } catch (e) { /* a field may have no caret: the pane still redraws */ }
    var t = D.createElement("div"); t.innerHTML = pane(); el.replaceWith(t.firstChild);
    var b = id ? D.getElementById(id) : null; if (b && b.focus) { b.focus(); try { b.setSelectionRange(from, to); } catch (e) { /* the caret may not return: the pane is still new */ } }
  }
  var lt = 0;
  function livePaint() { if (lt) return; lt = setTimeout(function () { lt = 0; var el = D.getElementById("pjlive"); if (el) { el.innerHTML = liveHtml(); var pre = el.querySelector(".cgcode"); if (pre) pre.scrollTop = pre.scrollHeight; } }, 250); }
  D.addEventListener("input", function (ev) { var t = ev.target; if (!t) return; if (t.id === "pjprompt") S.prompt = t.value; else if (t.id === "pjownpath") S.ownPath = t.value; else if (t.id === "pjowntext") S.ownText = t.value; });
  D.addEventListener("change", function (ev) {
    var t = ev.target; if (!t || !S.plan) return;
    if (t.hasAttribute("data-pjlang")) { S.plan.programs[Number(t.getAttribute("data-pjlang"))].lang = t.value; paint(); }
    if (t.hasAttribute("data-pjlines")) { S.plan.programs[Number(t.getAttribute("data-pjlines"))].lines = Math.max(20, Math.min(2000, Math.round(Number(t.value) || 150))); paint(); }
  });
  D.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-pjplan],[data-pjgo],[data-pjstop],[data-pjsave],[data-pjnew],[data-pjvia],[data-pjdrop],[data-pjownadd],[data-pjownrm],[data-pjneed],[data-pjinst]") : null;
    if (!b || !D.getElementById("pjpane")) return;
    if (b.hasAttribute("data-pjplan")) plan();
    else if (b.hasAttribute("data-pjgo")) start();
    else if (b.hasAttribute("data-pjstop")) stop();
    else if (b.hasAttribute("data-pjsave")) save();
    else if (b.hasAttribute("data-pjnew")) { var keep = S.via; S = fresh(); S.via = keep; paint(); }
    else if (b.hasAttribute("data-pjvia")) { S.via = b.getAttribute("data-pjvia"); paint(); }
    else if (b.hasAttribute("data-pjinst")) install(b.getAttribute("data-pjinst"));
    else if (b.hasAttribute("data-pjneed")) { var nd = b.getAttribute("data-pjneed").split("|"), pp = S.plan && S.plan.programs[Number(nd[0])]; if (pp) { pp.needs = pp.needs.filter(function (n) { return n !== nd[1]; }); paint(); } }
    else if (b.hasAttribute("data-pjdrop") && S.dropAsk !== Number(b.getAttribute("data-pjdrop"))) {   /* the first tap asks, the second drops */
      S.dropAsk = Number(b.getAttribute("data-pjdrop")); paint(); clearTimeout(S.dropT); S.dropT = setTimeout(function () { S.dropAsk = -1; paint(); }, 4000);
    }
    else if (b.hasAttribute("data-pjdrop")) { S.dropAsk = -1; var k = Number(b.getAttribute("data-pjdrop")), gone = S.plan.programs[k].name; S.plan.programs.splice(k, 1); S.plan.programs.forEach(function (p) { p.needs = p.needs.filter(function (n) { return n !== gone; }); }); if (!S.plan.programs.length) { S.plan = null; S.step = "idle"; } paint(); }
    else if (b.hasAttribute("data-pjownadd")) {
      var pth = String((D.getElementById("pjownpath") || {}).value || "").trim().replace(/^\/+/, ""), txt = String((D.getElementById("pjowntext") || {}).value || "");
      if (!/^[\w.-]+(\/[\w.-]+)*$/.test(pth) || /(^|\/)\.\.?(\/|$)/.test(pth)) { say("Give the file a path inside the project, like data/config.json"); return; }
      if (!txt) { say("Paste the file's text first"); return; }
      /* what Save would refuse at the end is refused now, before minutes of building */
      var nx = S.own.filter(function (f) { return f.path !== pth; }).concat([{ path: pth, text: txt }]), top = pth.split("/")[0];
      if (pth === "run_all.sh") { say("run_all.sh is written by the project itself: give the file another name"); return; }
      if (S.plan && S.plan.programs.some(function (p) { return p.name === top; })) { say(top + "/ is the folder of a program: put the file somewhere else"); return; }
      try { if (W.MeridianCodegenSave) W.MeridianCodegenSave.validate(nx, "x"); } catch (e) { say(String(e.message || e)); return; }
      S.own = nx; S.ownPath = ""; S.ownText = ""; paint();
    }
    else if (b.hasAttribute("data-pjownrm")) { S.own.splice(Number(b.getAttribute("data-pjownrm")), 1); paint(); }
  });
  if (!D.getElementById("pj-css")) {
    var st = D.createElement("style"); st.id = "pj-css";
    st.textContent = ".pj{display:flex;flex-direction:column;gap:12px}.pj textarea{min-height:90px}.pj-own summary{cursor:pointer}.pj-own input,.pj-own textarea{width:100%;margin:6px 0}"
      + ".pj-of{display:flex;gap:8px;align-items:center;margin:4px 0}.pj-of small{opacity:.6}.pj-of button{margin-left:auto}"
      + ".pj-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}.pj-p{display:grid;grid-template-columns:28px 1fr;gap:8px;padding:9px 10px;border:1px solid rgba(127,127,127,.25);border-radius:14px}"
      + ".pj-p>i{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:12px;background:rgba(127,127,127,.18)}.pj-p.ok>i{background:#1f6f43;color:#fff}.pj-p.er>i{background:#7a2a2a;color:#fff}.pj-p.now>i{background:#ff7a1a;color:#111}"
      + ".pj-p b{font-size:14px}.pj-p small{display:block;opacity:.7;font-size:11.5px}.pj-p p{margin:4px 0 0;font-size:12.5px}.pj-if{opacity:.7;font-size:12px!important}.pj-ed{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px;font-size:12px}.pj-ed label{display:flex;gap:4px;align-items:center}"
      + ".pj-x{min-width:32px;min-height:32px;margin:0 4px 0 2px;border-radius:8px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit}"
      + ".pj-prob{margin:6px 0 0;padding:6px 8px;border-radius:9px;border:1px solid #c9a227;font-size:12px!important}.pj-prob.block{border-color:#d9534f}.pj-sure{border-color:#d9534f!important;color:#ff8a8a!important}.pj-prob button{margin-top:6px;min-height:40px}.pj-cmd{display:block;margin-top:4px;font-size:11px;opacity:.75;word-break:break-all}"
      + ".pj-rules summary{cursor:pointer;font-size:12.5px}.pj-rules ol{margin:6px 0;padding-left:18px;font-size:12px;opacity:.85}.pj-ed input{width:70px!important;flex:none}.pj-ed select{width:auto!important;flex:none;min-width:0}";
    (D.head || D.documentElement).appendChild(st);
  }
  W.MeridianProject = { pane: pane, state: function () { return S; }, parsePlan: parsePlan, order: order, problems: problems, cycles: cycles, rules: RULES, installCmd: installCmd, install: install, promptFor: promptFor, plan: plan, start: start, stop: stop, _set: function (o) { Object.assign(S, o); } };
})(window);
