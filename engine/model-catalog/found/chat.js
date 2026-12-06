// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2473-2473 (meshPath)
function meshPath(f) { f = String(f || "").trim().replace(/^~(?=\/|$)/, TERMUX_HOME); return f.charAt(0) === "/" ? f : String(X.mesh.dir || "").replace(/\/+$/, "") + "/" + f; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2532-2533 (isEmbeddingModel)
/* 3.0.36 embedding models and rerankers never chat: they sit on their own ports (8085 embedding, started by Core with search; 8089 reranker, woken by 8086) */
function isEmbeddingModel(m) { return /embedding|rerank/i.test(String((m && m.file) || "") + " " + String((m && m.name) || "")); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2534-2534 (meshModels)
function meshModels() { return ((X.mesh && X.mesh.models) || []).filter(function (m) { return !isEmbeddingModel(m); }); }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2535-2535 (meshName)
function meshName(id) { const m = meshModels().find(function (x) { return x.id === id; }); return m ? m.name : id; }

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3088-3131 (scanModels)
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
  termuxRun('mkdir -p ' + sq(TERMUX_MODELS) + ' 2>/dev/null\n[ -r /sdcard/ ] && ls /sdcard/ >/dev/null 2>&1 || echo NOSTORAGE\n'
    + '{ for d in ' + dirs + '; do echo "$d"; done; ' + ext + '; } | while IFS= read -r d; do [ -d "$d" ] && find "$d" \\( -path "*/Android/data" -o -path "*/Android/obb" -o -path "*/.cache" -o -path "*/.git" -o -path "*/node_modules" -o -path "$HOME/storage" \\) -prune -o -type f -iname "*.gguf" \\( -iname "*.lora.gguf" -size +1M -o -size +20M \\) -print 2>/dev/null; done'
    + ' | while IFS= read -r f; do echo "GGUF|$(stat -c %s "$f" 2>/dev/null)|$(readlink -f "$f" 2>/dev/null || echo "$f")"; done | sort -u -t"|" -k3,3; echo SCAN_END', 400).then(function (r) {
    let list = String(r.out || "").split("\n").filter(function (l) { return l.indexOf("GGUF|") === 0; }).map(function (l) { const q = l.split("|"); return { bytes: Number(q[1]) || 0, path: q.slice(2).join("|") }; })
      .filter(function (f, i, a) { return a.findIndex(function (g) { return g.path === f.path; }) === i; });
    /* adapters (*.<slot>.lora.gguf) are not models: they go to X.mesh.adapters (full scans only) */
    const isAd = function (f) { return /\.lora\.gguf$/i.test(f.path); };
    /* Embedding GGUFs and rerankers are never chat/mesh candidates: they belong to 8085 (embedding) and 8089 (reranker), 3.0.37 */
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

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3132-3142 (addModel)
function addModel(path, mmproj, bytes) {
  path = meshPath(path); if (!/\.gguf$/i.test(path)) { toast("Pick a .gguf file"); return; }
  if (/embedding|rerank/i.test(path)) { toast("Embedding models belong to 8085, rerankers to 8089 (Tweaks › llama.cpp)."); return; }
  mmproj = String(mmproj || "").trim() ? meshPath(mmproj) : "";
  if (meshModels().some(function (m) { return meshPath(m.file) === path; })) { toast("Already in the list"); return; }
  const base = path.replace(/^.*\//, "").replace(/\.gguf$/i, "");
  const m = { id: uid(), name: base.replace(/[-_](Q\d.*|IQ\d.*|f16|bf16|fp16)$/i, "").replace(/^([A-Za-z]+)_(?=\1)/, "").replace(/_/g, " ").slice(0, 40), file: path, mmproj: String(mmproj || "").trim(), bytes: bytes || 0, tags: [], on: true };
  m.params = paramsOf(m); m.jobs = defaultJobs(m.params);
  X.mesh.models.push(m); saveX(); toast(m.name + " added · reading its size…"); paint();
  setTimeout(autoSizeNext, 400);
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3143-3167 (xferModel)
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
  termuxRun(sh + 'echo XFER_OK', 3600).then(function (r) {
    const out = String(r.out || "");
    if (r.ok && /XFER_OK/.test(out)) {
      m.file = dest + "/" + files[0].replace(/^.*\//, "");
      if (m.mmproj) m.mmproj = dest + "/" + files[1].replace(/^.*\//, "");
      m.missing = false; X.mesh.xfer = null; saveX();
      toast(op === "mv" ? m.name + " moved to " + dest : m.name + " copied to " + dest + ". Chat uses the copy; the original stays.");
    } else {
      const why = out.replace(/[\s\S]*XFER_FAIL ?/, "").trim() || (r.ok ? "Termux stopped." : "Still working or Termux stopped. Tap Find models in a minute.");
      X.mesh.xfer = { i: i, op: op, dest: dest, busy: false, msg: why + (/denied/i.test(out) ? " Run termux-setup-storage in Termux once, then try again." : "") };
    }
    paint();
  });
}

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 3170-3188 (autoSizeNext)
function autoSizeNext() {
  if (autoSizing || busy) return;
  const m = meshModels().find(function (x) { return !x.meta && !x.missing && !x.sizeTried && !x.paramsManual; }); if (!m) return;
  autoSizing = true; m.sizeTried = true;
  termuxRun('F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo MISSING; exit 3; }\necho "SIZE $(stat -c %s "$F")"\necho -n "B64 "; head -c 65536 "$F" | base64 | tr -d "\\n"; echo', 90).then(function (r) {
    autoSizing = false;
    const o = String(r.out || "");
    if (/MISSING/.test(o)) { m.missing = true; saveX(); paint(); return; }
    if (!r.ok) { m.sizeTried = false; return; }
    const sz = (o.match(/SIZE (\d+)/) || [])[1]; if (sz) m.bytes = Number(sz);
    const meta = ggufMeta((o.match(/B64 ([A-Za-z0-9+\/=]+)/) || [])[1]); if (meta) m.meta = meta;
    const est = paramsFromMeta(meta, m);
    if (est && !m.paramsManual) { const old = m.params; m.params = est.p; m.paramSrc = est.src; if (!m.jobsManual && Math.abs((old || 0) - est.p) > .3) m.jobs = defaultJobs(est.p); }
    saveX();
    if (est || meta) paint();   /* paint() keeps open sections open */
    if (est) toast(m.name + ": " + m.params + "B " + srcName(m.paramSrc || ""));
    setTimeout(autoSizeNext, 600);
  });
}
