/* meridian-labs-runner.js: Labs' runner, our own workflow on GitHub (window.MeridianLabsRunner).
   The phone starts it from Termux with gh (gh workflow run labs-runner.yml), follows it (gh run list) and brings the
   results back (gh run download labs-<id>, results.json) into ~/.meridian/labs/<session>/runner/<id>/. The jobs are
   tools/labs-runner/ in the repository: "emulator" boots a virtual Android phone on GitHub's KVM runner and tests it
   (EMULATOR evidence), "kernel" builds the Android Common Kernel (HOST evidence). The Test tab's runner tests read the
   newest finished result of their job: a pending run is UNKNOWN (running), no run is BLOCKED with how to start one.
   The repository is a setting (default kukirin-ui/Clean-Meridian): its Actions minutes pay for the runs. */
(function (W) {
  "use strict";
  var D = W.document, KEY = "m-labs-runner";
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function say(m) { try { W.toast(m); } catch (e) { } }
  function load() { try { return JSON.parse(W.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  var S = load(); S.repo = S.repo || "kukirin-ui/Clean-Meridian"; S.runs = S.runs || []; S.api = S.api || "36"; S.branch = S.branch || "";
  function save() { try { S.runs = S.runs.slice(-20); W.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  function termux(sh) { return new Promise(function (res) { var X = W.MeridianRepro; if (!X || !X.sh) { res(null); return; } X.sh(sh).then(function (o) { res(o == null ? null : String(o)); }, function () { res(null); }); }); }
  function sandbox() { try { return W.MeridianLabs.target().sandbox.replace(/^~\//, ""); } catch (e) { return ".meridian/labs/lab"; } }
  function ack() { try { var k = (W.MeridianLabs.target().env || {}).kernel || ""; var m = k.match(/^(\d+)\.(\d+)\.\d+-(android\d+)/); return m ? m[3] + "-" + m[1] + "." + m[2] : "android16-6.12"; } catch (e) { return "android16-6.12"; } }
  var JOBS = { emulator: { name: "Virtual phone", what: "Boots Android on GitHub's KVM runner and tests it: boot time, services, SELinux, crashes, ANRs, init, packages, an app start, a second boot. About 15 minutes." },
    kernel: { name: "Kernel build", what: "Builds the Android Common Kernel for this phone's branch (gki_defconfig, Image and modules) with clang. About 30 to 60 minutes." } };
  var busy = "", note = "";
  function start(job) {
    if (busy) return Promise.resolve(null);
    var id = job.slice(0, 3) + Date.now().toString(36), br = S.branch || ack();
    busy = "Starting " + JOBS[job].name + " on " + S.repo + "…"; note = ""; paint();
    return termux('command -v gh >/dev/null || { echo __NOGH; exit 0; }\ngh auth status >/dev/null 2>&1 || { echo __NOAUTH; exit 0; }\ngh workflow run labs-runner.yml -R ' + q(S.repo) + ' -f job=' + job + ' -f id=' + id + ' -f api=' + q(S.api) + ' -f branch=' + q(br) + ' 2>&1; echo "__RC=$?"').then(function (o) {
      busy = "";
      if (o == null) note = "Termux did not answer.";
      else if (/__NOGH/.test(o)) note = "gh is not installed in Termux: pkg install gh, then gh auth login.";
      else if (/__NOAUTH/.test(o)) note = "gh is not signed in: run gh auth login in Termux.";
      else if (!/__RC=0/.test(o)) note = "GitHub refused the run: " + o.replace(/__RC=\d+/, "").trim().slice(-300) + (/not find|404/i.test(o) ? " (is labs-runner.yml on the repository's default branch?)" : "");
      else { S.runs.push({ id: id, job: job, at: Date.now(), state: "queued", branch: br, api: S.api }); save(); note = JOBS[job].name + " started (" + id + "). Labs checks on it every minute while this page is open."; }
      paint(); return o;
    });
  }
  var polling = false;
  function poll() {
    var open = S.runs.filter(function (r) { return r.state !== "done" && r.state !== "failed"; }); if (!open.length || polling) return Promise.resolve();
    polling = true;
    return termux('gh run list -R ' + q(S.repo) + ' --workflow labs-runner.yml --limit 30 --json databaseId,displayTitle,status,conclusion,url 2>&1').then(function (o) {
      polling = false; var list = null; try { list = JSON.parse(String(o || "").slice(String(o || "").indexOf("["))); } catch (e) { }
      if (!list) return;
      var chain = Promise.resolve();
      open.forEach(function (r) { var g = list.filter(function (x) { return x.displayTitle === "labs " + r.job + " " + r.id; })[0]; if (!g) return;
        r.gid = g.databaseId; r.url = g.url; r.state = g.status === "completed" ? "fetching" : g.status;
        if (g.status === "completed") chain = chain.then(function () { return fetchRun(r, g.conclusion); }); });
      save(); return chain.then(paint);
    });
  }
  function fetchRun(r, conclusion) {
    var dir = '"$HOME/' + sandbox() + '/runner/' + r.id + '"';
    return termux('rm -rf ' + dir + ' && mkdir -p ' + dir + ' && gh run download ' + r.gid + ' -R ' + q(S.repo) + ' -n labs-' + r.id + ' -D ' + dir + ' 2>&1; cat ' + dir + '/results.json 2>/dev/null | head -c 400000').then(function (o) {
      var j = null; try { j = JSON.parse(String(o || "").slice(String(o || "").indexOf("{"))); } catch (e) { }
      if (j && Array.isArray(j.results)) { r.results = j.results.map(function (x) { return { id: x.id, name: x.name, status: x.status, evidence: x.evidence, detail: x.detail, log: String(x.log || "").slice(-4000) }; }); r.state = "done"; r.done = Date.now(); r.conclusion = conclusion; }
      else { r.state = "failed"; r.why = "The run ended (" + conclusion + ") without results: " + String(o || "").slice(-300); }
      save();
    });
  }
  setInterval(function () { if (!D.hidden && S.runs.some(function (r) { return r.state !== "done" && r.state !== "failed"; })) poll(); }, 60000);
  /* what the Test tab's runner test asks: the newest run of a job, as one result */
  function verdict(job, testId) {
    var rs = S.runs.filter(function (r) { return r.job === job; }), last = rs[rs.length - 1], done = rs.filter(function (r) { return r.state === "done"; }).slice(-1)[0];
    if (last && last.state !== "done" && last.state !== "failed") return { status: "UNKNOWN", evidence: "NONE", detail: JOBS[job].name + " is running on GitHub (" + last.id + ", " + last.state + ", started " + new Date(last.at).toLocaleTimeString() + "). The result comes back when it finishes.", log: last.url || "" };
    if (!done) return { status: "BLOCKED", evidence: "NONE", detail: "Needs the runner: Labs › Test › Runner › Start " + JOBS[job].name.toLowerCase() + " (" + JOBS[job].what.replace(/.*About/, "about") + ", on " + S.repo + "'s Actions minutes).", log: last && last.why || "" };
    var own = done.results.filter(function (x) { return x.id === testId; })[0], all = done.results, bad = all.filter(function (x) { return x.status === "FAIL"; });
    var st = own ? own.status : bad.length ? "FAIL" : all.length ? "PASS" : "UNKNOWN";
    return { status: st, evidence: own ? own.evidence : (all[0] || {}).evidence || "NONE", detail: (own ? own.detail : "") + (all.length > 1 ? " · " + all.filter(function (x) { return x.status === "PASS"; }).length + " of " + all.length + " runner checks passed" + (bad.length ? " (failed: " + bad.map(function (x) { return x.name; }).join(", ") + ")" : "") : "") + " · run " + done.id + " (" + new Date(done.done).toLocaleString() + ")",
      log: all.map(function (x) { return x.status + "  " + x.name + ": " + x.detail; }).join("\n") + (own && own.log ? "\n\n" + own.log : "") };
  }
  function html() {
    setTimeout(poll, 0);
    return '<section class="pmcard" id="lrun"><b class="pmlbl">Runner (GitHub)</b><p class="pmfine">What a phone cannot do runs on GitHub, with our own workflow (labs-runner.yml). Results come back here and into the tests above. Needs gh in Termux, signed in.</p>'
      + '<label class="lbx-l">Repository (its Actions minutes pay)<input id="lrun-repo" type="text" spellcheck="false" value="' + E(S.repo) + '"></label>'
      + '<label class="lbx-l">Virtual phone: Android API level<input id="lrun-api" type="text" inputmode="numeric" value="' + E(S.api) + '"></label>'
      + '<label class="lbx-l">Kernel branch<input id="lrun-branch" type="text" spellcheck="false" placeholder="' + E(ack()) + '" value="' + E(S.branch) + '"></label>'
      + Object.keys(JOBS).map(function (k) { return '<div class="lbx-item"><div class="lbx-it"><b>' + E(JOBS[k].name) + '</b><span>' + E(JOBS[k].what) + '</span></div><div class="lbx-row"><button type="button" class="ghost" data-lrun="start" data-job="' + k + '"' + (busy ? " disabled" : "") + '>Start ' + E(JOBS[k].name.toLowerCase()) + '</button></div></div>'; }).join("")
      + (busy ? '<p class="lte-fine">' + E(busy) + '</p>' : '') + (note ? '<p class="lte-fine">' + E(note) + '</p>' : '')
      + (S.runs.length ? S.runs.slice(-6).reverse().map(function (r) { var c = r.results ? r.results.filter(function (x) { return x.status === "PASS"; }).length + "/" + r.results.length + " passed" : ""; return '<p class="lte-fine"><span class="lte-st ' + (r.state === "done" ? (r.results.some(function (x) { return x.status === "FAIL"; }) ? "er" : "ok") : r.state === "failed" ? "er" : "un") + '">' + E(r.state) + '</span> ' + E(JOBS[r.job].name) + ' · ' + E(r.id) + ' · ' + E(new Date(r.at).toLocaleString()) + (c ? " · " + c : "") + (r.why ? " · " + E(r.why) : "") + '</p>'; }).join("") : '') + '</section>';
  }
  function paint() { var el = D.getElementById("lrun"); if (el) { var t = D.createElement("div"); t.innerHTML = html(); el.replaceWith(t.firstChild); } }
  D.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest('[data-lrun="start"]'); if (!b) return; read(); start(b.getAttribute("data-job")); });
  function read() { var g = function (id) { var el = D.getElementById(id); return el ? el.value.trim() : ""; }; var r = g("lrun-repo"); if (/^[\w.-]+\/[\w.-]+$/.test(r)) S.repo = r; var a = g("lrun-api"); if (/^\d{2}$/.test(a)) S.api = a; var b = g("lrun-branch"); S.branch = /^[\w.-]*$/.test(b) ? b : S.branch; save(); }
  W.MeridianLabsRunner = { html: html, start: start, poll: poll, verdict: verdict, runs: function () { return JSON.parse(JSON.stringify(S.runs)); }, set: function (o) { for (var k in o) S[k] = o[k]; save(); }, jobs: function () { return Object.keys(JOBS); } };
})(window);
