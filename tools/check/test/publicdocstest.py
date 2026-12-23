"""tools/public_docs.py: the family's own old versions become the newest one, nobody else's number is touched, and words that are
no longer true are named with their place.   python3 tools/check/test/publicdocstest.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import public_docs as P

f = {"stations": 161, "cards": "3,500", "languages": 12, "families": 17, "adapters": 14, "fixes": 66, "areas": 10}
r = {"version": "4.0.9", "tag": "v4.0.9", "apks": {a: {"size": 64768323, "sha256": "ab" * 32} for a in P.APPS}}
ours = {"4.0.7", "4.0.8", "3.0.16"}
bad = 0


def ok(c, n):
    global bad
    print(("ok   " if c else "FAIL ") + n); bad += not c


n = lambda t: P.numbers(t, f, "4.0.9", ours)
ok(n("Meridian 4.0.7, badge/release-v4.0.8-1F6FEB, tag/v4.0.8.") == "Meridian 4.0.9, badge/release-v4.0.9-1F6FEB, tag/v4.0.9.", "the family's versions, wherever they stand")
ok(n("Alpine Linux 3.25.0, thread family-4-0-5, 14.0.7, 4.0.71") == "Alpine Linux 3.25.0, thread family-4-0-5, 14.0.7, 4.0.71", "nobody else's version, and no address")
ok(n("(158 Stations), 158-station, ~3,200 built-in knowledge cards, 11-language Fixer, one of 16 kinds") == "(161 Stations), 161-station, ~3,500 built-in knowledge cards, 12-language Fixer, one of 17 kinds", "the counts")
ok(n("these five stations, 48 stationary, 2 languages2") == "these five stations, 48 stationary, 2 languages2", "words that only look like them")
t = P.readme("| [meridian-core.apk](x/v4.0.8/meridian-core.apk) | 1.00 MB | Hub |\n<!-- sums -->\nold\n<!-- /sums -->\n", f, r, ours)
ok("| 61.77 MB | Hub |" in t and "v4.0.9/" in t and t.count("ab" * 32) == 5 and "old" not in t, "sizes and checksums of the release")
try: P.block("nothing", "sums", "x"); ok(False, "a missing part is said")
except SystemExit as e: ok("sums" in str(e), "a missing part is said")
pg = '<style>.smali{}</style><b data-count="1">1</b><span>known errors fixed automatically</span><a href="https://x/v4.0.7/">4.0.7</a>'
q = P.page(pg, "about.html", f, r, ours)
ok('data-count="66">66</b>' in q and "https://x/v4.0.7/" in q and ">4.0.9</a>" in q and P.page(pg, "history.html", f, r, ours) == pg, "a page: its words, not its addresses; the history stays")
ok(len(P.stale("a\nrebuilt with apktool\n", "x")) == 1 and P.stale("a\nrebuilt with apktool\n", "x")[0].startswith("x:2 ") and not P.stale(pg, "x"), "what is no longer true is named with its line")
print("%d failed" % bad if bad else "all passed"); sys.exit(1 if bad else 0)
