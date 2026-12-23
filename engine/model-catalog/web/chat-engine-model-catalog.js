/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* o (optional): { port, tu, log, kill, noMm } - the reader passes its own port, settings and log; the main model keeps
   the old behaviour (stop every llama-server first) unless a reader is running, then only the one on 8080 stops */
/* ---------- 3.0.00 LoRA adapters: one base model, an adapter per job, picked per request ----------
   A file named <base file name without .gguf and quant>.<slot>.lora.gguf in the models folders belongs to that base.
   llama-server loads every adapter of the base with --lora-init-without-apply (all at scale 0, so a request without a
   "lora" field is the plain base) and each request names the one it wants. If the adapters do not load (wrong base, bad
   file), the server starts without them and says so: the model never stays down because of an adapter. */
/* the 14 slots (one job or one or two subjects each) live in shared/web/meridian-adapters.js */

const JOB_HINT = { en: { 1: "hi, thanks, short chat", 2: "facts, short answers", 3: "code, files, explanations", 4: "long or complex work" } };
function jobHint(j) { return (JOB_HINT[uiLang()] || JOB_HINT.en)[j]; }
/* where a model's size came from (stored in English, shown in the page's language) */
function srcName(s) { return (s); }

const ADAPTER_SLOTS = (MeridianPage.need("adapters") && MeridianPage.need("adapters").SLOTS) || {};
let meshTileOpen = "";

function meshName(id) { const m = meshModels().find(function (x) { return x.id === id; }); return m ? m.name : id; }
function meshLevel(m) { const j = jobsOf(m); return Math.max.apply(null, j); }
/* folder: look only there (any folder on the phone); no folder: Termux ~/models first, then the usual places */
function scanModels(folder) {
  if (busy) { toast("Wait for the answer to finish"); return; }
  folder = typeof folder === "string" ? folder.trim().replace(/^~(?=\/|$)/, TERMUX_HOME).replace(/\/+$/, "") : "";
  if (folder && folder.charAt(0) !== "/") { toast("Type a full folder path, like /sdcard/Download or ~/models"); return; }
  X.mesh.scan = { busy: true, list: [], folder: folder }; paint();
  /* 2.6.18: the whole phone. Termux's home, all of shared storage (/sdcard) and any SD card or USB drive under /storage,
     every folder depth; Android/data and Android/obb (closed to other apps) and hidden caches are skipped, links are
     followed once (Termux's ~/storage/shared points into /sdcard). NOSTORAGE: Termux has no storage permission yet. */
  const want = folder ? [folder] : [TERMUX_HOME, "/sdcard"].concat(X.mesh.dir ? [X.mesh.dir] : []);
  const dirs = want.filter(function (d, k) { return d && want.indexOf(d) === k; }).map(sq).join(" ");
  /* 3.0.00: a typed folder has no extra drives; "true" keeps the { ...; ext; } group valid (an empty ext left "; ;", a shell
     syntax error, so "Find models" in a typed folder silently found nothing) */
  const ext = folder ? "true" : 'for v in /storage/*; do case "$v" in /storage/emulated|/storage/self) continue;; esac; [ -d "$v" ] && [ -r "$v" ] && echo "$v"; done';
  MeridianEngines.script('mkdir -p ' + sq(TERMUX_MODELS) + ' 2>/dev/null\n[ -r /sdcard/ ] && ls /sdcard/ >/dev/null 2>&1 || echo NOSTORAGE\n'
    + '{ for d in ' + dirs + '; do echo "$d"; done; ' + ext + '; } | while IFS= read -r d; do [ -d "$d" ] && find "$d" \\( -path "*/Android/data" -o -path "*/Android/obb" -o -path "*/.cache" -o -path "*/.git" -o -path "*/node_modules" -o -path "$HOME/storage" \\) -prune -o -type f -iname "*.gguf" \\( -iname "*.lora.gguf" -size +1M -o -size +20M \\) -print 2>/dev/null; done'
    + ' | while IFS= read -r f; do echo "GGUF|$(stat -c %s "$f" 2>/dev/null)|$(readlink -f "$f" 2>/dev/null || echo "$f")"; done | sort -u -t"|" -k3,3; echo SCAN_END', 200, { from: "models" }).then(function (r) {
    let list = String(r.out || "").split("\n").filter(function (l) { return l.indexOf("GGUF|") === 0; }).map(function (l) { const q = l.split("|"); return { bytes: Number(q[1]) || 0, path: q.slice(2).join("|") }; })
      .filter(function (f, i, a) { return a.findIndex(function (g) { return g.path === f.path; }) === i; });
    /* adapters (*.<slot>.lora.gguf) are not models: they go to X.mesh.adapters (full scans only) */
    const isAd = function (f) { return /\.lora\.gguf$/i.test(f.path); };
    /* Embedding GGUFs and rerankers are never chat/mesh candidates: they belong to the embedding port and the reranker */
    if (!folder && r.ok) X.mesh.semantic = list.filter(function (f) { return /embed|rerank/i.test(f.path) && !/\.lora\.gguf$|mmproj/i.test(f.path); });
    list = list.filter(function (f) { return !/embedding|rerank/i.test(f.path); });
    const ads = list.filter(isAd); list = list.filter(function (f) { return !isAd(f); });
    if (!folder && r.ok) X.mesh.adapters = ads.map(function (f) { const sl = (f.path.match(/\.([a-z][a-z-]*)\.lora\.gguf$/i) || [])[1] || ""; return { file: f.path, slot: sl.toLowerCase(), bytes: f.bytes }; }).filter(function (a) { return ADAPTER_SLOTS[a.slot]; });
    const noStore = /NOSTORAGE/.test(String(r.out || ""));
    const none = folder ? ("No .gguf files in " + folder + ".") : "No .gguf files found on the phone." + (noStore ? " Termux cannot read phone storage yet: in Termux run termux-setup-storage and allow it, then scan again." : "");
    X.mesh.scan = { busy: false, list: list, folder: folder, msg: r.ok ? (list.length ? (noStore && !folder ? "Only Termux's own folders were searched: run termux-setup-storage in Termux to include phone storage." : "") : none) : r.out };
    /* a full look also re-links a listed model whose file moved (same file name, found elsewhere) and only then calls
       it missing */
    /* 2.6.58: only a scan that ran to its end (SCAN_END) may call a model missing: a cut or empty answer from Termux
       (no storage permission yet, a killed job) used to mark every model missing at once */
    const complete = /(^|\n)SCAN_END\s*$/.test(String(r.out || "").replace(/\s+$/, "") + "\n");
    if (!folder && r.ok && complete) meshModels().forEach(function (m) {
      const at = meshPath(m.file);
      if (list.some(function (f) { return f.path === at; })) { m.missing = false; return; }
      const base = at.replace(/^.*\//, ""), moved = list.filter(function (f) { return f.path.replace(/^.*\//, "") === base; })[0];
      if (moved) { m.file = moved.path; m.missing = false; if (X.mesh.loaded === m.id) X.mesh.loaded = ""; }
      else m.missing = true;
    });
    saveX(); paint();
  });
}
function addModel(path, mmproj, bytes) {
  path = meshPath(path); if (!/\.gguf$/i.test(path)) { toast("Pick a .gguf file"); return; }
  if (/embedding|rerank/i.test(path)) { toast("Embedding models and rerankers are not chat models. They belong to the embedding port and the reranker (Tweaks › llama.cpp)."); return; }
  mmproj = String(mmproj || "").trim() ? meshPath(mmproj) : "";
  if (meshModels().some(function (m) { return meshPath(m.file) === path; })) { toast("Already in the list"); return; }
  const base = path.replace(/^.*\//, "").replace(/\.gguf$/i, "");
  const m = { id: uid(), name: base.replace(/[-_](Q\d.*|IQ\d.*|f16|bf16|fp16)$/i, "").replace(/^([A-Za-z]+)_(?=\1)/, "").replace(/_/g, " ").slice(0, 40), file: path, mmproj: String(mmproj || "").trim(), bytes: bytes || 0, tags: [], on: true };
  m.params = paramsOf(m); m.jobs = defaultJobs(m.params);
  X.mesh.models.push(m); saveX(); toast(m.name + " added · reading its size…"); paint();
  setTimeout(autoSizeNext, 400);
}
function xferModel(i, op, dest) {
  const m = X.mesh.models[i]; if (!m) return;
  if (busy) { toast("Wait for the answer to finish"); return; }
  dest = String(dest || "").trim().replace(/^~(?=\/|$)/, TERMUX_HOME).replace(/\/+$/, "");
  if (dest.charAt(0) !== "/") { toast("Type a full folder path, like ~/models or /sdcard/Download"); return; }
  const files = [meshPath(m.file)].concat(m.mmproj ? [meshPath(m.mmproj)] : []);
  if (files[0].replace(/\/[^\/]*$/, "") === dest) { toast(m.name + " is already in that folder"); return; }
  X.mesh.xfer = { i: i, op: op, dest: dest, busy: true }; paint();
  let sh = 'D=' + sq(dest) + '\nmkdir -p "$D" || { echo "XFER_FAIL Cannot make the folder $D"; exit 3; }\n';
  files.forEach(function (f) { sh += '[ -f ' + sq(f) + ' ] || { echo ' + sq("XFER_FAIL Not found: " + f) + '; exit 3; }\n'; });
  files.forEach(function (f) { sh += (op === "mv" ? "mv -f " : "cp -f ") + sq(f) + ' "$D/" 2>&1 || { echo XFER_FAIL; exit 4; }\n'; });
  MeridianEngines.script(sh + 'echo XFER_OK', 1800, { from: "models" }).then(function (r) {
    const out = String(r.out || "");
    if (r.ok && /XFER_OK/.test(out)) {
      m.file = dest + "/" + files[0].replace(/^.*\//, "");
      if (m.mmproj) m.mmproj = dest + "/" + files[1].replace(/^.*\//, "");
      m.missing = false; X.mesh.xfer = null; saveX();
      toast(op === "mv" ? m.name + " moved to " + dest : m.name + " copied to " + dest + ". Chat uses the copy; the original stays.");
    } else {
      const why = out.replace(/^[\s\S]*XFER_FAIL ?/, "").trim() || (r.ok ? "Termux stopped." : "Still working or Termux stopped. Tap Find models in a minute.");
      X.mesh.xfer = { i: i, op: op, dest: dest, busy: false, msg: why + (/denied/i.test(out) ? " Run termux-setup-storage in Termux once, then try again." : "") };
    }
    paint();
  });
}
/* one setting of a model in the list: its name, its size in billions (empty: read it from the file again), its vision
   file, or a setting of its tune (meshTuneSet) */
function meshSet(i, k, v) {
  const m = X.mesh.models[i]; if (!m) return;
  if (k === "name") { m.name = String(v).slice(0, 40) || m.name; saveX(); return; }
  if (k === "params") { const n = Number(String(v).replace(",", ".")); m.params = n > 0 ? n : undefined; m.paramsManual = n > 0; m.paramSrc = n > 0 ? "set by you" : ""; if (!(n > 0)) { m.meta = null; setTimeout(autoSizeNext, 300); } saveX(); return; }
  if (k === "mmproj") { m.mmproj = String(v).trim(); if (X.mesh.loaded === m.id) m.dirty = true; saveX(); return; }
  return meshTuneSet(m, k, v);
}
/* read the real size of models that were not read yet, one at a time, when Termux is free */
function autoSizeNext() {
  if (autoSizing || busy) return;
  const m = meshModels().find(function (x) { return !x.meta && !x.missing && !x.sizeTried && !x.paramsManual; }); if (!m) return;
  autoSizing = true; m.sizeTried = true;
  ggufRead(m, 90).then(function (r) {
    autoSizing = false;
    if (r.missing) { paint(); return; }
    if (!r.ok) { m.sizeTried = false; return; }
    const meta = r.meta;
    const est = paramsFromMeta(meta, m);
    if (est && !m.paramsManual) { const old = m.params; m.params = est.p; m.paramSrc = est.src; if (!m.jobsManual && Math.abs((old || 0) - est.p) > .3) m.jobs = defaultJobs(est.p); }
    saveX();
    if (est || meta) paint();   /* paint() keeps open sections open */
    if (est) toast(m.name + ": " + m.params + "B " + srcName(m.paramSrc || ""));
    setTimeout(autoSizeNext, 600);
  });
}
function dropOldBuiltins() {
  if (!X.mesh || X.v245m) return;
  const olds = meshModels().filter(function (m) { return OLD_BUILTIN.indexOf(m.id) >= 0; });
  if (!olds.length) { X.v245m = true; saveX(); return; }
  let linked = false; try { linked = !!MeridianPhone.termuxLinked(); } catch (e) {}
  if (!linked || busy) return;   /* checked again on the next start */
  MeridianEngines.script(olds.map(function (m) { return "[ -f " + sq(meshPath(m.file)) + " ] && echo HAVE " + m.id; }).join("\n") + "\ntrue", 30, { from: "models" }).then(function (r) {
    const have = String(r.out || "");
    if (/did not start/.test(have)) return;
    X.mesh.models = X.mesh.models.filter(function (m) { return OLD_BUILTIN.indexOf(m.id) < 0 || new RegExp("HAVE " + m.id + "\\b").test(have); });
    if (X.mesh.lock && !meshModels().some(function (m) { return m.id === X.mesh.lock; })) X.mesh.lock = "";
    if (X.mesh.loaded && !meshModels().some(function (m) { return m.id === X.mesh.loaded; })) X.mesh.loaded = "";
    X.v245m = true; saveX(); paint();
  });
}
/* the Models part of the Tweaks page (phone-page.js): the list, the mesh choices per chat, adding and downloading.
   Which model answers and its llama.cpp settings are on the Tweaks page itself. */
/* 3.0.32 where a model runs and on which llama.cpp, so the owner sees which models prefer which: "GPU · your build" */
function meshRunsOn(m) {
  const tu = meshTuneFor(m), ngl = Number(meshNgl(m, tu)), L = (m.meta && m.meta.layers) || 0;
  const side = tu.backend === "cpu" || ngl === 0 ? "CPU" : tu.backend === "gpu-ffn" ? "GPU+CPU (ffn on CPU)" : tu.backend === "gpu-attn" ? "GPU+CPU (attn on CPU)" : L && ngl < L ? "CPU+GPU" : "GPU";
  const bin = tu.bin === "build" ? "your build" : tu.bin === "package" ? "Termux package" : "";
  const at = X.autotune && X.autotune.last && X.autotune.last[m.id];
  return side + (bin ? " · " + bin : "") + (at && at.tg ? " · " + Number(at.tg).toFixed(1) + " t/s measured" : "");
}   /* 3.0.32 the model whose card is open over the tiles */
function meshListBody() {
  const ms = meshModels().slice().sort(bySize);
  const ch = meshChat(), nOn = ms.filter(modelOn).length;
  let h = '<p class="x-muted" id="xmeshscope">' + esc(!ch ? "Default for new chats" + " (" + (nOn + " on") + ")"
        : ch.meshOn ? ("This chat: its own models (" + nOn + " on)")
        : ("This chat uses the default (" + nOn + " on)")) + '</p>'
    + (ch && ms.length ? '<div class="x-btns"><button type="button" class="x-btn ghost" id="xmeshdef">' + esc("Make this the default for new chats") + '</button>'
        + (ch.meshOn ? '<button type="button" class="x-btn ghost" id="xmeshreset">' + esc("Back to the default") + '</button>' : '') + '</div>' : '');
  if (!ms.length) h += '<p class="x-muted">' + esc('No models yet. Tap "Find models on this phone" below.') + '</p>';
  /* 3.0.32 the models as small tiles, two in a row; a tap opens the model's whole card over them */
  if (ms.length) h += '<div class="x-tiles">' + ms.map(function (m) {
    const i = X.mesh.models.indexOf(m), jb = jobsOf(m), on = X.mesh.loaded === m.id, last = X.autotune && X.autotune.last && X.autotune.last[m.id];
    const q = (String(m.file || "").match(/[-_.](i?q\d[\w]*|f16|bf16)\.gguf$/i) || [])[1] || "";
    return '<button type="button" class="x-tile' + (on ? " on" : "") + (modelOn(m) ? "" : " off") + '" data-xmtile="' + esc(m.id) + '" title="' + esc(m.name) + '">'
      + '<b>' + esc(String(m.name).replace(/[-_.](i?q\d[\w]*|f16|bf16)$/i, "")) + '</b>'
      + '<small>' + paramsOf(m) + 'B' + (q ? " · " + esc(q.toUpperCase()) : "") + (m.bytes ? " · " + (m.bytes / 1073741824).toFixed(1) + " GB" : "") + '</small>'
      + '<span class="x-runs">' + esc(meshRunsOn(m).replace(/ · [\d.]+ t\/s measured$/, "")) + '</span>'
      + '<span class="x-tl2">' + (on ? '<i class="up"></i>running' : modelOn(m) ? "in mesh" : "off") + (last && last.tg ? ' · ' + Number(last.tg).toFixed(1) + ' t/s' : '') + '</span>'
      + '<span class="x-tj">' + jb.map(function (j) { return esc(jobName(j)); }).join(" · ") + '</span></button>';
  }).join("") + '</div>';
  const openTile = ms.filter(function (m) { return m.id === meshTileOpen; })[0];
  (openTile ? [openTile] : []).forEach(function (m) {
    const i = X.mesh.models.indexOf(m), tu = meshTuneFor(m), jb = jobsOf(m), pb = paramsOf(m);
    const sel = function (k, opts) { return '<select class="field" data-xmt="' + i + '|' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(tu[k]) === String(o[0]) ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select>'; };
    const hb = function (k) { return ' <button type="button" class="x-help" data-xhelp="' + k + '|' + i + '" aria-label="' + esc("Help") + '">?</button>'; };
    const num = function (k, lab, ph, mode) { return '<label class="x-muted"><span class="x-tl">' + lab + hb(k) + '</span><input class="field" data-xmt="' + i + '|' + k + '" inputmode="' + (mode || "numeric") + '" autocapitalize="off" value="' + esc(String(tu[k])) + '" placeholder="' + (ph || "") + '"></label>'; };
    h += '<div class="x-tilesheet" role="dialog" aria-label="' + esc(m.name) + '"><div class="x-card' + (X.mesh.loaded === m.id ? " on" : "") + '"><button type="button" class="x-tileback" data-xmtileclose="1" aria-label="' + esc("Back to the models") + '">‹ ' + esc("Models") + '</button><div class="x-cardh"><b>' + esc(m.name) + '</b><label class="x-muted">' + esc("In mesh") + ' <input type="checkbox" data-xmon="' + i + '"' + (modelOn(m) ? " checked" : "") + '></label></div>'
      + '<p class="x-runs" data-runs="' + esc(m.id) + '">' + esc(meshRunsOn(m)) + '</p>'
      /* 3.0.32 the model at a glance: how it is set, what it measured, its Index */
      + (function () {
        const at = X.autotune && X.autotune.last && X.autotune.last[m.id], ix = X.lab && X.lab.index && X.lab.index[m.name], br = (m.benchRuns || [])[0];
        const cell = function (k, v) { return '<div><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'; };
        return '<div class="x-glance">' + cell("Context", (tu.ctx >= 1024 ? Math.round(tu.ctx / 1024) + "K" : tu.ctx) + " · KV " + tu.ctk)
          + cell("Threads", tu.threads + (tu.cores ? " · cores " + tu.cores : ""))
          + cell("Writing", at && at.tg ? Number(at.tg).toFixed(1) + " t/s" : br && br.tg ? benchFmt(br.tg) + " t/s" : "not measured")
          + cell("Reading", at && at.pp ? Math.round(at.pp) + " t/s" : br && br.pp ? benchFmt(br.pp) + " t/s" : "not measured")
          + cell("Meridian Index", ix ? ix.bare + " → " + ix.meridian : "not run")
          + cell("Placement", meshSplit(m, tu).text.replace(/^All (\d+) layers on the GPU$/, "all $1 layers on GPU")) + '</div>'
          + '<div class="x-btns"><button type="button" class="x-btn" data-xmtune="' + esc(m.id) + '">' + esc("Auto-tweak this model") + '</button></div>';
      })()
      + '<p class="x-muted">' + pb + 'B' + (m.paramSrc ? ' <small style="opacity:.7">(' + esc(srcName(m.paramSrc)) + ')</small>' : (!m.meta && !m.missing && !m.paramsManual ? ' <small style="opacity:.7">(' + esc("reading size…") + ')</small>' : '')) + (m.bytes ? " · " + (m.bytes / 1073741824).toFixed(1) + " GB" : "") + (typeof meshMark === "function" && meshMark(m) === "running" ? " · " + esc("loaded on ") + (m.ran || "GPU") + (m.nctx ? " · context " + m.nctx : "") : (typeof meshMark === "function" && meshMark(m) ? " · " + esc(meshMark(m)) : "")) + (m.missing ? ' · <b style="color:#ff8a6a">' + esc("file not found") + '</b>' : "") + '<br><small style="word-break:break-all">' + esc(meshPath(m.file)) + (m.mmproj ? " + " + esc(meshPath(m.mmproj)) : "") + '</small></p>'
      + '<p class="x-muted" style="margin:6px 0 2px">' + esc("Answers") + '</p><div class="x-chips">' + [1, 2, 3, 4].map(function (j) { const on = jb.indexOf(j) >= 0; return '<button type="button" class="x-chip ' + (on ? "p" : "f") + '" data-xmjob="' + i + '|' + j + '" title="' + esc(jobHint(j)) + '">' + (on ? "✓ " : "") + esc(jobName(j)) + '</button>'; }).join("") + '</div>'
      + '<details class="x-mset"><summary>' + esc("Name and size") + '</summary>'
      + '<label class="x-muted">' + esc("Name") + '<input class="field" data-xmt="' + i + '|name" value="' + esc(m.name) + '"></label>'
      + '<label class="x-muted">' + esc("Size (billions)") + '<input class="field" data-xmt="' + i + '|params" inputmode="decimal" value="' + pb + '"></label>'
      + (m.note ? '<p class="x-muted">' + esc(m.note) + '</p>' : "")
      + '</details>'
      + benchCard(m)
      + '<div class="x-btns"><button type="button" class="x-btn ghost" data-xmload="' + i + '">' + esc("Load now") + '</button><button type="button" class="x-btn ghost" data-xmbench="' + i + '">' + esc("Speed test") + '</button><button type="button" class="x-btn ghost" data-xmdel="' + i + '">' + esc("Remove") + '</button></div>'
      + '<div class="x-btns"><button type="button" class="x-btn ghost" data-xmxfer="' + i + '|mv">' + esc("Move to…") + '</button><button type="button" class="x-btn ghost" data-xmxfer="' + i + '|cp">' + esc("Copy to…") + '</button></div>'
      + xferRow(m, i) + '</div></div>';
  });
  const sc = X.mesh.scan || {};
  h += '<p class="x-sec2">' + esc("Add a model") + '</p><div class="x-btns x-findrow"><button type="button" class="x-btn" id="xmscan"' + (sc.busy ? " disabled" : "") + '>' + esc(sc.busy && !sc.folder ? "Looking…" : "Find models on this phone") + '</button></div>'
    + '<p class="x-muted">' + esc("Looks in Termux ~/models first, then Download, Documents and the rest of the phone.") + '</p>'
    + '<div class="x-pathrow"><input class="field" id="xmlook" placeholder="' + esc("any folder: /sdcard/… or ~/…") + '" autocapitalize="off" value="' + esc(sc.folder || "") + '"><button type="button" class="x-btn ghost" id="xmlookgo"' + (sc.busy ? " disabled" : "") + '>' + esc(sc.busy && sc.folder ? "Looking…" : "Look here") + '</button></div>';
  if (sc.msg) h += '<p class="x-muted">' + esc(sc.msg) + '</p>';
  (sc.list || []).forEach(function (f, k) {
    const inList = meshModels().some(function (m) { return meshPath(m.file) === f.path; }), mm = /mmproj/i.test(f.path);
    h += '<div class="x-memrow"><span><b>' + esc(f.path.replace(/^.*\//, "")) + '</b><small style="word-break:break-all">' + (f.bytes / 1073741824).toFixed(2) + ' GB · ' + esc(f.path.replace(/\/[^\/]*$/, "")) + '</small></span><span class="x-mini">' + (inList ? esc("added") : mm ? esc("image projector") : '<button type="button" data-xmaddscan="' + k + '">' + esc("Add") + '</button>') + '</span></div>';
  });
  h += '<details class="x-mset"><summary>' + esc("Add one file by its path") + '</summary><input class="field" id="xmfile" placeholder="' + esc("~/models/model.gguf or /sdcard/…/model.gguf") + '" autocapitalize="off">'
    + '<div class="x-btns"><button type="button" class="x-btn ghost" id="xmadd">' + esc("Add this file") + '</button></div>'
    + '<label class="x-muted">' + esc("Default models folder (used for file names without a path)") + '</label><input class="field" id="xmeshdir" value="' + esc(X.mesh.dir) + '"></details>'
    + hfBody();
  return h;
}
/* a model file arrived (a download finished, chatFire("model-file")): it joins the list */
chatOn("model-file", function (f) { addModel(f.path, f.mmproj, f.bytes); });
