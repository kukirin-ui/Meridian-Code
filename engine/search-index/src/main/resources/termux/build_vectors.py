#!/usr/bin/env python3
"""Build a resumable int8 card-vector sidecar from a local OpenAI-compatible embeddings API.

Does not start/stop any model server. Safe to run manually while the phone is idle.
"""
import argparse, base64, fcntl, hashlib, json, math, os, struct, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "card-index.json"
CARDS = ROOT / "meridian-cards"
DEFAULT_MODEL = "Qwen3-Embedding-0.6B-Q8_0.gguf"

# How each embedding model wants its text, matched by its file name: (question prefix, document prefix). The search
# server (vector-search-server.py) asks this same table for the index's model, so a question and the cards are always
# written the way one model was trained for. Unknown models get Qwen3 Embedding's way (an instruction on the question).
QWEN_QUERY = "Instruct: Given a question, retrieve the library card that answers it\nQuery: "
PROMPTS = [
    ("embeddinggemma", "task: search result | query: ", "title: none | text: "),
    ("qwen3-embedding", QWEN_QUERY, ""),
]


def prompts(model):
    low = os.path.basename(str(model or "")).lower()
    for key, query, doc in PROMPTS:
        if key in low:
            return query, doc
    return QWEN_QUERY, ""


def pack_hash(cards):
    h = hashlib.sha256()
    for c in cards:
        h.update(c["id"].encode("utf-8")); h.update(b"\0")
        h.update(c["title"].encode("utf-8")); h.update(b"\0")
        h.update(c["problem"].encode("utf-8")); h.update(b"\0")
        h.update(c["body"].encode("utf-8")); h.update(b"\0")
    return h.hexdigest()


def load_cards():
    # Read the exact built recipe pack consumed by apps.
    data = None
    for base in (ROOT.parent.parent, ROOT.parent.parent.parent):
        js = base / "shared" / "web" / "knowledge-pack.json"
        if js.exists():
            data = json.loads(js.read_text(encoding="utf-8")); break
    if data is None:
        packed = ROOT.parent.parent / "shared" / "web" / "meridian-knowledge.js"
        if not packed.exists():
            packed = ROOT.parent.parent.parent / "shared" / "web" / "meridian-knowledge.js"
        source = packed.read_text(encoding="utf-8")
        marker = "window.MERIDIAN_KNOWLEDGE_DATA = "
        at = source.find(marker)
        if at < 0:
            raise RuntimeError("built knowledge pack export not found")
        data, _ = json.JSONDecoder().raw_decode(source[at + len(marker):])
    cards = []
    for item in data.get("cards", []):
        if item.get("kind") == "fix":
            cards.append({"id": item["id"], "kind": "fix", "title": item.get("title", ""),
                          "problem": item.get("problem", ""), "body": item.get("body", "")})

    # Skill cards are a separate Knowledge Tree source, not recipe-pack cards.
    # Index the same generated tree manifest and Markdown bodies that ICM loads.
    repo = Path(os.environ.get("MERIDIAN_REPO", "")).expanduser()
    manifest = repo / "library/tree-link/web/skill-trees.js"
    for candidate in (ROOT.parents[4], ROOT.parents[5], ROOT.parents[6]):
        if not manifest.is_file() and (candidate / "library/tree-link/web/skill-trees.js").is_file():
            repo, manifest = candidate, candidate / "library/tree-link/web/skill-trees.js"
    workspace = repo / "library/tree-link/web/skills-workspace"
    if not manifest.is_file() or not workspace.is_dir():
        raise RuntimeError("Knowledge Tree source unavailable; refusing to build a fixes-only semantic index")
    source = manifest.read_text(encoding="utf-8")
    marker = "const SKILL_TREES = "
    at = source.find(marker)
    if at < 0:
        raise RuntimeError("generated skill tree manifest export not found")
    trees, _ = json.JSONDecoder().raw_decode(source[at + len(marker):])
    seen = {c["id"] for c in cards}
    skill_count = 0
    for tree_name, tree in trees.items():
        for skill in tree.get("skills", []):
            skill_id, rel = str(skill.get("id", "")), str(skill.get("card", ""))
            if not skill_id or not rel or skill_id in seen or Path(rel).is_absolute() or ".." in Path(rel).parts:
                continue
            body_path = workspace / rel
            try:
                body = body_path.read_text(encoding="utf-8")
            except OSError as e:
                raise RuntimeError("Knowledge Tree body missing for " + skill_id + ": " + str(e))
            cards.append({"id": "skill:" + skill_id, "kind": "skill", "title": skill.get("title", ""),
                          "problem": tree_name, "body": body})
            seen.add(skill_id); skill_count += 1
    if not cards or not any(c.get("kind") == "fix" for c in cards):
        raise RuntimeError("built pack contained no fix cards")
    if not skill_count:
        raise RuntimeError("Knowledge Tree manifest contained no indexable skill cards")
    return cards


def request_embeddings(url, texts, model, timeout):
    payload = json.dumps({"model": model, "input": texts}).encode("utf-8")
    req = urllib.request.Request(url.rstrip("/") + "/v1/embeddings", data=payload,
                              headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as response:
        obj = json.loads(response.read())
    data = obj.get("data")
    if not isinstance(data, list) or len(data) != len(texts):
        raise RuntimeError("embedding API returned a different batch size")
    data.sort(key=lambda x: x.get("index", 0))
    vectors = [d.get("embedding") for d in data]
    if any(not isinstance(v, list) or not v for v in vectors):
        raise RuntimeError("embedding API returned an empty vector")
    dim = len(vectors[0])
    if any(len(v) != dim or any(not isinstance(x, (int, float)) or not math.isfinite(x) for x in v) for v in vectors):
        raise RuntimeError("embedding API returned invalid or inconsistent dimensions")
    return vectors


def quantize(vec):
    norm = math.sqrt(sum(float(x) * float(x) for x in vec))
    if not norm or not math.isfinite(norm):
        raise ValueError("cannot quantize a zero/nonfinite vector")
    normalized = [float(x) / norm for x in vec]
    maxabs = max(abs(x) for x in normalized)
    scale = maxabs / 127.0
    quant = bytes((max(-127, min(127, round(x / scale))) & 255) for x in normalized)
    return quant, scale


def port_num(*keys):
    """A port from the environment or from the file setup wrote. Never a number baked into this file."""
    saved = {}
    p = Path.home() / ".meridian" / "search-ports"
    try:
        for line in p.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                saved[k.strip()] = v.strip()
    except OSError:
        pass
    for k in keys:
        v = (os.environ.get(k) or saved.get(k) or "").strip()
        if v.isdigit() and int(v) > 0:
            return int(v)
    return 0


def encode_row(card_id, q, scale):
    return card_id + "\t" + format(scale, ".9g") + "\t" + base64.b64encode(q).decode("ascii")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ep = port_num("EP", "EMBED_PORT")
    ap.add_argument("--url", default=("http://127.0.0.1:%d" % ep) if ep else None, help="embedding server base URL")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--output", default="", help="defaults to ~/.meridian/cards-<packhash>.vec")
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--timeout", type=int, default=60)
    ap.add_argument("--resume", action="store_true")
    args = ap.parse_args()
    if not args.url:
        ap.error("the embedding port is not set")
    if args.batch < 1 or args.batch > 32:
        ap.error("batch size must be 1..32")
    cards = load_cards()
    pack = pack_hash(cards)
    out = Path(os.path.expanduser(args.output)) if args.output else Path.home() / ".meridian" / ("cards-" + pack + ".vec")
    out.parent.mkdir(parents=True, exist_ok=True)
    # one builder at a time: a second one (Core after a model change, the search server noticing it) leaves it be
    lock = open(out.with_suffix(out.suffix + ".lock"), "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        print(f"BUSY another build of {out.name} is running", flush=True)
        return 0
    tmp = out.with_suffix(out.suffix + ".building")
    doc_prefix = prompts(args.model)[1]
    progress = out.with_suffix(out.suffix + ".progress.json")
    done = {}
    dim_seen = 0
    if out.exists():
        try:
            first = out.read_text(encoding="utf-8").splitlines()[0]
            h = json.loads(first)
            if h.get("pack") == pack and h.get("n") == len(cards) and h.get("model") == args.model:
                print(f"Index up to date: {out}", flush=True)
                return 0
        except Exception:
            pass
    if args.resume and tmp.exists() and progress.exists():
        try:
            state = json.loads(progress.read_text(encoding="utf-8"))
            if state.get("pack") == pack and state.get("model") == args.model:
                for line in tmp.read_text(encoding="utf-8").splitlines()[1:]:
                    p = line.split("\t")
                    if len(p) == 3 and p[0] in {c["id"] for c in cards}:
                        decoded = base64.b64decode(p[2], validate=True)
                        sc = float(p[1])
                        if not decoded or not math.isfinite(sc) or sc <= 0: raise ValueError("invalid resumed row scale or vector")
                        if dim_seen and len(decoded) != dim_seen: raise ValueError("resumed rows have mixed dimensions")
                        dim_seen = len(decoded)
                        done[p[0]] = line
        except Exception:
            done = {}
    if len(done) != len(cards):
        if not done:
            tmp.write_text(json.dumps({"model": args.model, "dim": 0, "n": len(cards), "pack": pack}) + "\n", encoding="utf-8")
        pending = [c for c in cards if c["id"] not in done]
        for start in range(0, len(pending), args.batch):
            batch = pending[start:start + args.batch]
            texts = [doc_prefix + c["title"] + "\n" + c["problem"] + "\n" + c["body"][:600] for c in batch]
            vectors = request_embeddings(args.url, texts, args.model, args.timeout)
            if not vectors: continue
            dim = len(vectors[0])
            if dim_seen and dim != dim_seen: raise RuntimeError("embedding dimension changed during indexing")
            dim_seen = dim
            for c, v in zip(batch, vectors):
                q, scale = quantize(v)
                done[c["id"]] = encode_row(c["id"], q, scale)
            header = {"model": args.model, "dim": dim_seen, "n": len(cards), "pack": pack}
            with tmp.open("w", encoding="utf-8") as f:
                f.write(json.dumps(header, separators=(",", ":")) + "\n")
                for c in cards:
                    if c["id"] in done: f.write(done[c["id"]] + "\n")
            progress.write_text(json.dumps({"model": args.model, "pack": pack, "completed": len(done), "total": len(cards)}), encoding="utf-8")
            print(f"INDEXED {len(done)} / {len(cards)}", flush=True)
    if len(done) != len(cards):
        print(f"Incomplete: {len(done)} / {len(cards)}; rerun with --resume", file=sys.stderr)
        return 2
    # Final pass: header dimension inferred from the stored row payload length.
    first = next(iter(done.values())).split("\t")
    dim = len(base64.b64decode(first[2]))
    tmp.write_text(json.dumps({"model": args.model, "dim": dim, "n": len(cards), "pack": pack}, separators=(",", ":")) + "\n" + "\n".join(done[c["id"]] for c in cards) + "\n", encoding="utf-8")
    # Atomic replacement preserves any previous finished index until this point.
    tmp.replace(out)
    progress.unlink(missing_ok=True)
    print(f"DONE {len(cards)} cards; dimension {dim}; pack {pack}; {out}")

if __name__ == "__main__":
    sys.exit(main() or 0)
