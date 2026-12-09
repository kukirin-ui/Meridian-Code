#!/usr/bin/env python3
"""Local semantic-search HTTP bridge: keeps int8 vectors in memory and proxies query embeddings."""
import argparse, base64, json, math, os, subprocess, threading, time, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import build_vectors as pack

repo_env = os.environ.get("MERIDIAN_REPO", "").strip()
if not repo_env:
    config = Path.home() / ".meridian" / "embedding-repo-path"
    try: repo_env = config.read_text(encoding="utf-8").strip()
    except OSError: repo_env = ""
REPO = Path(repo_env).resolve() if repo_env else Path.cwd().resolve()
if (REPO / "knowledge/pack/build_vectors.py").exists(): pack.ROOT = REPO / "knowledge/pack"
EMBED_PORT = pack.port_num("EP", "EMBED_PORT")
PORT = pack.port_num("SP", "SEARCH_PORT")
EMBED_URL = ("http://127.0.0.1:%d" % EMBED_PORT) if EMBED_PORT else ""
# The reranker: the cards the vectors found are put in order by it. Chat writes the port's start script
# (only its own build and settings); this server wakes it on the first search and lets it sleep after
# the idle minutes the framework gives (the port's idle file, 0 = never). Without it the vectors' order stands.
RERANK_PORT = pack.port_num("RP", "RERANK_PORT")
RERANK_URL = ("http://127.0.0.1:%d" % RERANK_PORT) if RERANK_PORT else ""
RERANK_DIR = Path.home() / ".meridian" / "ports" / (str(RERANK_PORT) if RERANK_PORT else "rerank")

class Index:
    def __init__(self):
        self.cards = pack.load_cards()
        self.pack_hash = pack.pack_hash(self.cards)
        self.index_path = Path.home() / ".meridian" / ("cards-" + self.pack_hash + ".vec")
        self.ids, self.rows, self.scales, self.dim = [], [], [], 0
        self.load()
    def load(self):
        if not self.index_path.is_file(): return
        lines = self.index_path.read_text(encoding="utf-8").splitlines()
        if not lines: return
        h = json.loads(lines[0])
        if h.get("pack") != self.pack_hash or h.get("n") != len(self.cards) or not h.get("dim") or len(lines) != len(self.cards) + 1:
            raise ValueError("vector index header does not match the current knowledge pack")
        known = {c["id"] for c in self.cards}; ids=[]; rows=[]; scales=[]
        for line in lines[1:]:
            fields = line.split("\t")
            if len(fields) != 3 or fields[0] not in known or fields[0] in ids: raise ValueError("invalid vector index row")
            scale = float(fields[1]); row = base64.b64decode(fields[2], validate=True)
            if not math.isfinite(scale) or scale <= 0 or len(row) != h["dim"]: raise ValueError("invalid vector row shape")
            ids.append(fields[0]); rows.append(row); scales.append(scale)
        if len(ids) != len(known): raise ValueError("vector index is incomplete")
        self.ids, self.rows, self.scales, self.dim = ids, rows, scales, h["dim"]
    def embed(self, query):
        payload = json.dumps({"model": "Qwen3-Embedding-0.6B-Q8_0.gguf", "input": ["Instruct: Given a question, retrieve the library card that answers it\nQuery: " + query]}).encode()
        req = urllib.request.Request(EMBED_URL + "/v1/embeddings", data=payload, headers={"Content-Type":"application/json"})
        with urllib.request.urlopen(req, timeout=1.35) as res: obj = json.loads(res.read())
        vec = obj["data"][0]["embedding"]
        if len(vec) != self.dim or any(not math.isfinite(float(x)) for x in vec): raise ValueError("query embedding invalid")
        return vec
    def text(self, card_id):
        c = self.by_id.get(card_id) if hasattr(self, "by_id") else None
        if c is None:
            self.by_id = {x["id"]: x for x in self.cards}; c = self.by_id.get(card_id) or {}
        return (str(c.get("title", "")) + "\n" + str(c.get("problem", "")) + "\n" + str(c.get("body", "")))[:1500]
    def search(self, query, limit=10):
        if not self.rows: return []
        vec = self.embed(query); norm = math.sqrt(sum(float(x)*float(x) for x in vec))
        if not norm: return []
        n = max(1, min(10, int(limit))); scores=[]
        for card_id, row, scale in zip(self.ids, self.rows, self.scales):
            dot=sum(float(vec[i])*((row[i] if row[i] < 128 else row[i]-256)*scale) for i in range(self.dim))
            cosine=dot/norm
            if math.isfinite(cosine) and cosine >= 0.45: scores.append({"id": card_id, "cosine": min(1.0, cosine)})
        scores.sort(key=lambda x:x["cosine"], reverse=True)
        ranked = RERANK.order(query, scores[:30], self.text)
        if ranked is not None: return ranked[:n]
        return [x for x in scores if x["cosine"] >= 0.55][:n]


class Reranker:
    """The reranker on its own port: woken by the first search, asked with the vectors' best 30, put to sleep when idle."""
    def __init__(self, url=RERANK_URL, folder=RERANK_DIR):
        self.url, self.dir = url, folder
        self.seen, self.up_at, self.woke, self.used = 0.0, False, 0.0, 0.0
        self.lock = threading.Lock()
    def up(self):
        now = time.time()
        if now - self.seen < 5: return self.up_at
        self.seen = now
        try:
            with urllib.request.urlopen(self.url + "/health", timeout=0.3): self.up_at = True
        except Exception: self.up_at = False
        return self.up_at
    def idle_minutes(self):
        try: return max(0, int((self.dir / "idle").read_text().strip() or "10"))
        except (OSError, ValueError): return 10
    def wake(self):
        start = self.dir / "start.sh"
        if not start.is_file() or time.time() - self.woke < 120: return False
        self.woke = time.time()
        try:
            subprocess.Popen(["sh", str(start)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
            return True
        except OSError: return False
    def order(self, query, cands, text):
        """the candidates in the reranker's order with its score, or None when it is not there (it is woken for next time)"""
        if not cands: return None
        self.used = time.time()
        if not self.up():
            self.wake(); return None
        body = json.dumps({"query": query, "documents": [text(c["id"]) for c in cands], "top_n": len(cands)}).encode()
        req = urllib.request.Request(self.url + "/v1/rerank", data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=3.0) as res: obj = json.loads(res.read())
            got = obj.get("results") or []
            out = []
            for r in got:
                i, sc = int(r.get("index", -1)), float(r.get("relevance_score", float("nan")))
                if 0 <= i < len(cands) and math.isfinite(sc): out.append(dict(cands[i], rerank=sc))
            if len(out) != len(cands): return None
            out.sort(key=lambda x: x["rerank"], reverse=True)
            return out
        except Exception:
            self.seen = 0.0; return None
    def ports_pids(self):
        out = []
        for p in os.listdir("/proc"):
            if not p.isdigit(): continue
            try: cmd = open("/proc/%s/cmdline" % p, "rb").read().replace(b"\0", b" ").decode("utf-8", "replace") + " "
            except OSError: continue
            if "llama-server" in cmd and ("--port %d " % RERANK_PORT) in cmd: out.append(int(p))
        return out
    def sleep_if_idle(self, now=None):
        now = now or time.time(); m = self.idle_minutes()
        if m <= 0 or not self.used or now - self.used < m * 60: return False
        pids = self.ports_pids()
        for p in pids:
            try: os.kill(p, 15)
            except OSError: pass
        self.used, self.up_at, self.seen = 0.0, False, 0.0
        return bool(pids)

RERANK = Reranker()

INDEX = None
class Handler(BaseHTTPRequestHandler):
    def send_json(self, code, data):
        raw=json.dumps(data, separators=(",", ":")).encode(); self.send_response(code)
        self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(raw)))
        self.send_header("Access-Control-Allow-Origin","https://appassets.androidplatform.net")
        self.send_header("Vary","Origin"); self.send_header("Access-Control-Allow-Headers","Content-Type")
        self.send_header("Access-Control-Allow-Methods","GET,POST,OPTIONS"); self.end_headers(); self.wfile.write(raw)
    def do_OPTIONS(self):
        self.send_response(204); self.send_header("Access-Control-Allow-Origin", "https://appassets.androidplatform.net"); self.send_header("Vary", "Origin"); self.send_header("Access-Control-Allow-Headers", "Content-Type"); self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS"); self.end_headers()
    def do_GET(self):
        if self.path != "/health": return self.send_json(404,{"error":"not found"})
        embed_ok=False
        try:
            with urllib.request.urlopen(EMBED_URL+"/health",timeout=0.4): embed_ok=True
        except Exception: pass
        self.send_json(200,{"ready": bool(INDEX and INDEX.rows and embed_ok), "index": bool(INDEX and INDEX.rows), "embedding":embed_ok, "rerank": RERANK.up(), "dim":INDEX.dim if INDEX else 0, "count":len(INDEX.ids) if INDEX else 0, "pack":INDEX.pack_hash if INDEX else ""})
    def do_POST(self):
        if self.path != "/search": return self.send_json(404,{"error":"not found"})
        if not INDEX or not INDEX.rows: return self.send_json(503,{"error":"index not loaded"})
        try:
            length=int(self.headers.get("Content-Length","0"))
            if length < 1 or length > 8192: return self.send_json(400,{"error":"bad request size"})
            body=json.loads(self.rfile.read(length)); query=str(body.get("query",""))[:2000]
            if not query.strip(): return self.send_json(400,{"error":"empty query"})
            self.send_json(200,{"results":INDEX.search(query, body.get("limit",10))})
        except urllib.error.URLError as e: self.send_json(503,{"error":"embedding service unavailable", "detail":str(e)[:160]})
        except Exception as e: self.send_json(500,{"error":"search failed", "detail":str(e)[:160]})
    def log_message(self, fmt, *args): pass

def main():
    global INDEX
    ap=argparse.ArgumentParser(); ap.add_argument("--port",type=int,default=PORT); args=ap.parse_args()
    if args.port < 1: raise SystemExit("FAILED the search port is not set")
    try: INDEX=Index()
    except Exception as e: print("INDEX_ERROR",str(e),flush=True); INDEX=None
    def idle():
        while True:
            time.sleep(60)
            try: RERANK.sleep_if_idle()
            except Exception: pass
    threading.Thread(target=idle, daemon=True).start()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Handler); server.serve_forever()
if __name__=="__main__": main()
