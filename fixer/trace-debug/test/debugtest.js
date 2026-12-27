/* runs alone (tools/check/test_stations.js): it counts the processes that are left */
/* The debugger engine without a page: meridian-debug.js against the real tools. Every script the engine builds is run by
   bash the way Core runs a job (no terminal input), in a throwaway HOME, and every answer is read back by the engine.
   Numbers in brackets are the items of the hardening checklist. A tool that is not installed here is reported as SKIP,
   never as passed.   node tests/debugtest.js [filter]
   MD_PYTHONS="python3.11 python3.12" and MD_NODES="node20 node22" add versions to the version rounds. */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
globalThis.window = globalThis;
require(__K.web("meridian-debug.js"));
const D = globalThis.MeridianDebug;

const FIX = path.join(__dirname, "debug");
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "mdbg-home-"));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "mdbg-work-"));
for (const f of fs.readdirSync(FIX)) fs.copyFileSync(path.join(FIX, f), path.join(WORK, f));
const ENV = Object.assign({}, process.env, { HOME });
const BASE = path.join(HOME, D.HOME_DIR);
const ONLY = process.argv[2] || "";

let fails = 0, passed = 0; const skipped = [];
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x ? "  | " + String(x).slice(0, 700) : "")); if (c) passed++; else fails++; };
const skip = (n, why) => { console.log("SKIP " + n + "  | " + why); skipped.push(n); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const which = (bin) => { const r = cp.spawnSync("bash", ["-c", "command -v " + bin], { env: ENV, encoding: "utf8" }); return r.status === 0 ? r.stdout.trim() : ""; };
/* signal 9 to one process; a PID file that is not written yet reads as 0, and 0 would mean this whole test run */
const end9 = (pid) => { if (pid > 1) process.kill(pid, "SIGKILL"); };
/* running, as opposed to ended-but-not-yet-collected by a parent (which still has a PID) */
const alive = (pid) => { try { process.kill(pid, 0); } catch (e) { return false; } try { return !/^State:\s*Z/m.test(fs.readFileSync("/proc/" + pid + "/status", "utf8")); } catch (e) { return false; } };
const ps = () => cp.spawnSync("ps", ["-eo", "pid,stat,args"], { encoding: "utf8" }).stdout;
/* a job the way Core starts one: bash, no terminal input, output and exit status collected */
function job(script) {
  return new Promise((res) => {
    const c = cp.spawn("bash", ["-c", "exec </dev/null\n" + script], { env: ENV });
    let out = ""; c.stdout.on("data", (b) => { out += b; }); c.stderr.on("data", (b) => { out += b; });
    c.on("close", (code) => res({ out, code }));
  });
}
let ids = 0;
function session(file, opt) {
  const full = path.isAbsolute(file) ? file : path.join(WORK, file);
  const s = D.createSession(Object.assign({ id: "t" + (++ids).toString(36), file: full, source: fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "" }, opt || {}));
  if (s.error) throw new Error(s.error);
  return s;
}
class Live {
  constructor(s, opt) {
    this.s = s; this.raw = ""; this.done = false; this.code = null;
    this.child = cp.spawn("bash", ["-c", "exec </dev/null\n" + D.sessionScript(s, opt)], { env: ENV });
    const take = (b) => { this.raw += b; D.readSession(s, this.raw); };
    this.child.stdout.on("data", take); this.child.stderr.on("data", take);
    this.child.on("close", (code) => { this.code = code; this.done = true; D.readSession(s, this.raw); });
  }
  async until(pred, ms) { const end = Date.now() + (ms || 20000); while (Date.now() < end) { if (pred()) return true; await sleep(40); } return false; }
  ready() { return this.until(() => /__MD_READY__/.test(this.raw) || this.done); }
  folder() { return path.join(BASE, this.s.id); }
  pid() { try { return +fs.readFileSync(path.join(this.folder(), "pid"), "utf8"); } catch (e) { return 0; } }
  /* one action; follows a "running" answer with collect jobs unless told not to */
  async act(kind, arg, opt) {
    const a = D.action(this.s, kind, arg, { waitSecs: (opt && opt.waitSecs) || 15 });
    if (a.error) return { error: a.error };
    if (!a.script) return { state: "done" };
    this.last = a;
    let r = D.readAnswer(this.s, (await job(a.script)).out);
    while (r.state === "running" && !(opt && opt.noCollect)) r = D.readAnswer(this.s, (await job(D.collectScript(this.s, r.n, { waitSecs: 15 }))).out);
    return r;
  }
  async collect(n, secs) { return D.readAnswer(this.s, (await job(D.collectScript(this.s, n, { waitSecs: secs || 15 }))).out); }
  async stop() { const r = await job(D.stopScript(this.s)); await this.until(() => this.done, 8000); return r; }
}
async function start(file, bps, opt) {
  const s = session(file, opt), L = new Live(s);
  await L.ready();
  if (!s.ended) await L.act("start", { breakpoints: bps || [] });
  return L;
}
const v = (L) => L.s.view;
const names = (L) => v(L).locals.map((l) => l.name + "=" + l.value).join(" ");
const where = (L) => JSON.stringify([v(L).status, path.basename(String(v(L).file || "")), v(L).line, v(L).func, v(L).note]);
const base = (p) => path.basename(String(p || ""));
/* after a session: its process is gone, nothing of it is a zombie, the folder is gone */
async function clean(L, label) {
  const pid = L.pid();
  if (!L.done) await L.stop();
  await sleep(150);
  const left = ps().split("\n").filter((l) => l.indexOf(HOME) >= 0 || l.indexOf(WORK) >= 0 || /sleep 31337/.test(l));
  ok((!pid || !alive(pid)) && left.length === 0, "[24] " + label + ": no debugger, program or child process is left", left.join(" ; "));
  ok(!fs.existsSync(L.folder()), "[24] " + label + ": the private folder is removed", fs.existsSync(L.folder()) ? fs.readdirSync(L.folder()).join(",") : "");
}

const TOOLSET = [
  { tool: "pdb", bin: "python3", ext: "py", bp: 2, next: 3, callLine: 5, lang: "python" },
  { tool: "node", bin: "node", ext: "js", bp: 2, next: 3, callLine: 5, lang: "javascript" },
  { tool: "lldb", bin: "lldb", ext: "c", bp: 3, next: 4, callLine: 7, lang: "c", needs: "clang" },
  { tool: "gdb", bin: "gdb", ext: "c", bp: 3, next: 4, callLine: 7, lang: "c", needs: "clang" }
];
const have = (t) => {
  const exe = which(t.bin); if (!exe || (t.needs && !which(t.needs))) return false;
  if (t.tool === "lldb" || t.tool === "gdb") return cp.spawnSync(exe, ["--version"], { env: ENV, encoding: "utf8", timeout: 4000 }).status === 0;
  return true;
};
const SECTIONS = [];
const section = (name, fn) => SECTIONS.push([name, fn]);

/* ------------------------------------------------------------------ the engine alone */
section("unit", async () => {
  ok(D.LIMIT === 2, "[18] the session limit is 2");
  ok(D.langOf("/a/b.py") === "python" && D.langOf("x.mjs") === "javascript" && D.langOf("x.cpp") === "cpp" && D.langOf("x.txt") === null, "language from the file name");
  ok(!D.createSession({ id: "a1", file: "/x/y z/it's \"ü\".py" }).error, "[11] a path with spaces, quotes and non-ASCII letters is accepted");
  ok(!!D.createSession({ id: "a1", file: "/x/a\nq.py" }).error, "[11] a path with a line break is refused");
  ok(!!D.createSession({ id: "a1", file: "rel.py" }).error, "a relative path is refused");
  ok(!!D.createSession({ id: "../x", file: "/x/a.py" }).error && !!D.createSession({ id: "a b", file: "/x/a.py" }).error, "a session id that is not plain letters and digits is refused");
  ok(!!D.createSession({ id: "a1", file: "/x/a.kt" }).error, "an unsupported language is refused");
  ok(!!D.createSession({ id: "a1", file: "/x/a.py", tool: "gdb" }).error, "a debugger for the wrong language is refused");
  ok(!!D.createSession({ id: "a1", file: "/x/a.py", bin: "python3; rm -rf ~" }).error, "a tool path with shell characters is refused");
  const s = D.createSession({ id: "a1", key: "0123abcd", file: "/x/a.py", source: "a = 1\n\n# note\nb = 2\n" });
  s.view.status = "paused"; s.launched = true;
  ok(/not a|needs a line/.test(D.action(s, "break", { line: "3; import os" }).error || ""), "[13] a breakpoint line that is not a number is refused");
  ok(/empty/.test(D.action(s, "break", { line: 2 }).error || ""), "[13] a breakpoint on an empty line is refused before the debugger is asked");
  ok(/comment/.test(D.action(s, "break", { line: 3 }).error || ""), "[13] a breakpoint on a comment line is refused");
  ok(/past the end/.test(D.action(s, "break", { line: 99 }).error || ""), "[13] a breakpoint past the end of the file is refused");
  ok(/plain function name/.test(D.action(s, "break", { func: "a; b" }).error || ""), "[13] a function breakpoint with a bad name is refused");
  const e = D.action(s, "eval", "a\nq");
  ok(e.shown[0] === "p a q" && e.script.indexOf("'p a q'") > 0, "[17] an expression is forced onto one line, and the command is what the bubble shows");
  ok(/still answering/.test(D.action(s, "over").error || ""), "a second action is refused while the debugger is answering the first");
  const s2 = D.createSession({ id: "a2", file: "/x/it's.py", source: "a = 1\n" });
  ok(D.sessionScript(s2).indexOf("'./it'\\''s.py'") > 0, "[11] file names are shell-quoted in the session script");
  ok(D.readsInput("python", "name = input('who? ')\n") !== "" && D.readsInput("python", "# input() is not used\nx = 1\n") === "", "[12] a Python program that reads input is recognised; a comment about it is not");
  ok(D.readsInput("javascript", "process.stdin.on('data', f)") !== "" && D.readsInput("c", "scanf(\"%d\", &n);") !== "" && D.readsInput("cpp", "std::cin >> n;") !== "" && D.readsInput("c", "printf(\"hi\");") === "", "[12] JavaScript, C and C++ input reads are recognised");
  let p = D.parseProbe("c", "__MD_TOOL__:probe:lldb:\n__MD_TOOL__:probe:gdb:\n__MD_TOOL__:probe:clang:\n");
  ok(!p.ok && p.install === "pkg install -y lldb clang", "[4] missing tools name their packages", JSON.stringify(p));
  p = D.parseProbe("c", "__MD_TOOL__:probe:lldb:\n__MD_TOOL__:probe:gdb:/usr/bin/gdb\n__MD_TOOL__:probe:clang:/usr/bin/clang\n");
  ok(p.ok && p.tool === "gdb", "[3] gdb is used only when lldb is missing");
  ok(D.parseProbe("python", "").unknown === true, "[4] a tool check that did not finish is not reported as a missing tool");
  const k = D.createSession({ id: "k1", key: "aaaaaaaa", file: "/x/a.py" });
  D.readSession(k, "__MD_READY__:aaaaaaaa\n__MD_EXIT__:aaaaaaaa:137\nexit 0\n");
  ok(k.view.status === "killed" && k.view.note.indexOf("Android stopped the session") === 0 && /background-process limit/.test(k.view.note), "[21] exit status 137 reads as Android stopping the session, with the reason", k.view.note);
  const j = D.createSession({ id: "j1", file: "/x/a.py" });
  ok(D.jobLost(j) && j.view.status === "killed" && j.view.note.indexOf("Android stopped the session") === 0, "[20] a session job that vanishes reads as Android stopping the session");
  const f = D.createSession({ id: "f1", key: "bbbbbbbb", file: "/x/a.py" });
  D.readSession(f, "__MD_READY__:cccccccc\n__MD_EXIT__:cccccccc:137\n__MD_FAIL__:tools\n");
  ok(f.view.status === "starting", "[9] control lines without the session's key are ignored, so a program cannot fake them");
  ok(D.open({ file: "/x/a.py", line: 3 }) === false, "open() says no when the page is not there");
  let got = null; D.onOpen((r) => { got = r; });
  ok(D.open({ file: "/x/a.py", line: "7" }) === true && got.line === 7 && got.lang === "python", "open() hands file, line and language to the page");
  D.onOpen(null);
  ok(D.util.clean("a\u001b[31mred\u001b[0m\u001b]0;title\u0007b\r\n") === "aredb\n", "[10] colour codes and terminal titles are removed from what is read");
});

/* ------------------------------------------------------------------ the full round, per tool */
async function round(t, label, opt) {
  const file = "sample." + t.ext;
  const s = session(file, Object.assign({ tool: t.tool }, opt || {})), L = new Live(s);
  ok(await L.ready() && !s.ended, label + ": the session starts", L.raw);
  ok((fs.statSync(L.folder()).mode & 0o077) === 0 && fs.statSync(path.join(L.folder(), "in")).isFIFO(), label + ": the pipe is in a folder closed to other users");
  let r = await L.act("start", { breakpoints: [{ line: t.bp }, { line: t.bp }] });
  ok(r.state === "done" && v(L).status === "paused" && v(L).line >= 1 && base(v(L).file) === file, label + ": paused at the program's first line", where(L) + L.raw);
  ok(s.breakpoints.length === 1 && s.breakpoints[0].state === "set", "[14] " + label + ": the same breakpoint twice is set once", JSON.stringify(s.breakpoints));
  await L.act("continue");
  ok(v(L).status === "paused" && v(L).line === t.bp && v(L).func === "add", label + ": runs to the breakpoint in add()", where(L));
  ok(/\ba=2\b/.test(names(L)) && /\bb=3\b/.test(names(L)), label + ": local variables a and b", names(L));
  ok(v(L).stack.length >= 2 && v(L).stack[0].func === "add" && v(L).stack[1].line === t.callLine, label + ": call stack shows add() and its caller", JSON.stringify(v(L).stack.slice(0, 3)));
  await L.act("over");
  ok(v(L).line === t.next && /\bc=5\b/.test(names(L)), label + ": step over moves one line and c is 5", where(L) + names(L));
  await L.act("eval", "a + b * 10");
  ok(v(L).evals.length === 1 && v(L).evals[0].value === "32" && v(L).evals[0].expr === "a + b * 10", label + ": evaluate a + b * 10", JSON.stringify(v(L).evals));
  r = await L.act("clear", { line: t.bp });
  ok(s.breakpoints.length === 0 && !r.error, label + ": the breakpoint is removed");
  await L.act("out");
  if (t.tool === "pdb") { ok(/about to return/.test(v(L).note), label + ": step out stops at the return and says so (pdb's own behaviour)", where(L)); await L.act("over"); }
  ok(v(L).status === "paused" && v(L).func !== "add", "[15] " + label + ": step out returns to the caller", where(L));
  await L.act("continue");
  ok(v(L).status === "finished" && s.ended, "[15] " + label + ": continue runs to the end", where(L));
  ok(/result 5/.test(v(L).output), label + ": the program's own output is kept apart from the debugger's", JSON.stringify(v(L).output));
  ok(!!(await L.act("continue")).error, label + ": nothing more is sent to a program that has ended");
  await clean(L, label);
}
section("round", async () => {
  for (const t of TOOLSET) { if (!have(t)) { skip(t.tool + " round", t.bin + (t.needs ? " or " + t.needs : "") + " is not installed here"); continue; } await round(t, t.tool); }
});
section("versions", async () => {
  const pys = ["python3.11", "python3.12", "python3.13"].concat((process.env.MD_PYTHONS || "").split(/\s+/).filter(Boolean));
  for (const py of pys) { const bin = which(py); if (!bin) { skip("[1] pdb on " + py, "not installed here"); continue; } const ver = cp.spawnSync(bin, ["--version"], { encoding: "utf8" }).stdout.trim(); await round(TOOLSET[0], "[1] pdb on " + ver, { bin }); }
  const nodes = ["node"].concat((process.env.MD_NODES || "").split(/\s+/).filter(Boolean));
  for (const nd of nodes) { const bin = which(nd); if (!bin) { skip("[2] node inspect on " + nd, "not installed here"); continue; } const ver = cp.spawnSync(bin, ["--version"], { encoding: "utf8" }).stdout.trim(); await round(TOOLSET[1], "[2] node inspect on Node " + ver, { bin }); }
  for (const want of ["v20", "v24"]) if (!nodes.some((nd) => { const b = which(nd); return b && cp.spawnSync(b, ["--version"], { encoding: "utf8" }).stdout.indexOf(want) === 0; })) skip("[2] node inspect on Node " + want.slice(1), "that Node version is not installed here");
});

/* ------------------------------------------------------------------ tools */
section("tools", async () => {
  /* [4] a missing tool: the session does not start half-way */
  let s = session("sample.py", { bin: "/nonexistent/python9" }), L = new Live(s);
  await L.until(() => L.done, 8000);
  ok(s.view.status === "failed" && /pdb is not installed in Termux\. Nothing was started\./.test(s.view.note) && s.view.install === "pkg install -y python", "[4] a missing tool is named with its package and nothing starts", s.view.note + " / " + s.view.install);
  ok(!fs.existsSync(L.folder()) && !!D.action(s, "start", {}).error, "[4] no folder is made and no action is accepted after a failed start");
  if (which("clang") && (have(TOOLSET[2]) || have(TOOLSET[3]))) {
    s = session("sample.c"); L = new Live(s);
    await L.ready();
    ok(s.tool === (have(TOOLSET[2]) ? "lldb" : "gdb"), "[3] a C session takes lldb when it is installed, gdb otherwise (found " + s.tool + ")");
    ok(/-g -O0/.test(D.sessionScript(s)) && /debug information \(-g -O0\)/.test(D.purpose(s)), "[3] the -g -O0 build is in the script the bubble shows, and in its purpose");
    await L.act("start", {});
    ok(v(L).status === "paused" && v(L).func === "main" && v(L).file === s.file, "[3] the program stops in main(), reported under its real file name", where(L));
    const filed = cp.spawnSync("file", [path.join(L.folder(), "md" + s.id)], { encoding: "utf8" }).stdout;
    if (filed) ok(/pie executable|shared object/.test(filed), "[3] the build is position-independent (PIE), as on Android", filed);
    await clean(L, "C session");
    s = session("broken.c"); L = new Live(s);
    await L.until(() => L.done, 15000);
    ok(s.view.status === "failed" && /build failed/i.test(s.view.note) && /missing_thing/.test(s.view.output), "[3] a build error is reported as a failed build, with the compiler's message", s.view.note + s.view.output);
    await clean(L, "failed build");
    for (const tool of ["lldb", "gdb"]) {
      if (!have({ tool, bin: tool, needs: "clang" })) { skip("[3] missing -g with " + tool, tool + " is not usable here"); continue; }
      const N = await start("sample.c", [{ line: 3 }], { tool, cflags: "-O0" });
      ok(N.s.breakpoints[0].state === "refused" && /no debug information: rebuild with -g/.test(N.s.breakpoints[0].note), "[3] " + tool + ": a program built without -g says so plainly", JSON.stringify(N.s.breakpoints) + where(N));
      await clean(N, tool + " without -g");
    }
  } else skip("[3] C tools", "clang with lldb or gdb is not installed here");
});

/* ------------------------------------------------------------------ program behaviour */
section("exits", async () => {
  for (const t of TOOLSET) {
    if (!have(t)) { skip("[5] exit with " + t.tool, "not installed here"); continue; }
    const L = await start("exit3." + t.ext, [{ line: t.tool === "pdb" ? 4 : t.tool === "node" ? 2 : 3 }], { tool: t.tool });
    ok(L.s.breakpoints.length === 1 && L.s.breakpoints[0].state === "set", "(setup) the breakpoint in the function that is never called is accepted", JSON.stringify(L.s.breakpoints));
    await L.act("continue");
    ok(v(L).status === "finished" && /leaving/.test(v(L).output), "[5] " + t.tool + ": a program that exits before its breakpoint is reported as finished", where(L));
    if (t.tool === "node") ok(/does not report the exit status/.test(v(L).note), "[5] node: the exit status is not available from node inspect, and the note says so", v(L).note);
    else ok(/status 3\b/.test(v(L).note), "[5] " + t.tool + ": the exit status 3 is shown", v(L).note);
    await clean(L, "exit with " + t.tool);
  }
});
section("faults", async () => {
  if (which("python3")) {
    const L = await start("boom.py", []);
    await L.act("continue");
    ok(v(L).status === "fault" && /ZeroDivisionError/.test(v(L).note) && v(L).line === 3 && v(L).func === "half", "[6] Python: an uncaught exception stops at the faulting line", where(L));
    ok(/\bn=4\b/.test(names(L)) && /\bd=0\b/.test(names(L)) && /before/.test(v(L).output), "[6] Python: the locals at the fault are shown (post-mortem)", names(L));
    await L.act("eval", "n * 2");
    ok(v(L).evals[0] && v(L).evals[0].value === "8", "[6] Python: expressions can be evaluated at the fault");
    ok(/ended with this exception/.test((await L.act("continue")).error || ""), "[6] Python: continuing is refused, because pdb would run the program again");
    await clean(L, "Python fault");
  } else skip("[6] Python fault", "python3 is not installed here");
  if (which("node")) {
    const L = await start("boom.js", []);
    await L.act("continue");
    ok(v(L).status === "fault" && v(L).line === 3 && v(L).func === "half" && /exception/.test(v(L).note), "[6] JavaScript: an uncaught throw stops at the faulting line", where(L));
    ok(/\bn=4\b/.test(names(L)) && /\bd=null\b/.test(names(L)), "[6] JavaScript: the locals at the throw are shown", names(L));
    await L.act("continue");
    ok(v(L).status === "finished", "[6] JavaScript: continuing after the throw ends the program", where(L));
    await clean(L, "JavaScript fault");
  } else skip("[6] JavaScript fault", "node is not installed here");
  for (const tool of ["lldb", "gdb"]) {
    if (!have({ tool, bin: tool, needs: "clang" })) { skip("[6] C fault with " + tool, "not usable here"); continue; }
    let L = await start("seg.c", [], { tool });
    await L.act("continue");
    ok(v(L).status === "fault" && /SIGSEGV/.test(v(L).note) && v(L).line === 4 && v(L).func === "deref", "[6] " + tool + ": a segmentation fault stops at the faulting line", where(L));
    ok(/\bv=7\b/.test(names(L)) && /before/.test(v(L).output), "[6] " + tool + ": the locals at the fault are shown", names(L));
    await clean(L, tool + " segfault");
    L = await start("abort.c", [], { tool });
    await L.act("continue");
    ok(v(L).status === "fault" && /SIGABRT/.test(v(L).note) && base(v(L).file) === "abort.c" && v(L).line === 4, "[6] " + tool + ": abort() stops on the line that called it, though the signal is raised inside the C library", where(L) + JSON.stringify(v(L).stack.slice(0, 4)));
    await clean(L, tool + " abort");
  }
});
section("loops", async () => {
  for (const t of TOOLSET) {
    if (!have(t)) { skip("[7] loop with " + t.tool, "not installed here"); continue; }
    const L = await start("loop." + t.ext, [], { tool: t.tool });
    let r = await L.act("continue", null, { waitSecs: 2, noCollect: true });
    ok(r.state === "running" && v(L).status === "running", "[7] " + t.tool + ": an endless loop is reported as running, not as a hang", JSON.stringify(r) + where(L));
    ok(/Pause it first/.test((await L.act("break", { line: 1 })).error || "") && /Pause it first/.test((await L.act("eval", "1")).error || ""), "[14] " + t.tool + ": breakpoints and expressions are refused while the program runs, with the reason");
    const kids = ps().split("\n").filter((l) => /sleep 31337/.test(l)).length;
    ok(kids === 1, "[8] " + t.tool + ": the program started its child process", String(kids));
    const pz = await job(D.pauseScript(L.s));
    r = await L.collect(r.n, 10);
    ok(/__MD_PAUSED__/.test(pz.out) && r.state === "done" && v(L).status === "paused", "[7] " + t.tool + ": Pause stops the loop where it is", where(L));
    if (t.tool !== "node") ok(base(v(L).file) === "loop." + t.ext && v(L).line >= 5, "[7] " + t.tool + ": the paused place is a line of the loop", where(L));
    else ok(v(L).stack.length >= 1, "[7] node: the paused place is reported (it can be inside Node's own timer code)", where(L));
    r = await L.act("continue", null, { waitSecs: 1, noCollect: true });
    ok(r.state === "running", "[7] " + t.tool + ": the loop runs again after Continue");
    const pid = L.pid();
    await L.stop();
    await sleep(200);
    const left = ps().split("\n").filter((l) => /sleep 31337/.test(l) || l.indexOf(WORK) >= 0 || l.indexOf(HOME) >= 0);
    ok(!alive(pid) && left.length === 0, "[7][8] " + t.tool + ": Stop ends the loop, the debugger and the child process; no zombie is left", left.join(" ; "));
    ok(L.s.view.status === "stopped" && !fs.existsSync(L.folder()), "[7] " + t.tool + ": the session reads as stopped and its folder is gone", where(L));
  }
});
section("output", async () => {
  if (!which("python3")) { skip("[9][10] output", "python3 is not installed here"); return; }
  let L = await start("flood.py", [{ line: 8 }]);
  const t0 = Date.now(); let r = await L.act("continue"); const took = Date.now() - t0;
  ok(r.state === "done" && v(L).status === "paused" && v(L).line === 8, "[9] 100 000 lines of output: the breakpoint after them is still reached and read", where(L) + " in " + took + " ms");
  ok(/\bmarker=42\b/.test(names(L)), "[9] the locals after the flood are intact", names(L).slice(0, 200));
  ok(v(L).output.length < 70000 && v(L).cut > 90000 && /lines of output are not shown/.test(v(L).output) && /line 0\n/.test(v(L).output) && /no newline at the end/.test(v(L).output), "[9] the flood is shown as its first and last lines with a count of what was left out; output without a final newline is kept", v(L).output.length + " chars, cut " + v(L).cut);
  ok(L.last.script.length < 4000, "[9] an action job stays small whatever the program prints");
  await clean(L, "flood");
  const s2 = session("flood.py"), F = new Live(s2, { floodBytes: 200000 });
  await F.ready(); await F.act("start", {}); await F.act("continue", null, { waitSecs: 3, noCollect: true });
  await F.until(() => F.done, 10000);
  ok(s2.view.status === "stopped" && /printed more than/.test(s2.view.note), "[9] a session whose log passes its size limit is ended and says why", s2.view.status + " " + s2.view.note);
  await clean(F, "log limit");
  /* the same, with the answer to Continue arriving after the word that the session is over: a busy phone does that */
  for (const last of ["DONE", "RUNNING"]) {
    const s3 = session("flood.py"), say = (w, x) => "__MD_" + w + "__:" + s3.key + (x == null ? "" : ":" + x) + "\n";
    D.readSession(s3, say("READY")); D.action(s3, "start", {}); const n3 = Object.keys(s3.pending)[0];
    D.readSession(s3, say("READY") + say("FLOOD") + say("STOPPED")); D.readAnswer(s3, say("BEGIN", n3) + "line 1\n" + say(last, n3));
    ok(s3.view.status === "stopped" && /printed more than/.test(s3.view.note), "[9] an answer that comes after the end (" + last + ") does not open the session again", s3.view.status + " " + s3.view.note);
  }
  L = await start("odd.py", [{ line: 8 }]);
  await L.act("continue");
  ok(v(L).status === "paused" && v(L).line === 8, "[10] unicode, colour codes and a 50 000-character line do not disturb the debugger", where(L));
  ok(/šđčćž 日本語 🙂/.test(v(L).output) && /red and green/.test(v(L).output) && !/\u001b/.test(v(L).output), "[10] unicode is kept and colour codes are removed", JSON.stringify(v(L).output.slice(0, 120)));
  ok(v(L).output.split("\n").every((l) => l.length <= 700), "[10] a very long line is cut to a bounded length", String(Math.max.apply(null, v(L).output.split("\n").map((l) => l.length))));
  ok(/word='šđčćž 日本語 🙂'/.test(names(L)), "[10] unicode in local variables is kept", names(L).slice(0, 200));
  await clean(L, "odd output");
});
section("paths", async () => {
  const dir = path.join(WORK, "sp ace's \"dir\" ünï");
  fs.mkdirSync(dir);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "mdbg-outside-"));
  for (const t of TOOLSET) {
    if (!have(t)) { skip("[11] paths with " + t.tool, "not installed here"); continue; }
    const odd = path.join(dir, "it's \"sämple\" file." + t.ext);
    fs.copyFileSync(path.join(FIX, "sample." + t.ext), odd);
    let L = await start(odd, [{ line: t.bp }], { tool: t.tool });
    await L.act("continue");
    ok(v(L).status === "paused" && v(L).line === t.bp && v(L).func === "add" && v(L).file === odd, "[11] " + t.tool + ": a file with spaces, quotes and non-ASCII letters in its path is debugged", where(L) + JSON.stringify(L.s.breakpoints));
    await clean(L, t.tool + " odd path");
    const far = path.join(out, "far." + t.ext), link = path.join(WORK, "link." + t.ext);
    fs.copyFileSync(path.join(FIX, "sample." + t.ext), far);
    try { fs.unlinkSync(link); } catch (e) { }
    fs.symlinkSync(far, link);
    L = await start(far, [{ line: t.bp }], { tool: t.tool });
    await L.act("continue");
    ok(v(L).line === t.bp && v(L).func === "add", "[11] " + t.tool + ": a file outside the project folder is debugged", where(L));
    await clean(L, t.tool + " outside file");
    L = await start(link, [{ line: t.bp }], { tool: t.tool });
    await L.act("continue");
    ok(v(L).line === t.bp && v(L).func === "add", "[11] " + t.tool + ": a symlinked file is debugged", where(L));
    await clean(L, t.tool + " symlink");
  }
  fs.rmSync(out, { recursive: true, force: true });
});
section("input", async () => {
  ok(/reads from the keyboard/.test(D.readsInput("python", "name = input()\nprint(name)\n")) && /another way/.test(D.readsInput("python", "name = input()\n")), "[12] a Python program that reads input is refused up front, with what to do instead");
  if (which("node")) {
    const f = path.join(WORK, "asks.js");
    fs.writeFileSync(f, "let got = 'nothing';\nprocess.stdin.on('data', (d) => { got = String(d); });\nprocess.stdin.on('end', () => { console.log('input ended, got ' + got); });\nprocess.stdin.resume();\nsetTimeout(() => { console.log('timer, got ' + got); process.exit(0); }, 600);\n");
    const L = await start(f, []);
    await L.act("continue");
    ok(v(L).status === "finished" && /got nothing/.test(v(L).output) && !/exec|__MD/.test(v(L).output), "[12] JavaScript: the program's input is not the debugger's pipe, so it reads nothing and does not hang", where(L) + v(L).output);
    await clean(L, "JavaScript input");
  }
  for (const tool of ["lldb", "gdb"]) {
    if (!have({ tool, bin: tool, needs: "clang" })) continue;
    const f = path.join(WORK, "asks.c");
    fs.writeFileSync(f, "#include <stdio.h>\nint main(void) {\n    int c = getchar();\n    printf(\"got %d\\n\", c);\n    return 0;\n}\n");
    const L = await start(f, [], { tool });
    await L.act("continue");
    ok(v(L).status === "finished" && /got -1/.test(v(L).output), "[12] " + tool + ": a C program that reads input gets an empty input and does not hang", where(L) + v(L).output);
    await clean(L, tool + " input");
  }
});

/* ------------------------------------------------------------------ breakpoints and stepping */
section("breakpoints", async () => {
  for (const t of TOOLSET) {
    if (!have(t)) { skip("[13] breakpoints with " + t.tool, "not installed here"); continue; }
    const L = await start("sample." + t.ext, [{ func: "add" }], { tool: t.tool });
    await L.act("continue");
    ok(v(L).status === "paused" && v(L).func === "add", "[13] " + t.tool + ": a breakpoint on a function name stops in that function", where(L) + JSON.stringify(L.s.breakpoints));
    const many = [];
    for (let i = 0; i < 12; i++) { const r = await L.act("break", { line: t.next }); many.push(r.error || "ok"); if (i === 0) await L.act("break", { line: t.callLine + 1 }); }
    ok(many[0] === "ok" && many.slice(1).every((m) => /already set/.test(m)) && L.s.breakpoints.length === 3, "[14] " + t.tool + ": adding the same line again is refused; three breakpoints are held", many.join(",") + JSON.stringify(L.s.breakpoints));
    ok(L.s.breakpoints.every((b) => b.state === "set"), "[14] " + t.tool + ": the debugger accepted each breakpoint", JSON.stringify(L.s.breakpoints));
    await L.act("continue");
    ok(v(L).line === t.next, "[14] " + t.tool + ": a breakpoint added while paused is hit", where(L));
    await L.act("clear", { line: t.callLine + 1 });
    await L.act("continue");
    ok(v(L).status === "finished", "[14] " + t.tool + ": a removed breakpoint is not hit", where(L));
    await clean(L, t.tool + " breakpoints");
  }
  if (which("python3")) {
    const L = await start("main2.py", [{ file: path.join(WORK, "helper.py"), line: 2 }]);
    await L.act("continue");
    ok(v(L).status === "paused" && base(v(L).file) === "helper.py" && v(L).line === 2 && /\bn=4\b/.test(names(L)), "[13] Python: a breakpoint in another file is hit", where(L) + JSON.stringify(L.s.breakpoints));
    await clean(L, "other-file breakpoint");
    /* what pdb itself says when the engine has no source to check against */
    const s = session("sample.py", { source: "" }), P = new Live(s);
    await P.ready(); await P.act("start", { breakpoints: [{ line: 99 }] });
    ok(s.breakpoints[0].state === "refused" && /past the end/.test(s.breakpoints[0].note), "[13] Python: pdb's own refusal of a line past the end is read", JSON.stringify(s.breakpoints));
    await clean(P, "pdb refusal");
  }
  for (const tool of ["lldb", "gdb"]) {
    if (!have({ tool, bin: tool, needs: "clang" })) continue;
    const s = session("sample.c", { tool, source: "" }), L = new Live(s);
    await L.ready(); await L.act("start", { breakpoints: [{ line: 2 }, { line: 99 }, { func: "nowhere" }] });
    ok(s.breakpoints[0].state !== "refused" && s.breakpoints[1].state === "refused" && s.breakpoints[2].state === "refused" && v(L).status === "paused", "[13] " + tool + ": a line past the end and an unknown function are refused by the debugger and shown as refused", JSON.stringify(s.breakpoints));
    await clean(L, tool + " refusals");
  }
});
section("stepping", async () => {
  if (which("python3")) {
    const L = await start("lib.py", [{ line: 4 }]);
    await L.act("continue"); await L.act("into");
    ok(v(L).status === "paused" && v(L).stack[0].func === "dumps" && v(L).stack[0].lib === true && /Paused inside dumps in __init__\.py, outside your code/.test(v(L).note) && base(v(L).file) === "lib.py" && v(L).line === 4, "[15] Python: stepping into a library function says so, and marks the line of your code that called it", where(L));
    await L.act("out"); await L.act("over");
    ok(base(v(L).file) === "lib.py" && v(L).stack[0].lib === false && !/outside your code/.test(v(L).note), "[15] Python: stepping out comes back to the program", where(L));
    for (let i = 0; i < 4 && v(L).status === "paused"; i++) await L.act("out");
    ok(v(L).status === "finished", "[15] Python: stepping out of the top frame runs the program to its end", where(L));
    await clean(L, "Python library step");
  }
  if (which("node")) {
    const L = await start("lib.js", [{ line: 2 }]);
    await L.act("continue"); await L.act("into");
    ok(v(L).status === "paused" && v(L).stack.length >= 1, "[15] JavaScript: stepping into a library function keeps a known place", where(L) + JSON.stringify(v(L).stack.slice(0, 2)));
    await L.act("out"); await L.act("out");
    ok(v(L).status === "paused" || v(L).status === "finished", "[15] JavaScript: stepping out of the top frame ends cleanly", where(L));
    if (v(L).status === "paused") { await L.act("continue"); ok(v(L).status === "finished", "[15] JavaScript: continue then runs to the end", where(L)); }
    await clean(L, "JavaScript library step");
  }
  for (const tool of ["lldb", "gdb"]) {
    if (!have({ tool, bin: tool, needs: "clang" })) continue;
    const L = await start("lib.c", [{ line: 6 }], { tool });
    await L.act("continue"); await L.act("into");
    ok(v(L).status === "paused" && base(v(L).file) === "lib.c" && (v(L).line === 7 || (v(L).line === 6 && /outside your code/.test(v(L).note))), "[15] " + tool + ": stepping into a C library call either steps over it (no debug information for the library) or says it is outside your code", where(L));
    if (v(L).line === 6) { await L.act("out"); ok(base(v(L).file) === "lib.c" && !/outside your code/.test(v(L).note), "[15] " + tool + ": stepping out of the library comes back to the program", where(L)); }
    for (let i = 0; i < 4 && v(L).status === "paused"; i++) await L.act("over");
    await L.act("out");
    ok(v(L).status === "finished" || v(L).status === "paused", "[15] " + tool + ": stepping out of main() ends cleanly", where(L));
    await clean(L, tool + " library step");
  }
});
section("locals", async () => {
  const cases = [["pdb", "python3", "deep.py", 12, 16], ["node", "node", "deep.js", 7, 12], ["lldb", "lldb", "deep.c", 11, 0], ["gdb", "gdb", "deep.c", 11, 0]];
  for (const [tool, bin, file, line, top] of cases) {
    if ((tool === "lldb" || tool === "gdb") ? !have({ tool, bin, needs: "clang" }) : !which(bin)) { skip("[16] locals with " + tool, "not usable here"); continue; }
    const L = await start(file, [{ line }].concat(top ? [{ line: top }] : []), { tool });
    if (top) {
      await L.act("continue");
      const longest0 = Math.max.apply(null, v(L).locals.map((l) => l.value.length).concat([0]));
      if (tool === "pdb") ok(v(L).line === top && /big=\[0, 1, 2, 3, 4, 5, \.\.\.\]/.test(names(L)) && /loop=\[\[/.test(names(L)) && longest0 <= 305, "[16] Python: a million-item list, a 100 000-character string, a 50 000-key dict and a circular list are shown short (longest " + longest0 + ")", names(L).slice(0, 500));
      if (tool === "node") ok(v(L).line === top && /big=\[0, 1, 2, 3, 4, 5, \.\.\. 1000000 items\]/.test(names(L)) && /loop=\{name: "loop", self: \{/.test(names(L)) && longest0 <= 305, "[16] JavaScript: a million-item array, a 100 000-character string and a circular object are shown short (longest " + longest0 + ")", names(L).slice(0, 500));
    }
    const t0 = Date.now(); await L.act("continue"); const took = Date.now() - t0;
    ok(v(L).status === "paused" && v(L).line === line && v(L).func === "down", "[16] " + tool + ": stops 1000 calls deep", where(L));
    ok(v(L).stack.length >= 10 && v(L).stack.length <= 80 && v(L).stack[0].func === "down", "[16] " + tool + ": the call stack is shown newest first and capped (" + v(L).stack.length + " frames)", String(v(L).stack.length));
    const longest = Math.max.apply(null, v(L).locals.map((l) => l.value.length).concat([0]));
    ok(v(L).locals.length >= 1 && longest <= 305 && took < 15000, "[16] " + tool + ": big values are shown cut short (longest " + longest + " characters, " + took + " ms)", names(L).slice(0, 300));
    if (tool === "lldb" || tool === "gdb") ok(/\bn=0\b/.test(names(L)) && /text=/.test(names(L)), "[16] " + tool + ": a 4096-byte buffer and linked structs are shown short", names(L).slice(0, 400));
    await clean(L, tool + " deep locals");
  }
});
section("eval", async () => {
  if (!which("python3")) { skip("[17] evaluate", "python3 is not installed here"); return; }
  const L = await start("side.py", [{ line: 8 }]);
  await L.act("continue");
  const a = D.action(L.s, "eval", "bump()");
  ok(a.shown[0] === "p bump()" && /changes the program/.test(a.purpose) && a.script.indexOf("p bump()") > 0, "[17] an expression with a side effect is shown as the exact debugger command, with a warning, before it runs");
  D.readAnswer(L.s, (await job(a.script)).out);
  await L.act("eval", "count");
  ok(v(L).evals[0].value === "1" && v(L).evals[1].value === "1", "[17] the side effect happens only when the command is run", JSON.stringify(v(L).evals));
  await L.act("eval", "undefined_name + 1");
  ok(/NameError/.test(v(L).evals[2].value) && v(L).status === "paused", "[17] an expression that fails shows the debugger's error and the session goes on", JSON.stringify(v(L).evals[2]));
  await clean(L, "evaluate");
});

/* ------------------------------------------------------------------ sessions */
section("sessions", async () => {
  if (!which("python3")) { skip("[18][22][23] sessions", "python3 is not installed here"); return; }
  const A = await start("sample.py", [{ line: 2 }]), B = await start("sample.py", []);
  await A.act("continue");
  ok(v(A).line === 2 && v(B).line === 1 && A.pid() !== B.pid(), "[18] two sessions run side by side with separate state");
  await A.stop();
  ok(A.done && !B.done && alive(B.pid()) && fs.existsSync(B.folder()), "[18] stopping one session leaves the other running");
  /* the same session opened twice */
  const twin = D.createSession({ id: B.s.id, file: B.s.file });
  const T = new Live(twin); await T.until(() => T.done, 8000);
  ok(twin.view.status === "failed" && /already running/.test(twin.view.note) && alive(B.pid()), "[23] opening the same session twice is refused; the first one is untouched", twin.view.note);
  ok(ps().split("\n").filter((l) => /^\s*\d+\s+\S+\s+\S*python\S* -u -m pdb/.test(l)).length === 1, "[23] there is still exactly one debugger process");
  await clean(B, "second session");
  /* [22] idle timeout */
  let s = session("sample.py"), L = new Live(s, { idleSecs: 2 });
  await L.ready(); await L.act("start", {});
  await L.until(() => L.done, 12000);
  ok(s.view.status === "stopped" && /idle/.test(s.view.note), "[22] an idle session ends itself and says so", s.view.status + " " + s.view.note);
  await clean(L, "idle timeout");
  const gone = await job(D.action(Object.assign(s, { ended: false, pending: {} , view: Object.assign(s.view, { status: "paused" }) }), "over").script);
  ok(/__MD_GONE__/.test(gone.out) && gone.code === 3, "[23] an action for a session that is gone says so at once and does not wait on a dead pipe", gone.out);
  /* [21] signal 9 */
  s = session("sample.py"); L = new Live(s);
  await L.ready(); await L.act("start", {});
  end9(L.pid());
  await L.until(() => L.done, 8000);
  ok(s.view.status === "killed" && s.view.note.indexOf("Android stopped the session") === 0, "[21] signal 9 on the debugger reads as \"Android stopped the session\"", s.view.status + " " + s.view.note);
  await clean(L, "signal 9");
  if (have({ tool: "gdb", bin: "gdb", needs: "clang" })) {
    const G = await start("loop.c", [], { tool: "gdb" });
    const r = await G.act("continue", null, { waitSecs: 1, noCollect: true });
    cp.spawnSync("pkill", ["-KILL", "-x", "md" + G.s.id]);
    await G.collect(r.n, 8);
    ok(v(G).status === "killed" && v(G).note.indexOf("Android stopped the session") === 0, "[21] signal 9 on the program itself also reads as \"Android stopped the session\", not as a crash", where(G));
    await clean(G, "signal 9 on the program");
  }
  /* cancelling the session job, the way Core's Stop does: TERM to the job's shell and its children */
  s = session("loop.py"); L = new Live(s);
  await L.ready(); await L.act("start", {}); await L.act("continue", null, { waitSecs: 1, noCollect: true });
  const dpid = L.pid();
  cp.spawnSync("pkill", ["-TERM", "-P", String(L.child.pid)]); L.child.kill("SIGTERM");
  await L.until(() => L.done, 8000); await sleep(300);
  ok(!alive(dpid) && !fs.existsSync(L.folder()) && !/sleep 31337/.test(ps()), "[20][23] cancelling the session job ends the debugger and its children and removes the folder");
  D.userStopped(s);
  ok(s.view.status === "stopped", "[20] a cancelled session reads as stopped");
  /* a folder left behind by a session whose shell was killed outright */
  s = session("sample.py"); L = new Live(s);
  await L.ready(); await L.act("start", {});
  const orphan = L.pid(); L.child.kill("SIGKILL"); await L.until(() => L.done, 5000);
  ok(alive(orphan) && fs.existsSync(L.folder()), "(setup) a killed session shell leaves its debugger and folder behind");
  const all = await job(D.stopAllScript());
  ok(/__MD_SWEPT__:1/.test(all.out) && !alive(orphan) && !fs.existsSync(BASE), "[23] leaving the Debugger ends every session left on the phone and removes every folder", all.out);
  fs.mkdirSync(path.join(BASE, "stale1"), { recursive: true }); fs.writeFileSync(path.join(BASE, "stale1", "pid"), "999999\n"); fs.writeFileSync(path.join(BASE, "stale1", "sh"), "999998\n");
  const N = await start("sample.py", []);
  ok(!fs.existsSync(path.join(BASE, "stale1")) && v(N).status === "paused", "[23] starting a session removes a stale folder whose debugger is no longer running");
  await clean(N, "stale folder");
});
section("snapshot", async () => {
  for (const t of TOOLSET) {
    if (!have(t)) { skip("[19] one pass with " + t.tool, "not installed here"); continue; }
    let s = session("sample." + t.ext, { tool: t.tool });
    let a = D.snapshotScript(s, t.bp, { secs: 30 });
    ok(!a.error && /once under/.test(a.purpose) && /at most 30 seconds/.test(a.purpose), "[19] " + t.tool + ": the one-pass run has its command and purpose for the bubble");
    let r = await job(a.script), st = D.readAnswer(s, r.out);
    ok(st.state === "done" && s.view.status === "paused" && s.view.line === t.bp && s.view.func === "add", "[19] " + t.tool + ": one pass stops at the breakpoint", JSON.stringify([s.view.status, s.view.line, s.view.func, s.view.note]) + r.out.slice(-500));
    ok(/\ba=2\b/.test(s.view.locals.map((l) => l.name + "=" + l.value).join(" ")) && s.view.stack.length >= 2 && /stepping needs Meridian Core/.test(s.view.note), "[19] " + t.tool + ": it shows locals and the stack, and says that stepping needs Core", s.view.note);
    ok(!fs.existsSync(path.join(BASE, s.id)) && !!D.action(s, "over").error, "[19][24] " + t.tool + ": one pass leaves no folder, and no step is accepted afterwards");
    s = session("exit3." + t.ext, { tool: t.tool });
    a = D.snapshotScript(s, t.tool === "pdb" ? 4 : t.tool === "node" ? 2 : 3, { secs: 30 });
    r = await job(a.script); D.readAnswer(s, r.out);
    ok(s.view.status === "finished" && /ended before it reached line/.test(s.view.note), "[19][5] " + t.tool + ": a program that ends before the breakpoint is reported so", s.view.status + " " + s.view.note + r.out.slice(-300));
    const sShort = session("loop." + t.ext, { tool: t.tool, source: "" });
    const aShort = D.snapshotScript(sShort, 999, { secs: 1 });
    const tShort0 = Date.now(); const rShort = await job(aShort.script); D.readAnswer(sShort, rShort.out); const dtShort = Date.now() - tShort0;
    s = session("loop." + t.ext, { tool: t.tool, source: "" });
    a = D.snapshotScript(s, 999, { secs: 3 });
    const tLong0 = Date.now(); r = await job(a.script); D.readAnswer(s, r.out); const dtLong = Date.now() - tLong0; await sleep(200);
    ok(dtShort < dtLong && sShort.view.status === "stopped" && s.view.status === "stopped" && /did not reach the breakpoint within the time allowed/.test(s.view.note) && !fs.existsSync(path.join(BASE, s.id)) && !/sleep 31337/.test(ps()), "[19][7] " + t.tool + ": a one-pass run that never reaches its breakpoint is ended at its time limit, says so (not that Android stopped it), and its child process is gone", s.view.status + " " + s.view.note + " short=" + dtShort + "ms long=" + dtLong + "ms");
  }
});
section("review", async () => {
  /* cases found by the cold review of the code */
  ok(!!D.createSession({ id: "c1", file: "/x/a,b.py" }).error && !!D.createSession({ id: "c1", file: "/sdcard/x;;import os/a.py" }).error, "a Python path with a comma or ;; anywhere in it is refused: pdb would read part of it as a command");
  if (which("python3")) {
    const dash = path.join(WORK, "-dash.py"); fs.copyFileSync(path.join(FIX, "sample.py"), dash);
    let L = await start(dash, [{ line: 2 }]);
    await L.act("continue");
    ok(v(L).line === 2 && v(L).func === "add", "[11] a file whose name starts with a dash is debugged, not read as an option", where(L));
    /* pdb: Pause in the middle of a step would land in the program as an exception */
    ok(/only after Continue/.test(D.pauseRefusal(Object.assign({}, L.s, { view: { status: "running" }, pending: { 9: { kind: "over" } } }))) && D.pauseRefusal(Object.assign({}, L.s, { view: { status: "running" }, pending: { 9: { kind: "continue" } } })) === "", "[7] pdb: Pause is offered after Continue and refused in the middle of a step, with the reason");
    await clean(L, "dash file");
    /* a session whose own shell was killed: its debugger is still alive, and the next session must clear both */
    L = await start("loop.py", []);
    await L.act("continue", null, { waitSecs: 1, noCollect: true });
    const orphan = L.pid(), dir = L.folder();
    L.child.kill("SIGKILL"); await L.until(() => L.done, 5000);
    ok(alive(orphan) && fs.existsSync(dir), "(setup) the session shell is killed; its debugger and folder are still there");
    const N = await start("sample.py", []);
    await sleep(300);
    ok(!alive(orphan) && !fs.existsSync(dir) && !/sleep 31337/.test(ps()) && v(N).status === "paused", "[23] the next session ends a debugger that outlived its killed session, with its children, and removes its folder");
    await clean(N, "after an outlived debugger");
    /* the same, cleaned at once by the stop script the page runs when a session job vanishes */
    L = await start("loop.py", []);
    await L.act("continue", null, { waitSecs: 1, noCollect: true });
    const o2 = L.pid(); L.child.kill("SIGKILL"); await L.until(() => L.done, 5000);
    D.jobLost(L.s);
    await job(D.stopScript(L.s)); await sleep(200);
    ok(!alive(o2) && !fs.existsSync(L.folder()) && !/sleep 31337/.test(ps()), "[20] when a session job vanishes, the stop script ends the debugger it left behind and removes the folder");
    /* one pass on a symlinked file */
    const far = path.join(WORK, "real-one.py"), link = path.join(WORK, "link-one.py");
    fs.copyFileSync(path.join(FIX, "sample.py"), far); fs.symlinkSync(far, link);
    let s = session(link), a = D.snapshotScript(s, 2, { secs: 20 }), r = await job(a.script); D.readAnswer(s, r.out);
    ok(s.view.status === "paused" && s.view.line === 2 && s.view.file === link, "[11][19] one pass on a symlinked Python file reaches its breakpoint", s.view.status + " " + s.view.note);
    /* one pass whose debugger is killed */
    s = session("loop.py", { source: "" }); a = D.snapshotScript(s, 999, { secs: 20 });
    const jr = job(a.script); await sleep(2500);
    const pidFile = path.join(BASE, s.id, "pid"); if (fs.existsSync(pidFile)) end9(+fs.readFileSync(pidFile, "utf8"));
    r = await jr; D.readAnswer(s, r.out); await sleep(200);
    ok(s.view.status === "killed" && s.view.note.indexOf("Android stopped the session") === 0 && !fs.existsSync(path.join(BASE, s.id)), "[21][19] a one-pass run whose debugger gets signal 9 reads as \"Android stopped the session\"", s.view.status + " " + s.view.note + r.out.slice(-200));
    cp.spawnSync("pkill", ["-f", "sleep 31337"]);
    /* an answer larger than Core's channel still starts with the place to resume from and ends with the stack */
    const big = path.join(WORK, "bigout.py");
    fs.writeFileSync(big, "for i in range(400):\n    print('x' * 1500)\nstop = 1\nprint('end')\n");
    L = await start(big, [{ line: 3 }]);
    const ans = await job(D.action(L.s, "continue", null, { waitSecs: 15 }).script);
    D.readAnswer(L.s, ans.out);
    ok(ans.out.length < 36000 && /__MD_AT__/.test(ans.out.slice(0, 200)) && v(L).status === "paused" && v(L).line === 3, "[9] 600 000 bytes of output before a stop: the answer stays under Core's 40 000-character channel (" + ans.out.length + ") and the stop is still read", where(L));
    await clean(L, "big answer");
  }
  if (which("node")) {
    const f = path.join(WORK, "fo.js");
    fs.writeFileSync(f, "const f = 7;\nconst o = 'mine';\nconst word = 'ž'.repeat(300);\nconsole.log(f, o);\n");
    const L = await start(f, [{ line: 4 }]);
    await L.act("continue");
    ok(/\bf=7\b/.test(names(L)) && /o="mine"/.test(names(L)) && /word="ž/.test(names(L)), "[16] JavaScript: variables named f and o show their own values, and a long non-ASCII string still arrives", names(L).slice(0, 200));
    await clean(L, "node names");
  }
  if (which("clang") && (have(TOOLSET[2]) || have(TOOLSET[3]))) {
    const f = path.join(WORK, "maths.c");
    fs.writeFileSync(f, "#include <math.h>\n#include <stdio.h>\nint main(int argc, char **argv) {\n    double r = sqrt((double)argc + 8.0);\n    printf(\"%f\\n\", r);\n    return 0;\n}\n");
    const L = await start(f, []);
    ok(v(L).status === "paused" && v(L).func === "main", "[3] a C program that uses math.h builds and starts (linked with -lm)", where(L) + v(L).output);
    await clean(L, "math.h");
  }
});
section("secrets", async () => {
  if (!which("python3")) { skip("[26] secrets", "python3 is not installed here"); return; }
  const L = await start("odd.py", [{ line: 8 }]);
  await L.act("continue");
  const files = fs.readdirSync(L.folder()).sort().join(",");
  ok(files === "in,last,out,pid,sh", "[26] the private folder holds only the pipe, the log, two PIDs and the idle clock (" + files + ")");
  ok((fs.statSync(path.join(L.folder(), "out")).mode & 0o077) === 0, "[26] the log is readable by Termux only");
  ok(/hunter2/.test(names(L)), "(setup) the program holds a secret in a variable, and the locals show it on screen");
  ok(!/hunter2|secret/.test(D.sessionScript(L.s)) && !/hunter2/.test(L.last.script), "[26] no value from the program is written into a script");
  await clean(L, "secrets");
  ok(!fs.existsSync(BASE), "[26] after Stop nothing of the session is left on disk: no log, no history", fs.existsSync(BASE) ? fs.readdirSync(BASE).join(",") : "");
  const leak = cp.spawnSync("grep", ["-rl", "hunter2", HOME], { encoding: "utf8" }).stdout.trim();
  ok(leak === "", "[26] the secret is nowhere under Termux's home after the session", leak);
});

(async () => {
  for (const [name, fn] of SECTIONS) {
    if (ONLY && name !== ONLY) continue;
    console.log("--- " + name);
    try { await fn(); } catch (e) { ok(false, name + " threw", e && e.stack); }
  }
  await job(D.stopAllScript());
  const left = ps().split("\n").filter((l) => l.indexOf(HOME) >= 0 || l.indexOf(WORK) >= 0 || /sleep 31337/.test(l));
  ok(left.length === 0, "[24] at the end no process from any test session is running", left.join(" ; "));
  ok(!fs.existsSync(BASE) || fs.readdirSync(BASE).length === 0, "[24] at the end no session folder is left");
  fs.rmSync(HOME, { recursive: true, force: true }); fs.rmSync(WORK, { recursive: true, force: true });
  console.log("\ndebugtest: " + passed + " passed, " + fails + " failed, " + skipped.length + " skipped" + (skipped.length ? " (" + skipped.join("; ") + ")" : ""));
  process.exit(fails ? 1 : 0);
})();
