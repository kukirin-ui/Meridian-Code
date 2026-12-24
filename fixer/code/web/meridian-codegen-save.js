/* Safe, explicit materialization of CodeGen output into a Termux project folder. */
(function (W) {
  "use strict";
  if (W.MeridianCodegenSave) return;
  var MAX_FILE = 60000, MAX_TOTAL = 2097152, MAX_FILES = 64;
  function cleanFolder(value) {
    var s = String(value || "").trim().replace(/^~\//, "").replace(/^\$HOME\//, "").replace(/^\/+|\/+$/g, "");
    if (!s || s === "." || s === ".." || s.split("/").some(function (p) { return !p || p === "." || p === ".."; }) || /[\0\n\r"'`$;&|<>*?\\]/.test(s)) return "";
    return "$HOME/" + s;
  }
  function bytes(t) { return unescape(encodeURIComponent(t)).length; }   /* what Termux writes: one letter can be up to 4 bytes */
  function cleanFiles(files) {
    if (!Array.isArray(files) || !files.length || files.length > MAX_FILES) throw new Error("Invalid file list (1–64 files required).");
    var seen = Object.create(null), total = 0;
    var out = [];
    files.forEach(function (f) {
      var p = String(f && f.path || ""), t = String(!f || f.text == null ? "" : f.text);
      if (!p || p.charAt(0) === "/" || p.indexOf("\\") >= 0 || p.split("/").some(function (x) { return !x || x === "." || x === ".." || x.charAt(0) === "~"; }) || /[\0\n\r"'`$;&|<>*?]/.test(p)) throw new Error("Unsafe generated path: " + p);
      if (seen[p]) throw new Error("Duplicate generated path: " + p);
      seen[p] = true;
      if (bytes(t) > MAX_FILE) throw new Error(p + " exceeds the 60 KB Termux write limit.");
      total += bytes(t);
      out.push({ path: p, text: t });
    });
    /* "foo" and "foo/bar.js" cannot both be written: found before the first file, not in the middle */
    out.forEach(function (f) { var parts = f.path.split("/"); for (var i = 1; i < parts.length; i++) if (seen[parts.slice(0, i).join("/")]) throw new Error("A file and a folder have the same name: " + parts.slice(0, i).join("/")); });
    return out;
  }
  function save(files, folder, phone) {
    var root = cleanFolder(folder), list;
    if (!root) return Promise.reject(new Error("Choose a safe folder inside Termux home."));
    try { list = cleanFiles(files); } catch (e) { return Promise.reject(e); }
    var total = list.reduce(function (n, f) { return n + bytes(f.text); }, 0);
    if (total > MAX_TOTAL) return Promise.reject(new Error("Project exceeds the 2 MB save limit."));
    if (!phone || typeof phone.makeDir !== "function" || typeof phone.writeFile !== "function") return Promise.reject(new Error("Termux file access is unavailable. Reconnect the Termux link."));
    function call(method, args) {
      var raw;
      try { raw = String(phone[method].apply(phone, args) || ""); } catch (e) { throw e; }
      if (/\nexit [1-9]\d*\s*$/.test(raw) || /outside the Termux home/.test(raw)) throw new Error(raw.replace(/\n?exit -?\d+\s*$/, "").trim() || (method + " failed"));
      return raw;
    }
    try { call("makeDir", [root]); } catch (e) { return Promise.reject(e); }
    var written = [];
    try {
      list.forEach(function (f) {
        var parts = f.path.split("/"), parent = root;
        for (var i = 0; i < parts.length - 1; i++) { parent += "/" + parts[i]; call("makeDir", [parent]); }
        call("writeFile", [root + "/" + f.path, f.text]);
        written.push(root + "/" + f.path);
      });
    } catch (e) { e.written = written.slice(); e.partial = true; return Promise.reject(e); }
    return Promise.resolve({ ok: true, folder: root, shown: root.replace(/^\$HOME\//, "~/"), files: written, bytes: total });
  }
  W.MeridianCodegenSave = { save: save, validate: function (files, folder) { return { folder: cleanFolder(folder), files: cleanFiles(files) }; }, limits: { fileBytes: MAX_FILE, totalBytes: MAX_TOTAL, files: MAX_FILES } };
})(window);
