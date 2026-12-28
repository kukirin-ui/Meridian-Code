#!/usr/bin/env python3
"""Fetch the Maven jars and native libraries a Meridian app's stations name, check the pinned sha256, and lay them out
for tools/build/build-app.sh. Nothing here is committed.

    python3 tools/build/android_deps.py <start station> <out dir> <app>

Writes under <out dir>:
    javac/   jars and classes.jar files for javac's classpath
    dex/     the same, minus compile-only jars (dex: false)
    lib/arm64-v8a/   .so files that go in the APK
Prints one line per thing it fetched.
"""
import hashlib, io, json, os, re, shutil, sys, tarfile, urllib.parse, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools", "build"))
import chat_sources

PIN = json.load(open(os.path.join(ROOT, "tools", "build", "natives.json")))
CACHE = os.environ.get("MERIDIAN_CACHE", os.path.join(os.path.expanduser("~"), ".cache", "meridian"))

def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()

def fetch(url, digest, name):
    dest = os.path.join(CACHE, "dl", digest)
    if not (os.path.isfile(dest) and sha256(dest) == digest):
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        tmp = dest + ".part"
        urllib.request.urlretrieve(url, tmp)
        got = sha256(tmp)
        if got != digest:
            os.remove(tmp)
            sys.exit("sha256 mismatch for %s\n  pinned %s\n  got    %s" % (name, digest, got))
        os.replace(tmp, dest)
    return dest

def maven_coords(stations):
    out = []
    for st in stations:
        m = chat_sources.meta(st)
        android = m.get("android") or {}
        for c in (android.get("maven") or m.get("android.maven") or []):
            if c not in out: out.append(c)
    return out

def resolve(coord, seen):
    spec = PIN["maven"].get(coord)
    if spec is None: sys.exit("no pin in tools/build/natives.json for %s" % coord)
    if coord in seen: return []
    seen.add(coord)
    if "use" in spec:
        uses = spec["use"]
        uses = [uses] if isinstance(uses, str) else uses
        got = []
        for u in uses: got += resolve(u, seen)
        return got
    return [(coord, spec)]

def classes_from(path, dest_dir, coord, kind):
    """Copy a jar of .class files into dest_dir. None when the artifact has no classes (a Kotlin metadata shell, a prefab).
    kind is '.jar' or '.aar' from the pinned URL: the cache file has no extension."""
    out = os.path.join(dest_dir, coord.replace(":", "_") + ".jar")
    if kind == ".jar":
        with zipfile.ZipFile(path) as z:
            if not any(n.endswith(".class") for n in z.namelist()): return None
        shutil.copyfile(path, out)
        return out
    with zipfile.ZipFile(path) as z:
        if "classes.jar" not in z.namelist(): return None
        raw = z.read("classes.jar")
    if not any(n.endswith(".class") for n in zipfile.ZipFile(io.BytesIO(raw)).namelist()): return None
    open(out, "wb").write(raw)
    return out

def so_from_aar(path, libdir):
    n = 0
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            base = name.split("/")[-1]
            if name.endswith(".so") and "/arm64-v8a/" in name and base:
                open(os.path.join(libdir, base), "wb").write(z.read(name))
                n += 1
    return n

def termux():
    """the phone's own toolchain (MERIDIAN_TOOLCHAIN=termux, tools/build/phone-kit.sh): Termux's clang and cargo build
    for Android directly; no NDK"""
    return os.environ.get("MERIDIAN_TOOLCHAIN") == "termux"

def native_tools():
    """None when the native libraries can be built here (the NDK, or Termux's toolchain), else what is missing"""
    return None if (termux() or os.environ.get("ANDROID_NDK")) else "ANDROID_NDK (the NDK), or MERIDIAN_TOOLCHAIN=termux on the phone"

def cxx_runtime(libdir):
    """Termux has the NDK's libc++ only as libc++_shared.so: the C++ libraries built with it need it in the APK
    (the NDK's builds link it statically and need none)"""
    if not termux():
        return
    src = os.path.join(os.environ.get("PREFIX", "/data/data/com.termux/files/usr"), "lib", "libc++_shared.so")
    if not os.path.isfile(src):
        sys.exit("libc++_shared.so is missing from Termux (pkg install libc++)")
    shutil.copyfile(src, os.path.join(libdir, "libc++_shared.so"))
    print("native libc++_shared.so (Termux's, from the NDK)")

def rust_core(app, stations, out, libdir):
    """the Rust core (kernel/rust's RustCore): every app whose stations include kernel/rust carries it, never skipped;
    native/build.sh builds it with cargo-ndk (its contract: <out>/<abi>/libmeridian_jni.so)"""
    rc = PIN["rust-core"]
    if rc["station"] not in stations:
        return
    if termux():
        missing = [] if shutil.which("cargo") else ["cargo (pkg install rust)"]
    else:
        missing = [t for t, ok in (("ANDROID_NDK (the NDK)", os.environ.get("ANDROID_NDK")),
                                   ("cargo-ndk (sh tools/build/rust-toolchain.sh)", shutil.which("cargo-ndk"))) if not ok]
    if missing:
        sys.exit("%s needs %s from %s: set or install %s" % (app, rc["lib"], rc["station"], " and ".join(missing)))
    import subprocess
    built = os.path.join(out, "rust-build")
    subprocess.check_call(["sh", os.path.join(ROOT, rc["script"]), built, "arm64-v8a"])
    # Core alone talks to Termux, so only Core carries the programs that run there: the open line's other end (native/wire), the project reader (native/scan), the editor (native/edit) and the search server (native/search)
    for lib in [rc["lib"]] + ([rc["wire"], rc["scan"], rc["edit"], rc["search"]] if app == "core" else []):
        shutil.copyfile(os.path.join(built, "arm64-v8a", lib), os.path.join(libdir, lib))
        print("native %s" % lib)



def pin_maven(coord, url):
    """Download a Maven artifact, calculate its digest, and add its immutable pin."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.+-]+", coord):
        sys.exit("invalid Maven coordinate: " + coord)
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password:
        sys.exit("refusing non-HTTPS or invalid URL: " + url)
    if parsed.fragment:
        sys.exit("URL must not contain a fragment: " + url)
    h = hashlib.sha256()
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Meridian-android-deps/1"})
        with urllib.request.urlopen(request, timeout=60) as response:
            if response.status != 200:
                sys.exit("download failed for %s: HTTP %s" % (coord, response.status))
            while True:
                block = response.read(1 << 20)
                if not block:
                    break
                h.update(block)
    except Exception as exc:
        sys.exit("could not download %s: %s" % (coord, exc))
    digest = h.hexdigest()
    existing = PIN["maven"].get(coord)
    if existing is not None and existing.get("sha256") != digest:
        sys.exit("refusing to replace existing pin for %s\\n  pinned %s\\n  got    %s" %
                 (coord, existing.get("sha256", "(missing)"), digest))
    PIN["maven"][coord] = {"url": url, "sha256": digest}
    path = os.path.join(ROOT, "tools", "build", "natives.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(PIN, f, indent=2, ensure_ascii=False)
        f.write("\\n")
    print("%s %s" % (coord, digest))


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "--pin":
        pin_maven(sys.argv[2], sys.argv[3])
        return
    if len(sys.argv) != 4: sys.exit("usage: android_deps.py <start station> <out dir> <app>")
    start, out, app = sys.argv[1:]
    stations = chat_sources.closure(start)
    os.makedirs(os.path.join(out, "javac"), exist_ok=True)
    os.makedirs(os.path.join(out, "dex"), exist_ok=True)
    libdir = os.path.join(out, "lib", "arm64-v8a")
    os.makedirs(libdir, exist_ok=True)
    seen = set()
    for coord in maven_coords(stations):
        for name, spec in resolve(coord, seen):
            path = fetch(spec["url"], spec["sha256"], name)
            kind = ".aar" if spec["url"].endswith(".aar") else ".jar"
            jar = classes_from(path, os.path.join(out, "javac"), name, kind)
            if jar:
                if spec.get("dex", True): shutil.copyfile(jar, os.path.join(out, "dex", os.path.basename(jar)))
                print("maven %s" % name)
            else:
                print("maven %s (no classes)" % name)
            if kind == ".aar" and spec.get("dex", True):   # a compile-only library ships nothing: not its classes, not its .so
                n = so_from_aar(path, libdir)
                if n: print("jni %s (%d arm64 .so)" % (name, n))
    sh = PIN["sherpa-onnx"]
    if sh["station"] in stations:
        blob = fetch(sh["url"], sh["sha256"], "sherpa-onnx")
        with tarfile.open(blob, "r:bz2") as tf:
            for lib, inner in sh["libs"].items():
                member = None
                for m in tf.getmembers():
                    if m.name.endswith(inner) or m.name.replace("\\", "/").endswith("/" + inner):
                        member = m; break
                    if m.name.lstrip("./") == inner: member = m; break
                if member is None: sys.exit("sherpa archive has no %s" % inner)
                src = tf.extractfile(member)
                open(os.path.join(libdir, lib), "wb").write(src.read())
                print("native %s" % lib)
    # the Translator's engine: Core runs the Translator, so only Core carries it, with or without the NDK set here (the
    # same APK locally and in CI); another app that compiles lang/translate's Java says it has no engine (Bergamot.ready)
    lang = PIN["lang"]
    if lang["station"] in stations and app == "core":
        if native_tools():
            sys.exit("core needs libmeridian_lang.so: set %s so %s can build it" % (native_tools(), lang["script"]))
        import subprocess
        prebuilt = os.environ.get("MERIDIAN_LANG_PREBUILT")
        if prebuilt:
            if not os.path.isfile(prebuilt) or os.path.getsize(prebuilt) == 0:
                sys.exit("invalid prebuilt Translator library: " + prebuilt)
            shutil.copyfile(prebuilt, os.path.join(libdir, lang["lib"]))
            print("native %s (reused verified prebuilt)" % lang["lib"])
        else:
            built = os.path.join(out, "lang-build")
            subprocess.check_call(["sh", os.path.join(ROOT, lang["script"]), built, "android"])
            shutil.copyfile(os.path.join(built, lang["lib"]), os.path.join(libdir, lang["lib"]))
            print("native %s" % lang["lib"])
    elif lang["station"] in stations:
        print("note: %s is only in Core's APK (Core runs the Translator)" % lang["lib"])
    sp = PIN.get("spake2")
    if sp and sp["station"] in stations:
        if app == "core" and native_tools():
            sys.exit("core needs %s: set %s so %s can build it" % (sp["lib"], native_tools(), sp["script"]))
        if not native_tools():
            import subprocess
            built = os.path.join(out, "spake2-build")
            subprocess.check_call(["sh", os.path.join(ROOT, sp["script"]), built])
            shutil.copyfile(os.path.join(built, sp["lib"]), os.path.join(libdir, sp["lib"]))
            print("native %s" % sp["lib"])
        else:
            print("note: %s is in this app but ANDROID_NDK is not set, so %s is not in the APK" % (sp["station"], sp["lib"]))
    rust_core(app, stations, out, libdir)
    if any(os.path.isfile(os.path.join(libdir, n)) for n in ("libmeridian_lang.so", "libmeridian_spake2.so")):
        cxx_runtime(libdir)
    if app == "core":
        need = ["libmeridian_lang.so", "libmeridian_spake2.so", "libmeridian_jni.so", "libmeridian_wire.so", "libmeridian_scan.so", "libmeridian_edit.so", "libmeridian_search.so", "libsherpa-onnx-jni.so", "libonnxruntime.so"]
        missing = [n for n in need if not os.path.isfile(os.path.join(libdir, n))]
        if missing: sys.exit("core APK is missing " + ", ".join(missing))

if __name__ == "__main__":
    main()
