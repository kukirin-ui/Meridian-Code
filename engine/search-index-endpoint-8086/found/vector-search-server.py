# found: clean-meridian@26d29d4 knowledge/pack/vector-search-server.py lines 141-169 (Handler)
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

# found: clean-meridian@26d29d4 knowledge/pack/vector-search-server.py lines 170-181 (main)
def main():
    global INDEX
    ap=argparse.ArgumentParser(); ap.add_argument("--port",type=int,default=PORT); args=ap.parse_args()
    try: INDEX=Index()
    except Exception as e: print("INDEX_ERROR",str(e),flush=True); INDEX=None
    def idle():
        while True:
            time.sleep(60)
            try: RERANK.sleep_if_idle()
            except Exception: pass
    threading.Thread(target=idle, daemon=True).start()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Handler); server.serve_forever()
