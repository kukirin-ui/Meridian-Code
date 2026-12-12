"""A stand-in for LiteRT-LM's Python package (litert_lm) with the public names litert-server.py uses: Backend.CPU/GPU/NPU,
Engine, SamplerConfig and conversations that answer in chunks. FAKE_FAIL lists backends that refuse to load (e.g. "npu,gpu");
every Engine and request is written to FAKE_LOG as one JSON line."""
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


class _Text:
    def __init__(self, t): self.text = t


class _Msg:
    def __init__(self, t): self.contents = [_Text(t)]


class _Conv:
    def __init__(self, k): self.k = k
    def send_message_async(self, msg):
        _log({"send": msg, "context": self.k.get("messages"), "system": self.k.get("system_message"),
              "sampler": self.k["sampler_config"].d if self.k.get("sampler_config") else None, "max": self.k.get("max_output_tokens")})
        for t in ("Paris ", "is ", "the ", "capital."): yield _Msg(t)
    def close(self): pass
    def cancel_process(self): pass


class Engine:
    def __init__(self, model_path, backend=None, max_num_tokens=None, cache_dir=None, **k):
        fail = [x for x in os.environ.get("FAKE_FAIL", "").split(",") if x]
        if backend.name in fail: raise RuntimeError(backend.name + " refused the model")
        _log({"engine": model_path, "backend": backend.name, "ctx": max_num_tokens, "cache": cache_dir, "k": backend.k})
    def create_conversation(self, **k): return _Conv(k)
    def tokenize(self, text): return list(range(len(text.split())))
    def close(self): pass
