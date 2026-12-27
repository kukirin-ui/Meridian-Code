/* Chat · Storage (3.0.00): the phone's files from inside the app, through Termux (so it reaches everything Termux can:
   its home, ~/storage/shared = the phone's storage, Download, DCIM, the models).
   Top: free space (Termux home and phone storage). Places: Home, Download, Models, Meridian, Phone, Camera, Documents,
   Trash, plus two smart lists: Big files (over 50 MB) and Recent (changed in the last 3 days). A filter box narrows the
   list; "Find" searches by name under the current place. Each row: size and date. A file opens a card with Read,
   Attach to chat, Copy path, Rename, Move, Duplicate and Delete. Delete moves to ~/.meridian/trash (Restore brings it
   back; only "Empty trash" deletes for good, after a confirm). Every path goes to the shell single-quoted.
   Uses Chat's globals: toast, paint, esc, svg, onPicked, mfConfirm. */
(function (W) {
  "use strict";
  var HOME = "/data/data/com.termux/files/home";
  var TRASH = HOME + "/.meridian/trash";
  var PLACES = [
    { id: "home", label: "Home", path: HOME },
    { id: "dl", label: "Download", path: HOME + "/storage/downloads" },
    { id: "models", label: "Models", path: HOME + "/models" },
    { id: "meridian", label: "Meridian", path: HOME + "/.meridian" },
    { id: "phone", label: "Phone", path: HOME + "/storage/shared" },
    { id: "dcim", label: "Camera", path: HOME + "/storage/dcim" },
    { id: "docs", label: "Documents", path: HOME + "/storage/shared/Documents" },
    { id: "trash", label: "Trash", path: TRASH },
    { id: "big", label: "Big files", smart: "big" },
    { id: "recent", label: "Recent", smart: "recent" }
  ];
  var S = { place: "home", cwd: HOME, rows: [], busy: false, err: "", filter: "", sel: null, text: null, space: null, find: "" };

  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function size(n) { n = Number(n) || 0; return n >= 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " B"; }
  function date(t) { var d = new Date(Number(t) * 1000); if (isNaN(d)) return ""; var now = Date.now(); return now - d < 86400000 ? d.toTimeString().slice(0, 5) : d.toISOString().slice(0, 10); }
  function short(p) { return String(p).replace(HOME + "/storage/shared", "Phone").replace(HOME, "~"); }
  function kind(n) { var e = (String(n).match(/\.([a-z0-9]+)$/i) || [])[1] || ""; e = e.toLowerCase();
    return /^(gguf|bin|safetensors)$/.test(e) ? "model" : /^(jpg|jpeg|png|webp|gif|heic)$/.test(e) ? "img" : /^(zip|tar|gz|xz|7z|apk)$/.test(e) ? "zip" : "file"; }

  /* rows "type|bytes|mtime|path" from stat; folders first, then by name */
  function parse(out) {
    return String(out || "").split("\n").map(function (l) { var p = l.split("|"); if (p.length < 4) return null;
      return { dir: /directory/.test(p[0]), link: /link/.test(p[0]), bytes: Number(p[1]) || 0, t: Number(p[2]) || 0, path: p.slice(3).join("|") }; })
      .filter(Boolean);
  }
  function run(sh, polls) { return MeridianEngines.script(sh, (polls || 120) / 2, { from: "models" }); }

  /* free space is Core's reading (tlm.phone disk: /data holds Termux's home, and shared storage) */
  function spaceLoad() {
    var T = W.MeridianTelemetry; if (!T) { S.space = null; return; }
    T.next(function (d) {
      var k = (d && d.disk) || {}, l = [];
      if (k.dataTotal != null) l.push({ total: k.dataTotal * 1024, used: (k.dataTotal - k.dataFree) * 1024, free: k.dataFree * 1024, at: "/data" });
      if (k.sharedTotal != null) l.push({ total: k.sharedTotal * 1024, used: (k.sharedTotal - k.sharedFree) * 1024, free: k.sharedFree * 1024, at: "/storage/emulated" });
      S.space = l.length ? l : null; W.paint();
    });
  }
  function list() {
    S.busy = true; S.err = ""; S.sel = null; S.text = null; W.paint();
    var pl = PLACES.filter(function (p) { return p.id === S.place; })[0] || PLACES[0], sh;
    var st = 'stat -L -c "%F|%s|%Y|%n" -- "$f" 2>/dev/null || stat -c "%F|%s|%Y|%n" -- "$f"';
    if (S.find) sh = 'cd ' + q(S.cwd) + ' 2>/dev/null || { echo NODIR; exit 2; }; find . -maxdepth 6 -iname ' + q("*" + S.find + "*") + ' 2>/dev/null | head -200 | while IFS= read -r f; do f="$PWD/${f#./}"; ' + st + '; done';
    else if (pl.smart === "big") sh = 'for d in ' + q(HOME) + ' ' + q(HOME + "/storage/shared") + '; do find -L "$d" -xdev -type f -size +50M 2>/dev/null; done | sort -u | head -300 | while IFS= read -r f; do ' + st + '; done | sort -t"|" -k2,2nr | head -60';
    else if (pl.smart === "recent") sh = 'for d in ' + q(HOME) + ' ' + q(HOME + "/storage/shared") + '; do find -L "$d" -xdev -type f -mtime -3 -not -path "*/.*cache*" 2>/dev/null; done | sort -u | head -400 | while IFS= read -r f; do ' + st + '; done | sort -t"|" -k3,3nr | head -80';
    else sh = 'cd ' + q(S.cwd) + ' 2>/dev/null || { echo NODIR; exit 2; }; for f in "$PWD"/* "$PWD"/.[!.]*; do [ -e "$f" ] || [ -L "$f" ] || continue; ' + st + '; done';
    run(sh, 240).then(function (r) {
      S.busy = false;
      var o = String(r.out || "");
      if (/NODIR/.test(o)) { S.err = short(S.cwd) + " is not there" + (/storage/.test(S.cwd) ? " (in Termux run termux-setup-storage once)" : "") + "."; S.rows = []; }
      else if (!r.ok) { S.err = o.split("\n")[0] || "Termux did not answer."; S.rows = []; }
      else S.rows = parse(o).filter(function (r) { return S.place !== "trash" || !/\/\.[^\/]*\.from$/.test(r.path); }).sort(function (a, b) { return pl.smart || S.find ? 0 : (b.dir - a.dir) || (a.path.toLowerCase() < b.path.toLowerCase() ? -1 : 1); });
      W.paint();
    });
  }
  function go(place) {
    var pl = PLACES.filter(function (p) { return p.id === place; })[0]; if (!pl) return;
    S.place = place; S.find = ""; S.filter = ""; if (pl.path) S.cwd = pl.path;
    if (place === "trash") run('mkdir -p ' + q(TRASH), 20).then(list); else list();
  }
  function open(path) { S.cwd = path; S.find = ""; S.filter = ""; list(); }

  function body() {
    if (!S.space && !S.spaceAsked) { S.spaceAsked = true; spaceLoad(); }
    if (!S.rows.length && !S.busy && !S.err && !S.loaded) { S.loaded = true; setTimeout(list, 0); }
    var h = "";
    if (S.space) h += S.space.map(function (s) { var pc = s.total ? Math.round(s.used / s.total * 100) : 0;
      return '<div class="st-space"><div class="st-sp-h"><b>' + (s.at === "/storage/emulated" || /emulated/.test(s.at) ? "Phone storage" : "Termux") + '</b><span>' + size(s.free) + ' free of ' + size(s.total) + '</span></div><div class="st-bar"><i style="width:' + pc + '%"></i></div></div>'; }).join("");
    h += '<div class="st-places">' + PLACES.map(function (p) { return '<button type="button" class="st-chip' + (S.place === p.id ? " on" : "") + '" data-stp="' + p.id + '">' + W.esc(p.label) + '</button>'; }).join("") + '</div>';
    var pl = PLACES.filter(function (p) { return p.id === S.place; })[0] || PLACES[0];
    var where = pl.smart ? pl.label + (pl.smart === "big" ? " · over 50 MB, biggest first" : " · changed in the last 3 days") : short(S.cwd);
    h += '<div class="st-path"><b>' + W.esc(S.find ? "Find “" + S.find + "” in " + short(S.cwd) : where) + '</b>'
      + (!pl.smart && S.cwd !== pl.path && S.cwd !== "/" ? '<button type="button" class="x-btn ghost" id="st-up">Up</button>' : '')
      + '<button type="button" class="x-btn ghost" id="st-ref">Refresh</button></div>';
    h += '<div class="x-pathrow"><input class="field" id="st-filter" placeholder="Filter this list, or a name to find below here" autocapitalize="off" value="' + W.esc(S.filter) + '"><button type="button" class="x-btn ghost" id="st-find">Find</button></div>';
    if (S.sel) return h + card();
    if (S.busy) return h + '<p class="x-muted">Reading…</p>';
    if (S.err) return h + '<p class="x-warn">' + W.esc(S.err) + '</p>';
    var f = S.filter.toLowerCase(), rows = S.rows.filter(function (r) { return !f || r.path.toLowerCase().indexOf(f) >= 0; });
    if (!rows.length) return h + '<p class="x-muted">' + (S.place === "trash" ? "Trash is empty." : "Nothing here.") + '</p>';
    h += '<div class="st-list">' + rows.map(function (r, i) {
      var name = pl.smart || S.find ? short(r.path) : r.path.replace(/^.*\//, "");
      if (S.place === "trash") name = name.replace(/^[a-z0-9]+__/, "");
      return '<button type="button" class="st-row" data-sti="' + S.rows.indexOf(r) + '">' + W.svg(r.dir ? "folder" : kind(r.path) === "img" ? "img" : kind(r.path) === "zip" ? "zip" : "file")
        + '<span class="st-n">' + W.esc(name) + (r.dir ? "/" : "") + '</span><span class="st-m">' + (r.dir ? "" : size(r.bytes) + " · ") + date(r.t) + '</span></button>'; }).join("") + '</div>';
    if (S.place === "trash") h += '<div class="x-btns"><button type="button" class="x-btn ghost danger" id="st-empty">Empty trash</button></div>';
    return h;
  }
  function card() {
    var r = S.sel, name = r.path.replace(/^.*\//, ""), inTrash = r.path.indexOf(TRASH + "/") === 0;
    var h = '<div class="x-card"><div class="x-cardh"><b style="word-break:break-all">' + W.esc(name) + '</b><span>' + size(r.bytes) + '</span></div>'
      + '<p class="x-muted" style="word-break:break-all">' + W.esc(short(r.path)) + ' · ' + date(r.t) + '</p><div class="x-btns">'
      + (inTrash ? '<button type="button" class="x-btn" id="st-restore">Restore</button>'
        : '<button type="button" class="x-btn ghost" id="st-read">Read</button><button type="button" class="x-btn ghost" id="st-att">Attach to chat</button>'
          + '<button type="button" class="x-btn ghost" id="st-copy">Copy path</button><button type="button" class="x-btn ghost" id="st-ren">Rename</button>'
          + '<button type="button" class="x-btn ghost" id="st-mv">Move</button><button type="button" class="x-btn ghost" id="st-dup">Duplicate</button>'
          + '<button type="button" class="x-btn ghost danger" id="st-del">Delete</button>')
      + '<button type="button" class="x-btn ghost" id="st-back">Back</button></div></div>';
    if (S.text != null) h += '<pre class="x-pre st-pre">' + W.esc(S.text) + '</pre>';
    return h;
  }
  function act(sh, done) { run(sh, 120).then(function (r) { var o = String(r.out || "").trim(); if (/^ERR/m.test(o) || !r.ok) W.toast(o.replace(/\n?exit \d+\s*$/, "").trim().split("\n").pop() || "It did not work"); else if (done) W.toast(done); list(); }); }

  function wire() {
    var $ = function (id) { return document.getElementById(id); }, on = function (id, f) { var e = $(id); if (e) e.onclick = f; };
    document.querySelectorAll("[data-stp]").forEach(function (b) { b.onclick = function () { go(b.getAttribute("data-stp")); }; });
    document.querySelectorAll("[data-sti]").forEach(function (b) { b.onclick = function () { var r = S.rows[Number(b.getAttribute("data-sti"))]; if (!r) return; if (r.dir) open(r.path); else { S.sel = r; S.text = null; W.paint(); } }; });
    var fi = $("st-filter"); if (fi) fi.oninput = function () { S.filter = fi.value; var l = document.querySelector(".st-list"); if (l) l.querySelectorAll(".st-row").forEach(function (row) { row.style.display = !S.filter || row.textContent.toLowerCase().indexOf(S.filter.toLowerCase()) >= 0 ? "" : "none"; }); };
    on("st-find", function () { var v = ($("st-filter") || {}).value || ""; v = v.trim(); if (!v) { W.toast("Type a name to find"); return; } S.find = v; S.filter = ""; list(); });
    on("st-up", function () { open(S.cwd.replace(/\/[^\/]+\/?$/, "") || "/"); });
    on("st-ref", function () { S.space = null; S.spaceAsked = false; list(); });
    on("st-back", function () { S.sel = null; S.text = null; W.paint(); });
    var r = S.sel; if (!r) { on("st-empty", function () { W.mfConfirm("Delete everything in Trash for good?", { ok: "Delete", danger: true }).then(function (ok) { if (ok) act('rm -rf ' + q(TRASH) + ' && mkdir -p ' + q(TRASH), "Trash emptied"); }); }); return; }
    var P = q(r.path), name = r.path.replace(/^.*\//, ""), dir = r.path.replace(/\/[^\/]*$/, "");
    on("st-read", function () { run('f=' + P + '; if [ "$(head -c 8000 "$f" | tr -d "\\000" | wc -c)" != "$(head -c 8000 "$f" | wc -c)" ]; then echo "BINARY"; else head -c 200000 "$f"; fi', 60).then(function (x) {
      S.text = /^BINARY\s*$/.test(String(x.out || "")) ? "This file is not text, so it is not shown." : String(x.out || "").slice(0, 200000); W.paint(); }); });
    on("st-att", function () {
      if (r.bytes > 3145728) { W.toast("Over 3 MB: too big to attach"); return; }
      run('base64 -w0 ' + P, 80).then(function (x) { var b = String(x.out || "").replace(/\s+/g, ""); if (!x.ok || !b) { W.toast("Could not read it"); return; }
        var ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1] || "", mime = /^(jpe?g)$/i.test(ext) ? "image/jpeg" : /^(png|webp|gif)$/i.test(ext) ? "image/" + ext.toLowerCase() : /^zip$/i.test(ext) ? "application/zip" : "text/plain";
        xsheet = null; W.onPicked({ ok: true, name: name, mime: mime, size: r.bytes, b64: b }); W.toast("Attached: " + name); });
    });
    on("st-copy", function () { try { navigator.clipboard.writeText(r.path); } catch (e) { } try { W.MeridianPhone.copy(r.path); } catch (e) { } W.toast("Path copied"); });
    on("st-ren", function () { W.mfConfirm("New name for " + name, { ok: "Rename", input: true, value: name }).then(function (v) { v = typeof v === "string" ? v.trim() : ""; if (!v || v === name || /\//.test(v)) return;
      act('[ -e ' + q(dir + "/" + v) + ' ] && { echo "ERR a file with that name is already there"; exit 1; }; mv -- ' + P + ' ' + q(dir + "/" + v), "Renamed"); }); });
    on("st-mv", function () { W.mfConfirm("Move to which folder? (~ is the Termux home, Phone is the phone's storage)", { ok: "Move", input: true, value: short(dir) }).then(function (v) { v = typeof v === "string" ? v.trim() : ""; if (!v) return;
      var to = v.replace(/^~(?=\/|$)/, HOME).replace(/^Phone(?=\/|$)/, HOME + "/storage/shared");
      act('mkdir -p ' + q(to) + ' && [ ! -e ' + q(to + "/" + name) + ' ] || { echo "ERR ' + name.replace(/["$`\\]/g, "") + ' is already in that folder"; exit 1; }; mv -- ' + P + ' ' + q(to) + '/', "Moved to " + short(to)); }); });
    on("st-dup", function () { var c = name.replace(/(\.[^.]*)?$/, function (e) { return " copy" + (e || ""); }); act('cp -p -- ' + P + ' ' + q(dir + "/" + c), "Duplicated"); });
    on("st-del", function () { var stamp = Date.now().toString(36);
      act('mkdir -p ' + q(TRASH) + ' && mv -- ' + P + ' ' + q(TRASH + "/" + stamp + "__" + name) + ' && printf %s ' + q(r.path) + ' > ' + q(TRASH + "/." + stamp + "__" + name + ".from"), "Moved to Trash · Restore brings it back"); });
    on("st-restore", function () { var from = q(TRASH + "/." + name + ".from");
      act('to=$(cat ' + from + ' 2>/dev/null); [ -n "$to" ] || to=' + q(HOME + "/" + name.replace(/^[a-z0-9]+__/, "")) + '; [ -e "$to" ] && { echo "ERR something is already at $to"; exit 1; }; mkdir -p "$(dirname "$to")" && mv -- ' + P + ' "$to" && rm -f ' + from + ' && echo "OK $to"', "Restored"); });
  }

  /* a taller sheet for files, and the look of the places, rows and space bars */
  var css = document.createElement("style");
  css.textContent = ".x-sheet.st-tall{height:94vh;max-height:94vh}.st-space{margin:6px 0 10px}.st-sp-h{display:flex;justify-content:space-between;font-size:13px}.st-sp-h span{opacity:.7}"
    + ".st-bar{height:6px;border-radius:3px;background:rgba(127,127,127,.25);overflow:hidden;margin-top:4px}.st-bar i{display:block;height:100%;background:var(--accent,#7aa2ff)}"
    + ".st-places{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.st-chip{border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;border-radius:16px;padding:6px 11px;font-size:13px}"
    + ".st-chip.on{background:var(--accent,#7aa2ff);color:var(--btnfg,#111);border-color:transparent}.st-path{display:flex;align-items:center;gap:8px;margin:6px 0}.st-path b{flex:1;word-break:break-all;font-size:13px}"
    + ".st-row{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:transparent;border:0;border-bottom:1px solid rgba(127,127,127,.15);color:inherit;padding:9px 2px}"
    + ".st-row svg{flex:none;width:18px;height:18px;opacity:.8}.st-n{flex:1;word-break:break-all;font-size:14px}.st-m{flex:none;font-size:12px;opacity:.65}.st-pre{max-height:60vh;overflow:auto}";
  (document.head || document.documentElement).appendChild(css);

  W.MeridianStorage = { body: body, wire: wire, go: go, state: function () { return S; }, PLACES: PLACES };
})(window);
