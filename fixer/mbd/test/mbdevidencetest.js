/* What Diagnose may count as evidence. A check answers "holds", "does not hold" or "could not be measured"; the last is
   never evidence. Every command here is the engine's own, run by a real shell with stand-in tools (dpkg, readelf, ping,
   getent, ip, df), so the answers are the same on every computer and phone.   node fixer/mbd/test/mbdevidencetest.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const M = require("../web/meridian-mbd.js"), T = require("../web/meridian-mbd-tree.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c || x === undefined ? "" : "  | " + JSON.stringify(x).slice(0, 500))); if (!c) fails++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mbdev-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const which = (t) => cp.execFileSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).trim();
const bash = which("bash"), REAL = ["bash", "sh", "grep", "awk", "sed", "tr", "head", "sort", "readlink", "timeout"];
let n = 0;
function box(tools) {   /* a PATH with nothing but the stand-ins and a few real tools */
  const d = path.join(tmp, "bin" + n++); fs.mkdirSync(d);
  REAL.forEach((t) => { try { fs.symlinkSync(which(t), path.join(d, t)); } catch (e) { } });
  Object.keys(tools).forEach((t) => fs.writeFileSync(path.join(d, t), "#!" + bash + "\n" + tools[t] + "\n", { mode: 0o755 }));
  return d;
}
const sh = (cmd, tools, env) => cp.spawnSync(bash, ["-c", cmd], { encoding: "utf8", env: Object.assign({ PATH: box(tools), HOME: tmp, LC_ALL: "C" }, env || {}), timeout: 20000 });

/* 1. the checks */
const cmd = {}; M.session().probes().forEach((p) => { cmd[p.id] = p.command; });
const rc = (id, tools) => sh(cmd[id], tools).status;
const no = "exit 2", dns = "check.net.dns";
ok(rc(dns, { getent: "exit 0" }) === 0, "a name that getent finds: DNS works");
ok(rc(dns, { getent: no, ping: "exit 1" }) === 0, "found, but the host does not answer: DNS works");
ok(rc(dns, { getent: no, ping: "echo 'ping: unknown host github.com' >&2; exit 2" }) === 1, "unknown host: DNS does not work");
ok(rc(dns, { getent: no }) === 1, "getent finds nothing and there is no ping: DNS does not work (this passed before)");
ok(rc(dns, {}) === 77, "neither getent nor ping: not known (this passed before)");
ok(rc(dns, { getent: no, ping: "echo 'ping: socket: Operation not permitted' >&2; exit 2" }) === 77, "ping may not open a socket: not known");
const net = "check.android.net";
ok(rc(net, { ip: "echo 'default via 10.0.0.1 dev wlan0'" }) === 0, "a default route: Android has a network");
ok(rc(net, { ip: "echo 'local 127.0.0.1 dev lo'" }) === 1, "routes, but no default one: no network");
ok(rc(net, { ip: "echo 'Cannot bind netlink socket: Permission denied' >&2; exit 1" }) === 77, "Android refuses the question: not known (this was \"no network\")");
ok(rc(net, {}) === 77, "no ip tool: not known");
/* Termux's bash answers a missing program in its own words (command_not_found_handle), without "not found" */
const bashrc = path.join(tmp, "bashrc"); fs.writeFileSync(bashrc, "command_not_found_handle() { echo \"The program $1 is not installed. Install it by executing: pkg install iproute2\" >&2; return 127; }\n");
ok(sh(cmd[net], {}, { BASH_ENV: bashrc }).status === 77, "no ip tool, said in Termux's words: not known");
const space = "check.resource.storage";
ok(rc(space, { df: "[ \"$1\" = -Pk ] || { printf 'Filesystem 1K-blocks\\n/dev/block/a-very-long-name\\n 9 9 9 9\\n'; exit; }; printf 'Filesystem 1024-blocks Used Available\\n/dev/x 9 9 5000000 1%% /data\\n'" }) === 0, "a long device name does not hide the free space");
ok(rc(space, {}) === 77, "no df: not known");
ok(/curl -sf /.test(cmd["check.engine.llama"]), "a server that answers 404, 500 or 503 is not a llama server that works");

/* 2. names that end up in a command */
const bad = ["pkg.foo;id", "pkg.-v", "pkg.$(id)", "net.port.8080;id", "net.port.70000", "net.port.0", "pkg.a b"];
bad.forEach((id) => {
  const s = M.session();
  s.observe({ source: "dpkg", component: id, kind: "probe", ok: false, severity: "error", message: "x" });
  const r = s.repair(), seen = s.probes().filter((p) => p.templated || !cmd[p.id]).map((p) => p.command).join("\n") + JSON.stringify(r && r.steps || "");
  ok(!/;id|\$\(id\)| -v |70000|\/0'|a b/.test(seen), "no command is made from " + JSON.stringify(id), seen);
});
{ const s = M.session(); s.observe({ source: "x", component: "pkg.libfoo2.0", kind: "process", ok: false, severity: "error" }); s.observe({ source: "x", component: "net.port.8080", kind: "process", ok: false, severity: "error" });
  const c = s.probes().map((p) => p.command).join("\n"); ok(/dpkg -V libfoo2\.0/.test(c) && /127\.0\.0\.1\/8080/.test(c), "a plain name and a real port still get their check"); }

/* 3. the evidence itself */
{ const s = M.session();
  for (let i = 0; i < 400; i++) s.observe({ source: "run" + i, component: "proc.python", kind: "crash", ok: false, severity: "fatal", file: "/data/data/com.termux/files/home/p/a" + i + ".py", line: 3, evidence: { lang: "python" } });
  const d = s.diagnoses(), sum = d.reduce((a, x) => a + x.p, 0);
  ok(d.length && d.every((x) => isFinite(x.p)) && Math.abs(sum - 1) < 1e-9, "400 located crashes: the probabilities are still numbers that add up to 1", d.slice(0, 2)); }
{ const f = (file) => { const s = M.session(); s.observe({ source: "py", component: "proc.python", kind: "exception", ok: false, severity: "error", code: "nameerror", file, line: 3 }); const m = s.marginals(); return m["code.python"] || m["code.python.type"] || 0; };
  const base = f("/data/data/com.termux/files/home/p/app.py");
  ok(base > 0 && f("/data/data/com.termux/files/home/p/etc/config.py") === base && f("/data/data/com.termux/files/home/p/vendor/x.py") === base, "a project's own etc/ and vendor/ are the project", [base, f("/data/data/com.termux/files/home/p/etc/config.py")]);
  ok(f("/system/x.py") < base && f("/etc/x.py") < base, "the system's are not"); }
{ const s = M.session(); s.observe({ source: "run", component: "proc.llama-server", kind: "crash", ok: false, severity: "fatal", code: "SIGILL" });
  ok(s.conflicts()[0].includes("engine.llama") && !s.conflicts()[0].includes("resource.memory"), "an illegal instruction is explained by the build and the CPU, not by memory", s.conflicts()); }
{ const s = M.session(); s.observe({ source: "a", component: "pkg.git", kind: "probe", ok: false, severity: "error" });
  ok(s.repair() && s.repair().component === "pkg.git", "one check says git is broken: a repair");
  s.observe({ source: "b", component: "pkg.git", kind: "probe", ok: true });
  ok(s.repair() === null && /another says it works/.test(s.explain()), "another says it works: no repair, and the reason is said", s.explain().slice(-300)); }
{ const s = M.session(); s.observe({ source: "old:network", component: "net.dns", kind: "network", ok: false, severity: "error", message: "text" });
  const e = s.explain(); ok(/Diagnoses/.test(e) && /nothing here is broken/.test(e) && /Next check/.test(e), "only a text suggests a fault: the candidates the next check separates are named", e); }
{ const s = M.session({ nodeBudget: 3 }); s.observe({ source: "old:x", component: "proc.python", kind: "process", ok: false, severity: "error" }); s.observe({ source: "old:y", component: "proc.git", kind: "process", ok: false, severity: "error" });
  ok(s.status().complete === false && /Search was bounded/.test(s.explain()), "a search that stopped early among the weak reports says so", s.status()); }

{ const s = M.session(); s.observe({ source: "monitor:resource", component: "resource.memory", kind: "resource", ok: true, severity: "info", code: "unavailable", message: "/proc/meminfo unreadable; memory not checked" });
  ok(!/Shown to be working/.test(s.explain()) && /resource\.memory: not checked/.test(s.explain()), "\"memory not checked\" is not \"memory is fine\"", s.explain()); }

/* 4. the dependency tree, read by its own script from a small made-up Termux */
const P = path.join(tmp, "usr"), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(P, f)), { recursive: true }); fs.writeFileSync(path.join(P, f), t, { mode: 0o755 }); };
["lib/libplain.so", "lib/libicuuc.so.77", "lib/app/libown.so", "opt/jdk/libjvm.so", "lib/libhand.so"].forEach((f) => put(f, "ELF"));
put("bin/app", "ELF"); put("bin/py", "ELF"); put("bin/tool", "#!" + P + "/bin/env -S A=1 py -u\r\nx\n"); put("bin/env", "ELF"); put("bin/sum", "x");
const OWN = { app: ["bin/app", "lib/app/libown.so"], python: ["bin/py"], tool: ["bin/tool"], plain: ["lib/libplain.so"], libicu: ["lib/libicuuc.so.77"], jdk: ["opt/jdk/libjvm.so"], gone: ["lib/libgone.so"], docs: [], nosum: [], sick: [], conf: [], mta: [], alt: [], ssl3: [] };
const DEP = { app: "plain (>= 1), nothere | alt, ssl-virtual, docs, nosum, sick, conf" };
const files = Object.keys(OWN).map((p) => OWN[p].map((f) => p + ": " + P + "/" + f).join("\n")).filter(Boolean).join("\n");
const V = { docs: Array.from({ length: 25 }, (_, i) => "missing     " + P + "/share/doc/docs/" + i).join("\n") + "\n??5?????? c " + P + "/etc/changed\n??5??????   " + P + "/bin/late", conf: "missing   c " + P + "/etc/conf" };
const tools = {
  dpkg: "case \"$1\" in\n-S) while IFS= read -r l; do f=\"${l#*: }\"; case \"$f\" in $2) echo \"$l\"; h=1 ;; esac; done <<'X'\n" + files + "\nX\n[ -n \"$h\" ] ;;\n-s) case \" " + Object.keys(OWN).join(" ") + " \" in *\" $2 \"*) echo 'Status: install ok installed'; echo 'Version: 1'; [ \"$2\" = app ] && echo 'Depends: " + DEP.app + "'; exit 0 ;; esac; exit 1 ;;\n-V) case \"$2\" in docs) printf '%s\\n' '" + V.docs.replace(/\n/g, "' '") + "'; exit 1 ;; conf) echo '" + V.conf + "'; exit 1 ;; sick) echo 'dpkg: error' >&2; exit 2 ;; esac ;;\nesac",
  "dpkg-query": "if [ \"$1\" = -W ]; then echo 'app|'; echo 'ssl3|other (= 1), ssl-virtual (= 3)'; else [ \"$2\" = nosum ] || echo '" + P + "/bin/sum'; fi",
  readelf: "case \"$2\" in */bin/app) echo ' 0x1d (RUNPATH) Library runpath: [$ORIGIN/../lib/app:/none]'; for l in libplain.so libown.so libjvm.so libicuuc.so.76 libgone.so libhand.so libnobody.so.1; do echo \" 0x1 (NEEDED) Shared library: [$l]\"; done ;; */libplain.so) echo ' 0x1 (NEEDED) Shared library: [libhand.so]' ;; esac"
};
const run = sh(T.script(["app", "tool"], { libs: ["libplain.so"] }), tools, { PREFIX: P, PATH: box(tools) + ":" + P + "/bin" }), t = T.parse(run.stdout), obs = T.observations(t), by = (c, code) => obs.find((o) => o.component === "pkg." + c && o.code === code);
ok(t.ended && t.cmds.app.pkg === "app" && t.depth === 4, "the script runs to its end", [run.stdout.slice(0, 600), run.stderr.slice(0, 300)]);
ok(!t.libs["libown.so"].missing && t.libs["libown.so"].path.endsWith("app/libown.so"), "a library in the program's own folder (RUNPATH, $ORIGIN) is found", t.libs["libown.so"]);
ok(!t.libs["libjvm.so"].missing && t.libs["libjvm.so"].aside && !by("jdk", "lib-missing"), "a library in a package's own folder is not called missing", t.libs["libjvm.so"]);
ok(by("gone", "lib-missing"), "a library whose file is really gone is, with its package", obs);
ok(by("app", "lib-version") && /libicuuc\.so\.76.*|libnobody/.test(by("app", "lib-version").message) && obs.some((o) => /libicu has libicuuc\.so\.77/.test(o.message)), "a program that asks for another version than the installed one is reported (it was silent)", obs.filter((o) => !o.ok));
ok(t.libs["libhand.so"].system === false && T.summary(t).join("\n").includes("libhand.so (no package)"), "a library built by hand is not Android's", t.libs["libhand.so"]);
ok(t.libs["libplain.so"].via === "", "a library the program links itself keeps that, whoever links it later", t.libs["libplain.so"]);
ok(t.cmds.tool.interp === P + "/bin/py", "#!/usr/bin/env -S A=1 py -u with a Windows line end: runs py", t.cmds.tool);
ok(t.pkgs.app.depends.join() === "plain,alt,ssl3,docs,nosum,sick,conf", "a | b is the one that is installed, a provided name is its package", t.pkgs.app.depends);
ok(!by("docs", "dpkg-V").ok && by("docs", "dpkg-V").file.endsWith("/bin/late"), "a changed program after 25 missing documents is seen", by("docs", "dpkg-V"));
ok(!by("conf", "dpkg-V").ok, "a missing config file counts", by("conf", "dpkg-V"));
ok(!by("sick", "dpkg-V") && !by("nosum", "dpkg-V") && by("plain", "dpkg-V").ok, "dpkg that failed, and a package without checksums, prove nothing", obs.filter((o) => /sick|nosum/.test(o.component)));
ok(T.script(["-v", "ok"]).indexOf(" -v ;") < 0 && T.script([], { libs: ["/a/../../etc/libx.so"] }) === "", "no option and no .. as a name");
{ const m = M.applyTree(M.DEFAULT_SD, T.parse("@@T-LINKER none\n@@T-CMD node /x/bin/node\n@@T-OWN node nodejs: /x/bin/node\n@@T-END"));
  ok(m.maps.cmdlibs.node && m.maps.cmdlibs.node.length > 0, "without readelf the built-in library list of node stays", m.maps.cmdlibs.node); }
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
