/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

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
function meshTune() {
  const t = X.mesh.tune || {};
  return { threads: Number(t.threads) || 2, ngl: t.ngl == null || t.ngl === "" ? 99 : Number(t.ngl), ctx: Number(t.ctx) || 8192, think: !!t.think, freeRam: t.freeRam !== false, auto: t.auto !== false,
    n: /^\d+$/.test(String(t.n)) ? String(t.n) : "", heatC: Number(t.heatC) >= 30 ? Number(t.heatC) : 0 };   /* 0 = off until the owner sets it */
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
/* memory: the prompt cache in RAM (--cache-ram, a phone-sized 2048 MiB unless the owner sets it), chats kept on disk
   (--slot-save-path, oldest dropped past the disk cap), and MoE experts left in mapped memory that can stream from storage
   (--cpu-moe) when a MoE model runs on the GPU and no expert placement was set by hand */
function slotsOn(tu) { return !(tu && tu.adv && tu.adv.slots === "off"); }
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
