/* 3.0.32 Parallel's projects (apps/parallel/web/meridian-project.js): several programs that work together.
   A stand-in model plans three programs (one needs the other two), the owner drops nothing and starts; each program is
   written through MeridianCodegen.write in the order its needs give, told the interface and the code of what it uses;
   run_all.sh fails once, is fixed once with the output, then prints PROJECT OK in the Sandbox. A bad plan is refused. */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, ".."); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x !== undefined && x !== "" && !c ? "  | " + x : "")); if (!c) fails++; };
const el = () => ({ appendChild() {}, querySelector() { return null; } });
const listeners = {}, writes = [], asks = [], runs = [];
const PLAN = { goal: "log a sensor and summarise it", together: "logger writes data.csv, summary reads it, runner calls both",
  programs: [{ name: "runner", lang: "bash", lines: 40, role: "runs logger then summary", interface: "run.sh, no arguments", needs: ["logger", "summary"] },
    { name: "Summary", lang: "python", lines: 80, role: "prints the mean of data.csv", interface: "reads ../logger/data.csv, prints MEAN <x>", needs: ["logger"] },
    { name: "logger", lang: "c", lines: 120, role: "writes 10 readings to data.csv", interface: "writes data.csv: one number per line", needs: [] },
    { name: "logger", lang: "cobol", lines: 5, role: "a duplicate name", interface: "", needs: ["nobody"] }] };
const w = {
  document: { createElement: () => ({ set textContent(v) {}, set id(v) {} }), getElementById: () => null, head: el(), documentElement: el(), addEventListener: (k, f) => { listeners[k] = f; } },
  MeridianCodegen: {
    langs: () => ["python", "c", "bash", "javascript"], sources: () => ({ local: { name: "Qwen" }, online: null, core: true }), cancel() {},
    ask: (msgs, o) => { asks.push(msgs); const sys = msgs[0].content;
      if (/You plan software projects/.test(sys)) return Promise.resolve({ ok: true, text: "Here:\n" + JSON.stringify(PLAN) });
      const fix = msgs.some((m) => /Running it gave/.test(m.content));
      return Promise.resolve({ ok: true, text: "```sh\n" + (fix ? "sh runner/run.sh && echo PROJECT OK" : "sh runner/missing.sh && echo PROJECT OK") + "\n```" }); },
    write: (prompt, o) => { writes.push({ prompt, o }); const name = (prompt.match(/The program's name: ([\w-]+)/) || [])[1];
      return Promise.resolve({ ok: true, files: [{ path: "main." + ({ python: "py", c: "c", bash: "sh" }[o.lang]), text: "// " + name + " public api\nint read_sensor(void);\n" }], report: {} }); }
  },
  MeridianSandbox: { run: (o) => { runs.push(o); const sc = o.files.find((f) => f.path === "run_all.sh").text; return Promise.resolve(/missing/.test(sc) ? { exit: 1, out: "sh: runner/missing.sh: not found\n", err: "" } : { exit: 0, out: "MEAN 4.5\nPROJECT OK\n", err: "" }); } },
  setTimeout, clearTimeout, Promise, JSON, Math, Date, Object, Array, String, Number, RegExp, console
};
w.window = w;
vm.createContext(w);
vm.runInContext(__K.page, w);
vm.runInContext(fs.readFileSync(__K.web("meridian-code-engine.js"), "utf8"), w, { filename: "meridian-code-engine.js" });
vm.runInContext(fs.readFileSync(__K.web("meridian-project.js"), "utf8"), w, { filename: "meridian-project.js" });
const P = w.MeridianProject;

const bad = P.parsePlan("I think you should write a program.");
ok(!!bad.err, "an answer that is not a plan is refused", JSON.stringify(bad));
const pl = P.parsePlan(JSON.stringify(PLAN));
ok(pl.programs.length === 3 && pl.programs.map((p) => p.name).join() === "runner,summary,logger", "the plan keeps three programs: names made safe, the duplicate dropped", pl.programs.map((p) => p.name).join());
ok(pl.programs[2].lang === "c" && pl.programs.every((p) => p.needs.every((n) => ["logger", "summary"].includes(n))), "languages and needs are checked against what exists");
{ const long = "1" + "a".repeat(40), r = P.parsePlan(JSON.stringify({ programs: [{ name: long, lang: "python", lines: 40, role: "x", interface: "i", needs: [] }, { name: "User", lang: "python", lines: 40, role: "y", interface: "i", needs: [long] }] }));
  ok(r.programs.length === 2 && r.programs[0].name.length <= 31 && r.programs[1].needs[0] === r.programs[0].name, "a long name that starts with a digit is made to fit, and the link to it follows (the program vanished before)", JSON.stringify(r)); }
ok(P.order(pl).map((p) => p.name).join() === "logger,summary,runner", "written in the order the needs give: logger, summary, runner");
/* 3.0.32 the stricter plan: the rules, a loop, a language Termux lacks; each blocks Write until fixed */
{
  const loop = P.parsePlan(JSON.stringify({ programs: [{ name: "alpha", lang: "python", lines: 40, role: "x", interface: "i", needs: ["beta"] }, { name: "beta", lang: "python", lines: 40, role: "y", interface: "i", needs: ["alpha"] }] }));
  P._set({ inst: { python: true, c: false, bash: true, javascript: true } });
  const pr = P.problems(loop);
  ok(pr.some((x) => x.block && /A loop: (alpha → beta → alpha|beta → alpha → beta)/.test(x.text)), "a loop between programs is named and blocks Write", JSON.stringify(pr));
  const pc = P.problems(pl);
  ok(pc.some((x) => x.block && x.k === 2 && /c is not installed/.test(x.text)), "a language Termux lacks blocks Write, on that program", JSON.stringify(pc));
  P._set({ plan: loop, step: "plan" }); const h = P.pane();
  ok(/The rules \(9\)/.test(h) && /Writing order:/.test(h) && /Fix 1 problem first/.test(h) && /disabled>Fix/.test(h) && /data-pjneed="0\|beta"/.test(h), "the plan shows its rules and writing order; Write is held with the count of problems; each link can be dropped", (h.match(/Fix \d+ problems? first/) || [""])[0]);
  P._set({ plan: pl, step: "plan" }); const h2 = P.pane();
  ok(/data-pjinst="c"/.test(h2) && /Install c/.test(h2) && /pkg install -y clang/.test(h2), "a missing language is offered for install, with the exact command", (h2.match(/<code class="pj-cmd">[^<]*/) || [""])[0]);
  ok(P.installCmd("typescript") === "{ pkg install -y nodejs && npm install -g typescript; } 2>&1 | tail -n 4" && P.installCmd("cobol") === "", "TypeScript also gets its compiler from npm; an unknown language gets no command");
  const jobs = w.__jobs = []; w.MeridianSandbox.job = (cmd) => { jobs.push(cmd); return Promise.resolve({ out: "Setting up clang\nINSTALL_EXIT 0\n", code: 0 }); };
  w.MeridianSandbox.installed = () => Promise.resolve({ python: true, c: /clang/.test(jobs.join()), bash: true, javascript: true });
  P.install("c");
  P._set({ plan: null, step: "idle", inst: null });
}

P._set({ prompt: "a sensor logger, a summary and a runner", own: [{ path: "data/config.json", text: "{\"n\": 10}" }] });
P.plan();
setTimeout(() => {
  const S = P.state();
  ok(/^\{ pkg install -y clang; \}/.test(w.__jobs[0] || "") && S.inst && S.inst.c === true && !S.installing, "Install runs Termux's package install, then checks again: c is there", w.__jobs[0]);
  ok(S.step === "plan" && S.plan.programs.length === 3 && writes.length === 0, "planning stops at the plan: nothing is written before the owner confirms");
  ok(/data\/config\.json/.test(asks[0][1].content), "the owner's own files are given to the planner");
  P.start();
  (function wait(n) {
    if (P.state().step !== "done" && n < 200) return setTimeout(() => wait(n + 1), 20);
    const S2 = P.state();
    ok(writes.map((x) => (x.prompt.match(/The program's name: ([\w-]+)/) || [])[1]).join() === "logger,summary,runner", "each program written by the code engine, one by one", writes.length);
    const sum = writes[1];
    ok(sum.o.lang === "python" && sum.o.engine === true && typeof sum.o.onLive === "function", "with its own language, the full engine (its own tests) and the live screen");
    ok(/Interface of logger: writes data\.csv/.test(sum.prompt) && /int read_sensor/.test(sum.prompt) && /sibling folders: runner\/, summary\/, logger\//.test(sum.prompt), "a program is told the interface and the code of what it uses, and where it lives");
    ok(/data\/config\.json/.test(sum.prompt), "and that the owner's files are there");
    ok(runs.length === 2 && runs[1].files.some((f) => f.path === "logger/main.c") && runs[1].files.some((f) => f.path === "data/config.json") && runs[1].cmd === "sh run_all.sh", "run together in the Sandbox: every program in its folder, the owner's files, run_all.sh");
    ok(S2.integ.ok && S2.integ.fixed && /PROJECT OK/.test(S2.integ.out), "the script failed once, was fixed with its output, then printed PROJECT OK", JSON.stringify(S2.integ).slice(0, 160));
    const html = P.pane();
    ok(/The programs work together/.test(html) && /Save the project to Termux/.test(html) && (html.match(/class="pj-p ok"/g) || []).length === 3, "the pane shows three proven programs, the verdict and Save");
    console.log(fails ? fails + " failed" : "all ok"); process.exit(fails ? 1 : 0);
  })(0);
}, 50);
