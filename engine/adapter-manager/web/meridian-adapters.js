/* MERIDIAN_ADAPTERS  meridian-adapters.js (3.0.00, shared): LoRA adapters on Chat's model server, for the other apps.
   Chat loads a base model with every adapter of that base (files <base>.<slot>.lora.gguf, --lora-init-without-apply, all
   at scale 0). Any app that sends a request to that server can name the adapter for its job:
     MeridianAdapters.lora(baseUrl, slot, get) -> Promise<[{id, scale}] | null>   null = the plain base (no adapter)
       baseUrl  the server's OpenAI base, e.g. http://127.0.0.1:8080/v1
       slot     one of MeridianAdapters.SLOTS
       get(url) -> Promise<{ ok, text }>   the app's own GET through Core (an empty body is a GET in Core's http job)
   The server's own list (GET /lora-adapters) gives the ids, so they are right whatever Chat loaded; it is asked once a
   minute per server. A failed read uses the last list that server gave (kept across page loads); null only when the
   server never listed any adapter. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("adapters", function () { return window.MeridianAdapters; });
(function (W) {
  "use strict";
  /* one job or one or two subjects each; the file is <base>.<slot>.lora.gguf */
  var SLOTS = {
    "code-py": "writes and fixes Python",
    "code-sh": "writes and fixes shell and Termux scripts",
    "code-web": "writes and fixes JavaScript, TypeScript, HTML and CSS",
    "code-c": "writes and fixes C and C++",
    "code-jvm": "writes and fixes Kotlin and Java",
    "code-rust-go": "writes and fixes Rust and Go",
    "fixer-shell": "finds why a Termux command failed and fixes it",
    "worker-shell": "does a task with Termux commands and checks the result",
    judge: "decides whether an answer or a fix is right",
    cards: "writes and repairs library cards",
    android: "Android, ADB, permissions, root and kernels",
    llm: "local models, llama.cpp, GGUF and quantization",
    net: "networking, HTTP, APIs and VPNs",
    chat: "Meridian's own voice and rules in conversation"
  };
  /* the base model the 14 adapters were trained on, and only for: Qwen3.5-4B (Hugging Face Qwen/Qwen3.5-4B); any GGUF made
     from it fits (Qwen3.5-4B-Q4_K_M.gguf, Qwen_Qwen3.5-4B-Q4_K_M.gguf). On another model they would not fit, so they are not loaded */
  var BASE = "Qwen3.5-4B";
  function forBase(name) { return /qwen[\s_.-]*3\.5[\s_.-]*4b(?![\d.])/i.test(String(name || "").replace(/^.*\//, "")); }
  var CODE = { py: "code-py", python: "code-py", sh: "code-sh", bash: "code-sh", shell: "code-sh", zsh: "code-sh",
    js: "code-web", mjs: "code-web", javascript: "code-web", ts: "code-web", typescript: "code-web", html: "code-web", css: "code-web",
    c: "code-c", h: "code-c", cpp: "code-c", cc: "code-c", hpp: "code-c", "c++": "code-c",
    kt: "code-jvm", kts: "code-jvm", kotlin: "code-jvm", java: "code-jvm", rs: "code-rust-go", rust: "code-rust-go", go: "code-rust-go" };
  /* the code adapter for a language name or a file name ("python", "main.cpp"); "" when none fits */
  function codeSlot(x) { var k = String(x || "").toLowerCase(); var e = (k.match(/\.([a-z+]+)$/) || [])[1]; return CODE[e || k] || ""; }
  /* the subject adapter for a question; "" when none fits (then the job's own adapter or the plain base) */
  function topicSlot(text) {
    /* llama.cpp, whisper.cpp, ggml.cpp are projects, not C++ files: their name is not a file name below */
    var t = " " + String(text || "").toLowerCase().replace(/\b(llama|whisper|ggml|stable-diffusion)\.cpp\b/g, "$1cpp") + " ";
    var m = t.match(/```(python|py|bash|sh|shell|javascript|js|typescript|ts|html|css|c\+\+|cpp|c|kotlin|java|rust|go)\b/) || t.match(/\b(python|bash|javascript|typescript|kotlin|java|rust|golang|cpp)\b|\s(c\+\+)(?=[\s,.;:!?)]|$)/) || t.match(/(?<![\w-])[\w-]+\.(py|sh|js|ts|kt|java|rs|go|cpp|c|h)\b/);
    if (m) { var w = m[1] || m[2]; return codeSlot(w === "golang" ? "go" : w); }   /* \b does not stand after c++ (+ is no word character): c++ is matched by its spaces */
    if (/\b(adb|fastboot|magisk|root(ed)?|kernel|apk|android|termux|shizuku|selinux|bootloader|recovery|twrp)\b/.test(t)) return "android";
    if (/\b(gguf|llama\.?cpp|llama-server|quanti[sz]\w*|lora|ollama|tokens?\/s|context (size|window)|q4_k_m|model (file|weights))\b/.test(t)) return "llm";
    if (/\b(http|https|curl|api|dns|vpn|wireguard|tcp|udp|port \d+|ssl|tls|proxy|ip address|router|wi-?fi)\b/.test(t)) return "net";
    return "";
  }
  var cache = {};   /* origin -> { t, list } */
  function origin(u) { var m = String(u || "").match(/^(https?:\/\/[^\/]+)/i); return m ? m[1] : ""; }
  function slotOf(path) { var m = String(path || "").match(/\.([a-z][a-z-]*)\.lora\.gguf$/i); return m ? m[1].toLowerCase() : ""; }
  function list(baseUrl, get) {
    var o = origin(baseUrl);
    if (!o || !/^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(o) || typeof get !== "function") return Promise.resolve([]);
    var c = cache[o];
    if (c && Date.now() - c.t < 60000) return Promise.resolve(c.list);
    return Promise.resolve().then(function () { return get(o + "/lora-adapters"); }).then(function (r) {
      if (!r || (!r.ok && !r.status)) return last(o);   /* the read failed (no answer): not "the server has no adapters" */
      var l = []; try { l = r.ok ? JSON.parse(r.text) : []; } catch (e) { l = []; }
      l = Array.isArray(l) ? l.filter(function (a) { return a && a.id != null && a.path; }) : [];
      cache[o] = { t: Date.now(), list: l }; keep(o, l);
      return l;
    }, function () { return last(o); });
  }
  /* the last list a server gave, kept across page loads: when a read fails, the request still names every adapter (at 0
     except the slot's), because a request that names none runs them all at scale 1 on llama-server builds that ignore
     --lora-init-without-apply. A server that answers with no adapters replaces it with an empty list. */
  var LAST = "meridian-adapters-last";
  function keep(o, l) { try { var m = JSON.parse(W.localStorage.getItem(LAST) || "{}"); m[o] = { t: Date.now(), list: l }; W.localStorage.setItem(LAST, JSON.stringify(m)); } catch (e) { } }
  function last(o) { try { var m = JSON.parse(W.localStorage.getItem(LAST) || "{}"); return (m[o] && Array.isArray(m[o].list)) ? m[o].list : []; } catch (e) { return []; } }
  /* one event for the Adapters page (Core's evr.adapter; Chat folds them into its history). Never throws. */
  function note(slot, kind, job, err) {
    try { if (W.MeridianBus && W.MeridianBus.record) W.MeridianBus.record("evr.adapter", { slot: String(slot || "base").slice(0, 32), kind: kind, job: String(job || "").slice(0, 40), err: String(err || "").slice(0, 200), at: Date.now() }); } catch (e) { }
    try { if (typeof W.__adapterNote === "function") W.__adapterNote(slot, kind, job, err); } catch (e) { }
  }
  /* how the job that used this slot ended (pass: exit 0, a passed check, tests green) */
  function outcome(slot, pass, job, err) { if (slot) note(slot, pass ? "pass" : "fail", job, pass ? "" : err); }
  function lora(baseUrl, slot, get, job) {
    /* a request without "lora" runs every loaded adapter at scale 1 (llama-server ignores --lora-init-without-apply on
       some builds), so when the server has adapters the answer always names all of them: the slot's at 1, the rest 0 */
    return list(baseUrl, get).then(function (l) {
      if (!l.length) return null;
      var hit = SLOTS[slot] ? l.filter(function (a) { return slotOf(a.path) === slot; })[0] : null;
      if (SLOTS[slot]) note(slot, hit ? "used" : "missing", job);
      return l.map(function (a) { return { id: a.id, scale: a === hit ? 1 : 0 }; });
    });
  }
  /* 3.0.30 the model servers and jobs are declared once, in docs/ports.json "models" (tools/gen/genports.py writes Core's
     ModelRoles and the copy in MeridianBus). ROLES is a view of it by port: owner, name, what, and every job that may run
     there (a seat's or a chain's); portFor(job) is the first server of the job. Apps send the job; Core picks the server. */
  function table() { try { return W.MeridianBus && W.MeridianBus.models ? W.MeridianBus.models() : null; } catch (e) { return null; } }
  var ROLES = (function () {
    var t = table(), out = {};
    if (!t) return out;
    Object.keys(t.servers).forEach(function (p) { var v = t.servers[p]; out[p] = { owner: v.owner, role: v.name, jobs: [], what: v.what }; });
    Object.keys(t.jobs).forEach(function (j) { t.jobs[j].ports.forEach(function (p) { if (out[p]) out[p].jobs.push(j); }); });
    return out;
  })();
  function portFor(job) { var t = table(), j = t && t.jobs[String(job)]; return j ? Number(j.ports[0]) : 0; }
  W.MeridianAdapters = { ROLES: ROLES, portFor: portFor, SLOTS: SLOTS, BASE: BASE, forBase: forBase, lora: lora, slotOf: slotOf, codeSlot: codeSlot, topicSlot: topicSlot, note: note, outcome: outcome, forget: function () { cache = {}; } };
})(window);
