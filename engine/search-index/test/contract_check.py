"""Forty requests against the real search server, each answer kept as a file.

A small index is built in the test. A pretended embedding server and a pretended reranker answer on
127.0.0.1. The files in test/contract/ are what that server said. A later server has to say the same.
"""
import hashlib, json, os, signal, socket, subprocess, sys, threading, time, urllib.request, urllib.error, shutil, fcntl
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[0] / "src/main/resources/termux"
OUT = HERE / "contract"
fails = 0

def ok(c, n, x=""):
    global fails
    print(("ok   " if c else "FAIL ") + n + ("" if c else "  | " + str(x)[:500]), flush=True)
    if not c: fails += 1

def free():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

class Flag:
    slow = False
    model = "/data/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
    dim = 16

FLAG = Flag()
PREFIXES = (
    "Instruct: Given a question, retrieve the library card that answers it\nQuery: ",
    "task: search result | query: ",
    "title: none | text: ",
)

def vec(text):
    for p in PREFIXES:
        if text.startswith(p):
            text = text[len(p):]
    v = [0.0] * FLAG.dim
    for w in text.split():
        v[int(hashlib.sha256(w.encode()).hexdigest(), 16) % FLAG.dim] += 1.0
    if not any(v):
        v[0] = 1.0
    return v

class Emb(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)
    def do_GET(self):
        if self.path == "/health":
            return self.send(200, {"status": "ok"})
        if self.path == "/v1/models":
            return self.send(200, {"data": [{"id": FLAG.model}]})
        self.send_response(404); self.end_headers()
    def do_POST(self):
        n = int(self.headers.get("Content-Length", "0") or 0)
        body = json.loads(self.rfile.read(n) or b"{}")
        if FLAG.slow:
            time.sleep(2.0)
        self.send(200, {"data": [{"index": i, "embedding": vec(t)} for i, t in enumerate(body.get("input") or [])]})

class Rank(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        b = b'{"status":"ok"}'
        self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        n = int(self.headers.get("Content-Length", "0") or 0)
        body = json.loads(self.rfile.read(n) or b"{}")
        docs = body.get("documents") or []
        results = [{"index": i, "relevance_score": round(1.0 - i * 0.2, 4)} for i in range(len(docs))]
        raw = json.dumps({"results": results}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

def layout(tmp):
    home, root = tmp / "home", tmp / "root"
    (home / ".meridian").mkdir(parents=True)
    code = root / "a" / "b"
    code.mkdir(parents=True)
    for name in ("build_vectors.py", "vector-search-server.py"):
        shutil.copy(SRC / name, code / name)
    (root / "shared" / "web").mkdir(parents=True)
    cards = [{"id": "c%d" % i, "kind": "fix", "title": t, "problem": t, "body": t}
             for i, t in enumerate(["alpha beta", "gamma delta", "epsilon zeta"])]
    (root / "shared" / "web" / "knowledge-pack.json").write_text(json.dumps({"cards": cards}))
    workspace = root / "library" / "tree-link" / "web" / "skills-workspace" / "test"
    workspace.mkdir(parents=True)
    (workspace / "S-01.md").write_text("# Knowledge Tree routing\nSemantic retrieval for Knowledge Tree routing.\n", encoding="utf-8")
    manifest = {"code": {"skills": [{"id": "S-01", "title": "Knowledge Tree routing", "card": "test/S-01.md"}]}}
    (root / "library" / "tree-link" / "web" / "skill-trees.js").write_text("const SKILL_TREES = " + json.dumps(manifest) + ";\n", encoding="utf-8")
    return home, root, code

def start_server(code, env, port, tmp, program=None):
    cmd = [program, "--port", str(port)] if program else [sys.executable, str(code / "vector-search-server.py"), "--port", str(port)]
    return subprocess.Popen(cmd, env=env, cwd=str(tmp), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)

def wait_up(port, seconds=8):
    end = time.time() + seconds
    last = ""
    while time.time() < end:
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d/health" % port, timeout=1) as res:
                return res.status, res.read()
        except Exception as e:
            last = str(e)
            time.sleep(0.1)
    raise RuntimeError("server did not answer: " + last)

def call(port, method, path, body=None, headers=None):
    data = None if body is None else body if isinstance(body, bytes) else body.encode()
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), data=data, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=6) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

def stop(p):
    if p is None or p.poll() is not None:
        return
    try:
        os.killpg(os.getpgid(p.pid), signal.SIGTERM)
    except OSError:
        p.terminate()
    try:
        p.wait(timeout=2)
    except subprocess.TimeoutExpired:
        try: os.killpg(os.getpgid(p.pid), signal.SIGKILL)
        except OSError: p.kill()

def keep(n, method, path, status, body, note, homes):
    OUT.mkdir(exist_ok=True)
    path_out = OUT / ("%02d.json" % n)
    text = body.decode("utf-8", "replace")
    for folder in homes:
        text = text.replace(str(folder), "$HOME")
    got = {"n": n, "note": note, "method": method, "path": path, "status": status, "body": text}
    raw = json.dumps(got, indent=2, ensure_ascii=False) + "\n"
    if not path_out.is_file():
        path_out.write_text(raw, encoding="utf-8")
        ok(False, "answer %02d was not on file; wrote it" % n, note)
        return
    have = path_out.read_text(encoding="utf-8")
    ok(have == raw, "answer %02d matches the kept file" % n, note if have == raw else note + " kept differs")

def norm_same(got, kept):
    """scores within 6 decimals; the engine name is the only extra field"""
    if got == kept:
        return True
    try:
        g, k = json.loads(got), json.loads(kept)
    except Exception:
        return False
    def walk(a, b):
        if isinstance(a, dict) and isinstance(b, dict):
            ka, kb = set(a) - {"engine"}, set(b) - {"engine"}
            return ka == kb and all(walk(a[x], b[x]) for x in ka)
        if isinstance(a, list) and isinstance(b, list):
            return len(a) == len(b) and all(walk(x, y) for x, y in zip(a, b))
        if isinstance(a, bool) or isinstance(b, bool):
            return a is b
        if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool):
            return round(float(a), 6) == round(float(b), 6)
        return a == b
    return walk(g, k)

def check_rust(n, method, path, status, body, note, homes):
    path_out = OUT / ("%02d.json" % n)
    text = body.decode("utf-8", "replace")
    for folder in homes:
        text = text.replace(str(folder), "$HOME")
    have = json.loads(path_out.read_text(encoding="utf-8"))
    same = have["status"] == status and have["method"] == method and have["path"] == path and norm_same(text, have["body"])
    if path == "/health":
        try:
            same = same and json.loads(text).get("engine") == "rust"
        except Exception:
            same = False
    detail = ""
    if not same:
        detail = " status %s body %s" % (status, text[:300])
    ok(same, "rust answer %02d matches the kept file" % n, note if same else note + detail)

def main():
    import tempfile
    program = os.environ.get("MERIDIAN_SEARCH_BIN", "")
    if not program:
        native = HERE.parents[2] / "native"
        there = [str(native / "target" / k / "meridian-search") for k in ("debug", "release")]
        program = next((f for f in there if os.access(f, os.X_OK)), there[0])
        if not os.path.isfile(program) and shutil.which("cargo"):   # not built on this machine yet
            subprocess.run(["cargo", "build", "--offline", "-q", "-p", "search"], cwd=str(native), timeout=300)
    run(None)
    if not os.path.isfile(program) or not os.access(program, os.X_OK):
        if shutil.which("cargo"):
            ok(False, "the rust search program was built", program)
            return 1
        print("SKIP the rust search program: no cargo on this machine; the Python server's answers are checked")
        return 1 if fails else 0
    run(program)
    print("%d failed" % fails)
    return 1 if fails else 0

def run(program):
    import tempfile
    tmp = Path(tempfile.mkdtemp(prefix="contract-"))
    emb = rank = srv = None
    who = "rust" if program else "python"
    FLAG.slow = False
    FLAG.model = "/data/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
    def record(n, method, path, status, raw, note, homes):
        if program:
            check_rust(n, method, path, status, raw, note, homes)
        else:
            keep(n, method, path, status, raw, note, homes)
    try:
        home, root, code = layout(tmp)
        ep, rp, sp = free(), free(), free()
        emb = ThreadingHTTPServer(("127.0.0.1", ep), Emb)
        rank = ThreadingHTTPServer(("127.0.0.1", rp), Rank)
        threading.Thread(target=emb.serve_forever, daemon=True).start()
        threading.Thread(target=rank.serve_forever, daemon=True).start()
        env = dict(os.environ, HOME=str(home), EP=str(ep), SP=str(sp), RP=str(rp), MERIDIAN_REPO=str(root), MERIDIAN_EMBED_RECHECK="0.2")
        built = subprocess.run([sys.executable, str(code / "build_vectors.py"), "--url", "http://127.0.0.1:%d" % ep, "--model", FLAG.model], env=env, cwd=str(tmp), capture_output=True, text=True, timeout=30)
        ok(built.returncode == 0, who + " the small index was built", built.stdout + built.stderr)
        srv = start_server(code, env, sp, tmp, program)
        wait_up(sp)
        huge = "word " * 2000
        fat = b'{"query":"' + b"q" * 9000 + b'"}'
        js = {"Content-Type": "application/json"}
        steps = [
            ("req", "GET", "/health", None, None, "good health"),
            ("req", "GET", "/buildlog", None, None, "good build log"),
            ("req", "OPTIONS", "/search", None, None, "good options"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta"}), js, "good search"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "kind": "fix"}), js, "good fix search"),
            ("req", "POST", "/search", json.dumps({"query": "Knowledge Tree routing", "kind": "skill"}), js, "good skill search"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "limit": 1}), js, "good limit 1"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "limit": 2}), js, "good limit 2"),
            ("req", "POST", "/search", json.dumps({"query": "gamma delta", "also": ["skill:S-01"]}), js, "good also"),
            ("req", "POST", "/search", json.dumps({"query": "epsilon zeta", "budget_ms": 800}), js, "good budget"),
            ("req", "POST", "/search", json.dumps({"query": "gamma delta"}), js, "good second search"),
            ("req", "POST", "/search", json.dumps({"query": ""}), js, "empty question"),
            ("req", "POST", "/search", json.dumps({"query": "   "}), js, "empty question spaces"),
            ("req", "POST", "/search", json.dumps({"query": huge}), js, "huge question"),
            ("req", "POST", "/search", fat, js, "huge body"),
            ("req", "POST", "/search", b"{", js, "wrong JSON"),
            ("req", "POST", "/search", b"", {"Content-Type": "application/json", "Content-Length": "0"}, "empty body"),
            ("req", "GET", "/no-such", None, None, "wrong path"),
            ("req", "POST", "/no-such", b"{}", js, "wrong path post"),
            ("req", "POST", "/rebuild", b"{}", js, "rebuild when the model already matches"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "kind": "other"}), js, "kind that is not fix or skill"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "limit": 0}), js, "limit zero"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "limit": 99}), js, "limit past ten"),
            ("req", "POST", "/search", json.dumps({"query": "zzzz-unseen-token"}), js, "good search with a rare word"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "also": "nope"}), js, "also that is not a list"),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "budget_ms": "soon"}), js, "budget that is not a number"),
            ("req", "GET", "/health", None, None, "health again"),
            ("req", "POST", "/search", json.dumps({"query": "epsilon zeta"}), js, "good third search"),
            ("slow", True),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta", "budget_ms": 200}), js, "embedding port slow"),
            ("req", "GET", "/health", None, None, "health while embedding is slow"),
            ("slow", False),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta"}), js, "embedding answers again"),
            ("model", "/data/models/embeddinggemma-300M-Q8_0.gguf"),
            ("sleep", 0.45),
            ("req", "POST", "/search", json.dumps({"query": "alpha beta"}), js, "model changed"),
            ("req", "GET", "/health", None, None, "health while rebuilding"),
            ("req", "POST", "/rebuild", b"{}", js, "rebuild after the model changed"),
        ]
        n = 0
        held = None
        for step in steps:
            if step[0] == "slow":
                FLAG.slow = step[1]
                continue
            if step[0] == "model":
                # Hold the build lock so the rebuild cannot start and the answer does not depend on a race.
                vec = next((home / ".meridian").glob("cards-*.vec"))
                held = open(vec.with_suffix(vec.suffix + ".lock"), "a")
                fcntl.flock(held, fcntl.LOCK_EX)
                FLAG.model = step[1]
                continue
            if step[0] == "sleep":
                time.sleep(step[1])
                continue
            n += 1
            method, path, body, headers, note = step[1:]
            status, raw = call(sp, method, path, body, headers)
            record(n, method, path, status, raw, note, [home])
        ok(n == 34, "thirty-four requests on the live index", n)
        stop(srv); srv = None
        if held is not None:
            fcntl.flock(held, fcntl.LOCK_UN)
            held.close()
        FLAG.model = "/data/models/Qwen3-Embedding-0.6B-Q8_0.gguf"

        dead = free()
        away_port = free()
        env_away = dict(env, EP=str(dead), SP=str(away_port))
        srv = start_server(code, env_away, away_port, tmp, program)
        wait_up(away_port)
        for n, method, path, body, headers, note in (
            (35, "GET", "/health", None, None, "embedding port away"),
            (36, "POST", "/search", json.dumps({"query": "alpha beta"}), js, "search while the embedding port is away"),
        ):
            status, raw = call(away_port, method, path, body, headers)
            record(n, method, path, status, raw, note, [home])
        stop(srv); srv = None

        home2 = tmp / "home-missing"
        (home2 / ".meridian").mkdir(parents=True)
        missing_port = free()
        env_miss = dict(env, HOME=str(home2), SP=str(missing_port), EP=str(ep))
        srv = start_server(code, env_miss, missing_port, tmp, program)
        wait_up(missing_port)
        for n, method, path, body, headers, note in (
            (37, "GET", "/health", None, None, "index missing"),
            (38, "POST", "/search", json.dumps({"query": "alpha beta"}), js, "search while the index is missing"),
        ):
            status, raw = call(missing_port, method, path, body, headers)
            record(n, method, path, status, raw, note, [home, home2])
        stop(srv); srv = None

        src_vec = next((home / ".meridian").glob("cards-*.vec"))
        home3 = tmp / "home-cut"
        (home3 / ".meridian").mkdir(parents=True)
        cut = home3 / ".meridian" / src_vec.name
        data = src_vec.read_bytes()
        cut.write_bytes(data[: max(20, len(data) // 2)])
        cut_port = free()
        env_cut = dict(env, HOME=str(home3), SP=str(cut_port), EP=str(ep))
        srv = start_server(code, env_cut, cut_port, tmp, program)
        wait_up(cut_port)
        for n, method, path, body, headers, note in (
            (39, "GET", "/health", None, None, "index cut in the middle"),
            (40, "POST", "/search", json.dumps({"query": "alpha beta"}), js, "search while the index is cut"),
        ):
            status, raw = call(cut_port, method, path, body, headers)
            record(n, method, path, status, raw, note, [home, home3])
        files = sorted(p.name for p in OUT.glob("*.json"))
        ok(files == ["%02d.json" % i for i in range(1, 41)], "forty answers are kept", files)
    finally:
        stop(srv)
        if emb: emb.shutdown()
        if rank: rank.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print("FAIL runner " + str(e))
        raise
