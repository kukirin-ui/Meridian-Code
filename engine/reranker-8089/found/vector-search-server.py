# found: clean-meridian@26d29d4 knowledge/pack/vector-search-server.py lines 75-137 (Reranker)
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
