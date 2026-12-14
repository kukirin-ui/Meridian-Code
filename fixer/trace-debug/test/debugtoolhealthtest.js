/* Debugger discovery must reject a binary that exists but cannot run, and fall back from a broken LLDB to usable GDB. */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
globalThis.window = globalThis;
require(__K.web("meridian-debug.js"));
const D = globalThis.MeridianDebug;
let fail = 0;
function ok(c, n, x) { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + x : "")); if (!c) fail++; }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "md-debug-tool-health-")), bin = path.join(temp, "bin"); fs.mkdirSync(bin);
function write(name, body) { const f = path.join(bin, name); fs.writeFileSync(f, "#!/bin/sh\n" + body + "\n"); fs.chmodSync(f, 0o755); return f; }
const brokenLldb = write("lldb", 'echo "broken lldb" >&2; exit 127');
const workingGdb = write("gdb", 'echo "GNU gdb fake 1.0"; exit 0');
const auto = D.createSession({ id: "health1", key: "0123abcd", file: "/tmp/sample.c", source: "int main(){return 0;}" });
const autoLines = D.sessionScript(auto).split("\n"), selector = autoLines.find(x => x.includes("T=$(command -v lldb)"));
const debuggerCheck = autoLines.find(x => x.includes('timeout 3 "$T" --version'));
const compilerCheck = autoLines.find(x => x.includes('timeout 3 "$CC" --version'));
function run(snippet) { return cp.spawnSync("/bin/sh", ["-c", snippet + "\necho selected:$U:$T"], { encoding: "utf8", env: { PATH: bin + ":/usr/bin:/bin" } }); }
let r = run(selector);
ok(!!selector && /timeout 3/.test(selector), "auto selection probes LLDB's runtime health before accepting it");
ok(r.status === 0 && r.stdout.includes("selected:gdb:" + workingGdb), "broken LLDB is rejected and working GDB is selected", r.stdout.trim());
ok(!!debuggerCheck && /--version/.test(debuggerCheck), "explicit debugger selections receive a bounded runtime check");
ok(!!compilerCheck && /timeout 3/.test(compilerCheck), "clang is runtime-checked before the debugger session starts");
const explicit = D.createSession({ id: "health2", key: "89abcdef", file: "/tmp/sample.c", source: "int main(){return 0;}", tool: "lldb" });
const explicitLines = D.sessionScript(explicit).split("\n"), explicitSelect = explicitLines.find(x => x.includes("T=$(command -v lldb)"));
const explicitValidate = explicitLines.find(x => x.includes('timeout 3 "$T" --version'));
const r2 = run(explicitSelect + "\n" + explicitValidate);
ok(r2.status === 0 && r2.stdout.includes("selected:lldb:") && r2.stdout.trim().endsWith("selected:lldb:"), "explicit broken LLDB is rejected rather than starting a broken session", r2.stdout.trim());
fs.rmSync(temp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
