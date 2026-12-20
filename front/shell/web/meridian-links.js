/* MERIDIAN_LINKS  meridian-links.js (3.0.00, shared): the places people go for models, code and help, opened over the app.
   MeridianLinks.open(url)        https page as a Custom Tab over the app (window.MeridianWeb, Back returns to the app);
                                  an older build opens it in the browser (MeridianPhone.open / NC.openUrl / Phone.openUrl)
   MeridianLinks.row(group)       HTML: a row of link chips for "models", "code" or "help" (or "all")
   Any element with data-mlink="<url>" opens that url when tapped (one listener for the whole page). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("shell.links", function () { return window.MeridianLinks; });
(function (W) {
  "use strict";
  var NETS = {
    models: [
      ["Hugging Face · GGUF trending", "https://huggingface.co/models?library=gguf&sort=trending"],
      ["ggml-org (llama.cpp's own)", "https://huggingface.co/ggml-org"],
      ["Unsloth GGUF", "https://huggingface.co/unsloth"],
      ["bartowski GGUF", "https://huggingface.co/bartowski"],
      ["ModelScope", "https://www.modelscope.cn/models"],
      ["Ollama library", "https://ollama.com/library"],
      ["Hugging Face · your account", "https://huggingface.co/settings/tokens"]
    ],
    code: [
      ["GitHub", "https://github.com"],
      ["Your repositories", "https://github.com/kukirin-ui?tab=repositories"],
      ["llama.cpp", "https://github.com/ggml-org/llama.cpp"],
      ["llama.cpp releases", "https://github.com/ggml-org/llama.cpp/releases"],
      ["Termux packages", "https://github.com/termux/termux-packages"],
      ["Termux on GitHub", "https://github.com/termux/termux-app/releases"],
      ["Termux on F-Droid", "https://f-droid.org/packages/com.termux/"]
    ],
    help: [
      ["r/LocalLLaMA", "https://www.reddit.com/r/LocalLLaMA/"],
      ["r/termux", "https://www.reddit.com/r/termux/"],
      ["XDA Forums", "https://xdaforums.com/"],
      ["Termux wiki", "https://wiki.termux.com/"],
      ["Stack Overflow", "https://stackoverflow.com/"]
    ]
  };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function open(url) {
    var u = String(url || "").trim();
    if (!/^https:\/\//i.test(u)) return "blocked";
    try { if (W.MeridianWeb && String(W.MeridianWeb.has()) === "1") return String(W.MeridianWeb.open(u)); } catch (e) { }
    try { if (W.MeridianPhone && W.MeridianPhone.open) { W.MeridianPhone.open(u); return "browser"; } } catch (e) { }
    try { if (W.NC && W.NC.openUrl) { W.NC.openUrl(u); return "browser"; } } catch (e) { }
    try { if (MeridianPage.need("app.phone") && MeridianPage.need("app.phone").openUrl) { MeridianPage.need("app.phone").openUrl(u); return "browser"; } } catch (e) { }
    try { if (W.MeridianStudio && W.MeridianStudio.browse) { W.MeridianStudio.browse(u); return "pane"; } } catch (e) { }   /* NullCloud's own web pane */
    return "none";
  }
  function row(group) {
    var g = group === "all" ? NETS.models.concat(NETS.code, NETS.help) : (NETS[group] || []);
    return '<div class="ml-row">' + g.map(function (l) { return '<button type="button" class="ml-chip" data-mlink="' + esc(l[1]) + '">' + esc(l[0]) + ' ↗</button>'; }).join("") + '</div>';
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-mlink]"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation(); open(b.getAttribute("data-mlink"));
  }, true);
  var css = document.createElement("style");
  css.textContent = ".ml-row{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}.ml-chip{border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;border-radius:16px;padding:6px 11px;font-size:13px}";
  (document.head || document.documentElement).appendChild(css);
  W.MeridianLinks = { open: open, row: row, NETS: NETS };
})(window);
