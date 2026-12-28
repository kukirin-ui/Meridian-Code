/* The search port starts the Rust program when the phone has it, and Python when not. */
"use strict";
const cp = require("child_process"), fs = require("fs"), os = require("os"), path = require("path"), net = require("net");
const root = path.resolve(__dirname, "../../..");
const start = path.join(root, "ports/8086/src/main/resources/termux/start-vector-search-server.sh");
const stop = path.join(root, "ports/8086/src/main/resources/termux/stop-vector-search-server.sh");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c ? "" : "  | " + String(x).slice(0, 300))); if (!c) fails++; };
function free() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
}
function stub(file, engine) {
  fs.writeFileSync(file, "#!/usr/bin/env python3\nimport sys\nfrom http.server import BaseHTTPRequestHandler, HTTPServer\nport=int(sys.argv[sys.argv.index('--port')+1])\nclass H(BaseHTTPRequestHandler):\n    def do_GET(self):\n        b=b'{\"engine\":\"" + engine + "\"}'\n        self.send_response(200); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)\n    def log_message(self, *a): pass\nHTTPServer(('127.0.0.1', port), H).serve_forever()\n");
  fs.chmodSync(file, 0o755);
}
(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "search-start-"));
  const bin = path.join(home, ".meridian", "bin");
  fs.mkdirSync(bin, { recursive: true });
  const port = await free();
  fs.writeFileSync(path.join(home, ".meridian", "search-ports"), "SP=" + port + "\nEP=9\nRP=9\n");
  const env = Object.assign({}, process.env, { HOME: home, MERIDIAN_SEARCH: "" });
  stub(path.join(bin, "meridian-search"), "rust");
  stub(path.join(bin, "vector-search-server.py"), "python");
  const run = (script) => cp.spawnSync("bash", [script], { env, encoding: "utf8", timeout: 15000 });
  let up = run(start);
  ok(up.status === 0 && /STARTED engine=rust /.test(up.stdout), "rust is started when the program is there", up.stdout + up.stderr);
  const health = cp.spawnSync("curl", ["-fsS", "http://127.0.0.1:" + port + "/health"], { encoding: "utf8", timeout: 5000 });
  ok(health.stdout.includes('"engine":"rust"'), "health says the rust engine", health.stdout);
  const again = run(start);
  ok(again.status === 0 && /RUNNING port=/.test(again.stdout), "a second start sees the rust program already running", again.stdout);
  const down = run(stop);
  ok(down.status === 0 && /STOPPING vector search/.test(down.stdout), "stop recognizes the rust program", down.stdout + down.stderr);
  fs.unlinkSync(path.join(bin, "meridian-search"));
  const py = run(start);
  ok(py.status === 0 && /STARTED engine=python /.test(py.stdout), "python starts when the rust program is absent", py.stdout + py.stderr);
  const health2 = cp.spawnSync("curl", ["-fsS", "http://127.0.0.1:" + port + "/health"], { encoding: "utf8", timeout: 5000 });
  ok(health2.stdout.includes('"engine":"python"'), "health says the python engine", health2.stdout);
  run(stop);
  fs.rmSync(home, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "0 failed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
