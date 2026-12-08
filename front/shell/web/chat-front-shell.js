/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */



function uid(){ return "c"+Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function toast(m){ const el=document.getElementById("toast"); if(el){ el.textContent=m; el.classList.remove("hidden"); setTimeout(()=>el.classList.add("hidden"),2400);} }
function esc(s){ return String(s??"").replace(/[&<>"']/g, c=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
function toastEl(){ return '<div id="toast" class="toast pill hidden"></div>'; }
function svg(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ic[n] || "") + '</svg>'; }
function haptic() { try { if (prefs.haptics !== false) MeridianPhone.haptic(); } catch (e) {} }

/* ---------- light markdown for answers ---------- */
function md(text) {
  const parts = String(text || "").split(/```/);
  return parts.map(function (p, i) {
    if (i % 2 === 1) {
      const nl = p.indexOf("\n"); const lang = nl > 0 ? p.slice(0, nl).trim() : ""; const code = nl > 0 ? p.slice(nl + 1) : p;
      const runnable = /^(termux|bash|sh|shell|zsh)$/i.test(lang);
      return '<div class="x-code"><div class="x-codeh"><span>' + esc(lang || "code") + '</span><span class="x-mini">' + (runnable ? '<button type="button" class="x-copy run" data-xrun="' + esc(code.trim()) + '">Run</button>' : '') + '<button type="button" class="x-copy" data-copy="' + esc(code) + '">Copy</button></span></div><pre>' + esc(code.replace(/\n$/, "")) + '</pre></div>';
    }
    return esc(p).replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/^### (.*)$/gm, "<h4>$1</h4>").replace(/^## (.*)$/gm, "<h3>$1</h3>")
      .replace(/^[-*] (.*)$/gm, "<li>$1</li>").replace(/\n/g, "<br>");
  }).join("");
}
/* 3.0.32: what the family status shows (meridian-watch.js) */
function watchSay(what, level) { try { if (window.MeridianWatch) MeridianWatch.say(what, level); } catch (e) { } }
/* 3.0.37 Guard › Quiet the phone: when it is on, the apps a model does not need stop before any model loads */
function quietFirst() { return window.PhoneFocus && PhoneFocus.auto() ? PhoneFocus.run().then(function (r) { if (r && r.ok && r.msg) toast(r.msg); }, function () { }) : Promise.resolve(); }
