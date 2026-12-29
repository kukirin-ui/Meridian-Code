/* meridian-jobs.js: a model job by name through Core, its answer, the answer ceiling and an answer's words.
   node tools/check/test_stations.js phone/termux-jobs */
"use strict";
const path = require("path");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "..", "kernel", "clock", "web", "meridian-clock.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const started = [], recs = {};
globalThis.MeridianWork = { available: () => "1", app: () => "parallel", start: (k, id, req) => { started.push({ k, id, req: JSON.parse(req) }); return "ok"; }, cancel: () => "ok" };
const ears = [];
globalThis.MeridianBus = { read: (port, id) => (recs[id] ? { data: recs[id] } : null), subscribe: (port, fn) => { ears.push(fn); return () => { ears.splice(ears.indexOf(fn), 1); }; } };
require(path.join(__dirname, "..", "web", "meridian-jobs.js"));
const J = globalThis.MeridianJobs;
require(path.join(__dirname, "..", "web", "port-console.js"));
const C = globalThis.MeridianPortConsole;
const shell = C.shellScript(8080, "$HOME/a b", "echo ok");
ok(shell.includes("mkdir -p $HOME/.meridian/ports/8080") && shell.includes("cd '$HOME/a b'") && shell.includes("@@RC $RC"), "phone layer builds a per-port shell session");
const poll = C.pollScript([{port:8080,page:"home"},{port:8081,page:"build"},{port:8082,page:"state"},{port:8083,page:"home",min:true}], 4, {
  logPath: p => "$HOME/.meridian/ports/" + p + "/server.log",
  buildLog: p => p === 8081 ? {state:"$HOME/build.state",log:"$HOME/build.log"} : null,
  statusScript: () => "echo STATUS"
});
ok(poll.includes("@@LOG 8080") && poll.includes("@@BLD 8081") && poll.includes("@@ST") && !poll.includes("@@LOG 8083") && poll.includes('echo "@@END"'), "phone layer builds live port polling scripts", poll);
const parsed = C.parsePoll("@@LOG 8080\nline one\n@@BLD 8081\nRUNNING 123 waiting\nline two\n@@ST\nCPU 2\n@@END");
ok(parsed.logs["8080"] === "line one" && parsed.builds["8081"] === "RUNNING 123 waiting\nline two" && parsed.status === "CPU 2" && parsed.hasStatus, "phone layer parses the console marker protocol", parsed);
const emptyStatus = C.parsePoll("@@ST\n\n@@END");
ok(emptyStatus.hasStatus && emptyStatus.status === "", "phone layer preserves an empty status marker");
ok(J.ANSWER === 65536 && J.cap(0) === 65536 && J.cap(500) === 500 && J.cap(100000) === 65536 && J.cap("x") === 65536, "the answer ceiling is 65536; a smaller ask stays smaller");
ok(J.words(JSON.stringify({ choices: [{ message: { content: "<think>hm</think>\nTOOL: map" } }] })) === "TOOL: map" && J.words("plain") === "plain" && J.words("a</think> b") === "b", "an answer's words, without the thinking");
(async function () {
  const p = J.model("agent", "/v1/chat/completions", { messages: [], max_tokens: J.cap() }, { prefix: "cd" });
  setTimeout(() => { recs[started[0].id] = { state: "done", code: 200, text: "{\"choices\":[{\"message\":{\"content\":\"hi\"}}]}", route: { job: "agent", port: 8080 } }; }, 30);
  const r = await p;
  ok(started[0].k === "http" && started[0].req.job === "agent" && !started[0].req.url && JSON.parse(started[0].req.body).max_tokens === 65536, "a model job names the job, never a port, with the ceiling as its answer size", started[0]);
  ok(r.ok && J.words(r.text) === "hi" && r.route.port === 8080, "the answer and Core's route come back", r);
  /* a job that outlived its page: wait picks up the same record and gives the same answer */
  recs["a-old"] = { state: "running", text: "", ms: 4000 };
  const w = J.wait("a-old", { timeoutMs: 60000 });
  setTimeout(() => { recs["a-old"] = { state: "done", code: 200, text: "later", ms: 9000 }; }, 30);
  const wr = await w;
  ok(wr.ok && wr.text === "later" && wr.ms === 9000 && started.length === 1, "wait follows a job started earlier, without starting another", wr);
  const none = await J.wait("a-none");
  ok(!none.ok && /no record/.test(none.err), "wait on a job Core never had says so", none);
  /* Heat Guard: a job that waits for the phone to cool has no time limit, and its step says why */
  recs["a-hot"] = { state: "running", text: "", ms: 0, gate: { port: 0, state: "hot", role: "", why: "Paused by Heat Guard: the phone is at 55 °C. It goes on by itself at 40 °C." } };
  ok(/55 °C/.test(J.hot(recs["a-hot"])) && J.hot({ state: "running" }) === "" && J.hot(null) === "", "hot() is Core's own sentence");
  const hotP = J.wait("a-hot", { timeoutMs: 1200 });
  setTimeout(() => { recs["a-hot"] = { state: "done", code: 200, text: "cool", ms: 2500 }; }, 2500);
  const hr = await hotP;
  ok(hr.ok && hr.text === "cool", "a job outlives its limit while it cools", hr);
  /* a script's end is heard the moment Core says it, not at the next second; and nobody listens on after it */
  const before = ears.length, t0 = Date.now(), sp = J.script("echo hi", 5000);
  setTimeout(() => { const id = started[started.length - 1].id; recs[id] = { state: "done", code: 0, text: "hi\n\nexit 0\n" }; ears.slice().forEach((f) => f()); }, 40);
  const sr = await sp, took = Date.now() - t0;
  ok(sr.code === 0 && /^hi/.test(sr.out) && took < 400, "a script's end is heard at once", { sr, took });
  ok(ears.length === before, "and nobody listens on after it", ears.length);
  /* what Core refused, or somebody stopped, did not end well: exit 0 there called a job that never ran a success */
  const ends = {}; for (const [state, code] of [["error", 0], ["cancelled", 0], ["error", 7], ["done", 3]]) {
    const p = J.script("echo x", 5000); recs[started[started.length - 1].id] = { state, code, text: "", err: "Core is busy" }; ends[state + code] = (await p).code; }
  ok(ends.error0 === 1 && ends.cancelled0 === 130 && ends.error7 === 7 && ends.done3 === 3, "a refused or stopped script is never exit 0", ends);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
