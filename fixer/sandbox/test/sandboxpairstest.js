/* The Sandbox's eight places in four pairs: no language waits behind another's queue, no more works at once than there are fast
   cores, an empty place is lent; and javac starts from its own picture.   node tools/check/test_stations.js fixer/sandbox */
"use strict";
const fs = require("fs"), vm = require("vm"), os = require("os"), path = require("path"), cp = require("child_process"), crypto = require("crypto");
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "pairs-")), builds = [], live = {};
let most = 0; const load = () => Object.entries(live).reduce((n, [l, k]) => n + k * (l === "python" ? 0.5 : 1), 0);
const w = { crypto: crypto.webcrypto, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, console, Date, Promise, Uint8Array, localStorage: { getItem: () => null, setItem() {} }, btoa: (s) => Buffer.from(s, "binary").toString("base64"), atob: (s) => Buffer.from(s, "base64").toString("binary") };
w.window = w; w.globalThis = w; w.MeridianFixAudit = { record: async () => ({ ok: true }), archiveWith() {} };
w.MeridianClock = { every: (s, fn) => { const t = setInterval(fn, 10); return { stop() { clearInterval(t); } }; } };
vm.runInNewContext(K.page + "\n" + ["meridian-sandbox-run.js", "meridian-sandbox.js"].map((f) => fs.readFileSync(K.web(f), "utf8")).join("\n"), w);
/* a stand-in for Termux that takes 60 ms for a program and says which language ran when */
w.MeridianJobs = { channel: () => ({ core: () => true }), script: (cmd) => { const m = /prove '([^']+)'/.exec(cmd); if (!m) return Promise.resolve({ out: "", code: 0 }); const q = JSON.parse(Buffer.from(m[1], "base64").toString()), lang = q.files[0].path.split(".").pop() === "py" ? "python" : "java"; builds.push(q.build);
  live[lang] = (live[lang] || 0) + (q.tries ? q.atOnce : 1); most = Math.max(most, load());
  return new Promise((r) => setTimeout(() => { live[lang] -= q.tries ? q.atOnce : 1; r({ code: 0, out: "__MSB" + q.key + "_TRY__" + JSON.stringify({ n: 0, phase: "run", exit: 0, out: "", err: "", ms: 60 }) + "\n__MSB" + q.key + "_DONE__\n" }); }, 60)); } };
const S = w.MeridianSandbox, end = [], go = (lang, k) => S.run({ lang, files: [{ path: lang === "python" ? "a.py" : "A.java", text: "x" }], build: lang === "java" ? "javac A.java" : "", cmd: lang === "java" ? "java A" : "python3 a.py" }).then((r) => { end.push(lang + k); return r; });
(async () => {
  const t0 = Date.now(), all = []; for (let i = 0; i < 16; i++) all.push(go("python", i)); all.push(go("java", 0)); await new Promise((r) => setTimeout(r, 30));
  ok(S.sessions().limit === 8 && S.sessions().running === 8, "eight scripts run side by side", S.sessions());
  const rs = await Promise.all(all); ok(rs.every((r) => r.ok), "all of them answer", rs[0]);
  ok(end.indexOf("java0") < 12, "one Java build does not wait behind all the Python runs", end);
  ok(most <= 4, "never more work at once than the four fast cores", most); ok(Date.now() - t0 < 60 * 17, "side by side, not one after another", Date.now() - t0);
  most = 0; await Promise.all([0, 1, 2, 3, 4, 5].map((i) => go("java", i))); ok(most === 4, "places nobody else needs are lent: four Java builds at once, not two and not six", most);
  /* the picture of javac, with the real one */
  if (cp.spawnSync("sh", ["-c", "command -v javac"]).status === 0) {
    const line = builds.find((b) => b), dir = fs.mkdtempSync(path.join(os.tmpdir(), "pairsj-")); fs.mkdirSync(home + "/.meridian/sandbox", { recursive: true });
    fs.writeFileSync(dir + "/A.java", "public class A { public static void main(String[] a) { System.out.println(6 * 7); } }\n");
    const env = Object.assign({}, process.env, { HOME: home }), run = () => { const t = Date.now(), r = cp.spawnSync("sh", ["-c", line], { cwd: dir, env, encoding: "utf8", timeout: 20000 }); return { ms: Date.now() - t, code: r.status, out: r.stdout }; };
    const a = run(), b = run(), kept = fs.readdirSync(home + "/.meridian/sandbox");
    ok(a.code === 0 && b.code === 0 && a.out === "" && b.out === "", "javac builds, first and later, and prints nothing of its own", [a, b]);
    ok(kept.length === 1 && /^javac-\d+\.jsa(\.no)?$/.test(kept[0]), "what is kept is one picture of it, or the word that this Java cannot make one", kept);
    console.log("note " + (/no$/.test(kept[0]) ? "this Java makes no picture; it builds without" : "first build " + a.ms + " ms, from the picture " + b.ms + " ms"));
    fs.writeFileSync(dir + "/A.java", "class A { int x = \"a\"; }"); ok(run().code === 1, "a program that does not build still says so"); fs.rmSync(dir, { recursive: true, force: true });
  } else console.log("skip no javac on this machine");
  fs.rmSync(home, { recursive: true, force: true }); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
