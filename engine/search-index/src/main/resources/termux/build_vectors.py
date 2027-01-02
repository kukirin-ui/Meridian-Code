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
    for candidate in list(ROOT.parents)[4:7]:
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


def doc_text(card, prefix=""):
    """what the embedding model reads of a card"""
    return prefix + card["title"] + "\n" + card["problem"] + "\n" + card["body"][:600]


def key(text):
    return hashlib.sha256(text.encode("utf-8")).digest()[:8]


# Vectors already made, so that no phone makes them again: a card's vector depends on the model and on the card's own
# text only. cards-seed.bin comes with Core (tools/gen/card_seed.py), cards-own.bin is what this phone made. One line of JSON
# ({"model", "dim", "n"}), then n rows: 8 bytes of the text's SHA-256, the scale (float32), dim signed bytes.
OWN = Path.home() / ".meridian" / "cards-own.bin"


def seed_files():
    return [ROOT / "cards-seed.bin", OWN]


def read_seed(path, model):
    """{key: (scale, bytes)} of one such file; {} when it is another model's, absent or cut off"""
    try:
        raw = Path(path).read_bytes()
        at = raw.index(b"\n") + 1
        h = json.loads(raw[:at]); dim, n = int(h["dim"]), int(h["n"])
        if os.path.basename(str(h["model"])).lower() != os.path.basename(str(model)).lower() or dim < 1 or len(raw) != at + n * (12 + dim): return {}
        out = {}
        for i in range(n):
            p = at + i * (12 + dim); scale = struct.unpack("<f", raw[p + 8:p + 12])[0]
            if math.isfinite(scale) and scale > 0: out[raw[p:p + 8]] = (scale, raw[p + 12:p + 12 + dim])
        return out
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def write_seed(path, model, rows):
    """rows: {key: (scale, bytes)}; replaced in one step"""
    if not rows: return
    dim = len(next(iter(rows.values()))[1]); tmp = Path(str(path) + ".new")
    with open(tmp, "wb") as f:
        f.write(json.dumps({"model": os.path.basename(str(model)), "dim": dim, "n": len(rows)}, separators=(",", ":")).encode() + b"\n")
        for k in sorted(rows): f.write(k + struct.pack("<f", rows[k][0]) + rows[k][1])
    os.replace(tmp, path)


def say(text):
    """a line of the build log with its time, so a build that stopped shows when and after which batch"""
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + text
    print(line, flush=True)
    # Core starts a rebuild without keeping its output: the file is where the reason for a stop can be read afterwards
    try:
        log = Path.home() / ".meridian" / "build-vectors.log"
        if log.exists() and log.stat().st_size > 200_000: log.replace(log.with_suffix(".log.old"))
        with log.open("a", encoding="utf-8") as f: f.write(line + "\n")
    except OSError:
        pass


# seconds waited before the second and the third try of a batch
RETRY_WAITS = (1, 3)


def ask(url, texts, model, timeout):
    """request_embeddings, tried three times: one refused or dropped request must not end a build of thousands of cards"""
    for attempt in range(len(RETRY_WAITS) + 1):
        try:
            return request_embeddings(url, texts, model, timeout)
        except Exception as e:
            why = type(e).__name__ + ": " + str(e)
            if hasattr(e, "read"):
                try: why += " | " + e.read().decode("utf-8", "replace")[:300]
                except Exception: pass
            say(f"FAILED try {attempt + 1}: {why}")
            if attempt == len(RETRY_WAITS): raise
            time.sleep(RETRY_WAITS[attempt])


def index_path(pack):
    return Path.home() / ".meridian" / ("cards-" + pack + ".vec")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ep = port_num("EP", "EMBED_PORT")
    ap.add_argument("--url", default=("http://127.0.0.1:%d" % ep) if ep else None, help="embedding server base URL")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--output", default="", help="defaults to ~/.meridian/cards-<packhash>.vec")
    # 32 cards took a phone's two cores 51 s, and the limit was 60: a warm phone never finished one
    ap.add_argument("--batch", type=int, default=8)
    ap.add_argument("--timeout", type=int, default=240)
    ap.add_argument("--ready", action="store_true", help="only say (exit 0) whether these cards have their index")
    ap.add_argument("--resume", action="store_true")
    args = ap.parse_args()
    if args.ready:
        cards = load_cards(); there = index_path(pack_hash(cards)).is_file()
        print("READY" if there else "MISSING", len(cards)); return 0 if there else 3
    if not args.url:
        ap.error("the embedding port is not set")
    if args.batch < 1 or args.batch > 32:
        ap.error("batch size must be 1..32")
    cards = load_cards()
    pack = pack_hash(cards)
    out = Path(os.path.expanduser(args.output)) if args.output else index_path(pack)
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
    # A partial build is gone on with wherever it stopped, also when the caller did not say --resume (Core's own rebuild
    # after a model change does not): only a partial file of these cards and this model counts. A row cut off by a stop
    # in the middle of writing it is left out, the rows before it stay.
    if tmp.exists():
        try:
            lines = tmp.read_text(encoding="utf-8").splitlines()
            head = json.loads(lines[0]) if lines else {}
            if head.get("pack") == pack and head.get("model") == args.model:
                ids = {c["id"] for c in cards}
                for line in lines[1:]:
                    p = line.split("\t")
                    if len(p) != 3 or p[0] not in ids: continue
                    try:
                        decoded = base64.b64decode(p[2], validate=True)
                        sc = float(p[1])
                    except ValueError:
                        continue
                    if not decoded or not math.isfinite(sc) or sc <= 0: continue
                    if dim_seen and len(decoded) != dim_seen: raise ValueError("resumed rows have mixed dimensions")
                    dim_seen = len(decoded)
                    done[p[0]] = line
                if done: say(f"RESUMED {len(done)} / {len(cards)} from {tmp.name}")
            else:
                tmp.unlink(missing_ok=True)
        except Exception:
            # a partial file that cannot be gone on with (a broken first line, rows of two sizes) is begun anew: kept, it
            # would stop every later build at the same place
            done = {}; dim_seen = 0
            tmp.unlink(missing_ok=True)
    keys = {c["id"]: key(doc_text(c, doc_prefix)) for c in cards}
    if len(done) != len(cards):
        known = {}
        for f in seed_files(): known.update(read_seed(f, args.model))
        for c in cards:
            row = known.get(keys[c["id"]])
            if row is None or c["id"] in done or (dim_seen and len(row[1]) != dim_seen): continue
            dim_seen = len(row[1]); done[c["id"]] = encode_row(c["id"], row[1], row[0])
        print(f"INDEXED {len(done)} / {len(cards)}", flush=True)
        header = {"model": args.model, "dim": dim_seen, "n": len(cards), "pack": pack}
        # the partial file is only added to, one batch at a time: rewriting all of it after every 8 cards cost more the
        # further the build was. Its header keeps the dimension it began with; the finished index gets the real one.
        kept = set()
        if tmp.exists():
            kept = {l.split("\t")[0] for l in tmp.read_text(encoding="utf-8").splitlines()[1:]}
        if not tmp.exists() or not kept >= set(done) or (tmp.read_bytes() and not tmp.read_bytes().endswith(b"\n")):
            with tmp.open("w", encoding="utf-8") as f:
                f.write(json.dumps(header, separators=(",", ":")) + "\n")
                for c in cards:
                    if c["id"] in done: f.write(done[c["id"]] + "\n")
            kept = set(done)
        else:
            # rows a seed added are not in the partial file yet
            with tmp.open("a", encoding="utf-8") as f:
                for c in cards:
                    if c["id"] in done and c["id"] not in kept: f.write(done[c["id"]] + "\n")
        progress.write_text(json.dumps({"model": args.model, "pack": pack, "completed": len(done), "total": len(cards)}), encoding="utf-8")
        pending = [c for c in cards if c["id"] not in done]
        began = time.time()
        for start in range(0, len(pending), args.batch):
            batch = pending[start:start + args.batch]
            texts = [doc_text(c, doc_prefix) for c in batch]
            t0 = time.time()
            say(f"ASKING {len(batch)} cards, {len(done)} / {len(cards)} done")
            vectors = ask(args.url, texts, args.model, args.timeout)
            if not vectors: continue
            dim = len(vectors[0])
            if dim_seen and dim != dim_seen: raise RuntimeError("embedding dimension changed during indexing")
            dim_seen = dim
            rows = []
            for c, v in zip(batch, vectors):
                q, scale = quantize(v)
                done[c["id"]] = encode_row(c["id"], q, scale)
                rows.append(done[c["id"]])
            with tmp.open("a", encoding="utf-8") as f:
                f.write("".join(r + "\n" for r in rows))
                f.flush()
                os.fsync(f.fileno())
            progress.write_text(json.dumps({"model": args.model, "pack": pack, "completed": len(done), "total": len(cards)}), encoding="utf-8")
            say(f"INDEXED {len(done)} / {len(cards)}, this batch {time.time() - t0:.1f} s, since the start {time.time() - began:.0f} s")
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
    own = {}
    for c in cards:
        p = done[c["id"]].split("\t"); own[keys[c["id"]]] = (float(p[1]), base64.b64decode(p[2]))
    write_seed(OWN, args.model, own)
    # the indexes of older cards: nothing reads them any more, their vectors stand in cards-own.bin
    if not args.output:
        for f in out.parent.glob("cards-*.vec*"):
            if not f.name.startswith(out.name): f.unlink(missing_ok=True)
    print(f"DONE {len(cards)} cards; dimension {dim}; pack {pack}; {out}")

if __name__ == "__main__":
    try: sys.exit(main() or 0)
    except (RuntimeError, OSError, ValueError) as e:
        # setup reads the lines that begin with ERROR: a Python trace told nobody why there was no search by meaning
        print("ERROR " + str(e), flush=True); sys.exit(1)
