/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* the folder row of a model card, shown after Move to… or Copy to… */
/* ---------- 2.4.5: Hugging Face search. Files download into Termux (where the mesh runs), not into the app ---------- */
/* the Hugging Face connector's token, for gated and private models (only hf_ followed by letters and digits is used) */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("store.hfBody", function () { return hfBody; });
MeridianPage.provide("store.wireHf", function () { return wireHf; });

const hfUi = { q:"", repos:null, repo:"", files:null, msg:"", busy:false };

function hfAuth() { const t = String((X.conn && X.conn.hf && X.conn.hf.token) || ""); return /^hf_[A-Za-z0-9]+$/.test(t) ? "-H " + sq("Authorization: Bearer " + t) + " " : ""; }
function hfUrl(repo, path) { return "https://huggingface.co/" + repo + "/resolve/main/" + String(path).split("/").map(encodeURIComponent).join("/"); }
function hfParts(path) {   /* a split GGUF (name-00001-of-00003.gguf) is all of its parts */
  const m = String(path).match(/^(.*-)(\d{5})-of-(\d{5})(\.gguf)$/i); if (!m) return [path];
  const out = []; for (let k = 1; k <= Number(m[3]); k++) out.push(m[1] + String(k).padStart(5, "0") + "-of-" + m[3] + m[4]);
  return out;
}
function hfDir() { return String(X.mesh.dir || TERMUX_MODELS).replace(/\/+$/, ""); }
function hfCmd(f) {   /* the same download, to run by hand in Termux */
  return "mkdir -p " + sq(hfDir()) + " && cd " + sq(hfDir()) + " && " + hfParts(f.path).map(function (p) { return "curl -L --fail -C - " + hfAuth() + "-o " + sq(p.replace(/^.*\//, "")) + " " + sq(hfUrl(f.repo, p)); }).join(" && ");
}
/* the download goes on where it was when its connection breaks (a pause by the Governor, a change of network): 60 tries, 5 s
   apart; what the server refuses (curl's 22, 416 aside) is not tried again. Hugging Face says the file's SHA-256 in its answer
   (X-Linked-ETag, what huggingface_hub checks too): the finished file is compared with it before it gets its name. stay: the job that starts it stays while it
   runs, so the Governor knows a download runs and can really pause it, with everything under it */
function hfScript(f, stay) {
  const lines = hfParts(f.path).map(function (p) { const n = p.replace(/^.*\//, ""); return "n=0; until curl -L --fail -C - " + hfAuth() + "-o " + sq(n + ".part") + " " + sq(hfUrl(f.repo, p)) + "; do c=$?; n=$((n+1)); { [ $c = 22 ] || [ $n -ge 60 ]; } && { echo FAIL " + sq(n) + "; exit 1; }; sleep 5; done; W=$(curl -sI -m 30 " + hfAuth() + sq(hfUrl(f.repo, p)) + " | tr -d '\\r\"' | sed -n 's/^[Xx]-[Ll]inked-[Ee][Tt]ag: *\\([0-9a-f]\\{64\\}\\)$/\\1/p' | head -n 1); if [ -n \"$W\" ] && [ \"$(sha256sum " + sq(n + ".part") + " | cut -c1-64)\" != \"$W\" ]; then rm -f " + sq(n + ".part") + "; echo FAIL " + sq(n) + " did not match its checksum; exit 1; fi; [ -n \"$W\" ] || echo NOTE " + sq(n) + " came without a checksum; mv " + sq(n + ".part") + " " + sq(n); });
  return "mkdir -p " + sq(hfDir()) + " ~/.meridian\ncat > ~/.meridian/hf-dl.sh <<'MFEOF'\ncd " + sq(hfDir()) + " || exit 1\n" + lines.join("\n") + "\necho DONE\nMFEOF\n"
    + "setsid nohup sh ~/.meridian/hf-dl.sh > ~/.meridian/hf-dl.log 2>&1 &\nP=$!; echo $P > ~/.meridian/hf-dl.pid; echo STARTED" + (stay ? "; while kill -0 $P 2>/dev/null; do sleep 2; done" : "");
}
/* how much of a download has come: every part's file, finished or still .part, against the size Hugging Face gave */
function hfSizeCmd(d) {
  const names = (d.parts && d.parts.length ? d.parts : [d.file]).map(function (n) { return sq(n) + " " + sq(n + ".part"); }).join(" ");
  return "cd " + sq(hfDir()) + " 2>/dev/null; s=0; for f in " + names + "; do [ -f \"$f\" ] && s=$((s+$(stat -c %s \"$f\" 2>/dev/null || echo 0))); done; echo SIZE $s";
}
function hfWords(got, total) {
  const gb = function (b) { return b >= 1073741824 ? (b / 1073741824).toFixed(1) + " GB" : (b / 1048576).toFixed(1) + " MB"; };
  if (!total) return gb(got);
  return gb(got).replace(/ [MG]B$/, "") + " / " + gb(total) + " \u00b7 " + Math.min(100, Math.floor(got * 100 / total)) + " %";
}
/* the download on the work steps (front/steps): the pill and the thin bar along the top show how far it is, in every page
   of Chat, and Chat looks every 4 s by itself until it is done or stopped (owner, 2026-12-21: nothing showed it) */
let hfRun = null, hfStep = "", hfTimer = null;
function hfWatch() {
  const d = X.mesh.hfdl;
  if (!d) { if (hfTimer) { hfTimer.stop(); hfTimer = null; } return; }
  const sheet = MeridianPage.need("steps.sheet");   /* front/steps hands its sheet in (kernel/page) */
  if (!hfRun && sheet) { hfRun = sheet.begin("Models", "Download " + d.name); hfStep = hfRun.step("download", d.name, "into " + hfDir().replace(TERMUX_HOME, "~")); }
  if (!hfTimer && window.MeridianClock) hfTimer = MeridianClock.every(4, hfCheck, { name: "chat.hf-download" });
}
function hfFinish(ok, words) {
  if (hfRun) { hfRun.done(hfStep, ok, words); hfRun.end(ok, words); }
  hfRun = null; hfStep = "";
  if (hfTimer) { hfTimer.stop(); hfTimer = null; }
}
function hfCheck() {
  const d = X.mesh.hfdl; if (!d) { hfFinish(false, "Forgotten"); return; }
  MeridianEngines.script("tail -c 400 ~/.meridian/hf-dl.log 2>/dev/null | tr '\\r' '\\n' | grep -v '^\\s*$' | tail -n 2; grep -qs '^State:.*T' /proc/$(cat ~/.meridian/hf-dl.pid 2>/dev/null)/status && echo HELD; " + hfSizeCmd(d), 30, { from: "models" }).then(function (r) {
    const out = String(r.out || ""), size = Number((out.match(/SIZE (\d+)/) || [])[1] || 0), log = out.replace(/SIZE \d+\s*$/, "").trim();
    let done = "";
    if (/\bDONE\b/.test(log)) { X.mesh.hfdl = null; const path = hfDir() + "/" + d.file; if (!meshModels().some(function (m) { return meshPath(m.file) === path; })) chatFire("model-file", { path: path, mmproj: "", bytes: d.bytes }); done = "Downloaded and added: " + d.name; hfFinish(true, done); }
    else if (/\bFAIL\b/.test(log)) { d.msg = "The download stopped: " + log.replace(/\n?exit \d+\s*$/, "").trim().split("\n").pop().slice(0, 120); hfFinish(false, d.msg); }
    else {
      d.got = size; d.msg = (/\bHELD\b/.test(log) ? "Paused by Core until the phone has room again: " : "Downloading: ") + hfWords(size, d.bytes);
      if (hfRun) hfRun.progress(hfStep, hfWords(size, d.bytes), d.bytes ? Math.min(1, size / d.bytes) : null);
    }
    saveX(); paint(); if (done) toast(done);
  });
}
function hfBody() {
  hfWatch();   /* a download started before Chat was closed goes on showing when Chat opens again */
  const vpnTxt = cfg.vpnOnly ? " VPN-only is on: the search needs an active VPN." : "";
  let h = (MeridianPage.need("shell.links") ? '<p class="x-sec2">Browse</p>' + MeridianPage.need("shell.links").row("models") : '') + '<p class="x-sec2">Get a model from Hugging Face</p>'
    + '<p class="x-muted">Search here, pick a file, it downloads straight into ' + esc(hfDir().replace(TERMUX_HOME, "~")) + ' and joins your list. A huggingface.co link pasted in the box works too.' + esc(vpnTxt) + '</p>'
    + '<div class="x-pathrow"><input class="field" id="hf-q" placeholder="e.g. 1b instruct, or a huggingface.co link" autocapitalize="off" value="' + esc(hfUi.q) + '"><button type="button" class="x-btn ghost" id="hf-search"' + (hfUi.busy ? " disabled" : "") + '>' + (hfUi.busy ? "Searching…" : "Search") + '</button></div>';
  const d = X.mesh.hfdl;
  if (d) h += '<div class="x-card"><div class="x-cardh"><b>' + esc(d.name) + '</b><span>' + (d.bytes ? (d.bytes / 1073741824).toFixed(1) + " GB" : "") + '</span></div><p class="x-muted">' + esc(d.msg || "Downloading in Termux. Keep Termux running.") + '</p>'
    + '<div class="x-btns"><button type="button" class="x-btn ghost" id="hfcheck">Check download</button><button type="button" class="x-btn ghost" id="hfclear">Forget</button></div></div>';
  if (hfUi.msg) h += '<p class="x-muted">' + esc(hfUi.msg) + '</p>';
  if (hfUi.files && hfUi.repo) {
    h += '<p class="x-sec2">' + esc(hfUi.repo) + '</p><div class="x-btns"><button type="button" class="x-btn ghost" id="hfback">Back to results</button></div>';
    if (!hfUi.files.length) h += '<p class="x-muted">No GGUF files in this repository.</p>';
    hfUi.files.forEach(function (f, i) {
      h += '<div class="x-card"><div class="x-cardh"><b style="word-break:break-all">' + esc(f.name) + '</b><span>' + (f.bytes ? (f.bytes / 1073741824).toFixed(1) + " GB" : "") + '</span></div>'
        + '<p class="x-muted">' + esc([f.quant, f.fit === "too_big" ? "too big for this phone" : f.fit === "tight" ? "tight: may be slow" : f.fit === "fits" ? "fits this phone" : "", f.split ? hfParts(f.path).length + " parts" : "", MeridianPage.need("bench.modellab") ? MeridianPage.need("bench.modellab").badge(f.name) : ""].filter(Boolean).join(" · ")) + '</p>'
        + '<div class="x-btns"><button type="button" class="x-btn ghost" data-hfget="' + i + '"' + (d ? " disabled" : "") + '>Download to Termux</button><button type="button" class="x-btn ghost" data-hfcopy="' + i + '">Copy command</button></div></div>';
    });
  } else if (hfUi.repos) {
    if (!hfUi.repos.length) h += '<p class="x-muted">No GGUF repositories found.</p>';
    hfUi.repos.forEach(function (r, i) {
      h += '<div class="x-card"><div class="x-cardh"><b style="word-break:break-all">' + esc(r.id) + '</b><span>' + Number(r.downloads || 0).toLocaleString() + '</span></div>'
        + (r.gated ? '<p class="x-muted">Gated: download it in the browser, then Look here: /sdcard/Download.</p>' : '')
        + (MeridianPage.need("bench.modellab") && MeridianPage.need("bench.modellab").badge(r.id) ? '<p class="x-muted">' + esc(MeridianPage.need("bench.modellab").badge(r.id)) + '</p>' : '')
        + '<div class="x-btns"><button type="button" class="x-btn ghost" data-hfrepo="' + i + '">Show files</button></div></div>';
    });
  }
  return h;
}
/* a huggingface.co link: a repository, or one file in it (blob or resolve) */
function hfLink(q) {
  const m = String(q).trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:huggingface\.co|hf\.co)\/([\w.-]+\/[\w.-]+)(?:\/(?:blob|resolve)\/[^\/]+\/(.+?\.gguf))?(?:[?#].*)?\/?$/i);
  if (!m || /^(models|datasets|spaces|docs)\//i.test(m[1])) return null;
  return { repo: m[1], path: m[2] ? decodeURIComponent(m[2]) : "" };
}
function wireHf() {
  const $ = function (id) { return document.getElementById(id); };
  const on = function (id, fn) { const el = $(id); if (el) el.onclick = fn; };
  const vpn = !!cfg.vpnOnly;
  const go = function () {
    const q = $("hf-q"); hfUi.q = (q && q.value || "").trim(); if (!hfUi.q) return;
    const ln = hfLink(hfUi.q);
    if (ln && ln.path) { hfUi.repo = ln.repo; hfUi.files = [{ name: ln.path.replace(/^.*\//, ""), path: ln.path, repo: ln.repo, bytes: 0, quant: "", split: hfParts(ln.path).length > 1 }]; hfUi.msg = ""; paint(); return; }
    hfUi.busy = true; hfUi.files = null; hfUi.repo = ""; hfUi.msg = ""; paint();
    const off = window.MeridianOffline ? MeridianOffline("https://huggingface.co/") : "";
    if (off) { hfUi.busy = false; hfUi.msg = off; paint(); return; }
    try { if (ln) MeridianPhone.hfFiles(ln.repo, vpn); else MeridianPhone.hfSearch(hfUi.q, vpn); } catch (e) { hfUi.busy = false; hfUi.msg = "Search is not available in this build"; paint(); }
  };
  on("hf-search", go);
  const q = $("hf-q"); if (q) q.onkeydown = function (e) { if (e.key === "Enter") go(); };
  on("hfback", function () { hfUi.files = null; hfUi.repo = ""; paint(); });
  on("hfcheck", hfCheck);
  on("hfclear", function () { X.mesh.hfdl = null; hfFinish(false, "Forgotten"); saveX(); paint(); });
  document.querySelectorAll("[data-hfrepo]").forEach(function (b) { b.onclick = function () { const r = hfUi.repos[Number(b.getAttribute("data-hfrepo"))]; if (!r) return; hfUi.busy = true; hfUi.msg = "Loading files…"; paint(); try { MeridianPhone.hfFiles(r.id, vpn); } catch (e) { hfUi.busy = false; } }; });
  document.querySelectorAll("[data-hfcopy]").forEach(function (b) { b.onclick = function () { const f = hfUi.files[Number(b.getAttribute("data-hfcopy"))]; if (!f) return; const cmd = hfCmd(f); try { MeridianPhone.clip(cmd); toast("Copied. Paste it in Termux, then tap Find models."); } catch (e) { toast(cmd); } }; });
  document.querySelectorAll("[data-hfget]").forEach(function (b) { b.onclick = function () {
    const f = hfUi.files[Number(b.getAttribute("data-hfget"))]; if (!f || X.mesh.hfdl) return;
    const off = window.MeridianOffline ? MeridianOffline("https://huggingface.co/") : ""; if (off) { toast(off); return; }
    /* with Core the job stays as long as the download; its answer comes at once only when it was not started */
    const stay = !!(window.MeridianJobs && MeridianJobs.available()), job = MeridianEngines.script(hfScript(f, stay), stay ? 21000 : 30, { from: "models", kind: "download", quiet: stay });
    (stay ? Promise.race([job, new Promise(function (ok) { setTimeout(function () { ok({ out: "STARTED" }); }, 2500); })]) : job).then(function (r) {
      if (!/STARTED/.test(String(r.out || ""))) { toast(String(r.out || "Termux did not start the download").split("\n")[0]); return; }
      X.mesh.hfdl = { name: f.name, file: String(f.path).replace(/^.*\//, ""), parts: hfParts(f.path).map(function (p) { return p.replace(/^.*\//, ""); }), bytes: f.bytes || 0, msg: "" }; saveX();
      hfWatch();
      paint(); toast("Downloading " + f.name + " in Termux");
    });
  }; });
}
/* index.html calls this when search results arrive; Settings opens this sheet with the Local models… button */
function hfRepaint() { if (xsheet === "phone" || xsheet === "lab") paint(); }
function xferRow(m, i) {
  const x = X.mesh.xfer; if (!x || x.i !== i) return "";
  const mv = x.op === "mv", here = meshPath(m.file).replace(/\/[^\/]*$/, "");
  if (x.busy) return '<p class="x-muted">' + esc((mv ? "Moving to " : "Copying to ") + x.dest + "… big files take a few minutes. Keep Chat open.") + '</p>';
  const picks = [["Termux ~/models", TERMUX_MODELS], ["Download", "/sdcard/Download"], ["Documents", "/sdcard/Documents"]].filter(function (p) { return p[1] !== here; });
  const dest = x.dest && x.dest !== here ? x.dest : picks[0][1];
  return '<div class="x-xfer"><label class="x-muted">' + esc((mv ? "Move " : "Copy ") + m.name + (m.mmproj ? " and its image projector" : "") + " to") + '</label>'
    + '<input class="field" id="xmxdest" value="' + esc(dest) + '" autocapitalize="off">'
    + '<div class="x-chips">' + picks.map(function (p) { return '<button type="button" class="x-chip" data-xmxpick="' + esc(p[1]) + '">' + esc(p[0]) + '</button>'; }).join("") + '</div>'
    + (x.msg ? '<p class="x-muted">' + esc(x.msg) + '</p>' : "")
    + '<div class="x-btns"><button type="button" class="x-btn" id="xmxgo">' + esc(mv ? "Move here" : "Copy here") + '</button><button type="button" class="x-btn ghost" id="xmxno">' + esc("Cancel") + '</button></div></div>';
}

/* a download started before Chat was closed shows again as soon as Chat opens (the store sheet need not be open) */
document.addEventListener("DOMContentLoaded", function () { try { hfWatch(); } catch (e) { } });
