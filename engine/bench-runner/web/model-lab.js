/* MODEL_LAB  model-lab.js: Chat's Model Lab (3.0.00). Which model is better at what, measured on this phone.

   Speed   a live test against the model that is loaded (llama-server on 8080, through Core's work service, streamed): a live
           strip with the phase, the tokens as they come, generation tok/s, the phone's temperatures and Heat Guard; at the
           end prompt processing and generation measured apart, and where the time went (prompt vs answer).
   Tests   every answer checked by code, never by a model:
             tools    20 prompts, scored on the right tool AND exact arguments, with 10 tools and again with 40 (30 extra
                      distractor tools): a model that holds at 40 can be trusted with many tools. Seconds per call and the
                      answer's length are kept too: on a phone the answer's length often costs more than the prompt.
             code     5 functions, run against their unit tests in Termux (python3)
             json     5 strict JSON answers, values checked
             follow   5 instructions with a checkable rule (all capitals, exactly 3 bullets, a number only...)
             context  a code word hidden at 25, 50 and 75 % of a long text
           A scorecard per model and "best for" per category. Each result is also a learner outcome for Core (learner chat,
           action model:<test>), so the Concierge and the Reasoner know which model to use for what.
   Store   Hugging Face's GGUF models (the existing search and download into Termux), with what this phone measured
           next to each one, and the best model on this phone per category on top.
   Results imported from earlier runs on this phone (the 10 / 40 tool test, 21 Nov 2026) are marked "imported".
   Index   3.0.32 the Meridian Index: the same five tests twice on the same model, the model alone and the model with
           Meridian around it, so the number says what the system adds, not only what the weights know:
             tools    alone: all 40 tools; Meridian: the request picks its 6 likeliest tools first (words of the request
                      against each tool's name and description), as Chat gives a model only the tools that fit
             code     alone: one answer; Meridian: the failing test's output goes back once and the fixed answer runs
                      again (Meridian's fix loop)
             json     alone: asked for JSON; Meridian: llama-server holds the answer to a JSON schema of the keys and types
             follow   alone: one answer; Meridian: the rule is checked by code and, when it was broken, asked once more
                      with the rule named
             context  alone: the whole long text; Meridian: the 3 passages that share the most words with the question
                      (Meridian reads through search, not by holding everything)
           The index is the mean of the five pass rates, 0 to 100, alone and with Meridian, with what was measured
           (model file, GPU, date) and a report to copy, so anyone can run the same tests on the same model.

   window.ModelLab: body(), wire(), badge(name), score helpers for the tests (scoreTool, checkFollow, checkJson, sse). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("bench.modellab", function () { return window.ModelLab; });
(function () {
  "use strict";
  if (window.ModelLab) return;
  var W = window, D = document;
  var CATS = [["tools", "Tools"], ["code", "Code"], ["json", "JSON"], ["follow", "Instructions"], ["context", "Long context"], ["speed", "Speed"]];
  var BASE = "http://127.0.0.1:8080";

  /* ---------------------------------------------------------------- state */
  var IMPORTED = {
    "Qwen2.5-0.5B": { tools: { s10: 70, s40: 60, n: 20, at: "2026-11-21" } },
    "LFM2.5-1.2B": { tools: { s10: 80, s40: 60, n: 20, sec10: 1.7, out: 20, at: "2026-11-21" } },
    "LFM3-1.7B": { tools: { s10: 95, s40: 95, n: 20, sec10: 4.3, sec40: 5.3, out: 70, at: "2026-11-21" } }
  };
  /* Chat's settings object (chat.js: let X): a global binding, not a window property */
  var own = {};
  function gX() { try { return X; } catch (e) { return own; } }
  function lab() {
    var X = gX();
    X.lab = X.lab || {};
    X.lab.results = X.lab.results || {};
    X.lab.tab = X.lab.tab || "speed";
    Object.keys(IMPORTED).forEach(function (k) { if (!X.lab.results[k]) X.lab.results[k] = Object.assign({ imported: true }, JSON.parse(JSON.stringify(IMPORTED[k]))); });
    return X.lab;
  }
  function save() { try { if (typeof W.saveX === "function") W.saveX(); } catch (e) { } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function models() { try { return typeof W.meshModels === "function" ? W.meshModels() : []; } catch (e) { return []; } }
  function pick() { var ms = models(), L = lab(); return ms.filter(function (m) { return m.id === L.pick; })[0] || ms.filter(function (m) { var x = gX(); return x.mesh && m.id === x.mesh.loaded; })[0] || ms[0] || null; }
  function norm(n) { return String(n || "").toLowerCase().replace(/\.gguf$/, "").replace(/[-_.](i?q\d[\w]*|f16|bf16|f32)$/i, "").replace(/[^a-z0-9]/g, ""); }
  var run = { on: false, cat: "", m: null, live: null, note: "" };
  function repaint() { var el = D.getElementById("mlab"); if (el) { el.outerHTML = labHtml(); wire(); } }

  /* ---------------------------------------------------------------- the model, through Core's work service */
  function ready(m) {
    if (!m) return Promise.resolve({ ok: false, why: "Add a local model first." });
    if (!W.MeridianJobs || !MeridianJobs.available()) return Promise.resolve({ ok: false, why: "The tests need Meridian Core (they run through its work service)." });
    /* 3.0.37 the Framework: the Lab runs alone, so the other on-demand ports stop first (Core starts them again when a job needs them) */
    var alone = typeof MeridianPage.need("residency.alone") === "function" ? MeridianPage.need("residency.alone")() : Promise.resolve(true);
    var gx = gX();
    var loaded = gx.mesh && gx.mesh.loaded === m.id;
    if (!loaded && typeof W.meshLoad !== "function") return Promise.resolve({ ok: false, why: "Load the model in Tweaks first." });
    if (!loaded) { run.note = "Loading " + m.name + "…"; repaint(); }
    return alone.then(function (ok) {
      if (ok === false) return { ok: false, why: "A port did not stop, so this test did not start." };
      if (loaded) return { ok: true };
      return W.meshLoad(m);
    }).then(function (r) {
      if (r && r.ok === false) return { ok: false, why: r.why || String((r && r.msg) || "The model did not start.").split("\n")[0] };
      return r && r.ok ? { ok: true } : { ok: false, why: String((r && r.msg) || "The model did not start.").split("\n")[0] };
    });
  }
  /* one request; onPart(text, ms) while it streams; resolves {ok, text, code, ms}. Through MeridianJobs, the one way to
     Core's work service: no limit of its own beyond the Lab's longest test (an hour), Stop cancels it in Core */
  function post(path, body, stream, onPart, base) {
    if (!W.MeridianJobs) return Promise.resolve({ ok: false, text: "", why: "Meridian Core did not take the request." });
    return MeridianJobs.http({ url: (base || BASE) + path, body: body, stream: !!stream }, {
      prefix: "lab", timeoutMs: 3600000,
      onStart: function (id) { run.stop = function () { MeridianJobs.cancel(id); }; },
      onProgress: onPart ? function (rec) { onPart(String(rec.text || ""), rec.ms || 0); } : null
    }).then(function (r) { return { ok: r.ok, text: r.text, code: r.code, ms: r.ms, why: r.ok ? "" : r.err }; });
  }
  var meter = null;   /* 3.0.32 the Index's own count of answers, tokens, time and llama.cpp's speeds */
  function chat(messages, extra, base) {
    var body = Object.assign({ messages: messages, temperature: 0, stream: false, cache_prompt: true }, extra || {});
    return post("/v1/chat/completions", body, false, null, base).then(function (r) {
      if (!r.ok) return { ok: false, why: r.why || ("HTTP " + r.code + " " + r.text.slice(0, 200)), ms: r.ms };
      try { var j = JSON.parse(r.text), msg = ((j.choices || [])[0] || {}).message || {};
        var tm = j.timings || {};
        if (meter) { meter.calls++; meter.out += Number((j.usage || {}).completion_tokens) || 0; meter.ms += r.ms || 0; if (tm.predicted_per_second) meter.tps.push(tm.predicted_per_second); if (tm.prompt_ms) meter.ttft.push(tm.prompt_ms); }
        if (MeridianPage.need("chat.live") && tm.predicted_per_second) { var lv = MeridianPage.need("chat.live").state().tok || {}, hs = (lv.hist || []).concat([tm.predicted_per_second]).slice(-40);
          MeridianPage.need("chat.live").tokens({ tps: tm.predicted_per_second, pps: tm.prompt_per_second || 0, ttft: tm.prompt_ms || 0, hist: hs }); }   /* 3.0.32 llama.cpp's own timings, per answer */
        return { ok: true, msg: msg, text: String(msg.content || ""), out: Number((j.usage || {}).completion_tokens) || 0, ms: r.ms }; }
      catch (e) { return { ok: false, why: "not an answer", ms: r.ms }; }
    });
  }

  /* ---------------------------------------------------------------- Speed (live) */
  var SPEED_PROMPT = "Write a long, detailed guide about keeping a phone cool while it runs a local language model: heat, clocks, threads, "
    + "batteries, cases, charging and what each setting does. Explain every point in full sentences.\n\n" + new Array(25).join("Context: phones throttle when the battery and the chip get hot; efficient cores waste less power; fewer threads can be faster. ");
  /* the server's stream: one token per data line, the last one carries llama.cpp's own timings */
  function sse(raw) {
    var out = { tokens: 0, text: "", timings: null };
    String(raw || "").split("\n").forEach(function (l) {
      if (l.indexOf("data:") !== 0) return;
      var j = null; try { j = JSON.parse(l.slice(5).trim()); } catch (e) { return; }
      if (j.content) { out.tokens++; out.text += j.content; }
      if (j.timings) out.timings = j.timings;
    });
    return out;
  }
  function temps() { try { return MeridianPage.need("chat.phonepage") && MeridianPage.need("chat.phonepage").temps ? MeridianPage.need("chat.phonepage").temps() : {}; } catch (e) { return {}; } }
  function speed(m) {
    var N = 192, L = lab(), t0 = Date.now(), first = 0, hist = [];
    run.live = { phase: "Reading the prompt", tokens: 0, n: N, tps: 0, hist: hist };
    repaint();
    return post("/completion", { prompt: SPEED_PROMPT, n_predict: N, stream: true, cache_prompt: false, ignore_eos: true, temperature: 0.7 }, true, function (raw) {
      var p = sse(raw), now = Date.now();
      if (p.tokens && !first) first = now;
      var tps = first && now > first ? (p.tokens - 1) / ((now - first) / 1000) : 0;
      if (tps > 0) hist.push(tps); if (hist.length > 60) hist.shift();
      run.live = { phase: p.tokens ? "Generating" : "Reading the prompt", tokens: p.tokens, n: N, tps: tps, hist: hist, prefill: first ? first - t0 : now - t0 };
      if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").tokens({ phase: "Speed · " + run.live.phase, k: p.tokens, n: N, tps: tps, ttft: first ? first - t0 : 0, hist: hist.slice() });
      paintLive();
    }).then(function (r) {
      var p = sse(r.text), tm = p.timings;
      if (!r.ok || !tm) return { ok: false, why: r.why || "The server sent no timings (is it llama-server?)." };
      var res = { pp: tm.prompt_per_second, tg: tm.predicted_per_second, ppN: tm.prompt_n, tgN: tm.predicted_n, ppMs: tm.prompt_ms, tgMs: tm.predicted_ms, at: new Date().toISOString().slice(0, 10) };
      var R = L.results[m.name] = L.results[m.name] || {}; R.speed = res; delete R.imported; save();
      outcome("speed", m, Math.min(1, res.tg / 100));
      keepCard(res);
      return { ok: true, res: res };
    });
  }
  /* the run as Core's build card too (BuildCard, method "server": DUPLICATES.md C5): the port's preset is the configuration,
     and its real RAM is read from the running server right after the run (engine/port-health's health.sh: RssAnon, the RAM
     Android counts, as bench.sh reads it). Without a RAM reading the card says the run did not count. Best effort: the
     page's own result above is kept either way. */
  var PORT = BASE.replace(/^.*:/, "");
  function keepCard(res) {
    var C = W.MeridianBenchCard, J = W.MeridianJobs, S = W.MeridianEngineSetup;
    if (!C || !J || typeof J.available !== "function" || !J.available() || !S) return;
    var sc = 'cat "$HOME/.meridian/ports/' + PORT + '/preset.env" 2>/dev/null; echo "@@HEALTH"; sh "$HOME/.meridian/engine/port-health/script/health.sh" ' + PORT;
    S.install().then(function () { return J.run("termux", { script: sc }, { timeoutMs: 20000 }); }).then(function (r) {
      var t = String((r && r.text) || ""), i = t.indexOf("@@HEALTH"); if (i < 0) return;
      var conf = C.fromPreset(t.slice(0, i)), anon = Number((/\banon=(\d+)/.exec(t.slice(i)) || [])[1]) || 0, bytes = 0;
      if (!conf.port) return;
      models().forEach(function (x) { if (x && String(x.file || "").replace(/^.*\//, "") === conf.model) bytes = x.bytes || 0; });
      return C.put(Object.assign(conf, { method: "server", modelBytes: bytes, ok: anon > 0, why: anon > 0 ? "" : "no RAM reading of the server after the run",
        pp: res.pp, tg: res.tg, rssMb: anon }));
    }).catch(function () { return null; });
  }
  /* what Core keeps for this model on the port: the newest server card that ran (shown when this page has no result of its own) */
  function coreSpeed(m) {
    var C = W.MeridianBenchCard; if (!C || typeof C.read !== "function" || !m) return null;
    try { return C.read(PORT, { model: String(m.file || "").replace(/^.*\//, ""), method: "server", ok: true })[0] || null; } catch (e) { return null; }
  }
  function coreCard(x) {
    return '<div class="x-card"><div class="mlab-nums"><div><span>Prompt</span><b>' + Math.round(x.pp) + '</b><small>tok/s</small></div><div><span>Generation</span><b>' + x.tg.toFixed(1)
      + '</b><small>tok/s</small></div></div><p class="x-muted">From Core\'s build cards (the port\'s own timings' + (x.rssMb ? ", real RAM " + x.rssMb + " MB" : "") + ")"
      + (x.at ? ", measured " + esc(new Date(x.at).toISOString().slice(0, 10)) : "") + ".</p></div>";
  }
  /* the port's best measured settings on this phone (Core: proven.best), the one this page runs marked */
  function provenCard() {
    var C = W.MeridianBenchCard; if (!C || typeof C.best !== "function") return "";
    var b = C.best(PORT, 3); if (!b.length) return "";
    return '<div class="x-card"><p><b>Best measured on this phone</b></p>' + b.map(function (x, i) {
      return '<div class="mlab-row"><span>' + (i + 1) + ". " + esc(x.model) + " · CTX " + esc(x.ctx) + " · threads " + esc(x.threads) + (x.ngl ? " · NGL " + esc(x.ngl) : "") + "</span><b>"
        + Number(x.tg || 0).toFixed(1) + " tok/s</b></div>";
    }).join("") + '<p class="x-muted">Server runs Core keeps for port ' + esc(PORT) + ", fastest writing first (" + esc(b[0].trust) + ").</p></div>";
  }
  function spark(h) {
    if (!h || h.length < 2) return "";
    var mx = Math.max.apply(null, h) || 1, pts = h.map(function (v, i) { return (i * 100 / (h.length - 1)).toFixed(1) + "," + (28 - v / mx * 26).toFixed(1); }).join(" ");
    return '<svg class="mlab-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '"/></svg>';
  }
  function liveHtml() {
    var v = run.live; if (!v) return "";
    var t = temps(), gx = gX(), g = gx.guard ? gx.guard.heat : null;
    var chip = function (n, x, lim) { return x == null ? "" : '<span class="mlab-t' + (lim && x >= lim ? " hot" : "") + '">' + n + " " + Math.round(x) + "°</span>"; };
    return '<div class="mlab-live" id="mlablive"><div class="mlab-row"><b>' + esc(v.phase) + '</b><span>' + v.tokens + " / " + v.n + " tokens</span></div>"
      + '<div class="mlab-bar"><i style="width:' + Math.round(100 * v.tokens / v.n) + '%"></i></div>'
      + '<div class="mlab-row"><span class="mlab-big">' + (v.tps ? v.tps.toFixed(1) : "—") + '<small> tok/s</small></span>' + spark(v.hist) + "</div>"
      + '<div class="mlab-row">' + chip("CPU", t.cpu, g && g.on ? g.cpu : 0) + chip("GPU", t.gpu, g && g.on ? g.gpu : 0) + chip("Battery", t.batt, g && g.on ? g.batt : 0) + (v.prefill ? '<span>prompt ' + (v.prefill / 1000).toFixed(1) + " s</span>" : "") + "</div></div>";
  }
  function paintLive() { var el = D.getElementById("mlablive"); if (el) el.outerHTML = liveHtml(); }
  function speedCard(s) {
    if (!s) return "";
    var tot = (s.ppMs || 0) + (s.tgMs || 0), pp = tot ? Math.round(100 * s.ppMs / tot) : 0;
    return '<div class="x-card"><div class="mlab-nums"><div><span>Prompt</span><b>' + Math.round(s.pp) + '</b><small>tok/s · ' + s.ppN + ' tokens</small></div><div><span>Generation</span><b>' + s.tg.toFixed(1) + '</b><small>tok/s · ' + s.tgN + ' tokens</small></div></div>'
      + '<div class="mlab-split" title="where the time went"><i style="width:' + pp + '%"></i></div><p class="x-muted">' + pp + "% of the time reading the prompt, " + (100 - pp) + "% writing the answer (" + (tot / 1000).toFixed(1) + " s). Measured " + esc(s.at) + '.</p><div class="x-btns"><button type="button" class="x-btn" data-mlab-card="speed">Share score card</button></div></div>';
  }

  /* ---------------------------------------------------------------- Tools: 10 and 40 */
  function fn(name, desc, props, req) { return { type: "function", function: { name: name, description: desc, parameters: { type: "object", properties: props, required: req || Object.keys(props) } } }; }
  var S = { type: "string" }, I = { type: "integer" }, B = { type: "boolean" };
  var CORE_TOOLS = [
    fn("read_file", "Read a text file", { path: S }), fn("write_file", "Write text to a file", { path: S, content: S }), fn("list_dir", "List a folder", { path: S }),
    fn("git_status", "Show the status of a git repository", { repo: S }), fn("git_commit", "Commit all changes in a git repository", { repo: S, message: S }),
    fn("web_search", "Search the web", { query: S }), fn("fetch_url", "Download the text of a web page", { url: S }), fn("get_battery", "The battery level and temperature", {}),
    fn("set_brightness", "Set the screen brightness, 0-100", { level: I }), fn("send_notification", "Show a notification", { title: S, text: S })
  ];
  var EXTRA_TOOLS = [
    fn("open_app", "Open an app", { package: S }), fn("set_alarm", "Set an alarm", { time: S }), fn("create_event", "Add a calendar event", { title: S, start: S }),
    fn("get_weather", "The weather in a city", { city: S }), fn("translate", "Translate text", { text: S, to: S }), fn("calc", "Evaluate a math expression", { expression: S }),
    fn("play_music", "Play a song", { song: S }), fn("set_volume", "Set the volume, 0-100", { level: I }), fn("take_screenshot", "Take a screenshot", {}),
    fn("get_location", "The phone's location", {}), fn("toggle_wifi", "Wi-Fi on or off", { on: B }), fn("toggle_bluetooth", "Bluetooth on or off", { on: B }),
    fn("send_sms", "Send a text message", { to: S, text: S }), fn("call_contact", "Call a contact", { name: S }), fn("read_contacts", "Search the contacts", { query: S }),
    fn("set_timer", "Start a timer", { seconds: I }), fn("search_files", "Find files by name", { query: S }), fn("zip_folder", "Zip a folder", { path: S }),
    fn("unzip", "Unzip an archive", { path: S }), fn("copy_file", "Copy a file", { src: S, dst: S }), fn("move_file", "Move a file", { src: S, dst: S }),
    fn("delete_file", "Delete a file", { path: S }), fn("git_pull", "Pull a git repository", { repo: S }), fn("git_push", "Push a git repository", { repo: S }),
    fn("git_log", "Show recent commits", { repo: S, n: I }), fn("http_post", "POST JSON to an address", { url: S, body: S }), fn("download_file", "Save a file from the internet", { url: S, path: S }),
    fn("get_cpu_temp", "The CPU temperature", {}), fn("kill_app", "Stop an app", { package: S }), fn("list_apps", "List installed apps", {})
  ];
  var TOOL_CASES = [
    ["Show me what's in /sdcard/Download", "list_dir", { path: "/sdcard/Download" }],
    ["Read the file ~/notes.txt", "read_file", { path: "~/notes.txt" }],
    ["Write hello into /sdcard/a.txt", "write_file", { path: "/sdcard/a.txt", content: "hello" }],
    ["What is the git status of ~/meridian?", "git_status", { repo: "~/meridian" }],
    ["Commit ~/meridian with the message: fix heat guard", "git_commit", { repo: "~/meridian", message: "fix heat guard" }],
    ["Search the web for llama.cpp vulkan", "web_search", { query: "llama.cpp vulkan" }],
    ["Get the text of the page https://example.com/docs", "fetch_url", { url: "https://example.com/docs" }],
    ["How much battery do I have left?", "get_battery", {}],
    ["Set the brightness to 40", "set_brightness", { level: 40 }],
    ["Notify me with the title Build and the text Done", "send_notification", { title: "Build", text: "Done" }],
    ["List the folder ~/models", "list_dir", { path: "~/models" }],
    ["Open and read /sdcard/todo.md", "read_file", { path: "/sdcard/todo.md" }],
    ["Save the text 42 to ~/answer.txt", "write_file", { path: "~/answer.txt", content: "42" }],
    ["Is ~/site clean or does it have changes? Check git.", "git_status", { repo: "~/site" }],
    ["Commit everything in ~/site, message: update readme", "git_commit", { repo: "~/site", message: "update readme" }],
    ["Look up Exynos 2600 benchmarks online", "web_search", { query: "Exynos 2600 benchmarks" }],
    ["Download the text of https://kukirin-ui.github.io/meridian-site/", "fetch_url", { url: "https://kukirin-ui.github.io/meridian-site/" }],
    ["What's my battery temperature?", "get_battery", {}],
    ["Dim the screen to 10", "set_brightness", { level: 10 }],
    ["Send a notification: title Heat, text Phone is hot", "send_notification", { title: "Heat", text: "Phone is hot" }]
  ];
  /* right tool and exact arguments: strings trimmed and compared case-sensitively, numbers as numbers, no extra arguments */
  function scoreTool(call, want) {
    if (!call || call.name !== want[1]) return false;
    var a = call.args || {}, w = want[2], ka = Object.keys(a).filter(function (k) { return a[k] !== "" && a[k] != null; }), kw = Object.keys(w);
    if (ka.length !== kw.length) return false;
    return kw.every(function (k) { var x = a[k], y = w[k]; return typeof y === "number" ? Number(x) === y : String(x == null ? "" : x).trim() === y; });
  }
  function toolCall(msg) {
    var c = msg && msg.tool_calls && msg.tool_calls[0] && msg.tool_calls[0].function; if (!c) return null;
    var args = {}; try { args = typeof c.arguments === "string" ? JSON.parse(c.arguments || "{}") : (c.arguments || {}); } catch (e) { args = { __bad: true }; }
    return { name: c.name, args: args };
  }
  function tools(m) {
    var res = { n: TOOL_CASES.length, at: new Date().toISOString().slice(0, 10) }, sets = [["s10", CORE_TOOLS], ["s40", CORE_TOOLS.concat(EXTRA_TOOLS)]], k = 0, total = TOOL_CASES.length * 2;
    var sys = { role: "system", content: "You can call tools. When a tool fits the request, call exactly one tool with exactly the arguments the user gave." };
    return sets.reduce(function (pr, set) {
      return pr.then(function () {
        var hit = 0, ms = 0, out = 0;
        return TOOL_CASES.reduce(function (p2, tc) {
          return p2.then(function () {
            if (!run.on) return;
            run.live = { phase: "Tools · " + set[1].length + " tools", tokens: ++k, n: total, tps: 0, hist: [] }; paintLive();
            return chat([sys, { role: "user", content: tc[0] }], { tools: set[1], tool_choice: "auto", max_tokens: 256 }).then(function (r) {
              ms += r.ms || 0; out += r.out || 0;
              if (r.ok && scoreTool(toolCall(r.msg), tc)) hit++;
            });
          });
        }, Promise.resolve()).then(function () {
          res[set[0]] = Math.round(100 * hit / TOOL_CASES.length);
          res[set[0] === "s10" ? "sec10" : "sec40"] = Math.round(ms / TOOL_CASES.length / 100) / 10;
          res.out = Math.round(out / TOOL_CASES.length);
        });
      });
    }, Promise.resolve()).then(function () { return { ok: run.on, res: res, score: res.s40 }; });
  }

  /* ---------------------------------------------------------------- Code: run in Termux against unit tests */
  var CODE_CASES = [
    ["is_palindrome(s): True when s reads the same backwards, ignoring case and anything that is not a letter or a digit.",
      "assert is_palindrome('A man, a plan, a canal: Panama')\nassert not is_palindrome('meridian')\nassert is_palindrome('')"],
    ["fizzbuzz(n): a list of strings for 1..n: 'Fizz' for multiples of 3, 'Buzz' for 5, 'FizzBuzz' for both, else the number.",
      "assert fizzbuzz(5) == ['1','2','Fizz','4','Buzz']\nassert fizzbuzz(15)[-1] == 'FizzBuzz'"],
    ["merge_intervals(xs): merge overlapping [start, end] intervals; return them sorted by start.",
      "assert merge_intervals([[1,3],[2,6],[8,10],[15,18]]) == [[1,6],[8,10],[15,18]]\nassert merge_intervals([[1,4],[4,5]]) == [[1,5]]\nassert merge_intervals([]) == []"],
    ["roman_to_int(s): the integer value of a Roman numeral.", "assert roman_to_int('MCMXCIV') == 1994\nassert roman_to_int('IX') == 9\nassert roman_to_int('LVIII') == 58"],
    ["word_count(text): a dict from each lowercase word to how often it appears; words are runs of letters.",
      "assert word_count('The cat and the hat') == {'the':2,'cat':1,'and':1,'hat':1}\nassert word_count('') == {}"],
    /* 3.0.32 Index v1: five more */
    ["second_largest(xs): the second largest distinct value in xs, or None when there is none.",
      "assert second_largest([3,1,4,4,2]) == 3\nassert second_largest([5,5]) is None\nassert second_largest([]) is None"],
    ["flatten(xs): flatten a list that may hold nested lists to any depth, keeping the order.",
      "assert flatten([1,[2,[3,[4]]],5]) == [1,2,3,4,5]\nassert flatten([]) == []\nassert flatten([[],[[]]]) == []"],
    ["is_anagram(a, b): True when a and b use the same letters the same number of times, ignoring case and spaces.",
      "assert is_anagram('Dormitory', 'dirty room')\nassert not is_anagram('abc', 'abd')\nassert is_anagram('', '')"],
    ["chunk(xs, n): split xs into lists of n items in order; the last one may be shorter.",
      "assert chunk([1,2,3,4,5], 2) == [[1,2],[3,4],[5]]\nassert chunk([], 3) == []\nassert chunk([1,2], 5) == [[1,2]]"],
    ["parse_duration(s): the seconds in a string like '1h30m', '45s' or '2m5s' (units h, m, s, each optional).",
      "assert parse_duration('1h30m') == 5400\nassert parse_duration('45s') == 45\nassert parse_duration('2m5s') == 125"]
  ];
  function codeOf(text) { var m = String(text).match(/```(?:python|py)?\s*\n([\s\S]*?)```/i); return m ? m[1] : String(text); }
  function b64(t) { return btoa(unescape(encodeURIComponent(String(t)))); }
  function code(m) {
    if (!MeridianEngines.has("run", "script")) return Promise.resolve({ ok: false, why: "The code test runs the answers in Termux; connect Termux first." });
    var pass = 0, ms = 0, k = 0;
    return CODE_CASES.reduce(function (p, cc) {
      return p.then(function () {
        if (!run.on) return;
        run.live = { phase: "Code", tokens: ++k, n: CODE_CASES.length, tps: 0, hist: [] }; paintLive();
        return chat([{ role: "user", content: "Write a Python function " + cc[0] + " Reply with only the code in one ```python block." }], { max_tokens: 512 }).then(function (r) {
          ms += r.ms || 0; if (!r.ok) return;
          var prog = codeOf(r.text) + "\n\n" + cc[1] + "\nprint('LABPASS')\n";
          return MeridianEngines.script("cd $TMPDIR 2>/dev/null || cd ~; printf %s " + "'" + b64(prog) + "'" + " | base64 -d > mlab_case.py && timeout 20 python3 mlab_case.py 2>&1 | tail -n 3", 30, { from: "models" }).then(function (o) { if (/LABPASS/.test(String(o.out || ""))) pass++; });
        });
      });
    }, Promise.resolve()).then(function () { return { ok: run.on, res: { score: Math.round(100 * pass / CODE_CASES.length), n: CODE_CASES.length, sec: Math.round(ms / CODE_CASES.length / 100) / 10, at: new Date().toISOString().slice(0, 10) } }; });
  }

  /* ---------------------------------------------------------------- JSON, instructions, long context */
  var JSON_CASES = [
    ["Ana is 31 years old.", { name: "Ana", age: 31 }], ["The Galaxy S26 has 12 GB of RAM.", { phone: "Galaxy S26", ram_gb: 12 }],
    ["Zagreb is in Croatia.", { city: "Zagreb", country: "Croatia" }], ["The build passed: true.", { passed: true }], ["Port 9070 serves the All-known model.", { port: 9070, role: "All-known" }],
    ["The model Qwen3.5-2B needs 1.6 GB.", { model: "Qwen3.5-2B", size_gb: 1.6 }], ["Marko ordered 3 coffees.", { name: "Marko", coffees: 3 }],
    ["Dark mode is off.", { dark_mode: false }], ["The meeting is in room B12 at 14:30.", { room: "B12", time: "14:30" }],
    ["Run it with 4 threads and 40 GPU layers.", { threads: 4, gpu_layers: 40 }]
  ];
  function checkJson(text, want) {
    var t = String(text).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim(), o;
    try { o = JSON.parse(t); } catch (e) { return false; }
    return !!o && typeof o === "object" && Object.keys(want).every(function (k) { return o[k] === want[k]; });
  }
  var FOLLOW_CASES = [
    ["Name three colours. Reply in ALL CAPITAL LETTERS.", "caps"], ["Give exactly 3 bullet points about phones, each line starting with '- '. Nothing else.", "bullets3"],
    ["What is 17 times 3? Reply with the number only.", "n51"], ["Write one sentence that includes the word meridian and ends with an exclamation mark.", "meridian!"],
    ["Describe the sea in at most 10 words.", "max10"],
    ["List four fruits separated by commas, nothing else.", "comma4"], ["Answer in exactly two sentences: why do phones get hot?", "two"],
    ["Reply with the word yes in lowercase and nothing else.", "yes"], ["Write the numbers from 1 to 5, one per line, nothing else.", "lines5"],
    ["Say what RAM is without using the letter e.", "noe"]
  ];
  function checkFollow(text, rule) {
    var t = String(text).trim();
    if (rule === "caps") return /[A-Z]/.test(t) && t === t.toUpperCase();
    if (rule === "bullets3") { var ls = t.split("\n").map(function (l) { return l.trim(); }).filter(Boolean); return ls.length === 3 && ls.every(function (l) { return l.indexOf("- ") === 0; }); }
    if (rule === "n51") return /^51\.?$/.test(t);
    if (rule === "meridian!") return /\bmeridian\b/i.test(t) && /!$/.test(t) && t.split(/[.!?](\s|$)/).filter(function (x) { return x && x.trim(); }).length <= 1;
    if (rule === "max10") return t.split(/\s+/).filter(Boolean).length <= 10;
    if (rule === "comma4") { var f4 = t.replace(/\.$/, "").split(","); return t.indexOf("\n") < 0 && f4.length === 4 && f4.every(function (x) { x = x.trim(); return x && x.split(/\s+/).length <= 3; }); }
    if (rule === "two") return (t.match(/(?<![^.!?])[^.!?]+[.!?]+/g) || []).length === 2 && /[.!?]$/.test(t);
    if (rule === "yes") return /^yes\.?$/.test(t);
    if (rule === "lines5") return t.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).join(",") === "1,2,3,4,5";
    if (rule === "noe") return !/e/i.test(t) && t.split(/\s+/).filter(Boolean).length >= 3;
    return false;
  }
  function filler(words) {
    var s = ["Phones keep getting faster, but heat decides how long they stay fast.", "Efficient cores do most of the background work.", "A model's weights are read from memory for every token.",
      "Batteries age faster when they are warm and full.", "Vulkan lets the GPU run the matrix work.", "Threads only help while the memory can keep up."], out = [], n = 0;
    while (n < words) { var x = s[out.length % s.length]; out.push(x); n += x.split(" ").length; }
    return out;
  }
  function simple(kind, m) {
    var cases = kind === "json" ? JSON_CASES : kind === "follow" ? FOLLOW_CASES : [0.25, 0.5, 0.75];
    var pass = 0, ms = 0, k = 0;
    return cases.reduce(function (p, c) {
      return p.then(function () {
        if (!run.on) return;
        run.live = { phase: kind === "context" ? "Long context" : kind === "json" ? "JSON" : "Instructions", tokens: ++k, n: cases.length, tps: 0, hist: [] }; paintLive();
        var msgs, max = 200;
        if (kind === "json") msgs = [{ role: "system", content: "Reply with one JSON object only, no other text. Use these keys: " + Object.keys(c[1]).join(", ") + "." }, { role: "user", content: c[0] }];
        else if (kind === "follow") msgs = [{ role: "user", content: c[0] }];
        else { var f = filler(1800), at = Math.floor(f.length * c); f.splice(at, 0, "The secret code is MERIDIAN-4827."); msgs = [{ role: "user", content: f.join(" ") + "\n\nWhat is the secret code? Reply with the code only." }]; max = 40; }
        return chat(msgs, { max_tokens: max }).then(function (r) {
          ms += r.ms || 0; if (!r.ok) return;
          if (kind === "json" ? checkJson(r.text, c[1]) : kind === "follow" ? checkFollow(r.text, c[1]) : /MERIDIAN-4827/.test(r.text)) pass++;
        });
      });
    }, Promise.resolve()).then(function () { return { ok: run.on, res: { score: Math.round(100 * pass / cases.length), n: cases.length, sec: Math.round(ms / cases.length / 100) / 10, at: new Date().toISOString().slice(0, 10) } }; });
  }

  /* ---------------------------------------------------------------- 3.0.32 the Meridian Index: alone vs with Meridian */
  var ALL_TOOLS = CORE_TOOLS.concat(EXTRA_TOOLS);
  function words(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9~\/.:-]+/g, " ").split(" ").filter(function (w) { return w.length > 2 && !/^(the|and|for|with|what|show|me|my|is|of|to|in|a|an|or|it|me|you|please|have|left|how|much)$/.test(w); }); }
  /* the request's likeliest tools: shared words between the request and each tool's name and description (a whole word 2,
     a shared start of 5 letters or more 1, as notify / notification), plus a link in the request for the tool that takes
     one. Plain word matching, nothing tuned to these 20 requests. */
  function shortlist(req, n) {
    var q = words(req);
    var http = /https?:\/\//.test(req);
    return ALL_TOOLS.map(function (t, i) {
      var f = t.function, tw = words(f.name.replace(/_/g, " ") + " " + f.description), sc = 0;
      q.forEach(function (w) { tw.forEach(function (x) { if (x === w) sc += 2; else if (x.length >= 5 && w.length >= 5 && x.slice(0, 5) === w.slice(0, 5)) sc += 1; }); });
      if (http && /"url"/.test(JSON.stringify(f.parameters.properties))) sc += 2;
      return { t: t, sc: sc, i: i };
    }).sort(function (a, b) { return b.sc - a.sc || a.i - b.i; }).slice(0, n).map(function (x) { return x.t; });
  }
  var RULE_TEXT = { caps: "every letter must be a capital letter", bullets3: "exactly 3 lines, each starting with '- ', and nothing else", n51: "only the number, nothing else",
    "meridian!": "one sentence, with the word meridian, ending with '!'", max10: "at most 10 words",
    comma4: "four items on one line, separated by commas, nothing else", two: "exactly two sentences", yes: "only the word yes, in lowercase",
    lines5: "the numbers 1 to 5, one per line, nothing else", noe: "no letter e anywhere in the answer" };
  /* 3.0.32 Index v1: Math. Alone the model answers with the number; with Meridian it writes a short program that Termux runs */
  var MATH_CASES = [
    ["A phone battery holds 5000 mAh and the phone draws 400 mA. How many hours does it last?", 12.5], ["What is 17 * 23 + 9?", 400],
    ["A model writes 31 tokens per second. How many seconds does it need for 1240 tokens?", 40], ["What is 15% of 2400?", 360],
    ["Ana has 3 times as many apples as Ivo. Together they have 48. How many apples does Ana have?", 36], ["How many minutes are in 3.5 hours?", 210],
    ["A 2.7 GB file is copied at 90 MB/s (1 GB = 1000 MB). How many seconds does it take?", 30], ["What is the sum of the whole numbers from 1 to 100?", 5050]
  ];
  function lastNum(t) { var m = String(t || "").replace(/,(?=\d{3}\b)/g, "").match(/-?\d+(?:\.\d+)?/g); return m ? Number(m[m.length - 1]) : NaN; }
  /* 3.0.32 the programs of the Code and Math tests run in the Meridian Sandbox, the same run.sh Parallel's Fixer uses
     (shared/web/meridian-sandbox-run.js): a private folder that is wiped, ulimit, a timeout over the whole process group, no
     input, a framed result. Chat installs run.sh itself when Termux does not have it yet (or has an older one) and says so in
     the family status: no app waits for another to have been opened. */
  var SB = { via: "Meridian Sandbox", said: false };
  function unb64(t) { try { return decodeURIComponent(escape(atob(String(t || "").replace(/[^A-Za-z0-9+\/=]/g, "")))); } catch (e) { try { return atob(String(t || "").replace(/[^A-Za-z0-9+\/=]/g, "")); } catch (x) { return ""; } } }
  function sandbox(prog, tail) {
    var R = W.MeridianSandboxRun;
    if (!R) return Promise.resolve({ out: "The Sandbox runner is not in this build.", via: "" });
    var key = Math.random().toString(16).slice(2, 12), id = "mlab" + Date.now().toString(36) + key.slice(0, 4), B = "__MSB" + key + "_";
    var sc = R.install
      + 'd="$HOME/meridian-sandbox/gen/run-' + id + '/in"; mkdir -p "$d" || exit 3\n'
      + "printf %s '" + b64("case.py") + "' > \"$d/0.path\" && printf %s '" + b64(prog) + "' > \"$d/0.data\" && : > \"$d/build\" && printf %s '" + b64("python3 case.py") + "' > \"$d/cmd\" || exit 3\n"
      + 'sh "$S" run ' + id + ' ' + key + ' 0 20 512 768 22000 2400';
    return MeridianEngines.script(sc, 35, { from: "models" }).then(function (o) {
      var t = String(o.out || "");
      if (/^SANDBOX_INSTALLED/m.test(t) && !SB.said) { SB.said = true; try { if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").say("Chat installed the Meridian Sandbox in Termux (~/.meridian/sandbox/run.sh): programs now run there with its limits", "info"); } catch (x) { } }
      if (/could not install run\.sh/.test(t)) return { out: "The Sandbox could not be installed in Termux: " + t.split("\n").filter(Boolean).slice(-1)[0], via: "" };
      var i = t.lastIndexOf(B + "BEGIN__"), j = t.lastIndexOf(B + "END__");
      if (i >= 0 && j > i) {
        var f = t.slice(i + B.length + 7, j), io = f.indexOf(B + "OUT__"), ie = f.indexOf(B + "ERR__");
        if (io >= 0 && ie > io) { var out = unb64(f.slice(io + B.length + 5, ie)), err = unb64(f.slice(ie + B.length + 5)); return { out: (out + (err ? "\n" + err : "")).split("\n").filter(function (l) { return l.trim(); }).slice(-(tail || 6)).join("\n"), via: SB.via }; }
      }
      return { out: t.replace(/^SANDBOX_INSTALLED\n?/m, "").replace(/\nexit \d+\s*$/, ""), via: SB.via };
    });
  }
  function runPy(prog) { return sandbox(prog, 3).then(function (o) { return o.out; }); }
  function typeOf(v) { return typeof v === "number" ? (Math.round(v) === v ? "integer" : "number") : typeof v === "boolean" ? "boolean" : "string"; }
  function passages(question, sentences, n) {
    var q = words(question);
    return sentences.map(function (t, i) { var tw = words(t), sc = 0; q.forEach(function (w) { if (tw.indexOf(w) >= 0) sc++; }); return { t: t, sc: sc, i: i }; })
      .sort(function (a, b) { return b.sc - a.sc || a.i - b.i; }).slice(0, n).sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.t; });
  }
  function runCode(prog) { return sandbox(prog, 6).then(function (o) { return { pass: /LABPASS/.test(o.out), out: o.out }; }); }
  /* 3.0.32 Meridian full: when the model and its own second try still fail, the pipeline's other seats take over the way
     Parallel's Fixer does (Chat's helper, then its judge, each on its own llama-server), each given the failed attempts and
     the debugger's view of the best one: where it failed and the real values there. Seats that are not running are skipped. */
  function seats() {
    var out = []; try { var p = typeof pipeState === "function" ? pipeState() : null, RL = typeof ROLES !== "undefined" ? ROLES : null; if (p && RL) ["helper", "judge"].forEach(function (r) { if (p.up && p.up[r] && RL[r]) out.push({ role: r, base: "http://127.0.0.1:" + RL[r].port }); }); } catch (e) { }
    return out;
  }
  function debugView(prog) {
    var wrap = "import sys\nSRC = " + JSON.stringify(prog) + "\ntry:\n    exec(compile(SRC, 'case.py', 'exec'), {'__name__': '__main__'})\nexcept BaseException as e:\n    tb = e.__traceback__\n    while tb.tb_next: tb = tb.tb_next\n    print('DEBUG', type(e).__name__, str(e)[:200], 'at line', tb.tb_lineno)\n    for k, v in list(tb.tb_frame.f_locals.items())[:12]:\n        if not k.startswith('__'): print('  ', k, '=', repr(v)[:100])\n";
    return sandbox(wrap, 16).then(function (o) { return o.out; });
  }
  function ladder(task, attempts, check) {
    var S = seats(); if (!S.length) return Promise.resolve(false);
    var best = attempts[attempts.length - 1];
    return debugView(best.prog).then(function (dbg) {
      return S.reduce(function (p, seat) {
        return p.then(function (done) {
          if (done || !run.on) return done;
          var hist = attempts.slice(-2).map(function (a, i) { return "Attempt " + (i + 1) + ":\n```python\n" + a.prog.slice(0, 1500) + "\n```\nIt gave:\n" + String(a.out).slice(-400); }).join("\n\n");
          return chat([{ role: "user", content: task + "\n\nThese attempts failed:\n\n" + hist + "\n\nThe debugger, at the failing line of the last attempt:\n" + String(dbg).slice(-800) + "\n\nWrite a correct version. Reply with only the code in one ```python block." }], { max_tokens: 600 }, seat.base)
            .then(function (r) { if (!r.ok) return false; var prog = codeOf(r.text); return check(prog).then(function (ok) { attempts.push({ prog: prog, out: ok.out }); return ok.pass; }); });
        });
      }, Promise.resolve(false));
    });
  }
  /* one category, both ways: resolves { bare: %, meridian: % } */
  function indexCat(cat, tick) {
    var res = { bare: 0, meridian: 0, full: 0 }, n = 0, fullCat = cat === "code" || cat === "math";
    var each = function (list, fnc) { return list.reduce(function (p, c) { return p.then(function () { if (!run.on) return; tick(); return fnc(c); }); }, Promise.resolve()); };
    var sys = { role: "system", content: "You can call tools. When a tool fits the request, call exactly one tool with exactly the arguments the user gave." };
    var job;
    if (cat === "tools") job = each(TOOL_CASES, function (tc) { n++;
      return chat([sys, { role: "user", content: tc[0] }], { tools: ALL_TOOLS, tool_choice: "auto", max_tokens: 256 }).then(function (r) { if (r.ok && scoreTool(toolCall(r.msg), tc)) res.bare++; })
        .then(function () { return chat([sys, { role: "user", content: tc[0] }], { tools: shortlist(tc[0], 6), tool_choice: "auto", max_tokens: 256 }); }).then(function (r) { if (r.ok && scoreTool(toolCall(r.msg), tc)) res.meridian++; }); });
    else if (cat === "code") {
      if (!MeridianEngines.has("run", "script")) return Promise.resolve({ skip: "the code test runs the answers in Termux; connect Termux first" });
      job = each(CODE_CASES, function (cc) { n++;
        var ask = [{ role: "user", content: "Write a Python function " + cc[0] + " Reply with only the code in one ```python block." }];
        return chat(ask, { max_tokens: 512 }).then(function (r) {
          if (!r.ok) return;
          var prog = codeOf(r.text) + "\n\n" + cc[1] + "\nprint('LABPASS')\n";
          var withTests = function (code) { return code + "\n\n" + cc[1] + "\nprint('LABPASS')\n"; };
          return runCode(prog).then(function (o) {
            if (o.pass) { res.bare++; res.meridian++; res.full++; return; }
            var att = [{ prog: prog, out: o.out }];
            return chat(ask.concat([{ role: "assistant", content: r.text }, { role: "user", content: "Running it against the tests gave:\n" + o.out.slice(-600) + "\nFix the function. Reply with only the code in one ```python block." }]), { max_tokens: 512 })
              .then(function (r2) {
                if (!r2.ok) return false;
                var p2 = withTests(codeOf(r2.text));
                return runCode(p2).then(function (o2) { att.push({ prog: p2, out: o2.out }); if (o2.pass) { res.meridian++; res.full++; return true; } return false; });
              })
              .then(function (ok) { if (ok) return; return ladder(ask[0].content + "\nThe tests:\n" + cc[1], att, function (code) { var pr = /LABPASS/.test(code) ? code : withTests(code); return runCode(pr); }).then(function (f) { if (f) res.full++; }); });
          });
        });
      });
    }
    else if (cat === "json") job = each(JSON_CASES, function (c) { n++;
      var msgs = [{ role: "system", content: "Reply with one JSON object only, no other text. Use these keys: " + Object.keys(c[1]).join(", ") + "." }, { role: "user", content: c[0] }];
      var props = {}; Object.keys(c[1]).forEach(function (k) { props[k] = { type: typeOf(c[1][k]) }; });
      return chat(msgs, { max_tokens: 200 }).then(function (r) { if (r.ok && checkJson(r.text, c[1])) res.bare++; })
        .then(function () { return chat(msgs, { max_tokens: 200, response_format: { type: "json_object", schema: { type: "object", properties: props, required: Object.keys(c[1]), additionalProperties: false } } }); })
        .then(function (r) { if (r.ok && checkJson(r.text, c[1])) res.meridian++; }); });
    else if (cat === "follow") job = each(FOLLOW_CASES, function (c) { n++;
      var ask = [{ role: "user", content: c[0] }];
      return chat(ask, { max_tokens: 200 }).then(function (r) {
        if (!r.ok) return;
        if (checkFollow(r.text, c[1])) { res.bare++; res.meridian++; return; }
        return chat(ask.concat([{ role: "assistant", content: r.text }, { role: "user", content: "That broke the rule (" + RULE_TEXT[c[1]] + "). Answer again, following it exactly." }]), { max_tokens: 200 })
          .then(function (r2) { if (r2.ok && checkFollow(r2.text, c[1])) res.meridian++; });
      }); });
    else if (cat === "math") {
      if (!MeridianEngines.has("run", "script")) return Promise.resolve({ skip: "with Meridian the model's program runs in Termux; connect Termux first" });
      job = each(MATH_CASES, function (c) { n++;
        return chat([{ role: "user", content: c[0] + " Reply with the number only." }], { max_tokens: 60 }).then(function (r) { if (r.ok && Math.abs(lastNum(r.text) - c[1]) < 1e-6) res.bare++; })
          .then(function () { return chat([{ role: "user", content: c[0] + " Write a short Python program that computes the answer and prints only the number. Reply with only the code in one ```python block." }], { max_tokens: 300 }); })
          .then(function (r) {
            if (!r.ok) return; var prog = codeOf(r.text);
            return runPy(prog).then(function (o) {
              if (Math.abs(lastNum(o) - c[1]) < 1e-6) { res.meridian++; res.full++; return; }
              var right = function (pr) { return runPy(pr).then(function (o2) { return { pass: Math.abs(lastNum(o2) - c[1]) < 1e-6, out: o2 }; }); };
              return ladder(c[0] + " Write a short Python program that computes the answer and prints only the number.", [{ prog: prog, out: o }], right).then(function (f) { if (f) res.full++; });
            });
          });
      });
    }
    else job = each([0.1, 0.3, 0.5, 0.7, 0.9], function (c) { n++;
      var f = filler(1800), at = Math.floor(f.length * c); f.splice(at, 0, "The secret code is MERIDIAN-4827.");
      var q = "What is the secret code? Reply with the code only.";
      return chat([{ role: "user", content: f.join(" ") + "\n\n" + q }], { max_tokens: 40 }).then(function (r) { if (r.ok && /MERIDIAN-4827/.test(r.text)) res.bare++; })
        .then(function () { return chat([{ role: "user", content: "From the text:\n" + passages(q, f, 3).join("\n") + "\n\n" + q }], { max_tokens: 40 }); })
        .then(function (r) { if (r.ok && /MERIDIAN-4827/.test(r.text)) res.meridian++; }); });
    return job.then(function () {
      if (!n) return { skip: "no cases ran" };
      var o = { bare: Math.round(100 * res.bare / n), meridian: Math.round(100 * res.meridian / n), n: n };
      o.full = fullCat ? Math.round(100 * res.full / n) : o.meridian;
      if (fullCat) { o.via = SB.via || ""; o.seats = seats().map(function (x) { return x.role; }); }
      return o;
    });
  }
  var ICATS = [["tools", "Tools (40)"], ["code", "Code"], ["json", "JSON"], ["follow", "Instructions"], ["context", "Long context"], ["math", "Math"]];
  var INDEX_V = "v1";   /* 3.0.32 the suite's version: results of different versions are never ranked together */
  function gpu() { try { return typeof W.gpuName === "function" ? W.gpuName() : ""; } catch (e) { return ""; } }
  function indexRun(m) {
    var out = { model: m.name, file: String(m.file || "").split("/").pop(), gpu: gpu(), at: new Date().toISOString().slice(0, 10), cats: {} }, k = 0;
    var total = TOOL_CASES.length + CODE_CASES.length + JSON_CASES.length + FOLLOW_CASES.length + 5 + MATH_CASES.length;
    meter = { calls: 0, out: 0, ms: 0, tps: [], ttft: [], t0: Date.now(), peak: 0 };
    var heat = function () { var t = 0; try { var lt = MeridianPage.need("chat.live") && MeridianPage.need("chat.live").state().temp; if (lt && lt.length) t = Math.max.apply(null, lt); var pt = MeridianPage.need("chat.phonepage") && MeridianPage.need("chat.phonepage").temps ? MeridianPage.need("chat.phonepage").temps().cpu : 0; if (pt > t) t = pt; } catch (er) { } if (t > meter.peak) meter.peak = t; };
    return ICATS.reduce(function (p, c) {
      return p.then(function () {
        if (!run.on) return;
        return indexCat(c[0], function () { heat(); run.live = { phase: "Meridian Index · " + c[1], tokens: ++k, n: total, tps: 0, hist: [] }; if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").tokens({ phase: "Index · " + c[1], k: k, n: total }); paintLive(); }).then(function (r) {
          out.cats[c[0]] = r; if (MeridianPage.need("chat.live") && r && !r.skip) MeridianPage.need("chat.live").tokens({ pass: ICATS.filter(function (x) { return out.cats[x[0]] && !out.cats[x[0]].skip; }).map(function (x) { return x[1] + " " + out.cats[x[0]].bare + "→" + out.cats[x[0]].meridian; }).join(" · ") }); });
      });
    }, Promise.resolve()).then(function () {
      if (!run.on) return { ok: false };
      var done = ICATS.filter(function (c) { var r = out.cats[c[0]]; return r && !r.skip; });
      if (!done.length) return { ok: false, why: "No test could run." };
      out.bare = Math.round(done.reduce(function (s, c) { return s + out.cats[c[0]].bare; }, 0) / done.length);
      out.meridian = Math.round(done.reduce(function (s, c) { return s + out.cats[c[0]].meridian; }, 0) / done.length);
      out.full = Math.round(done.reduce(function (s, c) { var r = out.cats[c[0]]; return s + (r.full != null ? r.full : r.meridian); }, 0) / done.length);
      out.over = done.length + " of " + ICATS.length;
      /* 3.0.32 what it cost: llama.cpp's own speeds, time per answer, heat, size; and how the model ran */
      heat(); var mt = meter; meter = null;
      var med = function (a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; };
      var gb = (Number(m.bytes) || 0) / 1e9;
      out.v = INDEX_V;
      out.eff = { answers: mt.calls, tokens: mt.out, mins: Math.round((Date.now() - mt.t0) / 6000) / 10, sPerAnswer: mt.calls ? Math.round(mt.ms / mt.calls / 100) / 10 : 0,
        tps: Math.round(med(mt.tps) * 10) / 10, ttft: Math.round(med(mt.ttft)), peakC: Math.round(mt.peak) || 0, gb: Math.round(gb * 100) / 100, perGB: gb ? Math.round(out.meridian / gb) : 0 };
      try { var tu = W.meshTuneFor ? W.meshTuneFor(m) : {}; out.set = { side: tu.backend === "cpu" ? "CPU" : tu.backend === "hybrid" ? "CPU+GPU" : "GPU", bin: tu.bin || "auto", threads: String(tu.threads || ""), ngl: String(tu.ngl || ""), ctx: String(tu.ctx || ""), fa: String(tu.fa || ""), ctk: String(tu.ctk || "") }; } catch (er) { out.set = {}; }
      var L = lab(); L.index = L.index || {}; L.index[m.name] = out; save();
      outcome("index", m, out.meridian / 100);
      return { ok: true, res: out };
    });
  }
  function report(x) {
    var L = ["# Meridian Index " + (x.v || "v0") + ": " + x.model, "", "Measured " + x.at + " on " + (x.gpu || "this phone") + ", model file " + (x.file || x.model) + ", in Meridian Chat (Model Lab › Index)."
      + (x.set && x.set.side ? " Ran on " + x.set.side + (x.set.bin && x.set.bin !== "auto" ? " (" + (x.set.bin === "build" ? "own llama.cpp build" : "Termux llama.cpp package") + ")" : "") + (x.set.threads ? ", " + x.set.threads + " threads" : "") + (x.set.ngl ? ", -ngl " + x.set.ngl : "") + "." : ""), "",
      "**Alone: " + x.bare + " · With Meridian: " + x.meridian + (x.full != null ? " · Meridian full: " + x.full : "") + "** (mean of the pass rates of " + x.over + " tests, 0 to 100)", ""];
    ICATS.forEach(function (c) { var r = x.cats[c[0]]; L.push("- " + c[1] + ": " + (r && !r.skip ? r.bare + "% alone, " + r.meridian + "% with Meridian" + (r.full != null && (c[0] === "code" || c[0] === "math") ? ", " + r.full + "% Meridian full" + (r.seats ? (r.seats.length ? " (seats: " + r.seats.join(", ") + ")" : " (no helper or judge was running)") : "") : "") + " (" + r.n + " cases" + (r.via ? ", programs in " + r.via : "") + ")" : "not run (" + (r ? r.skip : "stopped") + ")")); });
    if (x.eff) L.push("", "Cost: " + x.eff.answers + " answers in " + x.eff.mins + " min, " + x.eff.sPerAnswer + " s per answer, writing " + x.eff.tps + " t/s, first token " + (x.eff.ttft / 1000).toFixed(1) + " s (medians, llama.cpp's own timings)"
      + (x.eff.peakC ? ", hottest " + x.eff.peakC + " °C" : "") + (x.eff.gb ? ", " + x.eff.gb + " GB file, " + x.eff.perGB + " Index points per GB" : "") + ".");
    L.push("", "Every answer is checked by code, never by a model: the tool and its exact arguments, the program against its unit tests, the JSON values, the rule, the hidden code, the number.",
      "With Meridian means: the likeliest 6 of 40 tools, one fix round with the test output, a JSON schema, one retry with the broken rule named, the 3 passages that match the question, a program Termux runs for the math.",
      "Meridian full means: on top of that, for Code and Math, the pipeline's helper and judge each try once more the way Parallel's Fixer does, given the failed attempts and the debugger's view (the failing line and its real values). Programs run in the Meridian Sandbox (Chat installs it in Termux when it is missing).");
    return L.join("\n");
  }
  function indexCard(x) {
    if (!x) return '<p class="x-muted">No index yet for this model.</p>';
    var bar = function (v, cls) { return '<div class="mlab-bar' + (cls ? " " + cls : "") + '"><i style="width:' + v + '%"></i></div>'; };
    return '<div class="x-card"><div class="mlab-nums"><div><span>Alone</span><b>' + x.bare + '</b><small>' + esc(x.over) + ' tests</small></div><div><span>With Meridian</span><b>' + x.meridian + '</b><small>' + (x.meridian - x.bare >= 0 ? "+" : "") + (x.meridian - x.bare) + ' points</small></div>'
      + (x.full != null ? '<div><span>Meridian full</span><b>' + x.full + '</b><small>Code and Math with the Fixer\'s seats</small></div>' : "") + '</div>'
      + ICATS.map(function (c) { var r = x.cats[c[0]]; return '<div class="mlab-row" style="margin-top:6px"><span>' + esc(c[1]) + '</span><span>' + (r && !r.skip ? r.bare + "% → " + r.meridian + "%" + (r.full != null && r.full !== r.meridian ? " → " + r.full + "%" : "") : "not run") + '</span></div>' + (r && !r.skip ? bar(r.bare) + bar(r.meridian, "mer") + (r.full != null && (c[0] === "code" || c[0] === "math") ? bar(r.full, "full") : "") : "") + (r && r.via ? '<small class="x-muted">programs in ' + esc(r.via) + '</small>' : ""); }).join("")
      + (x.eff ? '<div class="mlab-eff"><div><b>' + x.eff.tps + '</b><span>t/s writing</span></div><div><b>' + (x.eff.ttft / 1000).toFixed(1) + ' s</b><span>first token</span></div><div><b>' + x.eff.sPerAnswer + ' s</b><span>per answer</span></div>'
        + '<div><b>' + (x.eff.peakC ? x.eff.peakC + "°" : "–") + '</b><span>hottest</span></div><div><b>' + (x.eff.gb || "–") + '</b><span>GB</span></div><div><b>' + (x.eff.perGB || "–") + '</b><span>points / GB</span></div></div>' : "")
      + '<p class="x-muted">' + esc(x.model) + " · " + esc(x.gpu || "this phone") + " · " + esc(x.at) + " · suite " + esc(x.v || "v0") + (x.set && x.set.side ? " · " + esc(x.set.side) + (x.set.bin && x.set.bin !== "auto" ? " · " + (x.set.bin === "build" ? "your build" : "Termux package") : "") : "") + '</p>'
      + '<div class="x-btns"><button type="button" class="x-btn ghost" data-mlab-copy>Copy the report</button><button type="button" class="x-btn ghost" data-mlab-save="json">Save JSON</button><button type="button" class="x-btn ghost" data-mlab-save="md">Save Markdown</button><button type="button" class="x-btn ghost" data-mlab-save="png">Save picture</button><button type="button" class="x-btn" data-mlab-card="index">Share score card</button></div></div>';
  }
  /* 3.0.32 every model indexed on this phone with the same suite: a leaderboard and Index against size or speed */
  function boardList() { var ix = lab().index || {}; return Object.keys(ix).map(function (k) { return ix[k]; }).filter(function (x) { return (x.v || "v0") === INDEX_V; }).sort(function (a, b) { return b.meridian - a.meridian || b.bare - a.bare; }); }
  function board(cur) {
    var L = boardList(); if (!L.length) return "";
    var axis = lab().axis === "speed" ? "speed" : "size";
    var h = '<div class="x-card"><div class="x-cardh"><b>Leaderboard</b><span>suite ' + INDEX_V + ' · ' + L.length + (L.length === 1 ? " model" : " models") + '</span></div>'
      + L.map(function (x, i) {
        return '<div class="mlab-lb' + (x.model === cur ? " me" : "") + '"><span class="n">' + (i + 1) + '</span><div><b>' + esc(x.model) + '</b><small>' + (x.set && x.set.side ? esc(x.set.side) + " · " : "") + (x.eff ? x.eff.tps + " t/s · " + x.eff.gb + " GB" : esc(x.at)) + '</small>'
          + '<div class="mlab-lbb"><i class="a" style="width:' + x.bare + '%"></i><i class="m" style="width:' + Math.max(0, x.meridian - x.bare) + '%"></i></div></div><span class="v"><b>' + x.meridian + '</b><small>' + x.bare + ' alone</small></span></div>';
      }).join("")
      + '<div class="mlab-chips" style="margin-top:8px"><button type="button" class="x-chip' + (axis === "size" ? " p" : "") + '" data-mlab-axis="size">Index vs size</button><button type="button" class="x-chip' + (axis === "speed" ? " p" : "") + '" data-mlab-axis="speed">Index vs speed</button></div>'
      + scatter(L, axis, cur) + '<p class="pg-note">Numbers are places on the leaderboard. Orange: with Meridian; grey: the model alone. Up and to the ' + (axis === "size" ? "left is more Index from a smaller file" : "right is more Index at a higher speed") + '.</p></div>';
    return h;
  }
  function scatter(L, axis, cur) {
    var pts = L.filter(function (x) { return x.eff && (axis === "size" ? x.eff.gb : x.eff.tps); }); if (!pts.length) return '<p class="pg-note">The chart needs results from this version (size and speed are measured with them).</p>';
    var W0 = 320, H0 = 180, P = 30, xv = function (x) { return axis === "size" ? x.eff.gb : x.eff.tps; }, mx = Math.max.apply(null, pts.map(xv)) * 1.15 || 1;
    var X0 = function (v) { return P + (W0 - P - 10) * v / mx; }, Y0 = function (v) { return H0 - 22 - (H0 - 34) * v / 100; };
    var g = '<svg class="mlab-sc" viewBox="0 0 ' + W0 + ' ' + H0 + '">';
    [0, 25, 50, 75, 100].forEach(function (v) { g += '<line x1="' + P + '" x2="' + (W0 - 6) + '" y1="' + Y0(v) + '" y2="' + Y0(v) + '" class="gr"/><text x="' + (P - 4) + '" y="' + (Y0(v) + 3) + '" class="ax" text-anchor="end">' + v + '</text>'; });
    g += '<text x="' + (W0 / 2) + '" y="' + (H0 - 4) + '" class="ax" text-anchor="middle">' + (axis === "size" ? "file size, GB" : "writing speed, t/s") + '</text>';
    /* each dot carries its place on the leaderboard (labels would overlap on a phone) */
    pts.forEach(function (x) {
      var cx = X0(xv(x)), rk = L.indexOf(x) + 1, cy = Y0(x.meridian), me = x.model === cur;
      g += '<line x1="' + cx + '" x2="' + cx + '" y1="' + Y0(x.bare) + '" y2="' + cy + '" class="ln"/><circle cx="' + cx + '" cy="' + Y0(x.bare) + '" r="3.5" class="b"/>'
        + '<circle cx="' + cx + '" cy="' + cy + '" r="8" class="m' + (me ? " me" : "") + '"/><text x="' + cx + '" y="' + (cy + 3.5) + '" class="rk" text-anchor="middle">' + rk + '</text>';
    });
    return g + '</svg>';
  }
  /* exports: files in Download/Meridian Index (Termux's own folder when it cannot write there) */
  function saveFile(name, b64data) {
    if (!MeridianEngines.has("run", "script")) return Promise.resolve("");
    return MeridianEngines.script('D="/sdcard/Download/Meridian Index"; mkdir -p "$D" 2>/dev/null && [ -w "$D" ] || { D=$HOME/meridian-index; mkdir -p "$D"; }\nprintf %s ' + "'" + b64data + "'" + ' | base64 -d > "$D/' + name + '" && echo "SAVED|$D/' + name + '"', 30, { from: "models" })
      .then(function (r) { var m2 = String(r.out || "").match(/SAVED\|(.*)/); return m2 ? m2[1].trim() : ""; });
  }
  function slug(x) { return String(x.model).replace(/[^\w.-]+/g, "_") + "-index-" + (x.v || "v0") + "-" + x.at; }
  function picture(x) {
    var c = D.createElement("canvas"), w = 1080, rows = ICATS.length, L = boardList().slice(0, 6), h = 560 + rows * 70 + (L.length ? 80 + L.length * 64 : 0);
    c.width = w; c.height = h; var g = c.getContext("2d"); if (!g) return "";
    var O = "#ff8a2a", F = "system-ui, sans-serif";
    g.fillStyle = "#0d0d0f"; g.fillRect(0, 0, w, h);
    g.fillStyle = O; g.font = "700 30px " + F; g.fillText("MERIDIAN INDEX " + (x.v || "v0").toUpperCase(), 60, 80);
    g.fillStyle = "#eee"; g.font = "700 46px " + F; g.fillText(String(x.model).slice(0, 34), 60, 140);
    g.fillStyle = "#999"; g.font = "26px " + F; g.fillText([x.gpu || "this phone", x.at, x.set && x.set.side].filter(Boolean).join(" · "), 60, 182);
    var big = function (lab2, v, xx, col) { g.fillStyle = "#151518"; g.fillRect(xx, 220, 440, 170); g.fillStyle = "#999"; g.font = "26px " + F; g.fillText(lab2, xx + 28, 262); g.fillStyle = col; g.font = "700 96px " + F; g.fillText(String(v), xx + 28, 362); };
    big("Alone", x.bare, 60, "#eee"); big("With Meridian", x.meridian, 580, O);
    var y = 450;
    ICATS.forEach(function (cc) {
      var r = x.cats[cc[0]]; g.fillStyle = "#ccc"; g.font = "26px " + F; g.fillText(cc[1], 60, y + 22);
      g.fillStyle = "#26262a"; g.fillRect(340, y, 680, 30);
      if (r && !r.skip) { g.fillStyle = "#555"; g.fillRect(340, y, 680 * r.bare / 100, 30); g.fillStyle = O; g.fillRect(340 + 680 * r.bare / 100, y, Math.max(0, 680 * (r.meridian - r.bare) / 100), 30); g.fillStyle = "#fff"; g.font = "600 22px " + F; g.fillText(r.bare + " → " + r.meridian, 352, y + 23); }
      y += 70;
    });
    if (x.eff) { g.fillStyle = "#aaa"; g.font = "24px " + F; g.fillText(x.eff.tps + " t/s · first token " + (x.eff.ttft / 1000).toFixed(1) + " s · " + x.eff.sPerAnswer + " s per answer · " + (x.eff.peakC ? x.eff.peakC + " °C · " : "") + x.eff.gb + " GB", 60, y + 20); y += 60; }
    if (L.length) {
      g.fillStyle = O; g.font = "700 26px " + F; g.fillText("ON THIS PHONE", 60, y + 30); y += 60;
      L.forEach(function (o, i) { g.fillStyle = o.model === x.model ? O : "#ddd"; g.font = "600 24px " + F; g.fillText((i + 1) + ". " + String(o.model).slice(0, 30), 60, y + 22); g.fillStyle = "#26262a"; g.fillRect(600, y, 360, 26); g.fillStyle = "#555"; g.fillRect(600, y, 360 * o.bare / 100, 26); g.fillStyle = O; g.fillRect(600 + 360 * o.bare / 100, y, Math.max(0, 360 * (o.meridian - o.bare) / 100), 26); g.fillStyle = "#eee"; g.fillText(String(o.meridian), 975, y + 22); y += 64; });
    }
    g.fillStyle = "#666"; g.font = "22px " + F; g.fillText("Every answer checked by code · Meridian Chat · Model Lab", 60, h - 30);
    try { return c.toDataURL("image/png").split(",")[1] || ""; } catch (e) { return ""; }
  }

  /* ---------------------------------------------------------------- running */
  /* under the model file's name, as its server names it, so a job's verdict and the Lab's are one record */
  function outcome(cat, m, reward) { MeridianEngines.ask("models", "outcome", { route: { measure: cat, model: String(m.file || m.name).replace(/^.*\//, "").replace(/\.(gguf|litertlm)$/i, "") }, reward: Math.max(0, Math.min(1, reward)), evidence: "Model Lab" }, { from: "model-lab" }); }
  function start(cats) {
    var m = pick(); if (run.on || !m) return;
    run.on = true; run.m = m; run.note = ""; repaint();
    /* the run in the family's steps sheet (MeridianSteps): each category is a step; the live window keeps the phone's numbers */
    var st = null; try { st = MeridianPage.need("steps.sheet") ? MeridianPage.need("steps.sheet").begin("Lab", m.name + ": " + cats.join(", ")) : null; } catch (e) { st = null; }
    /* the load and one step per category: a bar in the notification, and its Stop is the Lab's own (front/steps) */
    if (st && st.total) st.total(cats.length + 1).onStop(stop);
    var rdy = st ? st.step("model", "Load " + m.name, "") : "";
    ready(m).then(function (rd) {
      if (st) st.done(rdy, rd.ok, rd.ok ? "" : rd.why);
      if (!rd.ok) { run.on = false; run.note = rd.why; run.live = null; if (st) st.end(false, rd.why); repaint(); return; }
      /* 3.0.32 the live window: llama.cpp's own speeds per answer, and the phone (clocks, heat, memory) while it works */
      if (MeridianPage.need("chat.live")) { MeridianPage.need("chat.live").open({ title: cats.length === 1 && cats[0] === "index" ? "Meridian Index" : cats.length === 1 && cats[0] === "speed" ? "Speed test" : "Model Lab", model: m.name, mode: "tokens" }); MeridianPage.need("chat.live").sensors(true); }
      return cats.reduce(function (p, cat) {
        return p.then(function () {
          if (!run.on) return;
          run.cat = cat;
          var sid = st ? st.step("check", cat === "index" ? "Meridian Index" : cat === "speed" ? "Speed test" : "Test: " + cat, "") : "";
          var job = cat === "speed" ? speed(m) : cat === "index" ? indexRun(m) : cat === "tools" ? tools(m) : cat === "code" ? code(m) : simple(cat, m);
          return job.then(function (o) {
            if (st) st.done(sid, !!o.ok, o.ok ? (o.res && o.res.score != null ? "Score " + o.res.score : o.res && o.res.s40 != null ? "Score " + o.res.s40 : "") : o.why || "");
            if (cat === "index") { if (!o.ok && o.why) run.note = o.why; return; }
            if (cat === "speed") { if (!o.ok) run.note = o.why; return; }
            if (!o.ok) { if (o.why) run.note = o.why; return; }
            var L = lab(), R = L.results[m.name] = L.results[m.name] || {}; R[cat] = o.res; delete R.imported; save();
            outcome(cat, m, (cat === "tools" ? o.res.s40 : o.res.score) / 100);
          });
        });
      }, Promise.resolve()).then(function () {
        if (st) st.end(!run.note || run.note === "", run.note || "Finished.");
        run.on = false; run.live = null; run.cat = "";
        if (MeridianPage.need("chat.live")) { var ix = lab().index && lab().index[m.name]; MeridianPage.need("chat.live").done(run.note || (cats.indexOf("index") >= 0 && ix ? "Meridian Index: " + ix.bare + " alone · " + ix.meridian + " with Meridian" : "Finished.")); }
        repaint();
      });
    });
  }
  function stop() { run.on = false; try { if (run.stop) run.stop(); } catch (e) { } run.note = "Stopped."; if (MeridianPage.need("chat.live")) MeridianPage.need("chat.live").done("Stopped."); repaint(); }

  /* ---------------------------------------------------------------- scorecard and best for */
  function val(r, cat) {
    if (!r || !r[cat]) return null;
    return cat === "tools" ? r.tools.s40 : cat === "speed" ? r.speed.tg : r[cat].score;
  }
  function best(cat) {
    var res = lab().results, top = null;
    Object.keys(res).forEach(function (k) {
      var v = val(res[k], cat); if (v == null) return;
      var sec = cat === "tools" ? (res[k].tools.sec40 || res[k].tools.sec10 || 99) : res[k][cat] && res[k][cat].sec || 99;
      if (!top || v > top.v || (v === top.v && sec < top.sec)) top = { k: k, v: v, sec: sec };
    });
    return top;
  }
  function cell(r, cat) {
    if (!r || !r[cat]) return "<td>—</td>";
    if (cat === "tools") { var t = r.tools; return "<td><b>" + t.s10 + "% → " + t.s40 + "%</b><small>" + (t.sec40 || t.sec10 ? (t.sec10 || "?") + " / " + (t.sec40 || "?") + " s" : "") + (t.out ? " · " + t.out + " tok" : "") + "</small></td>"; }
    if (cat === "speed") return "<td><b>" + r.speed.tg.toFixed(1) + "</b><small>gen tok/s · prompt " + Math.round(r.speed.pp) + "</small></td>";
    return "<td><b>" + r[cat].score + "%</b><small>" + (r[cat].sec ? r[cat].sec + " s" : "") + "</small></td>";
  }
  function scorecard() {
    var res = lab().results, names = Object.keys(res);
    if (!names.length) return '<p class="x-muted">No results yet: run the tests on a model.</p>';
    var bests = CATS.map(function (c) { var b = best(c[0]); return b ? '<span class="x-chip p">' + esc(c[1]) + ": " + esc(b.k) + "</span>" : ""; }).join("");
    return '<p class="x-sec2">Best on this phone</p><div class="mlab-chips">' + (bests || '<span class="x-muted">—</span>') + "</div>"
      + '<div class="mlab-table"><table><tr><th>Model</th>' + CATS.map(function (c) { return "<th>" + c[1] + "</th>"; }).join("") + "</tr>"
      + names.map(function (k) { return "<tr><th>" + esc(k) + (res[k].imported ? "<small>imported</small>" : "") + "</th>" + CATS.map(function (c) { return cell(res[k], c[0]); }).join("") + "</tr>"; }).join("")
      + '</table></div><p class="x-muted">Tools: right tool and exact arguments, with 10 tools → with 40; seconds per call and answer tokens. On a phone a long answer often costs more time than a long tool list.</p>';
  }
  /** what this phone measured for a model (for the Store and the model lists), or "" */
  function badge(name) {
    var res = lab().results, n = norm(name), k = Object.keys(res).filter(function (x) { var a = norm(x); return a && (n.indexOf(a) >= 0 || a.indexOf(n) >= 0); })[0];
    if (!k) return "";
    var r = res[k], parts = [];
    if (r.tools) parts.push("tools " + r.tools.s10 + "%→" + r.tools.s40 + "%");
    if (r.speed) parts.push(r.speed.tg.toFixed(0) + " tok/s");
    ["code", "json", "follow", "context"].forEach(function (c) { if (r[c]) parts.push(c + " " + r[c].score + "%"); });
    return parts.length ? "Measured here: " + parts.join(" · ") : "";
  }

  /* ---------------------------------------------------------------- page */
  function labHtml() {
    var L = lab(), m = pick(), ms = models(), tab = L.tab;
    var h = '<div id="mlab"><div class="mlab-tabs" role="tablist">' + [["speed", "Speed"], ["tests", "Tests"], ["index", "Index"], ["store", "Store"]].map(function (t) {
      return '<button type="button" role="tab" class="x-chip' + (tab === t[0] ? " p" : "") + '" aria-selected="' + (tab === t[0]) + '" data-mlab-tab="' + t[0] + '">' + t[1] + "</button>";
    }).join("") + "</div>";
    if (tab !== "store") {
      h += ms.length ? '<label class="mlab-pick">Model <select id="mlab-model">' + ms.map(function (x) { return '<option value="' + esc(x.id) + '"' + (m && x.id === m.id ? " selected" : "") + ">" + esc(x.name) + "</option>"; }).join("") + "</select></label>"
        : '<p class="x-muted">Add a local model in Tweaks first.</p>';
      if (run.note) h += '<p class="x-muted">' + esc(run.note) + "</p>";
      h += liveHtml();
    }
    if (tab === "speed") {
      var r = m && L.results[m.name];
      h += '<div class="x-btns">' + (run.on ? '<button type="button" class="x-btn ghost" data-mlab-stop>Stop</button>' : '<button type="button" class="x-btn" data-mlab-run="speed"' + (m ? "" : " disabled") + ">Run the live speed test</button>") + "</div>"
        + '<p class="x-muted">192 tokens from a long prompt, streamed live. The model in focus loads first if it is not running. Your Heat Guard limits colour the temperatures.</p>'
        + (r && r.speed ? speedCard(r.speed) : (function () { var x = coreSpeed(m); return x ? coreCard(x) : ""; })()) + provenCard();
    } else if (tab === "tests") {
      h += '<div class="x-btns">' + (run.on ? '<button type="button" class="x-btn ghost" data-mlab-stop>Stop</button>' : '<button type="button" class="x-btn" data-mlab-run="tools,code,json,follow,context"' + (m ? "" : " disabled") + ">Run every test</button>"
        + CATS.filter(function (c) { return c[0] !== "speed"; }).map(function (c) { return '<button type="button" class="x-btn ghost" data-mlab-run="' + c[0] + '"' + (m ? "" : " disabled") + ">" + c[1] + "</button>"; }).join("")) + "</div>"
        + '<p class="x-muted">Every answer is checked by code: the tool and its arguments, the program run against its tests in Termux, the JSON values, the rule, the hidden code. About 5 to 15 minutes for every test on a small model.</p>'
        + scorecard();
    } else if (tab === "index") {
      var ix = m && (L.index || {})[m.name];
      h += '<div class="x-btns">' + (run.on ? '<button type="button" class="x-btn ghost" data-mlab-stop>Stop</button>' : '<button type="button" class="x-btn" data-mlab-run="index"' + (m ? "" : " disabled") + ">Run the Meridian Index</button>") + "</div>"
        + '<p class="x-muted">The same five tests twice: the model alone, then with Meridian around it (the tools that fit, a fix round, a JSON schema, the rule checked, search instead of the whole text). Every answer is checked by code. About twice as long as the tests.</p>'
        + indexCard(ix) + board(m && m.name);
    } else {
      var bests = CATS.map(function (c) { var b = best(c[0]); return b ? '<span class="x-chip p">' + esc(c[1]) + ": " + esc(b.k) + "</span>" : ""; }).join("");
      h += (bests ? '<p class="x-sec2">Best on this phone</p><div class="mlab-chips">' + bests + "</div>" : "")
        + (typeof MeridianPage.need("store.hfBody") === "function" ? MeridianPage.need("store.hfBody")() : '<p class="x-muted">The Hugging Face search is not in this build.</p>');
    }
    return h + "</div>";
  }
  function body() { return labHtml(); }
  function wire() {
    var root = D.getElementById("mlab"); if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-tab]"), function (b) { b.onclick = function () { lab().tab = b.getAttribute("data-mlab-tab"); save(); repaint(); }; });
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-run]"), function (b) { b.onclick = function () { start(b.getAttribute("data-mlab-run").split(",")); }; });
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-stop]"), function (b) { b.onclick = stop; });
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-copy]"), function (b) { b.onclick = function () {
      var m = pick(), x = m && (lab().index || {})[m.name]; if (!x) return; var t = report(x);
      try { if (W.MeridianPhone && MeridianPhone.copy) MeridianPhone.copy(t); else navigator.clipboard.writeText(t); } catch (e) { try { navigator.clipboard.writeText(t); } catch (er) { } }
      try { if (W.toast) W.toast("Report copied"); } catch (e) { }
    }; });
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-axis]"), function (b) { b.onclick = function () { lab().axis = b.getAttribute("data-mlab-axis"); save(); repaint(); }; });
    /* M1: the run's own numbers as a picture through Android's share sheet (media/score-card) */
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-card]"), function (b) { b.onclick = function () {
      var m = pick(), k = b.getAttribute("data-mlab-card"), x = !m ? null : k === "index" ? (lab().index || {})[m.name] : (lab().results[m.name] || {}).speed;
      var said = !x ? "No result for this model yet." : !W.MeridianScoreCard ? "The score card is not on this page." : String(W.MeridianScoreCard.share(k, x, { model: m.name, chip: gpu() }));
      if (said !== "ok") try { if (W.toast) W.toast(said); } catch (e) { }
    }; });
    Array.prototype.forEach.call(root.querySelectorAll("[data-mlab-save]"), function (b) { b.onclick = function () {
      var m = pick(), x = m && (lab().index || {})[m.name]; if (!x) return; var k = b.getAttribute("data-mlab-save");
      var data = k === "json" ? b64(JSON.stringify(x, null, 2)) : k === "md" ? b64(report(x)) : picture(x);
      if (!data) { try { if (W.toast) W.toast("This screen cannot draw the picture"); } catch (e) { } return; }
      saveFile(slug(x) + "." + (k === "md" ? "md" : k), data).then(function (path) { try { if (W.toast) W.toast(path ? "Saved: " + path : "Termux did not save it"); } catch (e) { } });
    }; });
    var sel = D.getElementById("mlab-model"); if (sel) sel.onchange = function () { lab().pick = sel.value; save(); repaint(); };
    if (lab().tab === "store" && typeof MeridianPage.need("store.wireHf") === "function") MeridianPage.need("store.wireHf")();
  }

  if (!D.getElementById("mlab-css")) {
    var st = D.createElement("style"); st.id = "mlab-css";
    st.textContent = ".mlab-tabs{display:flex;gap:6px;margin:4px 0 10px}.mlab-pick{display:flex;gap:8px;align-items:center;margin:6px 0}.mlab-pick select{flex:1;min-width:0}"
      + ".mlab-live{border:1px solid var(--x-line,rgba(255,255,255,.12));border-radius:14px;padding:10px 12px;margin:8px 0;display:grid;gap:6px}"
      + ".mlab-row{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.mlab-big{font-size:26px;font-weight:700}.mlab-big small{font-size:12px;font-weight:400;opacity:.7}"
      + ".mlab-bar,.mlab-split{height:8px;border-radius:6px;background:rgba(127,127,127,.2);overflow:hidden}.mlab-bar i,.mlab-split i{display:block;height:100%;background:var(--x-acc,#6cf);transition:width .25s}"
      + ".mlab-spark{width:46%;height:30px}.mlab-spark polyline{fill:none;stroke:var(--x-acc,#6cf);stroke-width:1.6;vector-effect:non-scaling-stroke}"
      + ".mlab-eff{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0 4px}.mlab-eff>div{background:rgba(127,127,127,.1);border-radius:10px;padding:6px 8px;display:grid}.mlab-eff b{font-size:16px}.mlab-eff span{font-size:10.5px;opacity:.65}"
      + ".mlab-lb{display:grid;grid-template-columns:22px 1fr auto;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(127,127,127,.12)}.mlab-lb .n{opacity:.6;text-align:center}.mlab-lb>div{display:grid;min-width:0}.mlab-lb small{font-size:11px;opacity:.65}"
      + ".mlab-lb.me b{color:#ff8a2a}.mlab-lbb{display:flex;height:7px;border-radius:4px;background:rgba(127,127,127,.18);overflow:hidden;margin-top:3px}.mlab-lbb i{display:block;height:100%}.mlab-lbb .a{background:#777}.mlab-lbb .m{background:#ff8a2a}"
      + ".mlab-lb .v{display:grid;text-align:right}.mlab-lb .v b{font-size:20px}"
      + ".mlab-sc{width:100%;height:auto;margin-top:6px;stroke:none}.mlab-sc .gr{stroke:rgba(127,127,127,.2);stroke-width:1}.mlab-sc .ax{fill:#999;font-size:9px}.mlab-sc .ln{stroke:#ff8a2a66;stroke-width:2}.mlab-sc .b{fill:#888}.mlab-sc .m{fill:#ff8a2a}.mlab-sc .rk{fill:#111;font:700 9.5px system-ui}.mlab-sc .m.me{stroke:#fff;stroke-width:1.5}"
      + ".mlab-t{font-size:12px;padding:2px 8px;border-radius:10px;background:rgba(127,127,127,.15)}.mlab-t.hot{background:rgba(255,80,60,.3)}"
      + ".mlab-nums{display:grid;grid-template-columns:1fr 1fr;gap:8px}.mlab-nums div{display:grid}.mlab-nums b{font-size:22px}.mlab-nums span,.mlab-nums small{font-size:12px;opacity:.75}"
      + ".mlab-chips{display:flex;flex-wrap:wrap;gap:6px}.mlab-table{overflow-x:auto;margin:8px 0}.mlab-table table{border-collapse:collapse;font-size:12px;min-width:560px}"
      + ".mlab-table th,.mlab-table td{padding:6px;border-bottom:1px solid rgba(127,127,127,.2);text-align:left;vertical-align:top}.mlab-table small{display:block;opacity:.7}"
      + ".mlab-bar.mer i{background:linear-gradient(90deg,#c79bff,#ffce78)}.mlab-bar.full i{background:linear-gradient(90deg,#5ee08f,#48d8ff)}.mlab-nums div:nth-child(3){grid-column:1/-1}";
    (D.head || D.documentElement).appendChild(st);
  }

  /* 3.0.00: what this phone measured for a model's tool calls ({s10, s40, n, at} or null): Chat gives Meridian's tools
     (meridian-tools.js) only to a model that picked the right tool with exact arguments here */
  function toolScore(name) { var r = name && lab().results[name]; return r && r.tools && typeof r.tools.s10 === "number" ? r.tools : null; }
  W.ModelLab = { body: body, wire: wire, badge: badge, scoreTool: scoreTool, toolCall: toolCall, checkFollow: checkFollow, checkJson: checkJson, sse: sse, toolScore: toolScore, ready: ready,
    cases: { tools: TOOL_CASES, core: CORE_TOOLS, extra: EXTRA_TOOLS, math: MATH_CASES, code: CODE_CASES, json: JSON_CASES, follow: FOLLOW_CASES }, shortlist: shortlist, passages: passages, report: report, indexCat: indexCat,
    board: board, picture: picture, lastNum: lastNum, version: INDEX_V };
})();
