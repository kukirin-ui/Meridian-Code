/* meridian-labs-engine.js: Labs' test engine and the Android Auto feed.
   Discover -> Plan -> Execute -> Evidence -> Diagnose (follow-up tests) -> Verify (again next cycle) -> Report.

   It builds nothing it can borrow:
     the phone, privileged      MeridianExec (meridian-priv.js): Core's helper as the shell user (uid 2000, like adb), or
                                through su when Core proved root. The access level is MeridianCap's (Core's own record);
                                Labs never asks the owner and never runs su to find out.
     the phone, as an app       Termux (MeridianRepro.sh) for what any app may read (the lib folders, service states); the phone's properties and kernel are Core's profile (MeridianPlatform)
     readings                   MeridianTelemetry (core-telemetry.js): CPU, GPU and battery temperature, RAM. Core is the
                                one reader; Labs asks for it only while the Test tab is open.
     Android file checks        MeridianAndroidEng.check (Android Lab's parsers: init .rc, SELinux .te and contexts, VINTF,
                                Android.bp/.mk, device tree, Kconfig, manifests) on files from the sandbox
     repairs                    the Fixer (MeridianLabs.fixer -> pmDiagnose): the screen moves to the Fixer page
   Every result has a status and the kind of evidence behind it:
     status    PASS (ran and passed) · FAIL (ran and failed) · BLOCKED (a tool, an access level or a runner is missing; the
               reason names it) · NOT TESTED (nothing was run) · UNKNOWN (ran, the evidence does not decide)
     evidence  DEVICE (read on this phone) · EMULATOR · HOST (Termux on this phone) · SOURCE (files) · SIMULATED · INFERRED
               · NONE. Nothing becomes PASS without the output it came from, kept with the result.
   The Android Auto feed runs the plan again and again: each cycle discovers again (new material, a fetched source, a new
   access level), runs the follow-up tests a failure asked for, and compares with the last run of the same target, so a
   PASS that turns FAIL is marked as a regression and a FAIL that turns PASS as fixed.
   3.0.20 Core owns the results: every run goes to Core as an episode (slot "android", the results as evidence) and every
   PASS or FAIL as an outcome (knowledge.outcome, labs:<test>), so all apps and Aurora read them from Core. The screen keeps a cache of
   the last 30 (logs cut to 4 KB) only to draw itself; it is never the store. Runs are also written in full to the sandbox:
   ~/.meridian/labs/<session>/runs/<run id>/report.json and report.md. Nothing here writes outside the sandbox, flashes,
   remounts or changes a setting; device commands only read. */
(function (W) {
  "use strict";
  var D = W.document, KEY = "m-labs-runs", MAXRUNS = 30, LOGKEEP = 4000;
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return D.getElementById(id); }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function say(m) { try { MeridianPage.need("app.toast")(m); } catch (e) { } }
  function now() { return Date.now(); }
  function cut(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) + "\n… (" + (s.length - n) + " more characters)" : s; }
  var ST = { PASS: "PASS", FAIL: "FAIL", BLOCKED: "BLOCKED", NOT: "NOT TESTED", UNK: "UNKNOWN" };
  var EV = { DEV: "DEVICE", EMU: "EMULATOR", HOST: "HOST", SRC: "SOURCE", SIM: "SIMULATED", INF: "INFERRED", NONE: "NONE" };

  /* ---------------- the three ways to run something ---------------- */
  function secs() { try { return Math.max(10, Number(W.MeridianLabs.settings().secs) || 120); } catch (e) { return 120; } }
  /* Termux, as an ordinary app: the output and the exit code */
  function termux(sh) {
    return new Promise(function (res) {
      var L = W.MeridianLabs; if (!L || typeof L.sh !== "function") { res({ ok: false, code: -1, out: "", via: "none", why: "Termux is not linked to Parallel." }); return; }
      L.sh(sh + '\necho "__RC=$?"', { timeoutMs: secs() * 1000 + 15000 }).then(function (o) {
        if (o == null) { res({ ok: false, code: -1, out: "", via: "none", why: "Termux did not answer." }); return; }
        o = String(o); var m = o.match(/__RC=(\d+)\s*$/), code = m ? Number(m[1]) : -1;
        res({ ok: code === 0, code: code, out: o.replace(/\n?__RC=\d+\s*$/, ""), via: "termux", why: code === 0 ? "" : "exit " + code });
      }, function () { res({ ok: false, code: -1, out: "", via: "none", why: "Termux did not answer." }); });
    });
  }
  function level() { try { return W.MeridianCap ? W.MeridianCap.level() : "none"; } catch (e) { return "none"; } }
  /* the phone: need "app" (any app may read it: Core's helper when it runs, else Termux), "shell" or "root" (Core's helper
     only; "root" when it runs as root). Through Core the app's own dialog shows the exact command and only its Run sends it. */
  function dev(sh, need) {
    var lv = level();
    if (need === "root" && lv !== "root") return Promise.resolve({ ok: false, code: -1, out: "", err: "", via: "none", why: lv === "shell" ? "Needs root: Meridian Core's helper runs as the shell user on this phone." : "Needs Meridian Core's helper running as root." });
    if (W.MeridianExec && W.MeridianExec.confirmP && (lv === "shell" || lv === "root")) return W.MeridianExec.confirmP("Labs: run on this phone", sh);
    if (need === "app") return termux(sh);
    return Promise.resolve({ ok: false, code: -1, out: "", err: "", via: "none", why: "Needs Meridian Core's helper (the shell user, like adb). Open Core and connect it." });
  }
  function denied(r) { var t = String((r && (r.err || "")) + "\n" + (r && r.out || "")); return /permission denied|not permitted|EACCES|klogctl|Operation not permitted|avc:.*denied.*comm="(dmesg|cat)"/i.test(t); }
  function res(status, evidence, detail, log, extra) { var o = { status: status, evidence: evidence, detail: String(detail || ""), log: String(log || "") }; for (var k in extra || {}) o[k] = extra[k]; return o; }
  function blocked(why, log) { return res(ST.BLOCKED, EV.NONE, why, log); }
  function via(r) { return r.via === "core" ? (level() === "root" ? "Meridian Core's helper (root)" : "Meridian Core's helper (shell user)") : r.via === "termux" ? "Termux (as an app)" : "nothing"; }

  /* ---------------- what the target is ---------------- */
  function labs() { return W.MeridianLabs || null; }
  function sandbox() { try { return labs().target().sandbox; } catch (e) { return "~/.meridian/labs/lab"; } }
  function sbq(rel) { var s = sandbox().replace(/^~\//, ""); return '"$HOME/' + s + (rel ? "/" + rel : "") + '"'; }
  function targets() {
    var t = [{ key: "phone", kind: "phone", name: "This phone", note: "read through Meridian Core's helper or Termux" }];
    try { labs().items().forEach(function (x) { t.push({ key: "item:" + x.id, kind: "item", item: x, name: x.name, note: x.kindName }); }); } catch (e) { }
    try { (W.MeridianLabsLibrary ? W.MeridianLabsLibrary.sources() : []).forEach(function (s) { t.push({ key: "lib:" + s.id, kind: "lib", lib: s, name: s.name, note: s.got ? "fetched " + s.got.commit.slice(0, 12) : "not fetched" }); }); } catch (e) { }
    return t;
  }
  function itemPath(x) { return sbq("import/" + x.kind + "/" + x.name); }
  function unpackPath(x) { return sbq("unpacked/" + x.kind + "/" + x.name); }
  function workDirSh(x) { return 'W=' + unpackPath(x) + '; [ -d "$W" ] || W=' + itemPath(x); }

  /* ---------------- shared readings, once a run ---------------- */
  var PROPS = ["ro.product.manufacturer", "ro.product.model", "ro.product.device", "ro.build.fingerprint", "ro.vendor.build.fingerprint", "ro.build.version.release", "ro.build.version.sdk",
    "ro.build.version.security_patch", "ro.vendor.build.security_patch", "ro.product.first_api_level", "ro.board.api_level", "ro.vendor.api_level", "ro.treble.enabled",
    "ro.boot.verifiedbootstate", "ro.build.type", "ro.debuggable", "ro.product.cpu.abilist", "ro.boot.flash.locked",
    "ro.boot.hypervisor.vm.supported", "ro.boot.hypervisor.protected_vm.supported", "ro.boot.hypervisor.version"];
  /* the phone's properties and kernel are Core's profile (MeridianPlatform, hardware/platform): Labs read nothing themselves */
  function props(ctx) {
    if (ctx.props) return Promise.resolve(ctx.props);
    var P = W.MeridianPlatform, pr = P && P.profile ? P.profile() : null, o = {};
    if (pr) {
      var pp = pr.props || {}, k = pr.kernel || {};
      PROPS.forEach(function (n) { if (pp[n] != null) o[n] = String(pp[n]); });
      o.uname = k.release || ""; o.unamev = k.version || "";
      o._via = "Meridian Core's profile (" + (pr.level === "shell" ? "read with wireless debugging" : "app level") + ")";
      o._ok = !!(o["ro.build.fingerprint"] || o.uname); o._raw = "";
    } else { o._via = "nothing"; o._ok = false; o._raw = "Meridian Core has not built the phone's profile yet: open Meridian Core once."; }
    ctx.props = o; return Promise.resolve(o);
  }
  var TOOLS = ["git", "clang", "make", "llvm-readelf", "readelf", "gpg", "qemu-system-aarch64", "dtc", "python3", "file", "modinfo", "diff", "unzip", "tar", "xz", "zstd", "base64"];
  function tools(ctx) {
    if (ctx.tools) return Promise.resolve(ctx.tools);
    return termux(TOOLS.map(function (t) { return 'p=$(command -v ' + t + ' 2>/dev/null); echo "' + t + '=$p"'; }).join("\n")).then(function (r) {
      var o = {}; String(r.out || "").split("\n").forEach(function (l) { var m = l.match(/^([\w.+-]+)=(.*)$/); if (m) o[m[1]] = m[2].trim(); });
      o._ok = r.via === "termux"; ctx.tools = o; return o;
    });
  }
  function need(ctx, t, pkg) { return ctx.tools && ctx.tools[t] ? "" : t + " is not installed in Termux (pkg install " + (pkg || t) + ")"; }

  /* ---------------- the tests ----------------
     { id, area, name, why, env: "device" | "termux" | "runner", needs: "app" | "shell" | "root" | "", on(target) -> bool, run(ctx) } */
  var AREAS = ["Environment", "Phone and build", "Kernel and drivers", "Vendor, HALs and services", "SELinux", "Stability", "Known problems (knowledge tree)", "Imported material", "Source", "Virtual devices and heavy builds"];
  var T = [];
  function def(o) { T.push(o); }
  var isPhone = function (t) { return t.kind === "phone"; }, isItem = function (t) { return t.kind === "item"; }, isLib = function (t) { return t.kind === "lib"; };

  def({ id: "env.access", area: "Environment", name: "Access level on this phone", env: "device", on: function () { return true; },
    why: "Which tests can read the phone: Core's helper gives the shell user's rights (like adb), root adds the kernel log and protected files.",
    run: function () { var c = W.MeridianCap ? W.MeridianCap.state() : null, lv = level();
      return Promise.resolve(res(lv === "none" ? ST.BLOCKED : ST.PASS, lv === "none" ? EV.NONE : EV.DEV, lv === "root" ? "Root, proven by Meridian Core: protected reads run through su." : lv === "shell" ? "Meridian Core's helper is running (shell user, uid 2000). No root on this phone, as Core recorded." : "Meridian Core's helper is not running: tests that need it are blocked. Open Core and connect the helper.", JSON.stringify(c))); } });
  def({ id: "env.tools", area: "Environment", name: "Tools in Termux", env: "termux", on: function () { return true; },
    why: "The tools later tests use; a missing one blocks those tests and names the package.",
    run: function (ctx) { return tools(ctx).then(function (o) {
      if (!o._ok) return blocked("Termux did not answer, so no tool could be checked.");
      var have = TOOLS.filter(function (t) { return o[t]; }), miss = TOOLS.filter(function (t) { return !o[t]; });
      return res(ST.PASS, EV.HOST, have.length + " of " + TOOLS.length + " found." + (miss.length ? " Missing: " + miss.join(", ") + "." : ""), TOOLS.map(function (t) { return t + " = " + (o[t] || "(missing)"); }).join("\n"));
    }); } });

  /* phone and build */
  def({ id: "dev.identity", area: "Phone and build", name: "Identity and build fingerprint", env: "device", needs: "app", on: isPhone,
    why: "What exactly is being tested: maker, model, Android, the system and vendor builds and their patch levels.",
    run: function (ctx) { return props(ctx).then(function (p) {
      if (!p._ok) return blocked("Meridian Core has not built the phone's profile yet.", p._raw);
      var g = function (k) { return p[k] || "?"; };
      var d = [g("ro.product.manufacturer") + " " + g("ro.product.model") + " (" + g("ro.product.device") + ")", "Android " + g("ro.build.version.release") + " / API " + g("ro.build.version.sdk") + " · " + g("ro.build.type"),
        "System patch " + (p["ro.build.version.security_patch"] || "?") + " · vendor patch " + (p["ro.vendor.build.security_patch"] || "?"), "Kernel " + (p.uname || "?")];
      return res(ST.PASS, EV.DEV, d.join(" · "), PROPS.map(function (k) { return k + "=" + (p[k] || ""); }).join("\n") + "\nuname -r=" + p.uname + "\nuname -v=" + p.unamev + "\n(read by " + p._via + ")");
    }); } });
  def({ id: "dev.treble", area: "Phone and build", name: "Project Treble (system and vendor split)", env: "device", needs: "app", on: isPhone,
    why: "A Treble phone keeps the vendor implementation behind stable HAL interfaces; GSIs and system updates depend on it.",
    run: function (ctx) { return props(ctx).then(function (p) { var v = p["ro.treble.enabled"];
      if (!p._ok) return blocked("The phone's properties could not be read.");
      return v === "true" ? res(ST.PASS, EV.DEV, "ro.treble.enabled=true", "ro.treble.enabled=" + v) : v === "false" ? res(ST.FAIL, EV.DEV, "ro.treble.enabled=false: no Treble split", "ro.treble.enabled=" + v) : res(ST.UNK, EV.DEV, "The property is empty.", "ro.treble.enabled="); }); } });
  def({ id: "dev.avb", area: "Phone and build", name: "Verified boot state", env: "device", needs: "app", on: isPhone,
    why: "green: the boot chain is verified with the maker's keys. yellow: own keys. orange: unlocked bootloader, nothing verified. red: verification failed.",
    run: function (ctx) { return props(ctx).then(function (p) { var v = p["ro.boot.verifiedbootstate"], l = "ro.boot.verifiedbootstate=" + v + "\nro.boot.flash.locked=" + (p["ro.boot.flash.locked"] || "");
      if (!p._ok) return blocked("The phone's properties could not be read.");
      return v === "green" ? res(ST.PASS, EV.DEV, "green: verified with the maker's keys", l) : v ? res(ST.FAIL, EV.DEV, v + (v === "orange" ? ": the bootloader is unlocked, the boot chain is not verified" : v === "yellow" ? ": verified with a key that is not the maker's" : ": verification failed"), l) : res(ST.UNK, EV.DEV, "The property is empty.", l); }); } });
  def({ id: "sel.mode", area: "SELinux", name: "SELinux mode", env: "device", needs: "shell", on: isPhone,
    why: "Enforcing is required for a shipping Android; Permissive hides denials that would break on a real build.",
    run: function () { return dev("getenforce", "shell").then(function (r) {
      if (r.via === "none") return blocked(r.why);
      var v = String(r.out || "").trim(); return v === "Enforcing" ? res(ST.PASS, EV.DEV, "Enforcing", v) : v === "Permissive" ? res(ST.FAIL, EV.DEV, "Permissive: denials are logged, not enforced", v) : res(ST.UNK, EV.DEV, "getenforce answered: " + (v || r.why), v + "\n" + (r.err || "")); }); } });

  /* kernel and drivers */
  def({ id: "k.version", area: "Kernel and drivers", name: "Kernel release and its common-kernel branch", env: "device", needs: "app", on: isPhone,
    why: "A GKI kernel names its branch (android16-6.12); that branch is the official source to compare with.",
    run: function (ctx) { return props(ctx).then(function (p) {
      if (!p.uname) return blocked("The kernel release is not in Core's profile yet.", p._raw);
      var m = p.uname.match(/^(\d+)\.(\d+)\.(\d+)-(android\d+)-(\d+)/);
      return m ? res(ST.PASS, EV.DEV, p.uname + " is a GKI kernel on " + m[4] + "-" + m[1] + "." + m[2] + " (Linux " + m[1] + "." + m[2] + "." + m[3] + ")", "uname -r=" + p.uname + "\nuname -v=" + p.unamev, { ack: m[4] + "-" + m[1] + "." + m[2] })
        : res(ST.UNK, EV.DEV, p.uname + ": not in the GKI form, so no common-kernel branch can be named from it", "uname -r=" + p.uname); }); } });
  def({ id: "dev.avf", area: "Phone and build", name: "Virtual machines on this phone (AVF)", env: "device", needs: "app", on: isPhone,
    why: "The Android Virtualization Framework runs VMs on the phone itself. Non-protected VMs are what the Linux Terminal and a Labs VM need; protected VMs (pKVM) are for isolated code only.",
    run: function (ctx) { return props(ctx).then(function (p) {
      if (!p._ok) return blocked("The phone's properties could not be read.");
      var vm = p["ro.boot.hypervisor.vm.supported"], pvm = p["ro.boot.hypervisor.protected_vm.supported"], l = "ro.boot.hypervisor.vm.supported=" + (vm || "") + "\nro.boot.hypervisor.protected_vm.supported=" + (pvm || "") + "\nro.boot.hypervisor.version=" + (p["ro.boot.hypervisor.version"] || "");
      if (vm === "1" || vm === "true") return res(ST.PASS, EV.DEV, "Non-protected VMs are supported: Labs can boot a kernel or a Linux VM on the phone itself" + (pvm === "1" || pvm === "true" ? "; protected VMs too" : ""), l, { avf: true });
      if (pvm === "1" || pvm === "true") return res(ST.FAIL, EV.DEV, "Only protected VMs (pKVM): no general-purpose VM on this phone, so virtual phones run on a runner", l);
      return res(ST.FAIL, EV.DEV, "No VM support is declared: virtual phones and kernel boots run on a runner", l);
    }); } });
  def({ id: "k.gki", area: "Kernel and drivers", name: "Kernel against the official GKI release builds", env: "termux", needs: "app", on: isPhone,
    why: "Every certified GKI release of a branch is published with its tag and SHA-1. A kernel whose commit is one of them is the certified build; a different commit was rebuilt by the maker.",
    run: function (ctx) { return props(ctx).then(function (p) {
      var m = String(p.uname || "").match(/^(\d+)\.(\d+)\.(\d+)-(android\d+)-(\d+)(?:-[a-z]?([0-9a-f]{7,40}))?/);
      if (!m) return res(ST.NOT, EV.NONE, "The kernel release is not in the GKI form, so there is no GKI release list to check against.", "uname -r=" + (p.uname || ""));
      var br = m[4] + "-" + m[1] + "_" + m[2], url = "https://source.android.com/static/docs/core/architecture/kernel/gki-" + br + "-release-builds.json", ver = m[1] + "." + m[2] + "." + m[3], hash = m[6] || "";
      return termux("timeout 60 curl -fsSL " + q(url) + " 2>&1 | head -c 3000000").then(function (r) {
        if (r.via === "none") return blocked(r.why);
        var j = null; try { j = JSON.parse(r.out.slice(r.out.indexOf("{"))); } catch (e) { }
        if (!j) return /Could not resolve|timed out|unreachable/i.test(r.out) ? blocked("No network to source.android.com.", r.out.slice(-300)) : res(ST.UNK, EV.NONE, "The release list did not come back as JSON (" + url + ").", r.out.slice(0, 400));
        /* read it by content: every release's tag, kernel version and SHA-1, wherever they sit */
        var rel = [];
        (function walk(o, kv) { if (!o || typeof o !== "object") return; var v = o.kernel_version || kv, tag = "", sha = "";
          Object.keys(o).forEach(function (k) { var x = o[k]; if (typeof x === "string") { if (/^android\d+-\d+\.\d+-\d{4}-\d{2}(_r\d+)?/.test(x)) tag = x; if (/^[0-9a-f]{12,40}$/.test(x)) sha = x; } });
          if (tag || sha) rel.push({ tag: tag, sha: sha, ver: v });
          Object.keys(o).forEach(function (k) { if (o[k] && typeof o[k] === "object") walk(o[k], v); }); })(j, "");
        var sameVer = rel.filter(function (x) { return x.ver === ver; }), hit = hash ? rel.filter(function (x) { return x.sha && (x.sha.indexOf(hash) === 0 || hash.indexOf(x.sha) === 0); })[0] : null;
        var log = "Branch " + br.replace("_", ".") + " · kernel " + ver + " · commit in uname: " + (hash || "(none)") + "\n" + rel.length + " releases read from " + url + "\nSame version: " + (sameVer.map(function (x) { return x.tag + " " + x.sha; }).join(", ") || "none");
        if (hit) return res(ST.PASS, EV.DEV, "Certified GKI release " + (hit.tag || hit.sha) + ": the phone runs the certified GKI kernel, unmodified", log);
        if (!rel.length) return res(ST.UNK, EV.NONE, "The release list was read, but no release entries were found in it.", log);
        return res(ST.UNK, EV.DEV, (sameVer.length ? "Linux " + ver + " is a GKI release (" + sameVer.map(function (x) { return x.tag; }).filter(Boolean).slice(0, 2).join(", ") + "), but " : "No GKI release of " + br.replace("_", ".") + " is Linux " + ver + "; ") + (hash ? "the commit " + hash + " is not in the certified release list: the maker built this kernel from its own tree" : "uname carries no commit to compare"), log);
      });
    }); } });
  def({ id: "k.modules", area: "Kernel and drivers", name: "Loaded kernel modules", env: "device", needs: "shell", on: isPhone,
    why: "Which drivers are modules and loaded; the list is what imported .ko files are checked against.",
    run: function (ctx) { return dev("cat /proc/modules", "shell").then(function (r) {
      if (r.via === "none") return blocked(r.why);
      if (!r.ok || denied(r)) return level() === "root" ? dev("cat /proc/modules", "root").then(function (r2) { return r2.ok ? mods(r2) : blocked("Not readable, also through root: " + (r2.why || ""), r2.err); }) : blocked("The shell user may not read /proc/modules on this build; root would.", r.err || r.out);
      return mods(r);
      function mods(x) { var l = String(x.out).trim().split("\n").filter(Boolean); ctx.modules = l.map(function (s) { return s.split(/\s+/)[0]; });
        return res(l.length ? ST.PASS : ST.UNK, EV.DEV, l.length + " modules loaded" + (l.length ? ": " + ctx.modules.slice(0, 8).join(", ") + (l.length > 8 ? "…" : "") : ""), cut(x.out, 6000)); }
    }); } });
  def({ id: "k.log", area: "Kernel and drivers", name: "Kernel log: panics, oopses and driver errors", env: "device", needs: "shell", on: isPhone,
    why: "BUG, Oops and panic lines mean a kernel fault; probe failures name drivers that did not bind.",
    run: function () {
      function scan(r, how) { var t = String(r.out), bad = t.split("\n").filter(function (l) { return /Kernel panic|BUG:|Oops|Unable to handle kernel|kernel BUG|Call trace:/i.test(l); }), probe = t.split("\n").filter(function (l) { return /probe.*fail|failed to probe|probe of .* failed/i.test(l); });
        return res(bad.length ? ST.FAIL : ST.PASS, EV.DEV, (bad.length ? bad.length + " fault lines (BUG/Oops/panic)" : "No BUG, Oops or panic lines") + " · " + probe.length + " driver probe failures · read by " + how, cut((bad.concat(probe)).join("\n") || t.split("\n").slice(-40).join("\n"), LOGKEEP)); }
      return dev("dmesg 2>&1 | tail -n 4000", "shell").then(function (r) {
        if (r.via === "none") return blocked(r.why);
        if (r.ok && !denied(r) && String(r.out).trim()) return scan(r, via(r));
        if (level() !== "root") return blocked("The shell user may not read the kernel log on a user build (klogctl is refused); root would.", r.out || r.err);
        return dev("dmesg 2>&1 | tail -n 4000", "root").then(function (r2) { return r2.ok ? scan(r2, via(r2)) : blocked("Not readable, also through root: " + (r2.why || ""), r2.err); });
      }); } });
  def({ id: "k.config", area: "Kernel and drivers", name: "Running kernel's configuration", env: "device", needs: "shell", on: isPhone,
    why: "/proc/config.gz is what an imported defconfig is compared with.",
    run: function (ctx) { var sh = "[ -r /proc/config.gz ] && zcat /proc/config.gz 2>&1 | grep -c '^CONFIG_' || echo __NOCFG";
      return dev(sh, "shell").then(function (r) {
        if (r.via === "none") return blocked(r.why);
        var t = String(r.out).trim();
        if (/__NOCFG/.test(t)) return level() === "root" ? dev(sh, "root").then(function (r2) { var u = String(r2.out).trim(); return /^\d+$/.test(u) ? res(ST.PASS, EV.DEV, u + " options set (read through root)", u) : res(ST.UNK, EV.DEV, "No /proc/config.gz, also through root: this kernel may not expose its configuration (CONFIG_IKCONFIG_PROC).", u); }) : blocked("/proc/config.gz is missing or not readable for the shell user; with root Labs would try again.", t);
        return /^\d+$/.test(t) ? res(ST.PASS, EV.DEV, t + " options set", t) : res(ST.UNK, EV.DEV, "Unexpected answer.", t);
      }); } });

  /* vendor, HALs and services */
  function parseManifest(xml) {
    var out = [], re = /<hal\b([^>]*)>([\s\S]*?)<\/hal>/g, m;
    while ((m = re.exec(xml))) {
      var attrs = m[1], body = m[2], fmt = (attrs.match(/format="(\w+)"/) || [0, "hidl"])[1], name = (body.match(/<name>\s*([^<\s]+)\s*<\/name>/) || [0, ""])[1];
      if (!name || fmt === "native") continue;
      var ver = (body.match(/<version>\s*([^<\s]+)\s*<\/version>/) || [0, ""])[1], fq = body.match(/<fqname>\s*([^<\s]+)\s*<\/fqname>/g) || [];
      fq.forEach(function (f) { var v = f.replace(/<\/?fqname>/g, "").trim(); if (fmt === "aidl") out.push({ fmt: fmt, inst: name + "." + v }); else out.push({ fmt: fmt, inst: name + (v.charAt(0) === "@" ? v : "@" + ver + "::" + v) }); });
      var ire = /<interface>\s*<name>\s*([^<\s]+)\s*<\/name>([\s\S]*?)<\/interface>/g, im;
      while ((im = ire.exec(body))) { var iface = im[1], ins = im[2].match(/<instance>\s*([^<\s]+)\s*<\/instance>/g) || [];
        ins.forEach(function (x) { var i = x.replace(/<\/?instance>/g, "").trim(); out.push({ fmt: fmt, inst: fmt === "aidl" ? name + "." + iface + "/" + i : name + "@" + (ver || "?") + "::" + iface + "/" + i }); }); }
    }
    var seen = {}; return out.filter(function (h) { if (seen[h.inst]) return false; seen[h.inst] = 1; return true; });
  }
  def({ id: "hal.running", area: "Vendor, HALs and services", name: "HALs the vendor declares are registered", env: "device", needs: "shell", on: isPhone,
    why: "Every HAL instance in the vendor and ODM VINTF manifests should be registered with servicemanager (AIDL) or hwservicemanager (HIDL), or start on demand (lazy).",
    run: function (ctx) {
      var sh = 'echo __MAN; cat /vendor/etc/vintf/manifest.xml /vendor/etc/vintf/manifest/*.xml /odm/etc/vintf/manifest.xml /odm/etc/vintf/manifest/*.xml 2>/dev/null; echo __AIDL; service list 2>&1; echo __HIDL; lshal --neat -i 2>&1 | head -n 600; echo __END';
      return dev(sh, "shell").then(function (r) {
        if (r.via === "none") return blocked(r.why);
        var t = String(r.out), man = t.split("__MAN")[1] || "", aidl = (man.split("__AIDL")[1] || "").split("__HIDL")[0], hidl = (t.split("__HIDL")[1] || "").split("__END")[0];
        man = man.split("__AIDL")[0];
        var hals = parseManifest(man); if (!hals.length) return res(ST.UNK, EV.DEV, "No HAL entries could be read from the vendor or ODM manifests.", cut(t, LOGKEEP));
        var hidlOk = !/not found|denied|Failed/i.test(hidl.slice(0, 200)) && /::/.test(hidl);
        var miss = [], unk = [];
        hals.forEach(function (h) { if (h.fmt === "aidl") { if (aidl.indexOf(h.inst) < 0) miss.push(h); } else if (!hidlOk) unk.push(h); else if (hidl.indexOf(h.inst) < 0) miss.push(h); });
        ctx.halMissing = miss;
        var d = hals.length + " declared (" + hals.filter(function (h) { return h.fmt === "aidl"; }).length + " AIDL, " + hals.filter(function (h) { return h.fmt !== "aidl"; }).length + " HIDL) · " + (hals.length - miss.length - unk.length) + " registered · " + miss.length + " not registered now" + (unk.length ? " · " + unk.length + " HIDL not checked (lshal did not answer)" : "");
        var follow = miss.length ? [lazyTest(miss)] : [];
        return res(miss.length ? ST.UNK : unk.length ? ST.UNK : ST.PASS, EV.DEV, d + (miss.length ? ". A follow-up test checks whether they are lazy (start on demand)." : ""), "Not registered now:\n" + (miss.map(function (h) { return h.inst; }).join("\n") || "(none)") + "\n\nDeclared:\n" + hals.map(function (h) { return h.fmt + " " + h.inst; }).join("\n"), { follow: follow });
      }); } });
  /* a follow-up: the HALs that were not registered, each looked up in the init scripts */
  function lazyTest(miss) {
    return { id: "hal.lazy", area: "Vendor, HALs and services", name: "Unregistered HALs: lazy, or missing?", env: "device", needs: "shell", follow: true,
      why: "A lazy HAL has an init service with 'interface aidl|hidl <instance>' that is disabled and oneshot: servicemanager starts it when asked. Otherwise a declared HAL that is not registered is broken.",
      run: function () {
        var sh = 'D="/vendor/etc/init /odm/etc/init /system/etc/init /system_ext/etc/init /product/etc/init"; for a in /apex/*/etc; do D="$D $a"; done\n'
          + miss.slice(0, 60).map(function (h) {
            var key = q(h.fmt === "aidl" ? h.inst : h.inst.replace(/\/[^/]*$/, ""));
            return ['echo "__H ' + h.inst + '"',
              'f=$(grep -rlF -- ' + key + ' $D 2>/dev/null | head -n 1); echo "F=$f"',
              'if [ -n "$f" ]; then',
              '  svc=$(awk -v k=' + key + ' \'/^service /{n=$2} index($0,k){print n; exit}\' "$f"); echo "N=$svc"',
              '  if [ -n "$svc" ]; then',
              '    echo "L=$(awk -v n="$svc" \'$1=="service"&&$2==n{f=1;next} f&&/^(service|on) /{f=0} f&&/^[[:space:]]*disabled/{print "DIS"} f&&/^[[:space:]]*oneshot/{print "ONE"}\' "$f" | sort -u | tr "\\n" " ")"',
              '    echo "P=$(getprop init.svc.$svc)"',
              '  fi',
              'fi'].join("\n");
          }).join("\n");
        return dev(sh, "shell").then(function (r) {
          if (r.via === "none") return blocked(r.why);
          var rows = [], lazy = 0, broken = 0, unk = 0;
          String(r.out).split("__H ").slice(1).forEach(function (b) {
            var inst = b.split("\n")[0].trim(), f = (b.match(/^F=(.*)$/m) || [0, ""])[1], n = (b.match(/^N=(.*)$/m) || [0, ""])[1], l = (b.match(/^L=(.*)$/m) || [0, ""])[1], p = (b.match(/^P=(.*)$/m) || [0, ""])[1];
            if (!f) { broken++; rows.push("MISSING  " + inst + "  (no init service names it)"); }
            else if (/DIS/.test(l) && /ONE/.test(l)) { lazy++; rows.push("LAZY     " + inst + "  (" + n + ", disabled + oneshot, now " + (p || "not started") + ")"); }
            else if (n) { broken++; rows.push("BROKEN   " + inst + "  (service " + n + " is " + (p || "unknown") + ", not lazy, not registered)"); }
            else { unk++; rows.push("UNKNOWN  " + inst + "  (named in " + f + ", no service block found)"); }
          });
          return res(broken ? ST.FAIL : unk ? ST.UNK : ST.PASS, EV.DEV, lazy + " lazy (fine) · " + broken + " not registered and not lazy · " + unk + " undecided", rows.join("\n"));
        });
      } };
  }
  def({ id: "svc.init", area: "Vendor, HALs and services", name: "Init services that keep restarting", env: "device", needs: "app", on: isPhone,
    why: "A service in 'restarting' crashed and init is starting it again; it usually means a missing library, a denial or a bad HAL.",
    run: function () { return dev("getprop | grep '^\\[init\\.svc\\.'", "app").then(function (r) {
      if (r.via === "none") return blocked(r.why);
      var st = {}, re = /^\[init\.svc\.([^\]]+)\]: \[([^\]]*)\]/; String(r.out).split("\n").forEach(function (l) { var m = l.match(re); if (m) (st[m[2]] = st[m[2]] || []).push(m[1]); });
      var n = Object.keys(st).reduce(function (a, k) { return a + st[k].length; }, 0), rs = st.restarting || [];
      if (!n) return res(ST.UNK, EV.DEV, "No init.svc properties could be read.", r.out || r.why);
      return res(rs.length ? ST.FAIL : ST.PASS, EV.DEV, n + " services · " + Object.keys(st).map(function (k) { return st[k].length + " " + k; }).join(", ") + (rs.length ? " · restarting: " + rs.join(", ") : ""), cut(r.out, LOGKEEP));
    }); } });
  def({ id: "sel.denials", area: "SELinux", name: "SELinux denials since the log began", env: "device", needs: "shell", on: isPhone,
    why: "Each avc denial is an access the policy refused: a service that cannot open its device node, a HAL that cannot reach a property.",
    run: function () { return dev("logcat -d -b all 2>/dev/null | grep -F 'avc:  denied' | tail -n 600", "shell").then(function (r) {
      if (r.via === "none") return blocked(r.why);
      var groups = {}, n = 0;
      String(r.out).split("\n").forEach(function (l) { var m = l.match(/denied\s+\{([^}]+)\}.*?scontext=u:r:([\w]+):.*?tcontext=u:\w+:([\w]+):.*?tclass=(\w+)/); if (!m) return; n++; var k = m[2] + " → " + m[3] + " : " + m[4] + " {" + m[1].trim() + " }"; groups[k] = (groups[k] || 0) + 1; });
      var keys = Object.keys(groups).sort(function (a, b) { return groups[b] - groups[a]; });
      return res(n ? ST.FAIL : ST.PASS, EV.DEV, n ? n + " denials, " + keys.length + " distinct (source → target : class {perms})" : "No avc denials in the log buffers", keys.map(function (k) { return groups[k] + "×  " + k; }).join("\n") || "(none in the buffer; it covers the recent past only)");
    }); } });
  def({ id: "stab.crash", area: "Stability", name: "App and native crashes", env: "device", needs: "shell", on: isPhone,
    why: "The crash buffer holds every Java FATAL EXCEPTION and native signal since it began.",
    run: function () { return dev("logcat -d -b crash 2>/dev/null | grep -E 'FATAL EXCEPTION|Fatal signal|^.*Process: |Cmdline: |pid: [0-9]+, tid' | tail -n 300", "shell").then(function (r) {
      if (r.via === "none") return blocked(r.why);
      var t = String(r.out), procs = {}; t.split("\n").forEach(function (l) { var m = l.match(/Process: ([\w.:]+)/) || l.match(/>>> ([^ <]+) <<</) || l.match(/Cmdline: (\S+)/); if (m) procs[m[1]] = (procs[m[1]] || 0) + 1; });
      var n = (t.match(/FATAL EXCEPTION|Fatal signal/g) || []).length, k = Object.keys(procs);
      return res(n ? ST.FAIL : ST.PASS, EV.DEV, n ? n + " crashes · " + k.slice(0, 8).join(", ") : "No crashes in the crash buffer", cut(t, LOGKEEP) || "(empty)");
    }); } });
  def({ id: "stab.anr", area: "Stability", name: "App not responding (ANR)", env: "device", needs: "shell", on: isPhone,
    why: "am_anr events: an app's main thread stopped answering.",
    run: function () { return dev("logcat -d -b events 2>/dev/null | grep -F 'am_anr' | tail -n 100", "shell").then(function (r) {
      if (r.via === "none") return blocked(r.why);
      var l = String(r.out).trim().split("\n").filter(Boolean);
      return res(l.length ? ST.FAIL : ST.PASS, EV.DEV, l.length ? l.length + " ANRs in the event log" : "No ANRs in the event log", cut(r.out, LOGKEEP) || "(empty)");
    }); } });

  /* imported material */
  def({ id: "mat.unpack", area: "Imported material", name: "Unpack the archive into the sandbox", env: "termux", on: function (t) { return isItem(t); },
    why: "An archive is unpacked once into unpacked/<kind>/<name> so the other checks can read its files; the copy you imported stays as it is.",
    run: function (ctx) { var x = ctx.target.item;
      return termux('I=' + itemPath(x) + '; U=' + unpackPath(x) + '\n[ -d "$I" ] && { echo __DIR; exit 0; }\n[ -d "$U" ] && { echo "__DONE $(find "$U" -type f | wc -l)"; exit 0; }\nmkdir -p "$U"\n'
        + 'if tar -tf "$I" >/dev/null 2>&1; then timeout ' + secs() * 5 + ' tar -xf "$I" -C "$U" 2>&1 | tail -n 3; elif unzip -l "$I" >/dev/null 2>&1; then timeout ' + secs() * 5 + ' unzip -q "$I" -d "$U" 2>&1 | tail -n 3; else rmdir "$U"; echo __NOTARC; exit 0; fi\necho "__N $(find "$U" -type f | wc -l)"').then(function (r) {
        if (r.via === "none") return blocked(r.why);
        var t = r.out;
        if (/__DIR/.test(t)) return res(ST.NOT, EV.NONE, "A folder: nothing to unpack.", t);
        if (/__NOTARC/.test(t)) return res(ST.NOT, EV.NONE, "Not a tar or zip archive: the checks read the file itself.", t);
        var m = t.match(/__(?:N|DONE) (\d+)/); return m && Number(m[1]) > 0 ? res(ST.PASS, EV.HOST, m[1] + " files in unpacked/" + x.kind + "/" + x.name + (/__DONE/.test(t) ? " (unpacked earlier)" : ""), t) : res(ST.FAIL, EV.HOST, "The archive did not unpack.", t);
      }); } });
  def({ id: "mat.kver", area: "Imported material", name: "Kernel source version vs this phone's kernel", env: "termux", on: function (t) { return isItem(t) && t.item.kind === "kernel"; },
    why: "The tree's Makefile names VERSION, PATCHLEVEL and SUBLEVEL; a different major.minor is a different kernel line from the one running.",
    run: function (ctx) { var x = ctx.target.item;
      return Promise.all([props(ctx), termux(workDirSh(x) + '\nM=$(find "$W" -maxdepth 3 -name Makefile 2>/dev/null | while read f; do grep -q "^PATCHLEVEL" "$f" && { echo "$f"; break; }; done)\n[ -n "$M" ] || { echo __NOMK; exit 0; }\necho "MK=$M"; grep -E "^(VERSION|PATCHLEVEL|SUBLEVEL|EXTRAVERSION) *=" "$M"')]).then(function (a) {
        var p = a[0], r = a[1]; if (r.via === "none") return blocked(r.why);
        if (/__NOMK/.test(r.out)) return res(ST.FAIL, EV.SRC, "No kernel Makefile (with PATCHLEVEL) in the top three folders: this does not look like a kernel tree.", r.out);
        var g = function (k) { var m = r.out.match(new RegExp("^" + k + " *= *(\\S*)", "m")); return m ? m[1] : ""; }, v = g("VERSION") + "." + g("PATCHLEVEL") + "." + g("SUBLEVEL");
        var pm = String(p.uname || "").match(/^(\d+)\.(\d+)\.(\d+)/);
        if (!pm) return res(ST.UNK, EV.SRC, "Tree is Linux " + v + "; the phone's kernel release could not be read to compare.", r.out);
        var same = g("VERSION") === pm[1] && g("PATCHLEVEL") === pm[2];
        return res(same ? ST.PASS : ST.FAIL, EV.SRC, "Tree " + v + " · phone " + pm[0] + (same ? (g("SUBLEVEL") === pm[3] ? " · same release" : " · same line, sublevel differs") : " · a different kernel line"), r.out);
      }); } });
  def({ id: "mat.defconfig", area: "Imported material", name: "arm64 defconfigs in the tree", env: "termux", on: function (t) { return isItem(t) && t.item.kind === "kernel"; },
    why: "A phone kernel builds from a defconfig in arch/arm64/configs (or a GKI fragment); without one the tree cannot be configured for this phone.",
    run: function (ctx) { return termux(workDirSh(ctx.target.item) + '\nC=$(find "$W" -maxdepth 4 -type d -path "*arch/arm64/configs" | head -n 1)\n[ -n "$C" ] || { echo __NOC; exit 0; }\nfind "$C" -maxdepth 2 -type f \\( -name "*defconfig" -o -name "*.fragment" -o -name "*.config" \\) | sed "s#^$C/##" | sort | head -n 200').then(function (r) {
      if (r.via === "none") return blocked(r.why);
      if (/__NOC/.test(r.out)) return res(ST.FAIL, EV.SRC, "No arch/arm64/configs folder.", r.out);
      var l = r.out.trim().split("\n").filter(Boolean); return res(l.length ? ST.PASS : ST.FAIL, EV.SRC, l.length + " configs" + (l.length ? ": " + l.slice(0, 6).join(", ") + (l.length > 6 ? "…" : "") : ""), r.out);
    }); } });
  var ANDROID_FILES = "\\( -name '*.rc' -o -name '*.te' -o -name '*_contexts' -o -name 'manifest*.xml' -o -name 'compatibility_matrix*.xml' -o -name 'Android.bp' -o -name 'Android.mk' -o -name '*.dts' -o -name '*.dtsi' -o -name 'Kconfig' -o -name 'AndroidManifest.xml' -o -name 'device.mk' -o -name 'BoardConfig*.mk' \\)";
  def({ id: "mat.static", area: "Imported material", name: "Android files: format and cross-file checks", env: "termux", on: function (t) { return isItem(t); },
    why: "Android Lab's parsers read init .rc, SELinux .te and contexts, VINTF, Android.bp/.mk, device tree and Kconfig, then check them against each other (a service's binary, a domain, a label, a HAL entry).",
    run: function (ctx) {
      var A = W.MeridianAndroidEng; if (!A || !A.check) return Promise.resolve(blocked("Android Lab's engineering layer (meridian-android-eng.js) is not loaded."));
      return termux(workDirSh(ctx.target.item) + '\ncd "$W" 2>/dev/null || { echo __NODIR; exit 0; }\nfind . -type f ' + ANDROID_FILES + ' -size -96k 2>/dev/null | sed "s#^\\./##" | awk \'{p=5} /\\.rc$|\\.te$|_contexts$/{p=1} /manifest|matrix/{p=2} /Android\\.bp|\\.mk$/{p=3} {print p" "$0}\' | sort -n | head -n 40 | cut -d" " -f2- | while IFS= read -r f; do echo "__F $f"; base64 -w0 "$f" 2>/dev/null || base64 "$f" | tr -d "\\n"; echo; done').then(function (r) {
        if (r.via === "none") return blocked(r.why);
        if (/__NODIR/.test(r.out)) return res(ST.NOT, EV.NONE, "A single file that is not an archive: there is no tree to check.", r.out);
        var files = [], total = 0;
        r.out.split("__F ").slice(1).forEach(function (b) { var nl = b.indexOf("\n"), p = b.slice(0, nl).trim(), body = b.slice(nl + 1).split("\n")[0].trim(); if (!/^[A-Za-z0-9_][A-Za-z0-9_.+@,\/-]*$/.test(p) || p.split("/").indexOf("..") >= 0) return;
          var text = ""; try { text = decodeURIComponent(escape(W.atob(body))); } catch (e) { try { text = W.atob(body); } catch (e2) { return; } } if (total + text.length > 390000) return; total += text.length; files.push({ path: p, text: text }); });
        if (!files.length) return res(ST.NOT, EV.NONE, "No Android files (init .rc, SELinux, VINTF, Android.bp/.mk, device tree, Kconfig) in this material.", "");
        var c = A.check(files); if (!c.ok) return res(ST.UNK, EV.SRC, c.why, "");
        var lines = []; c.files.forEach(function (f) { f.findings.forEach(function (x) { lines.push(x.level.toUpperCase() + "  " + x.file + ":" + x.line + "  " + x.rule + "  " + x.msg); }); });
        (c.cross || []).forEach(function (x) { lines.push("CROSS " + x.level.toUpperCase() + "  " + x.file + ":" + x.line + "  " + x.rule + "  " + x.msg); });
        return res(c.errors ? ST.FAIL : ST.PASS, EV.SRC, files.length + " files checked · " + c.errors + " errors · " + c.warnings + " warnings (Android Lab's own parsers; the real tools run in Repro)", cut(lines.join("\n") || "No findings.", 8000));
      }); } });
  def({ id: "mat.elf", area: "Imported material", name: "Libraries and binaries: missing dependencies and wrong architecture", env: "termux", on: function (t) { return isItem(t); },
    why: "Every NEEDED library of every ELF file must exist in the material or on this phone; a 32-bit file in a lib64 folder, or a non-ARM file, cannot load here.",
    run: function (ctx) {
      return tools(ctx).then(function (o) {
        var re = o["llvm-readelf"] || o.readelf; if (!re) return blocked("readelf is not installed in Termux (pkg install binutils, or llvm for llvm-readelf).");
        return termux(workDirSh(ctx.target.item) + '\nR=' + q(re) + '\ncd "$W" 2>/dev/null || { echo __NODIR; exit 0; }\nfind . -type f \\( -name "*.so" -o -path "*/bin/*" -o -path "*/xbin/*" \\) 2>/dev/null | head -n 2500 | while IFS= read -r f; do h=$("$R" -h "$f" 2>/dev/null) || continue; c=$(echo "$h" | awk -F: "/Class:/{gsub(/ /,\\"\\",\\$2); print \\$2}"); m=$(echo "$h" | awk -F: "/Machine:/{sub(/^ +/,\\"\\",\\$2); print \\$2}"); echo "E|$f|$c|$m"; "$R" -d "$f" 2>/dev/null | sed -n "s/.*Shared library: \\[\\(.*\\)\\]/N|\\1/p"; done\necho __SYS\nls /system/lib64 /system/lib /vendor/lib64 /vendor/lib /vendor/lib64/hw /system_ext/lib64 /product/lib64 /odm/lib64 /apex/*/lib64 /apex/*/lib64/bionic /apex/com.android.runtime/lib64/bionic 2>/dev/null | grep "\\.so$" | sort -u').then(function (r) {
          if (r.via === "none") return blocked(r.why);
          if (/__NODIR/.test(r.out)) return res(ST.NOT, EV.NONE, "A single file that is not an archive.", "");
          var parts = r.out.split("__SYS"), sys = {}, mine = {}, elfs = [], cur = null;
          (parts[1] || "").split("\n").forEach(function (l) { l = l.trim(); if (l) sys[l] = 1; });
          parts[0].split("\n").forEach(function (l) { var a = l.split("|"); if (a[0] === "E") { cur = { f: a[1], cls: a[2], mach: a[3], need: [] }; elfs.push(cur); mine[a[1].split("/").pop()] = 1; } else if (a[0] === "N" && cur) cur.need.push(a[1]); });
          if (!elfs.length) return res(ST.NOT, EV.NONE, "No ELF libraries or binaries in this material.", "");
          var miss = {}, arch = [];
          elfs.forEach(function (e) { e.need.forEach(function (n) { if (!mine[n] && !sys[n]) (miss[n] = miss[n] || []).push(e.f); });
            if (/lib64\//.test(e.f) && e.cls && e.cls !== "ELF64") arch.push(e.f + " is " + e.cls + " in a lib64 folder");
            if (e.mach && !/AArch64|ARM/i.test(e.mach)) arch.push(e.f + " is built for " + e.mach); });
          var mk = Object.keys(miss).sort(function (a, b) { return miss[b].length - miss[a].length; }), sysN = Object.keys(sys).length;
          var log = (mk.length ? "Missing (needed by):\n" + mk.slice(0, 80).map(function (n) { return n + "  ← " + miss[n].slice(0, 4).join(", ") + (miss[n].length > 4 ? " +" + (miss[n].length - 4) : ""); }).join("\n") + "\n\n" : "") + (arch.length ? "Architecture:\n" + arch.slice(0, 60).join("\n") : "");
          return res(mk.length || arch.length ? ST.FAIL : ST.PASS, sysN ? EV.SRC : EV.SRC, elfs.length + " ELF files · " + mk.length + " missing libraries · " + arch.length + " architecture problems" + (sysN ? " · checked against " + sysN + " libraries on this phone" : " · this phone's lib folders could not be listed, only the material itself"), log || "Every NEEDED library was found.");
        });
      }); } });
  def({ id: "mat.ko", area: "Imported material", name: "Kernel modules (.ko) vs the running kernel (vermagic)", env: "termux", on: function (t) { return isItem(t); },
    why: "A module loads only into the kernel release named in its vermagic; any other release refuses it.",
    run: function (ctx) { return Promise.all([props(ctx), termux(workDirSh(ctx.target.item) + '\ncd "$W" 2>/dev/null || { [ -f "$W" ] && case "$W" in *.ko) grep -a -o "vermagic=[^[:cntrl:]]*" "$W" | head -n 1 | sed "s#^#$(basename "$W")|#"; esac; exit 0; }\nfind . -name "*.ko" 2>/dev/null | head -n 800 | while IFS= read -r f; do v=$(grep -a -o "vermagic=[^[:cntrl:]]*" "$f" | head -n 1); echo "$f|$v"; done')]).then(function (a) {
      var p = a[0], r = a[1]; if (r.via === "none") return blocked(r.why);
      var rows = r.out.trim().split("\n").filter(function (l) { return l.indexOf("|") > 0; }); if (!rows.length) return res(ST.NOT, EV.NONE, "No .ko files in this material.", "");
      if (!p.uname) return res(ST.UNK, EV.SRC, rows.length + " modules found; the running kernel's release could not be read.", r.out);
      var bad = rows.filter(function (l) { var v = (l.split("|")[1] || "").replace(/^vermagic=/, "").split(" ")[0]; return v !== p.uname; });
      return res(bad.length ? ST.FAIL : ST.PASS, EV.SRC, rows.length + " modules · " + (rows.length - bad.length) + " match " + p.uname + " · " + bad.length + " do not", (bad.length ? "Do not match:\n" + bad.slice(0, 80).join("\n") : "All match.") + "\nRunning: " + p.uname);
    }); } });
  def({ id: "mat.vsack", area: "Imported material", name: "Kernel tree vs the Android Common Kernel", env: "termux", on: function (t) { return isItem(t) && t.item.kind === "kernel"; },
    why: "What the maker changed against the Android Common Kernel: files only in one tree, and files that differ.",
    run: function (ctx) { var lib = W.MeridianLabsLibrary ? W.MeridianLabsLibrary.sources().filter(function (s) { return s.id === "ack" && s.got; })[0] : null;
      if (!lib) return Promise.resolve(blocked("The Android Common Kernel is not fetched in this session: Labs › Library › Android Common Kernel › Fetch into the sandbox."));
      return tools(ctx).then(function (o) { if (!o.diff) return blocked(need(ctx, "diff", "diffutils"));
        return termux(workDirSh(ctx.target.item) + '\nK=$(find "$W" -maxdepth 3 -name Makefile 2>/dev/null | while read f; do grep -q "^PATCHLEVEL" "$f" && { dirname "$f"; break; }; done)\n[ -n "$K" ] || { echo __NOK; exit 0; }\nA=' + sbq("library/ack") + '\ntimeout ' + secs() * 3 + ' diff -rq --exclude=.git "$A" "$K" > ' + sbq("vsack.txt") + ' 2>&1\necho "D=$(grep -c " differ$" ' + sbq("vsack.txt") + ')"; echo "A=$(grep -c "^Only in $A" ' + sbq("vsack.txt") + ')"; echo "K=$(grep -c "^Only in $K" ' + sbq("vsack.txt") + ')"; head -n 120 ' + sbq("vsack.txt")).then(function (r) {
          if (r.via === "none") return blocked(r.why);
          if (/__NOK/.test(r.out)) return res(ST.FAIL, EV.SRC, "No kernel Makefile in the imported tree.", r.out);
          var g = function (k) { var m = r.out.match(new RegExp("^" + k + "=(\\d+)", "m")); return m ? Number(m[1]) : 0; };
          return res(ST.PASS, EV.SRC, g("D") + " files differ · " + g("K") + " only in your tree · " + g("A") + " only in the common kernel (" + lib.branch + " @ " + lib.got.commit.slice(0, 12) + "). Full list: vsack.txt in the session.", r.out);
        }); });
    } });

  /* a source from the Library */
  def({ id: "src.reach", area: "Source", name: "The source answers and the branch exists", env: "termux", on: function (t) { return isLib(t); },
    why: "git ls-remote asks the server for the branch: the address works, and the branch the Library names is really there.",
    run: function (ctx) { var s = ctx.target.lib; if (!s.git) return Promise.resolve(res(ST.NOT, EV.NONE, "A web page, not a git repository: open it to read it.", s.url));
      return tools(ctx).then(function (o) { if (!o.git) return blocked(need(ctx, "git"));
        var br = /^[\w.\/-]+$/.test(s.branch) ? s.branch : "";
        return termux('timeout 90 git ls-remote --heads ' + q(s.url) + (br ? " " + q(br) : "") + ' 2>&1 | head -n 20').then(function (r) {
          if (r.via === "none") return blocked(r.why);
          if (/Could not resolve host|unable to access|Network is unreachable|timed out/i.test(r.out)) return blocked("No network to " + s.url + ": " + r.out.trim().split("\n").pop());
          var hit = r.out.split("\n").filter(function (l) { return /^[0-9a-f]{40}\s+refs\/heads\//.test(l); });
          return hit.length ? res(ST.PASS, EV.HOST, (br ? br + " is at " + hit[0].slice(0, 12) : hit.length + " branches answered"), r.out) : res(ST.FAIL, EV.HOST, br ? "The server answered, but has no branch " + br : "No branches answered", r.out);
        }); }); } });
  var LIC = { "GPL-2.0": /GNU GENERAL PUBLIC LICENSE\s+Version 2/i, "GPL-3.0": /GNU GENERAL PUBLIC LICENSE\s+Version 3/i, "Apache-2.0": /Apache License\s+Version 2\.0/i, "MIT": /MIT License|Permission is hereby granted, free of charge/i, "BSD-3-Clause": /Redistribution and use in source and binary forms/i, "LGPL-2.1": /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 2\.1/i };
  def({ id: "src.license", area: "Source", name: "The license file says what the Library claims", env: "termux", on: function (t) { return isLib(t); },
    why: "The Library's license line is checked against the LICENSE or COPYING file in the fetched tree.",
    run: function (ctx) { var s = ctx.target.lib; if (!s.got) return Promise.resolve(blocked("Not fetched yet: Library › " + s.name + " › Fetch into the sandbox."));
      var want = Object.keys(LIC).filter(function (k) { return s.lic.indexOf(k) >= 0; });
      if (!want.length) return Promise.resolve(res(ST.UNK, EV.NONE, "The Library's license line (" + s.lic + ") names no license this check knows; read the file yourself.", ""));
      return termux('cd ' + sbq("library/" + s.id) + ' 2>/dev/null || { echo __NODIR; exit 0; }\nfor f in COPYING LICENSE LICENSE.md LICENSE.txt LICENCE; do [ -f "$f" ] && { echo "__L $f"; head -c 6000 "$f"; echo; }; done; ls LICENSES 2>/dev/null | head -n 20').then(function (r) {
        if (r.via === "none") return blocked(r.why);
        if (/__NODIR/.test(r.out)) return blocked("The fetched folder is gone from this session; fetch it again.");
        if (!/__L /.test(r.out)) return res(ST.FAIL, EV.SRC, "No COPYING or LICENSE file at the top of the tree.", r.out);
        var hit = want.filter(function (k) { return LIC[k].test(r.out); });
        return hit.length ? res(ST.PASS, EV.SRC, "The license file matches " + hit.join(", "), cut(r.out, 3000)) : res(ST.FAIL, EV.SRC, "The license file does not match " + want.join(" or "), cut(r.out, 3000));
      }); } });
  def({ id: "src.fsck", area: "Source", name: "Fetched objects are intact (git fsck)", env: "termux", on: function (t) { return isLib(t); },
    why: "git fsck checks every object of the fetched commit against its hash.",
    run: function (ctx) { var s = ctx.target.lib; if (!s.got) return Promise.resolve(blocked("Not fetched yet."));
      return tools(ctx).then(function (o) { if (!o.git) return blocked(need(ctx, "git"));
        return termux('cd ' + sbq("library/" + s.id) + ' 2>/dev/null || { echo __NODIR; exit 0; }\necho "HEAD=$(git rev-parse HEAD)"\ntimeout ' + secs() * 3 + ' git fsck --no-dangling --no-progress 2>&1 | tail -n 20; echo "FSCK=$?"').then(function (r) {
          if (r.via === "none") return blocked(r.why); if (/__NODIR/.test(r.out)) return blocked("The fetched folder is gone from this session.");
          var head = (r.out.match(/^HEAD=([0-9a-f]{40})/m) || [0, ""])[1], bad = /error|missing|corrupt|broken/i.test(r.out.replace(/^HEAD=.*$/m, ""));
          return res(bad ? ST.FAIL : head === s.got.commit ? ST.PASS : ST.UNK, EV.HOST, bad ? "git fsck found problems" : head === s.got.commit ? "Every object checks out; HEAD is still " + head.slice(0, 12) : "fsck is clean, but HEAD (" + head.slice(0, 12) + ") is not the commit recorded at the fetch", r.out);
        }); }); } });
  def({ id: "src.sig", area: "Source", name: "Signed tag of the release", env: "termux", on: function (t) { return isLib(t); },
    why: "A release tag signed by its maintainers proves who made it (git tag -v with their public key).",
    run: function (ctx) { return Promise.resolve(res(ST.NOT, EV.NONE, "Not run: the fetch takes one commit of a branch, which carries no tag. Tag fetching with gpg verification comes in the next phase.", "")); } });

  /* what needs a runner: listed, never skipped in silence */
  [["run.kbuild", "Full kernel build (make Image + modules)", "Builds the imported kernel with its defconfig: real compiler and linker errors, not only static checks.", "A full kernel build takes hours on a phone and can be stopped by Android; it runs on a GitHub runner."],
   ["run.qemu", "Boot the kernel in QEMU", "Boots a built kernel Image in QEMU with a small initramfs and reads its boot log.", "Needs a built kernel Image (the build above) and QEMU; it runs on a GitHub runner."],
   ["run.emu", "Boot an Android image in the emulator", "Boots a system image on the Android emulator with KVM: boot completed, services up, apps install and start, crashes and ANRs.", "Needs KVM, which a phone does not have; GitHub's ubuntu runners have it."],
   ["run.vts", "VTS/CTS test modules against a virtual device", "Runs selected VTS and CTS modules (HAL and kernel interface tests) against the emulator.", "Needs a host with the test suite and an emulator; it runs on a GitHub runner."]].forEach(function (x) {
    def({ id: x[0], area: "Virtual devices and heavy builds", name: x[1], why: x[2], env: "runner", on: function (t) { return t.kind !== "lib"; },
      run: function () {
        /* the emulator and the kernel build run on our runner (meridian-labs-runner.js); QEMU boot and VTS are not in it yet */
        var job = x[0] === "run.emu" ? "emulator" : x[0] === "run.kbuild" ? "kernel" : "";
        if (job && W.MeridianLabsRunner) return Promise.resolve(W.MeridianLabsRunner.verdict(job, x[0]));
        return Promise.resolve(blocked("Not in the runner yet. " + x[3])); } });
  });

  /* ---------------- runs ---------------- */
  /* 3.0.20 the run into Core (MeridianMind): one episode for the run, one outcome per decided test; without Core the screen's
     cache is all there is, said in the run (core: false) */
  function toCore(run) {
    var E = W.MeridianEngines; run.core = false;
    var rs = (run.results || run.items || []).map(function (x) { var r = x.r || x; return { id: x.id || (x.def && x.def.id) || r.id, status: r.status, evidence: r.evidence, detail: String(r.detail || r.summary || "").slice(0, 240) }; });
    if (!E || typeof E.ask !== "function") return;
    var pass = rs.filter(function (x) { return x.status === "PASS"; }).length, fail = rs.filter(function (x) { return x.status === "FAIL"; }).length;
    var ev = "labs run " + run.id + ": " + pass + " PASS, " + fail + " FAIL";
    var ep = { slot: "android", prompt: "Labs test run on " + (run.target || "this phone") + " (" + rs.length + " tests)", reply: JSON.stringify(rs).slice(0, 12000), model: "labs", reward: fail === 0 && pass > 0 ? 1 : 0, evidence: ev };
    try {
      E.ask("knowledge", "keep", { episode: ep, evidence: ev }, { from: "labs" }).then(function (r) {
        run.core = !!(r && r.state === "done");
        if (r && r.output && r.output.id) run.coreId = r.output.id;
        saveRuns();
      }, function () { run.core = false; });
    } catch (e) { run.core = false; }
    /* each decided test, under this app's own name (Core refuses a name that an app gives itself) */
    rs.forEach(function (x) { if (x.status === "PASS" || x.status === "FAIL") E.ask("knowledge", "outcome", { action: "labs:" + String(x.id || "test"), ctx: String(run.target || "phone"), reward: x.status === "PASS" ? 1 : 0, evidence: String(x.evidence || "") + " " + x.detail }, { from: "labs" }); });
  }
  function loadRuns() { try { return JSON.parse(W.localStorage.getItem(KEY) || "[]") || []; } catch (e) { return []; } }
  var RUNS = loadRuns();
  function saveRuns() { try { W.localStorage.setItem(KEY, JSON.stringify(RUNS.slice(-MAXRUNS))); } catch (e) { RUNS = RUNS.slice(-10); try { W.localStorage.setItem(KEY, JSON.stringify(RUNS)); } catch (e2) { } } }
  var S = { key: "phone", plan: [], run: null, busy: false, stop: false, cur: "", open: {}, feed: { on: false, gap: 300, cycles: 0, n: 0, timer: 0, next: 0 }, size: null };
  function target() { return targets().filter(function (t) { return t.key === S.key; })[0] || targets()[0]; }
  function discover() {
    var t = target();
    S.plan = T.filter(function (d) { try { return d.on(t); } catch (e) { return false; } }).map(function (d) { return { def: d, r: null }; });
    paint(); return S.plan;
  }
  function last(key) { for (var i = RUNS.length - 1; i >= 0; i--) if (RUNS[i].target === key) return RUNS[i]; return null; }
  function withTimeout(p, ms) { return new Promise(function (ok) { var done = false, tm = setTimeout(function () { if (!done) { done = true; ok(res(ST.UNK, EV.NONE, "No answer in " + Math.round(ms / 1000) + " s: the result is unknown, not a failure.", "")); } }, ms);
    p.then(function (r) { if (!done) { done = true; clearTimeout(tm); ok(r); } }, function (e) { if (!done) { done = true; clearTimeout(tm); ok(res(ST.UNK, EV.NONE, "The test itself failed to run: " + (e && e.message || e), String(e && e.stack || ""))); } }); }); }
  function runAll() {
    if (S.busy) return Promise.resolve(null);
    if (!S.plan.length) discover();
    var t = target(), ctx = { target: t }, prev = last(t.key), started = now(), i = 0, depth = 0;
    S.busy = true; S.stop = false;
    S.run = { id: "r" + started.toString(36), at: started, target: t.key, name: t.name, level: level(), results: [] };
    S.plan.forEach(function (p) { p.r = null; });
    try { if (W.MeridianTelemetry) W.MeridianTelemetry.want(true, "labs-run"); } catch (e) { }
    paint();
    function step() {
      if (S.stop || i >= S.plan.length) return finish();
      var p = S.plan[i++], d = p.def, t0 = now(); S.cur = d.id; p.r = { status: "RUNNING" }; paintRow(p);
      return withTimeout(d.run(ctx), secs() * 1000 + 15000).then(function (r) {
        r.ms = now() - t0; r.at = t0; r.id = d.id;
        var pr = prev ? prev.results.filter(function (x) { return x.id === d.id; })[0] : null;
        if (pr && pr.status === ST.PASS && r.status === ST.FAIL) r.change = "regression";
        else if (pr && pr.status === ST.FAIL && r.status === ST.PASS) r.change = "fixed";
        p.r = r; S.run.results.push({ id: d.id, name: d.name, area: d.area, env: d.env, status: r.status, evidence: r.evidence, detail: r.detail, log: cut(r.log, LOGKEEP), ms: r.ms, at: r.at, change: r.change || "", follow: !!d.follow });
        if (r.follow && r.follow.length && depth < 3) { depth++; r.follow.forEach(function (f) { if (!S.plan.some(function (x) { return x.def.id === f.id; })) S.plan.splice(i, 0, { def: f, r: null }); }); }
        paintRow(p); paintSum(); return step();
      });
    }
    function finish() {
      S.busy = false; S.cur = "";
      S.run.ms = now() - started; S.run.stopped = S.stop; S.run.counts = counts(S.run.results);
      RUNS.push(S.run); saveRuns(); toCore(S.run); writeReport(S.run); sizeRead();
      try { if (W.MeridianTelemetry) W.MeridianTelemetry.want(false, "labs-run"); } catch (e) { }
      paint(); return S.run;
    }
    return step();
  }
  function counts(rs) { var c = { PASS: 0, FAIL: 0, BLOCKED: 0, "NOT TESTED": 0, UNKNOWN: 0, regression: 0, fixed: 0 }; rs.forEach(function (r) { c[r.status] = (c[r.status] || 0) + 1; if (r.change) c[r.change]++; }); return c; }
  function md(run) {
    var c = run.counts || counts(run.results), L = ["# Labs report: " + run.name, "", "Run " + run.id + " · " + new Date(run.at).toISOString() + " · " + Math.round((run.ms || 0) / 1000) + " s · access level " + run.level + (run.stopped ? " · stopped by you" : ""), "",
      "PASS " + c.PASS + " · FAIL " + c.FAIL + " · BLOCKED " + c.BLOCKED + " · NOT TESTED " + c["NOT TESTED"] + " · UNKNOWN " + c.UNKNOWN + (c.regression ? " · regressions " + c.regression : "") + (c.fixed ? " · fixed " + c.fixed : ""), ""];
    AREAS.forEach(function (a) { var rs = run.results.filter(function (r) { return r.area === a; }); if (!rs.length) return; L.push("## " + a, "");
      rs.forEach(function (r) { L.push("- **" + r.status + "** · " + r.evidence + " · " + r.name + (r.change ? " · " + r.change.toUpperCase() : "") + "  ", "  " + r.detail); }); L.push(""); });
    L.push("Status: PASS ran and passed · FAIL ran and failed · BLOCKED a tool, access level or runner is missing · NOT TESTED nothing was run · UNKNOWN the evidence does not decide.", "Evidence: DEVICE read on the phone · HOST Termux on the phone · SOURCE the files · NONE no evidence.");
    return L.join("\n");
  }
  function b64(s) { try { return W.btoa(unescape(encodeURIComponent(s))); } catch (e) { return ""; } }
  function writeReport(run) {
    var dir = sbq("runs/" + run.id), j = b64(JSON.stringify(run, null, 1)), m = b64(md(run));
    if (!j || j.length > 600000) return;
    termux("mkdir -p " + dir + " && printf %s " + q(j) + " | base64 -d > " + dir + "/report.json && printf %s " + q(m) + " | base64 -d > " + dir + "/report.md && echo __OK").then(function (r) { run.saved = /__OK/.test(r.out) ? sandbox() + "/runs/" + run.id : ""; saveRuns(); paintSum(); });
  }

  /* ---------------- the Android Auto feed ---------------- */
  function feedOn(on) {
    var F = S.feed; F.on = !!on; clearTimeout(F.timer); F.timer = 0; F.next = 0;
    if (F.on) { F.n = 0; cycle(); } else { S.stop = true; }
    paint();
  }
  function cycle() {
    var F = S.feed; if (!F.on) return;
    discover();
    runAll().then(function () {
      F.n++; if (!F.on) return;
      if (F.cycles && F.n >= F.cycles) { F.on = false; say("Android Auto feed: " + F.n + " cycles done."); paint(); return; }
      F.next = now() + F.gap * 1000; F.timer = setTimeout(cycle, F.gap * 1000); paint();
    });
  }

  /* ---------------- storage ---------------- */
  function sizeRead() {
    termux('B=$HOME/.meridian/labs; [ -d "$B" ] || { echo __NONE; exit 0; }\ndu -sk "$B"/* 2>/dev/null | sort -rn | head -n 30\necho "FREE=$(df -k "$HOME" | awk \'NR==2{print $4}\')"').then(function (r) {
      if (r.via === "none") return;
      var rows = [], free = (r.out.match(/^FREE=(\d+)/m) || [0, 0])[1];
      r.out.split("\n").forEach(function (l) { var m = l.match(/^(\d+)\s+.*\/([^/]+)$/); if (m) rows.push({ kb: Number(m[1]), sid: m[2] }); });
      S.size = { rows: rows, free: Number(free), at: now() }; paintMeters();
    });
  }
  function clean(sidToGo) {
    if (!/^lab-[\w-]+$/.test(sidToGo)) return;
    if (sandbox().split("/").pop() === sidToGo) { say("That is the session in use; start a new session first."); return; }
    termux('rm -rf -- "$HOME/.meridian/labs/' + sidToGo + '" && echo __OK').then(function (r) { say(/__OK/.test(r.out) ? "Removed session " + sidToGo + "." : "Termux did not remove it."); sizeRead(); });
  }

  /* ---------------- the page ---------------- */
  function kb(n) { n = Number(n) || 0; return n >= 1048576 ? (n / 1048576).toFixed(2) + " GB" : n >= 1024 ? (n / 1024).toFixed(1) + " MB" : n + " KB"; }
  function chip(s) { var c = s === ST.PASS ? "ok" : s === ST.FAIL ? "er" : s === ST.BLOCKED ? "bl" : s === "RUNNING" ? "run" : s === ST.UNK ? "un" : "nt"; return '<span class="lte-st ' + c + '">' + E(s === "RUNNING" ? "running…" : s || ST.NOT) + '</span>'; }
  function metersHtml() {
    var d = null; try { d = W.MeridianTelemetry ? W.MeridianTelemetry.fresh() : null; } catch (e) { }
    var f = function (x) { return x != null ? Number(x).toFixed(1) + " °C" : "—"; }, m = d && d.memTotal ? Math.round((1 - d.memAvail / d.memTotal) * 100) : null;
    var z = S.size, used = z ? z.rows.reduce(function (a, r) { return a + r.kb; }, 0) : null;
    return '<div class="lte-meters" id="ltemeters"><div><small>CPU</small><b>' + (d ? f(d.cpu) : "—") + '</b></div><div><small>GPU</small><b>' + (d ? f(d.gpu) : "—") + '</b></div><div><small>Battery</small><b>' + (d ? f(d.battery) : "—") + '</b></div>'
      + '<div><small>RAM used</small><b>' + (m != null ? m + " %" : "—") + '</b></div><div><small>Labs sandbox</small><b>' + (used != null ? kb(used) : "—") + '</b></div><div><small>Free</small><b>' + (z ? kb(z.free) : "—") + '</b></div>'
      + (d ? '' : '<p class="lte-fine">' + (W.MeridianTelemetry ? "Waiting for Meridian Core's readings…" : "Meridian Core's readings are not in this build.") + '</p>') + '</div>';
  }
  function rowHtml(p) {
    var d = p.def, r = p.r, open = S.open[d.id];
    return '<div class="lte-row' + (r && r.change ? " " + r.change : "") + '" id="lter-' + E(d.id) + '"><button type="button" class="lte-h" data-lte="open" data-id="' + E(d.id) + '" aria-expanded="' + !!open + '">' + chip(r && r.status) + '<span class="lte-n"><b>' + E(d.name) + (d.follow ? ' <i class="lte-tag">follow-up</i>' : '') + (r && r.change ? ' <i class="lte-tag ' + r.change + '">' + E(r.change) + '</i>' : '') + '</b>'
      + (r && r.detail ? '<small>' + E(r.detail) + '</small>' : '<small>' + E(d.why) + '</small>') + '</span>' + (r && r.evidence ? '<span class="lte-ev">' + E(r.evidence) + '</span>' : '') + '</button>'
      + (open ? '<div class="lte-body"><p class="lte-fine">' + E(d.why) + '</p><p class="lte-fine">Runs on: ' + E(d.env === "device" ? "the phone (" + (d.needs === "app" ? "any app may read it" : d.needs === "root" ? "root" : "Meridian Core's helper") + ")" : d.env === "termux" ? "Termux on the phone" : "a GitHub runner") + (r && r.ms != null ? " · " + (r.ms / 1000).toFixed(1) + " s" : "") + '</p>'
        + (r && r.log ? '<pre class="lbx-out">' + E(cut(r.log, LOGKEEP)) + '</pre>' : '') + (r && (r.status === ST.FAIL || r.status === ST.UNK) && r.log ? '<div class="lbx-row"><button type="button" class="ghost" data-lte="fix" data-id="' + E(d.id) + '">Open in the Fixer</button></div>' : '') + '</div>' : '') + '</div>';
  }
  function sumHtml() {
    var rs = S.plan.filter(function (p) { return p.r && p.r.status !== "RUNNING"; }).map(function (p) { return p.r; }), c = counts(rs), run = S.run;
    return '<div class="lte-sum" id="ltesum"><span class="lte-st ok">PASS ' + c.PASS + '</span><span class="lte-st er">FAIL ' + c.FAIL + '</span><span class="lte-st bl">BLOCKED ' + c.BLOCKED + '</span><span class="lte-st nt">NOT TESTED ' + (c["NOT TESTED"] + S.plan.filter(function (p) { return !p.r; }).length) + '</span><span class="lte-st un">UNKNOWN ' + c.UNKNOWN + '</span>'
      + (c.regression ? '<span class="lte-st er">regressions ' + c.regression + '</span>' : '') + (c.fixed ? '<span class="lte-st ok">fixed ' + c.fixed + '</span>' : '')
      + (S.busy ? '<p class="lte-fine">Running ' + E(S.cur) + '…</p>' : run && run.saved ? '<p class="lte-fine">Report: <code>' + E(run.saved) + '/report.md</code> and report.json</p>' : '') + '</div>';
  }
  function html() {
    if (!S.plan.length || S.planKey !== S.key) { S.planKey = S.key; discover(); }
    setTimeout(after, 0);
    var t = target(), F = S.feed, groups = AREAS.map(function (a) { var ps = S.plan.filter(function (p) { return p.def.area === a; }); return ps.length ? '<section class="pmcard lte-area"><b class="pmlbl">' + E(a) + ' (' + ps.length + ')</b>' + ps.map(rowHtml).join("") + '</section>' : ""; }).join("");
    return '<div id="lbxtest" class="lte">'
      + '<section class="pmcard"><b class="pmlbl">What to test</b><label class="lbx-l">Target<select id="ltetarget">' + targets().map(function (x) { return '<option value="' + E(x.key) + '"' + (x.key === t.key ? " selected" : "") + '>' + E(x.name + " · " + x.note) + '</option>'; }).join("") + '</select></label>'
      + '<div class="lbx-row"><button type="button" class="ghost" data-lte="discover"' + (S.busy ? " disabled" : "") + '>Discover tests</button><button type="button" class="btn" data-lte="run"' + (S.busy ? " disabled" : "") + '>Run all (' + S.plan.length + ')</button>' + (S.busy ? '<button type="button" class="ghost" data-lte="stop">Stop</button>' : '') + '</div>'
      + '<p class="lte-fine">Access: ' + E(level() === "root" ? "root (Meridian Core)" : level() === "shell" ? "Meridian Core's helper, shell user" : "no helper: phone tests that need it are blocked") + '. Every test reads only; nothing on the phone is changed.</p></section>'
      + '<section class="pmcard pmgen lte-feed"><div class="gnhead"><div><span class="gnkick">Android Auto feed</span><b class="pmlbl">Test again and again</b></div><button type="button" class="gnsw" role="switch" data-lte="feed" aria-checked="' + F.on + '"><i></i><span>Auto feed</span></button></div>'
      + '<p class="pmfine">Each cycle discovers again (new material, a fetched source, a new access level), runs every test and the follow-ups a failure asks for, and compares with the last run: a PASS that turns FAIL is a regression.</p>'
      + '<label class="lbx-sl"><span><b>Pause between cycles</b><output id="ltegapv">' + Math.round(F.gap / 60) + ' min</output></span><input type="range" min="1" max="120" step="1" value="' + Math.round(F.gap / 60) + '" data-lteset="gap" aria-label="Pause between cycles"></label>'
      + '<label class="lbx-sl"><span><b>Cycles</b><output id="ltecycv">' + (F.cycles || "until stopped") + '</output></span><input type="range" min="0" max="100" step="1" value="' + F.cycles + '" data-lteset="cycles" aria-label="Cycles"><small>0 runs until you stop it.</small></label>'
      + (F.on ? '<p class="lte-fine">Cycle ' + (F.n + (S.busy ? 1 : 0)) + (F.cycles ? " of " + F.cycles : "") + (F.next && !S.busy ? " · next at " + new Date(F.next).toLocaleTimeString() : "") + '</p>' : '') + '</section>'
      + (W.MeridianLabsRunner ? W.MeridianLabsRunner.html() : '')
      + '<section class="pmcard"><b class="pmlbl">Readings</b>' + metersHtml() + '</section>'
      + sumHtml() + groups
      + '<section class="pmcard"><b class="pmlbl">Earlier runs (' + RUNS.length + ')</b>' + (RUNS.slice(-8).reverse().map(function (r) { var c = r.counts || counts(r.results); return '<p class="lte-fine"><b>' + E(r.name) + '</b> · ' + E(new Date(r.at).toLocaleString()) + ' · PASS ' + c.PASS + ' · FAIL ' + c.FAIL + ' · BLOCKED ' + c.BLOCKED + ' · UNKNOWN ' + c.UNKNOWN + (c.regression ? ' · <b>regressions ' + c.regression + '</b>' : '') + '</p>'; }).join("") || '<p class="lte-fine">None yet.</p>') + '</section>'
      + storageHtml() + '</div>';
  }
  function storageHtml() {
    var z = S.size; return '<section class="pmcard" id="ltestore"><b class="pmlbl">Sandbox storage</b>' + (z ? z.rows.map(function (r) { return '<div class="lbx-item"><div class="lbx-it"><b>' + E(r.sid) + (sandbox().split("/").pop() === r.sid ? " (in use)" : "") + '</b><span>' + kb(r.kb) + '</span></div>' + (sandbox().split("/").pop() === r.sid ? '' : '<div class="lbx-row"><button type="button" class="ghost" data-lte="clean" data-id="' + E(r.sid) + '">Remove this session</button></div>') + '</div>'; }).join("") || '<p class="lte-fine">No sessions yet.</p>' : '<p class="lte-fine">Reading…</p>')
      + '<p class="lte-fine">Only folders inside ~/.meridian/labs are removed; your originals are never touched.</p></section>';
  }
  function paint() { var el = $("lbxtest"); if (!el) return; var t = D.createElement("div"); t.innerHTML = html(); el.replaceWith(t.firstChild); }
  function paintRow(p) { var el = $("lter-" + p.def.id); if (!el) { paint(); return; } var t = D.createElement("div"); t.innerHTML = rowHtml(p); el.replaceWith(t.firstChild); }
  function paintSum() { var el = $("ltesum"); if (el) { var t = D.createElement("div"); t.innerHTML = sumHtml(); el.replaceWith(t.firstChild); } }
  function paintMeters() { var el = $("ltemeters"); if (el) { var t = D.createElement("div"); t.innerHTML = metersHtml(); el.replaceWith(t.firstChild); } var s = $("ltestore"); if (s) { var u = D.createElement("div"); u.innerHTML = storageHtml(); s.replaceWith(u.firstChild); } }
  function after() { try { if (W.MeridianTelemetry) W.MeridianTelemetry.want(true, "labs"); } catch (e) { } if (!S.size || now() - S.size.at > 60000) sizeRead(); }
  /* Releases Core's reader when the Test tab is hidden, so this keeps running while the page is hidden. */
  W.MeridianClock.every(2, function () { var on = !!$("lbxtest") && !D.hidden; try { if (W.MeridianTelemetry && !on) W.MeridianTelemetry.want(false, "labs"); } catch (e) { } if (on) paintMeters(); }, { name: "lab.meters", hidden: true });

  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-lte]"); if (!b || !b.closest("#lbxtest")) return;
    var a = b.getAttribute("data-lte"), id = b.getAttribute("data-id");
    if (a === "discover") { discover(); say(S.plan.length + " tests fit " + target().name + "."); }
    else if (a === "run") runAll();
    else if (a === "stop") { S.stop = true; if (S.feed.on) feedOn(false); }
    else if (a === "feed") feedOn(!S.feed.on);
    else if (a === "open") { S.open[id] = !S.open[id]; var p = S.plan.filter(function (x) { return x.def.id === id; })[0]; if (p) paintRow(p); }
    else if (a === "fix") { var q2 = S.plan.filter(function (x) { return x.def.id === id; })[0]; if (q2 && q2.r && labs() && labs().fixer) labs().fixer("labs test " + id + ": " + q2.def.name, q2.r.detail + "\n" + q2.r.log); }
    else if (a === "clean") clean(id);
  });
  D.addEventListener("change", function (ev) { if (ev.target && ev.target.id === "ltetarget") { S.key = ev.target.value; S.planKey = ""; paint(); } });
  D.addEventListener("input", function (ev) {
    var r = ev.target, k = r && r.getAttribute && r.getAttribute("data-lteset"); if (!k) return;
    if (k === "gap") { S.feed.gap = Number(r.value) * 60; var o = $("ltegapv"); if (o) o.textContent = r.value + " min"; }
    if (k === "cycles") { S.feed.cycles = Number(r.value); var c = $("ltecycv"); if (c) c.textContent = Number(r.value) || "until stopped"; }
  });

  /* ---------------- look ---------------- */
  var CSS = ".lte{display:flex;flex-direction:column;gap:12px}.lte-fine{margin:6px 0 0;font-size:11.5px;line-height:1.45;color:var(--muted)}"
    + ".lte-meters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.lte-meters div{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:12px;border:1px solid var(--pm-edge)}.lte-meters small{font-size:11px;color:var(--muted)}.lte-meters b{font-variant-numeric:tabular-nums;font-size:15px}.lte-meters p{grid-column:1/-1}"
    + ".lte-sum{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.lte-sum p{flex-basis:100%}"
    + ".lte-st{flex:none;display:inline-block;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:700;letter-spacing:.04em;border:1px solid var(--pm-edge);color:var(--muted);white-space:nowrap}"
    + ".lte-st.ok{border-color:var(--pm-ok);color:var(--pm-ok)}.lte-st.er{border-color:var(--pm-er);color:var(--pm-er)}.lte-st.bl{border-color:var(--pm-warn);color:var(--pm-warn)}.lte-st.un{border-color:var(--accent);color:var(--accent)}.lte-st.run{border-color:var(--accent);color:#04121c;background:var(--accent)}"
    + ".lte-row{border-top:1px solid var(--pm-edge)}.lte-row:first-of-type{border-top:0}.lte-row.regression{box-shadow:inset 3px 0 0 var(--pm-er)}.lte-row.fixed{box-shadow:inset 3px 0 0 var(--pm-ok)}"
    + ".lte-h{display:flex;align-items:flex-start;gap:10px;width:100%;padding:10px 0;background:none;border:0;color:var(--fg);text-align:left;min-height:44px}.lte-n{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}.lte-n b{font-size:13.5px}.lte-n small{font-size:11.5px;color:var(--muted);line-height:1.4;overflow-wrap:anywhere}"
    + ".lte-ev{flex:none;font:10.5px ui-monospace,monospace;color:var(--muted)}.lte-tag{font-style:normal;font-size:10px;font-weight:600;padding:1px 6px;border-radius:999px;border:1px solid var(--pm-edge);color:var(--muted)}.lte-tag.regression{border-color:var(--pm-er);color:var(--pm-er)}.lte-tag.fixed{border-color:var(--pm-ok);color:var(--pm-ok)}"
    + ".lte-body{padding:0 0 12px}";
  (function () { var st = D.createElement("style"); st.id = "lte-css"; st.textContent = CSS; (D.head || D.documentElement).appendChild(st); })();

  W.MeridianLabsEngine = {
    html: html, tests: function () { return T.map(function (d) { return { id: d.id, area: d.area, name: d.name, env: d.env, needs: d.needs || "" }; }); },
    discover: function (key) { if (key) S.key = key; return discover().map(function (p) { return p.def.id; }); },
    /* Self-Test (CLAUDE2-TASKS-8): only the checks any app may read on this phone (env device, needs app; Termux, no
       helper, no dialog), run once; nothing is saved, nothing goes to Core, no report is written */
    phoneCheck: function () {
      var t = targets()[0], ctx = { target: t }, out = [];
      var defs = T.filter(function (d) { try { return d.env === "device" && d.needs === "app" && d.on(t); } catch (e) { return false; } });
      return defs.reduce(function (p, d) {
        return p.then(function () { return withTimeout(d.run(ctx), 30000).then(function (r) { out.push({ id: d.id, name: d.name, status: r.status, detail: String(r.detail || "").slice(0, 200) }); }); });
      }, Promise.resolve()).then(function () { return out; });
    },
    run: runAll, stop: function () { S.stop = true; }, feed: feedOn, runs: function () { return RUNS.slice(); }, last: function () { return S.run; },
    report: md, status: ST, evidence: EV, parseManifest: parseManifest, busy: function () { return S.busy; },
    /* another module's test (the knowledge tree's, the runner's): same shape as the ones above */
    add: function (o) { if (!o || !o.id || T.some(function (d) { return d.id === o.id; })) return false; def(o); S.planKey = ""; return true; }
  };
})(window);
