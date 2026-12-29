/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function toastEl(){ return '<div id="toast" class="toast pill hidden"></div>'; }

/* a Mermaid block of an answer, drawn by the family's own painter (media/diagram); "" when it cannot be read, and the
   source is shown as code with the reason. The last ones are kept: an answer is painted again with every message. */
const mmdSeen = new Map();
function mmdHtml(src) {
  if (mmdSeen.has(src)) return mmdSeen.get(src);
  const P = window.MeridianMermaid, Dg = window.MeridianDiagram;
  const r = P && Dg && Dg.inline ? P.parse(src) : { ok: false, why: "" };
  const pic = r.ok ? Dg.inline(r.ir, Math.min(460, Math.max(260, (window.innerWidth || 412) - 72))) : "";
  const out = { pic: pic, why: pic ? "" : r.why || "" };
  mmdSeen.set(src, out); if (mmdSeen.size > 40) mmdSeen.delete(mmdSeen.keys().next().value);
  return out;
}
document.addEventListener("click", function (ev) {
  const b = ev.target && ev.target.closest && ev.target.closest("[data-mmd]"); if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  MeridianEngines.ask("media", "diagram", { mermaid: b.getAttribute("data-mmd"), show: true }, { from: "chat" }).then(function (r) { if (r.state !== "done") toast("The diagram could not be opened: " + r.why); });
}, true);
/* ---------- an answer as a person should see it (kernel/text: one Markdown for every app); here only how a block of code looks ---------- */
function mdCode(lang, code, closed) {
    /* drawn when its fence is closed; while it is still being written it is code */
    const mmd = /^mermaid$/i.test(lang) && closed ? mmdHtml(code.trim()) : null;
    if (mmd && mmd.pic) return '<div class="x-code x-mmd"><div class="x-codeh"><span>diagram</span><span class="x-mini"><button type="button" class="x-copy" data-mmd="' + esc(code.trim()) + '">Open</button><button type="button" class="x-copy" data-copy="' + esc(code) + '">Copy</button></span></div>' + mmd.pic + '<details><summary>Source</summary><pre>' + esc(code.replace(/\n$/, "")) + '</pre></details></div>';
    const runnable = /^(termux|bash|sh|shell|zsh)$/i.test(lang);
    return '<div class="x-code"><div class="x-codeh"><span>' + esc(lang || "code") + '</span><span class="x-mini">' + (runnable ? '<button type="button" class="x-copy run" data-xrun="' + esc(code.trim()) + '">Run</button>' : '') + '<button type="button" class="x-copy" data-copy="' + esc(code) + '">Copy</button></span></div><pre>' + esc(code.replace(/\n$/, "")) + '</pre>' + (mmd && mmd.why ? '<p class="x-mmdwhy">Shown as text: ' + esc(mmd.why) + '</p>' : "") + '</div>';
}
function md(text) {
  const s = MeridianText.split(text);
  return '<div class="mt-a">' + (s.think ? '<details class="mt-k"><summary>' + (s.open ? "Thinking" : "What it thought first") + '</summary><div>' + esc(s.think) + '</div></details>' : "") + MeridianText.html(s.answer, { code: mdCode }) + '</div>';
}
