/* port.js 2.5.0: moving from Meridian Family (one app, 2.4.x) to the five apps. One copy: kit/port/port.js, inlined verbatim in
   the four apps; the export build (tools/build-export.sh) puts it into the merged app's NullCloud.
   Export (merged app, all pages share one storage): every saved setting, chat, job and library entry, without API keys, tokens or
   passwords, as one file Download/NullCloud/meridian-export-<date>.txt (JSON).
   Import (each standalone app, from its Settings): "Import from Meridian Family" picks that file (system picker, window.MeridianImport) and
   writes the saved entries into this app, then reloads. Nothing leaves the phone. */
(function (W) {
  'use strict';
  var D = W.document, SECRET = /(api[_-]?key|apikey|token|secret|password|passwd|bearer|authorization)/i, FLAG = 'm-port-2.5.0';
  /* a name that holds a key: api-key, token, password …, or any name ending in key / Key (braveKey, google_key, m-brave-key) */
  function secret(k) { return SECRET.test(k) || /(?:^|[_.-])key$/i.test(k) || /[a-z0-9]Key$/.test(k); }
  function scrub(v) {
    if (Array.isArray(v)) return v.map(scrub);
    if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { if (!secret(k)) o[k] = scrub(v[k]); }); return o; }
    return v;
  }
  function collect() {
    var out = {}, skipped = 0;
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i), v = localStorage.getItem(k);
      if (k === FLAG) continue;
      if (secret(k)) { skipped++; continue; }
      try { var j = JSON.parse(v); if (j && typeof j === 'object') { v = JSON.stringify(scrub(j)); } } catch (e) { }
      out[k] = v;
    }
    return { kind: 'meridian-export', version: '2.4.6', made: new Date().toISOString(), keys: out, skipped: skipped };
  }
  function exportNow() {
    var data = collect(), name = 'meridian-export-' + new Date().toISOString().slice(0, 10) + '.txt', r = '';
    try { r = String(W.NC.saveText(name, JSON.stringify(data))); } catch (e) { r = 'err:' + e.message; }
    return { saved: r.indexOf('err:') !== 0 ? r : '', error: r.indexOf('err:') === 0 ? r.slice(4) : '', count: Object.keys(data.keys).length, skipped: data.skipped };
  }
  function importText(text) {
    var d; try { d = JSON.parse(text); } catch (e) { return { error: 'This is not a Meridian Family export file.' }; }
    if (!d || d.kind !== 'meridian-export' || !d.keys) return { error: 'This is not a Meridian Family export file.' };
    var n = 0;
    Object.keys(d.keys).forEach(function (k) { if (secret(k)) return; try { localStorage.setItem(k, d.keys[k]); n++; } catch (e) { } });
    try { localStorage.setItem(FLAG, 'imported ' + (d.made || '')); } catch (e) { }
    return { count: n, made: d.made || '' };
  }
  /* The import reloads the page. The same entries also wait in sessionStorage (it survives the reload in this tab) and are
     written again here, before the app reads its storage, so the result never depends on when the browser saves. */
  function pending() {
    var t = null; try { t = sessionStorage.getItem('m-port-pending'); } catch (e) { }
    if (t == null) return;
    try { sessionStorage.removeItem('m-port-pending'); } catch (e) { }
    if (t.indexOf('dismissed') === 0) { try { localStorage.setItem(FLAG, 'dismissed'); } catch (e) { } return; }
    importText(t);
  }
  /* the card: export in the merged app; import when a standalone app's Settings asks for it */
  function banner(mode) {
    if (!D.body || D.getElementById('mport')) return;
    var b = D.createElement('div'); b.id = 'mport';
    b.setAttribute('style', 'position:fixed;left:8px;right:8px;top:max(8px,env(safe-area-inset-top));z-index:2147483000;background:#111827;color:#f9fafb;'
      + 'border:1px solid #374151;border-radius:12px;padding:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)');
    var title = mode === 'export' ? 'Moving to the five Meridian apps' : 'Moving from Meridian Family?';
    var text = mode === 'export' ? 'Save everything (chats, settings, jobs, library) to Download/NullCloud. API keys and passwords stay out.' : 'Import the file you exported from Meridian Family (Download/NullCloud/meridian-export-….txt). API keys are not in it; enter them again.';
    b.innerHTML = '<b style="display:block;margin-bottom:4px">' + title + '</b><span id="mporttext">' + text + '</span>'
      + '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button id="mportgo" style="min-height:40px;padding:0 14px;border-radius:10px;border:0;background:#2563eb;color:#fff;font:inherit">'
      + (mode === 'export' ? 'Export' : 'Import') + '</button><button id="mportno" style="min-height:40px;padding:0 14px;border-radius:10px;border:1px solid #4b5563;background:transparent;color:#f9fafb;font:inherit">'
      + (mode === 'export' ? 'Close' : 'Not now') + '</button></div>';
    D.body.appendChild(b);
    var say = function (t) { D.getElementById('mporttext').textContent = t; };
    D.getElementById('mportno').onclick = function () { if (mode === 'import') { try { localStorage.setItem(FLAG, 'dismissed'); sessionStorage.setItem('m-port-pending', 'dismissed'); } catch (e) { } } b.remove(); };
    D.getElementById('mportgo').onclick = function () {
      if (mode === 'export') { var r = exportNow(); say(r.saved ? 'Saved ' + r.count + ' entries to ' + r.saved + (r.skipped ? ' (' + r.skipped + ' secret entries left out).' : '.') + ' Install the five apps, then import this file in each.' : 'Could not save: ' + r.error); return; }
      if (!W.MeridianImport) { say('This build has no file picker.'); return; }
      W.__meridianImport = function (text) {
        if (text == null) { say('Nothing picked.'); return; }
        var r = importText(text);
        if (r.error) { say(r.error); return; }
        try { sessionStorage.setItem('m-port-pending', text); } catch (e) { }
        say('Imported ' + r.count + ' entries. Restarting…'); setTimeout(function () { location.reload(); }, 600);
      };
      try { W.MeridianImport.pick(); } catch (e) { say('Could not open the picker: ' + e.message); }
    };
  }
  W.MeridianPort = { collect: collect, exportNow: exportNow, importText: importText, banner: banner, FLAG: FLAG };
  pending();   /* runs at once: this script is the first one in each app's <head> */
  /* the merged app offers the export at start; a standalone app opens straight into the app (import is in its Settings) */
  function start() { if (W.__meridianExportBuild) banner('export'); }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
})(window);
