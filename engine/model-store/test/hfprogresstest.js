/* Chat's Hugging Face download on the work steps (engine/model-store, in Chat's whole page): it shows on the pill and the
   thin top bar with how much of how much has come, Chat looks by itself every 4 s, and the run ends on DONE or FAIL
   (owner, 2026-12-21: nothing showed a download).   node tools/check/test_stations.js engine/model-store */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
(async function () {
  const a = K.app("chat");
  a.run(`window.__sent = []; window.__answer = ""; window.termuxRun = function (sc) { __sent.push(sc); return Promise.resolve({ ok: true, out: __answer }); };
         X.mesh.hfdl = { name: "Qwen3-4B Q8_0", file: "Qwen3-4B-Q8_0.gguf", parts: ["Qwen3-4B-Q8_0.gguf"], bytes: 4294967296, msg: "" }; hfWatch();`);
  ok(a.run("MeridianSteps.runs().some(function (r) { return !r.end && r.engine === 'Models'; })"), "a running download is a run on the work steps");
  a.run(`__answer = "  12  4096M   12  500M\\nSIZE 1073741824"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  const words = a.run("JSON.stringify(MeridianSteps.runs()[0].steps[0])");
  ok(/"live":"1\.0 \/ 4\.0 GB · 25 %"/.test(words) && /"frac":0\.25/.test(words), "it says how much of how much, and how far (25 %)", words);
  ok(/stat -c %s/.test(a.run("__sent[__sent.length - 1]")) && /Qwen3-4B-Q8_0\.gguf\.part/.test(a.run("__sent[__sent.length - 1]")), "it measures the file and its .part in Termux");
  a.run(`__answer = "DONE\\nSIZE 4294967296"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  ok(a.run("X.mesh.hfdl === null && MeridianSteps.runs()[0].end && MeridianSteps.runs()[0].ok === true"), "DONE ends the run as done and forgets the download");
  a.run(`X.mesh.hfdl = { name: "B", file: "b.gguf", parts: ["b.gguf"], bytes: 100, msg: "" }; hfWatch(); __answer = "FAIL 'b.gguf'\\nSIZE 10"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  ok(a.run("MeridianSteps.runs().filter(function (r) { return r.title === 'Download B'; })[0].ok === false"), "FAIL ends the run as failed, with Termux's words");
  a.run(`X.mesh.hfdl = { name: "C", file: "c.gguf", parts: ["c.gguf"], bytes: 100, msg: "" }; __answer = "12 100M\\nHELD\\nSIZE 10"; hfCheck();`);
  await new Promise((r) => setTimeout(r, 30));
  ok(/^Paused by Core/.test(a.run("X.mesh.hfdl.msg")), "a download the Governor paused says so", a.run("X.mesh.hfdl.msg"));

  /* the script itself, in a real shell with a stand-in curl: its connection breaks twice, then the rest comes */
  const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"), H = fs.mkdtempSync(path.join(os.tmpdir(), "hf-"));
  fs.mkdirSync(H + "/bin"); fs.mkdirSync(H + "/m");
  fs.writeFileSync(H + "/bin/curl", '#!/bin/sh\n[ "$1" = -sI ] && { [ -f $HOME/sum ] && printf "HTTP/2 302\\r\\nx-linked-etag: \\"%s\\"\\r\\n" "$(cat $HOME/sum)"; exit 0; }\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && O="$2"; shift; done\nprintf x >> "$O"; N=$(wc -c < "$O"); echo "try $N" >> $HOME/tries\n[ -f $HOME/refuse ] && exit 22\n[ "$N" -ge 3 ] || exit 56\n', { mode: 0o755 });
  fs.writeFileSync(H + "/bin/sleep", "#!/bin/sh\n/bin/sleep 0.05\n", { mode: 0o755 });
  a.run("X.mesh.dir = " + JSON.stringify(H + "/m"));
  const go = (f) => { fs.rmSync(H + "/tries", { force: true }); const r = cp.spawnSync("sh", ["-c", a.run("hfScript({ path: '" + f + "', repo: 'o/r' }, true)")], { env: { HOME: H, PATH: H + "/bin:" + process.env.PATH }, encoding: "utf8", timeout: 15000 }); return { out: r.stdout, log: fs.readFileSync(H + "/.meridian/hf-dl.log", "utf8"), tries: fs.readFileSync(H + "/tries", "utf8").trim().split("\n").length }; };
  let r = go("q.gguf");
  ok(/STARTED/.test(r.out) && /DONE/.test(r.log) && r.tries === 3 && fs.existsSync(H + "/m/q.gguf") && !fs.existsSync(H + "/m/q.gguf.part"), "a broken connection goes on where it was, and the job stays until the file is there", JSON.stringify(r));
  const sum = require("crypto").createHash("sha256").update("xxx").digest("hex");
  ok(/came without a checksum/.test(r.log), "a file the server gives no checksum for says so", r.log);
  fs.writeFileSync(H + "/sum", sum); r = go("good.gguf"); ok(/DONE/.test(r.log) && !/NOTE/.test(r.log) && fs.existsSync(H + "/m/good.gguf"), "a file is compared with the checksum Hugging Face says", JSON.stringify(r));
  fs.writeFileSync(H + "/sum", sum.replace(/^./, sum[0] === "0" ? "1" : "0")); r = go("bad.gguf"); ok(/FAIL bad\.gguf did not match/.test(r.log) && !fs.existsSync(H + "/m/bad.gguf") && !fs.existsSync(H + "/m/bad.gguf.part"), "one that is not the same is refused and not kept", JSON.stringify(r));
  fs.writeFileSync(H + "/refuse", ""); r = go("w.gguf");
  ok(/FAIL w\.gguf/.test(r.log) && !/DONE/.test(r.log) && r.tries === 1, "what the server refuses is said at once, not tried again", JSON.stringify(r));
  fs.rmSync(H, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
