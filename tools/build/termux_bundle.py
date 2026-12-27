#!/usr/bin/env python3
"""Pack Core's Termux bundle from update/setup/conf/termux-bundle.json.

    python3 tools/build/termux_bundle.py <assets/termux dir>     write meridian-termux.tgz and the loose files
    python3 tools/build/termux_bundle.py --check                 fail unless every named file exists and the archive lists exactly those paths
    python3 tools/build/termux_bundle.py --apk <apk>             fail unless that APK carries the loose files and the same archive

The archive keeps the paths the setup script already unpacks (knowledge/pack, shared/web). Each file is read from the
station that owns it. Nothing is copied into a second place in the tree.
"""
import gzip, io, json, os, sys, tarfile, tempfile, zipfile

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = os.path.join(HERE, "update", "setup", "conf", "termux-bundle.json")


def load():
    spec = json.load(open(SPEC, encoding="utf-8"))
    assets, archive = spec.get("assets") or [], spec.get("archive") or []
    if not assets or not archive or not spec.get("bundle"):
        sys.exit("termux bundle: assets, archive and bundle are required")
    names, paths = [], []
    for row in assets:
        name, src = row.get("name"), row.get("from")
        if not name or not src or name in names:
            sys.exit("termux bundle: bad asset %r" % row)
        names.append(name)
        if not os.path.isfile(os.path.join(HERE, src)):
            sys.exit("termux bundle: missing %s" % src)
    # {"tree": folder}: every file of that folder, under its own path
    flat = []
    for row in archive:
        if "tree" not in row:
            flat.append(row); continue
        top = os.path.join(HERE, row["tree"]); before = len(flat)
        for d, dirs, files in os.walk(top):
            dirs.sort()
            for f in sorted(files):
                rel = os.path.relpath(os.path.join(d, f), HERE).replace(os.sep, "/")
                flat.append({"path": rel, "from": rel})
        if len(flat) == before:
            sys.exit("termux bundle: no files in %s" % row["tree"])
    archive = flat
    for row in archive:
        path, src = row.get("path"), row.get("from")
        if not path or not src or path in paths or path.startswith("/") or ".." in path.split("/"):
            sys.exit("termux bundle: bad archive path %r" % row)
        paths.append(path)
        if not os.path.isfile(os.path.join(HERE, src)):
            sys.exit("termux bundle: missing %s" % src)
    return spec, assets, archive


def write(dest):
    spec, assets, archive = load()
    os.makedirs(dest, exist_ok=True)
    for row in assets:
        data = open(os.path.join(HERE, row["from"]), "rb").read()
        open(os.path.join(dest, row["name"]), "wb").write(data)
    bundle = os.path.join(dest, spec["bundle"])
    # no time stamp in it: the same files are the same archive, and Core tells by its checksum whether Termux has it
    with open(bundle, "wb") as raw, gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz, tarfile.open(fileobj=gz, mode="w") as tar:
        for row in archive:
            src = os.path.join(HERE, row["from"])
            info = tar.gettarinfo(src, arcname=row["path"])
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            info.mtime = 0
            if row["path"].endswith((".sh", ".py")):
                info.mode = 0o755
            with open(src, "rb") as fh:
                tar.addfile(info, fh)
    with tarfile.open(bundle, "r:gz") as tar:
        got = sorted(m.name for m in tar.getmembers() if m.isfile())
    want = sorted(row["path"] for row in archive)
    if got != want:
        sys.exit("termux bundle: archive is %s, the list says %s" % (got, want))
    return bundle


def apk_ok(apk):
    spec, assets, archive = load()
    z = zipfile.ZipFile(apk)
    names = set(z.namelist())
    missing = ["assets/termux/" + row["name"] for row in assets if "assets/termux/" + row["name"] not in names]
    bundle = "assets/termux/" + spec["bundle"]
    if bundle not in names:
        missing.append(bundle)
    if missing:
        sys.exit("termux bundle: the APK is missing " + ", ".join(missing))
    with tarfile.open(fileobj=io.BytesIO(z.read(bundle)), mode="r:gz") as tar:
        got = sorted(m.name for m in tar.getmembers() if m.isfile())
    want = sorted(row["path"] for row in archive)
    if got != want:
        sys.exit("termux bundle: archive is %s, the list says %s" % (got, want))
    print("termux bundle in the apk ok (%d files)" % len(got))


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--apk":
        apk_ok(sys.argv[2])
        return
    if len(sys.argv) == 2 and sys.argv[1] == "--check":
        dest = tempfile.mkdtemp(prefix="termux-bundle-")
        try:
            write(dest)
        finally:
            import shutil
            shutil.rmtree(dest, ignore_errors=True)
        print("termux bundle ok")
        return
    if len(sys.argv) != 2:
        sys.exit("usage: termux_bundle.py <assets/termux dir> | --check | --apk <apk>")
    path = write(sys.argv[1])
    print("termux bundle %s" % path)


if __name__ == "__main__":
    main()
