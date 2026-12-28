/* MERIDIAN_FIXER_PROGRAM  meridian-fixer-program.js: the Fixer's first tab. A whole program goes in, with what it should print;
   what is shown while it works is the work itself. Every little bar is one real run in the Sandbox, on the side of the circle
   that made it: low when the change did not help, half when the program got further, full when it printed what it should. The
   attacks show what each repair really printed for an input neither had seen. Nothing here moves unless something ran.
   MeridianPage.need("fixer.program") -> { html(), bind(), busy() } */
(function (W) {
  "use strict";
  var D = W.document, KEY = "fx-program";
  var NAME = { python: "Python", javascript: "JavaScript", typescript: "TypeScript", java: "Java", kotlin: "Kotlin", c: "C", cpp: "C++", rust: "Rust", go: "Go", bash: "Shell", ruby: "Ruby" };
  var S = { code: "", exp: "", lang: "", busy: false, stopping: false, note: "", err: "", res: null, side: fresh(), rounds: [], big: false, chosen: -1, t0: 0, ms: 0 };
  try { var old = JSON.parse(W.localStorage.getItem(KEY) || "null"); if (old) { S.code = String(old.code || ""); S.exp = String(old.exp || ""); S.lang = NAME[old.lang] ? old.lang : ""; } } catch (e) { /* a saved program may be unreadable: start empty */ }
  function fresh() { return { reader: { runs: [], says: "", state: "" }, prober: { runs: [], says: "", state: "" } }; }
  function keep() { try { W.localStorage.setItem(KEY, JSON.stringify({ code: S.code.slice(0, 200000), exp: S.exp.slice(0, 50000), lang: S.lang })); } catch (e) { /* no storage: the program stays for this page */ } }
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function feed() { return W.MeridianAutoFeed; }

  /* the language of a program, by words only that language uses; "" when nothing says it */
  function guess(t) {
    var marks = [["kotlin", /\bfun\s+main\s*\(|\bval\s+\w+\s*[:=]/], ["rust", /\bfn\s+\w+\s*\(|\blet\s+mut\b|println!\s*\(/], ["go", /^\s*package\s+\w+|\bfunc\s+(?:\([^)]*\)\s*)?\w+\s*\(|:=\s*range\b/m], ["java", /\bpublic\s+(?:static\s+)?(?:class|void)\b|System\.out\./], ["cpp", /#\s*include\s*<(?:iostream|vector|string|map|memory|algorithm)>|std::|\bcout\b/], ["c", /#\s*include\s*<\w+\.h>|\bint\s+main\s*\(/],
      ["bash", /^#!.*\b(?:ba)?sh\b|^\s*(?:fi|done|esac)\s*$|\becho\s+["$]/m], ["ruby", /^\s*(?:puts|require)\s|^\s*end\s*$|\bdo\s*\|/m], ["typescript", /\binterface\s+\w+\s*\{|:\s*(?:string|number|boolean)(?:\[\])?\s*[=;,)]/], ["python", /^\s*(?:def|class|elif|import|from)\s.*|^\s*(?:if|for|while)\s.*:\s*$|\bprint\s*\(/m], ["javascript", /\b(?:const|let|var)\s+\w+\s*=|console\.log|=>|\bfunction\b/]];
    for (var i = 0; i < marks.length; i++) if (marks[i][1].test(t)) return marks[i][0]; return "";
  }
  function lang() { return S.lang || guess(S.code); }

  function bars(k) { var r = S.side[k].runs; return '<div class="fpbars" role="img" aria-label="' + r.length + ' real runs">' + r.slice(-60).map(function (x) { return '<i class="' + x + '"></i>'; }).join("") + '</div>'; }
  function side(k, title, about) {
    var s = S.side[k], won = S.res && S.res.fix && S.res.fix.duel && S.res.fix.duel.by === k;
    return '<section class="fpside ' + k + (won ? " won" : "") + (s.state === "out" ? " out" : "") + '"><header><b>' + title + '</b><span>' + s.runs.length + '</span></header>' + bars(k) + '<p>' + E(s.says || (S.busy ? "Looking…" : about)) + '</p></section>';
  }
  function live() {
    if (!S.busy && !S.res && !S.err) return "";
    var ran = S.side.reader.runs.length + S.side.prober.runs.length;
    return '<div class="fpring">' + side("reader", "The reader", "Reads what the error says.") + side("prober", "The prober", "Turns every part of the program over.") + '</div>'
      + '<p class="fpnote" role="status">' + E(S.note) + '</p>'
      + (S.rounds.length ? S.rounds.map(round).join("") : "") + (ran && !S.busy ? "" : "");
  }
  function round(r, i) {
    var rows = r.attacks || []; if (!rows.length) return "";
    return '<details class="fpround"' + (i === S.rounds.length - 1 ? " open" : "") + '><summary>Round ' + (i + 1) + ' · ' + rows.length + ' new inputs</summary><div class="fprows">' + rows.map(function (x) {
      return '<div class="fprow' + (x.a === x.b ? "" : " part") + '"><code>' + E(x.input) + '</code><span class="' + judge(x, x.a) + '">' + E(cut(x.a)) + '</span><span class="' + judge(x, x.b) + '">' + E(cut(x.b)) + '</span></div>'; }).join("") + '</div><p>' + E(r.why) + '</p></details>';
  }
  function judge(x, t) { return x.known == null ? "" : String(x.known).trim() === String(t).trim() ? "right" : "wrong"; }
  function cut(t) { t = String(t || "nothing"); return t.length > 60 ? t.slice(0, 57) + "…" : t; }

  function difference(a, b) {
    var A = a.replace(/\n$/, "").split("\n"), B = b.replace(/\n$/, "").split("\n"), i = 0, j = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++; while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++;
    var from = Math.max(0, i - 2), out = []; function row(c, n, t) { out.push('<div class="' + c + '"><i>' + n + '</i><code>' + E(t) + '</code></div>'); }
    for (var k = from; k < i; k++) row("", k + 1, A[k]); for (k = i; k < A.length - j; k++) row("del", k + 1, A[k]); for (k = i; k < B.length - j; k++) row("ins", k + 1, B[k]); for (k = B.length - j; k < Math.min(B.length, B.length - j + 2); k++) row("", k + 1, B[k]);
    return '<div class="fpdiff">' + out.join("") + '</div>';
  }
  var SURE = { won: ["Fixed", "won"], agreed: ["Fixed", "agreed"], alone: ["Fixed for this run", "alone"], open: ["Two answers fit", "open"] };
  function result() {
    var r = S.res; if (S.err) return '<article class="fpres bad">' + closeB() + '<h3>It could not run</h3><p>' + E(S.err) + '</p></article>'; if (!r) return "";
    var f = r.first || {}, d = r.fix && r.fix.duel, file = r.fix && r.fix.files && r.fix.files[0], said = String(f.err || f.out || "").trim();
    if (r.stopped) return '<article class="fpres">' + closeB() + '<h3>Stopped</h3><p>Nothing was changed.</p></article>';
    if (r.ranOnly) return '<article class="fpres">' + closeB() + '<h3>It ran once</h3><p>Without the output it should have, nobody can say if it is right. Write it above and the Fixer goes to work.</p><pre>' + E(said || "It printed nothing.") + '</pre></article>';
    if (r.already) return '<article class="fpres good">' + closeB() + '<h3>It works as it is</h3><p>The Sandbox ran it and it printed exactly this. Nothing was changed.</p></article>';
    if (!r.pass || !file) return '<article class="fpres bad">' + closeB() + '<h3>Not fixed</h3><p>No change made it print what it should, so none is offered. ' + E(String(r.verdict && r.verdict.diff || "").split("\n")[0]) + '</p>' + (said ? '<details><summary>What it said</summary><pre>' + E(said.slice(-3000)) + '</pre></details>' : "") + '</article>';
    var ask = d && d.ask && S.chosen < 0 ? d.ask : null, now = d && d.ask && S.chosen >= 0 ? d.ask.files[S.chosen][0].text : file.text, t = d && SURE[d.sure] || ["Fixed", "won"];
    return '<article class="fpres good ' + t[1] + '">' + closeB() + '<h3>' + (S.chosen >= 0 ? "Fixed, as you chose" : t[0]) + '</h3>'
      + (ask ? '<p>Both repairs pass your run, but they part on another input and nothing in the program says who is right. For <code>' + E(ask.input) + '</code> it should print:</p><div class="fpask"><button type="button" class="ghost" data-fp="pick0">' + E(cut(ask.a)) + '</button><button type="button" class="ghost" data-fp="pick1">' + E(cut(ask.b)) + '</button></div>'
        : '<p>' + E((r.fix.duel && r.fix.duel.desc ? cap(r.fix.duel.desc) + ". " : "") + (d && S.chosen < 0 ? d.why : r.fix.note || "")) + '</p>')
      + difference(S.ran.replace(/\r\n?/g, "\n"), now) + '<footer><span>' + (d ? d.tries + " real runs · " : "") + (S.ms / 1000).toFixed(1) + ' s</span><button type="button" class="btn" data-fp="copy">Copy the program</button><button type="button" class="ghost" data-fp="use">Put it above</button></footer></article>';
  }
  function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }
  function closeB() { return '<button type="button" class="fpx" data-fp="close" aria-label="Close the result">×</button>'; }

  function html() {
    var l = lang(), have = feed() ? feed().ownLangs() : [];
    return '<div class="fp' + (S.big ? " big" : "") + '" id="fproot"><section class="fpin"><header><b>A program that does not work</b><span class="fpwin"><button type="button" data-fp="big" aria-label="' + (S.big ? "Make the field smaller" : "Make the field larger") + '">' + (S.big ? "–" : "□") + '</button><button type="button" data-fp="clear" aria-label="Empty the field"' + (S.busy ? " disabled" : "") + '>×</button></span></header>'
      + '<textarea id="fpcode" wrap="off" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="The program" placeholder="Paste the whole program"' + (S.busy ? " disabled" : "") + '>' + E(S.code) + '</textarea>'
      + '<label for="fpexp">What it should print</label><textarea id="fpexp" wrap="off" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Exactly, line by line"' + (S.busy ? " disabled" : "") + '>' + E(S.exp) + '</textarea>'
      + '<footer><select id="fplang" aria-label="Language"' + (S.busy ? " disabled" : "") + '><option value="">' + E(S.lang ? "Find the language" : l ? NAME[l] + ", as it looks" : "Find the language") + '</option>' + have.map(function (k) { return '<option value="' + k + '"' + (S.lang === k ? " selected" : "") + '>' + NAME[k] + '</option>'; }).join("") + '</select>'
      + (S.busy ? '<button type="button" class="ghost" data-fp="stop"' + (S.stopping ? " disabled" : "") + '>' + (S.stopping ? "Stopping…" : "Stop") + '</button>' : '<button type="button" class="btn" data-fp="go">' + (S.exp.trim() ? "Fix it" : "Run it once") + '</button>') + '</footer></section>'
      + '<div id="fplive">' + live() + '</div><div id="fpres">' + result() + '</div>' + (W.MeridianSchool ? '<div id="fpschool">' + W.MeridianSchool.html() + '</div>' : "") + '</div>';
  }
  var due = 0;
  function show(all) {
    var root = D.getElementById("fproot"); if (!root) return;
    if (all) { var t = D.createElement("div"); t.innerHTML = html(); root.replaceWith(t.firstChild); bind(); return; }
    if (due) return; due = W.requestAnimationFrame(function () { due = 0; var a = D.getElementById("fplive"), b = D.getElementById("fpres"); if (a) a.innerHTML = live(); if (b) b.innerHTML = result(); });
  }
  function hear(s) {
    if (s.event === "try" && s.circle && S.side[s.circle]) { var c = S.side[s.circle]; c.runs.push(s.pass ? "full" : s.progress ? "half" : "low"); if (!c.state) c.says = cap(s.desc || "") + (s.line ? " (line " + s.line + ")" : ""); }
    if (s.event === "duel" && s.duel) { var d = s.duel, x = d.circle && S.side[d.circle]; S.note = s.note || S.note;
      if (d.at === "claim") { x.state = "claim"; x.says = cap(d.desc); } if (d.at === "refuted") { x.state = "out"; x.says = "Out: " + d.why; } if (d.at === "nothing" && x.state !== "claim") x.says = "Found nothing" + (x.runs.length ? " in " + x.runs.length + " runs." : "."); }
    else if (s.note && !s.circle) S.note = s.note;
    show();
  }
  function go() {
    var A = feed(); if (!A || S.busy) return; if (!S.code.trim()) { S.err = ""; var c = D.getElementById("fpcode"); if (c) c.focus(); return; }
    var l = lang(); if (!l) { S.res = null; S.err = "Choose the language first: the program does not say which one it is."; show(true); return; }
    S.busy = true; S.stopping = false; S.res = null; S.err = ""; S.side = fresh(); S.rounds = []; S.chosen = -1; S.note = "The Sandbox runs it as it is"; S.ran = S.code; S.t0 = Date.now(); show(true);
    var M = W.MeridianPage.need("steps.sheet"), st = M ? M.begin("Fixer", "A " + NAME[l] + " program") : null; if (st) st.holds("Fixer").onStop(stop); var into = st && A.stepsInto ? A.stepsInto(st) : null;
    A.runOwn({ lang: l, code: S.code, expect: S.exp }, function (s) { try { if (into) into(s.event, s); } catch (e) { /* the live view must not stop the run */ } hear(s); }).then(function (r) {
      S.res = r; S.rounds = r.fix && r.fix.duel && r.fix.duel.rounds || []; S.note = ""; if (st) st.end(!!(r.pass || r.ranOnly), r.stopped ? "Stopped" : r.already ? "It works as it is" : r.ranOnly ? "It ran once" : r.pass ? "Fixed: the Sandbox passed it" : "Not fixed");
    }, function (e) { S.err = String(e && e.message || e); if (st) st.end(false, S.err); }).then(function () { S.busy = false; S.stopping = false; S.ms = Date.now() - S.t0; show(true); });
  }
  function stop() { var A = feed(); if (A && S.busy) { S.stopping = true; A.stopOwn(); show(true); } }
  function current() { var d = S.res.fix.duel; return d && d.ask && S.chosen >= 0 ? d.ask.files[S.chosen][0].text : S.res.fix.files[0].text; }
  function act(k, b) {
    if (k === "go") go(); else if (k === "stop") stop();
    else if (k === "big") { S.big = !S.big; show(true); } else if (k === "clear") { S.code = S.exp = S.lang = ""; S.res = null; S.err = ""; keep(); show(true); }
    else if (k === "close") { S.res = null; S.err = ""; S.side = fresh(); S.rounds = []; show(true); }
    else if (k === "pick0" || k === "pick1") { S.chosen = Number(k.slice(4)); show(true); }
    else if (k === "copy") { var t = current(); try { W.MeridianPhone.copy(t); } catch (e) { try { W.navigator.clipboard.writeText(t); } catch (x) { return; } } b.textContent = "Copied"; }
    else if (k === "use") { S.code = current(); S.res = null; S.side = fresh(); S.rounds = []; keep(); show(true); }
  }
  function bind() {
    var root = D.getElementById("fproot"); if (!root || root._on) return; root._on = 1;
    root.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-fp]"); if (b && !b.disabled) act(b.getAttribute("data-fp"), b); });
    root.addEventListener("input", function (ev) {
      var t = ev.target; if (t.id === "fpcode") S.code = t.value; else if (t.id === "fpexp") S.exp = t.value; else if (t.id === "fplang") { S.lang = t.value; keep(); return; } else return;
      keep(); var g = root.querySelector('[data-fp="go"]'), o = root.querySelector("#fplang option"), l = guess(S.code); if (g) g.textContent = S.exp.trim() ? "Fix it" : "Run it once"; if (o && !S.lang) o.textContent = l ? NAME[l] + ", as it looks" : "Find the language";
    });
  }
  var css = ".fp{display:grid;gap:12px}.fp header{position:static;min-height:0;height:auto;padding:0;background:none;border:0;box-shadow:none;backdrop-filter:none}.fp header::before,.fp header::after{display:none}.fp textarea{width:100%;box-sizing:border-box;font:13px/1.5 ui-monospace,monospace;background:var(--field);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:10px;resize:none}"
    + ".fpin{display:grid;gap:8px;background:var(--card);border:1px solid var(--line);border-left:2px solid var(--accent);border-radius:3px 14px 14px 3px;padding:12px}.fpin>header,.fpin>footer,.fpres footer,.fpside header{display:flex;align-items:center;gap:8px;justify-content:space-between}#fpcode{height:190px}.fp.big #fpcode{height:62vh}#fpexp{height:62px}.fpin label{color:var(--muted);font-size:13px}"
    + ".fpwin{display:flex}.fpwin button,.fpx{width:44px;height:44px;border:0;background:none;color:var(--muted);font-size:20px;line-height:1}.fpwin button:disabled{opacity:.35}.fpin select{flex:1;min-width:0;height:44px;background:var(--field);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:0 10px}.fpin footer button{min-height:44px;flex:1}"
    + ".fpring{display:grid;grid-template-columns:1fr 1fr;gap:2px}.fpside{background:var(--card);border:1px solid var(--line);padding:10px;min-width:0}.fpside.reader{border-radius:14px 3px 3px 14px}.fpside.prober{border-radius:3px 14px 14px 3px}.fpside header span{font-variant-numeric:tabular-nums;color:var(--muted)}.fpside p{margin:6px 0 0;font-size:13px;color:var(--muted);overflow-wrap:anywhere;min-height:3.2em}.fpside.won{border-color:var(--accent)}.fpside.out{opacity:.55}"
    + ".fpbars{display:flex;align-items:flex-end;gap:2px;height:30px;margin-top:8px;overflow:hidden}.fpside.reader .fpbars{flex-direction:row-reverse;justify-content:flex-start}.fpbars i{flex:0 0 3px;height:6px;background:var(--muted);opacity:.5}.fpbars i.half{height:16px;opacity:.9}.fpbars i.full{height:30px;background:var(--accent);opacity:1}"
    + ".fpnote{margin:8px 2px;font-size:13px;color:var(--muted)}.fpnote:empty{display:none}.fpround{border-top:1px solid var(--line);padding:8px 2px}.fpround p{font-size:13px;color:var(--muted);margin:6px 0 0}.fprow{display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:8px;padding:5px 0;border-bottom:1px solid var(--line);font:12px/1.4 ui-monospace,monospace;overflow-wrap:anywhere}.fprow.part code{color:var(--accent)}.fprow .right::after{content:' ✓'}.fprow .wrong{text-decoration:line-through;color:var(--muted)}"
    + ".fpres{position:relative;background:var(--card);border:1px solid var(--line);border-radius:3px 14px 14px 14px;padding:12px}.fpres.good{border-left:2px solid var(--accent)}.fpres.bad{border-left:2px solid var(--bad)}.fpres h3{margin:0 44px 6px 0;font-size:17px}.fpres p{margin:0 0 10px;overflow-wrap:anywhere}.fpres pre{overflow:auto;max-height:240px;font-size:12px}.fpx{position:absolute;top:0;right:0}.fpres footer{flex-wrap:wrap;margin-top:10px}.fpres footer span{font-size:13px;color:var(--muted);flex:1 0 100%}.fpres footer button{min-height:44px;flex:1}.fpask{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}.fpask button{min-height:48px;font-family:ui-monospace,monospace;overflow-wrap:anywhere}"
    + ".fpdiff{overflow-x:auto;background:var(--field);border-radius:6px;padding:6px 0;font:12px/1.6 ui-monospace,monospace}.fpdiff div{display:flex;width:max-content;min-width:100%;box-sizing:border-box;padding:0 8px}.fpdiff i{width:3ch;text-align:right;margin-right:8px;color:var(--muted);font-style:normal;flex:none}.fpdiff code{white-space:pre;background:none;padding:0}.fpdiff .del{text-decoration:line-through;opacity:.55}.fpdiff .ins{box-shadow:inset 2px 0 var(--accent);background:var(--accent-glow)}";
  if (D && !D.getElementById("fp-css")) { var st0 = D.createElement("style"); st0.id = "fp-css"; st0.textContent = css; (D.head || D.documentElement).appendChild(st0); }
  W.MeridianPage.provide("fixer.program", function () { return { html: html, bind: bind, busy: function () { return S.busy; }, guess: guess, put: function (p) { if (S.busy) return false; S.code = String(p.code || ""); S.exp = String(p.expect || ""); S.lang = NAME[p.lang] ? p.lang : ""; S.res = null; keep(); show(true); return true; } }; });
})(window);
