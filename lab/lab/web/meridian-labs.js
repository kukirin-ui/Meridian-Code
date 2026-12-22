/* meridian-labs.js 3.0.17: Labs, one place for testing on this phone.
   One shell around the Android engines: the test engine, the Android Engineering Engine (modules/android-lab), test
   material you import, the Library of sources and the Android VM (lab/vm). Reproduce and Recipes, the code Generator and
   the Forge are the Fixer's and live on the Fixer page (fixer/repro, fixer/flow); when a Lab needs a repair it opens the Fixer
   (fixer(cmd, out)) and the screen moves there. Every tab shows the same target bar: which phone, which Android, which kernel and
   vendor build, which sandbox session, which imported component. Everything a Lab copies, unpacks or removes happens
   inside the session folder ($HOME/.meridian/labs/<session>); the original files are only read, never changed.
   Page state: view "labs", more = the tab (test, build, engine, material, vm, library). */
(function (W) {
  "use strict";
  var D = W.document, KEY = "m-labs";
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return D.getElementById(id); }
  function say(m) { try { MeridianPage.need("app.toast")(m); } catch (e) { } }
  function load() { try { return JSON.parse(W.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  var S = load();
  S.items = S.items || []; S.set = S.set || {}; S.env = S.env || null;
  function save() { try { W.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

  /* ---------------- settings: each slider changes what a Lab really does ---------------- */
  var SET = [
    { k: "cap", label: "Sandbox size limit", unit: "MB", min: 64, max: 8192, step: 64, def: 1024, what: "Material bigger than this is not copied in. Checked with du before the copy." },
    { k: "secs", label: "Time per Lab command", unit: "s", min: 10, max: 900, step: 10, def: 120, what: "A copy, an inspection or a hash that runs longer is stopped (timeout)." },
    { k: "lines", label: "Lines shown when you inspect", unit: "lines", min: 20, max: 1000, step: 20, def: 120, what: "How much of a listing or a file Inspect shows." }
  ];
  function set(k) { var d = SET.filter(function (s) { return s.k === k; })[0]; var v = Number(S.set[k]); return isFinite(v) && v >= d.min && v <= d.max ? v : d.def; }

  /* ---------------- the shell ---------------- */
  /* the one Termux helper of all Labs files: Core's job (MeridianJobs), else Parallel's own runner while Core is away. A script
     that failed has still answered: its output comes back whatever its exit code. null: Termux gave no answer. These reads are
     not steps of the run that is on the page. The scripts carry their own time limits (tmo); the wait here is only the last one */
  var LAB_OUT_MAX = 512000, LAB_WAIT = 900000;
  function tidyOut(o) { o = String(o == null ? "" : o).replace(/\u001b\[[0-9;]*[A-Za-z]/g, ""); return o.length > LAB_OUT_MAX ? o.slice(-LAB_OUT_MAX) : o; }
  function ownRunner(sh, ms, res) {
    var open = MeridianPage.need("parallel.jobOpen"), poll = MeridianPage.need("parallel.jobPoll"), h = null, t0 = Date.now();
    try { h = typeof open === "function" && typeof poll === "function" ? open(sh) : null; } catch (e) { h = null; }
    if (!h || typeof h === "string") { res(null); return; }
    (function look() {
      var st = null; try { st = JSON.parse(poll(h) || "null"); } catch (e) { st = null; }
      if (st && st.done) { res(tidyOut(st.out)); return; }
      if (Date.now() - t0 > ms) { res(null); return; }
      setTimeout(look, 400);
    })();
  }
  function run(sh, opts) {
    return new Promise(function (res) {
      var J = W.MeridianJobs, ms = opts && Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : LAB_WAIT;
      if (!J || typeof J.run !== "function" || typeof J.available === "function" && !J.available()) { ownRunner(String(sh || ""), ms, res); return; }
      J.run("termux", { script: String(sh || "") }, { timeoutMs: ms, prefix: "labs", steps: false }).then(function (r) {
        res(r && (r.ok || r.text || r.code > 0) ? tidyOut(r.text) : null);
      }, function () { res(null); });
    });
  }
  /* the Labs sandbox folder relative to $HOME: the one answer for every Labs file that writes there */
  function box() { return ("~/.meridian/labs/" + sid()).replace(/^~\//, ""); }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  /* a path you typed, for the shell: ~ becomes $HOME (outside the quotes, so it expands); the rest is quoted */
  function qp(p) { p = String(p).trim(); if (/^~(\/|$)/.test(p)) return '"$HOME"' + (p.length > 1 ? q(p.slice(1)) : ""); return q(p); }
  function okSrc(p) { p = String(p || "").trim(); return p && !/[\n\r\0]/.test(p) && p.length < 1024; }
  function sid() { if (!S.sid) { var d = new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; }; S.sid = "lab-" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()); save(); } return S.sid; }
  function root() { return '"$HOME/.meridian/labs/' + sid() + '"'; }
  function tmo() { return "timeout " + set("secs") + " "; }

  /* ---------------- the target: this phone, from Core's profile; Termux's own version and free space from Termux ---------------- */
  var ENV_SH = ['echo "termux=${TERMUX_VERSION:-}"', 'echo "free=$(df -k "$HOME" 2>/dev/null | awk \'NR==2{print $4}\')"'].join("\n");
  var reading = false;
  function fromProfile() {
    var P = W.MeridianPlatform, pr = P && P.profile ? P.profile() : null; if (!pr) return null;
    var p = pr.props || {}, c = pr.caps || {}, k = pr.kernel || {};
    return { model: p["ro.product.model"] || c.model || "", maker: p["ro.product.manufacturer"] || "", device: p["ro.product.device"] || "",
      android: (p["ro.build.version.release"] || "") + "/" + (p["ro.build.version.sdk"] || ""), kernel: k.release || "", abi: c.abi || p["ro.product.cpu.abi"] || "",
      soc: c.soc || "", vendor: p["ro.vendor.build.fingerprint"] || "", patch: p["ro.build.version.security_patch"] || "" };
  }
  function readEnv(paint) {
    if (reading) return; reading = true;
    var e = fromProfile() || {}; e.at = Date.now();
    run("echo __E\n" + ENV_SH + "\necho __Z").then(function (o) {
      reading = false;
      var i = o ? o.indexOf("__E") : -1, j = o ? o.indexOf("__Z") : -1;
      if (i >= 0 && j >= 0) o.slice(i + 3, j).split("\n").forEach(function (l) { var m = l.match(/^(\w+)=(.*)$/); if (m) e[m[1]] = m[2].trim(); });
      else if (paint) say("Termux did not answer: its version and free space are not read.");
      if (!fromProfile() && paint) say("Meridian Core has not built the phone's profile yet: open Meridian Core once.");
      S.env = e; save(); repaintBar();
    });
  }
  function ago(t) { var s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(t).toLocaleDateString(); }
  function active() { return S.items.filter(function (x) { return x.id === S.active; })[0] || null; }
  function barHtml() {
    var e = S.env || {}, a = active(), k = function (v) { return v ? E(v) : '<i class="lbx-un">not read yet</i>'; };
    return '<section class="lbx-bar" id="lbxbar" aria-label="What is being tested">'
      + '<div class="lbx-bh"><b>Target</b><span class="lbx-pill">this phone · read-only</span><button type="button" class="lbx-mini" data-lbx="env">' + (reading ? "Reading…" : "Read again") + '</button></div>'
      + '<dl class="lbx-facts"><dt>Device</dt><dd>' + k(e.model ? (e.maker ? e.maker + " " : "") + e.model + (e.device ? " (" + e.device + ")" : "") : "") + '</dd>'
      + '<dt>Android</dt><dd>' + k(e.android ? e.android.replace("/", " · API ") + (e.patch ? " · patch " + e.patch : "") : "") + '</dd>'
      + '<dt>Kernel</dt><dd>' + k(e.kernel) + '</dd><dt>Chip</dt><dd>' + k([e.soc, e.abi].filter(Boolean).join(" · ")) + '</dd>'
      + '<dt>Vendor</dt><dd class="lbx-mono">' + k(e.vendor) + '</dd><dt>Termux</dt><dd>' + k(e.termux) + '</dd>'
      + '<dt>Sandbox</dt><dd class="lbx-mono">~/.meridian/labs/' + E(sid()) + ' <button type="button" class="lbx-mini" data-lbx="newsess">New session</button></dd>'
      + '<dt>Component</dt><dd>' + (a ? E(KIND[a.kind] + " · " + a.name) + ' <span class="lbx-mono">sha ' + E((a.sha || "—").slice(0, 12)) + '</span>' : '<i class="lbx-un">none chosen: Labs test this phone itself</i>') + '</dd></dl>'
      + (e.at ? '<p class="lbx-fine">From Meridian Core\'s profile, ' + E(ago(e.at)) + '.</p>' : '') + '</section>';
  }
  function repaintBar() { var b = $("lbxbar"); if (b) b.outerHTML = barHtml(); }

  /* ---------------- tabs ---------------- */
  var TABS = [
    ["compile", "Android", "The compiler for this phone, all in Termux: Termux's own clang, Rust, Java, Gradle, d8 and aapt2 build the apps here, nothing else is installed beside Termux. Only android.jar comes from Google, after you accept Google's SDK licence. The kit stays in ~/meridian-kit. It is not put inside an app and it is not given to anyone else. A backup tar in Download is your own copy: put that file on your Google Drive yourself.", ["Look", "Install", "Build", "Backup"]],
    ["test", "Test", "Labs' test engine: it discovers every test that fits the target (this phone, your material or a fetched source), runs them, follows failures with more tests and keeps the evidence. The Android Auto feed repeats it and marks regressions.", ["Discover", "Run", "Follow failures", "Report"]],
    ["build", "Build", "Android parts, made and repaired the Fixer's way: practice cases with 1 to 3 faults at four levels (HAL stacks, kernel drivers, device trees, init, SELinux, VINTF, Android.bp, Kconfig), components you describe, your own files, and the whole phone mapped layer by layer.", ["Write", "Check", "Repair", "Verify and build"]],
    ["engine", "Engineer", "The Android Engineering Engine: cases about Android parts (HALs, services, kernel interfaces) worked in its own sessions, checked before anything is approved.", ["Pick a case", "Check environment", "Run", "Score and approve"]],
    ["material", "Material", "Bring your own kernel source, vendor files, system images, repositories, configs and patches into the sandbox. The original is only read; the Lab works on the copy.", ["Point to it", "Check size", "Copy in", "Inspect, test, replace"]],
    ["vm", "Android VM", "A virtual machine on this phone through Android's own Virtualization Framework: no root, its own kernel and memory. First a small Linux proves the phone can; a full Android guest comes next.", ["Check the phone", "Allow", "Download the guest", "Start", "Read its console"]],
    ["library", "Library", "Where the material comes from: official sources first, each with its maintainer, branch, license and the date it was looked at. Unclear licenses are kept apart.", ["Find a source", "Check the license", "Fetch into the sandbox", "Record its hash"]]
  ];
  /* "more" is the page's own top-level let: Parallel hands it in (app.more, parallel.setMore) */
  function cur() { try { var m = typeof MeridianPage.need("app.more") !== "undefined" ? MeridianPage.need("app.more") : ""; for (var i = 0; i < TABS.length; i++) if (TABS[i][0] === m) return m; } catch (e) { } return S.tab && TABS.some(function (t) { return t[0] === S.tab; }) ? S.tab : "compile"; }
  /* a typed request (Aurora's front door through Parallel's routeTask, the Coder's way: MeridianCoder.prefill): kept, shown
     at the top in its own box, and the tab that fits it by its words opened; nothing runs until the owner taps. Material
     first (a kernel source, vendor files, an image are brought in), then Build (a kernel, driver, HAL, device tree, SELinux
     or init request), then Test ("test", "check", "does it work"); anything else keeps the tab the owner had. */
  var REQ_MATERIAL = /\b(kernel source|kernel tree|vendor (files|partition|tree|blobs?)|(system|boot|vendor|recovery|super|dtbo|init_boot) ?image|\.img\b|firmware (file|image|dump)|izvor(ni kod)? kernela|vendor datotek\w*)/i;
  var REQ_BUILD = /\b(kernel|driver\w*|drajver\w*|hal|hals|hidl|aidl hal|device ?tree|dts\w*|dtb\w*|selinux|sepolicy|avc|init(\.rc| rc| service| servis\w*)?|vintf|android\.bp|kconfig|defconfig|modul\w* kernela)\b/i;
  var REQ_TEST = /\b(test\w*|check\w*|does (it|this|my \w+) work|is it working|verify|provjer\w*|testiraj\w*|radi li)\b/i;
  function tabFor(text) {
    var t = String(text || "");
    if (REQ_MATERIAL.test(t)) return "material";
    if (REQ_BUILD.test(t)) return "build";
    if (REQ_TEST.test(t)) return "test";
    return "";
  }
  function prefill(text) {
    var t = String(text == null ? "" : text).replace(/\r/g, "").trim().slice(0, 4000);
    if (!t) return { ok: false, why: "no request" };
    var tab = tabFor(t);
    S.req = { text: t, at: Date.now() };
    if (tab) S.tab = tab;
    save();
    try { var setMore = MeridianPage.need("parallel.setMore"); if (tab && typeof setMore === "function") setMore(tab); } catch (e) { }
    return { ok: true, tab: tab || cur() };
  }
  function reqHtml() {
    if (!S.req || !S.req.text) return "";
    return '<section class="lbx-req" id="lbxreq" aria-label="The request sent here"><div class="lbx-bh"><b>Your request</b><span class="lbx-pill">sent by Aurora · nothing runs until you tap</span>'
      + '<button type="button" class="lbx-mini" data-lbx="reqclear">Clear</button></div><p class="lbx-reqt">' + E(S.req.text) + '</p></section>';
  }
  function stages(t) { return '<ol class="lbx-stages mf-steps">' + t[3].map(function (s, i) { return '<li><span>' + (i + 1) + '</span>' + E(s) + '</li>'; }).join("") + '</ol>'; }
  function html() {
    var c = cur(), t = TABS.filter(function (x) { return x[0] === c; })[0];
    S.tab = c; save();
    try { var setMore = MeridianPage.need("parallel.setMore"); if (typeof setMore === "function" && MeridianPage.need("app.more") !== c) setMore(c); } catch (e) { }   /* the page's tab is the Lab you see */
    setTimeout(after, 0);
    return '<div class="stack lbx">'
      + '<section class="lbx-head"><p class="pmkick">Parallel · Labs</p><h2>Labs</h2><p class="lbx-lede">Test on this phone, inside a sandbox. Pick what you want to do; the target bar always says what is being tested.</p></section>'
      + reqHtml()
      + barHtml()
      + '<div class="lbx-tabs mf-tabs" role="tablist">' + TABS.map(function (x) { return '<button type="button" role="tab" data-lbxtab="' + x[0] + '" aria-selected="' + (x[0] === c) + '"' + (x[0] === c ? ' class="on"' : '') + '>' + E(x[1]) + '</button>'; }).join("") + '</div>'
      + '<section class="lbx-about"><p>' + E(t[2]) + '</p>' + stages(t) + '</section>'
      + '<div id="lbxbody">' + body(c) + '</div></div>';
  }
  function body(c) {
    if (c === "compile") return kitHtml();
    if (c === "test") return W.MeridianLabsEngine ? W.MeridianLabsEngine.html() : miss("Labs' test engine (meridian-labs-engine.js)");
    if (c === "build") return W.MeridianAndroidGen ? W.MeridianAndroidGen.html() : miss("Labs' Android generator (meridian-android-gen.js)");
    if (c === "engine") return '<div id="aelab"></div>';
    if (c === "material") return materialHtml();
    if (c === "vm") return W.MeridianVmLab ? W.MeridianVmLab.html() : miss("the Android VM lab (meridian-vm-lab.js)");
    if (c === "library") return W.MeridianLabsLibrary ? W.MeridianLabsLibrary.html() : miss("the Library (meridian-labs-library.js)");
    return "";
  }
  function miss(n) { return '<article class="pmcard"><b>Not in this build</b><p class="pmfine">' + E(n) + ' did not load. Nothing was run.</p></article>'; }
  function after() {
    var c = cur();
    if (c === "engine" && typeof MeridianPage.need("parallel.mountEngine") === "function") MeridianPage.need("parallel.mountEngine")();
    if (!S.env || Date.now() - S.env.at > 6 * 3600 * 1000) readEnv(false);
    if (c === "compile") kitLook(false);
  }

  /* ---------------- material ---------------- */
  var KIND = { kernel: "Kernel source or config", vendor: "Vendor files", system: "System image", repo: "Repository or archive", patch: "Config or patch", other: "Other" };
  var M = { src: "", kind: "kernel", check: null, busy: "", out: "", sel: null, fail: null };
  /* A Lab that needs a repair hands the failed command and what it printed to the Fixer; the screen moves to the Fixer page */
  function fixer(cmd, out) {
    if (typeof MeridianPage.need("parallel.pmDiagnose") !== "function") { say("The Fixer is not in this build."); return false; }
    MeridianPage.need("parallel.pmDiagnose")({ cmd: String(cmd || ""), out: String(out || ""), cwd: "~/.meridian/labs/" + sid() });
    return true;
  }
  function size(b) { b = Number(b) || 0; return b >= 1073741824 ? (b / 1073741824).toFixed(2) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : b >= 1024 ? Math.round(b / 1024) + " KB" : b + " B"; }
  function materialHtml() {
    var c = M.check, cap = set("cap") * 1048576;
    var h = '<section class="pmcard lbx-mat" id="lbxmat"><b class="pmlbl">Bring material into the sandbox</b>'
      + '<p class="pmfine">A file or a folder on this phone, for example <code>~/storage/downloads/kernel.tar.gz</code>. It is copied into <code>~/.meridian/labs/' + E(sid()) + '/import</code>; the original stays as it is.</p>'
      + '<label class="lbx-l">Path<input id="lbxsrc" type="text" autocomplete="off" spellcheck="false" value="' + E(M.src) + '" placeholder="~/storage/downloads/…"></label>'
      + '<label class="lbx-l">What it is<select id="lbxkind">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (k === M.kind ? " selected" : "") + '>' + E(KIND[k]) + '</option>'; }).join("") + '</select></label>'
      + '<div class="lbx-row"><button type="button" class="ghost" data-lbx="check"' + (M.busy ? " disabled" : "") + '>Check it</button><button type="button" class="btn" data-lbx="copy"' + (M.busy || !c || !c.ok || c.bytes > cap ? " disabled" : "") + '>Copy into the sandbox</button></div>';
    if (c) h += '<div class="lbx-check ' + (c.ok ? (c.bytes > cap ? "warn" : "ok") : "bad") + '">' + (c.ok ? '<b>' + E(c.type === "d" ? "Folder" : "File") + ' · ' + E(size(c.bytes)) + '</b>' + (c.what ? ' <span>' + E(c.what) + '</span>' : '') + (c.bytes > cap ? '<p>Bigger than the sandbox size limit (' + E(size(cap)) + '). Raise it in Settings below, or pick a smaller part.</p>' : '<p>Will run: <code>' + E(copyCmd(true)) + '</code></p>') : '<b>Not found</b><p>' + E(c.err || "Termux cannot read that path.") + '</p>') + '</div>';
    if (M.busy) h += '<p class="lbx-busy">' + E(M.busy) + '</p>';
    h += '</section><section class="pmcard"><b class="pmlbl">In this session (' + S.items.filter(function (x) { return x.sid === sid(); }).length + ')</b>';
    var mine = S.items.filter(function (x) { return x.sid === sid(); });
    if (!mine.length) h += '<p class="pmfine">Nothing imported yet. Labs then test this phone itself.</p>';
    mine.forEach(function (x) {
      h += '<div class="lbx-item' + (x.id === S.active ? " on" : "") + '"><div class="lbx-it"><b>' + E(x.name) + '</b><span>' + E(KIND[x.kind]) + ' · ' + E(size(x.bytes)) + ' · ' + E(x.files ? x.files + " files" : "file") + '</span>'
        + '<small class="lbx-mono">sha256 ' + E(x.sha || "—") + '</small><small>from ' + E(x.src) + ' · ' + E(ago(x.at)) + '</small></div>'
        + '<div class="lbx-row"><button type="button" class="ghost" data-lbxi="target" data-id="' + E(x.id) + '">' + (x.id === S.active ? "Chosen" : "Test this") + '</button><button type="button" class="ghost" data-lbxi="inspect" data-id="' + E(x.id) + '">Inspect</button><button type="button" class="ghost" data-lbxi="replace" data-id="' + E(x.id) + '">Replace</button><button type="button" class="ghost" data-lbxi="remove" data-id="' + E(x.id) + '">Remove</button></div></div>';
    });
    if (M.out) h += '<pre class="lbx-out" id="lbxout">' + E(M.out) + '</pre>';
    if (M.fail) h += '<div class="lbx-row"><button type="button" class="btn" data-lbx="fixer">Open in the Fixer</button></div>';
    h += '</section>' + settingsHtml();
    return h;
  }
  function settingsHtml() {
    return '<section class="pmcard lbx-set"><b class="pmlbl">Settings</b>' + SET.map(function (s) {
      var v = set(s.k);
      return '<label class="lbx-sl"><span><b>' + E(s.label) + '</b><output id="lbxv-' + s.k + '">' + E(v + " " + s.unit) + '</output></span>'
        + '<input type="range" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + v + '" data-lbxset="' + s.k + '" aria-label="' + E(s.label) + '">'
        + '<small>' + E(s.min + "–" + s.max + " " + s.unit + ". " + s.what) + '</small></label>';
    }).join("") + '</section>';
  }
  function dest(kind) { return root() + '/import/' + kind; }
  function copyCmd(show) {
    var src = show ? M.src.trim() : null;
    return show ? 'cp -a -- ' + src + ' ~/.meridian/labs/' + sid() + '/import/' + M.kind + '/' : "";
  }
  function paintMat() { var el = $("lbxbody"); if (el && cur() === "material") el.innerHTML = materialHtml(); }
  function check() {
    M.src = ($("lbxsrc") || {}).value || M.src; M.kind = ($("lbxkind") || {}).value || M.kind;
    if (!okSrc(M.src)) { say("Type the path of a file or folder first."); return; }
    M.busy = "Looking at it…"; M.check = null; paintMat();
    var p = qp(M.src);
    run('P=' + p + '\nif [ -d "$P" ]; then echo "T=d"; elif [ -f "$P" ]; then echo "T=f"; else echo "T=none"; fi\n[ -e "$P" ] && echo "B=$(' + tmo() + 'du -sb -- "$P" 2>/dev/null | cut -f1)"\n[ -f "$P" ] && command -v file >/dev/null && echo "W=$(file -b -- "$P" | head -c 120)"\necho __OK').then(function (o) {
      M.busy = "";
      if (o == null || o.indexOf("__OK") < 0) { M.check = { ok: false, err: "Termux did not answer. Is it connected?" }; paintMat(); return; }
      var g = function (k) { var m = o.match(new RegExp("^" + k + "=(.*)$", "m")); return m ? m[1].trim() : ""; };
      var t = g("T");
      M.check = t === "none" ? { ok: false, err: "Nothing at " + M.src + ". Termux sees ~/storage only after termux-setup-storage." } : { ok: true, type: t, bytes: Number(g("B")) || 0, what: g("W") };
      paintMat();
    });
  }
  function copy(replaceId) {
    var x = replaceId ? S.items.filter(function (i) { return i.id === replaceId; })[0] : null;
    var src = x ? x.src : M.src, kind = x ? x.kind : M.kind;
    if (!okSrc(src)) return;
    var name = String(src).replace(/\/+$/, "").split("/").pop() || "item";
    if (!x) x = S.items.filter(function (i) { return i.sid === sid() && i.kind === kind && i.name === name; })[0] || null;   /* the same name again is a replace */
    if (!/^[^/\0\n]+$/.test(name) || name === "." || name === "..") { say("That name cannot be used inside the sandbox."); return; }
    M.busy = (x ? "Replacing " : "Copying ") + name + "…"; M.fail = null; paintMat();
    var d = dest(kind), t = d + '/' + q(name);
    run('set -e\nmkdir -p ' + d + '\nrm -rf -- ' + t + '\n' + tmo() + 'cp -a -- ' + qp(src) + ' ' + d + '/\n'
      + 'if [ -d ' + t + ' ]; then echo "N=$(find ' + t + ' -type f | wc -l)"; echo "H=$(cd ' + t + ' && ' + tmo() + 'find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -d" " -f1)"; else echo "N=0"; echo "H=$(' + tmo() + 'sha256sum -- ' + t + ' | cut -d" " -f1)"; fi\n'
      + 'echo "B=$(du -sb -- ' + t + ' | cut -f1)"\necho __OK').then(function (o) {
      M.busy = "";
      if (o == null || o.indexOf("__OK") < 0) { M.out = "The copy did not finish" + (o ? ":\n" + o.slice(-600) : ": Termux did not answer.") + "\nNothing outside the sandbox was changed."; if (o) M.fail = { cmd: "cp -a -- " + src + " " + d + "/", out: o.slice(-4000) }; paintMat(); return; }
      var g = function (k) { var m = o.match(new RegExp("^" + k + "=(.*)$", "m")); return m ? m[1].trim() : ""; };
      var it = x || { id: "m" + Date.now().toString(36), sid: sid() };
      it.src = src; it.kind = kind; it.name = name; it.files = Number(g("N")) || 0; it.sha = g("H"); it.bytes = Number(g("B")) || 0; it.at = Date.now();
      if (!x) S.items.push(it);
      save(); M.out = (x ? "Replaced " : "Copied ") + name + " into the sandbox. sha256 " + it.sha + (it.files ? " (a hash over all " + it.files + " files)" : "") + "."; M.check = null; paintMat(); repaintBar();
    });
  }
  function inspect(id) {
    var x = S.items.filter(function (i) { return i.id === id; })[0]; if (!x) return;
    var t = dest(x.kind) + '/' + q(x.name), n = set("lines");
    M.busy = "Inspecting " + x.name + "…"; paintMat();
    run('T=' + t + '\nif [ -d "$T" ]; then ' + tmo() + 'find "$T" -maxdepth 3 | sed "s#^$T#.#" | head -n ' + n + '\n'
      + 'elif tar -tf "$T" >/dev/null 2>&1; then echo "archive:"; ' + tmo() + 'tar -tvf "$T" | head -n ' + n + '\n'
      + 'elif unzip -l "$T" >/dev/null 2>&1; then ' + tmo() + 'unzip -l "$T" | head -n ' + n + '\n'
      + 'elif grep -Iq . "$T" 2>/dev/null; then head -n ' + n + ' "$T"\nelse ls -la "$T"; command -v file >/dev/null && file -b "$T"; fi').then(function (o) {
      M.busy = ""; M.out = o == null ? "Termux did not answer." : (o.trim() || "(empty)"); paintMat();
    });
  }
  function remove(id) {
    var x = S.items.filter(function (i) { return i.id === id; })[0]; if (!x) return;
    if (!/^[^/\0\n]+$/.test(x.name) || x.name === "." || x.name === "..") return;
    run('rm -rf -- ' + dest(x.kind) + '/' + q(x.name) + ' && echo __OK').then(function (o) {
      if (o == null || o.indexOf("__OK") < 0) { say("Termux did not remove it."); return; }
      S.items = S.items.filter(function (i) { return i.id !== id; }); if (S.active === id) S.active = null; save();
      M.out = "Removed " + x.name + " from the sandbox. The original at " + x.src + " was not touched."; paintMat(); repaintBar();
    });
  }

  /* ---------------- Android: the compiler kit on this phone ---------------- */
  var KIT = { busy: "", out: "", row: null, watch: 0, poll: 0, agree: false, job: null };
  var KIT_LOG = '"$HOME/.meridian/labs/kit.log"';
  function kitHtml() {
    var r = KIT.row || {}, on = function (k) { return r[k] === "yes"; };
    var line = function (name, ok, extra) { return '<div class="lbx-check ' + (ok ? "ok" : "bad") + '"><b>' + E(name) + '</b> <span>' + E(ok ? (extra || "yes") : "not here") + '</span></div>'; };
    var h = '<section class="pmcard" id="lbxkit"><b class="pmlbl">Android on this phone</b>'
      + '<p class="pmfine">Everything is Termux\'s own packages (clang, Rust, Java, Gradle, d8, aapt2, aidl), installed first. They are not Google\'s SDK. Only android.jar (Android 35) is Google\'s: it is fetched after the licence is accepted, into <code>~/meridian-kit</code>. A backup is a copy for you. Do not put the kit inside an app.</p>'
      + line("Meridian-Code", on("repo"), r.repo === "yes" ? "~/Meridian-Code" : "clone it in Termux first")
      + line("Kit", on("env"), r.disk ? r.disk : "")
      + line("android.jar", on("jar"))
      + line("d8", on("d8"))
      + line("clang", on("clang"), r.clangv || "");
    if (on("licence")) h += line("SDK licence", true, "accepted");
    else h += '<label class="lbx-agree"><input type="checkbox" id="lbxkitagree"' + (KIT.agree ? " checked" : "") + '> I accept <a href="https://dl.google.com/android/repository/repository2-3.xml" target="_blank" rel="noopener">android-sdk-license</a>, the text in that package list for the Android SDK Platform. Android Studio\'s terms page is a different document.</label>';
    if (KIT.busy) h += '<p class="lbx-busy">' + E(KIT.busy) + '</p>';
    h += '<div class="lbx-row"><button type="button" class="ghost" data-lbx="kit-look"' + (KIT.busy === "Looking…" ? " disabled" : "") + '>Look</button>'
      + '<button type="button" class="btn" data-lbx="kit-install"' + (on("repo") && (on("licence") || KIT.agree) && !KIT.busy ? "" : " disabled") + '>Install the kit</button>'
      + '<button type="button" class="btn" data-lbx="kit-build"' + (!on("env") || KIT.busy ? " disabled" : "") + '>Build the five apps</button>'
      + '<button type="button" class="ghost" data-lbx="kit-backup"' + (!on("env") || KIT.busy ? " disabled" : "") + '>Backup to Download</button>'
      + (KIT.job ? '<button type="button" class="ghost" data-lbx="kit-stop"' + (KIT.busy === "Stopping…" ? " disabled" : "") + '>Stop</button>' : '') + '</div>';
    if (KIT.out) h += '<pre class="lbx-out" id="lbxkitout">' + E(KIT.out) + '</pre>';
    h += '</section>';
    return h;
  }
  function paintKit() { var el = $("lbxbody"); if (el && cur() === "compile") el.innerHTML = kitHtml(); }
  function kitParse(o) {
    var g = function (k) { var m = String(o || "").match(new RegExp("^" + k + "=(.*)$", "m")); return m ? m[1].trim() : ""; };
    KIT.row = { repo: g("repo"), env: g("env"), jar: g("jar"), d8: g("d8"), clang: g("clang"), licence: g("licence"), clangv: g("clangv"), disk: g("disk"), job: g("job") };
    var i = String(o || "").indexOf("__LOG"), j = String(o || "").indexOf("__OK");
    if (i >= 0 && j > i) KIT.out = o.slice(i + 5, j).trim();
  }
  function kitLook(sayMiss) {
    if (KIT.busy === "Looking…" || KIT.job) return;
    if (S.kitJob || S.kitPhoneJob) { kitAttach(); if (KIT.job || KIT.busy) return; }
    var held = KIT.busy;
    KIT.busy = "Looking…"; paintKit();
    var sh = [
      'R=no; [ -f "$HOME/Meridian-Code/tools/build/phone-kit.sh" ] && R=yes; echo "repo=$R"',
      'E=no; [ -s "$HOME/meridian-kit/env.sh" ] && E=yes; echo "env=$E"',
      'L=no; F="$HOME/meridian-kit/.sdk-licence-accepted"; if grep -qx "android-sdk-license 24333f8a63b6825ea9c5514f83c2829b004d1fee" "$F" 2>/dev/null; then L=yes; fi; echo "licence=$L"',
      'if [ "$E" = yes ]; then',
      '  . "$HOME/meridian-kit/env.sh"',
      '  J=no; [ -s "$ANDROID_JAR" ] && J=yes; echo "jar=$J"',
      '  X=no; [ -x "$D8" ] && X=yes; echo "d8=$X"',
      '  N=no; command -v clang >/dev/null 2>&1 && [ "${MERIDIAN_TOOLCHAIN:-}" = termux ] && N=yes; echo "clang=$N"',
      '  V=""; [ "$N" = yes ] && V=$(clang --version 2>/dev/null | head -n 1); echo "clangv=$V"',
      '  echo disk=$(du -sh "$HOME/meridian-kit" 2>/dev/null | cut -f1)',
      'fi',
      'echo "job=$(ps -o args 2>/dev/null | grep -E "[p]hone-kit.sh|[p]hone-build.sh|[m]eridian-kit-backup" | head -n 1)"',
      'echo __LOG',
      'tail -n 14 "$HOME/.meridian/labs/kit.log" 2>/dev/null',
      'echo __OK'
    ].join("\n");
    run(sh).then(function (o) {
      if (o == null || o.indexOf("__OK") < 0) { KIT.busy = ""; if (sayMiss) say("Termux did not answer."); paintKit(); return; }
      kitParse(o);
      var phase = "";
      if (KIT.out) { var lines = KIT.out.split("\n").filter(function (l) { return l.trim(); }); phase = lines.length ? lines[lines.length - 1] : ""; }
      KIT.busy = KIT.job ? held : KIT.row.job ? (phase || "Running. The log has not printed a step yet.") : "";
      if (KIT.row.job) kitWatch();
      paintKit();
    });
  }
  function kitFinish(kind, id, result) {
    if (kind === "core" && (!KIT.job || KIT.job.kind !== "core" || KIT.job.id !== id)) return;
    if (kind === "phone" && (!KIT.job || KIT.job.kind !== "phone" || String(KIT.job.id) !== String(id))) return;
    KIT.job = null;
    KIT.busy = "";
    var out = result && result.text != null ? String(result.text) : "";
    if (result && result.err) out += (out ? "\n" : "") + String(result.err);
    var lastLine = out.trim().split("\n").pop();
    if (result && result.code != null && !/^exit -?\d+$/.test(lastLine)) out += (out ? "\n" : "") + "exit " + result.code;
    KIT.out = out || (result && result.why) || "(empty)";
    if (kind === "core") S.kitJob = "";
    else S.kitPhoneJob = false;
    save();
    paintKit();
  }
  function kitProgress(record) {
    if (!KIT.job || KIT.job.kind !== "core" || !record) return;
    var out = String(record.text || "");
    if (record.err) out += (out ? "\n" : "") + String(record.err);
    KIT.out = out.slice(-40000);
    paintKit();
  }
  function kitPhonePoll() {
    if (!KIT.job || KIT.job.kind !== "phone") return;
    var phone = W.MeridianPhone, status = null, id = String(KIT.job.id || "");
    try { status = phone && JSON.parse(String(phone.jobStatusOwned("lab-kit", id))); } catch (e) { }
    if (!status) {
      KIT.out = "The shared Termux bridge did not return a job status.";
      KIT.busy = "";
      KIT.job = null;
      S.kitPhoneJob = false;
      save();
      paintKit();
      return;
    }
    KIT.out = String(status.out || "");
    if (status.done) { kitFinish("phone", id, { text: status.out || "", code: status.code }); return; }
    paintKit();
    KIT.poll = W.setTimeout(function () { KIT.poll = 0; kitPhonePoll(); }, 1000);
  }
  function kitAttach() {
    if (KIT.job) return;
    if (S.kitJob && W.MeridianJobs && typeof W.MeridianJobs.wait === "function") {
      var id = String(S.kitJob);
      KIT.job = { kind: "core", id: id };
      KIT.busy = "Following the existing Core Termux job…";
      paintKit();
      W.MeridianJobs.wait(id, { timeoutMs: 6 * 3600 * 1000, onProgress: kitProgress }).then(function (r) { kitFinish("core", id, r); });
      return;
    }
    if (S.kitJob) { KIT.busy = "A Core Termux job is recorded, but MeridianJobs is not available in this view."; paintKit(); return; }
    if (S.kitPhoneJob && W.MeridianPhone && typeof W.MeridianPhone.jobStatusOwned === "function") {
      KIT.job = { kind: "phone", id: String(S.kitPhoneJob) };
      KIT.busy = "Following the existing Termux job…";
      kitPhonePoll();
      return;
    }
    if (S.kitPhoneJob) { KIT.busy = "A Termux job is recorded, but the owner-scoped phone bridge is not available."; paintKit(); }
  }
  function kitWatch() {
    if (KIT.watch || KIT.job) return;
    KIT.watch = W.setTimeout(function () {
      KIT.watch = 0;
      if (cur() !== "compile") return;
      kitLook(false);
    }, 5000);
  }
  function kitStartPhone(sh, note) {
    var phone = W.MeridianPhone, reply = null;
    try { reply = phone && typeof phone.startOwnedJob === "function" ? JSON.parse(String(phone.startOwnedJob("lab-kit", sh))) : null; } catch (e) { }
    if (!reply || !reply.ok || reply.id == null) {
      var why = reply && reply.why ? String(reply.why) : "missing";
      KIT.job = null; KIT.busy = "";
      S.kitJob = ""; S.kitPhoneJob = false; save();
      KIT.out = why === "busy" ? "Termux is already running another app-owned job. Wait for it to finish, then try again." :
        why === "setup" ? "Link Termux to Parallel first." : "The shared owner-scoped Termux bridge is not available: " + why;
      paintKit();
      return false;
    }
    KIT.job = { kind: "phone", id: String(reply.id) };
    S.kitPhoneJob = String(reply.id); S.kitJob = ""; save();
    KIT.busy = note;
    paintKit();
    kitPhonePoll();
    return true;
  }
  function kitStart(which) {
    if (KIT.busy || KIT.job) return;
    var sh, note;
    if (which === "install") {
      if (!(KIT.row && KIT.row.licence === "yes") && !KIT.agree) {
        KIT.out = "Google's SDK licence is not accepted. Tick the box. Nothing was started.";
        paintKit();
        return;
      }
      sh = 'cd "$HOME/Meridian-Code" && MF_SDK_LICENCE=accepted sh tools/build/phone-kit.sh';
      note = "Installing. Termux's packages come first. Google's android.jar is fetched only after the licence check in the kit.";
    } else if (which === "build") {
      sh = 'cd "$HOME/Meridian-Code" && sh tools/build/phone-build.sh "$HOME/mapk"';
      note = "Building the five apps into ~/mapk. They are unsigned until you sign them.";
    } else {
      sh = 'mkdir -p "$HOME/storage/downloads" && tar -C "$HOME" -cf "$HOME/storage/downloads/meridian-kit-backup.tar" meridian-kit';
      note = "Writing ~/storage/downloads/meridian-kit-backup.tar. Upload that file to your Google Drive yourself.";
    }
    KIT.busy = note; KIT.out = ""; paintKit();
    var J = W.MeridianJobs;
    if (J && typeof J.available === "function" && J.available() && typeof J.run === "function") {
      var id = "labkit-" + Date.now().toString(36);
      KIT.job = { kind: "core", id: id };
      S.kitJob = id; S.kitPhoneJob = false; save(); paintKit();
      J.run("termux", { script: sh, stream: true }, {
        id: id, timeoutMs: 6 * 3600 * 1000, prefix: "labkit",
        onProgress: kitProgress
      }).then(function (result) {
        var why = String(result && result.err || "");
        if (!result || !result.ok) {
          if (/Termux did not take the job/i.test(why) && kitStartPhone(sh, note)) { S.kitJob = ""; save(); return; }
        }
        kitFinish("core", id, result);
      });
      return;
    }
    kitStartPhone(sh, note);
  }
  function kitStop() {
    if (!KIT.job) return;
    KIT.busy = "Stopping…";
    paintKit();
    if (KIT.job.kind === "core") {
      try { if (W.MeridianJobs && W.MeridianJobs.cancel) W.MeridianJobs.cancel(KIT.job.id); } catch (e) { }
    } else {
      var stopped = "none";
      try { if (W.MeridianPhone && W.MeridianPhone.cancelOwnedJob) stopped = String(W.MeridianPhone.cancelOwnedJob("lab-kit", KIT.job.id)); } catch (e) { }
      if (stopped !== "ok") {
        KIT.busy = "Termux did not accept Stop. The kit job is still running; check the Termux permission and try again.";
        paintKit();
      }
    }
  }
  D.addEventListener("click", function (ev) {
    if (!ev.target.closest || !ev.target.closest(".lbx")) return;
    var tb = ev.target.closest("[data-lbxtab]"); if (tb) { ev.preventDefault(); if (MeridianPage.need("parallel.goNav")) MeridianPage.need("parallel.goNav")({ view: "labs", more: tb.getAttribute("data-lbxtab"), openCmd: "" }, { replace: true }); return; }
    var b = ev.target.closest("[data-lbx]");
    if (b) {
      var a = b.getAttribute("data-lbx");
      if (a === "env") { readEnv(true); repaintBar(); }
      else if (a === "reqclear") { S.req = null; save(); var rq = $("lbxreq"); if (rq && rq.parentNode) rq.parentNode.removeChild(rq); }
      else if (a === "newsess") { S.sid = null; S.active = null; sid(); save(); repaintBar(); paintMat(); say("New sandbox session: ~/.meridian/labs/" + S.sid); }
      else if (a === "check") check();
      else if (a === "copy") copy(null);
      else if (a === "fixer" && M.fail) fixer(M.fail.cmd, M.fail.out);
      else if (a === "kit-look") kitLook(true);
      else if (a === "kit-install") kitStart("install");
      else if (a === "kit-build") kitStart("build");
      else if (a === "kit-backup") kitStart("backup");
      else if (a === "kit-stop") kitStop();
      return;
    }
    var i = ev.target.closest("[data-lbxi]");
    if (i) {
      var id = i.getAttribute("data-id"), k = i.getAttribute("data-lbxi");
      if (k === "target") { S.active = S.active === id ? null : id; save(); repaintBar(); paintMat(); }
      else if (k === "inspect") inspect(id);
      else if (k === "replace") copy(id);
      else if (k === "remove") remove(id);
    }
  });
  D.addEventListener("input", function (ev) {
    var r = ev.target; if (!r || !r.getAttribute) return;
    var k = r.getAttribute("data-lbxset");
    if (k) { S.set[k] = Number(r.value); save(); var d = SET.filter(function (s) { return s.k === k; })[0], o = $("lbxv-" + k); if (o) o.textContent = r.value + " " + d.unit; if (k === "cap" && M.check) { var c = $("lbxmat"); if (c) paintMat(); } return; }
    if (r.id === "lbxkitagree") { KIT.agree = !!r.checked; paintKit(); }
    if (r.id === "lbxsrc") M.src = r.value;
    if (r.id === "lbxkind") M.kind = r.value;
  });
  D.addEventListener("change", function (ev) { if (ev.target && ev.target.id === "lbxkind") M.kind = ev.target.value; if (ev.target && ev.target.id === "lbxkitagree") { KIT.agree = !!ev.target.checked; paintKit(); } });


  /* ---------------- look: the Fixer's cards, the family's tokens ---------------- */
  var CSS = ".lbx{gap:12px}.lbx-head h2{margin:0 0 4px;font-size:26px;line-height:1.15;color:var(--fg)}.lbx-lede{margin:0;color:var(--muted);font-size:13px;line-height:1.5}"
    + ".lbx-bar{padding:12px 14px;border-radius:16px;background:var(--pm-tile);border:1px solid color-mix(in srgb,var(--accent) 45%,var(--pm-edge))}"
    + ".lbx-bh{display:flex;align-items:center;gap:8px;margin-bottom:8px}.lbx-bh b{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}"
    + ".lbx-pill{font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--pm-edge);color:var(--muted)}"
    + ".lbx-mini{margin-left:auto;min-height:32px;padding:4px 10px;border-radius:999px;border:1px solid var(--pm-edge);background:transparent;color:var(--fg);font-size:12px}.lbx-facts .lbx-mini{margin-left:6px;min-height:28px}"
    + ".lbx-facts{display:grid;grid-template-columns:minmax(78px,28%) minmax(0,1fr);gap:6px 10px;margin:0;font-size:12.5px}.lbx-facts dt{color:var(--muted)}.lbx-facts dd{margin:0;overflow-wrap:anywhere;color:var(--fg)}"
    + ".lbx-mono{font-family:ui-monospace,monospace;font-size:11.5px}.lbx-un{color:var(--muted);font-style:normal;opacity:.8}.lbx-fine{margin:8px 0 0;font-size:11px;color:var(--muted)}"
    + ".lbx-agree{display:flex;gap:10px;align-items:flex-start;margin:8px 0;font-size:12.5px;line-height:1.4;color:var(--fg)}.lbx-agree input{margin-top:3px;width:20px;height:20px;flex:none}"
    + ".lbx-about{padding:12px 14px;border-radius:16px;background:var(--pm-tile);border:1px solid var(--pm-edge)}.lbx-about p{margin:0 0 10px;font-size:13px;line-height:1.5;color:var(--fg)}"
    + ".lbx-l{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--muted)}.lbx-l input,.lbx-l select{min-height:44px;padding:8px 12px;border-radius:12px;border:1px solid var(--pm-edge);background:var(--field,rgba(0,0,0,.25));color:var(--fg);font-size:14px}"
    + ".lbx-row{display:flex;flex-wrap:wrap;gap:8px}.lbx-row>button{flex:1 1 auto;min-height:42px}"
    + ".lbx-check{padding:10px 12px;border-radius:12px;border:1px solid var(--pm-edge);font-size:12.5px}.lbx-check p{margin:6px 0 0;color:var(--muted)}.lbx-check code{font-size:11.5px;overflow-wrap:anywhere}"
    + ".lbx-check.ok{border-color:var(--pm-ok)}.lbx-check.warn{border-color:var(--pm-warn)}.lbx-check.bad{border-color:var(--pm-er)}.lbx-busy{margin:0;font-size:12.5px;color:var(--accent)}"
    + ".lbx-item{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid var(--pm-edge)}.lbx-item.on{border-color:var(--accent)}"
    + ".lbx-it{display:flex;flex-direction:column;gap:2px;min-width:0}.lbx-it span,.lbx-it small{font-size:11.5px;color:var(--muted);overflow-wrap:anywhere}"
    + ".lbx-out{margin:0;max-height:320px;overflow:auto;padding:10px;border-radius:12px;background:rgba(0,0,0,.35);font:11.5px/1.45 ui-monospace,monospace;white-space:pre-wrap;color:var(--fg)}"
    + ".lbx-sl{display:flex;flex-direction:column;gap:6px}.lbx-sl span{display:flex;justify-content:space-between;gap:8px;font-size:13px}.lbx-sl output{font-variant-numeric:tabular-nums;color:var(--accent)}.lbx-sl input{width:100%;accent-color:var(--accent);min-height:32px}.lbx-sl small{font-size:11px;color:var(--muted);line-height:1.4}"
    + ".lbl-src{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid var(--pm-edge)}.lbl-h{display:flex;align-items:center;justify-content:space-between;gap:8px}"
    + ".lbl-tag{font-size:10.5px;padding:2px 8px;border-radius:999px;border:1px solid var(--pm-ok);color:var(--pm-ok)}.lbl-src.check .lbl-tag{border-color:var(--pm-warn);color:var(--pm-warn)}.lbl-apart{border-color:color-mix(in srgb,var(--pm-warn) 40%,var(--pm-edge))}"
    + ".lbx-req{padding:12px 14px;border-radius:16px;border:1px solid var(--accent);background:var(--pm-tile)}.lbx-reqt{margin:8px 0 0;font-size:13.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--fg)}"
    + ".lbx .rphero .rpart,.lbx .rphero .rpcopy>small,.lbx .rphero h2,.lbx .rphero .rpcopy>p{display:none}.lbx .rphero{padding:10px 14px;min-height:0}";
  (function () { var st = D.createElement("style"); st.id = "lbx-css"; st.textContent = CSS; (D.head || D.documentElement).appendChild(st); })();
  /* ---------------- lab.case: Labs' answer to the other engines and to Aurora (MeridianEngines) ----------------
     Android Lab works the case (engine.ask there says what a finding is and where it is from); Labs adds what its last test run on
     this phone measured, when the case is about this phone and the run is not older than a day. It starts no test, build or command. */
  function caseAsk(q, ctx) {
    var A = W.MeridianAndroidLab; if (!A || !A.engine || !A.engine.ask) throw new Error("Android Lab is not in this app. It is in Parallel, under Labs.");
    return A.engine.ask(q, ctx).then(function (r) {
      var EN = W.MeridianLabsEngine, last = EN && EN.runs ? EN.runs().filter(function (x) { return x.target === "phone"; }).pop() : null;
      if (last && Date.now() - last.at < 86400000 && !(q.files && q.files.length)) {
        last.results.filter(function (x) { return x.status === "FAIL"; }).slice(0, 6).forEach(function (x) { r.findings.push({ from: "measured", text: "Labs test failed on this phone: " + x.name + ". " + String(x.detail || "").slice(0, 200), id: x.id, at: x.at }); });
        r.used.push("labs run " + last.id);
      }
      return r;
    });
  }
  if (W.MeridianEngines) W.MeridianEngines.answer("lab", "case", caseAsk);
  W.MeridianLabs = { sh: run, box: box, html: html, tab: cur, fixer: fixer, prefill: prefill, request: function () { return S.req ? S.req.text : ""; }, _tabFor: tabFor, target: function () { return { env: S.env, sandbox: "~/.meridian/labs/" + sid(), component: active() }; }, readEnv: readEnv,
    /* for the test engine: the material in this session (kind folder and name as copied) and the settings */
    items: function () { return S.items.filter(function (x) { return x.at && x.name && x.kind && (!x.sid || x.sid === sid()); }).map(function (x) { return { id: x.id, kind: x.kind, kindName: KIND[x.kind] || x.kind, name: x.name, sha: x.sha || "" }; }); },
    settings: function () { return { cap: set("cap"), secs: set("secs"), lines: set("lines") }; },
    /* something Labs made in the sandbox (import/<kind>/<name>) becomes material like anything copied in */
    adopt: function (o) { if (!o || !KIND[o.kind] || !/^[\w.-]+$/.test(o.name || "")) return null; var x = S.items.filter(function (i) { return i.kind === o.kind && i.name === o.name && i.sid === sid(); })[0];
      if (!x) { x = { id: "m" + Date.now().toString(36), sid: sid(), kind: o.kind, name: o.name }; S.items.push(x); } x.src = "made by Labs"; x.files = o.files || 0; x.at = Date.now(); save(); return x.id; },
    kit: { html: function () { return kitHtml(); }, agree: function (v) { KIT.agree = !!v; }, parse: function (o) { kitParse(o); }, busy: function (s) { if (arguments.length) KIT.busy = s; return KIT.busy; }, out: function (s) { if (arguments.length) KIT.out = s; return KIT.out; }, start: function (w) { kitStart(w); }, stop: kitStop, job: function () { return KIT.job ? { kind: KIT.job.kind, id: KIT.job.id || "" } : null; } } };
})(window);
