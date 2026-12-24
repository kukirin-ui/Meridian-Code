/* MERIDIAN_ANDROID_ENG  meridian-android-eng.js (Android Lab, 3.0.15): the Android engineering layer of Android Lab.
   (The owner's brief calls it "Retro Lab"; there is no module of that name in the tree. Android Lab, window title
   "Android Engineering Engine", is the one Lab, so this layer is part of it and keeps its name and navigation.)

   What it adds, and what it reuses instead of building again:
     classify   what an Android file is (DTS/DTSI/overlay, Kconfig and config fragments, Android.bp, Android.mk and product
                makefiles, init .rc, SELinux .te and *_contexts, VINTF manifests and matrices, AndroidManifest, AIDL, HIDL,
                C, C++, Java, Kotlin, Gradle, shell, Python, JSON, XML, patches) and which area it belongs to
     helpers    twelve Android domain helpers (framework, kernel, vendor, device tree, build, HAL/native, ROM/product,
                diagnostics, compatibility, security/policy, integration, testing). A helper is a routing profile with a
                contract (the kinds it takes, the checks it runs, the knowledge it asks Core for, what it needs before it
                may say more), not a model and not a runner. They follow Parallel's helper switch (prm.suite); off means
                they step aside and say so
     leases     one task edits a path at a time (a lease with an end), so two tasks never write the same file
     check      static checks written for this layer, one per format, with the line they point to; they are the Lab's
                own lint, never presented as dtc, Soong, checkpolicy or a compiler: the real tool runs through Repro
     integrate  checks across files: DTS labels across includes, defconfig symbols against Kconfig, init services against
                their binaries, SELinux domains, file_contexts labels and VINTF entries, Android.bp init_rc and
                vintf_fragments files
     plan       the real commands for each file (dtc, cpp, clang, javac, xmllint, sh -n, python3 -m py_compile, the
                kernel's own make for a kernel tree) and, honestly, the ones that cannot run here (Soong, checkpolicy on a
                full policy, host_init_verifier, assemble_vintf need an AOSP tree)
     classifyRun one answer per run: PASS, FAIL, UNRESOLVED, CANCELLED, INFRASTRUCTURE_ERROR, with the errors parsed
                (dtc, clang/gcc, ld, javac, kotlinc, Gradle, Blueprint/Soong, ninja, make/kbuild, xmllint, checkpolicy)
     diff       line diff (Myers), unified patches, apply with context checks, reverse; scope checks before anything
     tasks      an engineering task: files, scope, diffs, runs, evidence; rollback of the Lab's own change only when the
                file is still what the Lab left (an owner's edit is never undone)
     ladder     GENERATED, REVIEWED, STATIC_CHECKED, HOST_TESTED, BUILD_VERIFIED, DEVICE_TESTED, REGRESSION_VERIFIED,
                each with its own evidence; none of them is Core trust and none is set by a model
     fix        Parallel's Fixer (MeridianDiag.fixCase), with the Android context, the editable files locked to the scope;
                its answer becomes a reviewable diff, never a written file
     runs       builds and tests through Repro Lab (MeridianRepro.capture, replay, recheck): one problem and one Core card
                (repro-<id>) a run, Repro's PASS, FAIL and UNRESOLVED
     loop       the bounded repair loop: classify, ask Core's knowledge, route helpers, Fixer, review, apply, rebuild,
                stop on a pass, on no progress, on an environment failure, on the owner's stop, or at the attempt limit
     evidence   one sanitized record a task (MeridianSecrets; without it nothing is exported: fail closed)
   No second runner, coding engine, knowledge store, trust authority or learner: runs are Repro's, code is the Fixer's,
   knowledge and trust are Core's (the Knowledge engine; knowledge.keep for a card), secrets are meridian-secrets.js's.
   Nothing here flashes, wipes, unlocks or writes a partition: such a command is refused before Repro sees it. */
(function (W) {
  "use strict";
  var VERSION = "1.0.0", SCHEMA = "meridian.android-eng.evidence.v1", STORE = "meridian.android-eng.v1", LEASES = "meridian.android-eng.leases";
  var MAX_FILES = 40, MAX_TASK_BYTES = 400000, MAX_TASKS = 30, LEASE_MS = 30 * 60 * 1000, LOOP_MAX = 5, LOOP_DEFAULT = 3, OUT_KEEP = 4000;

  /* ---------------------------------------------------------------- small tools */
  function now() { return Date.now(); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function str(v) { return v == null ? "" : String(v); }
  function lines(t) { return str(t).replace(/\r\n?/g, "\n").split("\n"); }
  function base(p) { return str(p).replace(/^.*\//, ""); }
  function dir(p) { var i = str(p).lastIndexOf("/"); return i < 0 ? "" : str(p).slice(0, i); }
  function join(d, p) { if (!d) return norm(p); return norm(d + "/" + p); }
  function norm(p) { var out = []; str(p).split("/").forEach(function (s) { if (!s || s === ".") return; if (s === "..") out.pop(); else out.push(s); }); return out.join("/"); }
  function finding(file, line, level, rule, msg) { return { file: file, line: line || 0, level: level, rule: rule, msg: str(msg).slice(0, 300) }; }
  /* a path the Lab may name: relative, no "..", plain characters (the same rule Android Lab's relPathOk keeps) */
  function pathOk(p) { p = str(p); return !!p && p.length <= 240 && /^[A-Za-z0-9_][A-Za-z0-9_.+@,\/-]*$/.test(p) && p.split("/").indexOf("..") < 0 && p.indexOf("//") < 0; }
  function q(p) { return "'" + str(p).replace(/'/g, "'\\''") + "'"; }
  /* SHA-256 of a string (UTF-8), for file and diff fingerprints */
  var K = [];
  (function () { var n = 2, c = 0; function prime(x) { for (var i = 2; i * i <= x; i++) if (x % i === 0) return false; return true; }
    while (c < 64) { if (prime(n)) { K[c] = (Math.pow(n, 1 / 3) % 1) * 4294967296 | 0; c++; } n++; } })();
  function sha256(s) {
    var bytes = unescape(encodeURIComponent(str(s))), l = bytes.length, words = [], i, j;
    for (i = 0; i < l; i++) words[i >> 2] |= bytes.charCodeAt(i) << (24 - (i % 4) * 8);
    words[l >> 2] |= 0x80 << (24 - (l % 4) * 8); words[((l + 8) >> 6) * 16 + 15] = l * 8;
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = [];
    function r(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (i = 0; i < words.length; i += 16) {
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (j = 0; j < 64; j++) {
        if (j < 16) w[j] = words[i + j] | 0;
        else { var x = w[j - 15], y = w[j - 2]; w[j] = (w[j - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + w[j - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
        var t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[j] + w[j]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [H[0] + a | 0, H[1] + b | 0, H[2] + c | 0, H[3] + d | 0, H[4] + e | 0, H[5] + f | 0, H[6] + g | 0, H[7] + h | 0];
    }
    return H.map(function (v) { return ("00000000" + (v >>> 0).toString(16)).slice(-8); }).join("");
  }
  /* the family's one sanitizer; null when it is not on the page (callers fail closed) */
  function mask(t) { var S = W.MeridianSecrets; return S && typeof S.mask === "function" ? S.mask(str(t)) : null; }
  function deep(v) { var S = W.MeridianSecrets; return S && typeof S.deep === "function" ? S.deep(v) : null; }
  function ls() { try { return W.localStorage || null; } catch (e) { return null; } }
  function readJson(key, dflt) { var L = ls(); if (!L) return dflt; try { var v = JSON.parse(L.getItem(key) || "null"); return v == null ? dflt : v; } catch (e) { return dflt; } }
  function writeJson(key, v) { var L = ls(); if (!L) return false; try { L.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /* ---------------------------------------------------------------- 1. what a file is */
  var KINDS = {
    dts: "Device tree source", dtsi: "Device tree include", dtso: "Device tree overlay", kconfig: "Kconfig", "config-fragment": "Kernel config (defconfig or fragment)",
    kbuild: "Kbuild or kernel Makefile", "android-bp": "Android.bp (Blueprint/Soong)", "android-mk": "Android.mk", "product-mk": "Product or board makefile", makefile: "Makefile",
    "init-rc": "init .rc", "sepolicy-te": "SELinux type enforcement", "sepolicy-contexts": "SELinux contexts", vintf: "VINTF manifest", "vintf-matrix": "VINTF compatibility matrix",
    "android-manifest": "AndroidManifest.xml", xml: "XML", aidl: "AIDL", hidl: "HIDL .hal", c: "C", cpp: "C++", header: "C/C++ header", java: "Java", kotlin: "Kotlin",
    gradle: "Gradle", shell: "Shell", python: "Python", json: "JSON", yaml: "YAML", patch: "Patch", text: "Text"
  };
  var KERNEL_DIRS = /^(?:kernel\/[^/]+\/)?(?:arch|drivers|include\/(?:linux|uapi|dt-bindings)|fs|net|sound|mm|kernel|block|crypto|security|scripts|init|lib|ipc|virt|tools\/testing)\//;
  function classify(path, text) {
    var p = str(path), b = base(p), t = str(text), kind = "text";
    if (/\.dtso$/.test(b) || (/\.dts$/.test(b) && /^[^\S\n]*\/plugin\/[^\S\n]*;/m.test(t))) kind = "dtso";
    else if (/\.dts$/.test(b)) kind = "dts";
    else if (/\.dtsi$/.test(b)) kind = "dtsi";
    else if (/^Kconfig(\.[\w.-]+)?$/.test(b)) kind = "kconfig";
    else if (/(_defconfig|\.config|\.fragment|^defconfig)$/.test(b) || (/\.(cfg|conf)$/.test(b) && /^(CONFIG_\w+=|# CONFIG_\w+ is not set)/m.test(t))) kind = "config-fragment";
    else if (b === "Kbuild" || (b === "Makefile" && /^[^\S\n]*obj-(\$\(CONFIG_\w+\)|[ym])[^\S\n]*[:+]?=/m.test(t))) kind = "kbuild";
    else if (b === "Android.bp") kind = "android-bp";
    else if (b === "Android.mk") kind = "android-mk";
    else if (/\.mk$/.test(b)) kind = /^[^\S\n]*(PRODUCT_|BOARD_|TARGET_|DEVICE_)/m.test(t) || /^(BoardConfig|device|product|AndroidProducts|vendorsetup)/.test(b) ? "product-mk" : "android-mk";
    else if (b === "Makefile" || /\.make$/.test(b)) kind = "makefile";
    else if (/\.rc$/.test(b)) kind = "init-rc";
    else if (/\.te$/.test(b)) kind = "sepolicy-te";
    else if (/(^|_)(file|property|service|hwservice|vndservice|seapp|genfs|keystore2_key|mac_permissions)_contexts$/.test(b) || /^(file|property|service|hwservice|vndservice|genfs)_contexts/.test(b)) kind = "sepolicy-contexts";
    else if (b === "AndroidManifest.xml") kind = "android-manifest";
    else if (/\.xml$/.test(b)) kind = /<compatibility-matrix\b/.test(t) ? "vintf-matrix" : /<manifest\b[^>]*>/.test(t) && /<hal\b/.test(t) && !/xmlns:android=/.test(t) ? "vintf" : "xml";   /* a VINTF fragment by its content: AOSP names them <package>-service.<tag>.xml (vintf_fragments), and a broken root must still be checked as VINTF */
    else if (/\.aidl$/.test(b)) kind = "aidl";
    else if (/\.hal$/.test(b)) kind = "hidl";
    else if (/\.c$/.test(b)) kind = "c";
    else if (/\.(cc|cpp|cxx)$/.test(b)) kind = "cpp";
    else if (/\.(h|hh|hpp|hxx)$/.test(b)) kind = "header";
    else if (/\.java$/.test(b)) kind = "java";
    else if (/\.kts?$/.test(b) && !/\.gradle\.kts$/.test(b)) kind = "kotlin";
    else if (/\.gradle(\.kts)?$/.test(b)) kind = "gradle";
    else if (/\.(sh|bash)$/.test(b) || /^#!\s*\/(usr\/)?bin\/(env\s+)?(ba|da|z)?sh\b/.test(t)) kind = "shell";
    else if (/\.py$/.test(b)) kind = "python";
    else if (/\.json$/.test(b)) kind = "json";
    else if (/\.ya?ml$/.test(b)) kind = "yaml";
    else if (/\.(patch|diff)$/.test(b)) kind = "patch";
    var area = "other";
    if (/^(dts|dtsi|dtso)$/.test(kind)) area = "device-tree";
    else if (/^(kconfig|config-fragment|kbuild)$/.test(kind) || KERNEL_DIRS.test(p)) area = "kernel";
    else if (/^(sepolicy-te|sepolicy-contexts)$/.test(kind) || /(^|\/)sepolicy\//.test(p)) area = "security";
    else if (/^(vintf|vintf-matrix|hidl)$/.test(kind) || /^(vendor|hardware)\//.test(p) || /(^|\/)(hal|hidl|aidl)\//.test(p) || (kind === "aidl" && /android\/hardware\//.test(p))) area = "vendor";
    else if (kind === "product-mk" || /^device\//.test(p)) area = "rom";
    else if (/^frameworks\//.test(p) || /^packages\//.test(p) || kind === "android-manifest" || ((kind === "java" || kind === "kotlin" || kind === "aidl") && /^[^\S\n]*(package|import)[^\S\n]+android\./m.test(t))) area = "framework";
    else if (/^(c|cpp|header)$/.test(kind)) area = "native";
    else if (/^(android-bp|android-mk|makefile|gradle)$/.test(kind)) area = "build";
    return { path: p, kind: kind, name: KINDS[kind] || kind, area: area };
  }

  /* ---------------------------------------------------------------- 2. domain helpers and routing */
  /* verified: the checks of this helper that tests/androidengtest.js and labtest part 6 run (a helper with none says so) */
  var HELPERS = [
    { id: "framework", name: "Android Framework", areas: ["framework"], kinds: ["java", "kotlin", "aidl", "android-manifest"], checks: ["lexical", "xml", "manifest"], tools: ["javac"], ask: "framework service lifecycle API",
      limits: "No android.jar or framework tree here: javac checks plain Java only; framework code needs the platform's classpath (an AOSP tree) to compile." },
    { id: "kernel", name: "Kernel", areas: ["kernel"], kinds: ["kconfig", "config-fragment", "kbuild", "c", "header"], checks: ["kconfig", "config-fragment", "kbuild"], tools: ["make", "clang"], ask: "kernel config driver build error",
      limits: "A kernel build needs the kernel tree and its toolchain in the workspace; without them only the static checks run." },
    { id: "vendor", name: "Vendor", areas: ["vendor"], kinds: ["vintf", "vintf-matrix", "init-rc", "android-bp", "android-mk", "hidl", "aidl"], checks: ["vintf", "init-rc", "android-bp"], tools: ["xmllint"], ask: "vendor hal service manifest",
      limits: "assemble_vintf and checkvintf need an AOSP build; here the manifest is checked for form and against the .rc and Android.bp in the task." },
    { id: "devicetree", name: "Device Tree", areas: ["device-tree"], kinds: ["dts", "dtsi", "dtso"], checks: ["dts"], tools: ["dtc", "cpp"], ask: "device tree dts node property phandle",
      limits: "dtc proves the source compiles; it does not prove the hardware description is right for a board." },
    { id: "build", name: "Build and Toolchain", areas: ["build"], kinds: ["android-bp", "android-mk", "product-mk", "makefile", "kbuild", "gradle"], checks: ["android-bp", "android-mk"], tools: ["make", "ninja", "clang"], ask: "soong blueprint make ninja linker build",
      limits: "Soong (m) needs a full AOSP checkout and far more memory than a phone has; Android.bp and Android.mk get the Lab's parser and cross-file checks." },
    { id: "hal-native", name: "HAL and Native", areas: ["native", "vendor"], kinds: ["c", "cpp", "header", "aidl", "hidl"], checks: ["lexical"], tools: ["clang"], ask: "hal native jni c++ library",
      limits: "clang -fsyntax-only checks one file with the headers in the task; Android's libraries (libbinder, libutils) are not here." },
    { id: "rom", name: "ROM and Product Integration", areas: ["rom"], kinds: ["product-mk", "android-mk", "android-bp", "init-rc"], checks: ["android-mk", "init-rc"], tools: [], ask: "product device packages integration",
      limits: "Product integration is checked as text and across files; nothing is built into an image here." },
    { id: "diagnostics", name: "Diagnostics", areas: [], kinds: [], checks: ["classify-run"], tools: [], ask: "build error crash boot failure log",
      limits: "Reads build and test output; a device log is read only when it is given." },
    { id: "compat", name: "Compatibility", areas: [], kinds: ["android-bp", "android-manifest", "vintf", "vintf-matrix", "gradle"], checks: ["android-bp", "vintf"], tools: [], ask: "api level abi version compatibility",
      limits: "Reads the declared versions (sdk_version, min_sdk_version, VINTF versions); no ABI dump is compared." },
    { id: "security", name: "Security and Policy", areas: ["security"], kinds: ["sepolicy-te", "sepolicy-contexts", "init-rc"], checks: ["sepolicy-te", "sepolicy-contexts"], tools: [], ask: "selinux sepolicy neverallow domain permission",
      limits: "checkpolicy needs the whole policy (platform plus vendor, after m4); here statements, declarations, labels and neverallows within the task are checked." },
    { id: "integration", name: "Integration", areas: [], kinds: [], checks: ["integrate"], tools: [], ask: "integration dependency wiring",
      limits: "Checks only the files in the task; a reference to a file outside it is reported as unknown, not as wrong." },
    { id: "testing", name: "Testing and Regression", areas: [], kinds: [], checks: ["plan", "classify-run"], tools: [], ask: "test regression",
      limits: "Selects and runs only the checks whose tools are present; a skipped check is listed with its reason." }
  ];
  /* Parallel's helper switch (prm.suite): null when unknown (no Core), else true or false */
  function helperSwitch() {
    try { var B = W.MeridianBus, e = B && typeof B.read === "function" ? B.read("prm.suite") : null, h = e && e.data && e.data.helpers; return h && typeof h.parallel === "boolean" ? h.parallel : null; } catch (x) { return null; }
  }
  function route(files, task) {
    files = files || []; task = task || {};
    var picked = {}, why = {};
    function pick(id, reason) { if (!picked[id]) { picked[id] = true; why[id] = []; } if (why[id].indexOf(reason) < 0) why[id].push(reason); }
    var kinds = {}, areas = {};
    files.forEach(function (f) { var c = classify(f.path, f.text); kinds[c.kind] = 1; areas[c.area] = 1; });
    files.forEach(function (f) {
      var c = classify(f.path, f.text);
      HELPERS.forEach(function (h) {
        if (h.areas.indexOf(c.area) >= 0) pick(h.id, "area " + c.area);
        /* a kind alone picks a helper only outside another helper's area (kernel C is the kernel helper's, not HAL's) */
        else if (h.kinds.indexOf(c.kind) >= 0 && (h.areas.length === 0 || c.area === "build" || c.area === "other") && h.id !== "rom") pick(h.id, "file kind " + c.kind);
      });
    });
    if (Object.keys(kinds).length > 1) pick("integration", "more than one kind of file");
    if (task.output || task.error) pick("diagnostics", "a run's output is given");
    if (task.build || task.test || task.output) pick("testing", "a build or test is asked for");
    if (kinds["init-rc"] && files.some(function (f) { return /\bseclabel\b|\buser\s+root\b/.test(str(f.text)); })) pick("security", "a service with seclabel or user root");
    var sw = helperSwitch();
    var out = HELPERS.filter(function (h) { return picked[h.id]; }).map(function (h) {
      return { id: h.id, name: h.name, why: why[h.id], checks: h.checks.slice(), tools: h.tools.slice(), ask: h.ask, limits: h.limits, off: sw === false };
    });
    return { ok: true, helpers: out, switch: sw, note: sw === false ? "Parallel's helper is off (tell Aurora: turn on the parallel helper): the Android helpers step aside. The checks and runs the owner asks for still work." : "" };
  }

  /* ---------------------------------------------------------------- 3. leases: one task edits a path at a time */
  function leases() { var l = readJson(LEASES, {}); var t = now(), out = {}; Object.keys(l).forEach(function (p) { if (l[p] && l[p].until > t) out[p] = l[p]; }); return out; }
  function claim(taskId, paths, ms) {
    var l = leases(), busy = [];
    (paths || []).forEach(function (p) { if (l[p] && l[p].task !== taskId) busy.push({ path: p, task: l[p].task, until: l[p].until }); });
    if (busy.length) return { ok: false, busy: busy, why: "Another task is editing " + busy.map(function (b) { return b.path; }).join(", ") + "." };
    var until = now() + Math.max(1000, Math.min(Number(ms) || LEASE_MS, 4 * LEASE_MS));
    (paths || []).forEach(function (p) { l[p] = { task: taskId, until: until }; });
    return writeJson(LEASES, l) ? { ok: true, until: until } : { ok: false, why: "The page cannot store the lease (no storage)." };
  }
  function release(taskId) { var l = leases(); Object.keys(l).forEach(function (p) { if (l[p].task === taskId) delete l[p]; }); writeJson(LEASES, l); return { ok: true }; }

  /* ---------------------------------------------------------------- 4. static checks, one per format */
  /* C-style comments out, line breaks kept (so every line number stays right); strings are left alone */
  function stripC(t, hash) {
    var s = str(t), out = "", i = 0, n = s.length, inStr = "", lineStart = true;
    while (i < n) {
      var c = s.charAt(i), d = s.charAt(i + 1);
      if (inStr) { out += c; if (c === "\\") { out += d; i += 2; continue; } if (c === inStr || c === "\n") inStr = ""; i++; continue; }
      if (c === "/" && d === "/") { while (i < n && s.charAt(i) !== "\n") i++; continue; }
      if (c === "/" && d === "*") { i += 2; while (i < n && !(s.charAt(i) === "*" && s.charAt(i + 1) === "/")) { if (s.charAt(i) === "\n") out += "\n"; i++; } i += 2; continue; }
      if (hash && c === "#" && lineStart) { while (i < n && s.charAt(i) !== "\n") i++; continue; }
      if (c === "\"") inStr = c;
      if (c === "\n") lineStart = true; else if (!/\s/.test(c)) lineStart = false;
      out += c; i++;
    }
    return out;
  }
  /* brackets, strings and comments for languages the Lab does not parse (C, C++, Java, Kotlin, AIDL, HIDL, Gradle):
     lexical only, never a compiler's verdict */
  function lexical(file, text, kind) {
    var s = str(text), stack = [], out = [], line = 1, i = 0, n = s.length, pair = { ")": "(", "]": "[", "}": "{" };
    var charQuote = kind !== "kotlin" && kind !== "gradle";
    while (i < n) {
      var c = s.charAt(i), d = s.charAt(i + 1);
      if (c === "\n") { line++; i++; continue; }
      if (c === "/" && d === "/") { while (i < n && s.charAt(i) !== "\n") i++; continue; }
      if (c === "/" && d === "*") { var open = line; i += 2; while (i < n && !(s.charAt(i) === "*" && s.charAt(i + 1) === "/")) { if (s.charAt(i) === "\n") line++; i++; } if (i >= n) { out.push(finding(file, open, "error", "lexical", "a /* comment is never closed")); break; } i += 2; continue; }
      if (c === "\"" && s.slice(i, i + 3) === "\"\"\"") { var o3 = line; i += 3; while (i < n && s.slice(i, i + 3) !== "\"\"\"") { if (s.charAt(i) === "\n") line++; i++; } if (i >= n) out.push(finding(file, o3, "error", "lexical", "a \"\"\" string is never closed")); i += 3; continue; }
      if (c === "\"" || (c === "'" && charQuote)) {
        var q0 = c, ol = line; i++;
        while (i < n && s.charAt(i) !== q0 && s.charAt(i) !== "\n") { if (s.charAt(i) === "\\") i++; i++; }
        if (i >= n || s.charAt(i) === "\n") { if (kind === "c" || kind === "cpp" || kind === "header") { /* a quote in a #include <...> or a macro: leave it */ } out.push(finding(file, ol, "error", "lexical", "a " + (q0 === "'" ? "character" : "string") + " literal is not closed on its line")); continue; }
        i++; continue;
      }
      if (c === "(" || c === "[" || c === "{") stack.push({ c: c, line: line });
      else if (c === ")" || c === "]" || c === "}") {
        var top = stack.pop();
        if (!top) out.push(finding(file, line, "error", "lexical", "'" + c + "' closes nothing"));
        else if (top.c !== pair[c]) out.push(finding(file, line, "error", "lexical", "'" + c + "' closes '" + top.c + "' opened on line " + top.line));
      }
      i++;
    }
    stack.forEach(function (t) { out.push(finding(file, t.line, "error", "lexical", "'" + t.c + "' opened here is never closed")); });
    return out;
  }

  /* --- device tree (dtc's grammar, the parts a source file uses) --- */
  var PREPROC = /^\s*#\s*(include|define|undef|if|ifdef|ifndef|elif|else|endif|error|warning|pragma)\b/;
  function dtsTokens(text) {
    var src = lines(text), toks = [], includes = [];
    var body = src.map(function (l) {
      var m = PREPROC.exec(l);
      if (m) { if (m[1] === "include") { var inc = /#\s*include\s*[<"]([^>"]+)[>"]/.exec(l); if (inc) includes.push({ path: inc[1], sys: /</.test(l) }); } return ""; }
      var m2 = /^\s*\/include\/\s*"([^"]+)"/.exec(l); if (m2) { includes.push({ path: m2[1], sys: false }); return ""; }
      return l;
    }).join("\n");
    var s = stripC(body, false), i = 0, n = s.length, line = 1;
    while (i < n) {
      var c = s.charAt(i);
      if (c === "\n") { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === "\"") { var st = line, j = i + 1; while (j < n && s.charAt(j) !== "\"") { if (s.charAt(j) === "\\") j++; if (s.charAt(j) === "\n") line++; j++; } toks.push({ t: "str", v: s.slice(i, j + 1), line: st, open: j >= n }); i = j + 1; continue; }
      if (c === "<" || c === "[") {
        var close = c === "<" ? ">" : "]", sl = line, k = i + 1; while (k < n && s.charAt(k) !== close && s.charAt(k) !== ";" && s.charAt(k) !== "{" && s.charAt(k) !== "}") { if (s.charAt(k) === "\n") line++; k++; }
        if (s.charAt(k) !== close) { toks.push({ t: "bad", v: c, line: sl, why: "'" + c + "' is not closed with '" + close + "'" }); i = k; continue; }
        toks.push({ t: c === "<" ? "cells" : "bytes", v: s.slice(i + 1, k), line: sl }); i = k + 1; continue;
      }
      if ("{};=,".indexOf(c) >= 0) { toks.push({ t: c, line: line }); i++; continue; }
      var w = i; while (w < n && !/[\s{};=,<>"\[\]]/.test(s.charAt(w))) w++;
      if (w === i) { toks.push({ t: "bad", v: c, line: line, why: "unexpected '" + c + "'" }); i++; continue; }
      toks.push({ t: "word", v: s.slice(i, w), line: line }); i = w;
    }
    return { toks: toks, includes: includes };
  }
  var NODE_NAME = /^[A-Za-z0-9,._+\-]+(@[A-Za-z0-9,._+\-]+)?$/, PROP_NAME = /^#?[A-Za-z0-9,._+?#\-]+$/;
  function parseDts(file, text, kind) {
    var tk = dtsTokens(text), T = tk.toks, out = [], labels = {}, refs = [], p = 0, top = { props: {} }, stack = [], sawV1 = false, plugin = false;
    function at(k) { return T[p + (k || 0)]; }
    function err(tok, msg, rule) { out.push(finding(file, tok ? tok.line : 0, "error", rule || "dts-syntax", msg)); }
    function refsIn(v, line) { var re = /&(\{[^}]*\}|[A-Za-z_][A-Za-z0-9_]*)/g, m; while ((m = re.exec(v))) if (m[1].charAt(0) !== "{") refs.push({ label: m[1], line: line }); }
    var bad = T.filter(function (x) { return x.t === "bad" || (x.t === "str" && x.open); });
    if (bad.length) { bad.forEach(function (x) { err(x, x.why || "a string is not closed"); }); return { findings: out, labels: labels, refs: refs, includes: tk.includes }; }
    while (p < T.length) {
      var t = at();
      if (t.t === "word" && /^\/(dts-v1|plugin)\/$/.test(t.v)) {
        if (t.v === "/dts-v1/") sawV1 = true; else plugin = true;
        if (!at(1) || at(1).t !== ";") { err(at(1) || t, "missing ';' after " + t.v); p++; continue; }
        p += 2; continue;
      }
      if (t.t === "word" && t.v === "/memreserve/") { var q2 = p + 1; while (T[q2] && T[q2].t !== ";") q2++; p = q2 + 1; continue; }
      if (t.t === "word" && /^\/(delete-node|delete-property|omit-if-no-ref)\/$/.test(t.v)) { if (!at(2) || at(2).t !== ";") err(at(2) || t, "missing ';' after " + t.v); p += 3; continue; }
      if (t.t === "}") {
        if (!stack.length) { err(t, "'}' closes no node"); p++; continue; }
        if (!at(1) || at(1).t !== ";") { err(at(1) || t, "missing ';' after '}'"); p++; } else p += 2;
        stack.pop(); continue;
      }
      /* labels, then a name */
      var labs = []; while (t && t.t === "word" && /^[A-Za-z_][A-Za-z0-9_]*:$/.test(t.v)) { labs.push(t.v.slice(0, -1)); p++; t = at(); }
      if (!t) { err(T[p - 1], "unexpected end of file after a label"); break; }
      if (t.t !== "word") { err(t, "syntax error: '" + (t.v || t.t) + "' where a node or property name belongs"); p++; continue; }
      var name = t.v, nx = at(1);
      if (nx && nx.t === "{") {
        var isRef = /^&/.test(name), isRoot = name === "/";
        if (stack.length === 0 && !isRoot && !isRef) err(t, "a node at the top level must be '/' or a '&label' reference (dtc: syntax error)");
        else if (!isRoot && !isRef && !NODE_NAME.test(name)) err(t, "'" + name + "' is not a valid node name");
        if (isRef) refsIn(name, t.line);
        labs.forEach(function (l) { if (labels[l] && labels[l].file === file && labels[l].line !== t.line) err(t, "label '" + l + "' is defined twice (also line " + labels[l].line + ")", "dts-duplicate-label"); labels[l] = { file: file, line: t.line }; });
        stack.push({ name: name, line: t.line, props: {}, kids: {} });
        p += 2; continue;
      }
      if (stack.length === 0) { err(t, "a property outside a node (dtc: syntax error)"); p++; continue; }
      if (!PROP_NAME.test(name) || /^&/.test(name)) { err(t, "'" + name + "' is not a valid property name"); }
      var node = stack[stack.length - 1];
      if (node.props[name] && !labs.length) err(t, "duplicate property '" + name + "' in node " + node.name + " (dtc: ERROR (duplicate_property_names))", "dts-duplicate-property");
      node.props[name] = t.line;
      labs.forEach(function (l) { labels[l] = { file: file, line: t.line }; });
      p++;
      if (at() && at().t === ";") { p++; continue; }
      if (!at() || at().t !== "=") { err(at() || t, "syntax error: expected '=' or ';' after property '" + name + "'"); continue; }
      p++;
      var expectValue = true;
      while (p < T.length) {
        var v = at();
        if (expectValue) {
          if (v.t === "str" || v.t === "cells" || v.t === "bytes" || (v.t === "word" && /^&/.test(v.v)) || (v.t === "word" && /^\/bits\/$/.test(v.v))) {
            if (v.t === "cells" || v.t === "word") refsIn(v.v, v.line);
            if (v.t === "word" && v.v === "/bits/") { p += 2; continue; }   /* /bits/ 8 <...> */
            p++; expectValue = false; continue;
          }
          if (v.t === "word" && /^[A-Za-z_][A-Za-z0-9_]*:$/.test(v.v)) { p++; continue; }   /* a label inside a value */
          err(v, "syntax error: a property value must be a string, <cells>, [bytes] or a &reference"); break;
        }
        if (v.t === ",") { p++; expectValue = true; continue; }
        if (v.t === ";") { p++; break; }
        err(v, "missing ';' after property '" + name + "' (dtc reports a syntax error here)"); break;
      }
    }
    stack.forEach(function (nd) { out.push(finding(file, nd.line, "error", "dts-syntax", "node '" + nd.name + "' is never closed")); });
    if (kind === "dts" && !sawV1 && !out.length) out.push(finding(file, 1, "error", "dts-version", "/dts-v1/; is missing (dtc treats the file as the old format and stops)"));
    if (kind === "dtso" && !plugin) out.push(finding(file, 1, "warn", "dts-overlay", "an overlay without /plugin/; is compiled as a full tree"));
    return { findings: out, labels: labels, refs: refs, includes: tk.includes };
  }

  /* --- Kconfig and config fragments --- */
  var KC_TOP = /^(config|menuconfig|choice|endchoice|menu|endmenu|if|endif|source|rsource|osource|orsource|comment|mainmenu)\b/;
  var KC_ATTR = /^(bool|tristate|string|hex|int|prompt|default|def_bool|def_tristate|def_string|def_int|def_hex|depends\s+on|select|imply|range|help|---help---|visible\s+if|option|modules|transitional|optional)\b/;
  function parseKconfig(file, text) {
    var L = lines(text), out = [], syms = {}, stack = [], cur = null, inHelp = false, helpIndent = -1, sources = [], selects = [];
    function ind(l) { var m = /^[\t ]*/.exec(l)[0]; return m.replace(/\t/g, "        ").length; }
    for (var i = 0; i < L.length; i++) {
      var raw = L[i], ln = i + 1;
      while (/\\$/.test(raw) && i + 1 < L.length) { raw = raw.slice(0, -1) + " " + L[++i]; }
      var l = raw.replace(/(^|\s)#.*$/, "").trim();
      if (inHelp) { if (!raw.trim()) continue; if (ind(raw) > helpIndent || helpIndent < 0) { if (helpIndent < 0) helpIndent = ind(raw) - 1; continue; } inHelp = false; }
      if (!l) continue;
      var m;
      if ((m = /^(config|menuconfig)\s+([A-Za-z0-9_]+)\s*$/.exec(l))) {
        cur = { name: m[2], line: ln, type: "" }; if (!syms[m[2]]) syms[m[2]] = cur; else if (!syms[m[2]].type) syms[m[2]] = cur; continue;
      }
      if (/^(config|menuconfig)\b/.test(l)) { out.push(finding(file, ln, "error", "kconfig-syntax", "a config line needs one symbol name (letters, digits, _)")); continue; }
      if ((m = /^(menu|choice|if)\b/.exec(l))) { stack.push({ k: m[1], line: ln }); cur = m[1] === "choice" ? { name: "", line: ln, type: "" } : null; continue; }
      if ((m = /^end(menu|choice|if)\b/.exec(l))) {
        var top = stack.pop();
        if (!top) out.push(finding(file, ln, "error", "kconfig-syntax", "'" + l + "' closes nothing"));
        else if (top.k !== m[1]) out.push(finding(file, ln, "error", "kconfig-syntax", "'" + l + "' closes '" + top.k + "' opened on line " + top.line));
        cur = null; continue;
      }
      if ((m = /^(o?r?source)\s+"([^"]+)"/.exec(l))) { sources.push(m[2]); continue; }
      if (KC_TOP.test(l)) { cur = null; continue; }
      if (/^(depends\s+on|select|imply|default|range|visible\s+if|def_bool|def_tristate)\s*$/.test(l)) { out.push(finding(file, ln, "error", "kconfig-syntax", "'" + l + "' needs a symbol or an expression")); continue; }
      if (KC_ATTR.test(l)) {
        if (!cur && !/^(depends\s+on|visible\s+if|prompt|default|bool|tristate|optional)/.test(l)) { out.push(finding(file, ln, "error", "kconfig-syntax", "'" + l.split(/\s+/)[0] + "' outside a config entry")); continue; }
        if ((m = /^(bool|tristate|string|hex|int)\b/.exec(l)) && cur) cur.type = m[1];
        if ((m = /^def_(bool|tristate|string|int|hex)\b/.exec(l)) && cur) cur.type = m[1];
        if ((m = /^(select|imply)\s+([A-Za-z0-9_]+)/.exec(l))) selects.push({ sym: m[2], line: ln, by: cur && cur.name });
        if (/^(help|---help---)$/.test(l)) { inHelp = true; helpIndent = -1; }
        continue;
      }
      out.push(finding(file, ln, "error", "kconfig-syntax", "unknown Kconfig keyword '" + l.split(/\s+/)[0] + "'"));
    }
    stack.forEach(function (s) { out.push(finding(file, s.line, "error", "kconfig-syntax", "'" + s.k + "' is never closed")); });
    Object.keys(syms).forEach(function (k) { if (!syms[k].type) out.push(finding(file, syms[k].line, "warn", "kconfig-type", "config " + k + " has no type (Kconfig: 'config symbol defined without type')")); });
    return { findings: out, symbols: syms, selects: selects, sources: sources };
  }
  function parseFragment(file, text) {
    var out = [], set = {};
    lines(text).forEach(function (l, i) {
      var ln = i + 1, s = l.trim(), m;
      if (!s) return;
      if ((m = /^# (CONFIG_[A-Za-z0-9_]+) is not set$/.exec(s))) { note(m[1], "n", ln); return; }
      if (/^#/.test(s)) return;
      if ((m = /^(CONFIG_[A-Za-z0-9_]+)=(y|m|n|"(?:[^"\\]|\\.)*"|-?[0-9]+|0x[0-9A-Fa-f]+)$/.exec(s))) { note(m[1], m[2], ln); return; }
      if (/^CONFIG_[A-Za-z0-9_]+=/.test(s)) out.push(finding(file, ln, "error", "config-value", "the value of " + s.split("=")[0] + " is not y, m, n, a number, 0x hex or a \"quoted string\""));
      else out.push(finding(file, ln, "error", "config-syntax", "a line must be CONFIG_NAME=value or '# CONFIG_NAME is not set'"));
    });
    function note(sym, v, ln) {
      if (set[sym] && set[sym].v !== v) out.push(finding(file, ln, "warn", "config-redefined", sym + " was " + set[sym].v + " on line " + set[sym].line + " (merge_config.sh: 'Value of " + sym + " is redefined'); the last one wins"));
      else if (set[sym]) out.push(finding(file, ln, "warn", "config-repeated", sym + " is set twice to the same value"));
      set[sym] = { v: v, line: ln };
    }
    return { findings: out, values: set };
  }
  function parseKbuild(file, text) {
    var out = [], conds = [];
    lines(text).forEach(function (l, i) {
      var s = l.replace(/(^|\s)#.*$/, "").trim(), m;
      if ((m = /^(ifeq|ifneq|ifdef|ifndef)\b/.exec(s))) conds.push(i + 1);
      else if (/^endif\b/.test(s)) { if (!conds.pop()) out.push(finding(file, i + 1, "error", "make-syntax", "endif without if")); }
      if (/^obj-\$\(CONFIG_[A-Za-z0-9_]+\)\s*\+=\s*$/.test(s)) out.push(finding(file, i + 1, "warn", "kbuild-empty", "an obj- line adds nothing"));
    });
    conds.forEach(function (ln) { out.push(finding(file, ln, "error", "make-syntax", "this if is never closed with endif")); });
    if (/\\\s*$/.test(str(text).replace(/\n+$/, ""))) out.push(finding(file, lines(text).length, "error", "make-syntax", "the file ends with a line continuation"));
    return { findings: out };
  }

  /* --- Android.bp: Blueprint's grammar (github.com/google/blueprint parser.go): assignments, modules, maps, lists,
     strings (Go "..." and `raw`), integers, booleans, variables, '+' and select() --- */
  var BP_NONAME = { package: 1, soong_namespace: 1, soong_config_module_type_import: 1, build: 1 };
  function bpLex(text) {
    var s = str(text), toks = [], i = 0, n = s.length, line = 1, col = 1, bad = null;
    function adv(k) { for (var j = 0; j < k; j++) { if (s.charAt(i) === "\n") { line++; col = 1; } else col++; i++; } }
    while (i < n && !bad) {
      var c = s.charAt(i), d = s.charAt(i + 1);
      if (c === "\n" || /\s/.test(c)) { adv(1); continue; }
      if (c === "/" && d === "/") { while (i < n && s.charAt(i) !== "\n") adv(1); continue; }
      if (c === "/" && d === "*") { var l0 = line; adv(2); while (i < n && !(s.charAt(i) === "*" && s.charAt(i + 1) === "/")) adv(1); if (i >= n) bad = { line: l0, col: 1, msg: "comment not terminated" }; adv(2); continue; }
      var tl = line, tc = col;
      if (c === "\"") { var j = i + 1; while (j < n && s.charAt(j) !== "\"" && s.charAt(j) !== "\n") { if (s.charAt(j) === "\\") j++; j++; } if (s.charAt(j) !== "\"") { bad = { line: tl, col: tc, msg: "literal not terminated" }; break; } var raw = s.slice(i, j + 1); adv(j + 1 - i); var v; try { v = JSON.parse(raw); } catch (e) { v = raw.slice(1, -1); } toks.push({ t: "str", v: v, line: tl, col: tc }); continue; }
      if (c === "`") { var k = s.indexOf("`", i + 1); if (k < 0) { bad = { line: tl, col: tc, msg: "raw string not terminated" }; break; } var rv = s.slice(i + 1, k); adv(k + 1 - i); toks.push({ t: "str", v: rv, line: tl, col: tc }); continue; }
      if (/[0-9-]/.test(c) && /[0-9]/.test(c === "-" ? d : c)) { var m = /^-?[0-9]+/.exec(s.slice(i)); adv(m[0].length); toks.push({ t: "int", v: Number(m[0]), line: tl, col: tc }); continue; }
      if (/[A-Za-z_]/.test(c)) { var w = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i))[0]; adv(w.length); toks.push({ t: "id", v: w, line: tl, col: tc }); continue; }
      if (c === "+" && d === "=") { adv(2); toks.push({ t: "+=", line: tl, col: tc }); continue; }
      if ("{}[](),:=+".indexOf(c) >= 0) { adv(1); toks.push({ t: c, line: tl, col: tc }); continue; }
      bad = { line: tl, col: tc, msg: "illegal character '" + c + "'" };
    }
    return { toks: toks, bad: bad };
  }
  function parseBp(file, text) {
    var lx = bpLex(text), out = [], vars = {}, mods = [];
    if (lx.bad) { out.push(finding(file, lx.bad.line, "error", "bp-syntax", file + ":" + lx.bad.line + ":" + lx.bad.col + ": " + lx.bad.msg)); return { findings: out, modules: mods }; }
    var T = lx.toks, p = 0;
    function at() { return T[p]; }
    function fail(tok, msg) { var t = tok || T[T.length - 1] || { line: 1, col: 1 }; throw { bp: true, line: t.line, msg: file + ":" + t.line + ":" + t.col + ": " + msg }; }
    function expect(t, what) { var x = at(); if (!x || x.t !== t) fail(x, "expected " + (what || "\"" + t + "\"") + ", found " + (x ? (x.v != null ? "\"" + x.v + "\"" : "\"" + x.t + "\"") : "end of file")); p++; return x; }
    function value() {
      var x = at(); if (!x) fail(null, "expected a value, found end of file");
      var v;
      if (x.t === "str") { p++; v = { type: "string", v: x.v }; }
      else if (x.t === "int") { p++; v = { type: "int", v: x.v }; }
      else if (x.t === "id" && (x.v === "true" || x.v === "false")) { p++; v = { type: "bool", v: x.v === "true" }; }
      else if (x.t === "id" && x.v === "select" && T[p + 1] && T[p + 1].t === "(") { p++; var depth = 0; do { var y = at(); if (!y) fail(null, "select( is not closed"); if (y.t === "(") depth++; if (y.t === ")") depth--; p++; } while (depth > 0); v = { type: "select" }; }
      else if (x.t === "id") { p++; if (!vars.hasOwnProperty(x.v)) fail(x, "undefined variable " + x.v); v = clone(vars[x.v]); }
      else if (x.t === "[") { p++; var items = []; while (at() && at().t !== "]") { items.push(value()); if (at() && at().t === ",") p++; else break; } expect("]"); v = { type: "list", v: items }; }
      else if (x.t === "{") { p++; v = { type: "map", v: props("}") }; expect("}"); }
      else fail(x, "expected a value, found \"" + (x.v != null ? x.v : x.t) + "\"");
      if (at() && at().t === "+") { p++; var r = value(); if (v.type === "string" && r.type === "string") v = { type: "string", v: v.v + r.v }; else if (v.type === "list" && r.type === "list") v = { type: "list", v: v.v.concat(r.v) }; else if (v.type === "select" || r.type === "select") v = { type: "select" }; else fail(x, "cannot add " + v.type + " and " + r.type); }
      return v;
    }
    function props(end) {
      var m = {}, order = [];
      while (at() && at().t !== end) {
        var k = expect("id", "a property name");
        if (at() && (at().t === ":" || at().t === "=")) p++; else fail(at(), "expected \":\", found " + (at() ? "\"" + (at().v != null ? at().v : at().t) + "\"" : "end of file"));
        if (m.hasOwnProperty(k.v)) out.push(finding(file, k.line, "error", "bp-duplicate-property", file + ":" + k.line + ":" + k.col + ": property \"" + k.v + "\" already defined"));
        m[k.v] = value(); m[k.v].line = k.line; order.push(k.v);
        if (at() && at().t === ",") p++; else break;
      }
      return m;
    }
    try {
      while (p < T.length) {
        var id = expect("id", "a module type or a variable");
        var nx = at();
        if (nx && (nx.t === "=" || nx.t === "+=")) { p++; var v = value(); if (nx.t === "+=") { if (!vars[id.v]) fail(id, "modified non-existent variable \"" + id.v + "\" with +="); var o = vars[id.v]; vars[id.v] = o.type === "list" ? { type: "list", v: o.v.concat(v.v || []) } : { type: o.type, v: str(o.v) + str(v.v) }; } else { if (vars[id.v]) fail(id, "variable already set, previous assignment: " + vars[id.v].line); v.line = id.line; vars[id.v] = v; } continue; }
        if (nx && (nx.t === "{" || nx.t === "(")) { p++; var pr = props(nx.t === "{" ? "}" : ")"); expect(nx.t === "{" ? "}" : ")"); mods.push({ type: id.v, line: id.line, props: pr }); continue; }
        fail(nx, "expected \"=\" or \"+=\" or \"{\" or \"(\", found " + (nx ? "\"" + (nx.v != null ? nx.v : nx.t) + "\"" : "end of file"));
      }
    } catch (e) { if (!e || !e.bp) throw e; out.push(finding(file, e.line, "error", "bp-syntax", e.msg)); }
    mods.forEach(function (m) { if (!BP_NONAME[m.type] && !(m.props.name && m.props.name.type === "string" && m.props.name.v)) out.push(finding(file, m.line, "error", "bp-name", "module " + m.type + " has no name (Soong: 'module must have a name')")); });
    return { findings: out, modules: mods.map(function (m) { return { type: m.type, line: m.line, name: m.props.name && m.props.name.v || "", props: flatProps(m.props) }; }) };
  }
  function flatProps(pr) {
    var o = {};
    Object.keys(pr).forEach(function (k) { var v = pr[k]; o[k] = v.type === "list" ? v.v.map(function (x) { return x.v; }) : v.type === "map" ? flatProps(v.v) : v.v; });
    return o;
  }
  /* --- Android.mk and product makefiles --- */
  function parseMk(file, text, kind) {
    var L = lines(text), out = [], mods = [], block = null, conds = [], sawPath = false, joined = [];
    for (var i = 0; i < L.length; i++) { var start = i + 1, l = L[i]; while (/\\$/.test(l) && i + 1 < L.length) l = l.slice(0, -1) + " " + L[++i]; if (/\\$/.test(l) && i === L.length - 1) out.push(finding(file, start, "error", "make-syntax", "the file ends with a line continuation")); joined.push({ l: l, line: start }); }
    joined.forEach(function (j) {
      var s = j.l.replace(/(^|[^\\])#.*$/, "$1").trim(), m;
      if (!s) return;
      if (/^LOCAL_PATH\s*:?=\s*\$\(call my-dir\)/.test(s)) sawPath = true;
      if ((m = /^(ifeq|ifneq|ifdef|ifndef)\b/.exec(s))) { conds.push(j.line); return; }
      if (/^else\b/.test(s)) { if (!conds.length) out.push(finding(file, j.line, "error", "make-syntax", "else without if")); return; }
      if (/^endif\b/.test(s)) { if (!conds.pop()) out.push(finding(file, j.line, "error", "make-syntax", "endif without if")); return; }
      if (/^include\s+\$\(CLEAR_VARS\)/.test(s)) { if (block && !block.done) out.push(finding(file, j.line, "warn", "mk-unfinished", "the module started on line " + block.line + " is never built (no include $(BUILD_...))")); block = { line: j.line, name: "", done: false, vars: {} }; return; }
      if ((m = /^include\s+\$\((BUILD_[A-Z_]+|PREBUILT_[A-Z_]+)\)/.exec(s))) {
        if (!block) { out.push(finding(file, j.line, "error", "mk-module", "include $(" + m[1] + ") without include $(CLEAR_VARS) first")); return; }
        if (!block.name && m[1] !== "BUILD_MULTI_PREBUILT") out.push(finding(file, j.line, "error", "mk-module", "include $(" + m[1] + ") with no LOCAL_MODULE (or LOCAL_PACKAGE_NAME)"));
        block.done = true; block.build = m[1]; mods.push({ name: block.name, build: m[1], line: block.line, vars: block.vars }); return;
      }
      if ((m = /^(LOCAL_[A-Z0-9_]+)\s*(:=|\+=|\?=|=)\s*(.*)$/.exec(s))) {
        if (!block || block.done) { if (m[1] !== "LOCAL_PATH") out.push(finding(file, j.line, "warn", "mk-stray", m[1] + " is set outside a module (after the last include $(BUILD_...) and before include $(CLEAR_VARS))")); return; }
        if (m[1] === "LOCAL_MODULE" || m[1] === "LOCAL_PACKAGE_NAME") block.name = m[3].trim();
        block.vars[m[1]] = m[3].trim();
      }
    });
    conds.forEach(function (ln) { out.push(finding(file, ln, "error", "make-syntax", "this if is never closed with endif")); });
    if (block && !block.done) out.push(finding(file, block.line, "warn", "mk-unfinished", "the module started here is never built (no include $(BUILD_...))"));
    if (kind === "android-mk" && mods.length && !sawPath) out.push(finding(file, 1, "warn", "mk-path", "LOCAL_PATH := $(call my-dir) is missing"));
    return { findings: out, modules: mods };
  }

  /* --- init .rc (system/core/init/README.md: actions, services, imports; options and commands as of Android 15) --- */
  var RC_OPTS = "capabilities class console critical disabled enter_namespace file gentle_kill group interface ioprio keycodes memcg.limit_in_bytes memcg.limit_percent memcg.limit_property memcg.soft_limit_in_bytes memcg.swappiness namespace oneshot onrestart oom_score_adjust override priority reboot_on_failure restart_period rlimit seclabel setenv shutdown sigstop socket stdio_to_kmsg task_profiles timeout_period updatable user writepid".split(" ");
  var RC_CMDS = "bootchart chmod chown class_start class_stop class_reset class_restart class_start_post_data class_reset_post_data copy copy_per_line domainname enable exec exec_background exec_start export hostname ifup insmod interface_start interface_stop interface_restart load_exports load_persist_props load_system_props loglevel mark_post_data mkdir mount mount_all perform_apex_config restart restorecon restorecon_recursive rm rmdir readahead setprop setrlimit start stop swapon_all symlink sysclktz trigger umount umount_all update_linker_config verity_update_state wait wait_for_prop write init_user0 installkey enter_default_mount_ns".split(" ");
  var RC_ARGS = { chmod: 2, chown: 2, copy: 2, copy_per_line: 2, domainname: 1, export: 2, hostname: 1, ifup: 1, insmod: 1, load_system_props: 0, loglevel: 1, mkdir: 1, mount: 3,
    restorecon: 1, restorecon_recursive: 1, rm: 1, rmdir: 1, setprop: 2, setrlimit: 3, symlink: 2, sysclktz: 1, trigger: 1, class_start: 1, class_stop: 1, class_reset: 1, class_restart: 1, write: 2, wait: 1, start: 1, stop: 1, restart: 1, enable: 1, exec_start: 1 };
  function parseRc(file, text) {
    var L = lines(text), out = [], services = [], actions = [], imports = [], sec = null;
    for (var i = 0; i < L.length; i++) {
      var start = i + 1, l = L[i]; while (/\\$/.test(l) && i + 1 < L.length) l = l.slice(0, -1) + " " + L[++i];
      var s = l.trim(); if (!s || /^#/.test(s)) continue;
      var w = s.split(/\s+/), m;
      if (w[0] === "service") {
        if (w.length < 3) { out.push(finding(file, start, "error", "rc-service", "service needs a name and a path: service <name> <path> [args]")); sec = null; continue; }
        if (!/^[A-Za-z0-9_.@:\-]+$/.test(w[1])) out.push(finding(file, start, "error", "rc-service", "'" + w[1] + "' is not a valid service name"));
        if (!/^\//.test(w[2])) out.push(finding(file, start, "error", "rc-service", "the service path must be absolute: " + w[2]));
        sec = { kind: "service", name: w[1], path: w[2], line: start, opts: {} }; services.push(sec); continue;
      }
      if (w[0] === "on") { if (w.length < 2) out.push(finding(file, start, "error", "rc-trigger", "on needs a trigger")); else checkTrigger(w.slice(1).join(" "), start); sec = { kind: "action", trigger: w.slice(1).join(" "), line: start }; actions.push(sec); continue; }
      if (w[0] === "import") { if (w.length !== 2) out.push(finding(file, start, "error", "rc-import", "import takes one path")); else imports.push(w[1]); sec = null; continue; }
      if (!sec) { out.push(finding(file, start, "error", "rc-syntax", "'" + w[0] + "' outside a service or an on section")); continue; }
      if (sec.kind === "service") {
        var opt = w[0];
        if (RC_OPTS.indexOf(opt) < 0) { out.push(finding(file, start, "error", "rc-option", "invalid service option '" + opt + "' (init: 'Invalid option')")); continue; }
        if (sec.opts[opt] && ["class", "user", "seclabel", "priority", "ioprio", "oom_score_adjust", "namespace", "console", "restart_period", "timeout_period", "task_profiles"].indexOf(opt) >= 0 && opt !== "class") out.push(finding(file, start, "warn", "rc-option", opt + " is set twice for service " + sec.name));
        sec.opts[opt] = sec.opts[opt] ? sec.opts[opt].concat([w.slice(1)]) : [w.slice(1)];
        if (opt === "seclabel" && !/^u:r:[A-Za-z0-9_]+:s0(:[A-Za-z0-9,.]+)*$/.test(w[1] || "")) out.push(finding(file, start, "error", "rc-seclabel", "seclabel must look like u:r:<domain>:s0"));
        if (opt === "socket" && (w.length < 4 || !/^(stream|dgram|seqpacket)$/.test(w[2]) || !/^[0-7]{3,4}$/.test(w[3]))) out.push(finding(file, start, "error", "rc-socket", "socket <name> <stream|dgram|seqpacket> <perm> [user [group [seclabel]]]"));
        if (opt === "interface" && !(w[1] === "aidl" ? /^[A-Za-z0-9_.]+\/[A-Za-z0-9_.\-]+(\/[A-Za-z0-9_.\-]+)*$/.test(w[2] || "")   /* the camera provider's instance is internal/0 */ : /^[A-Za-z0-9_.]+@[0-9]+\.[0-9]+::[A-Za-z0-9_]+$/.test(w[1] || "") && /^[A-Za-z0-9_.\-]+$/.test(w[2] || ""))) out.push(finding(file, start, "error", "rc-interface", "interface aidl <package.IName/instance> or interface <package@x.y::IName> <instance>"));
        if (opt === "onrestart" && RC_CMDS.indexOf(w[1] || "") < 0) out.push(finding(file, start, "warn", "rc-command", "onrestart '" + (w[1] || "") + "' is not an init command this check knows"));
        if ((opt === "user" || opt === "group") && !w[1]) out.push(finding(file, start, "error", "rc-option", opt + " needs a value"));
        if (opt === "class" && !w[1]) out.push(finding(file, start, "error", "rc-option", "class needs a name"));
        continue;
      }
      if (RC_CMDS.indexOf(w[0]) < 0) out.push(finding(file, start, "warn", "rc-command", "'" + w[0] + "' is not an init command this check knows (init would log 'Invalid keyword')"));
      if ((w[0] === "start" || w[0] === "stop" || w[0] === "restart" || w[0] === "enable") && !w[1]) out.push(finding(file, start, "error", "rc-command", w[0] + " needs a service name"));
      /* the fewest arguments each command takes (system/core/init/builtins.cpp's table); init refuses fewer */
      else if (RC_ARGS.hasOwnProperty(w[0]) && w.length - 1 < RC_ARGS[w[0]]) out.push(finding(file, start, "error", "rc-command", w[0] + " needs at least " + RC_ARGS[w[0]] + " argument(s), got " + (w.length - 1)));
    }
    function checkTrigger(tr, line) {
      tr.split("&&").forEach(function (part) {
        var t = part.trim();
        if (!t) { out.push(finding(file, line, "error", "rc-trigger", "an empty trigger around &&")); return; }
        if (/^property:/.test(t) && !/^property:[A-Za-z0-9_.\-]+=.+$/.test(t)) out.push(finding(file, line, "error", "rc-trigger", "a property trigger is property:<name>=<value>"));
        if (!/^property:/.test(t) && !/^[A-Za-z0-9_.\-]+$/.test(t)) out.push(finding(file, line, "error", "rc-trigger", "'" + t + "' is not a valid trigger"));
      });
    }
    var seen = {};
    services.forEach(function (sv) { if (seen[sv.name] && !sv.opts.override) out.push(finding(file, sv.line, "error", "rc-duplicate", "service " + sv.name + " is defined twice (also line " + seen[sv.name] + "; init ignores the second)")); seen[sv.name] = sv.line; });
    return { findings: out, services: services.map(function (s) { return { name: s.name, path: s.path, line: s.line, seclabel: s.opts.seclabel ? s.opts.seclabel[0][0] : "", user: s.opts.user ? s.opts.user[0][0] : "", interfaces: (s.opts["interface"] || []).map(function (x) { return x.join(" "); }), cls: s.opts["class"] ? s.opts["class"][0].join(" ") : "" }; }), actions: actions.length, imports: imports };
  }

  /* --- SELinux: type enforcement and contexts --- */
  var TE_RULES = /^(allow|auditallow|dontaudit|neverallow|allowxperm|auditallowxperm|dontauditxperm|neverallowxperm)$/;
  function teStatements(text) {
    var s = str(text).replace(/#[^\n]*/g, ""), st = [], cur = "", line = 1, curLine = 1, depthP = 0, depthB = 0, errs = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "\n") { line++; cur += " "; continue; }
      if (!cur.trim()) curLine = line;
      if (c === "(") depthP++; if (c === ")") { depthP--; if (depthP < 0) { errs.push({ line: line, msg: "')' closes nothing" }); depthP = 0; } }
      if (c === "{") depthB++; if (c === "}") { depthB--; if (depthB < 0) { errs.push({ line: line, msg: "'}' closes nothing" }); depthB = 0; } }
      cur += c;
      if (c === ";" && depthP === 0 && depthB === 0) { st.push({ text: cur.trim(), line: curLine }); cur = ""; }
      else if (c === ")" && depthP === 0 && depthB === 0 && /^[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(cur.trim())) { st.push({ text: cur.trim(), line: curLine, macro: true }); cur = ""; }
    }
    if (cur.trim()) errs.push({ line: curLine, msg: "a statement is not ended with ';' (or a macro's ')' is missing)" });
    if (depthP > 0 || depthB > 0) errs.push({ line: line, msg: "a '(' or '{' is never closed" });
    return { st: st, errs: errs };
  }
  function teSet(v) { v = str(v).trim(); if (/^\{/.test(v)) return v.replace(/[{}]/g, " ").trim().split(/\s+/).filter(Boolean); return [v]; }
  function parseTe(file, text) {
    var r = teStatements(text), out = [], types = {}, attrs = {}, allows = [], nevers = [], members = {};
    r.errs.forEach(function (e) { out.push(finding(file, e.line, "error", "te-syntax", e.msg)); });
    r.st.forEach(function (s) {
      if (s.macro) { var mm = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)$/.exec(s.text); if (mm && /^(type|init_daemon_domain|hal_server_domain|hal_client_domain|domain_auto_trans|net_domain|binder_use|binder_call|binder_service|add_service|add_hwservice|hal_attribute_service|get_prop|set_prop|r_dir_file|rw_dir_file)$/.test(mm[1])) { if (mm[1] === "init_daemon_domain") { var d0 = mm[2].trim(); types[d0] = types[d0] || { line: s.line, macro: true }; types[d0 + "_exec"] = types[d0 + "_exec"] || { line: s.line, macro: true, implied: true }; } } return; }
      var t = s.text.replace(/;$/, "").trim(), w = t.split(/\s+/), m;
      if (w[0] === "type") {
        m = /^type\s+([A-Za-z0-9_]+)\s*(?:alias\s+[A-Za-z0-9_{} ]+)?\s*(?:,\s*(.*))?$/.exec(t);
        if (!m) { out.push(finding(file, s.line, "error", "te-syntax", "type <name>[, attribute, ...];")); return; }
        if (types[m[1]] && !types[m[1]].implied) out.push(finding(file, s.line, "error", "te-duplicate", "type " + m[1] + " is declared twice (checkpolicy: 'duplicate declaration of type')"));
        var badAttr = (m[2] || "").split(",").map(function (x) { return x.trim(); }).filter(function (a) { return !/^[A-Za-z0-9_]+$/.test(a); })[0];
        if (badAttr != null) { out.push(finding(file, s.line, "error", "te-syntax", "'" + badAttr.slice(0, 60) + "' is not an attribute name: a ';' is missing after the type declaration")); return; }
        types[m[1]] = { line: s.line }; (m[2] || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (a) { (members[a] = members[a] || []).push(m[1]); }); return;
      }
      if (w[0] === "attribute") { if (!/^attribute\s+[A-Za-z0-9_]+$/.test(t)) out.push(finding(file, s.line, "error", "te-syntax", "attribute <name>;")); else attrs[w[1]] = s.line; return; }
      if (w[0] === "typeattribute") { m = /^typeattribute\s+([A-Za-z0-9_]+)\s+(.+)$/.exec(t); if (!m) out.push(finding(file, s.line, "error", "te-syntax", "typeattribute <type> <attribute>[, ...];")); else m[2].split(",").forEach(function (a) { (members[a.trim()] = members[a.trim()] || []).push(m[1]); }); return; }
      if (TE_RULES.test(w[0])) {
        m = /^(\w+)\s+(\{[^}]*\}|~?\{[^}]*\}|[A-Za-z0-9_~-]+)\s+(\{[^}]*\}|[A-Za-z0-9_~-]+|self)\s*:\s*(\{[^}]*\}|[A-Za-z0-9_]+)\s+(\{[^}]*\}|[A-Za-z0-9_*~]+|[A-Za-z0-9_]+\s+.+)$/.exec(t);
        if (!m) { out.push(finding(file, s.line, "error", "te-syntax", w[0] + " <source> <target>:<class> <permissions>;")); return; }
        var rule = { kind: m[1], src: teSet(m[2]), tgt: teSet(m[3]), cls: teSet(m[4]), perms: teSet(m[5]), line: s.line };
        if (/xperm$/.test(m[1])) rule.perms = [m[5]];
        (/^neverallow/.test(m[1]) ? nevers : allows).push(rule); return;
      }
      if (/^(type_transition|type_change|type_member|typealias|role|roletype|allowxperm|expandattribute|genfscon|portcon|class|common|permissive|bool|if)$/.test(w[0])) return;
      out.push(finding(file, s.line, "warn", "te-unknown", "'" + w[0] + "' is not a statement this check knows"));
    });
    return { findings: out, types: types, attrs: attrs, allows: allows, nevers: nevers, members: members };
  }
  function parseContexts(file, text) {
    var out = [], entries = [], b = base(file);
    lines(text).forEach(function (l, i) {
      var s = l.replace(/#.*$/, "").trim(); if (!s) return;
      var w = s.split(/\s+/), ctx = w[w.length - 1], ln = i + 1;
      if (/file_contexts/.test(b)) {
        if (w.length < 2 || w.length > 3) { out.push(finding(file, ln, "error", "contexts-syntax", "<path regex> [-type] <context>")); return; }
        if (w.length === 3 && !/^--$|^-[bcdpls-]$/.test(w[1])) out.push(finding(file, ln, "error", "contexts-syntax", "file type must be one of -- -b -c -d -p -l -s"));
        try { new RegExp("^" + w[0] + "$"); } catch (e) { out.push(finding(file, ln, "error", "contexts-regex", "the path is not a valid regular expression")); }
      } else if (w.length < 2) { out.push(finding(file, ln, "error", "contexts-syntax", "<name> <context>")); return; }
      if (ctx !== "<<none>>" && !/^u:object_r:[A-Za-z0-9_]+:s0(:[A-Za-z0-9,.]+)*$/.test(ctx)) { out.push(finding(file, ln, "error", "contexts-label", "the context must look like u:object_r:<type>:s0")); return; }
      entries.push({ key: w[0], type: ctx === "<<none>>" ? "" : ctx.split(":")[2], line: ln });
    });
    return { findings: out, entries: entries };
  }

  /* --- XML (well-formedness), VINTF and AndroidManifest --- */
  function parseXml(file, text) {
    var s = str(text), out = [], stack = [], root = null, nodes = [], line = 1, i = 0, n = s.length;
    function adv(to) { for (; i < to; i++) if (s.charAt(i) === "\n") line++; }
    function err(msg) { out.push(finding(file, line, "error", "xml", msg)); }
    while (i < n && !out.length) {
      var lt = s.indexOf("<", i);
      if (lt < 0) { adv(n); break; }
      var textPart = s.slice(i, lt); if (stack.length && stack[stack.length - 1]) stack[stack.length - 1].text += textPart;
      if (!stack.length && root && textPart.trim()) { adv(lt); err("text after the root element"); break; }
      adv(lt);
      if (s.slice(i, i + 4) === "<!--") { var e1 = s.indexOf("-->", i); if (e1 < 0) { err("a comment is never closed"); break; } adv(e1 + 3); continue; }
      if (s.slice(i, i + 9) === "<![CDATA[") { var e2 = s.indexOf("]]>", i); if (e2 < 0) { err("CDATA is never closed"); break; } adv(e2 + 3); continue; }
      if (s.slice(i, i + 2) === "<?" ) { var e3 = s.indexOf("?>", i); if (e3 < 0) { err("<? is never closed"); break; } adv(e3 + 2); continue; }
      if (s.slice(i, i + 2) === "<!") { var e4 = s.indexOf(">", i); if (e4 < 0) { err("<! is never closed"); break; } adv(e4 + 1); continue; }
      var gt = -1, qch = "", j;
      for (j = i + 1; j < n; j++) { var c = s.charAt(j); if (qch) { if (c === qch) qch = ""; continue; } if (c === "\"" || c === "'") qch = c; else if (c === ">") { gt = j; break; } else if (c === "<") break; }
      if (gt < 0) { err("a tag is never closed with '>'"); break; }
      var tag = s.slice(i + 1, gt), tagLine = line;
      if (/^\//.test(tag)) {
        var nm = tag.slice(1).trim(), top = stack.pop();
        if (!top) { err("</" + nm + "> closes nothing"); break; }
        if (top.name !== nm) { err("Opening and ending tag mismatch: " + top.name + " line " + top.line + " and " + nm); break; }
        adv(gt + 1); continue;
      }
      var self = /\/$/.test(tag); if (self) tag = tag.slice(0, -1);
      var m = /^([A-Za-z_][\w:.\-]*)([\s\S]*)$/.exec(tag);
      if (!m) { err("'<' is not followed by a tag name"); break; }
      var attrs = {}, rest = m[2], am, are = /(?:(?<!\s)\s+|(?<![\s\w:.\-]))([A-Za-z_][\w:.\-]*)\s*=\s*("([^"]*)"|'([^']*)')/g, consumed = "";
      while ((am = are.exec(rest))) { if (attrs.hasOwnProperty(am[1])) { err("attribute " + am[1] + " is given twice"); break; } attrs[am[1]] = am[3] != null ? am[3] : am[4]; consumed += am[0]; }
      if (rest.replace(are, "").trim()) { err("an attribute of <" + m[1] + "> has no quoted value"); break; }
      var node = { name: m[1], attrs: attrs, line: tagLine, kids: [], text: "", parent: stack.length ? stack[stack.length - 1] : null };
      if (node.parent) node.parent.kids.push(node); else if (root) { err("a second root element <" + m[1] + ">"); break; } else root = node;
      nodes.push(node);
      if (!self) stack.push(node);
      adv(gt + 1);
    }
    if (!out.length && stack.length) out.push(finding(file, stack[stack.length - 1].line, "error", "xml", "Premature end of data in tag " + stack[stack.length - 1].name + " line " + stack[stack.length - 1].line));
    if (!out.length && !root) out.push(finding(file, 1, "error", "xml", "no root element"));
    return { findings: out, root: root, nodes: nodes };
  }
  function kid(n, name) { return (n.kids || []).filter(function (k) { return k.name === name; }); }
  function txt(n) { return n ? str(n.text).trim() : ""; }
  function checkVintf(file, x, matrix) {
    var out = [], hals = [];
    if (!x.root) return { findings: out, hals: hals };
    var r = x.root;
    if (!matrix && r.name !== "manifest") { out.push(finding(file, r.line, "error", "vintf", "a VINTF manifest's root is <manifest>")); return { findings: out, hals: hals }; }
    if (matrix && r.name !== "compatibility-matrix") { out.push(finding(file, r.line, "error", "vintf", "a compatibility matrix's root is <compatibility-matrix>")); return { findings: out, hals: hals }; }
    if (!r.attrs.version) out.push(finding(file, r.line, "error", "vintf", "<" + r.name + "> needs version=\"...\""));
    if (!/^(device|framework)$/.test(r.attrs.type || "")) out.push(finding(file, r.line, "error", "vintf", "<" + r.name + "> needs type=\"device\" or type=\"framework\""));
    var seen = {};
    kid(r, "hal").forEach(function (h) {
      var fmt = h.attrs.format || "hidl", name = txt(kid(h, "name")[0]);
      if (!/^(hidl|aidl|native)$/.test(fmt)) out.push(finding(file, h.line, "error", "vintf", "hal format must be hidl, aidl or native"));
      if (!name) { out.push(finding(file, h.line, "error", "vintf", "a <hal> needs <name>")); return; }
      var inst = [];
      kid(h, "fqname").forEach(function (f) { inst.push(txt(f)); });
      kid(h, "interface").forEach(function (itf) { var iname = txt(kid(itf, "name")[0]); if (!iname) out.push(finding(file, itf.line, "error", "vintf", "<interface> needs <name>")); kid(itf, "instance").forEach(function (ins) { inst.push(iname + "/" + txt(ins)); }); if (!matrix && !kid(itf, "instance").length && !kid(itf, "regex-instance").length) out.push(finding(file, itf.line, "error", "vintf", "<interface> " + iname + " has no <instance>")); });
      if (!matrix && fmt === "hidl" && !kid(h, "transport").length) out.push(finding(file, h.line, "error", "vintf", "a HIDL hal in a manifest needs <transport> (hwbinder or passthrough)"));
      if (!matrix && fmt === "hidl" && kid(h, "transport").length && !/^(hwbinder|passthrough)$/.test(txt(kid(h, "transport")[0]))) out.push(finding(file, h.line, "error", "vintf", "transport must be hwbinder or passthrough"));
      if (!matrix && fmt === "aidl" && !inst.length) out.push(finding(file, h.line, "error", "vintf", "an AIDL hal " + name + " needs <fqname>IName/instance</fqname> or <interface> with <instance>"));
      if (fmt === "aidl" && kid(h, "version").length && !/^[0-9]+(-[0-9]+)?$/.test(txt(kid(h, "version")[0]))) out.push(finding(file, h.line, "error", "vintf", "an AIDL version is a whole number"));
      inst.forEach(function (i2) { var key = name + "::" + i2; if (seen[key]) out.push(finding(file, h.line, "error", "vintf", "hal " + key + " is declared twice")); seen[key] = 1; hals.push({ name: name, format: fmt, instance: i2, line: h.line }); });
      if (!inst.length) hals.push({ name: name, format: fmt, instance: "", line: h.line });
    });
    return { findings: out, hals: hals };
  }
  function checkManifest(file, x) {
    var out = [];
    if (!x.root) return { findings: out };
    if (x.root.name !== "manifest") { out.push(finding(file, x.root.line, "error", "manifest", "AndroidManifest.xml's root is <manifest>")); return { findings: out }; }
    if (x.root.attrs["xmlns:android"] !== "http://schemas.android.com/apk/res/android") out.push(finding(file, x.root.line, "error", "manifest", "xmlns:android=\"http://schemas.android.com/apk/res/android\" is missing"));
    x.nodes.forEach(function (n) {
      if (/^(activity|service|receiver|provider)$/.test(n.name) && kid(n, "intent-filter").length && !("android:exported" in n.attrs)) out.push(finding(file, n.line, "error", "manifest", "<" + n.name + "> with an intent-filter needs android:exported (required when targeting Android 12 or later)"));
      if (/^(activity|service|receiver|provider)$/.test(n.name) && !n.attrs["android:name"]) out.push(finding(file, n.line, "error", "manifest", "<" + n.name + "> needs android:name"));
    });
    return { findings: out };
  }
  function checkPatch(file, text) {
    var L = lines(text), out = [], i = 0, files = 0;
    while (i < L.length) {
      if (/^--- /.test(L[i]) && /^\+\+\+ /.test(L[i + 1] || "")) { files++; i += 2; continue; }
      var m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(L[i]);
      if (m) {
        var a = m[2] == null ? 1 : Number(m[2]), b = m[4] == null ? 1 : Number(m[4]), hl = i + 1; i++;
        while (i < L.length && (a > 0 || b > 0)) { var c = L[i].charAt(0); if (c === " " || L[i] === "") { a--; b--; } else if (c === "-") a--; else if (c === "+") b--; else if (c === "\\") { } else break; i++; }
        if (a !== 0 || b !== 0) out.push(finding(file, hl, "error", "patch", "the hunk's line counts do not match its lines"));
        continue;
      }
      i++;
    }
    if (!files) out.push(finding(file, 1, "error", "patch", "no '--- a/...' and '+++ b/...' file header"));
    return { findings: out };
  }

  /* --- one file and a set of files --- */
  var CHECKER = {
    dts: "dts", dtsi: "dts", dtso: "dts", kconfig: "kconfig", "config-fragment": "config-fragment", kbuild: "kbuild", "android-bp": "android-bp", "android-mk": "android-mk",
    "product-mk": "android-mk", makefile: "kbuild", "init-rc": "init-rc", "sepolicy-te": "sepolicy-te", "sepolicy-contexts": "sepolicy-contexts", vintf: "vintf", "vintf-matrix": "vintf",
    "android-manifest": "manifest", xml: "xml", aidl: "lexical", hidl: "lexical", c: "lexical", cpp: "lexical", header: "lexical", java: "lexical", kotlin: "lexical", gradle: "lexical",
    json: "json", patch: "patch", shell: "none", python: "none", yaml: "yaml", text: "none"
  };
  function checkOne(f) {
    var c = classify(f.path, f.text), r, out = { path: c.path, kind: c.kind, area: c.area, checker: CHECKER[c.kind] || "none", findings: [], facts: {} };
    switch (out.checker) {
      case "dts": r = parseDts(c.path, f.text, c.kind); out.facts = { labels: r.labels, refs: r.refs, includes: r.includes }; break;
      case "kconfig": r = parseKconfig(c.path, f.text); out.facts = { symbols: Object.keys(r.symbols).reduce(function (o, k) { o[k] = r.symbols[k].type; return o; }, {}), selects: r.selects, sources: r.sources }; break;
      case "config-fragment": r = parseFragment(c.path, f.text); out.facts = { values: r.values }; break;
      case "kbuild": r = parseKbuild(c.path, f.text); break;
      case "android-bp": r = parseBp(c.path, f.text); out.facts = { modules: r.modules }; break;
      case "android-mk": r = parseMk(c.path, f.text, c.kind); out.facts = { modules: r.modules }; break;
      case "init-rc": r = parseRc(c.path, f.text); out.facts = { services: r.services, imports: r.imports }; break;
      case "sepolicy-te": r = parseTe(c.path, f.text); out.facts = { types: Object.keys(r.types), attrs: Object.keys(r.attrs), allows: r.allows, nevers: r.nevers, members: r.members }; break;
      case "sepolicy-contexts": r = parseContexts(c.path, f.text); out.facts = { entries: r.entries }; break;
      case "vintf": var x = parseXml(c.path, f.text); r = x.findings.length ? x : checkVintf(c.path, x, c.kind === "vintf-matrix"); out.facts = { hals: r.hals || [] }; break;
      case "manifest": var x2 = parseXml(c.path, f.text); r = x2.findings.length ? x2 : checkManifest(c.path, x2); break;
      case "xml": r = parseXml(c.path, f.text); break;
      case "json": try { JSON.parse(str(f.text)); r = { findings: [] }; } catch (e) { r = { findings: [finding(c.path, 0, "error", "json", "not valid JSON: " + e.message)] }; } break;
      case "yaml": r = { findings: [] }; lines(f.text).forEach(function (l, i) { if (/^\t/.test(l)) r.findings.push(finding(c.path, i + 1, "error", "yaml", "YAML does not allow a tab for indentation")); }); break;
      case "patch": r = checkPatch(c.path, f.text); break;
      case "lexical": r = { findings: lexical(c.path, f.text, c.kind) }; break;
      default: r = { findings: [] }; out.note = "No static check of its own here; the real tool's check is in the plan (sh -n, python3 -m py_compile)."; break;
    }
    out.findings = r.findings;
    out.errors = out.findings.filter(function (x) { return x.level === "error"; }).length;
    out.warnings = out.findings.length - out.errors;
    out.depth = out.checker === "lexical" ? "lexical (brackets, strings, comments): not a compiler" : out.checker === "none" ? "none" : "format and structure (the Lab's own parser, not the real tool)";
    return out;
  }
  function filesOk(files) {
    if (!Array.isArray(files) || !files.length) return "No files.";
    if (files.length > MAX_FILES) return "At most " + MAX_FILES + " files a task.";
    var bad = files.filter(function (f) { return !f || !pathOk(f.path) || typeof f.text !== "string"; })[0];
    if (bad) return "A file needs a relative path without '..' and its text: " + str(bad && bad.path).slice(0, 80);
    var size = files.reduce(function (n, f) { return n + f.text.length; }, 0);
    if (size > MAX_TASK_BYTES) return "The files are " + size + " characters; a task takes up to " + MAX_TASK_BYTES + ".";
    var seen = {}, dup = files.filter(function (f) { var d = seen[f.path]; seen[f.path] = 1; return d; })[0];
    if (dup) return "The same path twice: " + dup.path;
    return "";
  }
  function check(files) {
    var why = filesOk(files); if (why) return { ok: false, why: why };
    var each = files.map(checkOne), cross = integrateFrom(files, each);
    var all = [].concat.apply([], each.map(function (e) { return e.findings; })).concat(cross);
    var errors = all.filter(function (x) { return x.level === "error"; }).length;
    return { ok: true, status: errors ? "FAIL" : "PASS", errors: errors, warnings: all.length - errors, files: each, cross: cross,
      note: "Static checks by Android Lab's own parsers. A PASS here is STATIC_CHECKED at most: the real tools run through Repro." };
  }
  function integrate(files) { var why = filesOk(files); if (why) return { ok: false, why: why }; return { ok: true, findings: integrateFrom(files, files.map(checkOne)) }; }

  /* --- across files --- */
  function integrateFrom(files, each) {
    var out = [], byPath = {}; each.forEach(function (e) { byPath[e.path] = e; });
    var kinds = function (k) { return each.filter(function (e) { return e.kind === k || (Array.isArray(k) && k.indexOf(e.kind) >= 0); }); };
    /* device tree: labels across the files a .dts includes */
    var dts = kinds(["dts", "dtsi", "dtso"]);
    dts.filter(function (e) { return e.kind !== "dtsi"; }).forEach(function (e) {
      var labels = {}, unresolved = [], seen = {};
      (function walk(entry) {
        if (!entry || seen[entry.path]) return; seen[entry.path] = 1;
        Object.keys(entry.facts.labels || {}).forEach(function (l) { labels[l] = 1; });
        (entry.facts.includes || []).forEach(function (inc) {
          var cand = [join(dir(entry.path), inc.path), norm(inc.path)].concat(dts.map(function (d) { return d.path; }).filter(function (p) { return p.slice(-inc.path.length - 1) === "/" + inc.path; }));
          var hit = cand.filter(function (p) { return byPath[p]; })[0];
          if (hit) walk(byPath[hit]); else if (!/^dt-bindings\//.test(inc.path)) unresolved.push(inc.path);
        });
      })(e);
      (e.facts.refs || []).forEach(function (r) {
        if (labels[r.label]) return;
        out.push(finding(e.path, r.line, unresolved.length ? "warn" : "error", "dts-label", "&" + r.label + " is not defined" + (unresolved.length ? " in the files given (" + unresolved.join(", ") + " is not in the task)" : " in this file or its includes (dtc: 'Reference to non-existent node or label')")));
      });
      if (e.kind === "dtso") return;
    });
    /* kernel config: fragment symbols against the Kconfig files given */
    var kc = kinds("kconfig"), syms = {};
    kc.forEach(function (e) { Object.keys(e.facts.symbols || {}).forEach(function (s) { syms[s] = e.facts.symbols[s]; }); });
    if (kc.length) {
      kinds("config-fragment").forEach(function (e) {
        Object.keys(e.facts.values || {}).forEach(function (k) {
          var s = k.replace(/^CONFIG_/, ""), v = e.facts.values[k];
          if (!syms.hasOwnProperty(s)) { out.push(finding(e.path, v.line, "warn", "config-unknown", k + " is not defined in the Kconfig files given (olddefconfig would drop it)")); return; }
          var ty = syms[s];
          if (ty === "bool" && v.v === "m") out.push(finding(e.path, v.line, "error", "config-type", k + " is a bool: it cannot be m"));
          if ((ty === "int" || ty === "hex") && !/^(-?[0-9]+|0x[0-9A-Fa-f]+|n)$/.test(v.v)) out.push(finding(e.path, v.line, "error", "config-type", k + " is " + ty + ": the value must be a number"));
          if (ty === "string" && !/^"/.test(v.v) && v.v !== "n") out.push(finding(e.path, v.line, "error", "config-type", k + " is a string: the value must be quoted"));
          if ((ty === "bool" || ty === "tristate") && /^"|^-?[0-9]/.test(v.v)) out.push(finding(e.path, v.line, "error", "config-type", k + " is " + ty + ": the value must be y" + (ty === "tristate" ? ", m" : "") + " or n"));
        });
      });
      kc.forEach(function (e) { (e.facts.selects || []).forEach(function (s) { if (!syms.hasOwnProperty(s.sym)) out.push(finding(e.path, s.line, "warn", "kconfig-select", "select " + s.sym + ": no such symbol in the Kconfig files given")); }); });
    }
    /* build modules, services, policy, VINTF */
    var bpMods = [], mkMods = [];
    kinds("android-bp").forEach(function (e) { (e.facts.modules || []).forEach(function (m) { bpMods.push({ m: m, file: e.path }); }); });
    kinds(["android-mk", "product-mk"]).forEach(function (e) { (e.facts.modules || []).forEach(function (m) { mkMods.push({ m: m, file: e.path }); }); });
    var names = {};
    bpMods.concat(mkMods).forEach(function (x) { var n = x.m.name; if (!n) return; if (names[n]) out.push(finding(x.file, x.m.line, "error", "module-duplicate", "module \"" + n + "\" is also defined in " + names[n] + " (Soong: 'module \"" + n + "\" already defined')")); else names[n] = x.file + ":" + x.m.line; });
    bpMods.forEach(function (x) {
      ["init_rc", "vintf_fragments"].forEach(function (prop) {
        (x.m.props[prop] || []).forEach(function (f) {
          if (typeof f !== "string" || /^:/.test(f)) return;
          var p = join(dir(x.file), f);
          if (!byPath[p]) out.push(finding(x.file, x.m.line, "warn", "bp-file", "module " + x.m.name + " names " + prop + " \"" + f + "\", which is not in the task (" + p + ")"));
        });
      });
    });
    var services = [], rcFiles = kinds("init-rc");
    rcFiles.forEach(function (e) { (e.facts.services || []).forEach(function (s) { services.push({ s: s, file: e.path }); }); });
    var svcSeen = {};
    services.forEach(function (x) { if (svcSeen[x.s.name] && svcSeen[x.s.name] !== x.file) out.push(finding(x.file, x.s.line, "error", "rc-duplicate", "service " + x.s.name + " is also defined in " + svcSeen[x.s.name])); svcSeen[x.s.name] = svcSeen[x.s.name] || x.file; });
    var haveBuild = bpMods.length + mkMods.length > 0;
    services.forEach(function (x) {
      var bin = base(x.s.path);
      if (haveBuild && /^\/(system|vendor|odm|product|system_ext)\/bin\//.test(x.s.path) && !names[bin]) out.push(finding(x.file, x.s.line, "warn", "rc-binary", "service " + x.s.name + " runs " + x.s.path + ", but no module named \"" + bin + "\" is in the task's Android.bp or Android.mk"));
    });
    var te = kinds("sepolicy-te"), types = {}, members = {}, allows = [], nevers = [];
    te.forEach(function (e) { (e.facts.types || []).forEach(function (t) { types[t] = e.path; }); (e.facts.attrs || []).forEach(function (a) { types[a] = e.path; }); Object.keys(e.facts.members || {}).forEach(function (a) { members[a] = (members[a] || []).concat(e.facts.members[a]); }); (e.facts.allows || []).forEach(function (r) { allows.push({ r: r, file: e.path }); }); (e.facts.nevers || []).forEach(function (r) { nevers.push({ r: r, file: e.path }); }); });
    if (te.length) {
      services.forEach(function (x) { var d = (/^u:r:([A-Za-z0-9_]+):/.exec(x.s.seclabel || "") || [])[1]; if (d && !types[d]) out.push(finding(x.file, x.s.line, "warn", "rc-domain", "seclabel domain " + d + " is not declared in the task's .te files")); });
      kinds("sepolicy-contexts").forEach(function (e) { (e.facts.entries || []).forEach(function (en) { if (en.type && !types[en.type]) out.push(finding(e.path, en.line, "warn", "contexts-type", "type " + en.type + " is not declared in the task's .te files")); }); });
      /* a neverallow the task's own allow breaks (names and the task's attributes; Android's own attributes are not known here) */
      function expand(list) { var o = {}; list.forEach(function (n) { o[n] = 1; (members[n] || []).forEach(function (m) { o[m] = 1; }); }); return o; }
      nevers.forEach(function (nv) {
        var ns = expand(nv.r.src.filter(function (x) { return !/^[~-]/.test(x); })), nt = expand(nv.r.tgt.filter(function (x) { return !/^[~-]/.test(x); })), nc = {}, np = {};
        nv.r.cls.forEach(function (c) { nc[c] = 1; }); nv.r.perms.forEach(function (pp) { np[pp] = 1; });
        allows.forEach(function (al) {
          if (al.r.kind !== "allow") return;
          var hitS = al.r.src.some(function (x) { return ns[x]; }), hitT = al.r.tgt.some(function (x) { return nt[x] || (x === "self" && al.r.src.some(function (y) { return nt[y]; })); });
          var hitC = al.r.cls.some(function (x) { return nc[x]; }), hitP = np["*"] || al.r.perms.some(function (x) { return np[x]; });
          if (hitS && hitT && hitC && hitP) out.push(finding(al.file, al.r.line, "error", "te-neverallow", "this allow breaks the neverallow at " + nv.file + ":" + nv.r.line + " (the build's neverallow check fails)"));
        });
      });
    }
    var hals = []; kinds(["vintf"]).forEach(function (e) { (e.facts.hals || []).forEach(function (h) { hals.push({ h: h, file: e.path }); }); });
    services.forEach(function (x) {
      (x.s.interfaces || []).forEach(function (itf) {
        var w = itf.split(/\s+/), name = w[0] === "aidl" ? w[1].split("/")[0] : w[0].split("::")[0].split("@")[0];
        if (kinds("vintf").length && !hals.some(function (h) { return name.indexOf(h.h.name) === 0; })) out.push(finding(x.file, x.s.line, "warn", "vintf-missing", "service " + x.s.name + " serves " + itf + ", but the task's VINTF manifest has no hal named like it"));
      });
    });
    hals.forEach(function (h) {
      if (!rcFiles.length || h.h.format === "native") return;
      var served = services.some(function (x) { return (x.s.interfaces || []).some(function (i) { return i.indexOf(h.h.name) >= 0; }); });
      if (!served) out.push(finding(h.file, h.h.line, "warn", "vintf-unserved", "hal " + h.h.name + " is declared, but no service in the task's .rc files has an interface line for it"));
    });
    var fc = kinds("sepolicy-contexts").filter(function (e) { return /file_contexts/.test(e.path); });
    if (fc.length) {
      services.forEach(function (x) {
        if (!/^\/(vendor|odm)\//.test(x.s.path)) return;
        var labelled = fc.some(function (e) { return (e.facts.entries || []).some(function (en) { try { return new RegExp("^" + en.key + "$").test(x.s.path); } catch (er) { return false; } }); });
        if (!labelled) out.push(finding(x.file, x.s.line, "warn", "rc-label", x.s.path + " has no file_contexts entry in the task: without an _exec label init cannot move the service into its domain"));
      });
    }
    return out;
  }

  /* ---------------------------------------------------------------- 5. what to run, and what cannot run here */
  /* level: STATIC (a real checker), BUILD (makes the artifact), TEST; runner: where it can run. env: { tools: {dtc:true...},
     kernelTree, aosp, androidJar } as the probe found them */
  function plan(files, env) {
    var why = filesOk(files); if (why) return { ok: false, why: why };
    env = env || {}; var tools = env.tools || {}, steps = [], skipped = [];
    function tool(name) { return tools[name] === true ? "present" : tools[name] === false ? "missing" : "unknown"; }
    function add(f, level, t, cmd, note) { steps.push({ path: f.path, level: level, tool: t, cmd: cmd, tool_state: tool(t), note: note || "" }); }
    function skip(f, what, reason) { skipped.push({ path: f.path, what: what, reason: reason }); }
    var dtsIncl = files.filter(function (f) { return /\.dtsi?$/.test(f.path); }).map(function (f) { return dir(f.path) || "."; });
    files.forEach(function (f) {
      var c = classify(f.path, f.text);
      switch (c.kind) {
        case "dts": case "dtso":
          var pre = /^[^\S\n]*#[^\S\n]*include\b/m.test(f.text), own = dir(f.path) || ".", dirs = dtsIncl.filter(function (d, i, a) { return a.indexOf(d) === i && d !== own; }).map(function (d) { return "-I " + q(d); }).join(" ");
          var dtcCmd = "dtc " + (c.kind === "dtso" ? "-@ " : "") + "-q -I dts -O dtb -o " + q(f.path + ".dtb") + " ";
          if (pre) add(f, "BUILD", "dtc", "cpp -nostdinc -undef -x assembler-with-cpp -I " + q(dir(f.path) || ".") + " " + dirs + " " + q(f.path) + " -o " + q(f.path + ".pp") + " && " + dtcCmd + q(f.path + ".pp"), "cpp runs the #include and #define lines first, as the kernel's build does");
          else add(f, "BUILD", "dtc", dtcCmd + q(f.path), "");
          break;
        case "dtsi": skip(f, "dtc", "a .dtsi is compiled through the .dts that includes it"); break;
        case "c": case "cpp":
          if (c.area === "kernel") { if (env.kernelTree) add(f, "BUILD", "make", "make ARCH=" + (env.arch || "arm64") + " LLVM=1 " + q(f.path.replace(/\.c$/, ".o")), "the kernel's own build for one object"); else skip(f, "kernel object build", "needs the kernel tree and its configured build in the workspace (none in this task)"); break; }
          add(f, "STATIC", c.kind === "c" ? "clang" : "clang++", (c.kind === "c" ? "clang -std=gnu11" : "clang++ -std=c++17") + " -fsyntax-only -Wall -I . " + q(f.path), "one file with the task's headers; Android's own libraries are not here");
          break;
        case "java":
          if (/^[^\S\n]*import[^\S\n]+android\./m.test(f.text) || c.area === "framework") { if (env.androidJar) add(f, "BUILD", "javac", "javac -classpath " + q(env.androidJar) + " -d .lab-classes " + q(f.path)); else skip(f, "javac", "imports android.*: needs android.jar (an Android SDK platform) or the framework tree on the classpath"); }
          else add(f, "BUILD", "javac", "javac -d .lab-classes " + q(f.path));
          break;
        case "kotlin": add(f, "BUILD", "kotlinc", "kotlinc " + q(f.path) + " -d .lab-classes", "Termux has a kotlin package; this box does not"); break;
        case "vintf": case "vintf-matrix": case "android-manifest": case "xml":
          add(f, "STATIC", "xmllint", "xmllint --noout " + q(f.path));
          if (c.kind === "vintf" || c.kind === "vintf-matrix") skip(f, "assemble_vintf / checkvintf", "needs an AOSP build (out/host/linux-x86/bin)");
          break;
        case "shell": add(f, "STATIC", "sh", "sh -n " + q(f.path)); break;
        case "python": add(f, "STATIC", "python3", "python3 -m py_compile " + q(f.path)); break;
        case "json": add(f, "STATIC", "python3", "python3 -m json.tool " + q(f.path) + " > /dev/null"); break;
        case "android-bp": case "android-mk": case "product-mk": skip(f, "Soong / Make (m)", env.aosp ? "an AOSP tree is present: run m <module> on a build host; a phone has neither the disk nor the memory" : "needs a full AOSP checkout and a build host (hundreds of GB, 32 GB or more of memory); the Lab's parser and cross-file checks ran instead"); break;
        case "sepolicy-te": case "sepolicy-contexts": skip(f, "checkpolicy / build_policy", "needs the whole policy (platform and vendor, after m4 macros) from an AOSP tree; the Lab's statement, label and neverallow checks ran instead"); break;
        case "init-rc": skip(f, "host_init_verifier", "comes with an AOSP build; the Lab's option, command and trigger checks ran instead"); break;
        case "kconfig": case "config-fragment":
          if (env.kernelTree) add(f, "BUILD", "make", "make ARCH=" + (env.arch || "arm64") + " O=.lab-out olddefconfig" + (c.kind === "config-fragment" ? " && scripts/kconfig/merge_config.sh -m -O .lab-out .lab-out/.config " + q(f.path) + " && make ARCH=" + (env.arch || "arm64") + " O=.lab-out olddefconfig" : ""), "the kernel's own Kconfig tools");
          else skip(f, "make olddefconfig / merge_config.sh", "needs the kernel tree in the workspace; the Lab's Kconfig checks ran instead");
          break;
        case "kbuild": if (!env.kernelTree) skip(f, "kbuild", "needs the kernel tree in the workspace"); break;
        case "gradle": skip(f, "gradle", "a Gradle build needs the project's wrapper and the Android SDK; give the whole project"); break;
        default: break;
      }
    });
    steps.forEach(function (s) { var b = blockedCmd(s.cmd); if (b) { s.blocked = b; } });
    return { ok: true, steps: steps, skipped: skipped, note: "Commands run only through Repro Lab (capture, then replay and recheck), in Termux on the phone or a shell on a host. Nothing here flashes or writes a partition." };
  }
  /* the Lab's block list (Android Lab's own when the page has it), plus the device actions this layer never runs */
  var DEVICE = /\b(fastboot|flash(all)?|heimdall|odin|dd\s+if=|mkfs|wipe|format\s+\/|blkdiscard|sgdisk|parted|fdisk|oem\s+unlock|flashing\s+unlock|setenforce|reboot\s+(bootloader|recovery|download|edl))\b|\/dev\/block\//i;
  function blockedCmd(cmd) {
    var s = str(cmd);
    if (DEVICE.test(s)) return "A device action (flash, wipe, partition, bootloader, SELinux mode) is not run by Android Lab.";
    try { var AL = W.MeridianAndroidLab; if (AL && AL.runners && typeof AL.runners.blocked === "function") { var b = AL.runners.blocked(s); if (b) return typeof b === "string" ? b : "On Android Lab's block list."; } } catch (e) { return "The block list could not be read: refused."; }
    if (/\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)(\s|$)/.test(s) || /\bsudo\b|\bsu\s/.test(s)) return "Refused: root or deleting the home folder.";
    return "";
  }

  /* ---------------------------------------------------------------- 6. one answer per run */
  /* run: { answered, exit, out, timedOut, cancelled, cmd }. Empty, cut-off, timed-out and disconnected runs are never PASS */
  var ERR_PATTERNS = [
    { tool: "dtc", re: /^(?:Error|Warning): ([^:\s]+):(\d+)\.(\d+)(?:-[\d.]+)? (.+)$/, level: function (m, l) { return /^Warning/.test(l) ? "warn" : "error"; }, f: 1, l: 2, c: 3, msg: 4 },
    { tool: "dtc", re: /^([^:\s]+):(\d+)\.(\d+)-[\d.]+: (ERROR|Warning) \(([\w-]+)\): (.+)$/, level: function (m) { return m[4] === "ERROR" ? "error" : "warn"; }, f: 1, l: 2, c: 3, msg: 6, rule: 5 },
    { tool: "clang/gcc", re: /^([^:\s][^:]*):(\d+):(\d+): (fatal error|error|warning): (.+)$/, level: function (m) { return /error/.test(m[4]) ? "error" : "warn"; }, f: 1, l: 2, c: 3, msg: 5 },
    { tool: "ld", re: /^(?:.*\bld(?:\.lld)?:? )?(?:error: )?(?:.*: )?(undefined reference to [`'][^`']+'|undefined symbol: \S+)/, level: function () { return "error"; }, msg: 1 },
    { tool: "javac", re: /^([^:\s][^:]*\.java):(\d+): (error|warning): (.+)$/, level: function (m) { return m[3]; }, f: 1, l: 2, msg: 4 },
    { tool: "kotlinc", re: /^(?:e|w): (?:file:\/\/)?([^:\s][^:]*\.kts?):(\d+):(\d+):? (.+)$/, level: function (m, l) { return /^e:/.test(l) ? "error" : "warn"; }, f: 1, l: 2, c: 3, msg: 4 },
    { tool: "blueprint", re: /^(?:error: )?([^:\s]*Android\.bp):(\d+):(\d+): (.+)$/, level: function () { return "error"; }, f: 1, l: 2, c: 3, msg: 4 },
    { tool: "xmllint", re: /^([^:\s]+):(\d+): (?:parser|namespace|validity) (?:error|warning) : (.+)$/, level: function (m, l) { return /warning/.test(l) ? "warn" : "error"; }, f: 1, l: 2, msg: 3 },
    { tool: "checkpolicy", re: /^(?:ERROR|Error) '(.+)' at token '.*' on line (\d+):?/, level: function () { return "error"; }, l: 2, msg: 1 },
    { tool: "python", re: /^\s*File "([^"]+)", line (\d+)/, level: function () { return "error"; }, f: 1, l: 2, msg: 0 },
    { tool: "sh", re: /^([^:\s]+): (?:line )?(\d+): (syntax error.*)$/, level: function () { return "error"; }, f: 1, l: 2, msg: 3 },
    { tool: "make", re: /^make(?:\[\d+\])?: \*\*\* (.+)$/, level: function () { return "error"; }, msg: 1 },
    { tool: "ninja", re: /^FAILED: (.+)$/, level: function () { return "error"; }, msg: 1 },
    { tool: "gradle", re: /^FAILURE: (Build failed.*)$/, level: function () { return "error"; }, msg: 1 }
  ];
  var ENV_FAIL = /(command not found|: not found$|No such file or directory.*\b(dtc|clang|javac|xmllint|kotlinc|make|cpp|python3)\b|cannot execute binary file|Permission denied$|No space left on device|Cannot allocate memory|Killed$|out of memory)/m;
  function classifyRun(run) {
    run = run || {};
    var out = mask(str(run.out));
    if (out === null) out = "";   /* no sanitizer: the output is not kept */
    var res = { status: "UNRESOLVED", cls: "", errors: [], signature: "", out: out.slice(-OUT_KEEP), kept: mask("") !== null };
    if (run.cancelled) { res.status = "CANCELLED"; res.cls = "cancelled"; res.why = "The owner stopped it."; return res; }
    if (!run.answered) { res.cls = "disconnected"; res.why = "The runner did not answer: no result."; return res; }
    if (run.timedOut || run.exit === 124 || run.exit === 137 && /timed? ?out|Killed/i.test(out)) { res.cls = "timeout"; res.why = "It ran out of time: no result."; return res; }
    if (run.exit == null || typeof run.exit !== "number") { res.cls = "incomplete"; res.why = "The run did not report an exit code: no result."; return res; }
    lines(out).forEach(function (l) {
      for (var i = 0; i < ERR_PATTERNS.length; i++) {
        var P = ERR_PATTERNS[i], m = P.re.exec(l);
        if (m) { res.errors.push({ tool: P.tool, file: P.f ? m[P.f] : "", line: P.l ? Number(m[P.l]) : 0, col: P.c ? Number(m[P.c]) : 0, level: P.level(m, l), rule: P.rule ? m[P.rule] : "", msg: str(P.msg ? m[P.msg] : l).slice(0, 240) }); break; }
      }
    });
    if (run.exit === 0) { res.status = "PASS"; res.cls = "ok"; res.why = "Exit 0" + (res.errors.length ? " (with " + res.errors.length + " warning line(s))" : "") + "."; return res; }
    if (run.exit === 126 || run.exit === 127 || ENV_FAIL.test(out) && !res.errors.some(function (e) { return e.level === "error" && e.file; })) {
      res.status = "INFRASTRUCTURE_ERROR"; res.cls = "environment"; res.why = "The environment failed (a missing tool, no memory or disk, a permission): this says nothing about the code."; return res;
    }
    res.status = "FAIL";
    var errsOnly = res.errors.filter(function (e) { return e.level === "error"; });
    var first = errsOnly.filter(function (e) { return ["make", "ninja", "gradle"].indexOf(e.tool) < 0; })[0] || errsOnly[0];   /* the tool's own error, not the build driver's summary */
    res.cls = first ? (first.tool === "ld" ? "link" : /config|Kconfig/.test(first.msg) ? "config" : /No such file|fatal error: .*\.h/.test(first.msg) ? "dependency" : "code") : "unknown";
    res.signature = signature(first ? first.tool + ": " + base(first.file) + ": " + first.msg : lines(out).filter(function (l) { return l.trim(); }).slice(-1)[0] || ("exit " + run.exit));
    res.why = first ? first.tool + " " + (first.file ? base(first.file) + ":" + first.line + ": " : "") + first.msg : "Exit " + run.exit + " with no error line this layer reads.";
    return res;
  }
  /* "the same failure" survives a new line number, path or address (as Repro's signature does) */
  function signature(t) { return str(t).replace(/0x[0-9a-f]+/gi, "<addr>").replace(/\b\d+\b/g, "<n>").replace(/\s+/g, " ").trim().slice(0, 200); }

  /* ---------------------------------------------------------------- 7. diff, patch, apply, reverse (Myers' O(ND) diff) */
  function diffLines(a, b) {
    var n = a.length, m = b.length, max = n + m, v = { 1: 0 }, trace = [];
    for (var d = 0; d <= max; d++) {
      trace.push(clone(v));
      for (var k = -d; k <= d; k += 2) {
        var x = (k === -d || (k !== d && v[k - 1] < v[k + 1])) ? v[k + 1] : v[k - 1] + 1, y = x - k;
        while (x < n && y < m && a[x] === b[y]) { x++; y++; }
        v[k] = x;
        if (x >= n && y >= m) return backtrack(trace, a, b, d);
      }
      if (d > 20000) break;
    }
    return null;
  }
  function backtrack(trace, a, b, dEnd) {
    var x = a.length, y = b.length, ops = [];
    for (var d = dEnd; d > 0; d--) {
      var v = trace[d], k = x - y, pk = (k === -d || (k !== d && v[k - 1] < v[k + 1])) ? k + 1 : k - 1, px = v[pk], py = px - pk;
      while (x > px && y > py) { ops.push({ op: " ", a: x - 1, b: y - 1 }); x--; y--; }
      if (x === px) ops.push({ op: "+", b: py }); else ops.push({ op: "-", a: px });
      x = px; y = py;
    }
    while (x > 0 && y > 0) { ops.push({ op: " ", a: x - 1, b: y - 1 }); x--; y--; }
    return ops.reverse();
  }
  /* a file as diff lines: a trailing newline ends the last line; a last line without one carries NOEOL (as diff's
     "\ No newline at end of file"), so the patches are the ones GNU diff and patch write and read */
  var NOEOL = "\u0000noeol";
  function dLines(t) {
    if (t == null) return [];
    t = str(t); if (t === "") return [];   /* a \r stays part of its line, as in GNU diff: line endings are never rewritten */
    var eol = t.charAt(t.length - 1) === "\n", L = (eol ? t.slice(0, -1) : t).split("\n");
    if (!eol) L[L.length - 1] += NOEOL;
    return L;
  }
  function dText(L) {
    if (!L.length) return "";
    var last = L[L.length - 1], noeol = last.slice(-NOEOL.length) === NOEOL;
    return L.slice(0, -1).concat([noeol ? last.slice(0, -NOEOL.length) : last]).join("\n") + (noeol ? "" : "\n");
  }
  function dEmit(prefix, l) { return l.slice(-NOEOL.length) === NOEOL ? [prefix + l.slice(0, -NOEOL.length), "\\ No newline at end of file"] : [prefix + l]; }
  function unified(path, before, after, ctx) {
    ctx = ctx == null ? 3 : ctx;
    var a = dLines(before), b = dLines(after);
    var ops = diffLines(a, b); if (!ops) return null;
    if (!ops.some(function (o) { return o.op !== " "; })) return "";
    var hunks = [], i = 0;
    while (i < ops.length) {
      if (ops[i].op === " ") { i++; continue; }
      var s = Math.max(0, i - ctx), e = i;
      while (e < ops.length) { if (ops[e].op !== " ") { e++; continue; } var run = 0; while (e + run < ops.length && ops[e + run].op === " ") run++; if (e + run >= ops.length || run > 2 * ctx) { e = Math.min(ops.length, e + ctx); break; } e += run; }
      hunks.push(ops.slice(s, e)); i = e;
    }
    var out = ["--- " + (before == null ? "/dev/null" : "a/" + path), "+++ " + (after == null ? "/dev/null" : "b/" + path)];
    hunks.forEach(function (h) {
      var aStart = null, bStart = null, aN = 0, bN = 0, body = [];
      h.forEach(function (o) {
        if (o.op === " ") { if (aStart == null) aStart = o.a; if (bStart == null) bStart = o.b; aN++; bN++; body = body.concat(dEmit(" ", a[o.a])); }
        else if (o.op === "-") { if (aStart == null) aStart = o.a; aN++; body = body.concat(dEmit("-", a[o.a])); }
        else { if (bStart == null) bStart = o.b; bN++; body = body.concat(dEmit("+", b[o.b])); }
      });
      if (aStart == null) aStart = 0; if (bStart == null) bStart = 0;
      out.push("@@ -" + (aN ? aStart + 1 : aStart) + "," + aN + " +" + (bN ? bStart + 1 : bStart) + "," + bN + " @@");
      out = out.concat(body);
    });
    return out.join("\n") + "\n";
  }
  function parsePatch(text) {
    var L = str(text).split("\n"), files = [], cur = null, i = 0;
    while (i < L.length) {
      var l = L[i];
      if (/^--- /.test(l) && /^\+\+\+ /.test(L[i + 1] || "")) {
        var from = l.slice(4).replace(/\t.*$/, "").trim(), to = L[i + 1].slice(4).replace(/\t.*$/, "").trim();
        cur = { from: from === "/dev/null" ? null : from.replace(/^a\//, ""), to: to === "/dev/null" ? null : to.replace(/^b\//, ""), hunks: [] }; files.push(cur); i += 2; continue;
      }
      var m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
      if (m && cur) {
        var h = { a: Number(m[1]), an: m[2] == null ? 1 : Number(m[2]), b: Number(m[3]), bn: m[4] == null ? 1 : Number(m[4]), lines: [] }, ra = h.an, rb = h.bn; i++;
        while (i < L.length && (ra > 0 || rb > 0)) { var c = L[i].charAt(0); if (c === " " || (L[i] === "" && i < L.length - 1)) { ra--; rb--; h.lines.push(" " + L[i].slice(1)); } else if (c === "-") { ra--; h.lines.push(L[i]); } else if (c === "+") { rb--; h.lines.push(L[i]); } else if (c === "\\") { if (h.lines.length) h.lines[h.lines.length - 1] += NOEOL; } else break; i++; }
        if (ra !== 0 || rb !== 0) return { ok: false, why: "A hunk's line counts do not match its lines." };
        if (/^\\/.test(L[i] || "")) { if (h.lines.length) h.lines[h.lines.length - 1] += NOEOL; i++; }
        cur.hunks.push(h); continue;
      }
      i++;
    }
    if (!files.length) return { ok: false, why: "No file in the patch." };
    return { ok: true, files: files };
  }
  /* exact context, no fuzz: a patch that does not fit is refused, never forced */
  function applyFile(text, fp) {
    var a = dLines(text), out = [], pos = 0;
    for (var i = 0; i < fp.hunks.length; i++) {
      var h = fp.hunks[i], start = h.an === 0 ? h.a : h.a - 1;
      if (start < pos) return { ok: false, why: "Hunks overlap." };
      while (pos < start) out.push(a[pos++]);
      for (var j = 0; j < h.lines.length; j++) {
        var c = h.lines[j].charAt(0), body = h.lines[j].slice(1);
        if (c === " " || c === "-") { if (a[pos] !== body) return { ok: false, why: "The file does not match the patch at line " + (pos + 1) + " (it changed since the diff was made)." }; if (c === " ") out.push(body); pos++; }
        else out.push(body);
      }
    }
    while (pos < a.length) out.push(a[pos++]);
    return { ok: true, text: dText(out) };
  }
  function reversePatch(text) {
    var p = parsePatch(text); if (!p.ok) return null;
    return p.files.map(function (f) {
      var head = ["--- " + (f.to == null ? "/dev/null" : "a/" + f.to), "+++ " + (f.from == null ? "/dev/null" : "b/" + f.from)];
      f.hunks.forEach(function (h) { head.push("@@ -" + h.b + "," + h.bn + " +" + h.a + "," + h.an + " @@"); h.lines.forEach(function (l) { var c = l.charAt(0); head = head.concat(dEmit(c === "-" ? "+" : c === "+" ? "-" : " ", l.slice(1))); }); });
      return head.join("\n");
    }).join("\n") + "\n";
  }
  /* what a patch touches, and whether it stays in the task's scope */
  var SENSITIVE = /(?:^|\/)(?:fstab[\w.-]*|BoardConfig[\w.-]*\.mk|partition[\w.-]*|ueventd[\w.-]*\.rc|init\.rc)$|\.(?:img|pem|key|jks|keystore|p12|pk8|x509)$|neverallow/;
  function scopeOf(patchText, scope, opts) {
    opts = opts || {};
    var p = parsePatch(patchText); if (!p.ok) return { ok: false, why: p.why };
    var touched = [], problems = [], sensitive = [], added = 0, removed = 0;
    p.files.forEach(function (f) {
      var path = f.to || f.from; touched.push(path);
      if (!pathOk(path)) problems.push(path + ": not an allowed path");
      else if (scope && scope.indexOf(path) < 0 && !(opts.newFiles && f.from == null && scope.some(function (s) { return dir(s) === dir(path); }))) problems.push(path + ": outside the task's scope");
      if (f.to == null) sensitive.push(path + ": deletes the file");
      if (SENSITIVE.test(path)) sensitive.push(path + ": a sensitive file (partitions, boot, keys or policy limits)");
      f.hunks.forEach(function (h) { h.lines.forEach(function (l) { if (l.charAt(0) === "+") added++; else if (l.charAt(0) === "-") removed++; }); });
    });
    if (added + removed > (opts.maxLines || 600)) problems.push((added + removed) + " changed lines: over the " + (opts.maxLines || 600) + " a review can follow; split the task");
    var sec = W.MeridianSecrets && typeof MeridianSecrets.scan === "function" ? MeridianSecrets.scan(patchText) : null;
    if (sec === null) problems.push("The secret sanitizer is not on this page: a patch is not accepted without it");
    else if (sec.length) problems.push("The patch holds a secret (" + sec.map(function (x) { return x.rule; }).join(", ") + "): remove it");
    return { ok: !problems.length, touched: touched, problems: problems, sensitive: sensitive, added: added, removed: removed, broad: sensitive.length > 0 };
  }

  /* ---------------------------------------------------------------- 8. engineering tasks */
  var STAGES = ["GENERATED", "REVIEWED", "STATIC_CHECKED", "HOST_TESTED", "BUILD_VERIFIED", "DEVICE_TESTED", "REGRESSION_VERIFIED"];
  function db() { var d = readJson(STORE, null); if (!d || d.schema !== 1) d = { schema: 1, tasks: {} }; return d; }
  function save(d) {
    var ids = Object.keys(d.tasks).sort(function (a, b) { return d.tasks[b].updated - d.tasks[a].updated; });
    ids.slice(MAX_TASKS).forEach(function (id) { delete d.tasks[id]; });
    return writeJson(STORE, d);
  }
  function rid(p) { return p + now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function revOf(files) { return sha256(Object.keys(files).sort().map(function (p) { return p + "\n" + sha256(files[p]); }).join("\n")).slice(0, 16); }
  function listFiles(t) { return Object.keys(t.files).sort().map(function (p) { return { path: p, text: t.files[p] }; }); }
  function event(t, kind, text) { t.events.push({ at: now(), kind: kind, text: str(mask(text) || "(not kept: no sanitizer)").slice(0, 300) }); if (t.events.length > 200) t.events = t.events.slice(-200); t.updated = now(); }
  function getTask(id) { var t = db().tasks[id]; return t || null; }
  function put(t) { var d = db(); d.tasks[t.id] = t; return save(d); }

  function create(o) {
    o = o || {};
    var files = o.files || [], why = filesOk(files); if (why) return { ok: false, why: why };
    if (mask("") === null) return { ok: false, why: "The secret sanitizer (meridian-secrets.js) is not on this page: a task is not started without it." };
    var held = files.filter(function (f) { var s = W.MeridianSecrets.scan(f.text); return s && s.length; });
    if (held.length && !o.allowMasked) return { ok: false, why: "These files hold a secret: " + held.map(function (f) { return f.path; }).join(", ") + ". Remove it, or start the task with the secrets masked." };
    var t = { schema: 1, id: rid("t"), title: str(mask(o.title || "Android task")).slice(0, 120), goal: str(mask(o.goal || "")).slice(0, 600), at: now(), updated: now(),
      project: { name: str(o.project || "").slice(0, 120), revision: str(o.revision || "").slice(0, 80), env: str(o.env || "").slice(0, 200) },
      scope: (o.scope && o.scope.length ? o.scope : files.map(function (f) { return f.path; })).filter(pathOk).slice(0, MAX_FILES),
      base: {}, files: {}, diffs: [], runs: [], checks: [], ladder: {}, device: [], loops: [], events: [], cards: [], helpers: [] };
    files.forEach(function (f) { var text = o.allowMasked ? mask(f.text) : f.text; t.base[f.path] = text; t.files[f.path] = text; });
    t.rev = revOf(t.files); t.baseRev = t.rev;
    t.helpers = route(listFiles(t), { build: true }).helpers.map(function (h) { return { id: h.id, why: h.why, off: h.off }; });
    event(t, "create", "Task with " + files.length + " file(s), scope " + t.scope.length + " path(s).");
    if (!put(t)) return { ok: false, why: "The page cannot store the task." };
    return { ok: true, task: view(t) };
  }
  function view(t) {
    var v = clone(t); delete v.base; v.files = Object.keys(t.files).sort().map(function (p) { var c = classify(p, t.files[p]); return { path: p, kind: c.kind, area: c.area, sha: sha256(t.files[p]), lines: lines(t.files[p]).length }; });
    v.stage = ladderOf(t); return v;
  }
  function list() { var d = db(); return Object.keys(d.tasks).map(function (k) { var t = d.tasks[k]; return { id: t.id, title: t.title, updated: t.updated, stage: ladderOf(t).top, files: Object.keys(t.files).length }; }).sort(function (a, b) { return b.updated - a.updated; }); }
  function remove(id) { var d = db(); if (!d.tasks[id]) return { ok: false, why: "No such task." }; delete d.tasks[id]; save(d); release(id); return { ok: true }; }

  /* the ladder: what holds for the files as they are now (rev). Each stage names its evidence; nothing here is Core trust */
  function ladderOf(t) {
    var held = {}, top = "", rows = STAGES.map(function (s) {
      var e = t.ladder[s], ok = !!(e && e.rev === t.rev);
      if (ok) { held[s] = true; top = s; }
      return { stage: s, held: ok, at: e ? e.at : 0, evidence: e ? e.evidence : "", stale: !!(e && e.rev !== t.rev) };
    });
    return { rev: t.rev, top: top || "NONE", stages: rows, note: "These are Android Lab's engineering stages for the files as they are now. Core's trust (UNVERIFIED to VERIFIED) is Core's alone; DEVICE_TESTED comes only from an imported device record." };
  }
  function mark(t, stage, evidence, extra) {
    var need = { REVIEWED: ["GENERATED"], STATIC_CHECKED: [], HOST_TESTED: ["STATIC_CHECKED"], BUILD_VERIFIED: ["STATIC_CHECKED"], DEVICE_TESTED: ["BUILD_VERIFIED"], REGRESSION_VERIFIED: ["BUILD_VERIFIED"] }[stage] || [];
    var lad = ladderOf(t), missing = need.filter(function (s) { return !lad.stages.filter(function (r) { return r.stage === s; })[0].held; });
    if (missing.length) return { ok: false, why: stage + " needs " + missing.join(" and ") + " first (for these files).", code: "PREREQUISITE" };
    t.ladder[stage] = Object.assign({ at: now(), rev: t.rev, evidence: str(evidence).slice(0, 300) }, extra || {});
    event(t, "stage", stage + ": " + evidence);
    return { ok: true };
  }

  /* static checks on the task's files as they are; STATIC_CHECKED only with no error */
  function checkTask(id) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var r = check(listFiles(t)); if (!r.ok) return r;
    var rec = { at: now(), rev: t.rev, status: r.status, errors: r.errors, warnings: r.warnings, findings: [].concat.apply([], r.files.map(function (f) { return f.findings; })).concat(r.cross).slice(0, 200) };
    t.checks.push(rec); if (t.checks.length > 30) t.checks = t.checks.slice(-30);
    if (r.status === "PASS") mark(t, "STATIC_CHECKED", "Android Lab's static checks: 0 errors, " + r.warnings + " warning(s), " + r.files.length + " file(s)");
    else event(t, "check", "Static checks: " + r.errors + " error(s).");
    put(t);
    return { ok: true, status: r.status, result: r, ladder: ladderOf(t) };
  }

  /* a change: from the Fixer (fix), or the owner's own edit; stored as a reviewable patch, never written until applied */
  function propose(id, changes, source, note) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var parts = [], paths = [];
    (changes || []).forEach(function (c) {
      var before = t.files.hasOwnProperty(c.path) ? t.files[c.path] : null, after = c.text == null ? null : str(c.text);
      if (before === after) return;
      var u = unified(c.path, before, after); if (u === null) return; if (u) { parts.push(u); paths.push(c.path); }
    });
    if (!parts.length) return { ok: false, why: "The change changes nothing.", code: "NO_CHANGE" };
    var patch = parts.join(""), sc = scopeOf(patch, t.scope, { newFiles: true });
    var d = { id: rid("d"), at: now(), source: str(source || "owner").slice(0, 40), note: str(mask(note || "")).slice(0, 400), patch: patch, fp: sha256(patch).slice(0, 16), paths: paths, baseRev: t.rev, scope: sc, status: sc.ok ? "GENERATED" : "REFUSED", approval: null };
    t.diffs.push(d); if (t.diffs.length > 40) t.diffs = t.diffs.slice(-40);
    if (sc.ok) { t.ladder.GENERATED = { at: now(), rev: "pending:" + d.id, evidence: "diff " + d.fp + " from " + d.source + " (not reviewed, not checked)" }; }
    event(t, "diff", "Diff " + d.fp + " from " + d.source + (sc.ok ? "" : " refused: " + sc.problems.join("; ")));
    put(t);
    return sc.ok ? { ok: true, diff: clone(d) } : { ok: false, why: sc.problems.join("; "), diff: clone(d), code: "SCOPE" };
  }
  function approve(id, diffId, o) {
    o = o || {};
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var d = t.diffs.filter(function (x) { return x.id === diffId; })[0]; if (!d) return { ok: false, why: "No such diff." };
    if (d.status !== "GENERATED") return { ok: false, why: "Only a new diff is approved (this one is " + d.status + ")." };
    if (d.scope.broad && !o.broad) return { ok: false, why: "This diff is broad or sensitive (" + d.scope.sensitive.join("; ") + "): approve it as broad, on purpose.", code: "BROAD" };
    if (o.fp && o.fp !== d.fp) return { ok: false, why: "The approval was for another version of the diff." };
    d.status = "REVIEWED"; d.approval = { at: now(), fp: d.fp, broad: !!o.broad, by: "owner" };
    event(t, "review", "Diff " + d.fp + " approved by the owner" + (o.broad ? " (broad)" : "") + ".");
    put(t);
    return { ok: true, diff: clone(d) };
  }
  function reject(id, diffId) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var d = t.diffs.filter(function (x) { return x.id === diffId; })[0]; if (!d || (d.status !== "GENERATED" && d.status !== "REVIEWED")) return { ok: false, why: "Nothing to reject." };
    d.status = "REJECTED"; event(t, "review", "Diff " + d.fp + " rejected."); put(t); return { ok: true };
  }
  function applyDiff(id, diffId) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var d = t.diffs.filter(function (x) { return x.id === diffId; })[0]; if (!d) return { ok: false, why: "No such diff." };
    if (d.status !== "REVIEWED") return { ok: false, why: "Approve the diff first: nothing is applied without the owner's review.", code: "NOT_REVIEWED" };
    var lease = claim(id, d.paths); if (!lease.ok) return lease;
    var p = parsePatch(d.patch); if (!p.ok) return { ok: false, why: p.why };
    var next = clone(t.files), applied = {};
    for (var i = 0; i < p.files.length; i++) {
      var f = p.files[i], path = f.to || f.from, r = applyFile(f.from == null ? null : next[f.from], f);
      if (!r.ok) { release(id); return { ok: false, why: path + ": " + r.why, code: "CONFLICT" }; }
      if (f.to == null) delete next[path]; else next[path] = r.text;
      applied[path] = f.to == null ? null : sha256(r.text);
    }
    var revBefore = t.rev;
    t.files = next; t.rev = revOf(t.files);
    d.status = "APPLIED"; d.applied = { at: now(), from: revBefore, to: t.rev, sha: applied };
    t.ladder.GENERATED = { at: now(), rev: t.rev, evidence: "diff " + d.fp + " from " + d.source };
    t.ladder.REVIEWED = { at: now(), rev: t.rev, evidence: "diff " + d.fp + " approved by the owner" + (d.approval && d.approval.broad ? " (broad)" : "") };
    event(t, "apply", "Diff " + d.fp + " applied to the Lab's copy (" + d.paths.join(", ") + "). Not yet checked or built.");
    put(t);
    var chk = checkTask(id);
    return { ok: true, diff: clone(d), rev: t.rev, check: chk.status, ladder: chk.ladder };
  }
  /* undo the Lab's last applied change, only where the file is still what the Lab left */
  function rollback(id) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var d = t.diffs.filter(function (x) { return x.status === "APPLIED" && x.source !== "owner"; }).slice(-1)[0]; if (!d) return { ok: false, why: "No change of the Lab's to undo (the owner's own edits are the owner's)." };
    var changed = Object.keys(d.applied.sha).filter(function (p) { var now2 = t.files.hasOwnProperty(p) ? sha256(t.files[p]) : null; return now2 !== d.applied.sha[p]; });
    if (changed.length) return { ok: false, why: "Changed since the Lab's change: " + changed.join(", ") + ". The owner's edit is kept; nothing was undone.", code: "USER_CHANGED" };
    var rev = reversePatch(d.patch), p = parsePatch(rev), next = clone(t.files);
    for (var i = 0; i < p.files.length; i++) { var f = p.files[i], path = f.to || f.from, r = applyFile(f.from == null ? null : next[f.from], f); if (!r.ok) return { ok: false, why: path + ": " + r.why }; if (f.to == null) delete next[path]; else next[path] = r.text; }
    t.files = next; t.rev = revOf(t.files); d.status = "ROLLED_BACK"; d.rolledBack = now();
    event(t, "rollback", "Diff " + d.fp + " undone in the Lab's copy.");
    release(id); put(t);
    return { ok: true, rev: t.rev };
  }
  /* the owner's own edit of a file (kept as a diff from the owner, already reviewed by them) */
  function edit(id, path, text) {
    var r = propose(id, [{ path: path, text: text }], "owner", "The owner's edit.");
    if (!r.ok) return r;
    var a = approve(id, r.diff.id, { broad: true }); if (!a.ok) return a;
    return applyDiff(id, r.diff.id);
  }
  /* hand the applied change to an Android Lab workspace on the phone (its own candidate, approve and apply flow) */
  function toWorkspace(id, sessionId) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var AL = W.MeridianAndroidLab; if (!AL || !AL.sandbox || !AL.sandbox.candidates) return { ok: false, why: "Android Lab is not loaded." };
    var patch = Object.keys(t.files).sort().map(function (p) { return unified(p, t.base.hasOwnProperty(p) ? t.base[p] : null, t.files[p]) || ""; }).join("");
    if (!patch) return { ok: false, why: "The Lab's copy is the same as the start: nothing to hand over." };
    var r = AL.sandbox.candidates.propose(sessionId, patch);
    if (r && r.ok) { event(t, "workspace", "Handed to workspace session " + sessionId + " as candidate " + r.candidate.id + " (Android Lab's approve and apply)."); put(t); }
    return r;
  }

  /* ---------------------------------------------------------------- 9. what the library knows (knowledge.find), read only */
  var STANDING = { proven: 5, VERIFIED: 5, verified: 4, OBSERVED: 4, SOURCE: 3, method: 2, learned: 1 };
  function knowledge(id, extra) {
    var t = getTask(id); if (!t) return Promise.resolve({ ok: false, why: "No such task." });
    var kinds = {}, areas = {};
    listFiles(t).forEach(function (f) { var c = classify(f.path, f.text); kinds[c.name] = 1; areas[c.area] = 1; });
    var last = t.runs.filter(function (r) { return r.status === "FAIL"; }).slice(-1)[0];
    var terms = Object.keys(areas).concat(Object.keys(kinds)).concat(t.helpers.map(function (h) { var H = HELPERS.filter(function (x) { return x.id === h.id; })[0]; return H ? H.ask : ""; }))
      .concat(last ? [last.signature] : []).concat(t.project.revision ? [t.project.revision] : []).concat(extra ? [extra] : []).join(" ");
    var q2 = mask(terms); if (q2 === null) return Promise.resolve({ ok: false, why: "No sanitizer: nothing is sent to Core.", cards: [] });
    /* room "small": the Fixer's model gets the text (fix below), and it is a small one */
    return W.MeridianEngines.ask("knowledge", "find", { q: q2.slice(0, 600), task: true, room: "small", app: "parallel", career: 3, proven: last ? { error: { text: str(mask(last.out)).slice(-1500), signature: str(mask(last.signature)) }, max: 2 } : null }, { from: "android-lab" }).then(function (r) {
      if (!r.output) return { ok: false, why: "The library gave no answer: " + r.why + ".", cards: [] };
      var rows = r.output.cards.map(function (x) { return { id: str(x.id).slice(0, 80), title: str(mask(x.title)).slice(0, 160), trust: str(x.status || x.from), from: x.from }; });
      rows.sort(function (a, b) { return (STANDING[b.trust] || 0) - (STANDING[a.trust] || 0); });
      var tt = getTask(id); if (tt) {
        tt.cards = rows.map(function (x) { return { id: x.id, trust: x.trust, from: x.from }; }); tt.known = str(mask(r.output.text));
        event(tt, "knowledge", rows.length + " card(s) from the library" + (rows[0] ? ", best: " + rows[0].trust : "") + "."); put(tt);
      }
      return { ok: true, cards: rows, note: "The library's cards with their own status, strongest first. A card is a recipe to adapt, not a proof for these files." };
    });
  }
  /* A build that passed twice after the Fixer's change is a result for the cards that change was made with: told once per card
     and problem. Measured in Repro on a host shell, so Core raises a card to OBSERVED at most. A build that fails says nothing about a card:
     the change may have used it wrongly, so nothing is told then. */
  function tellCards(t, problem) {
    var ids = [];
    t.diffs.forEach(function (d) { if (d.status === "APPLIED") (d.cards || []).forEach(function (c) { if (ids.indexOf(c) < 0) ids.push(c); }); });
    ids.forEach(function (c) {
      W.MeridianEngines.ask("knowledge", "outcome", { action: "card-proven:" + c, ctx: "android", reward: 1, card: c, scope: "measured", evidence: "Android Lab: the build passed twice in Repro problem " + problem + " after the Fixer's change made with this card" }, { from: "android-lab" });
      t.diffs.forEach(function (d) { if (d.cards) d.cards = d.cards.filter(function (x) { return x !== c; }); });
    });
    if (ids.length) event(t, "knowledge", ids.length + " card(s) credited with this build.");
    /* and the model that wrote the change: the route its answer came with, told once */
    t.diffs.forEach(function (d) { if (d.status !== "APPLIED" || !d.route) return; W.MeridianEngines.ask("models", "outcome", { route: d.route, pass: true, evidence: "Android Lab: the build passed twice with its change (Repro problem " + problem + ")" }, { from: "android-lab" }); d.route = null; });
  }

  /* ---------------------------------------------------------------- 10. the Fixer (Parallel's MeridianDiag.fixCase) */
  var FENCE = { c: "c", cpp: "cpp", header: "cpp", java: "java", kotlin: "kotlin", python: "python", shell: "bash", json: "json", dts: "dts", dtsi: "dts", dtso: "dts", "android-bp": "bp", "init-rc": "rc", "sepolicy-te": "te" };
  function fix(id, o) {
    o = o || {};
    var t = getTask(id); if (!t) return Promise.resolve({ ok: false, why: "No such task." });
    var fixer = o.fixer || (MeridianPage.need("diag") && typeof MeridianPage.need("diag").fixCase === "function" ? function (c, opt) { return MeridianPage.need("diag").fixCase(c, opt); } : null);
    if (!fixer) return Promise.resolve({ ok: false, why: "Parallel's Fixer (MeridianDiag.fixCase) is not on this page. No change was made.", code: "FIXER_MISSING" });
    var sw = helperSwitch(); if (sw === false && !o.owner) return Promise.resolve({ ok: false, why: "Parallel's helper is off (tell Aurora: turn on the parallel helper): the Fixer is not asked on its own. The owner can still ask it.", code: "HELPER_OFF" });
    var lastRun = t.runs.slice(-1)[0], lastCheck = t.checks.slice(-1)[0];
    var failure = lastRun && lastRun.status === "FAIL" ? lastRun : null, staticFail = lastCheck && lastCheck.rev === t.rev && lastCheck.status === "FAIL" ? lastCheck : null;
    if (!failure && !staticFail) return Promise.resolve({ ok: false, why: "There is no failure to repair yet: run the checks or a build first.", code: "NO_FAILURE" });
    var errText = failure ? (failure.why + "\n" + (failure.errors || []).slice(0, 8).map(function (e) { return (e.file ? e.file + ":" + e.line + ": " : "") + e.msg; }).join("\n") + "\n" + str(failure.out).slice(-1500))
      : staticFail.findings.filter(function (f) { return f.level === "error"; }).slice(0, 12).map(function (f) { return f.file + ":" + f.line + ": " + f.msg; }).join("\n");
    errText = mask(errText); if (errText === null) return Promise.resolve({ ok: false, why: "No sanitizer: nothing is sent to the Fixer." });
    var files = listFiles(t).filter(function (f) { return t.scope.indexOf(f.path) >= 0 || o.context; });
    var helpers = route(files, { output: true }).helpers, kinds = {};
    files.forEach(function (f) { kinds[classify(f.path, f.text).kind] = (kinds[classify(f.path, f.text).kind] || 0) + 1; });
    var main = Object.keys(kinds).sort(function (a, b) { return kinds[b] - kinds[a]; })[0];
    var goal = mask(("Android " + helpers.map(function (h) { return h.name; }).join(", ") + ". " + (t.goal || t.title) + ". Fix the error with the smallest change. Keep every other line as it is. "
      + "Constraints: " + helpers.map(function (h) { return h.limits; }).join(" ") ).slice(0, 1400));
    /* what the library said when the owner asked it (Ask the library), whole: a card's id alone tells a model nothing */
    var given = t.known ? t.cards.map(function (c) { return c.id; }).filter(Boolean) : [];
    /* a build that passes credits the recipes in the prompt; a competency is guidance, one build does not judge it */
    var credit = t.known ? t.cards.filter(function (c) { return c.id && c.from !== "career"; }).map(function (c) { return c.id; }) : [];
    if (goal && given.length) goal += "\nWhat the family's library knows about it (adapt, do not copy):\n" + t.known;
    var caseObj = { lang: FENCE[main] || main, files: files.map(function (f) { return { path: f.path, broken: f.text }; }), error: { text: errText, tool: failure ? "build" : "android-lab-check" }, goal: goal };
    event(t, "fix", "Fixer asked (" + (FENCE[main] || main) + ", " + files.length + " file(s), editable " + t.scope.length + ").");
    put(t);
    return Promise.resolve().then(function () { return fixer(caseObj, { candidates: 1, editable: t.scope.slice(), goal: goal }); }).then(function (res) {
      if (!res || !Array.isArray(res.files)) return { ok: false, why: "The Fixer gave no files back.", code: "FIXER_EMPTY" };
      var changes = res.files.filter(function (f) { return f && pathOk(f.path); }).map(function (f) { return { path: f.path, text: str(f.text) }; });
      var r = propose(id, changes, "fixer" + (res.model ? ":" + str(res.model).slice(0, 30) : ""), res.note || res.cause || "");
      var tt = r.ok && given.length ? getTask(id) : null;
      if (tt) { tt.diffs.forEach(function (d) { if (d.id !== r.diff.id) return; d.cards = credit; d.used = given; d.route = res.route || null; }); put(tt); }
      if (!r.ok && r.code === "NO_CHANGE") return { ok: false, why: "The Fixer changed nothing" + (res.note ? ": " + str(mask(res.note)).slice(0, 200) : "") + ".", code: "NO_CHANGE" };
      return r;
    }, function (e) { return { ok: false, why: "The Fixer failed: " + str(e && e.message || e).slice(0, 200), code: "FIXER_ERROR" }; });
  }

  /* ---------------------------------------------------------------- 11. builds and tests through Repro Lab */
  function reproOf(o) { return (o && o.repro) || MeridianPage.need("repro") || null; }
  var REPRO_STATE = { passing: "PASS", failing: "FAIL", "no-failure": "PASS", unresolved: "UNRESOLVED" };
  function build(id, o) {
    o = o || {};
    var t = getTask(id); if (!t) return Promise.resolve({ ok: false, why: "No such task." });
    var R = reproOf(o); if (!R || typeof R.capture !== "function") return Promise.resolve({ ok: false, status: "BLOCKED", why: "Repro Lab is not on this page: nothing was run.", code: "REPRO_MISSING" });
    var pl = plan(listFiles(t), o.env || t.env || {}); if (!pl.ok) return Promise.resolve(pl);
    var levels = o.levels || ["STATIC", "BUILD"], steps = pl.steps.filter(function (s) { return levels.indexOf(s.level) >= 0 && !s.blocked && s.tool_state !== "missing"; });
    if (!steps.length) return Promise.resolve({ ok: false, status: "BLOCKED", why: "No step can run: " + (pl.skipped.map(function (s) { return s.path + " (" + s.what + "): " + s.reason; }).join("; ") || "no runnable step for these files"), skipped: pl.skipped, code: "NOTHING_TO_RUN" });
    var lad = ladderOf(t); if (!lad.stages[2].held && !o.baseline) return Promise.resolve({ ok: false, status: "BLOCKED", why: "Run the static checks first (STATIC_CHECKED for these files); a build of files that fail them is not started.", code: "PREREQUISITE" });
    var cmds = steps.map(function (s) { return s.cmd; }), rev = t.rev, run = { id: rid("r"), at: now(), kind: o.baseline ? "baseline" : "build", rev: rev, cmds: cmds, levels: levels, steps: steps.map(function (s) { return { path: s.path, level: s.level, tool: s.tool }; }), skipped: pl.skipped, runner: "repro" };
    var capture = Promise.resolve().then(function () { return R.capture({ title: "Android Lab: " + t.title.slice(0, 80), files: listFiles(t), cmds: cmds, expect: o.baseline ? "fail" : "pass", secs: Math.min(1800, Math.max(10, Number(o.secs) || 300)), source: "android-lab" }); });
    var wait = Number(o.wait) || 0, timer = null;
    var watchdog = wait > 0 ? new Promise(function (res) { timer = setTimeout(function () { res({ __timeout: true }); }, wait); }) : null;
    return (watchdog ? Promise.race([capture, watchdog]) : capture).then(function (res) {
      if (timer) clearTimeout(timer);
      var tt = getTask(id) || t;
      if (res && res.__timeout) { Object.assign(run, { status: "UNRESOLVED", cls: "timeout", why: "No answer from Repro in " + wait + " ms: the page stopped waiting (Repro still records a run that finishes)." }); }
      else if (!res || !res.ok || !res.bundle) { Object.assign(run, { status: "UNRESOLVED", cls: "disconnected", why: "Repro did not capture: " + str(res && res.why || "no answer") }); }
      else {
        var b = res.bundle, obs = b.observed || b.last || {}, word = REPRO_STATE[b.status] || "UNRESOLVED";
        var cr = classifyRun({ answered: true, exit: typeof obs.code === "number" ? obs.code : null, out: obs.out || (b.failedAt && b.failedAt.out) || "" });
        run.problem = b.id; run.card = typeof R.cardId === "function" ? R.cardId(b) : "repro-" + b.id; run.repro = b.status; run.exit = obs.code;
        run.status = word === "UNRESOLVED" ? "UNRESOLVED" : cr.status === "INFRASTRUCTURE_ERROR" ? "INFRASTRUCTURE_ERROR" : o.baseline ? (b.status === "failing" ? "FAIL" : word) : word;
        run.cls = cr.cls; run.errors = cr.errors.slice(0, 40); run.signature = cr.signature; run.out = cr.out; run.why = run.status === "UNRESOLVED" ? "Repro: unresolved" : cr.why;
        if (b.env && b.env.tools) run.tools = b.env.tools;
      }
      tt.runs.push(run); if (tt.runs.length > 60) tt.runs = tt.runs.slice(-60);
      event(tt, "run", run.kind + " " + run.status + (run.problem ? " (Repro " + run.problem + ")" : "") + ": " + str(run.why).slice(0, 160));
      if (!o.baseline && run.status === "PASS" && tt.rev === rev) {
        var hasBuild = run.steps.some(function (s) { return s.level === "BUILD"; }), hasStatic = run.steps.some(function (s) { return s.level === "STATIC" || s.level === "TEST"; });
        if (hasStatic || hasBuild) mark(tt, "HOST_TESTED", "real tools passed in Repro problem " + run.problem + " (" + run.steps.map(function (s) { return s.tool; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(", ") + "), in Termux or a host shell: not on the device's system", { problem: run.problem });
      }
      put(tt);
      return { ok: run.status === "PASS", status: run.status, run: clone(run), ladder: ladderOf(tt) };
    }, function (e) {
      if (timer) clearTimeout(timer);
      var tt = getTask(id) || t; Object.assign(run, { status: "INFRASTRUCTURE_ERROR", cls: "error", why: "Repro failed: " + str(e && e.message || e).slice(0, 200) });
      tt.runs.push(run); event(tt, "run", run.kind + " INFRASTRUCTURE_ERROR"); put(tt);
      return { ok: false, status: run.status, run: clone(run) };
    });
  }
  /* BUILD_VERIFIED: a passing build (with a BUILD step) for these files, and Repro's replay of the same problem passes again */
  function verifyBuild(id, o) {
    o = o || {};
    var t = getTask(id); if (!t) return Promise.resolve({ ok: false, why: "No such task." });
    var R = reproOf(o); if (!R || typeof R.replay !== "function") return Promise.resolve({ ok: false, status: "BLOCKED", why: "Repro Lab is not on this page." });
    var run = t.runs.filter(function (r) { return r.rev === t.rev && r.kind === "build" && r.status === "PASS" && r.steps.some(function (s) { return s.level === "BUILD"; }); }).slice(-1)[0];
    if (!run) return Promise.resolve({ ok: false, status: "BLOCKED", why: "No passing build (dtc, javac, the kernel's make) for these files yet.", code: "PREREQUISITE" });
    return Promise.resolve().then(function () { return R.replay(run.problem); }).then(function (r) {
      var tt = getTask(id) || t, st = r && typeof R.stateOf === "function" ? R.stateOf(r.verdict) : "UNRESOLVED";
      var rec = { id: rid("r"), at: now(), kind: "replay", rev: tt.rev, problem: run.problem, card: run.card, status: st, why: "Repro replay: " + str(r && r.verdict || "no answer"), steps: run.steps, runner: "repro" };
      tt.runs.push(rec);
      var res = { ok: false, status: st, run: clone(rec) };
      if (st === "PASS" && tt.rev === run.rev) { var m = mark(tt, "BUILD_VERIFIED", "the build passed twice in Repro problem " + run.problem + " (capture and replay; card " + run.card + ")", { problem: run.problem, card: run.card }); res.ok = m.ok; if (!m.ok) res.why = m.why; else tellCards(tt, run.problem); }
      else event(tt, "verify", "Build not verified: replay was " + st + ".");
      put(tt); res.ladder = ladderOf(tt); return res;
    }, function (e) { return { ok: false, status: "INFRASTRUCTURE_ERROR", why: "Repro replay failed: " + str(e && e.message || e) }; });
  }
  /* REGRESSION_VERIFIED: every passing build of this revision rechecked by Repro, all PASS */
  function regression(id, o) {
    o = o || {};
    var t = getTask(id); if (!t) return Promise.resolve({ ok: false, why: "No such task." });
    var R = reproOf(o); if (!R || typeof R.recheck !== "function") return Promise.resolve({ ok: false, status: "BLOCKED", why: "Repro Lab is not on this page." });
    var probs = t.runs.filter(function (r) { return r.rev === t.rev && r.kind === "build" && r.status === "PASS" && r.problem; }).map(function (r) { return r.problem; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    if (!probs.length) return Promise.resolve({ ok: false, status: "BLOCKED", why: "No passing build to recheck.", code: "PREREQUISITE" });
    var results = [];
    return probs.reduce(function (p, pid) { return p.then(function () { return Promise.resolve(R.recheck(pid)).then(function (r) { results.push({ problem: pid, state: r && r.state ? r.state : r && r.ok === false ? "UNRESOLVED" : "UNRESOLVED", why: str(r && (r.why || r.verdict) || "") }); }, function (e) { results.push({ problem: pid, state: "UNRESOLVED", why: str(e && e.message || e) }); }); }); }, Promise.resolve()).then(function () {
      var tt = getTask(id) || t, all = results.every(function (r) { return r.state === "PASS"; });
      tt.runs.push({ id: rid("r"), at: now(), kind: "recheck", rev: tt.rev, status: all ? "PASS" : results.some(function (r) { return r.state === "FAIL"; }) ? "FAIL" : "UNRESOLVED", results: results, runner: "repro", steps: [] });
      var res = { ok: false, results: results };
      if (all) { var m = mark(tt, "REGRESSION_VERIFIED", "Repro rechecked " + results.length + " passing build(s) of these files: all PASS", {}); res.ok = m.ok; if (!m.ok) res.why = m.why; }
      else res.why = "Not every recheck passed: " + results.map(function (r) { return r.problem + " " + r.state; }).join(", ");
      put(tt); res.ladder = ladderOf(tt); return res;
    });
  }
  /* DEVICE_TESTED only from a record a device produced and the owner imported: never from Termux or a model */
  function importDevice(id, rec) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    rec = rec || {};
    var dev = rec.device || {};
    if (rec.source !== "device" || !dev.model || !dev.fingerprint || !rec.check || !str(rec.output).trim() || !/^(PASS|FAIL)$/.test(str(rec.result))) return { ok: false, why: "A device record needs source \"device\", device.model, device.fingerprint (ro.build.fingerprint), the check, its output and PASS or FAIL.", code: "EVIDENCE" };
    if (rec.rev && rec.rev !== t.rev) return { ok: false, why: "The record is for other files (revision " + rec.rev + ").", code: "STALE" };
    var out = mask(rec.output); if (out === null) return { ok: false, why: "No sanitizer: the record is not kept." };
    var r = { at: now(), rev: t.rev, device: { model: str(dev.model).slice(0, 80), fingerprint: str(mask(dev.fingerprint)).slice(0, 200) }, check: str(mask(rec.check)).slice(0, 200), result: rec.result, output: out.slice(-OUT_KEEP), imported: true };
    t.device.push(r);
    if (rec.result !== "PASS") { event(t, "device", "Device record imported: FAIL."); put(t); return { ok: true, held: false, record: r }; }
    var m = mark(t, "DEVICE_TESTED", "imported device record: " + r.device.model + ", " + r.check + " PASS (Android Lab did not run it)");
    put(t);
    return m.ok ? { ok: true, held: true, record: r, ladder: ladderOf(t) } : m;
  }

  /* ---------------------------------------------------------------- 12. the bounded repair loop */
  /* deps: approve(diff) -> Promise<true | {broad:true} | false> (the owner's tap; without it the loop stops and waits),
     fixer, repro, env. Stops on PASS, on no progress (the same failure twice after a change), on an environment failure,
     on UNRESOLVED, on the owner's stop, or at max attempts (default 3, never over 5) */
  var stops = {};
  function stop(id) { stops[id] = true; return { ok: true, why: "The loop stops before its next step. A Repro run already started finishes and is recorded." }; }
  function loop(id, o) {
    o = o || {};
    var max = Math.max(1, Math.min(LOOP_MAX, Math.floor(Number(o.max) || LOOP_DEFAULT))), attempts = [], prevSig = "", sameSig = 0;
    stops[id] = false;
    var t0 = getTask(id); if (!t0) return Promise.resolve({ ok: false, why: "No such task." });
    function done(state, why) {
      var t = getTask(id); delete stops[id];
      var rec = { at: now(), state: state, why: str(why).slice(0, 300), attempts: attempts, max: max };
      if (t) { t.loops.push(rec); if (t.loops.length > 20) t.loops = t.loops.slice(-20); event(t, "loop", "Repair loop " + state + ": " + why); put(t); }
      return { ok: state === "PASS", state: state, why: why, attempts: clone(attempts), ladder: t ? ladderOf(t) : null };
    }
    function step(n) {
      if (stops[id]) return Promise.resolve(done("CANCELLED", "The owner stopped the loop."));
      if (n > max) return Promise.resolve(done("UNRESOLVED", "Stopped at the limit of " + max + " attempt(s) without a passing build."));
      var a = { n: n, at: now() }; attempts.push(a);
      var chk = checkTask(id);
      var start = chk.status === "PASS" ? build(id, { repro: o.repro, env: o.env, wait: o.wait, secs: o.secs }) : Promise.resolve({ ok: false, status: "FAIL", run: null, static: true });
      return start.then(function (b) {
        a.check = chk.status; a.build = b.status; a.problem = b.run && b.run.problem || "";
        if (stops[id]) return done("CANCELLED", "The owner stopped the loop.");
        if (b.status === "PASS") return done("PASS", "The build passed" + (n > 1 ? " after " + (n - 1) + " repair(s)" : "") + ". Run Verify build to replay it before calling it BUILD_VERIFIED.");
        if (b.status === "UNRESOLVED") return done("UNRESOLVED", "No result from the run (" + str(b.run && b.run.why || b.why) + "): the loop does not repair what it cannot see.");
        if (b.status === "INFRASTRUCTURE_ERROR") return done("INFRASTRUCTURE_ERROR", "The environment failed, not the code (" + str(b.run && b.run.why || b.why) + ").");
        if (b.status === "BLOCKED") return done("BLOCKED", str(b.why));
        var sig = b.static ? "static:" + signature(((chk.result && chk.result.files) || []).map(function (f) { return f.findings.filter(function (x) { return x.level === "error"; }).map(function (x) { return x.rule + " " + x.msg; }).join("|"); }).join("|")) : str(b.run && b.run.signature);
        if (sig && sig === prevSig) { sameSig++; if (sameSig >= 1) return done("UNRESOLVED", "No progress: the same failure after a change (" + sig.slice(0, 120) + ")."); } else sameSig = 0;
        prevSig = sig;
        if (n === max) return done("UNRESOLVED", "Stopped at the limit of " + max + " attempt(s); the last failure: " + sig.slice(0, 120));
        return fix(id, { fixer: o.fixer, owner: o.owner }).then(function (f) {
          a.fix = f.ok ? f.diff.fp : f.code || "NO_FIX";
          if (!f.ok) return done(f.code === "SCOPE" ? "BLOCKED" : "UNRESOLVED", "The Fixer gave no usable change: " + f.why);
          if (stops[id]) return done("CANCELLED", "The owner stopped the loop.");
          if (typeof o.approve !== "function") return done("AWAITING_APPROVAL", "Diff " + f.diff.fp + " waits for the owner's review. Nothing was applied.");
          return Promise.resolve(o.approve(clone(f.diff))).then(function (ans) {
            if (!ans) { reject(id, f.diff.id); return done("CANCELLED", "The owner did not approve diff " + f.diff.fp + "."); }
            var ap = approve(id, f.diff.id, { broad: !!(ans && ans.broad), fp: f.diff.fp }); if (!ap.ok) return done("BLOCKED", ap.why);
            var applied = applyDiff(id, f.diff.id); if (!applied.ok) return done("BLOCKED", applied.why);
            a.applied = f.diff.fp;
            return step(n + 1);
          });
        });
      });
    }
    return step(1);
  }

  /* ---------------------------------------------------------------- 13. evidence and Core's card */
  function evidence(id) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    if (mask("") === null || deep({}) === null) return { ok: false, why: "The secret sanitizer is not on this page: no evidence is exported (fail closed).", code: "NO_SANITIZER" };
    var lad = ladderOf(t);
    var rec = {
      schema: SCHEMA, task_id: t.id, title: t.title, goal: t.goal, created_at: t.at, exported_at: now(),
      project: { name: t.project.name, revision: t.project.revision, environment: t.project.env, base_rev: t.baseRev, rev: t.rev },
      files: Object.keys(t.files).sort().map(function (p) { var c = classify(p, t.files[p]); return { path: p, kind: c.kind, area: c.area, sha256: sha256(t.files[p]), base_sha256: t.base.hasOwnProperty(p) ? sha256(t.base[p]) : null }; }),
      scope: t.scope.slice(), helpers: t.helpers, cards: t.cards,
      diffs: t.diffs.map(function (d) { return { id: d.id, fp: d.fp, source: d.source, status: d.status, paths: d.paths, approved: d.approval ? { at: d.approval.at, broad: d.approval.broad } : null, applied: d.applied ? { at: d.applied.at, from: d.applied.from, to: d.applied.to } : null, patch: d.patch }; }),
      checks: t.checks.map(function (c) { return { at: c.at, rev: c.rev, status: c.status, errors: c.errors, warnings: c.warnings }; }),
      runs: t.runs.map(function (r) { return { id: r.id, at: r.at, kind: r.kind, rev: r.rev, status: r.status, cls: r.cls || "", why: r.why || "", problem: r.problem || "", card: r.card || "", cmds: r.cmds || [], exit: r.exit == null ? null : r.exit, out: r.out || "", tools: (r.steps || []).map(function (s) { return s.tool; }) }; }),
      device: t.device, loops: t.loops, ladder: lad.stages.filter(function (s) { return s.held; }).map(function (s) { return { stage: s.stage, at: s.at, evidence: s.evidence }; }),
      verification: lad.top, core_trust: "not set by Android Lab: Core's cards carry Core's trust", device_validated: lad.stages[5].held
    };
    var clean = deep(rec);
    var leftover = W.MeridianSecrets.scan(JSON.stringify(clean));
    if (leftover && leftover.length) return { ok: false, why: "A secret is still in the record after masking (" + leftover.map(function (x) { return x.rule; }).join(", ") + "): not exported.", code: "SECRET" };
    return { ok: true, record: clean, json: JSON.stringify(clean, null, 1) };
  }
  /* a candidate card for Core, only after BUILD_VERIFIED; Core decides its trust (an app writes SOURCE at most) */
  function card(id) {
    var t = getTask(id); if (!t) return { ok: false, why: "No such task." };
    var lad = ladderOf(t); if (!lad.stages[4].held) return { ok: false, why: "A card is offered to Core only for BUILD_VERIFIED files.", code: "PREREQUISITE" };
    var E = W.MeridianEngines; if (!E || typeof E.has !== "function" || !E.has("knowledge", "keep")) return { ok: false, why: "Core is not reachable (no knowledge.keep)." };
    var applied = t.diffs.filter(function (d) { return d.status === "APPLIED"; });
    var body = mask(["Android Lab task: " + t.title, t.goal, "Files: " + Object.keys(t.files).map(function (p) { return p + " (" + classify(p, t.files[p]).kind + ")"; }).join(", "),
      "Changes: " + (applied.map(function (d) { return d.fp + " from " + d.source; }).join(", ") || "none"), "Stages: " + lad.stages.filter(function (s) { return s.held; }).map(function (s) { return s.stage; }).join(", "),
      "Evidence: " + t.runs.filter(function (r) { return r.rev === t.rev && r.status === "PASS"; }).map(function (r) { return r.kind + " " + (r.card || r.problem || ""); }).join(", "),
      applied.length ? "Patch:\n" + applied.map(function (d) { return d.patch; }).join("").slice(0, 3000) : ""].join("\n"));
    if (body === null) return { ok: false, why: "No sanitizer: no card." };
    var cid = "aeng-" + t.id.toLowerCase().replace(/[^a-z0-9-]/g, "");
    var rec = { id: cid, kind: "card", trust: "UNVERIFIED", title: ("Android: " + t.title).slice(0, 160), body: body.slice(0, 6000) };
    /* the task's log says what Core answered, not what was hoped for */
    var p = E.ask("knowledge", "keep", { note: rec }, { from: "labs" }).then(function (r) {
      var ok = !!(r && r.state === "done"), why = ok ? "" : "Core did not take the card: " + str(r && r.why || "no answer"), now = getTask(id);
      if (now) { event(now, "card", ok ? "Card " + cid + " offered to Core (UNVERIFIED; Core decides)." : why); put(now); }
      return ok ? { ok: true, id: cid, core: r.output, why: r.verdict === "waiting" ? "Core is away; the card goes out when it is back." : "Offered to Core as unverified." } : { ok: false, why: why };
    });
    return { ok: true, id: cid, pending: true, promise: p };
  }

  /* ---------------------------------------------------------------- 14. the Engineering pane (inside Android Lab) */
  var pane = { task: "", notice: "", last: null, draftPath: "", busy: "" };
  function esc(s) { return str(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; }); }
  function btn(act, arg, label, dis) { return "<button type=\"button\" class=\"x-btn ghost\" data-act=\"" + act + "\" data-arg=\"" + esc(arg || "") + "\"" + (dis ? " disabled" : "") + ">" + esc(label) + "</button>"; }
  function html() {
    var rows = list(), t = pane.task ? getTask(pane.task) : null, h = "<h2>Engineering</h2><p class=\"mal-note\">Android projects: check, change, build and verify. Builds and tests run in Repro Lab; changes come from the Fixer or from you and wait for your review. Engineering stages are not Core trust and never a device claim.</p>";
    if (pane.notice) h += "<p class=\"mal-k\" role=\"status\">" + esc(pane.notice) + "</p>";
    h += "<div class=\"mal-ae-new\"><label>Path <input data-ae=\"path\" placeholder=\"device/acme/board/board.dts\" value=\"" + esc(pane.draftPath) + "\"></label><label>Text <textarea data-ae=\"text\" rows=\"6\"></textarea></label>" + btn("ae-add", "", t ? "Add or replace in this task" : "New task with this file") + "</div>";
    h += "<ul class=\"mal-ae-tasks\">" + rows.map(function (r) { return "<li>" + btn("ae-sel", r.id, r.title + " · " + r.files + " file(s) · " + r.stage) + "</li>"; }).join("") + "</ul>";
    if (!t) return h;
    var lad = ladderOf(t);
    h += "<h3>" + esc(t.title) + "</h3><p>" + lad.stages.map(function (s) { return "<span class=\"mal-badge" + (s.held ? "" : " sim") + "\">" + esc(s.stage) + (s.stale ? " (older files)" : "") + "</span>"; }).join(" ") + "</p>";
    h += "<p>" + [btn("ae-check", t.id, "Check"), btn("ae-plan", t.id, "Plan"), btn("ae-know", t.id, "Ask the library"), btn("ae-build", t.id, "Build in Repro"), btn("ae-fix", t.id, "Ask the Fixer"), btn("ae-verify", t.id, "Verify build"), btn("ae-recheck", t.id, "Recheck"), btn("ae-rollback", t.id, "Undo the Lab's last change"), btn("ae-export", t.id, "Evidence"), btn("ae-card", t.id, "Offer a card to Core")].join(" ") + "</p>";
    h += "<table class=\"mal-t\"><tr><th>File</th><th>Kind</th><th>Area</th></tr>" + view(t).files.map(function (f) { return "<tr><td>" + esc(f.path) + "</td><td>" + esc(KINDS[f.kind] || f.kind) + "</td><td>" + esc(f.area) + "</td></tr>"; }).join("") + "</table>";
    h += "<p class=\"mal-k\">Helpers: " + esc(t.helpers.map(function (x) { return x.id + (x.off ? " (off)" : ""); }).join(", ") || "none") + "</p>";
    var pending = t.diffs.filter(function (d) { return d.status === "GENERATED" || d.status === "REVIEWED"; });
    pending.forEach(function (d) { h += "<div class=\"mal-ae-diff\"><p>Diff " + esc(d.fp) + " from " + esc(d.source) + " · " + esc(d.status) + (d.scope.broad ? " · broad: " + esc(d.scope.sensitive.join("; ")) : "") + "</p><pre>" + esc(d.patch.slice(0, 6000)) + "</pre>" + (d.status === "GENERATED" ? btn("ae-approve", d.id, d.scope.broad ? "Approve (broad)" : "Approve") + " " + btn("ae-reject", d.id, "Reject") : btn("ae-apply", d.id, "Apply to the Lab's copy")) + "</div>"; });
    var last = pane.last;
    if (last) h += "<pre class=\"mal-ae-out\">" + esc(words(last)) + "</pre>";
    var lr = t.runs.slice(-1)[0]; if (lr) h += "<p class=\"mal-k\">Last run: " + esc(lr.kind + " " + lr.status + (lr.problem ? " · Repro " + lr.problem : "") + " · " + (lr.why || "")) + "</p>";
    return h;
  }
  /* a result in words: findings, cards, steps and runs one line each; anything else by its fields */
  function words(v) {
    function one(x) {
      if (x == null || typeof x !== "object") return str(x);
      if (x.rule && x.msg) return (x.level || "") + " " + (x.file || "") + (x.line ? ":" + x.line : "") + " " + x.msg;
      if (x.title && x.trust) return x.title + " [" + x.trust + "]";
      if (x.cmd) return (x.level ? x.level + ": " : "") + x.cmd;
      if (x.what && x.reason) return (x.path ? x.path + ": " : "") + x.what + ", left out: " + x.reason;
      if (x.kind && x.status) return x.kind + ": " + x.status + (x.why ? ". " + x.why : "") + (x.errors || []).slice(0, 8).map(function (e) { return "\n  " + (e.file ? e.file + ":" + e.line + " " : "") + (e.msg || str(e)); }).join("") + (x.out ? "\n" + str(x.out).slice(-3000) : "");
      return Object.keys(x).map(function (k) { var y = x[k]; return y == null || y === "" || typeof y === "function" ? "" : k + ": " + (Array.isArray(y) ? y.length ? y.map(function (z) { return typeof z === "object" ? one(z) : str(z); }).join("; ") : "none" : typeof y === "object" ? one(y).replace(/\n/g, "; ") : str(y)); }).filter(Boolean).join("\n");
    }
    var out = typeof v === "string" ? v : Array.isArray(v) ? v.map(one).join("\n")
      : v.files && v.cross ? v.status + ": " + v.errors + " error(s), " + v.warnings + " warning(s) in " + v.files.length + " file(s)\n" + [].concat.apply([], v.files.map(function (f) { return f.findings; })).concat(v.cross).map(one).join("\n")
      : v.steps && v.skipped ? v.steps.map(one).concat(v.skipped.map(one)).join("\n") : one(v);
    return out.slice(0, 8000);
  }
  function act(a, arg, root) {
    var t = pane.task;
    function val(name) { var el = root && root.querySelector ? root.querySelector("[data-ae=\"" + name + "\"]") : null; return el ? el.value : ""; }
    function show(r, msg) { pane.notice = msg || (r && r.ok === false ? r.why || "Not done." : r && r.why || "Done."); pane.last = r && (r.result || r.run || r.record || r.steps && { steps: r.steps, skipped: r.skipped } || r.cards || r.results) || null; return r; }
    if (a === "ae-sel") { pane.task = arg; pane.notice = ""; pane.last = null; return Promise.resolve(); }
    if (a === "ae-add") {
      var path = val("path").trim(), text = val("text"); pane.draftPath = path;
      if (!t) { var c = create({ title: base(path) || "Android task", files: [{ path: path, text: text }] }); if (c.ok) pane.task = c.task.id; show(c, c.ok ? "Task started." : c.why); return Promise.resolve(); }
      var tt = getTask(t); if (!tt) return Promise.resolve();
      if (!tt.files.hasOwnProperty(path) && tt.scope.indexOf(path) < 0 && pathOk(path)) { tt.scope.push(path); put(tt); }
      show(edit(t, path, text)); return Promise.resolve();
    }
    if (!t) return Promise.resolve();
    pane.busy = a;
    var p = a === "ae-check" ? Promise.resolve(checkTask(t)) : a === "ae-plan" ? Promise.resolve(plan(listFiles(getTask(t)), {})) : a === "ae-know" ? knowledge(t) : a === "ae-build" ? build(t, { wait: 15 * 60 * 1000 })
      : a === "ae-fix" ? fix(t, { owner: true }) : a === "ae-verify" ? verifyBuild(t) : a === "ae-recheck" ? regression(t) : a === "ae-rollback" ? Promise.resolve(rollback(t))
      : a === "ae-approve" ? Promise.resolve(approve(t, arg, { broad: !!((getTask(t).diffs.filter(function (d) { return d.id === arg; })[0] || { scope: {} }).scope.broad) })) : a === "ae-reject" ? Promise.resolve(reject(t, arg)) : a === "ae-apply" ? Promise.resolve(applyDiff(t, arg))
      : a === "ae-export" ? Promise.resolve(evidence(t)) : a === "ae-card" ? (function (r) { return r.promise || Promise.resolve(r); })(card(t)) : Promise.resolve({ ok: false, why: "Unknown action." });
    return p.then(function (r) { pane.busy = ""; show(r); }, function (e) { pane.busy = ""; pane.notice = "Failed: " + str(e && e.message || e); });
  }

  W.MeridianAndroidEng = {
    version: VERSION, schema: SCHEMA, stages: STAGES.slice(), kinds: function () { return clone(KINDS); },
    classify: classify, helpers: function () { return clone(HELPERS); }, route: route, leases: { claim: claim, release: release, list: leases },
    check: check, checkOne: checkOne, integrate: integrate, plan: plan, blocked: blockedCmd, classifyRun: classifyRun, signature: signature,
    diff: { unified: unified, parse: parsePatch, apply: applyFile, reverse: reversePatch, scope: scopeOf },
    tasks: { create: create, get: function (id) { var t = getTask(id); return t ? view(t) : null; }, files: function (id) { var t = getTask(id); return t ? listFiles(t) : null; }, list: list, remove: remove,
      check: checkTask, propose: propose, approve: approve, reject: reject, apply: applyDiff, rollback: rollback, edit: edit, toWorkspace: toWorkspace,
      knowledge: knowledge, fix: fix, build: build, verify: verifyBuild, regression: regression, device: importDevice, loop: loop, stop: stop, ladder: function (id) { var t = getTask(id); return t ? ladderOf(t) : null; },
      evidence: evidence, card: card },
    ui: { html: html, act: act, words: words, state: function () { return clone(pane); } },
    sha256: sha256
  };
  /* registration: the check-in (meridian-mind.js) tells Core which modules this page carries */
  (W.MeridianModules = W.MeridianModules || {})["android-eng"] = VERSION;
})(typeof window !== "undefined" ? window : globalThis);
