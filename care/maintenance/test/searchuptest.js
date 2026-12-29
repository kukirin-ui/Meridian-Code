/* search-up.sh for real: the one starter of ports starts the embedding model, the search index beside it, with stand-ins for
   llama-server (engine/start-port's own) and the index. node care/maintenance/test/searchuptest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const R = K.root, HOME = fs.mkdtempSync(path.join(os.tmpdir(), "searchup-")), EP = 20000 + Math.floor(Math.random() * 20000), SP = EP + 1, M = HOME + "/.meridian", PD = M + "/ports/" + EP, PRE = PD + "/preset.env";
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 900) : "")); if (!c) fails++; };
for (const d of [PD + "/bin", M + "/bin", HOME + "/fake", HOME + "/models", HOME + "/quiet"]) fs.mkdirSync(d, { recursive: true });
const fake = fs.readFileSync(R + "/engine/start-port/src/test/resources/fake-llama-server", "utf8");   /* --help says what the build knows */
fs.writeFileSync(PD + "/bin/llama-server", fake.replace("args = sys.argv[1:]\n", "args = sys.argv[1:]\nif args == ['--help']: print('-ub  --no-warmup'); sys.exit(0)\n"), { mode: 0o755 });
for (const t of ["termux-wake-lock", "termux-wake-unlock"]) fs.writeFileSync(HOME + "/quiet/" + t, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
const MODEL = HOME + "/models/Qwen3-Embedding-0.6B-Q8_0.gguf"; fs.writeFileSync(MODEL, "GGUF general.architecture qwen3");
fs.writeFileSync(M + "/bin/vector-search-server.py", "import http.server, sys\nclass H(http.server.BaseHTTPRequestHandler):\n    def do_GET(self):\n        self.send_response(200); self.end_headers(); self.wfile.write(b'{\"ok\":true}')\n    def log_message(self, *a): pass\nhttp.server.HTTPServer(('127.0.0.1', int(sys.argv[2])), H).serve_forever()\n");
/* as Core runs it: the text itself, with the ports written in after the first line */
const text = fs.readFileSync(R + "/care/maintenance/src/main/resources/termux/search-up.sh", "utf8").replace("\n", "\nEP=" + EP + "; SP=" + SP + "\n");
const env = Object.assign({}, process.env, { HOME, MERIDIAN_ENGINE: R + "/engine", MERIDIAN_SEARCH_STABLE: "0", MERIDIAN_SEARCH_FREE_KB: "0", PATH: HOME + "/quiet:" + process.env.PATH }); delete env.MERIDIAN_PORTS;
const up = (e) => { const r = cp.spawnSync("bash", ["-c", text], { env: Object.assign({}, env, e), encoding: "utf8", timeout: 60000 }); return { out: r.stdout + r.stderr, code: r.status }; };
const pre = (k) => (new RegExp("^" + k + "='([^']*)'", "m").exec(fs.readFileSync(PRE, "utf8")) || [])[1], args = () => fs.readFileSync(HOME + "/fake/args", "utf8").trim().split("\n");
const answers = (p) => cp.spawnSync("curl", ["-s", "-m", "2", "http://127.0.0.1:" + p + "/health"]).stdout.length > 0;
const stopAll = () => { cp.spawnSync("sh", [R + "/engine/stop-port/script/stop.sh", String(EP)], { env }); cp.spawnSync("pkill", ["-f", "vector-search-server.py --port " + SP]); };
try {
  let r = up(); ok(r.code === 0 && /^READY embed=\d+ search=\d+$/m.test(r.out) && answers(EP) && answers(SP), "both servers run and answer, from a phone with no preset yet", r);
  ok(pre("ROLE") === "embedding" && /--pooling last/.test(pre("ARGS")) && args()[0].includes("--embedding") && fs.existsSync(PD + "/hold.pid"), "the port's own preset and its holder: the same start as every port", [fs.readFileSync(PRE, "utf8"), args()]);
  r = up(); ok(r.code === 0 && /already answers/.test(r.out) && args().length === 1, "asked again, it only looks", [r, args()]);

  fs.writeFileSync(M + "/search.conf", "off=0\nthreads=3\ncores=0-1\nctx=4096\nbatch=1024\nubatch=512\nngl=7\n");
  r = up(); const a = args(); /* 3 threads are asked for on 2 cores: started with 2, kept as 3 (engine/start-port) */ ok(r.code === 0 && a.length === 2 && /-c 4096 -t [23] -ngl 7/.test(a[1]) && /-b 1024/.test(a[1]) && /-ub 512/.test(a[1]) && !/-ub 2048/.test(a[1]), "the owner's settings are used at once", [r, a]);
  ok(pre("THREADS") === "3" && pre("CORES") === "0-1" && pre("CTX") === "4096" && fs.readFileSync(M + "/search.conf", "utf8") === "off=0\n", "and live in the port's preset from now on, in one place", fs.readFileSync(PRE, "utf8"));
  fs.writeFileSync(M + "/search.conf", "off=0\nthreads=$(rm -rf ~)\ncores=x;y\n"); r = up(); ok(r.code === 0 && pre("THREADS") === "3" && pre("CORES") === "0-1", "a value that is no number is not used", fs.readFileSync(PRE, "utf8"));

  fs.writeFileSync(M + "/search.conf", "off=1\n"); r = up(); ok(r.code === 0 && /^OFF /m.test(r.out) && !answers(EP) && !answers(SP), "off stops both and says so", r);
  fs.writeFileSync(M + "/search.conf", "off=0\n");
  fs.writeFileSync(HOME + "/fake/refuse", "-ub\n"); r = up(); const b = args(); ok(r.code === 0 && /READY/.test(r.out) && /-ub/.test(pre("ARGS")) && !/-ub/.test(b[b.length - 1]) && /--no-warmup/.test(b[b.length - 1]), "a build that refuses -ub gets one start without it, and the preset stays the owner's", [r, b, pre("ARGS")]); fs.unlinkSync(HOME + "/fake/refuse"); stopAll();
  fs.writeFileSync(HOME + "/fake/noembed", ""); r = up(); ok(r.code === 1 && /^FAILED this model gives no vectors/m.test(r.out) && !answers(EP), "a model that gives no vectors is said, and not left running", r); fs.unlinkSync(HOME + "/fake/noembed");
  fs.writeFileSync(HOME + "/fake/die", ""); r = up(); ok(r.code === 1 && /^(FAILED|KILLED) /m.test(r.out), "a server that ends is said with its reason", r); fs.unlinkSync(HOME + "/fake/die");
  const other = cp.spawn("python3", ["-c", "import http.server\nclass H(http.server.BaseHTTPRequestHandler):\n    def do_GET(self): self.send_response(200); self.end_headers()\n    do_POST = do_GET\n    def log_message(self, *a): pass\nhttp.server.HTTPServer(('127.0.0.1', " + EP + "), H).serve_forever()"]); for (let i = 0; i < 50 && cp.spawnSync("curl", ["-sf", "-o", "/dev/null", "http://127.0.0.1:" + EP + "/"]).status !== 0; i++) cp.spawnSync("sleep", ["0.1"]);
  r = up(); ok(r.code === 1 && /port \d+ is occupied/.test(r.out) && other.exitCode === null, "another program on the port is named and left alone", r); other.kill();
  r = up({ MERIDIAN_SEARCH_FREE_KB: "999999999999" }); ok(r.code === 1 && /^LOW_RAM /m.test(r.out) && !answers(EP), "too little memory: nothing is started", r);
  fs.renameSync(MODEL, MODEL + ".x"); r = up(); ok(r.code === 1 && /embedding model missing: /.test(r.out), "a missing model is named", r);
} finally { stopAll(); try { for (const p of fs.readFileSync(HOME + "/fake/pids", "utf8").split("\n")) if (p) try { process.kill(Number(p), "SIGKILL"); } catch (e) { } } catch (e) { } fs.rmSync(HOME, { recursive: true, force: true }); }
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
