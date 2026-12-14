#!/bin/sh
# Puts the current Core page (core-page.js, core-uefi.css) into the unsigned Core APK
# already unpacked in ~/mapk, then signs it and opens the installer. Does not touch the other four.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"
APK="${1:-$HOME/mapk/meridian-core-4.0.2-unsigned.apk}"
[ -f "$APK" ] || { echo "No unsigned Core at $APK" >&2; exit 1; }
python3 - "$APK" "$ROOT/front/core/web/core-page.js" "$ROOT/front/core/web/core-uefi.css" << 'PY'
import sys, zipfile
apk, js, css = sys.argv[1:]
repl = {
    "assets/www/core-page.js": open(js, "rb").read(),
    "assets/www/core-uefi.css": open(css, "rb").read(),
}
src = zipfile.ZipFile(apk, "r")
tmp = apk + ".tmp"
out = zipfile.ZipFile(tmp, "w")
seen = set()
for i in src.infolist():
    data = src.read(i)
    if i.filename in repl:
        data = repl[i.filename]
        seen.add(i.filename)
    info = zipfile.ZipInfo(filename=i.filename, date_time=i.date_time)
    info.compress_type = i.compress_type
    info.external_attr = i.external_attr
    out.writestr(info, data)
out.close()
src.close()
missing = [k for k in repl if k not in seen]
if missing:
    raise SystemExit("Core APK has no " + ", ".join(missing))
import os
os.replace(tmp, apk)
print("page updated", apk)
PY
sh "$ROOT/tools/sign-app.sh" core "$APK"
VNAME=$(sed -n 's/^versionName=//p' "$ROOT/front/core/conf/version.properties")
DEST="${MF_DEST:-$HOME/storage/downloads}/meridian-core-$VNAME.apk"
if command -v termux-open >/dev/null 2>&1; then
  termux-open "$DEST" || echo "Open $DEST yourself to install it."
else
  echo "Install $DEST"
fi
