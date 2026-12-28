#!/usr/bin/env python3
"""Local semantic-search HTTP bridge: keeps int8 vectors in memory and proxies query embeddings.

The index follows the embedding model. Each index says which model built it; when the embedding port runs another model
(Core › Models changed it), a search answers 503 {"rebuilding": true} instead of comparing one model's question with
another model's cards, a rebuild for the new model starts in the background (build_vectors.py, one at a time), and the
finished index is loaded by itself (its file is replaced in one step, and this server watches its time stamp).
A question is written the way the index's model wants (build_vectors.prompts)."""
import argparse, base64, fcntl, heapq, json, math, operator, os, re, subprocess, sys, threading, time, urllib.request, urllib.error
from array import array
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import build_vectors as pack

repo_env = os.environ.get("MERIDIAN_REPO", "").strip()
if not repo_env:
    config = Path.home() / ".meridian" / "embedding-repo-path"
    try: repo_env = config.read_text(encoding="utf-8").strip()
    except OSError: repo_env = ""
REPO = Path(repo_env).resolve() if repo_env else Path.cwd().resolve()
if (REPO / "library/tree-link/web/skill-trees.js").is_file(): os.environ["MERIDIAN_REPO"] = str(REPO)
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

BUDGET = 1.3   # seconds a search may take when the caller names no time ("budget_ms")

def dot(a, b, exact=getattr(math, "sumprod", None)):
    """the sum of products; math.sumprod (Python 3.12) scores all cards about 4.5 times faster than a loop"""
    return exact(a, b) if exact else sum(map(operator.mul, a, b))

# Matryoshka models put the coarse meaning in the first numbers of a vector (Qwen3-Embedding's and EmbeddingGemma's cards say
# so): all cards are scored on the first SHORT numbers, and only the nearest KEEP of them on the whole vector.
SHORT, KEEP, NESTED = 256, 200, re.compile(r"qwen3-embedding|embeddinggemma", re.I)

class Index:
    def __init__(self):
        self.cards = pack.load_cards()
        self.pack_hash = pack.pack_hash(self.cards)
        self.index_path = Path.home() / ".meridian" / ("cards-" + self.pack_hash + ".vec")
        self.ids, self.rows, self.scales, self.dim, self.model, self.mtime, self.heads = [], [], [], 0, "", 0.0, []
        self.lock = threading.Lock()
        self.load()
    def load(self):
        if not self.index_path.is_file(): return
        mtime = self.index_path.stat().st_mtime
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
            ids.append(fields[0]); rows.append(array("b", row)); scales.append(scale)
        if len(ids) != len(known): raise ValueError("vector index is incomplete")
        self.ids, self.rows, self.scales, self.dim = ids, rows, scales, h["dim"]
        self.model, self.mtime = str(h.get("model") or ""), mtime
        self.heads = []
        if NESTED.search(self.model) and self.dim > SHORT:
            for row in rows:
                head = row[:SHORT]; self.heads.append((head, math.sqrt(dot(head, head)) or 1.0))
    def refresh(self):
        """a rebuilt index (its time stamp changed) is loaded; a broken one leaves the loaded index serving"""
        try: mtime = self.index_path.stat().st_mtime if self.index_path.is_file() else 0.0
        except OSError: return
        if not mtime or mtime == self.mtime: return
        with self.lock:
            if mtime == self.mtime: return
            fresh = Index.__new__(Index)
            fresh.cards, fresh.pack_hash, fresh.index_path = self.cards, self.pack_hash, self.index_path
            fresh.ids, fresh.rows, fresh.scales, fresh.dim, fresh.model, fresh.mtime, fresh.heads = [], [], [], 0, "", 0.0, []
            try: fresh.load()
            except Exception as e:
                print("INDEX_ERROR", str(e), flush=True); self.mtime = mtime; return
            if not fresh.rows: return
            self.ids, self.rows, self.scales, self.dim, self.model, self.mtime, self.heads = fresh.ids, fresh.rows, fresh.scales, fresh.dim, fresh.model, fresh.mtime, fresh.heads
            print("INDEX_RELOADED", self.model, self.dim, flush=True)
    def stale(self):
        """the embedding port runs another model than the one this index was built with: (index model, port model)"""
        now = EMBEDDER.model()
        if not now or not self.model: return None
        if os.path.basename(now).lower() != os.path.basename(self.model).lower(): return (self.model, now)
        return None
    def embed(self, query, seconds=BUDGET):
        payload = json.dumps({"model": "embedding", "input": [pack.prompts(self.model)[0] + query]}).encode()
        req = urllib.request.Request(EMBED_URL + "/v1/embeddings", data=payload, headers={"Content-Type":"application/json"})
        with urllib.request.urlopen(req, timeout=max(0.2, seconds)) as res: obj = json.loads(res.read())
        vec = obj["data"][0]["embedding"]
        if len(vec) != self.dim: raise Rebuilding(self.model, EMBEDDER.model() or "another model")
        if any(not math.isfinite(float(x)) for x in vec): raise ValueError("query embedding invalid")
        return [float(x) for x in vec]
    def text(self, card_id):
        c = self.by_id.get(card_id) if hasattr(self, "by_id") else None
        if c is None:
            self.by_id = {x["id"]: x for x in self.cards}; c = self.by_id.get(card_id) or {}
        return (str(c.get("title", "")) + "\n" + str(c.get("problem", "")) + "\n" + str(c.get("body", "")))[:900]   # about 256 tokens: a small reranker reads the start of a card as well as all of it, in a third of the time
    def kind(self, card_id):
        if not hasattr(self, "by_id"): self.by_id = {x["id"]: x for x in self.cards}
        return (self.by_id.get(card_id) or {}).get("kind", "fix")
    @property
    def at(self):
        if getattr(self, "_at", (None,))[0] is not self.ids: self._at = (self.ids, {c: i for i, c in enumerate(self.ids)})
        return self._at[1]
    def nearest(self, vec, kind=None):
        """the cards worth the whole vector: all of this kind, or the KEEP nearest by the short one when the model nests"""
        own = [i for i in range(len(self.ids)) if not kind or self.kind(self.ids[i]) == kind]
        if not self.heads or len(own) <= KEEP: return own
        q = vec[:SHORT]; near = []
        for i in own:
            head, size = self.heads[i]; near.append((dot(q, head) / size, i))
        return [i for _, i in heapq.nlargest(KEEP, near)]
    def search(self, query, limit=10, kind=None, seconds=BUDGET, also=()):
        """the nearest cards within the time the caller has: the vectors always, the reranker only for what still fits.
        also: the cards the caller found by words. The reranker reads both lists as one, the cards high in either first
        (reciprocal rank), so a card only the words found can win too; without it only the vectors' cards are returned"""
        if not self.rows: return []
        end = time.monotonic() + seconds
        st = self.stale()
        if st: raise Rebuilding(*st)
        vec = self.embed(query, seconds); norm = math.sqrt(dot(vec, vec))
        if not norm: return []
        n = max(1, min(10, int(limit))); scores=[]
        for i in self.nearest(vec, kind):
            cosine = dot(vec, self.rows[i]) * self.scales[i] / norm
            if math.isfinite(cosine) and cosine >= 0.45:
                scores.append({"id": self.ids[i], "kind": self.kind(self.ids[i]), "cosine": min(1.0, cosine)})
        scores.sort(key=lambda x:x["cosine"], reverse=True)
        both, place = {}, {}
        for i, x in enumerate(scores[:30]): both[x["id"]] = x; place[x["id"]] = 1 / (61 + i)
        for i, c in enumerate(c for c in also if c in self.at and (not kind or self.kind(c) == kind)):
            place[c] = place.get(c, 0) + 1 / (61 + i)
            if c not in both: at = self.at[c]; both[c] = {"id": c, "kind": self.kind(c), "cosine": max(0.0, min(1.0, dot(vec, self.rows[at]) * self.scales[at] / norm))}
        ranked = RERANK.order(query, sorted(both.values(), key=lambda x: -place[x["id"]])[:30], self.text, end - time.monotonic())
        if ranked is not None: return ranked[:n]
        return scores[:n]   # from 0.45; which are near enough is the asker's to say (Core measures its bar on the phone)


class Rebuilding(Exception):
    """the index was built with another embedding model than the port runs now"""
    def __init__(self, was, now):
        super().__init__("the search index is being built again for " + os.path.basename(now))
        self.was, self.now = was, now


RECHECK = float(os.environ.get("MERIDIAN_EMBED_RECHECK", "10") or 10)   # seconds between two reads of the port's model


class Embedder:
    """which model the embedding port runs (llama-server's /v1/models), read at most every 10 s, and the rebuild for it"""
    def __init__(self, url=EMBED_URL):
        self.url, self.seen, self.name, self.started = url, 0.0, "", 0.0
    def model(self):
        now = time.time()
        if now - self.seen < RECHECK: return self.name
        self.seen = now
        try:
            with urllib.request.urlopen(self.url + "/v1/models", timeout=0.4) as res: obj = json.loads(res.read())
            data = obj.get("data") or []
            self.name = os.path.basename(str(data[0].get("id") or "")) if data else ""
        except Exception: self.name = ""
        return self.name
    def rebuild(self, model, now=False):
        """build the index for this model in the background (build_vectors.py takes a lock: one build at a time)"""
        # not while a build runs (its lock), and a failed one is tried again after 30 s, not at once on every search
        if not model or (INDEX and builder_running(INDEX)) or (not now and time.time() - self.started < 30): return False
        self.started = time.time()
        log = Path.home() / ".meridian" / "index-build.log"
        try:
            out = open(log, "a")
            subprocess.Popen([sys.executable, str(Path(pack.__file__).resolve()), "--url", self.url, "--model", model, "--resume"],
                             stdin=subprocess.DEVNULL, stdout=out, stderr=out, start_new_session=True)
            return True
        except OSError: return False

EMBEDDER = Embedder()

LOG = Path.home() / ".meridian" / "index-build.log"

def build_state(index, stale, embed_ok):
    """how the index build stands, read from its own files: running (its lock is held), done / total, and what went wrong
    with the fix for it, from the log's last lines; all on the phone, nothing asked of the network.
    fix: resume (go on where it stopped), fresh (start over), start-embedding (the embedding port is down), space, setup"""
    out = {"running": False, "done": 0, "total": 0, "model": "", "problem": "", "fix": ""}
    if not index: return out
    vec = index.index_path
    out["running"] = builder_running(index)
    try:
        pg = json.loads(vec.with_suffix(vec.suffix + ".progress.json").read_text(encoding="utf-8"))
        out.update(done=int(pg.get("completed") or 0), total=int(pg.get("total") or 0), model=str(pg.get("model") or ""))
    except Exception: pass
    if out["running"]: return out
    tail = log_tail(80)
    last = "\n".join(tail[-25:])
    if not stale and index.rows and not out["total"]: return out
    if re.search(r"No space left", last): out.update(problem="The phone ran out of space while building the index.", fix="space")
    elif re.search(r"knowledge pack|Knowledge Tree|no fix cards|export not found", last): out.update(problem="The knowledge pack is missing: the index has nothing to read.", fix="setup")
    elif re.search(r"dimension changed|mixed dimensions", last): out.update(problem="The embedding model changed in the middle of the build.", fix="fresh")
    elif re.search(r"Connection refused|URLError|timed out|Remote end closed|HTTP Error 5", last) or (stale and not embed_ok):
        out.update(problem="The embedding port did not answer, so the build could not go on.", fix="start-embedding")
    elif re.search(r"Incomplete", last) or (out["total"] and out["done"] < out["total"]):
        out.update(problem="The build stopped at %d of %d cards." % (out["done"], out["total"]), fix="resume")
    elif re.search(r"Traceback|Error", last):
        bad = [l for l in tail if l.strip()][-1:] or [""]
        out.update(problem="The build failed: " + bad[0][:200], fix="fresh")
    elif stale: out.update(problem="The index belongs to another embedding model; its build has not started yet.", fix="resume")
    return out

def builder_running(index):
    """build_vectors.py holds the index's lock while it builds"""
    vec = index.index_path
    try:
        with open(vec.with_suffix(vec.suffix + ".lock"), "a") as f:
            try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB); fcntl.flock(f, fcntl.LOCK_UN); return False
            except OSError: return True
    except OSError: return False

def log_tail(n):
    try: return LOG.read_text(encoding="utf-8", errors="replace").splitlines()[-n:]
    except OSError: return []


class Reranker:
    """The reranker on its own port: woken by the first search, asked with as many of the vectors' best 30 as fit the caller's time, put to sleep when idle."""
    def __init__(self, url=RERANK_URL, folder=RERANK_DIR):
        self.url, self.dir = url, folder
        self.seen, self.up_at, self.woke, self.used = 0.0, False, 0.0, 0.0
        self.lock = threading.Lock()
        self.flat = False                        # its last scores were all the same: a broken conversion of the model
        self.per_card, self.slow_at = 0.0, 0.0   # seconds one card takes here, measured; when it was last too slow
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
    def fits(self, seconds, n):
        """how many of n cards it can order in this time: 8 before it was ever measured; 0 when under 4 fit. After it was too
        slow it is measured again every 10 minutes (the phone may only have been busy)"""
        if self.per_card and self.slow_at and time.time() - self.slow_at > 600: self.per_card, self.slow_at = 0.0, 0.0
        m = min(n, 8) if not self.per_card else min(n, int(seconds * 0.8 / self.per_card))
        return m if m >= min(4, n) and seconds > 0.1 else 0
    def order(self, query, cands, text, seconds=BUDGET):
        """the candidates, the first ones in the reranker's order with its score (as many as fit the time), the others after
        them as the vectors had them; None when it is not there (it is woken for next time) or nothing fits the time"""
        if not cands: return None
        self.used = time.time()
        if not self.up():
            self.wake(); return None
        m = self.fits(seconds, len(cands))
        if not m: return None
        cands, rest = cands[:m], cands[m:]; began = time.monotonic()
        body = json.dumps({"query": query, "documents": [text(c["id"]) for c in cands], "top_n": len(cands)}).encode()
        req = urllib.request.Request(self.url + "/v1/rerank", data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=seconds) as res: obj = json.loads(res.read())
            got = obj.get("results") or []
            out = []
            for r in got:
                i, sc = int(r.get("index", -1)), float(r.get("relevance_score", float("nan")))
                if 0 <= i < len(cands) and math.isfinite(sc): out.append(dict(cands[i], rerank=sc))
            if len(out) != len(cands): return None
            # some conversions of Qwen3-Reranker lost its yes/no head: they answer, but every score is about 0 and the order means nothing
            if m > 1 and max(x["rerank"] for x in out) - min(x["rerank"] for x in out) < 1e-4: self.flat = True; return None
            self.flat = False
            took = (time.monotonic() - began) / m
            self.per_card = took if not self.per_card else 0.5 * self.per_card + 0.5 * took
            out.sort(key=lambda x: x["rerank"], reverse=True)
            return out + rest
        except Exception:
            self.seen = 0.0
            if time.monotonic() - began >= seconds * 0.9:   # too slow, not gone: at most a quarter of the cards next time
                self.per_card, self.slow_at = max(self.per_card, 4 * seconds / m), time.time()
            return None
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
        if self.path == "/buildlog": return self.send_json(200, {"lines": log_tail(60), "log": str(LOG)})
        if self.path != "/health": return self.send_json(404,{"error":"not found"})
        if INDEX: INDEX.refresh()
        st = INDEX.stale() if INDEX and INDEX.rows else None
        if st: EMBEDDER.rebuild(st[1])
        embed_ok=False
        try:
            with urllib.request.urlopen(EMBED_URL+"/health",timeout=0.4): embed_ok=True
        except Exception: pass
        # new cards came with an update and have no index yet: it is made now, by itself
        if INDEX and not INDEX.rows and embed_ok: EMBEDDER.rebuild(EMBEDDER.model())
        self.send_json(200,{"ready": bool(INDEX and INDEX.rows and embed_ok and not st), "index": bool(INDEX and INDEX.rows), "embedding":embed_ok, "rerank": RERANK.up(), "rerank_flat": RERANK.flat, "dim":INDEX.dim if INDEX else 0, "count":len(INDEX.ids) if INDEX else 0, "pack":INDEX.pack_hash if INDEX else "",
            "model": INDEX.model if INDEX else "", "embedding_model": EMBEDDER.name, "rebuilding": bool(st), "build": build_state(INDEX, st, embed_ok), "engine": "python"})
    def do_POST(self):
        if self.path == "/rebuild": return self.rebuild()
        if self.path != "/search": return self.send_json(404,{"error":"not found"})
        if INDEX: INDEX.refresh()
        if not INDEX or not INDEX.rows: return self.send_json(503,{"error":"index not loaded"})
        try:
            length=int(self.headers.get("Content-Length","0"))
            if length < 1 or length > 8192: return self.send_json(400,{"error":"bad request size"})
            body=json.loads(self.rfile.read(length)); query=str(body.get("query",""))[:2000]
            if not query.strip(): return self.send_json(400,{"error":"empty query"})
            ms = body.get("budget_ms"); seconds = min(10.0, max(0.2, float(ms) / 1000)) if isinstance(ms, (int, float)) else BUDGET
            self.send_json(200,{"results":INDEX.search(query, body.get("limit",10), body.get("kind") if body.get("kind") in ("fix", "skill") else None, seconds, [str(x) for x in body["also"][:20]] if isinstance(body.get("also"), list) else ())})
        except Rebuilding as e:
            EMBEDDER.rebuild(e.now)
            self.send_json(503,{"error":str(e), "rebuilding":True, "index_model":e.was, "embedding_model":e.now})
        except urllib.error.URLError as e: self.send_json(503,{"error":"embedding service unavailable", "detail":str(e)[:160]})
        except Exception as e: self.send_json(500,{"error":"search failed", "detail":str(e)[:160]})
    def rebuild(self):
        """Core › Models's fixes: go on where the build stopped, or start it over ({"fresh": true}); for the port's model"""
        if not INDEX: return self.send_json(503, {"error": "index not loaded"})
        try: body = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", "0") or 0), 1024)) or b"{}")
        except Exception: body = {}
        model = EMBEDDER.model() or INDEX.model
        if not model: return self.send_json(503, {"error": "the embedding port does not answer"})
        vec = INDEX.index_path
        if body.get("fresh"):
            for f in (vec.with_suffix(vec.suffix + ".building"), vec.with_suffix(vec.suffix + ".progress.json")):
                try: f.unlink()
                except OSError: pass
        if body.get("fresh") or model != INDEX.model:
            started = EMBEDDER.rebuild(model, now=True)
        else:
            started = False
        return self.send_json(200, {"ok": True, "started": started, "model": model,
                                    "note": ("building the index for " + model) if started else "the index already belongs to " + model})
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
