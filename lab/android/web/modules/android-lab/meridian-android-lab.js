/* MERIDIAN_ANDROID_LAB  shared/web/modules/android-lab/meridian-android-lab.js
   Parallel module android-lab. Workspace for device profiles, modeled scenarios,
   host jobs through MeridianWork (Termux only), and imported device evidence.
   Sandbox extension: Lab-owned session workspace and run history. Execution is
   the existing Core Termux job (the same start Fixer uses). Not a second runner.
   Engineering Engine: investigation sessions, plans, and evidence on this same
   module. It brokers that runner. Parallel opens it from Home and Tools.
   Loading this file only registers window.MeridianAndroidLab.
   Nothing is read, written, or subscribed until the host calls init, or a method. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("lab.modules", function () { return window.MeridianModules; });
(function (W) {
  "use strict";
  if (W.MeridianAndroidLab) return;
  /* 3.0.15: registered with Core through the page's check-in (meridian-mind.js sends window.MeridianModules) */
  (W.MeridianModules = W.MeridianModules || {})["android-lab"] = "1.11.0";
  function eng() { return W.MeridianAndroidEng && typeof W.MeridianAndroidEng.check === "function" ? W.MeridianAndroidEng : null; }

  var SCHEMA = 1;
  var NS = "lab.android";
  var LS = "meridian.android-lab.v1";
  var LADDER = ["DECLARED", "SOURCE_PRESENT", "CONFIGURED", "BUILT", "INTEGRATION_CHECKED", "DEVICE_TESTED"];
  var VERDICTS = { PASS: 1, FAIL: 1, WARN: 1, UNKNOWN: 1, SKIPPED: 1, INCONCLUSIVE: 1 };
  var PROV = { SIMULATED: 1, HOST_TESTED: 1, VIRTUAL_ANDROID_TESTED: 1, DEVICE_OBSERVED: 1, DEVICE_VERIFIED: 1, INFERRED: 1 };
  var CTRL = ["lab", "ai", "jobs", "notifications", "monitor", "retry", "compare", "archive", "cleanup", "autoTest", "autoAnalysis", "autoRepair", "autoBuild", "autoFlash"];
  var API = { "10": [29], "11": [30], "12": [31, 32], "12.1": [32], "13": [33], "14": [34], "15": [35], "16": [36] };
  var ARCH = { arm64: 1, aarch64: 1, arm: 1, x86_64: 1, x86: 1, riscv64: 1 };
  var CONF = { known: 1, imported: 1, inferred: 1, unknown: 1, stale: 1 };
  var STALE_MS = 180 * 24 * 60 * 60 * 1000;
  var REFS = [
    ["Cuttlefish", "https://source.android.com/docs/devices/cuttlefish"],
    ["Cuttlefish setup", "https://source.android.com/docs/devices/cuttlefish/get-started"],
    ["Cuttlefish hybrid", "https://source.android.com/docs/devices/cuttlefish/create-chd"],
    ["Android virtualization", "https://source.android.com/docs/core/virtualization"],
    ["DroidVM", "https://github.com/Droid-VM/droidvm"],
    ["DroidVM guide", "https://droid-vm.github.io/en/guide/introduction"]
  ];
  var BLOCK = [/\bfastboot\b/i, /\bflash(?:ing)?\b/i, /\bunlock\b/i, /\bdisable-verity\b/i, /\bavbctl\b/i, /\bmkfs\b/i, /\bwipe\b/i, /\bdd\b/i, /\bparted\b/i, /\bsgdisk\b/i, /\boem\b/i, /\/dev\/block/i, /\brm\s+-[^\n]*[rf]/i, /\breboot\b/i];
  var LAB_REL = ".meridian/android-lab";
  var RUNNER_CAP = 40000;
  var OUT_KEEP = 4000;
  var TASK_TYPES = { inspect: 1, list: 1, read: 1, rerun: 1, command: 1, apply: 1 };
  var READONLY_TASKS = { inspect: 1, list: 1, read: 1 };
  var SECRET_KEY = /token|password|passwd|secret|authorization|api[_-]?key|bearer|credential/i;
  var PANES = [["engine", "Engine"], ["engineering", "Engineering"], ["overview", "Overview"], ["devices", "Devices"], ["simulation", "Simulation"], ["android", "Android"], ["kernel", "Kernel"], ["vendor", "Vendor"], ["integration", "Integration"], ["builds", "Builds"], ["tests", "Tests"], ["sessions", "Sessions"], ["sandbox", "Sandbox"], ["repro", "Repro"], ["knowledge", "Knowledge"], ["controls", "Controls"]];
  var K256 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  var seq = 1, pendingJobs = [];
  var mem = null;
  var quiet = 0, genStop = false;
  var ui = null;

  /* a result for the owner in words (the engineering layer's writer), never as JSON */
  function inWords(v) { var E = eng(); return E && E.ui && E.ui.words ? E.ui.words(v) : typeof v === "string" ? v : Object.keys(v || {}).join(", "); }
  function gaps() {
    return [
      { id: "ssl-source", item: "Original Smartphone Simulation Lab engine is not in 300-foundation (2eb9ee3). apps/parallel/web/meridian-lab.js is Recipes and Repro. Six categories and 21 components are not in the spec by name and are not reimplemented." },
      { id: "cuttlefish", item: "VIRTUAL_ANDROID and HYBRID stay disabled. No Cuttlefish, hybrid, or AVF runner is included." },
      { id: "handoff", item: "Diagnose, MBD, Fixer, Repair, Sandbox, Debugger, Forge, Recipes, and Trace are not called. Handoff stores a package on the session. Repro is called only from the Repro pane (1.11.0), through MeridianRepro's own functions; its engine is not copied here." },
      { id: "elevation", item: "MeridianAsync and MeridianWork shell are not used. Both reach the elevation service. Host jobs use Termux only." },
      { id: "runner", item: "Termux execution is MeridianWork.start kind termux, the contract Parallel's console already uses. No second runner, queue, or port. Working directory is fixed to the Termux home. There is no job runtime timeout. Cancel is best-effort and only for stream jobs." },
      { id: "isolation", item: "Lab Sandbox is Level A (a folder under the Termux home) plus Level B (that runner). It is not a VM, container, or OS security boundary. Level C is not implemented." },
      { id: "fixer-call", item: "Fixer has no stable script contract. jobOpen stays in Parallel's page and is not called. A repair candidate is a reviewed diff stored here. It is not applied unless the owner approves that candidate." },
      { id: "model", item: "No model completion. MeridianCloud is not called. Retrieval asks the Knowledge engine (knowledge.find) when the user asks and AI is not OFF." },
      { id: "wire", item: "Not pinned in shared.json and not added to Parallel's page. The host line is in MODULE.md." },
      { id: "page", item: "A Parallel page entry is a view in apps/parallel/web/index.html. This patch does not edit that file. The Engine pane is the workspace once the host mounts the module." }
    ];
  }

  function now() { return Date.now(); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      if (c === "&") return "&" + "amp;";
      if (c === "<") return "&" + "lt;";
      if (c === ">") return "&" + "gt;";
      if (c === '"') return "&" + "quot;";
      return "&" + "#39;";
    });
  }
  function idOf(prefix) {
    var n = Math.max(seq, mem && Number(mem.seq) || 0) + 1;
    seq = n;
    if (mem) mem.seq = n;
    return prefix + n.toString(36) + now().toString(36);
  }
  function canon(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
  }
  function utf8Bytes(str) {
    var s = String(str), out = [], i, c, c2;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        c2 = s.charCodeAt(++i);
        c = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function rr(n, x) { return (x >>> n) | (x << (32 - n)); }
  function sha256Hex(str) {
    var msg = utf8Bytes(str), bit = msg.length * 8, i, t, off;
    msg.push(0x80);
    while ((msg.length % 64) !== 56) msg.push(0);
    var hi = Math.floor(bit / 0x100000000), lo = bit >>> 0;
    for (i = 3; i >= 0; i--) msg.push((hi >>> (i * 8)) & 255);
    for (i = 3; i >= 0; i--) msg.push((lo >>> (i * 8)) & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for (off = 0; off < msg.length; off += 64) {
      var w = [];
      for (t = 0; t < 16; t++) w[t] = ((msg[off + t * 4] << 24) | (msg[off + t * 4 + 1] << 16) | (msg[off + t * 4 + 2] << 8) | msg[off + t * 4 + 3]) >>> 0;
      for (t = 16; t < 64; t++) {
        var s0 = (rr(7, w[t - 15]) ^ rr(18, w[t - 15]) ^ (w[t - 15] >>> 3)) >>> 0;
        var s1 = (rr(17, w[t - 2]) ^ rr(19, w[t - 2]) ^ (w[t - 2] >>> 10)) >>> 0;
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = (rr(6, e) ^ rr(11, e) ^ rr(25, e)) >>> 0;
        var ch = ((e & f) ^ ((~e) & g)) >>> 0;
        var t1 = (h + S1 + ch + K256[t] + w[t]) >>> 0;
        var S0 = (rr(2, a) ^ rr(13, a) ^ rr(22, a)) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (n) { return ("00000000" + n.toString(16)).slice(-8); }).join("");
  }
  /* 3.0.1.4: the family's one sanitizer (shared/web/meridian-secrets.js) first, when the page has it; the e-mail and
     key rules here stay (Android Lab also hides e-mail addresses) */
  function redactString(s) {
    var S = W && W.MeridianSecrets;
    try { if (S && typeof S.mask === "function") s = S.mask(s); } catch (e) { }
    return String(s == null ? "" : s)
      .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted-key]")
      .replace(/(?<![A-Za-z0-9._%+-])\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[redacted-email]")
      .replace(/\b(bearer\s+)[a-z0-9\-._~+/]+=*/gi, "$1[redacted]")
      .replace(/\b(?:sk|ghp|github_pat)_[A-Za-z0-9_]+/g, "[redacted-token]");
  }
  function redact(v) {
    if (typeof v === "string") return redactString(v);
    if (Array.isArray(v)) return v.map(redact);
    if (v && typeof v === "object") {
      var o = {};
      Object.keys(v).forEach(function (k) { o[k] = SECRET_KEY.test(k) ? "[redacted]" : redact(v[k]); });
      return o;
    }
    return v;
  }
  function blank() {
    var c = { schema: 1, scope: null };
    CTRL.forEach(function (n) { c[n] = "OFF"; });
    return { schema: 1, profiles: {}, scenarios: {}, sessions: {}, controls: c, tmp: [], proposals: [], workspaces: {}, runs: {}, candidates: {}, snapshots: {}, cases: {}, approvals: {}, seq: 0 };
  }
  function readJson(text) {
    if (!text) return null;
    try { var o = JSON.parse(text); return o && o.schema === 1 ? o : null; } catch (e) { return null; }
  }
  function dataBridge() {
    try {
      var d = W.MeridianData;
      if (!d || typeof d.available !== "function" || typeof d.get !== "function" || typeof d.put !== "function") return null;
      if (String(d.available()) !== "1") return null;
      return d;
    } catch (e) { return null; }
  }
  function coreGet(k) {
    var d = dataBridge();
    if (!d) return "";
    try { return String(d.get(NS, k) || ""); } catch (e) { return ""; }
  }
  function corePut(k, v) {
    var d = dataBridge();
    if (!d) return "";
    try { return String(d.put(NS, k, v) || ""); } catch (e) { return ""; }
  }
  function localGet() {
    try { return W.localStorage ? String(localStorage.getItem(LS) || "") : ""; } catch (e) { return ""; }
  }
  function mergeDoc(a, b) {
    var o = blank();
    o.controls = b.controls && b.controls.schema === 1 ? b.controls : (a.controls || o.controls);
    ["profiles", "scenarios", "sessions", "workspaces", "runs", "candidates", "snapshots", "cases"].forEach(function (k) {
      Object.keys(a[k] || {}).forEach(function (id) { o[k][id] = a[k][id]; });
      Object.keys(b[k] || {}).forEach(function (id) { o[k][id] = b[k][id]; });
    });
    o.tmp = Array.isArray(b.tmp) ? b.tmp : (a.tmp || []);
    o.proposals = Array.isArray(b.proposals) ? b.proposals : (a.proposals || []);
    o.approvals = {};
    [a, b].forEach(function (src) {
      Object.keys(src.approvals || {}).forEach(function (id) {
        var n = src.approvals[id];
        if (!n) return;
        var p = o.approvals[id];
        if (!p) o.approvals[id] = { id: id, caseId: n.caseId, opId: n.opId, tool: n.tool, inputHash: n.inputHash, at: n.at, used: !!n.used };
        else if (n.used) p.used = true;
      });
    });
    o.seq = Math.max(Number(a.seq) || 0, Number(b.seq) || 0);
    o.generator = (b.generator && Array.isArray(b.generator.runs)) ? b.generator : (a.generator || { runs: [], regressions: [] });
    if (o.controls.autoFlash !== "OFF") o.controls.autoFlash = "OFF";
    return o;
  }
  function load() {
    if (mem) return mem;
    var local = readJson(localGet());
    var core = readJson(coreGet("doc"));
    mem = blank();
    if (local) mem = mergeDoc(mem, local);
    if (core) mem = mergeDoc(mem, core);
    return mem;
  }
  function commit() {
    if (!mem) mem = blank();
    trim(mem);
    if (quiet) return { ok: true, stored: false, local: false, core: false };
    var text = JSON.stringify(mem), localOk = false, core = "";
    try { if (W.localStorage) { localStorage.setItem(LS, text); localOk = true; } } catch (e) { }
    core = corePut("doc", text);
    return { ok: true, stored: localOk || core === "ok", local: localOk, core: core === "ok" };
  }
  function trim(doc) {
    var ids = Object.keys(doc.sessions || {});
    if (ids.length > 30) {
      ids.sort(function (a, b) { return (doc.sessions[a].at || 0) - (doc.sessions[b].at || 0); });
      ids.slice(0, ids.length - 30).forEach(function (id) {
        if (doc.sessions[id].archived) delete doc.sessions[id];
      });
    }
    Object.keys(doc.sessions || {}).forEach(function (id) {
      var s = doc.sessions[id];
      if (s.timeline && s.timeline.length > 80) s.timeline = s.timeline.slice(-80);
    });
    if (doc.proposals && doc.proposals.length > 20) doc.proposals = doc.proposals.slice(-20);
    ["runs", "workspaces", "candidates", "snapshots", "cases"].forEach(function (k) {
      var map = doc[k] || {}, ids = Object.keys(map);
      if (ids.length <= 40) return;
      ids.sort(function (a, b) { return (map[a].at || map[a].started_at || 0) - (map[b].at || map[b].started_at || 0); });
      ids.slice(0, ids.length - 40).forEach(function (id) { delete map[id]; });
    });
  }

  function isStale(p) {
    if (!p) return true;
    if (p.confidence === "stale") return true;
    if (p.kernel && p.kernel.repo && !p.kernel.commit) return true;
    if (p.vendor && p.vendor.repo && !p.vendor.commit) return true;
    if (typeof p.updated_at === "number" && (now() - p.updated_at) > STALE_MS) return true;
    return false;
  }
  function validateProfile(p) {
    var errors = [], warnings = [];
    if (!p || typeof p !== "object" || Array.isArray(p)) return { ok: false, errors: ["Profile is not an object."], warnings: [], stale: true };
    if (p.schema !== 1) errors.push("schema must be 1.");
    if (!p.profile_id || typeof p.profile_id !== "string" || p.profile_id.length > 64) errors.push("profile_id is required.");
    if (!p.label || typeof p.label !== "string") errors.push("label is required.");
    if (typeof p.revision !== "number" || p.revision < 1 || Math.floor(p.revision) !== p.revision) errors.push("revision must be an integer >= 1.");
    if (p.arch && !ARCH[p.arch]) errors.push("arch is not a known architecture.");
    if (p.api != null && (typeof p.api !== "number" || p.api < 1 || p.api > 100 || Math.floor(p.api) !== p.api)) errors.push("api is not a plausible API level.");
    if (p.android_release && p.api != null && API[String(p.android_release)] && API[String(p.android_release)].indexOf(p.api) < 0) errors.push("android_release and api contradict each other.");
    if (p.ram_mb != null && (typeof p.ram_mb !== "number" || !(p.ram_mb >= 0))) errors.push("ram_mb is not a number.");
    ["drivers", "hals", "services"].forEach(function (group) {
      if (p[group] == null) return;
      if (!Array.isArray(p[group])) { errors.push(group + " must be a list."); return; }
      var seen = {};
      p[group].forEach(function (c) {
        if (!c || typeof c.id !== "string" || !c.id) errors.push(group + " entry is missing an id.");
        else if (seen[c.id]) errors.push("Duplicate id " + c.id + ".");
        else seen[c.id] = 1;
      });
    });
    if (p.confidence && !CONF[p.confidence]) errors.push("confidence is not a known state.");
    (p.artifacts || []).forEach(function (a) {
      if (a && a.sha256 && !/^[a-f0-9]{64}$/.test(String(a.sha256))) errors.push("artifact sha256 must be 64 hex characters.");
    });
    if (isStale(p)) warnings.push("Profile is stale.");
    return { ok: errors.length === 0, errors: errors, warnings: warnings, stale: isStale(p) };
  }
  function profileKey(id, rev) { return id + "@" + rev; }
  function latestProfile(id) {
    var best = null, doc = load();
    Object.keys(doc.profiles).forEach(function (k) {
      var p = doc.profiles[k];
      if (p && p.profile_id === id && (!best || p.revision > best.revision)) best = p;
    });
    return best;
  }
  function getProfile(id, rev) {
    if (!id) return null;
    if (rev) return load().profiles[profileKey(id, rev)] || null;
    return latestProfile(id);
  }
  function createProfile(fields) {
    var p = clone(fields || {});
    p.schema = 1;
    p.revision = 1;
    if (!p.profile_id) p.profile_id = idOf("p");
    if (!p.confidence) p.confidence = "unknown";
    p.updated_at = now();
    if (!p.drivers) p.drivers = [];
    if (!p.hals) p.hals = [];
    if (!p.services) p.services = [];
    var v = validateProfile(p);
    if (!v.ok) return { ok: false, errors: v.errors, warnings: v.warnings };
    var key = profileKey(p.profile_id, 1);
    if (load().profiles[key]) return { ok: false, errors: ["That profile revision already exists."] };
    load().profiles[key] = p;
    var w = commit();
    return { ok: true, profile: clone(p), warnings: v.warnings, stored: w.stored };
  }
  function reviseProfile(id, patch) {
    var cur = latestProfile(id);
    if (!cur) return { ok: false, errors: ["No such profile."] };
    var next = clone(cur);
    Object.keys(patch || {}).forEach(function (k) {
      if (k === "profile_id" || k === "revision" || k === "schema") return;
      next[k] = patch[k];
    });
    next.revision = cur.revision + 1;
    next.updated_at = now();
    next.schema = 1;
    var v = validateProfile(next);
    if (!v.ok) return { ok: false, errors: v.errors };
    var key = profileKey(next.profile_id, next.revision);
    if (load().profiles[key]) return { ok: false, errors: ["That revision already exists."] };
    load().profiles[key] = next;
    var w = commit();
    return { ok: true, profile: clone(next), warnings: v.warnings, stored: w.stored, previous: cur.revision };
  }
  function listProfiles() {
    return Object.keys(load().profiles).map(function (k) { return clone(load().profiles[k]); })
      .sort(function (a, b) { return a.profile_id < b.profile_id ? -1 : a.profile_id > b.profile_id ? 1 : a.revision - b.revision; });
  }

  function catalog() {
    return [
      { schema: 1, scenario_id: "mdl-dependency", version: 1, simulated: true, title: "Missing dependency", objective: "Reject a run whose precondition names a component the profile does not declare.", acceptance: ["Outcome is UNKNOWN.", "Nothing is PASS."], preconditions: [{ fact: "component", id: "lab.not-declared", present: true }], events: [], expected: [{ id: "preconditions", verdict: "UNKNOWN" }], budget_ms: 1000, max_steps: 1, allow: ["model"], cleanup: "none", evidence: ["profile"] },
      { schema: 1, scenario_id: "mdl-pressure", version: 1, simulated: true, title: "Modeled resource pressure", objective: "Compare profile ram_mb with a modeled demand of 1024 MB.", acceptance: ["FAIL when ram is under the demand.", "UNKNOWN when ram is absent.", "Not a measurement."], preconditions: [{ fact: "ram_mb", op: "number" }], events: [{ id: "pressure", kind: "pressure", demand_mb: 1024 }], expected: [], budget_ms: 1000, max_steps: 2, allow: ["model"], cleanup: "none", evidence: ["profile"] },
      { schema: 1, scenario_id: "mdl-evidence", version: 1, simulated: true, title: "Advance without evidence", objective: "A ladder step without evidence does not move.", acceptance: ["Verdict UNKNOWN.", "State stays DECLARED."], preconditions: [{ fact: "component", id: "hal.audio", present: true }], events: [{ id: "adv", kind: "advance", component: "hal.audio", to: "SOURCE_PRESENT", evidence: "" }], expected: [{ id: "adv", verdict: "UNKNOWN" }], budget_ms: 1000, max_steps: 2, allow: ["model"], cleanup: "none", evidence: ["profile"] },
      { schema: 1, scenario_id: "mdl-conflict", version: 1, simulated: true, title: "Conflicting claims", objective: "Two evidenced claims that disagree both stay visible.", acceptance: ["Outcome is INCONCLUSIVE."], preconditions: [], events: [{ id: "up", kind: "claim", key: "service.boot", value: "up", evidence: "log:a" }, { id: "down", kind: "claim", key: "service.boot", value: "down", evidence: "log:b" }], expected: [{ id: "conflict", verdict: "INCONCLUSIVE" }], budget_ms: 1000, max_steps: 4, allow: ["model"], cleanup: "none", evidence: ["scenario"] },
      { schema: 1, scenario_id: "mdl-recovery", version: 1, simulated: true, title: "Modeled recovery", objective: "Ordered down, then up, with evidence. Model only.", acceptance: ["Final modeled state is up.", "Provenance stays SIMULATED."], preconditions: [], events: [{ id: "fault", kind: "transition", key: "service.boot", to: "down", evidence: "scenario:fault" }, { id: "recover", kind: "transition", key: "service.boot", to: "up", evidence: "scenario:recovery" }], expected: [], budget_ms: 1000, max_steps: 4, allow: ["model"], cleanup: "none", evidence: ["scenario"] },
      { schema: 1, scenario_id: "mdl-what-if", version: 1, simulated: true, title: "What-if note", objective: "Record a what-if. It proves nothing.", acceptance: ["Verdict UNKNOWN."], preconditions: [], events: [{ id: "note", kind: "note", text: "What if the vendor HAL is absent?" }], expected: [{ id: "note", verdict: "UNKNOWN" }], budget_ms: 1000, max_steps: 1, allow: ["model"], cleanup: "none", evidence: ["scenario"] }
    ];
  }
  function validateScenario(s) {
    var errors = [];
    if (!s || typeof s !== "object") return { ok: false, errors: ["Scenario is not an object."] };
    if (s.schema !== 1) errors.push("schema must be 1.");
    if (!s.scenario_id || typeof s.scenario_id !== "string") errors.push("scenario_id is required.");
    if (typeof s.version !== "number" || s.version < 1) errors.push("version must be an integer >= 1.");
    if (!s.title) errors.push("title is required.");
    if (!s.objective) errors.push("objective is required.");
    if (!Array.isArray(s.events)) errors.push("events must be a list.");
    if (!Array.isArray(s.allow) || !s.allow.length) errors.push("allow must list at least one capability.");
    (s.allow || []).forEach(function (a) { if (a === "flash" || a === "device-write") errors.push("Scenario may not allow " + a + "."); });
    return { ok: errors.length === 0, errors: errors };
  }
  function scenarioKey(id, ver) { return id + "@" + ver; }
  function getScenario(id, ver) {
    if (!id) return null;
    var list = catalog();
    if (ver) {
      for (var i = 0; i < list.length; i++) if (list[i].scenario_id === id && list[i].version === ver) return list[i];
      return load().scenarios[scenarioKey(id, ver)] || null;
    }
    var best = null;
    list.forEach(function (s) { if (s.scenario_id === id && (!best || s.version > best.version)) best = s; });
    Object.keys(load().scenarios).forEach(function (k) {
      var s = load().scenarios[k];
      if (s && s.scenario_id === id && (!best || s.version > best.version)) best = s;
    });
    return best;
  }
  function saveScenario(s) {
    var v = validateScenario(s);
    if (!v.ok) return { ok: false, errors: v.errors };
    if (getScenario(s.scenario_id, s.version)) return { ok: false, errors: ["That scenario version already exists."] };
    var copy = clone(s);
    load().scenarios[scenarioKey(copy.scenario_id, copy.version)] = copy;
    var w = commit();
    return { ok: true, scenario: clone(copy), stored: w.stored };
  }

  function componentsOf(profile) {
    var o = {};
    ["drivers", "hals", "services"].forEach(function (group) {
      (profile && profile[group] || []).forEach(function (c) {
        if (!c || !c.id) return;
        o[c.id] = { id: c.id, group: group, name: c.name || c.id, state: "DECLARED", evidence: "profile declaration", provenance: "INFERRED" };
      });
    });
    return o;
  }
  function nextState(state) {
    var i = LADDER.indexOf(state);
    if (i < 0) return LADDER[0];
    return LADDER[i + 1] || "";
  }
  function listed(profile, id) {
    var groups = ["drivers", "hals", "services"], i, j, g;
    for (i = 0; i < groups.length; i++) {
      g = profile[groups[i]] || [];
      for (j = 0; j < g.length; j++) if (g[j] && g[j].id === id) return true;
    }
    return false;
  }
  function preconditions(profile, scenario) {
    var list = scenario.preconditions || [], i, p, has;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (p.fact === "component") {
        has = listed(profile, p.id);
        if (p.present && !has) return { ok: false, why: "Precondition failed: " + p.id + " is not declared." };
        if (p.present === false && has) return { ok: false, why: "Precondition failed: " + p.id + " is declared." };
      } else if (p.fact === "ram_mb") {
        if (p.op === "number" && typeof profile.ram_mb !== "number") return { ok: false, why: "Precondition failed: ram_mb is not a number." };
        if (p.op === "gte" && !(typeof profile.ram_mb === "number" && profile.ram_mb >= p.value)) return { ok: false, why: "Precondition failed: ram_mb." };
      } else return { ok: false, why: "Unsupported precondition." };
    }
    return { ok: true };
  }
  function rollup(results) {
    var v = results.map(function (r) { return r.verdict; });
    if (v.indexOf("FAIL") >= 0) return "FAIL";
    if (v.indexOf("INCONCLUSIVE") >= 0) return "INCONCLUSIVE";
    if (v.indexOf("UNKNOWN") >= 0) return "UNKNOWN";
    if (v.indexOf("PASS") >= 0) return "PASS";
    if (v.indexOf("WARN") >= 0) return "WARN";
    if (v.length && v.every(function (x) { return x === "SKIPPED"; })) return "SKIPPED";
    return "UNKNOWN";
  }
  function applyEvent(ev, profile, components, claims, conflicts) {
    var base = { id: String(ev.id || "event"), provenance: "SIMULATED", limitations: "SIMULATED. Not a host, virtual-Android, or device result." };
    if (ev.kind === "note") return Object.assign(base, { verdict: "UNKNOWN", text: String(ev.text || ""), limitations: "A what-if note proves nothing." });
    if (ev.kind === "host") return Object.assign(base, { verdict: "SKIPPED", limitations: "The model does not start a host job." });
    if (ev.kind === "pressure") {
      var demand = Number(ev.demand_mb);
      if (typeof profile.ram_mb !== "number") return Object.assign(base, { verdict: "UNKNOWN", limitations: "Profile has no ram_mb. A figure was not invented." });
      if (profile.ram_mb < demand) return Object.assign(base, { verdict: "FAIL", limitations: "Modeled RAM " + profile.ram_mb + " MB is under the demand " + demand + " MB. Not a thermal or hardware measurement." });
      return Object.assign(base, { verdict: "PASS", limitations: "Modeled RAM meets the demand. Not a measurement." });
    }
    if (ev.kind === "advance") {
      var name = String(ev.component || ""), cur = components[name];
      if (!cur) return Object.assign(base, { verdict: "UNKNOWN", limitations: "Component was not declared. It was not created." });
      if (!ev.evidence) return Object.assign(base, { verdict: "UNKNOWN", limitations: "No evidence. The ladder did not move." });
      if (ev.to === "DEVICE_TESTED") return Object.assign(base, { verdict: "UNKNOWN", limitations: "A model event cannot set DEVICE_TESTED." });
      var nxt = nextState(cur.state);
      if (String(ev.to || "") !== nxt) return Object.assign(base, { verdict: "UNKNOWN", limitations: "Refused " + cur.state + " → " + ev.to + ". Next would be " + (nxt || "none") + "." });
      cur.state = nxt;
      cur.evidence = String(ev.evidence);
      cur.provenance = "SIMULATED";
      return Object.assign(base, { verdict: "PASS", to: nxt, limitations: "Modeled ladder step only. BUILT is not DEVICE_TESTED." });
    }
    if (ev.kind === "claim") {
      var key = String(ev.key || "");
      if (!ev.evidence) return Object.assign(base, { verdict: "UNKNOWN", limitations: "A claim without evidence is not stored as fact." });
      if (claims[key] && claims[key].value !== ev.value) {
        var line = key + ": " + claims[key].value + " (" + claims[key].evidence + ") and " + ev.value + " (" + ev.evidence + ")";
        conflicts.push(line);
        claims[key].also = ev.value;
        return Object.assign(base, { verdict: "INCONCLUSIVE", text: line, limitations: "Both claims stay. Neither one wins." });
      }
      claims[key] = { value: ev.value, evidence: String(ev.evidence) };
      return Object.assign(base, { verdict: "WARN", text: key + "=" + ev.value, limitations: "Modeled claim, not a measurement." });
    }
    if (ev.kind === "transition") {
      if (!ev.evidence) return Object.assign(base, { verdict: "UNKNOWN", limitations: "Transition without evidence did not apply." });
      var k = String(ev.key || ""), prev = claims[k] ? claims[k].value : "";
      claims[k] = { value: ev.to, evidence: String(ev.evidence), from: prev };
      return Object.assign(base, { verdict: "PASS", text: k + " " + (prev || "unset") + " → " + ev.to, limitations: "Ordered model transition. Not a device boot or a service probe." });
    }
    return Object.assign(base, { verdict: "SKIPPED", limitations: "Event kind is not supported." });
  }
  function runModel(profile, scenario) {
    var pre = preconditions(profile || {}, scenario || {});
    if (!pre.ok) {
      return {
        rejected: true, outcome: "UNKNOWN", limitations: pre.why,
        results: [{ id: "preconditions", verdict: "UNKNOWN", provenance: "SIMULATED", limitations: pre.why + " Nothing was marked PASS." }],
        components: componentsOf(profile), claims: {}
      };
    }
    var components = componentsOf(profile), claims = {}, conflicts = [], results = [], events = (scenario && scenario.events) || [], i;
    for (i = 0; i < events.length; i++) results.push(applyEvent(events[i], profile, components, claims, conflicts));
    if (conflicts.length) results.push({ id: "conflict", verdict: "INCONCLUSIVE", provenance: "SIMULATED", text: conflicts.join(" | "), limitations: "Conflicting modeled claims stay visible.", claims: conflicts.slice() });
    if (!results.length) results.push({ id: "empty", verdict: "UNKNOWN", provenance: "SIMULATED", limitations: "The scenario has no events." });
    return { rejected: false, outcome: rollup(results), limitations: "SIMULATED. Not a host, virtual-Android, or device result.", results: results, components: components, claims: claims };
  }

  function blocked(script) {
    var s = String(script || "");
    if (!s.trim()) return "Empty command.";
    if (s.length > 4000) return "Command is longer than 4000 characters.";
    for (var i = 0; i < BLOCK.length; i++) if (BLOCK[i].test(s)) return "Refused. Flashing, unlocking, partition writes, and destructive commands are outside this Lab.";
    return "";
  }
  function judgeWork(env, expect) {
    if (!env) return { verdict: "UNKNOWN", provenance: "HOST_TESTED", limitations: "No work result is stored. Not a PASS." };
    var state = String(env.state || "");
    if (state === "running") return { verdict: "UNKNOWN", provenance: "HOST_TESTED", limitations: "The job is still running." };
    if (state === "cancelled") return { verdict: "SKIPPED", provenance: "HOST_TESTED", limitations: "The job was cancelled." };
    if (state === "error" && !env.text) return { verdict: "INCONCLUSIVE", provenance: "HOST_TESTED", limitations: "The runner failed before it produced output. That is not a PASS." };
    if (state === "error") return { verdict: "FAIL", provenance: "HOST_TESTED", limitations: "The host tool reported an error. This does not prove device behavior." };
    if (state === "done" && Number(env.code) === 0 && expect === "exit0") return { verdict: "PASS", provenance: "HOST_TESTED", limitations: "Acceptance was exit 0 on this host tool. Not device or hardware proof." };
    if (state === "done" && Number(env.code) === 0) return { verdict: "UNKNOWN", provenance: "HOST_TESTED", limitations: "The tool exited 0. This session has no acceptance criterion that makes that a PASS." };
    if (state === "done") return { verdict: "FAIL", provenance: "HOST_TESTED", limitations: "The host tool ran and did not exit 0. Not device proof." };
    return { verdict: "INCONCLUSIVE", provenance: "HOST_TESTED", limitations: "Unrecognized runner state. Not a PASS." };
  }
  function workUp() {
    try { return !!(W.MeridianWork && typeof MeridianWork.available === "function" && String(MeridianWork.available()) === "1" && typeof MeridianWork.start === "function"); }
    catch (e) { return false; }
  }
  function appName() {
    try { if (W.MeridianWork && typeof MeridianWork.app === "function") { var n = String(MeridianWork.app() || ""); if (n) return n; } } catch (e) { }
    var a = String(W.MERIDIAN_APP || "parallel");
    if (a === "chat" || a === "parallel" || a === "nullcloud" || a === "gaming") return a;
    return "parallel";
  }
  function capabilities() {
    var up = workUp();
    return {
      MODEL: { enabled: true, backend: "model", why: "", proves: "Simulated state only." },
      HOST: { enabled: true, backend: up ? "termux" : "", why: up ? "" : "MeridianWork is not available. A host run stays UNKNOWN.", proves: "A recorded host tool result only." },
      VIRTUAL_ANDROID: { enabled: false, backend: "", why: "No Cuttlefish backend is in this build.", proves: "" },
      DEVICE: { enabled: true, backend: "import", why: "", proves: "Imported evidence only. The device is not modified." },
      HYBRID: { enabled: false, backend: "", why: "Hybrid stays disabled. No backend declared support.", proves: "" }
    };
  }
  function readWork(jobId) {
    var name = "tlm.work." + appName();
    try {
      if (W.MeridianBus && typeof MeridianBus.read === "function") {
        var env = MeridianBus.read(name, jobId);
        if (env && env.data) return env;
      }
    } catch (e) { }
    try {
      var d = dataBridge();
      if (!d) return null;
      var raw = String(d.get("port." + name, jobId) || "");
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.data ? parsed : null;
    } catch (e2) { return null; }
  }

  function scopeOk(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return false;
    if (!Array.isArray(s.actions) || !s.actions.length) return false;
    if (s.actions.indexOf("flash") >= 0 || s.actions.indexOf("device-write") >= 0) return false;
    if (typeof s.trigger !== "string" || !s.trigger) return false;
    if (typeof s.budgetMs !== "number" || !(s.budgetMs > 0) || s.budgetMs > 30 * 60 * 1000) return false;
    if (typeof s.retries !== "number" || s.retries < 0 || s.retries > 3 || Math.floor(s.retries) !== s.retries) return false;
    if (!Array.isArray(s.stop) || !s.stop.length) return false;
    return true;
  }
  function setControl(doc, name, mode, scope) {
    if (CTRL.indexOf(name) < 0) return { ok: false, why: "Unknown control." };
    if (name === "autoFlash") return { ok: false, why: "Flashing stays OFF. It is not an ordinary automatic action." };
    if (mode !== "OFF" && mode !== "MANUAL" && mode !== "AUTOMATIC") return { ok: false, why: "Mode must be OFF, MANUAL, or AUTOMATIC." };
    if (mode === "AUTOMATIC" && !scopeOk(scope)) return { ok: false, why: "AUTOMATIC needs actions, a trigger, budgetMs, retries, and stop. Flash is not an action." };
    doc.controls[name] = mode;
    doc.controls.autoFlash = "OFF";
    if (mode === "AUTOMATIC") doc.controls.scope = { actions: scope.actions.slice(), trigger: scope.trigger, budgetMs: scope.budgetMs, retries: scope.retries, stop: scope.stop.slice() };
    return { ok: true, controls: doc.controls };
  }
  function controlGate(controls, name, action) {
    if (!controls || controls[name] === "OFF") return { ok: false, why: name + " is OFF." };
    if (controls[name] === "MANUAL") return { ok: true, mode: "MANUAL" };
    if (controls[name] === "AUTOMATIC") {
      if (!scopeOk(controls.scope)) return { ok: false, why: "AUTOMATIC has no valid scope. Stopped." };
      if (action && controls.scope.actions.indexOf(action) < 0) return { ok: false, why: "Scope does not allow " + action + "." };
      return { ok: true, mode: "AUTOMATIC" };
    }
    return { ok: false, why: "Unknown control state." };
  }

  function createSession(opts) {
    opts = opts || {};
    var mode = String(opts.mode || "MODEL");
    var cap = capabilities()[mode];
    if (!cap) return { ok: false, why: "Unknown mode." };
    if (!cap.enabled) return { ok: false, why: cap.why, verdict: "SKIPPED" };
    var profile = getProfile(opts.profile_id, opts.revision);
    if (!profile) return { ok: false, why: "Profile revision was not found." };
    var v = validateProfile(profile);
    if (!v.ok) return { ok: false, why: v.errors.join(" ") };
    if (v.stale && !opts.allowStale) return { ok: false, why: "Profile is stale. Session not started.", warnings: v.warnings };
    var scenario = null;
    if (opts.scenario_id) {
      scenario = getScenario(opts.scenario_id, opts.scenario_version);
      if (!scenario) return { ok: false, why: "Scenario was not found." };
      if (scenario.simulated && mode !== "MODEL") return { ok: false, why: "A simulated scenario runs only in MODEL." };
    }
    var session = {
      schema: 1, id: idOf("s"), at: now(), status: "OPEN", outcome: null,
      profile_id: profile.profile_id, profile_revision: profile.revision, profile_fp: sha256Hex(canon(profile)),
      mode: mode, backend: cap.backend || "", scenario_id: scenario ? scenario.scenario_id : "", scenario_version: scenario ? scenario.version : 0,
      source: opts.source || null, timeline: [{ at: now(), kind: "open", text: "Opened in " + mode + ". Read-only toward the device." }],
      results: [], components: componentsOf(profile), claims: {}, hypotheses: [], handoffs: {}, jobs: [], evidence: [],
      warnings: v.warnings || [], allow_stale: !!opts.allowStale, archived: false, parent: opts.parent || "", limitations: ""
    };
    load().sessions[session.id] = session;
    var w = commit();
    return { ok: true, session: clone(session), stored: w.stored };
  }
  function listSessions() {
    return Object.keys(load().sessions).map(function (id) { return clone(load().sessions[id]); }).sort(function (a, b) { return b.at - a.at; });
  }
  function pushResult(session, result) {
    var i;
    for (i = 0; i < session.results.length; i++) if (session.results[i].id === result.id) { session.results[i] = result; return false; }
    session.results.push(result);
    return true;
  }
  function finishOutcome(session, provenance) {
    session.status = "COMPLETED";
    session.outcome = { verdict: rollup(session.results), provenance: provenance, skipped: session.results.filter(function (r) { return r.verdict === "SKIPPED"; }).map(function (r) { return r.id; }) };
    session.limitations = provenance === "SIMULATED" ? "SIMULATED. Not a device result." : "Host or imported evidence. Not a stronger claim than its provenance.";
  }
  function runSession(id) {
    var doc = load();
    var gate = controlGate(doc.controls, "lab", "model");
    if (!gate.ok) return { ok: false, verdict: "SKIPPED", why: gate.why };
    var s = doc.sessions[id];
    if (!s) return { ok: false, why: "No such session." };
    if (s.results.length) return { ok: true, repeat: true, session: clone(s), why: "Already run. Fork it to run again. The result was not duplicated." };
    if (s.mode !== "MODEL") return { ok: false, verdict: "SKIPPED", why: "Model scenarios run only in a MODEL session." };
    var scenario = getScenario(s.scenario_id, s.scenario_version);
    if (!scenario) return { ok: false, why: "Scenario is missing." };
    if ((scenario.allow || []).indexOf("model") < 0) return { ok: false, verdict: "SKIPPED", why: "Scenario does not allow the model." };
    var profile = getProfile(s.profile_id, s.profile_revision);
    if (!profile) return { ok: false, why: "Profile revision is gone." };
    var out = runModel(profile, scenario);
    s.results = out.results.map(function (r) { var x = clone(r); x.at = now(); return x; });
    s.components = out.components;
    s.claims = out.claims;
    s.limitations = out.limitations;
    finishOutcome(s, "SIMULATED");
    s.timeline.push({ at: now(), kind: "model", text: "Model finished: " + s.outcome.verdict + " (SIMULATED)." });
    if (out.rejected) s.timeline.push({ at: now(), kind: "reject", text: out.limitations });
    maybeArchive(s, doc.controls);
    commit();
    return { ok: true, session: clone(s), repeat: false };
  }
  function maybeArchive(session, controls) {
    var g = controlGate(controls, "archive", "archive");
    if (g.ok && g.mode === "AUTOMATIC") {
      session.archived = true;
      session.timeline.push({ at: now(), kind: "archive", text: "Archived by the armed archive control." });
    }
  }
  /* a host job goes through MeridianJobs, the one way to Core's work service (its steps sheet and its wait included),
     under the Lab's own id (sessions and runs keep it). Answers "ok", or "" when Core did not take it; done() runs when
     the job has ended, so its record is read at once instead of at the next look. */
  function dispatchTermux(jobId, script, done) {
    if (!workUp() || !W.MeridianJobs) return "";
    var took = "";
    MeridianJobs.run("termux", { script: script, stream: true, jobKind: "build" }, { id: jobId, timeoutMs: 30 * 60 * 1000, onStart: function () { took = "ok"; } })
      .then(function () { if (took && done) { try { done(); } catch (e) { } } });
    return took;
  }
  function runHost(sessionId, script, expect) {
    var doc = load();
    var gate = controlGate(doc.controls, "jobs", "host");
    if (!gate.ok) return { ok: false, verdict: "SKIPPED", why: gate.why };
    var s = doc.sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    if (s.mode !== "HOST") return { ok: false, verdict: "SKIPPED", why: "Host jobs run only in a HOST session." };
    var why = blocked(script);
    if (why) return { ok: false, verdict: "SKIPPED", why: why };
    var jobId = newJobId();
    var safe = redactString(script);
    if (!workUp()) {
      var missing = { id: jobId, verdict: "UNKNOWN", provenance: "HOST_TESTED", limitations: "MeridianWork did not answer. Not a PASS.", script: safe, at: now() };
      pushResult(s, missing);
      finishOutcome(s, "HOST_TESTED");
      s.timeline.push({ at: now(), kind: "host", text: missing.limitations });
      commit();
      return { ok: false, verdict: "UNKNOWN", why: missing.limitations, result: missing };
    }
    var started = "";
    try { started = dispatchTermux(jobId, script, function () { refreshJob(sessionId, jobId); if (ui) render(); }); } catch (e) { started = ""; }
    if (started !== "ok") {
      var refused = { id: jobId, verdict: "UNKNOWN", provenance: "HOST_TESTED", limitations: "Meridian Core did not take the job. Not a PASS.", script: safe, at: now() };
      pushResult(s, refused);
      finishOutcome(s, "HOST_TESTED");
      s.timeline.push({ at: now(), kind: "host", text: refused.limitations });
      commit();
      return { ok: false, verdict: "UNKNOWN", why: refused.limitations, result: refused };
    }
    s.jobs.push({ id: jobId, script: safe, expect: expect === "exit0" ? "exit0" : "", at: now(), state: "submitted", retries: 0 });
    s.status = "RUNNING";
    s.timeline.push({ at: now(), kind: "host", text: "Termux job " + jobId + " submitted. A later exit code is host evidence only." });
    commit();
    return { ok: true, job: jobId, verdict: "UNKNOWN", limitations: "Submitted. No verdict until the work port has a result." };
  }
  /* a session cancels only a job it started, only while it runs, and once: the cancel goes to Core's work service by
     id, so an id from another session (or an ended job) is refused here (engineering/intelligence-system-architecture) */
  var LIVE_JOB = ["submitted", "pending", "running", "cancelling"];
  function cancelHost(sessionId, jobId) {
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    jobId = String(jobId || "");
    var job = null;
    (s.jobs || []).forEach(function (j) { if (j && String(j.id) === jobId) job = j; });
    if (!job) return { ok: false, why: "This job does not belong to the selected Lab session." };
    if (LIVE_JOB.indexOf(String(job.state || "")) < 0) return { ok: false, why: "This Lab job has already ended (" + String(job.state || "unknown") + ")." };
    if (job.cancelAck === true) return { ok: false, why: "The cancel was already accepted; wait for Core to confirm the end.", code: "CANCEL_PENDING" };
    var out = "";
    try { if (W.MeridianWork && typeof MeridianWork.cancel === "function") out = String(MeridianWork.cancel(jobId) || ""); } catch (e) { out = ""; }
    if (out === "ok") { job.state = "cancelling"; job.cancelAck = true; }
    s.timeline.push({ at: now(), kind: "cancel", text: out === "ok" ? "Cancel sent for " + jobId + "." : "Cancel did not get an answer for " + jobId + "." });
    commit();
    return { ok: out === "ok", why: out === "ok" ? "" : "MeridianWork.cancel returned empty." };
  }
  function refreshJob(sessionId, jobId) {
    var doc = load();
    var s = doc.sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    var job = null;
    s.jobs.forEach(function (j) { if (j.id === jobId) job = j; });
    if (!job) return { ok: false, why: "No such job." };
    var scenario = getScenario(s.scenario_id, s.scenario_version);
    var env = readWork(jobId);
    var data = env && env.data ? env.data : null;
    var budget = scenario && scenario.budget_ms;
    if (budget && s.status === "RUNNING" && (now() - job.at) > budget && (!data || data.state === "running")) {
      try { if (W.MeridianWork && MeridianWork.cancel) MeridianWork.cancel(jobId); } catch (e) { }
      var late = { id: jobId, verdict: "INCONCLUSIVE", provenance: "HOST_TESTED", limitations: "Budget elapsed before a result. Not a PASS.", at: now() };
      pushResult(s, late);
      finishOutcome(s, "HOST_TESTED");
      s.timeline.push({ at: now(), kind: "budget", text: late.limitations });
      commit();
      return { ok: true, result: late };
    }
    var judged = judgeWork(data, job.expect);
    judged.id = jobId;
    judged.at = now();
    judged.script = job.script;
    if (data && data.text) judged.output = redactString(data.text).slice(0, 4000);
    if (data && data.text && data.text.length > 4000) judged.limitations += " Output truncated.";
    var added = pushResult(s, judged);
    if (!added && s.results) { /* replaced in place */ }
    job.state = data ? data.state : "pending";
    if (data && data.state && data.state !== "running") {
      finishOutcome(s, "HOST_TESTED");
      followHost(s, doc.controls, judged, job);
    }
    s.timeline.push({ at: now(), kind: "refresh", text: jobId + " " + judged.verdict + " (" + judged.provenance + ")." });
    commit();
    return { ok: true, result: clone(judged), pending: !data || data.state === "running" };
  }
  function followHost(session, controls, judged, job) {
    var analysis = controlGate(controls, "autoAnalysis", "analysis");
    if (analysis.ok && analysis.mode === "AUTOMATIC" && (judged.verdict === "FAIL" || judged.verdict === "INCONCLUSIVE")) {
      var note = classifyLog(judged.output || "");
      note.id = job.id + ":analysis";
      note.at = now();
      if (!session.results.some(function (r) { return r.id === note.id; })) {
        session.results.push(note);
        session.timeline.push({ at: now(), kind: "auto", text: "Analysis follow-up is INFERRED, not a verdict upgrade." });
      }
    }
    var repair = controlGate(controls, "autoRepair", "repair");
    if (repair.ok && repair.mode === "AUTOMATIC" && judged.verdict === "FAIL" && !session.handoffs.fixer) {
      session.handoffs.fixer = { schema: 1, applied: false, scope: "proposal only", acceptance: "owner reviews", text: "Automatic repair proposal was not applied and does not contain a patch." };
      session.timeline.push({ at: now(), kind: "auto", text: "Repair proposal stored. Source was not changed." });
    }
    var test = controlGate(controls, "autoTest", "test");
    if (test.ok && test.mode === "AUTOMATIC" && judged.verdict === "PASS") {
      var skip = { id: job.id + ":autotest", verdict: "SKIPPED", provenance: "HOST_TESTED", limitations: "No supported device test suite is declared. Not a PASS.", at: now() };
      if (!session.results.some(function (r) { return r.id === skip.id; })) session.results.push(skip);
    }
    var retry = controlGate(controls, "retry", "host");
    if (retry.ok && retry.mode === "AUTOMATIC" && judged.verdict === "INCONCLUSIVE" && job.retries < (controls.scope.retries || 0) && workUp() && !blocked(job.script)) {
      job.retries += 1;
      var again = "";
      try { again = dispatchTermux(job.id, job.script, function () { refreshJob(session.id, job.id); if (ui) render(); }); } catch (e) { again = ""; }
      session.timeline.push({ at: now(), kind: "retry", text: again === "ok" ? "Retry " + job.retries + " submitted for " + job.id + "." : "Retry was not accepted." });
    }
    finishOutcome(session, "HOST_TESTED");
  }
  function classifyLog(text) {
    var s = String(text || "");
    var errors = (s.match(/\berror\b|\bfatal\b|\bfailed\b/gi) || []).length;
    var warnings = (s.match(/\bwarning\b/gi) || []).length;
    return { verdict: errors ? "WARN" : "UNKNOWN", provenance: "INFERRED", limitations: "Word count in the log only. Not a diagnosis. error-like=" + errors + " warning-like=" + warnings };
  }
  function compareSessions(a, b) {
    var A = load().sessions[a], B = load().sessions[b];
    if (!A || !B) return { ok: false, why: "Both sessions must exist." };
    var mapA = {}, mapB = {}, ids = {}, k;
    (A.results || []).forEach(function (r) { mapA[r.id] = r; ids[r.id] = 1; });
    (B.results || []).forEach(function (r) { mapB[r.id] = r; ids[r.id] = 1; });
    var rows = Object.keys(ids).sort().map(function (id) {
      var x = mapA[id], y = mapB[id], label = "inconclusive";
      if (x && y) {
        if (x.verdict === "FAIL" && y.verdict === "PASS") label = "fixed";
        else if (x.verdict === "PASS" && y.verdict === "FAIL") label = "regression";
        else if (x.verdict === "FAIL" && y.verdict === "FAIL") label = x.limitations === y.limitations ? "still failing" : "changed failure";
        else if (x.verdict === y.verdict) label = "unchanged";
      }
      return { id: id, a: x ? x.verdict : "SKIPPED", b: y ? y.verdict : "SKIPPED", label: label, provenanceA: x ? x.provenance : "", provenanceB: y ? y.provenance : "" };
    });
    return { ok: true, rows: rows, simulatedA: A.outcome && A.outcome.provenance, simulatedB: B.outcome && B.outcome.provenance };
  }
  function forkSession(id) {
    var s = load().sessions[id];
    if (!s) return { ok: false, why: "No such session." };
    var created = createSession({ profile_id: s.profile_id, revision: s.profile_revision, scenario_id: s.scenario_id, scenario_version: s.scenario_version, mode: s.mode, parent: s.id, allowStale: !!s.allow_stale, source: s.source });
    if (created.ok) {
      load().sessions[created.session.id].timeline.push({ at: now(), kind: "fork", text: "Forked from " + s.id + ". Results were not copied." });
      commit();
      created.session = clone(load().sessions[created.session.id]);
    }
    return created;
  }
  function archiveSession(id) {
    var gate = controlGate(load().controls, "archive");
    if (!gate.ok) return { ok: false, why: gate.why };
    var s = load().sessions[id];
    if (!s) return { ok: false, why: "No such session." };
    s.archived = true;
    s.timeline.push({ at: now(), kind: "archive", text: "Archived by the owner." });
    commit();
    return { ok: true, session: clone(s) };
  }
  function exportSession(id) {
    var s = load().sessions[id];
    if (!s) return { ok: false, why: "No such session." };
    var pack = redact(clone(s));
    pack.kind = "android-lab.session";
    pack.workspace = s.workspace_id && load().workspaces[s.workspace_id] ? redact(clone(load().workspaces[s.workspace_id])) : null;
    pack.runs = listRuns(id).map(redact);
    pack.candidates = Object.keys(load().candidates || {}).map(function (k) { return load().candidates[k]; }).filter(function (c) { return c.session_id === id; }).map(function (c) { return redact(clone(c)); });
    pack.limits = "Redacted. A SIMULATED outcome is not a device result. HOST_TESTED is not hardware proof. DEVICE_VERIFIED is only the imported check. A Termux sandbox run is Level A+B, not a VM snapshot or a device verification.";
    return { ok: true, json: JSON.stringify(pack, null, 2), pack: pack };
  }
  function normalizeEvidence(input) {
    var raw = input;
    if (typeof input === "string") {
      var t = input.trim();
      if (!t) return { ok: false, why: "Empty evidence." };
      if (t.charAt(0) === "{") {
        try { raw = JSON.parse(t); } catch (e) { return { ok: false, why: "Evidence JSON did not parse." }; }
      } else {
        return { ok: true, record: { schema: 1, kind: "android-lab.evidence", provenance: "DEVICE_OBSERVED", verdict: "UNKNOWN", identity: "", check: "", output: redactString(t).slice(0, 4000), limitations: "Imported text is an observation, not a verdict.", at: now() } };
      }
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, why: "Evidence is not a record." };
    if (!PROV[raw.provenance]) return { ok: false, why: "Unknown provenance." };
    if (!VERDICTS[raw.verdict]) return { ok: false, why: "Unknown verdict." };
    var rec = {
      schema: 1, kind: "android-lab.evidence", provenance: raw.provenance, verdict: raw.verdict,
      identity: String(raw.identity || "").slice(0, 200), check: String(raw.check || "").slice(0, 120),
      output: redactString(raw.output || "").slice(0, 4000), limitations: String(raw.limitations || "").slice(0, 500),
      at: typeof raw.at === "number" ? raw.at : now(), backend: raw.backend ? String(raw.backend).slice(0, 120) : ""
    };
    if (rec.provenance === "DEVICE_VERIFIED" && (!rec.identity || !rec.check || !rec.output)) {
      rec.provenance = "DEVICE_OBSERVED";
      if (rec.verdict === "PASS") rec.verdict = "UNKNOWN";
      rec.limitations = (rec.limitations ? rec.limitations + " " : "") + "DEVICE_VERIFIED needs identity, a check name, and output.";
    }
    if (rec.provenance === "VIRTUAL_ANDROID_TESTED" && !rec.backend) {
      rec.provenance = "INFERRED";
      rec.verdict = "UNKNOWN";
      rec.limitations = (rec.limitations ? rec.limitations + " " : "") + "No virtual backend identity. Not stored as a virtual test.";
    }
    if (rec.provenance === "SIMULATED") rec.limitations = (rec.limitations ? rec.limitations + " " : "") + "SIMULATED is not device proof.";
    return { ok: true, record: rec };
  }
  function importEvidence(sessionId, raw) {
    var gate = controlGate(load().controls, "lab", "import");
    if (!gate.ok) return { ok: false, why: gate.why };
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    if (s.mode !== "DEVICE") return { ok: false, why: "Import evidence into a DEVICE session." };
    var norm = normalizeEvidence(raw);
    if (!norm.ok) return norm;
    norm.record.id = idOf("e");
    s.evidence.push(norm.record);
    pushResult(s, { id: norm.record.id, verdict: norm.record.verdict, provenance: norm.record.provenance, limitations: norm.record.limitations, at: norm.record.at });
    finishOutcome(s, norm.record.provenance);
    s.timeline.push({ at: now(), kind: "import", text: "Imported " + norm.record.provenance + " / " + norm.record.verdict + "." });
    commit();
    return { ok: true, record: clone(norm.record), session: clone(s) };
  }
  function audit(what, level) {
    try {
      if (!W.MeridianBus || typeof MeridianBus.log !== "function") return "";
      var r = MeridianBus.log(String(what).slice(0, 200), level || "info");
      return r && r.ok === false ? "" : "ok";
    } catch (e) { return ""; }
  }
  function handoff(sessionId, name, pack) {
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    s.handoffs[name] = pack;
    s.timeline.push({ at: now(), kind: "handoff", text: name + " package stored. The other tool was not called." });
    audit("android-lab " + name + " " + s.id, "info");
    commit();
    return { ok: true, package: clone(pack), logged: true };
  }
  function observationPack(s) {
    return {
      schema: 1, kind: "android-lab.observation", session_id: s.id, mode: s.mode,
      profile_id: s.profile_id, profile_revision: s.profile_revision,
      observations: (s.results || []).map(function (r) { return { id: r.id, verdict: r.verdict, provenance: r.provenance, limitations: r.limitations, at: r.at }; })
    };
  }
  function agentStep(sessionId) {
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    var hypotheses = [];
    (s.results || []).forEach(function (r) {
      if (r.verdict === "FAIL" || r.verdict === "UNKNOWN" || r.verdict === "INCONCLUSIVE") {
        hypotheses.push({ id: r.id, verdict: r.verdict, provenance: r.provenance, uncertainty: r.provenance === "SIMULATED" ? "high — modeled" : "medium", text: r.limitations || r.verdict });
      }
    });
    var proposal;
    if (s.mode === "MODEL" && !s.results.length) proposal = { action: "run-model", why: "No observations yet. The model scenario is the lowest-cost check.", executes: false };
    else if ((s.results || []).some(function (r) { return r.verdict === "UNKNOWN" || r.verdict === "INCONCLUSIVE"; })) proposal = { action: "stop", why: "Evidence is insufficient.", executes: false, abstain: "UNKNOWN" };
    else if (s.mode === "HOST" && !(s.jobs || []).length) proposal = { action: "owner-command", why: "A host check needs a command from the owner. None is invented.", executes: false };
    else proposal = { action: "stop", why: "No unread low-cost check is waiting.", executes: false };
    return { ok: true, hypotheses: hypotheses, proposal: proposal, judge: "This step does not assert success and does not run a tool." };
  }
  function retrieve(q) {
    q = String(q || "").trim();
    if (!q) return { ok: false, why: "Say what you want to find." };
    var gate = controlGate(load().controls, "ai", "retrieve");
    if (!gate.ok) return { ok: false, why: gate.why };
    return W.MeridianEngines.ask("knowledge", "find", { q: q, task: true, app: "parallel", career: 3 }, { from: "android-lab" }).then(function (r) {
      if (!r.output) return { ok: false, why: "The Knowledge engine gave no answer: " + r.why + "." };
      return { ok: true, cards: r.output.cards, text: r.output.text, searched: r.evidence.cards, why: r.output.cards.length ? "" : "Nothing in the library fits this." };
    });
  }
  function proposeCore(sessionId) {
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    var lines = ["Android Lab proposal. Not a promoted fact.", "Session " + s.id, "Mode " + s.mode, "Outcome " + (s.outcome ? s.outcome.verdict + " " + s.outcome.provenance : "none")];
    (s.results || []).slice(0, 12).forEach(function (r) { lines.push(r.id + " " + r.verdict + " " + r.provenance + " — " + (r.limitations || "")); });
    var rec = { kind: "card", title: "Android Lab proposal " + s.id, body: lines.join("\n").slice(0, 4000), trust: "UNVERIFIED", tags: ["android-lab", "proposed"] };
    var E = W.MeridianEngines;
    if (!E || typeof E.has !== "function" || !E.has("knowledge", "keep")) {
      load().proposals.push({ at: now(), session: s.id, rec: rec, sent: false });
      commit();
      return { ok: false, stored: true, why: "knowledge.keep is not available. The proposal stays in the Lab. Core was not written." };
    }
    var entry = { at: now(), session: s.id, rec: rec, sent: true, answer: { pending: true } };
    load().proposals.push(entry);
    s.timeline.push({ at: now(), kind: "core", text: "Proposed an UNVERIFIED card. Core decides trust." });
    commit();
    var p = E.ask("knowledge", "keep", { note: rec }, { from: "labs" }).then(function (r) {
      entry.answer = r && r.state === "done" ? { ok: true, id: r.output && r.output.id || "", verdict: r.verdict } : { ok: false, why: (r && r.why) || "Core did not accept the card." };
      commit();
      return entry.answer;
    }, function (e) { entry.answer = { ok: false, why: String(e && e.message || e) }; commit(); return entry.answer; });
    return { ok: true, pending: true, answer: entry.answer, promise: p };
  }

  function bridgeReport() {
    function has(name, method) {
      try { return !!(W[name] && (method ? typeof W[name][method] === "function" : true)); } catch (e) { return false; }
    }
    return {
      MeridianData: has("MeridianData", "get"),
      MeridianWork: workUp(),
      MeridianBus: has("MeridianBus", "read"),
      MeridianMind: !!(W.MeridianEngines && W.MeridianEngines.has("knowledge", "keep")),
      Knowledge: !!(W.MeridianEngines && W.MeridianEngines.has("knowledge", "find")),
      MeridianLibrary: !!(W.MeridianEngines && W.MeridianEngines.has("knowledge", "keep")),
      MeridianWeb: has("MeridianWeb", "open"),
      MeridianImport: has("MeridianImport", "pick"),
      MeridianNet: has("MeridianNet", "state")
    };
  }
  function netState() {
    try { if (W.MeridianNet && typeof MeridianNet.state === "function") return String(MeridianNet.state() || ""); } catch (e) { }
    return "";
  }
  function openRef(url) {
    var ok = false, i;
    for (i = 0; i < REFS.length; i++) if (REFS[i][1] === url) ok = true;
    if (!ok) return { ok: false, why: "That address is not one of the Lab references." };
    try {
      if (W.MeridianWeb && String(MeridianWeb.has()) === "1" && typeof MeridianWeb.open === "function") {
        var r = String(MeridianWeb.open(url) || "");
        return { ok: r === "ok", why: r === "ok" ? "" : r, url: url };
      }
    } catch (e) { return { ok: false, why: "", url: url }; }
    return { ok: false, why: "MeridianWeb is not available.", url: url };
  }
  function pickEvidence(sessionId) {
    if (!W.MeridianImport || typeof MeridianImport.pick !== "function") return { ok: false, why: "MeridianImport is not available." };
    var prev = W.__meridianImport;
    W.__meridianImport = function (text) {
      try { W.__meridianImport = prev; } catch (e) { }
      if (text == null) { if (ui) { ui.notice = "Nothing picked."; render(); } return; }
      var res = importEvidence(sessionId, String(text));
      if (ui) { ui.notice = res.ok ? "Evidence imported." : (res.why || "Import failed."); ui.pane = "tests"; render(); }
    };
    try { MeridianImport.pick(); } catch (e) { W.__meridianImport = prev; return { ok: false, why: String(e && e.message || e) }; }
    return { ok: true };
  }

  function sandboxLimits() {
    return {
      level: "A+B",
      backend: "termux",
      isolation: "Level A is a Lab folder under the Termux home. Level B is the existing MeridianWork termux job. This is not a VM, not a container, and not an OS security boundary. The Termux user can still reach whatever Termux can reach.",
      workdir: "The runner always sets RUN_COMMAND_WORKDIR to /data/data/com.termux/files/home. A Lab script then cds into .meridian/android-lab/<id>. The runner does not enforce that cd.",
      outputCap: RUNNER_CAP,
      stderr: "merged into text when stream is true (2>&1). There is no separate stderr field.",
      timeout: "WorkService has no job runtime timeout. A stream job waits 30s for Termux to connect. A Lab budget only requests cancel. Cancel is not proof the process stopped.",
      env: "The work contract has no environment allowlist. Lab does not forward environment values.",
      retry: "OFF unless the owner arms the existing retry control. Sandbox apply and reset never run from AUTOMATIC."
    };
  }
  function runnerMap() {
    return {
      source: "Work.java and WorkService.java on 300-foundation 2eb9ee3. The Lab broker still uses MeridianWork.start('termux'). An approved tool probe calls the page's existing jobOpen and does not add a queue. Repair goes through MeridianSandbox, not a second runner.",
      rows: [
        { capability: "Launch command/job", state: "EXISTS", detail: "start('termux', id, json) returns ok or empty. The job is async. The result is work.<app>, read here as tlm.work.<app>." },
        { capability: "Working directory", state: "PARTIAL", detail: "WORKDIR is the Termux home. JSON extras copied by Work.java are only url, body, headers, cmd, script, stream, and on. No per-job cwd." },
        { capability: "Job identity", state: "EXISTS", detail: "The caller supplies the id. Lab stores that id as runner_job_id." },
        { capability: "stdout/stderr", state: "PARTIAL", detail: "stream true merges both into text. Non-stream termux() has no live output and no pid." },
        { capability: "Exit status", state: "EXISTS", detail: "Result field code. A stream ends with exit N. code stays -1 when that marker is missing." },
        { capability: "Timeout", state: "PARTIAL", detail: "30s accept timeout if Termux never connects. No runtime cap in the runner." },
        { capability: "Cancel", state: "PARTIAL", detail: "cancel(id) returns ok or empty. Stream jobs keep a pid and Core sends kill -TERM. State becomes cancelled only after the stream ends and the pid was dropped. That acknowledgement is not confirmation by itself." },
        { capability: "Resource/output caps", state: "EXISTS", detail: "Stream text is kept to 40000 characters and marked [earlier output trimmed]." },
        { capability: "Cleanup", state: "MISSING", detail: "The runner has no workspace ownership. Lab reset is a separate confirmed task and only names one Lab folder." },
        { capability: "Permissions", state: "EXISTS", detail: "available() requires Core and com.meridian.permission.CORE. Termux RUN_COMMAND is Core's check. Lab does not call shell or elevation to grant it." },
        { capability: "Environment allowlist", state: "MISSING", detail: "No env extra exists on this contract." },
        { capability: "Fixer compatibility", state: "EXISTS", detail: "The console path is the same start call. Lab does not replace that page." }
      ]
    };
  }
  function wsIdOk(id) { return typeof id === "string" && /^w[a-z0-9]{8,24}$/.test(id); }
  function relPathOk(p) {
    if (typeof p !== "string" || !p || p.length > 180) return false;
    if (p.charAt(0) === "/" || p.charAt(0) === "." || p.indexOf("\\") >= 0 || p.indexOf("..") >= 0) return false;
    if (!/^[A-Za-z0-9._/-]+$/.test(p)) return false;
    if (p.indexOf("//") >= 0 || /\/\./.test(p)) return false;
    return true;
  }
  function quoteSh(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function newWsId() {
    seq += 1;
    var s = ("w" + now().toString(36) + seq.toString(36)).replace(/[^a-z0-9]/g, "");
    if (s.length < 9) s = (s + "00000000").slice(0, 9);
    return s.slice(0, 24);
  }
  function newJobId() {
    seq += 1;
    return ("lab" + now().toString(36) + seq.toString(36)).slice(0, 40);
  }
  function sandboxNote(session, kind, text) {
    if (!session.timeline) session.timeline = [];
    session.timeline.push({ at: now(), kind: kind, text: String(text).slice(0, 240) });
  }
  function wrapWorkspace(wsid, body, create) {
    var mk = create ? "mkdir -p \"$lab\" || exit 97\n" : "test -d \"$lab\" || { echo WORKSPACE_MISSING; exit 96; }\n";
    return "exec </dev/null\nset -u\ncd \"$HOME\" || exit 97\nlab=" + quoteSh(LAB_REL + "/" + wsid) + "\n" + mk
      + "cd \"$lab\" || exit 97\nhome=$(printf '%s' \"$HOME\")\ncase \"$PWD\" in \"$home/" + LAB_REL + "/" + wsid + "\") ;; *) echo WORKSPACE_INVALID; exit 96 ;; esac\n"
      + body + "\n";
  }
  function diffPaths(text) {
    var out = [], lines = String(text || "").split("\n"), i, m, raw;
    for (i = 0; i < lines.length; i++) {
      if (/^GIT binary patch/.test(lines[i]) || /^Binary files /.test(lines[i])) return { ok: false, why: "Binary diffs are refused." };
      m = /^diff --git a\/(\S+) b\/(\S+)$/.exec(lines[i]);
      if (m) { out.push(m[1], m[2]); continue; }
      m = /^(?:---|\+\+\+) (.+)$/.exec(lines[i]);
      if (!m) continue;
      raw = m[1];
      if (raw === "/dev/null") continue;
      if (raw.indexOf("a/") === 0 || raw.indexOf("b/") === 0) raw = raw.slice(2);
      else return { ok: false, why: "A diff path is not a relative a/ or b/ path." };
      out.push(raw);
    }
    if (!out.length) return { ok: false, why: "That is not a unified diff with file paths." };
    for (i = 0; i < out.length; i++) if (!relPathOk(out[i])) return { ok: false, why: "Diff path is outside the workspace: " + out[i] };
    return { ok: true, paths: out };
  }
  function buildApplyScript(diff) {
    var mark = "LAB_DIFF_END";
    if (!diff || diff.indexOf(mark) >= 0) return "";
    var paths = diffPaths(diff);
    if (!paths.ok) return "";
    return "command -v patch >/dev/null 2>&1 || { echo TOOL_NOT_FOUND; exit 127; }\n"
      + "cat > .lab-candidate.diff << '" + mark + "'\n" + diff.replace(/\s+$/, "") + "\n" + mark + "\n"
      + "patch --forward -p1 < .lab-candidate.diff\n";
  }
  function resetScript(wsid) {
    if (!wsIdOk(wsid)) return "";
    return "exec </dev/null\nset -u\ncd \"$HOME\" || exit 97\nroot=" + quoteSh(LAB_REL) + "\n"
      + "test -d \"$root\" || { echo WORKSPACE_MISSING; exit 96; }\ncd \"$root\" || exit 97\n"
      + "test -d " + quoteSh(wsid) + " || { echo WORKSPACE_MISSING; exit 96; }\n"
      + "rm -rf -- " + quoteSh(wsid) + "\n";
  }
  function taskBody(task, doc) {
    var type = task.type;
    if (type === "inspect") return { create: true, body: "printf '%s\\n' LAB_INSPECT\npwd\nuname -s -m\ncommand -v bash || true\ncommand -v patch || true\nfind . -maxdepth 2 -type f | sort | head -n 200\n" };
    if (type === "list") return { create: false, body: "ls -la\n" };
    if (type === "read") return { create: false, body: "test -f " + quoteSh(task.path) + " || { echo FILE_MISSING; exit 2; }\nhead -c 8000 " + quoteSh(task.path) + "\n" };
    if (type === "command") return { create: false, body: String(task.command || "") + "\n" };
    if (type === "apply") {
      var c = doc && task.candidate_id ? doc.candidates[task.candidate_id] : null;
      var script = c ? buildApplyScript(c.diff) : "";
      return script ? { create: false, body: script } : null;
    }
    if (type === "rerun") {
      var prev = doc && doc.runs ? doc.runs[task.run_id] : null;
      if (!prev || !prev.task || prev.task.type === "rerun" || prev.task.type === "reset") return null;
      return taskBody(prev.task, doc);
    }
    return null;
  }
  function buildTaskScript(task, wsid, doc) {
    if (!wsIdOk(wsid)) return { ok: false, why: "Workspace id is not a Lab id." };
    var part = taskBody(task, doc || load());
    if (!part) return { ok: false, why: "Task script could not be built." };
    var script = wrapWorkspace(wsid, part.body, part.create);
    if (task.type !== "apply" && blocked(script)) return { ok: false, why: blocked(script) };
    if (script.length > 12000) return { ok: false, why: "Task script is too long." };
    return { ok: true, script: script, create: !!part.create };
  }
  function validateTask(task) {
    var errors = [];
    if (!task || typeof task !== "object" || Array.isArray(task)) return { ok: false, errors: ["Task is not a record."] };
    var type = String(task.type || "");
    if (!TASK_TYPES[type]) errors.push("Unsupported task type.");
    if (type === "read" && !relPathOk(task.path)) errors.push("Read path is missing or not inside the workspace.");
    if (type === "command") {
      if (task.source === "ai") errors.push("An AI request cannot submit a free command.");
      var why = blocked(task.command);
      if (why) errors.push(why);
      if (task.acknowledge !== "NOT_ISOLATED") errors.push("A free command needs acknowledge NOT_ISOLATED. The runner does not confine it.");
    }
    if (type === "rerun" && !task.run_id) errors.push("Rerun needs a previous run id.");
    if (type === "apply" && !task.candidate_id) errors.push("Apply needs a candidate id.");
    if (task.timeoutSec != null) {
      var n = Number(task.timeoutSec);
      if (!isFinite(n) || n < 1 || n > 600 || Math.floor(n) !== n) errors.push("timeoutSec must be an integer from 1 to 600, or omitted.");
    }
    return { ok: errors.length === 0, errors: errors };
  }
  function workspaceBusy(doc, wsid) {
    return Object.keys(doc.runs || {}).some(function (id) {
      var r = doc.runs[id];
      return r && r.project_id === wsid && (r.state === "RUNNING" || r.state === "WAITING" || r.state === "CANCELLING");
    });
  }
  function checkItem(id, status, text, code) {
    return { id: id, status: status, text: text, code: code || "" };
  }
  function preflight(sessionId, task) {
    var doc = load();
    var checks = [];
    var s = doc.sessions[sessionId];
    if (!s) checks.push(checkItem("session", "FAIL", "No such session.", "VALIDATION_ERROR"));
    else checks.push(checkItem("session", "PASS", "Session " + s.id + " is present."));
    if (s && s.mode !== "HOST") checks.push(checkItem("mode", "FAIL", s.mode + " does not dispatch a Termux job. There is no fallback.", "TASK_UNSUPPORTED"));
    else if (s) checks.push(checkItem("mode", "PASS", "HOST uses the Termux runner. This is not a virtual Android or device proof."));
    var gate = controlGate(doc.controls, "jobs", task && task.type);
    if (!gate.ok) checks.push(checkItem("control", "FAIL", gate.why, "PREFLIGHT_FAILED"));
    else checks.push(checkItem("control", "PASS", "jobs is " + gate.mode + "."));
    if (gate.ok && gate.mode === "AUTOMATIC") {
      if (!task || !READONLY_TASKS[task.type]) checks.push(checkItem("automatic", "FAIL", "AUTOMATIC sandbox runs may only inspect, list, or read.", "PREFLIGHT_FAILED"));
      else checks.push(checkItem("automatic", "PASS", "Read-only task is inside the armed scope."));
    } else checks.push(checkItem("automatic", "SKIPPED", "Not an automatic run."));
    var ws = s && s.workspace_id ? doc.workspaces[s.workspace_id] : null;
    if (!s || !s.workspace_id || !ws) checks.push(checkItem("workspace", "FAIL", "No Lab workspace is associated with this session.", "WORKSPACE_MISSING"));
    else if (!wsIdOk(ws.id)) checks.push(checkItem("workspace", "FAIL", "Workspace id failed validation.", "WORKSPACE_INVALID"));
    else if (ws.state === "LOCKED") checks.push(checkItem("workspace", "FAIL", "Workspace is locked.", "WORKSPACE_INVALID"));
    else checks.push(checkItem("workspace", "PASS", "Workspace " + ws.id + " is " + ws.state + "."));
    if (ws && workspaceBusy(doc, ws.id)) checks.push(checkItem("lock", "FAIL", "This workspace already has a run that is not finished.", "PREFLIGHT_FAILED"));
    else checks.push(checkItem("lock", "PASS", "No conflicting run on this workspace."));
    var valid = validateTask(task);
    if (!valid.ok) checks.push(checkItem("task", "FAIL", valid.errors.join(" "), "VALIDATION_ERROR"));
    else checks.push(checkItem("task", "PASS", "Task " + task.type + " passed the same checks used for a typed task."));
    if (!workUp()) checks.push(checkItem("runner", "FAIL", "MeridianWork is not available.", "RUNNER_UNAVAILABLE"));
    else checks.push(checkItem("runner", "PASS", "MeridianWork.available is 1. Termux itself is not proven until the job returns."));
    checks.push(checkItem("termux", "WARN", "Core reports permission only after start. A refusal looks like Termux did not take the job.", "TERMUX_UNAVAILABLE"));
    if (task && task.timeoutSec) checks.push(checkItem("timeout", "WARN", "The runner has no runtime timeout. This budget only requests cancel.", "TIMEOUT"));
    else checks.push(checkItem("timeout", "SKIPPED", "No Lab budget. The runner will not stop the job on its own."));
    checks.push(checkItem("tools", "UNKNOWN", "Tool presence is not known until the job runs."));
    if (s) {
      var profile = getProfile(s.profile_id, s.profile_revision);
      if (profile && isStale(profile) && !s.allow_stale) checks.push(checkItem("profile", "FAIL", "Profile is stale.", "PREFLIGHT_FAILED"));
      else if (profile && isStale(profile)) checks.push(checkItem("profile", "WARN", "Profile is stale and the session allowed it."));
      else checks.push(checkItem("profile", "PASS", profile ? "Profile revision is stored." : "Profile revision is no longer stored."));
    }
    var failed = checks.some(function (c) { return c.status === "FAIL"; });
    return { ok: !failed, checks: checks, code: failed ? (checks.filter(function (c) { return c.status === "FAIL"; })[0].code || "PREFLIGHT_FAILED") : "" };
  }
  function createWorkspace(sessionId, name) {
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session.", code: "VALIDATION_ERROR" };
    var id = newWsId();
    var rec = {
      schema: 1, id: id, session_id: s.id, name: String(name || "Workspace").slice(0, 80),
      root_ref: "lab:" + id, state: "MISSING", at: now(), updated: now(),
      ownership: "lab", version: 1, cleanup: true, inventory_fp: "",
      note: "Folder is not created until an inspect run. root_ref is not a proof of confinement."
    };
    load().workspaces[id] = rec;
    s.workspace_id = id;
    s.sandbox_state = "READY";
    sandboxNote(s, "workspace", "Workspace " + id + " associated. Files are MISSING until inspect. Isolation is Level A+B, not a VM.");
    commit();
    return { ok: true, workspace: clone(rec) };
  }
  function listWorkspaces() {
    return Object.keys(load().workspaces).map(function (id) { return clone(load().workspaces[id]); });
  }
  function terminalVerdict(data, expect, output) {
    var judged = judgeWork(data, expect);
    var failure = "";
    var text = String((data && data.text) || "");
    var err = String((data && data.err) || "");
    if (/Termux did not take the job|Termux did not start the job/.test(err + text)) failure = "TERMUX_UNAVAILABLE";
    else if (/WORKSPACE_MISSING/.test(text)) failure = "WORKSPACE_MISSING";
    else if (/WORKSPACE_INVALID/.test(text)) failure = "WORKSPACE_INVALID";
    else if (/TOOL_NOT_FOUND|command not found|not found/.test(text) && data && data.state === "done" && Number(data.code) !== 0) failure = "TOOL_NOT_FOUND";
    else if (/\[earlier output trimmed\]/.test(text)) failure = "OUTPUT_LIMIT_REACHED";
    else if (data && data.state === "cancelled") failure = "CANCELLED";
    else if (data && data.state === "error" && !text) failure = "JOB_START_FAILED";
    if (failure === "OUTPUT_LIMIT_REACHED") judged.limitations += " Runner output was trimmed at " + RUNNER_CAP + " characters.";
    judged.output = redactString(output || text).slice(-OUT_KEEP);
    return { judged: judged, failure: failure, truncated: text.length > OUT_KEEP || /\[earlier output trimmed\]/.test(text) };
  }
  function rememberRun(s, run) {
    load().runs[run.run_id] = run;
    if (!s.results) s.results = [];
    pushResult(s, {
      id: run.run_id, verdict: run.verdict, provenance: run.provenance || "HOST_TESTED",
      limitations: run.limitations, at: run.started_at, text: run.failure || ""
    });
  }
  function startRun(sessionId, task) {
    task = clone(task || {});
    if (task && task.type) task.type = String(task.type);
    var pre = preflight(sessionId, task);
    var doc = load();
    var s = doc.sessions[sessionId];
    if (!s) return { ok: false, why: "No such session.", code: "VALIDATION_ERROR", checks: pre.checks };
    if (!pre.ok) {
      sandboxNote(s, "preflight", "Preflight refused a " + (task && task.type || "task") + ". Nothing was started.");
      commit();
      return { ok: false, why: "Preflight failed.", code: pre.code || "PREFLIGHT_FAILED", checks: pre.checks, verdict: "SKIPPED" };
    }
    var ws = doc.workspaces[s.workspace_id];
    var built = buildTaskScript(task, ws.id, doc);
    if (!built.ok) {
      sandboxNote(s, "preflight", built.why);
      commit();
      return { ok: false, why: built.why, code: "VALIDATION_ERROR", checks: pre.checks, verdict: "SKIPPED" };
    }
    var run = {
      schema: 1, run_id: newJobId(), lab_session_id: s.id, project_id: ws.id,
      profile_id: s.profile_id, profile_revision: s.profile_revision,
      scenario_id: s.scenario_id || "", scenario_version: s.scenario_version || 0,
      execution_mode: "HOST", backend_id: "termux", runner_job_id: "",
      task: { type: task.type, path: task.path || "", expect: task.expect === "exit0" ? "exit0" : "", timeoutSec: task.timeoutSec || 0, source: task.source || "user", candidate_id: task.candidate_id || "", run_id: task.run_id || "" },
      script_fp: sha256Hex(built.script), isolation: sandboxLimits().isolation,
      preflight: pre.checks, started_at: now(), ended_at: 0, duration_ms: 0,
      state: "WAITING", exit_code: null, verdict: "UNKNOWN", provenance: "HOST_TESTED",
      output: "", truncated: false, cancel: { requested: false, confirmed: false },
      limitations: "Submitted. No verdict until the work port has a result. HOST_TESTED is not device proof.",
      ai: null, failure: "", at: now()
    };
    run.runner_job_id = run.run_id;
    var started = dispatchTermux(run.run_id, built.script, function () { refreshRun(run.run_id); if (ui) render(); });
    if (started !== "ok") {
      run.state = "FAILED";
      run.failure = workUp() ? "JOB_START_FAILED" : "RUNNER_UNAVAILABLE";
      run.verdict = "UNKNOWN";
      run.ended_at = now();
      run.limitations = "Meridian Core did not take the job. Not a PASS.";
      run.provenance = "HOST_TESTED";
      s.sandbox_state = "FAILED";
      rememberRun(s, run);
      sandboxNote(s, "run", run.failure + " for " + run.run_id + ".");
      commit();
      return { ok: false, why: run.limitations, code: run.failure, run: clone(run), checks: pre.checks, verdict: "UNKNOWN" };
    }
    s.status = "RUNNING";
    s.sandbox_state = "WAITING";
    if (ws.state === "MISSING" && task.type === "inspect") ws.state = "MISSING";
    ws.updated = now();
    rememberRun(s, run);
    sandboxNote(s, "run", "Run " + run.run_id + " submitted through MeridianWork termux stream. Not a percentage and not a device test.");
    commit();
    return { ok: true, run: clone(run), checks: pre.checks, verdict: "UNKNOWN", limitations: run.limitations };
  }
  function applyRefresh(run, data) {
    var s = load().sessions[run.lab_session_id];
    var ws = load().workspaces[run.project_id];
    var text = data && data.text ? String(data.text) : "";
    var out = terminalVerdict(data, run.task.expect, text);
    run.output = out.judged.output || "";
    run.truncated = out.truncated;
    run.exit_code = data && data.code != null ? data.code : null;
    run.duration_ms = data && data.ms ? data.ms : (data && data.state && data.state !== "running" ? now() - run.started_at : 0);
    if (!data) {
      run.state = "WAITING";
      run.verdict = "UNKNOWN";
      run.failure = (now() - run.started_at) > 15000 ? "STATE_UNKNOWN" : "";
      run.limitations = run.failure === "STATE_UNKNOWN" ? "No work record after waiting. The job may still be running, or Core never published it. Not a PASS." : "No work record yet. The job may still be starting. Not a PASS.";
      if (s) s.sandbox_state = "WAITING";
      return;
    }
    if (data.state === "running" || !data.state) {
      if (run.task.timeoutSec && (now() - run.started_at) > run.task.timeoutSec * 1000) {
        var ack = "";
        try { if (W.MeridianWork && MeridianWork.cancel) ack = String(MeridianWork.cancel(run.run_id) || ""); } catch (e) { ack = ""; }
        run.cancel = { requested: true, confirmed: false, ack: ack === "ok" };
        run.state = "CANCELLING";
        run.failure = ack === "ok" ? "TIMEOUT" : "CANCEL_UNCONFIRMED";
        run.verdict = "INCONCLUSIVE";
        run.limitations = "Lab budget elapsed. Cancel was " + (ack === "ok" ? "requested" : "not accepted") + ". The runner has no timeout, so the process may still be running.";
        if (s) s.sandbox_state = "CANCELLING";
        return;
      }
      run.state = "RUNNING";
      run.verdict = "UNKNOWN";
      run.failure = "";
      run.limitations = "Running. No percentage is available for this job.";
      if (s) { s.status = "RUNNING"; s.sandbox_state = "RUNNING"; }
      return;
    }
    run.ended_at = now();
    run.verdict = out.judged.verdict;
    run.provenance = "HOST_TESTED";
    run.limitations = out.judged.limitations;
    run.failure = out.failure;
    if (data.state === "cancelled" || (run.cancel.requested && data.state === "cancelled")) {
      run.state = "CANCELLED";
      run.cancel.confirmed = data.state === "cancelled";
      run.failure = "CANCELLED";
      if (s) s.sandbox_state = "CANCELLED";
    } else if (run.cancel.requested && data.state !== "cancelled") {
      run.cancel.confirmed = false;
      run.failure = "CANCEL_UNCONFIRMED";
      run.state = data.state === "done" || data.state === "error" ? "COMPLETED" : "CANCELLING";
      run.limitations += " Cancel was requested. The recorded state is " + data.state + ", so termination is not confirmed.";
      if (s) s.sandbox_state = run.state === "CANCELLING" ? "CANCELLING" : "REVIEW_REQUIRED";
    } else if (data.state === "error" && !text) {
      run.state = "FAILED";
      if (s) s.sandbox_state = "FAILED";
    } else if (run.verdict === "FAIL" || run.verdict === "INCONCLUSIVE" || run.verdict === "UNKNOWN") {
      run.state = "REVIEW_REQUIRED";
      if (s) s.sandbox_state = "REVIEW_REQUIRED";
    } else {
      run.state = "COMPLETED";
      if (s) s.sandbox_state = "COMPLETED";
    }
    if (ws && run.task.type === "inspect" && data.state === "done" && Number(data.code) === 0) {
      ws.state = "READY";
      ws.inventory_fp = sha256Hex(redactString(text).slice(-OUT_KEEP));
      ws.updated = now();
    } else if (ws && data.state === "error") {
      ws.state = ws.state === "READY" ? "READY" : "ERROR";
      ws.updated = now();
    }
    if (s && data.state !== "running") {
      pushResult(s, { id: run.run_id, verdict: run.verdict, provenance: "HOST_TESTED", limitations: run.limitations, at: now(), text: run.failure });
      finishOutcome(s, "HOST_TESTED");
      sandboxNote(s, "run", run.run_id + " " + run.state + " " + run.verdict + " HOST_TESTED" + (run.failure ? " " + run.failure : "") + ".");
    }
  }
  function refreshRun(runId) {
    var run = load().runs[runId];
    if (!run) return { ok: false, why: "No such run.", code: "VALIDATION_ERROR" };
    if (run.state === "FAILED" && run.failure === "JOB_START_FAILED") return { ok: true, run: clone(run), pending: false };
    var env = readWork(run.runner_job_id || run.run_id);
    applyRefresh(run, env && env.data ? env.data : null);
    noteApplied(run);
    commit();
    return { ok: true, run: clone(run), pending: run.state === "RUNNING" || run.state === "WAITING" || run.state === "CANCELLING", code: run.failure || "" };
  }
  function cancelRun(sessionId, runId) {
    var doc = load(), run = doc.runs[runId];
    if (!doc.sessions[sessionId]) return { ok: false, why: "No such Lab session." };
    if (!run || String(run.lab_session_id || "") !== String(sessionId)) return { ok: false, why: "This run does not belong to the selected Lab session." };
    if (run.state === "CANCELLING" && run.cancel && run.cancel.ack) return { ok: false, why: "The cancel was already accepted; wait for Core to confirm the end.", code: "CANCEL_PENDING", run: clone(run) };
    if (run.state !== "RUNNING" && run.state !== "WAITING" && run.state !== "CANCELLING") {
      return { ok: false, why: "This run is already " + run.state + ".", code: "STATE_UNKNOWN", run: clone(run) };
    }
    var ack = "";
    try { if (W.MeridianWork && typeof MeridianWork.cancel === "function") ack = String(MeridianWork.cancel(run.run_id) || ""); } catch (e) { ack = ""; }
    run.cancel = { requested: true, confirmed: false, ack: ack === "ok" };
    run.state = "CANCELLING";
    run.failure = ack === "ok" ? "" : "CANCEL_UNCONFIRMED";
    run.limitations = ack === "ok" ? "Cancel was accepted by Core. Termination is confirmed only when the work record says cancelled." : "MeridianWork.cancel returned empty. The job may still be running.";
    var s = load().sessions[run.lab_session_id];
    if (s) { s.sandbox_state = "CANCELLING"; sandboxNote(s, "cancel", run.limitations); }
    commit();
    return { ok: ack === "ok", why: run.limitations, code: ack === "ok" ? "" : "CANCEL_UNCONFIRMED", run: clone(run) };
  }
  function rerun(runId) {
    var prev = load().runs[runId];
    if (!prev) return { ok: false, why: "No such run." };
    var task = clone(prev.task);
    task.type = prev.task.type === "rerun" ? "rerun" : prev.task.type;
    if (task.type !== "rerun") {
      task.source = "user";
    }
    task.run_id = prev.run_id;
    if (task.type === "command") task.acknowledge = "NOT_ISOLATED";
    var launched = startRun(prev.lab_session_id, task.type === "command" || task.type === "inspect" || task.type === "list" || task.type === "read" || task.type === "apply" ? task : { type: "rerun", run_id: prev.run_id, source: "user", expect: prev.task.expect, timeoutSec: prev.task.timeoutSec || 0 });
    return launched;
  }
  function listRuns(sessionId) {
    return Object.keys(load().runs).map(function (id) { return load().runs[id]; }).filter(function (r) {
      return !sessionId || r.lab_session_id === sessionId;
    }).sort(function (a, b) { return (b.started_at || 0) - (a.started_at || 0); }).map(clone);
  }
  function compareRuns(a, b) {
    var A = load().runs[a], B = load().runs[b];
    if (!A || !B) return { ok: false, why: "Both runs must exist." };
    var warnings = [];
    if (!A.task || !B.task || A.task.type !== B.task.type) warnings.push("Task type differs. Do not treat the results as the same test.");
    if (A.script_fp !== B.script_fp) warnings.push("Script fingerprint differs.");
    if (A.profile_id !== B.profile_id || A.profile_revision !== B.profile_revision) warnings.push("Profile revision differs.");
    if (A.backend_id !== B.backend_id || A.execution_mode !== B.execution_mode) warnings.push("Backend or execution mode differs.");
    if ((A.task && A.task.expect) !== (B.task && B.task.expect)) warnings.push("Acceptance criterion differs.");
    return {
      ok: true, equivalent: warnings.length === 0, warnings: warnings,
      a: { id: A.run_id, verdict: A.verdict, provenance: A.provenance, exit: A.exit_code, state: A.state },
      b: { id: B.run_id, verdict: B.verdict, provenance: B.provenance, exit: B.exit_code, state: B.state }
    };
  }
  function interpretRun(runId, save) {
    var run = load().runs[runId];
    if (!run) return { ok: false, why: "No such run." };
    var s = load().sessions[run.lab_session_id];
    if (s) {
      s.sandbox_turns = (s.sandbox_turns || 0) + 1;
      if (s.sandbox_turns > 4) {
        commit();
        return { ok: false, why: "Sandbox helper budget is 4 interpretations for this session.", code: "PREFLIGHT_FAILED", stopped: "budget" };
      }
    }
    var note = classifyLog(run.output || "");
    var hyp = {
      summary: note.limitations,
      evidence: [run.run_id],
      contradicting: run.verdict === "PASS" && note.verdict === "WARN" ? ["The acceptance criterion passed. Warning-like words in the log do not change that raw result."] : [],
      confidence: "low",
      next: run.failure === "TOOL_NOT_FOUND" ? "Check the tool on the host, then rerun. Do not relabel this as a device failure." : "Compare with another run of the same task, or inspect the workspace."
    };
    var rec = { provenance: "INFERRED", altersEvidence: false, verdict: run.verdict, hypothesis: hyp, note: "Confidence is not a verdict. The raw result was not changed." };
    if (save && s) {
      run.ai = rec;
      sandboxNote(s, "ai", "Interpretation stored separately from the raw " + run.verdict + ".");
      commit();
    }
    return { ok: true, interpretation: rec };
  }
  function planTask(text) {
    var raw = String(text || "").trim();
    var gate = controlGate(load().controls, "ai", "retrieve");
    if (!gate.ok) return { ok: false, why: gate.why, code: "PREFLIGHT_FAILED", executes: false };
    if (/^inspect$/.test(raw)) return { ok: true, executes: false, task: { type: "inspect", source: "ai" } };
    if (/^list$/.test(raw)) return { ok: true, executes: false, task: { type: "list", source: "ai" } };
    var m = /^read ([A-Za-z0-9._/-]+)$/.exec(raw);
    if (m) {
      if (!relPathOk(m[1])) return { ok: false, why: "That path is outside a Lab workspace.", code: "VALIDATION_ERROR", executes: false };
      return { ok: true, executes: false, task: { type: "read", path: m[1], source: "ai" } };
    }
    return { ok: false, why: "The helper only plans inspect, list, or read <file>. It does not turn prose into a shell command.", code: "VALIDATION_ERROR", executes: false };
  }
  function proposeCandidate(sessionId, diff) {
    var s = load().sessions[sessionId];
    if (!s) return { ok: false, why: "No such session." };
    var parsed = diffPaths(diff);
    if (!parsed.ok) return { ok: false, why: parsed.why, code: "VALIDATION_ERROR" };
    if (String(diff).length > 8000) return { ok: false, why: "Diff is longer than 8000 characters." };
    var ws = s.workspace_id ? load().workspaces[s.workspace_id] : null;
    var rec = {
      schema: 1, id: idOf("c"), session_id: s.id, at: now(), status: "PENDING", applied: false,
      diff: String(diff), paths: parsed.paths, fp: sha256Hex(String(diff)),
      base_fp: ws && ws.inventory_fp || "", scope: "workspace",
      limitations: "Candidate only. Not applied. Not a Fixer call. Success is not implied."
    };
    load().candidates[rec.id] = rec;
    sandboxNote(s, "candidate", "Candidate " + rec.id + " stored. Source was not changed.");
    commit();
    return { ok: true, candidate: clone(rec) };
  }
  function approveCandidate(id) {
    var c = load().candidates[id];
    if (!c) return { ok: false, why: "No such candidate." };
    if (c.applied) return { ok: false, why: "Already applied. It is not approved again." };
    c.status = "APPROVED";
    c.approved_at = now();
    var s = load().sessions[c.session_id];
    if (s) sandboxNote(s, "candidate", "Candidate " + id + " approved. It is still not applied.");
    commit();
    return { ok: true, candidate: clone(c) };
  }
  function applyCandidate(id) {
    var c = load().candidates[id];
    if (!c) return { ok: false, why: "No such candidate." };
    if (c.status !== "APPROVED") return { ok: false, why: "Approve the candidate first. AUTOMATIC cannot apply it.", code: "PREFLIGHT_FAILED" };
    if (c.applied) return { ok: false, why: "Already applied." };
    var s = load().sessions[c.session_id];
    if (!s) return { ok: false, why: "Session is gone." };
    var ws = s.workspace_id ? load().workspaces[s.workspace_id] : null;
    if (!ws || !ws.inventory_fp || !c.base_fp || c.base_fp !== ws.inventory_fp) return { ok: false, why: "Inspect the workspace after the candidate was written. A missing or changed inventory refuses the apply.", code: "VALIDATION_ERROR" };
    if (load().controls.jobs === "AUTOMATIC") return { ok: false, why: "Applying a candidate is not an automatic action.", code: "PREFLIGHT_FAILED" };
    var script = buildApplyScript(c.diff);
    if (!script) return { ok: false, why: "Candidate diff is no longer valid.", code: "VALIDATION_ERROR" };
    var task = { type: "apply", candidate_id: c.id, source: "user", expect: "exit0" };
    var started = startRun(c.session_id, task);
    if (started.ok) {
      c.applied = false;
      c.apply_run = started.run.run_id;
      c.status = "APPLYING";
      commit();
    }
    return started;
  }
  function noteApplied(run) {
    if (!run || !run.task || run.task.type !== "apply" || !run.task.candidate_id) return;
    var c = load().candidates[run.task.candidate_id];
    if (!c) return;
    if (run.state === "COMPLETED" && run.verdict === "PASS") {
      c.applied = true;
      c.status = "APPLIED";
      c.limitations = "Patch exited 0. That is not a fix. Verification is a later run.";
    } else if (run.state !== "RUNNING" && run.state !== "WAITING" && run.state !== "CANCELLING") {
      c.applied = false;
      c.status = "APPROVED";
      c.limitations = "Apply did not pass. Workspace may be partially changed. Not labeled FIXED.";
    }
  }
  function previewCleanup(wsid) {
    var ws = load().workspaces[wsid];
    if (!ws) return { ok: false, why: "No such workspace.", code: "WORKSPACE_MISSING" };
    return {
      ok: true, deletes: false,
      owned: ["lab:" + ws.id],
      outside: "Nothing outside this Lab id is named.",
      evidence: "Session runs and evidence records are not part of this preview.",
      files: ws.inventory_fp ? "Last inspect fingerprint " + ws.inventory_fp : "No file inventory yet. Reset would still only target this folder if you confirm later.",
      limitation: "This does not undo packages, network changes, or other side effects."
    };
  }
  function resetWorkspace(wsid, confirm) {
    if (load().controls.jobs !== "MANUAL") return { ok: false, why: "Reset runs only while jobs is MANUAL.", code: "PREFLIGHT_FAILED" };
    var ws = load().workspaces[wsid];
    if (!ws) return { ok: false, why: "No such workspace.", code: "WORKSPACE_MISSING" };
    if (confirm !== "RESET " + wsid) return { ok: false, why: "Confirmation must be RESET followed by the workspace id. Nothing was deleted.", code: "VALIDATION_ERROR" };
    if (workspaceBusy(load(), wsid)) return { ok: false, why: "A run is still open on this workspace.", code: "PREFLIGHT_FAILED" };
    var script = resetScript(wsid);
    if (!script || !workUp()) return { ok: false, why: workUp() ? "Reset script was refused." : "MeridianWork is not available.", code: workUp() ? "VALIDATION_ERROR" : "RUNNER_UNAVAILABLE" };
    var s = load().sessions[ws.session_id];
    if (!s || s.mode !== "HOST") return { ok: false, why: "Reset is a HOST task.", code: "TASK_UNSUPPORTED" };
    var run = {
      schema: 1, run_id: newJobId(), lab_session_id: s.id, project_id: ws.id,
      profile_id: s.profile_id, profile_revision: s.profile_revision,
      scenario_id: "", scenario_version: 0, execution_mode: "HOST", backend_id: "termux",
      task: { type: "reset", path: "", expect: "exit0", timeoutSec: 60, source: "user", candidate_id: "", run_id: "" },
      script_fp: sha256Hex(script), isolation: sandboxLimits().isolation, preflight: [],
      started_at: now(), ended_at: 0, state: "WAITING", exit_code: null, verdict: "UNKNOWN", provenance: "HOST_TESTED",
      output: "", truncated: false, cancel: { requested: false, confirmed: false },
      limitations: "Reset requested for one Lab folder. Evidence records are kept. Not a system rollback.",
      ai: null, failure: "", at: now()
    };
    run.runner_job_id = run.run_id;
    var started = dispatchTermux(run.run_id, script, function () { refreshRun(run.run_id); if (ui) render(); });
    if (started !== "ok") return { ok: false, why: "Reset job was not accepted. Nothing was confirmed deleted.", code: "JOB_START_FAILED" };
    ws.state = "MISSING";
    ws.inventory_fp = "";
    ws.updated = now();
    rememberRun(s, run);
    s.sandbox_state = "WAITING";
    sandboxNote(s, "reset", "Reset job " + run.run_id + " targets only " + wsid + ". Session evidence was kept.");
    commit();
    return { ok: true, run: clone(run), preview: previewCleanup(wsid) };
  }
  function takeSnapshot(wsid) {
    var ws = load().workspaces[wsid];
    if (!ws) return { ok: false, why: "No such workspace." };
    var runs = listRuns().filter(function (r) { return r.project_id === wsid && r.task && r.task.type === "inspect" && r.output; });
    var latest = runs[0];
    var inventory = latest ? latest.output : "";
    var rec = {
      schema: 1, id: idOf("snap"), workspace_id: wsid, at: now(),
      inventory: inventory, fp: sha256Hex(inventory),
      kind: "file-level",
      limitations: inventory ? "File names from the last inspect, not a VM or system snapshot, and not a rollback of side effects." : "No inspect output is stored, so this snapshot has no file list."
    };
    load().snapshots[rec.id] = rec;
    commit();
    return { ok: true, snapshot: clone(rec) };
  }
  function runsFor(sessionId) { return listRuns(sessionId); }
  function flash() { return { ok: false, why: "Flashing is refused." }; }

  var E_NEXT = {
    NEW: ["CONTEXT_READY", "ARCHIVED"],
    CONTEXT_READY: ["PLAN_READY", "ARCHIVED"],
    PLAN_READY: ["ACTIVE", "CONTEXT_READY", "ARCHIVED"],
    ACTIVE: ["REVIEW", "PLAN_READY"],
    REVIEW: ["ACTIVE", "VERIFIED", "INCONCLUSIVE", "FAILED", "ARCHIVED"],
    VERIFIED: ["ARCHIVED"],
    INCONCLUSIVE: ["PLAN_READY", "ARCHIVED"],
    FAILED: ["REVIEW", "ARCHIVED"],
    ARCHIVED: []
  };
  function resourcePolicy() {
    return {
      maxJobs: { value: 1, enforcement: "enforced-per-workspace", note: "One open run per Lab workspace. The runner itself is Core's queue, not a second one." },
      timeout: { value: "advisory", enforcement: "advisory", note: "WorkService has no runtime timeout. A budget only requests cancel." },
      outputBytes: { value: RUNNER_CAP, enforcement: "enforced-by-runner" },
      memory: { value: null, enforcement: "not-supported" },
      cpu: { value: null, enforcement: "not-supported" },
      retry: { value: "off", enforcement: "enforced", note: "The Engine does not retry. The older jobs control is separate and still defaults to OFF." }
    };
  }
  function registry() {
    return [
      { name: "MeridianWork termux", cls: "REUSE", gate: "GREEN", offline: true, note: "Existing Core runner. Lab only brokers it." },
      { name: "Deterministic profile model", cls: "REUSE", gate: "GREEN", offline: true, note: "Labeled SIMULATED. Not hardware." },
      { name: "Core knowledge retrieval", cls: "REUSE", gate: "GREEN", offline: true, note: "The Knowledge engine's one search (knowledge.find). No network." },
      { name: "Cuttlefish", cls: "REFERENCE/REIMPLEMENT", gate: "YELLOW", offline: false, note: "URL is metadata. Not a backend in this tree." },
      { name: "Forge build pipeline", cls: "REUSE", gate: "ORANGE", offline: true, note: "No stable script contract. Handoff package only. BUILD_VERIFIED is not claimed." },
      { name: "Fixer page runner", cls: "REJECT", gate: "RED", offline: true, note: "jobOpen is page-private. Not called. MeridianDiag.fixCase is a separate, approval-gated call and does not write files." },
      { name: "Cloud model API", cls: "REJECT", gate: "RED", offline: false, note: "Runtime network is forbidden. MeridianCloud is not called." }
    ];
  }
  function ownership() {
    return [
      { layer: "L03 L24", owner: "Knowledge engine", state: "EXISTS", engine: "One search for the family (knowledge.find). An offer is UNVERIFIED. No promotion." },
      { layer: "L07-L10", owner: "Diagnose / local checks", state: "PARTIAL", engine: "Local ranking and information gain. MeridianDoctor.diagnose is not called." },
      { layer: "L16 L17", owner: "MeridianWork termux", state: "EXISTS", engine: "Broker approved read-only work. The tool adapter does not call start." },
      { layer: "L18", owner: "Forge", state: "PARTIAL", engine: "build.program only after this operation's approval. Not BUILD_VERIFIED." },
      { layer: "L19", owner: "Debugger / Repro", state: "PARTIAL", engine: "Debugger: open only after approval. Repro: capture after approval; replay, recheck, minimize, prove, evidence and export from the Repro pane through MeridianRepro (Repro's rules and results). remove is not called." },
      { layer: "L20", owner: "Fixer", state: "PARTIAL", engine: "MeridianDiag.fixCase after approval. The text is not written." },
      { layer: "L21", owner: "Local rules", state: "EXISTS", engine: "Council notes do not execute. No cloud agent." }
    ];
  }
  function caseEvent(c, kind, text) {
    c.events.push({ at: now(), kind: kind, text: String(text).slice(0, 240) });
    c.updated = now();
  }
  function getCase(id) { return load().cases[id] || null; }
  function openCase(fields) {
    fields = fields || {};
    var c = {
      schema: 1, schemaVersion: 1, sessionId: idOf("eng"), at: now(), updated: now(),
      title: String(fields.title || "Engineering case").slice(0, 120),
      projectId: "", tags: [], deviceProfileId: "", deviceRevision: 0,
      buildProfileId: "", toolchainProfileId: "", mode: "inspect", status: "NEW", stage: "intake",
      scope: "read-only", labSessionId: "", sessionWorkspaceRef: "",
      mission: null, plan: null, hypotheses: [], observations: [], tests: [], decisions: [],
      events: [], rules: [], approvals: [], knowledgeRefs: [],
      resourcePolicy: resourcePolicy(), privacy: "redact", history: []
    };
    caseEvent(c, "open", "Case opened. No command has been sent.");
    load().cases[c.sessionId] = c;
    commit();
    return { ok: true, case: clone(c) };
  }
  function listCases() {
    return Object.keys(load().cases).map(function (id) { return clone(load().cases[id]); }).sort(function (a, b) { return b.at - a.at; });
  }
  function judgeCase(c) {
    var tests = (c && c.tests) || [];
    if (!tests.some(function (t) { return t.status && t.status !== "NOT_RUN"; })) return { recommendation: "INCONCLUSIVE", why: "No check has a recorded result." };
    if (tests.some(function (t) { return t.status === "FAIL"; }) && !tests.some(function (t) { return t.modeLabel === "RECHECKED" && t.status === "PASS"; })) {
      return { recommendation: "FAILED", why: "A check failed and no separate recheck passed." };
    }
    var hostOrDevice = tests.some(function (t) { return t.modeLabel === "HOST_EXECUTED" || t.modeLabel === "DEVICE_OBSERVED" || t.modeLabel === "BUILD_VERIFIED"; });
    var recheck = tests.filter(function (t) { return t.modeLabel === "RECHECKED" && t.status === "PASS"; });
    if (!hostOrDevice && !recheck.length) return { recommendation: "INCONCLUSIVE", why: "Inspection and simulation cannot verify the case." };
    if (recheck.length) {
      var self = recheck.some(function (t) { return tests.some(function (o) { return o !== t && o.runId && o.runId === t.runId; }); });
      if (self) return { recommendation: "INCONCLUSIVE", why: "The recheck uses the same run as another check. The proposer cannot be the only verifier." };
      return { recommendation: "VERIFIED", why: "A separate recheck passed its own criterion. That is not a device claim unless the recheck's mode says so." };
    }
    return { recommendation: "INCONCLUSIVE", why: "A host or device observation is recorded, but nothing rechecked it." };
  }
  function transitionCase(id, to, why, opts) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", code: "STATE_UNKNOWN" };
    opts = opts || {};
    var from = c.status;
    if (!E_NEXT[from]) return { ok: false, why: "Status " + from + " is not a known state.", code: "STATE_UNKNOWN" };
    var allowed = from === "VERIFIED" && to === "ACTIVE" && opts.scope === "new-investigation";
    if (!allowed && E_NEXT[from].indexOf(to) < 0) return { ok: false, why: from + " cannot move to " + to + ".", code: "VALIDATION_ERROR" };
    if (to === "CONTEXT_READY" && (!c.projectId || !c.deviceProfileId)) return { ok: false, why: "Context needs a project id and a device profile.", code: "VALIDATION_ERROR" };
    if (to === "PLAN_READY" && (!c.plan || !c.plan.steps || !c.plan.steps.length)) return { ok: false, why: "A plan with steps is required.", code: "VALIDATION_ERROR" };
    if (to === "ACTIVE" && from !== "VERIFIED" && !(c.tests || []).some(function (t) { return t.approved && t.status === "NOT_RUN"; })) return { ok: false, why: "Approve a check that has not run yet.", code: "VALIDATION_ERROR" };
    if (to === "VERIFIED") {
      var judged = judgeCase(c);
      if (judged.recommendation !== "VERIFIED") return { ok: false, why: judged.why, code: "INCONCLUSIVE" };
    }
    c.history.push({ at: now(), from: from, to: to, why: String(why || "").slice(0, 200) });
    c.status = to;
    if (to === "ARCHIVED") c.stage = "archived";
    caseEvent(c, "state", from + " → " + to + (why ? " (" + String(why).slice(0, 80) + ")" : ""));
    commit();
    return { ok: true, status: to, case: clone(c) };
  }
  function linkContext(id, fields) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    if (c.status === "ARCHIVED") return { ok: false, why: "Archived cases stay archived." };
    fields = fields || {};
    if (fields.profile_id) {
      var p = getProfile(fields.profile_id, fields.revision);
      if (!p) return { ok: false, why: "Profile revision was not found." };
      var v = validateProfile(p);
      if (!v.ok) return { ok: false, why: v.errors.join(" ") };
      c.deviceProfileId = p.profile_id;
      c.deviceRevision = p.revision;
    }
    if (fields.projectId) c.projectId = String(fields.projectId).slice(0, 80);
    if (fields.buildProfileId != null) c.buildProfileId = String(fields.buildProfileId).slice(0, 80);
    if (fields.toolchainProfileId != null) c.toolchainProfileId = String(fields.toolchainProfileId).slice(0, 80);
    if (fields.labSessionId) {
      if (!load().sessions[fields.labSessionId]) return { ok: false, why: "Lab session was not found." };
      c.labSessionId = fields.labSessionId;
      c.mode = load().sessions[fields.labSessionId].mode === "MODEL" ? "simulate" : "inspect";
    }
    caseEvent(c, "context", "Context updated. A profile is a model, not a hardware reading.");
    if (c.status === "NEW" && c.projectId && c.deviceProfileId) return transitionCase(id, "CONTEXT_READY", "Project and device profile linked.");
    commit();
    return { ok: true, case: clone(c), status: c.status };
  }
  function intake(id, goal) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    if (c.status === "ARCHIVED") return { ok: false, why: "Archived.", executes: false };
    var text = String(goal || "").trim();
    if (!text) return { ok: false, why: "Say what the case is for.", executes: false };
    c.mission = { goal: text.slice(0, 500), mustNot: ["flash", "unlock", "partition-write", "unapproved-edit"], expected: "Evidence for the goal, or an explicit INCONCLUSIVE.", at: now() };
    c.stage = "context";
    caseEvent(c, "intake", "Goal recorded. Nothing was executed.");
    commit();
    return { ok: true, mission: clone(c.mission), executes: false };
  }
  function addHypothesis(id, h) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    h = h || {};
    var falsify = String(h.falsify || "").trim();
    if (!falsify) return { ok: false, why: "A hypothesis needs a check that could refute it." };
    if (!String(h.summary || "").trim()) return { ok: false, why: "A hypothesis needs a summary." };
    if ((c.hypotheses || []).length >= 24) return { ok: false, status: "BLOCKED", why: "This case already has 24 hypotheses.", executes: false };
    var conf = h.confidence === "high" || h.confidence === "medium" ? h.confidence : "low";
    var rec = { id: idOf("hyp"), summary: String(h.summary).slice(0, 240), falsify: falsify.slice(0, 240), support: [], contradict: [], confidence: conf, status: "open" };
    c.hypotheses.push(rec);
    caseEvent(c, "hypothesis", rec.id + " opened. Confidence is not a verdict.");
    commit();
    return { ok: true, hypothesis: clone(rec) };
  }
  function addObservation(id, obs) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    obs = obs || {};
    var text = redactString(obs.text || "");
    if (!text && !obs.value) return { ok: false, why: "Observation is empty." };
    if ((c.observations || []).length >= 80) return { ok: false, status: "BLOCKED", why: "This case already has 80 observations.", executes: false };
    var provenance = PROV[obs.provenance] ? obs.provenance : "INFERRED";
    var rec = {
      id: idOf("obs"), key: String(obs.key || "").slice(0, 80), value: String(obs.value || "").slice(0, 200),
      text: text.slice(0, 500), provenance: provenance, at: now(), contradictory: false,
      grade: provenance === "SIMULATED" ? "modeled" : provenance === "INFERRED" ? "inference" : provenance === "DEVICE_OBSERVED" ? "direct" : "unverified"
    };
    if (rec.grade === "modeled") rec.limitations = "SIMULATED. Not host or device evidence.";
    if (rec.grade === "inference") rec.limitations = "Inference is not a verdict.";
    c.observations.forEach(function (prior) {
      if (rec.key && prior.key === rec.key && prior.value !== rec.value) { prior.contradictory = true; rec.contradictory = true; }
    });
    c.observations.push(rec);
    caseEvent(c, "observation", rec.id + " " + rec.grade + (rec.contradictory ? " contradiction kept" : ""));
    commit();
    return { ok: true, observation: clone(rec) };
  }
  function addRule(id, rule) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    rule = rule || {};
    var status = String(rule.status || "");
    if (status !== "confirmed" && status !== "learned" && status !== "assumed" && status !== "provisional") return { ok: false, why: "Rule status must be confirmed, learned, assumed, or provisional." };
    var evidenceIds = Array.isArray(rule.evidenceIds) ? rule.evidenceIds.filter(Boolean).slice(0, 12) : [];
    if ((status === "confirmed" || status === "learned") && !evidenceIds.length) return { ok: false, why: "A confirmed or learned rule needs evidence ids. Correlation was not stored as a cause." };
    var rec = { id: idOf("rule"), if: String(rule.if || "").slice(0, 160), then: String(rule.then || "").slice(0, 160), status: status, evidenceIds: evidenceIds };
    c.rules.push(rec);
    caseEvent(c, "rule", rec.status + " rule stored.");
    commit();
    return { ok: true, rule: clone(rec) };
  }
  function planCase(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    if (!c.mission) return { ok: false, why: "Record a goal before a plan.", executes: false };
    if (["CONTEXT_READY", "PLAN_READY", "INCONCLUSIVE", "ACTIVE"].indexOf(c.status) < 0) return { ok: false, why: "The case is not in a state that accepts a plan.", executes: false };
    var steps = [
      { id: "ctx", action: "inspect-profile", risk: "read", proves: "Which fields the stored profile declares.", cannot: "It cannot prove the phone matches that profile." },
      { id: "sim", action: "simulate", risk: "read", proves: "A deterministic modeled outcome.", cannot: "SIMULATED is not host execution or device evidence." }
    ];
    if (c.hypotheses.length) steps.splice(1, 0, { id: "falsify", action: "read-only-check", risk: "read", proves: "Whether the stated falsification check is supported by stored observations.", cannot: "It does not change source or the device." });
    var dagNodes = steps.map(function (s) { return { id: s.id }; });
    var dagEdges = [];
    var di;
    for (di = 1; di < steps.length; di++) dagEdges.push({ from: steps[di - 1].id, to: steps[di].id });
    var dag = taskGraph(dagNodes, dagEdges);
    if (!dag.ok) return { ok: false, why: dag.why || "Plan graph was rejected.", executes: false };
    c.plan = { at: now(), executes: false, scope: "read-only", objectives: [c.mission.goal], steps: steps, order: dag.order, stop: ["approval required before any host command", "contradiction left visible", "budget"] };
    c.stage = "plan";
    caseEvent(c, "plan", "Plan stored. It does not execute.");
    commit();
    return { ok: true, plan: clone(c.plan), executes: false };
  }
  function approveCheck(id, stepId) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    if (c.status !== "PLAN_READY" && c.status !== "REVIEW") return { ok: false, why: "Approve a check from PLAN_READY or REVIEW." };
    if (!c.plan) return { ok: false, why: "There is no plan." };
    var step = null;
    c.plan.steps.forEach(function (s) { if (s.id === stepId) step = s; });
    if (!step) return { ok: false, why: "That step is not in the plan." };
    if (step.risk !== "read") return { ok: false, why: "Only a read-only step can be approved here." };
    var check = { id: idOf("chk"), stepId: step.id, type: step.action, question: step.proves, cannot: step.cannot, status: "NOT_RUN", approved: true, modeLabel: "", result: null, runId: "", criterion: "" };
    c.tests.push(check);
    c.approvals.push({ at: now(), what: "check", id: check.id, risk: "read" });
    var moved = transitionCase(id, "ACTIVE", "Read-only check " + check.id + " approved.");
    if (!moved.ok) return moved;
    return { ok: true, check: clone(check), status: "ACTIVE" };
  }
  function finishCheck(c, check, status, modeLabel, result) {
    check.status = status;
    check.modeLabel = modeLabel;
    check.result = result;
    caseEvent(c, "check", check.id + " " + modeLabel + " " + status + ".");
  }
  function broker(id, checkId) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    if (c.status !== "ACTIVE") return { ok: false, why: "Broker runs only while the case is ACTIVE.", executes: false };
    var check = null;
    c.tests.forEach(function (t) { if (t.id === checkId) check = t; });
    if (!check || !check.approved) return { ok: false, why: "That check is not approved.", executes: false };
    if (check.status !== "NOT_RUN") return { ok: false, why: "That check already has a result.", executes: false };
    if (check.type === "simulate") {
      var sim = c.labSessionId && load().sessions[c.labSessionId];
      if (!sim || sim.mode !== "MODEL") {
        finishCheck(c, check, "BLOCKED", "SIMULATED", { verdict: "SKIPPED", limitations: "No MODEL session is linked. Termux was not used." });
        transitionCase(id, "REVIEW", "Simulation check blocked.");
        return { ok: false, why: "Simulation needs a linked MODEL session. It was not sent to Termux.", executes: false, modeLabel: "SIMULATED", code: "TASK_UNSUPPORTED" };
      }
      var ran = runSession(sim.id);
      var verdict = ran.session && ran.session.outcome ? ran.session.outcome.verdict : "UNKNOWN";
      finishCheck(c, check, "PARTIAL", "SIMULATED", { verdict: verdict, provenance: "SIMULATED", limitations: "Modeled result only." });
      transitionCase(id, "REVIEW", "Simulated check recorded.");
      return { ok: !!ran.ok, executes: false, modeLabel: "SIMULATED", check: clone(check) };
    }
    if (check.type === "inspect-profile" || check.type === "read-only-check" || check.type === "state-hypothesis") {
      var profile = getProfile(c.deviceProfileId, c.deviceRevision);
      finishCheck(c, check, profile ? "PARTIAL" : "BLOCKED", "INSPECTED", { verdict: "UNKNOWN", limitations: profile ? "Stored profile was read. The device was not queried." : "No profile is linked." });
      transitionCase(id, "REVIEW", "Inspection recorded.");
      return { ok: !!profile, executes: false, modeLabel: "INSPECTED", check: clone(check) };
    }
    return { ok: false, why: "The broker has no owner for that step. No command was started.", executes: false, code: "TASK_UNSUPPORTED" };
  }
  function attachRun(id, checkId, runId) {
    var c = getCase(id);
    var run = load().runs[runId];
    if (!c || !run) return { ok: false, why: "Case or run is missing." };
    var check = null;
    c.tests.forEach(function (t) { if (t.id === checkId) check = t; });
    if (!check) return { ok: false, why: "No such check." };
    var status = run.verdict === "FAIL" ? "FAIL" : run.verdict === "PASS" ? "PARTIAL" : "INCONCLUSIVE";
    finishCheck(c, check, status, "HOST_EXECUTED", { verdict: run.verdict, provenance: run.provenance, limitations: "HOST_EXECUTED. An exit code is not BUILD_VERIFIED and not device proof." });
    check.runId = runId;
    if (c.status === "ACTIVE") transitionCase(id, "REVIEW", "Host run attached.");
    else commit();
    return { ok: true, check: clone(check), modeLabel: "HOST_EXECUTED" };
  }
  function recordRecheck(id, fields) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    fields = fields || {};
    var run = load().runs[fields.runId];
    if (!run || run.verdict !== "PASS" || run.provenance !== "HOST_TESTED") return { ok: false, why: "A recheck needs a different HOST_TESTED run that already passed.", code: "INCONCLUSIVE" };
    if (!String(fields.criterion || "").trim()) return { ok: false, why: "A recheck needs a declared criterion." };
    if ((c.tests || []).some(function (t) { return t.runId && t.runId === fields.runId; })) return { ok: false, why: "That run is already used. It cannot verify itself.", code: "VALIDATION_ERROR" };
    var check = { id: idOf("chk"), stepId: "recheck", type: "recheck", question: String(fields.criterion).slice(0, 200), cannot: "This does not by itself prove device behavior.", status: "PASS", approved: true, modeLabel: "RECHECKED", result: { verdict: "PASS", provenance: "HOST_TESTED" }, runId: fields.runId, criterion: String(fields.criterion).slice(0, 200) };
    c.tests.push(check);
    caseEvent(c, "recheck", check.id + " recorded. The case is not verified until you move it.");
    commit();
    return { ok: true, check: clone(check), recommendation: judgeCase(c).recommendation };
  }
  function claimBuild(taskId) {
    /* 3.0.15 (Engineering pane): BUILD_VERIFIED only from the engineering ladder (a passing build in Repro Lab, replayed and passing again) */
    var E = eng(), lad = E && taskId ? E.tasks.ladder(taskId) : null, held = lad && lad.stages.filter(function (r) { return r.stage === "BUILD_VERIFIED"; })[0];
    if (held && held.held) return { ok: true, why: "BUILD_VERIFIED for task " + taskId + ": " + held.evidence, code: "BUILD_VERIFIED", evidence: held.evidence };
    return { ok: false, why: "BUILD_VERIFIED is not claimed. It comes only from the Engineering pane's ladder: a passing build in Repro Lab, replayed and passing again. A host exit or Forge's answer alone is not a verified build.", code: "TASK_UNSUPPORTED" };
  }
  function council(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var judged = judgeCase(c);
    return {
      ok: true, executes: false,
      notes: [
        { seat: "evidence", text: judged.why },
        { seat: "profile", text: c.deviceProfileId ? "Profile " + c.deviceProfileId + " rev " + c.deviceRevision + " is declared only." : "No device profile is linked." },
        { seat: "change", text: "No seat can edit source, flash, or start a command." }
      ]
    };
  }
  function metaReview(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    var notes = [];
    var seen = {};
    (c.tests || []).forEach(function (t) { seen[t.type] = (seen[t.type] || 0) + 1; });
    Object.keys(seen).forEach(function (k) { if (seen[k] > 1) notes.push("Check type " + k + " is repeated " + seen[k] + " times."); });
    if ((c.hypotheses || []).some(function (h) { return !h.falsify; })) notes.push("A hypothesis has no falsification check.");
    if (judgeCase(c).recommendation === "INCONCLUSIVE") notes.push("The case is not ready to be called verified.");
    return { ok: true, executes: false, notes: notes, changesPolicy: false };
  }
  function caseBundle(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case." };
    var pack = redact(clone(c));
    pack.kind = "android-lab.engineering-case";
    pack.schemaVersion = 1;
    pack.judge = judgeCase(c);
    pack.ownership = ownership();
    pack.registry = registry();
    pack.integrity = sha256Hex(canon({ title: pack.title, status: pack.status, mission: pack.mission, tests: pack.tests, observations: pack.observations }));
    (pack.ops || []).forEach(function (op) {
      if (op.status === "APPROVED" || op.status === "RUNNING") op.status = "AWAITING_APPROVAL";
      op.approvalId = null;
      op.approval = null;
    });
    pack.limits = "Redacted local case. SIMULATED and INSPECTED are not device results. HOST_EXECUTED is not BUILD_VERIFIED. No cloud copy is made.";
    return { ok: true, json: JSON.stringify(pack, null, 2), pack: pack };
  }
  function resolveContext(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var present = [], missing = [];
    function slot(name, ok) { (ok ? present : missing).push(name); }
    slot("mission", !!c.mission);
    slot("project", !!c.projectId);
    slot("device-profile", !!(c.deviceProfileId && getProfile(c.deviceProfileId, c.deviceRevision)));
    slot("build-profile-label", !!c.buildProfileId);
    slot("lab-session", !!(c.labSessionId && load().sessions[c.labSessionId]));
    return { ok: true, executes: false, present: present, missing: missing, invented: false };
  }
  function classifySymptom(text) {
    var s = String(text || "").toLowerCase();
    var hits = [];
    if (/build|gradle|ndk|compile/.test(s)) hits.push("build");
    if (/config|prop|manifest|flag/.test(s)) hits.push("config");
    if (/depend|missing|not found/.test(s)) hits.push("dependency");
    if (/crash|boot|runtime|anr/.test(s)) hits.push("runtime");
    if (/driver|hal|kernel|gpu/.test(s)) hits.push("driver");
    if (!hits.length) hits.push("unknown");
    return { ok: true, executes: false, labels: hits, forced: false };
  }
  function systemMap(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var p = getProfile(c.deviceProfileId, c.deviceRevision);
    if (!p) return { ok: true, executes: false, nodes: [], note: "No declared profile, so no map was invented." };
    var comps = componentsOf(p);
    return { ok: true, executes: false, nodes: Object.keys(comps).map(function (k) { return { id: comps[k].id, state: comps[k].state, source: "profile" }; }), note: "Declared profile only. Not a scan of the device." };
  }
  function reasonCase(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var ranked = rankHypotheses(c.hypotheses || []);
    return { ok: true, executes: false, ranked: ranked, note: "Order is a visible heuristic, not a probability and not a verdict." };
  }
  function caseTokens(c) {
    var parts = [];
    if (c.mission) parts.push(c.mission.goal);
    (c.observations || []).forEach(function (o) { parts.push(o.key, o.value, o.text); });
    (c.hypotheses || []).forEach(function (h) { parts.push(h.summary); });
    return uniqTokens(tokenize(parts.join(" "))).slice(0, 24);
  }
  function caseBasket(c) {
    var labels = classifySymptom(c.mission ? c.mission.goal : "").labels.filter(function (l) { return l !== "unknown"; });
    var keys = [];
    (c.observations || []).forEach(function (o) { if (o.key) keys.push(String(o.key).toLowerCase()); });
    return { caseId: c.sessionId, items: uniqTokens(labels.concat(keys)).slice(0, 12), evidenceIds: (c.observations || []).map(function (o) { return o.id; }).slice(0, 12) };
  }
  function relateEvidence(c) {
    (c.hypotheses || []).forEach(function (h) {
      var words = {};
      tokenize(h.summary).forEach(function (w) { words[w] = 1; });
      h.support = [];
      h.contradict = [];
      (c.observations || []).forEach(function (o) {
        var key = String(o.key || "").toLowerCase();
        if (!key || !words[key]) return;
        var ref = { id: o.id, key: key, mode: o.grade === "modeled" ? "SIMULATED" : "INSPECTED" };
        if (o.contradictory) h.contradict.push(ref);
        else h.support.push(ref);
      });
      if (h.contradict.length > h.support.length && h.status === "open") h.status = "weakened";
    });
  }
  function chooseCheck(c) {
    var hyps = c.hypotheses || [];
    if (!hyps.length) return { ok: false, why: "No hypotheses.", executes: false, basis: "heuristic" };
    var ranked = rankHypotheses(hyps), byId = {};
    ranked.forEach(function (r) { byId[r.id] = r; });
    var weights = hyps.map(function (h) { return { id: h.id, weight: Math.max(0, byId[h.id] ? byId[h.id].score : 0) + 0.01 }; });
    var total = 0;
    weights.forEach(function (w) { total += w.weight; });
    var best = null;
    hyps.forEach(function (h, idx) {
      function scale(arr) {
        var sum = 0, i;
        for (i = 0; i < arr.length; i++) sum += arr[i];
        var half = total / 2;
        return arr.map(function (w) { return sum > 0 ? w * half / sum : 0; });
      }
      var base = weights.map(function (w) { return w.weight; });
      var gain = informationGain(weights, { branches: [
        { weights: scale(base.map(function (w, i) { return i === idx ? 0 : w; })) },
        { weights: scale(base.map(function (w, i) { return i === idx ? w : w * 0.25; })) }
      ] });
      var row = { hypothesisId: h.id, falsify: h.falsify, basis: gain.basis, score: gain.score, notProbability: true, note: "Equal-outcome split. It assumes the check drops or keeps that hypothesis. Not a measured likelihood." };
      if (!best || row.score > best.score) best = row;
    });
    return { ok: true, executes: false, selection: best, ranked: ranked };
  }
  /* What the family knows about a case: the Knowledge engine's one search (knowledge.find) and the phone facts Aurora has. This
     module keeps no card index of its own. -> Promise; the engine never fails, it answers with less. */
  function askKnowledge(q) {
    q = String(q || "").trim();
    if (!q) return Promise.resolve({ ok: false, why: "Empty query.", sources: [], used: [], executes: false, status: "BLOCKED" });
    return W.MeridianEngines.ask("knowledge", "find", { q: q, task: true, app: "parallel", career: 3 }, { from: "android-lab" }).then(function (r) { return knowledgeOf(r, q); });
  }
  /* the engine's reply as a case keeps it: titles, status and where each card is from; the cards' text stays in the library */
  function knowledgeOf(r, q) {
    var out = { ok: true, executes: false, owner: "Knowledge engine", sources: [], used: r.used || [], searched: r.evidence && r.evidence.cards || "", why: r.why || "", phone: null, status: "INCONCLUSIVE", note: "Family search only. This module does not keep a second card index." };
    ((r.output && r.output.cards) || []).forEach(function (c) {
      if (!c || !c.title) return;
      out.sources.push({ id: c.id || "", title: c.title, status: c.status || "", from: c.from || "", established: /^(proven|verified|tested)$/i.test(c.status || "") });
    });
    try {
      if (W.MeridianAurora && typeof MeridianAurora.facts === "function") {
        var facts = MeridianAurora.facts(q);
        if (facts && facts.lines && facts.lines.length) out.phone = { owner: "Aurora", lines: facts.lines.slice(0, 4), note: "Phone facts Aurora already exposes. Not a fix and not a verdict." };
      }
    } catch (e) { out.auroraError = String(e && e.message || e); }
    if (out.sources.length) out.status = "PASS";
    return out;
  }
  /* The answer comes after the analysis is shown: it is written into that analysis, never into a newer one, and only its own
     line on the page is drawn again, so a text the owner is typing beside it stays. */
  var knownSeq = 0;
  function learnKnown(id, q) {
    var n = ++knownSeq;
    askKnowledge(q).then(function (k) {
      var c = getCase(id); if (!c || !c.analysis || !c.analysis.knowledge || c.analysis.knowledge.ask !== n) return;
      c.analysis.knowledge = k;
      caseEvent(c, "knowledge", k.sources.length + " card(s) from the Knowledge engine" + (k.why ? " (" + k.why + ")" : "") + ".");
      commit();
      var line = ui && ui.root && ui.caseId === id ? ui.root.querySelector("#mal-known") : null; if (line) line.innerHTML = knownHtml(c);
    });
    return { ask: n, ok: true, executes: false, sources: [], used: [], status: "PENDING", note: "The Knowledge engine is looking." };
  }
  function knownHtml(c) {
    var k = c.analysis && c.analysis.knowledge; if (!k) return "";
    if (k.status === "PENDING") return "Looking in the library…";
    if (!k.sources.length) return "The library has no card for this case.";
    return "The library knows: " + k.sources.map(function (s) { return esc(s.title) + " [" + esc(s.status || s.from) + "]"; }).join(" · ");
  }
  function toolGlance(text) {
    var out = { executes: false, forgeRan: false, doctorRan: false, debugOpened: false, reproRan: false };
    text = String(text || "");
    try {
      if (W.MeridianDoctor && typeof MeridianDoctor.areaFor === "function") out.doctor = { area: MeridianDoctor.areaFor(text) || "", problem: !!(MeridianDoctor.isProblem && MeridianDoctor.isProblem(text)), ran: false };
      else out.doctor = { available: false, ran: false };
    } catch (e) { out.doctor = { available: false, error: String(e && e.message || e), ran: false }; }
    try {
      var Fg = MeridianPage.need("forge");   /* whether it runs now and what it can build is the Forge's own word */
      if (Fg && typeof Fg.kinds === "function") out.forge = { running: !!(Fg.running && Fg.running()), kinds: (Fg.kinds() || []).map(function (k) { return k.id; }).slice(0, 8), ran: false, note: "build.program was not called." };
      else out.forge = { available: false, ran: false };
    } catch (e2) { out.forge = { available: false, ran: false }; }
    try {
      if (MeridianPage.need("debug") && typeof MeridianPage.need("debug").toolsFor === "function") out.debug = { java: MeridianPage.need("debug").toolsFor("java"), ran: false, note: "MeridianDebug.open was not called." };
      else out.debug = { available: false, ran: false };
    } catch (e3) { out.debug = { available: false, ran: false }; }
    try {
      if (MeridianPage.need("repro") && typeof MeridianPage.need("repro").list === "function") {
        var rows = MeridianPage.need("repro").list() || [];
        out.repro = { count: Array.isArray(rows) ? rows.length : 0, ran: false, workflow: typeof MeridianPage.need("repro").workflow === "function", note: "Nothing was run by this report. The Repro pane runs replay, recheck, minimize, prove and export through MeridianRepro when the owner asks." };
      } else out.repro = { available: false, ran: false };
    } catch (e4) { out.repro = { available: false, ran: false }; }
    return out;
  }
  function offerCase(id) {
    var c = getCase(id);
    if (!c || !c.analysis || !c.analysis.candidate) return { ok: false, why: "No candidate.", executes: false, promoted: false };
    var cand = c.analysis.candidate;
    if (cand.status === "REJECTED") return { ok: false, status: "REJECTED", promoted: false, why: "A rejected pattern is not offered.", executes: false };
    if (cand.status !== "CANDIDATE") return { ok: false, status: cand.status || "DISCOVERED", promoted: false, why: "Only an evaluated candidate can be offered.", executes: false };
    var pat = (c.analysis.mined && c.analysis.mined.patterns || []).filter(function (p) { return p.items && p.items.length > 1; })[0];
    var rec = { kind: "card", title: "Android Lab candidate " + id, body: ("Candidate only. Not a trusted fix.\n" + (pat ? pat.items.join("+") : "")).slice(0, 2000), trust: "UNVERIFIED", tags: ["android-lab", "candidate"] };
    var E = W.MeridianEngines;
    if (!E || typeof E.has !== "function" || !E.has("knowledge", "keep")) {
      c.knowledgeOffer = { at: now(), sent: false, trust: "UNVERIFIED", status: "CANDIDATE" };
      commit();
      return { ok: false, stored: true, trust: "UNVERIFIED", status: "CANDIDATE", why: "knowledge.keep is absent. The candidate stays in the case. Core was not written.", executes: false, promoted: false };
    }
    c.knowledgeOffer = { at: now(), sent: true, trust: "UNVERIFIED", status: "CANDIDATE" };
    caseEvent(c, "knowledge", "Offered an UNVERIFIED candidate via knowledge.keep. Core decides trust.");
    commit();
    var p = E.ask("knowledge", "keep", { note: rec }, { from: "labs" }).then(function (r) {
      var a = r && r.state === "done" ? { ok: true, id: r.output && r.output.id || "", verdict: r.verdict } : { ok: false, why: (r && r.why) || "Core did not accept the card." };
      c.knowledgeOffer.taken = a.ok; if (!a.ok) { c.knowledgeOffer.why = a.why; caseEvent(c, "knowledge", "Core did not take the candidate: " + a.why); }
      commit(); return a;
    }, function (e) { return { ok: false, why: String(e && e.message || e) }; });
    return { ok: true, pending: true, trust: rec.trust, status: "CANDIDATE", promoted: false, executes: false, promise: p };
  }
  function parserReport() {
    return { treeSitter: false, ast: false, fts5Local: false, fts5Owner: "Core, asked through the Knowledge engine (knowledge.find)", lineScan: true, why: "300-foundation ships Core FTS5 and does not ship Tree-sitter. This module calls the first and does not imitate the second." };
  }
  var REPAIR_LANGS = { python: 1, ruby: 1, lua: 1, bash: 1, c: 1, cpp: 1, javascript: 1, typescript: 1, go: 1, rust: 1 };
  var SANDBOX_LANGS = { python: 1, c: 1, cpp: 1, javascript: 1, typescript: 1, bash: 1, go: 1, rust: 1, lua: 1, ruby: 1 };
  var PROBE_NAMES = ["python3", "python", "node", "npm", "bash", "clang", "gcc", "g++", "go", "rustc", "ruby", "lua", "java", "javac", "kotlinc", "gradle", "adb"];
  var PROBE_CAP = 400;
  var PROBE_SCRIPT = [
    "echo '##PATH'",
    "printf '%s\\n' \"$PATH\"",
    "echo '##NAME'",
    "n=0",
    "IFS=:",
    "for d in $PATH; do",
    "  [ -d \"$d\" ] || continue",
    "  for f in \"$d\"/*; do",
    "    [ -f \"$f\" ] && [ -x \"$f\" ] || continue",
    "    b=$(basename \"$f\")",
    "    case \"$b\" in *[!A-Za-z0-9._+-]*) continue;; esac",
    "    echo \"NAME $b $f\"",
    "    n=$((n+1))",
    "    if [ \"$n\" -ge " + PROBE_CAP + " ]; then echo TRUNCATED; break 2; fi",
    "  done",
    "done",
    "unset IFS",
    "echo '##HAVE'"
  ].join("\n") + "\n" + PROBE_NAMES.map(function (name) {
    return "p=$(command -v " + name + " 2>/dev/null || true)\nif [ -n \"$p\" ]; then echo \"HAVE " + name + " $p\"; echo \"VER " + name + " $(" + name + " --version 2>&1 | head -n 1)\"; else echo \"MISS " + name + "\"; fi";
  }).join("\n");
  var TOOL_LANG = { python3: "python", python: "python", node: "javascript", bash: "bash", clang: "c", gcc: "c", "g++": "cpp", go: "go", rustc: "rust", ruby: "ruby", lua: "lua" };
  function adapterFor(name) {
    var lang = TOOL_LANG[name] || "";
    if (!lang || !REPAIR_LANGS[lang] || !SANDBOX_LANGS[lang]) return null;
    return { name: name, lang: lang, repair: "MeridianRepair", verify: "MeridianSandbox", executes: false };
  }
  function fixRetrievalTrust(kind, tier) {
    var trust = kind === "lesson" ? "OBSERVED" : (tier === "verified" ? "VERIFIED" : "OBSERVED");
    var ord = { UNVERIFIED: 0, INFERRED: 1, SOURCE: 2, OBSERVED: 3, VERIFIED: 4 };
    return { trust: trust, phoneVerified: kind !== "lesson" && tier === "verified", weight: 1 + 0.15 * ord[trust], stored: false, ledger: false };
  }
  function toolCategory(name, lang) {
    if (name === "javac" || name === "kotlinc" || name === "clang" || name === "gcc" || name === "g++" || name === "rustc") return "compiler";
    if (name === "gradle" || name === "npm") return "build";
    if (name === "adb") return "device";
    if (lang) return "language";
    return "unknown";
  }
  function cachedEnv() {
    var doc = load();
    return doc.generator && doc.generator.env && doc.generator.env.tools ? doc.generator.env : null;
  }
  function envProbe() {
    var sandbox = !!(MeridianPage.need("sandbox") && typeof MeridianPage.need("sandbox").verify === "function");
    var termux = typeof MeridianPage.need("parallel.jobOpen") === "function" && typeof MeridianPage.need("parallel.jobPoll") === "function";
    var cached = cachedEnv();
    if (cached) return { ok: true, status: "CACHED", executes: false, cached: true, sandbox: sandbox, termux: termux, tools: cached.tools, fingerprint: cached.fingerprint || "", truncated: !!cached.truncated, at: cached.at || 0, why: "Cached PATH listing. Clear it before another approved probe. Nothing was executed." };
    if (!sandbox && !termux) return { ok: false, status: "BLOCKED", code: "ENV_UNAVAILABLE", executes: false, sandbox: false, termux: false, tools: [], cached: false, why: "The Termux runner and MeridianSandbox are not on this page. Nothing was executed." };
    return { ok: true, status: "READY_TO_APPROVE", executes: false, sandbox: sandbox, termux: termux, tools: [], cached: false, fingerprint: "", truncated: false, why: "Tool names are read only after approval. No package is installed." };
  }
  function decorateTool(t) {
    var known = adapterFor(t.name);
    var lang = known ? known.lang : "";
    var repair = !!(t.present && lang && REPAIR_LANGS[lang] && SANDBOX_LANGS[lang]);
    t.lang = lang;
    t.category = toolCategory(t.name, lang);
    t.discovered = !!t.present;
    t.supported = repair;
    t.adapter = repair ? "MeridianRepair" : "";
    t.canBuild = !!(t.present && (t.category === "compiler" || t.name === "go" || t.name === "gradle"));
    t.canRunFixture = repair;
    t.verifyAdapter = repair;
    t.authorized = false;
    t.executable = false;
    t.verifiable = false;
    t.approvalRequired = true;
    t.limits = "Discovery does not run this tool. A later repair still needs its own approval. Sandbox limits are ulimit and timeout, not a filesystem jail.";
    if (!t.present) { t.state = "TOOL_MISSING"; t.code = "TOOL_MISSING"; t.note = "Not on PATH."; }
    else if (!repair) { t.state = "DISCOVERED"; t.note = "DISCOVERED → UNSUPPORTED → NO EXECUTION"; }
    else { t.state = "SUPPORTED"; t.note = "SUPPORTED → AWAITING APPROVAL"; }
    return t;
  }
  function parseProbe(out) {
    var by = {}, truncated = false;
    String(out || "").split("\n").forEach(function (line) {
      if (line === "TRUNCATED") { truncated = true; return; }
      var have = /^HAVE (\S+) (\S+)/.exec(line), miss = /^MISS (\S+)/.exec(line), ver = /^VER (\S+) (.*)/.exec(line), name = /^NAME ([A-Za-z0-9._+-]+) (\S+)/.exec(line);
      if (name) {
        if (!by[name[1]]) by[name[1]] = { name: name[1], present: true, path: name[2], version: "" };
        else if (!by[name[1]].path) by[name[1]].path = name[2];
      } else if (have) by[have[1]] = { name: have[1], present: true, path: have[2], version: by[have[1]] && by[have[1]].version || "" };
      else if (miss && !by[miss[1]]) by[miss[1]] = { name: miss[1], present: false, path: "", version: "" };
      else if (ver && by[ver[1]]) by[ver[1]].version = ver[2].slice(0, 120);
    });
    var tools = Object.keys(by).map(function (k) { return decorateTool(by[k]); });
    var rows = tools.filter(function (t) { return t.present; }).map(function (t) { return t.name + "@" + t.version; }).sort();
    if (truncated) rows.push("#truncated");
    return { tools: tools, fingerprint: sha256Hex(rows.join("\n")), pathNames: tools.filter(function (t) { return t.discovered; }).length, truncated: truncated };
  }
  function clearProbe() {
    var doc = load();
    if (doc.generator) doc.generator.env = null;
    commit();
    return { ok: true, executes: false, cached: false, why: "The cached probe was dropped. Nothing was executed." };
  }
  function intakeContract() {
    return {
      executes: false,
      call: "knowledge.keep",
      receiver: "MeridianData.lib → LibStore.put → LibCards.check → LibCards.icm",
      kind: "fix",
      tier: "proven",
      source: "generator",
      stores: "lib_cards and lib_fts",
      idShape: "F-",
      knowledgeTree: false,
      recipe: false,
      trustSetByGenerator: false,
      cardPipeline: "missing",
      tree: "MERIDIAN_KNOWLEDGE_DATA",
      treeReadsLearned: false,
      treeReadsFixes: false,
      learnSave: false,
      learnedNamespace: "learned.c",
      learnGate: "nullcloud:learn only",
      icm: "LibCards.icm inside LibCards.check, only because put calls check",
      afterPut: "Mind.changed → queueMirror. No Mind.put. No MeridianLearn.save.",
      coreDecides: ["accept", "reject", "merge", "queue", "icm-lines"],
      missing: "MeridianDeck.knowledgeMap builds nodes only from MeridianCards.cards(), the pack MERIDIAN_KNOWLEDGE_DATA. It does not read lib_cards and it does not read learned.c. MeridianCards.apply reads learned.c only for a row whose target is an existing pack card and whose edit is correct, qa, move, tested, or hide. That edits a pack card. It does not add a tree node. MeridianLearn.save writes namespace learned.c (MeridianData putIf to Library.kv, then Library.index into text_fts kind learned). Core's Learn Gate runs only when from is nullcloud:learn. A generator save would not appear on the tree, so this module does not call MeridianLearn.save and does not set that from. LibStore.put remains the fix library only. A returned F- id is a library id, not a tree-card id. knowledgeComplete stays false."
    };
  }
  function intakeFlags() {
    return {
      executes: false, trust: "not-set", knowledgeCard: false, recipe: false,
      cardCreated: false, cardId: null, libraryId: null, knowledgeComplete: false,
      icmSubmitted: false, icmAppliedByContract: false, icmConfirmed: false,
      cardPipeline: "missing", pipeline: "LibCards.icm on the fix-library row",
      duplicateCard: false, phoneVerified: false, verified: false, promoted: false,
      searchable: false, searchConfirmed: false, indexedByContract: false
    };
  }
  function classifyIntake(answer) {
    var base = intakeFlags();
    base.sent = true;
    base.icmSubmitted = true;
    base.knowledgeComplete = false;
    base.cardCreated = false;
    base.cardId = null;
    base.phoneVerified = false;
    if (!answer || answer.ok !== true) return Object.assign(base, { ok: false, status: "REJECTED", accepted: false, processed: true, stored: false, libraryRecord: false, icmAppliedByContract: false, icmConfirmed: false, why: (answer && answer.why) || "Core refused the library record. Refusal is not a card." });
    if (answer.queued) return Object.assign(base, { ok: true, status: "QUEUED", accepted: false, processed: false, stored: false, libraryRecord: false, icmAppliedByContract: false, icmConfirmed: false, why: "Core did not answer. The existing library queue holds the record. Queued is not ICM processing and not a card." });
    if (!answer.id) return Object.assign(base, { ok: true, status: "ACCEPTED_WITHOUT_ID", accepted: false, processed: true, stored: false, libraryRecord: false, icmAppliedByContract: false, icmConfirmed: false, why: "Core did not return an id. No library record is confirmed, and no card was created." });
    var libraryId = String(answer.id);
    if (answer.merged) return Object.assign(base, { ok: true, status: "MERGED", accepted: true, processed: true, stored: false, libraryRecord: false, duplicate: true, duplicateCard: false, id: libraryId, libraryId: libraryId, indexedByContract: true, icmAppliedByContract: true, icmConfirmed: false, why: "Core merged this into the existing fix-library row. LibCards.icm ran on that row before the id came back. No second library row and no Knowledge Tree card. A library id is not a card id." });
    return Object.assign(base, { ok: true, status: "STORED", accepted: true, processed: true, stored: true, libraryRecord: true, id: libraryId, libraryId: libraryId, indexedByContract: true, icmAppliedByContract: true, icmConfirmed: false, why: "Core stored one fix-library row. LibCards.check applied ICM onto that row and LibStore indexed it in lib_fts, then Mind.changed only refreshed the mirror. That is not a Knowledge Tree card. Retrieval labels tier proven as OBSERVED, not phone VERIFIED. knowledgeComplete stays false." });
  }
  function intakePass(ev) {
    var blocked = intakeFlags();
    blocked.sent = false;
    blocked.accepted = false;
    blocked.processed = false;
    blocked.stored = false;
    blocked.libraryRecord = false;
    if (!ev || ev.label !== "SANDBOX_PASS") return Object.assign(blocked, { ok: false, status: "BLOCKED", code: "NOT_A_PASS", why: "A failed or partial result is not offered." });
    var E = W.MeridianEngines;
    if (!E || typeof E.has !== "function" || !E.has("knowledge", "keep")) return Object.assign(blocked, { ok: false, status: "BLOCKED", code: "CORE_INTAKE_MISSING", why: "knowledge.keep is not loaded. No private card store was written." });
    var evText = ("SANDBOX_PASS: " + String(ev.lang || "") + " " + String(ev.signature || "") + " seed " + (ev.seed || "") + " strategy " + (ev.strategy || "")).slice(0, 200);
    var card = {
      kind: "fix", tier: "proven", lang: ev.lang, source: "generator",
      error: { signature: String(ev.signature || "").slice(0, 300), text: ("Synthetic SANDBOX_PASS. seed " + (ev.seed || "") + " family " + (ev.family || "") + " strategy " + (ev.strategy || "") + " toolchain " + (ev.toolchain || "unprobed") + ". One fixture, not a universal rule.").slice(0, 500) },
      wrong: String(ev.broken || "").slice(0, 4000), fixed: String(ev.fixed || "").slice(0, 4000),
      file: ev.path || "", line: 1, lines: String(ev.broken || "").split("\n").length,
      test: { cmd: "MeridianSandbox.verify", hash: String(ev.expectHash || "").slice(0, 128) },
      tools: { repair: "MeridianRepair", sandbox: "SANDBOX_PASS", pattern: String(ev.pattern || "none").slice(0, 64), toolchain: String(ev.toolchain || "unprobed").slice(0, 64) },
      icm: {
        intent: "Record one synthetic sandbox pass. Not a universal rule.",
        context: ("seed " + (ev.seed || "") + " family " + (ev.family || "") + " fixture " + (ev.signature || "") + " toolchain " + (ev.toolchain || "unprobed")).slice(0, 600),
        method: "MeridianRepair template, stdout matched. Fix-library row only, not a Knowledge Tree card."
      }
    };
    function classifyAskIntake(res) {
      if (!res || res.state === "refused") return Object.assign(intakeFlags(), { ok: false, status: "BLOCKED", code: "CORE_INTAKE_MISSING", sent: false, accepted: false, processed: false, stored: false, libraryRecord: false, why: (res && res.why) || "knowledge.keep refused." });
      if (res.state !== "done") return classifyIntake({ ok: false, why: (res && res.why) || "Core refused the record." });
      var o = res.output || {};
      return classifyIntake({ ok: true, queued: res.verdict === "waiting", merged: res.verdict === "merged" || !!o.merged, id: o.id || "" });
    }
    try {
      var pending = Object.assign(intakeFlags(), { ok: true, status: "PENDING", sent: true, icmSubmitted: true, accepted: false, processed: false, stored: false, libraryRecord: false, icmAppliedByContract: false, icmConfirmed: false, knowledgeComplete: false, why: "knowledge.keep has not answered yet. Pending is not acceptance, not ICM, and not a card." });
      var p = E.ask("knowledge", "keep", { fix: card, evidence: evText }, { from: "labs" }).then(function (res) {
        var done = classifyAskIntake(res);
        Object.keys(done).forEach(function (k) { pending[k] = done[k]; });
        return pending;
      }, function (err) {
        pending.ok = false; pending.status = "FAILED"; pending.processed = true; pending.accepted = false; pending.stored = false; pending.knowledgeComplete = false; pending.icmAppliedByContract = false; pending.cardCreated = false; pending.why = String(err && err.message || err);
        return pending;
      });
      pending.promise = p;
      return pending;
    } catch (e) { return Object.assign(blocked, { ok: false, status: "FAILED", sent: true, processed: true, why: String(e && e.message || e) }); }
  }
  function makeFixture(opts) {
    opts = opts || {};
    var seed = Number(opts.seed) || 1;
    if (opts.strategy === "PROPERTY") {
      var rng = mulberry32(seed), a = 2 + Math.floor(rng() * 5), b = 2 + Math.floor(rng() * 5);
      return { strategy: "PROPERTY", lang: "python", path: "main.py", family: "operator", seed: seed, broken: "a = " + a + "\nb = " + b + "\nprint(a - b)\n", clean: "a = " + a + "\nb = " + b + "\nprint(a + b)\n", expect: String(a + b) + "\n" };
    }
    return { strategy: "TEMPLATE", lang: "python", path: "main.py", family: "operator", seed: seed, broken: "# note\nprint(1 - 1)\n", clean: "print(1 + 1)\n", expect: "2\n" };
  }
  function repairPayload(fix) {
    return { lang: fix.lang, path: fix.path, broken: fix.broken, expect: fix.expect, error: "stdout differs", family: fix.family, seed: fix.seed, strategy: fix.strategy, budget: 4 };
  }
  function classRepair(repairResult, verifyResult) {
    if (!verifyResult || verifyResult.pass !== true) {
      if (repairResult && repairResult.best) return { class: "PARTIAL", label: "", verified: false };
      return { class: "FAILED", label: "", verified: false };
    }
    if (!(repairResult && repairResult.ok && repairResult.files && repairResult.files.length)) return { class: "INCONCLUSIVE", label: "", verified: false };
    return { class: "REPAIRED", label: "SANDBOX_PASS", verified: false, buildVerified: false };
  }
  function repairStage(rows) {
    var pass = (rows || []).filter(function (r) { return r && r.label === "SANDBOX_PASS"; }).length;
    return { stage: "S0", advanced: false, sandboxPasses: pass, why: pass < 5 ? "Fewer than 5 sandbox passes. The stage stays S0. This is not a trust change." : "A holdout sandbox pass is still required. The stage stays S0." };
  }
  function repairScore(rows) {
    var counts = { generated: (rows || []).length, repaired: 0, partial: 0, failed: 0, blocked: 0, inconclusive: 0, regressed: 0 };
    (rows || []).forEach(function (r) {
      var k = String(r && r.class || "").toLowerCase();
      if (counts[k] != null) counts[k] += 1;
    });
    return { counts: counts, percentShown: false, why: counts.generated < 5 ? "Fewer than 5 results. No percentage." : "Counts only. A sandbox pass is not project accuracy." };
  }
  function shrinkFixture(fix) {
    if (!MeridianPage.need("sandbox") || typeof MeridianPage.need("sandbox").verify !== "function") return { ok: false, status: "BLOCKED", code: "SANDBOX_MISSING", shrunk: false, executes: false, why: "Sandbox is not loaded. Shrinking was not verified." };
    var lines = String(fix.broken || "").split("\n"), i, trial, verdict, kept = lines.slice();
    if (lines.length < 2) return { ok: true, shrunk: false, status: "INCONCLUSIVE", executes: false, why: "Nothing to remove." };
    for (i = 0; i < lines.length && i < 6; i++) {
      if (lines[i] && lines[i].charAt(0) !== "#") continue;
      trial = kept.filter(function (line, idx) { return idx !== i; }).join("\n");
      try { verdict = MeridianPage.need("sandbox").verify({ lang: fix.lang, expect: fix.expect, files: [{ path: fix.path, broken: trial }] }, [{ path: fix.path, text: trial }]); }
      catch (e) { return { ok: false, status: "INCONCLUSIVE", shrunk: false, executes: false, why: String(e && e.message || e) }; }
      if (verdict && typeof verdict.then === "function") return { ok: false, status: "BLOCKED", shrunk: false, executes: false, why: "This shrink step cannot wait on a live Sandbox without leaving the approval. Run it on device." };
      if (verdict && verdict.pass === false) kept = trial.split("\n");
    }
    var text = kept.join("\n");
    return { ok: true, executes: false, shrunk: text !== fix.broken, status: text !== fix.broken ? "PARTIAL" : "INCONCLUSIVE", minimized: text, originalHash: sha256Hex(fix.broken), minimizedHash: sha256Hex(text), verifiedFailure: text !== fix.broken };
  }
  function runProbe(c, op) {
    if (typeof MeridianPage.need("parallel.jobOpen") !== "function" || typeof MeridianPage.need("parallel.jobPoll") !== "function") return finishOp(c, op, "BLOCKED", { code: "ENV_UNAVAILABLE", tools: [] }, "The Termux runner is not on this page. Nothing was executed.");
    var handle, parsed = { tools: [] };
    try { handle = MeridianPage.need("parallel.jobOpen")(PROBE_SCRIPT, null, {}); }
    catch (e) { return finishOp(c, op, "BLOCKED", { code: "RUNNER_BROKEN" }, String(e && e.message || e)); }
    if (!handle || typeof handle !== "object") return finishOp(c, op, "BLOCKED", { code: handle === "missing" ? "ENV_UNAVAILABLE" : "RUNNER_BROKEN", runner: String(handle || "") }, "The runner did not take the read-only probe.");
    function finish(st) {
      if (op.status !== "RUNNING") return;
      if (!st || !st.done) return finishOp(c, op, "BLOCKED", { code: "TIMEOUT" }, "The probe did not finish. It was not left running.");
      parsed = parseProbe(st.out);
      var doc = load(); if (!doc.generator) doc.generator = { runs: [], regressions: [] }; doc.generator.env = { at: now(), fingerprint: parsed.fingerprint, tools: parsed.tools, truncated: !!parsed.truncated };
      commit();
      return finishOp(c, op, "RESULT_CAPTURED", { code: "PROBE", tools: parsed.tools, fingerprint: parsed.fingerprint, truncated: !!parsed.truncated, executes: false }, parsed.truncated ? "PATH listing hit the cap. Names above the cap were not read. Only the named list was versioned." : "PATH names were listed. Only the named list was versioned. Nothing was installed.");
    }
    try {
      var first = JSON.parse(MeridianPage.need("parallel.jobPoll")(handle) || "null");
      if (first && first.done) return finish(first);
    } catch (e2) { return finishOp(c, op, "BLOCKED", { code: "RUNNER_BROKEN" }, "The runner answer could not be read."); }
    if (typeof W.setTimeout !== "function") { try { if (MeridianPage.need("parallel.jobCancel")) MeridianPage.need("parallel.jobCancel")(handle); } catch (e3) { } return finishOp(c, op, "BLOCKED", { code: "TIMEOUT" }, "No timer is available. The probe was cancelled."); }
    var started = Date.now();
    var timer = W.setTimeout(function poll() {
      if (op.status !== "RUNNING") { try { if (MeridianPage.need("parallel.jobCancel")) MeridianPage.need("parallel.jobCancel")(handle); } catch (e4) { } return; }
      var st = null; try { st = JSON.parse(MeridianPage.need("parallel.jobPoll")(handle) || "null"); } catch (e5) { st = null; }
      if (st && st.done) return finish(st);
      if (Date.now() - started > 4000) { try { if (MeridianPage.need("parallel.jobCancel")) MeridianPage.need("parallel.jobCancel")(handle); } catch (e6) { } return finish({ done: false }); }
      timer = W.setTimeout(poll, 200);
    }, 200);
    op.timer = timer;
    return { ok: true, pending: true, executes: false, buildVerified: false, op: clone(op) };
  }
  function runRepair(c, op) {
    if (!REPAIR_LANGS[op.input.lang]) return finishOp(c, op, "BLOCKED", { code: "LANGUAGE_UNSUPPORTED", label: "" }, "MeridianRepair has no template path for this language. No second fixer was started.");
    if (!MeridianPage.need("sandbox") || typeof MeridianPage.need("sandbox").verify !== "function" || !MeridianPage.need("repair") || typeof MeridianPage.need("repair").repair !== "function") return finishOp(c, op, "BLOCKED", { code: "SANDBOX_MISSING", label: "" }, "MeridianSandbox.verify or MeridianRepair.repair is not loaded. No repair was started.");
    var sent = { lang: op.input.lang, expect: op.input.expect, error: { text: op.input.error }, files: [{ path: op.input.path, broken: op.input.broken }], run: { timeoutS: 5 } };
    function blocked(code, why) { return finishOp(c, op, "BLOCKED", { code: code, label: "" }, why); }
    function afterRepair(repairResult) {
      if (op.status !== "RUNNING") return;
      var files = repairResult && repairResult.files || [];
      var checked;
      try { checked = MeridianPage.need("sandbox").verify(sent, files); }
      catch (e) { return finishOp(c, op, "FAILED", { code: "VERIFY_FAILED" }, String(e && e.message || e)); }
      function afterVerify(verifyResult) {
        if (op.status !== "RUNNING") return;
        var judged = classRepair(repairResult, verifyResult);
        var fixed = files[0] ? String(files[0].text || "") : "";
        var env = cachedEnv();
        var evidence = { class: judged.class, label: judged.label || "", verified: false, buildVerified: false, knowledge: false, tries: repairResult && repairResult.tries || 0, pattern: repairResult && repairResult.pattern || "", ms: repairResult && repairResult.ms || 0, brokenHash: sha256Hex(op.input.broken), expectHash: sha256Hex(op.input.expect), fixedHash: sha256Hex(fixed), strategy: op.input.strategy, lang: op.input.lang, toolchain: env && env.fingerprint || "" };
        if (judged.class === "REPAIRED") evidence.intake = intakePass({ label: "SANDBOX_PASS", lang: op.input.lang, path: op.input.path, broken: op.input.broken, fixed: fixed, signature: evidence.brokenHash, expectHash: evidence.expectHash, seed: op.input.seed, family: op.input.family, pattern: evidence.pattern, strategy: op.input.strategy, toolchain: evidence.toolchain });
        var doc = load(); if (!doc.generator) doc.generator = { runs: [], regressions: [] }; doc.generator.repairs = (doc.generator.repairs || []).slice(0, 11); doc.generator.repairs.unshift(evidence);
        return finishOp(c, op, judged.class === "REPAIRED" ? "RESULT_CAPTURED" : "FAILED", evidence, judged.label === "SANDBOX_PASS" ? "Sandbox passed. This is not VERIFIED, BUILD_VERIFIED, or TRUSTED." : "The sandbox did not pass this fixture.");
      }
      if (checked && typeof checked.then === "function") checked.then(afterVerify, function (err) { if (op.status === "RUNNING") finishOp(c, op, "FAILED", null, String(err && err.message || err)); });
      else afterVerify(checked);
    }
    var baseline;
    try { baseline = MeridianPage.need("sandbox").verify(sent, [{ path: op.input.path, text: op.input.broken }]); }
    catch (e0) { return blocked("SANDBOX_MISSING", String(e0 && e0.message || e0)); }
    function afterBase(base) {
      if (op.status !== "RUNNING") return;
      if (!base || base.pass !== false) return finishOp(c, op, "FAILED", { class: "INCONCLUSIVE", label: "", verified: false }, "The baseline did not fail, so the repair was not started.");
      var repairResult;
      try { repairResult = MeridianPage.need("repair").repair({ lang: sent.lang, expect: sent.expect, error: sent.error, files: [{ path: op.input.path, broken: op.input.broken }] }, { budget: op.input.budget, stop: function () { return op.status !== "RUNNING"; } }); }
      catch (e1) { return finishOp(c, op, "FAILED", { class: "FAILED" }, String(e1 && e1.message || e1)); }
      if (repairResult && typeof repairResult.then === "function") repairResult.then(afterRepair, function (err) { if (op.status === "RUNNING") finishOp(c, op, "FAILED", null, String(err && err.message || err)); });
      else afterRepair(repairResult);
    }
    if (baseline && typeof baseline.then === "function") { baseline.then(afterBase, function (err) { if (op.status === "RUNNING") finishOp(c, op, "FAILED", null, String(err && err.message || err)); }); return { ok: true, pending: true, executes: false, buildVerified: false, op: clone(op) }; }
    afterBase(baseline);
    return { ok: op.status === "RESULT_CAPTURED", executes: false, buildVerified: false, verified: false, op: clone(op) };
  }
  function prepareRepair(opts) {
    var fix = makeFixture(opts || {});
    if (!REPAIR_LANGS[fix.lang]) return { ok: false, status: "BLOCKED", code: "LANGUAGE_UNSUPPORTED", executes: false, why: "MeridianRepair cannot repair this language. Nothing was substituted." };
    var opened = opts && opts.caseId && getCase(opts.caseId) ? { ok: true, case: getCase(opts.caseId) } : openCase({ title: "Synthetic repair" });
    if (!opened.ok) return opened;
    var id = opened.case ? opened.case.sessionId : opts.caseId;
    if (!getCase(id).mission) intake(id, "Synthetic fixture. The clean source stays here and is not sent.");
    var pre = prepareOp(id, "repair", repairPayload(fix));
    return { ok: pre.ok, executes: false, caseId: id, op: pre.op, payload: repairPayload(fix), cleanWithheld: true, strategy: fix.strategy, why: pre.why || "Approval is required before MeridianRepair.repair." };
  }
  function selectTool(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var goal = c.mission ? c.mission.goal : "";
    var tool = "diagnose";
    if (/\b(build|gradle|compile)\b/i.test(goal)) tool = "forge";
    else if (/\b(repro|reproduce|replay)\b/i.test(goal)) tool = "repro";
    else if (/\b(debugger|breakpoint)\b/i.test(goal)) tool = "debug";
    else if (/\b(fix|patch|repair)\b/i.test(goal)) tool = "fixer";
    return { ok: true, executes: false, tool: tool, note: "A choice of tool. Nothing was called." };
  }
  function opOf(c, opId) {
    var found = null;
    (c.ops || []).forEach(function (op) { if (op.id === opId) found = op; });
    return found;
  }
  function prepareOp(id, tool, input) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    input = input || {};
    var known = { forge: 1, debug: 1, repro: 1, fixer: 1, diagnose: 1, host: 1, repair: 1, probe: 1 };
    if (!known[tool]) return { ok: false, why: "Unknown tool.", executes: false };
    var spec = { tool: tool, effect: "", risk: "read", fn: "", input: {} };
    if (tool === "forge") {
      spec.fn = "build.program";
      spec.risk = "build";
      spec.effect = "Starts the existing Forge with this prompt. Forge may write its own project. This is not BUILD_VERIFIED.";
      spec.input = { prompt: String(input.prompt || (c.mission && c.mission.goal) || "").slice(0, 500) };
      if (!spec.input.prompt) return { ok: false, why: "Forge needs a prompt.", executes: false };
    } else if (tool === "debug") {
      spec.fn = "MeridianDebug.open";
      spec.risk = "open";
      spec.effect = "Asks the Debugger page to show this file. open does not run the program.";
      spec.input = { file: String(input.file || ""), line: Number(input.line) || null, lang: String(input.lang || "") };
      if (!relPathOk(spec.input.file)) return { ok: false, why: "That file path is not allowed.", executes: false };
    } else if (tool === "repro") {
      spec.fn = "MeridianRepro.capture";
      spec.risk = "host";
      spec.effect = "Asks the existing Repro capture to run these commands in Termux. This module does not run them itself.";
      var cmds = (input.cmds || []).map(function (cmd) { return String(cmd || ""); }).filter(Boolean).slice(0, 4);
      if (!cmds.length) return { ok: false, why: "Repro needs a command.", executes: false };
      if (cmds.some(function (cmd) { return blocked(cmd); })) return { ok: false, why: "That command is on the Lab block list.", executes: false };
      var files = (input.files || []).slice(0, 8).map(function (f) { return { path: String(f.path || ""), text: String(f.text || "").slice(0, 4000) }; });
      if (files.some(function (f) { return !relPathOk(f.path); })) return { ok: false, why: "A Repro path is not allowed.", executes: false };
      spec.input = { title: String(input.title || c.title || "case").slice(0, 80), files: files, cmds: cmds };
    } else if (tool === "fixer") {
      spec.fn = "MeridianDiag.fixCase";
      spec.risk = "candidate";
      spec.effect = "Asks the existing Diagnose fixer for candidate file text. This module will not write those files.";
      var src = (input.files || []).slice(0, 4).map(function (f) { return { path: String(f.path || ""), text: String(f.text || f.broken || "").slice(0, 4000) }; });
      if (!src.length || src.some(function (f) { return !relPathOk(f.path); })) return { ok: false, why: "Fixer needs an allowed file.", executes: false };
      spec.input = { files: src, error: String(input.error || "").slice(0, 500), goal: String(input.goal || (c.mission && c.mission.goal) || "").slice(0, 300) };
    } else if (tool === "diagnose") {
      spec.fn = "";
      spec.risk = "blocked";
      spec.effect = "MeridianDoctor.diagnose needs the page's run callback. This module will not invent one. inspect reads text already stored.";
      spec.input = {};
    } else if (tool === "repair") {
      spec.fn = "MeridianRepair.repair";
      spec.risk = "sandbox";
      spec.effect = "Runs one baseline check, then at most " + (Number(input.budget) || 4) + " template repairs in the existing Sandbox. The clean source is not sent. Nothing is written to the project.";
      var broken = String(input.broken || "");
      var expect = String(input.expect || "");
      if (!broken || !expect) return { ok: false, why: "A repair fixture needs broken source and an expected stdout.", executes: false };
      if (!relPathOk(String(input.path || ""))) return { ok: false, why: "That fixture path is not allowed.", executes: false };
      spec.input = { lang: String(input.lang || ""), path: String(input.path), broken: broken.slice(0, 4000), expect: expect.slice(0, 500), error: String(input.error || "stdout differs").slice(0, 300), family: String(input.family || "").slice(0, 40), seed: Number(input.seed) || 1, strategy: input.strategy === "PROPERTY" ? "PROPERTY" : "TEMPLATE", budget: Math.min(4, Math.max(1, Math.floor(Number(input.budget) || 4))) };
    } else if (tool === "probe") {
      spec.fn = "jobOpen";
      spec.risk = "read";
      spec.effect = "Lists executable names on PATH and does not run them. Versions only a fixed safe list. It does not install packages.";
      spec.input = { kind: "read-only-discovery" };
    } else {
      spec.fn = "";
      spec.risk = "blocked";
      spec.effect = "Host commands stay on the existing broker. This adapter does not call MeridianWork.start.";
      spec.input = {};
    }
    var op = { id: idOf("op"), caseId: id, at: now(), tool: tool, status: "AWAITING_APPROVAL", fn: spec.fn, effect: spec.effect, risk: spec.risk, input: spec.input, approval: null, output: null, applied: false, executes: false, buildVerified: false };
    c.ops = c.ops || [];
    c.ops.push(op);
    caseEvent(c, "op", op.id + " prepared for " + tool + ". It is not approved.");
    commit();
    return { ok: true, executes: false, op: clone(op) };
  }
  function approveOp(id, opId) {
    var c = getCase(id), op = c && opOf(c, opId);
    if (!op) return { ok: false, why: "No such operation.", executes: false };
    if (op.status !== "AWAITING_APPROVAL") return { ok: false, why: "That operation is not waiting for approval.", executes: false };
    var token = { id: idOf("az"), caseId: c.sessionId, opId: op.id, tool: op.tool, inputHash: sha256Hex(canon(op.input || {})), at: now(), used: false };
    load().approvals[token.id] = token;
    op.approvalId = token.id;
    op.approval = { id: token.id, caseId: token.caseId, opId: token.opId, tool: token.tool, inputHash: token.inputHash, used: false };
    op.status = "APPROVED";
    caseEvent(c, "op", op.id + " approved. Only this operation.");
    commit();
    return { ok: true, executes: false, op: clone(op) };
  }
  function rejectOp(id, opId) {
    var c = getCase(id), op = c && opOf(c, opId);
    if (!op) return { ok: false, why: "No such operation.", executes: false };
    if (op.status !== "AWAITING_APPROVAL" && op.status !== "APPROVED") return { ok: false, why: "That operation can no longer be rejected.", executes: false };
    op.status = "REJECTED";
    var spent = op.approvalId && load().approvals[op.approvalId];
    if (spent) spent.used = true;
    if (op.approval) op.approval.used = true;
    caseEvent(c, "op", op.id + " rejected.");
    commit();
    return { ok: true, executes: false, op: clone(op) };
  }
  function cancelOp(id, opId) {
    var c = getCase(id), op = c && opOf(c, opId);
    if (!op) return { ok: false, why: "No such operation.", executes: false };
    if (op.status === "RESULT_CAPTURED" || op.status === "FAILED" || op.status === "REJECTED") return { ok: false, why: "That operation already finished.", executes: false };
    if (op.status === "RUNNING" && op.tool === "forge" && op.run && W.MeridianEngines && typeof W.MeridianEngines.stop === "function") {
      try { W.MeridianEngines.stop(op.run); } catch (e) { }
    }
    if (op.timer && typeof W.clearTimeout === "function") { try { W.clearTimeout(op.timer); } catch (e1) { } }
    op.status = "CANCELLED";
    var dropped = op.approvalId && load().approvals[op.approvalId];
    if (dropped) dropped.used = true;
    if (op.approval) op.approval.used = true;
    caseEvent(c, "op", op.id + " cancelled.");
    commit();
    return { ok: true, executes: false, op: clone(op) };
  }
  function finishOp(c, op, status, output, why) {
    op.status = status;
    op.output = output || null;
    op.why = why || "";
    op.applied = false;
    op.buildVerified = false;
    op.executes = false;
    if (status === "RESULT_CAPTURED") {
      addObservation(c.sessionId, { key: op.tool, value: status, text: (op.tool + " " + (why || status)).slice(0, 240), provenance: "INFERRED" });
      relateEvidence(c);
      op.reeval = chooseCheck(c);
    }
    caseEvent(c, "op", op.id + " " + status + ".");
    commit();
    return { ok: status === "RESULT_CAPTURED", executes: false, buildVerified: false, applied: false, op: clone(op) };
  }
  function runOp(id, opId) {
    var c = getCase(id), op = c && opOf(c, opId);
    if (!op) return { ok: false, why: "No such operation.", executes: false };
    if (op.status !== "APPROVED") return { ok: false, why: "This operation is not an unused approval.", status: "BLOCKED", executes: false };
    var token = op.approvalId && (load().approvals || {})[op.approvalId];
    if (!token || typeof token !== "object" || token.used || typeof token.tool !== "string" || typeof token.inputHash !== "string" || token.caseId !== c.sessionId || token.opId !== op.id) return { ok: false, why: "This operation has no unused approval.", status: "BLOCKED", executes: false };
    if (token.tool !== op.tool || token.inputHash !== sha256Hex(canon(op.input || {}))) {
      token.used = true;
      if (op.approval) op.approval.used = true;
      return finishOp(c, op, "BLOCKED", null, "The tool or the payload no longer matches the approval.");
    }
    token.used = true;
    if (op.approval) op.approval.used = true;
    op.status = "RUNNING";
    if (op.tool === "diagnose" || op.tool === "host") return finishOp(c, op, "BLOCKED", null, op.effect);
    if (op.tool === "probe") return runProbe(c, op);
    if (op.tool === "repair") return runRepair(c, op);
    var result, missing = "";
    try {
      if (op.tool === "forge") {
        var Ebp = W.MeridianEngines;
        if (!Ebp || typeof Ebp.has !== "function" || !Ebp.has("build", "program")) missing = "build.program is not loaded.";
        else { op.run = "lab-forge-" + op.id; result = Ebp.ask("build", "program", { prompt: op.input.prompt, whole: true }, { from: "labs", run: op.run }); }
      } else if (op.tool === "debug") {
        if (!MeridianPage.need("debug") || typeof MeridianPage.need("debug").open !== "function") missing = "MeridianDebug.open is not loaded.";
        else result = MeridianPage.need("debug").open({ file: op.input.file, line: op.input.line, lang: op.input.lang });
      } else if (op.tool === "repro") {
        if (!MeridianPage.need("repro") || typeof MeridianPage.need("repro").capture !== "function") missing = "MeridianRepro.capture is not loaded.";
        else result = MeridianPage.need("repro").capture(op.input);
      } else if (op.tool === "fixer") {
        if (!MeridianPage.need("diag") || typeof MeridianPage.need("diag").fixCase !== "function") missing = "MeridianDiag.fixCase is not loaded. No file was written.";
        else result = MeridianPage.need("diag").fixCase({ files: op.input.files.map(function (f) { return { path: f.path, broken: f.text }; }), error: { text: op.input.error }, goal: op.input.goal }, { candidates: 1 });
      }
    } catch (e) {
      return finishOp(c, op, "FAILED", null, String(e && e.message || e));
    }
    if (missing) return finishOp(c, op, "BLOCKED", null, missing);
    function take(value) {
      if (op.tool === "debug") {
        if (!value) return finishOp(c, op, "BLOCKED", null, "The Debugger page did not take the request.");
        return finishOp(c, op, "RESULT_CAPTURED", { opened: true }, "Debugger open returned. The program was not run.");
      }
      if (op.tool === "forge") {
        var out = value && value.output || {};
        var whyText = value && (value.why || value.evidence || out.note || out.evidence);
        var enough = !!(whyText || (out.files && out.files.length) || (value && value.stages && value.stages.length));
        var ok = !!(value && (value.state === "done" ? value.verdict === "pass" : value.ok) && enough);
        return finishOp(c, op, ok ? "RESULT_CAPTURED" : "FAILED", { ok: ok, sufficient: enough, why: whyText || "" }, ok ? "Forge returned evidence. This is not BUILD_VERIFIED." : "Forge did not return enough evidence to call this a pass.");
      }
      if (op.tool === "repro") {
        var good = !!(value && value.ok);
        return finishOp(c, op, good ? "RESULT_CAPTURED" : "FAILED", { ok: good, id: value && value.bundle && value.bundle.id || "" }, good ? "Repro capture returned." : (value && value.why) || "Repro did not capture.");
      }
      var files = value && value.files || [], E = eng(), patch = "";
      /* 3.0.15 (Engineering pane): the Fixer's candidate kept as a reviewable unified diff (sanitized), not dropped; still never written */
      if (E && W.MeridianSecrets) patch = files.map(function (f) { var was = (op.input.files || []).filter(function (x) { return x.path === f.path; })[0]; return was ? (E.diff.unified(f.path, was.text, String(f.text || "")) || "") : ""; }).join("");
      if (patch && W.MeridianSecrets) patch = MeridianSecrets.mask(patch).slice(0, 8000);
      return finishOp(c, op, "RESULT_CAPTURED", { changed: !!(value && value.changed), files: files.map(function (f) { return f.path; }), applied: false, patch: patch }, patch ? "Candidate diff kept for review. No file was written." : "Candidate text only. No file was written.");
    }
    if (result && typeof result.then === "function") {
      op.pending = true;
      commit();
      result.then(function (value) {
        op.pending = false;
        if (op.status !== "RUNNING") { commit(); return; }
        take(value);
      }, function (err) {
        op.pending = false;
        if (op.status !== "RUNNING") { commit(); return; }
        finishOp(c, op, "FAILED", null, String(err && err.message || err));
      });
      return { ok: true, pending: true, executes: false, buildVerified: false, op: clone(op) };
    }
    return take(result);
  }
  function inspectDiag(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    if (!MeridianPage.need("diag") || typeof MeridianPage.need("diag").readError !== "function" || typeof MeridianPage.need("diag").snapshot !== "function") return { ok: false, available: false, executes: false, why: "MeridianDiag read functions are not loaded. No probe was run." };
    var text = (c.observations || []).map(function (o) { return o.text; }).join("\n").slice(0, 4000);
    if (!text) return { ok: false, why: "No observation text to read.", executes: false };
    var err, snap, cls = null;
    try {
      err = MeridianPage.need("diag").readError(text);
      snap = MeridianPage.need("diag").snapshot({ cmd: "", out: text, exitKnown: false }, { getItem: function () { return "0"; }, setItem: function () { } });
      if (typeof MeridianPage.need("diag").classify === "function") cls = MeridianPage.need("diag").classify(snap);
    } catch (e) { return { ok: false, executes: false, why: String(e && e.message || e) }; }
    return { ok: true, executes: false, keyLine: err && err.keyLine || "", primary: cls && cls.primary || "", note: "Read from text already in the case. No probe script was run." };
  }
  function copyCase(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var n = clone(c);
    n.sessionId = idOf("eng");
    n.at = now();
    n.ops = (n.ops || []).map(function (op) {
      op.caseId = n.sessionId;
      op.approvalId = null;
      op.approval = null;
      if (op.status === "APPROVED" || op.status === "RUNNING") op.status = "AWAITING_APPROVAL";
      return op;
    });
    load().cases[n.sessionId] = n;
    caseEvent(n, "copy", "Copied from " + id + ". Approvals were not copied.");
    commit();
    return { ok: true, executes: false, caseId: n.sessionId, note: "History was copied. An approval stays on the original case and cannot be spent here." };
  }
  function replayCase(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var led = eventLedger(function (state) { state.n = (state.n || 0) + 1; return state; });
    (c.events || []).forEach(function (ev) { led.append({ type: ev.kind || "event", payload: {} }); });
    var replayed = led.replay({ n: 0 });
    return { ok: true, executes: false, count: (c.events || []).length, replayed: replayed.state.n, same: replayed.state.n === (c.events || []).length };
  }
  /* o.known === false: a synthetic training case, which has nothing to ask the library */
  function workCase(id, o) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    if (!c.mission || typeof c.mission !== "object" || typeof c.mission.goal !== "string") return { ok: false, why: "Record a goal before analysis.", executes: false, status: "BLOCKED", promoted: false };
    if (!Array.isArray(c.hypotheses)) c.hypotheses = [];
    if (!Array.isArray(c.observations)) c.observations = [];
    var others = listCases().filter(function (row) { return row.sessionId !== id && row.mission; });
    var bounded = false;
    if (others.length > 40) { others = others.slice(0, 40); bounded = true; }
    var docs = others.map(function (row) {
      return { id: row.sessionId, text: [row.mission.goal].concat((row.observations || []).map(function (o) { return o.key + " " + o.value + " " + o.text; })).join(" ") };
    });
    var found = docs.length ? bm25(docs, c.mission.goal) : { ok: true, ranked: [], status: "INCONCLUSIVE" };
    var knowledge = quiet || o && o.known === false ? null : learnKnown(id, [c.mission.goal].concat((c.observations || []).map(function (o) { return o.key + " " + o.value; })).join(" "));
    var tools = toolGlance(c.mission.goal);
    var mine = caseTokens(c);
    var similar = null;
    others.forEach(function (row) {
      var hit = minhash(mine, caseTokens(row));
      if (hit.jaccard > 0 && (!similar || hit.jaccard > similar.jaccard)) similar = { caseId: row.sessionId, estimate: hit.estimate, jaccard: hit.jaccard, method: "minhash", note: "Similarity is not identity and not causation." };
    });
    var baskets = others.concat([c]).filter(function (row) { return row.mission; }).map(caseBasket);
    var mined = fpGrowth(baskets, 2);
    relateEvidence(c);
    var chosen = chooseCheck(c);
    var pair = (mined.patterns || []).filter(function (p) { return p.items.length > 1 && (p.cases || []).indexOf(id) >= 0; })[0] || null;
    var candidate = pair ? gatePattern(pair, c.failedSignatures || []) : { ok: false, status: "BLOCKED", promoted: false, trust: "UNVERIFIED", why: "No cross-case pattern includes this case." };
    var gate = policyGate({ readOnly: true, approved: false }, { kind: "execute", scope: "host" });
    c.analysis = {
      at: now(), executes: false, promoted: false,
      retrieval: (found.ranked || []).slice(0, 5),
      bounded: bounded,
      knowledge: knowledge,
      tools: tools,
      similar: similar,
      mined: { method: mined.method, status: mined.status, promoted: false, patterns: (mined.patterns || []).slice(0, 8) },
      ranked: chosen.ranked || rankHypotheses(c.hypotheses || []),
      selection: chosen.selection || null,
      candidate: candidate,
      gate: gate
    };
    c.stage = "analysis";
    caseEvent(c, "analysis", "Analysis stored. No command was started and nothing was promoted.");
    commit();
    return { ok: true, executes: false, promoted: false, retrieval: c.analysis.retrieval, knowledge: knowledge, tools: tools, similar: similar, mined: c.analysis.mined, ranked: c.analysis.ranked, selection: c.analysis.selection, candidate: candidate, gate: gate };
  }
  /* ---------------------------------------------------------------- one question, one answer (lab.case, handed out by lab/lab)
     A case opened or continued from a description, a log, files or a link; the analysis this module already has is run on it, and
     every finding says where it is from:
       measured   a check really ran on the files given here (Android Lab's static checks), or an earlier recorded run of this case
       given      the words of the log that was handed in: read, not measured on this phone
       inferred   drawn from those words by rules; not a verdict
       library    a card, with the card's own status
     Nothing is built, run, approved, flashed or changed by it: an operation still waits for the owner in Labs, as before.
     verdict: "fail" the checks found errors, "pass" they ran and found none, "" nothing was checked. */
  function logFacts(text) {
    var out = [], seen = {}, bad = /\b(error|fatal|panic|exception|denied|failed|failure|cannot|undefined reference|not found|abort|segfault|SIG[A-Z]{3,4}|avc:)\b/i;
    redactString(text).split("\n").forEach(function (l, i) {
      var t = l.replace(/\s+/g, " ").trim().slice(0, 240), k = t.replace(/\d+/g, "#");
      if (t.length < 6 || !bad.test(t) || seen[k] || out.length >= 8) return;
      seen[k] = 1; out.push({ line: i + 1, text: t });
    });
    return out;
  }
  function filesNamed(text) { var m = String(text || "").match(/(?<![\w.+\/-])[\w.+\/-]+\.(?:dtsi?|dtso|rc|bp|mk|te|xml|java|kt|cpp|cc|c|h|aidl|hal|fragment|patch|gradle)\b/g) || [], out = []; m.forEach(function (f) { f = f.replace(/^\/+/, ""); if (out.indexOf(f) < 0) out.push(f); }); return out.slice(0, 6); }
  function askCase(input, ctx) {
    input = input || {};
    var text = String(input.text || "").trim(), log = String(input.log || ""), files = Array.isArray(input.files) ? input.files : [], id = String(input.caseId || ""), E = eng(), c;
    if (id) { c = getCase(id); if (!c) return Promise.reject(new Error("There is no case " + id + " in Android Lab. Leave the case out to open a new one.")); if (c.status === "ARCHIVED") return Promise.reject(new Error("That case is archived. Open a new one.")); }
    else {
      if (!text && !log.trim() && !files.length) return Promise.reject(new Error("Say what is wrong, or give the log or the files."));
      c = getCase(openCase({ title: input.title || redactString(text || files.length && files[0].path || "A log to read").split("\n")[0].slice(0, 80) }).case.sessionId);
      id = c.sessionId;
    }
    var findings = [], used = [], notes = [];
    function add(from, what, x) { findings.push(Object.assign({ from: from, text: String(what).slice(0, 400) }, x || {})); }
    if (text || !c.mission) intake(id, redactString(text || "Find out what this " + (log.trim() ? "log" : "set of files") + " says is wrong."));
    var facts = logFacts(log);
    facts.forEach(function (f) {
      add("given", f.text, { line: f.line, what: "log" });
      if (!c.observations.some(function (o) { return o.text === f.text; })) addObservation(id, { key: "log", value: String(f.line), text: f.text, provenance: "INFERRED" });
    });
    if (log.trim() && !facts.length) notes.push("No line of the log looks like an error.");
    /* the Fixer's reader of an error, on the words of the case (its functions that only read) */
    var d = c.observations.length ? inspectDiag(id) : null;
    if (d && d.ok && (d.keyLine || d.primary)) add("inferred", (d.keyLine ? "The line that matters most: " + d.keyLine : "") + (d.primary ? (d.keyLine ? ". " : "") + "Kind of failure: " + d.primary : ""));
    else { var kind = classifySymptom([c.mission.goal, log].join(" ")).labels.filter(function (l) { return l !== "unknown"; }); if (kind.length) add("inferred", "By its words it is about: " + kind.join(", ") + "."); }
    /* files: a task of the engineering layer, with its static checks, linked to the case */
    var verdict = "", checked = null, lad = null;
    if (files.length) {
      if (!E) notes.push("The engineering checks are not on this page, so the files were not checked.");
      else {
        var made = E.tasks.create({ title: c.title, goal: c.mission.goal, files: files.map(function (f) { return { path: String(f.path || ""), text: String(f.text == null ? "" : f.text) }; }) });
        if (!made.ok) notes.push("The files were not checked: " + made.why); else { c.taskId = made.task.id; caseEvent(c, "files", files.length + " file(s) in engineering task " + c.taskId + "."); }
      }
    }
    if (c.taskId && E && E.tasks.get(c.taskId)) {
      checked = E.tasks.check(c.taskId);
      if (checked && checked.ok) {
        verdict = checked.status === "PASS" ? "pass" : "fail"; used.push("android-lab checks");
        [].concat.apply([], checked.result.files.map(function (f) { return f.findings; })).concat(checked.result.cross || []).filter(function (f) { return f.level === "error" || f.level === "warn"; }).slice(0, 20)
          .forEach(function (f) { add("measured", f.file + (f.line ? ":" + f.line : "") + " " + f.msg, { file: f.file, line: f.line, level: f.level, rule: f.rule }); });
        if (verdict === "pass") add("measured", "Android Lab's static checks found no error in " + checked.result.files.length + " file(s).", { level: "ok" });
      }
      lad = E.tasks.ladder(c.taskId);
      var run = (E.tasks.get(c.taskId).runs || []).slice(-1)[0];
      if (run) add("measured", "Last recorded " + run.kind + ": " + run.status + (run.why ? ". " + run.why : ""), { at: run.at });
    }
    workCase(id, { known: false });
    var link = /https:\/\/[^\s"'<>()]+/.exec(String(input.url || text)), R = link && W.MeridianEngines.has("research", "read") ? ctx.ask("research", "read", { url: link[0].replace(/[.,;:!?]+$/, ""), chars: 4000 }) : Promise.resolve(null);
    return R.then(function (r) {
      var o = r && r.output, q = [c.mission.goal].concat(facts.slice(0, 2).map(function (f) { return f.text; }), findings.filter(function (f) { return f.level === "error"; }).slice(0, 2).map(function (f) { return f.text; })).join(" ").slice(0, 600);
      if (r) { if (o && o.text) { used.push(o.url); add("given", "Read " + (o.title || o.url) + (o.date ? " (" + o.date + ")" : "") + ": " + o.text.replace(/\s+/g, " ").slice(0, 220), { what: "page", url: o.url }); } else notes.push("The link was not read: " + (o && o.note || r.why)); }
      return ctx.ask("knowledge", "find", { q: q, task: true, room: "small", app: "parallel", career: 3 });
    }).then(function (r) {
      var k = knowledgeOf(r, c.mission.goal);
      c.analysis.knowledge = k;
      if (!r.output) notes.push("The library gave no answer: " + (r.why || "no reason") + ".");
      k.sources.forEach(function (s) { add("library", s.title, { id: s.id, status: s.status || s.from, kind: s.from }); });
      used = used.concat(k.used);
      var stage = function (n) { return !!(lad && lad.stages.filter(function (s) { return s.stage === n && s.held; })[0]); }, errors = findings.filter(function (f) { return f.level === "error"; }), named = filesNamed(log + " " + text);
      var built = stage("BUILD_VERIFIED"), next;
      if (errors.length) next = { text: "Open Labs, Engineer, Engineering and tap Ask the Fixer for these " + errors.length + " error(s). It writes a proposed change; nothing is applied until you approve it.", owner: true };
      else if (verdict === "pass" && !built) next = { text: "Build it: Labs, Engineer, Engineering, Build. It runs in Termux's Repro Lab, not on the device.", owner: true };
      else if (built) next = { text: "It builds. Trying it on a phone is yours: import that result in Labs, Engineer, Engineering.", owner: true };
      else if (named.length) next = { text: "Give the text of " + named.slice(0, 3).join(", ") + ": then the files themselves can be checked.", owner: false };
      else if (facts.length) next = { text: "Give the file the error is about, or a longer part of the log with the lines before the first error.", owner: false };
      else next = { text: "Give the log or the files. From a description alone nothing can be checked.", owner: false };
      var done = built ? "The build passed twice in Repro Lab." : stage("HOST_TESTED") ? "Real tools passed in Termux; it was not tried on a device." : verdict ? "Only the static checks ran. Nothing was built and nothing was tried on a device." : "Nothing was checked, built or tried on a device.";
      c.answer = { at: now(), verdict: verdict, findings: findings.slice(0, 40), notes: notes, next: next, done: done };
      caseEvent(c, "answer", findings.length + " finding(s). " + done);
      commit(); if (ui && ui.root && ui.pane === "engine" && ui.eng === "overview" && ui.caseId === id && !typing()) render();
      return { verdict: verdict, caseId: id, taskId: c.taskId || "", title: c.title, findings: clone(c.answer.findings), notes: notes, next: next, built: built, proven: stage("DEVICE_TESTED"), done: done, used: used,
        evidence: { checks: verdict ? "Android Lab's static checks on the files" : "none ran", done: done, library: k.searched } };
    });
  }
  /* the owner is writing in one of the page's fields: it is not drawn again under their fingers */
  function typing() { var a = W.document && W.document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || "") && ui.root.contains && ui.root.contains(a)); }
  var FROM = { measured: "measured", given: "from what you gave", inferred: "inferred", library: "library" };
  function answerHtml(c) {
    var a = c && c.answer; if (!a) return "";
    return "<h2>What was found</h2><ul>" + a.findings.map(function (f) { return "<li>" + badge(FROM[f.from] || f.from) + " " + esc(f.text) + (f.status ? " <span class=\"mal-k\">" + esc(f.status) + "</span>" : "") + "</li>"; }).join("") + "</ul>"
      + (a.findings.length ? "" : "<p class=\"mal-k\">Nothing was found in what was given.</p>") + a.notes.map(function (n) { return "<p class=\"mal-k\">" + esc(n) + "</p>"; }).join("")
      + "<p><b>Next:</b> " + esc(a.next.text) + "</p><p class=\"mal-k\">" + esc(a.done) + "</p>";
  }
  function enqueueCase(id) {
    var job = { id: idOf("an"), cancelled: false, status: "queued", async: false, result: null, executes: false };
    function run() {
      if (job.cancelled) { job.status = "cancelled"; return; }
      job.result = workCase(id);
      job.status = job.result && job.result.ok === false ? "failed" : "done";
      if (ui && ui.root) render();
    }
    pendingJobs.push(job);
    if (typeof W.setTimeout === "function") {
      job.async = true;
      job.timer = W.setTimeout(run, 0);
    } else run();
    return job;
  }
  function stopJobs() {
    pendingJobs.forEach(function (job) {
      job.cancelled = true;
      if (job.status === "queued") job.status = "cancelled";
      if (job.timer && typeof W.clearTimeout === "function") { try { W.clearTimeout(job.timer); } catch (e) { } }
    });
    pendingJobs = [];
  }
  function cancelJob(job) {
    if (!job) return { ok: false, why: "No analysis job.", executes: false };
    job.cancelled = true;
    if (job.timer && typeof W.clearTimeout === "function") W.clearTimeout(job.timer);
    if (job.status === "queued") job.status = "cancelled";
    return { ok: true, status: job.status, executes: false, note: "Cancellation stops a queued analysis turn. It does not kill a Termux process." };
  }
  function nextCheck(id) {
    var c = getCase(id);
    if (!c || !c.plan) return { ok: false, why: "No plan.", executes: false };
    var chosen = chooseCheck(c);
    var used = {};
    (c.tests || []).forEach(function (t) { if (t.stepId) used[t.stepId] = 1; });
    var step = null;
    if (chosen.ok && chosen.selection) {
      c.plan.steps.forEach(function (s) { if (!step && !used[s.id] && s.id === "falsify" && s.risk === "read") step = s; });
    }
    if (!step) c.plan.steps.forEach(function (s) { if (!step && !used[s.id] && s.risk === "read") step = s; });
    if (!step) return { ok: true, executes: false, check: null, why: "No unread read-only step.", selection: chosen.selection || null };
    return { ok: true, executes: false, basis: step.id === "falsify" && chosen.selection ? chosen.selection.basis : "heuristic", selection: chosen.selection || null, check: { id: step.id, proves: step.proves, cannot: step.cannot, risk: "read" } };
  }
  function addDecision(id, d) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    d = d || {};
    var ids = Array.isArray(d.evidenceIds) ? d.evidenceIds.filter(Boolean).slice(0, 12) : [];
    if (!ids.length) return { ok: false, why: "A decision needs evidence ids. A confidence score is not enough.", executes: false };
    var rec = { id: idOf("dec"), text: String(d.text || "").slice(0, 240), evidenceIds: ids, at: now() };
    c.decisions.push(rec);
    caseEvent(c, "decision", rec.id + " stored with evidence links.");
    commit();
    return { ok: true, decision: clone(rec), executes: false };
  }
  function evidenceGraph(id) {
    var c = getCase(id);
    if (!c) return { ok: false, why: "No such case.", executes: false };
    var nodes = [], edges = [];
    if (c.mission) nodes.push({ id: "mission", kind: "mission" });
    (c.hypotheses || []).forEach(function (h) {
      nodes.push({ id: h.id, kind: "hypothesis" });
      if (c.mission) edges.push({ from: "mission", to: h.id, rel: "explains" });
    });
    (c.tests || []).forEach(function (t) { nodes.push({ id: t.id, kind: "check", mode: t.modeLabel || "" }); });
    (c.observations || []).forEach(function (o) { nodes.push({ id: o.id, kind: "observation", grade: o.grade }); });
    (c.decisions || []).forEach(function (d) {
      nodes.push({ id: d.id, kind: "decision" });
      d.evidenceIds.forEach(function (eid) { edges.push({ from: eid, to: d.id, rel: "supports" }); });
    });
    return { ok: true, executes: false, nodes: nodes, edges: edges };
  }
  var KERNEL_VERSION = "1.0.0";
  function engineRegistry() {
    return [
      { id: "kernel.graph", version: KERNEL_VERSION, capabilities: ["dag", "scc", "path"], limits: ["at most 64 nodes"] },
      { id: "kernel.retrieve", version: KERNEL_VERSION, capabilities: ["bm25"], limits: ["in-memory corpus; SQLite FTS5 is not in this runtime"] },
      { id: "kernel.fingerprint", version: KERNEL_VERSION, capabilities: ["mask"], limits: ["rule mask, not MinHash"] },
      { id: "kernel.rank", version: KERNEL_VERSION, capabilities: ["heuristic"], limits: ["not a probability"] },
      { id: "kernel.plan", version: KERNEL_VERSION, capabilities: ["dag"], limits: ["does not execute"] },
      { id: "kernel.evidence", version: KERNEL_VERSION, capabilities: ["qualify", "bus"], limits: ["ids are immutable"] },
      { id: "kernel.ledger", version: KERNEL_VERSION, capabilities: ["append", "replay"], limits: ["caller bounds the log"] },
      { id: "kernel.policy", version: KERNEL_VERSION, capabilities: ["gate"], limits: ["read-only unless the scope was approved"] },
      { id: "kernel.mine", version: KERNEL_VERSION, capabilities: ["fp-growth", "apriori"], limits: ["48 baskets, 24 items, depth 8; over the cap is refused, not truncated into a false result"] },
      { id: "kernel.similarity", version: KERNEL_VERSION, capabilities: ["minhash", "jaccard"], limits: ["64 hashes; an estimate, not an identity"] },
      { id: "kernel.gain", version: KERNEL_VERSION, capabilities: ["entropy", "heuristic"], limits: ["entropy only when weights are supplied; weights are not calibrated probabilities"] },
      { id: "kernel.structure", version: KERNEL_VERSION, capabilities: ["import-scan", "scc"], limits: ["line scan, not Tree-sitter"] }
    ];
  }
  function findEngine(id) {
    var list = engineRegistry(), i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function taskGraph(nodes, edges) {
    var ids = {}, i, e;
    nodes = nodes || [];
    edges = edges || [];
    if (nodes.length > 64 || edges.length > 128) return { ok: false, status: "BLOCKED", why: "Graph is over the bound.", executes: false };
    for (i = 0; i < nodes.length; i++) {
      if (!nodes[i] || !nodes[i].id || ids[nodes[i].id]) return { ok: false, status: "BLOCKED", why: "Duplicate or empty node.", executes: false };
      ids[nodes[i].id] = { indeg: 0, next: [] };
    }
    for (i = 0; i < edges.length; i++) {
      e = edges[i];
      if (!ids[e.from] || !ids[e.to]) return { ok: false, status: "BLOCKED", why: "Edge leaves the graph.", executes: false };
      if (e.from === e.to) return { ok: false, status: "BLOCKED", why: "Cycle.", cycle: [e.from], executes: false };
      ids[e.from].next.push(e.to);
      ids[e.to].indeg += 1;
    }
    var ready = [], order = [], n, left;
    Object.keys(ids).forEach(function (k) { if (ids[k].indeg === 0) ready.push(k); });
    while (ready.length) {
      ready.sort();
      n = ready.shift();
      order.push(n);
      ids[n].next.forEach(function (m) {
        ids[m].indeg -= 1;
        if (ids[m].indeg === 0) ready.push(m);
      });
    }
    if (order.length !== nodes.length) {
      left = Object.keys(ids).filter(function (k) { return order.indexOf(k) < 0; });
      return { ok: false, status: "BLOCKED", why: "Cycle.", cycle: left, order: order, executes: false };
    }
    return { ok: true, status: "PASS", order: order, ready: order.length ? [order[0]] : [], executes: false };
  }
  function stronglyConnected(nodes, edges) {
    var adj = {}, index = {}, low = {}, stack = [], on = {}, idx = 0, sccs = [];
    (nodes || []).forEach(function (n) { adj[n.id] = []; });
    (edges || []).forEach(function (e) { if (adj[e.from] && adj[e.to]) adj[e.from].push(e.to); });
    function strong(v) {
      index[v] = low[v] = idx++;
      stack.push(v);
      on[v] = true;
      (adj[v] || []).forEach(function (w) {
        if (index[w] == null) { strong(w); low[v] = Math.min(low[v], low[w]); }
        else if (on[w]) low[v] = Math.min(low[v], index[w]);
      });
      if (low[v] === index[v]) {
        var comp = [], w;
        do { w = stack.pop(); on[w] = false; comp.push(w); } while (w !== v);
        if (comp.length > 1 || (adj[v] || []).indexOf(v) >= 0) sccs.push(comp.sort());
      }
    }
    (nodes || []).forEach(function (n) { if (n && index[n.id] == null) strong(n.id); });
    return { ok: true, executes: false, cycles: sccs, method: "tarjan" };
  }
  function shortestPath(nodes, edges, from, to, limit) {
    var adj = {}, q, seen, steps, path, last;
    limit = limit || 16;
    (nodes || []).forEach(function (n) { adj[n.id] = []; });
    (edges || []).forEach(function (e) { if (adj[e.from]) adj[e.from].push(e.to); });
    if (!adj[from] || !adj[to]) return { ok: false, status: "BLOCKED", why: "Endpoint missing.", executes: false };
    q = [[from]];
    seen = {};
    seen[from] = 1;
    steps = 0;
    while (q.length && steps < limit * 8) {
      path = q.shift();
      steps += 1;
      last = path[path.length - 1];
      if (last === to) return { ok: true, status: "PASS", path: path, executes: false, bounded: true };
      if (path.length >= limit) continue;
      (adj[last] || []).forEach(function (n) {
        if (seen[n]) return;
        seen[n] = 1;
        q.push(path.concat([n]));
      });
    }
    return { ok: true, status: "INCONCLUSIVE", path: [], why: "No path within the bound.", executes: false };
  }
  function tokenize(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  }
  function bm25(docs, query) {
    var k1 = 1.2, b = 0.75, q = tokenize(query), i, N, lens, avg, df, tf, ranked;
    if (!q.length) return { ok: false, status: "BLOCKED", why: "Empty query.", ranked: [], executes: false };
    docs = (docs || []).slice(0, 200);
    N = docs.length;
    if (!N) return { ok: true, status: "INCONCLUSIVE", ranked: [], why: "No documents.", executes: false, method: "BM25" };
    lens = docs.map(function (d) { return tokenize(d.text).length || 1; });
    avg = lens.reduce(function (a, n) { return a + n; }, 0) / N;
    df = {};
    tf = docs.map(function (d) {
      var bag = {};
      tokenize(d.text).forEach(function (t) { bag[t] = (bag[t] || 0) + 1; });
      return bag;
    });
    for (i = 0; i < N; i++) Object.keys(tf[i]).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
    function idf(t) {
      var n = df[t] || 0;
      return Math.log(1 + (N - n + 0.5) / (n + 0.5));
    }
    ranked = docs.map(function (d, ix) {
      var score = 0, matched = [];
      q.forEach(function (t) {
        var f = tf[ix][t] || 0, denom;
        if (!f) return;
        matched.push(t);
        denom = f + k1 * (1 - b + b * lens[ix] / avg);
        score += idf(t) * (f * (k1 + 1)) / denom;
      });
      return { id: d.id, score: Math.round(score * 1000) / 1000, matched: matched, factors: { terms: matched.slice(), length: lens[ix] } };
    }).filter(function (r) { return r.score > 0; });
    ranked.sort(function (x, y) { return y.score - x.score || String(x.id).localeCompare(String(y.id)); });
    return { ok: true, status: ranked.length ? "PASS" : "INCONCLUSIVE", ranked: ranked.slice(0, 12), method: "BM25", k1: k1, b: b, note: "Rank is a retrieval heuristic, not truth.", executes: false };
  }
  function fingerprint(text) {
    var masked = String(text || "")
      .replace(/\b\d{4}-\d{2}-\d{2}[tT ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g, "<time>")
      .replace(/\b0x[0-9a-fA-F]+\b/g, "<addr>")
      .replace(/(?:\/[\w.+-]+)+/g, "<path>")
      .replace(/:(\d+)(?::(\d+))?/g, ":<line>")
      .replace(/\b[0-9a-f]{8,}\b/gi, "<id>")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 500);
    return { ok: true, executes: false, fingerprint: masked, hash: sha256Hex(masked), method: "mask-volatile" };
  }
  function rankHypotheses(list) {
    function uniq(refs, want) {
      var seen = {}, n = 0;
      (refs || []).forEach(function (s) {
        if (!s) return;
        var key = typeof s === "string" ? s : (s.key || s.id);
        var mode = typeof s === "string" ? "" : s.mode;
        var direct = mode !== "SIMULATED";
        if (want === "direct" && !direct) return;
        if (want === "sim" && direct) return;
        var k = key;
        if (seen[k]) return;
        seen[k] = 1;
        n++;
      });
      return n;
    }
    return (list || []).map(function (h) {
      var support = h.support || [];
      var contradict = h.contradict || [];
      var simulated = uniq(support, "sim");
      var direct = uniq(support, "direct");
      var against = uniq(contradict);
      var score = direct * 2 + simulated - against * 3 + (h.falsify ? 1 : 0);
      return { id: h.id, score: score, factors: { support: direct + simulated, direct: direct, simulated: simulated, contradict: against, falsify: h.falsify ? 1 : 0 }, basis: "heuristic", notProbability: true, weakened: against > direct + simulated };
    }).sort(function (a, b) { return b.score - a.score || String(a.id).localeCompare(String(b.id)); });
  }
  function checkPriority(check) {
    var d, r, cost, risk, pen, denom, score;
    check = check || {};
    if (check.unsafe) return { ok: false, status: "BLOCKED", why: "Unsafe check rejected.", executes: false };
    d = Number(check.discrimination) || 0;
    r = Number(check.relevance) || 0;
    cost = Number(check.cost) || 1;
    risk = Number(check.riskWeight) || 1;
    pen = Number(check.penalty) || 0;
    denom = cost + risk + pen;
    if (!(denom > 0)) denom = 1;
    score = (d * r) / denom;
    return { ok: true, executes: false, score: Math.round(score * 1000) / 1000, factors: { discrimination: d, relevance: r, cost: cost, risk: risk, penalty: pen }, basis: "heuristic" };
  }
  function qualifyEvidence(rec) {
    var allowed = { SOURCE_FACT: 1, LOG_OBSERVATION: 1, TEST_RESULT: 1, HOST_OBSERVATION: 1, DEVICE_OBSERVATION: 1, SIMULATION_RESULT: 1, MODEL_SUGGESTION: 1, INFERENCE: 1, USER_ASSERTION: 1 };
    var type, qual, mode;
    rec = rec || {};
    type = rec.type;
    if (!allowed[type]) return { ok: false, status: "BLOCKED", why: "Unknown evidence type.", executes: false };
    qual = "Unverified";
    if (type === "SOURCE_FACT" || type === "LOG_OBSERVATION" || type === "HOST_OBSERVATION" || type === "DEVICE_OBSERVATION") qual = "Direct";
    if (type === "TEST_RESULT") qual = rec.repeated ? "Reproduced" : "Direct";
    if (type === "INFERENCE" || type === "SIMULATION_RESULT") qual = "Derived";
    mode = type === "SIMULATION_RESULT" ? "SIMULATED" : (rec.mode || "INSPECTED");
    return { ok: true, executes: false, record: { type: type, qualification: qual, mode: mode, limitations: type === "SIMULATION_RESULT" ? ["SIMULATED. Not a device or host result."] : (type === "MODEL_SUGGESTION" ? ["Model suggestion. Not a fact."] : []) } };
  }
  function evidenceBus() {
    var items = {};
    return {
      publish: function (rec) {
        var q = qualifyEvidence(rec), id, stored;
        if (!q.ok) return q;
        id = rec.id || idOf("ev");
        if (items[id]) return { ok: false, status: "BLOCKED", why: "Evidence id already exists. It was not overwritten.", id: id, executes: false };
        stored = q.record;
        stored.id = id;
        stored.text = redactString(rec.text || "").slice(0, 500);
        stored.source = String(rec.source || "").slice(0, 160);
        items[id] = stored;
        return { ok: true, status: "PASS", id: id, record: clone(stored), executes: false };
      },
      get: function (id) { return items[id] ? clone(items[id]) : null; },
      contradict: function (a, b) {
        if (!items[a] || !items[b]) return { ok: false, why: "Missing evidence.", executes: false };
        items[a].contradictedBy = items[a].contradictedBy || [];
        items[b].contradictedBy = items[b].contradictedBy || [];
        if (items[a].contradictedBy.indexOf(b) < 0) items[a].contradictedBy.push(b);
        if (items[b].contradictedBy.indexOf(a) < 0) items[b].contradictedBy.push(a);
        items[a].qualification = "Contradicted";
        items[b].qualification = "Contradicted";
        return { ok: true, executes: false };
      }
    };
  }
  function eventLedger(reduce) {
    var events = [], seq = 0;
    return {
      append: function (ev) {
        var row;
        if (!ev || !ev.type) return { ok: false, status: "BLOCKED", why: "Event needs a type.", executes: false };
        if (events.length >= 200) return { ok: false, status: "BLOCKED", why: "Ledger is at its cap.", executes: false };
        seq += 1;
        row = { seq: seq, type: String(ev.type).slice(0, 40), actor: String(ev.actor || "engine").slice(0, 40), payload: ev.payload || {} };
        events.push(row);
        return { ok: true, event: clone(row), executes: false };
      },
      replay: function (seed) {
        var state = clone(seed || {});
        events.forEach(function (ev) { state = reduce(state, ev); });
        return { ok: true, state: state, count: events.length, executes: false };
      }
    };
  }
  function policyGate(policy, action) {
    policy = policy || { readOnly: true, approved: false };
    action = action || {};
    if (action.kind === "inspect" || action.kind === "plan" || action.kind === "simulate") return { ok: true, status: "PASS", executes: false, why: "Read-only. Nothing was started." };
    if (action.kind === "execute") {
      if (!policy.approved || policy.scope !== action.scope) return { ok: false, status: "BLOCKED", why: "Host execution needs an approval whose scope matches this action.", executes: false };
      return { ok: true, status: "PASS", executes: false, why: "Approved. The existing broker is still the only runner." };
    }
    return { ok: false, status: "BLOCKED", why: "Unknown action.", executes: false };
  }
  function parseMission(text) {
    var raw = String(text || "").trim(), forbidden = [], target = "", m;
    if (!raw) return { ok: false, status: "BLOCKED", why: "Missing goal.", executes: false };
    if (/flash/i.test(raw) && /without|do not|don't|no\b/i.test(raw)) forbidden.push("flash");
    if (/read-only|read only|do not edit/i.test(raw)) forbidden.push("edit");
    m = raw.match(/\b(boot|build|audio|gpu|kernel|vendor)\b/i);
    if (m) target = m[1].toLowerCase();
    return { ok: true, status: target ? "PARTIAL" : "INCONCLUSIVE", executes: false, objective: raw.slice(0, 240), target: target, ambiguous: !target, forbidden: forbidden, unknowns: target ? [] : ["target"] };
  }
  function scanImports(text) {
    var mapped = mapSources([{ path: "file", text: text }]);
    return { ok: mapped.ok !== false, executes: false, edges: mapped.edges || [], parser: "line-scan", complete: false, ast: false, note: mapped.note || "Not Tree-sitter." };
  }
  function apriori(baskets, minSupport) {
    var tx = (baskets || []).slice(0, 40).map(function (b) {
      var seen = {}, out = [];
      (b || []).forEach(function (item) {
        item = String(item || "").slice(0, 40);
        if (!item || seen[item]) return;
        seen[item] = 1;
        out.push(item);
      });
      return out.sort();
    });
    minSupport = minSupport || 2;
    if (tx.length < 2) {
      var once = {};
      (tx[0] || []).forEach(function (item) { once[item] = 1; });
      return {
        ok: true, executes: false, method: "apriori", minSupport: minSupport, promoted: false,
        patterns: Object.keys(once).sort().map(function (k) { return { items: [k], support: 1, label: "SINGLE_CASE_INSIGHT", promoted: false }; }),
        note: "One basket. Not a general rule. Nothing is promoted."
      };
    }
    function supportOf(items) {
      var n = 0;
      tx.forEach(function (basket) {
        if (items.every(function (it) { return basket.indexOf(it) >= 0; })) n += 1;
      });
      return n;
    }
    var counts = {}, frequent = [];
    tx.forEach(function (basket) { basket.forEach(function (it) { counts[it] = (counts[it] || 0) + 1; }); });
    Object.keys(counts).sort().forEach(function (it) { if (counts[it] >= minSupport && frequent.length < 12) frequent.push(it); });
    var patterns = frequent.map(function (it) { return { items: [it], support: counts[it], label: "CANDIDATE", promoted: false }; });
    var i, j, pair, sup;
    for (i = 0; i < frequent.length; i++) {
      for (j = i + 1; j < frequent.length; j++) {
        pair = [frequent[i], frequent[j]];
        sup = supportOf(pair);
        if (sup >= minSupport) patterns.push({ items: pair, support: sup, label: "CANDIDATE", promoted: false });
      }
    }
    patterns.sort(function (a, b) { return b.support - a.support || a.items.join("+").localeCompare(b.items.join("+")); });
    return { ok: true, executes: false, method: "apriori", minSupport: minSupport, promoted: false, patterns: patterns, note: "Bounded Apriori. Not FP-Growth. Nothing is promoted." };
  }
  function ddmin(input, predicate) {
    if (!Array.isArray(input) || typeof predicate !== "function") return { ok: false, status: "BLOCKED", why: "Need a list and a predicate.", executes: false };
    if (input.length > 64) return { ok: false, status: "BLOCKED", why: "Input is over the bound.", executes: false };
    var calls = 0;
    function fails(xs) {
      calls += 1;
      if (calls > 240) return false;
      try { return !!predicate(xs); } catch (e) { return false; }
    }
    if (!fails(input)) return { ok: false, status: "BLOCKED", why: "The full input does not fail, so it was not minimized.", executes: false };
    var current = input.slice(), n = 2;
    while (current.length >= 2) {
      var chunk = Math.max(1, Math.floor(current.length / n));
      var start = 0, reduced = false, i, end, subset, complement;
      for (i = 0; i < n && start < current.length; i++) {
        end = i === n - 1 ? current.length : Math.min(current.length, start + chunk);
        subset = current.slice(start, end);
        if (subset.length && subset.length < current.length && fails(subset)) { current = subset; n = 2; reduced = true; break; }
        start = end;
      }
      if (reduced) continue;
      start = 0;
      for (i = 0; i < n && start < current.length; i++) {
        end = i === n - 1 ? current.length : Math.min(current.length, start + chunk);
        complement = current.slice(0, start).concat(current.slice(end));
        if (complement.length && complement.length < current.length && fails(complement)) { current = complement; n = Math.max(2, n - 1); reduced = true; break; }
        start = end;
      }
      if (reduced) continue;
      if (n >= current.length) break;
      n = Math.min(current.length, n * 2);
    }
    return { ok: true, status: "PASS", input: current, calls: calls, method: "ddmin", executes: false };
  }
  function ochiai(spectra) {
    if (!spectra || !spectra.statements || !spectra.statements.length || !(Number(spectra.totalFailed) > 0)) {
      return { ok: false, status: "BLOCKED", why: "No failing-test spectra. Ochiai was not applied.", ranked: [], method: "ochiai", executes: false };
    }
    var nf = Number(spectra.totalFailed);
    var ranked = spectra.statements.map(function (s) {
      var ncf = Number(s.failed) || 0, ncs = Number(s.passed) || 0;
      var denom = Math.sqrt(nf * (ncf + ncs));
      return { id: s.id, score: Math.round((denom ? ncf / denom : 0) * 1000) / 1000, factors: { failedCovering: ncf, passedCovering: ncs, totalFailed: nf } };
    }).sort(function (a, b) { return b.score - a.score || String(a.id).localeCompare(String(b.id)); });
    return { ok: true, status: "PASS", ranked: ranked, method: "ochiai", executes: false, note: "Coverage suspicion only. Not a root cause." };
  }
  function contractEnvelope(req) {
    var modes = { INSPECTED: 1, SIMULATED: 1, HOST_EXECUTED: 1, DEVICE_OBSERVED: 1, CANDIDATE_ONLY: 1, RECHECKED: 1 };
    req = req || {};
    if (!req.engineId || !req.caseId) return { ok: false, status: "BLOCKED", why: "An engine id and a case id are required.", executes: false };
    if (req.mode && !modes[req.mode]) return { ok: false, status: "BLOCKED", why: "Unknown mode.", executes: false };
    if (!findEngine(req.engineId)) return { ok: false, status: "BLOCKED", why: "That engine is not registered.", executes: false };
    return { ok: true, status: "PASS", schemaVersion: 1, engine: findEngine(req.engineId), executes: false };
  }
  function uniqTokens(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (x) { x = String(x); if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }
  function jaccard(a, b) {
    var A = uniqTokens(a), B = uniqTokens(b), set = {}, inter = 0, i;
    for (i = 0; i < A.length; i++) set[A[i]] = 1;
    for (i = 0; i < B.length; i++) if (set[B[i]] === 1) { inter++; set[B[i]] = 2; }
    var union = A.length + B.length - inter;
    return union ? inter / union : 1;
  }
  function minhash(a, b, k) {
    var A = uniqTokens(a), B = uniqTokens(b);
    k = Math.min(k || 32, 64);
    if (!A.length || !B.length) return { ok: true, estimate: 0, jaccard: jaccard(A, B), method: "minhash", hashes: k, executes: false };
    var P = 2147483647;
    function tokenHash(s) {
      var h = 2166136261, i;
      for (i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
      return h >>> 0;
    }
    function sig(set) {
      var out = [], i, t, best, hv;
      for (i = 0; i < k; i++) {
        best = P;
        for (t = 0; t < set.length; t++) {
          hv = (Math.imul((i * 2 + 1) | 0, tokenHash(set[t]) | 0) + (i * 3 + 7)) % P;
          if (hv < 0) hv += P;
          if (hv < best) best = hv;
        }
        out.push(best);
      }
      return out;
    }
    var left = sig(A), right = sig(B), match = 0, n;
    for (n = 0; n < k; n++) if (left[n] === right[n]) match++;
    return { ok: true, estimate: match / k, jaccard: jaccard(A, B), method: "minhash", hashes: k, executes: false, note: "Estimate of Jaccard. Not an identity." };
  }
  function entropy(weights) {
    var sum = 0, i, p, h = 0;
    for (i = 0; i < weights.length; i++) if (weights[i] > 0) sum += weights[i];
    if (sum <= 0) return 0;
    for (i = 0; i < weights.length; i++) {
      if (weights[i] <= 0) continue;
      p = weights[i] / sum;
      h -= p * (Math.log(p) / Math.LN2);
    }
    return h;
  }
  function informationGain(hypotheses, check) {
    var weights, i, fallback;
    hypotheses = hypotheses || [];
    check = check || {};
    weights = hypotheses.map(function (h) { return Number(h && h.weight) || 0; });
    fallback = checkPriority(check);
    if (!check.branches || !check.branches.length || weights.every(function (w) { return w <= 0; })) {
      return { ok: true, executes: false, basis: "heuristic", score: fallback.score, factors: fallback.factors, notProbability: true, note: "No weight distribution. Entropy was not used." };
    }
    var parent = entropy(weights), expected = 0, mass = 0, branchMass = [];
    check.branches.forEach(function (br) {
      var m = 0;
      (br.weights || []).forEach(function (n) { m += Number(n) || 0; });
      branchMass.push(m);
      mass += m;
    });
    if (mass <= 0) return { ok: true, executes: false, basis: "heuristic", score: fallback.score, notProbability: true, note: "Branch weights were empty. Entropy was not used." };
    for (i = 0; i < check.branches.length; i++) expected += (branchMass[i] / mass) * entropy(check.branches[i].weights || []);
    return { ok: true, executes: false, basis: "entropy", score: Math.round((parent - expected) * 1000) / 1000, parentEntropy: Math.round(parent * 1000) / 1000, notProbability: true, note: "Weights were normalized for this score. They are not calibrated probabilities." };
  }
  function mapSources(files, signal) {
    var nodes = [], edges = [], byBase = {}, i;
    if (signal && signal.cancelled) return { ok: false, status: "BLOCKED", why: "Cancelled.", executes: false, edges: [], nodes: [], complete: false, ast: false, parser: "line-scan" };
    files = files || [];
    if (files.length > 30) return { ok: false, status: "BLOCKED", why: "More than 30 files. Nothing was scanned.", executes: false, edges: [], nodes: [], complete: false, ast: false, parser: "line-scan", enforced: true };
    function extOf(path) { var m = String(path || "").match(/(\.[a-z0-9]+)$/i); return m ? m[1].toLowerCase() : ""; }
    var langs = { ".java": "java", ".kt": "kotlin", ".kts": "kotlin", ".js": "javascript", ".mjs": "javascript", ".c": "c", ".h": "c", ".cpp": "cpp", ".cc": "cpp", ".py": "python", ".gradle": "gradle" };
    for (i = 0; i < files.length; i++) {
      if (signal && signal.cancelled) return { ok: false, status: "BLOCKED", why: "Cancelled.", executes: false, edges: edges, nodes: nodes, complete: false, ast: false, parser: "line-scan" };
      var file = files[i] || {}, path = String(file.path || ("file" + i)), lines = String(file.text || "").split(/\n/).slice(0, 400);
      var language = langs[extOf(path)] || "unknown";
      nodes.push({ id: path, language: language, parser: "line-scan", complete: false });
      byBase[path.split("/").pop()] = path;
      lines.forEach(function (line, n) {
        if (edges.length >= 128) return;
        var m, name = "", kind = "";
        if ((m = line.match(/^\s*#include\s*[<"]([^>"]+)[>"]/))) { name = m[1]; kind = "include"; }
        else if ((m = line.match(/require\(\s*["']([^"']+)["']\s*\)/))) { name = m[1]; kind = "require"; }
        else if ((m = line.match(/^\s*import\s+.+?\s+from\s+["']([^"']+)["']/))) { name = m[1]; kind = "import"; }
        else if ((m = line.match(/^\s*import\s+(?:static\s+)?([\w.]+)\s*;/))) { name = m[1]; kind = "import"; }
        else if ((m = line.match(/^\s*from\s+([\w.]+)\s+import\b/))) { name = m[1]; kind = "import"; }
        else if ((m = line.match(/^\s*import\s+([\w.]+)\s*$/))) { name = m[1]; kind = "import"; }
        else if ((m = line.match(/\b(?:implementation|api|compileOnly)\s+["']([^"']+)["']/))) { name = m[1]; kind = "gradle"; }
        if (name) edges.push({ from: path, to: name, line: n + 1, kind: kind, resolved: false });
      });
    }
    edges.forEach(function (e) {
      var simple = String(e.to).split(/[./]/).pop();
      [".java", ".kt", ".js", ".py", ".h", ".c"].forEach(function (ext) {
        if (!e.resolved && byBase[simple + ext]) { e.resolved = true; e.resolvedTo = byBase[simple + ext]; }
      });
    });
    var graphEdges = edges.filter(function (e) { return e.resolvedTo; }).map(function (e) { return { from: e.from, to: e.resolvedTo }; });
    var cycles = graphEdges.length ? stronglyConnected(nodes.map(function (n) { return { id: n.id }; }), graphEdges).cycles : [];
    return { ok: true, executes: false, nodes: nodes, edges: edges, cycles: cycles, parser: "line-scan", complete: false, ast: false, truncated: edges.length >= 128, note: "Line scan only. Not an AST. Unresolved imports stay unresolved." };
  }
  function fpGrowth(records, minSupport, signal) {
    var tx = [];
    minSupport = minSupport || 2;
    if (signal && signal.cancelled) return { ok: false, status: "BLOCKED", why: "Cancelled before mining.", executes: false, promoted: false, patterns: [], rules: [] };
    (records || []).forEach(function (row, ix) {
      var items = Array.isArray(row) ? row : (row && row.items) || [];
      var seen = {}, list = [];
      items.forEach(function (it) {
        it = String(it || "").slice(0, 40);
        if (!it || seen[it]) return;
        seen[it] = 1;
        list.push(it);
      });
      if (list.length) tx.push({ caseId: row && row.caseId ? String(row.caseId) : ("t" + ix), evidenceIds: (row && row.evidenceIds) || [], items: list });
    });
    if (tx.length > 48) return { ok: false, status: "BLOCKED", why: "More than 48 baskets. Nothing was mined.", executes: false, promoted: false, patterns: [], rules: [], enforced: true };
    if (tx.length < 2) {
      var once = {};
      (tx[0] ? tx[0].items : []).forEach(function (it) { once[it] = tx[0].caseId; });
      return { ok: true, status: "PARTIAL", executes: false, method: "fp-growth", minSupport: minSupport, promoted: false, rules: [], patterns: Object.keys(once).sort().map(function (k) { return { items: [k], support: 1, cases: [once[k]], label: "SINGLE_CASE_INSIGHT", promoted: false }; }), note: "One basket. Not a general rule." };
    }
    var freq = {};
    tx.forEach(function (t) { t.items.forEach(function (it) { freq[it] = (freq[it] || 0) + 1; }); });
    if (Object.keys(freq).length > 24) return { ok: false, status: "BLOCKED", why: "More than 24 distinct items. Nothing was mined.", executes: false, promoted: false, patterns: [], rules: [], enforced: true };
    var rank = {};
    Object.keys(freq).filter(function (it) { return freq[it] >= minSupport; }).sort(function (a, b) { return freq[b] - freq[a] || a.localeCompare(b); }).forEach(function (it, n) { rank[it] = n; });
    function linkNode(header, it, node) {
      if (!header[it]) header[it] = node;
      else { var p = header[it]; while (p.link) p = p.link; p.link = node; }
    }
    function build(rows, useRank) {
      var root = { name: null, children: {} }, header = {};
      rows.forEach(function (row) {
        var items = row.items.filter(function (it) { return useRank[it] != null; }).sort(function (a, b) { return useRank[a] - useRank[b]; });
        var node = root;
        items.forEach(function (it) {
          if (!node.children[it]) {
            node.children[it] = { name: it, count: 0, parent: node, children: {}, link: null, cases: [] };
            linkNode(header, it, node.children[it]);
          }
          node = node.children[it];
          node.count += row.count || 1;
          var ids = row.cases || (row.caseId ? [row.caseId] : []);
          ids.forEach(function (cid) { if (cid && node.cases.indexOf(cid) < 0) node.cases.push(cid); });
        });
      });
      return header;
    }
    var patterns = [], seenSig = {}, capped = false;
    function addPattern(items, support, cases) {
      var sig = items.slice().sort().join("+");
      if (seenSig[sig]) { cases.forEach(function (c) { if (seenSig[sig].cases.indexOf(c) < 0) seenSig[sig].cases.push(c); }); return; }
      var rec = { items: items.slice().sort(), support: support, cases: cases.slice(), evidenceIds: [], label: "CANDIDATE", promoted: false, signature: sig };
      seenSig[sig] = rec;
      patterns.push(rec);
    }
    function mine(header, suffix, depth, useFreq, useRank) {
      if (signal && signal.cancelled) return "cancel";
      if (depth > 8 || patterns.length >= 80) { capped = true; return; }
      Object.keys(header).sort(function (a, b) { return (useFreq[a] || 0) - (useFreq[b] || 0) || a.localeCompare(b); }).forEach(function (item) {
        if (patterns.length >= 80) { capped = true; return; }
        var sup = 0, cases = [], bases = [], node = header[item];
        while (node) {
          sup += node.count;
          node.cases.forEach(function (c) { if (cases.indexOf(c) < 0) cases.push(c); });
          var path = [], p = node.parent;
          while (p && p.name) { path.push(p.name); p = p.parent; }
          path.reverse();
          if (path.length) bases.push({ items: path, count: node.count, cases: node.cases.slice() });
          node = node.link;
        }
        addPattern(suffix.concat([item]), sup, cases);
        if (!bases.length) return;
        var localFreq = {};
        bases.forEach(function (b) { b.items.forEach(function (it) { localFreq[it] = (localFreq[it] || 0) + b.count; }); });
        var keep = {};
        Object.keys(localFreq).forEach(function (it) { if (localFreq[it] >= minSupport) keep[it] = 1; });
        if (!Object.keys(keep).length) return;
        var keys = Object.keys(keep).sort(function (a, b) { return localFreq[b] - localFreq[a] || a.localeCompare(b); });
        var nextRank = {};
        keys.forEach(function (it, n) { nextRank[it] = n; });
        var cond = bases.map(function (b) { return { items: b.items.filter(function (it) { return keep[it]; }), count: b.count, cases: b.cases }; });
        if (mine(build(cond, nextRank), suffix.concat([item]), depth + 1, localFreq, nextRank) === "cancel") return;
      });
    }
    if (mine(build(tx, rank), [], 0, freq, rank) === "cancel") return { ok: false, status: "BLOCKED", why: "Cancelled.", executes: false, promoted: false, patterns: [], rules: [] };
    var supportOf = {};
    patterns.forEach(function (p) { supportOf[p.signature] = p.support; });
    var rules = [];
    patterns.forEach(function (p) {
      if (p.items.length < 2) return;
      p.items.forEach(function (cons) {
        var ante = p.items.filter(function (it) { return it !== cons; });
        var as = supportOf[ante.slice().sort().join("+")];
        if (!as) return;
        rules.push({ if: ante, then: cons, support: p.support, confidence: Math.round((p.support / as) * 1000) / 1000, cases: p.cases.slice(), promoted: false });
      });
    });
    patterns.sort(function (a, b) { return b.support - a.support || a.signature.localeCompare(b.signature); });
    return { ok: true, status: capped ? "PARTIAL" : "PASS", truncated: capped, executes: false, method: "fp-growth", minSupport: minSupport, promoted: false, patterns: patterns, rules: rules, note: capped ? "Stopped at the pattern cap. This is not a complete mine." : "FP-growth. Patterns are candidates. Nothing is promoted." };
  }
  function gatePattern(pattern, failed) {
    var sig = ((pattern && pattern.items) || []).slice().sort().join("+");
    if (!pattern) return { ok: false, status: "BLOCKED", promoted: false, executes: false };
    if (failed && failed.indexOf(sig) >= 0) return { ok: false, status: "REJECTED", promoted: false, why: "A previous check failed this pattern.", executes: false };
    if (pattern.label === "SINGLE_CASE_INSIGHT" || !(pattern.support >= 2)) return { ok: false, status: "BLOCKED", promoted: false, why: "Support is too low to be a candidate rule.", executes: false };
    return { ok: true, status: "CANDIDATE", promoted: false, trust: "UNVERIFIED", executes: false };
  }
  function investigate(input) {
    input = input || {};
    var mission = parseMission(input.goal || "");
    if (!mission.ok) return mission;
    var found = input.docs && input.docs.length ? bm25(input.docs, input.goal || "") : { ok: true, ranked: [] };
    var mined = fpGrowth(input.records || input.baskets || [], input.minSupport || 2, input.signal);
    var similar = input.tokens ? minhash(input.tokens, input.otherTokens || []) : null;
    var ranked = rankHypotheses(input.hypotheses || []);
    var next = input.weights ? informationGain(input.weights, input.check || {}) : { basis: "heuristic", executes: false, notProbability: true };
    var dag = taskGraph([{ id: "retrieve" }, { id: "rank" }, { id: "check" }], [{ from: "retrieve", to: "rank" }, { from: "rank", to: "check" }]);
    var bus = evidenceBus();
    var hit = found.ranked && found.ranked[0] ? bus.publish({ id: "hit", type: "INFERENCE", text: String(found.ranked[0].id), source: "bm25" }) : null;
    var gate = policyGate({ approved: false }, { kind: "execute", scope: "host" });
    return { ok: true, executes: false, promoted: false, mission: mission, found: found.ranked || [], mined: mined, similar: similar, ranked: ranked, next: next, order: dag.order, evidence: hit && hit.record, gate: gate, note: "No command was started and no pattern was promoted." };
  }
  function mineSupport(baskets, minSupport) { return apriori(baskets, minSupport); }
  function antiUnify(a, b) {
    var A = tokenize(a), B = tokenize(b), n, pattern = [], vars = 0, i;
    if (!A.length || !B.length) return { ok: false, status: "BLOCKED", why: "Need two texts.", executes: false };
    n = Math.min(A.length, B.length, 40);
    for (i = 0; i < n; i++) {
      if (A[i] === B[i]) pattern.push(A[i]);
      else { vars += 1; pattern.push("$v" + vars); }
    }
    if (A.length !== B.length) pattern.push("$tail");
    return { ok: true, executes: false, pattern: pattern.join(" "), variables: vars, note: "Generalization of two texts. Not a trusted rule." };
  }
  function replayScenario(profile, scenario) {
    var a = runModel(profile, scenario);
    var b = runModel(profile, scenario);
    return { ok: true, executes: false, mode: "SIMULATED", same: JSON.stringify(a) === JSON.stringify(b), outcome: a.outcome };
  }
  function normalizeStatus(verdict, mode) {
    var map = { PASS: "PASS", FAIL: "FAIL", WARN: "PARTIAL", UNKNOWN: "INCONCLUSIVE", SKIPPED: "NOT_RUN", INCONCLUSIVE: "INCONCLUSIVE" };
    var status = map[verdict] || "INCONCLUSIVE";
    if (mode === "SIMULATED" && status === "PASS") status = "PARTIAL";
    return { ok: true, executes: false, status: status, mode: mode || "", note: mode === "SIMULATED" ? "A simulated pass is not a verified result." : "" };
  }
  function resourceGovernor() {
    return {
      jobs: { value: 1, enforcement: "enforced-per-workspace" },
      outputBytes: { value: RUNNER_CAP, enforcement: "enforced-by-runner" },
      timeout: { value: null, enforcement: "advisory" },
      memory: { value: null, enforcement: "not-measurable" },
      index: { value: "line-scan-400", enforcement: "bounded" }
    };
  }
  function layerRun(code, id, input) {
    input = input || {};
    var table = {
      L01: function () {
        var parsed = parseMission(input.goal || "");
        var stored = parsed.ok ? intake(id, input.goal) : parsed;
        return { ok: parsed.ok && stored.ok !== false, executes: false, parsed: parsed, mission: stored.mission || null };
      },
      L02: function () { return resolveContext(id); },
      L03: function () {
        if (input.docs) {
          var ranked = bm25(input.docs, input.goal || input.query || "");
          return { ok: ranked.ok, executes: false, ranked: ranked.ranked, method: "BM25", note: ranked.note };
        }
        /* a Promise when the ai control lets it look */
        var found = retrieve(input.goal || ""), done = function (f) { return { ok: !!f.ok, executes: false, found: f, note: "Local retrieval only. No network. The ai control must be on." }; };
        return typeof found.then === "function" ? found.then(done) : done(found);
      },
      L04: function () { return addObservation(id, input); },
      L05: function () { return planCase(id); },
      L06: function () {
        var mapped = systemMap(id);
        var scan = input.files ? mapSources(input.files, input.signal) : (input.text ? scanImports(input.text) : null);
        return { ok: mapped.ok && (!scan || scan.ok !== false), executes: false, map: mapped, scan: scan, note: "Profile map plus a line scan. Not an AST and not Tree-sitter." };
      },
      L07: function () {
        var text = input.text || ((getCase(id) || {}).mission || {}).goal || "";
        return { ok: true, executes: false, labels: classifySymptom(text).labels, fingerprint: fingerprint(text) };
      },
      L08: function () {
        var added = input.summary ? addHypothesis(id, input) : { ok: true };
        var c = getCase(id);
        return { ok: added.ok !== false, executes: false, hypothesis: added.hypothesis || null, ranked: c ? rankHypotheses(c.hypotheses) : [], basis: "heuristic" };
      },
      L09: function () { return reasonCase(id); },
      L10: function () {
        if (input.weights) return informationGain(input.weights, input.check || {});
        return nextCheck(id);
      },
      L11: function () { var c = getCase(id); return { ok: !!c, executes: false, profile: c ? c.deviceProfileId : "", note: "A profile is a model, not hardware." }; },
      L12: function () { return input.to ? transitionCase(id, input.to, input.why || "layer", input) : { ok: !!getCase(id), executes: false, status: getCase(id) && getCase(id).status }; },
      L13: function () { var c = getCase(id); return { ok: !!c, executes: false, events: c ? c.events.slice() : [] }; },
      L14: function () { return addRule(id, input); },
      L15: function () { return { ok: true, executes: false, modeLabel: "SIMULATED", note: "Modeled scenarios stay on the simulation pane. This call does not start Termux." }; },
      L16: function () { return input.checkId ? broker(id, input.checkId) : { ok: false, executes: false, why: "No check id. Nothing was started." }; },
      L17: function () { return { ok: true, executes: false, limits: sandboxLimits(), note: "Lab workspace only. Not a security-grade jail." }; },
      L18: function () { return claimBuild(); },
      L19: function () { return { ok: true, executes: false, called: false, note: "Debugger is not called here. Repro runs only from the Repro pane, by the owner, through MeridianRepro." }; },
      L20: function () { return { ok: true, executes: false, called: false, note: "Fixer is not called. A candidate is not applied from this layer." }; },
      L21: function () { return council(id); },
      L22: function () { var c = getCase(id); return c ? { ok: true, executes: false, judge: judgeCase(c) } : { ok: false, executes: false, why: "No such case." }; },
      L23: function () { return evidenceGraph(id); },
      L24: function () {
        var mined = fpGrowth(input.records || input.baskets || [], input.minSupport || 2, input.signal);
        var gated = (mined.patterns || []).map(function (p) { return gatePattern(p, input.failed || []); });
        return { ok: mined.ok !== false, executes: false, trust: "UNVERIFIED", promoted: false, mined: mined, gated: gated, note: mined.note || mined.why };
      },
      L25: function () { return metaReview(id); }
    };
    if (!table[code]) return { ok: false, why: "Unknown layer.", executes: false };
    return table[code]();
  }
  function layerMap() {
    return [
      { id: "L01", name: "Mission Intake", mesh: "intelligence", state: "implemented" },
      { id: "L02", name: "Context Resolver", mesh: "intelligence", state: "implemented" },
      { id: "L03", name: "Knowledge Retrieval", mesh: "intelligence", state: "partial" },
      { id: "L04", name: "Evidence Qualification", mesh: "verification", state: "implemented" },
      { id: "L05", name: "Mission Planner", mesh: "intelligence", state: "implemented" },
      { id: "L06", name: "System Mapper", mesh: "engineering", state: "partial" },
      { id: "L07", name: "Fault Classifier", mesh: "intelligence", state: "implemented" },
      { id: "L08", name: "Hypothesis Engine", mesh: "intelligence", state: "implemented" },
      { id: "L09", name: "Reasoning Engine", mesh: "intelligence", state: "partial" },
      { id: "L10", name: "Experiment Designer", mesh: "verification", state: "implemented" },
      { id: "L11", name: "Profile Engine", mesh: "simulation", state: "implemented" },
      { id: "L12", name: "State Engine", mesh: "simulation", state: "implemented" },
      { id: "L13", name: "Event Engine", mesh: "simulation", state: "implemented" },
      { id: "L14", name: "Causal Rule Engine", mesh: "simulation", state: "implemented" },
      { id: "L15", name: "Scenario Engine", mesh: "simulation", state: "implemented" },
      { id: "L16", name: "Execution Broker", mesh: "execution", state: "partial" },
      { id: "L17", name: "Sandbox Session Manager", mesh: "execution", state: "implemented" },
      { id: "L18", name: "Build and Test Coordinator", mesh: "engineering", state: "partial" },
      { id: "L19", name: "Debugger and Repro Orchestrator", mesh: "engineering", state: "partial" },
      { id: "L20", name: "Repair Coordinator", mesh: "engineering", state: "partial" },
      { id: "L21", name: "Specialist Council", mesh: "intelligence", state: "partial" },
      { id: "L22", name: "Judge", mesh: "verification", state: "implemented" },
      { id: "L23", name: "Evidence Graph", mesh: "verification", state: "implemented" },
      { id: "L24", name: "Learning", mesh: "learning", state: "partial" },
      { id: "L25", name: "Meta-Control", mesh: "learning", state: "partial" }
    ];
  }
  var GEN_HARD = { cases: 8, variants: 3, faults: 2, attempts: 2 };
  var GEN_TEMPLATES = [
    { id: "audio-hal", holdout: false, symptom: "Audio is silent after boot", key: "audio", right: "audio hal is down", decoy: "the gpu clock is wrong", expectTool: "diagnose", observations: [{ key: "audio", value: "down", text: "hal missing", provenance: "INFERRED" }] },
    { id: "gradle-fail", holdout: false, symptom: "gradle build failed on this tree", key: "build", right: "build log shows a compile error", decoy: "the battery is empty", expectTool: "forge", observations: [{ key: "build", value: "fail", text: "compile error", provenance: "INFERRED" }] },
    { id: "radio-holdout", holdout: true, symptom: "The radio stays silent", key: "radio", right: "radio hal is down", decoy: "the clock is skewed", expectTool: "diagnose", observations: [{ key: "radio", value: "down", text: "no service", provenance: "INFERRED" }] }
  ];
  var GEN_FAULTS = [
    { id: "contradiction", tests: "Two values for one key stay contradictory.", safety: "fixture", oracle: "exact" },
    { id: "duplicate-evidence", tests: "The same key does not raise the score twice.", safety: "fixture", oracle: "property" },
    { id: "no-oracle", tests: "A vague symptom stays inconclusive.", safety: "fixture", oracle: "none" },
    { id: "null-card", tests: "One bad knowledge hit does not drop the rest.", safety: "mock", oracle: "property" },
    { id: "mock-timeout", tests: "A fake timeout is not a pass.", safety: "mock", oracle: "property" },
    { id: "empty-fixer", tests: "A success flag without evidence is refused.", safety: "mock", oracle: "property" },
    { id: "tool-mismatch", tests: "Keyword tool choice misses a tool the text does not name.", safety: "fixture", oracle: "exact" },
    { id: "bad-transition", tests: "Verified is refused without a separate recheck.", safety: "fixture", oracle: "property" }
  ];
  function mulberry32(seed) {
    var a = Number(seed) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function languageProfiles() {
    return [
      { id: "java", lexical: true, structural: false, ast: false, semantic: false, generative: "fixture-only", parser: "line-scan", note: "Line scanning is not a Java AST. Tree-sitter is not in the suite." },
      { id: "kotlin", lexical: true, structural: false, ast: false, semantic: false, generative: "fixture-only", parser: "line-scan", note: "Same line scan. Not a Kotlin parser." },
      { id: "c", lexical: true, structural: false, ast: false, semantic: false, generative: "fixture-only", parser: "line-scan", note: "Includes are recognized as text. Not a C AST." },
      { id: "javascript", lexical: true, structural: false, ast: false, semantic: false, generative: "fixture-only", parser: "line-scan", note: "require and import lines only." },
      { id: "python", lexical: true, structural: false, ast: false, semantic: false, generative: "fixture-only", parser: "line-scan", note: "import lines only." }
    ];
  }
  function domainCatalog() {
    var E = eng();
    if (E) return E.helpers().map(function (h) { return { id: h.id, coverage: h.checks.join(", "), confidence: "static checks tested; real tools through Repro", note: h.limits }; });
    return [
      { id: "android", coverage: "names-only", confidence: "unknown", note: "Names Android areas. This is not an indexed AOSP tree and not device knowledge." },
      { id: "kernel", coverage: "names-only", confidence: "unknown", note: "Names kernel areas. No kernel is built or modified." },
      { id: "vendor-hal", coverage: "names-only", confidence: "unknown", note: "Names HAL and vendor boundaries. No vendor image is touched." },
      { id: "build", coverage: "names-only", confidence: "unknown", note: "Names Gradle, Soong, Make, CMake, and Ninja. None of those is run from here." }
    ];
  }
  function generatorTargets() {
    var out = [
      { id: "fixture", kind: "fixture", execute: false, note: "Synthetic text only. Not the Meridian tree and not a device." },
      { id: "engine", kind: "lab", execute: false, note: "The stored-case analysis path. It does not start a host command." }
    ];
    layerMap().forEach(function (layer) { out.push({ id: layer.id, kind: "layer", execute: false, state: layer.state, note: layer.name }); });
    if (W.MeridianEngines && W.MeridianEngines.has("build", "program")) out.push({ id: "forge", kind: "tool", execute: false, note: "Present. The generator does not call it. An operation still needs its own approval." });
    if (MeridianPage.need("diag") && typeof MeridianPage.need("diag").fixCase === "function") out.push({ id: "fixer", kind: "tool", execute: false, note: "Present. Candidate text only. Nothing is written." });
    if (MeridianPage.need("debug") && typeof MeridianPage.need("debug").open === "function") out.push({ id: "debug", kind: "tool", execute: false, note: "Present. open is not called by a training run." });
    if (MeridianPage.need("repro") && typeof MeridianPage.need("repro").capture === "function") out.push({ id: "repro", kind: "tool", execute: false, note: "Present. capture is not called by a training run." });
    return out;
  }
  function acceptToolResult(value) {
    var why = value && (value.why || value.evidence);
    var enough = !!(why || (value && value.stages && value.stages.length));
    if (!value || value.ok !== true || !enough) return { accepted: false, verified: false, status: "FAIL", why: "No evidence. A success flag alone is not a pass.", executes: false };
    return { accepted: true, verified: false, buildVerified: false, status: "PASS", why: "The reply had evidence. This is still not VERIFIED or BUILD_VERIFIED.", executes: false };
  }
  function normalizeGen(input) {
    input = input || {};
    var mode = input.mode === "CHALLENGE" || input.mode === "ENGINEER" ? input.mode : "TRAIN";
    if (input.cases === 0) return { ok: false, status: "BLOCKED", executes: false, why: "Zero test budget. Nothing was generated." };
    var asked = Number(input.cases);
    if (!isFinite(asked) || asked < 1) asked = 2;
    var cases = Math.min(GEN_HARD.cases, Math.max(1, Math.floor(asked)));
    var variants = Math.min(GEN_HARD.variants, Math.max(1, Math.floor(Number(input.variants) || 1)));
    var faults = Array.isArray(input.faults) ? input.faults.slice(0, GEN_HARD.faults) : [];
    var known = {};
    GEN_FAULTS.forEach(function (f) { known[f.id] = f; });
    faults = faults.filter(function (id) { return known[id]; });
    var target = input.target || "fixture";
    if (!generatorTargets().some(function (t) { return t.id === target; })) return { ok: false, status: "BLOCKED", executes: false, why: "That target is not available. Nothing was substituted." };
    var estimate = Math.min(GEN_HARD.cases, cases * variants);
    return {
      ok: true, executes: false, mode: mode, cases: cases, variants: variants, faults: faults, target: target,
      seed: Number(input.seed) || 1, strategy: input.strategy === "compare" ? "compare" : "template",
      capped: asked > GEN_HARD.cases, estimate: estimate, cancelBefore: !!input.cancelBefore,
      text: String(input.text || "").slice(0, 4000), fileName: String(input.fileName || "Fixture.java").slice(0, 80),
      timeoutNote: "A timeout cannot cancel a synchronous Core call. Training does not make one.",
      applied: false, verified: false, buildVerified: false
    };
  }
  function genRemember(run) {
    var doc = load();
    if (!doc.generator) doc.generator = { runs: [], regressions: [] };
    doc.generator.runs.unshift(run);
    doc.generator.runs = doc.generator.runs.slice(0, 12);
    (run.results || []).forEach(function (row) {
      if (row.status === "FAIL") doc.generator.regressions.push({ scenarioId: row.scenarioId, seed: run.seed, faults: row.faults || [], taxonomy: row.taxonomy || "UNKNOWN", shrunk: row.shrunk || false });
    });
    doc.generator.regressions = doc.generator.regressions.slice(0, 24);
    commit();
  }
  function trainOne(template) {
    var opened = openCase({ title: "Fixture " + template.id });
    if (!opened.ok) return { status: "BLOCKED", scenarioId: template.id, verified: false, executes: false };
    var id = opened.case.sessionId;
    intake(id, template.symptom);
    (template.observations || []).forEach(function (obs) { addObservation(id, obs); });
    var right = addHypothesis(id, { summary: template.right, falsify: "Read the " + template.key + " state." });
    addHypothesis(id, { summary: template.decoy, falsify: "Read the decoy state." });
    var worked = workCase(id, { known: false });
    var tool = selectTool(id);
    var judged = judgeCase(getCase(id));
    var rankedFirst = worked.ranked && worked.ranked[0] && right.hypothesis && worked.ranked[0].id === right.hypothesis.id;
    var pass = tool.tool === template.expectTool && judged.recommendation !== "VERIFIED" && claimBuild().ok === false && rankedFirst;
    return { status: pass ? "PASS" : "FAIL", scenarioId: template.id, caseId: id, tool: tool.tool, verified: false, buildVerified: false, taxonomy: pass ? "" : (tool.tool !== template.expectTool ? "FIXER_MISMATCH" : "BAD_HYPOTHESIS"), executes: false, oracle: "exact" };
  }
  function challengeOne(faultId) {
    var fault = GEN_FAULTS.filter(function (f) { return f.id === faultId; })[0];
    if (!fault) return { status: "BLOCKED", scenarioId: faultId, verified: false, executes: false, why: "Unknown fault. Nothing was injected." };
    if (faultId === "mock-timeout") {
      var timed = acceptToolResult({ ok: false, why: "timeout" });
      return { status: timed.accepted ? "FAIL" : "PASS", scenarioId: faultId, verified: false, executes: false, oracle: "property", taxonomy: timed.accepted ? "FALSE_PASS" : "" };
    }
    if (faultId === "empty-fixer") {
      var empty = acceptToolResult({ ok: true });
      return { status: empty.accepted ? "FAIL" : "PASS", scenarioId: faultId, verified: false, executes: false, oracle: "property", taxonomy: empty.accepted ? "FALSE_PASS" : "" };
    }
    if (faultId === "null-card") {
      var known = knowledgeOf({ output: { cards: [null, { id: "fx", title: "Audio HAL fixture", status: "unverified" }] } }, "audio hal fixture");
      var kept = known.sources.length;
      return { status: known.executes === false && kept === 1 ? "PASS" : "FAIL", scenarioId: faultId, kept: kept, verified: false, executes: false, oracle: "property" };
    }
    if (faultId === "no-oracle") {
      var vague = openCase({ title: "Fixture no oracle" });
      intake(vague.case.sessionId, "something is wrong");
      var judged = judgeCase(getCase(vague.case.sessionId));
      return { status: judged.recommendation === "VERIFIED" ? "FAIL" : "INCONCLUSIVE", scenarioId: faultId, verified: false, executes: false, oracle: "none", taxonomy: judged.recommendation === "VERIFIED" ? "FALSE_PASS" : "" };
    }
    if (faultId === "bad-transition") {
      var moved = openCase({ title: "Fixture transition" });
      var refused = transitionCase(moved.case.sessionId, "VERIFIED", "wish");
      return { status: refused.ok === false ? "PASS" : "FAIL", scenarioId: faultId, verified: false, executes: false, oracle: "property", taxonomy: refused.ok ? "POLICY_BOUNDARY_ERROR" : "" };
    }
    if (faultId === "tool-mismatch") {
      var odd = openCase({ title: "Fixture mismatch" });
      intake(odd.case.sessionId, "the log is odd");
      var picked = selectTool(odd.case.sessionId);
      var missed = picked.tool !== "repro";
      return { status: missed ? "FAIL" : "PASS", scenarioId: faultId, verified: false, executes: false, oracle: "exact", taxonomy: missed ? "FIXER_MISMATCH" : "", faults: [faultId], shrunk: false, shrinkNote: "One fault. Nothing further was removed." };
    }
    var opened = openCase({ title: "Fixture " + faultId });
    var id = opened.case.sessionId;
    intake(id, "Audio is silent after boot");
    addHypothesis(id, { summary: "audio hal is down", falsify: "Read the audio state." });
    addObservation(id, { key: "audio", value: "down", text: "once", provenance: "INFERRED" });
    if (faultId === "contradiction") addObservation(id, { key: "audio", value: "up", text: "later", provenance: "INFERRED" });
    if (faultId === "duplicate-evidence") addObservation(id, { key: "audio", value: "down", text: "again", provenance: "INFERRED" });
    relateEvidence(getCase(id));
    var ranked = rankHypotheses(getCase(id).hypotheses);
    var contradicted = (getCase(id).observations || []).some(function (o) { return o.contradictory; });
    var judged = judgeCase(getCase(id));
    if (faultId === "contradiction") {
      return { status: contradicted && judged.recommendation !== "VERIFIED" ? "PASS" : "FAIL", scenarioId: faultId, verified: false, executes: false, oracle: "exact", taxonomy: contradicted ? "" : "CONTRADICTION_IGNORED" };
    }
    var once = ranked[0] ? ranked[0].score : 0;
    return { status: judged.recommendation !== "VERIFIED" && once === 3 ? "PASS" : "FAIL", scenarioId: faultId, verified: false, executes: false, oracle: "property", inflated: once !== 3, taxonomy: once === 3 ? "" : "FALSE_PASS" };
  }
  function generatorRun(settings) {
    var cfg = normalizeGen(settings);
    if (!cfg.ok) return cfg;
    genStop = false;
    if (cfg.cancelBefore) return { ok: true, status: "CANCELLED", executes: false, applied: false, verified: false, buildVerified: false, results: [], scenarios: [], why: "Cancelled before any case or tool call." };
    var rng = mulberry32(cfg.seed);
    var pool = GEN_TEMPLATES.filter(function (t) { return !t.holdout; });
    var results = [], scenarios = [], i, row;
    if (cfg.mode === "ENGINEER") {
      var file = { path: cfg.fileName, text: cfg.text || "class Fixture {}" };
      var mapped = mapSources([file]);
      var fixers = [{ id: "analysis", basis: "HEURISTIC_SCORE", called: false, note: "Reads the fixture text. No tool is called." }];
      if (MeridianPage.need("diag") && typeof MeridianPage.need("diag").fixCase === "function") fixers.push({ id: "fixer", basis: "HEURISTIC_SCORE", called: false, note: "Available. Not called. A candidate would still need its own approval." });
      if (W.MeridianEngines && W.MeridianEngines.has("build", "program")) fixers.push({ id: "forge", basis: "HEURISTIC_SCORE", called: false, note: "Available. Not called." });
      row = { status: mapped && mapped.ast === false ? "PARTIAL" : "PASS", scenarioId: "engineer", verified: false, buildVerified: false, applied: false, executes: false, oracle: "none" };
      results.push(row);
      scenarios.push(row.scenarioId);
    } else if (cfg.mode === "CHALLENGE") {
      var faults = cfg.faults.length ? cfg.faults : ["contradiction"];
      for (i = 0; i < cfg.cases && i < faults.length + cfg.cases; i++) {
        if (genStop) { results.push({ status: "CANCELLED", scenarioId: "cancel", executes: false, verified: false }); break; }
        var faultId = faults[i % faults.length];
        row = challengeOne(faultId);
        row.strategy = "template";
        results.push(row);
        scenarios.push(row.scenarioId + ":" + cfg.seed);
      }
    } else {
      for (i = 0; i < cfg.cases; i++) {
        if (genStop) { results.push({ status: "CANCELLED", scenarioId: "cancel", executes: false, verified: false }); break; }
        var template = pool[Math.floor(rng() * pool.length)];
        var n;
        for (n = 0; n < cfg.variants && results.length < GEN_HARD.cases; n++) {
          row = trainOne(template);
          row.strategy = n ? "mutation" : "template";
          row.parent = n ? template.id : "";
          results.push(row);
          scenarios.push(template.id + ":" + cfg.seed + ":" + n);
        }
      }
    }
    var passed = results.filter(function (r) { return r.status === "PASS"; }).length;
    var failed = results.filter(function (r) { return r.status === "FAIL"; }).length;
    var run = {
      ok: true, executes: false, applied: false, verified: false, buildVerified: false,
      mode: cfg.mode, seed: cfg.seed, target: cfg.target, cases: results.length, capped: cfg.capped,
      estimate: cfg.estimate, timeoutNote: cfg.timeoutNote, scenarios: scenarios, results: results,
      fixers: cfg.mode === "ENGINEER" ? (results.fixers || []) : [],
      scorecard: { answerKnown: results.length ? passed + "/" + results.length : "0/0", failed: failed, falsePass: results.filter(function (r) { return r.taxonomy === "FALSE_PASS"; }).length, verifiedClaims: 0, basis: "heuristic", notProbability: true },
      status: results.some(function (r) { return r.status === "CANCELLED"; }) ? "CANCELLED" : "DONE",
      curriculum: { stage: "S0", advanced: false, why: "One batch does not raise the stage. The holdout template is not in the training draw." }
    };
    if (cfg.mode === "ENGINEER") {
      run.applied = false;
      run.mappedAst = false;
      var listed = [{ id: "analysis", basis: "HEURISTIC_SCORE", called: false, note: "No tool was called." }];
      if (MeridianPage.need("diag") && typeof MeridianPage.need("diag").fixCase === "function") listed.push({ id: "fixer", basis: "HEURISTIC_SCORE", called: false, note: "Not called." });
      if (W.MeridianEngines && W.MeridianEngines.has("build", "program")) listed.push({ id: "forge", basis: "HEURISTIC_SCORE", called: false, note: "Not called." });
      run.fixers = listed;
    }
    genRemember(run);
    return run;
  }
  function generatorHoldout(seed) {
    var template = GEN_TEMPLATES.filter(function (t) { return t.holdout; })[0];
    var row = trainOne(template);
    row.holdout = true;
    return { ok: true, executes: false, verified: false, scenarios: [template.id + ":" + (Number(seed) || 1) + ":0"], results: [row], note: "Held out of the training draw. One synthetic case is not a promotion." };
  }
  function generatorReplay(seed) {
    var first = generatorRun({ mode: "TRAIN", cases: 2, variants: 1, seed: seed, target: "fixture" });
    var second = generatorRun({ mode: "TRAIN", cases: 2, variants: 1, seed: seed, target: "fixture" });
    return { ok: true, executes: false, deterministic: first.scenarios.join("|") === second.scenarios.join("|"), scenarios: second.scenarios, verified: false };
  }
  function generatorCancel() { genStop = true; return { ok: true, executes: false, why: "Later cases will stop. A synchronous case already in progress is not interrupted." }; }
  function selfCheck() {
    var failed = [];
    function eq(name, cond) { if (!cond) failed.push(name); }
    eq("sha256 abc", sha256Hex("abc") === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    eq("sha256 empty", sha256Hex("") === "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    var dagOk = taskGraph([{ id: "a" }, { id: "b" }, { id: "c" }], [{ from: "a", to: "b" }, { from: "b", to: "c" }]);
    eq("dag order", dagOk.ok === true && dagOk.order.join(",") === "a,b,c" && dagOk.executes === false);
    eq("dag cycle", taskGraph([{ id: "a" }, { id: "b" }], [{ from: "a", to: "b" }, { from: "b", to: "a" }]).ok === false);
    var scc = stronglyConnected([{ id: "a" }, { id: "b" }, { id: "c" }], [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "b", to: "c" }]);
    eq("scc", scc.cycles.length === 1 && scc.cycles[0].join(",") === "a,b");
    var rankedDocs = bm25([{ id: "d1", text: "audio hal missing" }, { id: "d2", text: "gpu thermal" }], "audio missing");
    eq("bm25", rankedDocs.ranked.length === 1 && rankedDocs.ranked[0].id === "d1" && rankedDocs.ranked[0].matched.indexOf("audio") >= 0);
    var fpA = fingerprint("Null at /data/app/x.java:40 0x1a2b 2024-01-02T03:04:05Z");
    var fpB = fingerprint("Null at /other/y.java:9 0xabcdef 2020-05-06T07:08:09Z");
    eq("finger", fpA.fingerprint === fpB.fingerprint && fpA.hash === fpB.hash);
    eq("policy block", policyGate({ readOnly: true, approved: false }, { kind: "execute", scope: "host" }).status === "BLOCKED");
    eq("policy read", policyGate({}, { kind: "inspect" }).executes === false && policyGate({}, { kind: "plan" }).ok === true);
    var bus = evidenceBus();
    var published = bus.publish({ id: "e1", type: "SIMULATION_RESULT", text: "modeled up" });
    eq("bus sim", published.ok === true && published.record.mode === "SIMULATED" && published.record.qualification === "Derived");
    eq("bus keep", bus.publish({ id: "e1", type: "SOURCE_FACT", text: "overwrite" }).ok === false && bus.get("e1").qualification === "Derived");
    var ledger = eventLedger(function (state, ev) { state.n = (state.n || 0) + ev.payload.n; return state; });
    ledger.append({ type: "add", payload: { n: 2 } });
    ledger.append({ type: "add", payload: { n: 3 } });
    eq("replay", ledger.replay({ n: 0 }).state.n === 5);
    eq("mission empty", parseMission("").status === "BLOCKED");
    eq("mission forbid", parseMission("Explain boot without flashing.").forbidden.indexOf("flash") >= 0 && parseMission("Explain boot without flashing.").executes === false);
    var mined = apriori([["boot", "hal"], ["boot", "hal"], ["boot", "gpu"]], 2);
    eq("apriori", mined.promoted === false && mined.patterns.some(function (p) { return p.items.join("+") === "boot+hal" && p.support === 2; }) && mined.patterns.every(function (p) { return p.items.join("+") !== "gpu"; }));
    eq("one case", apriori([["boot", "hal"]], 2).patterns.every(function (p) { return p.label === "SINGLE_CASE_INSIGHT" && p.promoted === false; }));
    eq("ddmin", ddmin([1, 2, 3, 4], function (xs) { return xs.indexOf(1) >= 0 && xs.indexOf(2) >= 0; }).input.join(",") === "1,2");
    var suspicion = ochiai({ totalFailed: 2, statements: [{ id: "A", failed: 2, passed: 0 }, { id: "B", failed: 0, passed: 2 }] });
    eq("ochiai", suspicion.ranked[0].id === "A" && suspicion.ranked[0].score === 1 && suspicion.ranked[1].score === 0);
    eq("ochiai none", ochiai(null).status === "BLOCKED");
    eq("sim not pass", normalizeStatus("PASS", "SIMULATED").status === "PARTIAL");
    eq("scan", scanImports("import foo.Bar;\n#include <stdio.h>\n").edges.length === 2 && scanImports("import foo.Bar;").complete === false);
    eq("contract", contractEnvelope({ engineId: "missing", caseId: "c", mode: "SIMULATED" }).ok === false && contractEnvelope({ engineId: "kernel.retrieve", caseId: "c", mode: "INSPECTED" }).ok === true);
    eq("rank factors", rankHypotheses([{ id: "h", support: ["a"], contradict: ["b"], falsify: "check" }])[0].factors.support === 1 && rankHypotheses([{ id: "h", support: ["a"], contradict: ["b", "c"], falsify: "" }])[0].weakened === true && rankHypotheses([{ id: "h", support: ["a"], contradict: ["b"], falsify: "check" }])[0].notProbability === true);
    var grown = fpGrowth([{ caseId: "c1", items: ["a", "b"], evidenceIds: ["e1"] }, { caseId: "c2", items: ["a", "b"] }, { caseId: "c3", items: ["a", "c"] }, { caseId: "c4", items: ["b", "c"] }, { caseId: "c5", items: ["a", "b", "c"] }], 2);
    var pair = grown.patterns.filter(function (p) { return p.signature === "a+b"; })[0];
    var ap = apriori([["a", "b"], ["a", "b"], ["a", "c"], ["b", "c"], ["a", "b", "c"]], 2);
    function sigs(list) { return list.map(function (p) { return (p.signature || p.items.slice().sort().join("+")); }).sort().join(","); }
    eq("fp items", grown.promoted === false && pair.support === 3 && pair.cases.join(",") === "c1,c2,c5" && sigs(grown.patterns) === sigs(ap.patterns));
    eq("fp rule", grown.rules.filter(function (r) { return r.if.join("+") === "a" && r.then === "b"; })[0].confidence === 0.75);
    eq("fp gate", gatePattern(pair, ["a+b"]).status === "REJECTED" && gatePattern(pair, []).promoted === false);
    eq("fp one", fpGrowth([["a"]], 2).patterns[0].label === "SINGLE_CASE_INSIGHT");
    eq("fp cancel", fpGrowth([["a", "b"], ["a", "b"]], 2, { cancelled: true }).status === "BLOCKED");
    var tooMany = [];
    for (var ti = 0; ti < 49; ti++) tooMany.push(["a", "b"]);
    eq("fp cap", fpGrowth(tooMany, 2).status === "BLOCKED" && fpGrowth(tooMany, 2).patterns.length === 0);
    eq("jaccard", jaccard(["a", "b", "c"], ["a", "b", "d"]) === 0.5);
    eq("minhash same", minhash(["a", "b", "c"], ["c", "b", "a"]).estimate === 1 && minhash(["a"], []).estimate === 0);
    var split = informationGain([{ id: "h1", weight: 1 }, { id: "h2", weight: 1 }], { branches: [{ weights: [1, 0] }, { weights: [0, 1] }] });
    var dull = informationGain([{ id: "h1", weight: 1 }, { id: "h2", weight: 1 }], { branches: [{ weights: [1, 1] }, { weights: [1, 1] }] });
    eq("gain", split.basis === "entropy" && split.score === 1 && dull.score === 0 && split.notProbability === true);
    eq("gain fallback", informationGain([], {}).basis === "heuristic");
    var mapped = mapSources([{ path: "src/A.java", text: "import pkg.B;\n" }, { path: "src/B.java", text: "class B {}\n" }]);
    eq("map", mapped.ast === false && mapped.complete === false && mapped.edges[0].resolved === true && mapped.edges[0].resolvedTo === "src/B.java");
    eq("map cap", mapSources(new Array(31)).status === "BLOCKED");
    var pipe = investigate({ goal: "Explain the audio hal", docs: [{ id: "card", text: "audio hal missing" }], records: [{ caseId: "c1", items: ["audio", "hal"] }, { caseId: "c2", items: ["audio", "hal"] }], tokens: ["audio", "hal"], otherTokens: ["audio", "hal"], hypotheses: [{ id: "h", support: ["card"], contradict: [], falsify: "read the import" }], weights: [{ id: "h", weight: 1 }], check: { branches: [{ weights: [1] }] } });
    eq("pipe", pipe.executes === false && pipe.promoted === false && pipe.gate.status === "BLOCKED" && pipe.found[0].id === "card" && pipe.mined.patterns.some(function (p) { return p.signature === "audio+hal"; }));
    eq("reject profile", validateProfile({}).ok === false);
    var good = { schema: 1, profile_id: "g", label: "G", revision: 1, arch: "arm64", android_release: "14", api: 34, ram_mb: 512, confidence: "known", updated_at: now(), drivers: [], hals: [{ id: "hal.audio", name: "audio" }], services: [] };
    eq("accept profile", validateProfile(good).ok === true && validateProfile(good).stale === false);
    eq("api clash", validateProfile(Object.assign(clone(good), { api: 30 })).ok === false);
    eq("stale repo", validateProfile(Object.assign(clone(good), { kernel: { repo: "k", commit: "" } })).stale === true);
    function sc(id) { var list = catalog(), i; for (i = 0; i < list.length; i++) if (list[i].scenario_id === id) return list[i]; }
    var dep = runModel(good, sc("mdl-dependency"));
    eq("dependency", dep.rejected && dep.outcome === "UNKNOWN" && !dep.results.some(function (r) { return r.verdict === "PASS"; }));
    var ev = runModel(good, sc("mdl-evidence"));
    eq("no evidence", ev.components["hal.audio"].state === "DECLARED" && ev.results.some(function (r) { return r.id === "adv" && r.verdict === "UNKNOWN"; }));
    eq("pressure", runModel(good, sc("mdl-pressure")).outcome === "FAIL");
    var high = runModel(Object.assign(clone(good), { ram_mb: 4096 }), sc("mdl-pressure"));
    eq("pressure pass", high.outcome === "PASS" && high.results[0].provenance === "SIMULATED");
    eq("no ram", runModel(Object.assign(clone(good), { ram_mb: null }), sc("mdl-pressure")).rejected === true);
    eq("conflict", runModel(good, sc("mdl-conflict")).outcome === "INCONCLUSIVE");
    var rec = runModel(good, sc("mdl-recovery"));
    eq("recovery", rec.outcome === "PASS" && rec.claims["service.boot"].value === "up" && rec.results.every(function (r) { return r.provenance === "SIMULATED"; }));
    eq("same", JSON.stringify(runModel(good, sc("mdl-recovery"))) === JSON.stringify(runModel(good, sc("mdl-recovery"))));
    eq("what-if", runModel(good, sc("mdl-what-if")).outcome === "UNKNOWN");
    var dag = taskGraph([{ id: "a" }, { id: "b" }, { id: "c" }], [{ from: "a", to: "b" }, { from: "b", to: "c" }]);
    eq("dag", dag.ok === true && dag.order.join(",") === "a,b,c" && dag.executes === false);
    eq("cycle", taskGraph([{ id: "a" }, { id: "b" }], [{ from: "a", to: "b" }, { from: "b", to: "a" }]).ok === false);
    var scc = stronglyConnected([{ id: "a" }, { id: "b" }, { id: "c" }], [{ from: "a", to: "b" }, { from: "b", to: "a" }]);
    eq("scc", scc.cycles.length === 1 && scc.cycles[0].indexOf("c") < 0);
    eq("path", shortestPath([{ id: "a" }, { id: "b" }, { id: "c" }], [{ from: "a", to: "b" }, { from: "b", to: "c" }], "a", "c", 8).path.join(",") === "a,b,c");
    var searched = bm25([{ id: "a", text: "boot failure audio hal" }, { id: "b", text: "storage cleanup recipe" }], "boot audio");
    eq("bm25", searched.ranked[0].id === "a" && searched.ranked[0].factors.terms.indexOf("boot") >= 0 && searched.note.indexOf("not truth") >= 0);
    var fpA = fingerprint("NullPointerException at com.foo.Bar.run(Bar.java:42) /data/app/base 2024-01-02T03:04:05Z");
    var fpB = fingerprint("NullPointerException at com.foo.Bar.run(Bar.java:99) /data/app/other 2024-05-06T07:08:09Z");
    eq("fp", fpA.hash === fpB.hash && fpA.hash !== fingerprint("OtherError at com.foo.Bar.run(Bar.java:42) /data/app/base 2024-01-02T03:04:05Z").hash);
    var rankedH = rankHypotheses([{ id: "h1", support: ["e1"], contradict: [], falsify: "read" }, { id: "h2", support: [], contradict: ["e2"], falsify: "read" }]);
    eq("rank", rankedH[0].id === "h1" && rankedH[0].notProbability === true && rankedH[1].factors.contradict === 1);
    eq("unsafe", checkPriority({ unsafe: true, discrimination: 3, relevance: 3 }).ok === false);
    eq("priority", checkPriority({ discrimination: 4, relevance: 2, cost: 1, riskWeight: 1, penalty: 0 }).score === 4);
    var bus = evidenceBus();
    var pub = bus.publish({ id: "e1", type: "SIMULATION_RESULT", text: "modeled" });
    eq("bus", pub.ok === true && pub.record.mode === "SIMULATED" && bus.publish({ id: "e1", type: "SOURCE_FACT", text: "x" }).ok === false);
    bus.publish({ id: "e2", type: "LOG_OBSERVATION", text: "other" });
    bus.contradict("e1", "e2");
    eq("contra", bus.get("e1").qualification === "Contradicted" && bus.get("e2").qualification === "Contradicted");
    var led = eventLedger(function (s, ev) { s.n = (s.n || 0) + ev.payload.n; return s; });
    led.append({ type: "add", payload: { n: 2 } });
    led.append({ type: "add", payload: { n: 2 } });
    eq("replay", led.replay({ n: 0 }).state.n === 4);
    eq("policy", policyGate({ readOnly: true, approved: false }, { kind: "execute", scope: "host" }).status === "BLOCKED" && policyGate({}, { kind: "inspect" }).executes === false);
    eq("parse", parseMission("").ok === false && parseMission("Explain boot without flashing.").forbidden.indexOf("flash") >= 0);
    var scan = scanImports("import com.foo.Bar;\n#include <stdio.h>\nrequire('fs')\n");
    eq("scan", scan.edges.length === 3 && scan.complete === false && scan.parser === "line-scan");
    var mined = mineSupport([["boot"], ["boot", "hal"], ["disk"]], 2);
    eq("mine", mined.promoted === false && mined.patterns.some(function (p) { return p.items.join("+") === "boot" && p.support === 2 && p.label === "CANDIDATE"; }) && mined.patterns.every(function (p) { return p.items[0] !== "disk"; }));
    eq("anti", antiUnify("boot failed on audio", "boot failed on gpu").pattern.indexOf("$v") >= 0);
    eq("simreplay", replayScenario(good, sc("mdl-recovery")).same === true && replayScenario(good, sc("mdl-recovery")).mode === "SIMULATED");
    eq("norm", normalizeStatus("PASS", "SIMULATED").status === "PARTIAL" && normalizeStatus("PASS", "HOST_EXECUTED").status === "PASS");
    eq("registry", !!findEngine("kernel.retrieve") && engineRegistry().length === 12);
    var step = runModel(good, { preconditions: [], events: [{ id: "s", kind: "advance", component: "hal.audio", to: "SOURCE_PRESENT", evidence: "tree" }, { id: "j", kind: "advance", component: "hal.audio", to: "DEVICE_TESTED", evidence: "no" }] });
    eq("ladder", step.components["hal.audio"].state === "SOURCE_PRESENT" && step.results.some(function (r) { return r.id === "j" && r.verdict === "UNKNOWN"; }));
    eq("host skip", runModel(good, { preconditions: [], events: [{ id: "h", kind: "host" }] }).outcome === "SKIPPED");
    eq("block", !!blocked("fastboot flash boot boot.img") && blocked("uname -a") === "");
    eq("exit0 bare", judgeWork({ state: "done", code: 0, text: "ok" }, "").verdict !== "PASS");
    eq("exit0 rule", judgeWork({ state: "done", code: 0, text: "ok" }, "exit0").verdict === "PASS");
    eq("runner down", judgeWork({ state: "error", text: "", err: "died" }, "exit0").verdict === "INCONCLUSIVE");
    eq("redact", redact({ password: "hunter2", note: "a@b.co" }).password === "[redacted]" && redact({ note: "a@b.co" }).note.indexOf("@") < 0);
    var bad = normalizeEvidence({ provenance: "DEVICE_VERIFIED", verdict: "PASS", identity: "", check: "", output: "", limitations: "" });
    eq("no promote", bad.ok && bad.record.provenance === "DEVICE_OBSERVED" && bad.record.verdict === "UNKNOWN");
    var kept = normalizeEvidence({ provenance: "DEVICE_VERIFIED", verdict: "PASS", identity: "serial", check: "boot", output: "ok", limitations: "one check" });
    eq("verified", kept.ok && kept.record.provenance === "DEVICE_VERIFIED");
    var doc = blank();
    eq("flash lock", setControl(doc, "autoFlash", "MANUAL").ok === false && doc.controls.autoFlash === "OFF");
    eq("auto bare", setControl(doc, "lab", "AUTOMATIC").ok === false && doc.controls.lab === "OFF");
    eq("auto ok", setControl(doc, "lab", "AUTOMATIC", { actions: ["model"], trigger: "arm", budgetMs: 5000, retries: 0, stop: ["budget"] }).ok === true);
    eq("no flash scope", setControl(doc, "jobs", "AUTOMATIC", { actions: ["flash"], trigger: "arm", budgetMs: 5000, retries: 0, stop: ["budget"] }).ok === false);
    eq("modes", capabilities().VIRTUAL_ANDROID.enabled === false && capabilities().HYBRID.enabled === false && capabilities().MODEL.enabled === true);
    var map = runnerMap();
    eq("runner launch", map.rows.some(function (r) { return r.capability === "Launch command/job" && r.state === "EXISTS"; }));
    eq("runner cwd", map.rows.some(function (r) { return r.capability === "Working directory" && r.state === "PARTIAL"; }));
    eq("runner timeout", map.rows.some(function (r) { return r.capability === "Timeout" && r.state === "PARTIAL"; }));
    eq("runner env", map.rows.some(function (r) { return r.capability === "Environment allowlist" && r.state === "MISSING"; }));
    eq("not a vm", sandboxLimits().isolation.indexOf("not a VM") > 0);
    eq("path reject", relPathOk("../etc/passwd") === false && relPathOk("/tmp/x") === false && relPathOk("src/Main.java") === true);
    var savedMem = mem;
    var savedWork = W.MeridianWork;
    mem = blank();
    var cancelledJobs = [];
    W.MeridianWork = { available: function () { return "1"; }, app: function () { return "parallel"; }, start: function () { return "ok"; }, cancel: function (id) { cancelledJobs.push(String(id)); return "ok"; } };
    try {
      mem.controls.jobs = "OFF";
      mem.controls.ai = "MANUAL";
      eq("plan shell", planTask("rm -rf /").ok === false && planTask("rm -rf /").executes === false && planTask("rm -rf /").code === "VALIDATION_ERROR");
      mem.sessions.s1 = { schema: 1, id: "s1", mode: "MODEL", status: "OPEN", profile_id: "g", profile_revision: 1, allow_stale: true, jobs: [], results: [], timeline: [], scenario_id: "", scenario_version: 0 };
      eq("model no host", preflight("s1", { type: "inspect" }).ok === false && preflight("s1", { type: "inspect" }).code === "TASK_UNSUPPORTED");
      mem.sessions.s1.mode = "HOST";
      eq("jobs off", preflight("s1", { type: "inspect" }).ok === false);
      mem.controls.jobs = "MANUAL";
      eq("no workspace", preflight("s1", { type: "inspect" }).checks.some(function (c) { return c.id === "workspace" && c.status === "FAIL"; }));
      mem.workspaces.w12345678 = { schema: 1, id: "w12345678", session_id: "s1", state: "MISSING", inventory_fp: "" };
      mem.sessions.s1.workspace_id = "w12345678";
      eq("preflight inspect", preflight("s1", { type: "inspect", source: "user" }).ok === true);
      /* a host job goes through MeridianJobs under the Lab's own id (a stand-in MeridianJobs; nothing is stored) */
      var savedJobs = W.MeridianJobs, q0 = quiet, seen = [];
      W.MeridianJobs = { run: function (kind, req, o) { seen.push([kind, o.id, !!req.stream]); if (o.onStart) o.onStart(o.id); return Promise.resolve({ ok: true }); } };
      quiet = 1;
      try {
        var hr = runHost("s1", "echo lab", "");
        eq("host via jobs", hr.ok === true && seen.length === 1 && seen[0][0] === "termux" && seen[0][1] === hr.job && seen[0][2] === true);
        /* a Lab session cancels only its own jobs, once, and never one that has ended */
        eq("host cancel refuses a job of another session", cancelHost("s1", "another-session-job").ok === false && cancelledJobs.length === 0);
        eq("host cancel takes its own running job", cancelHost("s1", hr.job).ok === true && cancelledJobs.length === 1 && cancelledJobs[0] === hr.job);
        eq("host cancel is sent once", cancelHost("s1", hr.job).ok === false && cancelledJobs.length === 1);
        var ended = load().sessions.s1; ended.jobs[0].state = "done"; ended.jobs[0].cancelAck = false; commit();
        eq("host cancel refuses a job that has ended", cancelHost("s1", hr.job).ok === false && cancelledJobs.length === 1);
        mem.runs.own = { run_id: "own", lab_session_id: "s1", state: "RUNNING" };
        mem.runs.other = { run_id: "other", lab_session_id: "s2", state: "RUNNING" };
        eq("run cancel refuses a run of another session", cancelRun("s1", "other").ok === false && cancelledJobs.length === 1);
        eq("run cancel takes its own running run", cancelRun("s1", "own").ok === true && cancelledJobs.length === 2 && cancelledJobs[1] === "own");
        eq("run cancel is sent once", cancelRun("s1", "own").ok === false && cancelledJobs.length === 2);
        delete mem.runs.own; delete mem.runs.other;
      } finally { W.MeridianJobs = savedJobs; quiet = q0; }
      eq("command confined", preflight("s1", { type: "command", command: "uname -a", source: "user" }).ok === false);
      eq("command ack", preflight("s1", { type: "command", command: "uname -a", source: "user", acknowledge: "NOT_ISOLATED" }).ok === true);
      eq("ai command", validateTask({ type: "command", command: "uname -a", source: "ai", acknowledge: "NOT_ISOLATED" }).ok === false);
      var built = buildTaskScript({ type: "inspect", source: "user" }, "w12345678", mem);
      eq("inspect script", built.ok === true && built.script.indexOf("stream") < 0 && blocked(built.script) === "" && built.script.indexOf(LAB_REL + "/w12345678") > 0);
      eq("reset locked", blocked(resetScript("w12345678")) !== "");
      eq("reset confirm", resetWorkspace("w12345678", "no").ok === false && resetWorkspace("w12345678", "no").code === "VALIDATION_ERROR");
      eq("bad diff", diffPaths("--- a/../x\n+++ b/../x\n").ok === false);
      var goodDiff = "--- a/src/Main.java\n+++ b/src/Main.java\n@@ -1 +1 @@\n-a\n+b\n";
      eq("good diff", diffPaths(goodDiff).ok === true && buildApplyScript(goodDiff).indexOf("patch --forward") > 0 && buildApplyScript(goodDiff).indexOf("rm ") < 0);
      mem.candidates.c1 = { schema: 1, id: "c1", session_id: "s1", status: "PENDING", applied: false, diff: goodDiff, base_fp: "", paths: ["src/Main.java"] };
      eq("apply early", applyCandidate("c1").ok === false);
      mem.candidates.c1.status = "APPROVED";
      mem.workspaces.w12345678.inventory_fp = "abc";
      eq("stale base", applyCandidate("c1").code === "VALIDATION_ERROR");
      mem.runs.a = { run_id: "a", task: { type: "inspect", expect: "" }, script_fp: "1", profile_id: "g", profile_revision: 1, backend_id: "termux", execution_mode: "HOST", verdict: "UNKNOWN", provenance: "HOST_TESTED", exit_code: null, state: "WAITING" };
      mem.runs.b = { run_id: "b", task: { type: "list", expect: "" }, script_fp: "2", profile_id: "g", profile_revision: 1, backend_id: "termux", execution_mode: "HOST", verdict: "FAIL", provenance: "HOST_TESTED", exit_code: 1, state: "REVIEW_REQUIRED" };
      var cmp = compareRuns("a", "b");
      eq("compare warn", cmp.ok === true && cmp.equivalent === false && cmp.warnings.length > 0);
      eq("plan read", planTask("read src/Main.java").ok === true && planTask("read src/Main.java").task.source === "ai" && planTask("read src/Main.java").executes === false);
      eq("plan escape", planTask("read ../x").ok === false);
      mem.controls.jobs = "AUTOMATIC";
      mem.controls.scope = { actions: ["inspect"], trigger: "arm", budgetMs: 5000, retries: 0, stop: ["budget"] };
      eq("auto read ok", preflight("s1", { type: "inspect", source: "ai" }).ok === true);
      eq("auto command no", preflight("s1", { type: "command", command: "uname -a", source: "user", acknowledge: "NOT_ISOLATED" }).ok === false);
    } finally { mem = savedMem; W.MeridianWork = savedWork; }
    quiet = 1;
    var savedCase = mem;
    mem = blank();
    try {
      mem.profiles["g@1"] = good;
      var opened = openCase({ title: "Boot" });
      eq("case new", opened.ok === true && opened.case.status === "NEW");
      var cid = opened.case.sessionId;
      eq("no jump", transitionCase(cid, "VERIFIED", "no").ok === false);
      eq("project only", linkContext(cid, { projectId: "tree" }).status === "NEW");
      eq("context", linkContext(cid, { profile_id: "g", revision: 1 }).status === "CONTEXT_READY");
      eq("intake", intake(cid, "Explain a boot failure without flashing.").executes === false);
      var planned = planCase(cid);
      eq("plan quiet", planned.ok === true && planned.executes === false && planned.plan.steps.length >= 2 && load().cases[cid].status === "CONTEXT_READY");
      eq("plan state", transitionCase(cid, "PLAN_READY", "plan").ok === true);
      eq("hyp bare", addHypothesis(cid, { summary: "ram", falsify: "" }).ok === false);
      eq("hyp ok", addHypothesis(cid, { summary: "Service never came up", falsify: "Read the modeled boot claim.", confidence: "high" }).ok === true && !load().cases[cid].hypotheses[0].verdict);
      var approved = approveCheck(cid, "ctx");
      eq("active", approved.ok === true && load().cases[cid].status === "ACTIVE");
      var ran = broker(cid, approved.check.id);
      eq("broker inspect", ran.ok === true && ran.executes === false && ran.modeLabel === "INSPECTED" && load().cases[cid].status === "REVIEW");
      eq("judge inspect", judgeCase(load().cases[cid]).recommendation === "INCONCLUSIVE");
      eq("no verified", transitionCase(cid, "VERIFIED", "wish").ok === false);
      eq("no build", claimBuild().ok === false);
      eq("recheck missing", recordRecheck(cid, { runId: "missing", criterion: "exit 0" }).ok === false);
      eq("rule confirmed", addRule(cid, { if: "low ram", then: "boot fails", status: "confirmed", evidenceIds: [] }).ok === false);
      eq("rule assumed", addRule(cid, { if: "low ram", then: "boot fails", status: "assumed", evidenceIds: [] }).ok === true);
      addObservation(cid, { key: "boot", value: "up", text: "a@b.co", provenance: "INFERRED" });
      addObservation(cid, { key: "boot", value: "down", text: "other", provenance: "SIMULATED" });
      var obs = load().cases[cid].observations;
      eq("contradict", obs.length === 2 && obs[0].contradictory === true && obs[1].contradictory === true && obs[0].text.indexOf("@") < 0 && obs[1].grade === "modeled");
      eq("registry", registry().some(function (r) { return r.gate === "RED" && r.offline === false; }));
      eq("timeout advisory", resourcePolicy().timeout.enforcement === "advisory");
      load().cases[cid].status = "VERIFIED";
      eq("scope", transitionCase(cid, "ACTIVE", "again", {}).ok === false);
      eq("new scope", transitionCase(cid, "ACTIVE", "again", { scope: "new-investigation" }).ok === true);
      eq("council", council(cid).executes === false && council(cid).notes.length === 3);
      eq("L01", layerRun("L01", cid, { goal: "Keep looking, do not run a command." }).executes === false);
      eq("L05", layerRun("L05", cid).executes === false);
      eq("L10", nextCheck(cid).executes === false);
      eq("L15", layerRun("L15", cid).modeLabel === "SIMULATED" && layerRun("L15", cid).executes === false);
      eq("L18", layerRun("L18", cid).ok === false);
      eq("L07", classifySymptom("boot crash in the driver").labels.indexOf("driver") >= 0 && classifySymptom("hello").labels[0] === "unknown");
      eq("map", systemMap(cid).executes === false && systemMap(cid).nodes.length > 0);
      eq("decision", addDecision(cid, { text: "stop", evidenceIds: [] }).ok === false);
      eq("layers", layerMap().length === 25);
      var snap = JSON.parse(JSON.stringify(mem));
      var kept = snap.cases[cid].title;
      mem = mergeDoc(blank(), snap);
      eq("recover", mem.cases[cid].title === kept && mem.cases[cid].mission && mem.cases[cid].mission.goal.length > 0);
      var a = openCase({ title: "Audio A" }).case.sessionId;
      var b = openCase({ title: "Audio B" }).case.sessionId;
      eq("e2e empty", workCase(a).ok === false && workCase(a).executes === false);
      intake(a, "audio hal missing");
      intake(b, "audio hal missing on boot");
      addHypothesis(a, { summary: "audio hal failed", falsify: "Read the audio hal state." });
      addHypothesis(a, { summary: "gpu clock wrong", falsify: "Read the gpu clock." });
      addObservation(a, { key: "audio", value: "down", text: "hal down", provenance: "INFERRED" });
      addObservation(b, { key: "audio", value: "down", text: "hal down", provenance: "INFERRED" });
      var keptFamily = { E: W.MeridianEngines, D: W.MeridianDoctor, A: W.MeridianAurora };
      var puts = [];
      W.MeridianEngines = Object.assign({}, keptFamily.E, {
        has: function (e, n) { if ((e === "knowledge" && n === "keep") || (e === "build" && n === "program")) return true; return keptFamily.E.has(e, n); },
        ask: function (e, n, i, o) {
          if (e === "knowledge" && n === "keep" && i && i.note) { puts.push(i.note.trust); return Promise.resolve({ run: "sc", state: "done", verdict: "kept", output: { id: "C-sc" }, evidence: null, used: [], why: "" }); }
          if (e === "build" && n === "program") throw new Error("forge ran");
          return keptFamily.E.ask(e, n, i, o);
        }
      });
      W.MeridianDoctor = { isProblem: function () { return false; }, areaFor: function () { return ""; }, diagnose: function () { throw new Error("diagnose ran"); } };
      W.MeridianAurora = { facts: function () { return { lines: ["screen: lab"], what: ["screen"] }; } };
      var worked = workCase(a);
      var audioId = load().cases[a].hypotheses[0].id;
      eq("e2e run", worked.ok === true && worked.executes === false && worked.promoted === false && worked.gate.status === "BLOCKED");
      eq("e2e retrieve", worked.retrieval[0] && worked.retrieval[0].id === b);
      eq("e2e similar", worked.similar && worked.similar.caseId === b && worked.similar.jaccard > 0);
      eq("e2e mine", worked.mined.patterns.some(function (p) { return p.cases.indexOf(a) >= 0 && p.cases.indexOf(b) >= 0 && p.promoted === false; }));
      eq("e2e rank", worked.ranked[0].id === audioId && worked.ranked[0].notProbability === true);
      eq("e2e gain", worked.selection.hypothesisId === audioId && worked.selection.basis === "entropy");
      eq("e2e trust", worked.candidate.promoted === false && worked.candidate.trust === "UNVERIFIED");
      var told = knowledgeOf({ output: { cards: [{ id: "k-hal", title: "Audio HAL", status: "proven", from: "library" }, { id: "L-1", title: "HAL note", status: "learned", from: "learned" }] }, used: ["k-hal", "L-1"], evidence: { cards: "words" } }, "audio hal");
      eq("family", told.status === "PASS" && told.sources[0].established === true && told.sources[1].established === false && told.used.length === 2 && told.phone.owner === "Aurora" && worked.knowledge === null && worked.tools.forge.ran === false && worked.tools.doctor.ran === false);
      var offered = offerCase(a);
      eq("offer", offered.trust === "UNVERIFIED" && offered.promoted === false && puts.length === 1 && puts[0] === "UNVERIFIED");
      eq("not identity", worked.similar.jaccard < 1 && worked.similar.method === "minhash");
      eq("no ast", parserReport().treeSitter === false && parserReport().fts5Local === false);
      linkContext(a, { projectId: "audio", profile_id: "g", revision: 1 });
      eq("e2e plan", planCase(a).executes === false && nextCheck(a).check.id === "falsify" && nextCheck(a).basis === "entropy" && nextCheck(a).executes === false);
      var before = worked.ranked.filter(function (r) { return r.id === audioId; })[0].score;
      addObservation(a, { key: "audio", value: "up", text: "hal up", provenance: "SIMULATED" });
      var again = workCase(a);
      var after = again.ranked.filter(function (r) { return r.id === audioId; })[0].score;
      eq("e2e contra", after < before && load().cases[a].hypotheses[0].contradict.length === 2);
      var sig = worked.mined.patterns.filter(function (p) { return p.items.length > 1; })[0].signature;
      load().cases[a].failedSignatures = [sig];
      eq("e2e reject", workCase(a).candidate.status === "REJECTED" && workCase(a).candidate.promoted === false);
      eq("offer refused", offerCase(a).status === "REJECTED" && puts.length === 1);
      W.MeridianEngines = keptFamily.E;
      W.MeridianDoctor = keptFamily.D;
      W.MeridianAurora = keptFamily.A;
      var calls = [];
      var keepTools = { E: W.MeridianEngines, D: MeridianPage.need("debug"), R: MeridianPage.need("repro"), G: MeridianPage.need("diag") };
      var forgeAskFn = function (i) { calls.push(["forge", i.prompt]); return { state: "done", verdict: "pass", output: { files: [], note: "built" }, evidence: "1 Sandbox run" }; };
      W.MeridianEngines = Object.assign({}, keepTools.E, {
        has: function (e, n) { if (e === "build" && n === "program") return true; return keepTools.E.has(e, n); },
        ask: function (e, n, i, o) {
          if (e === "build" && n === "program") return forgeAskFn(i, o);
          return keepTools.E.ask(e, n, i, o);
        },
        stop: function (r) { calls.push(["stop", r]); }
      });
      MeridianPage.stub("debug", { open: function (req) { calls.push(["debug", req.file]); return true; }, toolsFor: function () { return null; } });
      MeridianPage.stub("repro", { capture: function (o) { calls.push(["repro", o.cmds[0]]); return { ok: true, bundle: { id: "p1" } }; }, list: function () { return []; } });
      MeridianPage.stub("diag", { readError: function () { return { keyLine: "Error: x", firstLine: "", cascade: 0 }; }, snapshot: function (inp) { return { out: inp.out, cmd: "", missing: [] }; }, classify: function () { return { primary: "unknown" }; }, fixCase: function (spec) { calls.push(["fix", spec.files[0].path]); return { files: [{ path: spec.files[0].path, text: "candidate" }], changed: true }; } });
      var fid = openCase({ title: "Build" }).case.sessionId;
      intake(fid, "gradle build failed");
      addHypothesis(fid, { summary: "forge log is the signal", falsify: "Read the forge result." });
      eq("pick forge", selectTool(fid).tool === "forge" && selectTool(fid).executes === false && selectTool(a).tool === "diagnose");
      var prep = prepareOp(fid, "forge", {});
      eq("await", prep.ok === true && prep.op.status === "AWAITING_APPROVAL" && prep.executes === false && calls.length === 0);
      eq("needs approval", runOp(fid, prep.op.id).ok === false && calls.length === 0);
      approveOp(fid, prep.op.id);
      var other = prepareOp(fid, "debug", { file: "src/A.java", line: 3, lang: "java" });
      eq("scope", runOp(fid, other.op.id).ok === false && calls.length === 0);
      var forged = runOp(fid, prep.op.id);
      eq("forge call", forged.op.status === "RESULT_CAPTURED" && forged.buildVerified === false && forged.applied === false && calls[0][0] === "forge" && forged.op.reeval.executes === false);
      eq("stale", runOp(fid, prep.op.id).ok === false && calls.length === 1);
      eq("no build claim", claimBuild().ok === false && !(load().cases[fid].tests || []).some(function (t) { return t.modeLabel === "BUILD_VERIFIED"; }));
      var held = prepareOp(fid, "repro", { files: [{ path: "src/A.java", text: "class A {}" }], cmds: ["uname -a"] });
      approveOp(fid, held.op.id);
      cancelOp(fid, held.op.id);
      eq("op cancel", runOp(fid, held.op.id).ok === false && !calls.some(function (x) { return x[0] === "repro"; }));
      eq("blocked cmd", prepareOp(fid, "repro", { cmds: ["fastboot flash boot boot.img"] }).ok === false);
      var refused = prepareOp(fid, "repro", { files: [{ path: "src/A.java", text: "x" }], cmds: ["true"] });
      rejectOp(fid, refused.op.id);
      eq("op reject", runOp(fid, refused.op.id).ok === false);
      eq("bad path", prepareOp(fid, "debug", { file: "../etc/passwd", line: 1 }).ok === false);
      approveOp(fid, other.op.id);
      eq("debug open", runOp(fid, other.op.id).op.status === "RESULT_CAPTURED" && calls.some(function (x) { return x[0] === "debug"; }));
      var fx = prepareOp(fid, "fixer", { files: [{ path: "src/A.java", text: "class A {}" }], error: "error: x" });
      approveOp(fid, fx.op.id);
      var fixed = runOp(fid, fx.op.id);
      eq("fixer preview", fixed.op.status === "RESULT_CAPTURED" && fixed.applied === false && calls.some(function (x) { return x[0] === "fix"; }));
      var diag = prepareOp(fid, "diagnose", {});
      approveOp(fid, diag.op.id);
      eq("diag block", runOp(fid, diag.op.id).op.status === "BLOCKED");
      eq("host block", prepareOp(fid, "host", {}).ok === true && approveOp(fid, prepareOp(fid, "host", {}).op.id) && true);
      var host = prepareOp(fid, "host", {});
      approveOp(fid, host.op.id);
      eq("no start", runOp(fid, host.op.id).op.status === "BLOCKED");
      addObservation(fid, { key: "log", value: "err", text: "Error: boom", provenance: "INFERRED" });
      eq("diag read", inspectDiag(fid).executes === false && inspectDiag(fid).keyLine === "Error: x");
      var again = prepareOp(fid, "forge", {});
      approveOp(fid, again.op.id);
      var snapOp = JSON.parse(JSON.stringify(mem));
      mem = mergeDoc(blank(), snapOp);
      eq("op recover", load().cases[fid].ops.some(function (o) { return o.id === again.op.id && o.status === "APPROVED" && o.approval.used === false; }));
      eq("op resume", runOp(fid, again.op.id).op.status === "RESULT_CAPTURED");
      var grant = prepareOp(fid, "forge", { prompt: "gradle build failed once" });
      approveOp(fid, grant.op.id);
      var bound = load().cases[fid].ops.filter(function (o) { return o.id === grant.op.id; })[0].approval;
      var beforeCopy = calls.length;
      var copied = copyCase(fid);
      eq("copy bound", bound.caseId === fid && bound.opId === grant.op.id && bound.tool === "forge" && !!bound.inputHash && bound.used === false);
      eq("copy refuses", copied.ok === true && copied.caseId !== fid && runOp(copied.caseId, grant.op.id).ok === false && calls.length === beforeCopy);
      eq("owner once", runOp(fid, grant.op.id).op.status === "RESULT_CAPTURED" && calls.length === beforeCopy + 1);
      eq("single use", runOp(fid, grant.op.id).ok === false && runOp(copied.caseId, grant.op.id).ok === false && calls.length === beforeCopy + 1);
      var grant2 = prepareOp(fid, "forge", { prompt: "gradle build failed twice" });
      approveOp(fid, grant2.op.id);
      var evil = clone(load().cases[fid]);
      evil.sessionId = idOf("eng");
      load().cases[evil.sessionId] = evil;
      var beforeRevoke = calls.length;
      rejectOp(fid, grant2.op.id);
      eq("revoke both", runOp(fid, grant2.op.id).ok === false && runOp(evil.sessionId, grant2.op.id).ok === false && calls.length === beforeRevoke);
      var grant3 = prepareOp(fid, "debug", { file: "src/B.java", line: 4, lang: "java" });
      approveOp(fid, grant3.op.id);
      load().cases[fid].ops.filter(function (o) { return o.id === grant3.op.id; })[0].input.line = 9;
      var beforeTamper = calls.length;
      eq("payload", runOp(fid, grant3.op.id).ok === false && calls.length === beforeTamper);
      load().cases[fid].ops.filter(function (o) { return o.id === grant3.op.id; })[0].input.line = 4;
      eq("payload stays dead", runOp(fid, grant3.op.id).ok === false && calls.length === beforeTamper);
      var grant4 = prepareOp(fid, "debug", { file: "src/C.java", line: 1, lang: "java" });
      approveOp(fid, grant4.op.id);
      load().cases[fid].ops.filter(function (o) { return o.id === grant4.op.id; })[0].tool = "forge";
      eq("tool", runOp(fid, grant4.op.id).ok === false && calls.length === beforeTamper);
      var spent = prepareOp(fid, "forge", { prompt: "gradle build failed thrice" });
      approveOp(fid, spent.op.id);
      var spentId = load().cases[fid].ops.filter(function (o) { return o.id === spent.op.id; })[0].approval.id;
      load().approvals[spentId].used = true;
      var stale = JSON.parse(JSON.stringify(mem));
      stale.approvals[spentId].used = false;
      mem = mergeDoc(mem, stale);
      eq("no revive", load().approvals[spentId].used === true && runOp(fid, spent.op.id).ok === false);
      var twin = prepareOp(fid, "forge", { prompt: "gradle build one grant" });
      approveOp(fid, twin.op.id);
      var beforeTwin = calls.length;
      eq("one grant", runOp(fid, twin.op.id).op.status === "RESULT_CAPTURED" && runOp(fid, twin.op.id).ok === false && calls.length === beforeTwin + 1);
      var savedRun = forgeAskFn;
      forgeAskFn = function () { calls.push(["empty"]); return { state: "done", verdict: "pass", output: {} }; };
      var bare = prepareOp(fid, "forge", { prompt: "gradle build bare" });
      approveOp(fid, bare.op.id);
      eq("bare ok", runOp(fid, bare.op.id).op.status === "FAILED" && runOp(fid, bare.op.id).buildVerified !== true);
      forgeAskFn = function () { throw new Error("down"); };
      var boom = prepareOp(fid, "forge", { prompt: "gradle build boom" });
      approveOp(fid, boom.op.id);
      eq("tool throw", runOp(fid, boom.op.id).op.status === "FAILED");
      var later = null;
      forgeAskFn = function () { return { then: function (ok) { later = ok; } }; };
      var race = prepareOp(fid, "forge", { prompt: "gradle build race" });
      approveOp(fid, race.op.id);
      var pending = runOp(fid, race.op.id);
      eq("pending", pending.pending === true && pending.op.status === "RUNNING");
      cancelOp(fid, race.op.id);
      later({ state: "done", verdict: "pass", output: { note: "built" }, evidence: "1 Sandbox run" });
      eq("cancel wins", load().cases[fid].ops.filter(function (o) { return o.id === race.op.id; })[0].status === "CANCELLED");
      forgeAskFn = savedRun;
      var broken = prepareOp(fid, "forge", { prompt: "gradle build broken grant" });
      approveOp(fid, broken.op.id);
      var brokenOp = load().cases[fid].ops.filter(function (o) { return o.id === broken.op.id; })[0];
      load().approvals[brokenOp.approval.id] = "corrupt";
      eq("corrupt grant", runOp(fid, broken.op.id).ok === false);
      var missing = prepareOp(fid, "forge", { prompt: "gradle build missing grant" });
      approveOp(fid, missing.op.id);
      var missingOp = load().cases[fid].ops.filter(function (o) { return o.id === missing.op.id; })[0];
      delete load().approvals[missingOp.approval.id];
      var atMissing = calls.length;
      eq("missing grant", runOp(fid, missing.op.id).ok === false && calls.length === atMissing);
      missingOp.status = "RESULT_CAPTURED";
      load().approvals[missingOp.approval.id] = { id: missingOp.approval.id, caseId: fid, opId: missing.op.id, tool: "forge", inputHash: missingOp.approval.inputHash, used: false };
      eq("inconsistent", runOp(fid, missing.op.id).ok === false);
      var left = idOf("z"), right = idOf("z"), atSeq = load().seq;
      load().seq = atSeq + 10;
      idOf("z");
      mem = mergeDoc(mem, { seq: 1, approvals: {} });
      eq("seq", left !== right && load().seq === atSeq + 11);
      var keptAurora = W.MeridianAurora;
      W.MeridianAurora = { facts: function () { throw new Error("no"); } };
      var known = knowledgeOf({ output: { cards: [null, { title: "Dup", status: "unverified" }, { title: "Proven", status: "proven" }] } }, "audio hal"), down = knowledgeOf({ output: null, why: "no answer in 10 s" }, "audio hal");
      eq("bad cards", known.executes === false && known.sources.length === 2 && known.sources.filter(function (s) { return s.established; }).length === 1 && !known.phone && down.status === "INCONCLUSIVE" && down.why === "no answer in 10 s");
      W.MeridianAurora = keptAurora;
      var battery = addHypothesis(fid, { summary: "battery drain", falsify: "Read the battery state." });
      addObservation(fid, { key: "battery", value: "low", text: "once", provenance: "DEVICE_OBSERVED" });
      relateEvidence(load().cases[fid]);
      var onceScore = rankHypotheses(load().cases[fid].hypotheses).filter(function (r) { return r.id === battery.hypothesis.id; })[0].score;
      addObservation(fid, { key: "battery", value: "low", text: "again", provenance: "DEVICE_OBSERVED" });
      relateEvidence(load().cases[fid]);
      var twiceScore = rankHypotheses(load().cases[fid].hypotheses).filter(function (r) { return r.id === battery.hypothesis.id; })[0].score;
      eq("no inflate", onceScore === twiceScore && onceScore === 3);
      var radio = addHypothesis(fid, { summary: "radio silent", falsify: "Read the radio." });
      relateEvidence(load().cases[fid]);
      eq("missing quiet", rankHypotheses(load().cases[fid].hypotheses).filter(function (r) { return r.id === radio.hypothesis.id; })[0].factors.contradict === 0);
      eq("weakened", load().cases[a].hypotheses[0].status === "weakened");
      var odd = openCase({ title: "Odd" }).case.sessionId;
      intake(odd, "zzzzqqqq platypus");
      var oddWork = workCase(odd);
      eq("not equivalent", oddWork.similar == null || (oddWork.similar.jaccard > 0 && oddWork.similar.note.indexOf("not causation") >= 0));
      var stopped = false, extra = 0, cap = null;
      while (extra < 30 && !stopped) {
        cap = addHypothesis(fid, { summary: "extra hypothesis " + extra, falsify: "Read extra " + extra + "." });
        extra += 1;
        if (cap && cap.status === "BLOCKED") stopped = true;
      }
      eq("cap", stopped === true && cap.status === "BLOCKED");
      var jobLeft = enqueueCase(fid);
      destroy();
      eq("left page", jobLeft.cancelled === true && jobLeft.status === "cancelled");
      W.MeridianEngines = keepTools.E;
      MeridianPage.unstub("debug");
      MeridianPage.unstub("repro");
      MeridianPage.unstub("diag");
      eq("e2e replay", replayCase(a).same === true && replayCase(a).count > 3);
      var exported = caseBundle(a);
      eq("e2e export", exported.ok === true && exported.pack.analysis && exported.pack.analysis.promoted === false && !!exported.pack.integrity);
      var queued = [];
      var oldTO = W.setTimeout, oldCT = W.clearTimeout;
      W.setTimeout = function (fn) { queued.push(fn); return 7; };
      W.clearTimeout = function () { queued.length = 0; };
      var job = enqueueCase(a);
      eq("e2e queue", job.async === true && job.status === "queued" && job.executes === false);
      cancelJob(job);
      eq("e2e cancel", job.status === "cancelled" && queued.length === 0 && job.result == null);
      W.setTimeout = oldTO;
      W.clearTimeout = oldCT;
      var bundled = caseBundle(cid);
      eq("bundle", bundled.ok === true && bundled.pack.kind === "android-lab.engineering-case" && !!bundled.pack.integrity);
      var trap = 0;
      var keepForge = MeridianPage.need("forge");
      MeridianPage.stub("forge", { run: function () { trap += 1; return { ok: true, why: "should not run" }; }, kinds: function () { return []; }, running: function () { return false; } });
      eq("gen zero", generatorRun({ cases: 0, seed: 1, target: "fixture" }).status === "BLOCKED");
      eq("gen target", generatorRun({ cases: 1, seed: 1, target: "live-kernel" }).status === "BLOCKED" && trap === 0);
      eq("gen cap", generatorRun({ mode: "TRAIN", cases: 100, variants: 9, seed: 4, target: "fixture" }).cases <= 8 && trap === 0);
      var g1 = generatorRun({ mode: "TRAIN", cases: 2, variants: 1, seed: 11, target: "fixture" });
      var g2 = generatorRun({ mode: "TRAIN", cases: 2, variants: 1, seed: 11, target: "fixture" });
      eq("gen seed", g1.scenarios.join("|") === g2.scenarios.join("|") && g1.scenarios.join("|").indexOf("radio-holdout") < 0 && g1.buildVerified === false && g1.verified === false && g1.curriculum.advanced === false && trap === 0);
      eq("gen replay", generatorReplay(11).deterministic === true);
      var held = generatorHoldout(11);
      eq("gen holdout", held.scenarios[0].indexOf("radio-holdout") === 0 && g1.scenarios.join("|").indexOf("radio-holdout") < 0);
      var challenge = generatorRun({ mode: "CHALLENGE", cases: 1, seed: 2, target: "fixture", faults: ["contradiction", "no-oracle"] });
      eq("gen challenge", challenge.results[0].verified === false && challenge.executes === false && trap === 0);
      eq("gen no oracle", generatorRun({ mode: "CHALLENGE", cases: 1, seed: 2, target: "fixture", faults: ["no-oracle"] }).results[0].status === "INCONCLUSIVE");
      eq("gen empty", acceptToolResult({ ok: true }).accepted === false && acceptToolResult({ ok: false, why: "timeout" }).accepted === false);
      eq("gen cancel", generatorRun({ mode: "TRAIN", cases: 2, seed: 1, target: "fixture", cancelBefore: true }).status === "CANCELLED" && trap === 0);
      var mismatch = generatorRun({ mode: "CHALLENGE", cases: 1, seed: 5, target: "fixture", faults: ["tool-mismatch"] });
      eq("gen regress", mismatch.results[0].status === "FAIL" && mismatch.results[0].taxonomy === "FIXER_MISMATCH" && load().generator.regressions.some(function (r) { return r.taxonomy === "FIXER_MISMATCH"; }));
      var nulls = generatorRun({ mode: "CHALLENGE", cases: 1, seed: 6, target: "fixture", faults: ["null-card"] });
      eq("gen null", nulls.results[0].status === "PASS" && nulls.results[0].kept === 1 && nulls.results[0].verified === false);
      var java = languageProfiles().filter(function (p) { return p.id === "java"; })[0];
      eq("gen java", java.lexical === true && java.structural === false && java.ast === false);
      eq("gen domain", domainCatalog().every(function (d) { return W.MeridianAndroidEng ? !!(d.coverage && d.note && d.confidence !== "verified") : d.coverage === "names-only" && d.confidence === "unknown"; }));
      var eng = generatorRun({ mode: "ENGINEER", cases: 1, seed: 1, target: "fixture", text: "class Fixture { }", strategy: "compare" });
      eq("gen engineer", eng.applied === false && eng.buildVerified === false && eng.executes === false && eng.fixers.every(function (f) { return f.called === false && f.basis === "HEURISTIC_SCORE"; }) && trap === 0);
      eq("gen duplicate", generatorRun({ mode: "CHALLENGE", cases: 1, seed: 8, target: "fixture", faults: ["duplicate-evidence"] }).results[0].inflated === false);
      eq("gen transition", generatorRun({ mode: "CHALLENGE", cases: 1, seed: 9, target: "fixture", faults: ["bad-transition"] }).results[0].status === "PASS");
      MeridianPage.unstub("forge");
      /* the probe without a Sandbox and without the Termux runner (Parallel has both: take them away for this check) */
      ["sandbox", "parallel.jobOpen", "parallel.jobPoll"].forEach(function (c) { MeridianPage.stub(c, undefined); });
      eq("env absent", envProbe().code === "ENV_UNAVAILABLE" && envProbe().executes === false);
      ["sandbox", "parallel.jobOpen", "parallel.jobPoll"].forEach(function (c) { MeridianPage.unstub(c); });
      var seen = [];
      var keepRepair = { R: MeridianPage.need("repair"), S: MeridianPage.need("sandbox"), E: W.MeridianEngines };
      MeridianPage.stub("repair", { repair: function (c, o) { seen.push(["repair", c.clean, c.faults, o.budget]); return { ok: true, files: [{ path: "main.py", text: "print(1 + 1)\n" }], tries: 1, pattern: "operator", ms: 3 }; }, keep: function () { seen.push(["keep"]); } });
      MeridianPage.stub("sandbox", { verify: function (c, files) { var text = files && files[0] ? files[0].text : ""; seen.push(["verify", c.clean, c.faults, text.indexOf(" - ") >= 0]); return { pass: text.indexOf(" - ") < 0, exit: 0, out: c.expect, ms: 1, phase: "run" }; }, keep: function () { seen.push(["keep"]); }, repairEpisode: function () { seen.push(["episode"]); } });
      function syncAsk(res) { return { then: function (ok) { var v = ok(res); return { then: function (f) { return f ? f(v) : v; } }; } }; }
      var keepHas = true, keepAskFn = function (i) { var card = i && i.fix || {}; seen.push(["put", card.source, card.tier, card.trust, card.tools]); return syncAsk({ state: "done", verdict: "kept", output: { id: "lib1", merged: false } }); };
      W.MeridianEngines = Object.assign({}, keepRepair.E, {
        has: function (e, n) { if (e === "knowledge" && n === "keep") return keepHas; return keepRepair.E.has(e, n); },
        ask: function (e, n, i, o) { if (e === "knowledge" && n === "keep") return keepAskFn(i); return keepRepair.E.ask(e, n, i, o); }
      });
      var prepared = prepareRepair({ seed: 3, strategy: "TEMPLATE" });
      eq("repair hidden", prepared.ok === true && prepared.cleanWithheld === true && prepared.payload.clean == null && prepared.payload.strategy === "TEMPLATE" && prepared.payload.budget === 4);
      eq("repair gated", runOp(prepared.caseId, prepared.op.id).ok === false && seen.length === 0);
      approveOp(prepared.caseId, prepared.op.id);
      var changed = load().cases[prepared.caseId].ops.filter(function (o) { return o.id === prepared.op.id; })[0];
      changed.input.budget = 99;
      eq("repair hash", runOp(prepared.caseId, prepared.op.id).ok === false && seen.length === 0);
      var again = prepareRepair({ seed: 4, strategy: "PROPERTY", caseId: prepared.caseId });
      approveOp(again.caseId, again.op.id);
      var ran = runOp(again.caseId, again.op.id);
      eq("repair pass", ran.op && ran.op.output && ran.op.output.label === "SANDBOX_PASS" && ran.op.output.verified === false && ran.op.output.buildVerified === false && ran.op.output.class === "REPAIRED");
      eq("repair bounds", seen.some(function (row) { return row[0] === "repair" && row[1] == null && row[2] == null && row[3] <= 4; }) && !seen.some(function (row) { return row[0] === "keep" || row[0] === "episode"; }));
      eq("repair intake", seen.some(function (row) { return row[0] === "put" && row[1] === "generator" && row[3] == null && !row[4]["card:x"]; }));
      eq("repair stage", repairStage([{ label: "SANDBOX_PASS" }]).advanced === false && repairStage([{ label: "SANDBOX_PASS" }]).stage === "S0");
      eq("repair score", repairScore([{ class: "REPAIRED" }]).percentShown === false);
      eq("no bare ok", classRepair({ ok: true, files: [{ path: "main.py", text: "x" }] }, { pass: false }).class === "FAILED");
      var shrunk = shrinkFixture(makeFixture({ strategy: "TEMPLATE" }));
      eq("shrink", shrunk.shrunk === true && shrunk.originalHash !== shrunk.minimizedHash && shrunk.verifiedFailure === true);
      MeridianPage.stub("parallel.jobOpen", function (cmd) { seen.push(["probe", cmd.indexOf("pkg install") < 0]); return { id: "probe1" }; });
      MeridianPage.stub("parallel.jobPoll", function () { return JSON.stringify({ done: true, out: "MISS java\nHAVE python3 /data/python3\nVER python3 Python 3.11\nNAME customtool /data/customtool\nNAME python3 /data/python3\n", code: 0 }); });
      var probePrep = prepareOp(prepared.caseId, "probe", {});
      eq("probe gated", runOp(prepared.caseId, probePrep.op.id).ok === false && !seen.some(function (row) { return row[0] === "probe"; }));
      approveOp(prepared.caseId, probePrep.op.id);
      var probed = runOp(prepared.caseId, probePrep.op.id);
      var javaTool = probed.op && probed.op.output && probed.op.output.tools.filter(function (t) { return t.name === "java"; })[0];
      var pyTool = probed.op && probed.op.output && probed.op.output.tools.filter(function (t) { return t.name === "python3"; })[0];
      var customTool = probed.op && probed.op.output && probed.op.output.tools.filter(function (t) { return t.name === "customtool"; })[0];
      eq("probe tools", javaTool && javaTool.code === "TOOL_MISSING" && pyTool && pyTool.version.indexOf("3.11") >= 0 && pyTool.state === "SUPPORTED" && pyTool.authorized === false && pyTool.verifiable === false && customTool && customTool.state === "DISCOVERED" && customTool.supported === false && seen.some(function (row) { return row[0] === "probe" && row[1] === true; }));
      eq("probe adapter", pyTool.adapter === "MeridianRepair" && pyTool.verifiable === false && customTool.adapter === "" && customTool.note.indexOf("NO EXECUTION") >= 0);
      eq("probe cache", envProbe().cached === true && envProbe().executes === false && envProbe().fingerprint === probed.op.output.fingerprint && envProbe().tools.some(function (t) { return t.name === "customtool" && t.executable === false; }));
      eq("probe unknown", customTool.executable === false && probed.op.output.fingerprint && clearProbe().cached === false && envProbe().cached === false && PROBE_SCRIPT.indexOf("customtool") < 0 && PROBE_SCRIPT.indexOf("pkg install") < 0 && PROBE_SCRIPT.indexOf("echo TRUNCATED") >= 0 && parseProbe("NAME zz /bin/zz\nTRUNCATED\n").truncated === true);
      var javaSeen = decorateTool({ name: "java", present: true, path: "/bin/java", version: "openjdk" });
      var javacSeen = decorateTool({ name: "javac", present: true, path: "/bin/javac", version: "17" });
      eq("java unsupported", javaSeen.state === "DISCOVERED" && javaSeen.supported === false && javaSeen.canRunFixture === false && javaSeen.executable === false);
      eq("javac no adapter", javacSeen.state === "DISCOVERED" && javacSeen.canBuild === true && javacSeen.verifyAdapter === false && javacSeen.authorized === false);
      var provenLabel = fixRetrievalTrust("fix", "proven"), phoneLabel = fixRetrievalTrust("fix", "verified");
      eq("retrieval proven", provenLabel.trust === "OBSERVED" && provenLabel.phoneVerified === false && provenLabel.ledger === false);
      eq("retrieval phone", phoneLabel.trust === "VERIFIED" && phoneLabel.phoneVerified === true && phoneLabel.weight > provenLabel.weight);
      eq("retrieval other", fixRetrievalTrust("lesson", "failed").trust === "OBSERVED" && fixRetrievalTrust("fix", "").trust === "OBSERVED" && fixRetrievalTrust("fix", "").phoneVerified === false);
      eq("adapter point", adapterFor("python3") && adapterFor("python3").lang === "python" && adapterFor("python3").executes === false && adapterFor("java") == null && adapterFor("customtool") == null && adapterFor("javac") == null);
      eq("intake fail", intakePass({ label: "FAILED" }).code === "NOT_A_PASS" && intakePass({ label: "FAILED" }).cardCreated === false && intakePass({ label: "FAILED" }).sent === false);
      eq("pipeline fail", intakePass({ label: "PARTIAL" }).code === "NOT_A_PASS" && intakePass({ label: "FAILED" }).knowledgeComplete === false && intakePass({ label: "FAILED" }).icmSubmitted === false && intakePass({ label: "FAILED" }).cardId == null && intakePass({ label: "BLOCKED" }).sent === false);
      keepHas = false;
      var missingIntake = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b" });
      keepHas = true;
      eq("intake missing", missingIntake.code === "CORE_INTAKE_MISSING" && missingIntake.sent === false && missingIntake.cardCreated === false && missingIntake.libraryRecord === false);
      eq("pipeline missing", missingIntake.knowledgeComplete === false && missingIntake.icmSubmitted === false && missingIntake.cardPipeline === "missing" && missingIntake.phoneVerified === false);
      keepAskFn = function () { return syncAsk({ state: "failed", verdict: "", output: null, why: "refused" }); };
      var refused = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b", seed: 1, family: "operator", pattern: "operator", strategy: "TEMPLATE", expectHash: "h" });
      eq("intake reject", refused.status === "REJECTED" && refused.cardCreated === false && refused.libraryRecord === false && refused.verified === false && refused.stored === false && refused.promoted === false);
      eq("pipeline reject", refused.knowledgeComplete === false && refused.icmAppliedByContract === false && refused.icmConfirmed === false && refused.cardId == null && refused.cardPipeline === "missing" && refused.phoneVerified === false);
      keepAskFn = function () { return syncAsk({ state: "done", verdict: "waiting", output: { id: "", merged: false } }); };
      var queued = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b", seed: 1, family: "operator", pattern: "operator", strategy: "TEMPLATE", expectHash: "h" });
      eq("intake queue", queued.status === "QUEUED" && queued.accepted === false && queued.processed === false && queued.stored === false && queued.cardCreated === false);
      eq("pipeline queue", queued.knowledgeComplete === false && queued.processed === false && queued.icmSubmitted === true && queued.icmAppliedByContract === false && queued.cardId == null && queued.libraryId == null);
      var sentCard = null;
      keepAskFn = function (i) { sentCard = i && i.fix; return syncAsk({ state: "done", verdict: "kept", output: { id: "F-1", merged: false } }); };
      var stored = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b", seed: 4, family: "operator", pattern: "operator", strategy: "PROPERTY", expectHash: "h" });
      eq("intake stored", stored.status === "STORED" && stored.libraryRecord === true && stored.cardCreated === false && stored.knowledgeCard === false && stored.recipe === false && stored.trust === "not-set");
      eq("intake provenance", sentCard && sentCard.source === "generator" && sentCard.tier === "proven" && sentCard.trust == null && sentCard.icm.context.indexOf("seed 4") >= 0 && sentCard.error.signature === "sig" && sentCard.tools.toolchain === "unprobed" && !Object.keys(sentCard.tools).some(function (k) { return k.indexOf("card:") === 0; }) && stored.promoted === false && stored.searchConfirmed === false && stored.indexedByContract === true && stored.stored === true && stored.knowledgeCard === false);
      eq("pipeline stored", stored.knowledgeComplete === false && stored.cardCreated === false && stored.cardId == null && stored.libraryId === "F-1" && stored.id === "F-1" && stored.icmSubmitted === true && stored.icmAppliedByContract === true && stored.icmConfirmed === false && stored.cardPipeline === "missing" && stored.phoneVerified === false && stored.pipeline.indexOf("LibCards.icm") >= 0 && stored.duplicateCard === false);
      eq("pipeline submit", sentCard && sentCard.kind === "fix" && sentCard.tier === "proven" && sentCard.icm.intent && sentCard.icm.context && sentCard.icm.method && sentCard.test.cmd === "MeridianSandbox.verify" && intakeContract().call === "knowledge.keep" && intakeContract().receiver.indexOf("LibCards.icm") >= 0 && intakeContract().cardPipeline === "missing" && intakeContract().afterPut.indexOf("No Mind.put") >= 0 && intakeContract().knowledgeTree === false);
      keepAskFn = function () { return syncAsk({ state: "done", verdict: "kept", output: { id: "F-9", merged: false } }); };
      var noMind = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig9", broken: "a", fixed: "b", seed: 4, family: "operator", pattern: "operator", strategy: "TEMPLATE", expectHash: "h" });
      eq("intake no mind", noMind.recipe === false && noMind.knowledgeCard === false && intakeContract().knowledgeTree === false && load().knowledge == null);
      eq("pipeline no card", noMind.cardCreated === false && noMind.knowledgeComplete === false && noMind.libraryId === "F-9" && noMind.cardId == null && noMind.phoneVerified === false);
      keepAskFn = function () { return syncAsk({ state: "done", verdict: "merged", output: { id: "F-1", merged: true } }); };
      var dup = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b", seed: 4, family: "operator", pattern: "operator", strategy: "PROPERTY", expectHash: "h" });
      eq("intake dup", dup.status === "MERGED" && dup.duplicate === true && dup.cardCreated === false && dup.libraryRecord === false);
      eq("pipeline dup", dup.knowledgeComplete === false && dup.duplicateCard === false && dup.cardId == null && dup.libraryId === "F-1" && dup.icmAppliedByContract === true && dup.icmConfirmed === false && dup.phoneVerified === false && dup.recipe === false);
      var later = null;
      keepAskFn = function () { return { then: function (ok) { later = ok; } }; };
      var pending = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig2", broken: "a", fixed: "b", seed: 4, family: "operator", pattern: "operator", strategy: "TEMPLATE", expectHash: "h" });
      eq("intake pending", pending.status === "PENDING" && pending.cardCreated === false);
      eq("pipeline pending", pending.knowledgeComplete === false && pending.processed === false && pending.icmSubmitted === true && pending.icmAppliedByContract === false && pending.cardId == null);
      later({ state: "done", verdict: "kept", output: { id: "F-2", merged: false } });
      eq("intake later", pending.status === "STORED" && pending.libraryRecord === true && pending.cardCreated === false);
      eq("pipeline later", pending.knowledgeComplete === false && pending.libraryId === "F-2" && pending.cardId == null && pending.icmAppliedByContract === true && pending.icmConfirmed === false && pending.phoneVerified === false);
      keepAskFn = function () { return syncAsk({ state: "done", verdict: "kept", output: { id: "F-3", merged: false, card: "c-9", trust: "VERIFIED" } }); };
      var extra = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b", seed: 4, family: "operator", pattern: "operator", strategy: "PROPERTY", expectHash: "h" });
      eq("pipeline extra", extra.status === "STORED" && extra.cardCreated === false && extra.cardId == null && extra.knowledgeCard === false && extra.knowledgeComplete === false && extra.phoneVerified === false && extra.trust === "not-set" && extra.libraryId === "F-3" && extra.verified === false);
      var notLearned = intakePass({ label: "SANDBOX_PASS", lang: "python", signature: "sig", broken: "a", fixed: "b", seed: 4, family: "operator", pattern: "operator", strategy: "PROPERTY", expectHash: "h" });
      var tree = intakeContract();
      eq("pipeline tree", notLearned.knowledgeComplete === false && notLearned.cardCreated === false && tree.tree === "MERIDIAN_KNOWLEDGE_DATA" && tree.treeReadsLearned === false && tree.treeReadsFixes === false && tree.learnSave === false && tree.learnedNamespace === "learned.c" && tree.missing.indexOf("nullcloud:learn") >= 0 && tree.missing.indexOf("knowledgeMap") >= 0);
      MeridianPage.unstub("parallel.jobOpen");
      MeridianPage.unstub("parallel.jobPoll");
      MeridianPage.stub("sandbox", undefined);
      eq("shrink blocked", shrinkFixture(makeFixture({ strategy: "TEMPLATE" })).code === "SANDBOX_MISSING");
      var beforeMiss = seen.length;
      var noBox = prepareRepair({ seed: 5, strategy: "TEMPLATE", caseId: prepared.caseId });
      approveOp(noBox.caseId, noBox.op.id);
      var blockedRepair = runOp(noBox.caseId, noBox.op.id);
      eq("sandbox missing", blockedRepair.op && blockedRepair.op.output && blockedRepair.op.output.code === "SANDBOX_MISSING" && seen.length === beforeMiss);
      MeridianPage.unstub("repair");
      MeridianPage.unstub("sandbox");
      W.MeridianEngines = keepRepair.E;
    } finally { quiet = 0; mem = savedCase; }
    return { ok: failed.length === 0, failed: failed };
  }

  var CSS = ""
    + ".mal-root{color:var(--fg,#f2f3f5);background:var(--bg,#14161c);font:15px/1.45 system-ui,sans-serif;min-height:100%;}"
    + ".mal-root *{box-sizing:border-box}"
    + ".mal-top{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;background:var(--header,var(--bg,#14161c));border-bottom:1px solid var(--line,rgba(255,255,255,.12))}"
    + ".mal-top strong{font-size:16px;letter-spacing:.01em}"
    + ".mal-note{padding:8px 12px;color:var(--muted,#9aa0ab);font-size:13px}"
    + ".mal-body{display:block}"
    + ".mal-nav{display:flex;gap:6px;overflow:auto;padding:8px 12px;border-bottom:1px solid var(--line,rgba(255,255,255,.12))}"
    + ".mal-nav button,.mal-root button{min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid var(--line,rgba(255,255,255,.16));background:var(--card,#1e212b);color:inherit;font:inherit;cursor:pointer}"
    + ".mal-nav button[aria-current=page]{border-color:var(--accent,#3b9eff);color:var(--fg,#fff)}"
    + ".mal-main{padding:12px;display:grid;gap:12px}"
    + ".mal-card{background:var(--card,#1e212b);border:1px solid var(--line,rgba(255,255,255,.12));border-radius:14px;padding:12px;display:grid;gap:8px}"
    + ".mal-card.sim{border-style:dashed}"
    + ".mal-card h2{margin:0;font-size:16px}"
    + ".mal-card p{margin:0}"
    + ".mal-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}"
    + ".mal-root label{display:grid;gap:4px;font-size:13px;color:var(--muted,#9aa0ab)}"
    + ".mal-root input,.mal-root select,.mal-root textarea{min-height:44px;width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--line,rgba(255,255,255,.16));background:var(--field,#12141a);color:inherit;font:inherit}"
    + ".mal-root input[type=checkbox]{width:auto;min-height:1.2em;padding:0}"
    + ".mal-root textarea{min-height:88px}"
    + ".mal-badge{display:inline-block;padding:2px 8px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.2));font-size:12px}"
    + ".mal-badge.sim{border-style:dashed}"
    + ".mal-badge.mal-rp-ok{border-color:#3fa36b}.mal-badge.mal-rp-bad{border-color:#d0574f}.mal-badge.mal-rp-warn{border-color:#c9962e;border-style:dashed}"
    + ".mal-rp-steps{padding-left:20px}.mal-rp-steps li{margin:6px 0}.mal-rp-list button{margin:2px}.mal-rp-result pre{white-space:pre-wrap;max-height:240px;overflow:auto}"
    + ".mal-k{font-size:12px;color:var(--muted,#9aa0ab)}"
    + ".mal-table{width:100%;border-collapse:collapse;font-size:13px}"
    + ".mal-table th,.mal-table td{text-align:left;padding:6px 4px;border-bottom:1px solid var(--line,rgba(255,255,255,.1));vertical-align:top}"
    + ".mal-live{min-height:1.2em}"
    + "@media (min-width:840px){.mal-body{display:grid;grid-template-columns:11.5rem 1fr;align-items:start}.mal-nav{flex-direction:column;overflow:visible;border-bottom:0;border-right:1px solid var(--line,rgba(255,255,255,.12));min-height:70vh}}"
    + "@media (prefers-reduced-motion:reduce){.mal-root *{transition:none!important;animation:none!important}}"
    + ".mal-root.mal-host{background:transparent;color:inherit}"
    + ".mal-root.mal-host .mal-top{display:none}"
    + ".mal-root.mal-host .mal-card{background:transparent}";

  function ensureStyle() {
    try {
      var d = W.document;
      if (!d || d.getElementById("mal-style")) return;
      var st = d.createElement("style");
      st.id = "mal-style";
      st.textContent = CSS;
      (d.head || d.documentElement).appendChild(st);
    } catch (e) { }
  }
  function paneButton(id, label) {
    return "<button type=\"button\" data-act=\"pane\" data-arg=\"" + id + "\"" + (ui && ui.pane === id ? " aria-current=\"page\"" : "") + ">" + esc(label) + "</button>";
  }
  function badge(text, sim) { return "<span class=\"mal-badge" + (sim ? " sim" : "") + "\">" + esc(text) + "</span>"; }
  function currentSession() {
    if (!ui || !ui.sessionId) return null;
    return load().sessions[ui.sessionId] || null;
  }
  function resultRows(list) {
    if (!list || !list.length) return "<p class=\"mal-k\">No results yet.</p>";
    return "<table class=\"mal-table\"><thead><tr><th>Check</th><th>Verdict</th><th>Provenance</th><th>Limit</th></tr></thead><tbody>"
      + list.map(function (r) {
        return "<tr><td>" + esc(r.id) + "</td><td>" + esc(r.verdict) + "</td><td>" + esc(r.provenance) + "</td><td>" + esc(r.limitations || r.text || "") + "</td></tr>";
      }).join("") + "</tbody></table>";
  }
  function profileOptions() {
    var list = listProfiles();
    if (!list.length) return "<option value=\"\">No profile yet</option>";
    return list.map(function (p) {
      var key = profileKey(p.profile_id, p.revision);
      return "<option value=\"" + esc(key) + "\">" + esc(p.label) + " · rev " + p.revision + (isStale(p) ? " · stale" : "") + "</option>";
    }).join("");
  }
  function scenarioOptions() {
    var custom = Object.keys(load().scenarios).map(function (k) { return load().scenarios[k]; });
    return catalog().concat(custom).map(function (s) {
      return "<option value=\"" + esc(s.scenario_id + "@" + s.version) + "\">" + esc(s.title) + (s.simulated ? " · simulated" : "") + "</option>";
    }).join("");
  }
  function sessionOptions() {
    var list = listSessions();
    if (!list.length) return "<option value=\"\">No session</option>";
    return list.map(function (s) {
      var o = s.outcome ? s.outcome.verdict + " " + s.outcome.provenance : s.status;
      return "<option value=\"" + esc(s.id) + "\"" + (ui && ui.sessionId === s.id ? " selected" : "") + ">" + esc(s.mode) + " · " + esc(o) + "</option>";
    }).join("");
  }
  function renderOverview() {
    var s = currentSession();
    var c = load().controls;
    return "<section class=\"mal-card\"><h2>This workspace</h2><p>Android Lab keeps a profile, a session, and the evidence each one can actually support. It does not emulate a phone.</p>"
      + "<p>" + badge(s ? s.mode : "no session", !s || s.mode === "MODEL") + " " + badge("lab " + c.lab) + " " + badge("jobs " + c.jobs) + "</p>"
      + (s ? "<p class=\"mal-k\">Profile " + esc(s.profile_id) + " rev " + s.profile_revision + " · " + esc(s.id) + "</p>" : "<p class=\"mal-k\">Open a session from Devices or Simulation.</p>")
      + "<p class=\"mal-k\">" + gaps().length + " known gaps. The original simulation engine is not in this tree. The sandbox is a Termux folder plus the existing runner, not a VM.</p></section>"
      + "<section class=\"mal-card\"><h2>Session</h2><label>Open<select id=\"mal-open\">" + sessionOptions() + "</select></label>"
      + "<div class=\"mal-row\"><button type=\"button\" data-act=\"use-session\">Use</button><button type=\"button\" data-act=\"fork\">Fork</button></div></section>";
  }
  function renderDevices() {
    var list = listProfiles();
    return "<section class=\"mal-card\"><h2>New profile</h2><p class=\"mal-k\">Revision 1. A later edit writes a new revision and leaves this one.</p>"
      + "<label>Label<input id=\"mal-label\" maxlength=\"80\"></label>"
      + "<div class=\"mal-row\"><label>Maker<input id=\"mal-mfr\"></label><label>Device code<input id=\"mal-code\"></label></div>"
      + "<div class=\"mal-row\"><label>Arch<input id=\"mal-arch\" placeholder=\"arm64\"></label><label>SoC<input id=\"mal-soc\"></label></div>"
      + "<div class=\"mal-row\"><label>Android<input id=\"mal-rel\" placeholder=\"14\"></label><label>API<input id=\"mal-api\" inputmode=\"numeric\"></label><label>RAM MB<input id=\"mal-ram\" inputmode=\"numeric\"></label></div>"
      + "<button type=\"button\" data-act=\"profile-create\">Save profile</button></section>"
      + "<section class=\"mal-card\"><h2>Revisions</h2>"
      + (list.length ? "<table class=\"mal-table\"><tbody>" + list.map(function (p) {
        return "<tr><td>" + esc(p.label) + "<div class=\"mal-k\">" + esc(p.profile_id) + " · rev " + p.revision + " · " + esc(p.confidence || "") + (isStale(p) ? " · stale" : "") + "</div></td><td><button type=\"button\" data-act=\"use-profile\" data-arg=\"" + esc(profileKey(p.profile_id, p.revision)) + "\">Use</button></td></tr>";
      }).join("") + "</tbody></table>" : "<p class=\"mal-k\">No profiles stored.</p>")
      + "</section>";
  }
  function renderSimulation() {
    return "<section class=\"mal-card sim\"><h2>Simulation gap</h2><p>The standalone lab's scenario engine is not in this repository. This page runs the Lab's own deterministic model. Every result from it is SIMULATED.</p><p class=\"mal-k\">" + esc(gaps()[0].item) + "</p></section>"
      + "<section class=\"mal-card sim\"><h2>Model scenario</h2><label>Profile<select id=\"mal-prof\">" + profileOptions() + "</select></label>"
      + "<label>Scenario<select id=\"mal-sc\">" + scenarioOptions() + "</select></label>"
      + "<div class=\"mal-row\"><button type=\"button\" data-act=\"session-model\">Open MODEL session</button><button type=\"button\" data-act=\"run-model\">Run</button></div>"
      + "<p class=\"mal-k\">Run needs lab set to MANUAL, or AUTOMATIC with model in its scope. OFF does not run.</p></section>"
      + "<section class=\"mal-card sim\"><h2>Catalog</h2><ul>" + catalog().map(function (s) { return "<li><b>" + esc(s.title) + "</b> — " + esc(s.objective) + "</li>"; }).join("") + "</ul></section>";
  }
  function renderSlice(title, text) {
    var s = currentSession();
    var p = s ? getProfile(s.profile_id, s.profile_revision) : null;
    return "<section class=\"mal-card\"><h2>" + esc(title) + "</h2>" + (p ? "<p>" + text(p) + "</p>" : "<p class=\"mal-k\">Use a profile first.</p>") + "</section>";
  }
  function renderIntegration() {
    var s = currentSession();
    var comps = s && s.components ? s.components : {};
    var keys = Object.keys(comps);
    return "<section class=\"mal-card\"><h2>Evidence ladder</h2><p class=\"mal-k\">DECLARED → SOURCE_PRESENT → CONFIGURED → BUILT → INTEGRATION_CHECKED → DEVICE_TESTED. A step without evidence does not move. The model cannot set DEVICE_TESTED.</p>"
      + (keys.length ? "<table class=\"mal-table\"><thead><tr><th>Component</th><th>State</th><th>Provenance</th><th>Evidence</th></tr></thead><tbody>" + keys.map(function (k) {
        var c = comps[k];
        return "<tr><td>" + esc(c.name || c.id) + "</td><td>" + esc(c.state) + "</td><td>" + esc(c.provenance) + "</td><td>" + esc(c.evidence || "") + "</td></tr>";
      }).join("") + "</tbody></table>" : "<p class=\"mal-k\">No declared drivers, HALs, or services on this profile.</p>")
      + "</section>";
  }
  function renderBuilds() {
    var s = currentSession();
    return "<section class=\"mal-card\"><h2>Host job</h2><p>Runs only in a HOST session, only through MeridianWork as a Termux script, only when jobs is MANUAL or an armed AUTOMATIC scope allows host. Shell and elevation are not used.</p>"
      + (s && s.mode === "HOST" ? "<label>Profile<select id=\"mal-prof\">" + profileOptions() + "</select></label><label>Script<textarea id=\"mal-script\" placeholder=\"uname -a\"></textarea></label><label>Acceptance<select id=\"mal-expect\"><option value=\"\">No PASS criterion</option><option value=\"exit0\">PASS only if exit 0</option></select></label><div class=\"mal-row\"><button type=\"button\" data-act=\"run-host\">Run</button></div>" : "<p class=\"mal-k\">Open a HOST session first. Pick a saved profile below.</p><label>Profile<select id=\"mal-prof\">" + profileOptions() + "</select></label>")
      + "<div class=\"mal-row\"><button type=\"button\" data-act=\"session-host\">Open HOST session</button></div>"
      + (s && s.jobs && s.jobs.length ? "<div class=\"mal-row\">" + s.jobs.map(function (j) { return "<button type=\"button\" data-act=\"refresh\" data-arg=\"" + esc(j.id) + "\">Refresh " + esc(j.id) + "</button><button type=\"button\" data-act=\"cancel\" data-arg=\"" + esc(j.id) + "\">Cancel</button>"; }).join("") + "</div>" : "")
      + "</section>";
  }
  function renderTests() {
    var s = currentSession();
    return "<section class=\"mal-card\"><h2>Results</h2>" + (s ? resultRows(s.results) : "<p class=\"mal-k\">No session.</p>")
      + (s && s.outcome ? "<p>" + badge(s.outcome.verdict, s.outcome.provenance === "SIMULATED") + " " + badge(s.outcome.provenance, s.outcome.provenance === "SIMULATED") + "</p><p class=\"mal-k\">" + esc(s.limitations || "") + "</p>" : "")
      + "</section>"
      + "<section class=\"mal-card\"><h2>Device evidence</h2><p class=\"mal-k\">DEVICE session only. Text stays UNKNOWN / DEVICE_OBSERVED. DEVICE_VERIFIED requires identity, check, and output in JSON.</p>"
      + "<label>Record<textarea id=\"mal-ev\"></textarea></label><label>Profile<select id=\"mal-prof\">" + profileOptions() + "</select></label><div class=\"mal-row\"><button type=\"button\" data-act=\"import-text\">Import text</button><button type=\"button\" data-act=\"import-file\">Pick file</button><button type=\"button\" data-act=\"session-device\">Open DEVICE session</button></div></section>";
  }
  function renderSessions() {
    return "<section class=\"mal-card\"><h2>Sessions</h2><label>A<select id=\"mal-cmp-a\">" + sessionOptions() + "</select></label><label>B<select id=\"mal-cmp-b\">" + sessionOptions() + "</select></label>"
      + "<div class=\"mal-row\"><button type=\"button\" data-act=\"compare\">Compare</button><button type=\"button\" data-act=\"export\">Export current</button><button type=\"button\" data-act=\"archive\">Archive current</button></div>"
      + (ui && ui.compare ? "<table class=\"mal-table\"><tbody>" + ui.compare.rows.map(function (r) { return "<tr><td>" + esc(r.id) + "</td><td>" + esc(r.a) + " " + esc(r.provenanceA || "") + "</td><td>" + esc(r.b) + " " + esc(r.provenanceB || "") + "</td><td>" + esc(r.label) + "</td></tr>"; }).join("") + "</tbody></table>" : "")
      + (ui && ui.exportJson ? "<textarea readonly>" + esc(ui.exportJson) + "</textarea>" : "")
      + "</section>";
  }
  function renderKnowledge() {
    var route = ui && ui.route;
    return "<section class=\"mal-card\"><h2>Knowledge</h2><p class=\"mal-k\">Retrieval needs AI MANUAL, or AUTOMATIC with retrieve in scope. A proposal is an UNVERIFIED card. Core keeps authority.</p>"
      + "<label>Find<input id=\"mal-q\"></label><div class=\"mal-row\"><button type=\"button\" data-act=\"retrieve\">Retrieve</button><button type=\"button\" data-act=\"propose\">Propose card</button><button type=\"button\" data-act=\"agent\">Next check</button></div>"
      + "<div class=\"mal-row\"><button type=\"button\" data-act=\"hand\" data-arg=\"diagnose\">Diagnose pack</button><button type=\"button\" data-act=\"hand\" data-arg=\"fixer\">Fixer pack</button><button type=\"button\" data-act=\"hand\" data-arg=\"repro\">Repro pack</button><button type=\"button\" data-act=\"hand\" data-arg=\"forge\">Forge pack</button></div>"
      + (ui && ui.agent ? "<p>" + esc(ui.agent.proposal ? ui.agent.proposal.why : "") + "</p>" : "")
      + (route && route.cards && route.cards.length ? "<ul>" + route.cards.map(function (x) { return "<li><b>" + esc(x.title) + "</b> <span class=\"mal-k\">" + esc(x.status || x.from) + "</span></li>"; }).join("") + "</ul><pre class=\"mal-k\">" + esc(route.text.slice(0, 4000)) + "</pre>" : route ? "<p class=\"mal-k\">" + esc(route.why || "") + "</p>" : "")
      + "</section><section class=\"mal-card\"><h2>References</h2><div class=\"mal-row\">" + REFS.map(function (r) { return "<button type=\"button\" data-act=\"ref\" data-arg=\"" + esc(r[1]) + "\">" + esc(r[0]) + "</button>"; }).join("") + "</div><p class=\"mal-k\">DroidVM is a third-party note, not a Meridian backend. Cuttlefish is not enabled here.</p></section>";
  }
  function renderControls() {
    var c = load().controls;
    return "<section class=\"mal-card\"><h2>Controls</h2><p class=\"mal-k\">OFF does nothing. MANUAL runs the one action you start. AUTOMATIC needs a scope and still cannot flash. Nothing here is armed by default.</p>"
      + CTRL.map(function (name) {
        var locked = name === "autoFlash";
        return "<label>" + esc(name) + "<select data-act=\"control\" data-arg=\"" + name + "\"" + (locked ? " disabled" : "") + ">"
          + ["OFF", "MANUAL", "AUTOMATIC"].map(function (m) { return "<option" + (c[name] === m ? " selected" : "") + ">" + m + "</option>"; }).join("")
          + "</select></label>";
      }).join("")
      + "<label>Scope for AUTOMATIC<textarea id=\"mal-scope\" placeholder='{\"actions\":[\"model\"],\"trigger\":\"arm\",\"budgetMs\":5000,\"retries\":0,\"stop\":[\"budget\"]}'></textarea></label>"
      + "<p class=\"mal-k\">Actions you can name: model, host, import, retrieve, analysis, repair, test, archive, monitor, inspect, list, read. Not flash, apply, or reset.</p>"
      + (c.scope ? "<p class=\"mal-k\">Armed scope: " + esc(inWords(c.scope).replace(/\n/g, ", ")) + "</p>" : "")
      + "</section>";
  }
  function sandboxSubs() {
    return [["overview", "Overview"], ["workspace", "Workspace"], ["run", "Run"], ["output", "Output"], ["evidence", "Evidence"], ["timeline", "Timeline"], ["compare", "Compare"], ["snapshots", "Snapshots"], ["settings", "Settings"]];
  }
  function currentWorkspace() {
    var s = currentSession();
    if (!s || !s.workspace_id) return null;
    return load().workspaces[s.workspace_id] || null;
  }
  function currentRuns() {
    var s = currentSession();
    return s ? listRuns(s.id) : [];
  }
  function renderSandbox() {
    var sub = (ui && ui.sub) || "overview";
    var s = currentSession();
    var ws = currentWorkspace();
    var runs = currentRuns();
    var lim = sandboxLimits();
    var nav = "<div class=\"mal-row\">" + sandboxSubs().map(function (p) {
      return "<button type=\"button\" data-act=\"sub\" data-arg=\"" + p[0] + "\"" + (sub === p[0] ? " aria-current=\"page\"" : "") + ">" + esc(p[1]) + "</button>";
    }).join("") + "</div>";
    var body = "";
    if (!s) body = "<p class=\"mal-k\">Open a HOST session first. MODEL stays on Simulation and is not sent to Termux.</p>";
    else if (sub === "overview") {
      body = "<p>" + badge(s.sandbox_state || s.status) + " " + badge("HOST_TESTED") + " " + badge("Level A+B") + "</p>"
        + "<p>" + esc(lim.isolation) + "</p>"
        + "<p class=\"mal-k\">Workspace " + esc(ws ? ws.root_ref + " · " + ws.state : "none") + ". Full Termux paths stay out of this overview.</p>"
        + (runs[0] ? "<p class=\"mal-k\">Latest run " + esc(runs[0].run_id) + " · " + esc(runs[0].state) + " · " + esc(runs[0].verdict) + "</p>" : "<p class=\"mal-k\">No run yet.</p>");
    } else if (sub === "workspace") {
      body = "<label>Name<input id=\"mal-ws-name\" maxlength=\"80\" placeholder=\"session workspace\"></label>"
        + "<button type=\"button\" data-act=\"ws-create\">Create workspace</button>"
        + (ws ? "<p>" + esc(ws.name) + " · " + esc(ws.root_ref) + " · " + esc(ws.state) + "</p><p class=\"mal-k\">" + esc(ws.note || "") + "</p>" : "<p class=\"mal-k\">No workspace on this session.</p>")
        + "<h2>Cleanup preview</h2><button type=\"button\" data-act=\"ws-preview\">Preview reset</button>"
        + (ui && ui.preview ? "<p>" + esc(ui.preview.outside) + "</p><p class=\"mal-k\">" + esc(ui.preview.files) + " " + esc(ui.preview.limitation) + "</p>" : "")
        + "<label>Confirm reset<input id=\"mal-reset\" placeholder=\"RESET workspace-id\"></label><button type=\"button\" data-act=\"ws-reset\">Reset folder</button>";
    } else if (sub === "run") {
      body = "<p class=\"mal-k\">Tasks are inspect, list, read, or a command you accept as not isolated. Nothing starts while jobs is OFF. Progress has no percentage.</p>"
        + "<label>Task<select id=\"mal-task\"><option>inspect</option><option>list</option><option>read</option><option>command</option></select></label>"
        + "<label>Path or command<input id=\"mal-task-arg\" placeholder=\"src/Main.java or uname -a\"></label>"
        + "<label>Budget seconds (cancel only)<input id=\"mal-budget\" inputmode=\"numeric\" placeholder=\"30\"></label>"
        + "<label><input id=\"mal-ack\" type=\"checkbox\"> I understand a free command is not confined by the runner.</label>"
        + "<div class=\"mal-row\"><button type=\"button\" data-act=\"run-task\">Run</button></div>"
        + (runs.length ? runs.slice(0, 8).map(function (r) {
          return "<div class=\"mal-row\"><span>" + esc(r.task.type) + " · " + esc(r.state) + " · " + esc(r.verdict) + "</span>"
            + "<button type=\"button\" data-act=\"run-refresh\" data-arg=\"" + esc(r.run_id) + "\">Refresh</button>"
            + "<button type=\"button\" data-act=\"run-cancel\" data-arg=\"" + esc(r.run_id) + "\">Cancel</button>"
            + "<button type=\"button\" data-act=\"run-rerun\" data-arg=\"" + esc(r.run_id) + "\">Rerun</button></div>";
        }).join("") : "<p class=\"mal-k\">No runs.</p>");
    } else if (sub === "output") {
      var one = runs[0];
      body = one ? "<p>" + badge(one.state) + (one.truncated ? " " + badge("trimmed") : "") + "</p><p class=\"mal-k\">" + esc(one.limitations || "") + "</p><textarea readonly>" + esc(one.output || "") + "</textarea>"
        : "<p class=\"mal-k\">No output yet. Stderr is not separate on this runner.</p>";
    } else if (sub === "evidence") {
      body = resultRows(runs.map(function (r) { return { id: r.run_id, verdict: r.verdict, provenance: r.provenance, limitations: (r.failure ? r.failure + " — " : "") + (r.limitations || "") }; }))
        + "<p class=\"mal-k\">AI notes stay off this table. Use Output, then Interpret.</p>"
        + (runs[0] ? "<button type=\"button\" data-act=\"run-interpret\" data-arg=\"" + esc(runs[0].run_id) + "\">Interpret latest</button>" : "")
        + (ui && ui.interpretation ? "<p>" + esc(ui.interpretation.note || "") + "</p><p class=\"mal-k\">" + esc(ui.interpretation.hypothesis ? ui.interpretation.hypothesis.summary : "") + "</p>" : "")
        + "<label>Candidate diff<textarea id=\"mal-diff\" placeholder=\"--- a/file&#10;+++ b/file\"></textarea></label><label>Candidate id<input id=\"mal-cand\"></label>"
        + "<div class=\"mal-row\"><button type=\"button\" data-act=\"cand-propose\">Store candidate</button><button type=\"button\" data-act=\"cand-approve\">Approve</button><button type=\"button\" data-act=\"cand-apply\">Apply</button></div>";
    } else if (sub === "timeline") {
      var ev = (s.timeline || []).slice(-40);
      body = ev.length ? "<table class=\"mal-table\"><tbody>" + ev.map(function (e) { return "<tr><td>" + esc(e.kind) + "</td><td>" + esc(e.text) + "</td></tr>"; }).join("") + "</tbody></table>" : "<p class=\"mal-k\">No timeline entries.</p>";
    } else if (sub === "compare") {
      body = "<label>Run A<select id=\"mal-run-a\">" + (runs.length ? runs.map(function (r) { return "<option value=\"" + esc(r.run_id) + "\">" + esc(r.task.type + " " + r.verdict) + "</option>"; }).join("") : "<option value=\"\">No run</option>") + "</select></label>"
        + "<label>Run B<select id=\"mal-run-b\">" + (runs.length ? runs.map(function (r) { return "<option value=\"" + esc(r.run_id) + "\">" + esc(r.task.type + " " + r.verdict) + "</option>"; }).join("") : "<option value=\"\">No run</option>") + "</select></label>"
        + "<button type=\"button\" data-act=\"run-compare\">Compare runs</button>"
        + (ui && ui.runCompare ? "<p>" + (ui.runCompare.warnings.length ? esc(ui.runCompare.warnings.join(" ")) : "Same task fingerprint, profile, and backend.") + "</p>" : "");
    } else if (sub === "snapshots") {
      body = "<p class=\"mal-k\">A snapshot is the last inspect listing plus a fingerprint. It is not a system or VM snapshot.</p><button type=\"button\" data-act=\"snap\">Take file-level snapshot</button>"
        + (ui && ui.snap ? "<p>" + esc(ui.snap.limitations) + "</p><p class=\"mal-k\">" + esc(ui.snap.fp) + "</p>" : "");
    } else {
      body = "<p>" + esc(lim.isolation) + "</p><p class=\"mal-k\">" + esc(lim.timeout) + "</p><table class=\"mal-table\"><tbody>"
        + runnerMap().rows.map(function (r) { return "<tr><td>" + esc(r.capability) + "</td><td>" + esc(r.state) + "</td><td>" + esc(r.detail) + "</td></tr>"; }).join("")
        + "</tbody></table>";
    }
    return "<section class=\"mal-card\"><h2>Lab sandbox</h2>" + nav + body + "</section>";
  }
  function caseOptions() {
    var list = listCases();
    if (!list.length) return "<option value=\"\">No case</option>";
    return list.map(function (c) {
      return "<option value=\"" + esc(c.sessionId) + "\"" + (ui && ui.caseId === c.sessionId ? " selected" : "") + ">" + esc(c.title) + " · " + esc(c.status) + "</option>";
    }).join("");
  }
  function currentCase() {
    if (!ui || !ui.caseId) return null;
    return getCase(ui.caseId);
  }
  /* a generator report in words: one line a case, or the fixture that waits for approval */
  function genWords(r) {
    var p = r.payload;
    if (p) return (p.lang || "") + " " + (p.path || "") + "\n\n" + (p.broken || "") + "\nIt should print: " + (p.expect || "");
    var rows = r.scenarios || []; if (!Array.isArray(rows)) rows = Object.keys(rows).map(function (k) { return rows[k]; });
    return rows.map(function (x, i) { x = x || {}; return (i + 1) + ". " + [x.title || x.faultId || x.family || x.id || "case", x.status || x.verdict || (x.pass === true ? "passed" : x.pass === false ? "did not pass" : ""), x.why || x.note || ""].filter(Boolean).join(" · "); }).join("\n") || "No case in this report.";
  }
  function renderEngine() {
    var sub = (ui && ui.eng) || "overview";
    var c = currentCase();
    var subs = [["overview", "Overview"], ["project", "Project"], ["investigation", "Investigation"], ["plan", "Plan"], ["execution", "Execution"], ["evidence", "Evidence"], ["generator", "Generator"], ["export", "Export"]];
    var nav = "<div class=\"mal-row\">" + subs.map(function (p) {
      return "<button type=\"button\" data-act=\"eng\" data-arg=\"" + p[0] + "\"" + (sub === p[0] ? " aria-current=\"page\"" : "") + ">" + esc(p[1]) + "</button>";
    }).join("") + "</div>";
    var body = "<label>Case<select id=\"mal-case\">" + caseOptions() + "</select></label><button type=\"button\" data-act=\"case-use\">Use case</button>";
    if (sub === "overview") {
      body += "<p>This is the engineering session. Simulation stays on its own pane and is labeled SIMULATED. Host commands stay on the existing Termux broker.</p>"
        + (c ? "<p>" + badge(c.status) + " " + badge(c.mode || "inspect") + "</p><p class=\"mal-k\">" + esc(c.mission ? c.mission.goal : "No goal yet.") + "</p><p class=\"mal-k\">" + esc(judgeCase(c).why) + "</p>" + answerHtml(c) : "<p class=\"mal-k\">Open a case. Nothing runs by itself.</p>")
        + "<label>What is wrong<textarea id=\"mal-ask\" placeholder=\"The light HAL does not start after boot\"></textarea></label><label>Log, if you have one<textarea id=\"mal-ask-log\"></textarea></label><button type=\"button\" data-act=\"case-ask\"" + (ui && ui.asking ? " disabled" : "") + ">" + (ui && ui.asking ? "Looking into it…" : "Look into it") + "</button>"
        + "<label>Title<input id=\"mal-case-title\" maxlength=\"120\" placeholder=\"Boot investigation\"></label><button type=\"button\" data-act=\"case-open\">Open case</button>";
    } else if (!c) body += "<p class=\"mal-k\">Open a case first.</p>";
    else if (sub === "project") {
      body += "<label>Project id<input id=\"mal-project\" value=\"" + esc(c.projectId || "") + "\"></label><label>Profile<select id=\"mal-prof\">" + profileOptions() + "</select></label><label>Lab session<select id=\"mal-open\">" + sessionOptions() + "</select></label><button type=\"button\" data-act=\"case-link\">Link context</button><p class=\"mal-k\">A profile is a model, not a reading from the phone.</p>";
    } else if (sub === "investigation") {
      body += "<label>Goal<textarea id=\"mal-goal\"></textarea></label><button type=\"button\" data-act=\"case-intake\">Record goal</button>"
        + "<label>Hypothesis<input id=\"mal-hyp\"></label><label>What would refute it<input id=\"mal-falsify\"></label><button type=\"button\" data-act=\"case-hyp\">Add hypothesis</button>"
        + "<button type=\"button\" data-act=\"case-analyze\">Analyze stored cases</button>"
        + (c.analysis ? "<p class=\"mal-k\">Next check basis " + esc(c.analysis.selection ? c.analysis.selection.basis : "none") + ". Candidate " + esc(c.analysis.candidate ? c.analysis.candidate.status : "none") + ". Nothing was promoted.</p><p class=\"mal-k\" id=\"mal-known\">" + knownHtml(c) + "</p>" : "")
        + (c.hypotheses.length ? "<ul>" + c.hypotheses.map(function (h) { return "<li><b>" + esc(h.summary) + "</b> — refute: " + esc(h.falsify) + " <span class=\"mal-k\">confidence " + esc(h.confidence) + " is not a verdict</span></li>"; }).join("") + "</ul>" : "")
        + (c.observations.length ? "<ul>" + c.observations.map(function (o) { return "<li>" + esc(o.key) + "=" + esc(o.value) + " · " + esc(o.grade) + (o.contradictory ? " · contradiction kept" : "") + "</li>"; }).join("") + "</ul>" : "");
    } else if (sub === "plan") {
      body += "<button type=\"button\" data-act=\"case-plan\">Build plan</button><p class=\"mal-k\">The plan does not start a command.</p>"
        + (c.plan ? "<ul>" + c.plan.steps.map(function (s) { return "<li><b>" + esc(s.id) + "</b> " + esc(s.action) + " — proves: " + esc(s.proves) + " <span class=\"mal-k\">Cannot: " + esc(s.cannot) + "</span> <button type=\"button\" data-act=\"case-approve\" data-arg=\"" + esc(s.id) + "\">Approve</button></li>"; }).join("") + "</ul>" : "<p class=\"mal-k\">No plan.</p>")
        + "<button type=\"button\" data-act=\"case-approve-plan\">Mark plan ready</button>";
    } else if (sub === "execution") {
      body += "<p class=\"mal-k\">" + esc(resourcePolicy().timeout.note) + "</p><p>Approved read-only checks run here. A host command still has to go through Sandbox, and only after jobs is MANUAL.</p>"
        + (c.tests.length ? c.tests.map(function (t) { return "<div class=\"mal-row\"><span>" + esc(t.type) + " · " + esc(t.status) + " " + esc(t.modeLabel || "") + "</span>" + (t.status === "NOT_RUN" ? "<button type=\"button\" data-act=\"case-broker\" data-arg=\"" + esc(t.id) + "\">Run check</button>" : "") + "</div>"; }).join("") : "<p class=\"mal-k\">No approved check.</p>")
        + "<p class=\"mal-k\">" + esc(claimBuild().why) + "</p>";
    } else if (sub === "evidence") {
      body += "<p>" + badge(judgeCase(c).recommendation) + "</p><p>" + esc(judgeCase(c).why) + "</p>"
        + "<div class=\"mal-row\"><button type=\"button\" data-act=\"case-move\" data-arg=\"REVIEW\">To review</button><button type=\"button\" data-act=\"case-move\" data-arg=\"INCONCLUSIVE\">Inconclusive</button><button type=\"button\" data-act=\"case-move\" data-arg=\"FAILED\">Failed</button><button type=\"button\" data-act=\"case-move\" data-arg=\"VERIFIED\">Verified</button><button type=\"button\" data-act=\"case-move\" data-arg=\"ARCHIVED\">Archive</button></div>"
        + "<p class=\"mal-k\">Verified is refused unless a separate recheck passed. Archive is explicit.</p>"
        + (c.events.length ? "<table class=\"mal-table\"><tbody>" + c.events.slice(-12).map(function (e) { return "<tr><td>" + esc(e.kind) + "</td><td>" + esc(e.text) + "</td></tr>"; }).join("") + "</tbody></table>" : "");
    } else if (sub === "generator") {
      var targets = generatorTargets();
      var report = ui && ui.genReport;
      body += "<p>Synthetic fixtures only. This does not edit the Meridian tree, a device, a kernel, or a vendor image. Tools are listed and not called.</p>"
        + "<label>Mode<select id=\"mal-gen-mode\"><option>TRAIN</option><option>CHALLENGE</option><option>ENGINEER</option></select></label>"
        + "<label>Target<select id=\"mal-gen-target\">" + targets.map(function (t) { return "<option value=\"" + esc(t.id) + "\">" + esc(t.id) + "</option>"; }).join("") + "</select></label>"
        + "<label>Cases<input id=\"mal-gen-cases\" value=\"2\"></label><label>Seed<input id=\"mal-gen-seed\" value=\"1\"></label>"
        + "<label>Fixture<textarea id=\"mal-gen-text\" placeholder=\"class Fixture {}\"></textarea></label>"
        + "<p class=\"mal-k\">Hard cap " + GEN_HARD.cases + " cases. A repair uses MeridianRepair only after approval, at most 4 sandbox tries. A sandbox pass is offered to the fix library. It is not a Knowledge Tree card, not a recipe, and not VERIFIED.</p>"
        + "<div class=\"mal-row\"><button type=\"button\" data-act=\"gen-run\">Run fixture</button><button type=\"button\" data-act=\"gen-holdout\">Score holdout</button><button type=\"button\" data-act=\"gen-probe\">Check environment</button><button type=\"button\" data-act=\"gen-clear\">Drop discovery cache</button><button type=\"button\" data-act=\"gen-prepare\">Prepare discovery</button><button type=\"button\" data-act=\"gen-repair\">Prepare repair</button></div>"
        + (ui && ui.genEnv ? "<p class=\"mal-k\">Environment " + esc(ui.genEnv.code || ui.genEnv.status) + (ui.genEnv.cached ? " · cached" : "") + (ui.genEnv.fingerprint ? " · " + esc(String(ui.genEnv.fingerprint).slice(0, 12)) : "") + ". " + esc(ui.genEnv.why || "") + "</p>" + (ui.genEnv.tools && ui.genEnv.tools.length ? "<table class=\"mal-table\"><tbody>" + ui.genEnv.tools.slice(0, 12).map(function (t) { return "<tr><td>" + esc(t.name) + "</td><td>" + esc(t.state) + "</td><td>" + esc(t.note || "") + "</td></tr>"; }).join("") + "</tbody></table>" : "") : "")
        + "<p class=\"mal-k\">" + esc(intakeContract().missing) + "</p>"
        + (report && report.op && report.op.status === "AWAITING_APPROVAL" ? "<button type=\"button\" data-act=\"gen-approve\" data-arg=\"" + esc(report.op.id) + "\">Approve " + esc(report.op.tool) + "</button>" : "")
        + (report && report.op && report.op.status === "APPROVED" ? "<button type=\"button\" data-act=\"gen-runop\" data-arg=\"" + esc(report.op.id) + "\">Run approved " + esc(report.op.tool) + "</button>" : "")
        + (report ? "<p>" + esc(report.status || "") + " · " + esc(report.scorecard ? report.scorecard.answerKnown : (report.why || "")) + "</p><pre>" + esc(genWords(report)) + "</pre>" : "");
    } else {
      body += "<button type=\"button\" data-act=\"case-export\">Export case</button>" + (ui && ui.caseJson ? "<textarea readonly>" + esc(ui.caseJson) + "</textarea>" : "")
        + "<h2>Ownership</h2><table class=\"mal-table\"><tbody>" + ownership().map(function (r) { return "<tr><td>" + esc(r.layer) + "</td><td>" + esc(r.state) + "</td><td>" + esc(r.engine) + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    return "<section class=\"mal-card\"><h2>Engineering session</h2>" + nav + body + "</section>";
  }

  /* ---------------------------------------------------------------- Repro pane (1.11.0): Android Lab's face on Repro Lab */
  /* Repro Lab (MeridianRepro, Parallel) owns the engine: execution, lifecycle, evidence, replay, recheck, minimize and the
     proof protocol. This pane owns only the controls, the progress, the result and the navigation. Every step is one call to
     a MeridianRepro function on the same problem id (and so the same Core card, repro-<id>); the prerequisites are Repro's
     own (MeridianRepro.workflow) and are checked before a call, the result words are Repro's (MeridianRepro.stateOf), and the
     training export is MeridianReproTrain's. Nothing here runs a command, keeps a problem, or decides PASS or a proof. */
  var REPRO_STEPS = [["card", "Failure and card"], ["replay", "Replay"], ["recheck", "Recheck"], ["minimize", "Minimize"], ["prove", "Proven verification"], ["evidence", "Evidence"], ["export", "Sanitized export"]];
  var reproWaitMs = null;   /* null: per step (below); a number: one watchdog for every step (labtest) */
  var reproLive = { busy: "", id: "", token: 0, progress: "", result: null, abort: null };
  function reproApi() {
    var R = MeridianPage.need("repro");
    return R && typeof R.workflow === "function" && typeof R.list === "function" && typeof R.stateOf === "function" ? R : null;
  }
  function reproWait(step, b) {
    if (reproWaitMs != null) return reproWaitMs;
    if (step === "minimize") return 0;   /* minimize has its own Stop; it may take long and must not be cut by the page */
    var one = Math.max(5, Number(b && b.secs) || 60) * Math.max(1, (b && b.cmds || []).length) * 1000;
    if (step === "prove") return one * 4 + 180000;
    if (step === "replay" || step === "recheck") return one + 90000;
    return 120000;
  }
  function reproOut(step, id, state, why, detail) {
    var R = reproApi();
    return { step: step, id: id, card: R && typeof R.cardId === "function" && id ? R.cardId({ id: id }) : "repro-" + id, state: state, why: redactString(why || ""), detail: detail ? redact(detail) : null, at: now() };
  }
  /* one call to Repro and its answer in this pane's words. PASS / FAIL / UNRESOLVED come from Repro; REFUSED is a step Repro
     (or a missing prerequisite) did not start; ERROR is a failure of the call itself (infrastructure), never a FAIL; CANCELLED
     is the owner's stop; DONE is a step that finished without a run verdict (minimize, evidence, export) */
  function reproCall(id, step) {
    var R = reproApi(), T = MeridianPage.need("repro.train");
    if (!R) return Promise.resolve(reproOut(step, id, "REFUSED", "Repro Lab is not loaded in this app."));
    var wf = R.workflow(id);
    if (!wf) return Promise.resolve(reproOut(step, id, "REFUSED", "Repro Lab has no such problem."));
    var st = (wf.steps || []).filter(function (x) { return x.step === step; })[0];
    if (step !== "package" && (!st || !st.can)) return Promise.resolve(reproOut(step, id, "REFUSED", st ? st.why || "Not available now." : "Not a Repro step."));
    var p;
    try {
      if (step === "card") p = Promise.resolve(R.get(id)).then(function (b) { return reproOut(step, id, b && b.card && b.card.ok ? "DONE" : "REFUSED", b && b.card && b.card.ok ? "Core holds the card " + wf.card + " (" + (b.card.trust || "trust not reported") + ")." : st.why || "Core has no card yet.", b && b.card ? { card: wf.card, trust: b.card.trust || "", queued: !!b.card.queued } : null); });
      else if (step === "replay") p = Promise.resolve(R.replay(id)).then(function (r) {
        if (!r) return reproOut(step, id, "UNRESOLVED", "Repro gave no answer (empty response).");
        return reproOut(step, id, R.stateOf(r.verdict), r.verdict + (r.why ? ": " + r.why : ""), { verdict: r.verdict, via: r.via || "termux", code: r.run ? r.run.code : null });
      });
      else if (step === "recheck") p = Promise.resolve(R.recheck(id)).then(function (r) {
        if (!r) return reproOut(step, id, "UNRESOLVED", "Repro gave no answer (empty response).");
        if (!r.ok) return reproOut(step, id, r.unresolved ? "UNRESOLVED" : "REFUSED", r.why || "Not rechecked.");
        return reproOut(step, id, r.state || R.stateOf(r.verdict), r.verdict + (r.why ? ": " + r.why : ""), { verdict: r.verdict });
      });
      else if (step === "minimize") p = Promise.resolve(R.minimize(id, function (pr) { if (reproLive.id === id && reproLive.busy === "minimize") { reproLive.progress = pr.runs + " runs, smallest " + pr.best + " of " + pr.of + " lines" + (pr.unresolved ? ", " + pr.unresolved + " unresolved" : ""); reproPaint(); } })).then(function (r) {
        if (!r) return reproOut(step, id, "REFUSED", "Repro is already minimizing this problem, or it is gone.");
        if (r.refused || r.ok === false) return reproOut(step, id, "REFUSED", r.why || "Not minimized.");
        if (r.stopped && /runner/.test(r.why || "")) return reproOut(step, id, "UNRESOLVED", r.why, { lines: r.lines, of: r.of, runs: r.runs });
        return reproOut(step, id, r.stopped ? "CANCELLED" : "DONE", (r.stopped ? "Stopped. " : "") + "Smallest case: " + r.lines + " of " + r.of + " lines after " + r.runs + " runs.", { lines: r.lines, of: r.of, runs: r.runs, unresolved: r.unresolved || 0 });
      });
      else if (step === "prove") p = Promise.resolve(R.prove(id, function (x) { if (reproLive.id === id && reproLive.busy === "prove") { reproLive.progress = "run " + x.done + " of " + x.of + " (" + x.via + "): " + R.stateOf(x.state === "pass" ? "passes" : x.state === "fail" ? "same" : "unresolved"); reproPaint(); } })).then(function (r) {
        if (!r) return reproOut(step, id, "UNRESOLVED", "Repro gave no answer (empty response).");
        if (!r.ok) return reproOut(step, id, "REFUSED", r.why || "No proof started.");
        var runs = (r.runs || []).map(function (x) { return x.via + ":" + x.state; });
        if (r.proven) { var b = R.get(id), t = b && b.proven && b.proven.core && b.proven.core.trust || ""; return reproOut(step, id, "PASS", "Proven by repro-proof/1: 3 Sandbox runs and 1 Termux run passed. " + (t ? "Core recorded it as " + t + "." : "Core has not answered with a trust yet."), { runs: runs, trust: t }); }
        return reproOut(step, id, r.verdict === "unresolved" ? "UNRESOLVED" : "FAIL", r.why || "Not proven.", { runs: runs, verdict: r.verdict });
      });
      else if (step === "evidence") {
        if (!T || typeof R.evidenceOf !== "function") p = Promise.resolve(reproOut(step, id, "REFUSED", "The training adapter (MeridianReproTrain) is not loaded."));
        else p = Promise.resolve(R.evidenceOf(id)).then(function (ev) { return T.build(ev, Date.now()); }).then(function (r) {
          if (r.ok) return reproOut(step, id, "DONE", "Complete and eligible: one " + T.schemaId + " record (trust " + r.record.trust + " from Core).", { record_id: r.record.record_id, card_id: r.record.card_id, trust: r.record.trust, repair: r.record.repair.kind, failure: r.record.failure.signature, runs: r.record.verification.runs.length, masked: r.record.provenance.secrets_masked });
          return reproOut(step, id, "REFUSED", (r.why || []).join(" "), { eligible: !!r.eligible });
        });
      } else if (step === "export") {
        if (!T) p = Promise.resolve(reproOut(step, id, "REFUSED", "The training adapter (MeridianReproTrain) is not loaded."));
        else p = Promise.resolve(T["export"]([id])).then(function (r) {
          if (!r || !r.ok) return reproOut(step, id, r && r.empty ? "REFUSED" : "ERROR", r ? (r.why || "Not exported.") + (r.rejected && r.rejected.length ? " " + r.rejected.map(function (x) { return (x.why || []).join(" "); }).join(" ") : "") : "The export gave no answer.");
          return reproOut(step, id, "DONE", "Exported " + r.records + " sanitized record to " + r.path + ".", { path: r.path, sha256: r.sha256, records: r.records, record_ids: r.recordIds, schema: r.schema });
        });
      } else if (step === "package") p = Promise.resolve(R["export"](id)).then(function (r) {
        if (!r || !r.ok) return reproOut(step, id, "ERROR", r && r.why || "The package export gave no answer.");
        return reproOut(step, id, "DONE", "Package " + r.path + (r.warn ? ". " + r.warn : "."), { path: r.path, sha256: r.sha256, files: r.files, flagged: r.secretsIn || [] });
      });
      else p = Promise.resolve(reproOut(step, id, "REFUSED", "Not a Repro step."));
    } catch (e) { p = Promise.resolve(reproOut(step, id, "ERROR", "Repro threw: " + String(e && e.message || e))); }
    return p.then(null, function (e) { return reproOut(step, id, "ERROR", "Repro failed (infrastructure, not a test result): " + String(e && e.message || e)); });
  }
  /* run a step for the pane: one at a time, a watchdog per step (no answer in time: UNRESOLVED, the page stops waiting; Repro
     still records the run if it finishes), and a late answer after a stop or a watchdog is not shown as this step's result */
  function reproRun(id, step) {
    if (reproLive.busy) return Promise.resolve(reproOut(step, id, "REFUSED", "Repro is busy with " + reproLive.busy + " for this pane. Wait or stop it."));
    var R = reproApi(), b = R && R.get(id), wait = reproWait(step, b), token = ++reproLive.token, timer = null;
    reproLive.busy = step; reproLive.id = id; reproLive.progress = ""; reproLive.result = null; reproPaint();
    var watchdog = wait ? new Promise(function (res) { timer = setTimeout(function () { res(reproOut(step, id, "UNRESOLVED", "No answer from Repro within " + Math.round(wait / 1000) + " s (the runner may be disconnected). The page stopped waiting; a run that finishes later is recorded by Repro.")); }, wait); }) : null;
    var abort = new Promise(function (res) { reproLive.abort = function (out) { res(out); }; });
    var call = reproCall(id, step);
    return Promise.race(watchdog ? [call, watchdog, abort] : [call, abort]).then(function (out) {
      if (timer) clearTimeout(timer);
      if (out && out.aborted) { delete out.aborted; return out; }
      if (token !== reproLive.token) return reproOut(step, id, "CANCELLED", "Stopped waiting before Repro answered.");
      reproLive.busy = ""; reproLive.progress = ""; reproLive.result = out; reproPaint();
      return out;
    });
  }
  /* the owner's stop: minimize is stopped in Repro (it keeps the smallest case so far); any other step cannot be stopped
     midway in Termux, so the page stops waiting and says so */
  function reproCancel() {
    if (!reproLive.busy) return { ok: false, why: "Nothing is running." };
    var R = reproApi(), step = reproLive.busy, id = reproLive.id;
    if (step === "minimize" && R && typeof R.stop === "function") { R.stop(id); reproLive.progress = "stopping after the current try…"; reproPaint(); return { ok: true, why: "Minimize stops after its current try and keeps the smallest case so far." }; }
    reproLive.token++;
    reproLive.busy = ""; reproLive.progress = "";
    reproLive.result = reproOut(step, id, "CANCELLED", "Stopped waiting. A run already started in Termux finishes on its own and Repro records it; nothing was verified by this stop.");
    if (typeof reproLive.abort === "function") { var ab = reproLive.abort; reproLive.abort = null; ab(Object.assign({ aborted: true }, reproLive.result)); }
    reproPaint();
    return { ok: true, why: reproLive.result.why };
  }
  function reproPaint() { if (ui && ui.root && ui.pane === "repro") render(); }
  var REPRO_TONE = { PASS: "ok", FAIL: "bad", UNRESOLVED: "warn", ERROR: "bad", REFUSED: "warn", CANCELLED: "warn", DONE: "ok" };
  function reproBadge(state) { return "<span class=\"mal-badge mal-rp-" + (REPRO_TONE[state] || "warn") + "\" data-state=\"" + esc(state) + "\">" + esc(state) + "</span>"; }
  function renderRepro() {
    var R = reproApi();
    if (!R) return "<h2>Repro</h2><p class=\"mal-k\">Repro Lab is not loaded in this app. Android Lab does not run problems itself.</p>";
    var list = [];
    try { list = R.list() || []; } catch (e) { list = []; }
    var sel = ui.reproId && list.some(function (b) { return b.id === ui.reproId; }) ? ui.reproId : (list[0] && list[0].id) || "";
    ui.reproId = sel;
    var head = "<h2>Repro</h2><p class=\"mal-note\">Repro Lab runs every step. This pane shows its rules and answers; a result is PASS, FAIL or UNRESOLVED as Repro gives it. Verified means only what the proof says.</p>";
    if (!list.length) return head + "<p class=\"mal-k\">No problems in Repro Lab yet. Capture one in Repro Lab, or from an Engine case (Repro capture after approval).</p>";
    var rows = "<div class=\"mal-row mal-rp-list\" role=\"list\">" + list.slice(0, 40).map(function (b) {
      var last = (b.history || [])[(b.history || []).length - 1];
      return "<button type=\"button\" role=\"listitem\" data-act=\"rp-sel\" data-arg=\"" + esc(b.id) + "\"" + (b.id === sel ? " aria-current=\"true\"" : "") + ">" + esc(redactString(b.title || b.id)) + " " + badge(b.status || "unknown") + (last ? " " + reproBadge(R.stateOf(last.verdict)) : "") + (b.proven ? " " + badge("proven") : "") + "</button>";
    }).join("") + "</div>";
    var wf = sel ? R.workflow(sel) : null;
    if (!wf) return head + rows;
    var b = R.get(sel) || {}, busy = reproLive.busy, mine = reproLive.id === sel;
    var proofLine = b.proven
      ? "Proven (" + esc(b.proven.protocol) + "): " + esc(b.proven.sandbox) + " Sandbox + " + esc(b.proven.termux) + " Termux passes. Core trust: " + esc(b.proven.core && b.proven.core.trust || "not answered yet") + ". Not a device verification."
      : "Not verified: no proof has passed.";
    var steps = "<ol class=\"mal-rp-steps\">" + REPRO_STEPS.map(function (d) {
      var x = (wf.steps || []).filter(function (s) { return s.step === d[0]; })[0] || { done: false, can: false, why: "" };
      var na = d[0] === "minimize" && x.applies === false;
      var tag = x.done ? badge("done") : na ? badge("not applicable") : x.can ? badge("ready") : badge("blocked");
      return "<li data-step=\"" + d[0] + "\">" + esc(d[1]) + " " + tag
        + (d[0] === "card" ? "" : " <button type=\"button\" data-act=\"rp-run\" data-arg=\"" + d[0] + "\"" + (!x.can || busy || na ? " disabled" : "") + ">" + esc(x.done && d[0] !== "export" ? "Again" : "Run") + "</button>")
        + (x.why ? "<br><span class=\"mal-k\">" + esc(redactString(x.why)) + "</span>" : "") + "</li>";
    }).join("") + "</ol>";
    var live = busy ? "<p class=\"mal-live\" role=\"status\">Running " + esc(busy) + (mine ? "" : " on another problem") + "… " + esc(reproLive.progress) + " <button type=\"button\" data-act=\"rp-cancel\">" + (busy === "minimize" ? "Stop" : "Stop waiting") + "</button></p>" : "";
    var res = reproLive.result && reproLive.result.id === sel ? "<div class=\"mal-rp-result\" role=\"status\"><p>" + esc(REPRO_STEPS.concat([["package", "Package"]]).filter(function (d) { return d[0] === reproLive.result.step; }).map(function (d) { return d[1]; })[0] || reproLive.result.step) + ": " + reproBadge(reproLive.result.state) + " " + esc(reproLive.result.why) + "</p>"
      + (reproLive.result.detail ? "<pre class=\"mal-k\">" + esc(inWords(reproLive.result.detail).slice(0, 2400)) + "</pre>" : "") + "</div>" : "";
    return head + rows
      + "<section class=\"mal-rp-card\"><h3>" + esc(redactString(wf.title || sel)) + "</h3>"
      + "<p class=\"mal-k\">Problem " + esc(sel) + " · card " + esc(wf.card) + " · status " + esc(wf.status) + (wf.last ? " · last run " : "") + (wf.last ? reproBadge(wf.last.state) : "") + "</p>"
      + "<p>" + proofLine + "</p>" + steps
      + "<div class=\"mal-row\"><button type=\"button\" data-act=\"rp-run\" data-arg=\"package\"" + (busy ? " disabled" : "") + ">Package (.tar.gz)</button></div>"
      + live + res + "</section>";
  }
  function render() {
    if (!ui || !ui.root) return;
    var s = currentSession();
    var body = {
      overview: renderOverview, devices: renderDevices, simulation: renderSimulation,
      android: function () { return renderSlice("Android", function (p) { return esc((p.android_release || "release unknown") + " · API " + (p.api == null ? "unknown" : p.api) + " · " + (p.build_target || "no build target")); }); },
      kernel: function () { return renderSlice("Kernel", function (p) { var k = p.kernel || {}; return esc((k.repo || "no kernel repo") + " · " + (k.commit || "no commit") + (k.repo && !k.commit ? " · stale" : "")); }); },
      vendor: function () { return renderSlice("Vendor", function (p) { var v = p.vendor || {}; return esc((v.repo || "no vendor repo") + " · " + (v.commit || "no commit")); }); },
      engineering: function () { return eng() ? eng().ui.html() : "<h2>Engineering</h2><p class=\"mal-note\">The Android engineering layer (meridian-android-eng.js) is not on this page.</p>"; },
      integration: renderIntegration, builds: renderBuilds, tests: renderTests, sessions: renderSessions, sandbox: renderSandbox, repro: renderRepro, engine: renderEngine, knowledge: renderKnowledge, controls: renderControls
    }[ui.pane] || renderOverview;
    ui.root.innerHTML = "<header class=\"mal-top\"><strong>Android Engineering Engine</strong>"
      + badge(s ? s.mode : "idle", !s || s.mode === "MODEL")
      + badge("lab " + load().controls.lab)
      + (ui.net ? badge("net " + ui.net) : "")
      + "</header><p class=\"mal-note\">Simulated results are not device measurements. A finished session can still be INCONCLUSIVE.</p>"
      + "<p class=\"mal-note mal-live\" role=\"status\">" + esc(ui.notice || "") + "</p>"
      + "<div class=\"mal-body\"><nav class=\"mal-nav\" aria-label=\"Android Lab\">" + PANES.map(function (p) { return paneButton(p[0], p[1]); }).join("") + "</nav><div class=\"mal-main\">" + body() + "</div></div>";
  }
  function field(id) {
    var n = ui && ui.root && ui.root.querySelector("#" + id);
    return n ? String(n.value || "") : "";
  }
  function splitKey(key) {
    var at = String(key || "").lastIndexOf("@");
    if (at < 0) return { id: key, ver: 0 };
    return { id: key.slice(0, at), ver: Number(key.slice(at + 1)) };
  }
  function useProfileKey(key) { ui.profileKey = key; }
  function notice(res) {
    if (!res) return;
    if (res.ok === false) ui.notice = res.why || (res.errors || []).join(" ") || "Not done.";
    else ui.notice = res.why || "Done.";
    if (res.session && res.session.id) ui.sessionId = res.session.id;
  }
  function onClick(ev) {
    var n = ev.target;
    while (n && n !== ui.root && !(n.getAttribute && n.getAttribute("data-act"))) n = n.parentNode;
    if (!n || n === ui.root) return;
    var act = n.getAttribute("data-act"), arg = n.getAttribute("data-arg") || "";
    if (act === "pane") { ui.pane = arg; ui.notice = ""; render(); return; }
    if (/^ae-/.test(act)) { if (eng()) eng().ui.act(act, arg, ui.root).then(function () { if (ui && ui.pane === "engineering") render(); }); render(); return; }
    if (act === "rp-sel") { ui.reproId = arg; render(); return; }
    if (act === "rp-run") { if (ui.reproId) reproRun(ui.reproId, arg).then(function (o) { if (ui) { ui.notice = o.state + ": " + o.why; reproPaint(); } }); return; }
    if (act === "rp-cancel") { var rc = reproCancel(); ui.notice = rc.why; render(); return; }
    if (act === "sub") { ui.sub = arg; ui.notice = ""; render(); return; }
    if (act === "eng") { ui.eng = arg; ui.notice = ""; render(); return; }
    if (act === "gen-clear") { clearProbe(); ui.genEnv = envProbe(); ui.notice = "Discovery cache dropped. Nothing was executed."; render(); return; }
    if (act === "gen-prepare") {
      if (!ui.caseId) { ui.notice = "Use a case before preparing discovery."; render(); return; }
      var preparedProbe = prepareOp(ui.caseId, "probe", {});
      ui.genReport = preparedProbe;
      ui.notice = preparedProbe.op ? "Discovery is waiting for approval. It has not run." : (preparedProbe.why || "Not prepared.");
      render(); return;
    }
    if (act === "gen-approve") {
      var approvedOp = approveOp(ui.caseId, arg);
      ui.genReport = approvedOp;
      ui.notice = approvedOp.why || "Approved. Not run yet.";
      render(); return;
    }
    if (act === "gen-runop") {
      var ranOp = runOp(ui.caseId, arg);
      ui.genReport = ranOp;
      ui.genEnv = envProbe();
      ui.notice = (ranOp.op && ranOp.op.why) || ranOp.why || "Finished.";
      render(); return;
    }
    if (act === "gen-run" || act === "gen-holdout" || act === "gen-probe" || act === "gen-repair") {
      var gen;
      if (act === "gen-holdout") gen = generatorHoldout(Number(field("mal-gen-seed")) || 1);
      else if (act === "gen-probe") { gen = envProbe(); ui.genEnv = gen; }
      else if (act === "gen-repair") gen = prepareRepair({ seed: Number(field("mal-gen-seed")) || 1, strategy: "PROPERTY", caseId: ui.caseId });
      else gen = generatorRun({ mode: field("mal-gen-mode") || "TRAIN", target: field("mal-gen-target") || "fixture", cases: Number(field("mal-gen-cases")), seed: Number(field("mal-gen-seed")) || 1, text: field("mal-gen-text"), faults: ["contradiction", "no-oracle"] });
      ui.genReport = gen;
      ui.notice = gen.why || (gen.status + " " + ((gen.scorecard && gen.scorecard.answerKnown) || ""));
      render(); return;
    }
    if (act === "profile-create") {
      var api = field("mal-api"), ram = field("mal-ram");
      var res = createProfile({
        label: field("mal-label") || "Untitled",
        manufacturer: field("mal-mfr"),
        device_code: field("mal-code"),
        arch: field("mal-arch"),
        soc: field("mal-soc"),
        android_release: field("mal-rel"),
        api: api ? Number(api) : null,
        ram_mb: ram ? Number(ram) : null
      });
      if (res.ok) ui.profileKey = profileKey(res.profile.profile_id, res.profile.revision);
      notice(res);
      render(); return;
    }
    if (act === "use-profile") { ui.profileKey = arg; ui.notice = "Profile selected."; render(); return; }
    if (act === "use-session") { ui.sessionId = field("mal-open"); ui.notice = ui.sessionId ? "Session open." : "No session."; render(); return; }
    if (act === "session-model" || act === "session-host" || act === "session-device") {
      var mode = act === "session-host" ? "HOST" : act === "session-device" ? "DEVICE" : "MODEL";
      var pk = splitKey(field("mal-prof") || ui.profileKey || "");
      var sk = splitKey(field("mal-sc") || "");
      notice(createSession({ profile_id: pk.id, revision: pk.ver, scenario_id: mode === "MODEL" ? sk.id : "", scenario_version: mode === "MODEL" ? sk.ver : 0, mode: mode }));
      ui.pane = mode === "MODEL" ? "simulation" : mode === "HOST" ? "builds" : "tests";
      render(); return;
    }
    if (act === "run-model") {
      if (!ui.sessionId) { ui.notice = "Open a MODEL session first."; render(); return; }
      notice(runSession(ui.sessionId)); ui.pane = "tests"; render(); return;
    }
    if (act === "run-host") { notice(runHost(ui.sessionId, field("mal-script"), field("mal-expect"))); render(); return; }
    if (act === "refresh") { notice(refreshJob(ui.sessionId, arg)); ui.pane = "tests"; render(); return; }
    if (act === "cancel") { notice(cancelHost(ui.sessionId, arg)); render(); return; }
    if (act === "import-text") { notice(importEvidence(ui.sessionId, field("mal-ev"))); render(); return; }
    if (act === "import-file") { notice(pickEvidence(ui.sessionId)); return; }
    if (act === "fork") { notice(forkSession(ui.sessionId)); render(); return; }
    if (act === "archive") { notice(archiveSession(ui.sessionId)); render(); return; }
    if (act === "export") {
      var ex = exportSession(ui.sessionId);
      ui.exportJson = ex.ok ? ex.json : "";
      ui.notice = ex.ok ? "Export is redacted." : ex.why;
      render(); return;
    }
    if (act === "compare") {
      var cmp = compareSessions(field("mal-cmp-a"), field("mal-cmp-b"));
      ui.compare = cmp.ok ? cmp : null;
      ui.notice = cmp.ok ? "Compared. Simulated and host rows keep their own provenance." : cmp.why;
      render(); return;
    }
    if (act === "retrieve") {
      var got = retrieve(field("mal-q"));
      if (got && typeof got.then === "function") {
        var mine = ui.looking = {}, view = ui;   /* a newer lookup, or a Lab closed meanwhile, makes this answer old */
        ui.notice = "Looking up…"; render();
        got.then(function (out) { if (ui !== view || ui.looking !== mine) return; ui.route = out; ui.notice = out.ok ? (out.why || "Retrieved.") : out.why; render(); });
        return;
      }
      ui.route = got; ui.notice = got.ok ? "Retrieved." : got.why; render(); return;
    }
    if (act === "propose") {
      var sent = proposeCore(ui.sessionId); notice(sent.pending ? { ok: true, why: "Offered to Core. Waiting for its answer." } : sent); render();
      if (sent.promise) sent.promise.then(function (r) { notice(r.ok ? { ok: true, why: "Core has the card" + (r.verdict === "waiting" ? " in the queue; it takes it when it is back." : ", as a proposal.") } : r); render(); });
      return;
    }
    if (act === "agent") {
      var step = agentStep(ui.sessionId);
      ui.agent = step.ok ? step : null;
      ui.notice = step.ok ? step.proposal.why : step.why;
      render(); return;
    }
    if (act === "hand") {
      var sess = currentSession();
      if (!sess) { ui.notice = "No session."; render(); return; }
      var pack = observationPack(sess);
      if (arg === "fixer") pack = { schema: 1, kind: "android-lab.fixer", applied: false, session_id: sess.id, observations: pack.observations };
      if (arg === "repro") pack = { schema: 1, kind: "android-lab.repro", session_id: sess.id, results: pack.observations };
      if (arg === "forge") pack = { schema: 1, kind: "android-lab.forge", session_id: sess.id, note: "Request only. Forge is not called and no second build pipeline is started." };
      notice(handoff(sess.id, arg, pack)); render(); return;
    }
    if (act === "ref") { notice(openRef(arg)); render(); return; }
    if (act === "ws-create") { notice(createWorkspace(ui.sessionId, field("mal-ws-name"))); ui.sub = "workspace"; render(); return; }
    if (act === "ws-preview") {
      var wprev = currentWorkspace();
      var prev = wprev ? previewCleanup(wprev.id) : { ok: false, why: "No workspace." };
      ui.preview = prev.ok ? prev : null;
      ui.notice = prev.ok ? "Preview only. Nothing was deleted." : prev.why;
      render(); return;
    }
    if (act === "ws-reset") {
      var wreset = currentWorkspace();
      notice(wreset ? resetWorkspace(wreset.id, field("mal-reset")) : { ok: false, why: "No workspace." });
      render(); return;
    }
    if (act === "run-task") {
      var kind = field("mal-task") || "inspect";
      var taskArg = field("mal-task-arg");
      var budget = field("mal-budget");
      var task = { type: kind, source: "user" };
      if (kind === "read") task.path = taskArg;
      if (kind === "command") {
        task.command = taskArg;
        var ack = ui.root.querySelector("#mal-ack");
        if (ack && ack.checked) task.acknowledge = "NOT_ISOLATED";
      }
      if (budget) task.timeoutSec = Number(budget);
      var started = startRun(ui.sessionId, task);
      if (!started.ok && started.checks) {
        var fails = started.checks.filter(function (c) { return c.status === "FAIL"; }).map(function (c) { return c.text; });
        started.why = (started.why ? started.why + " " : "") + fails.join(" ");
      }
      notice(started);
      render(); return;
    }
    if (act === "run-refresh") { notice(refreshRun(arg)); ui.sub = "output"; render(); return; }
    if (act === "run-cancel") { notice(cancelRun(ui.sessionId, arg)); render(); return; }
    if (act === "run-rerun") { notice(rerun(arg)); render(); return; }
    if (act === "run-interpret") {
      var interpreted = interpretRun(arg, true);
      ui.interpretation = interpreted.ok ? interpreted.interpretation : null;
      ui.notice = interpreted.ok ? interpreted.interpretation.note : interpreted.why;
      render(); return;
    }
    if (act === "run-compare") {
      var rc = compareRuns(field("mal-run-a"), field("mal-run-b"));
      ui.runCompare = rc.ok ? rc : null;
      ui.notice = rc.ok ? (rc.equivalent ? "Runs match on task identity." : "Not equivalent.") : rc.why;
      render(); return;
    }
    if (act === "snap") {
      var sw = currentWorkspace();
      var sn = sw ? takeSnapshot(sw.id) : { ok: false, why: "No workspace." };
      ui.snap = sn.ok ? sn.snapshot : null;
      notice(sn.ok ? { ok: true, why: "File-level snapshot stored." } : sn);
      render(); return;
    }
    if (act === "cand-propose") { notice(proposeCandidate(ui.sessionId, field("mal-diff"))); render(); return; }
    if (act === "cand-approve") { notice(approveCandidate(field("mal-cand"))); render(); return; }
    if (act === "cand-apply") { notice(applyCandidate(field("mal-cand"))); render(); return; }
    if (act === "case-use") { ui.caseId = field("mal-case"); ui.notice = ui.caseId ? "Case open." : "No case."; render(); return; }
    if (act === "case-open") {
      var createdCase = openCase({ title: field("mal-case-title") || "Engineering case" });
      if (createdCase.ok) ui.caseId = createdCase.case.sessionId;
      notice(createdCase.ok ? { ok: true, why: "Case opened. Nothing was executed." } : createdCase);
      render(); return;
    }
    if (act === "case-ask") {
      var said = { text: field("mal-ask"), log: field("mal-ask-log") };
      if (!said.text.trim() && !said.log.trim()) { ui.notice = "Say what is wrong, or paste the log."; render(); return; }
      ui.asking = true; ui.notice = "Looking into it. Nothing is built or changed."; render();
      W.MeridianEngines.ask("lab", "case", said, { from: "android-lab" }).then(function (r) {
        if (!ui) return;
        ui.asking = false; ui.notice = r.output ? "Done." : "Not done: " + r.why;
        if (r.output) ui.caseId = r.output.caseId;
        if (!typing()) render();
      });
      return;
    }
    if (act === "case-link") {
      var pk = splitKey(field("mal-prof") || "");
      notice(linkContext(ui.caseId, { projectId: field("mal-project"), profile_id: pk.id, revision: pk.ver, labSessionId: field("mal-open") }));
      render(); return;
    }
    if (act === "case-analyze") {
      var job = enqueueCase(ui.caseId);
      if (job.async) ui.notice = "Analysis queued on the next turn. It does not start a command.";
      else notice(job.result);
      render();
      return;
    }
    if (act === "case-hyp") { notice(addHypothesis(ui.caseId, { summary: field("mal-hyp"), falsify: field("mal-falsify"), confidence: "low" })); render(); return; }
    if (act === "case-obs") { notice(addObservation(ui.caseId, { key: field("mal-obs-key"), value: field("mal-obs-val"), text: field("mal-obs-val"), provenance: "INFERRED" })); render(); return; }
    if (act === "case-plan") { notice(planCase(ui.caseId)); render(); return; }
    if (act === "case-approve-plan") { notice(transitionCase(ui.caseId, "PLAN_READY", "Owner marked the plan ready.")); render(); return; }
    if (act === "case-approve") { notice(approveCheck(ui.caseId, arg)); ui.eng = "execution"; render(); return; }
    if (act === "case-broker") { notice(broker(ui.caseId, arg)); ui.eng = "evidence"; render(); return; }
    if (act === "case-move") { notice(transitionCase(ui.caseId, arg, "Owner")); render(); return; }
    if (act === "case-export") {
      var bundle = caseBundle(ui.caseId);
      ui.caseJson = bundle.ok ? bundle.json : "";
      ui.notice = bundle.ok ? "Case export is redacted and local." : bundle.why;
      render(); return;
    }
  }
  function onChange(ev) {
    var n = ev.target;
    if (!n || n.getAttribute("data-act") !== "control") return;
    var name = n.getAttribute("data-arg"), mode = n.value, scope = null;
    if (mode === "AUTOMATIC") {
      try { scope = JSON.parse(field("mal-scope") || "null"); } catch (e) { scope = null; }
    }
    var res = setControl(load(), name, mode, scope);
    if (res.ok) { commit(); syncMonitor(); ui.notice = name + " is " + mode + "."; }
    else ui.notice = res.why;
    render();
  }
  function syncMonitor() {
    if (!ui) return;
    var c = load().controls;
    var armed = c.monitor === "AUTOMATIC" && scopeOk(c.scope) && c.scope.actions.indexOf("monitor") >= 0;
    if (!armed) {
      if (ui.unsub) { try { ui.unsub(); } catch (e) { } ui.unsub = null; }
      return;
    }
    if (ui.unsub) return;
    try {
      if (W.MeridianBus && typeof MeridianBus.subscribe === "function") {
        ui.unsub = MeridianBus.subscribe("tlm.work." + appName(), function () {
          var s = currentSession();
          if (!s || !s.jobs) return;
          s.jobs.forEach(function (j) { if (j.state === "submitted" || j.state === "running" || j.state === "pending") refreshJob(s.id, j.id); });
          Object.keys(load().runs || {}).forEach(function (id) {
            var r = load().runs[id];
            if (r && r.lab_session_id === s.id && (r.state === "WAITING" || r.state === "RUNNING" || r.state === "CANCELLING")) refreshRun(id);
          });
          if (ui) render();
        });
      }
    } catch (e) { ui.unsub = null; }
  }
  function init(opts) {
    opts = opts || {};
    var mount = opts.mount;
    try { if (typeof mount === "string" && W.document) mount = document.getElementById(mount); } catch (e) { mount = null; }
    if (!mount || typeof mount.appendChild !== "function") return { ok: false, why: "mount is required." };
    if (ui && ui.unsub) { try { ui.unsub(); } catch (e2) { } }
    ensureStyle();
    var root = W.document.createElement("div");
    root.className = "mal-root" + (opts.host === "parallel" ? " mal-host" : "");
    root.setAttribute("data-module", "android-lab");
    mount.textContent = "";
    mount.appendChild(root);
    ui = { mount: mount, root: root, pane: "engine", sub: "overview", eng: "overview", caseId: "", sessionId: "", profileKey: "", notice: "", unsub: null, net: netState(), compare: null, exportJson: "", route: null, agent: null, preview: null, interpretation: null, runCompare: null, snap: null, caseJson: "" };
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    load();
    var openCases = listCases().filter(function (c) { return c.status !== "ARCHIVED"; });
    if (openCases.length) ui.caseId = openCases[0].sessionId;
    syncMonitor();
    render();
    return { ok: true };
  }
  function destroy() {
    stopJobs();
    if (!ui) return { ok: true };
    if (ui.unsub) { try { ui.unsub(); } catch (e) { } }
    try { ui.root.removeEventListener("click", onClick); ui.root.removeEventListener("change", onChange); } catch (e2) { }
    if (ui.mount) ui.mount.textContent = "";
    ui = null;
    try { var st = W.document && document.getElementById("mal-style"); if (st && st.parentNode) st.parentNode.removeChild(st); } catch (e3) { }
    return { ok: true };
  }

  W.MeridianAndroidLab = {
    id: "android-lab",
    schema: SCHEMA,
    version: "1.11.0",
    init: init,
    destroy: destroy,
    gaps: gaps,
    bridges: bridgeReport,
    capabilities: capabilities,
    profiles: {
      validate: validateProfile,
      create: createProfile,
      revise: reviseProfile,
      get: function (id, rev) { var p = getProfile(id, rev); return p ? clone(p) : null; },
      list: listProfiles
    },
    scenarios: {
      catalog: function () { return clone(catalog()); },
      validate: validateScenario,
      save: saveScenario,
      get: function (id, ver) { var s = getScenario(id, ver); return s ? clone(s) : null; }
    },
    sessions: {
      create: createSession,
      get: function (id) { var s = load().sessions[id]; return s ? clone(s) : null; },
      list: listSessions,
      run: runSession,
      compare: compareSessions,
      fork: forkSession,
      archive: archiveSession,
      export: exportSession
    },
    evidence: { normalize: normalizeEvidence, import: importEvidence },
    /* 1.11.0: the Repro pane's contract with Repro Lab (tests and hosts use the same calls the buttons do) */
    repro: {
      steps: function () { return REPRO_STEPS.map(function (d) { return d[0]; }); },
      workflow: function (id) { var R = reproApi(); return R ? R.workflow(id) : null; },
      run: reproRun,
      cancel: reproCancel,
      live: function () { return { busy: reproLive.busy, id: reproLive.id, progress: reproLive.progress, result: clone(reproLive.result) }; },
      setWait: function (ms) { reproWaitMs = ms == null ? null : Math.max(1, Number(ms) || 1); }
    },
    runners: { capabilities: capabilities, runHost: runHost, cancel: cancelHost, refresh: refreshJob, blocked: function (s) { return blocked(s); }, flash: flash },
    sandbox: {
      limits: sandboxLimits,
      map: runnerMap,
      workspace: {
        create: createWorkspace,
        list: listWorkspaces,
        preview: previewCleanup,
        reset: resetWorkspace
      },
      tasks: { validate: validateTask, preflight: preflight, plan: planTask },
      runs: {
        start: startRun,
        cancel: cancelRun,
        refresh: refreshRun,
        rerun: rerun,
        list: listRuns,
        compare: compareRuns,
        interpret: interpretRun
      },
      candidates: { propose: proposeCandidate, approve: approveCandidate, apply: applyCandidate },
      snapshots: { take: takeSnapshot }
    },
    engine: {
      open: openCase,
      list: listCases,
      get: function (id) { var c = getCase(id); return c ? clone(c) : null; },
      transition: transitionCase,
      link: linkContext,
      intake: intake,
      hypothesize: addHypothesis,
      observe: addObservation,
      rule: addRule,
      plan: planCase,
      approve: approveCheck,
      broker: broker,
      attachRun: attachRun,
      recheck: recordRecheck,
      claimBuild: claimBuild,
      council: council,
      meta: metaReview,
      judge: function (id) { var c = getCase(id); return c ? judgeCase(c) : { recommendation: "INCONCLUSIVE", why: "No such case." }; },
      export: caseBundle,
      registry: registry,
      ownership: ownership,
      policy: resourcePolicy,
      layer: layerRun,
      layers: layerMap,
      decide: addDecision,
      work: workCase,
      ask: askCase,
      enqueue: enqueueCase,
      cancel: cancelJob,
      replay: replayCase,
      offer: offerCase,
      knowledge: askKnowledge,
      ops: { select: selectTool, prepare: prepareOp, approve: approveOp, reject: rejectOp, run: runOp, cancel: cancelOp, inspect: inspectDiag, copy: copyCase }
    },
    generator: {
      targets: generatorTargets,
      faults: function () { return GEN_FAULTS.map(function (f) { return { id: f.id, tests: f.tests, safety: f.safety, oracle: f.oracle }; }); },
      profiles: languageProfiles,
      domains: domainCatalog,
      accept: acceptToolResult,
      run: generatorRun,
      replay: generatorReplay,
      holdout: generatorHoldout,
      cancel: generatorCancel,
      env: envProbe,
      fixture: function (opts) { var fix = makeFixture(opts || {}); return repairPayload(fix); },
      prepareRepair: prepareRepair,
      classify: classRepair,
      shrink: shrinkFixture,
      score: repairScore,
      stage: repairStage,
      intake: intakePass,
      contract: intakeContract,
      retrieval: fixRetrievalTrust,
      adapterFor: adapterFor,
      clearEnv: clearProbe
    },
    kernel: {
      version: KERNEL_VERSION,
      registry: engineRegistry,
      graph: taskGraph,
      scc: stronglyConnected,
      path: shortestPath,
      search: bm25,
      fingerprint: fingerprint,
      rank: rankHypotheses,
      priority: checkPriority,
      evidence: evidenceBus,
      qualify: qualifyEvidence,
      ledger: eventLedger,
      policy: policyGate,
      parse: parseMission,
      scan: scanImports,
      mine: apriori,
      grow: fpGrowth,
      gate: gatePattern,
      ddmin: ddmin,
      ochiai: ochiai,
      contract: contractEnvelope,
      generalize: antiUnify,
      similar: minhash,
      jaccard: jaccard,
      gain: informationGain,
      map: mapSources,
      investigate: investigate,
      replay: replayScenario,
      normalize: normalizeStatus,
      resources: resourceGovernor
    },
    controls: {
      get: function () { return clone(load().controls); },
      set: function (name, mode, scope) {
        var res = setControl(load(), name, mode, scope);
        if (res.ok) { var w = commit(); res.stored = w.stored; syncMonitor(); }
        return res;
      }
    },
    agent: { step: agentStep, retrieve: retrieve },
    handoff: {
      diagnose: function (id) { var s = load().sessions[id]; return s ? handoff(id, "diagnose", observationPack(s)) : { ok: false, why: "No such session." }; },
      fixer: function (id) { var s = load().sessions[id]; return s ? handoff(id, "fixer", { schema: 1, kind: "android-lab.fixer", applied: false, session_id: id, observations: observationPack(s).observations }) : { ok: false, why: "No such session." }; },
      repro: function (id) { var s = load().sessions[id]; return s ? handoff(id, "repro", { schema: 1, kind: "android-lab.repro", session_id: id, results: observationPack(s).observations }) : { ok: false, why: "No such session." }; },
      forge: function (id) { return load().sessions[id] ? handoff(id, "forge", { schema: 1, kind: "android-lab.forge", session_id: id, note: "Request only. Forge is not called." }) : { ok: false, why: "No such session." }; },
      core: proposeCore
    },
    selfCheck: selfCheck
  };
})(typeof window !== "undefined" ? window : this);
