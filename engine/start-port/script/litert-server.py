#!/data/data/com.termux/files/usr/bin/python3
"""engine/start-port: one port's LiteRT-LM server (a preset with BUILD='litert'), the same face as a llama-server port.

Runs a .litertlm model with Google's LiteRT-LM runtime (the litert_lm package of the port's own build, installed by setup
in ~/.meridian/ports/PORT/lib/python) on the NPU, the GPU or the CPU, and answers like Meridian's other ports:
  GET  /health                {"status":"ok"} once the model is loaded (start.sh waits for it)
  GET  /props                 {"n_ctx", "backend", "engine": "litert-lm", "model"}
  GET  /slots                 [{"id", "is_processing", "id_task"}] as llama-server says it: whether an answer is being made,
                              and the number of the last request (the port's idle minutes are read from it)
  GET  /v1/models             the one model
  POST /v1/chat/completions   OpenAI chat completions, streamed (SSE) or whole; the request's "model" name is not needed
  POST /tokenize              {"content"} -> {"tokens"} (llama-server's shape)
The port's own server, not `litert-lm serve`: that one opens the NPU only through Intel OpenVINO on Windows and picks its
model by name from a registry, while a port runs one model from its preset and opens Qualcomm's or MediaTek's NPU through
the dispatch libraries in --dispatch. Only the public litert_lm API is used (Engine, Conversation, Backend, SamplerConfig).

--backends: the order to try, comma separated (npu, gpu, cpu) or "auto" (npu when --dispatch holds a dispatch library,
then gpu, then cpu). The first that loads the model is used and written to the log as "BACKEND <name>"; each that fails
is written as "NOBACKEND <name> <why>". None loads: "FAILED no backend loaded the model" and exit 1.
The process names itself litert-server (prctl), so Core finds it the way it finds llama-server.
"""
import argparse, ctypes, glob, json, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NAME = b"litert-server"


def name_process():
    """the kernel's name for this process (what pgrep -x reads); Android and Linux only, quietly skipped elsewhere"""
    try: ctypes.CDLL(None).prctl(15, ctypes.c_char_p(NAME), 0, 0, 0)   # PR_SET_NAME
    except Exception: pass


def log(*a):
    print(*a, flush=True)


def order(want, dispatch):
    """the backends to try, in order"""
    has_dispatch = bool(dispatch) and bool(glob.glob(os.path.join(dispatch, "libLiteRtDispatch*.so")))
    if want.strip() in ("", "auto"):
        return (["npu"] if has_dispatch else []) + ["gpu", "cpu"]
    out = []
    for b in want.split(","):
        b = b.strip().lower()
        if b in ("npu", "gpu", "cpu") and b not in out: out.append(b)
    return out or ["cpu"]


def backend_obj(lm, name, threads, dispatch):
    if name == "npu":
        if not dispatch or not glob.glob(os.path.join(dispatch, "libLiteRtDispatch*.so")):
            raise RuntimeError("no dispatch library (libLiteRtDispatch_*.so) in " + (dispatch or "--dispatch"))
        return lm.Backend.NPU(litert_dispatch_lib_dir=dispatch)
    if name == "gpu": return lm.Backend.GPU()
    return lm.Backend.CPU(thread_count=threads) if threads > 0 else lm.Backend.CPU()


def load(lm, model, ctx, threads, backends, dispatch, cache):
    for b in backends:
        try:
            eng = lm.Engine(model, backend=backend_obj(lm, b, threads, dispatch), max_num_tokens=ctx or None, cache_dir=cache or None)
            log("BACKEND " + b)
            return eng, b
        except Exception as e:   # the next backend, with the reason in the log
            log("NOBACKEND " + b + " " + " ".join(str(e).split())[:300])
    return None, ""


def text_of(content):
    """an OpenAI message's content as plain text (a string, or a list of parts of which the text parts count)"""
    if isinstance(content, str): return content
    if isinstance(content, list):
        return "".join(p.get("text", "") for p in content if isinstance(p, dict) and p.get("type", "text") == "text")
    return "" if content is None else str(content)


def split(messages):
    """system text, the earlier turns, and the last user turn"""
    sys_txt, turns = [], []
    for m in messages if isinstance(messages, list) else []:
        if not isinstance(m, dict): continue
        role, txt = str(m.get("role", "user")), text_of(m.get("content"))
        if role in ("system", "developer"): sys_txt.append(txt)
        elif role in ("user", "assistant"): turns.append({"role": role, "content": [{"type": "text", "text": txt}]})
    if not turns or turns[-1]["role"] != "user": raise ValueError("the last message must be the user's")
    return "\n\n".join(t for t in sys_txt if t), turns[:-1], turns[-1]


def chunk_text(chunk):
    out = []
    for c in getattr(chunk, "contents", None) or []:
        t = getattr(c, "text", None)
        if isinstance(t, str): out.append(t)
    return "".join(out)


class Server:
    def __init__(self, lm, eng, backend, args):
        self.lm, self.eng, self.backend, self.args = lm, eng, backend, args
        self.lock = threading.Lock()   # one answer at a time: the runtime holds one model and its cache
        self.count, self.asked = threading.Lock(), 0   # requests so far (their number is the slot's id_task)
        self.open = 0                  # requests being answered or waiting for the lock
        self.model = os.path.basename(args.model)

    def sampler(self, body):
        k = {x: body.get(x) for x in ("temperature", "top_p", "top_k", "seed") if body.get(x) is not None}
        return self.lm.SamplerConfig(**k) if k else None

    def tokens(self, text):
        try: return list(self.eng.tokenize(text))
        except Exception: return []


class Handler(BaseHTTPRequestHandler):
    S = None
    protocol_version = "HTTP/1.1"

    def log_message(self, *a): pass

    def send(self, code, obj):
        b = (json.dumps(obj, separators=(",", ":")) + "\n").encode()   # compact, as llama-server: start.sh greps "n_ctx":N
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers()
        self.wfile.write(b)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 8 * 1024 * 1024: raise ValueError("request too large")
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        S = self.S
        if self.path == "/health": return self.send(200, {"status": "ok"})
        if self.path == "/props": return self.send(200, {"n_ctx": S.args.ctx, "backend": S.backend, "engine": "litert-lm", "model": S.model})
        if self.path == "/slots":
            return self.send(200, [{"id": 0, "n_ctx": S.args.ctx, "is_processing": S.open > 0, "id_task": S.asked - 1}])
        if self.path in ("/v1/models", "/models"):
            return self.send(200, {"object": "list", "data": [{"id": S.model, "object": "model", "owned_by": "meridian", "backend": S.backend}]})
        self.send(404, {"error": {"message": "not found", "type": "not_found"}})

    def do_POST(self):
        S = self.S
        try: body = self.body()
        except Exception as e: return self.send(400, {"error": {"message": str(e), "type": "invalid_request_error"}})
        if self.path == "/tokenize": return self.send(200, {"tokens": S.tokens(str(body.get("content", "")))})
        if self.path not in ("/v1/chat/completions", "/chat/completions"):
            return self.send(404, {"error": {"message": "not found", "type": "not_found"}})
        try:
            system, context, last = split(body.get("messages"))
            sampler = S.sampler(body)
        except Exception as e:
            return self.send(400, {"error": {"message": str(e), "type": "invalid_request_error"}})
        limit = body.get("max_completion_tokens") or body.get("max_tokens")
        stream = bool(body.get("stream"))
        rid, created = "chatcmpl-" + str(int(time.time() * 1000)), int(time.time())
        with S.count: S.asked += 1; S.open += 1
        try:
            with S.lock:
                conv = S.eng.create_conversation(messages=context, system_message=system or None, sampler_config=sampler,
                                                 max_output_tokens=int(limit) if limit else None)
                try:
                    if stream: self.stream(conv, last, rid, created)
                    else: self.whole(conv, last, rid, created, system, context)
                finally:
                    try: conv.close()
                    except Exception: pass
        finally:
            with S.count: S.open -= 1

    def whole(self, conv, last, rid, created, system, context):
        S, parts = self.S, []
        try:
            for ch in conv.send_message_async(last): parts.append(chunk_text(ch))
        except Exception as e:
            return self.send(500, {"error": {"message": " ".join(str(e).split())[:400], "type": "server_error"}})
        text = "".join(parts)
        prompt = len(S.tokens(" ".join([system] + [c["content"][0]["text"] for c in context] + [last["content"][0]["text"]])))
        done = len(S.tokens(text))
        self.send(200, {"id": rid, "object": "chat.completion", "created": created, "model": S.model,
                        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
                        "usage": {"prompt_tokens": prompt, "completion_tokens": done, "total_tokens": prompt + done}})

    def stream(self, conv, last, rid, created):
        S = self.S
        self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close"); self.end_headers(); self.close_connection = True
        def out(delta, finish=None):
            d = {"id": rid, "object": "chat.completion.chunk", "created": created, "model": S.model, "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
            self.wfile.write(("data: " + json.dumps(d) + "\n\n").encode()); self.wfile.flush()
        try:
            out({"role": "assistant"})
            for ch in conv.send_message_async(last):
                t = chunk_text(ch)
                if t: out({"content": t})
            out({}, "stop")
            self.wfile.write(b"data: [DONE]\n\n"); self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):   # the client left: stop the answer
            try: conv.cancel_process()
            except Exception: pass
        except Exception as e:
            try: self.wfile.write(("data: " + json.dumps({"error": {"message": " ".join(str(e).split())[:400]}}) + "\n\n").encode())
            except Exception: pass


def main(argv=None):
    p = argparse.ArgumentParser(description="One port's LiteRT-LM server")
    p.add_argument("--model", required=True); p.add_argument("--port", type=int, required=True); p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--ctx", type=int, default=4096); p.add_argument("--threads", type=int, default=0)
    p.add_argument("--backends", default="auto"); p.add_argument("--dispatch", default=""); p.add_argument("--cache", default="")
    a = p.parse_args(argv)
    name_process()
    if not os.path.isfile(a.model): log("MISSING " + a.model); return 3
    try:
        import litert_lm as lm
    except Exception as e:
        log("NOBUILD litert_lm did not load: " + " ".join(str(e).split())[:300]); return 5
    if a.cache: os.makedirs(a.cache, exist_ok=True)
    eng, b = load(lm, a.model, a.ctx, a.threads, order(a.backends, a.dispatch), a.dispatch, a.cache)
    if eng is None: log("FAILED no backend loaded the model"); return 1
    Handler.S = Server(lm, eng, b, a)
    httpd = ThreadingHTTPServer((a.host, a.port), Handler)
    httpd.daemon_threads = True
    log("LISTENING " + a.host + ":" + str(a.port))
    try: httpd.serve_forever()
    finally:
        try: eng.close()
        except Exception: pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
