/* CORE_MODELS  core-models.js: the Boot tab's model control on Core's page. Any model on any port, and every change
   taken back from here:
     - a port's model: a file already in ~/models, or a pinned download from Meridian's catalog. Another file: Open
       Hugging Face, download one file of this port's kind into ~/models, then Use it here
     - Undo (step by step) and Back to the shipped preset (engine/port-preset/script/change.sh keeps every version)
     - the model folder: Remove goes to a trash that Restore empties back; only Empty the trash deletes, after a second tap
   A .gguf goes to a llama.cpp port, a .litertlm to a LiteRT-LM port (BUILD litert); check.sh refuses anything else.
     CoreModels.load(ctx)                 reads the phone's files and presets (a Termux job) and the catalog
     CoreModels.rows(p) -> [[k, v]]       the model rows of one port
     CoreModels.acts(p) -> html           its buttons
     CoreModels.panel(p) -> html          the chooser, when open for that port
     CoreModels.storage() -> html         the model folder
     CoreModels.click(b, ctx) -> bool     a button inside; ctx = { call, start, draw, note(text) } */
(function (W) {
  "use strict";
  if (W.CoreModels) return;
  var S = { models: null, catalog: null, pick: 0, arm: "", busy: {}, reading: false, timer: 0, hf: {} };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function gb(n) { n = Number(n) || 0; return n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : Math.round(n / 1e6) + " MB"; }
  function kind(p) { return p.build === "litert" ? "litertlm" : "gguf"; }
  function role(p) { return p.role === "embed" ? "embedding" : p.role || "chat"; }
  /* a port is offered what it can run: its kind of file and its kind of work, and no adapter (those hang on a model, they are none) */
  function fits(p, name) {
    var n = String(name || "").toLowerCase(), is = /embed/.test(n) ? "embedding" : /rerank/.test(n) ? "rerank" : "chat", r = role(p);
    return n.slice(-(kind(p).length + 1)) === "." + kind(p) && !/\.lora\.gguf$/.test(n) && is === (r === "embedding" || r === "rerank" ? r : "chat") && (is !== "chat" || kind(p) !== "gguf" || (p.build === "moe") === /-a\d+(\.\d+)?b\b|gpt-oss|mixtral|[-_.]moe\b/.test(n));   /* 8080's engine is for mixtures: it is offered those, the other ports the rest */
  }
  function btn(attrs, text, pri) { return '<button type="button" class="tw-b' + (pri ? " pri" : "") + '" ' + attrs + ">" + esc(text) + "</button>"; }
  function hfPage(p) {
    var k = kind(p), r = role(p);
    if (k === "litertlm") return "https://huggingface.co/models?search=litertlm";
    if (r === "embedding") return "https://huggingface.co/models?search=embedding+gguf";
    if (r === "rerank") return "https://huggingface.co/models?search=reranker+gguf";
    return "https://huggingface.co/models?library=gguf";
  }

  function load(ctx, force) {
    if (!S.catalog || force) { var c = ctx.call("ports.catalog", {}); S.catalog = c && c.ok ? c.models || [] : []; }
    if ((S.models && !force) || S.reading) return;
    S.reading = true;
    ctx.start("ports.models", {}, function (r) { S.reading = false; S.models = r && r.ok ? r : { ok: false, why: (r && r.why) || "no answer", files: [], parts: [], trash: [], presets: {} }; ctx.draw(); });
  }
  function preset(p) { return S.models && S.models.presets ? S.models.presets[String(p.port)] : null; }

  function rows(p) {
    var pr = preset(p), prog = S.models && S.models.progress ? S.models.progress[String(p.port)] : null, live = S.busy[p.port];
    var r = [["Model on the phone", pr ? (pr.model || "none") + (pr.ctx ? " · ctx " + pr.ctx : "") : S.reading ? "reading…" : S.models && S.models.why ? "not read: " + String(S.models.why).slice(0, 140) : "not read"]];   /* the reason, when Core has one: it is Termux that lists the files, not adb */
    if (pr && pr.undo) r.push(["Changes kept", pr.undo + " (Undo goes back one at a time)"]);
    var going = live || prog; if (going) { var two = String(going).split(" | "), does = /^(measuring|cores) /.test(going); r.push([does ? "Measuring" : "Downloading", two[0].replace(/^measuring /, "")]); if (two[1]) r.push(["So far, tokens a second", two[1]]); }
    return r;
  }
  /* the file the port's preset on the phone names, "" when none, null when it was not read yet */
  function now(p) { var pr = preset(p); return pr ? String(pr.model || "").replace(/^-$/, "") : null; }
  /* read, and that file is not on the phone */
  function gone(p) { var n = now(p); return n != null && !!(S.models && S.models.ok) && !(S.models.files || []).some(function (f) { return f.name === n; }); }
  function acts(p) {
    var pr = preset(p);
    return btn('data-mdl-pick="' + p.port + '"', S.pick === p.port ? "Close the models" : "Change model")
      + (pr && pr.undo ? btn('data-mdl-undo="' + p.port + '"', "Undo last change") : "")
      + (p.build === "moe" ? btn('data-mdl-compare="' + p.port + '"' + (S.busy[p.port] ? " disabled" : ""), "Compare the models") + btn('data-mdl-cores="' + p.port + '"' + (S.busy[p.port] ? " disabled" : ""), "Find the fastest cores") : "");
  }
  /* what compare.sh measured with this file on this port, null when it was not compared */
  function told(p, name) { return (S.models && S.models.compared && S.models.compared[String(p.port)] || []).filter(function (x) { return x.name === name; })[0] || null; }

  function panel(p) {
    if (S.pick !== p.port) return "";
    S.hf[p.port] = hfPage(p);
    var h = '<div class="u-box"><h3>Model for ' + p.port + "<span>" + esc(kind(p) === "litertlm" ? "LiteRT-LM: .litertlm" : "llama.cpp: .gguf") + " · " + esc(role(p)) + "</span></h3>";
    var files = (S.models && S.models.files || []).filter(function (f) { return fits(p, f.name); }), cur = (preset(p) || {}).model;
    h += '<div class="u-note">On the phone</div>';
    var top = files.reduce(function (n, f) { var c = told(p, f.name); return c && c.end === "right" && c.writes > n ? c.writes : n; }, 0);
    if (top) files = files.slice().sort(function (x, y) { var a = told(p, x.name), b = told(p, y.name); return (b ? b.writes : -1) - (a ? a.writes : -1); });   /* compared: the fastest first */
    h += files.length ? '<div class="u-menu mdl">' + files.map(function (f) {
      var on = f.name === cur, c = told(p, f.name), good = c && c.end === "right";
      return "<button type=\"button\" data-mdl-use=\"" + esc(f.name) + "\" data-mdl-port=\"" + p.port + "\"" + (on ? ' aria-current="true"' : "") + (good ? ' style="--s:' + Math.round(c.writes * 100 / top) + '%"' : "") + "><b>" + (on ? "● " : "") + esc(f.name.replace(/\.(gguf|litertlm)$/i, "")) + "</b>"
        + (good ? "<i>" + c.writes + " <small>tokens a second</small></i>" : "")
        + "<span>" + gb(f.size) + (on ? " · in use here" : f.users.length ? " · used by " + f.users.join(", ") : " · tap to use")
        + (!c ? "" : c.end === "ended" ? " · ended before its last answer: too much for this phone" : good ? " · reads " + Math.round(c.reads) + " a second" + (c.disk ? " · " + c.disk + " MB read a token" : "") : " · its test answer was wrong") + "</span></button>";
    }).join("") + "</div>" : '<div class="u-note">No ' + esc(kind(p)) + " file in ~/models yet.</div>";
    var cat = (S.catalog || []).filter(function (m) { return m.kind === kind(p) && m.role === role(p); });
    h += '<div class="u-note">Download and use (pinned by size and checksum)</div>';
    h += cat.length ? '<div class="u-menu mdl">' + cat.map(function (m) {
      var have = files.some(function (f) { return f.name === m.name; });
      return '<button type="button" data-mdl-get="' + esc(m.id) + '" data-mdl-port="' + p.port + '"><b>' + esc(m.title) + "</b><span>" + gb(m.size) + " · " + esc(m.licence) + " · " + esc(m.why) + (have ? " · already on the phone: Use" : "") + "</span></button>";
    }).join("") + "</div>" : '<div class="u-note">Nothing in the catalog for this kind of port.</div>';
    h += '<div class="u-note">Any other model: open Hugging Face, download one .' + esc(kind(p)) + " file into ~/models, then Use it here.</div>"
      + '<div class="tw-acts">' + btn('data-mdl-hf="' + p.port + '"', "Open Hugging Face", true) + "</div>";
    if (role(p) === "embedding") h += '<div class="u-note">Changing this model builds the search index again once the port is answering.</div>';
    h += '<div class="tw-acts">' + btn('data-mdl-shipped="' + p.port + '"', "Back to the shipped preset") + btn('data-mdl-reread="1"', "Look again") + "</div>";
    h += '<div class="u-note">A new model is used at once when the port runs, else at its next start. Undo or Back to the shipped preset takes it back.</div></div>';
    return h;
  }

  function storage() {
    var m = S.models;
    if (!m) return "";
    if (!m.ok) return '<div class="u-box"><h3>Models on the phone</h3><div class="u-note">Not read: ' + esc(m.why) + "</div></div>";
    var total = 0; (m.files || []).forEach(function (f) { total += f.size; });
    /* an adapter (Base.name.lora.gguf) stands in its model's own drawer: fourteen lines of one model hid the models */
    var files = m.files || [], ada = files.filter(function (f) { return /\.lora\.gguf$/i.test(f.name); }), big = files.filter(function (f) { return ada.indexOf(f) < 0; }), told = [];
    function base(f) { return f.name.replace(/(\.[a-z0-9-]+)?\.lora\.gguf$/i, "").toLowerCase(); }
    function use(f) { return f.users.length ? "on " + f.users.join(", ") : "not used"; }
    function line(f, name) { return '<div class="tw-opt"><div class="tw-l"><b>' + esc(name) + "</b><span>" + gb(f.size) + " · " + use(f) + "</span></div>" + (f.users.length ? "" : btn('data-mdl-trash="' + esc(f.name) + '"', "Remove")) + "</div>"; }
    var h = big.map(function (f) {
      var mine = ada.filter(function (a) { return told.indexOf(a) < 0 && f.name.toLowerCase().indexOf(base(a)) === 0; }); told = told.concat(mine);
      if (!mine.length) return line(f, f.name.replace(/\.gguf$/i, ""));
      var sum = mine.reduce(function (n, a) { return n + a.size; }, 0);
      return line(f, f.name.replace(/\.gguf$/i, "")) + W.CoreFold.row({ id: "m:" + f.name, dot: mine.every(function (a) { return a.users.length; }) ? "ok" : "", title: mine.length + (mine.length === 1 ? " adapter" : " adapters"), aside: gb(sum),
        body: mine.map(function (a) { return line(a, a.name.slice(base(a).length + 1).replace(/\.lora\.gguf$/i, "")); }).join("") });
    }).join("") + ada.filter(function (a) { return told.indexOf(a) < 0; }).map(function (a) { return line(a, a.name.replace(/\.gguf$/i, "")); }).join("") || '<div class="u-note">No model files yet.</div>';
    (m.parts || []).forEach(function (f) { h += '<div class="tw-opt"><div class="tw-l"><b>' + esc(f.name) + "</b><span>stopped download, " + gb(f.size) + " so far: it continues next time</span></div>" + btn('data-mdl-cancel="' + esc(f.name) + '"', "Drop it") + "</div>"; });
    if ((m.trash || []).length) {
      var tt = 0; m.trash.forEach(function (f) { tt += f.size; });
      h += '<div class="u-note">Trash (' + gb(tt) + "): removed files, still on the phone until it is emptied.</div>";
      m.trash.forEach(function (f) { h += '<div class="tw-opt"><div class="tw-l"><b>' + esc(f.name) + "</b><span>" + gb(f.size) + "</span></div>" + btn('data-mdl-restore="' + esc(f.name) + '"', "Restore") + "</div>"; });
      h += '<div class="tw-acts">' + btn('data-mdl-empty="1"', S.arm === "empty" ? "Tap again: delete " + gb(tt) + " for good" : "Empty the trash") + "</div>";
    }
    return W.CoreFold.row({ id: "m:files", dot: "ok", title: "Models on the phone", aside: big.length + (big.length === 1 ? " model" : " models") + " · " + gb(total), body: h });
  }

  function poll(ctx) {
    if (S.timer || !Object.keys(S.busy).length) return;
    S.timer = W.setTimeout(function () {
      S.timer = 0;
      var r = ctx.call("ports.progress", {}), pg = r && r.progress || {};
      Object.keys(S.busy).forEach(function (k) {
        var v = pg[k]; if (!v) return;
        if (/^(measuring|cores) /.test(v)) { S.busy[k] = v; return; }
        var w = String(v).split(" "), got = Number(w[0]), all = Number(w[1]);
        S.busy[k] = (all ? Math.floor(got * 100 / all) + " % · " + gb(got) + " of " + gb(all) : v) + (w[2] ? " · " + w[2] : "");
      });
      ctx.draw(); poll(ctx);
    }, 2000);
  }
  function after(ctx, what) {
    return function (r) {
      ctx.note(r && r.ok ? r.note : what + ": " + ((r && r.why) || "no answer"));
      S.models = null; load(ctx); ctx.draw();
    };
  }
  function get(ctx, port, args, label) {
    S.busy[port] = "starting · " + label; ctx.note("downloading " + label + " for " + port + "…"); ctx.draw(); poll(ctx);
    ctx.start("ports.get", args, function (r) { delete S.busy[port]; after(ctx, "Not downloaded")(r); });
  }

  function click(b, ctx) {
    var a = function (n) { return b.getAttribute(n); }, has = function (n) { return b.hasAttribute(n); };
    if (has("data-mdl-pick")) { var pp = Number(a("data-mdl-pick")); S.pick = S.pick === pp ? 0 : pp; load(ctx); ctx.draw(); return true; }
    if (has("data-mdl-reread")) { S.models = null; load(ctx, true); ctx.draw(); return true; }
    if (has("data-mdl-use")) {
      var up = Number(a("data-mdl-port")), un = a("data-mdl-use");
      ctx.note("setting " + un + " on " + up + "…"); ctx.draw();
      ctx.start("ports.change", { port: up, key: "MODEL", value: un }, after(ctx, "Not set")); return true;
    }
    if (has("data-mdl-get")) {
      var gp = Number(a("data-mdl-port")), id = a("data-mdl-get"), m = (S.catalog || []).filter(function (x) { return x.id === id; })[0];
      get(ctx, gp, { port: gp, id: id }, m ? m.title : id); return true;
    }
    if (has("data-mdl-hf")) {
      var hp = Number(a("data-mdl-hf")), page = S.hf && S.hf[hp];
      if (!page) { ctx.note("Hugging Face is not open for this port."); ctx.draw(); return true; }
      var br = ctx.call("ports.browse", { url: page });
      ctx.note(br && br.ok ? br.note : "Not opened: " + ((br && br.why) || "no answer")); ctx.draw(); return true;
    }
    if (has("data-mdl-undo")) { ctx.note("undoing…"); ctx.draw(); ctx.start("ports.undo", { port: Number(a("data-mdl-undo")) }, after(ctx, "Not undone")); return true; }
    if (has("data-mdl-compare")) {
      var mp = Number(a("data-mdl-compare")); if (S.busy[mp]) return true;
      S.busy[mp] = "measuring the models, a few minutes"; ctx.note("Each large mixture answers the same twice, about four minutes. Port " + mp + " answers nobody meanwhile; its model stays the one you chose."); ctx.draw(); poll(ctx);
      ctx.start("ports.compare", { port: mp }, function (r) { delete S.busy[mp]; if (r && r.ok) S.pick = mp; after(ctx, "Not compared")(r); }); return true;
    }
    if (has("data-mdl-cores")) {
      var cp = Number(a("data-mdl-cores")); if (S.busy[cp]) return true;
      S.busy[cp] = "measuring the cores, about 5 minutes"; ctx.note("Port " + cp + " answers nobody while it is measured. Leave the phone alone, then the numbers are right."); ctx.draw(); poll(ctx);
      ctx.start("ports.cores", { port: cp }, function (r) { delete S.busy[cp]; after(ctx, "Not measured")(r); }); return true;
    }
    if (has("data-mdl-shipped")) { ctx.note("back to the shipped preset…"); ctx.draw(); ctx.start("ports.shipped", { port: Number(a("data-mdl-shipped")) }, after(ctx, "Not changed")); return true; }
    if (has("data-mdl-trash")) { ctx.start("ports.files", { op: "trash", name: a("data-mdl-trash") }, after(ctx, "Not removed")); return true; }
    if (has("data-mdl-restore")) { ctx.start("ports.files", { op: "restore", name: a("data-mdl-restore") }, after(ctx, "Not restored")); return true; }
    if (has("data-mdl-cancel")) { ctx.start("ports.files", { op: "cancel", name: a("data-mdl-cancel") }, after(ctx, "Not dropped")); return true; }
    if (has("data-mdl-empty")) {
      if (S.arm !== "empty") { S.arm = "empty"; ctx.draw(); return true; }
      S.arm = ""; ctx.start("ports.files", { op: "empty" }, after(ctx, "Not emptied")); return true;
    }
    return false;
  }

  /* the model that is measured now on a port, for the drawing of the memory; "" when none is */
  function measured(port) { var m = /^measuring (\S+),/.exec(String(S.busy[port] || "")); return m ? m[1] : ""; }
  W.CoreModels = { measured: measured, now: now, gone: gone, load: load, rows: rows, acts: acts, panel: panel, storage: storage, click: click, _s: S };
})(typeof window === "undefined" ? globalThis : window);
