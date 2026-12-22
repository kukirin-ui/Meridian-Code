/* meridian-labs-library.js 3.0.17: the Labs Library, sources with their provenance.
   Each entry says where it comes from (URL, maintainer, project, branch), its license as the project states it, how it
   fits this phone, the day the license was looked at, and, once fetched into the sandbox, the exact commit (integrity).
   A source whose license is unclear or decided package by package is kept in its own list: no license is not
   permission. Fetching clones into the Labs sandbox only ($HOME/.meridian/labs/<session>/library). */
(function (W) {
  "use strict";
  var D = W.document, KEY = "m-labs-lib";
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  /* reuse: "ok" = the license allows reuse on its terms; "check" = per package, unclear or not stated: kept apart */
  var BASE = [
    { id: "aosp", name: "Android Open Source Project (GitHub mirror)", url: "https://github.com/aosp-mirror", who: "AOSP mirror", branch: "android-latest-release", lic: "Apache-2.0 (preferred; most projects). Exceptions per project, e.g. kernel patches GPL-2.0", seen: "2026-12-01", reuse: "ok", fits: "Android framework and HAL interfaces of this phone's Android version" },
    { id: "ack", name: "Android Common Kernel (GitHub mirror)", url: "https://github.com/aosp-mirror/kernel_common", who: "AOSP mirror", branch: "@ack", lic: "GPL-2.0-only WITH Linux-syscall-note", seen: "2026-12-01", reuse: "ok", git: true, fits: "@ackfit" },
    { id: "gki", name: "GKI release builds (tags and SHA-1)", url: "https://source.android.com/docs/core/architecture/kernel/gki-android16-6_12-release-builds", who: "source.android.com", branch: "android16-6.12-*_rN tags", lic: "Kernel builds: GPL-2.0; the page publishes each tag's SHA-1", seen: "2026-12-01", reuse: "ok", fits: "Signed GKI boot images and the commit of each release, to check a kernel against" },
    { id: "stable", name: "Linux stable kernel", url: "https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git", who: "kernel.org · stable maintainers", branch: "@lts", lic: "GPL-2.0-only WITH Linux-syscall-note", seen: "", reuse: "ok", git: true, fits: "The upstream LTS line this phone's kernel is built on" },
    { id: "llama", name: "llama.cpp", url: "https://github.com/ggml-org/llama.cpp", who: "ggml-org", branch: "master", lic: "MIT", seen: "2026-12-01", reuse: "ok", git: true, fits: "The model server Parallel builds in Termux" },
    { id: "proot", name: "proot-distro", url: "https://github.com/termux/proot-distro", who: "Termux", branch: "master", lic: "GPL-3.0", seen: "2026-12-01", reuse: "ok", git: true, fits: "Linux distributions in Termux (Labs' Linux on this phone)" },
    { id: "tpkg", name: "termux-packages", url: "https://github.com/termux/termux-packages", who: "Termux", branch: "master", lic: "Per package: each build script and patch carries its package's license (LICENSE.md)", seen: "2026-12-01", reuse: "check", git: true, fits: "How every Termux package is built and patched" },
    { id: "samsung", name: "Samsung Open Source Release Center", url: "https://opensource.samsung.com", who: "Samsung", branch: "@model", lic: "Per release: kernel parts GPL-2.0; other parts as each release states", seen: "", reuse: "check", fits: "Kernel and platform source Samsung publishes for @modelname" },
    { id: "aosp-hal", name: "AOSP hardware/interfaces (GitHub mirror)", url: "https://github.com/aosp-mirror/platform_hardware_interfaces", who: "AOSP mirror", branch: "main", lic: "Apache-2.0", seen: "2026-12-01", reuse: "ok", git: true, kind: "hal", fits: "Every AIDL and HIDL HAL interface and its default implementation: the reference for Labs' HAL stacks" },
    { id: "aosp-sepolicy", name: "AOSP system/sepolicy (GitHub mirror)", url: "https://github.com/aosp-mirror/platform_system_sepolicy", who: "AOSP mirror", branch: "main", lic: "Apache-2.0", seen: "2026-12-01", reuse: "ok", git: true, kind: "sepolicy", fits: "The platform policy: hal_* attributes, macros (hal_server_domain, init_daemon_domain), neverallows" },
    { id: "linux", name: "Linux (Linus Torvalds' tree)", url: "https://github.com/torvalds/linux", who: "kernel.org", branch: "master", lic: "GPL-2.0-only WITH Linux-syscall-note", seen: "2026-12-01", reuse: "ok", git: true, kind: "driver", fits: "Mainline drivers by subsystem (drivers/iio, drivers/input, drivers/leds, sound/soc) and the device tree bindings" },
    { id: "muppets", name: "TheMuppets manifests (vendor blobs)", url: "https://github.com/TheMuppets/manifests", who: "TheMuppets", branch: "@lineage", lic: "Per device: extracted vendor files keep their owners' terms", seen: "2026-12-01", reuse: "check", git: true, kind: "vendor", fits: "Where LineageOS keeps extracted vendor files: proprietary_vendor_<vendor>_<codename>" }
  ];
  /* GitHub search: by part and by this phone. LineageOS names device trees android_device_<vendor>_<codename> and kernels
     android_kernel_<vendor>_<soc>; TheMuppets keeps vendor files as proprietary_vendor_<vendor>_<codename>. Search runs in
     Termux: gh (signed in: 30 searches a minute) or else curl without a token (10 a minute). */
  var KINDS = { device: "Device tree", kernel: "Kernel", vendor: "Vendor files", hal: "HAL", driver: "Driver", sepolicy: "SELinux policy", firmware: "Firmware", any: "Anything" };
  function presets() { var e = env(), v = String(e.maker || "").toLowerCase(), c = e.device || "", soc = String(e.soc || "").toLowerCase(), out = [];
    if (v && c) out.push(["device", "android_device_" + v + "_" + c]); if (v && soc) out.push(["kernel", "android_kernel_" + v + "_" + soc]); if (v) out.push(["vendor", "proprietary_vendor_" + v]);
    if (soc) out.push(["hal", soc + " hal aidl"]); out.push(["driver", "iio light sensor driver"]); out.push(["sepolicy", "sepolicy_vndr " + (soc || "qcom")]); return out; }
  var GH = { q: "", kind: "any", busy: false, items: [], why: "", via: "" };
  var LICOK = /^(Apache-2\.0|MIT|BSD-[23]-Clause|GPL-2\.0|GPL-3\.0|LGPL-2\.1|LGPL-3\.0|MPL-2\.0|ISC|0BSD|Unlicense)/;
  function search(qs, kind) {
    GH.q = qs; GH.kind = kind || GH.kind; GH.busy = true; GH.items = []; GH.why = ""; paint();
    var LB = W.MeridianLabs; if (!LB || typeof LB.sh !== "function") { GH.busy = false; GH.why = "Termux is not linked."; paint(); return Promise.resolve([]); }
    var enc = encodeURIComponent(qs + (GH.kind === "any" ? "" : "")).replace(/'/g, "%27");
    return LB.sh('if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then echo __VIA gh; timeout 40 gh api -X GET search/repositories -f q=' + q(qs) + ' -f per_page=30 2>&1; else echo __VIA curl; timeout 40 curl -sS -H "Accept: application/vnd.github+json" "https://api.github.com/search/repositories?q=' + enc + '&per_page=30" 2>&1; fi', { timeoutMs: 60000 }).then(function (o) {
      GH.busy = false; o = String(o || ""); GH.via = (o.match(/__VIA (\w+)/) || [0, ""])[1];
      var j = null; try { j = JSON.parse(o.slice(o.indexOf("{"))); } catch (e) { }
      if (!j || !j.items) { GH.why = j && j.message ? "GitHub: " + j.message + (/rate limit/i.test(j.message) ? " (sign in with gh auth login for 30 searches a minute)" : "") : "No answer from GitHub" + (o ? ": " + o.slice(-200) : "."); paint(); return []; }
      GH.items = j.items.map(function (r) { return { full: r.full_name, url: r.clone_url || r.html_url, html: r.html_url, desc: r.description || "", stars: r.stargazers_count, pushed: (r.pushed_at || "").slice(0, 10), lic: r.license && r.license.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : "", branch: r.default_branch || "", lang: r.language || "", archived: !!r.archived }; });
      if (!GH.items.length) GH.why = "Nothing found for that search.";
      paint(); return GH.items;
    }, function () { GH.busy = false; GH.why = "Termux did not answer."; paint(); return []; });
  }
  function addFound(full) {
    var r = GH.items.filter(function (x) { return x.full === full; })[0]; if (!r) return;
    var e = env(), id = "gh-" + full.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (L.own.some(function (x) { return x.id === id; })) { try { MeridianPage.need("app.toast")("Already in the Library."); } catch (e2) { } return; }
    L.own.push({ id: id, own: true, gh: true, name: full, url: r.url, who: full.split("/")[0], branch: r.branch || "default", lic: r.lic || "Not stated", seen: new Date().toISOString().slice(0, 10), reuse: r.lic && LICOK.test(r.lic) ? "ok" : "check", git: true,
      kind: GH.kind, android: e.android ? "Android " + String(e.android).split("/")[0] : "", device: e.model ? e.model + (e.device ? " (" + e.device + ")" : "") : "", soc: e.soc || "", found: GH.q, stars: r.stars, pushed: r.pushed,
      fits: (KINDS[GH.kind] || "Source") + " found on GitHub for \"" + GH.q + "\"" + (r.desc ? ": " + r.desc.slice(0, 160) : "") });
    save(); paint();
  }
  function ghHtml() {
    var e = env(), ps = presets();
    return '<section class="pmcard" id="lblgh"><b class="pmlbl">Find on GitHub</b><p class="pmfine">Search GitHub for device trees, kernels, vendor files, HALs, drivers and policy. Each result shows its license as GitHub reads it; adding one keeps the part, the Android version, the phone and the chip with it, ready to fetch and test.</p>'
      + '<label class="lbx-l">Part<select id="lblghkind">' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '"' + (GH.kind === k ? " selected" : "") + '>' + KINDS[k] + '</option>'; }).join("") + '</select></label>'
      + '<label class="lbx-l">Search<input id="lblghq" type="search" spellcheck="false" placeholder="android_device_samsung_… or a driver name" value="' + E(GH.q) + '"></label>'
      + '<div class="lbx-row"><button type="button" class="btn" data-lbl="ghsearch"' + (GH.busy ? " disabled" : "") + '>' + (GH.busy ? "Searching…" : "Search") + '</button></div>'
      + (ps.length ? '<p class="lte-fine">For ' + E(e.model || "this phone") + ':</p><div class="gnkrow mf-tabs">' + ps.map(function (p) { return '<button type="button" data-lbl="ghpreset" data-k="' + p[0] + '" data-q="' + E(p[1]) + '">' + E(KINDS[p[0]] + ": " + p[1]) + '</button>'; }).join("") + '</div>' : '')
      + (GH.why ? '<p class="lte-fine">' + E(GH.why) + '</p>' : '')
      + GH.items.map(function (r) { return '<div class="lbx-item"><div class="lbx-it"><b>' + E(r.full) + (r.archived ? " (archived)" : "") + '</b><span>★ ' + r.stars + ' · updated ' + E(r.pushed) + (r.lang ? " · " + E(r.lang) : "") + ' · ' + (r.lic ? E(r.lic) : "license not stated") + '</span></div>' + (r.desc ? '<p class="lte-fine">' + E(r.desc) + '</p>' : '') + '<div class="lbx-row"><button type="button" class="ghost" data-lbl="ghadd" data-id="' + E(r.full) + '">Add to the Library</button><button type="button" class="ghost" data-lbl="open" data-url="' + E(r.html) + '">Open</button></div></div>'; }).join("")
      + (GH.items.length ? '<p class="lte-fine">Found with ' + E(GH.via === "gh" ? "gh (signed in)" : "curl (no token: 10 searches a minute)") + '.</p>' : '') + '</section>';
  }
  function load() { try { return JSON.parse(W.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  var L = load(); L.own = L.own || []; L.got = L.got || {};
  function save() { try { W.localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) { } }
  function env() { try { return (W.MeridianLabs && W.MeridianLabs.target().env) || {}; } catch (e) { return {}; } }
  /* this phone's kernel 6.12.69-android16-6-… belongs to the common kernel branch android16-6.12 and the LTS line 6.12 */
  function ackOf(k) { var m = String(k || "").match(/^(\d+)\.(\d+)\.\d+-(android\d+)/); return m ? m[3] + "-" + m[1] + "." + m[2] : ""; }
  function ltsOf(k) { var m = String(k || "").match(/^(\d+)\.(\d+)\./); return m ? "linux-" + m[1] + "." + m[2] + ".y" : ""; }
  function fill(x) {
    var e = env(), k = e.kernel || "", o = {}; for (var p in x) o[p] = x[p];
    if (o.branch === "@ack") o.branch = ackOf(k) || "android-mainline";
    if (o.branch === "@lts") o.branch = ltsOf(k) || "master";
    if (o.branch === "@lineage") o.branch = "lineage-23.2";
    if (o.branch === "@model") o.branch = e.model ? "search " + e.model : "your model";
    if (o.fits === "@ackfit") o.fits = ackOf(k) ? "Matches this phone: kernel " + k + " is on " + ackOf(k) : "Read the target first to see which branch matches this phone";
    o.fits = String(o.fits).replace("@modelname", e.model || "this phone");
    return o;
  }
  var busy = "", out = "";
  function row(x) {
    x = fill(x); var g = L.got[x.id];
    return '<div class="lbl-src ' + x.reuse + '"><div class="lbl-h"><b>' + E(x.name) + '</b><span class="lbl-tag">' + (x.reuse === "ok" ? "Reuse on its terms" : "Check before reuse") + '</span></div>'
      + '<dl class="lbx-facts"><dt>Source</dt><dd class="lbx-mono">' + E(x.url) + '</dd><dt>Maintainer</dt><dd>' + E(x.who) + '</dd><dt>Branch</dt><dd class="lbx-mono">' + E(x.branch) + '</dd>'
      + (x.kind ? '<dt>Part</dt><dd>' + E(KINDS[x.kind] || x.kind) + '</dd>' : '') + (x.android ? '<dt>Android</dt><dd>' + E(x.android) + '</dd>' : '') + (x.device ? '<dt>Phone</dt><dd>' + E(x.device) + '</dd>' : '') + (x.soc ? '<dt>Chip</dt><dd>' + E(x.soc) + '</dd>' : '')
      + '<dt>License</dt><dd>' + E(x.lic) + '</dd><dt>Fits</dt><dd>' + E(x.fits) + '</dd><dt>Looked at</dt><dd>' + (x.seen ? E(x.seen) : '<i class="lbx-un">not checked in this build: read its LICENSE first</i>') + '</dd>'
      + '<dt>Integrity</dt><dd class="lbx-mono">' + (g ? E(g.commit + " · fetched " + new Date(g.at).toLocaleDateString()) : '<i class="lbx-un">not fetched</i>') + '</dd></dl>'
      + '<div class="lbx-row">' + (x.git ? '<button type="button" class="ghost" data-lbl="fetch" data-id="' + E(x.id) + '"' + (busy ? " disabled" : "") + '>Fetch into the sandbox</button>' : '') + '<button type="button" class="ghost" data-lbl="test" data-id="' + E(x.id) + '">Test this source</button>' + '<button type="button" class="ghost" data-lbl="open" data-url="' + E(x.url) + '">Open the page</button>'
      + (x.own ? '<button type="button" class="ghost" data-lbl="del" data-id="' + E(x.id) + '">Remove</button>' : '') + '</div></div>';
  }
  function html() {
    var all = BASE.concat(L.own), ok = all.filter(function (x) { return x.reuse === "ok"; }), ck = all.filter(function (x) { return x.reuse !== "ok"; });
    return '<div id="lbllib">' + ghHtml() + '<section class="pmcard"><b class="pmlbl">Approved for reuse (' + ok.length + ')</b><p class="pmfine">Official sources first. "Reuse on its terms" means the license allows it; copyleft licenses (GPL) still ask you to share your changes when you distribute.</p>' + ok.map(row).join("") + '</section>'
      + '<section class="pmcard lbl-apart"><b class="pmlbl">Kept apart: check before reuse (' + ck.length + ')</b><p class="pmfine">Licensed package by package, or not stated. Nothing here is copied into another project until its own license says it may be.</p>' + ck.map(row).join("") + '</section>'
      + (busy ? '<p class="lbx-busy">' + E(busy) + '</p>' : '') + (out ? '<pre class="lbx-out">' + E(out) + '</pre>' : '')
      + '<section class="pmcard"><b class="pmlbl">Add a source</b><label class="lbx-l">Name<input id="lblname" type="text"></label><label class="lbx-l">Git URL or page<input id="lblurl" type="url" spellcheck="false" placeholder="https://…"></label>'
      + '<label class="lbx-l">Maintainer<input id="lblwho" type="text"></label><label class="lbx-l">Branch or release<input id="lblbr" type="text" spellcheck="false"></label>'
      + '<label class="lbx-l">License<select id="lbllic"><option value="">Not stated / unknown</option><option>Apache-2.0</option><option>MIT</option><option>BSD-3-Clause</option><option>GPL-2.0-only</option><option>GPL-3.0</option><option>LGPL-2.1</option><option>Per package</option></select></label>'
      + '<button type="button" class="btn" data-lbl="add">Add</button><p class="pmfine">A source with no stated license or "Per package" goes to the kept-apart list.</p></section></div>';
  }
  function paint() { var el = D.getElementById("lbllib"); if (el) el.outerHTML = html(); }
  function fetch(id) {
    var x = fill(BASE.concat(L.own).filter(function (s) { return s.id === id; })[0] || {}); if (!x.url) return;
    var LB = W.MeridianLabs; if (!LB || typeof LB.sh !== "function") { out = "Termux is not linked; nothing was fetched."; paint(); return; }
    var sid = (LB.target().sandbox || "").split("/").pop(), dir = '"$HOME/.meridian/labs/' + sid + '/library/' + id + '"';
    var br = /^[\w.\/-]+$/.test(x.branch) ? x.branch : "";
    busy = "Fetching " + x.name + (br ? " (" + br + ")" : "") + " into the sandbox: a shallow copy, one commit…"; out = ""; paint();
    LB.sh('command -v git >/dev/null || { echo "__NOGIT"; exit 0; }\nrm -rf -- ' + dir + '\nmkdir -p "$(dirname ' + dir + ')"\ntimeout 1800 git clone --depth 1 ' + (br ? '--branch ' + q(br) + ' ' : '') + q(x.url) + ' ' + dir + ' 2>&1 | tail -n 3\necho "C=$(git -C ' + dir + ' rev-parse HEAD 2>/dev/null)"\necho __OK', { timeoutMs: 1850000 }).then(function (o) {
      busy = "";
      if (o && o.indexOf("__NOGIT") >= 0) out = "git is not installed in Termux: pkg install git";
      else { var m = o && o.match(/^C=([0-9a-f]{40})$/m); if (m) { L.got[id] = { commit: m[1], at: Date.now() }; save(); out = x.name + " fetched. Commit " + m[1] + "."; } else out = "The fetch did not finish:\n" + String(o || "Termux did not answer.").slice(-600); }
      paint();
    });
  }
  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-lbl]"); if (!b || !b.closest("#lbllib")) return;
    var a = b.getAttribute("data-lbl"), id = b.getAttribute("data-id");
    if (a === "fetch") fetch(id);
    else if (a === "ghsearch") { var qv = (D.getElementById("lblghq") || {}).value || "", kv = (D.getElementById("lblghkind") || {}).value || "any"; if (qv.trim()) search(qv.trim(), kv); }
    else if (a === "ghpreset") search(b.getAttribute("data-q"), b.getAttribute("data-k"));
    else if (a === "ghadd") addFound(id);
    else if (a === "test") { if (W.MeridianLabsEngine) W.MeridianLabsEngine.discover("lib:" + id); try { MeridianPage.need("parallel.goNav")({ view: "labs", more: "test", openCmd: "" }); } catch (e) { } }
    else if (a === "open") { try { if (W.MeridianPhone && MeridianPhone.open) MeridianPhone.open(b.getAttribute("data-url")); else W.open(b.getAttribute("data-url"), "_blank"); } catch (e) { } }
    else if (a === "del") { L.own = L.own.filter(function (x) { return x.id !== id; }); save(); paint(); }
    else if (a === "add") {
      var v = function (i) { var el = D.getElementById(i); return el ? el.value.trim() : ""; }, url = v("lblurl"), lic = v("lbllic");
      if (!v("lblname") || !/^https?:\/\/\S+$/.test(url)) { try { MeridianPage.need("app.toast")("A name and an https:// address, please."); } catch (e) { } return; }
      L.own.push({ id: "own" + Date.now().toString(36), own: true, name: v("lblname"), url: url, who: v("lblwho") || "not stated", branch: v("lblbr") || "default", lic: lic || "Not stated", seen: new Date().toISOString().slice(0, 10), reuse: lic && lic !== "Per package" ? "ok" : "check", git: /\.git$|github\.com|gitlab|googlesource|codeberg/.test(url), fits: "Added by you" });
      save(); paint();
    }
  });
  /* for the test engine: every source, filled for this phone, with what was fetched (commit, time) */
  function sources() { return BASE.concat(L.own).map(function (x) { var o = fill(x); o.got = L.got[x.id] || null; o.git = !!x.git; return o; }); }
  /* the map's "Find on GitHub": open the Library with that search running */
  function find(qs, kind) { search(qs, kind || "any"); }
  W.MeridianLabsLibrary = { html: html, sources: sources, search: search, find: find, found: function () { return GH.items.slice(); }, add: addFound };
})(window);
