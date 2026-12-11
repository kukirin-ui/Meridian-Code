/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function toastEl(){ return '<div id="toast" class="toast pill hidden"></div>'; }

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
