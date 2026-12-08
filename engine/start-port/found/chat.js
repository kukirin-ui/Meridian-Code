// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2611-2611 (sq)
function sq(v) { return "'" + String(v).replace(/'/g, "'\\''") + "'"; }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2612-2619 (ADV_KEYS)
/* llama-server's own options beyond the usual ones (Tweaks page, "Advanced"): each key is checked against its pattern and
   turned into exactly one flag; anything else is ignored */
/* 3.0.37 Tweaks › llama.cpp › Advanced: the options merged by what they do (about 18 in all). Keep in RAM is mlock + mmap,
   MoE experts is moe + ncmoe, Chats on disk is slots + slotcap, Scheduling is prio + poll + cpustrict, Sampling is a
   profile over temp, top-k, top-p and min-p, Longer context is one YaRN factor. The rest went: Extra flags takes any
   llama-server option; the cores are Cores (taskset), never a second CPU mask. */
const ADV_KEYS = ["mlock", "mmap", "ncmoe", "moe", "prio", "poll", "cpustrict", "cram", "slots", "slotcap", "temp", "topk", "topp", "minp",
  "tb", "ropes", "spec", "dmax"];

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2620-2620 (SPEC_KEYS)
const SPEC_KEYS = ["spec", "dmax"], MEM_KEYS = ["cram", "slots", "slotcap", "moe"];

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2621-2635 (ADV_FLAGS)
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

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2636-2642 (maskCores)
/* 3.0.37 a CPU mask (0x3C0) as cores (6-9); settings saved before 3.0.37 move into the merged options once */
function maskCores(mask) {
  let n = parseInt(String(mask || "").replace(/^0x/i, ""), 16); if (!n) return "";
  const on = []; for (let c = 0; n; c++, n = Math.floor(n / 2)) if (n & 1) on.push(c);
  const r = []; on.forEach(function (c) { const l = r[r.length - 1]; if (l && l[1] === c - 1) l[1] = c; else r.push([c, c]); });
  return r.map(function (x) { return x[0] === x[1] ? String(x[0]) : x[0] + "-" + x[1]; }).join(",");
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2643-2643 (ADV_GONE)
const ADV_GONE = ["creuse", "nkvo", "rep", "pres", "freq", "seed", "miro", "typ", "xtc", "dry", "thttp", "dev", "nopoff", "ot", "kvu", "swafull", "ropefb", "ropefs", "ngn", "ngm", "draft", "cpumask"];

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2644-2650 (tuneMigrate)
function tuneMigrate(t) {
  if (!t || t.v37) return t;
  if (t.cpumask && !t.cores) t.cores = maskCores(t.cpumask);
  if (t.ropes && !/^[24]$/.test(String(t.ropes))) delete t.ropes;
  ADV_GONE.forEach(function (k) { delete t[k]; });
  t.v37 = 1; return t;
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2675-2675 (advOk)
const advOk = function (tu, k) { const v = tu.adv && tu.adv[k]; return !!(v && ADV_FLAGS[k] && ADV_FLAGS[k][0].test(v)); };

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2502-2510 (meshNgl)
/* GPU layers for the chosen backend. CPU+GPU: the number typed; if none (or 99), half of the model's layers. */
function meshNgl(m, tu) {
  tu = tu || meshTuneFor(m);
  if (tu.backend === "cpu") return 0;
  /* 3.0.32 CPU + GPU is the owner's own number of layers: no silent half any more. A number at or above the model's layers
     puts every layer on the GPU (meshSplit says so); only an empty or 0 field takes half, and says that too */
  if (tu.backend === "hybrid") { const L = m && m.meta && m.meta.layers; if (isFinite(tu.ngl) && tu.ngl > 0) return L ? Math.min(tu.ngl, L) : tu.ngl; return L ? Math.max(1, Math.floor(L / 2)) : 16; }
  return isFinite(tu.ngl) ? tu.ngl : 99;
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2511-2526 (meshSplit)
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

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2527-2531 (meshTs)
/* pin llama to the cores typed, e.g. "6-8" or "4,5,6" (taskset -c) */
function meshTs(tu) {
  if (!tu.cores) return 'TS=""\n';
  return 'TS=""; if command -v taskset >/dev/null 2>&1; then TS="taskset -c ' + tu.cores + '"; else echo "NOTE taskset is missing (pkg install util-linux); running on all cores"; fi\n';
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2668-2670 (smeMode)
/* 3.0.00 SME2: llama.cpp reads GGML_KLEIDIAI_SME as a thread cap (unset = auto-detect, 0 = off, N = at most N threads).
   The old switch wrote 1, which held SME2 to one thread: Auto leaves it unset (and drops a stale 1 from Drivers' env). */
function smeMode(v) { v = String(v == null ? "" : v); return v === "off" ? "off" : /^[1-8]$/.test(v) ? v : "auto"; }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2671-2674 (smeEnv)
function smeEnv(tu) {
  const s = tu ? smeMode(tu.sme) : "auto";
  return s === "off" ? 'export GGML_KLEIDIAI_SME=0\n' : s === "auto" ? '[ "$GGML_KLEIDIAI_SME" = 1 ] && unset GGML_KLEIDIAI_SME\n' : 'export GGML_KLEIDIAI_SME=' + s + '\n';
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2651-2667 (llamaEnv)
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

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2676-2679 (familyOf)
/* 3.0.00 a draft model for speculative decoding: the smallest model of the same family on the phone
   (the same name with a size of 1.5B or less, e.g. <family>-0.8B for <family>-4B). llama-server refuses a draft whose
   vocabulary differs by more than 128 tokens, so when both files were read the vocabularies must match. */
function familyOf(file) { const k = adapterBaseKey(file), s = k.match(/[-_.](\d+(?:\.\d+)?)b$/); return s ? { fam: k.slice(0, s.index), size: Number(s[1]) } : null; }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2680-2692 (draftFor)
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

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2693-2701 (draftFind)
/* 3.0.00 a draft model that was never added to Chat (only with Method: Draft model only): the start script looks for the
   smallest same-family file of 1.5B or less in ~/models and the models folder (e.g. <family>-0.8B next to <family>-4B). llama-server checks the vocabulary itself and refuses a draft that does not match; the
   start script then steps down (below), so a wrong guess never keeps the model from starting. */
function draftFind(m) {
  const me = familyOf(m && m.file); if (!me || me.size <= 1.5) return "";
  const rx = "^" + me.fam.replace(/[.\\[\]()*+?^$|{}]/g, "\\$&") + "[-_.](0(\\.[0-9]+)?|1(\\.[0-5])?)b([-_.][^/]*)?\\.gguf";   /* no "$" before the closing quote: "$'" is special to String.replace, which builds these scripts */
  const dirs = [TERMUX_MODELS].concat(X.mesh && X.mesh.dir && X.mesh.dir !== TERMUX_MODELS ? [X.mesh.dir] : []).map(sq).join(" ");
  return 'if [ -z "$DR" ]; then for d in ' + dirs + '; do [ -d "$d" ] || continue; c=$(ls -1Sr "$d" 2>/dev/null | grep -iE ' + sq(rx) + ' | grep -iE "[.]gguf$" | grep -viE "lora|mmproj" | head -n 1); [ -n "$c" ] && { DR="$d/$c"; echo "NOTE draft model found in $d: $c"; break; }; done; fi\n';
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2702-2707 (DRAFT_PMIN)
/* 3.0.00 the draft model's own settings (docs/speculative.md, common/arg.cpp): it runs where the main model runs (all
   layers on the GPU with it, none on CPU only: -ngld), on the same threads and cores (-td, -tbd, -Cd), with the same KV
   cache type (-ctkd/-ctvd, never lower), and stops a draft at the first token it is less than 75% sure of
   (--spec-draft-p-min 0.75, llama.cpp's own default in common/common.h, e.g. b6000, before the refactor in PR #22397;
   upstream's default is now 0, which drafts the full --spec-draft-n-max every step and wastes CPU on a phone). */
const DRAFT_PMIN = "0.75";

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2708-2714 (draftFlags)
function draftFlags(tu) {
  const f = ["-ngld " + (tu.backend === "cpu" ? 0 : 99), "-td " + tu.threads];
  if (advOk(tu, "tb")) f.push("-tbd " + tu.adv.tb);
  if (tu.ctk && tu.ctk !== "f16") f.push("-ctkd " + tu.ctk + " -ctvd " + tu.ctk);
  f.push("--spec-draft-p-min " + DRAFT_PMIN);
  return f.join(" ");
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2715-2737 (specOpts)
/* the speculative part of the start script: SPEC (current llama.cpp names, with the draft model's own settings), SPECMIN
   (the same without those settings), SPECOLD (builds before the rename: a draft model and --draft-max only); each one that
   llama-server refuses steps down to the next, then off. Auto (the default): the MTP head when the model file carries one
   (found in the script), plus n-gram drafting on top; nothing for this is left on when the owner picks Off.
   A second draft model is used ONLY when the owner picks "Draft model only": on a phone it runs on the same Vulkan GPU in
   shared memory, where llama.cpp serialises it behind the main model (issue #23126: the draft step ~100,000x slower,
   no gain), and a 0.8B same-family draft gave only regressions in public tests (discussion #22473); it also takes the RAM the
   pipeline's second model needs. */
function specOpts(m, tu) {
  tu = tu || meshTuneFor(m);
  const mode = advOk(tu, "spec") ? tu.adv.spec : "auto";
  if (mode === "off") return { mode: mode, sh: 'SPEC=""; SPECMIN=""; SPECOLD=""; SPECT=off\n' };
  const useDraft = mode === "draft", d = useDraft ? draftFor(m, tu) : null;
  const nmax = advOk(tu, "dmax") ? tu.adv.dmax : "3";
  return { mode: mode, draft: d, sh: 'SPEC=""; SPECMIN=""; SPECOLD=""; SPECT=""; MD=""; DX=""; DR=' + sq(d ? d.file : "") + '\n'
    + (mode === "auto" || mode === "mtp" ? '[ "$MTPN" -gt 0 ] 2>/dev/null && SPECT=draft-mtp\n' : '')
    + (mode === "mtp" ? '[ -z "$SPECT" ] && echo "NOTE this model file has no MTP head; speculative decoding is off for it"\n' : '')
    + (useDraft && draftFind(m) ? '[ -z "$SPECT" ] && { ' + draftFind(m).replace(/\n$/, "") + '; }\n' : '')
    + (useDraft ? '[ -z "$SPECT" ] && [ -n "$DR" ] && [ -f "$DR" ] && { SPECT=draft-simple; MD="-md $DR"; DX=' + sq(" " + draftFlags(tu)) + '; SPECOLD="-md $DR --draft-max ' + nmax + '"; }\n' : '')
    + (mode === "auto" || mode === "ngram" ? 'SPECT="${SPECT:+$SPECT,}ngram-simple"\n' : '')
    + '[ -n "$SPECT" ] && SPEC="--spec-type $SPECT $MD"; case "$SPECT" in *draft-*) SPEC="$SPEC --spec-draft-n-max ' + nmax + '";; esac\n'
    + 'SPECMIN="$SPEC"; [ -n "$DX" ] && SPEC="$SPEC$DX"\n' };
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2738-2741 (slotsOn)
/* memory: the prompt cache in RAM (--cache-ram, a phone-sized 2048 MiB unless the owner sets it), chats kept on disk
   (--slot-save-path, oldest dropped past the disk cap), and MoE experts left in mapped memory that can stream from storage
   (--cpu-moe) when a MoE model runs on the GPU and no expert placement was set by hand */
function slotsOn(tu) { return !(tu && tu.adv && tu.adv.slots === "off"); }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2742-2752 (memOpts)
function memOpts(m, tu) {
  tu = tu || meshTuneFor(m);
  /* 3.0.33 a MoE keeps 256 MB of prompt cache in RAM unless the owner set one: the 2 GB default sits next to its mapped
     experts and the KV on a 12 GB phone, and Android ends Termux first */
  const moe = !!(m && m.meta && Number(m.meta.experts) > 1);
  const cram = advOk(tu, "cram") ? tu.adv.cram : moe ? "256" : "2048", cap = advOk(tu, "slotcap") ? Number(tu.adv.slotcap) : 2048;
  const moeAuto = !(tu.adv && tu.adv.moe === "off") && !advOk(tu, "ncmoe");
  return 'MEM="--cache-ram ' + cram + '"\n'
    + (slotsOn(tu) ? 'S="$HOME/.meridian/slots"; mkdir -p "$S"; MEM="$MEM --slot-save-path $S"; ls -1t "$S" 2>/dev/null | { T=0; while IFS= read -r f; do z=$(stat -c %s "$S/$f" 2>/dev/null || echo 0); T=$((T+z)); [ $T -gt ' + (cap * 1048576) + ' ] && rm -f "$S/$f"; done; }\n' : '')
    + (moeAuto ? '[ "$MOEN" -gt 0 ] 2>/dev/null && [ "$NGL" != 0 ] && { MEM="$MEM --cpu-moe"; echo "MOE experts in mapped memory (--cpu-moe)"; }\n' : '');
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2753-2763 (loadMode)
/* 3.0.00 llama.cpp replaced --mlock and --no-mmap with -lm/--load-mode (auto, none, mmap, mlock, mmap+mlock; common/arg.cpp,
   MIT). now: the new flag; old: the same choice for a build from before the rename (the start script swaps it in). */
function loadMode(tu, m) {
  const ml = advOk(tu, "mlock"), nm = advOk(tu, "mmap");
  /* 3.0.33 a MoE model maps its file unless the owner chose otherwise: llama.cpp 1.1.x on Android picks load_mode none
     by itself (Vulkan's pinned host memory), which reads all 8.5 GB of a 15B MoE into RAM and Android ends Termux.
     Mapped, the experts stay in the file and are read as needed (measured on the S26: MiniCPM5-15B-A2.5B listening
     in 22 s with -lm mmap, killed at once without it). Older builds map by default: nothing to swap in for them. */
  if (!ml && !nm) return m && m.meta && Number(m.meta.experts) > 1 ? { now: "-lm mmap", old: "" } : { now: "", old: "" };
  return { now: "-lm " + (ml && nm ? "mlock" : ml ? "mmap+mlock" : "none"), old: (ml ? "--mlock" : "") + (ml && nm ? " " : "") + (nm ? "--no-mmap" : "") };
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2764-2768 (THINK_BUDGET)
/* 3.0.00 the thinking flags of the start script, newest first; the script steps down only when the server names the flag.
   Off: -rea off (the current switch), else --reasoning-budget 0 (immediate end), else the template switch. On: a budget,
   so a thinking turn ends (llama-server: --reasoning-budget N, N>0 is a token budget); an older build gets no flag (the
   request's max_tokens still caps it). tools/server/README.md and common/arg.cpp, llama.cpp (MIT). */
const THINK_BUDGET = 1024;

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2769-2771 (thinkFlags)
function thinkFlags(tu) {
  return tu.think ? ["--reasoning-budget " + THINK_BUDGET] : ["-rea off", "--reasoning-budget 0", "--chat-template-kwargs {\"enable_thinking\":false}"];
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2772-2787 (meshOpts)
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
// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2788-2789 (MAIN_PORT)
/* 2.6.7: the model that answers (and fixes) listens on 8080; the pipeline's reader is a second llama-server on 8081 */
const MAIN_PORT = 8080;

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2790-2797 (killMain)
/* stop only the llama-server on one port: pgrep -x matches the process name, so this job's own shell is never hit, and the
   command line names the port (it is the last argument of every start, hence the trailing space after tr) */
/* 3.0.34 loading on 8080 stops what runs on 8080 and any llama-server on a port Chat does not know (a stray one holding
   RAM); every other port (8081, 8082, the search model, ports the owner added) keeps running: each port is its own */
function killMain() {
  const keep = ((window.MeridianPorts && MeridianPorts.syncExtra) ? MeridianPorts.syncExtra() : []).map(function (x) { return x.port; }).filter(function (p) { return p !== MAIN_PORT; });
  return 'for p in $(pgrep -x llama-server); do C=$(tr "\\0" " " < /proc/$p/cmdline); case "$C" in ' + (keep.length ? keep.map(function (p) { return '*"--port ' + p + ' "*'; }).join("|") + ') ;; ' : '') + '*) kill $p;; esac; done; ';
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2798-2798 (killPort)
function killPort(port, sig) { return 'for p in $(pgrep -x llama-server); do tr "\\0" " " < /proc/$p/cmdline | grep -q -- "--port ' + port + ' " && kill ' + (sig ? sig + " " : "") + '$p; done\n'; }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 2975-3045 (meshScript)
function meshScript(m, o) {
  o = o || {};
  const port = o.port || MAIN_PORT, tu = o.tu || portTune(meshTuneFor(m), m, port);
  const ngl = meshNgl(m, tu);
  const kill = o.kill || killMain();
  return 'F=' + sq(meshPath(m.file)) + '\n'
    + '[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n'
    /* 3.0.00 the file itself says what it can do: an MTP head (nextn tensors) and MoE experts (*_exps tensors) */
    + 'HD=$(head -c 64000000 "$F" 2>/dev/null | grep -a -o -E "nextn\\.eh_proj|ffn_(gate|up)_exps" | sort -u | tr "\\n" " "); case "$HD" in *nextn*) MTPN=1;; *) MTPN=0;; esac; case "$HD" in *_exps*) MOEN=1;; *) MOEN=0;; esac\n'
    + (port === MAIN_PORT && !o.kill ? slotSaveBeforeKill() : '')
    + meshTs(tu)
    /* 3.0.30 no image projector: a local turn never carries images (startTurn says so to the model), so a --mmproj only
       took memory; a projector set on a model before is kept in its settings and not loaded */
    + 'MMF=""\n'
    + 'termux-wake-lock 2>/dev/null; ' + kill + 'sleep 1; mkdir -p ~/.meridian; L=' + (o.log || '~/.meridian/llama-server.log') + '\n'
    + llamaEnv(tu, port)
    /* 3.0.33 before the start: the llama-server that will run must know the file's architecture (general.architecture in the
       GGUF header); one that does not exits at once with "unknown model architecture", so say which build to use instead */
    + 'ARCH=$(head -c 1048576 "$F" 2>/dev/null | tr -c "a-z0-9_." "\\n" | awk \'f&&NF{print;exit} $0=="general.architecture"{f=1}\'); LB=$(command -v llama-server); AK=1\n'
    + 'if [ -n "$ARCH" ] && [ -n "$LB" ]; then AK=0; for f in "$LB" "$(dirname "$LB")/libllama.so" "$(dirname "$LB")/../lib/libllama.so"; do [ -f "$f" ] && grep -qaF "$ARCH" "$f" && AK=1; done; fi\n'
    + '[ "$AK" = 1 ] || { echo "ARCH_UNKNOWN $ARCH $LB"; exit 4; }\n'
    + (function () { const ad = o.noLora ? [] : meshAdapterSet(m); return ad.length
      ? 'LORA=""; for A in ' + ad.map(function (a) { return sq(a.file); }).join(" ") + '; do [ -f "$A" ] && LORA="${LORA:+$LORA,}$A" || echo "LORA_ABSENT $A"; done; LF=""; [ -n "$LORA" ] && LF="--lora-init-without-apply --lora $LORA"\n'
      : 'LF=""\n'; })()
    + 'NGL=' + ngl + '; BK=' + (ngl === 0 ? "cpu" : tu.backend === "hybrid" ? "cpu+gpu" : tu.backend === "gpu-ffn" ? "gpu+cpu(ffn)" : tu.backend === "gpu-attn" ? "gpu+cpu(attn)" : "gpu") + '; AUTO=' + (tu.backend === "auto" ? 1 : 0) + '; ' + (function () { const tf = thinkFlags(tu); return 'THINK=' + sq(tf[0]) + '; THINK2=' + sq(tf[1] || "") + '; THINK3=' + sq(tf[2] || ""); })() + '; LMOLD=' + sq(loadMode(tu, m).old) + '; OPT="' + meshOpts(tu, m).replace(/"/g, "") + '"\n'
    + specOpts(m, tu).sh + memOpts(m, tu)
    + 'start() { setsid nohup $TS llama-server -m "$F" $MMF $LF -ngl $NGL -t ' + tu.threads + ' -c ' + tu.ctx + ' --jinja $THINK $OPT $SPEC $MEM --host 127.0.0.1 --port ' + port + ' > $L 2>&1 < /dev/null & P=$!; }\n'
    /* every loaded adapter at global scale 0 right after the start (ids are the load order 0..n-1): some llama-server
       builds ignore --lora-init-without-apply, and a request without "lora" (Chat restarted while the server ran, so it
       has no ids) would run them all at 1. A request's own "lora" still overrides this. */
    + 'zl() { N=$(echo "$LORA" | tr "," "\\n" | grep -c .); J=""; k=0; while [ $k -lt $N ]; do J="${J:+$J,}{\\"id\\":$k,\\"scale\\":0}"; k=$((k+1)); done; curl -s -m 3 -X POST -H "Content-Type: application/json" -d "[$J]" http://127.0.0.1:' + port + '/lora-adapters >/dev/null 2>&1; }\n'
    + 'while :; do\n'
    + '  start; i=0\n'
    + '  while [ $i -lt 170 ]; do\n'
    + '    curl -s -m 2 http://127.0.0.1:' + port + '/health 2>/dev/null | grep -q ok && { echo READY; [ -n "$LF" ] && zl; [ -n "$LF" ] && echo "LORA_IDS $(curl -s -m 3 http://127.0.0.1:' + port + '/lora-adapters 2>/dev/null | tr -d "\\n")"; echo "BACKEND $BK"; echo "SPEC ${SPECT:-off}"; echo "MTP $MTPN"; V=$(grep -m1 -i "matrix cores" $L | sed "s/.*matrix cores/matrix cores/"); [ -n "$V" ] && echo "VKINFO $V"; N=$(curl -s -m 3 http://127.0.0.1:' + port + '/props 2>/dev/null | grep -o "n_ctx.:[0-9]*" | head -1 | grep -o "[0-9]*$"); [ -n "$N" ] && echo "NCTX $N"; ' + fwWatch(port) + 'exit 0; }\n'
    + '    kill -0 $P 2>/dev/null || break\n'
    + '    sleep 1; i=$((i+1))\n'
    + '  done\n'
    + '  [ $i -ge 170 ] && break\n'
    /* 3.0.00 optional groups go first, one at a time, before the adapters are blamed: speculative decoding (a build from
       before the rename gets its old draft flags), then the cache and disk options; the rest of the options stay */
    /* the flag llama-server refused, by name (see below); a group is blamed only when the flag is its own or none is named */
    + '  BAD=$(grep -m1 -oE "invalid argument: [^ ]+|handling argument .[^ ]+" $L | grep -oE -- "-[-A-Za-z0-9]+" | tail -1); OWN=0; case " $THINK $OPT " in *" $BAD "*) [ -n "$BAD" ] && OWN=1;; esac; case "$BAD" in -lm|--load-mode) OWN=1;; esac\n'
    + '  if [ -n "$SPEC" ] && [ "$OWN" = 0 ] && grep -qiE "unknown argument|invalid argument|unrecognized|invalid value|error while handling argument|has been removed|speculative|draft|mtp|ngram" $L; then\n'
    + '    if [ -n "$SPECMIN" ] && [ "$SPEC" != "$SPECMIN" ] && [ "$SPEC" != "$SPECOLD" ]; then SPEC="$SPECMIN"; echo "NOTE this llama-server refused the draft model settings (-ngld, -td, -Cd, -ctkd, --spec-draft-p-min); started with the draft model on its defaults"\n'
    + '    elif [ -n "$SPECOLD" ] && [ "$SPEC" != "$SPECOLD" ]; then SPEC="$SPECOLD"; echo "NOTE this llama-server is older than the speculative options; used its draft-model flags"; else SPEC=""; SPECT=off; echo "NOTE speculative decoding did not start with this llama-server or model; started without it (newer llama.cpp: Tweaks, Build)"; fi\n'
    + '    continue\n'
    + '  fi\n'
    + '  if [ -n "$MEM" ] && [ "$OWN" = 0 ] && grep -qiE "unknown argument|invalid argument|unrecognized|error while handling argument|cache-ram|slot-save|cpu-moe" $L; then MEM=""; echo "NOTE this llama-server does not know the cache or disk options; started without them"; continue; fi\n'
    /* 3.0.00 llama.cpp names the flag it refuses ("error: invalid argument: --x", "error while handling argument \"--x\"",
       common/arg.cpp): only that flag goes (or steps down to its older name), never the whole set, and before the adapters
       are blamed. Thinking steps down -rea off -> --reasoning-budget 0 -> the template switch, each with a NOTE. */
    + '  if [ -n "$BAD" ]; then\n'
    + '    case " $THINK " in *" $BAD "*) if [ -n "$THINK2" ]; then echo "NOTE this llama-server does not know $BAD; thinking set with $THINK2"; THINK="$THINK2"; THINK2="$THINK3"; THINK3=""; else THINK=""; echo "NOTE this llama-server does not know $BAD; started without a thinking flag (each answer still has a token cap)"; fi; continue;; esac\n'
    + '    case "$BAD" in -lm|--load-mode) OPT=$(echo " $OPT " | sed -E "s/ -lm [a-z+]+ / $LMOLD /"); echo "NOTE this llama-server is older than --load-mode; used $LMOLD"; continue;; esac\n'
    + '    case " $OPT " in *" $BAD "*) OPT=$(echo " $OPT " | sed -E "s/ $BAD( [^- ][^ ]*)? / /; s/^ +| +$//g"); echo "NOTE this llama-server does not know $BAD; started without it (the other options stay)"; continue;; esac\n'
    + '  fi\n'
    + '  if [ -n "$LF" ]; then LF=""; echo "NOTE the adapters did not load (another base or a bad file); started without them"; continue; fi\n'
    + '  if grep -q "requires flash_attn" $L; then\n'
    + '    case "$OPT" in *"-fa on"*) OPT=$(echo "$OPT" | sed -E "s/-ct[kv] [a-z0-9_]+//g"); echo "NOTE flash attention did not help; started with the f16 KV cache";; *) OPT="$(echo "$OPT" | sed -E "s/-fa [a-z]+//") -fa on"; echo "NOTE the quantized KV cache needs flash attention; turned it on";; esac\n'
    + '    continue\n'
    + '  fi\n'
    + '  if grep -qiE "unknown argument|invalid argument|unrecognized|invalid value|error while handling argument|has been removed" $L; then\n'

    + '    if [ -n "$OPT" ]; then OPT=""; echo "NOTE this llama-server does not know some options; started without them"; continue; fi\n'
    + '  fi\n'
    + '  if [ "$AUTO" = 1 ] && [ "$NGL" != 0 ]; then NGL=0; BK=cpu; echo "NOTE GPU did not start this model; using CPU"; continue; fi\n'
    + '  break\n'
    + 'done\n'
    + 'echo FAIL; tail -12 $L; exit 1';
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3352-3352 (roleScript)
function roleScript(r, m) { return meshScript(m, { port: ROLES[r].port, log: ROLES[r].log, kill: killPort(ROLES[r].port), noMm: true }); }

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3298-3320 (meshLoadNow)
function meshLoadNow(m) {
  return new Promise(function (resolve) {
    if (live) { live.status = "Freeing RAM, then loading " + m.name + "…"; paint(); }
    meshFreeRam();
    startDetached(MAIN_PORT, meshScript(m), 900).then(function (res) {
      if (res.why) { resolve({ ok: false, msg: termuxWhy(res.why) || res.why }); return; }
      const out = String(res.out || "");
      if (/READY/.test(out)) { m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
        /* 3.0.00: what the server runs with: speculative decoding (method or off), the file's MTP head, the GPU's matrix cores;
           a chat saved before the restart can come back from disk, the new server's slot is empty */
        const sp = out.match(/SPEC (\S+)/), mt = out.match(/MTP (\d)/), vk = out.match(/VKINFO ([^\n]*)/);
        m.specOn = sp ? sp[1] : ""; m.mtp = mt ? Number(mt[1]) : -1; m.vkinfo = vk ? vk[1].slice(0, 120) : (m.vkinfo || ""); m.moeOn = /MOE experts/.test(out);
        if (/SLOT_SAVED/.test(out) && X.slotPending) { X.slotSaved = X.slotSaved || {}; X.slotSaved[X.slotPending] = Date.now(); const ks = Object.keys(X.slotSaved).sort(function (a, b) { return X.slotSaved[b] - X.slotSaved[a]; }); ks.slice(50).forEach(function (k) { delete X.slotSaved[k]; }); }
        X.slotChat = ""; X.slotPending = "";
        const nc = out.match(/NCTX (\d+)/); m.nctx = nc ? Number(nc[1]) : 0; m.ctxAsked = meshTuneFor(m).ctx; m.sig = tuneSig(meshTuneFor(m)); X.mesh.loaded = m.id; m.missing = false; m.ran = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU"; m.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); watchSay(m.name + " is running" + (m.ran ? " (" + m.ran + ")" : ""), "info"); resolve({ ok: true }); return; }
      X.mesh.loaded = ""; saveX();
      if (/MISSING/.test(out) && OLD_BUILTIN.indexOf(m.id) >= 0) { X.mesh.models = X.mesh.models.filter(function (x) { return x !== m; }); saveX(); resolve({ ok: false, missing: true, msg: m.name + " was a built-in example and its file is not on the phone, so it was removed from the list." }); }
      else if (/MISSING/.test(out)) { m.missing = true; saveX(); resolve({ ok: false, missing: true, msg: m.name + (": the file is not on the phone (" + meshPath(m.file) + "). Fix the path in Models, or remove it.") }); }
      else if (/ARCH_UNKNOWN/.test(out)) { const a = out.match(/ARCH_UNKNOWN (\S+) ?(\S*)/) || []; resolve({ ok: false, msg: m.name + ": the llama.cpp that would run it (" + (a[2] || "llama-server") + ") does not know its architecture, " + (a[1] || "?") + ". In Tweaks › Ports give this port a build preset (GPU or CPU build) and press Build now: a build from today's llama.cpp knows it." }); }
      else { watchSay(m.name + " did not start", "error"); if (window.MeridianMoE) MeridianMoE.failed(m.id); resolve({ ok: false, msg: m.name + " did not start." + "\n```\n" + (out || "(no answer from the start script)").slice(-1500) + "\n```" }); }
    });
  });
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3461-3484 (roleStart)
/* start (or restart with another model or settings) one of them; one Termux job, like loading the main model */
function roleStart(r) {
  const m = roleModel(r);
  if (!m) return Promise.resolve({ ok: true });
  if (roleBusy) return Promise.resolve({ ok: false, msg: "Another model is starting." });
  roleBusy = r; meshFreeRam();
  return quietFirst().then(function () { return startDetached(ROLES[r].port, roleScript(r, m)); }).then(function (res) {
    roleBusy = "";
    const out = String(res.out || ""), p = pipeState();
    if (/READY/.test(out)) {
      const nc = out.match(/NCTX (\d+)/);
      p.up[r] = m.id; p.nctx[r] = nc ? Number(nc[1]) : 0; p.sig[r] = tuneSig(meshTuneFor(m)); p.ran[r] = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU";
      /* its adapters' ids, so a line 2 turn in Chat names its adapter the way a line 1 turn does */
      m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
      p.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); brainSync();
      return { ok: true };
    }
    p.up[r] = ""; p.nctx[r] = 0;
    if (/MISSING/.test(out)) { m.missing = true; p.note = m.name + ": the file is not on the phone."; }
    else p.note = m.name + " did not start as " + ROLES[r].title + ". " + (out.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 200) || res.out || "");
    saveX(); brainSync();
    return { ok: false, msg: p.note };
  });
}

// found: clean-meridian@5cc46d7 apps/chat/web/chat.js lines 3485-3489 (roleStop)
function roleStop(r) {
  const p = pipeState(); if (!p.up[r]) return Promise.resolve(true);
  p.up[r] = ""; p.nctx[r] = 0; saveX(); brainSync();
  return termuxRun(killPort(ROLES[r].port) + "echo STOPPED", 40).then(function (res) { return /STOPPED/.test(String(res.out || "")); });
}
