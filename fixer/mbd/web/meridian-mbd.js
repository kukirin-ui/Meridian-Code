/* Meridian MBD: model-based, consistency-based diagnosis for the Meridian family (Termux on an Android phone).
   It does not match error text. It reasons from a MODEL of the system and from EVIDENCE (observations).
     - Reiter 1987, "A Theory of Diagnosis from First Principles": a diagnosis is a minimal set of components whose
       abnormality is consistent with the observations = a minimal hitting set of the conflict sets (HS-tree).
     - de Kleer & Williams 1987 (GDE): the next measurement is the one that minimises the expected entropy of the
       candidate diagnoses.
   Behaviour model (deliberately simple, stated once):
     - an observation ok:false on component X is explained iff X or one of X's ancestors (dependencies, transitively) is
       abnormal -> conflict set = {X} + ancestors(X);
     - an observation ok:true on X is evidence that X and the ancestors it EXERCISES (dependency edges not marked
       exercised:false) are normal.
   Observation contract (shared):
     {source, component, kind: "diagnostic"|"crash"|"resource"|"process"|"log"|"probe"|"killed", ok, severity, file, line,
      col, code, message, evidence, ts}
     - ok:false with severity "info" or "hint" is kept for the record but is not fault evidence.
     - evidence.requires (optional array of component ids) adds extra possible explainers to that one observation.
     - message text is never used for reasoning (it only appears in explain()).
     - a later observation from the same source on the same component (and same file, if given) supersedes earlier ones
       (insertion order, not ts, decides "later" so the result is deterministic).
     - structure, not text, decides (all as data in the system description):
         an external kill (kind "killed", or code "signal:9" / "exit:137" ...) is explained only by sd.externalKill.explainers
         (resource.memory, termux.app = Android's phantom process killer);
         a "crash" or "resource" failure of a process that runs user code also implicates code.<lang>.memory, weighted
         up (locationWeight) when the observation's file is a project file;
         a server that cannot bind its port is net.port.<n> (code "in-use"); a server that is not running (clients get
         "connection refused") is proc.<server>; checks of the port and of the process split the two;
         source "android:net" (see observationsFromAndroidNet) is probe evidence: it confirms for the repair gate.
   The engine never runs commands. Probes (label CHECK) are read-only shell commands the UI shows; the user runs one and
   reports pass/fail with recordProbe(). Repairs (label REPAIR) are only offered for a component in the top diagnosis
   when that diagnosis has posterior >= repairThreshold (default 0.8).
   API:
     const s = MeridianMBD.session({sd, probes, repairs, probeTemplates, repairThreshold, maxCard, nodeBudget, locationWeight});
     s.observe(obsOrArray); s.diagnoses() -> [{abnormal:[ids], p}]; s.nextProbe() -> {probe, gain, why} | null;
     s.recordProbe(id, passed); s.repair() -> {component, steps, confidence, ...} | null; s.explain() -> text.
     MeridianMBD.hittingSets(conflicts, {maxCard, nodeBudget}) -> {sets, complete, nodes, ...}
     MeridianMBD.observationsFromAndroidNet(json) -> observations of source "android:net"
   Plain ES2017, no dependencies. Browser: window.MeridianMBD. Node: module.exports. */
(function (root) {
  "use strict";

  /* ------------------------------------------------------------------ default system description (data) */
  /* Component ids: pkg.<name> is a Termux package by its real package name (nodejs, python, openssl, libicu,
     termux-api, llama-cpp ...). pkg.npm is the one exception: the npm tool, which ships inside nodejs. Other spellings
     are accepted and normalised (see aliases / aliasTemplates): pkg.node -> pkg.nodejs, pkg.llama -> pkg.llama-cpp,
     pkg.<command> -> pkg.<package that provides it>, code.javascript.* -> code.js.* and similar. */
  var DEFAULT_SD = {
    version: 2,
    defaultPrior: 0.05,
    components: {
      "termux.app":      { p: 0.01, deps: [], label: "the Termux app itself" },
      "termux.api":      { p: 0.15, deps: ["termux.app"], label: "the Termux:API Android app" },
      "termux.storage":  { p: 0.15, deps: ["termux.app"], label: "Termux shared-storage access ($HOME/storage)" },
      "pkg.nodejs":      { p: 0.08, deps: ["termux.app"], label: "Node.js (package nodejs)" },
      "pkg.npm":         { p: 0.05, deps: ["pkg.nodejs"], label: "the npm tool (ships inside nodejs)", tool: true },
      "pkg.python":      { p: 0.08, deps: ["termux.app"], label: "Python" },
      "pkg.clang":       { p: 0.08, deps: ["termux.app"], label: "clang (C/C++ compiler)" },
      "pkg.git":         { p: 0.05, deps: ["termux.app"], label: "git" },
      "pkg.llama-cpp":   { p: 0.10, deps: ["termux.app"], label: "llama.cpp binaries (package llama-cpp)" },
      "pkg.termux-api":  { p: 0.10, deps: ["termux.app"], label: "the termux-api command-line package" },
      "project.folder":  { p: 0.10, deps: ["termux.storage"], label: "the project folder" },
      "project.runsh":   { p: 0.15, deps: ["project.folder"], label: "the project's run.sh" },
      "project.deps":    { p: 0.20, deps: ["project.folder"], label: "the project's installed dependencies" },
      /* network: the phone's active network -> IP reachability -> name resolution. The resolvers are remote (Wi-Fi
         router, carrier, Private DNS host), so no reachability also makes resolution fail; a lookup that works does not
         prove reachability (it may come from a cache), hence exercised:false on that edge. */
      "android.net":     { p: 0.05, deps: [], label: "the phone's active network (Wi-Fi, mobile data or VPN)" },
      "net.reach":       { p: 0.08, deps: ["android.net"], label: "internet reachability (IP traffic gets out)" },
      /* a lookup made inside Termux also reads Termux's own resolver config ($PREFIX/etc/resolv.conf, package resolv-conf)
         when the program does not use Android's resolver (Go programs, some static builds). Android's own measurement does
         not read that file: side "termux" edges are left out of what an Android-side observation can implicate. */
      "net.dns":         { p: 0.05, deps: [{ id: "net.reach", exercised: false }, { id: "pkg.resolv-conf", exercised: false, side: "termux" }], label: "DNS name resolution" },
      "pkg.resolv-conf": { p: 0.05, deps: ["termux.app"], label: "Termux's own resolver config (package resolv-conf, $PREFIX/etc/resolv.conf)" },
      "hw.cpu":          { p: 0.02, deps: [], label: "the CPU instruction set (features a native build expects)" },
      "engine.llama":    { p: 0.10, deps: [{ fromMap: "cmdpkg", key: "llama-cli", prefix: "pkg.", closure: "pkgdeps" }, "hw.cpu", "resource.memory"], label: "the local llama engine" },
      "resource.memory": { p: 0.10, deps: [], label: "free memory" },
      "resource.storage":{ p: 0.05, deps: [], label: "free storage" },
      "resource.thermal":{ p: 0.05, deps: [], label: "phone temperature" },
      "resource.battery":{ p: 0.03, deps: [], label: "battery / power saving" }
    },
    /* Spelling normalisation, applied to every id that enters the engine (observations, probes, repairs, deps). */
    aliases: { "pkg.node": "pkg.nodejs", "pkg.llama": "pkg.llama-cpp" },
    aliasTemplates: [
      { match: "code.{lang}.{cat}", map: { lang: "langalias" } },
      { match: "code.{lang}",       map: { lang: "langalias" } },
      { match: "pkg.{name}", map: { name: "cmdpkg" } }          /* pkg.<command> -> pkg.<package> */
    ],
    /* Components created on demand. {name} captures one or more segments (shortest match in the middle, the rest at
       the end). A dep is an id string ({var} filled in), "@map:{var}" (a map value that is a full id or list of ids),
       {id, exercised:false}, or {fromMap, key, prefix, fallback, via} (map value(s) are names; "via" maps each value
       through a second map first, e.g. a library soname to its package; "closure" adds, for each resolved name, every
       package reachable through that map, recursively, as exercised:false edges: a run that fails can be explained by any
       library package down the chain, but a run that works does not show every one of them intact). Unresolved lookups
       are dropped. */
    templates: [
      { match: "code.{lang}.import",   p: 0.25, deps: ["project.deps", "@langpkg:{lang}"], label: "imports in {lang} code" },
      { match: "code.{lang}.syntax",   p: 0.30, deps: [], label: "{lang} syntax" },
      { match: "code.{lang}.type",     p: 0.30, deps: [], label: "{lang} types" },
      { match: "code.{lang}.memory",   p: 0.15, deps: [], label: "{lang} memory safety" },
      { match: "code.{lang}.lint",     p: 0.30, deps: [], label: "{lang} lint" },
      { match: "code.{lang}.security", p: 0.10, deps: [], label: "{lang} security" },
      { match: "code.{lang}",          p: 0.15, deps: [], label: "{lang} user code" },
      { match: "app.{pkg}.crash",      p: 0.15, deps: [{ id: "resource.memory", exercised: false }], label: "app {pkg}" },
      /* a process: the command itself, the package that provides it, the libraries it links, Termux, memory */
      { match: "proc.run.sh",          p: 0.05, deps: ["project.runsh", { id: "resource.memory", exercised: false }], label: "the project's run.sh process" },
      { match: "proc.{name}.sh",       p: 0.10, deps: ["project.folder", "termux.app", { id: "resource.memory", exercised: false }], label: "script {name}.sh" },
      { match: "proc.{name}.py",       p: 0.10, deps: ["project.folder", { fromMap: "cmdpkg", key: "python", prefix: "pkg.", closure: "pkgdeps" }, { id: "resource.memory", exercised: false }], label: "Python script {name}.py" },
      { match: "proc.{name}.js",       p: 0.10, deps: ["project.folder", { fromMap: "cmdpkg", key: "node", prefix: "pkg.", closure: "pkgdeps" }, { id: "resource.memory", exercised: false }], label: "Node script {name}.js" },
      { match: "proc.{name}",          p: 0.10, deps: [
          { fromMap: "cmdpkg", key: "{name}", prefix: "pkg.", fallback: "pkg.{name}", closure: "pkgdeps" },
          "@cmdextra:{name}",
          { fromMap: "cmdlibs", key: "{name}", via: "libpkg", prefix: "pkg.", closure: "pkgdeps" },
          { fromMap: "serverport", key: "{name}", prefix: "net.port." },   /* a server needs its port free */
          "termux.app",
          { id: "resource.memory", exercised: false }], label: "process {name}" },
      /* net.port.<n> abnormal = the port is held by some other process (observed as code "in-use" when a server cannot
         bind). A server that is not running is proc.<server>, not the port. */
      { match: "net.port.{n}",         p: 0.10, deps: [], label: "port {n} (held by another process)" },
      { match: "log.{name}",           p: 0.10, deps: [], label: "log {name}" },
      /* pkg.<name> = the package is installed and its files are intact. The packages it needs at run time (map pkgdeps,
         recursively) are deps of what RUNS it (processes, the engine), see "closure" above. */
      { match: "pkg.{name}",           p: 0.05, deps: ["termux.app"], label: "package {name}" }
    ],
    maps: {
      langpkg: { js: "pkg.nodejs", ts: "pkg.nodejs", python: "pkg.python", c: "pkg.clang", cpp: "pkg.clang",
                 rust: "pkg.rust", go: "pkg.golang", java: "pkg.openjdk-17" },
      langalias: { javascript: "js", node: "js", typescript: "ts", py: "python", python3: "python", "c++": "cpp",
                   cxx: "cpp", sh: "shell", bash: "shell", zsh: "shell", golang: "go", rs: "rust" },
      /* command -> Termux package (also normalises pkg.<command> ids). Exact keys win over "prefix*" keys. */
      cmdpkg: {
        node: "nodejs", nodejs: "nodejs", npm: "npm", npx: "npm", corepack: "nodejs",
        python: "python", python3: "python", pip: "python", pip3: "python",
        clang: "clang", "clang++": "clang", gcc: "clang", "g++": "clang", cc: "clang", "c++": "clang", ld: "binutils",
        make: "make", cmake: "cmake", git: "git", curl: "curl", wget: "wget", ssh: "openssh", scp: "openssh",
        "llama-cli": "llama-cpp", "llama-server": "llama-cpp", "llama-bench": "llama-cpp", "llama-quantize": "llama-cpp",
        llama: "llama-cpp", "llama.cpp": "llama-cpp",
        rustc: "rust", cargo: "rust", go: "golang", java: "openjdk-17", javac: "openjdk-17",
        apt: "apt", "apt-get": "apt", pkg: "termux-tools", dpkg: "dpkg",
        "termux-info": "termux-tools", "termux-setup-storage": "termux-tools", "termux-open": "termux-tools",
        "termux-open-url": "termux-tools", "termux-wake-lock": "termux-tools", "termux-wake-unlock": "termux-tools",
        "termux-reload-settings": "termux-tools", "termux-change-repo": "termux-tools", "termux-fix-shebang": "termux-tools",
        "termux-tools": "termux-tools", "termux-api": "termux-api",
        "termux-*": "termux-api"
      },
      /* extra explainers of a command beyond its package (full ids) */
      cmdextra: { "termux-*": ["termux.api"], "llama-*": ["hw.cpu"], "termux-info": [], "termux-setup-storage": [], "termux-open": [],
                  "termux-open-url": [], "termux-wake-lock": [], "termux-wake-unlock": [], "termux-reload-settings": [],
                  "termux-change-repo": [], "termux-fix-shebang": [], "termux-tools": [], "termux-api": [] },
      /* shared libraries a command links (sonames, version suffix optional) */
      cmdlibs: {
        node: ["libicuuc.so", "libssl.so", "libcrypto.so", "libcares.so", "libz.so", "libsqlite3.so", "libc++_shared.so"],
        npm: ["libicuuc.so", "libssl.so", "libcrypto.so", "libcares.so", "libz.so", "libc++_shared.so"],
        npx: ["libicuuc.so", "libssl.so", "libcrypto.so", "libcares.so", "libz.so", "libc++_shared.so"],
        python: ["libpython3.so", "libssl.so", "libcrypto.so", "libffi.so", "libz.so", "libsqlite3.so", "libbz2.so"],
        python3: ["libpython3.so", "libssl.so", "libcrypto.so", "libffi.so", "libz.so", "libsqlite3.so", "libbz2.so"],
        pip: ["libpython3.so", "libssl.so", "libcrypto.so", "libffi.so", "libz.so"],
        curl: ["libcurl.so", "libssl.so", "libcrypto.so", "libz.so", "libnghttp2.so"],
        wget: ["libssl.so", "libcrypto.so", "libz.so"],
        git: ["libcurl.so", "libssl.so", "libcrypto.so", "libz.so", "libpcre2-8.so", "libiconv.so"],
        ssh: ["libcrypto.so", "libz.so"],
        clang: ["libLLVM.so", "libclang-cpp.so", "libc++_shared.so", "libz.so"],
        "llama-cli": ["libllama.so", "libggml.so", "libc++_shared.so"], "llama-server": ["libllama.so", "libggml.so", "libc++_shared.so", "libssl.so"],
        apt: ["libapt-pkg.so", "libcurl.so", "libssl.so", "libcrypto.so", "libz.so"]
      },
      /* package -> packages it depends on (a subset of the Termux dependencies: the shared libraries that matter) */
      pkgdeps: {
        nodejs: ["openssl", "libicu", "c-ares", "zlib", "libsqlite", "libc++"],
        python: ["openssl", "libffi", "zlib", "libsqlite", "libbz2"],
        curl: ["libcurl", "openssl", "libnghttp2", "zlib"], libcurl: ["openssl", "libnghttp2", "zlib"],
        git: ["libcurl", "openssl", "pcre2", "zlib", "libiconv"], wget: ["openssl", "zlib"], openssh: ["openssl", "zlib"],
        "llama-cpp": ["libc++"], libicu: ["libc++"], clang: ["libllvm", "libc++"], libllvm: ["libc++", "zlib", "libxml2", "ncurses"],
        apt: ["libcurl", "openssl", "zlib"]
      },
      /* SIGILL: a program -> the build that would explain it (else its package) */
      sigillbuild: { "llama-*": "engine.llama", "llama.cpp": "engine.llama" },
      /* servers: command -> the TCP port it listens on by default */
      serverport: { "llama-server": "8080" },
      /* file extension -> code.<lang> (lang of a project file named by an observation) */
      extlang: { py: "python", js: "js", mjs: "js", cjs: "js", ts: "ts", c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp",
                 hpp: "cpp", rs: "rust", go: "go", java: "java", kt: "java", sh: "shell" },
      /* interpreters: a process of these runs user code in that language */
      interplang: { python: "python", python3: "python", "python3.*": "python", node: "js", nodejs: "js", bash: "shell",
                    sh: "shell", java: "java" },
      /* soname (without .so and version) -> Termux package */
      libpkg: {
        libssl: "openssl", libcrypto: "openssl", libicuuc: "libicu", libicui18n: "libicu", libicudata: "libicu",
        libcares: "c-ares", libz: "zlib", libsqlite3: "libsqlite", "libc++_shared": "libc++", libcurl: "libcurl",
        libnghttp2: "libnghttp2", libffi: "libffi", libbz2: "libbz2", libpython3: "python", libpcre2: "pcre2",
        "libpcre2-8": "pcre2", libiconv: "libiconv", libLLVM: "libllvm", "libclang-cpp": "libllvm", libllama: "llama-cpp",
        libggml: "llama-cpp", "libggml-base": "llama-cpp", "libapt-pkg": "apt", libuv: "libuv", libxml2: "libxml2",
        libandroid_support: "libandroid-support", libreadline: "readline", libncursesw: "ncurses", liblzma: "liblzma"
      }
    },
    /* An external kill (SIGKILL; shells report exit 137) is not explained by the process or its packages but only by
       what kills processes from outside: low memory (Android low-memory killer) or Android killing Termux's processes
       (the phantom process killer, modelled as termux.app). The free-memory check separates the two. */
    externalKill: { kinds: ["killed"], codes: ["signal:9", "sig:9", "sigkill", "signal:sigkill", "exit:137"],
                    explainers: ["resource.memory", "termux.app"] },
    /* An illegal instruction (SIGILL) means the binary holds instructions this CPU does not run: it is explained by how the
       binary was BUILT, not by the running process: the package that ships it, or a build the user made (map sigillbuild:
       llama-* -> engine.llama), or the project's launcher when the program was started from it (see launcher). */
    illegalInstruction: { codes: ["sigill", "signal:4", "sig:4", "signal:sigill", "exit:132"], buildMap: "sigillbuild" },
    /* A failure reported at a line of the project's launcher script (the observation's file is such a script) can be caused
       by that script: the flags it builds with, what it starts, what it kills. project.runsh is added as an explainer. */
    launcher: { files: ["run.sh", "start.sh", "build.sh", "launch.sh", "serve.sh", "dev.sh"], component: "project.runsh" },
    /* Where the project sits: a failure of a component the project folder depends on (shared storage ...) on a file inside
       the project can also be explained by the project's location (project.folder). */
    projectPlace: "project.folder",
    /* sources that measure from Android's side (they never go through Termux's own files: side "termux" edges skipped) */
    androidSources: ["android:net"],
    /* A crash or out-of-memory of a process that runs user code can be the code's own memory use or safety
       (code.<lang>.memory). When the observation names a project file, that is likelier: the diagnosis weight of
       code.<lang>.memory is multiplied by locationWeight (a likelihood ratio P(location in project | code at fault) /
       P(location in project | runtime at fault)). Paths containing a runtimePaths part are not project files. */
    userCodeKinds: ["crash", "resource"],
    locationWeight: 8,
    runtimePaths: ["/usr/lib/", "/files/usr/", "site-packages/", "dist-packages/", "node_modules/", "node:", "<"],
    /* A runtime exception confirmed by structured diagnostic data (code or evidence.exception/errorType, never message
       text) in a project file at a valid traceback line implicates code.<lang> with the same locationWeight used for
       confirmed crash locations. */
    userCodeExceptions: { codes: ["nameerror", "exception:nameerror", "py:nameerror", "error:nameerror"] },
    systemPaths: ["/system/", "/apex/", "/proc/", "/vendor/", "/etc/"],
    /* observations from these sources are read-only checks (first-class probe evidence) whatever their kind says:
       Android's own network measurement, and the dependency-tree reader (dpkg -V, a linked library not on disk) */
    probeSources: ["android:net", "tree:dpkg-verify", "tree:ldpath"],
    /* Weak evidence: observations whose source starts with one of these prefixes come from reading text (the old error
       classifier, "old:<family>"), not from a tool. They never become hard conflicts and never confirm a repair. Each one
       is a noisy report with reliability weakReliability: a candidate diagnosis that explains it is weighted by r, one
       that does not by (1 - r). So text can only lean the ranking and suggest which check to run; it never decides. */
    weakSources: ["old:", "learned:"],
    weakReliability: 0.7
  };

  /* ------------------------------------------------------------------ default probe catalogue (CHECK, read-only) */
  /* Package checks are integrity checks (installed + files unchanged), not runs: re-running the failing command adds
     nothing, and a package check passes when only a library it needs is broken, which is what lets probes split a
     command from its libraries.
     scope (what a failed check implicates; a passed check always clears what it exercises):
       default      the tested components and all their ancestors;
       "exercised"  only what the check exercises (exercised edges): used by integrity checks, which do not load libraries;
       exact:true   only the tested components. */
  /* A check has three answers: exit 0 it holds, another exit it does not, and 77 (as 124, 126 and 127) it could not be measured: a tool that is
     not there, a permission Android refuses. That last one is never evidence (Diagnose records nothing for it). */
  var DEFAULT_PROBES = [
    { id: "check.termux.app", label: "CHECK", tests: ["termux.app"], cost: 1,
      title: "Termux prefix is in place", command: "test -n \"$PREFIX\" && test -d \"$PREFIX/bin\"" },
    { id: "check.termux.info", label: "CHECK", tests: ["termux.app"], cost: 1,
      title: "termux-info is present", command: "command -v termux-info >/dev/null" },
    { id: "check.termux.api", label: "CHECK", tests: ["termux.api", "pkg.termux-api"], cost: 2,
      title: "Termux:API answers", command: "command -v termux-battery-status >/dev/null && timeout 8 termux-battery-status >/dev/null" },
    { id: "check.termux.storage", label: "CHECK", tests: ["termux.storage"], cost: 1,
      title: "shared storage is linked", command: "test -d \"$HOME/storage/shared\" && ls \"$HOME/storage/shared\" >/dev/null" },
    { id: "check.pkg.node", label: "CHECK", tests: ["pkg.nodejs"], cost: 1,
      scope: "exercised", title: "package nodejs is installed and intact", command: "dpkg -s nodejs 2>/dev/null | grep -q '^Status: install ok installed' && test -z \"$(dpkg -V nodejs 2>/dev/null)\"" },
    { id: "check.pkg.npm", label: "CHECK", tests: ["pkg.npm"], cost: 1, scope: "exercised",
      title: "the npm tool is on PATH", command: "command -v npm >/dev/null && test -f \"$PREFIX/lib/node_modules/npm/package.json\"" },
    { id: "check.pkg.llama", label: "CHECK", tests: ["pkg.llama-cpp"], cost: 1, scope: "exercised",
      title: "llama.cpp binaries are on PATH", command: "command -v llama-cli >/dev/null || command -v llama-server >/dev/null" },
    { id: "check.project.folder", label: "CHECK", tests: ["project.folder"], cost: 1,
      title: "project folder is readable", command: "test -d \"${MERIDIAN_PROJECT:-$PWD}\" && test -r \"${MERIDIAN_PROJECT:-$PWD}\"" },
    { id: "check.project.runsh", label: "CHECK", tests: ["project.runsh"], cost: 1,
      title: "run.sh exists and is executable", command: "cd \"${MERIDIAN_PROJECT:-$PWD}\" && test -x run.sh" },
    { id: "check.project.deps.npm", label: "CHECK", tests: ["project.deps", "pkg.npm"], cost: 3,
      title: "npm sees all declared dependencies", command: "cd \"${MERIDIAN_PROJECT:-$PWD}\" && npm ls --depth=0 >/dev/null 2>&1" },
    /* network: a lookup (needs a reachable resolver), a TCP connect to a literal IP (no DNS involved), the route table */
    { id: "check.net.dns", label: "CHECK", tests: ["net.dns"], cost: 2,
      title: "a host name resolves",
      command: "getent hosts github.com >/dev/null 2>&1 && exit 0; if ! command -v ping >/dev/null; then command -v getent >/dev/null && exit 1; exit 77; fi; e=$(ping -c1 -W3 github.com 2>&1); [ $? -le 1 ] && exit 0; printf '%s' \"$e\" | grep -qiE 'unknown host|not known|no address|name resolution|bad address' && exit 1; exit 77" },
    { id: "check.net.host", label: "CHECK", tests: ["net.dns", "net.reach"], cost: 2,
      title: "a host name resolves and answers", command: "ping -c1 -W3 github.com >/dev/null 2>&1" },
    { id: "check.net.ip", label: "CHECK", tests: ["net.reach"], cost: 1,
      title: "a TCP connection to a literal IP works (no DNS needed)", command: "timeout 3 bash -c '</dev/tcp/1.1.1.1/443' 2>/dev/null || exit 1" },
    { id: "check.android.net", label: "CHECK", tests: ["android.net"], cost: 2,
      title: "Android has a network with a default route (Wi-Fi, mobile data or VPN)",
      command: "command -v ip >/dev/null || exit 77; r=$(ip route show table all 2>&1); printf '%s\\n' \"$r\" | grep -q '^default ' && exit 0; [ -n \"$r\" ] || exit 77; printf '%s' \"$r\" | grep -qiE 'denied|not permitted|cannot|not found' && exit 77; exit 1" },
    { id: "check.hw.cpu", label: "CHECK", tests: ["hw.cpu"], exact: true, cost: 1,
      title: "the CPU reports the dot-product (ARMv8.2 asimddp) or AVX2 feature common llama.cpp builds use",
      command: "grep -qwE 'asimddp|avx2' /proc/cpuinfo" },
    /* reads /proc/meminfo only: splits low memory from a process's own memory use or from Android killing Termux */
    { id: "check.resource.memory", label: "CHECK", tests: ["resource.memory"], cost: 1,
      title: "at least 512 MB memory available", command: "awk '/MemAvailable/{exit !($2>524288)}' /proc/meminfo" },
    { id: "check.resource.storage", label: "CHECK", tests: ["resource.storage"], cost: 1,
      title: "at least 1 GB free in $HOME", command: "a=$(df -Pk \"$HOME\" 2>/dev/null | awk 'NR==2{print $4}'); [ -n \"$a\" ] || exit 77; [ \"$a\" -gt 1048576 ]" },
    { id: "check.pkg.resolv-conf", label: "CHECK", tests: ["pkg.resolv-conf"], exact: true, cost: 1,
      title: "Termux's own resolver config has a nameserver", command: "grep -qE '^[[:space:]]*nameserver[[:space:]]+[0-9a-fA-F:.]+' \"$PREFIX/etc/resolv.conf\"" },
    { id: "check.engine.llama", label: "CHECK", tests: ["engine.llama"], cost: 2,
      title: "local llama server answers /health", command: "curl -sf --max-time 3 http://127.0.0.1:8080/health >/dev/null" }
  ];

  /* Probe templates: instantiated for every matching component in the model that no catalogue probe already tests
     on its own. {name} is the Termux package name. */
  var DEFAULT_PROBE_TEMPLATES = [
    { match: "pkg.{name}", id: "check.pkg.{name}", label: "CHECK", tests: ["pkg.{name}"], cost: 1, skipTools: true, scope: "exercised",
      title: "package {name} is installed and intact",
      command: "dpkg -s {name} 2>/dev/null | grep -q '^Status: install ok installed' && test -z \"$(dpkg -V {name} 2>/dev/null)\"" },
    /* a port: passes when nothing listens on it (run it while the expected server is stopped) */
    { match: "net.port.{n}", id: "check.net.port.{n}", label: "CHECK", tests: ["net.port.{n}"], cost: 1, exact: true,
      title: "nothing is listening on port {n}", command: "! timeout 2 bash -c '</dev/tcp/127.0.0.1/{n}' 2>/dev/null" },
    /* a known server (in map serverport): is the process running? */
    { match: "proc.{name}", when: { map: "serverport", key: "{name}" }, id: "check.proc.{name}.running", label: "CHECK",
      tests: ["proc.{name}"], cost: 1, title: "{name} is running", command: "pgrep -x {name} >/dev/null" }
  ];

  /* ------------------------------------------------------------------ default repair catalogue (REPAIR) */
  var DEFAULT_REPAIRS = [
    { component: "termux.app", label: "REPAIR", risk: "high", steps: [
      { text: "If Termux processes are killed (signal 9) while memory is free, Android is killing them (phantom process killer, Android 12+): on Android 14+ turn on Developer options > Disable child process restrictions; on Android 12-13 raise the limit over adb (device_config put activity_manager max_phantom_processes 2147483647). Also turn off battery optimisation for Termux." },
      { text: "If Termux itself is broken, back up $HOME first, then reinstall Termux from the same source you installed it from (F-Droid or GitHub)." }] },
    { component: "termux.api", label: "REPAIR", risk: "low", steps: [
      { text: "Install the Termux:API app from the same source as Termux." },
      { text: "Install the command-line side.", command: "pkg install termux-api" }] },
    { component: "termux.storage", label: "REPAIR", risk: "low", steps: [
      { text: "Grant Termux storage access (Android shows a permission dialog).", command: "termux-setup-storage" }] },
    { component: "pkg.nodejs", label: "REPAIR", risk: "low", steps: [
      { text: "Install Node.js.", command: "pkg install nodejs" }] },
    { component: "pkg.npm", label: "REPAIR", risk: "low", steps: [
      { text: "npm ships with the nodejs package; reinstall it.", command: "pkg reinstall nodejs" }] },
    { component: "pkg.python", label: "REPAIR", risk: "low", steps: [{ text: "Install Python.", command: "pkg install python" }] },
    { component: "pkg.clang", label: "REPAIR", risk: "low", steps: [{ text: "Install clang.", command: "pkg install clang" }] },
    { component: "pkg.git", label: "REPAIR", risk: "low", steps: [{ text: "Install git.", command: "pkg install git" }] },
    { component: "pkg.llama-cpp", label: "REPAIR", risk: "low", steps: [{ text: "Install llama.cpp.", command: "pkg install llama-cpp" }] },
    { component: "pkg.resolv-conf", label: "REPAIR", risk: "low", steps: [
      { text: "Termux's own resolver config ($PREFIX/etc/resolv.conf) has no working nameserver. Put the package's original file back (your edited copy is kept as resolv.conf.dpkg-old).", command: "pkg reinstall resolv-conf -o Dpkg::Options::=--force-confnew" }] },
    { match: "pkg.{name}", label: "REPAIR", risk: "low", steps: [
      { text: "Install the package if it is missing.", command: "pkg install {name}" },
      { text: "If it is installed but broken (files changed or a library at the wrong version after a partial upgrade), reinstall it.", command: "pkg reinstall {name}" },
      { text: "If a library version still does not match, bring all packages to the same version.", command: "pkg upgrade" }] },
    { component: "project.folder", label: "REPAIR", risk: "low", steps: [
      { text: "Open the right project folder (cd into it) or set MERIDIAN_PROJECT to its path." }] },
    { component: "project.runsh", label: "REPAIR", risk: "low", steps: [
      { text: "Make run.sh executable.", command: "chmod +x run.sh" }] },
    { component: "project.deps", label: "REPAIR", risk: "medium", steps: [
      { text: "Install the project's dependencies in the project folder (Node).", command: "npm install" },
      { text: "Or, for a Python project.", command: "pip install -r requirements.txt" }] },
    { component: "net.dns", label: "REPAIR", risk: "low", steps: [
      { text: "Name resolution fails while IP traffic works. In Android Settings check Private DNS (set Automatic or Off) and any VPN or ad blocker." }] },
    { component: "net.reach", label: "REPAIR", risk: "low", steps: [
      { text: "The phone has a network but traffic does not get out. Check data saver and background-data limits for Termux, a VPN or firewall app, and a Wi-Fi login page (captive portal)." }] },
    { component: "android.net", label: "REPAIR", risk: "low", steps: [
      { text: "The phone has no active network. Turn off airplane mode and turn on Wi-Fi or mobile data." }] },
    { component: "hw.cpu", label: "REPAIR", risk: "medium", steps: [
      { text: "The llama.cpp build uses CPU instructions this phone does not have. Build llama.cpp on the phone for this CPU (cmake with -DGGML_NATIVE=ON) or use a build for a generic armv8-a target." }] },
    { match: "net.port.{n}", label: "REPAIR", risk: "low", steps: [
      { text: "Another process holds port {n}. Stop the earlier instance of the server (it may still run in another Termux session), or start the server on a different port." }] },
    { component: "engine.llama", label: "REPAIR", risk: "low", steps: [
      { text: "Start the llama server again, with a smaller model or context if memory is short." }] },
    { component: "resource.memory", label: "REPAIR", risk: "low", steps: [
      { text: "Free memory: close other apps, or use a smaller model or smaller context (-c)." }] },
    { component: "resource.storage", label: "REPAIR", risk: "low", steps: [
      { text: "Free storage. Clear the package cache.", command: "pkg clean" }] },
    { component: "resource.thermal", label: "REPAIR", risk: "low", steps: [
      { text: "Let the phone cool down; lower threads (-t) for long runs." }] },
    { component: "resource.battery", label: "REPAIR", risk: "low", steps: [
      { text: "Disable battery optimisation for Termux and hold a wake lock during long runs.", command: "termux-wake-lock" }] }
  ];

  /* ------------------------------------------------------------------ small helpers */
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function cmpStr(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function uniqSorted(arr) {
    var s = arr.slice().sort(cmpStr), out = [];
    for (var i = 0; i < s.length; i++) if (i === 0 || s[i] !== s[i - 1]) out.push(s[i]);
    return out;
  }
  function subset(a, b) { /* every element of a is in b; both sorted */
    var j = 0;
    for (var i = 0; i < a.length; i++) {
      while (j < b.length && b[j] < a[i]) j++;
      if (j >= b.length || b[j] !== a[i]) return false;
      j++;
    }
    return true;
  }
  function intersects(a, setObj) { for (var i = 0; i < a.length; i++) if (setObj[a[i]]) return true; return false; }
  function toSet(arr) { var o = Object.create(null); for (var i = 0; i < arr.length; i++) o[arr[i]] = true; return o; }
  function log2(x) { return Math.log(x) / Math.LN2; }
  function entropy(ps) {
    var t = 0, h = 0, i;
    for (i = 0; i < ps.length; i++) t += ps[i];
    if (t <= 0) return 0;
    for (i = 0; i < ps.length; i++) if (ps[i] > 0) { var q = ps[i] / t; h -= q * log2(q); }
    return h;
  }
  function fmtP(p) { return (Math.round(p * 100) / 100).toFixed(2); }
  function setKey(a) { return a.join("\u0001"); }

  /* ------------------------------------------------------------------ hitting sets (Reiter HS-tree, BFS) */
  /* Conflicts are first deduplicated and subset-minimised (a superset conflict is implied by its subset). With a minimal
     conflict collection Reiter's pruning rule can never fire, so the known flaw of pruning in the plain HS-tree
     (Greiner, Smith & Wilkerson 1989) cannot arise. Closing and node reuse (HS-DAG) are applied:
       - closing: a node whose path set H contains an already found hitting set is closed;
       - reuse:   a path set already generated elsewhere is not expanded twice (its subtree would be identical, because
                  the label of a node depends only on H).
     Breadth-first order finds diagnoses by increasing cardinality. Bounded by maxCard (path length) and nodeBudget. */
  function minimiseConflicts(conflicts) {
    var cs = [], seen = Object.create(null), i, j;
    for (i = 0; i < conflicts.length; i++) {
      var c = uniqSorted(conflicts[i]); var k = setKey(c);
      if (!seen[k]) { seen[k] = true; cs.push(c); }
    }
    cs.sort(function (a, b) { return a.length - b.length || cmpStr(setKey(a), setKey(b)); });
    var out = [];
    for (i = 0; i < cs.length; i++) {
      var dominated = false;
      for (j = 0; j < out.length; j++) if (subset(out[j], cs[i])) { dominated = true; break; }
      if (!dominated) out.push(cs[i]);
    }
    return out;
  }

  function hittingSets(conflicts, opt) {
    opt = opt || {};
    var maxCard = opt.maxCard == null ? 4 : opt.maxCard, budget = opt.nodeBudget == null ? 50000 : opt.nodeBudget;
    var C = minimiseConflicts(conflicts || []);
    var res = { sets: [], complete: true, cardLimited: false, budgetExhausted: false, nodes: 0, conflicts: C };
    if (C.some(function (c) { return c.length === 0; })) { res.empty = true; return res; } /* unexplainable */
    if (!C.length) { res.sets = [[]]; res.nodes = 1; return res; }
    var found = [], queue = [[]], qi = 0, generated = Object.create(null);
    generated[""] = true;
    while (qi < queue.length) {
      var H = queue[qi++];
      res.nodes++;
      if (res.nodes > budget) { res.budgetExhausted = true; res.complete = false; break; }
      var closed = false;
      for (var f = 0; f < found.length; f++) if (subset(found[f], H)) { closed = true; break; }
      if (closed) continue;
      var hs = toSet(H), label = null;
      for (var c = 0; c < C.length; c++) if (!intersects(C[c], hs)) { label = C[c]; break; }
      if (!label) { found.push(H); continue; }
      if (H.length >= maxCard) { res.cardLimited = true; res.complete = false; continue; }
      for (var e = 0; e < label.length; e++) {
        var H2 = H.concat([label[e]]).sort(cmpStr), k = setKey(H2);
        if (generated[k]) continue;
        generated[k] = true;
        queue.push(H2);
      }
    }
    /* safety filter: keep only minimal sets (BFS + closing already guarantees this) */
    found.sort(function (a, b) { return a.length - b.length || cmpStr(setKey(a), setKey(b)); });
    var minimal = [];
    for (var i = 0; i < found.length; i++) {
      var dom = false;
      for (var j = 0; j < minimal.length; j++) if (subset(minimal[j], found[i])) { dom = true; break; }
      if (!dom) minimal.push(found[i]);
    }
    res.sets = minimal;
    return res;
  }

  /* ------------------------------------------------------------------ system model */
  function patternRegex(match) {
    var names = [], src = "", re = /\{([a-zA-Z_]+)\}/g, last = 0, m;
    while ((m = re.exec(match))) {
      src += match.slice(last, m.index).replace(/[.*+?^$()|[\]\\]/g, "\\$&");
      names.push(m[1]);
      last = m.index + m[0].length;
      src += last === match.length ? "(.+)" : "(.+?)"; /* a middle variable may hold dots (app.com.example.crash) */
    }
    src += match.slice(last).replace(/[.*+?^$()|[\]\\]/g, "\\$&");
    return { re: new RegExp("^" + src + "$"), names: names };
  }
  /* what a component's name puts into a command: a plain package or program name, a port that exists; anything else makes no command */
  function plainVars(vars) {
    return Object.keys(vars).every(function (k) { return k === "n" ? /^[1-9]\d{0,4}$/.test(vars[k]) && Number(vars[k]) < 65536 : /^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/.test(vars[k]); });
  }
  function fill(str, vars) { return String(str).replace(/\{([a-zA-Z_]+)\}/g, function (_, n) { return vars[n] != null ? vars[n] : ""; }); }

  /* map lookup: exact key first, then the longest "prefix*" key */
  function mapLookup(map, key) {
    if (!map || key == null) return undefined;
    if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    var best = null;
    Object.keys(map).forEach(function (k) {
      if (k.charAt(k.length - 1) === "*" && key.indexOf(k.slice(0, -1)) === 0 && (!best || k.length > best.length)) best = k;
    });
    return best ? map[best] : undefined;
  }
  /* library soname -> package name: exact, then without version suffix, then without ".so" */
  function libLookup(map, soname) {
    var s = String(soname).replace(/^.*\//, ""), v = mapLookup(map, s);
    if (v === undefined) { var base = s.replace(/\.so(\.[0-9.]+)?$/, ""); v = mapLookup(map, base); }
    if (v === undefined) v = mapLookup(map, s.replace(/\.so.*$/, "").replace(/[-.][0-9.]+$/, ""));
    return v;
  }

  function Model(sd) {
    var self = this;
    this.sd = sd;
    this.comps = Object.create(null);
    this.order = [];
    this.notes = [];
    this.templates = (sd.templates || []).map(function (t) { var r = patternRegex(t.match); return { t: t, re: r.re, names: r.names }; });
    this.aliasTpl = (sd.aliasTemplates || []).map(function (t) { var r = patternRegex(t.match); return { t: t, re: r.re, names: r.names }; });
    var raw = sd.components || {}, specs = Object.create(null);
    Object.keys(raw).forEach(function (k) { specs[self.canonical(k)] = raw[k]; });
    var ids = Object.keys(specs).sort(cmpStr);
    for (var i = 0; i < ids.length; i++) this._add(ids[i], specs[ids[i]], "sd");
    for (i = 0; i < ids.length; i++) this._ensureDeps(ids[i], {});
  }
  /* one spelling per component: exact aliases, then alias templates (variables rewritten through maps) */
  Model.prototype.canonical = function (id) {
    if (typeof id !== "string") return id;
    var al = this.sd.aliases || {}, maps = this.sd.maps || {};
    for (var guard = 0; guard < 4; guard++) {
      var before = id;
      if (Object.prototype.hasOwnProperty.call(al, id)) id = al[id];
      for (var i = 0; i < this.aliasTpl.length; i++) {
        var t = this.aliasTpl[i], m = t.re.exec(id);
        if (!m) continue;
        var vars = {}, changed = false;
        t.names.forEach(function (n, k) {
          vars[n] = m[k + 1];
          var mp = t.t.map && t.t.map[n], v = mp ? mapLookup(maps[mp], vars[n]) : undefined;
          if (typeof v === "string" && v && v !== vars[n]) { vars[n] = v; changed = true; }
        });
        if (changed) id = fill(t.t.match, vars);
      }
      if (id === before) break;
    }
    return id;
  };
  Model.prototype._normDeps = function (deps, vars) {
    var out = [], maps = this.sd.maps || {}, self = this;
    var side = null;
    function push(id, ex) { if (typeof id === "string" && id) out.push(side ? { id: self.canonical(id), exercised: ex, side: side } : { id: self.canonical(id), exercised: ex }); }
    (deps || []).forEach(function (d) {
      var ex = typeof d === "string" ? true : d.exercised !== false;
      side = d && typeof d === "object" && d.side ? String(d.side) : null;
      if (d && typeof d === "object" && d.fromMap) {
        var key = fill(d.key, vars || {}), v = mapLookup(maps[d.fromMap], key), pre = d.prefix || "", names = [];
        if (v === undefined || v === null) {
          if (!d.fallback) return;
          var fb = fill(d.fallback, vars || {});
          push(fb, ex);
          if (pre && fb.indexOf(pre) === 0) names.push(fb.slice(pre.length));
        } else {
          [].concat(v).forEach(function (x) {
            if (d.via) x = libLookup(maps[d.via], x);
            if (typeof x === "string" && x) { push(pre + x, ex); names.push(x); }
          });
        }
        if (d.closure) { /* everything these names need, recursively (breadth-first, each once) */
          var cm = maps[d.closure] || {}, seen = toSet(names), q = names.slice();
          for (var qi = 0; qi < q.length; qi++) {
            [].concat(mapLookup(cm, q[qi]) || []).forEach(function (y) {
              if (typeof y === "string" && y && !seen[y]) { seen[y] = true; q.push(y); push(pre + y, false); }
            });
          }
        }
        return;
      }
      var id = fill(typeof d === "string" ? d : d.id, vars || {});
      var m = /^@([a-zA-Z_]+):(.*)$/.exec(id);
      if (m) { [].concat(mapLookup(maps[m[1]], m[2]) || []).forEach(function (x) { push(x, ex); }); return; }
      push(id, ex);
    });
    /* no self-dependency, one edge per target (exercised wins) */
    var by = Object.create(null), res = [];
    out.forEach(function (e) { if (by[e.id]) { by[e.id].exercised = by[e.id].exercised || e.exercised; if (!e.side) delete by[e.id].side; } else { by[e.id] = e; res.push(e); } });
    return res;
  };
  Model.prototype._add = function (id, spec, origin, vars) {
    var p = Number(spec.p);
    if (!(p > 0 && p < 1)) p = this.sd.defaultPrior || 0.05;
    var deps = this._normDeps(spec.deps, vars).filter(function (e) { return e.id !== id; });
    this.comps[id] = { id: id, p: p, deps: deps, label: fill(spec.label || id, vars || {}), dynamic: origin !== "sd",
                       origin: origin, tool: !!spec.tool };
    this.order.push(id);
  };
  Model.prototype._ensureDeps = function (id, guard) {
    if (guard[id]) return; guard[id] = true;
    var c = this.comps[id];
    for (var i = 0; i < c.deps.length; i++) { this.ensure(c.deps[i].id, guard); }
  };
  /* returns the component for id (canonicalised), creating it from a template or as an unknown */
  Model.prototype.ensure = function (id, guard) {
    guard = guard || {};
    id = this.canonical(id);
    if (this.comps[id]) return this.comps[id];
    var made = false;
    for (var i = 0; i < this.templates.length && !made; i++) {
      var m = this.templates[i].re.exec(id);
      if (!m) continue;
      var vars = {};
      this.templates[i].names.forEach(function (n, k) { vars[n] = m[k + 1]; });
      this._add(id, this.templates[i].t, "template", vars);
      made = true;
    }
    if (!made) {
      this._add(id, { p: this.sd.defaultPrior || 0.05, deps: [] }, "unknown");
      this.notes.push("component " + id + " is not in the model; added with default prior and no dependencies (never repaired)");
    }
    this._ensureDeps(id, guard);
    return this.comps[id];
  };
  /* all ancestors (every dependency edge): the possible explainers of a failure */
  Model.prototype.conflictScope = function (id, skipSide) {
    var out = [], seen = Object.create(null), stack = [this.canonical(id)], self = this;
    while (stack.length) {
      var x = stack.pop(); if (seen[x]) continue; seen[x] = true; out.push(x);
      var c = self.ensure(x);
      for (var i = 0; i < c.deps.length; i++) if (!skipSide || c.deps[i].side !== skipSide) stack.push(c.deps[i].id);
    }
    return uniqSorted(out);
  };
  /* X plus ancestors reached through exercised edges only: what a success shows to be working */
  Model.prototype.exercisedScope = function (id) {
    var out = [], seen = Object.create(null), stack = [this.canonical(id)], self = this;
    while (stack.length) {
      var x = stack.pop(); if (seen[x]) continue; seen[x] = true; out.push(x);
      var c = self.ensure(x);
      for (var i = 0; i < c.deps.length; i++) if (c.deps[i].exercised) stack.push(c.deps[i].id);
    }
    return uniqSorted(out);
  };
  Model.prototype.depth = function (id) { return this.conflictScope(id).length - 1; };

  /* ------------------------------------------------------------------ the real dependency tree (meridian-mbd-tree.js) */
  /* A tree read on the phone (command -> package, the libraries the binary links, library -> package, package -> the
     installed packages it depends on) replaces the hand-written maps for every program and package it names. The maps
     stay only as the fallback for what the tree does not cover. Returns a new system description. */
  function applyTree(sd, tree) {
    sd = clone(sd);
    var maps = sd.maps = sd.maps || {}, info = { read: !!(tree && tree.read), cmds: [], pkgs: 0, libs: 0, notes: [] };
    ["cmdpkg", "cmdlibs", "libpkg", "pkgdeps", "cmdextra"].forEach(function (k) { maps[k] = maps[k] || {}; });
    if (!tree || !tree.read) { sd.tree = info; return sd; }
    var NAME = /^[A-Za-z0-9._+-]{1,80}$/;
    function installed(p) { var x = tree.pkgs && tree.pkgs[p]; return !x || x.installed !== false; }
    Object.keys(tree.libs || {}).forEach(function (so) {
      var l = tree.libs[so];
      if (!l || !l.pkg || !NAME.test(l.pkg)) return;
      var base = String(so).replace(/^.*\//, "").replace(/\.so(\.[0-9.]+)?$/, "");
      maps.libpkg[so] = l.pkg; maps.libpkg[base] = l.pkg; info.libs++;
    });
    Object.keys(tree.cmds || {}).forEach(function (c) {
      var x = tree.cmds[c];
      if (!x || x.missing || !NAME.test(c)) return;
      if (x.pkg && NAME.test(x.pkg)) maps.cmdpkg[c] = x.pkg;
      /* the libraries it really links that a package owns (system libraries such as libc.so are Android's, not packages) */
      /* with neither readelf nor objdump nothing was read about its libraries: the built-in list stays. A missing library whose owner dpkg
         does not know keeps the owner the built-in map knows. */
      if (tree.linker || (x.libs || []).length) maps.cmdlibs[c] = (x.libs || []).filter(function (so) { var l = tree.libs[so]; return l && (l.pkg || l.missing && mapLookup(maps.libpkg, String(so).replace(/^.*\//, "").replace(/\.so(\.[0-9.]+)?$/, "")) != null); });
      info.cmds.push(c);
    });
    Object.keys(tree.pkgs || {}).forEach(function (p) {
      var x = tree.pkgs[p];
      if (!x || x.installed === false || !NAME.test(p)) return;
      maps.pkgdeps[p] = (x.depends || []).filter(function (d) { return NAME.test(d) && installed(d) && d !== p; });
      info.pkgs++;
    });
    info.notes = (tree.notes || []).slice();
    sd.tree = info;
    return sd;
  }

  /* ------------------------------------------------------------------ session */
  function session(cfg) {
    cfg = cfg || {};
    var sd = clone(cfg.sd || DEFAULT_SD);
    if (cfg.tree) sd = applyTree(sd, cfg.tree);
    var probes = clone(cfg.probes || DEFAULT_PROBES);
    var repairs = clone(cfg.repairs || DEFAULT_REPAIRS);
    var opt = {
      repairThreshold: cfg.repairThreshold == null ? 0.8 : cfg.repairThreshold,
      maxCard: cfg.maxCard == null ? 4 : cfg.maxCard,
      nodeBudget: cfg.nodeBudget == null ? 50000 : cfg.nodeBudget
    };
    var model = new Model(sd);
    var probeById = Object.create(null), soloTested = Object.create(null);
    function addProbe(p) {
      if (!p || !p.id || !Array.isArray(p.tests) || probeById[p.id]) return;
      p.label = "CHECK"; p.cost = p.cost > 0 ? p.cost : 1;
      p.tests = uniqSorted(p.tests.map(function (t) { return model.ensure(t).id; }));
      probeById[p.id] = p;
      if (p.tests.length === 1) soloTested[p.tests[0]] = true;
    }
    probes.forEach(addProbe);
    var probeTpl = clone(cfg.probeTemplates || DEFAULT_PROBE_TEMPLATES).filter(function (t) { return t && t.match; })
      .map(function (t) { var x = patternRegex(t.match); return { t: t, re: x.re, names: x.names }; });
    var instantiatedUpTo = 0;
    /* probe templates for components the model has gained since the last call (model.order only grows) */
    function instantiateProbes() {
      while (instantiatedUpTo < model.order.length) {
        var id = model.order[instantiatedUpTo++], c = model.comps[id];
        if (soloTested[id]) continue;
        for (var i = 0; i < probeTpl.length; i++) {
          var m = probeTpl[i].re.exec(id), t = probeTpl[i].t;
          if (!m || (t.skipTools && c.tool) || c.origin === "unknown") continue;
          var vars = {}; probeTpl[i].names.forEach(function (n, k) { vars[n] = m[k + 1]; });
          if (!plainVars(vars)) continue;
          /* when: instantiate only if the key is in a map (e.g. only known servers get a "running" check) */
          if (t.when && !Object.prototype.hasOwnProperty.call((sd.maps || {})[t.when.map] || {}, fill(t.when.key, vars))) continue;
          addProbe({ id: fill(t.id, vars), title: fill(t.title || t.id, vars), command: fill(t.command, vars), cost: t.cost,
                     exact: !!t.exact, scope: t.scope, tests: t.tests.map(function (x) { return fill(x, vars); }), templated: true });
          break;
        }
      }
    }
    var repairTpl = repairs.filter(function (r) { return r && r.match; }).map(function (r) { var x = patternRegex(r.match); return { r: r, re: x.re, names: x.names }; });

    var obs = [];          /* normalised evidence records, insertion order */
    var probeResults = Object.create(null);
    var ignored = [];
    var cache = null;

    var probeSources = toSet(sd.probeSources || []);
    var weakPrefixes = (sd.weakSources || []).map(String), weakR = Number(sd.weakReliability);
    if (!(weakR > 0.5 && weakR < 1)) weakR = 0.7;
    function isWeak(source) { return weakPrefixes.some(function (pre) { return pre && source.indexOf(pre) === 0; }); }
    var kill = sd.externalKill || {}, killKinds = toSet(kill.kinds || []), killCodes = toSet((kill.codes || []).map(function (x) { return String(x).toLowerCase(); }));
    var userCodeKinds = toSet(sd.userCodeKinds || []);
    var userCodeEx = sd.userCodeExceptions || {};
    var userCodeExCodes = toSet((userCodeEx.codes || []).map(function (x) { return String(x).toLowerCase(); }));
    var systemPaths = (sd.systemPaths || []).map(String);
    var sigill = sd.illegalInstruction || {}, sigillCodes = toSet((sigill.codes || []).map(function (x) { return String(x).toLowerCase(); }));
    var launcher = sd.launcher || {}, launcherFiles = toSet((launcher.files || []).map(String));
    var androidSources = toSet(sd.androidSources || []);
    /* a file in the user's data (an absolute path outside Termux's own prefix and Android's system folders): where a
       project can sit. Dependencies installed inside the project (node_modules ...) count: they sit where the project sits. */
    function userDataFile(f) { return typeof f === "string" && /^\//.test(f) && !/\/files\/usr\/|^\/(usr|system|apex|proc|vendor|etc)\/|(^|\/)\.\.(\/|$)/.test(f); }
    function launcherFile(f) { return typeof f === "string" && !!launcherFiles[f.replace(/^.*\//, "")]; }
    var locationWeight = cfg.locationWeight != null ? cfg.locationWeight : sd.locationWeight != null ? sd.locationWeight : 1;

    /* a file named by an observation is a project file unless its path is a runtime's own (data: sd.runtimePaths) */
    function projectFile(f) {
      if (typeof f !== "string" || !f) return false;
      return !(sd.runtimePaths || []).some(function (part) { return f.indexOf(part) >= 0; });
    }
    function validLine(line) {
      return typeof line === "number" && isFinite(line) && line >= 1 && Math.floor(line) === line;
    }
    function inProjectScope(f, ev) {
      if (!projectFile(f)) return false;
      if (/(^|\/)\.\.(\/|$)/.test(f)) return false;
      if (systemPaths.some(function (part) { return f.indexOf(part) === 0; })) return false;   /* a project may well have an etc/ or a vendor/ of its own */
      if (ev && typeof ev === "object") {
        if (ev.inProject === false) return false;
        var root = typeof ev.projectRoot === "string" ? ev.projectRoot : (typeof cfg.projectRoot === "string" ? cfg.projectRoot : "");
        if (root && /^\//.test(f)) {
          var normRoot = root.replace(/\/+$/, "");
          if (f !== normRoot && f.indexOf(normRoot + "/") !== 0) return false;
        }
      }
      return true;
    }
    function isStructuredUserCodeException(o, code) {
      if (!o || typeof o !== "object") return false;
      var ev = o.evidence && typeof o.evidence === "object" ? o.evidence : null;
      if (ev && ev.traceback === false) return false;
      var hasEx = !!userCodeExCodes[code];
      if (!hasEx && ev) {
        var exName = String(ev.exception || ev.errorType || "").toLowerCase();
        hasEx = !!userCodeExCodes[exName];
      }
      if (!hasEx || !validLine(o.line)) return false;
      return inProjectScope(o.file || "", ev);
    }
    /* the language of the user code a process runs: the named project file, else a script process (proc.x.py), else an
       interpreter process (proc.python3); null for any other process */
    function userCodeLang(comp, file) {
      if (comp.indexOf("proc.") !== 0) return null;
      var maps = sd.maps || {}, m;
      if (projectFile(file) && (m = /\.([A-Za-z0-9]+)$/.exec(file))) { var l = mapLookup(maps.extlang, m[1].toLowerCase()); if (l) return l; }
      var name = comp.slice(5);
      if ((m = /\.([A-Za-z0-9]+)$/.exec(name)) && name.indexOf(".") > 0) { var l2 = mapLookup(maps.extlang, m[1].toLowerCase()); if (l2) return l2; }
      return mapLookup(maps.interplang, name) || null;
    }

    function normalise(o, seq) {
      if (!o || typeof o !== "object") { ignored.push("an observation that is not an object"); return null; }
      if (typeof o.component !== "string" || !o.component) { ignored.push("an observation without a component"); return null; }
      if (typeof o.ok !== "boolean") { ignored.push("an observation on " + o.component + " without ok:true/false"); return null; }
      /* the phone monitor's "not checked" (no permission, no such tool) comes as ok:true: it saw nothing working */
      if (String(o.code || "").toLowerCase() === "unavailable") { ignored.push(o.component + ": not checked (" + String(o.message || "no reading").slice(0, 120) + ")"); return null; }
      var comp = model.ensure(o.component).id;
      var sev = String(o.severity || "").toLowerCase(), source = String(o.source || "?");
      var weak = isWeak(source);
      /* weak (text) evidence is never a check, whatever kind it claims */
      var kind = weak ? (String(o.kind || "") === "probe" ? "log" : String(o.kind || "")) : probeSources[source] ? "probe" : String(o.kind || "");
      var rec = { seq: seq, src: o, source: source, component: comp, kind: kind, ok: o.ok, file: o.file || "", weak: weak,
                  informational: !o.ok && (sev === "info" || sev === "hint"), superseded: false };
      var extra = o.evidence && Array.isArray(o.evidence.requires) ? o.evidence.requires.filter(function (x) { return typeof x === "string"; }) : [];
      extra = extra.map(function (x) { return model.ensure(x).id; });
      if (o.ok) rec.normal = model.exercisedScope(comp);
      else {
        var sc, code = String(o.code == null ? "" : o.code).toLowerCase();
        if (killKinds[kind] || killCodes[code]) {
          /* killed from outside: only the killers explain it, not the process or what it is built from */
          rec.externalKill = true;
          sc = [];
          (kill.explainers || []).forEach(function (x) { sc = sc.concat(model.conflictScope(x)); });
        } else if (sigillCodes[code] && comp.indexOf("proc.") === 0) {
          /* built for another CPU: the build explains it (sigillbuild map, else the package), not the process */
          rec.illegal = true;
          var pname = comp.slice(5), maps = sd.maps || {}, b = mapLookup(maps[sigill.buildMap], pname);
          sc = [];
          [].concat(b || []).forEach(function (x) { sc = sc.concat(model.conflictScope(x)); });
          if (!b) {
            var pk = mapLookup(maps.cmdpkg, pname);
            sc = sc.concat(model.conflictScope("pkg." + (typeof pk === "string" && pk ? pk : pname)));
          }
          sc = sc.filter(function (c) { return c.indexOf("resource.") !== 0; });   /* no memory is ever freed into a missing instruction */
          if (!sc.length) sc = model.conflictScope(comp);
        } else {
          sc = model.conflictScope(comp, androidSources[source] ? "termux" : null);
          if (isStructuredUserCodeException(o, code)) {
            var exLang = userCodeLang(comp, rec.file);
            if (exLang) {
              var uc = model.ensure("code." + exLang).id;
              sc = sc.concat(model.conflictScope(uc));
              rec.located = uc;
            }
          } else if (userCodeKinds[kind]) {
            var lang = userCodeLang(comp, rec.file);
            if (lang) {
              var cm = model.ensure("code." + lang + ".memory").id;
              sc = sc.concat(model.conflictScope(cm));
              if (projectFile(rec.file)) rec.located = cm;
            }
          }
        }
        /* reported at a line of the project's launcher script: the script can be the cause */
        if (launcher.component && launcherFile(rec.file)) { sc = sc.concat(model.conflictScope(launcher.component)); rec.launcher = true; }
        /* a part the project folder depends on failed on a file inside the project: where the project sits can be the cause */
        if (sd.projectPlace && userDataFile(rec.file) && !rec.externalKill) {
          var place = model.ensure(sd.projectPlace).id;
          if (comp !== place && model.conflictScope(place).indexOf(comp) >= 0) sc = sc.concat(model.conflictScope(place));
        }
        extra.forEach(function (x) { sc = sc.concat(model.conflictScope(x)); });
        rec.conflict = uniqSorted(sc);
      }
      return rec;
    }

    function observe(x) {
      var arr = Array.isArray(x) ? x : [x];
      for (var i = 0; i < arr.length; i++) {
        var rec = normalise(arr[i], obs.length);
        if (!rec) continue;
        for (var j = 0; j < obs.length; j++) {
          var q = obs[j];
          if (!q.superseded && q.source === rec.source && q.component === rec.component && (!rec.file || q.file === rec.file) && q.ok !== rec.ok)
            q.superseded = true;
        }
        obs.push(rec);
      }
      cache = null;
      return api;
    }

    /* what a check clears when it passes, and what it implicates when it fails (see the probe catalogue) */
    function probePassScope(p) {
      var n = []; p.tests.forEach(function (t) { n = n.concat(p.exact ? [t] : model.exercisedScope(t)); }); return uniqSorted(n);
    }
    function probeFailList(p) {
      var c = [];
      p.tests.forEach(function (t) { c = c.concat(p.exact ? [t] : p.scope === "exercised" ? model.exercisedScope(t) : model.conflictScope(t)); });
      return uniqSorted(c);
    }

    function recordProbe(id, passed) {
      instantiateProbes();
      var p = probeById[id];
      if (!p) throw new Error("unknown probe " + id);
      var r = { probe: p, ok: !!passed, seq: obs.length + Object.keys(probeResults).length };
      if (r.ok) r.normal = probePassScope(p);
      else r.conflict = probeFailList(p);
      probeResults[id] = r; /* re-running a probe replaces its previous result */
      cache = null;
      return api;
    }

    function compute() {
      if (cache) return cache;
      var normals = Object.create(null), normalWhy = Object.create(null), rawConflicts = [], contradictions = [];
      var live = obs.filter(function (r) { return !r.superseded; });
      var pr = Object.keys(probeResults).sort(cmpStr).map(function (k) { return probeResults[k]; });
      function addNormal(list, why) { list.forEach(function (c) { if (!normals[c]) { normals[c] = true; normalWhy[c] = why; } }); }
      live.forEach(function (r) { if (r.ok && !r.weak) addNormal(r.normal, "seen working (" + r.source + " on " + r.component + ")"); });
      pr.forEach(function (r) { if (r.ok) addNormal(r.normal, "check " + r.probe.id + " passed"); });
      live.forEach(function (r) { if (!r.ok && !r.informational && !r.weak) rawConflicts.push({ set: r.conflict, from: r.source + " reported " + r.component + " failing" }); });
      pr.forEach(function (r) { if (!r.ok) rawConflicts.push({ set: r.conflict, from: "check " + r.probe.id + " failed" }); });
      var conflicts = rawConflicts.map(function (rc) {
        var reduced = rc.set.filter(function (c) { return !normals[c]; });
        if (!reduced.length) {
          contradictions.push(rc.from + ", but every component that could explain it was seen working (" + rc.set.join(", ") +
            "): an intermittent fault or a gap in the model; this conflict is kept without the exonerations");
          reduced = rc.set;
        }
        return { set: reduced, full: rc.set, from: rc.from };
      });
      var hs = hittingSets(conflicts.map(function (c) { return c.set; }), { maxCard: opt.maxCard, nodeBudget: opt.nodeBudget });
      /* weak (text) failures: soft conflicts, reduced by what checks and tools have shown working */
      var soft = [];
      live.forEach(function (r) {
        if (r.ok || r.informational || !r.weak) return;
        var red = r.conflict.filter(function (c) { return !normals[c]; });
        if (red.length) soft.push({ set: red, from: r.source + " (text) suggests " + r.component });
      });
      /* candidates: the minimal diagnoses of the hard evidence, plus those that also explain the soft reports */
      var candSets = hs.sets.slice(), hsAll = null;
      if (soft.length) {
        hsAll = hittingSets(conflicts.map(function (c) { return c.set; }).concat(soft.map(function (c) { return c.set; })), { maxCard: opt.maxCard, nodeBudget: opt.nodeBudget });
        var have = toSet(candSets.map(setKey));
        hsAll.sets.forEach(function (x) { if (!have[setKey(x)]) { have[setKey(x)] = true; candSets.push(x); } });
      }
      /* weight = prior odds of the faulty set x likelihood ratio of located failures (see locationWeight)
                  x for each soft report: r if the set explains it, (1 - r) if not */
      var located = [];
      live.forEach(function (r) { if (!r.ok && !r.informational && !r.weak && r.located) located.push(r.located); });
      var ds = candSets.map(function (s) {
        var w = 0;   /* in logarithms: hundreds of located failures would overflow a plain product */
        for (var i = 0; i < s.length; i++) { var p = model.comps[s[i]].p; w += Math.log(p / (1 - p)); }
        for (i = 0; i < located.length; i++) if (s.indexOf(located[i]) >= 0) w += Math.log(locationWeight);
        var ss = toSet(s);
        for (i = 0; i < soft.length; i++) w += Math.log(intersects(soft[i].set, ss) ? weakR : 1 - weakR);
        return { abnormal: s.slice(), w: w };
      });
      var most = ds.reduce(function (a, d) { return Math.max(a, d.w); }, -Infinity);
      ds.forEach(function (d) { d.w = most > -Infinity ? Math.exp(d.w - most) : 0; });
      var tot = ds.reduce(function (a, d) { return a + d.w; }, 0);
      ds.forEach(function (d) { d.p = tot > 0 ? d.w / tot : 0; });
      ds.forEach(function (d) { d.k = Math.round(d.p * 1e12); });   /* equal but for the last digits is equal: the same order on every processor */
      ds.sort(function (a, b) { return b.k - a.k || a.abnormal.length - b.abnormal.length || cmpStr(setKey(a.abnormal), setKey(b.abnormal)); });
      cache = { ds: ds, conflicts: conflicts, minimal: hs.conflicts, hs: hs, normals: normals, normalWhy: normalWhy,
                contradictions: contradictions, live: live, probeList: pr, soft: soft,
                bounded: !hs.complete ? hs : hsAll && !hsAll.complete ? hsAll : null };
      return cache;
    }

    function diagnoses() {
      return compute().ds.map(function (d) { return { abnormal: d.abnormal.slice(), p: d.p }; });
    }

    function marginals(ds) {
      var m = Object.create(null);
      ds.forEach(function (d) { d.abnormal.forEach(function (c) { m[c] = (m[c] || 0) + d.p; }); });
      return m;
    }

    /* prediction used to score a check: it fails iff a diagnosis has a component the failure would implicate */
    function probeFailScope(p) { return toSet(probeFailList(p)); }

    function scoreProbes() {
      var st = compute(), ds = st.ds;
      if (ds.length < 2) return [];
      instantiateProbes();
      var H0 = entropy(ds.map(function (d) { return d.p; }));
      var ids = Object.keys(probeById).sort(cmpStr), scored = [];
      var suspected = toSet(suspects(ds));
      ids.forEach(function (id) {
        if (probeResults[id]) return;
        var p = probeById[id], scope = probeFailScope(p), fail = [], pass = [];
        /* a check can also fail because of a component that no candidate suspects (and no evidence cleared): that
           chance, from the priors, is noise that makes the check less informative */
        var okAll = 1;
        Object.keys(scope).forEach(function (c) { if (!suspected[c] && !st.normals[c]) okAll *= 1 - model.comps[c].p; });
        var noise = 1 - okAll, wf = [], wp = [], pf = 0;
        ds.forEach(function (d) {
          var hit = intersects(d.abnormal, scope), f = hit ? 1 : noise;
          (hit ? fail : pass).push(d);
          wf.push(d.p * f); wp.push(d.p * (1 - f)); pf += d.p * f;
        });
        var EH = pf * entropy(wf) + (1 - pf) * entropy(wp);
        if (Math.abs(H0 - EH) < 1e-12) EH = H0; /* float noise: no information */
        scored.push({ probe: p, expected: EH, gain: H0 - EH, pFail: pf, fail: fail, pass: pass, H0: H0, scope: Object.keys(scope).length });
      });
      /* ties: cheaper first, then the more specific check (fewer components it exercises), then id */
      scored.sort(function (a, b) {
        var d = a.expected - b.expected;
        if (Math.abs(d) > 1e-12) return d;
        return a.probe.cost - b.probe.cost || a.scope - b.scope || cmpStr(a.probe.id, b.probe.id);
      });
      return scored;
    }

    function suspects(list) {
      var s = []; list.forEach(function (d) { s = s.concat(d.abnormal); }); return uniqSorted(s);
    }

    function nextProbe() {
      var sc = scoreProbes();
      if (!sc.length || sc[0].gain <= 1e-9) return null;
      var b = sc[0], fs = suspects(b.fail), ps = suspects(b.pass);
      var why = "It separates the suspects: it should fail if " + (fs.join(" or ") || "nothing") + " is at fault and pass if the fault is " +
        (ps.join(" or ") || "elsewhere") + ". Chance it fails: " + fmtP(b.pFail) + ". Uncertainty now " + b.H0.toFixed(2) +
        " bits over " + (b.fail.length + b.pass.length) + " candidate diagnoses; expected after this check " + b.expected.toFixed(2) + " bits.";
      var p = b.probe;
      return { probe: { id: p.id, label: "CHECK", title: p.title || p.id, command: p.command, tests: p.tests.slice(), exact: !!p.exact, cost: p.cost }, gain: b.gain, why: why };
    }

    /* direct confirmation: a failed check that tests this component itself, or an ok:false probe-kind observation on it */
    function confirmedBy(id) {
      var st = compute(), out = [];
      st.probeList.forEach(function (r) { if (!r.ok && r.probe.tests.indexOf(id) >= 0) out.push("check " + r.probe.id + " failed"); });
      st.live.forEach(function (r) { if (!r.ok && r.kind === "probe" && r.component === id) out.push(r.source + " probe failed"); });
      return out;
    }

    /* the opposite: a check of this very component that passed (a program that merely ran is not one) */
    function passedBy(id) {
      var st = compute(), out = [];
      st.probeList.forEach(function (r) { if (r.ok && r.probe.tests.length === 1 && r.probe.tests[0] === id) out.push("check " + r.probe.id + " passed"); });
      st.live.forEach(function (r) { if (r.ok && !r.weak && r.kind === "probe" && r.component === id) out.push(r.source + " probe passed"); });
      return out;
    }

    function findRepair(id) {
      for (var i = 0; i < repairs.length; i++) if (repairs[i] && repairs[i].component && model.canonical(repairs[i].component) === id) return { r: repairs[i], vars: {} };
      for (i = 0; i < repairTpl.length; i++) {
        var m = repairTpl[i].re.exec(id);
        if (m) { var vars = {}; repairTpl[i].names.forEach(function (n, k) { vars[n] = m[k + 1]; }); if (plainVars(vars)) return { r: repairTpl[i].r, vars: vars }; }
      }
      return null;
    }

    function repair() {
      var ds = compute().ds;
      if (!ds.length || !ds[0].abnormal.length) return null;
      var top = ds[0];
      /* gate 1: the top diagnosis must be probable enough */
      if (top.p < opt.repairThreshold) return null;
      var m = marginals(ds);
      var comps = top.abnormal.slice().sort(function (a, b) { return model.depth(a) - model.depth(b) || cmpStr(a, b); });
      for (var i = 0; i < comps.length; i++) {
        /* gate 2: never for a component the model does not know (a model gap) */
        if (model.comps[comps[i]].origin === "unknown") continue;
        /* gate 3: a check must have directly confirmed it; a symptom alone is never enough */
        var conf = confirmedBy(comps[i]);
        if (!conf.length) continue;
        /* gate 4: another check of this very part passed: that contradiction is settled first, not repaired over */
        if (passedBy(comps[i]).length) continue;
        var f = findRepair(comps[i]);
        if (!f) continue;
        return {
          label: "REPAIR", component: comps[i], confidence: top.p, marginal: m[comps[i]], risk: f.r.risk || "unknown",
          diagnosis: top.abnormal.slice(), confirmedBy: conf,
          steps: f.r.steps.map(function (s) { var o = { text: fill(s.text, f.vars) }; if (s.command) o.command = fill(s.command, f.vars); return o; })
        };
      }
      return null;
    }

    function explain() {
      var st = compute(), L = [];
      var fails = st.live.filter(function (r) { return !r.ok && !r.informational && !r.weak; }), oks = st.live.filter(function (r) { return r.ok && !r.weak; });
      var weakFails = st.live.filter(function (r) { return !r.ok && !r.informational && r.weak; });
      var info = st.live.filter(function (r) { return r.informational; });
      L.push("Evidence: " + fails.length + " failing and " + oks.length + " passing observation(s), " + st.probeList.length + " check result(s).");
      fails.forEach(function (r) {
        var o = r.src, where = o.file ? " at " + o.file + (o.line != null ? ":" + o.line : "") : "";
        L.push("  - failing: " + r.component + " (" + r.source + where + (o.message ? ": " + String(o.message).slice(0, 120) : "") + ")");
      });
      oks.forEach(function (r) { L.push("  - working: " + r.component + " (" + r.source + ")"); });
      st.probeList.forEach(function (r) { L.push("  - check " + r.probe.id + (r.ok ? " passed" : " failed")); });
      if (info.length) L.push("  (" + info.length + " info/hint observation(s) recorded but not treated as faults)");
      if (weakFails.length) {
        L.push("Read from the error text (weak evidence: it leans the ranking and suggests checks, it never decides and never confirms a repair):");
        weakFails.forEach(function (r) { var o = r.src; L.push("  - suggests: " + r.component + " (" + r.source + (o.message ? ": " + String(o.message).slice(0, 120) : "") + ")"); });
      }
      var ti = sd.tree;
      if (ti && ti.read) L.push("Dependency tree: read on this phone (dpkg, " + (ti.cmds.length ? "programs " + ti.cmds.join(", ") + ", " : "") + ti.pkgs + " packages, " + ti.libs + " libraries); built-in maps are used only for what it does not cover." + (ti.notes.length ? " " + ti.notes.join("; ") + "." : ""));
      else if (st.live.some(function (r) { return !r.ok && r.component.indexOf("proc.") === 0; }))
        L.push("Dependency tree: not read on this phone yet, so the built-in maps were used (fallback): a program they do not know ends at its own package.");
      var ex = Object.keys(st.normals).sort(cmpStr);
      if (ex.length) L.push("Shown to be working: " + ex.join(", ") + ".");
      if (st.conflicts.length) {
        L.push("Conflicts (at least one member of each must be faulty):");
        st.minimal.forEach(function (c) { L.push("  - {" + c.join(", ") + "}"); });
      } else L.push("No failing evidence, so no conflicts: everything is assumed to work.");
      st.contradictions.forEach(function (c) { L.push("Contradiction: " + c + "."); });
      if (st.hs.empty) L.push("A failure cannot be explained by any component.");
      if (st.ds.length && (st.ds[0].abnormal.length || st.ds.length > 1)) {   /* "nothing is broken" may lead over what a text only suggests */
        L.push("Diagnoses (minimal sets of faulty components, with probability from the priors):");
        st.ds.slice(0, 6).forEach(function (d) { L.push("  - " + (d.abnormal.join(" + ") || "nothing here is broken") + "  p=" + fmtP(d.p)); });
        if (st.ds.length > 6) L.push("  - ... " + (st.ds.length - 6) + " more");
      } else if (st.conflicts.length && !st.ds.length) {
        L.push("No diagnosis with at most " + opt.maxCard + " faulty components was found.");
      }
      if (st.bounded) L.push("Search was bounded (" + (st.bounded.budgetExhausted ? "node budget reached" : "at most " + opt.maxCard + " faults per diagnosis") + "); larger diagnoses were not explored.");
      var np = nextProbe();
      if (np) L.push("Next check: " + np.probe.title + " -> " + np.probe.command + ". " + np.why);
      var rp = repair();
      if (rp) L.push("Repair (confidence " + fmtP(rp.confidence) + "): " + rp.component + ": " + rp.steps.map(function (s) { return s.text + (s.command ? " [" + s.command + "]" : ""); }).join(" "));
      else if (st.ds.length && st.ds[0].abnormal.length) {
        if (st.ds[0].p < opt.repairThreshold) L.push("No repair yet: the top diagnosis has p=" + fmtP(st.ds[0].p) + ", below the " + fmtP(opt.repairThreshold) + " needed.");
        else if (st.ds[0].abnormal.some(function (c) { return confirmedBy(c).length && passedBy(c).length; }))
          L.push("No repair yet: one check says " + st.ds[0].abnormal.filter(function (c) { return confirmedBy(c).length && passedBy(c).length; }).join(" + ") + " is broken and another says it works. Run them again first.");
        else L.push("No repair yet: no check has directly confirmed " + st.ds[0].abnormal.join(" + ") + " (a symptom alone is not enough), or no repair is known for it.");
      }
      model.notes.forEach(function (n) { L.push("Note: " + n + "."); });
      ignored.forEach(function (n) { L.push("Ignored: " + n + "."); });
      return L.join("\n");
    }

    var api = {
      observe: observe, recordProbe: recordProbe, diagnoses: diagnoses, nextProbe: nextProbe, repair: repair, explain: explain,
      conflicts: function () { return compute().minimal.map(function (c) { return c.slice(); }); },
      marginals: function () { return marginals(compute().ds); },
      rankProbes: function () { return scoreProbes().map(function (s) { return { id: s.probe.id, expected: s.expected, gain: s.gain, pFail: s.pFail }; }); },
      component: function (id) { var c = model.comps[model.canonical(id)]; return c ? clone(c) : null; },
      canonical: function (id) { return model.canonical(id); },
      probes: function () { instantiateProbes(); return Object.keys(probeById).sort(cmpStr).map(function (k) { return clone(probeById[k]); }); },
      components: function () { return model.order.slice(); },
      status: function () { var st = compute(); return { complete: !st.bounded, nodes: st.hs.nodes, contradictions: st.contradictions.slice() }; }
    };
    return api;
  }

  /* ------------------------------------------------------------------ Android network bridge */
  /* The Android app measures the network itself and sends
       {transport:{wifi,cell,vpn}, privateDns, dnsServers:[...], resolve:{host,ok,ms,error}, connect:{ip,port,ok,ms,error}}.
     Each measured part becomes a probe observation (source "android:net"): transport -> android.net (ok iff any transport
     is up), connect to a literal IP -> net.reach, resolve -> net.dns. privateDns and dnsServers are kept as evidence
     only. A missing or non-boolean part produces no observation. Accepts the object or its JSON text. */
  function observationsFromAndroidNet(j) {
    if (typeof j === "string") { try { j = JSON.parse(j); } catch (e) { return []; } }
    if (!j || typeof j !== "object") return [];
    var out = [], ctx = { privateDns: j.privateDns == null ? null : j.privateDns,
                          dnsServers: Array.isArray(j.dnsServers) ? j.dnsServers.slice() : null };
    function add(component, ok, code, detail, err) {
      var ev = { privateDns: ctx.privateDns, dnsServers: ctx.dnsServers };
      Object.keys(detail).forEach(function (k) { ev[k] = detail[k]; });
      out.push({ source: "android:net", component: component, kind: "probe", ok: ok, severity: ok ? "info" : "error",
                 file: null, line: null, col: null, code: code, message: err ? String(err) : "", evidence: ev, ts: j.ts || null });
    }
    var t = j.transport;
    if (t && typeof t === "object" && ["wifi", "cell", "vpn"].some(function (k) { return typeof t[k] === "boolean"; }))
      add("android.net", !!(t.wifi || t.cell || t.vpn), "android:transport", { transport: { wifi: !!t.wifi, cell: !!t.cell, vpn: !!t.vpn } }, null);
    var c = j.connect;
    if (c && typeof c === "object" && typeof c.ok === "boolean")
      add("net.reach", c.ok, "android:connect", { ip: c.ip == null ? null : c.ip, port: c.port == null ? null : c.port, ms: c.ms == null ? null : c.ms }, c.error);
    var r = j.resolve;
    if (r && typeof r === "object" && typeof r.ok === "boolean")
      add("net.dns", r.ok, "android:resolve", { host: r.host == null ? null : r.host, ms: r.ms == null ? null : r.ms }, r.error);
    return out;
  }

  var MeridianMBD = {
    version: "1.2.0",
    observationsFromAndroidNet: observationsFromAndroidNet,
    session: session,
    hittingSets: hittingSets,
    applyTree: applyTree,
    minimiseConflicts: minimiseConflicts,
    entropy: entropy,
    DEFAULT_SD: DEFAULT_SD,
    DEFAULT_PROBES: DEFAULT_PROBES,
    DEFAULT_PROBE_TEMPLATES: DEFAULT_PROBE_TEMPLATES,
    libPackage: function (soname, sd) { var v = libLookup(((sd || DEFAULT_SD).maps || {}).libpkg, soname); return typeof v === "string" ? "pkg." + v : null; },
    canonical: function (id, sd) { return new Model(sd || DEFAULT_SD).canonical(id); },
    DEFAULT_REPAIRS: DEFAULT_REPAIRS
  };
  if (typeof module === "object" && module && module.exports) module.exports = MeridianMBD;
  if (root && typeof root === "object") root.MeridianMBD = MeridianMBD;
})(typeof window !== "undefined" ? window : null);
