#!/data/data/com.termux/files/usr/bin/python3
"""engine/start-port: one port's LiteRT-LM server (a preset with BUILD='litert'), the same face as a llama-server port.

Runs a .litertlm model with Google's LiteRT-LM runtime (the litert_lm package of the port's own build, installed by setup
in ~/.meridian/ports/PORT/lib/python) on the NPU, the GPU or the CPU, and answers like Meridian's other ports:
  GET  /health                {"status":"ok"} once the model is loaded (start.sh waits for it)
  GET  /props                 {"n_ctx", "backend", "engine": "litert-lm", "model"}
  GET  /slots                 [{"id", "is_processing", "id_task"}] as llama-server says it: whether an answer is being made,
                              and the number of the last request (the port's idle minutes are read from it)
  GET  /v1/models             the one model
  POST /v1/chat/completions   OpenAI chat completions, streamed (SSE) or whole; the request's "model" name is not needed.
                              Text is unchanged. A model that can see takes image_url data URLs; one that can hear takes
                              input_audio wav. tools and tool_choice come back as OpenAI tool_calls (the client runs them).
                              An http address is refused: this server never opens a connection out. What the model cannot
                              do is a 400 with the reason.
  POST /tokenize              {"content"} -> {"tokens"} (llama-server's shape)
The port's own server, not `litert-lm serve`: that one opens the NPU only through Intel OpenVINO on Windows and picks its
model by name from a registry, while a port runs one model from its preset and opens Qualcomm's or MediaTek's NPU through
the dispatch libraries in --dispatch. Only the public litert_lm API is used (Engine, Conversation, Backend, SamplerConfig,
ModelInfo, Tool). automatic_tool_calling stays off: a tool runs in the client, then comes back as a tool message.

--backends: the order to try, comma separated (npu, gpu, cpu) or "auto" (npu when --dispatch holds a dispatch library,
then gpu, then cpu). The first that loads the model is used and written to the log as "BACKEND <name>"; each that fails
is written as "NOBACKEND <name> <why>". None loads: "FAILED no backend loaded the model" and exit 1.
The process names itself litert-server (prctl), so Core finds it the way it finds llama-server.
"""
import argparse, base64, ctypes, glob, json, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NAME = b"litert-server"
# without it Gemma 4 E2B ends its turn with no word after a tool that only did something (seen with the real model, 2027-01-02)
AFTER_TOOL = "When a tool has answered, tell the user in one sentence what came of it."
MAX_BODY = 8 * 1024 * 1024          # the whole JSON request
MAX_MEDIA = 4 * 1024 * 1024         # one picture or one wav, after base64, so it still fits in MAX_BODY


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


def caps_of(lm, model):
    """what this file says it can take, from the runtime's ModelInfo. Unknown means text only: a picture is refused, not guessed."""
    info = getattr(lm, "ModelInfo", None)
    out = {"vision": False, "audio": False, "tools": False, "known": False}
    if not isinstance(info, type): return out
    try:
        with info(model) as mi:
            mods = mi.input_modalities
            out["vision"] = bool(getattr(mods, "vision", False))
            out["audio"] = bool(getattr(mods, "audio", False))
            out["known"] = True
            llm = getattr(mi, "llm", None)
            if llm is not None and hasattr(llm, "supports_function_calling"):
                try: out["tools"] = bool(llm.supports_function_calling())
                except Exception as e: log("NOTOOLS " + " ".join(str(e).split())[:300])
    except Exception as e:
        log("NOCAPS " + " ".join(str(e).split())[:300])
    return out


def side_backend(lm, name, threads):
    """vision and audio use the same kind of backend as the text, except the NPU: those encoders run on the CPU"""
    if name == "gpu": return lm.Backend.GPU()
    return lm.Backend.CPU(thread_count=threads) if threads > 0 else lm.Backend.CPU()


def load(lm, model, ctx, threads, backends, dispatch, cache):
    caps = caps_of(lm, model)
    for b in backends:
        try:
            be = backend_obj(lm, b, threads, dispatch)
            kw = {}
            if caps.get("vision"): kw["vision_backend"] = side_backend(lm, b, threads)
            if caps.get("audio"): kw["audio_backend"] = side_backend(lm, b, threads)
            eng = lm.Engine(model, backend=be, max_num_tokens=ctx or None, cache_dir=cache or None, **kw)
            log("BACKEND " + b)
            return eng, b, caps
        except Exception as e:   # the next backend, with the reason in the log
            log("NOBACKEND " + b + " " + " ".join(str(e).split())[:300])
    return None, "", caps


def plain_text(content):
    """a string, or a list of text parts only. Anything else is None, so it is not silently dropped."""
    if isinstance(content, str): return content
    if content is None: return ""
    if isinstance(content, list) and all(isinstance(p, dict) and p.get("type", "text") == "text" for p in content):
        return "".join(p.get("text", "") for p in content)
    return None


def http_url(s):
    return isinstance(s, str) and s.strip().lower().startswith(("http://", "https://"))


def unb64(s):
    if not isinstance(s, str) or not s.strip(): raise ValueError("broken base64")
    try: raw = base64.b64decode("".join(s.split()), validate=True)
    except Exception: raise ValueError("broken base64")
    if len(raw) > MAX_MEDIA: raise ValueError("file too large: %d bytes, the limit is %d" % (len(raw), MAX_MEDIA))
    return raw


def data_url(url, kind):
    """a data URL's payload. An http address is refused before anything is decoded."""
    if not isinstance(url, str) or not url.strip(): raise ValueError("a data URL is required")
    if http_url(url): raise ValueError("http addresses are refused; the server does not open a connection out")
    u = url.strip()
    if not u.lower().startswith("data:"): raise ValueError("send the bytes in a data URL; the server does not open a connection out")
    comma = u.find(",")
    if comma < 0: raise ValueError("broken data URL")
    meta, payload = u[:comma], u[comma + 1:]
    if ";base64" not in meta.lower(): raise ValueError("the data URL must be base64")
    mime = meta[5:].split(";", 1)[0].strip().lower()
    if kind == "image" and not mime.startswith("image/"): raise ValueError("not a picture")
    if kind == "audio" and mime not in ("audio/wav", "audio/wave", "audio/x-wav"): raise ValueError("only wav audio")
    return payload


def is_picture(raw):
    if raw.startswith(b"\x89PNG\r\n\x1a\n") or raw.startswith(b"\xff\xd8\xff"): return True
    if raw.startswith(b"GIF87a") or raw.startswith(b"GIF89a") or raw.startswith(b"BM"): return True
    return len(raw) >= 12 and raw.startswith(b"RIFF") and raw[8:12] == b"WEBP"


def is_wav(raw):
    return len(raw) >= 12 and raw.startswith(b"RIFF") and raw[8:12] == b"WAVE"


def image_part(p, caps):
    iu = p.get("image_url")
    url = iu.get("url") if isinstance(iu, dict) else iu if isinstance(iu, str) else None
    if http_url(url): raise ValueError("http addresses are refused; the server does not open a connection out")
    if not caps.get("vision"): raise ValueError("this model cannot see pictures")
    raw = unb64(data_url(url, "image"))
    if not is_picture(raw): raise ValueError("not a picture this server can pass on")
    return {"type": "image", "blob": base64.b64encode(raw).decode("ascii")}


def audio_part(p, caps):
    ia = p.get("input_audio")
    if not isinstance(ia, dict): raise ValueError("input_audio needs wav bytes")
    data, fmt = ia.get("data"), str(ia.get("format") or "").lower()
    if http_url(data): raise ValueError("http addresses are refused; the server does not open a connection out")
    if not caps.get("audio"): raise ValueError("this model cannot hear audio")
    if isinstance(data, str) and data.strip().lower().startswith("data:"):
        raw = unb64(data_url(data, "audio"))
    else:
        if fmt not in ("wav", "wave", "x-wav"): raise ValueError("only wav audio")
        raw = unb64(data if isinstance(data, str) else "")
    if not is_wav(raw): raise ValueError("only wav audio")
    return {"type": "audio", "blob": base64.b64encode(raw).decode("ascii")}


def media_parts(content, caps):
    if not isinstance(content, list) or not content: raise ValueError("the message has no content")
    out = []
    for p in content:
        if not isinstance(p, dict): raise ValueError("a content part must be an object")
        t = p.get("type", "text")
        if t == "text":
            if p.get("text"): out.append({"type": "text", "text": str(p.get("text"))})
        elif t == "image_url": out.append(image_part(p, caps))
        elif t == "input_audio": out.append(audio_part(p, caps))
        else: raise ValueError("this server does not serve %s parts" % t)
    if not out: raise ValueError("the message has no content")
    return out


def tool_base(lm):
    t = getattr(lm, "Tool", None)
    if isinstance(t, type): return t
    try:
        from litert_lm.interfaces import Tool
        return Tool
    except Exception: return None


def declared_tools(lm, tools):
    if not isinstance(tools, list) or not tools: raise ValueError("tools must be a list of functions")
    base = tool_base(lm)
    if base is None: raise ValueError("this runtime cannot take a tool list")
    class Declared(base):
        def __init__(self, desc): self._desc = desc
        def get_tool_description(self): return self._desc
        def execute(self, param): raise RuntimeError("a tool runs in the client, not in this server")
    out = []
    for t in tools:
        fn = t.get("function") if isinstance(t, dict) else None
        if not isinstance(t, dict) or t.get("type") != "function" or not isinstance(fn, dict):
            raise ValueError("a tool must be a function")
        name = fn.get("name")
        if not isinstance(name, str) or not name.strip() or len(name) > 80: raise ValueError("a tool needs a name")
        desc = {"type": "function", "function": {"name": name}}
        if isinstance(fn.get("description"), str): desc["function"]["description"] = fn["description"][:4000]
        if "parameters" in fn:
            if not isinstance(fn["parameters"], dict): raise ValueError("a tool's parameters must be an object")
            desc["function"]["parameters"] = fn["parameters"]
        out.append(Declared(desc))
    return out


def choice_of(choice):
    if choice is None: return None
    if choice in ("none", "auto", "required"): return choice
    if isinstance(choice, dict) and choice.get("type") == "function": return choice
    raise ValueError("tool_choice must be none, auto, required, or one function")


def args_obj(raw):
    if isinstance(raw, str):
        try: raw = json.loads(raw) if raw.strip() else {}
        except Exception: raise ValueError("tool arguments are not JSON")
    if raw is None: return {}
    if not isinstance(raw, dict): raise ValueError("tool arguments must be an object")
    return raw


def history_calls(raw, ids):
    if not isinstance(raw, list) or not raw: raise ValueError("tool_calls must be a list")
    out = []
    for tc in raw:
        if not isinstance(tc, dict): raise ValueError("a tool call must be an object")
        fn = tc.get("function") if isinstance(tc.get("function"), dict) else tc
        name = fn.get("name")
        if not isinstance(name, str) or not name: raise ValueError("a tool call needs a name")
        tid = tc.get("id") if isinstance(tc.get("id"), str) else None
        if tid: ids[tid] = name
        out.append({"id": tid, "type": "function", "function": {"name": name, "arguments": args_obj(fn.get("arguments"))}})
    return out


def tool_turn(m, ids):
    name = m.get("name") if isinstance(m.get("name"), str) and m.get("name") else None
    tid = m.get("tool_call_id")
    if not name and isinstance(tid, str): name = ids.get(tid)
    if not name: raise ValueError("a tool result needs the tool's name")
    body = m.get("content")
    if isinstance(body, list): body = plain_text(body) if plain_text(body) is not None else json.dumps(body)
    return {"role": "tool", "content": [{"type": "tool_response", "name": name, "response": "" if body is None else body}]}


def prepare(body, caps, lm):
    """system text, earlier turns, the last turn and the tool objects. Raises ValueError."""
    if not isinstance(body, dict): raise ValueError("the request must be a JSON object")
    messages = body.get("messages")
    if not isinstance(messages, list) or not messages: raise ValueError("messages must be a list")
    choice = choice_of(body.get("tool_choice"))
    raw_tools = body.get("tools")
    if raw_tools is None and choice not in (None, "none"): raise ValueError("tool_choice needs tools")
    if raw_tools is not None and not caps.get("tools"): raise ValueError("this model cannot call tools")
    # the runtime we ship is built without the constraints that force a call (0.20.1: FAILED_PRECONDITION with them on, and
    # silently no call with them off), so a client that must have a call is told so instead of getting words
    if choice not in (None, "none", "auto"): raise ValueError("this runtime cannot force a tool call; send tool_choice auto")
    declared = declared_tools(lm, raw_tools) if raw_tools is not None and choice != "none" else None
    sys_txt, turns, ids, needs = [], [], {}, False
    for m in messages:
        if not isinstance(m, dict): continue
        role = str(m.get("role", "user"))
        if role in ("system", "developer"):
            text = plain_text(m.get("content"))
            if text is None: raise ValueError("a system message is text only")
            if text: sys_txt.append(text)
            continue
        if role == "tool":
            if not caps.get("tools"): raise ValueError("this model cannot call tools")
            needs = True
            turns.append(tool_turn(m, ids))
            continue
        if role not in ("user", "assistant"): raise ValueError("unknown role " + role)
        calls = m.get("tool_calls")
        text = plain_text(m.get("content"))
        if calls:
            if not caps.get("tools"): raise ValueError("this model cannot call tools")
            needs = True
            turn = {"role": role, "tool_calls": history_calls(calls, ids)}
            if text is None: turn["content"] = media_parts(m.get("content"), caps)
            elif text: turn["content"] = [{"type": "text", "text": text}]
            turns.append(turn)
            continue
        if text is None: turns.append({"role": role, "content": media_parts(m.get("content"), caps)})
        else: turns.append({"role": role, "content": [{"type": "text", "text": text}]})
    if not turns or turns[-1]["role"] not in ("user", "tool"): raise ValueError("the last message must be the user's, or a tool result")
    if needs and not declared: raise ValueError("send the tools with the tool result")
    if declared and turns[-1]["role"] == "tool": sys_txt.append(AFTER_TOOL)
    return "\n\n".join(sys_txt), turns[:-1], turns[-1], declared


def chunk_text(chunk):
    out, contents = [], getattr(chunk, "contents", None)
    if contents is None and isinstance(chunk, dict): contents = chunk.get("content")
    if isinstance(contents, str): return contents
    for c in contents or []:
        if isinstance(c, str): out.append(c); continue
        if isinstance(c, dict):
            if c.get("type", "text") == "text" and isinstance(c.get("text"), str): out.append(c["text"])
            continue
        t = getattr(c, "text", None)
        if isinstance(t, str): out.append(t)
    return "".join(out)


def one_call(tc):
    if isinstance(tc, dict):
        fn = tc.get("function") if isinstance(tc.get("function"), dict) else tc
        name, args, tid = fn.get("name") or tc.get("name"), fn.get("arguments", tc.get("arguments", {})), tc.get("id")
    else:
        name, args, tid = getattr(tc, "name", None), getattr(tc, "arguments", {}), getattr(tc, "id", None)
    if not name: return None
    return (str(name), args if args is not None else {}, tid if isinstance(tid, str) else None)


def chunk_calls(chunk):
    raw = getattr(chunk, "tool_calls", None)
    if raw is None and isinstance(chunk, dict): raw = chunk.get("tool_calls")
    found = [c for c in (one_call(tc) for tc in (raw or [])) if c]
    if found: return found
    contents = getattr(chunk, "contents", None)
    if contents is None and isinstance(chunk, dict): contents = chunk.get("content")
    out = []
    for c in contents or []:
        if isinstance(c, dict) and c.get("type") == "tool_call":
            got = one_call(c)
            if got: out.append(got)
    return out


def openai_calls(calls):
    out = []
    for i, (name, args, tid) in enumerate(calls):
        if not isinstance(args, str): args = json.dumps(args, separators=(",", ":"), ensure_ascii=False)
        out.append({"id": tid or ("call_%d_%d" % (int(time.time() * 1000), i)), "type": "function",
                    "function": {"name": name, "arguments": args}})
    return out


def read_out(conv, last):
    parts, calls = [], []
    for ch in conv.send_message_async(last):
        parts.append(chunk_text(ch))
        calls.extend(chunk_calls(ch))
    return "".join(parts), openai_calls(calls)


class Server:
    def __init__(self, lm, eng, backend, args, caps):
        self.lm, self.eng, self.backend, self.args, self.caps = lm, eng, backend, args, caps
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
        if n > MAX_BODY: raise ValueError("request too large")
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
            system, context, last, tools = prepare(body, S.caps, S.lm)
            sampler = S.sampler(body)
        except Exception as e:
            return self.send(400, {"error": {"message": str(e), "type": "invalid_request_error"}})
        limit = body.get("max_completion_tokens") or body.get("max_tokens")
        stream = bool(body.get("stream"))
        rid, created = "chatcmpl-" + str(int(time.time() * 1000)), int(time.time())
        with S.count: S.asked += 1; S.open += 1
        try:
            with S.lock:
                kw = {"messages": context, "system_message": system or None, "sampler_config": sampler,
                      "max_output_tokens": int(limit) if limit else None}
                if tools:
                    kw["tools"] = tools
                    kw["automatic_tool_calling"] = False
                conv = S.eng.create_conversation(**kw)
                try:
                    if stream: self.stream(conv, last, rid, created)
                    else: self.whole(conv, last, rid, created, system, context)
                finally:
                    try: conv.close()
                    except Exception: pass
        finally:
            with S.count: S.open -= 1

    def whole(self, conv, last, rid, created, system, context):
        S = self.S
        try: text, calls = read_out(conv, last)
        except Exception as e:
            return self.send(500, {"error": {"message": " ".join(str(e).split())[:400], "type": "server_error"}})
        try:
            prompt_s = " ".join([system] + [c["content"][0]["text"] for c in context] + [last["content"][0]["text"]])
        except Exception:
            prompt_s = text
        prompt, done = len(S.tokens(prompt_s)), len(S.tokens(text or json.dumps(calls)))
        msg = {"role": "assistant", "content": text if text or not calls else None}
        if calls: msg["tool_calls"] = calls
        self.send(200, {"id": rid, "object": "chat.completion", "created": created, "model": S.model,
                        "choices": [{"index": 0, "message": msg, "finish_reason": "tool_calls" if calls else "stop"}],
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
            calls = []
            for ch in conv.send_message_async(last):
                t = chunk_text(ch)
                if t: out({"content": t})
                calls.extend(chunk_calls(ch))
            for i, (name, args, tid) in enumerate(calls):
                got = openai_calls([(name, args, tid)])[0]
                out({"tool_calls": [{"index": i, "id": got["id"], "type": "function", "function": got["function"]}]})
            out({}, "tool_calls" if calls else "stop")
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
    eng, b, caps = load(lm, a.model, a.ctx, a.threads, order(a.backends, a.dispatch), a.dispatch, a.cache)
    if eng is None: log("FAILED no backend loaded the model"); return 1
    Handler.S = Server(lm, eng, b, a, caps)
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
