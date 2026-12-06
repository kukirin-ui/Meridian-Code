// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 95-96 (all)
  /* ---------------------------------------------------------------- state */
  function all() { var o = []; CATS.forEach(function (c) { c.items.forEach(function (it) { o.push(it); }); }); return o; }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 97-102 (cfg)
  function cfg() {
    if (!X.build || typeof X.build !== "object") X.build = {};
    var b = X.build; all().forEach(function (it) { if (b[it.k] === undefined) b[it.k] = Array.isArray(it.def) ? it.def.slice() : it.def; });
    if (!b.driver) b.driver = "system"; if (!b.env || typeof b.env !== "object") b.env = {};
    return b;
  }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 107-121 (problems)
  /* what is wrong with a configuration, before anything runs */
  function problems(b) {
    var p = [];
    if (!/^https:\/\/[\w.-]+\/[\w.\/-]+$/.test(b.repo)) p.push("The repository must be an https git address.");
    if (!/^[\w.\/-]{1,80}$/.test(b.ref)) p.push("The branch, tag or commit has characters git does not use.");
    if (!/^~?[\w.\/-]{1,120}$/.test(b.dir)) p.push("The folder has characters that are not allowed.");
    if (b.jobs && !/^\d{1,2}$/.test(b.jobs)) p.push("Jobs must be a number.");
    if (b.cflags && !SAFE.test(b.cflags.replace(/ /g, ""))) p.push("Extra flags may use letters, digits and = + - . , / only.");
    if (b.allvar && !b.dl) p.push("All CPU variants needs Backends as loadable modules.");
    if (b.dl && !b.shared) p.push("Loadable backends need shared libraries.");
    if (b.allvar && b.arch) p.push("All CPU variants and an ARM architecture cannot be used together.");
    if (b.tsan && b.asan) p.push("The thread and address sanitizers cannot be used together.");
    if (!b.targets.length) p.push("Choose at least one program.");
    return p;
  }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 122-133 (packages)
  function packages(b) {
    var ps = ["git", "cmake", "clang"];
    all().forEach(function (it) {
      if (!it.p) return;
      if (Array.isArray(it.p)) { if (b[it.k]) ps = ps.concat(it.p); }
      else if (it.p[b[it.k]]) ps = ps.concat(it.p[b[it.k]]);
    });
    if (b.driver === "turnip") ps.push("mesa-vulkan-icd-freedreno");
    if (b.driver === "wrapper") ps.push("mesa-vulkan-icd-wrapper");
    if (b.driver === "radv") ps.push("vulkan-loader-generic", "unzip");
    return ps.filter(function (x, i) { return ps.indexOf(x) === i; });
  }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 134-147 (cmakeArgs)
  function cmakeArgs(b) {
    var a = ["-G " + q(b.gen)];
    all().forEach(function (it) {
      if (!it.f) return;
      if (it.k === "glslc") { if (b.vulkan && b.glslc) a.push("-D" + it.f + "=" + it.val); return; }
      if (["adreno", "clembed", "clprof"].indexOf(it.k) >= 0 && !b.opencl) return;
      if (["vkval", "vkchk", "vkdbg", "vkmem"].indexOf(it.k) >= 0 && !b.vulkan) return;
      if (it.type === "bool") a.push("-D" + it.f + "=" + (b[it.k] ? "ON" : "OFF"));
      else if (b[it.k] !== "" && b[it.k] != null) a.push("-D" + it.f + "=" + q(b[it.k]));
    });
    if (b.cflags) { a.push("-DCMAKE_C_FLAGS=" + q(b.cflags), "-DCMAKE_CXX_FLAGS=" + q(b.cflags)); }
    a.push("-DLLAMA_BUILD_TESTS=" + (b.targets.indexOf("test-backend-ops") >= 0 ? "ON" : "OFF"), "-DLLAMA_BUILD_EXAMPLES=OFF");
    return a;
  }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 176-197 (script)
  /* o (3.0.33, a port's own build, ports-page.js): o.out where the programs go (default ~/.meridian/bin), o.bdir the
     CMake folder inside the source (default build-meridian), so two presets never share one */
  function script(b, cmp, o) {
    o = o || {};
    var d = home(b.dir), jobs = b.jobs || "$(nproc)", L = [], OUT = o.out || "$HOME/.meridian/bin";
    L.push("set -e", 'D="' + d + '"; O="$D/' + (o.bdir || "build-meridian") + '"', "echo STEP tools");
    L.push("for p in " + packages(b).join(" ") + '; do dpkg -s "$p" >/dev/null 2>&1 || NEED="$NEED $p"; done');
    L.push('case "$NEED" in *mesa-*) dpkg -s x11-repo >/dev/null 2>&1 || pkg install -y x11-repo;; esac');
    L.push('[ -z "$NEED" ] || echo "Installing:$NEED"', 'for p in $NEED; do pkg install -y "$p" || echo "NOTE $p is not in your repositories"; done');
    L.push("echo STEP source");
    L.push('if [ -d "$D/.git" ]; then cd "$D"; git remote set-url origin ' + q(b.repo) + '; else git clone --depth 1 ' + q(b.repo) + ' "$D"; cd "$D"; fi');
    L.push("git fetch --depth 1 origin " + q(b.ref) + " && git checkout -q FETCH_HEAD", 'echo "COMMIT $(git rev-parse --short HEAD)"');
    if (b.fresh) L.push('rm -rf "$O"');
    L.push("echo STEP configure", 'cmake -S . -B "$O" ' + cmakeArgs(b).join(" "));
    L.push("echo STEP build", 'cmake --build "$O" -j ' + jobs + " --target " + b.targets.join(" "));
    L.push("echo STEP install", "mkdir -p " + OUT,
      'for f in "$O"/bin/*; do case "$(basename "$f")" in llama-*|test-*|*.so) cp -f "$f" ' + OUT + '/;; esac; done',
      'find "$O" -name "*.so" -exec cp -f {} ' + OUT + '/ \\; 2>/dev/null || true',
      OUT + '/llama-server --version 2>&1 | head -n 3 || true');
    if (b.keep && cmp && b.targets.indexOf("llama-bench") >= 0) L = L.concat(compare(b, cmp)); else L.push("echo STEP done");
    return L.join("\n");
  }
