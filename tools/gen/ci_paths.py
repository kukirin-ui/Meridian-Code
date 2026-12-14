"""Which files each app's workflow watches: the `paths` filter under `on.push` in .github/workflows/<app>.yml, written
from what tools/build/build-app.sh actually reads, never typed. An app builds again only when one of its own inputs changes.

An app's inputs:
  - its station front/<app> and every station it needs: "after", "web_after" and "test_with", followed through
    (the Java build follows "after", tools/build/chat_sources.py; the page follows the rest);
  - every station a file of its page comes from (front/<app>/web/assets.json, "www" and "include");
  - Core only: the stations its Termux bundle packs (update/setup/conf/termux-bundle.json) and ports/, the port list
    tools/build/topology_assets.py reads;
  - an app whose stations include kernel/rust: native/, the Rust workspace native/build.sh builds its library from
    (and its workflow must set up Rust with tools/build/rust-toolchain.sh, or the check fails);
  - tools/ (the build itself), docs/highlights/ (the version's What's new, tools/build/whatsnew_card.py) and the workflow.

A manual run (workflow_dispatch) is never filtered. Usage:
    python3 tools/gen/ci_paths.py           write the filters
    python3 tools/gen/ci_paths.py --check   fail if one is out of date (tools/check/check.py runs this)
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APPS = ["chat", "core", "gaming", "nullcloud", "parallel"]
RUST = "kernel/rust"   # the station whose library native/build.sh builds (tools/build/natives.json "rust-core")
RUST_STEP = "sh tools/build/rust-toolchain.sh"
COMMON = ["tools/**", "docs/highlights/**"]


def meta(st):
    return json.load(open(os.path.join(ROOT, st, "station.json"), encoding="utf-8"))


def station_of(path):
    """the station a repository file belongs to (<area>/<id>), or None"""
    parts = path.split("/")
    if len(parts) > 2 and os.path.isfile(os.path.join(ROOT, parts[0], parts[1], "station.json")):
        return parts[0] + "/" + parts[1]
    return None


def closure(start):
    seen, todo = [], [start]
    while todo:
        st = todo.pop(0)
        if st in seen:
            continue
        seen.append(st)
        area = st.split("/")[0]
        m = meta(st)
        for key in ("after", "web_after", "test_with"):
            for dep in m.get(key) or []:
                todo.append(dep if "/" in dep else area + "/" + dep)
    return seen


def froms(node):
    """every "from" path in the Termux bundle's spec, at any depth"""
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "from" and isinstance(v, str):
                yield v
            else:
                yield from froms(v)
    elif isinstance(node, list):
        for v in node:
            yield from froms(v)


def inputs(app):
    st = "front/" + app
    found = set(closure(st))
    assets = json.load(open(os.path.join(ROOT, st, "web", "assets.json"), encoding="utf-8"))
    for part in ("www", "include"):
        for src in (assets.get(part) or {}).values():
            s = station_of(src)
            if s is None:
                sys.exit("ci_paths: %s's page file %s is in no station" % (app, src))
            found.add(s)
    extra = []
    if app == "core":
        spec = json.load(open(os.path.join(ROOT, "update", "setup", "conf", "termux-bundle.json"), encoding="utf-8"))
        for src in froms(spec):
            s = station_of(src)
            if s:
                found.add(s)
        found.add("update/setup")
        extra.append("ports/**")
    if RUST in found:
        extra.append("native/**")
    return sorted(s + "/**" for s in found if not any(s.startswith(e[:-2]) for e in extra)) + extra + COMMON + [".github/workflows/%s.yml" % app]


def block(app):
    lines = ["  push:", "    # written by tools/gen/ci_paths.py from the stations this app's build reads; do not edit by hand", "    paths:"]
    lines += ["      - '%s'" % p for p in inputs(app)]
    return "\n".join(lines) + "\n"


PUSH = re.compile(r"^  push:\n(?:    .*\n)*", re.M)


def main():
    check = "--check" in sys.argv
    stale = []
    for app in APPS:
        f = os.path.join(ROOT, ".github", "workflows", app + ".yml")
        text = open(f, encoding="utf-8").read()
        if not PUSH.search(text):
            sys.exit("ci_paths: %s has no on.push" % f)
        if RUST in closure("front/" + app) and RUST_STEP not in text:
            sys.exit("ci_paths: %s builds %s's library but does not run %s" % (os.path.relpath(f, ROOT), RUST, RUST_STEP))
        new = PUSH.sub(lambda m: block(app), text, count=1)
        if new != text:
            stale.append(os.path.relpath(f, ROOT))
            if not check:
                open(f, "w", encoding="utf-8").write(new)
    if check and stale:
        sys.exit("ci_paths: out of date (run python3 tools/gen/ci_paths.py): " + ", ".join(stale))
    print("ci_paths: %s" % ("stale " + ", ".join(stale) if stale and not check else "current"))


if __name__ == "__main__":
    main()
