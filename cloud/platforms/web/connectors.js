/* Meridian Chat connectors: outside services you sign in to with your own token.
   - GitHub: browse a repository (public ones without a token) and add a file to your message; a token adds private
     repositories and a higher rate limit. Read only: nothing is written to GitHub.
   - Hugging Face: a token for gated and private models; Local models sends it with downloads.
   - Web search lives in its own sheet (chat.js, "web").
   Tokens stay on this phone in Chat's settings (X.conn) and go only to the service they belong to. */
(function () {
  "use strict";
  var gh = { busy: "", msg: "", repo: "", branch: "", tree: null, filter: "" }, hf = { busy: "", msg: "" };
  var MAX_TEXT = 400000;

  function conn(k) { X.conn = X.conn || {}; X.conn[k] = X.conn[k] || {}; return X.conn[k]; }
  function ghFetch(path, raw) {
    var h = { Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json" }, t = conn("gh").token;
    if (t) h.Authorization = "Bearer " + t;
    return fetch("https://api.github.com" + path, { headers: h }).then(function (r) {
      if (r.status === 401) throw new Error("GitHub refused the token.");
      if (r.status === 403 || r.status === 429) throw new Error("GitHub's rate limit is reached" + (t ? "." : "; a token raises it."));
      if (r.status === 404) throw new Error("Not found" + (t ? "." : ". A private repository needs a token."));
      if (!r.ok) throw new Error("GitHub answered " + r.status + ".");
      return raw ? r.text() : r.json();
    });
  }
  function enc(p) { return String(p).split("/").map(encodeURIComponent).join("/"); }
  /* "owner/repo", or a github.com / raw.githubusercontent.com link to a repository or a file */
  function parse(v) {
    v = String(v || "").trim().replace(/[?#].*$/, "").replace(/\.git$/, "").replace(/\/+$/, "");
    var m = v.match(/^https?:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([^\/]+)\/(.+)$/);
    if (m) return { repo: m[1] + "/" + m[2], branch: m[3], path: m[4] };
    m = v.match(/^(?:https?:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(?:blob|tree)\/([^\/]+)(?:\/(.+))?)?$/);
    if (m) return { repo: m[1] + "/" + m[2], branch: m[3] || "", path: m[4] || "" };
    m = v.match(/^([\w.-]+)\/([\w.-]+)$/);
    return m ? { repo: v, branch: "", path: "" } : null;
  }

  function ghBody() {
    var c = conn("gh"), L = gh.tree ? gh.tree.filter(function (f) { return !gh.filter || f.path.toLowerCase().indexOf(gh.filter.toLowerCase()) >= 0; }) : [];
    var h = (MeridianPage.need("shell.links") ? '<p class="x-sec2">Open on GitHub</p>' + MeridianPage.need("shell.links").row("code") : '') + '<div class="x-card"><div class="x-cardh"><b>Account</b><span class="' + (c.token ? "ok" : "") + '">' + (c.token ? (c.user ? "@" + esc(c.user) : "Token saved") : "No token") + '</span></div>'
      + '<p class="x-muted">' + (c.token ? "Private repositories you can read, and a higher rate limit." : "Public repositories work without a token. A fine-grained token with read access adds private ones.") + '</p>'
      + '<input id="cghtok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (c.token ? "Saved · paste a new token to replace it" : "github_pat_… or ghp_…") + '">'
      + '<div class="x-btns"><button type="button" class="x-btn" id="cghsave"' + (gh.busy ? " disabled" : "") + '>' + (gh.busy === "tok" ? "Checking…" : "Save token") + '</button>' + (c.token ? '<button type="button" class="x-btn ghost danger" id="cghrm">Remove token</button>' : '') + '</div></div>'
      + '<p class="x-sec2">Add a file to your message</p>'
      + '<input id="cghrepo" autocapitalize="off" spellcheck="false" placeholder="owner/repo, or a github.com link" value="' + esc(gh.repo) + '">'
      + '<div class="x-btns"><button type="button" class="x-btn ghost" id="cghopen"' + (gh.busy ? " disabled" : "") + '>' + (gh.busy === "tree" ? "Reading…" : "Show files") + '</button></div>'
      + '<p class="x-muted">A link to one file adds it straight away.</p>';
    if (gh.msg) h += '<p class="x-muted" role="status">' + esc(gh.msg) + '</p>';
    if (gh.tree) {
      h += '<input id="cghfilter" autocapitalize="off" spellcheck="false" placeholder="Filter ' + gh.tree.length + ' files" value="' + esc(gh.filter) + '">';
      h += L.slice(0, 300).map(function (f) {
        return '<div class="x-memrow"><span><b style="word-break:break-all">' + esc(f.path) + '</b><small>' + (f.size < 1024 ? f.size + " B" : (f.size / 1024).toFixed(1) + " KB") + '</small></span><span class="x-mini"><button type="button" data-cghadd="' + esc(f.path) + '"' + (f.size > MAX_TEXT ? " disabled" : "") + '>' + (f.size > MAX_TEXT ? "too big" : "Add") + '</button></span></div>';
      }).join("") + (L.length > 300 ? '<p class="x-muted">' + (L.length - 300) + ' more; filter to find them.</p>' : '');
    }
    return h;
  }
  function attach(repo, branch, path) {
    gh.busy = "file"; gh.msg = "Adding " + path + "…"; paint();
    return ghFetch("/repos/" + repo + "/contents/" + enc(path) + (branch ? "?ref=" + encodeURIComponent(branch) : ""), true).then(function (text) {
      gh.busy = "";
      if (text.indexOf("\u0000") >= 0) throw new Error(path + " is not a text file.");
      if (text.length > MAX_TEXT) throw new Error(path + " is larger than " + Math.round(MAX_TEXT / 1000) + " KB.");
      var id = uid(), name = repo + "/" + path, meta = { id: id, name: name, size: text.length, created: Date.now(), kind: "text" };
      fput(id, "--- " + name + (branch ? " (" + branch + ")" : "") + " ---\n" + text);
      X.files.push(meta); pendingAtt.push(meta); saveX();
      gh.msg = ""; xsheet = null; paint(); toast("Added " + path.replace(/^.*\//, ""));
    }).catch(function (e) { gh.busy = ""; gh.msg = e.message || String(e); paint(); });
  }
  function openRepo() {
    var p = parse((document.getElementById("cghrepo") || {}).value);
    if (!p) { gh.msg = "Write owner/repo or paste a github.com link."; paint(); return; }
    gh.repo = p.path ? p.repo + "/" + p.path : p.repo;
    if (p.path && p.branch && /\.[\w]+$/.test(p.path)) { attach(p.repo, p.branch, p.path); return; }
    gh.busy = "tree"; gh.msg = ""; gh.tree = null; paint();
    (p.branch ? Promise.resolve({ default_branch: p.branch }) : ghFetch("/repos/" + p.repo)).then(function (info) {
      gh.branch = info.default_branch;
      return ghFetch("/repos/" + p.repo + "/git/trees/" + encodeURIComponent(gh.branch) + "?recursive=1");
    }).then(function (t) {
      gh.busy = ""; gh.repo = p.repo; gh.filter = p.path || "";
      gh.tree = (t.tree || []).filter(function (f) { return f.type === "blob"; }).map(function (f) { return { path: f.path, size: f.size || 0 }; });
      gh.msg = gh.tree.length + " files on " + gh.branch + (t.truncated ? " (GitHub sent only part of a very large tree)" : "") + ".";
      paint();
    }).catch(function (e) { gh.busy = ""; gh.msg = e.message || String(e); paint(); });
  }

  function hfBody() {
    var c = conn("hf");
    return (MeridianPage.need("shell.links") ? '<p class="x-sec2">Open on huggingface.co</p>' + MeridianPage.need("shell.links").row("models") : '') + '<div class="x-card"><div class="x-cardh"><b>Account</b><span class="' + (c.token ? "ok" : "") + '">' + (c.token ? (c.user ? esc(c.user) : "Token saved") : "No token") + '</span></div>'
      + '<p class="x-muted">Public models download without a token. A read token adds gated models (after you accept their terms on huggingface.co) and your private ones. Local models sends it with each download.</p>'
      + '<input id="chftok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (c.token ? "Saved · paste a new token to replace it" : "hf_…") + '">'
      + '<div class="x-btns"><button type="button" class="x-btn" id="chfsave"' + (hf.busy ? " disabled" : "") + '>' + (hf.busy ? "Checking…" : "Save token") + '</button>' + (c.token ? '<button type="button" class="x-btn ghost danger" id="chfrm">Remove token</button>' : '') + '<button type="button" class="x-btn ghost" data-xgo="mesh">Download models</button></div>'
      + (hf.msg ? '<p class="x-muted" role="status">' + esc(hf.msg) + '</p>' : '') + '</div>';
  }

  function on(id, f) { var el = document.getElementById(id); if (el) el.onclick = f; }
  function wire() {
    if (xsheet === "gh") {
      on("cghsave", function () {
        var t = String((document.getElementById("cghtok") || {}).value || "").trim();
        if (!/^(github_pat_|gh[pousr]_)[A-Za-z0-9_]+$/.test(t)) { gh.msg = "That does not look like a GitHub token."; paint(); return; }
        var c = conn("gh"), old = c.token; c.token = t; gh.busy = "tok"; gh.msg = ""; paint();
        ghFetch("/user").then(function (u) { c.user = u.login || ""; gh.busy = ""; saveX(); gh.msg = "Connected as @" + c.user + "."; paint(); })
          .catch(function (e) { c.token = old; gh.busy = ""; gh.msg = e.message || String(e); paint(); });
      });
      on("cghrm", function () { X.conn.gh = {}; saveX(); gh.msg = "Token removed."; paint(); });
      on("cghopen", openRepo);
      var r = document.getElementById("cghrepo"); if (r) r.onkeydown = function (e) { if (e.key === "Enter") openRepo(); };
      var f = document.getElementById("cghfilter");
      if (f) f.oninput = function () { gh.filter = f.value; var pos = f.selectionStart; paint(); var f2 = document.getElementById("cghfilter"); if (f2) { f2.focus(); try { f2.setSelectionRange(pos, pos); } catch (e) { } } };
      document.querySelectorAll("[data-cghadd]").forEach(function (b) { b.onclick = function () { attach(gh.repo, gh.branch, b.getAttribute("data-cghadd")); }; });
    }
    if (xsheet === "hf") {
      on("chfsave", function () {
        var t = String((document.getElementById("chftok") || {}).value || "").trim();
        if (!/^hf_[A-Za-z0-9]+$/.test(t)) { hf.msg = "A Hugging Face token starts with hf_."; paint(); return; }
        hf.busy = "tok"; hf.msg = ""; paint();
        fetch("https://huggingface.co/api/whoami-v2", { headers: { Authorization: "Bearer " + t } }).then(function (r) {
          if (r.status === 401) throw new Error("Hugging Face refused the token.");
          return r.ok ? r.json() : {};
        }).then(function (u) {
          var c = conn("hf"); c.token = t; c.user = (u && u.name) || ""; hf.busy = ""; saveX();
          hf.msg = c.user ? "Connected as " + c.user + "." : "Saved. Hugging Face did not confirm the name; downloads will use it."; paint();
        }).catch(function (e) {
          hf.busy = "";
          if (/refused/.test(e.message)) { hf.msg = e.message; paint(); return; }
          var c = conn("hf"); c.token = t; c.user = ""; saveX(); hf.msg = "Saved. It could not be checked now (no connection); downloads will use it."; paint();
        });
      });
      on("chfrm", function () { X.conn.hf = {}; saveX(); hf.msg = "Token removed."; paint(); });
    }
  }
  window.MeridianConnectors = { ghBody: ghBody, hfBody: hfBody, wire: wire };
})();
