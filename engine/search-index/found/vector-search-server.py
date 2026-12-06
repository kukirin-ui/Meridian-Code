# found: clean-meridian@26d29d4 knowledge/pack/vector-search-server.py lines 25-74 (Index)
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
