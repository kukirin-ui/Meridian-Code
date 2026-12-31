#!/usr/bin/env python3
"""Is this APK the app and the version its file name says? Read from the APK's own manifest, not from the name.

    python3 tools/check/apkid.py <app>=<file.apk> ...     app: core, chat, gaming, parallel, nullcloud
    python3 tools/check/apkid.py --source <folder>        the folder's APKs were built from this commit (SOURCE_COMMIT)

The package must be the one in front/<app>/src/android/AndroidManifest.xml, versionCode and versionName the ones in
front/<app>/conf/version.properties, and the APK must not be a debug build. Every file that is wrong is named with what it
is and what it should be. tools/release-all.sh asks before it signs, tools/release.sh before it publishes."""
import os
import re
import struct
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
START, STRINGS, IDS = 0x0102, 0x0001, 0x0180
VERSION_CODE, VERSION_NAME, DEBUGGABLE = 0x0101021B, 0x0101021C, 0x0101000F


def strings(b, at):
    """the string pool of Android's binary XML"""
    head, count, _, flags, start, _ = struct.unpack_from("<2xHxxxxIIIII", b, at)
    out = []
    for i in range(count):
        o = at + start + struct.unpack_from("<I", b, at + head + 4 * i)[0]
        if flags & 0x100:      # UTF-8: its length in letters, then in bytes, each in one or two bytes
            o += 2 if b[o] & 0x80 else 1
            n = b[o]; o += 1
            if n & 0x80: n = (n & 0x7F) << 8 | b[o]; o += 1
            out.append(b[o:o + n].decode("utf-8", "replace"))
        else:
            n = struct.unpack_from("<H", b, o)[0]; o += 2
            if n & 0x8000: n = (n & 0x7FFF) << 16 | struct.unpack_from("<H", b, o)[0]; o += 2
            out.append(b[o:o + 2 * n].decode("utf-16le", "replace"))
    return out


def identity(manifest):
    """the binary AndroidManifest.xml -> { package, code, name, debug }"""
    if struct.unpack_from("<H", manifest, 0)[0] != 0x0003: raise ValueError("its manifest is not Android's binary XML")
    got, pool, ids, p = {"package": "", "code": None, "name": "", "debug": False}, [], [], struct.unpack_from("<H", manifest, 2)[0]
    while p + 8 <= len(manifest):
        kind, head, size = struct.unpack_from("<HHI", manifest, p)
        if size < 8: raise ValueError("its manifest is damaged")
        if kind == STRINGS: pool = strings(manifest, p)
        elif kind == IDS: ids = [struct.unpack_from("<I", manifest, p + head + 4 * i)[0] for i in range((size - head) // 4)]
        elif kind == START:
            tag = pool[struct.unpack_from("<i", manifest, p + 20)[0]]
            first, each, count = struct.unpack_from("<HHH", manifest, p + 24)
            for i in range(count):
                _, key, raw, _, _, dtype, value = struct.unpack_from("<iiiHBBI", manifest, p + 16 + first + i * each)
                rid = ids[key] if 0 <= key < len(ids) else 0
                text = pool[raw] if raw >= 0 else pool[value] if dtype == 3 else ""
                if tag == "manifest" and pool[key] == "package": got["package"] = text
                elif tag == "manifest" and rid == VERSION_CODE: got["code"] = value
                elif tag == "manifest" and rid == VERSION_NAME: got["name"] = text
                elif tag == "application" and rid == DEBUGGABLE: got["debug"] = bool(value)
        p += size
    return got


def wanted(app, root=ROOT):
    m = re.search(r'<manifest\b[^>]*\bpackage="([^"]+)"', open(os.path.join(root, "front", app, "src/android/AndroidManifest.xml"), encoding="utf-8").read())
    v = dict(re.findall(r"(?m)^(versionCode|versionName)=(\S+)", open(os.path.join(root, "front", app, "conf/version.properties"), encoding="utf-8").read()))
    return {"package": m.group(1), "code": int(v["versionCode"]), "name": v["versionName"]}


def wrong(app, path, root=ROOT):
    """-> what is wrong with this file, "" when nothing is"""
    want = wanted(app, root)
    try:
        with zipfile.ZipFile(path) as z: is_ = identity(z.read("AndroidManifest.xml"))
    except (OSError, KeyError, ValueError, IndexError, struct.error, zipfile.BadZipFile) as e:
        return "it cannot be read as an APK (%s)" % e
    bad = []
    if is_["package"] != want["package"]: bad.append("it is %s, not %s" % (is_["package"] or "no package", want["package"]))
    if (is_["name"], is_["code"]) != (want["name"], want["code"]):
        bad.append("it is version %s (%s), this commit is %s (%d)" % (is_["name"] or "?", is_["code"], want["name"], want["code"]))
    if is_["debug"]: bad.append("it is a debug build")
    return "; ".join(bad)


def source(folder, root=ROOT):
    """-> why the APKs in this folder are not this commit's, "" when they are (SOURCE_COMMIT, written by phone-build.sh)"""
    import subprocess
    try:
        head = subprocess.run(["git", "-C", root, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    except OSError:
        head = ""
    if not head: return "this is not a git clone, so the commit the APKs were built from cannot be checked"
    try:
        got = open(os.path.join(folder, "SOURCE_COMMIT"), encoding="utf-8").read().strip()
    except OSError:
        return "the folder does not say which commit its APKs were built from (no SOURCE_COMMIT; built before this check?)"
    if got != head: return "its APKs were built from %s, this is commit %s" % (got or "nothing", head)
    return ""


def main(args):
    if len(args) == 2 and args[0] == "--source":
        why = source(args[1])
        print("%s %s: %s" % ("WRONG" if why else "ok   ", args[1], why or "built from this commit"))
        return 1 if why else 0
    if not args or any("=" not in a for a in args): raise SystemExit(__doc__)
    bad = 0
    for a in args:
        app, path = a.split("=", 1)
        why = wrong(app, path); bad += bool(why)
        print("%s %s: %s" % ("WRONG" if why else "ok   ", os.path.basename(path), why or "%(package)s %(name)s (%(code)d)" % wanted(app)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
