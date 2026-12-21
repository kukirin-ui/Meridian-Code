/* Report a problem: the same form in all five apps (Settings).
   The app writes the report; the person reads all of it, then posts it on GitHub with their own account
   (kukirin-ui/meridian-releases, public) or sends it by email. Nothing leaves the phone by itself: both
   buttons are plain links, opened only by the person's tap (NavGuard: https and mailto, main frame, gesture).
   No token, no account data, no email address of the person is read.
   MeridianReport.button()  the Settings row        MeridianReport.open()  the form */
(function (W, D) {
  'use strict';
  if (W.MeridianReport) return;
  var REPO = 'https://github.com/kukirin-ui/meridian-releases';
  var MAIL = 'kalyx.solutions@proton.me';
  var MAX_URL = 7000;   /* GitHub refuses very long new-issue links; the text is cut with a note */
  var APPS = { www: 'Chat', www_gaming: 'Gaming', www_parallel: 'Parallel', www_nullcloud: 'NullCloud', hub: 'Core' };

  /* the last error this page saw, so a report can carry it (the person decides) */
  var lastErr = null;
  function keep(msg, where) {
    msg = String(msg || '').slice(0, 600); if (!msg) return;
    lastErr = { msg: msg, where: String(where || '').slice(0, 200), at: new Date().toISOString().slice(0, 19).replace('T', ' ') };
  }
  W.addEventListener('error', function (e) { keep(e && (e.message || (e.error && e.error.message)), e && e.filename ? String(e.filename).split('/').pop() + ':' + e.lineno : ''); });
  W.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; keep(r && r.message ? r.message : r, 'promise'); });

  function appName() {
    var m = String(location.pathname || '').match(/\/(www(?:_[a-z]+)?|hub)\//);
    return (m && APPS[m[1]]) || W.MERIDIAN_APP_NAME || 'Meridian';
  }
  function appVersion() {
    try { if (W.MeridianPhone && MeridianPhone.version) return String(MeridianPhone.version() || ''); } catch (e) { }
    try { if (W.MeridianCore && MeridianCore.call) { var ci = JSON.parse(MeridianCore.call('core.info', '{}') || '{}'); if (ci && ci.version) return String(ci.version); } } catch (e) { }
    return '';
  }
  function phone() {
    var ua = String(navigator.userAgent || ''), a = ua.match(/Android ([0-9.]+)/), m = ua.match(/Android [0-9.]+; ([^;)]+?)(?: Build\/|\))/);
    var model = m ? m[1].trim() : '';
    if (model === 'K') model = '';   /* newer Chrome hides the model ("K"); then there is nothing to say */
    return { android: a ? a[1] : '', model: model };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var CSS = '' +
    '#mrep{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}' +
    '#mrep .mrep-p{box-sizing:border-box;width:100%;max-width:520px;max-height:92vh;max-height:92dvh;overflow:auto;overscroll-behavior:contain;padding:18px 16px calc(16px + env(safe-area-inset-bottom));border-radius:20px 20px 0 0;' +
      'background:#0e1219;color:#eef2f7;border:1px solid var(--accent-border,rgba(120,180,255,.45));border-bottom:0;box-shadow:0 -10px 40px -12px var(--accent-glow,rgba(80,160,255,.35));font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '#mrep .mrep-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px}' +
    '#mrep .mrep-h b{font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent,#5ab8ff)}' +
    '#mrep .mrep-x{background:none;border:1px solid var(--line,rgba(255,255,255,.18));color:inherit;border-radius:999px;padding:6px 14px;font:inherit;font-size:13px}' +
    '#mrep .mrep-lead{margin:2px 0 12px;opacity:.78;font-size:13px}' +
    '#mrep label{display:block;margin:10px 0 0;font-size:13px;opacity:.86}' +
    '#mrep input[type=text],#mrep textarea{box-sizing:border-box;display:block;width:100%;margin-top:6px;padding:11px 12px;border-radius:12px;border:1px solid var(--line,rgba(255,255,255,.2));background:#080b10;color:inherit;font:inherit;font-size:15px;resize:vertical}' +
    '#mrep textarea{min-height:92px}' +
    '#mrep input[type=text]:focus,#mrep textarea:focus{outline:none;border-color:var(--accent,#5ab8ff);box-shadow:0 0 0 3px var(--accent-glow,rgba(90,184,255,.25))}' +
    '#mrep .mrep-chk{display:flex;gap:10px;align-items:flex-start;margin-top:12px;font-size:13px;opacity:.9}' +
    '#mrep .mrep-chk input{margin-top:2px;width:18px;height:18px;accent-color:var(--accent,#5ab8ff)}' +
    '#mrep .mrep-sec{margin:16px 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent,#5ab8ff)}' +
    '#mrep pre{margin:0;padding:10px 12px;max-height:180px;overflow:auto;border-radius:12px;background:#080b10;border:1px solid var(--line,rgba(255,255,255,.14));font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word}' +
    '#mrep .mrep-b{display:grid;gap:8px;margin-top:14px}' +
    '#mrep .mrep-b a,#mrep .mrep-b button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;border-radius:999px;font:inherit;font-weight:600;text-decoration:none;border:1px solid var(--accent-border,rgba(120,180,255,.45));color:#eef2f7;background:none}' +
    '#mrep .mrep-b .mrep-gh{background:var(--accent,#5ab8ff);color:var(--btnfg,#041018);border-color:transparent}' +
    '#mrep .mrep-b [aria-disabled=true]{opacity:.45;pointer-events:none}' +
    '#mrep .mrep-b svg{width:18px;height:18px;fill:currentColor}' +
    '#mrep .mrep-note{margin:10px 0 0;font-size:12px;opacity:.7}' +
    'html[data-theme=light] #mrep .mrep-p{background:#fbfbfe;color:#1b1d26}' +
    'html[data-theme=light] #mrep input[type=text],html[data-theme=light] #mrep textarea,html[data-theme=light] #mrep pre{background:#fff;color:#1b1d26;border-color:rgba(0,0,0,.16)}' +
    'html[data-theme=light] #mrep .mrep-b a:not(.mrep-gh),html[data-theme=light] #mrep .mrep-b button{color:#1b1d26}';
  var GH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';

  function report(f) {
    var p = phone(), app = appName(), ver = appVersion();
    var title = '[' + app + '] ' + (f.title.trim() || 'Problem');
    var lines = [];
    lines.push('**What happened**', f.what.trim() || '(not written)', '');
    if (f.steps.trim()) lines.push('**Steps before it**', f.steps.trim(), '');
    lines.push('**Phone**', '- App: ' + app + (ver ? ' ' + ver : ''), '- Android: ' + (p.android || 'unknown') + (p.model ? '\n- Model: ' + p.model : ''));
    if (f.err && lastErr) lines.push('', '**Last error the app saw** (' + lastErr.at + ')', '```', lastErr.msg + (lastErr.where ? '\n at ' + lastErr.where : ''), '```');
    lines.push('', '_Sent from Report a problem in ' + app + '._');
    return { title: title, body: lines.join('\n') };
  }
  function ghUrl(r) {
    var u = REPO + '/issues/new?title=' + encodeURIComponent(r.title) + '&body=' + encodeURIComponent(r.body);
    if (u.length > MAX_URL) {
      var cut = r.body.slice(0, Math.max(200, r.body.length - (u.length - MAX_URL) / 3 - 80)) + '\n\n(cut: the text was too long for a link)';
      u = REPO + '/issues/new?title=' + encodeURIComponent(r.title) + '&body=' + encodeURIComponent(cut);
    }
    return u;
  }
  function mailUrl(r) { return 'mailto:' + MAIL + '?subject=' + encodeURIComponent(r.title) + '&body=' + encodeURIComponent(r.body.slice(0, 1800)); }

  function close() { var b = D.getElementById('mrep'); if (b) b.remove(); D.removeEventListener('keydown', onKey); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function open() {
    if (!D.getElementById('mrep-css')) { var st = D.createElement('style'); st.id = 'mrep-css'; st.textContent = CSS; (D.head || D.documentElement).appendChild(st); }
    close();
    var box = D.createElement('div'); box.id = 'mrep'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Report a problem');
    box.innerHTML = '<div class="mrep-p">' +
      '<div class="mrep-h"><b>Report a problem</b><button type="button" class="mrep-x" data-mrep-close>Close</button></div>' +
      '<p class="mrep-lead">Tell what went wrong. You see the whole report before anything leaves this phone.</p>' +
      '<label>Short title<input type="text" id="mrep-t" maxlength="90" autocomplete="off" placeholder="The model does not start"></label>' +
      '<label>What happened<textarea id="mrep-w" placeholder="What you saw, and what you expected instead"></textarea></label>' +
      '<label>What you did before it (optional)<textarea id="mrep-s" placeholder="1. Opened Model  2. Tapped Download"></textarea></label>' +
      (lastErr ? '<label class="mrep-chk"><input type="checkbox" id="mrep-e" checked><span>Add the last error the app saw: <i>' + esc(lastErr.msg.slice(0, 90)) + '</i></span></label>' : '') +
      '<p class="mrep-sec">This is what will be sent</p><pre id="mrep-pv"></pre>' +
      '<div class="mrep-b">' +
        '<a class="mrep-gh" id="mrep-gh" href="' + REPO + '/issues/new" rel="noopener">' + GH + 'Open on GitHub</a>' +
        '<a id="mrep-mail" href="mailto:' + MAIL + '">Send by email</a>' +
        '<button type="button" id="mrep-copy">Copy the report</button>' +
      '</div>' +
      '<p class="mrep-note">GitHub opens in your browser with the report filled in; you post it with your own GitHub account. ' +
        'Reports there are public, so leave out passwords, keys and anything private.</p>' +
    '</div>';
    D.body.appendChild(box);
    D.addEventListener('keydown', onKey);
    var $ = function (id) { return D.getElementById(id); };
    function sync() {
      var r = report({ title: $('mrep-t').value, what: $('mrep-w').value, steps: $('mrep-s').value, err: !!($('mrep-e') && $('mrep-e').checked) });
      $('mrep-pv').textContent = r.title + '\n\n' + r.body;
      var ready = !!($('mrep-t').value.trim() || $('mrep-w').value.trim());
      $('mrep-gh').href = ghUrl(r); $('mrep-mail').href = mailUrl(r);
      ['mrep-gh', 'mrep-mail'].forEach(function (id) { $(id).setAttribute('aria-disabled', String(!ready)); });
      box._r = r;
    }
    box.addEventListener('input', sync); box.addEventListener('change', sync);
    box.addEventListener('click', function (e) {
      if (e.target === box || (e.target.closest && e.target.closest('[data-mrep-close]'))) { close(); return; }
      if (e.target.closest && e.target.closest('#mrep-copy')) {
        var t = box._r ? box._r.title + '\n\n' + box._r.body : '';
        try { if (W.MeridianPhone && MeridianPhone.copy) MeridianPhone.copy(t); else navigator.clipboard.writeText(t); } catch (er) { }
        var b = $('mrep-copy'); b.textContent = 'Copied'; setTimeout(function () { if (b.isConnected) b.textContent = 'Copy the report'; }, 1600);
      }
    });
    sync();
  }

  W.MeridianReport = {
    open: open,
    lastError: function () { return lastErr; },
    note: keep,   /* an app can hand over an error it caught itself */
    button: function (cls) { return '<button type="button" class="' + (cls || 'ghost') + '" data-mrep-open>Report a problem</button>'; }
  };
  D.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-mrep-open]') : null; if (!b) return;
    e.preventDefault(); open();
  });
})(window, document);
