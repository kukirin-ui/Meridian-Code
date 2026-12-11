/* Meridian 3.0.00: Parallel's online model, through Chat. Chat is the family's one home for API platforms (keys in Chat's
   Android Keystore, provider and model in Chat's online seat); Parallel sends messages through window.MeridianCloud
   (shared/java/port/Cloud.java -> Chat's CloudGate) and gets text back, never a key.
     FamilyCloud.seat()                 { ok, provider, name, model, key, why }
     FamilyCloud.chat(messages, opts)   Promise { ok, text, err, code, ms, model, provider, usage }; opts: max_tokens,
                                        temperature, response_format, timeoutMs, id (to cancel)
     FamilyCloud.cancel(id)
     FamilyCloud.ask(task)              Promise of the JSON text the old native askNet gave: {"answer","steps"} or {"error"}.
                                        The same two prompts and the same reading of the reply (a question gets ANSWER:,
                                        a job gets Termux commands, one per line).
     FamilyCloud.move()                 once: the API platforms Parallel saved before 3.0.00 move into Chat, then Parallel's
                                        file is emptied. Chat's own key for a provider wins. { moved, kept, failed, none } */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("parallel.cloud", function () { return window.FamilyCloud; });
(function () {
  "use strict";
  var W = window;
  if (W.FamilyCloud) return;
  var waits = {};
  W.__meridianCloud = function (id, raw) {
    var f = waits[id]; if (!f) return; delete waits[id];
    var j; try { j = JSON.parse(raw); } catch (e) { j = { ok: false, err: "Chat's answer could not be read." }; }
    f(j);
  };
  function bridge() { return W.MeridianCloud && typeof W.MeridianCloud.start === "function" ? W.MeridianCloud : null; }
  function seat() {
    var b = bridge(); if (!b) return { ok: false, why: "Update Meridian: this build has no way to Chat's online models." };
    try { return JSON.parse(b.seat()); } catch (e) { return { ok: false, why: "Chat did not answer." }; }
  }
  function chat(messages, opts) {
    opts = opts || {};
    var b = bridge(), id = opts.id || ("c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
    if (!b) return Promise.resolve({ ok: false, err: seat().why });
    var body = { messages: messages };
    ["max_tokens", "temperature", "response_format"].forEach(function (k) { if (opts[k] != null) body[k] = opts[k]; });
    return new Promise(function (resolve) {
      var t = 0;
      waits[id] = function (j) { if (t) clearTimeout(t); resolve(j); };
      if (opts.timeoutMs) t = setTimeout(function () { if (!waits[id]) return; delete waits[id]; try { b.cancel(id); } catch (e) { } resolve({ ok: false, err: "No answer in " + Math.round(opts.timeoutMs / 1000) + " s." }); }, opts.timeoutMs);
      var started = "";
      try { started = String(b.start(id, JSON.stringify(body))); } catch (e) { started = ""; }
      if (started !== "ok") { delete waits[id]; if (t) clearTimeout(t); resolve({ ok: false, err: "Chat could not be asked." }); }
    });
  }
  function cancel(id) { var b = bridge(); if (b) try { b.cancel(id); } catch (e) { } }

  /* ---------------------------------------------------------------- Parallel's Termux ask (was native askNet) */
  var ANSWER = "Answer the user's question in plain sentences. Start with ANSWER: and then the answer itself. Do not add a shell command. Do not use curl. Do not tell the user to look it up. Task: ";
  var TERMUX = "The user is on an Android phone, in Termux. If they want something installed or built, reply with shell commands only, one per line, no markdown. If they ask a question, start with ANSWER: and a short reply. Do not invent live numbers such as today's weather. For weather only, after the answer add one line: curl -fsS \"https://wttr.in/PLACE?format=3\". Task: ";
  var CMD = /^(?:(?:pkg|apt|apt-get|dpkg|curl|wget|getprop|termux-[a-z0-9-]+|python3?|pip3?|npm|npx|node|git|clang|gcc|cmake|make|ninja|ls|cat|free|df|du|uname|ping|ssh|ssh-keygen|sshd|vim|nvim|nano|cd|mkdir|echo|printf|export|chmod|chown|cp|mv|rm|tar|unzip|zip|sed|awk|grep|rg|find|which|source|bash|sh|proot-distro|cargo|rustc|go|java|javac|ruby|php|lua|perl|ffmpeg|sqlite3|rsync|tmux|nproc|env|test|llama-cli|llama-server)\b|clang\+\+|g\+\+|\[ |\.\/)/i;
  /** a question gets plain sentences; anything about installing, Termux or a command gets commands */
  function isQuestion(task) {
    var t = String(task || "").trim().toLowerCase();
    if (/install|pkg |termux|command/.test(t)) return false;
    return /^(what|who|why|when|where|explain|define|tell me)/.test(t) || t.indexOf("?") >= 0;
  }
  /** the reply as { answer, steps }: command lines become steps (a question drops curl and wget), the other lines are the answer */
  function split(text, task) {
    var s = String(text || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim(), steps = [], words = [];
    if (s.indexOf("ANSWER:") === 0) s = s.slice(7).trim();
    s.split("\n").forEach(function (line) {
      var l = line.trim(); if (!l || l.indexOf("```") === 0) return;
      l = l.replace(/^\d+[).\s]+/, "").trim();
      if (l.indexOf("$ ") === 0) l = l.slice(2).trim();
      if (l.indexOf("ANSWER:") === 0) l = l.slice(7).trim();
      if (!l) return;
      if (CMD.test(l)) steps.push(l); else words.push(l);
    });
    if (isQuestion(task)) steps = steps.filter(function (c) { return !/^(curl|wget)/i.test(c); });
    var answer = words.join("\n").trim();   /* lines kept: LEARN_CARD and OPEN_APP are read line by line (the old native split joined them with spaces) */
    if (!answer && !steps.length) return { error: "The model did not answer the question." };
    var o = {}; if (answer) o.answer = answer; o.steps = steps; return o;
  }
  function ask(task, opts) {
    return chat([{ role: "user", content: (isQuestion(task) ? ANSWER : TERMUX) + String(task || "") }], Object.assign({ temperature: 0.2, max_tokens: 1200 }, opts || {}))
      .then(function (r) { return JSON.stringify(r.ok ? split(r.text, task) : { error: r.err || "The model did not answer." }); });
  }

  /* ---------------------------------------------------------------- the move into Chat (once) */
  var HOSTS = [[/api\.groq\.com/, "groq", "Groq"], [/openrouter\.ai/, "openrouter", "OpenRouter"],
    [/api\.mistral\.ai/, "mistral", "Mistral"], [/api\.cerebras\.ai/, "cerebras", "Cerebras"], [/integrate\.api\.nvidia\.com/, "nvidia", "NVIDIA NIM"],
    [/api\.openai\.com/, "openai", "OpenAI"], [/api\.x\.ai/, "xai", "Grok (xAI)"]];
  /** a saved platform as Chat's provider: a known host is that provider; anything else (Anthropic's OpenAI-compatible
      address included) is Chat's Custom, which holds one key */
  function provider(base) {
    var b = String(base || "").replace(/\/+$/, "");
    if (/(^|\.)googleapis\.com(\/|$)/i.test(b.replace(/^https?:\/\//, ""))) return null;   /* a provider the owner removed is not moved */
    for (var i = 0; i < HOSTS.length; i++) if (HOSTS[i][0].test(b)) return { provider: HOSTS[i][1], name: HOSTS[i][2], base: b };
    return /^https:\/\//.test(b) ? { provider: "custom", name: b.replace(/^https:\/\//, "").split("/")[0], base: b } : null;
  }
  function move() {
    var P = W.MeridianPhone, b = bridge(), res = { moved: [], kept: [], failed: [], none: true };
    if (!P || typeof P.loadPlatforms !== "function" || !b) return res;
    var saved; try { saved = JSON.parse(P.loadPlatforms() || "{}"); } catch (e) { return res; }
    var list = [].concat(saved && saved.active ? [saved.active] : [], saved && Array.isArray(saved.items) ? saved.items : []);
    var done = {};
    list.forEach(function (it) {
      if (!it || !it.key) return;
      var p = provider(it.base); if (!p || done[p.provider]) return;
      done[p.provider] = true; res.none = false;
      var r; try { r = JSON.parse(b.adopt(JSON.stringify({ provider: p.provider, name: p.name, base: p.base, model: String(it.model || ""), key: String(it.key) }))); } catch (e) { r = { ok: false }; }
      (r.ok ? (r.kept === "chat" ? res.kept : res.moved) : res.failed).push(p.name);
    });
    if (!res.none && !res.failed.length) { try { P.savePlatforms(JSON.stringify({ active: { base: "", model: "", key: "" }, items: [] })); } catch (e) { } }
    return res;
  }

  W.FamilyCloud = { seat: seat, chat: chat, cancel: cancel, ask: ask, move: move, isQuestion: isQuestion, split: split, provider: provider };
})();
