#!/usr/bin/env python3
"""tools/gen/art.py: every size of each app's icon art from one source, plus --check.

The source is each app's launcher art as it ships: front/<app>/src/android/res/drawable-nodpi/ic_launcher_bg.webp
(432 px, the 108 dp adaptive layer; the owner's choice on 2026-12-13: keep today's icons. The older art in
docs/brand/originals is not used for them). From it:
  front/theme/web/img/apps/<app>.webp   the app's own mark in its header (the middle 72 dp a launcher shows, rounded like
                                        a launcher's rounded square, 256 px so it stays sharp on the phone's screen)
The launcher's foreground layer (empty) and its monochrome layer (ic_launcher_mono.xml, a vector) are checked to be there.

  python3 tools/gen/art.py           write the header marks
  python3 tools/gen/art.py --check   fail when a mark is not what its source makes, or a launcher layer is missing
"""
import io
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
APPS = ["core", "chat", "gaming", "parallel", "nullcloud"]
SIZE = 256


def src(app):
    return os.path.join(ROOT, "front", app, "src", "android", "res", "drawable-nodpi", "ic_launcher_bg.webp")


def out(app):
    return os.path.join(ROOT, "front", "theme", "web", "img", "apps", app + ".webp")


def mark(app):
    """the header mark: the middle 72 of 108 dp (what a launcher shows), a rounded square (radius 20%), SIZE px"""
    full = Image.open(src(app)).convert("RGB")
    w, h = full.size
    side = round(min(w, h) * 72 / 108)
    x, y = (w - side) // 2, (h - side) // 2
    v = full.crop((x, y, x + side, y + side)).resize((SIZE, SIZE), Image.LANCZOS).convert("RGBA")
    m = Image.new("L", (SIZE * 4, SIZE * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, SIZE * 4 - 1, SIZE * 4 - 1), radius=round(SIZE * 4 * 0.2), fill=255)
    m = m.resize((SIZE, SIZE), Image.LANCZOS)
    o = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    o.paste(v, (0, 0), m)
    return o


def encode(img):
    b = io.BytesIO()
    img.save(b, "WEBP", quality=92, method=6)
    return b.getvalue()


def differs(have, want):
    """the stored mark against a fresh one: lossy WebP differs a little between encoders, so compare what shows (colour
    weighted by its alpha) and allow a small average difference"""
    if have.size != want.size:
        return True
    import numpy as np
    a = np.asarray(have, dtype=np.float32); b = np.asarray(want, dtype=np.float32)
    pa = a[..., :3] * a[..., 3:] / 255.0; pb = b[..., :3] * b[..., 3:] / 255.0
    return float(np.abs(pa - pb).mean()) > 6.0 or float(np.abs(a[..., 3] - b[..., 3]).mean()) > 3.0   # WebP at 92 differs by about 3; another picture by far more




def layers(app):
    """what a launcher needs besides the art: the empty foreground and the monochrome layer"""
    res = os.path.join(ROOT, "front", app, "src", "android", "res")
    need = [os.path.join(res, "drawable-nodpi", "ic_launcher_fg.webp"), os.path.join(res, "drawable", "ic_launcher_mono.xml"),
            os.path.join(res, "drawable-anydpi-v26", "ic_launcher.xml")]
    bad = [os.path.relpath(p, ROOT) for p in need if not os.path.exists(p)]
    xml = os.path.join(res, "drawable-anydpi-v26", "ic_launcher.xml")
    if os.path.exists(xml) and "<monochrome" not in open(xml, encoding="utf-8").read():
        bad.append(os.path.relpath(xml, ROOT) + " has no <monochrome> layer")
    return bad


def main(argv):
    check = "--check" in argv
    problems = []
    for app in APPS:
        if not os.path.exists(src(app)):
            problems.append(app + ": no launcher art at " + os.path.relpath(src(app), ROOT)); continue
        problems += [app + ": " + p for p in layers(app)]
        want = mark(app)
        if check:
            if not os.path.exists(out(app)):
                problems.append(app + ": " + os.path.relpath(out(app), ROOT) + " is missing (python3 tools/gen/art.py)"); continue
            have = Image.open(out(app)).convert("RGBA")
            if differs(have, want):
                problems.append(app + ": " + os.path.relpath(out(app), ROOT) + " is not what its launcher art makes (python3 tools/gen/art.py)")
        else:
            with open(out(app), "wb") as f:
                f.write(encode(want))
    for p in problems:
        print("ART " + p)
    print("art ok" if not problems else "art: %d problem(s)" % len(problems))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
