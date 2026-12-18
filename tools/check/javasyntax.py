#!/usr/bin/env python3
"""Every Java file of every station parses: src/main, src/test and src/android alike.

    python3 tools/check/javasyntax.py           list the files that do not parse
    python3 tools/check/javasyntax.py --check   the same, exit 1 when one does not (tools/check/check.py runs it)

The JVM tests compile src/main and src/test, but src/android is compiled only when an APK is built, so a syntax error
there (a string escaped twice, a missing brace) was found only on the phone, in the middle of a build. javac is asked to
stop after parsing (-XDshould-stop.ifNoError=PARSE, -XDshould-stop.ifError=PARSE): it needs no android.jar and no
classpath, and it reports only what makes a file not Java. Without javac the check says so and passes.
"""
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SKIP = {".git", "node_modules", "build", ".gradle", "found", "target"}


def files():
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP]
        rel = os.path.relpath(dp, ROOT).replace(os.sep, "/")
        if "/src/" not in "/" + rel + "/":
            continue
        for n in fn:
            if n.endswith(".java"):
                yield os.path.join(dp, n)


def main(argv):
    javac = shutil.which("javac")
    if not javac:
        print("java syntax: SKIP (no javac here; pkg install openjdk-17)")
        return 0
    found = sorted(files())
    with tempfile.TemporaryDirectory(prefix="meridian-javasyntax-") as tmp:
        listing = os.path.join(tmp, "files.txt")
        with open(listing, "w", encoding="utf-8") as f:
            f.write("\n".join('"' + p.replace("\\", "/") + '"' for p in found))
        r = subprocess.run([javac, "-XDshould-stop.ifNoError=PARSE", "-XDshould-stop.ifError=PARSE", "-proc:none",
                            "-encoding", "UTF-8", "-Xmaxerrs", "100000", "-d", tmp, "@" + listing],
                           capture_output=True, text=True)
    out = "\n".join(l for l in (r.stdout + r.stderr).split("\n") if l and not l.startswith("Picked up "))
    if r.returncode != 0:
        print(out.replace(ROOT + os.sep, ""))
        print("java syntax: a Java file does not parse (it would stop the APK build)")
        return 1
    print("java syntax: %d files parse" % len(found))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
