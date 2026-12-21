"""A search keeps to the time its caller has (run by budgettest.js; python3 only, no network but 127.0.0.1): the scoring gives
the same cosines as the plain sum, and the reranker is asked only for as many cards as fit, measured on this phone."""
import importlib.util, json, math, os, random, socket, sys, tempfile, threading, time
from array import array
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "src/main/resources/termux"
fails = 0
def ok(c, n, x=""):
    global fails
    print(("ok   " if c else "FAIL ") + n + ("" if c else "  | " + str(x)[:400]), flush=True)
    if not c: fails += 1

PER_CARD, ASKED, FLAT = {"s": 0.0}, [], {"on": False}
class Rerank(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self): self.send_response(200); self.send_header("Content-Length", "0"); self.end_headers()
    def do_POST(self):
        docs = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["documents"]
        ASKED.append(len(docs)); time.sleep(PER_CARD["s"] * len(docs))
        b = json.dumps({"results": [{"index": i, "relevance_score": 0.00001 if FLAT["on"] else float(i)} for i in range(len(docs))]}).encode()
        try: self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        except OSError: pass   # the asker stopped waiting
s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", port), Rerank).serve_forever, daemon=True).start()

home = tempfile.mkdtemp(prefix="budget-"); os.environ.update(HOME=home, EP="1", SP="1", RP=str(port)); sys.path.insert(0, str(SRC)); sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("server", SRC / "vector-search-server.py"); V = importlib.util.module_from_spec(spec); spec.loader.exec_module(V)

rnd = random.Random(5); q = [rnd.gauss(0, 1) for _ in range(64)]; row = bytes(rnd.randrange(256) for _ in range(64))
plain = sum(q[i] * (row[i] if row[i] < 128 else row[i] - 256) for i in range(64))
ok(math.isclose(V.dot(q, array("b", row)), plain, rel_tol=1e-9), "the fast sum is the plain sum", (V.dot(q, array("b", row)), plain))
ok(math.isclose(V.dot(q, array("b", row), None), plain, rel_tol=1e-9), "and so is the one for an older Python")

cands = [{"id": "c%d" % i, "cosine": 0.9 - i / 100} for i in range(30)]
def order(seconds):
    t = time.monotonic(); out = R.order("q", cands, lambda i: i, seconds); return out, time.monotonic() - t
R = V.Reranker("http://127.0.0.1:%d" % port, Path(home))
out, took = order(1.0)
ok(ASKED == [8] and [c["id"] for c in out[:2]] == ["c7", "c6"], "a reranker never measured gets 8 cards", (ASKED, out and out[:2]))
ok(len(out) == 30 and out[8]["id"] == "c8", "the cards it did not see follow in the vectors' order", len(out))
out, took = order(1.0)
ok(ASKED[-1] == 30, "a fast one gets all 30", ASKED)
PER_CARD["s"] = 0.05
out, took = order(0.4)
ok(out is None and took < 0.6, "a slow one is left at the end of the time, the vectors' order stands", took)
out, took = order(1.0)
ok(out is not None and 4 <= ASKED[-1] < 20 and took < 1.0, "next time it gets only what fits", (ASKED, took))
n = len(ASKED); out, took = order(0.15)
ok(out is None and len(ASKED) == n, "when under 4 cards fit it is not asked at all", ASKED)
R2 = V.Reranker("http://127.0.0.1:%d" % port, Path(home)); PER_CARD["s"] = 0.0; FLAT["on"] = True
ok(R2.order("q", cands, lambda i: i, 1.0) is None and R2.flat, "a reranker that gives every card the same score is not believed")

# 3000 cards, 1024 numbers with most of the weight in front, as a nesting model's vectors have it
D, N = 1024, 3000; weight = [1.0 / (1 + i / 40) for i in range(D)]
def index(model):
    ix = V.Index.__new__(V.Index); ix.model, ix.dim, ix.stale = model, D, lambda: None
    ix.ids = ["c%d" % i for i in range(N)]; ix.cards = [{"id": c, "kind": "fix"} for c in ix.ids]; ix.rows, ix.scales, ix.heads = ROWS, SCALES, []
    if V.NESTED.search(model): ix.heads = [(r[:V.SHORT], math.sqrt(V.dot(r[:V.SHORT], r[:V.SHORT]))) for r in ROWS]
    return ix
def vec(): return [rnd.gauss(0, 1) * w for w in weight]
ROWS, SCALES, RAW = [], [], []
for i in range(N):
    v = vec(); big = max(abs(x) for x in v); norm = math.sqrt(sum(x * x for x in v)); RAW.append(v)
    ROWS.append(array("b", [round(x * 127 / big) for x in v])); SCALES.append(big / 127 / norm)
V.RERANK.order = lambda *a, **k: None
whole, short = index("bge-m3.gguf"), index("Qwen3-Embedding-0.6B-Q8_0.gguf"); same, tw, ts = 0, 0.0, 0.0
for k in range(20):
    q = [x + 0.6 * y for x, y in zip(RAW[k * 7], vec())]; whole.embed = short.embed = lambda query, seconds=0: q
    t = time.perf_counter(); a = whole.search("q"); tw += time.perf_counter() - t
    t = time.perf_counter(); b = short.search("q"); ts += time.perf_counter() - t
    same += a == b and a[0]["id"] == "c%d" % (k * 7)
ok(same == 20, "the short pass finds the same cards as the whole one", same)
ok(ts < tw * 0.6, "and is much faster", (tw / 20 * 1000, ts / 20 * 1000)); print("       %d cards: %.0f ms whole, %.0f ms with the short pass" % (N, tw / 20 * 1000, ts / 20 * 1000))
# the reranker reads the words' cards with the vectors' cards; one only the words found can come first
seen = []
def order2(query, cands, text, seconds): seen[:] = [c["id"] for c in cands]; return [dict(c, rerank=1.0 if c["id"] == "c2999" else 0.1) for c in sorted(cands, key=lambda c: c["id"] != "c2999")]
V.RERANK.order = order2; q = RAW[7]; short.embed = lambda query, seconds=0: q
got = short.search("q", also=["c2999", "c7", "nobody"])
ok(got[0]["id"] == "c2999" and got[0]["rerank"] == 1.0 and seen[0] == "c7", "a card only the words found is read too and can win; the one high in both is read first", (got[:2], seen[:4]))
sys.exit(1 if fails else 0)
