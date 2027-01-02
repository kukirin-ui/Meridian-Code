"""A stand-in for LiteRT-LM's Python package (litert_lm) with the public names litert-server.py uses: Backend.CPU/GPU/NPU,
Engine, SamplerConfig, ModelInfo, Tool and conversations that answer in chunks. FAKE_FAIL lists backends that refuse to
load (e.g. "npu,gpu"); every Engine and request is written to FAKE_LOG as one JSON line.

What the stand-in model can do is written in the file itself, as the words vision, audio and tools. Without them it is
text only, which is what Qwen3 0.6B is here. A picture in the message is answered "saw a picture", a wav "heard a sound",
the words "one tool" and "two tools" become tool calls of the tools that were passed, and a tool message comes back as text.
"""
import json, os


def _log(o):
    p = os.environ.get("FAKE_LOG")
    if p:
        with open(p, "a") as f: f.write(json.dumps(o) + "\n")


class _B:
    name = ""
    def __init__(self, **k): self.k = k


class Backend:
    class CPU(_B):
        name = "cpu"
    class GPU(_B):
        name = "gpu"
    class NPU(_B):
        name = "npu"
        def __init__(self, litert_dispatch_lib_dir=None):
            if not litert_dispatch_lib_dir: raise RuntimeError("NPU is supported only for Intel OpenVINO on Windows")
            self.k = {"dispatch": litert_dispatch_lib_dir}


class SamplerConfig:
    def __init__(self, top_k=None, top_p=None, temperature=None, seed=None):
        self.d = {"top_k": top_k, "top_p": top_p, "temperature": temperature, "seed": seed}


class Tool:
    def get_tool_description(self): raise NotImplementedError
    def execute(self, param): raise NotImplementedError


class _Mods:
    def __init__(self, raw):
        self.text, self.vision, self.audio = True, b"vision" in raw, b"audio" in raw


class _Llm:
    def __init__(self, raw): self._raw = raw
    def supports_function_calling(self): return b"tools" in self._raw


class ModelInfo:
    """the public capability reader. The stand-in reads the words in the file instead of a real .litertlm header."""
    def __init__(self, model_path):
        with open(model_path, "rb") as f: self._raw = f.read()
    def __enter__(self): return self
    def __exit__(self, *a): return False
    @property
    def input_modalities(self): return _Mods(self._raw)
    @property
    def llm(self): return _Llm(self._raw)


class _Text:
    def __init__(self, t): self.text = t


class _Call:
    def __init__(self, name, arguments, id=None):
        self.name, self.arguments, self.id, self.type = name, arguments, id, "function"


class _Msg:
    def __init__(self, t, calls=None):
        self.contents = [_Text(t)] if t else []
        self.tool_calls = calls or []


def _names(tools):
    out = []
    for t in tools or []:
        try: out.append(t.get_tool_description()["function"]["name"])
        except Exception: out.append("?")
    return out


def _text(msg):
    if isinstance(msg, str): return msg
    if not isinstance(msg, dict): return ""
    content = msg.get("content")
    if isinstance(content, str): return content
    if isinstance(content, list):
        return "".join(p.get("text", "") for p in content if isinstance(p, dict) and p.get("type") == "text")
    return ""


class _Conv:
    def __init__(self, k): self.k = k
    def send_message_async(self, msg, **k):
        names = _names(self.k.get("tools"))
        _log({"send": msg, "context": self.k.get("messages"), "system": self.k.get("system_message"),
              "sampler": self.k["sampler_config"].d if self.k.get("sampler_config") else None, "max": self.k.get("max_output_tokens"),
              "tools": names, "tool_choice": k.get("tool_choice"), "auto": self.k.get("automatic_tool_calling")})
        if isinstance(msg, dict) and msg.get("role") == "tool":
            yield _Msg("tool result " + json.dumps(msg.get("content"), ensure_ascii=False))
            return
        content = msg.get("content") if isinstance(msg, dict) else None
        types = [p.get("type") for p in content if isinstance(p, dict)] if isinstance(content, list) else []
        if "image" in types:
            yield _Msg("saw a picture"); return
        if "audio" in types:
            yield _Msg("heard a sound"); return
        text = _text(msg)
        low = text.lower()
        if names and "two tools" in low:
            second = names[1] if len(names) > 1 else names[0]
            yield _Msg("", [_Call(names[0], {"n": 1}, "call_a"), _Call(second, {"n": 2}, "call_b")])
            return
        if names and "one tool" in low:
            yield _Msg("", [_Call(names[0], {"q": "paris"}, "call_one")])
            return
        for t in ("Paris ", "is ", "the ", "capital."): yield _Msg(t)
    def close(self): pass
    def cancel_process(self): pass


class Engine:
    def __init__(self, model_path, backend=None, max_num_tokens=None, cache_dir=None, **k):
        fail = [x for x in os.environ.get("FAKE_FAIL", "").split(",") if x]
        if backend.name in fail: raise RuntimeError(backend.name + " refused the model")
        _log({"engine": model_path, "backend": backend.name, "ctx": max_num_tokens, "cache": cache_dir, "k": backend.k,
              "vision": getattr(k.get("vision_backend"), "name", None), "audio": getattr(k.get("audio_backend"), "name", None)})
    def create_conversation(self, **k): return _Conv(k)
    def tokenize(self, text): return list(range(len(text.split())))
    def close(self): pass
