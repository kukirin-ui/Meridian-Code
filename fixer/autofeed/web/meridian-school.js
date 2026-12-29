/* MERIDIAN_SCHOOL  meridian-school.js: the Fixer goes to school every day. A day's portion of its tasks (meridian-school-tasks.js)
   is repaired again for real, in the Sandbox, and compared with the last time each one was asked. What it could do and no
   longer can is not only counted: the reason is looked for (another Meridian, another tool in Termux, or neither, which leaves
   the phone itself), the task goes at once to the duel, the stronger way, and Core hears of it.
   A day is done when the phone is on its charger, or when the owner asks. Nothing is learned from a repair that is right only
   for the one run: a second question is asked wherever the task has one.
   MeridianSchool: html(), run({ all, count }) -> { asked, ok, wrong, changed }, stop(), state(), day(tasks, state, langs, n) */
(function (W) {
  "use strict";
  var D = W.document, KEY = "fx-school", PORTION = 24, on = false, halt = false, now = null;
  function load() { var s = null; try { s = JSON.parse(W.localStorage.getItem(KEY) || "null"); } catch (e) { /* a saved school day may be unreadable: start empty */ } s = s && typeof s === "object" ? s : {}; s.last = s.last || {}; s.days = Array.isArray(s.days) ? s.days : []; return s; }
  function save(s) { s.days = s.days.slice(-30); try { W.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* no storage: today's school stays for this page */ } }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function version() { try { return String(W.MeridianPhone.version()); } catch (e) { return ""; } }
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* today's tasks: first what went wrong last time, then what was not asked for the longest */
  function day(tasks, s, langs, n) {
    var list = tasks.filter(function (t) { return !langs || langs[t.lang]; }).map(function (t, i) { var l = s.last[t.id]; return { t: t, k: !l ? 1 : l.r !== "ok" ? 0 : 2 + l.at / 1e13, i: i }; }).sort(function (a, b) { return a.k - b.k || a.i - b.i; }).map(function (x) { return x.t; });
    /* every language gets its turn in a day: with the list in its own order the first days were Python only */
    var bad = 0; while (bad < list.length && s.last[list[bad].id] && s.last[list[bad].id].r !== "ok") bad++;
    var by = {}, order = [], out = list.slice(0, bad); list.slice(bad).forEach(function (t) { if (!by[t.lang]) { by[t.lang] = []; order.push(t.lang); } by[t.lang].push(t); });
    for (var i = 0, more = true; more; i++) { more = false; order.forEach(function (l) { if (by[l][i]) { out.push(by[l][i]); more = true; } }); }
    return out.slice(0, n || PORTION);
  }
  function tasks() {
    if (W.MeridianSchoolTasks) return Promise.resolve(W.MeridianSchoolTasks);
    return new Promise(function (ok, no) { var s = D.createElement("script"); s.src = "meridian-school-tasks.js"; s.onload = function () { ok(W.MeridianSchoolTasks || []); }; s.onerror = function () { no(new Error("The school's tasks are not in this app.")); }; D.head.appendChild(s); });
  }
  function caseOf(t) {
    var o = W.MeridianAutoFeed.ownRun(t.lang); if (!o) return null;
    return { id: "school-" + t.id, lang: t.lang, size: 10, benchmark: true, files: [{ path: o.path, broken: t.code }], run: { build: o.build, cmd: o.cmd, memMB: o.memMB, timeoutS: 5 }, expect: t.expect, faults: [] };
  }
  /* one task: "ok", "wrong" (right for its run, not for the second question) or "no" */
  function one(t, how) {
    var R = W.MeridianRepair, c = caseOf(t); if (!c) return Promise.resolve({ r: "skip" });
    var quit = function () { return halt; };
    return R[how || "repair"](c, { stop: quit }).then(function (v) {
      if (v.error) return { r: "skip", why: v.error }; if (!v.ok) return { r: "no", tries: v.tries };
      if (!t.other) return { r: "ok", by: v.pattern, tries: v.tries };
      var f = v.files[0], z = f.text.replace(t.other[0], function () { return t.other[1]; });
      return R.check(Object.assign({}, c, { expect: t.other[2] }), [{ path: f.path, text: z }]).then(function (x) { return { r: x.pass && z !== f.text ? "ok" : "wrong", by: v.pattern, tries: v.tries }; });
    });
  }
  function reason(was, ver, tool) { return was.v !== ver ? "Meridian went from " + (was.v || "an older one") + " to " + ver : was.t !== tool ? "the tool in Termux changed: " + (was.t || "none") + " is now " + (tool || "none") : "nothing in Meridian or its tools changed, so it is the phone: heat, memory or time"; }

  function run(o) {
    o = o || {}; if (on) return Promise.resolve(null); on = true; halt = false;
    var s = load(), ver = version(), d = { d: today(), v: ver, asked: 0, ok: 0, wrong: 0, changed: [], ms: 0, no: {}, left: 0 }, t0 = Date.now(), tools = {};
    now = { n: 0, of: 0, id: "" }; paint();
    return Promise.all([tasks(), W.MeridianEngines.ask("run", "tools", {}, { from: "fixer" }).then(function (r) { return r.output || r; }, function () { return {}; })]).then(function (x) {
      tools = x[1].versions || {}; var list = day(x[0], s, x[1].langs, o.all ? x[0].length : o.count);
      /* what this phone has no tool for is said, not left out in silence */
      if (x[1].langs) x[0].forEach(function (t) { if (!x[1].langs[t.lang]) d.no[t.lang] = (d.no[t.lang] || 0) + 1; });
      now.of = list.length;
      return list.reduce(function (p, t) { return p.then(function () {
        if (halt) return; now.n++; now.id = t.id; now.lang = t.lang; paint();
        return one(t).then(function (r) {
          if (halt) return; if (r.r === "skip") { d.left++; return; } var was = s.last[t.id], tool = String(tools[t.lang] || tools[{ python: "python3", javascript: "node", c: "clang", cpp: "clang", java: "javac", rust: "rustc", typescript: "tsc" }[t.lang]] || "");
          d.asked++; if (r.r === "ok") d.ok++; if (r.r === "wrong") d.wrong++; s.last[t.id] = { r: r.r, by: r.by || "", v: ver, t: tool, at: Date.now() };
          if (was && was.r === "ok" && r.r !== "ok") return one(t, "duel").then(function (z) { var c = { id: t.id, lang: t.lang, why: reason(was, ver, tool), duel: z.r === "ok" }; d.changed.push(c); if (z.r === "ok") s.last[t.id].duel = 1;
            try { if (W.MeridianBus && W.MeridianBus.beat) W.MeridianBus.beat("parallel.fixer", false, 0, "school: " + t.id + " no longer repaired; " + c.why); } catch (e) { /* the pulse may not hear a lesson was lost */ } });
        }); }).then(function () { save(s); }); }, Promise.resolve());
    }).then(function () { d.ms = Date.now() - t0; if (d.asked) { s.days = s.days.filter(function (x) { return x.d !== d.d || x.asked > d.asked && !o.all; }).concat([d]); save(s); } return d; }, function (e) { d.why = String(e && e.message || e); return d; })
      .then(function (r) { on = false; now = null; paint(); return r; });
  }
  function known(s) { var k = Object.keys(s.last), ok = k.filter(function (i) { return s.last[i].r === "ok"; }).length; return { n: k.length, ok: ok }; }
  var NAMES = { python: "Python", javascript: "JavaScript", typescript: "TypeScript", c: "C", cpp: "C++", java: "Java", kotlin: "Kotlin", rust: "Rust", go: "Go", bash: "Bash", sh: "Shell", shell: "Shell", lua: "Lua", ruby: "Ruby", php: "PHP", perl: "Perl" };
  function untried(l) {
    var no = l && l.no || {}, k = Object.keys(no), n = k.reduce(function (a, x) { return a + no[x]; }, 0), h = "";
    if (n) h += n + (n === 1 ? " task was" : " tasks were") + " not tried: this phone has no tools for " + k.map(function (x) { return (NAMES[x] || x) + " (" + no[x] + ")"; }).join(", ") + ".";
    if (l && l.left) h += (h ? " " : "") + l.left + (n ? " more" : l.left === 1 ? " task" : " tasks") + " could not be run.";
    return h ? '<p class="no">' + E(h) + "</p>" : "";
  }
  function html() {
    var s = load(), k = known(s), l = s.days[s.days.length - 1], c = l && l.changed || [];
    return '<section class="fsch"><header><b>School</b><span>' + (k.n ? k.ok + " of " + k.n + " tasks done right" : "Not been yet") + '</span></header>'
      + '<div class="fschdays">' + s.days.slice(-14).map(function (x) { var p = x.asked ? x.ok / x.asked : 0; return '<i style="height:' + Math.max(3, Math.round(p * 34)) + 'px"' + (x.changed && x.changed.length ? ' class="ch"' : "") + ' title="' + E(x.d + ": " + x.ok + " of " + x.asked) + '"></i>'; }).join("") + '</div>'
      + (on ? '<p role="status">Task ' + now.n + (now.of ? " of " + now.of : "") + (now.lang ? " · " + E(now.lang) : "") + '</p>' : '<p>' + (l ? E(l.d) + ": " + l.ok + " of " + l.asked + (l.wrong ? ", " + l.wrong + " right only for its own run" : "") + "." : "Every day on the charger it repeats a part of its tasks, and says why when it can no longer do one.") + '</p>')
      + (on ? "" : untried(l)) + c.map(function (x) { return '<p class="ch"><b>' + E(x.id) + '</b> ' + E(x.why) + ". " + (x.duel ? "The duel still repairs it." : "The duel cannot repair it either.") + '</p>'; }).join("")
      + '<footer>' + (on ? '<button type="button" class="ghost" data-sch="stop">Stop</button>' : '<button type="button" class="ghost" data-sch="day">Today\'s tasks</button><button type="button" class="ghost" data-sch="all">All of them</button>') + '</footer></section>';
  }
  function paint() { var el = D && D.getElementById("fpschool"); if (el) el.innerHTML = html(); }
  /* once a day, on the charger, when the Fixer has nothing else to do */
  function daily() {
    if (on || !W.navigator || !W.navigator.getBattery) return; var s = load(), l = s.days[s.days.length - 1]; if (l && l.d === today()) return;
    var A = W.MeridianAutoFeed, P = W.MeridianPage.need("fixer.program"); if (A.status().on || P && P.busy()) return;
    W.navigator.getBattery().then(function (b) { if (b.charging && !on) run({}); }, function () { });
  }
  if (D && D.addEventListener) {
    D.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-sch]"), k = b && b.getAttribute("data-sch"); if (k === "stop") halt = true; else if (k) run({ all: k === "all" }); });
    var st = D.createElement("style"); st.textContent = ".fsch{border-top:1px solid var(--line);padding:12px 2px}.fsch header{display:flex;justify-content:space-between;gap:8px}.fsch header span,.fsch p{color:var(--muted);font-size:13px}.fsch p{margin:6px 0}.fsch p.ch{color:var(--fg)}.fschdays{display:flex;align-items:flex-end;gap:3px;height:34px;margin:8px 0}.fschdays:empty{display:none}.fschdays i{flex:1;max-width:18px;background:var(--accent);opacity:.75}.fschdays i.ch{background:var(--bad)}.fsch footer{display:flex;gap:8px}.fsch footer button{min-height:44px;flex:1}"; (D.head || D.documentElement).appendChild(st);
    if (W.MeridianClock && W.MeridianClock.every) W.MeridianClock.every(1800, daily, { name: "fixer.school" });
  }
  W.MeridianSchool = { html: html, run: run, stop: function () { halt = true; }, state: load, day: day, one: one, reason: reason };
})(window);
