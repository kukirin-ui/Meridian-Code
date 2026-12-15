#!/usr/bin/env python3
# Runs sdkmanager and answers y only for android-sdk-preview-license.
# Any other licence id is refused. This does not write a hash and does not
# derive one: sdkmanager records its own hash after that y.
# MF_SDK_PREVIEW=accepted is required. That word is the person's yes, not a signature.
# If a preview hash is already on disk and sdkmanager still prompts, the text changed.
# A y is sent then only when MF_SDK_PREVIEW_NEW=1 (the marker was written this run).
import os, sys, subprocess

PREVIEW = "android-sdk-preview-license"
if os.environ.get("MF_SDK_PREVIEW") != "accepted":
    sys.stderr.write("ERROR: the Android SDK Preview licence was not accepted. The NDK was not installed.\n")
    sys.exit(2)
if len(sys.argv) < 2:
    sys.stderr.write("ERROR: usage: preview-accept.py <sdkmanager> [args...]\n")
    sys.exit(2)

home = os.environ.get("ANDROID_HOME", "")
lic = os.path.join(home, "licenses", PREVIEW) if home else ""
have_hash = bool(lic) and os.path.isfile(lic) and os.path.getsize(lic) > 0
fresh = os.environ.get("MF_SDK_PREVIEW_NEW") == "1"

proc = subprocess.Popen(sys.argv[1:], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, bufsize=0)
acc = b""
current = None
sent = False
bad = False
changed = False
saw_refuse = False
try:
    while True:
        chunk = os.read(proc.stdout.fileno(), 256)
        if not chunk:
            break
        sys.stdout.buffer.write(chunk)
        sys.stdout.buffer.flush()
        if sent:
            low = chunk.lower()
            if b"is not accepted" in low or b"were not accepted" in low or b"can not be installed" in low or b"cannot be installed" in low:
                saw_refuse = True
        acc += chunk
        while True:
            i = acc.find(b"License ")
            if i < 0:
                break
            j = acc.find(b":", i + 8, i + 80)
            if j < 0:
                if len(acc) - i > 80:
                    acc = acc[i + 8:]
                    continue
                break
            ident = acc[i + 8:j].decode("utf-8", "replace").strip()
            if ident and " " not in ident and "\n" not in ident:
                current = ident
            acc = acc[j + 1:]
        if not sent and b"Accept?" in acc:
            sent = True
            if current == PREVIEW and (not have_hash or fresh):
                proc.stdin.write(b"y\n")
                proc.stdin.flush()
            elif current == PREVIEW:
                proc.stdin.write(b"n\n")
                proc.stdin.flush()
                changed = True
            else:
                proc.stdin.write(b"n\n")
                proc.stdin.flush()
                bad = True
        if len(acc) > 16000:
            acc = acc[-8000:]
except BrokenPipeError:
    pass
finally:
    try:
        proc.stdin.close()
    except Exception:
        pass
code = proc.wait()
if bad:
    sys.stderr.write("ERROR: sdkmanager asked for a licence other than %s. It was not accepted.\n" % PREVIEW)
    sys.exit(2)
if changed:
    sys.stderr.write("ERROR: sdkmanager still asked for %s, and a hash is already stored. The preview text changed. Remove ~/meridian-kit/.sdk-preview-licence-accepted and run the kit again so the question is asked for the new text. The old hash was not replaced.\n" % PREVIEW)
    sys.exit(3)
if saw_refuse or code != 0:
    sys.stderr.write("ERROR: sdkmanager did not install the package (exit %s).\n" % code)
    sys.exit(code or 1)
sys.exit(0)
