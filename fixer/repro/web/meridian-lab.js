/* MERIDIAN_LAB  meridian-lab.js: the pages of Parallel's Recipe Compiler and Repro Lab (3.0.00).
   Fixer › Recipes: make a recipe from Console commands, from your words (with a model) or step by step; see every step sorted,
   with its rollback and any issue; check the syntax, find an undo, get a review; save and run.
   Fixer › Reproduce: keep a problem as a package (from the Console, from files picked in the home folder, or from a Forge build
   that failed), with what should happen and a time limit; replay it in Termux or in the Sandbox, shrink it to its smallest
   case (each problem stops on its own), read its whole log, ask a model for the cause, open it in the Debugger, make a fix
   recipe, export it with its size and SHA-256; after an update, recheck them all (pause, cancel, time left). */
(function (W) {
  "use strict";
  if (W.ParallelLab) return;
  var D = document, Rc = function () { return W.MeridianRecipes; }, Rp = function () { return W.MeridianRepro; };
  /* 3.0.1.4: everything a problem shows goes through the family's secret sanitizer before it is escaped */
  function EM(s) { var X = W.MeridianRepro; try { return E(X && X.clean ? X.clean(s) : s); } catch (e) { return E(s); } }
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return D.getElementById(id); }
  function hist() { try { return (MeridianPage.need("parallel.cmdHistory") || JSON.parse(W.localStorage.getItem("m-history") || "[]")).slice().reverse(); } catch (e) { return []; } }
  var L = { tab: "console", draft: null, log: [], busy: "", review: null,
    rp: { busy: "", log: [], recheck: null, rc: null, mins: {}, busyFor: {}, sel: null, tab: "overview", cap: false, q: "", find: "", form: null, checked: null, browse: null, full: null, asked: false, texts: null } };
  function repaint() { var el = $("plab"); if (el) { el.outerHTML = L.page === "repro" ? reproHtml() : recipesHtml(); bind(); } }
  function say(t) { L.log.push(t); var el = $("lablog"); if (el) { el.textContent = L.log.join("\n"); el.scrollTop = el.scrollHeight; } }
  var KIND = { read: "reads", change: "changes", transient: "stops", unknown: "unknown", refused: "refused" };

  /* ---------------------------------------------------------------- Recipes */
  function stepRows(r) {
    return r.steps.map(function (s) {
      return '<div class="lbstep k-' + E(s.kind) + (s.irreversible ? " irr" : "") + '"><span class="lbn">' + s.n + '</span><div><code>' + E(s.cmd) + '</code>'
        + '<small>' + E(KIND[s.kind] || s.kind) + (s.via === "core" ? " · through Core" : "") + (s.what ? " · " + E(s.what) : "") + '</small>'
        + (s.undo ? '<small class="lbundo">undo: <code>' + E(s.undo) + '</code>' + (s.undoFrom ? " (" + E(s.undoFrom) + ")" : "") + '</small>' : s.kind === "change" || s.kind === "unknown" ? '<small class="lbirr">no rollback</small>' : "")
        + (s.why ? '<small>' + E(s.why) + '</small>' : "") + '</div></div>';
    }).join("");
  }
  function draftHtml(r) {
    var irr = r.steps.some(function (s) { return s.irreversible; }), unknown = r.steps.some(function (s) { return s.kind === "unknown"; });
    var h = '<article class="plate lbcard"><div class="lbhead"><input id="lbtitle" value="' + E(r.title) + '"><em class="lbst ' + E(r.status) + '">' + E(r.status) + (r.proofs.ok + r.proofs.fail ? " · " + r.proofs.ok + "✓ " + r.proofs.fail + "✗" : "") + '</em></div>';
    if (r.intent) h += '<p class="pmfine">' + E(r.intent) + '</p>';
    h += '<p class="lbsub">Preconditions</p>' + (r.pre.length ? r.pre.map(function (p) { return '<code class="lbline">' + E(p.script) + '</code>'; }).join("") : '<p class="pmfine">None.</p>');
    h += '<p class="lbsub">Steps</p>' + stepRows(r);
    h += '<p class="lbsub">Post-test</p>' + (r.post.length ? r.post.map(function (p) { return '<code class="lbline">' + E(p.script) + '</code>'; }).join("") : "") + '<textarea id="lbpost" rows="2" placeholder="Add a test that exits 0 when it worked (one per line)"></textarea>';
    if (r.issues.length) h += '<div class="lbissues">' + r.issues.map(function (x) { return '<p class="lb-' + E(x.level) + '">' + E(x.text) + '</p>'; }).join("") + '</div>';
    if (L.review) h += '<div class="lbissues"><p class="lbsub">Judge model</p>' + (L.review.notes.length ? L.review.notes.map(function (n) { return '<p class="lb-warn">' + E(n) + '</p>'; }).join("") : '<p class="pmfine">No issues found.</p>') + '</div>';
    if (irr) h += '<label class="lbchk"><input type="checkbox" id="lbirr"> I accept the steps that cannot be rolled back</label>';
    h += '<div class="tools lbbtns">' + (unknown ? '<button class="ghost" type="button" data-lab="undo">Find an undo (helper model)</button>' : "")
      + '<button class="ghost" type="button" data-lab="review">Review (judge model)</button><button class="ghost" type="button" data-lab="lint">Check syntax</button>'
      + '<button class="ghost" type="button" data-lab="save">Save</button><button class="btn" type="button" data-lab="run"' + (r.ready ? "" : " disabled") + '>Run</button></div>';
    return h + '<pre class="lblog" id="lablog">' + E(L.log.join("\n")) + '</pre></article>';
  }
  function recipesHtml() {
    L.page = "recipes";
    var h = '<div class="stack plab" id="plab"><article class="plate"><b>Recipe Compiler</b><p class="pmfine">From "it worked once" to a recipe that is safe to run again: every change gets a rollback, a post-test proves the result, and a failure puts everything back. Models only propose; the compiler decides.</p>'
      + '<div class="lbtabs">' + [["console", "From the Console"], ["words", "From your words"], ["steps", "Step by step"]].map(function (t) { return '<button type="button" data-labtab="' + t[0] + '" class="' + (L.tab === t[0] ? "on" : "") + '">' + t[1] + '</button>'; }).join("") + '</div>';
    if (L.tab === "console") {
      var hs = hist();
      h += hs.length ? '<div class="lbhist">' + hs.map(function (c, i) { return '<label class="lbchk"><input type="checkbox" data-labh="' + i + '"> <code>' + E(c) + '</code></label>'; }).join("") + '</div><p class="pmfine">Tick them in the order they should run (newest is first here; they run oldest first).</p>' : '<p class="pmfine">No Console commands yet.</p>';
    } else if (L.tab === "words") h += '<textarea id="lbwords" rows="3" placeholder="e.g. install jq and make ~/bin/jqpretty that pretty-prints JSON"></textarea><p class="pmfine">The main model drafts the steps; the compiler checks them.</p>';
    else h += '<textarea id="lbpre" rows="2" placeholder="Preconditions (one check per line, optional)"></textarea><textarea id="lbsteps" rows="5" placeholder="Steps (one command per line)"></textarea>';
    h += '<div class="tools"><button class="btn" type="button" data-lab="compile"' + (L.busy ? " disabled" : "") + '>' + E(L.busy || "Compile") + '</button></div></article>';
    if (L.draft) h += draftHtml(L.draft);
    var saved = Rc() ? Rc().list() : [];
    if (saved.length) h += '<article class="plate"><b>Recipes</b>' + saved.map(function (r) { return '<div class="lbrow"><span><b>' + E(r.title) + '</b><small>' + E(r.status) + ' · ' + r.steps.length + ' steps · ' + r.proofs.ok + '✓ ' + r.proofs.fail + '✗</small></span><span><button class="ghost" type="button" data-labopen="' + E(r.id) + '">Open</button><button class="ghost" type="button" data-labdel="' + E(r.id) + '">Delete</button></span></div>'; }).join("") + '</article>';
    return h + '</div>';
  }
  function runner() { return typeof MeridianPage.need("parallel.doctorRun") === "function" ? MeridianPage.need("parallel.doctorRun")() : null; }
  function recompile(extraPost) {
    var r = L.draft, t = $("lbtitle"); if (!r) return;
    var post = r.post.map(function (p) { return p; }).concat(String(extraPost || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean));
    var steps = r.steps.map(function (s) { return s.undoFrom ? { cmd: s.cmd, undo: s.undo, undoFrom: s.undoFrom, via: s.via } : { cmd: s.cmd, via: s.via }; });
    var keepId = r.id, proofs = r.proofs, status = r.status;
    L.draft = Rc().compile({ id: keepId, title: t ? t.value : r.title, intent: r.intent, pre: r.pre, steps: steps, post: post, source: r.source });
    L.draft.proofs = proofs; if (status !== "draft") L.draft.status = status;
  }
  function actRecipe(a, b) {
    var R = Rc(); if (!R) return;
    if (a === "compile") {
      L.review = null; L.log = [];
      if (L.tab === "console") {
        var hs = hist(), pick = []; D.querySelectorAll("[data-labh]").forEach(function (c) { if (c.checked) pick.push(hs[+c.getAttribute("data-labh")]); });
        if (!pick.length) { say("Tick at least one command."); return; }
        L.draft = R.compile({ title: "From the Console", steps: pick.reverse(), source: "console" }); repaint(); return;
      }
      if (L.tab === "steps") { var st = ($("lbsteps") || {}).value || "", pr = ($("lbpre") || {}).value || "";
        L.draft = R.compile({ title: "My recipe", steps: st.split("\n").map(function (x) { return x.trim(); }).filter(Boolean), pre: pr.split("\n").map(function (x) { return x.trim(); }).filter(Boolean), source: "hand" }); repaint(); return; }
      var w = (($("lbwords") || {}).value || "").trim(); if (!w) return;
      L.busy = "Drafting…"; repaint();
      R.draftFrom(w).then(function (res) { L.busy = ""; if (res.ok) L.draft = res.recipe; else say(res.why); repaint(); });
      return;
    }
    if (!L.draft) return;
    var extra = ($("lbpost") || {}).value || "";
    if (extra.trim() || a === "save" || a === "run") recompile(extra);
    if (a === "undo") { say("Asking the helper model for an undo…"); R.undoFor(L.draft).then(function () { repaint(); }); return; }
    if (a === "review") { say("Asking the judge model…"); R.review(L.draft).then(function (v) { L.review = v; repaint(); }); return; }
    if (a === "lint") { var rn = runner(); if (!rn) return; say("Checking the syntax in Termux…"); R.lint(L.draft, rn, function (x) { say(x.ok ? "Syntax: fine." : x.why); }); return; }
    if (a === "save") { R.store(L.draft); say("Saved."); repaint(); return; }
    if (a === "run") {
      var rn2 = runner(); if (!rn2) return; L.log = [];
      repaint();
      R.lint(L.draft, rn2, function (x) {
        if (!x.ok) { say(x.why); return; }
        R.run(L.draft, rn2, { confirmIrreversible: !!($("lbirr") || {}).checked, onLog: say }, function (res) {
          if (res.needConfirm) say(res.log[0]);
          if (L.fixFor && res.ok && Rp()) Rp().linkFix(L.fixFor, L.draft.id).then(function (r) { say(r && (r.verdict === "gone" || r.verdict === "passes") ? "The problem no longer happens: linked to this recipe." : "The problem still happens after this recipe."); });
          var keep = L.log.slice(); repaint(); L.log = keep; var el = $("lablog"); if (el) el.textContent = keep.join("\n");
        });
      });
    }
  }

  /* ---------------------------------------------------------------- Repro Lab
     A workbench: the problems (search, filter, sort) | the chosen problem in tabs | what can be done with it. Three columns on
     a wide screen, two on a tablet, one under the other on a phone. Nothing runs until a button is tapped. */
  var STATUS = { failing: "fails", fixed: "fixed", changed: "fails differently", "no-failure": "not reproduced", passing: "passes", unresolved: "unresolved" };
  var VERDICT = { same: "the same failure", gone: "it no longer fails", different: "it fails differently now", regressed: "it fails again (regressed)",
    passes: "it works, as expected", reproduced: "it fails now: that failure is kept", "not-reproduced": "it still does not fail",
    unresolved: "unresolved: the run did not finish (a timeout, no answer or a cut-off run), so nothing is decided" };
  /* 3.0.1.4: a verdict with Repro's one word first (PASS, FAIL, UNRESOLVED), the same word Android Lab's Repro pane shows */
  function VW(v) { var R = W.MeridianRepro, w = R && typeof R.stateOf === "function" ? R.stateOf(v) : ""; return (w ? w + ": " : "") + (VERDICT[v] || v || ""); }
  var FILTERS = [["all", "All"], ["failing", "Failing"], ["changed", "Changed"], ["fixed", "Fixed"], ["no-failure", "Not reproduced"], ["passing", "Passing"], ["unresolved", "Unresolved"]];
  var SORTS = [["recent", "Recent"], ["title", "Title"], ["status", "Status"], ["time", "Run time"]];
  var RANK = { failing: 0, changed: 1, unresolved: 2, "no-failure": 3, passing: 4, fixed: 5 };
  var VIEW = "m-repro-view";
  function view() { try { var v = JSON.parse(W.localStorage.getItem(VIEW) || "{}") || {}; return { f: v.f || "all", s: v.s || "recent" }; } catch (e) { return { f: "all", s: "recent" }; } }
  function saveView(v) { try { W.localStorage.setItem(VIEW, JSON.stringify(v)); } catch (e) { } }
  function form() { var P = L.rp; return P.form || (P.form = { title: "", cmds: "", files: "", secs: 120, expect: "fail", picked: {}, hn: -1 }); }
  function dur(ms) { var s = Math.round(Math.max(0, ms) / 1000); return ms < 1000 ? "under 1 s" : s < 60 ? s + " s" : Math.floor(s / 60) + " min" + (s % 60 ? " " + s % 60 + " s" : ""); }
  function sec(ms) { ms = Number(ms) || 0; return ms < 100 ? "under 0.1 s" : (ms / 1000).toFixed(1) + " s"; }
  /* a failure signature is "exit|first lines": shown as words */
  function sigText(sig) { var m = /^(-?\d+)\|([\s\S]*)$/.exec(String(sig || "")); return m ? "exit " + m[1] + (m[2] ? " · " + m[2] : "") : String(sig || ""); }
  function known(v) { return v && !/^[\s\/?|]*$/.test(String(v)) ? String(v) : "not known"; }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " B"; }
  function runMs(b) { var h = (b.history || [])[b.history ? b.history.length - 1 : 0]; return h && h.ms || (b.observed && b.observed.ms) || 0; }
  function lastRun(b) { return b.last || b.observed || null; }
  function chip(st) { return '<em class="lbst ' + E(st) + '">' + E(STATUS[st] || st) + '</em>'; }
  function viaLabel(v) { return v === "sandbox" ? "Sandbox run (wiped folder, limits and a timeout; not a network jail)" : "Real Termux run"; }
  /* the ticked Console commands in the order they run (the list is newest first, they run oldest first), then the typed ones */
  function plan() {
    var F = form(), hs = hist().slice(0, 40), cmds = [];
    for (var i = hs.length - 1; i >= 0; i--) if (F.picked[i]) cmds.push(hs[i]);
    return cmds.concat(String(F.cmds || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean));
  }
  function previewHtml() {
    var F = form(), c = plan(), s = Math.min(3600, Math.max(5, Math.round(Number(F.secs)) || 120));
    return c.length ? '<ol class="rpplan">' + c.map(function (x) { return '<li><code>' + E(x) + '</code></li>'; }).join("") + '</ol><p class="pmfine">Each command may take up to ' + s + ' s; the first that fails ends the run.</p>'
      : '<p class="pmfine">Nothing to run yet: tick a command or type one.</p>';
  }

  function captureHtml() {
    var P = L.rp, F = form(), hs = hist(), X = Rp();
    if (F.hn !== hs.length) { F.picked = {}; F.hn = hs.length; }
    var h = '<article class="plate rpcap" id="rpcap"><div class="lbhead"><b>New problem</b><button class="ghost" type="button" data-rp="close">Close</button></div>'
      + '<label class="rplbl" for="rptitle">What goes wrong</label><input id="rptitle" maxlength="120" placeholder="A title (the first command if empty)" value="' + E(F.title) + '">'
      + '<p class="rplbl">The command (or commands) that show it' + (hs.length ? ': from the Console (ticked ones run oldest first, numbered in that order' + (hs.length > 40 ? '; the 40 newest are shown' : '') + ')' : '') + '</p>'
      + (hs.length > 6 ? '<input id="rpfind" type="search" placeholder="Find a command" aria-label="Find a command" value="' + E(P.find || "") + '">' : '')
      + (hs.length ? '<div class="lbhist rphist">' + hs.slice(0, 40).map(function (c, i) {
          var q = String(P.find || "").toLowerCase(), hide = q && c.toLowerCase().indexOf(q) < 0;
          return '<label class="lbchk rpcmd"' + (hide ? " hidden" : "") + '><input type="checkbox" data-rph="' + i + '"' + (F.picked[i] ? " checked" : "") + '><code>' + E(c) + '</code><em class="rpn"></em></label>';
        }).join("") + '</div>' : '')
      + '<textarea id="rpcmds" rows="2" placeholder="' + (hs.length ? "or type them" : "Type them") + ', one per line" aria-label="Commands, one per line">' + E(F.cmds) + '</textarea>'
      + '<label class="rplbl" for="rpfiles">Files it needs, from your home folder</label><textarea id="rpfiles" rows="2" placeholder="One path per line, e.g. project/main.py">' + E(F.files) + '</textarea>'
      + '<div class="tools lbbtns"><button class="ghost" type="button" data-rp="browse"' + (P.browse ? " disabled" : "") + '>Browse your files</button><button class="ghost" type="button" data-rp="check"' + (P.checking ? " disabled" : "") + '>' + (P.checking ? "Checking…" : "Check the files") + '</button></div>';
    if (P.browse) h += browseHtml();
    if (P.checked) h += '<ul class="rpchecks">' + P.checked.rows.map(function (r) { return '<li class="' + (r.ok ? "ok" : "bad") + '"><b>' + (r.ok ? "✓" : "✗") + '</b><code>' + E(r.path) + '</code><small>' + E(r.ok ? size(r.size) : r.why) + '</small></li>'; }).join("") + '</ul>'
      + (P.checked.why ? '<p class="lb-warn">' + E(P.checked.why) + '</p>' : '');
    h += '<fieldset class="rpexp"><legend class="rplbl">What should happen</legend>'
      + '<label><input type="radio" name="rpexp" value="fail"' + (F.expect !== "pass" ? " checked" : "") + '><span><b>It should fail</b><small>a failure to keep and fix; it counts as fixed when it stops failing</small></span></label>'
      + '<label><input type="radio" name="rpexp" value="pass"' + (F.expect === "pass" ? " checked" : "") + '><span><b>It should work</b><small>kept to see it keeps working; a failure later is a regression</small></span></label></fieldset>'
      + '<label class="rplbl" for="rpsecs">Time limit per command (seconds, 5 to 3600)</label><input id="rpsecs" class="rpsecs" type="number" inputmode="numeric" min="5" max="3600" step="5" value="' + E(F.secs) + '">'
      + '<p class="rplbl">Will run, in this order</p><div id="rpplan">' + previewHtml() + '</div>'
      + '<div class="tools"><button class="btn" type="button" data-rp="capture"' + (P.busy || !X ? " disabled" : "") + '>' + E(P.busy || "Capture") + '</button></div></article>';
    return h;
  }
  function browseHtml() {
    var B = L.rp.browse, X = Rp(), lim = X && X.limits ? X.limits.fileMax : 1048576, F = form();
    var have = {}; String(F.files || "").split("\n").forEach(function (p) { have[p.trim().replace(/^~\//, "")] = 1; });
    var h = '<div class="rpbrowse"><div class="lbhead"><b>~/' + E(B.dir || "") + '</b><button class="ghost" type="button" data-rp="unbrowse">Done</button></div>';
    if (B.busy) return h + '<p class="pmfine">Reading the folder…</p></div>';
    if (!B.ok) return h + '<p class="lb-warn">' + E(B.why) + '</p>' + (B.dir ? '<button class="ghost" type="button" data-rp="dir" data-dir="' + E(B.dir.split("/").slice(0, -1).join("/")) + '">Up</button>' : '') + '</div>';
    h += '<ul class="rpfs">' + (B.dir ? '<li><button type="button" class="rpfsrow" data-rp="dir" data-dir="' + E(B.dir.split("/").slice(0, -1).join("/")) + '"><b>↰</b><span>Up one folder</span></button></li>' : '');
    B.items.forEach(function (it) {
      if (it.dir) { h += '<li><button type="button" class="rpfsrow" data-rp="dir" data-dir="' + E(it.path) + '"' + (it.ok ? "" : " disabled") + '><b>▸</b><span>' + E(it.name) + '/</span></button></li>'; return; }
      var why = !it.ok ? "name not allowed" : it.size > lim ? "too big" : have[it.path] ? "added" : "";
      h += '<li><button type="button" class="rpfsrow' + (have[it.path] ? " on" : "") + '" data-rp="pick" data-path="' + E(it.path) + '"' + (why && why !== "added" ? " disabled" : "") + '><b>' + (have[it.path] ? "✓" : "+") + '</b><span>' + E(it.name) + '</span><small>' + E(why && why !== "added" ? why + " · " + size(it.size) : size(it.size)) + '</small></button></li>';
    });
    if (!B.items.length) h += '<li class="pmfine">This folder is empty.</li>';
    return h + '</ul>' + (B.more ? '<p class="pmfine">Only the first 400 entries are shown.</p>' : '') + '</div>';
  }

  function libraryHtml(list, V, sel) {
    var n = { all: list.length }; list.forEach(function (b) { n[b.status] = (n[b.status] || 0) + 1; });
    var h = '<section class="rpcol rplib" aria-label="Problems"><div class="lbhead"><b>Problems</b><button class="btn rpnew" type="button" data-rp="new">New problem</button></div>';
    if (!list.length) return h + '<div class="rpempty"><p><b>No problems kept yet.</b></p><p class="pmfine">Capture one: a title, the commands that show it (from the Console or typed), the files it needs. Repro Lab runs them once in a fresh folder and keeps everything to replay later.</p></div></section>';
    h += '<input id="rpq" type="search" placeholder="Search titles, commands, failures" aria-label="Search problems" value="' + EM(L.rp.q || "") + '">'
      + '<div class="rpfilters" role="group" aria-label="Show">' + FILTERS.filter(function (f) { return f[0] === "all" || n[f[0]] || V.f === f[0]; }).map(function (f) {
          return '<button type="button" data-rp="filter" data-f="' + f[0] + '" aria-pressed="' + (V.f === f[0]) + '" class="' + (V.f === f[0] ? "on" : "") + '">' + f[1] + ' <small>' + (n[f[0]] || 0) + '</small></button>';
        }).join("") + '</div>'
      + '<label class="rpsort">Sort <select id="rpsort">' + SORTS.map(function (s) { return '<option value="' + s[0] + '"' + (V.s === s[0] ? " selected" : "") + '>' + s[1] + '</option>'; }).join("") + '</select></label>';
    var shown = list.filter(function (b) { return V.f === "all" || b.status === V.f; });
    shown.sort(function (a, b) {
      if (V.s === "title") return a.title.localeCompare(b.title);
      if (V.s === "status") return (RANK[a.status] - RANK[b.status]) || b.at - a.at;
      if (V.s === "time") return runMs(b) - runMs(a);
      return b.at - a.at;
    });
    var q = String(L.rp.q || "").toLowerCase();
    h += '<div class="rplist">' + shown.map(function (b) {
      var k = (b.title + " " + b.cmds.join(" ") + " " + (b.sig || "")).toLowerCase(), hide = q && k.indexOf(q) < 0;
      return '<button type="button" class="rprow' + (b.id === sel ? " on" : "") + '" data-rp="sel" data-id="' + EM(b.id) + '" data-k="' + EM(k) + '" aria-pressed="' + (b.id === sel) + '"' + (hide ? " hidden" : "") + '>'
        + '<span class="rprowt"><b>' + EM(b.title) + '</b>' + chip(b.status) + '</span>'
        + '<small>' + EM(new Date(b.at).toLocaleDateString()) + ' · ' + b.paths.length + ' file' + (b.paths.length === 1 ? "" : "s") + ' · ' + b.lines + ' lines' + (runMs(b) ? ' · ' + sec(runMs(b)) : '') + (L.rp.mins[b.id] ? ' · shrinking' : '') + '</small>'
        + (b.sig ? '<code>' + EM(sigText(b.sig)) + '</code>' : '') + '</button>';
    }).join("") + (shown.length ? '' : '<p class="pmfine rpnone">None ' + EM((FILTERS.filter(function (f) { return f[0] === V.f; })[0] || ["", ""])[1].toLowerCase()) + '. <button class="ghost" type="button" data-rp="filter" data-f="all">Show all</button></p>')
      + '<p class="pmfine rpnohit" hidden>Nothing matches the search.</p></div></section>';
    return h;
  }

  function tabsOf(b) {
    var t = [["overview", "Overview"], ["commands", "Commands"]];
    if (b.paths.length) t.push(["files", "Files"]);
    t.push(["output", "Output"]);
    if (b.env) t.push(["env", "Environment"]);
    if ((b.history || []).length) t.push(["replays", "Replays"]);
    if (b.minimized) t.push(["min", "Smallest case"]);
    if (b.hypothesis) t.push(["cause", "Cause"]);
    if (b.fixedBy || b.proven) t.push(["fix", "Fix"]);
    return t;
  }
  function detailHtml(b) {
    var P = L.rp, tabs = tabsOf(b), tab = tabs.some(function (t) { return t[0] === P.tab; }) ? P.tab : "overview", r = lastRun(b), h;
    h = '<section class="rpcol rpmain" aria-label="The chosen problem"><div class="lbhead rptop"><b>' + EM(b.title) + '</b>' + chip(b.status) + '</div>'
      + '<div class="rptabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-rp="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === tab) + '" class="' + (t[0] === tab ? "on" : "") + '">' + t[1] + '</button>'; }).join("") + '</div><div class="rppane" role="tabpanel">';
    if (tab === "overview") {
      h += '<dl class="rpfacts"><dt>Expected</dt><dd>' + (b.expect === "pass" ? "It should work" : "It should fail (a failure to fix)") + '</dd>'
        + '<dt>Kept</dt><dd>' + EM(new Date(b.at).toLocaleString()) + ' from ' + EM(b.source === "forge" ? "a Forge build" : b.source === "console" ? "the Console" : b.source) + '</dd>'
        + '<dt>Files</dt><dd>' + b.paths.length + ' (' + b.lines + ' lines)</dd><dt>Time limit</dt><dd>' + EM(b.secs) + ' s per command</dd>'
        + '<dt>Failure</dt><dd><code>' + EM(b.sig ? sigText(b.sig) : "none") + '</code></dd>'
        + (r ? '<dt>Last run</dt><dd>' + EM(viaLabel(r.via)) + ': exit ' + EM(r.code) + ', ' + sec(r.ms) + ((b.history || []).length ? ', ' + EM(VW(b.history[b.history.length - 1].verdict)) : '') + '</dd>' : '')
        + (b.proven ? '<dt>Proven</dt><dd class="lb-ok">' + EM(proofText(b.proven)) + '</dd>' : '')
        + (b.card ? '<dt>Core card</dt><dd><code>' + EM(b.card.id) + '</code> · ' + EM(b.card.ok ? "kept" + (b.card.trust ? " (" + b.card.trust + ")" : "") : b.card.queued ? "waiting for Core" : "not kept: " + (b.card.why || "no answer")) + '</dd>' : '')
        + (b.exported ? '<dt>Exported</dt><dd><code>' + EM(b.exported.path) + '</code><br>' + size(b.exported.bytes) + ' · ' + b.exported.files + ' files · SHA-256 <code>' + EM(b.exported.sha256) + '</code></dd>' : '')
        + '</dl><p class="rplbl">Change</p><label class="rplbl" for="rpname">Title</label><input id="rpname" maxlength="120" value="' + EM(b.title) + '">'
        + '<div class="rpedit"><label>What should happen <select id="rpeexp"><option value="fail"' + (b.expect !== "pass" ? " selected" : "") + '>It should fail</option><option value="pass"' + (b.expect === "pass" ? " selected" : "") + '>It should work</option></select></label>'
        + '<label>Seconds per command <input id="rpesecs" class="rpsecs" type="number" inputmode="numeric" min="5" max="3600" step="5" value="' + EM(b.secs) + '"></label></div>'
        + '<div class="tools"><button class="ghost" type="button" data-rp="save" data-id="' + EM(b.id) + '">Save changes</button></div>'
        + '<p class="pmfine">The files, the commands and what was seen stay as captured; a change there is a new problem.</p>';
    } else if (tab === "commands") {
      h += '<ol class="rpplan">' + b.cmds.map(function (c) { return '<li><code>' + EM(c) + '</code></li>'; }).join("") + '</ol><p class="pmfine">In a fresh folder with the problem\'s files; each may take up to ' + EM(b.secs) + ' s, the first that fails ends the run.</p>';
    } else if (tab === "files") {
      h += '<ul class="rpchecks">' + b.paths.map(function (p) { var s = (b.sha || {})[p] || ""; return '<li class="ok"><b>▤</b><code>' + EM(p) + '</code><small title="' + EM(s) + '">SHA-256 ' + EM(s.slice(0, 16)) + '…</small></li>'; }).join("") + '</ul>'
        + (P.texts && P.texts.id === b.id ? P.texts.files.map(function (f) { return '<p class="rplbl">' + EM(f.path) + '</p><pre class="rpout">' + EM(f.text.length > 20000 ? f.text.slice(0, 20000) + "\n… (" + size(f.text.length) + " in all)" : f.text) + '</pre>'; }).join("")
          : '<div class="tools"><button class="ghost" type="button" data-rp="texts" data-id="' + EM(b.id) + '">Show what they hold</button></div>');
    } else if (tab === "output") {
      var lg = P.full && P.full.id === b.id ? P.full : null;
      h += r ? '<p class="pmfine">' + EM(viaLabel(r.via)) + ' · exit ' + EM(r.code) + ' · ' + sec(r.ms) + (r.cut ? ' · the output was longer: this is its end' : '') + '</p><pre class="rpout" id="rpout">' + EM(r.out || "(nothing printed)") + '</pre>'
        + '<div class="tools lbbtns"><button class="ghost" type="button" data-rp="copy">Copy</button>' + '<button class="ghost" type="button" data-google-of="rpout" data-google-what="what this problem printed">Google</button>' + (r.log ? '<button class="ghost" type="button" data-rp="fulllog" data-id="' + EM(b.id) + '"' + (lg && lg.busy ? " disabled" : "") + '>' + (lg && lg.busy ? "Reading the log…" : "The whole log (" + size(r.log.bytes) + ")") + '</button>' : '') + '</div>' : '<p class="pmfine">No run yet.</p>';
      if (lg && lg.text != null) h += '<p class="rplbl">~/meridian-repro/' + EM(b.id) + '/logs/' + EM(lg.name) + ' · ' + size(lg.bytes) + (lg.from ? ' · its last ' + size(lg.bytes - lg.from) : '') + '</p><pre class="rpout rplog">' + EM(lg.text) + '</pre>';
      else if (lg && lg.why) h += '<p class="lb-warn">' + EM(lg.why) + '</p>';
    } else if (tab === "env") {
      var e = b.env;
      h += '<dl class="rpfacts"><dt>Android</dt><dd>' + EM(known(e.android)) + '</dd><dt>Device</dt><dd>' + EM(known(e.model)) + '</dd><dt>Kernel</dt><dd>' + EM(known(e.kernel)) + '</dd><dt>Termux</dt><dd>' + EM(known(e.termux)) + '</dd><dt>Packages</dt><dd><code>' + EM(known(e.pkgs)) + '</code></dd>'
        + Object.keys(e.tools || {}).map(function (k) { return '<dt>' + EM(k) + '</dt><dd>' + EM(e.tools[k] || "not found") + '</dd>'; }).join("")
        + '</dl>' + (Object.keys(e.env || {}).length ? '<p class="rplbl">Environment (secrets left out)</p><pre class="rpout">' + EM(Object.keys(e.env).map(function (k) { return k + "=" + e.env[k]; }).join("\n")) + '</pre>' : '')
        + (b.checkedAt && b.checkedAt !== e.hash ? '<p class="pmfine">Rechecked since on a changed Termux.</p>' : '');
    } else if (tab === "replays") {
      h += '<ul class="rphistory">' + b.history.slice().reverse().map(function (x) {
        return '<li><b class="v-' + EM(x.verdict) + '">' + EM(VW(x.verdict)) + '</b><small>' + EM(new Date(x.at).toLocaleString()) + ' · ' + (x.via === "sandbox" ? "Sandbox" : "Termux") + (x.code != null ? ' · exit ' + EM(x.code) : '') + (x.ms ? ' · ' + sec(x.ms) : '') + (x.env ? ' · after an update' : '') + '</small></li>';
      }).join("") + '</ul>';
    } else if (tab === "min") {
      var m = b.minimized;
      h += '<p class="pmfine">' + m.lines + ' of ' + b.lines + ' lines still give the same failure · ' + m.runs + ' runs' + (m.ms ? ' · ' + dur(m.ms) : '') + (m.stopped ? ' · stopped early: the best found is kept' : '') + '</p><pre class="rpout">' + EM(m.excerpt) + '</pre>';
    } else if (tab === "cause") {
      h += '<p class="lb-warn">A hypothesis, not verified</p><p>' + EM(b.hypothesis.text) + '</p><p class="pmfine">' + EM(b.hypothesis.model || "model") + (b.hypothesis.slot ? ' · slot ' + EM(b.hypothesis.slot) : '') + (b.hypothesis.used ? ' · context: ' + EM((b.hypothesis.used.cards || 0) + " library cards, " + b.hypothesis.used.fixes + " proven fixes, " + b.hypothesis.used.examples + " examples, " + b.hypothesis.used.reasoner + " Reasoner hypotheses") : '') + ' · ' + EM(new Date(b.hypothesis.at).toLocaleString()) + ' · read ' + EM(b.hypothesis.from || "the output") + '</p>';
    } else if (tab === "fix") {
      h += (b.fixedBy ? '<p class="lb-ok">Fixed by recipe <code>' + EM(b.fixedBy) + '</code>: a replay after it no longer failed.</p>' : '')
        + (b.proven ? '<p class="lb-ok">' + EM(proofText(b.proven)) + '</p><p class="pmfine">Measured in the Sandbox and in Termux on this phone: Core keeps the card as OBSERVED, not phone-VERIFIED.</p>'
          : '<p class="pmfine">Not proven yet. The proof: a failure recorded by a finished run, a change since (a recipe or an update), then ' + (W.MeridianRepro && MeridianRepro.limits ? MeridianRepro.limits.proofRuns : 3) + ' Sandbox runs and one Termux run that all pass.</p>');
    }
    return h + '</div></section>';
  }
  function railHtml(b) {
    var P = L.rp, X = Rp(), busy = P.busyFor[b.id], m = P.mins[b.id], dt = X.debugTarget ? X.debugTarget(b) : null;
    var dis = busy ? " disabled" : "", canMin = b.status === "failing" && b.lines >= 2;
    var sbWhy = !W.MeridianEngines.has("run", "code") ? "The Sandbox is not in this app." : !(b.minimized ? b.minimized.paths : b.paths).length ? "It runs a problem's files; this one has none." : "";
    var h = '<aside class="rpcol rprail" aria-label="What to do"><b>Work on it</b>' + (busy ? '<p class="lb-warn">' + EM(busy) + '</p>' : '')
      + '<div class="rpacts">'
      + '<button class="btn" type="button" data-rp="replay" data-id="' + EM(b.id) + '"' + dis + '>Replay</button>'
      + '<button class="ghost" type="button" data-rp="sandbox" data-id="' + EM(b.id) + '"' + (dis || (sbWhy ? " disabled" : "")) + '>Replay in the Sandbox</button>'
      + (m ? '<button class="ghost danger" type="button" data-rp="stop" data-id="' + EM(b.id) + '">Stop shrinking</button>'
           : '<button class="ghost" type="button" data-rp="min" data-id="' + EM(b.id) + '"' + (dis || (canMin ? "" : " disabled")) + '>Smallest case</button>')
      + '<button class="ghost" type="button" data-rp="prove" data-id="' + EM(b.id) + '"' + (dis || (sbWhy ? " disabled" : "")) + '>Prove the fix</button>'
      + '<button class="ghost" type="button" data-rp="explain" data-id="' + EM(b.id) + '"' + dis + '>Likely cause</button>'
      + '<button class="ghost" type="button" data-rp="fix" data-id="' + EM(b.id) + '"' + (Rc() ? "" : " disabled") + '>Fix recipe</button>'
      + (dt ? '<button class="ghost" type="button" data-rp="debug" data-id="' + EM(b.id) + '">Debug ' + EM(dt.path.split("/").pop()) + (dt.line ? ' at line ' + dt.line : '') + '</button>' : '')
      + '<button class="ghost" type="button" data-rp="export" data-id="' + EM(b.id) + '"' + dis + '>Export</button>'
      + '<button class="ghost danger" type="button" data-rp="del" data-id="' + EM(b.id) + '">' + (P.sure === b.id ? "Tap again to delete" : "Delete") + '</button></div>'
      + (m ? '<p class="lb-warn rpminp" data-min="' + EM(b.id) + '">' + minText(m) + '</p>' : '')
      + (sbWhy ? '<p class="pmfine">Sandbox: ' + EM(sbWhy) + '</p>' : '<p class="pmfine">The Sandbox runs it in a wiped folder with memory, CPU and time limits; it does not cut the network.</p>')
      + (canMin || m ? '' : '<p class="pmfine">The smallest case needs a failure and at least two lines of files.</p>')
      + (P.sure === b.id ? '<p class="lb-warn">This deletes “' + EM(b.title) + '” and its folder ~/meridian-repro/' + EM(b.id) + ' (its files, smallest case, logs and manifest). Exports in Downloads stay.</p>' : '');
    return h + '</aside>';
  }
  function proofText(pv) { return "Proven (" + (pv.protocol || "one Sandbox pass, before 3.0.1.4") + "): " + (pv.sandbox ? pv.sandbox + " Sandbox runs and " + pv.termux + " Termux run passed" : "it no longer failed in the Sandbox") + (pv.recipe ? ", recipe " + pv.recipe : "") + " · " + new Date(pv.at).toLocaleString(); }
  function minText(m) { return "Shrinking: " + m.runs + " runs, best " + m.best + " of " + m.of + " lines" + (m.ms ? ", " + dur(m.ms) : "") + (m.stopping ? " · stopping after this run" : ""); }
  function recheckHtml() {
    var P = L.rp, R = P.rc;
    if (R) {
      return '<div class="lbissues rprc"><p class="lb-warn" id="rprc">' + recheckText() + '</p><div class="rpbar"><i style="width:' + (R.of ? Math.round(100 * R.done / R.of) : 0) + '%"></i></div>'
        + (R.ctl.cancelled ? '' : '<div class="tools lbbtns"><button class="ghost" type="button" data-rp="pause">' + (R.ctl.paused ? "Resume" : "Pause") + '</button><button class="ghost danger" type="button" data-rp="cancel">Cancel</button></div>') + '</div>';
    }
    if (!(P.recheck && P.recheck.list.length)) return "";
    var n = P.recheck.list.length, est = P.recheck.list.reduce(function (s, b) { return s + (runMs(b) || 0); }, 0);
    return '<div class="lbissues"><p class="lb-warn">Termux or its tools changed since ' + n + ' problem' + (n > 1 ? "s were" : " was") + ' kept.' + (est ? ' Their last runs took ' + dur(est) + ' together.' : '') + '</p><button class="btn" type="button" data-rp="recheck">Recheck them</button></div>';
  }
  function recheckText() {
    var R = L.rp.rc, left = R.of - R.done, el = Date.now() - R.t0, est = R.done ? (R.ms / R.done) * left : R.est * left / Math.max(1, R.of);
    return (R.ctl.cancelled ? "Cancelling after this problem · " : R.ctl.paused ? "Paused (after this problem) · " : "Rechecking · ") + R.done + " of " + R.of + " · " + dur(el) + " so far" + (left && !R.ctl.cancelled ? " · about " + dur(est) + " left" + (R.done ? "" : " (from their last runs)") : "");
  }

  function reproHtml() {
    L.page = "repro";
    var P = L.rp, X = Rp(), list = X ? X.list() : [], V = view();
    if (P.sel && !list.some(function (b) { return b.id === P.sel; })) P.sel = null;
    if (!P.sel && list.length) P.sel = list[0].id;
    var b = P.sel ? list.filter(function (x) { return x.id === P.sel; })[0] : null, nf = list.filter(function (x) { return x.status === "failing" || x.status === "changed"; }).length;
    var h = '<div class="stack plab rplab" id="plab"><section class="rphero"><div class="rpart" aria-hidden="true"><i></i><i></i><b>R</b></div><div class="rpcopy"><small>Parallel · Engineering</small><h2>Repro Lab</h2>'
      + '<p>Evidence · Replay · Reduction · Verification. Every problem as a package that runs again: its files, its exact commands, what came out and the environment.</p>'
      + '<div class="rpchips"><span>' + list.length + ' kept</span>' + (nf ? '<span class="bad">' + nf + ' failing</span>' : '') + '<span class="' + (typeof MeridianPage.need("parallel.doctorRun") === "function" ? "good" : "bad") + '">' + (typeof MeridianPage.need("parallel.doctorRun") === "function" ? "Termux linked" : "No Termux runner") + '</span><span>Runs only when you tap</span></div></div></section>'
      + recheckHtml();
    if (P.cap || !list.length) h += captureHtml();
    h += '<div class="rpwb">' + libraryHtml(list, V, P.sel) + (b ? detailHtml(b) + railHtml(b) : '') + '</div>';
    return h + '<pre class="lblog" id="lablog">' + E(P.log.join("\n")) + '</pre></div>';
  }
  function rsay(t) { var X = W.MeridianRepro; try { if (X && X.clean) t = X.clean(t); } catch (e) { } L.rp.log.push(t); if (L.rp.log.length > 60) L.rp.log.shift(); var el = $("lablog"); if (el) { el.textContent = L.rp.log.join("\n"); el.scrollTop = el.scrollHeight; } }
  /* a long job on one problem: its buttons wait, the rest of the page does not */
  function work(rid, label, p) {
    var P = L.rp; P.busyFor[rid] = label; repaint();
    return p.then(function (x) { delete P.busyFor[rid]; repaint(); return x; }, function (e) { delete P.busyFor[rid]; rsay(label.replace(/…$/, "") + " stopped: " + (e && e.message || e)); repaint(); return null; });
  }
  function title(rid) { var b = Rp().get(rid); return b ? "“" + b.title + "”" : "It"; }
  function capture() {
    var P = L.rp, X = Rp(), F = form(), cmds = plan();
    if (!cmds.length) { rsay("Tick a command or type one: a problem needs at least one command that shows it."); return; }
    var paths = String(F.files || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
    P.busy = paths.length ? "Checking the files…" : "Running the commands…"; repaint();
    (paths.length ? X.checkPaths(paths) : Promise.resolve({ ok: true, rows: [] })).then(function (c) {
      if (!c.ok) { P.checked = c; P.busy = ""; rsay("Not captured: " + (c.why || "fix the files marked ✗ first.")); repaint(); return null; }
      P.checked = paths.length ? c : null;
      P.busy = "Reading " + c.rows.length + " file" + (c.rows.length === 1 ? "" : "s") + "…"; repaint();
      return X.readHome(c.rows.map(function (r) { return r.path; })).then(function (files) {
        P.busy = "Running the commands…"; repaint();
        return X.capture({ title: F.title.trim() || cmds[0], cmds: cmds, files: files, source: "console", secs: F.secs, expect: F.expect });
      });
    }).then(function (r) {
      P.busy = ""; if (!r) return;
      if (r.ok) { rsay("Kept: " + r.bundle.title + " (" + (STATUS[r.bundle.status] || r.bundle.status) + ")."); P.sel = r.bundle.id; P.tab = "output"; P.cap = false; P.form = null; P.checked = null; P.browse = null; }
      else rsay(r.why);
      repaint();
    });
  }
  /* progress in place: a full repaint every second would swap Pause and Cancel under the finger */
  function progress() {
    var R = L.rp.rc, el = $("rprc"), bar = D.querySelector("#plab .rprc .rpbar i");
    if (!R || !el) { repaint(); return; }
    el.textContent = recheckText(); if (bar) bar.style.width = (R.of ? Math.round(100 * R.done / R.of) : 0) + "%";
  }
  function recheck() {
    var P = L.rp, X = Rp(), list = (P.recheck && P.recheck.list) || [];
    P.rc = { ctl: { paused: false, cancelled: false }, done: 0, of: list.length, ms: 0, t0: Date.now(), est: list.reduce(function (s, b) { return s + (runMs(b) || 0); }, 0) };
    var tick = W.MeridianClock.every(1, function () { var el = $("rprc"); if (el && P.rc) el.textContent = recheckText(); }, { name: "fixer.recheck" });
    rsay("Rechecking after the update…"); repaint();
    X.recheckAll(function (x) { P.rc.done = x.done; P.rc.of = x.of; P.rc.ms = x.ms; if (x.item) rsay(x.item.title + ": " + VW(x.item.verdict) + " (" + sec(x.item.ms) + ")"); progress(); }, P.rc.ctl).then(function (res) {
      if (tick && tick.stop) tick.stop();
      var el = Date.now() - P.rc.t0; P.rc = null; P.recheck = null;
      rsay(res.length + " rechecked in " + dur(el) + (res.cancelled ? "; the rest was left as it was (cancelled)." : ".")); repaint();
    });
  }
  function actRepro(a, rid, btn) {
    var P = L.rp, X = Rp(); if (!X) return;
    if (a === "del" && P.sure !== rid) { P.sure = rid; repaint(); return; }   /* a delete is asked twice, with what goes */
    if (P.sure) { P.sure = null; if (a !== "del") repaint(); }
    if (a === "new") { P.cap = true; repaint(); var t = $("rptitle"); if (t) { t.focus(); t.scrollIntoView({ block: "center" }); } return; }
    if (a === "close") { P.cap = false; P.browse = null; repaint(); return; }
    if (a === "capture") { capture(); return; }
    if (a === "check") {
      var ps = String(form().files || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
      if (!ps.length) { rsay("Type or browse the files first."); return; }
      P.checking = true; repaint();
      X.checkPaths(ps).then(function (c) { P.checking = false; P.checked = c; rsay(c.ok ? "The files are fine: " + c.rows.length + ", " + size(c.total) + "." : "Some files cannot be kept: see the marks."); repaint(); });
      return;
    }
    if (a === "browse" || a === "dir") {
      var dir = a === "dir" ? btn.getAttribute("data-dir") || "" : (P.browse && P.browse.dir) || "";
      P.browse = { dir: dir, busy: true, items: [] }; repaint();
      X.browse(dir).then(function (r) { if (!P.browse) return; P.browse = r; repaint(); });
      return;
    }
    if (a === "unbrowse") { P.browse = null; repaint(); return; }
    if (a === "pick") {
      var F = form(), path = btn.getAttribute("data-path"), lines = String(F.files || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
      var at = lines.indexOf(path); if (at >= 0) lines.splice(at, 1); else lines.push(path);
      F.files = lines.join("\n"); P.checked = null; repaint(); return;
    }
    if (a === "sel") { P.sel = rid; P.texts = null; P.full = null; repaint(); var m = D.querySelector("#plab .rpmain"); if (m && W.innerWidth < 760) m.scrollIntoView({ block: "start" }); return; }
    if (a === "tab") { P.tab = btn.getAttribute("data-tab"); repaint(); return; }
    if (a === "filter") { var v = view(); v.f = btn.getAttribute("data-f"); saveView(v); repaint(); return; }
    if (a === "recheck") { recheck(); return; }
    if (a === "pause") { if (P.rc) { P.rc.ctl.paused = !P.rc.ctl.paused; rsay(P.rc.ctl.paused ? "Recheck paused: it waits after the problem it is on." : "Recheck resumed."); repaint(); } return; }
    if (a === "cancel") { if (P.rc) { P.rc.ctl.cancelled = true; P.rc.ctl.paused = false; rsay("Recheck cancelled: the problem it is on finishes, the rest is left."); repaint(); } return; }
    if (a === "copy") { var o = $("rpout"); try { W.navigator.clipboard.writeText(o ? o.textContent : ""); rsay("Copied."); } catch (e) { rsay("Could not copy."); } return; }
    if (a === "save") {
      X.update(rid, { title: ($("rpname") || {}).value, secs: ($("rpesecs") || {}).value, expect: ($("rpeexp") || {}).value }).then(function (b) { rsay(b ? "Saved: " + b.title + " (" + (STATUS[b.status] || b.status) + ", " + b.secs + " s per command)." : "No such problem."); repaint(); });
      return;
    }
    if (a === "texts") { work(rid, "Reading its files…", X.files(X.get(rid)).then(function (fs) { P.texts = { id: rid, files: fs }; })); return; }
    if (a === "fulllog") {
      P.full = { id: rid, busy: true }; repaint();
      X.readLog(rid).then(function (r) { P.full = r && r.ok ? { id: rid, name: r.name, text: r.text, bytes: r.bytes, from: r.from } : { id: rid, why: r ? r.why : "No such problem." }; repaint(); });
      return;
    }
    if (a === "stop") { X.stop(rid); if (P.mins[rid]) P.mins[rid].stopping = true; var pe = D.querySelector('#plab [data-min="' + rid + '"]'); if (pe) pe.textContent = minText(P.mins[rid]); return; }
    if (a === "replay") { rsay("Replaying " + title(rid) + " in Termux…"); work(rid, "Replaying…", X.replay(rid).then(function (r) { rsay(r ? "Replay: " + VW(r.verdict) + " (" + sec(r.run.ms) + ")." : "Termux did not answer."); P.tab = "output"; })); return; }
    if (a === "sandbox") { rsay("Replaying " + title(rid) + " in the Sandbox…"); work(rid, "In the Sandbox…", X.sandbox(rid).then(function (r) { rsay(!r ? "No such problem." : r.ok ? "Sandbox: " + VW(r.verdict) + (r.verdict === "gone" || r.verdict === "passes" ? " (one run is not a proof: Prove the fix runs the whole protocol)." : ".") : r.why); if (r && r.ok) P.tab = "output"; })); return; }
    if (a === "prove") { rsay("Proving " + title(rid) + "…"); work(rid, "Proving…", X.prove(rid, function (s) { rsay("Proof: run " + s.done + " of " + s.of + " (" + (s.via === "sandbox" ? "Sandbox" : "Termux") + "): " + s.state + "."); }).then(function (r) { rsay(!r ? "No such problem." : r.proven ? "Proven: every run passed. Core keeps the card as OBSERVED." : r.why); if (r && r.proven) P.tab = "fix"; })); return; }
    if (a === "min") {
      P.mins[rid] = { runs: 0, best: 0, of: 0, ms: 0 }; repaint();
      X.minimize(rid, function (p) { var m = P.mins[rid]; if (!m) return; m.runs = p.runs; m.best = p.best; m.of = p.of; m.ms = p.ms; var el = D.querySelector('#plab [data-min="' + rid + '"]'); if (el) el.textContent = minText(m); })
        .then(function (m) { delete P.mins[rid]; if (m && m.refused) { rsay(m.why); repaint(); return; } rsay(m ? "Smallest case of " + title(rid) + ": " + m.lines + " of " + m.of + " lines, " + m.runs + " runs" + (m.stopped ? " (stopped: the best found is kept)" : "") + (m.unresolved ? " " + m.unresolved + " tries did not finish and count as unknown." : "") + (m.why ? " " + m.why : "") + "." : "It is already being shrunk, or could not be."); if (m && P.sel === rid) P.tab = "min"; repaint(); },
              function (e) { delete P.mins[rid]; rsay("Shrinking stopped: " + (e && e.message || e)); repaint(); });
      return;
    }
    if (a === "explain") { rsay("Asking the main model…"); work(rid, "Asking the model…", X.explain(rid).then(function (r) { if (!r.ok) rsay(r.why); else P.tab = "cause"; })); return; }
    if (a === "debug") {
      var dt = X.debugTarget(rid);
      if (!dt) return;
      rsay(W.MeridianDebug.open({ file: dt.file, line: dt.line }) ? "Opened " + dt.path + (dt.line ? " at line " + dt.line : "") + " in the Debugger (the package's copy; nothing runs until you start it)." : "The Debugger page is not loaded.");
      return;
    }
    if (a === "fix") {
      var b = X.get(rid); if (!b || !Rc()) return;
      L.fixFor = rid; L.page = "recipes"; L.tab = "words"; L.draft = null; L.log = [];
      var tab = MeridianPage.need("parallel.fixerTab"); if (typeof tab === "function") tab("recipes"); else repaint();   /* Recipes is a tab of the Fixer page */
      setTimeout(function () { var w = $("lbwords"); if (w) w.value = "Fix this problem: " + b.title + ". Failure: " + b.sig + ". Commands: " + b.cmds.join(" ; ") + (b.hypothesis ? ". Likely cause: " + b.hypothesis.text : "") + (b.minimized ? "\nSmallest case:\n" + b.minimized.excerpt : ""); }, 60);
      return;
    }
    if (a === "export") {
      rsay("Exporting " + title(rid) + "…");
      work(rid, "Exporting…", X.export(rid).then(function (r) { rsay(r.ok ? "Exported to " + r.path + ": " + size(r.bytes) + ", " + r.files + " files, archive tested, manifest in it, SHA-256 " + r.sha256 + "." + (r.warn ? " Careful: " + r.warn + "." : "") : "Not exported: " + r.why + "."); }));
      return;
    }
    if (a === "del") { var tt = title(rid); X.remove(rid).then(function () { rsay(tt + " deleted."); if (P.sel === rid) P.sel = null; repaint(); }); }
  }
  /* Forge's "Keep as a problem" and anything else that kept one: show it */
  function openProblem(rid) {
    L.rp.sel = rid; L.rp.tab = "output"; L.rp.cap = false; L.page = "repro";
    var tab = MeridianPage.need("parallel.fixerTab"); if (typeof tab === "function") tab("repro"); else repaint();   /* Reproduce is a tab of the Fixer page (was Labs › Reproduce) */
  }

  /* ---------------------------------------------------------------- wiring */
  function bind() {
    if (Rp() && typeof MeridianPage.need("parallel.doctorRun") === "function") Rp().use(MeridianPage.need("parallel.doctorRun")());
    if (L.page === "repro") order();
    if (L.page === "repro" && Rp() && !L.rp.asked) { L.rp.asked = true; Rp().needsRecheck().then(function (n) { if (n.list.length) { L.rp.recheck = n; repaint(); } }); }
  }
  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("#plab [data-lab],#plab [data-labtab],#plab [data-labopen],#plab [data-labdel],#plab [data-rp]"); if (!b || b.disabled) return;
    var a = function (n) { return b.getAttribute(n); };
    if (a("data-labtab")) { L.tab = a("data-labtab"); repaint(); return; }
    if (a("data-labopen")) { L.draft = Rc().get(a("data-labopen")); L.review = null; L.log = []; repaint(); return; }
    if (a("data-labdel")) { Rc().remove(a("data-labdel")); if (L.draft && L.draft.id === a("data-labdel")) L.draft = null; repaint(); return; }
    if (a("data-lab")) { actRecipe(a("data-lab"), b); return; }
    if (a("data-rp")) actRepro(a("data-rp"), a("data-id"), b);
  });
  /* the ticked commands, numbered in the order they run (oldest first: the list is newest first) */
  function order() {
    var on = [].slice.call(D.querySelectorAll("#plab [data-rph]")).filter(function (c) { return c.checked; }).reverse();
    D.querySelectorAll("#plab .rpn").forEach(function (n) { n.textContent = ""; });
    on.forEach(function (c, i) { c.parentNode.querySelector(".rpn").textContent = String(i + 1); });
  }
  function replan() { var el = $("rpplan"); if (el) el.innerHTML = previewHtml(); }
  /* what is typed into the capture form is kept, so a repaint (a check, the browser, a finished run) does not lose it */
  var FIELDS = { rptitle: "title", rpcmds: "cmds", rpfiles: "files", rpsecs: "secs" };
  D.addEventListener("change", function (ev) {
    var t = ev.target; if (!t.closest || !t.closest("#plab")) return;
    if (t.hasAttribute("data-rph")) { form().picked[t.getAttribute("data-rph")] = t.checked; order(); replan(); return; }
    if (t.name === "rpexp") { form().expect = t.value; return; }
    if (t.id === "rpsort") { var v = view(); v.s = t.value; saveView(v); repaint(); }
  });
  D.addEventListener("input", function (ev) {
    var t = ev.target; if (!t.closest || !t.closest("#plab")) return;
    if (FIELDS[t.id]) { form()[FIELDS[t.id]] = t.value; if (t.id === "rpfiles") L.rp.checked = null; if (t.id === "rpcmds" || t.id === "rpsecs") replan(); return; }
    var q = t.value.trim().toLowerCase();
    if (t.id === "rpfind") { L.rp.find = t.value; D.querySelectorAll("#plab .rpcmd").forEach(function (r) { r.hidden = !!q && r.querySelector("code").textContent.toLowerCase().indexOf(q) < 0; }); return; }
    if (t.id === "rpq") {
      L.rp.q = t.value; var any = false;
      D.querySelectorAll("#plab .rprow").forEach(function (r) { r.hidden = !!q && r.getAttribute("data-k").indexOf(q) < 0; if (!r.hidden) any = true; });
      var none = D.querySelector("#plab .rpnohit"); if (none) none.hidden = any || !D.querySelector("#plab .rprow");
    }
  });
  (function css() {
    var s = D.createElement("style");
    s.textContent = [
      ".plab textarea,.plab input:not([type=checkbox]){width:100%;box-sizing:border-box;margin:4px 0}.lbtabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.lbtabs button{padding:6px 12px;border-radius:999px;border:1px solid var(--pm-edge,rgba(255,255,255,.12));background:transparent;color:inherit}",
      ".lbtabs button.on{background:var(--accent,#a78bfa);color:#08060f;border-color:transparent}.lbhist{max-height:34vh;overflow:auto;display:flex;flex-direction:column;gap:2px;margin:6px 0}.lbchk{display:flex;gap:8px;align-items:flex-start;font-size:13px}",
      ".lbchk code,.lbline,.lbstep code{font:12px/1.4 ui-monospace,monospace;overflow-wrap:anywhere}.lbline{display:block;padding:4px 8px;margin:3px 0;border-radius:8px;background:var(--pm-tile,rgba(255,255,255,.045))}",
      ".lbhead{display:flex;justify-content:space-between;gap:8px;align-items:center}.lbhead input{flex:1;font-weight:700}.lbst{font-style:normal;font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}",
      ".lbst.proven,.lbst.fixed{color:var(--pm-ok,#3ddc84)}.lbst.tested{color:var(--accent,#a78bfa)}.lbst.failing,.lbst.changed{color:var(--pm-er,#ff6b6b)}.lbst.draft{opacity:.7}",
      ".lbsub{margin:10px 0 2px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;opacity:.7}.lbstep{display:grid;grid-template-columns:22px 1fr;gap:8px;padding:6px 8px;margin:4px 0;border-radius:10px;background:var(--pm-tile,rgba(255,255,255,.045));border-left:3px solid transparent}",
      ".lbstep small{display:block;opacity:.72;font-size:11px;margin-top:2px}.lbstep.k-read{border-left-color:rgba(255,255,255,.18)}.lbstep.k-change{border-left-color:var(--accent,#a78bfa)}.lbstep.k-transient{border-left-color:var(--pm-warn,#ffb347)}",
      ".lbstep.k-unknown,.lbstep.irr{border-left-color:var(--pm-warn,#ffb347)}.lbstep.k-refused{border-left-color:var(--pm-er,#ff6b6b)}.lbn{font-weight:800;opacity:.6}.lbundo code{opacity:.85}.lbirr{color:var(--pm-warn,#ffb347)!important;opacity:1!important}",
      ".lbissues{margin:8px 0;padding:8px 10px;border-radius:10px;background:var(--pm-tile,rgba(255,255,255,.045))}.lbissues p{margin:3px 0;font-size:13px}.lb-refuse{color:var(--pm-er,#ff6b6b)}.lb-confirm,.lb-warn,.lb-draft{color:var(--pm-warn,#ffb347)}.lb-ok{color:var(--pm-ok,#3ddc84)}",
      ".lbbtns{flex-wrap:wrap;gap:6px}.lblog{font:11px/1.45 ui-monospace,monospace;white-space:pre-wrap;max-height:30vh;overflow:auto;opacity:.85;margin:6px 0 0}.lblog:empty{display:none}.lbrow{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--pm-edge,rgba(255,255,255,.08))}.lbrow small{display:block;opacity:.65;font-size:11px}",
      /* Repro Lab. Theme colours only (light and dark); room below the page for the orb and Aurora's button */
      ".lbhist>.lbchk{flex:none}.rplab{padding-bottom:calc(180px + env(safe-area-inset-bottom,0px))}.rplab [hidden]{display:none!important}",
      ".rphero{position:relative;display:flex;align-items:center;min-height:120px;padding:16px 118px 16px 16px;box-sizing:border-box;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:18px;overflow:hidden;background:radial-gradient(ellipse at 84% 42%,rgba(130,70,230,.28),transparent 52%),radial-gradient(ellipse at 12% 92%,rgba(20,170,230,.18),transparent 46%),var(--plate,#1e212b)}",
      ".rpcopy{position:relative;z-index:1;min-width:0}.rpcopy small{color:var(--accent,#3b9eff);letter-spacing:.14em;text-transform:uppercase;font-size:10.5px;font-weight:700}.rpcopy h2{margin:4px 0 6px;color:var(--fg);font-size:24px;line-height:1.15}.rpcopy p{margin:0;color:var(--muted);font-size:12.5px;line-height:1.4}",
      ".rpart{position:absolute;right:14px;top:50%;width:92px;height:92px;margin-top:-46px;pointer-events:none}.rpart i{position:absolute;inset:0;border:1.5px solid rgba(140,110,255,.55);border-radius:50%;transform:rotate(-24deg) scaleY(.42)}.rpart i+i{inset:12px;border-color:rgba(60,190,255,.5);transform:rotate(38deg) scaleY(.5)}",
      ".rpart b{position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;display:grid;place-items:center;border-radius:13px;background:linear-gradient(135deg,var(--accent,#3b9eff),#7560d8);color:#fff;font-size:21px;box-shadow:0 0 18px rgba(60,160,255,.35)}",
      ".rpchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.rpchips span{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.14));color:var(--muted)}.rpchips .good{color:var(--pm-ok,#3ddc84);border-color:currentColor}.rpchips .bad{color:var(--pm-er,#ff6b6b);border-color:currentColor}",
      ".rpwb{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}.rpcol{min-width:0;box-sizing:border-box;padding:12px;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:16px;background:var(--plate,#1e212b)}",
      "@media (min-width:760px){.rpwb{grid-template-columns:minmax(240px,300px) minmax(0,1fr)}.rprail{grid-column:1/-1}}@media (min-width:1100px){.rpwb{grid-template-columns:minmax(240px,290px) minmax(0,1fr) minmax(220px,270px)}.rprail{grid-column:auto;position:sticky;top:8px}}",
      ".rplbl{display:block;margin:10px 0 2px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}.rplab .rpsecs{max-width:140px}",
      ".rplab .rphist{max-height:40vh;padding:4px;gap:0;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:12px;background:var(--field,rgba(0,0,0,.2));overscroll-behavior:contain}",
      ".rplab .rpcmd{align-items:flex-start;gap:10px;min-height:44px;padding:9px 8px;box-sizing:border-box;border-radius:9px}.rplab .rpcmd+.rpcmd{border-top:1px solid var(--line,rgba(255,255,255,.08))}.rplab .rpcmd input{margin-top:1px}",
      ".rplab .rpcmd code{flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.45 ui-monospace,monospace;color:var(--fg)}.rplab .rpcmd:has(input:checked){background:rgba(59,158,255,.12)}",
      ".rpn{flex:none;min-width:22px;font-style:normal;font-size:11px;font-weight:800;line-height:20px;text-align:center;border-radius:999px;background:var(--accent,#3b9eff);color:#fff}.rpn:empty{display:none}",
      ".rpplan{margin:4px 0;padding-left:26px}.rpplan li{margin:3px 0}.rpplan code{font:12px/1.45 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere}",
      ".rpexp{border:0;margin:0;padding:0;min-width:0}.rpexp label{display:flex;gap:10px;align-items:flex-start;min-height:44px;padding:8px;margin:4px 0;box-sizing:border-box;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:12px}.rpexp label:has(input:checked){border-color:var(--accent,#3b9eff);background:rgba(59,158,255,.08)}",
      ".rplab .rpexp input{flex:none;width:20px;height:20px;margin:2px 0 0;padding:0}.rplab .rpexp span{flex:1;min-width:0;text-align:left}.rpexp small,.rprow small,.rpchecks small,.rphistory small{display:block;color:var(--muted);font-size:11.5px;line-height:1.35;overflow-wrap:anywhere}",
      ".rpchecks,.rpfs,.rphistory{list-style:none;margin:6px 0;padding:0}.rpchecks li{display:grid;grid-template-columns:18px minmax(0,1fr);column-gap:8px;padding:6px 4px;border-bottom:1px solid var(--line,rgba(255,255,255,.08))}.rpchecks li small{grid-column:2}",
      ".rpchecks code{font:12px/1.4 ui-monospace,monospace;overflow-wrap:anywhere}.rpchecks .ok b{color:var(--pm-ok,#3ddc84)}.rpchecks .bad b,.rpchecks .bad small{color:var(--pm-er,#ff6b6b)}",
      ".rpbrowse{margin:8px 0;padding:8px;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:12px;background:var(--field,rgba(0,0,0,.2))}.rpbrowse .lbhead b{font:12px ui-monospace,monospace;overflow-wrap:anywhere}.rpfs{max-height:38vh;overflow:auto;overscroll-behavior:contain}",
      ".rpfsrow{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:6px 8px;box-sizing:border-box;border:0;border-radius:9px;background:transparent;color:var(--fg);text-align:left;font:inherit}.rpfsrow span{flex:1;min-width:0;overflow-wrap:anywhere;font-size:13px}.rpfsrow b{width:16px;flex:none;color:var(--accent,#3b9eff)}",
      ".rpfsrow small{flex:none;color:var(--muted);font-size:11px}.rpfsrow.on{background:rgba(59,158,255,.12)}.rpfsrow:disabled{opacity:.5}",
      ".rplib .lbhead{margin-bottom:8px}.rpnew{min-height:40px}.rpfilters{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.rplab .rpfilters button{min-height:40px;padding:6px 12px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.14));background:transparent;color:var(--fg);font-size:12.5px}",
      ".rplab .rpfilters button.on{background:var(--accent,#3b9eff);border-color:transparent;color:#fff}.rpfilters small{opacity:.75}.rpsort{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--muted)}.rpsort select{flex:1;min-height:40px}",
      ".rplist{display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:52vh;overflow:auto;overscroll-behavior:contain}.rprow{display:block;flex:none;width:100%;padding:10px;box-sizing:border-box;text-align:left;border:1px solid var(--line,rgba(255,255,255,.1));border-radius:12px;background:var(--field,rgba(0,0,0,.18));color:var(--fg);font:inherit}",
      ".rprow.on{border-color:var(--accent,#3b9eff);box-shadow:inset 3px 0 0 var(--accent,#3b9eff)}.rprowt{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.rprowt b{min-width:0;overflow-wrap:anywhere;font-size:13.5px}.rprow code{display:block;margin-top:4px;font:11px/1.35 ui-monospace,monospace;color:var(--muted);overflow-wrap:anywhere}",
      ".rpempty{padding:6px 2px}.rpempty p{margin:4px 0}.rptop b{min-width:0;overflow-wrap:anywhere;font-size:16px}",
      ".rptabs{display:flex;gap:6px;overflow-x:auto;margin:10px 0 8px;padding-bottom:4px;scrollbar-width:thin}.rptabs button{flex:none;min-height:40px;padding:6px 12px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.14));background:transparent;color:var(--fg);font-size:12.5px}",
      ".rptabs button.on{background:var(--accent,#3b9eff);border-color:transparent;color:#fff}.rppane{min-width:0}.rppane>p{overflow-wrap:anywhere}",
      ".rpfacts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 12px;margin:4px 0;font-size:13px}.rpfacts dt{color:var(--muted)}.rpfacts dd{margin:0;min-width:0;overflow-wrap:anywhere}.rpfacts code{font:12px/1.4 ui-monospace,monospace}",
      ".rpedit{display:flex;flex-wrap:wrap;gap:10px}.rpedit label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);flex:1 1 150px}.rpedit select{min-height:40px}",
      ".rpout{margin:6px 0;padding:10px;max-height:46vh;overflow:auto;border-radius:10px;background:var(--field,rgba(0,0,0,.25));border:1px solid var(--line,rgba(255,255,255,.08));font:11.5px/1.45 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--fg)}.rplog{max-height:60vh}",
      ".rphistory li{padding:7px 2px;border-bottom:1px solid var(--line,rgba(255,255,255,.08))}.rphistory b{font-size:13px}.v-gone,.v-passes{color:var(--pm-ok,#3ddc84)}.v-same,.v-regressed,.v-different,.v-reproduced{color:var(--pm-er,#ff6b6b)}",
      ".rprail>b{display:block;margin-bottom:8px}.rpacts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.rplab .rpacts button{min-height:44px;margin:0;white-space:normal;overflow-wrap:anywhere;line-height:1.25}.rprail p{margin:8px 0 0}",
      ".rprc .rpbar{height:6px;margin:6px 0;border-radius:99px;background:var(--line,rgba(255,255,255,.1));overflow:hidden}.rprc .rpbar i{display:block;height:100%;background:var(--accent,#3b9eff);transition:width .3s}",
      ".lbst.passing{color:var(--pm-ok,#3ddc84)}.lbst.no-failure{color:var(--muted)}.rplab .lbline{white-space:pre-wrap}.rplab .lbbtns{display:flex}.rplab .lbbtns button{flex:1 1 104px}.rplab .ghost.danger{color:var(--pm-er,#ff6b6b);border-color:currentColor}",
      "@media (prefers-reduced-motion:reduce){.rprc .rpbar i{transition:none}}"
    ].join("\n");
    (D.head || D.documentElement).appendChild(s);
  })();
  W.ParallelLab = { recipesHtml: recipesHtml, reproHtml: reproHtml, bind: bind, openProblem: openProblem, state: function () { return L; } };
})(typeof window !== "undefined" ? window : globalThis);
