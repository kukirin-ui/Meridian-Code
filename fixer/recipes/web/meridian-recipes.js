/* MERIDIAN_RECIPES  meridian-recipes.js: Parallel's Recipe Compiler (3.0.00).

   From "it worked once" to a recipe that is safe to run again: preconditions, steps, a rollback for every step that changes
   something, and a post-test that measures the result. The compiler needs no model:
     - every command is sorted: read (changes nothing), transient (stops something, stores nothing), change, or unknown
     - a change gets its rollback from the command itself: what it touches is saved first (a setting's value, a file's bytes,
       whether a package was there), and the undo puts exactly that back
     - a step with no rollback (an unknown command, or one that cannot be undone) is marked irreversible and needs its own yes
     - commands that would wreck the phone or run code from the internet unseen are refused or flagged, with the reason
     - the script is syntax-checked (bash -n) in Termux before the first run
     - a post-test is required: one is derived from the steps when it can be (the package is installed, the setting reads
       back, the file exists); otherwise the recipe stays a draft until you add one
   Running: preconditions must all pass; a failing step rolls back what ran before it, in reverse; a failing post-test rolls
   back everything. Three clean runs Core accepted, and no failure, make a recipe proven. A run Core refuses is not one of those three, and the skill is not stored. Core's Mind keeps a proven recipe only after it accepted the runs.
   Models are optional and only propose: the main model drafts steps from your words, the helper proposes an undo for a
   command the compiler does not know, the judge reviews the finished recipe. Nothing a model writes runs without the
   compiler's checks and your Run. */
(function (W) {
  "use strict";
  if (W.MeridianRecipes) return;
  var KEY = "m-recipes", ST = "$HOME/.meridian/recipes", STC = "/data/local/tmp/.meridian/recipes";

  function load() { try { return JSON.parse(W.localStorage.getItem(KEY) || "[]") || []; } catch (e) { return []; } }
  function save(list) {   /* what storage holds (C7): only a full storage drops the oldest draft, never a proven recipe */
    for (;;) {
      try { W.localStorage.setItem(KEY, JSON.stringify(list)); return true; }
      catch (e) {
        if (!(e && (e.name === "QuotaExceededError" || e.code === 22))) return false;
        var i = -1; for (var k = list.length - 1; k >= 0; k--) if (list[k].status !== "proven") { i = k; break; }
        if (i < 0) return false; list.splice(i, 1);
      }
    }
  }
  function sq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  /* a path for the shell: ~ and $HOME must still expand (they do not inside single quotes), anything else stays literal */
  function qp(p) {
    p = String(p).replace(/^(['"])(.*)\1$/, "$2");
    var home = /^~(\/|$)/.test(p) ? p.replace(/^~/, "") : /^\$HOME(\/|$)/.test(p) ? p.replace(/^\$HOME/, "") : null;
    var dq = function (x) { return x.replace(/(["\\$`])/g, "\\$1"); };
    return home != null ? "\"$HOME" + dq(home) + "\"" : "\"" + dq(p) + "\"";
  }
  function id() { return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function words(cmd) { return (String(cmd).match(/'[^']*'|"[^"]*"|\S+/g) || []).map(function (w) { return w.replace(/^(['"])(.*)\1$/, "$2"); }); }

  /* ---------------------------------------------------------------- what can never run, and what needs a warning */
  var REFUSE = [
    [/\brm\s+(-[a-z]*[rf][a-z]*\s+)+(\/|~|\$HOME|\/sdcard|\/storage\/emulated\/0)\/?(\s|$|\*)/, "deletes a whole storage root"],
    [/\bdd\b[^|]*\bof=\/dev\//, "writes straight to a device"],
    [/\bmkfs(\.\w+)?\b/, "formats a filesystem"],
    [/:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, "a fork bomb"],
    [/\bchmod\s+(-R\s+)?[0-7]*777\s+(\/|~|\$HOME)\s*$/, "opens a whole tree to everyone"],
    [/>\s*\/dev\/(block|sd[a-z]|mmcblk)/, "writes over a disk"]
  ];
  var FLAG = [
    [/\b(curl|wget)\b[^|]*\|\s*(ba|z|)sh\b/, "runs code from the internet without showing it"],
    [/\b(reboot|shutdown|svc power)\b/, "restarts or powers off the phone"],
    [/\bpm\s+(uninstall|clear)\b/, "removes an app or its data"],
    [/\bsu\b|\btsu\b/, "asks for root"]
  ];
  function screen(cmd) {
    for (var i = 0; i < REFUSE.length; i++) if (REFUSE[i][0].test(cmd)) return { refuse: REFUSE[i][1] };
    for (var j = 0; j < FLAG.length; j++) if (FLAG[j][0].test(cmd)) return { flag: FLAG[j][1] };
    return {};
  }

  /* ---------------------------------------------------------------- one command, sorted, with its rollback */
  var READ = /^(ls|cat|head|tail|grep|egrep|rg|find|stat|wc|du|df|echo|printf|pwd|which|command|type|dpkg|apt-cache|pkg\s+(list-installed|list-all|search|show)|uname|getprop|id|whoami|date|env|printenv|file|sha256sum|md5sum|diff|cmp|test|\[|true|false|ps|top|free|uptime|ip\s+(a|addr|route)|ping|nslookup|curl\s+-[sI]*I|dumpsys|cmd\s+\w+\s+(get|list|status)|settings\s+(get|list)|device_config\s+get|cmd\s+appops\s+get|pm\s+list)\b/;
  var TRANSIENT = /^(kill|pkill|killall|am\s+(force-stop|kill)|termux-wake-(lock|unlock)|sleep|clear|sync)\b/;
  function classify(raw, n) {
    var cmd = String(raw || "").trim(), w = words(cmd), s = { cmd: cmd, n: n }, sc = screen(cmd);
    if (sc.refuse) { s.kind = "refused"; s.why = "Refused: " + sc.refuse + "."; return s; }
    if (sc.flag) s.flag = sc.flag;
    var dir = "$D/" + n, m;
    if (!cmd || /^#/.test(cmd)) { s.kind = "read"; return s; }
    /* packages */
    if ((m = cmd.match(/^(pkg|apt|apt-get)\s+(install|add)\s+(-y\s+)?([^|;&]+)$/))) {
      var pk = m[4].trim().split(/\s+/).filter(function (x) { return !/^-/.test(x); });
      s.kind = "change"; s.save = "mkdir -p " + dir + "; for p in " + pk.map(sq).join(" ") + "; do dpkg -s \"$p\" >/dev/null 2>&1 || echo \"$p\" >> " + dir + "/new; done";
      s.undo = "[ -f " + dir + "/new ] && pkg uninstall -y $(cat " + dir + "/new)";
      s.post = pk.map(function (p) { return "dpkg -s " + sq(p) + " >/dev/null 2>&1"; }); s.what = "installs " + pk.join(", ");
      return s;
    }
    if ((m = cmd.match(/^(pkg|apt|apt-get)\s+(uninstall|remove|purge)\s+(-y\s+)?([^|;&]+)$/))) {
      var pu = m[4].trim().split(/\s+/).filter(function (x) { return !/^-/.test(x); });
      s.kind = "change"; s.save = "mkdir -p " + dir + "; for p in " + pu.map(sq).join(" ") + "; do dpkg -s \"$p\" >/dev/null 2>&1 && echo \"$p\" >> " + dir + "/had; done";
      s.undo = "[ -f " + dir + "/had ] && pkg install -y $(cat " + dir + "/had)"; s.what = "removes " + pu.join(", ");
      s.post = pu.map(function (p) { return "! dpkg -s " + sq(p) + " >/dev/null 2>&1"; });
      return s;
    }
    if (/^(pkg|apt|apt-get)\s+(update|upgrade|full-upgrade)\b/.test(cmd)) { s.kind = "change"; s.irreversible = true; s.why = "Package upgrades cannot be rolled back to the old versions."; return s; }
    /* Android settings (Core's shell) */
    if ((m = cmd.match(/^settings\s+put\s+(system|secure|global)\s+(\S+)\s+(.+)$/))) {
      s.kind = "change"; s.via = "core"; s.save = "mkdir -p " + dir + "; settings get " + m[1] + " " + m[2] + " > " + dir + "/v";
      s.undo = "v=$(cat " + dir + "/v); if [ \"$v\" = null ] || [ -z \"$v\" ]; then settings delete " + m[1] + " " + m[2] + "; else settings put " + m[1] + " " + m[2] + " \"$v\"; fi";
      s.post = ["[ \"$(settings get " + m[1] + " " + m[2] + ")\" = " + sq(m[3].trim().replace(/^(['"])(.*)\1$/, "$2")) + " ]"]; s.what = "sets " + m[1] + "/" + m[2];
      return s;
    }
    if ((m = cmd.match(/^device_config\s+put\s+(\S+)\s+(\S+)\s+(.+)$/))) {
      s.kind = "change"; s.via = "core"; s.save = "mkdir -p " + dir + "; device_config get " + m[1] + " " + m[2] + " > " + dir + "/v";
      s.undo = "v=$(cat " + dir + "/v); if [ \"$v\" = null ] || [ -z \"$v\" ]; then device_config delete " + m[1] + " " + m[2] + "; else device_config put " + m[1] + " " + m[2] + " \"$v\"; fi"; s.what = "sets device_config " + m[1] + "/" + m[2];
      return s;
    }
    if ((m = cmd.match(/^cmd\s+appops\s+set\s+(\S+)\s+(\S+)\s+(allow|ignore|deny|default|foreground)$/))) {
      s.kind = "change"; s.via = "core"; s.save = "mkdir -p " + dir + "; cmd appops get " + m[1] + " " + m[2] + " | grep -oE '(allow|ignore|deny|default|foreground)' | head -n1 > " + dir + "/v";
      s.undo = "cmd appops set " + m[1] + " " + m[2] + " $(cat " + dir + "/v || echo default)"; s.post = ["cmd appops get " + m[1] + " " + m[2] + " | grep -q " + m[3]]; s.what = "changes " + m[2] + " for " + m[1];
      return s;
    }
    if ((m = cmd.match(/^svc\s+(wifi|data|bluetooth|nfc)\s+(enable|disable)$/))) { s.kind = "change"; s.via = "core"; s.undo = "svc " + m[1] + " " + (m[2] === "enable" ? "disable" : "enable"); s.what = m[2] + "s " + m[1]; return s; }
    if ((m = cmd.match(/^pm\s+(disable-user|enable)\s+(--user\s+\d+\s+)?(\S+)$/))) { s.kind = "change"; s.via = "core"; s.undo = "pm " + (m[1] === "enable" ? "disable-user" : "enable") + " " + m[3]; s.what = m[1] + " " + m[3]; return s; }
    /* files: only paths whose target is known before the command runs (no variables but $HOME, no wildcards, no command
       substitution); otherwise the undo could point at another file than the command did */
    var known = function (p) { return !/[`*?[\]{}]/.test(p) && !/\$/.test(String(p).replace(/^\$HOME(?=\/|$)/, "")); };
    var ws = words(cmd), redir = cmd.match(/(?:^|[^>2&])>{1,2}\s*([^\s;&|]+)\s*$/);
    var paths = redir ? [redir[1]] : /^(sed|perl|tee)\b/.test(cmd) ? ws.slice(-1) : /^(rm|mv|cp|install|mkdir|chmod|chown|ln)\b/.test(cmd) ? ws.slice(1).filter(function (x) { return !/^-/.test(x); }) : [];
    if (paths.some(function (p) { return !known(p); })) { s.kind = "unknown"; s.why = "Its path depends on the shell (a variable or a wildcard), so the compiler cannot know what to save."; return s; }
    var target = null;
    if ((m = cmd.match(/^(sed\s+-i\S*|perl\s+-pi\S*)\s.*\s(\S+)$/))) target = m[2];
    else if ((m = cmd.match(/(?:^|[^>2&])>{1,2}\s*([^\s;&|]+)\s*$/)) && m[1] !== "/dev/null") target = m[1];   /* echo x > file, cat a >> b */
    else if ((m = cmd.match(/^(cp|install)\s+(-\S+\s+)*\S+\s+(\S+)$/))) target = m[3];
    else if ((m = cmd.match(/^tee\s+(-a\s+)?(\S+)$/))) target = m[2];
    else if ((m = cmd.match(/^(chmod|chown)\s+(-R\s+)?\S+\s+(\S+)$/))) target = m[3];
    else if ((m = cmd.match(/^(rm)\s+((-\S+\s+)*)(.+)$/))) { s.kind = "change"; s.flag = s.flag || "deletes files"; var rs = words(m[4]).map(qp).join(" ");
      s.save = "mkdir -p " + dir + "/b; for f in " + rs + "; do [ -e \"$f\" ] && cp -a \"$f\" " + dir + "/b/ && echo \"$f\" >> " + dir + "/list; done";
      s.undo = "[ -f " + dir + "/list ] && while read f; do cp -a " + dir + "/b/\"$(basename \"$f\")\" \"$f\"; done < " + dir + "/list"; s.what = "deletes " + m[4]; return s; }
    else if ((m = cmd.match(/^mv\s+(-\S+\s+)*(\S+)\s+(\S+)$/))) { s.kind = "change"; s.save = "mkdir -p " + dir + "/b; [ -e " + qp(m[3]) + " ] && cp -a " + qp(m[3]) + " " + dir + "/b/dst";
      s.undo = "mv " + qp(m[3]) + " " + qp(m[2]) + "; [ -e " + dir + "/b/dst ] && cp -a " + dir + "/b/dst " + qp(m[3]); s.post = ["test -e " + qp(m[3])]; s.what = "moves " + m[2] + " to " + m[3]; return s; }
    else if ((m = cmd.match(/^mkdir\s+(-p\s+)?(\S+)$/))) { s.kind = "change"; s.save = "mkdir -p " + dir + "; [ -e " + qp(m[2]) + " ] || echo new > " + dir + "/new";
      s.undo = "[ -f " + dir + "/new ] && rm -rf " + qp(m[2]); s.post = ["test -d " + qp(m[2])]; s.what = "makes " + m[2]; return s; }
    else if ((m = cmd.match(/^(ln\s+-s\S*)\s+\S+\s+(\S+)$/))) target = m[2];
    if (target) {
      var tq = qp(target);
      s.kind = "change"; s.save = "mkdir -p " + dir + "/b; if [ -e " + tq + " ] || [ -L " + tq + " ]; then cp -a " + tq + " " + dir + "/b/f; else echo new > " + dir + "/new; fi";
      s.undo = "if [ -f " + dir + "/new ]; then rm -rf " + tq + "; else rm -rf " + tq + "; cp -a " + dir + "/b/f " + tq + "; fi"; s.post = ["test -e " + tq]; s.what = "changes " + target;
      return s;
    }
    if (READ.test(cmd) && !/[>|]\s*\S/.test(cmd.replace(/2>\s*\/dev\/null/g, "").replace(/\|\s*(grep|head|tail|wc|sort|uniq|cut|awk|sed\s+-n|tr)\b/g, ""))) { s.kind = "read"; return s; }
    if (TRANSIENT.test(cmd)) { s.kind = "transient"; s.why = "Stops or pauses something; nothing stored changes."; return s; }
    s.kind = "unknown"; s.why = "The compiler does not know how to undo this command.";
    return s;
  }

  /* ---------------------------------------------------------------- a recipe from steps */
  function compile(o) {
    var r = { id: o.id || id(), title: String(o.title || "Recipe").slice(0, 120), intent: String(o.intent || "").slice(0, 600), source: o.source || "hand",
      pre: (o.pre || []).map(function (c, i) { return { name: (c.name || "Check " + (i + 1)), script: String(c.script || c), via: c.via || "termux" }; }),
      steps: [], post: [], issues: [], status: "draft", proofs: { ok: 0, fail: 0 }, at: Date.now() };
    (o.steps || []).forEach(function (c, i) {
      var st = classify(typeof c === "string" ? c : c.cmd, i + 1);
      if (c && typeof c === "object") { if (c.via) st.via = c.via; if (c.undo && (st.kind === "unknown" || st.irreversible)) { st.undo = String(c.undo); st.undoFrom = c.undoFrom || "given"; st.kind = "change"; delete st.why; } }
      st.via = st.via || "termux";
      if (st.kind === "refused") r.issues.push({ level: "refuse", step: i + 1, text: st.why });
      if (st.kind === "unknown" || st.irreversible) { st.irreversible = true; r.issues.push({ level: "confirm", step: i + 1, text: "Step " + (i + 1) + " cannot be rolled back: " + (st.why || "no undo") }); }
      if (st.flag) r.issues.push({ level: "warn", step: i + 1, text: "Step " + (i + 1) + " " + st.flag + "." });
      r.steps.push(st);
    });
    /* the post-test: given, else derived from the steps */
    r.post = (o.post || []).map(function (c, i) { return { name: c.name || "Test " + (i + 1), script: String(c.script || c), via: c.via || "termux" }; });
    if (!r.post.length) r.steps.forEach(function (s) { (s.post || []).forEach(function (p) { r.post.push({ name: "After step " + s.n, script: p, via: s.via }); }); });
    if (!r.post.length) r.issues.push({ level: "draft", text: "No post-test: add one that proves the result, then the recipe can run." });
    if (!r.steps.length) r.issues.push({ level: "draft", text: "No steps." });
    r.ready = !r.issues.some(function (x) { return x.level === "refuse" || x.level === "draft"; });
    return r;
  }

  /* ---------------------------------------------------------------- running (run: {termux(script, cb), core(script, cb)}, like the Doctor's) */
  function exitOf(out) {
    /* null: the runner did not answer. A body with no "exit N" line is the same: the code was not reported, so it is not 0. */
    if (out == null) return -1;
    var m = ("\n" + String(out)).match(/\nexit (-?\d+)\s*$/);
    return m ? Number(m[1]) : -1;
  }
  function body(out) { return String(out || "").replace(/\n?exit -?\d+\s*$/, "").trim(); }
  function one(run, via, script, cb) {
    var f = run && run[via]; if (typeof f !== "function") { cb(null); return; }
    try { f(script, function (o) { cb(o == null ? null : String(o)); }); } catch (e) { cb(null); }
  }
  function stateDir(via, runId) { return (via === "core" ? STC : ST) + "/" + runId; }
  function wrap(via, runId, script) { return "D=" + stateDir(via, runId) + "; mkdir -p \"$D\"; " + script; }
  /* the syntax check: every script the recipe can run, through bash -n in Termux */
  function lint(r, run, cb) {
    var all = r.pre.concat(r.post).map(function (x) { return x.script; }).concat(r.steps.map(function (s) { return [s.save, s.cmd, s.undo].filter(Boolean).join("\n"); }));
    var b64 = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(all.join("\n")))) : "";
    one(run, "termux", "printf %s " + sq(b64) + " | base64 -d > \"$TMPDIR/rcl.$$\" && bash -n \"$TMPDIR/rcl.$$\"; c=$?; rm -f \"$TMPDIR/rcl.$$\"; exit $c", function (o) {   /* the runner adds the exit line itself: the script must end with bash -n's own code */
      cb(o == null ? { ok: false, why: "Termux did not answer, so the syntax could not be checked." } : exitOf(o) === 0 ? { ok: true } : { ok: false, why: "Syntax: " + body(o).split("\n").slice(0, 3).join(" ") });
    });
  }
  function execute(r, run, opts, done) {
    opts = opts || {}; var log = [], runId = id(), ran = [], say = function (t) { log.push(t); if (opts.onLog) try { opts.onLog(t); } catch (e) { } };
    if (!r.ready) { done({ ok: false, log: ["Not ready: " + r.issues.map(function (x) { return x.text; }).join(" ")] }); return; }
    if (r.steps.some(function (s) { return s.irreversible; }) && !opts.confirmIrreversible) { done({ ok: false, needConfirm: true, log: ["This recipe has steps that cannot be rolled back. Confirm them to run."] }); return; }
    function rollback(why, cb) {
      say("Rolling back (" + why + ")…");
      var list = ran.slice().reverse();
      (function next() {
        var s = list.shift(); if (!s) { cb(); return; }
        if (!s.undo) { say("  step " + s.n + ": nothing to undo" + (s.irreversible ? " (it could not be undone)" : "")); next(); return; }
        one(run, s.via, wrap(s.via, runId, s.undo), function (o) { say("  step " + s.n + " undone" + (exitOf(o) === 0 ? "" : " with exit " + exitOf(o))); next(); });
      })();
    }
    /* notCounted: a precondition that does not hold says the phone is not ready, not that the recipe is wrong */
    function finish(ok, why, notCounted) {
      var mind = W.MeridianMind && MeridianMind.available && MeridianMind.available();
      if (notCounted || !mind) { ended(ok, why, notCounted, mind, null); return; }
      W.MeridianEngines.ask("knowledge", "outcome", { action: "recipe:" + r.id, reward: ok ? 1 : 0, evidence: (ok ? "post-test passed" : why || "failed").slice(0, 200) }, { from: "recipes" })
        .then(function (a) { ended(ok, why, notCounted, mind, a); });
    }
    /* told: what Core said to the outcome (null: it was not asked). One that waits for Core is on its way, not refused. */
    function ended(ok, why, notCounted, mind, told) {
      /* A precondition that does not hold is the phone, not the recipe: Core is not told it failed.
         A run Core refuses is not one of the three that make a recipe proven, and the skill is not stored. */
      var kept = !told || told.state === "done";
      if (!notCounted && ok && kept) r.proofs.ok += 1;
      else if (!notCounted && !ok) r.proofs.fail += 1;
      r.lastRun = Date.now();
      r.status = r.proofs.ok >= 3 && !r.proofs.fail ? "proven" : r.proofs.ok ? "tested" : r.status;
      store(r);
      if (ok && kept && mind && r.status === "proven") {
        W.MeridianEngines.ask("knowledge", "keep", { note: { kind: "skill", title: "Recipe: " + r.title, body: describe(r), trust: "SOURCE", tags: ["recipe", r.id] }, evidence: r.proofs.ok + " runs passed their post-test" }, { from: "recipes" });
      }
      if (!ok && !kept) why = ((why || "failed") + " Core did not keep that: " + (told.why || "no answer")).slice(0, 300);
      var reported = !!(ok && kept);
      say(reported ? "Done: the post-test passed." : ok ? "Not recorded: the post-test passed, and Core did not take it." : "Not done: " + why);
      var clean = function () { one(run, "termux", "rm -rf " + ST + "/" + runId, function () { done({ ok: reported, log: log, why: why || "" }); }); };
      if (r.steps.some(function (s) { return s.via === "core"; })) one(run, "core", "rm -rf " + STC + "/" + runId, clean); else clean();
    }
    (function pre(i) {
      if (i >= r.pre.length) { step(0); return; }
      var c = r.pre[i]; one(run, c.via, c.script, function (o) {
        if (exitOf(o) !== 0) { say("Precondition failed: " + c.name + (o == null ? " (no answer)" : "")); finish(false, "precondition " + c.name, true); return; }
        say("Precondition holds: " + c.name); pre(i + 1);
      });
    })(0);
    function step(i) {
      if (i >= r.steps.length) { post(0); return; }
      var s = r.steps[i];
      var go = function () { one(run, s.via, wrap(s.via, runId, s.cmd), function (o) {
        ran.push(s);
        if (exitOf(o) !== 0) { say("Step " + s.n + " failed (exit " + exitOf(o) + "): " + body(o).split("\n").slice(-2).join(" ")); rollback("step " + s.n + " failed", function () { finish(false, "step " + s.n + " failed"); }); return; }
        say("Step " + s.n + ": " + (s.what || s.cmd)); step(i + 1);
      }); };
      if (s.save) one(run, s.via, wrap(s.via, runId, s.save), function () { go(); }); else go();
    }
    function post(i) {
      if (i >= r.post.length) { finish(true); return; }
      var c = r.post[i]; one(run, c.via, wrap(c.via, runId, c.script), function (o) {
        if (exitOf(o) !== 0) { say("Post-test failed: " + c.name); rollback("the post-test failed", function () { finish(false, "post-test " + c.name); }); return; }
        say("Post-test holds: " + c.name); post(i + 1);
      });
    }
  }
  function describe(r) {
    return r.intent + "\nPreconditions: " + r.pre.map(function (p) { return p.script; }).join(" ; ")
      + "\nSteps:\n" + r.steps.map(function (s) { return s.n + ". " + s.cmd + (s.undo ? "   [undo: " + s.undo + "]" : s.kind === "read" ? "" : "   [no undo]"); }).join("\n")
      + "\nPost-test: " + r.post.map(function (p) { return p.script; }).join(" ; ");
  }
  function store(r) { var l = load().filter(function (x) { return x.id !== r.id; }); l.unshift(r); save(l); return r; }

  /* ---------------------------------------------------------------- the models: they propose, the compiler decides */
  var C = function () { return W.MeridianCodegen || null; };
  function jsonIn(t) { var m = String(t || "").match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch (e) { return null; } }
  function draftFrom(text) {   /* main model: words -> {title, intent, pre, steps, post} */
    if (!C() || !C().ask) return Promise.resolve({ ok: false, why: "No model: write or pick the steps yourself." });
    return C().ask([{ role: "system", content: "You turn a phone or Termux task into a recipe. Answer JSON only: {\"title\":\"\",\"intent\":\"\",\"pre\":[\"shell check that must exit 0 before\"],\"steps\":[\"one shell command each\"],\"post\":[\"shell test that exits 0 when it worked\"]}. Termux commands; Android settings only with settings/cmd/svc/device_config. No sudo, no root." }, { role: "user", content: String(text) }], {}).then(function (a) {
      var j = jsonIn(a && a.text); if (!j || !Array.isArray(j.steps)) return { ok: false, why: "The model's answer was not a recipe." };
      var r = compile({ title: j.title, intent: j.intent || text, pre: j.pre || [], steps: j.steps, post: j.post || [], source: "model" });
      return { ok: true, recipe: r, model: a.model || "" };
    });
  }
  function undoFor(r) {   /* helper model: an undo for each step the compiler could not roll back; each one is checked again */
    var need = r.steps.filter(function (s) { return s.irreversible && s.kind === "unknown"; });
    if (!need.length || !C() || !C().askJob) return Promise.resolve(r);
    return need.reduce(function (p, s) {
      return p.then(function () {
        return C().askJob("helper", "helper", [{ role: "system", content: "Give the single shell command that exactly undoes the given command on Android/Termux, or NONE if it cannot be undone. Answer JSON only: {\"undo\":\"...\",\"why\":\"...\"}" }, { role: "user", content: s.cmd }], { slot: "worker-shell" }).then(function (a) {
          var j = jsonIn(a && a.text); if (!j || !j.undo || /^none$/i.test(j.undo)) return;
          var sc = screen(j.undo); if (sc.refuse) return;
          s.undo = String(j.undo); s.undoFrom = "helper model (unproven)"; s.kind = "change"; s.irreversible = false;
          r.issues = r.issues.filter(function (x) { return x.step !== s.n || x.level !== "confirm"; });
          r.issues.push({ level: "warn", step: s.n, text: "Step " + s.n + "'s undo comes from the helper model: proven only by a run." });
        });
      });
    }, Promise.resolve()).then(function () { return r; });
  }
  function review(r) {   /* judge model: risks, missing preconditions, whether the post-test proves the intent */
    if (!C() || !C().askJob) return Promise.resolve({ ok: false, notes: [] });
    return C().askJob("judge", "judge", [{ role: "system", content: "Review this recipe. Answer JSON only: {\"ok\":true|false,\"notes\":[\"short issue\"]}. Look for: a missing precondition, a post-test that does not prove the intent, a risky step, a wrong undo." }, { role: "user", content: r.title + "\n" + describe(r) }], { slot: "judge" }).then(function (a) {
      var j = jsonIn(a && a.text); return j ? { ok: !!j.ok, notes: (j.notes || []).map(String).slice(0, 12) } : { ok: false, notes: [] };
    });
  }

  W.MeridianRecipes = { classify: classify, compile: compile, lint: lint, run: execute, describe: describe, list: load, store: store,
    remove: function (rid) { save(load().filter(function (x) { return x.id !== rid; })); }, get: function (rid) { return load().filter(function (x) { return x.id === rid; })[0] || null; },
    draftFrom: draftFrom, undoFor: undoFor, review: review, screen: screen };
})(typeof window !== "undefined" ? window : globalThis);
