"""What Core hands Termux is enough to make the search index (run by bundletest.js). From 18 to 27 December the archive had
no Knowledge Tree, the builder refused to go on without it, and no phone's setup could end; every test had read the
repository instead of the archive."""
import os, subprocess, sys, tarfile, tempfile, shutil
from pathlib import Path

HERE = Path(__file__).resolve().parents[3]
tmp = Path(tempfile.mkdtemp(prefix="bundle-index-")); fails = 0
def ok(c, n, x=""):
    global fails
    print(("ok   " if c else "FAIL ") + n + ("" if c else "  | " + str(x)[:400]), flush=True)
    if not c: fails += 1
try:
    r = subprocess.run([sys.executable, str(HERE / "tools/build/termux_bundle.py"), str(tmp / "a")], capture_output=True, text=True)
    subprocess.run([sys.executable, str(HERE / "tools/build/termux_bundle.py"), str(tmp / "b")], capture_output=True, text=True)
    one, two = tmp / "a/meridian-termux.tgz", tmp / "b/meridian-termux.tgz"
    ok(one.is_file(), "the archive is made", r.stdout + r.stderr)
    ok(one.read_bytes() == two.read_bytes(), "the same files are the same archive (Core tells by its checksum whether Termux has it)")
    repo = tmp / "home/.meridian/repo"; repo.mkdir(parents=True)
    with tarfile.open(one) as t: t.extractall(repo, filter="data")
    env = dict(os.environ, HOME=str(tmp / "home"), MERIDIAN_REPO=str(repo))
    r = subprocess.run([sys.executable, str(repo / "knowledge/pack/build_vectors.py"), "--ready"], env=env, cwd=str(tmp), capture_output=True, text=True)
    ok(r.returncode == 3 and r.stdout.startswith("MISSING ") and int(r.stdout.split()[1]) > 3000, "the unpacked archive has every card the index needs", [r.returncode, r.stdout, r.stderr[-300:]])
    r = subprocess.run([sys.executable, "-c", """
import sys; sys.path.insert(0, sys.argv[1]); import build_vectors as b
c = b.load_cards(); s = b.read_seed(b.ROOT / "cards-seed.bin", b.DEFAULT_MODEL); print(sum(b.key(b.doc_text(x)) in s for x in c), len(c))""", str(repo / "knowledge/pack")], env=env, cwd=str(tmp), capture_output=True, text=True)
    known, all_ = (list(map(int, r.stdout.split())) + [0, 1])[:2]
    ok(known >= all_ * 0.8, "at least four of five cards come with their vector (python3 tools/gen/card_seed.py makes the rest)", [known, all_, r.stderr[-300:]])
finally: shutil.rmtree(tmp, ignore_errors=True)
print(str(fails) + " failed" if fails else "all passed")
sys.exit(1 if fails else 0)
