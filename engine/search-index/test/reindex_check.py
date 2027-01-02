"""The search index follows the embedding model (run by reindextest.js; python3 only, no network but 127.0.0.1).
A stand-in embedding server answers /v1/models and /v1/embeddings for a model that the test switches, as Core › Models
would by changing the embedding port's model."""
import json, os, socket, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error, fcntl, shutil, hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "src/main/resources/termux"
fails = 0
def ok(c, n, x=""):
    global fails
    print(("ok   " if c else "FAIL ") + n + ("" if c else "  | " + str(x)[:400]), flush=True)
    if not c: fails += 1

tmp = Path(tempfile.mkdtemp(prefix="reindex-"))
home, root = tmp / "home", tmp / "root"
(home / ".meridian").mkdir(parents=True)
code = root / "a" / "b"; code.mkdir(parents=True)
for f in ("build_vectors.py", "vector-search-server.py"): shutil.copy(SRC / f, code / f)
(root / "shared" / "web").mkdir(parents=True)
cards = [{"id": "c%d" % i, "kind": "fix", "title": t, "problem": t, "body": t} for i, t in enumerate(["alpha beta", "gamma delta", "epsilon zeta"])]
(root / "shared" / "web" / "knowledge-pack.json").write_text(json.dumps({"cards": cards}))
workspace = root / "library" / "tree-link" / "web" / "skills-workspace" / "test"
workspace.mkdir(parents=True)
(workspace / "S-01.md").write_text("# Knowledge Tree routing\nSemantic retrieval for Knowledge Tree routing.\n", encoding="utf-8")
manifest = {"code": {"skills": [{"id": "S-01", "title": "Knowledge Tree routing", "card": "test/S-01.md"}]}}
tree_dir = root / "library" / "tree-link" / "web"
(tree_dir / "skill-trees.js").write_text("const SKILL_TREES = " + json.dumps(manifest) + ";\\n", encoding="utf-8")

MODEL = {"name": "/data/models/Qwen3-Embedding-0.6B-Q8_0.gguf", "dim": 16, "broken": False}
SEEN = []
PREFIXES = ("Instruct: Given a question, retrieve the library card that answers it\nQuery: ", "task: search result | query: ", "title: none | text: ")
def vec(text):
    for p in PREFIXES:
        if text.startswith(p): text = text[len(p):]
    v = [0.0] * MODEL["dim"]
    for w in text.split():
        v[int(hashlib.sha256(w.encode()).hexdigest(), 16) % MODEL["dim"]] += 1.0
    return v
class Emb(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, o):
        b = json.dumps(o).encode(); self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path == "/health": return self.send({"status": "ok"})
        if self.path == "/v1/models": return self.send({"data": [{"id": MODEL["name"]}]})
        self.send_response(404); self.end_headers()
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if MODEL["broken"]: self.send_response(500); self.send_header("Content-Length", "0"); self.end_headers(); return
        SEEN.extend(body["input"])
        self.send({"data": [{"index": i, "embedding": vec(t)} for i, t in enumerate(body["input"])]})
def free():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p
ep, sp = free(), free()
emb = ThreadingHTTPServer(("127.0.0.1", ep), Emb); threading.Thread(target=emb.serve_forever, daemon=True).start()
env = dict(os.environ, HOME=str(home), EP=str(ep), SP=str(sp), MERIDIAN_EMBED_RECHECK="0.5")
env["MERIDIAN_REPO"] = str(root)

def build(model, *extra):
    return subprocess.run([sys.executable, str(code / "build_vectors.py"), "--url", "http://127.0.0.1:%d" % ep, "--model", model, *extra], env=env, cwd=str(tmp), capture_output=True, text=True, timeout=60)
r = build("Qwen3-Embedding-0.6B-Q8_0.gguf")
ok(r.returncode == 0 and "DONE 4 cards" in r.stdout, "the index is built for Qwen3 Embedding", r.stdout + r.stderr)
ok(all(not t.startswith(PREFIXES) for t in SEEN), "Qwen3 Embedding's cards carry no prefix", SEEN[:2])
vecf = next((home / ".meridian").glob("cards-*.vec"))
# vectors made once are not made again: an update that changes one card costs one card, and nobody has to start it
web = root / "shared" / "web" / "knowledge-pack.json"
own = home / ".meridian" / "cards-own.bin"
ok(own.is_file(), "the phone keeps its vectors for the next cards")
cards[2]["body"] = "epsilon theta"; web.write_text(json.dumps({"cards": cards})); SEEN.clear()
ok(subprocess.run([sys.executable, str(code / "build_vectors.py"), "--ready"], env=env, cwd=str(tmp)).returncode == 3, "an index of older cards is not taken for this one")
r = build("Qwen3-Embedding-0.6B-Q8_0.gguf")
ok(r.returncode == 0 and len(SEEN) == 1 and "epsilon theta" in SEEN[0], "after an update only the changed card is read again", [len(SEEN), r.stdout[-300:]])
ok(len(list((home / ".meridian").glob("cards-*.vec"))) == 1, "the index of the older cards is gone", list((home / ".meridian").glob("cards-*")))
ok(subprocess.run([sys.executable, str(code / "build_vectors.py"), "--ready"], env=env, cwd=str(tmp)).returncode == 0, "and this one is ready")
shutil.copy(own, code / "cards-seed.bin"); own.unlink()
for f in (home / ".meridian").glob("cards-*.vec*"): f.unlink()
SEEN.clear(); r = build("Qwen3-Embedding-0.6B-Q8_0.gguf")
ok(r.returncode == 0 and "DONE 4 cards" in r.stdout and not SEEN, "a new phone takes the vectors that came with Core and makes none", [len(SEEN), r.stdout[-300:]])
SEEN.clear(); r = build("other.gguf"); ok(len(SEEN) == 4, "another model's vectors are not used", len(SEEN)); r = build("Qwen3-Embedding-0.6B-Q8_0.gguf")
(code / "cards-seed.bin").write_bytes(b"{broken"); vecf = next((home / ".meridian").glob("cards-*.vec"))
bad = dict(env, MERIDIAN_REPO=str(tmp / "none")); shutil.move(root / "library", root / "gone")
r = subprocess.run([sys.executable, str(code / "build_vectors.py"), "--url", "http://127.0.0.1:%d" % ep], env=bad, cwd=str(tmp), capture_output=True, text=True)
ok(r.returncode == 1 and r.stdout.startswith("ERROR ") and "Traceback" not in r.stderr, "what stops it is one line that setup can show", r.stdout + r.stderr[-200:])
shutil.move(root / "gone", root / "library")
# a partial file that cannot be gone on with is begun anew; it never stops the builds after it (audit, 2 January)
import base64
part = vecf.with_suffix(vecf.suffix + ".building"); head = json.loads(vecf.read_text().splitlines()[0]); want = vecf.read_text()
for name, text in (("rows of two sizes", json.dumps(head) + "\n" + "".join("c%d\t1.0\t%s\n" % (i, base64.b64encode(b"x" * n).decode()) for i, n in ((0, 16), (1, 12)))), ("a broken first line", "{broken\nc0\t1.0\tAAAA\n")):
    vecf.unlink(); part.write_text(text); own.unlink(missing_ok=True); (code / "cards-seed.bin").unlink(missing_ok=True)
    r = build(head["model"]); ok(r.returncode == 0 and vecf.exists() and len(vecf.read_text().splitlines()) == len(want.splitlines()) and not part.exists(), name + " in the partial index: it is built anew", (r.stdout + r.stderr)[-300:])
lock = open(vecf.with_suffix(vecf.suffix + ".lock"), "w"); fcntl.flock(lock, fcntl.LOCK_EX)
r = build("other.gguf")
ok("BUSY" in r.stdout, "a second build while one runs leaves it be", r.stdout + r.stderr)
fcntl.flock(lock, fcntl.LOCK_UN); lock.close()

srv = subprocess.Popen([sys.executable, str(code / "vector-search-server.py"), "--port", str(sp)], env=env, cwd=str(tmp), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
def get(path):
    with urllib.request.urlopen("http://127.0.0.1:%d%s" % (sp, path), timeout=5) as res: return json.loads(res.read())
def search(q, kind=None):
    body = {"query": q}
    if kind: body["kind"] = kind
    req = urllib.request.Request("http://127.0.0.1:%d/search" % sp, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as res: return res.status, json.loads(res.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read())
for _ in range(50):
    try: h = get("/health"); break
    except Exception: time.sleep(0.2)
ok(h.get("ready") and h.get("model") == "Qwen3-Embedding-0.6B-Q8_0.gguf" and not h.get("rebuilding"), "the server serves the index of the model the port runs", h)
SEEN.clear(); code_, res = search("alpha beta")
ok(code_ == 200 and res["results"] and res["results"][0]["id"] == "c0", "a search finds the card", res)
ok(SEEN and SEEN[0].startswith(PREFIXES[0]), "the question is written Qwen3 Embedding's way", SEEN[:1])
code_, skill_res = search("Knowledge Tree routing", "skill")
ok(code_ == 200 and skill_res["results"] and skill_res["results"][0]["id"] == "skill:S-01" and skill_res["results"][0]["kind"] == "skill",
   "a typed skill search returns only the namespaced Knowledge Tree card", skill_res)
code_, fix_res = search("alpha beta", "fix")
ok(code_ == 200 and fix_res["results"] and fix_res["results"][0]["id"] == "c0" and fix_res["results"][0]["kind"] == "fix",
   "a typed fix search keeps recipe cards separate", fix_res)

MODEL.update(name="/data/models/embeddinggemma-300M-Q8_0.gguf", dim=12)   # Core › Models changed the embedding model
time.sleep(0.8)
code_, res = search("alpha beta")
ok(code_ == 503 and res.get("rebuilding") and res.get("index_model") == "Qwen3-Embedding-0.6B-Q8_0.gguf" and res.get("embedding_model") == "embeddinggemma-300M-Q8_0.gguf",
   "another model on the port: no comparing across models, the answer says the index is being built again", res)
h = {}
for _ in range(150):
    h = get("/health")
    if h.get("model") == "embeddinggemma-300M-Q8_0.gguf" and not h.get("rebuilding"): break
    time.sleep(0.2)
ok(h.get("model") == "embeddinggemma-300M-Q8_0.gguf" and h.get("dim") == 12 and h.get("ready"), "the rebuild for the new model ran by itself and was loaded without a restart", h)
ok(any(t.startswith(PREFIXES[2]) for t in SEEN), "EmbeddingGemma's cards were written its way (title: none | text:)", [t[:30] for t in SEEN[-3:]])
SEEN.clear(); code_, res = search("gamma delta")
ok(code_ == 200 and res["results"] and res["results"][0]["id"] == "c1" and SEEN[0].startswith(PREFIXES[1]), "searches work again, the question written EmbeddingGemma's way", [res, SEEN[:1]])
log = (home / ".meridian" / "index-build.log").read_text() if (home / ".meridian" / "index-build.log").exists() else ""
ok("DONE 4 cards" in log, "the background build wrote its log", log[-300:])   # 3 recipe cards + the Knowledge Tree skill (S-01)

# the build fails (the embedding port answers 500): the server reads its own log and names the fix; Boot's fix runs it
MODEL.update(name="/data/models/other-embed.gguf", dim=8, broken=True)
time.sleep(0.8); search("alpha beta")
for _ in range(250):
    h = get("/health"); b = h.get("build") or {}
    if b.get("fix") == "start-embedding": break
    if not b.get("running"): search("alpha beta")
    time.sleep(0.2)
ok(b.get("fix") == "start-embedding" and "did not answer" in b.get("problem", ""), "a failed build: the log is read on the phone and the fix named (the embedding port)", b)
lines = get("/buildlog").get("lines") or []
ok(any("500" in l for l in lines), "the log's last lines are there for Boot to show", lines[-3:])
MODEL["broken"] = False
req = urllib.request.Request("http://127.0.0.1:%d/rebuild" % sp, data=b'{"fresh": true}', headers={"Content-Type": "application/json"})
with urllib.request.urlopen(req, timeout=5) as res: rb = json.loads(res.read())
ok(rb.get("ok") and rb.get("started") and rb.get("model") == "other-embed.gguf", "Start over builds it again for the port's model", rb)
for _ in range(150):
    h = get("/health")
    if h.get("model") == "other-embed.gguf" and h.get("ready"): break
    time.sleep(0.2)
ok(h.get("model") == "other-embed.gguf" and h.get("dim") == 8 and not (h.get("build") or {}).get("problem"), "and the fixed index serves, with no problem left", h)
srv.terminate(); emb.shutdown()
shutil.rmtree(tmp, ignore_errors=True)
print(str(fails) + " failed" if fails else "all passed")
sys.exit(1 if fails else 0)
