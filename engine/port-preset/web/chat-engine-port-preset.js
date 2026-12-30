/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* llama-server's own options beyond the usual ones (Tweaks page, "Advanced"): each key is checked against its pattern and
   turned into exactly one flag; anything else is ignored */
/* 3.0.37 Tweaks › llama.cpp › Advanced: the options merged by what they do (about 18 in all). Keep in RAM is mlock + mmap,
   MoE experts is moe + ncmoe, Chats on disk is slots + slotcap, Scheduling is prio + poll + cpustrict, Sampling is a
   profile over temp, top-k, top-p and min-p, Longer context is one YaRN factor. The rest went: Extra flags takes any
   llama-server option; the cores are Cores (taskset), never a second CPU mask. */

/* 3.0.00 the working set: llama-server cannot add an adapter to a running server (POST /lora-adapters only sets scales),
   and one turn uses one adapter, so a start loads at most ADAPTER_MAX of the base's adapters, not all 14 (13 f16 files
   were about 1 GB next to two models). Which ones: Chat's own "chat" adapter, then the slots used most recently by any
   app: Chat's turns (X.mesh.adUse) and the other apps' requests logged in Core (evr.adapter). When Parallel is the one at
   work its code and shell slots are the recent ones; when only Chat is, Chat's. A slot a turn needs but the server does
   not have is swapped in when the model is idle (adapterSwapLater), never in the middle of an answer. */
const ADAPTER_MAX = 4;
/* all of them together this small are all loaded (Meridian's own 14 are about half a GB): no slot is ever missing */
const ADAPTER_ROOM = 800e6;
/* the base part of an adapter file: <base>.<slot>.lora.gguf -> <base> */
function adapterOwner(file) { return String(file || "").replace(/^.*\//, "").replace(/\.[a-z][a-z-]*\.lora\.gguf$/i, ""); }
/* the adapters found by the last full scan for this base, in a fixed order (the order the server gets them) */
function meshAdapters(m) {
  const key = adapterBaseKey(m && m.file); if (!key) return [];
  return (X.mesh.adapters || []).filter(function (a) { return a.file && adapterBaseKey(a.base || adapterOwner(a.file)) === key; })
    .sort(function (a, b) { return a.file < b.file ? -1 : 1; });
}
function adapterRecency() {
  const r = Object.assign({}, X.mesh.adUse || {});
  try { (window.MeridianBus ? MeridianBus.inbox("evr.adapter") : []).forEach(function (e) { const d = e && e.data; if (d && d.slot && (d.kind === "used" || d.kind === "missing" || d.kind === "pass" || d.kind === "fail")) r[d.slot] = Math.max(r[d.slot] || 0, Number(d.at || e.at) || 0); }); } catch (e) { }
  return r;
}
/* 3.0.00: what every llama.cpp program in Termux starts with: your own build when you chose it (Tweaks › Build), the
   Vulkan driver and runtime switches you chose (Tweaks › Drivers: ~/.meridian/vk_icd, ~/.meridian/env), SME2 kernels when
   the model asks (KleidiAI builds), and no filename globbing for the options */
function llamaEnv(tu, port) {   /* port (optional): that port's own pod, Tweaks › Ports (ports-page.js), comes last and wins */
  /* 3.0.32 ~/.meridian/use_build says where the build runs: empty or "all" everywhere, "cpu" or "gpu" only there (the build's
     comparison writes it, tweaks-pro.js compare: on the S26 the owner's build won on the CPU and lost on the GPU) */
  /* a model's own choice wins (tu.bin, set by Auto-tweak's Use this or by hand): "build" or "package" */
  const side = tu && tu.backend === "cpu" ? "cpu" : "gpu";
  const pick = tu && (tu.bin === "build" || tu.bin === "package") ? 'UB=' + (tu.bin === "build" ? "yes" : "no") + '\n'
    : 'UB=""; [ -f $HOME/.meridian/use_build ] && UB=$(cat $HOME/.meridian/use_build) && case "$UB" in ""|all|' + side + ') UB=yes;; *) UB="";; esac\n';
  return 'set -f\n' + pick
    + '[ "$UB" = yes ] && [ -x $HOME/.meridian/bin/llama-server ] && export PATH="$HOME/.meridian/bin:$PATH" LD_LIBRARY_PATH="$HOME/.meridian/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\n'
    + '[ -s $HOME/.meridian/vk_icd ] && export VK_ICD_FILENAMES="$(cat $HOME/.meridian/vk_icd)"\n'
    + '[ -f $HOME/.meridian/env ] && . $HOME/.meridian/env\n'
    + smeEnv(tu)
    + (port && window.MeridianPorts ? MeridianPorts.env(port) : '');
}
function smeEnv(tu) {
  const s = tu ? smeMode(tu.sme) : "auto";
  return s === "off" ? 'export GGML_KLEIDIAI_SME=0\n' : s === "auto" ? '[ "$GGML_KLEIDIAI_SME" = 1 ] && unset GGML_KLEIDIAI_SME\n' : 'export GGML_KLEIDIAI_SME=' + s + '\n';
}
function readPhone() {
  const out = { cores: [] }, T = window.MeridianTelemetry, d = T ? T.now() : null;
  if (!d) out.coreDown = true;
  const v = d || {};
  out.memTotal = v.memTotal || 0; out.memAvail = v.memAvail || 0; out.swapTotal = v.swapTotal || 0; out.swapFree = v.swapFree || 0;
  const ck = d && T ? T.clocks() : { gpu: null, cpu: [] };
  out.clusters = ck.cpu;
  ck.cpu.forEach(function (c) { c.ids.forEach(function (i) { out.cores.push({ i: i, cur: c.now, max: c.hw }); }); });
  out.cores.sort(function (a, b) { return a.i - b.i; });
  if (ck.gpu) { out.gpu = ck.gpu; out.gpuMhz = ck.gpu.now; }
  if (v.gpuBusy != null) out.gpuBusy = v.gpuBusy;
  if (v.gpu != null) out.gpuC = v.gpu;
  if (v.battery != null) out.battC = v.battery;
  /* the local model is the mesh model loaded in Termux */
  const lm = X.mesh ? meshModels().find(function (m) { return m.id === X.mesh.loaded; }) : null, ltu = lm ? meshTuneFor(lm) : meshTune();
  out.model = lm ? lm.name : ""; out.modelFile = lm ? meshPath(lm.file) : ""; out.loaded = !!lm; out.loadedDesc = lm ? "llama-server in Termux" : "";
  out.threads = ltu.threads; out.ctx = lm && lm.nctx ? lm.nctx : ltu.ctx; out.ctxSet = ltu.ctx;
  return out;
}

function adapterBaseKey(file) { return String(file || "").replace(/^.*\//, "").replace(/\.gguf$/i, "").replace(/[-_.](i?q\d[\w]*|f16|bf16|f32)$/i, "").toLowerCase().replace(/^[a-z0-9-]+_(?=[a-z])/, "").replace(/[-_.]mtp$/, ""); }
function meshAdapterSet(m) {
  const all = meshAdapters(m); if (all.length <= ADAPTER_MAX) return all;
  const size = all.reduce(function (n, a) { return n + (Number(a.bytes) || Infinity); }, 0); if (size <= ADAPTER_ROOM) return all;
  const rec = adapterRecency(), pin = m && m.adPin ? m.adPin : "";
  const rank = function (a) { return a.slot === pin ? 3e15 : a.slot === "chat" ? 2e15 : (rec[a.slot] || 0); };
  return all.slice().sort(function (a, b) { return rank(b) - rank(a); }).slice(0, ADAPTER_MAX).sort(function (a, b) { return a.file < b.file ? -1 : 1; });
}
function xclipse() { return /xclipse/i.test(gpuName()); }
/* 3.0.00 SME2: llama.cpp reads GGML_KLEIDIAI_SME as a thread cap (unset = auto-detect, 0 = off, N = at most N threads).
   The old switch wrote 1, which held SME2 to one thread: Auto leaves it unset (and drops a stale 1 from Drivers' env). */
function smeMode(v) { v = String(v == null ? "" : v); return v === "off" ? "off" : /^[1-8]$/.test(v) ? v : "auto"; }
function portTune(tu, m, port) {
  const big = xclipse() && (Number(navigator.hardwareConcurrency) || 0) >= 10;
  const r = window.MeridianPorts && MeridianPorts.role ? MeridianPorts.role(port, (m && m.tune) || {}, big) : {};
  return Object.keys(r).length ? Object.assign({}, tu, r) : tu;
}

const ADV_KEYS = ["mlock", "mmap", "ncmoe", "moe", "prio", "poll", "cpustrict", "cram", "slots", "slotcap", "temp", "topk", "topp", "minp",
  "tb", "ropes", "spec", "dmax"];
const SPEC_KEYS = ["spec", "dmax"], MEM_KEYS = ["cram", "slots", "slotcap", "moe"];
const ADV_FLAGS = {
  /* mlock and mmap are one flag upstream now (-lm/--load-mode, common/arg.cpp); meshOpts builds it (loadMode) */
  mlock: [/^on$/, function () { return ""; }], mmap: [/^off$/, function () { return ""; }],
  ncmoe: [/^\d{1,3}$/, function (v) { return "--n-cpu-moe " + v; }], prio: [/^[0-3]$/, function (v) { return "--prio " + v; }],
  poll: [/^\d{1,3}$/, function (v) { return "--poll " + Math.min(100, Number(v)); }], cpustrict: [/^on$/, function () { return "--cpu-strict 1"; }],
  temp: [/^\d(\.\d{1,2})?$/, function (v) { return "--temp " + v; }], topk: [/^\d{1,3}$/, function (v) { return "--top-k " + v; }],
  topp: [/^(0(\.\d{1,3})?|1(\.0+)?)$/, function (v) { return "--top-p " + v; }], minp: [/^(0(\.\d{1,3})?|1(\.0+)?)$/, function (v) { return "--min-p " + v; }],
  /* upstream renamed --draft-max to --spec-draft-n-max (the old name now stops the server); specOpts builds both */
  dmax: [/^\d{1,2}$/, function (v) { return "--spec-draft-n-max " + v; }], spec: [/^(auto|mtp|ngram|draft|off)$/, function (v) { return v; }],
  cram: [/^-?\d{1,5}$/, function (v) { return "--cache-ram " + v; }], slots: [/^(on|off)$/, function (v) { return v; }],
  slotcap: [/^\d{2,5}$/, function (v) { return v; }], moe: [/^(auto|off)$/, function (v) { return v; }],
  tb: [/^\d{1,2}$/, function (v) { return "-tb " + v; }],
  /* Longer context: YaRN stretches the model's trained context 2 or 4 times */
  ropes: [/^[24]$/, function (v) { return "--rope-scaling yarn --rope-scale " + v; }]
};
const ADV_GONE = ["creuse", "nkvo", "rep", "pres", "freq", "seed", "miro", "typ", "xtc", "dry", "thttp", "dev", "nopoff", "ot", "kvu", "swafull", "ropefb", "ropefs", "ngn", "ngm", "draft", "cpumask"];
/* 3.0.00 the draft model's own settings (docs/speculative.md, common/arg.cpp): it runs where the main model runs (all
   layers on the GPU with it, none on CPU only: -ngld), on the same threads and cores (-td, -tbd, -Cd), with the same KV
   cache type (-ctkd/-ctvd, never lower), and stops a draft at the first token it is less than 75% sure of
   (--spec-draft-p-min 0.75, llama.cpp's own default in common/common.h, e.g. b6000, before the refactor in PR #22397;
   upstream's default is now 0, which drafts the full --spec-draft-n-max every step and wastes CPU on a phone). */
const DRAFT_PMIN = "0.75";
/* 3.0.00 the thinking flags of the start script, newest first; the script steps down only when the server names the flag.
   Off: -rea off (the current switch), else --reasoning-budget 0 (immediate end), else the template switch. On: a budget,
   so a thinking turn ends (llama-server: --reasoning-budget N, N>0 is a token budget); an older build gets no flag (the
   request's max_tokens still caps it). tools/server/README.md and common/arg.cpp, llama.cpp (MIT). */
const THINK_BUDGET = 1024;

function meshTuneFor(m) {
  const d = meshTune(), t = tuneMigrate((m && m.tune) || {});
  const v = function (k, def) { return t[k] === undefined || t[k] === "" ? def : t[k]; };
  const be = v("backend", "gpu"), s26 = be !== "cpu" && xclipse();
  return { backend: be, threads: Number(v("threads", d.threads)) || 2, ngl: Number(v("ngl", d.ngl)), ctx: Number(v("ctx", d.ctx)) || 8192,
    b: v("b", ""), ub: v("ub", ""), fa: v("fa", s26 ? "off" : "auto"), ctk: v("ctk", "f16"), bin: v("bin", ""), s26: s26 && (t.fa === undefined || t.fa === ""), n: v("n", d.n), think: v("think", d.think) === true || v("think", d.think) === "true", extra: v("extra", ""), sme: smeMode(v("sme", "")), adv: ADV_KEYS.reduce(function (o, k) { o[k] = String(v(k, "")); return o; }, {}), cores: (String(v("cores", "")).replace(/\s+/g, "").match(/^\d+(-\d+)?(,\d+(-\d+)?)*/) || [""])[0] };
}
/* GPU layers for the chosen backend. CPU+GPU: the number typed; if none (or 99), half of the model's layers. */
function meshNgl(m, tu) {
  tu = tu || meshTuneFor(m);
  if (tu.backend === "cpu") return 0;
  /* 3.0.32 CPU + GPU is the owner's own number of layers: no silent half any more. A number at or above the model's layers
     puts every layer on the GPU (meshSplit says so); only an empty or 0 field takes half, and says that too */
  if (tu.backend === "hybrid") { const L = m && m.meta && m.meta.layers; if (isFinite(tu.ngl) && tu.ngl > 0) return L ? Math.min(tu.ngl, L) : tu.ngl; return L ? Math.max(1, Math.floor(L / 2)) : 16; }
  return isFinite(tu.ngl) ? tu.ngl : 99;
}
/* 3.0.32 the split, in words: where each part of the model runs.
   hybrid    -ngl N: the last N layers on the GPU, the first ones on the CPU
   gpu-ffn   GPU + CPU: every layer on the GPU, its feed-forward weights on the CPU (-ot ffn_=CPU)
   gpu-attn  the reverse: every layer on the GPU, its attention weights on the CPU (-ot attn_=CPU) */
function meshSplit(m, tu) {
  tu = tu || meshTuneFor(m); const L = (m && m.meta && m.meta.layers) || 0, n = meshNgl(m, tu), b = tu.backend;
  if (b === "cpu") return { ot: "", text: "Everything on the CPU" };
  if (b === "gpu-ffn") return { ot: "-ot ffn_=CPU", text: "Attention on the GPU, feed-forward on the CPU, in every layer" };
  if (b === "gpu-attn") return { ot: "-ot attn_=CPU", text: "Feed-forward on the GPU, attention on the CPU, in every layer" };
  if (b === "hybrid") {
    if (!(isFinite(tu.ngl) && tu.ngl > 0)) return { ot: "", warn: true, text: "No GPU layer count set: half (" + n + (L ? " of " + L : "") + ") go to the GPU until you set one" };
    if (L && tu.ngl >= L) return { ot: "", warn: true, text: "All " + L + " layers on the GPU: that is GPU, not a split. Set fewer than " + L + " to split" };
    return { ot: "", text: n + (L ? " of " + L : "") + " layers on the GPU, " + (L ? (L - n) + " on the CPU" : "the rest on the CPU") };
  }
  return { ot: "", text: L ? "All " + L + " layers on the GPU" : "All layers on the GPU" };
}
/* pin llama to the cores typed, e.g. "6-8" or "4,5,6" (taskset -c) */
function meshTs(tu) {
  if (!tu.cores) return 'TS=""\n';
  return 'TS=""; if command -v taskset >/dev/null 2>&1; then TS="taskset -c ' + tu.cores + '"; else echo "NOTE taskset is missing (pkg install util-linux); running on all cores"; fi\n';
}
function tuneMigrate(t) {
  if (!t || t.v37) return t;
  if (t.cpumask && !t.cores) t.cores = maskCores(t.cpumask);
  if (t.ropes && !/^[24]$/.test(String(t.ropes))) delete t.ropes;
  ADV_GONE.forEach(function (k) { delete t[k]; });
  t.v37 = 1; return t;
}
const advOk = function (tu, k) { const v = tu.adv && tu.adv[k]; return !!(v && ADV_FLAGS[k] && ADV_FLAGS[k][0].test(v)); };
/* 3.0.00 a draft model for speculative decoding: the smallest model of the same family on the phone
   (the same name with a size of 1.5B or less, e.g. <family>-0.8B for <family>-4B). llama-server refuses a draft whose
   vocabulary differs by more than 128 tokens, so when both files were read the vocabularies must match. */
function familyOf(file) { const k = adapterBaseKey(file), s = k.match(/[-_.](\d+(?:\.\d+)?)b$/); return s ? { fam: k.slice(0, s.index), size: Number(s[1]) } : null; }
function draftFor(m, tu) {
  tu = tu || meshTuneFor(m);
  const me = familyOf(m && m.file);
  if (!me || me.size <= 1.5) return null;
  const vocab = m.meta && m.meta.vocab;
  const fits = function (path, meta) { const o = familyOf(path); return !!o && o.fam === me.fam && o.size <= 1.5 && o.size < me.size && !/\.lora\.gguf$/i.test(path) && !/mmproj/i.test(path) && !(vocab && meta && meta.vocab && Math.abs(meta.vocab - vocab) > 128); };
  const inList = meshModels().filter(function (d) { return d !== m && fits(String(d.file || ""), d.meta); }).sort(function (a, b) { return (a.bytes || 9e9) - (b.bytes || 9e9); })[0];
  if (inList) return { file: meshPath(inList.file), bytes: inList.bytes || 0, meta: inList.meta };
  const found = ((X.mesh.scan && X.mesh.scan.list) || []).filter(function (s) { return fits(String(s.path || "")); }).sort(function (a, b) { return (a.bytes || 9e9) - (b.bytes || 9e9); })[0];
  if (found) return { file: found.path, bytes: found.bytes || 0 };
  /* found on the phone by the start script or Auto-tweak (draftFind) without being added to Chat */
  const seen = m && m.draftSeen; return seen && seen.file && fits(String(seen.file)) ? { file: seen.file, bytes: seen.bytes || 0 } : null;
}
/* 3.0.00 a draft model that was never added to Chat (only with Method: Draft model only): the start script looks for the
   smallest same-family file of 1.5B or less in ~/models and the models folder (e.g. <family>-0.8B next to <family>-4B). llama-server checks the vocabulary itself and refuses a draft that does not match; the
   start script then steps down (below), so a wrong guess never keeps the model from starting. */
function draftFind(m) {
  const me = familyOf(m && m.file); if (!me || me.size <= 1.5) return "";
  const rx = "^" + me.fam.replace(/[.\\[\]()*+?^$|{}]/g, "\\$&") + "[-_.](0(\\.[0-9]+)?|1(\\.[0-5])?)b([-_.][^/]*)?\\.gguf";   /* no "$" before the closing quote: "$'" is special to String.replace, which builds these scripts */
  const dirs = [TERMUX_MODELS].concat(X.mesh && X.mesh.dir && X.mesh.dir !== TERMUX_MODELS ? [X.mesh.dir] : []).map(sq).join(" ");
  return 'if [ -z "$DR" ]; then for d in ' + dirs + '; do [ -d "$d" ] || continue; c=$(ls -1Sr "$d" 2>/dev/null | grep -iE ' + sq(rx) + ' | grep -iE "[.]gguf$" | grep -viE "lora|mmproj" | head -n 1); [ -n "$c" ] && { DR="$d/$c"; echo "NOTE draft model found in $d: $c"; break; }; done; fi\n';
}
function draftFlags(tu) {
  const f = ["-ngld " + (tu.backend === "cpu" ? 0 : 99), "-td " + tu.threads];
  if (advOk(tu, "tb")) f.push("-tbd " + tu.adv.tb);
  if (tu.ctk && tu.ctk !== "f16") f.push("-ctkd " + tu.ctk + " -ctvd " + tu.ctk);
  f.push("--spec-draft-p-min " + DRAFT_PMIN);
  return f.join(" ");
}
/* memory: the prompt cache in RAM (--cache-ram, a phone-sized 2048 MiB unless the owner sets it), chats kept on disk
   (--slot-save-path, oldest dropped past the disk cap), and MoE experts left in mapped memory that can stream from storage
   (--cpu-moe) when a MoE model runs on the GPU and no expert placement was set by hand */
const SLOT_DIR = "/data/data/com.termux/files/home/.meridian/slots";
function slotsOn(tu) { return !(tu && tu.adv && tu.adv.slots === "off"); }
/* 3.0.00 llama.cpp replaced --mlock and --no-mmap with -lm/--load-mode (auto, none, mmap, mlock, mmap+mlock; common/arg.cpp,
   MIT). now: the new flag; old: the same choice for a build from before the rename (the start script swaps it in). */
function loadMode(tu, m) {
  const ml = advOk(tu, "mlock"), nm = advOk(tu, "mmap");
  /* 3.0.33 a MoE model maps its file unless the owner chose otherwise: llama.cpp 1.1.x on Android picks load_mode none
     by itself (Vulkan's pinned host memory), which reads all 8.5 GB of a 15B MoE into RAM and Android ends Termux.
     Mapped, the experts stay in the file and are read as needed (measured on the S26: MiniCPM5-15B-A2.5B listening
     in 22 s with -lm mmap, killed at once without it). Older builds map by default: nothing to swap in for them. */
  if (!ml && !nm) return m && (window.MeridianPreset ? MeridianPreset.mixture(m) : m.meta && Number(m.meta.experts) > 1) ? { now: "-lm mmap", old: "" } : { now: "", old: "" };
  return { now: "-lm " + (ml && nm ? "mlock" : ml ? "mmap+mlock" : "none"), old: (ml ? "--mlock" : "") + (ml && nm ? " " : "") + (nm ? "--no-mmap" : "") };
}
function thinkFlags(tu) {
  return tu.think ? ["--reasoning-budget " + THINK_BUDGET] : ["-rea off", "--reasoning-budget 0", "--chat-template-kwargs {\"enable_thinking\":false}"];
}
function meshOpts(tu, m) {
  const o = ["-np 1"];
  const okAdv = function (k) { return advOk(tu, k); };
  ADV_KEYS.forEach(function (k) { if (okAdv(k) && SPEC_KEYS.indexOf(k) < 0 && MEM_KEYS.indexOf(k) < 0) { const f = ADV_FLAGS[k][1](tu.adv[k]); if (f) o.push(f); } });
  const lmo = loadMode(tu, m); if (lmo.now) o.push(lmo.now);
  if (/^\d+$/.test(String(tu.b))) o.push("-b " + tu.b);
  if (/^\d+$/.test(String(tu.ub))) o.push("-ub " + tu.ub);
  const qkv = tu.ctk && tu.ctk !== "f16";
  if (qkv) o.push("-fa on");   /* quantized V cache requires flash attention */
  else if (tu.fa === "on" || tu.fa === "off") o.push("-fa " + tu.fa);
  if (qkv) o.push("-ctk " + tu.ctk + " -ctv " + tu.ctk);
  if (/^\d+$/.test(String(tu.n))) o.push("-n " + tu.n);
  if (String(tu.extra || "").trim()) o.push(String(tu.extra).replace(/[;&|`$<>\\\n\r]/g, " ").trim());   /* 3.0.34 a backslash and line breaks go; before, every letter n went too ("--no-mmap" became "--o-mmap") */
  if (tu.backend === "gpu-ffn") o.splice(o.length - (String(tu.extra || "").trim() ? 1 : 0), 0, "-ot ffn_=CPU"); else if (tu.backend === "gpu-attn") o.splice(o.length - (String(tu.extra || "").trim() ? 1 : 0), 0, "-ot attn_=CPU");   /* 3.0.32 meshSplit */
  return o.join(" ");
}
/* what a server was started with: a running model whose settings changed since shows "Restart with the new settings" */
function tuneSig(tu) { return JSON.stringify([tu.ctx, tu.threads, tu.backend, tu.ngl, tu.cores, tu.ctk, tu.fa, tu.b, tu.ub, tu.n, tu.think, tu.extra, tu.adv]); }
/* no record at all (started by an older Chat) counts as old too: one restart and it is known */
function fixerStale(m) { return !!(m && X.mesh.loaded === m.id && m.sig !== tuneSig(meshTuneFor(m))); }
/* something else stopped every llama-server (speed test, Fit check): no helper or judge runs any more */
function rolesDown() { const p = pipeState(); ROLE_KEYS.forEach(function (r) { p.up[r] = ""; p.nctx[r] = 0; }); }
