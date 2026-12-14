#!/usr/bin/env python3
"""The five apps' backup rules, written from one place: core/secrets/conf/backup.json.

  python3 tools/gen/genbackup.py          write each app's res/xml/backup_rules.xml and data_extraction_rules.xml
                                      and set allowBackup, fullBackupContent and dataExtractionRules in its manifest
  python3 tools/gen/genbackup.py --check  exit 1 when an app's files or manifest are not what backup.json gives

Only the small settings named in "keep" are backed up or moved to a new phone. Android copies nothing else once a
rules file has an include, so models, keys, tokens, caches and conversations never leave the phone.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONF = os.path.join(ROOT, "core", "secrets", "conf", "backup.json")
HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by tools/gen/genbackup.py from core/secrets/conf/backup.json: do not edit. -->\n'
ATTRS = [("allowBackup", "true"), ("fullBackupContent", "@xml/backup_rules"), ("dataExtractionRules", "@xml/data_extraction_rules")]
DOMAINS = {"sharedpref", "file", "database", "root", "external"}


def load():
    c = json.load(open(CONF, encoding="utf-8"))
    for k in c["keep"]:
        if k.get("domain") not in DOMAINS or not k.get("path") or k["path"] in (".", "/") or not k.get("what"):
            raise SystemExit("core/secrets/conf/backup.json: each keep entry needs a domain, a single file as path and what it is")
    return c


def includes(c, pad):
    return "".join('%s<include domain="%s" path="%s" /><!-- %s -->\n' % (pad, k["domain"], k["path"], k["what"]) for k in c["keep"])


def files(c):
    full = HEAD + "<full-backup-content>\n" + includes(c, "    ") + "</full-backup-content>\n"
    ext = HEAD + "<data-extraction-rules>\n    <cloud-backup>\n" + includes(c, "        ") + "    </cloud-backup>\n" \
        + "    <device-transfer>\n" + includes(c, "        ") + "    </device-transfer>\n</data-extraction-rules>\n"
    return {"backup_rules.xml": full, "data_extraction_rules.xml": ext}


def manifest(text):
    m = re.search(r"<application\b[^>]*>", text)
    if not m:
        return None
    tag = m.group(0)
    for name, value in ATTRS:
        a = 'android:%s="%s"' % (name, value)
        if re.search(r'android:%s="[^"]*"' % name, tag):
            tag = re.sub(r'android:%s="[^"]*"' % name, a, tag)
        else:
            tag = tag.replace("<application", "<application\n        " + a, 1)
    return text[:m.start()] + tag + text[m.end():]


def main():
    check = "--check" in sys.argv
    c = load()
    want = files(c)
    errs = []
    for app in c["apps"]:
        base = os.path.join(ROOT, "front", app, "src", "android")
        for name, body in want.items():
            p = os.path.join(base, "res", "xml", name)
            have = open(p, encoding="utf-8").read() if os.path.isfile(p) else None
            if have != body:
                if check:
                    errs.append("front/%s: res/xml/%s is not what core/secrets/conf/backup.json gives (python3 tools/gen/genbackup.py)" % (app, name))
                else:
                    os.makedirs(os.path.dirname(p), exist_ok=True)
                    open(p, "w", encoding="utf-8").write(body)
        mp = os.path.join(base, "AndroidManifest.xml")
        text = open(mp, encoding="utf-8").read()
        new = manifest(text)
        if new is None:
            errs.append("front/%s: AndroidManifest.xml has no <application>" % app)
        elif new != text:
            if check:
                errs.append("front/%s: the manifest's backup attributes are not allowBackup true with the two rules files (python3 tools/gen/genbackup.py)" % app)
            else:
                open(mp, "w", encoding="utf-8").write(new)
    if errs:
        print("genbackup:\n  " + "\n  ".join(errs))
        return 1
    if not check:
        print("genbackup: %d apps, %d settings files kept" % (len(c["apps"]), len(c["keep"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
