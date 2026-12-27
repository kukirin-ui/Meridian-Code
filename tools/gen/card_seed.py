#!/usr/bin/env python3
"""The cards' vectors that come with Core (engine/search-index/conf/cards-seed.bin), so that a phone makes only the ones of
cards written since: all of them take a phone an hour and a half on its processor.

    python3 tools/gen/card_seed.py http://127.0.0.1:PORT    a llama-server with Qwen3-Embedding-0.6B-Q8_0.gguf
                                                            (--embedding --pooling last): makes the missing ones
    python3 tools/gen/card_seed.py --say                    how many of today's cards the file knows
"""
import base64, os, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(HERE / "engine/search-index/src/main/resources/termux"))
os.environ["MERIDIAN_REPO"] = str(HERE)
import build_vectors as b

SEED = HERE / "engine/search-index/conf/cards-seed.bin"


def main():
    # the builder reads the pack where Termux has it: <root>/shared/web
    tmp = Path(tempfile.mkdtemp(prefix="card-seed-")); (tmp / "shared/web").mkdir(parents=True); (tmp / "knowledge/pack").mkdir(parents=True)
    (tmp / "shared/web/knowledge-pack.json").symlink_to(HERE / "library/pack/src/main/resources/knowledge-pack.json")
    b.ROOT = tmp / "knowledge/pack"
    cards, model = b.load_cards(), b.DEFAULT_MODEL
    want = {b.key(b.doc_text(c)): b.doc_text(c) for c in cards}
    have = {k: v for k, v in b.read_seed(SEED, model).items() if k in want}
    miss = [k for k in want if k not in have]
    print("cards %d, known %d, to make %d" % (len(want), len(have), len(miss)))
    if len(sys.argv) != 2: sys.exit(__doc__)
    if sys.argv[1] == "--say": return
    for i in range(0, len(miss), 8):
        part = miss[i:i + 8]
        for k, v in zip(part, b.request_embeddings(sys.argv[1], [want[k] for k in part], model, 600)):
            q, scale = b.quantize(v); have[k] = (scale, q)
        if i % 400 == 0: b.write_seed(SEED, model, have); print(len(have), "/", len(want), flush=True)
    SEED.parent.mkdir(parents=True, exist_ok=True); b.write_seed(SEED, model, have)
    print("written %s: %d bytes" % (SEED.relative_to(HERE), SEED.stat().st_size))


if __name__ == "__main__":
    main()
