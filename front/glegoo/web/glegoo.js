/* GLEGOO  glegoo.js: GleGoo's page. Five places: Ask (glegoo-ask.js), Make (glegoo-make.js), Colab (run a program at Google), Services
   (what each can do, and doing it) and Account (Gemini's key, the owner's file from Google, each service, and what left the phone).
   The page opens no connection: everything goes through GleGooHost.start(id, method, json) and comes back in GleGooBack. */
(function (W) {
  "use strict";
  var NAME = "GleGoo", D = W.document, S = null, place = "ask", at = "", group = "", find = "", sub = "", tool = "", lists = {}, note = "", form = {}, out = null, waits = {}, n = 0;
  var job = { code: "", kind: "cpu", way: null, busy: false, done: null, runtime: "" };
  var FIRST = "import os, platform\nprint(platform.platform())\nprint(os.cpu_count(), \"cores\")\nprint(round(os.sysconf(\"SC_PAGE_SIZE\") * os.sysconf(\"SC_PHYS_PAGES\") / 2**30, 1), \"GB of memory\")\n";
  var WAY = ["Look for your computer at Google", "Start one", "Run the program"];
  var KIND = { read: ["Reads", "only reads"], change: ["Changes", "changes something"], "delete": ["Can delete", "can delete or replace something"] };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function size(x) { x = Number(x) || 0; return x < 1024 ? x + " B" : x < 1048576 ? (x / 1024).toFixed(1) + " KB" : (x / 1048576).toFixed(1) + " MB"; }
  function clock(ms) { var d = new Date(Number(ms) || 0), p = function (v) { return (v < 10 ? "0" : "") + v; }; return p(d.getDate()) + "." + p(d.getMonth() + 1) + ". " + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function uuid() { return W.crypto.randomUUID ? W.crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, function (c) { return (c ^ W.crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); }
  function host(method, args) {
    return new Promise(function (ok) {
      if (!W.GleGooHost) { ok({ why: "This page works only inside the app." }); return; }
      var id = "q" + (++n); waits[id] = ok; W.GleGooHost.start(id, method, JSON.stringify(args || {}));
    });
  }
  W.GleGooBack = function (id, json) { var f = waits[id], v; delete waits[id]; try { v = JSON.parse(json); } catch (e) { v = { why: "GleGoo's own answer could not be read." }; } if (f) f(v); else if (v && v.services) { S = v; draw(); } };
  function service(id) { if (id === "meridian") return { id: id, name: "Meridian", group: "yours", rule: S && S.meridian, signed: true }; return ((S && S.services) || []).filter(function (x) { return x.id === id; })[0] || null; }

  /* ---- what the owner sees before something leaves: the whole of it */
  var yes = null;
  function sheet(o) {
    return new Promise(function (done) {
      yes = function (v) { yes = null; D.getElementById("sheet").hidden = true; D.getElementById("sheet").innerHTML = ""; done(v); };
      var el = D.getElementById("sheet");
      el.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="sh"><h2 id="sh">' + esc(o.title) + '</h2><dl><dt>Goes to</dt><dd>' + esc(o.name) + ", " + esc(o.host) + "</dd><dt>It</dt><dd>" + esc(o.does) + "</dd>" + (o.size == null ? "" : "<dt>Size</dt><dd>" + esc(size(o.size)) + "</dd>") + "</dl><pre>" + esc(o.text) + '</pre><div class="acts"><button class="b" data-no>' + esc(o.no || "Do not send") + '</button><button class="b pri" data-yes>' + esc(o.yes || "Send it") + '</button></div></div>';
      el.hidden = false; el.querySelector("[data-no]").focus();
    });
  }
  /* one request by hand: Core's rule first, the sheet when it is wanted */
  async function ask(id, t, args) {
    var r = await host("call", { service: id, tool: t, args: args });
    if (!r.ask) return r;
    var text = Object.keys(args).length ? Object.keys(args).map(function (k) { return k + ": " + (typeof args[k] === "string" ? args[k] : JSON.stringify(args[k])); }).join("\n") : "Nothing of yours: only the question itself.";
    var go = await sheet({ title: r.title, name: service(id).name, host: r.host, does: KIND[r.kind][1], size: r.size, text: text });
    return go ? host("call", { service: id, tool: t, args: args, owner: true }) : { why: "Not sent.", kept: true };
  }

  /* ---- the places */
  function ready() {
    if (!S) return ["wait", "Asking Core"];
    if (!S.core) return ["bad", "Core is needed"];
    if (!S.online) return ["bad", "Offline by your choice"];
    return S.key && S.signed ? ["ok", "Connected"] : S.key ? ["ok", "Gemini is ready"] : S.signed ? ["ok", "Signed in"] : ["", "Not connected"];
  }
  var ICON = { ask: '<path d="M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5"/>', make: '<path d="M4 20l9-9M15 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM6 5l.6 1.8L8.4 7.4 6.6 8 6 9.8 5.4 8 3.6 7.4 5.4 6.8z"/>', colab: '<path d="M4 6h16v10H4zM2 19h20M9 10l-2 1.5L9 13M15 10l2 1.5-2 1.5"/>', services: '<path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z"/>', account: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"/>' };
  var PLACES = [["ask", "Ask"], ["make", "Make"], ["colab", "Colab"], ["services", "Services"], ["account", "Account"]];
  var GROUPS = [["all", "Everything"], ["yours", "In here"], ["make", "To build"], ["cloud", "Cloud"]], PARTS = [["every", "Every day"], ["ai", "AI"], ["build", "To build and to earn"]], places = null;
  /* does the owner want what is done here kept in Core for the offline apps: yes until he says no */
  function keeps() { try { return W.localStorage.getItem("glegoo.keep") !== "no"; } catch (e) { return true; } }
  function nav() {
    return PLACES.map(function (p) { return '<button data-go="' + p[0] + '"' + (p[0] === place ? ' aria-current="page"' : "") + '><em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[p[0]] + "</svg></em>" + p[1] + "</button>"; }).join("");
  }
  function stop() {   /* what stands in the way of everything; "" when nothing does */
    if (!S) return '<section><p class="soft">Asking Meridian Core what Google may do.</p></section>';
    if (!S.core) return '<section><h2>Meridian Core is needed</h2><p class="soft">Core decides what may go to Google, so nothing goes out without it. Open Core once. If that does not help, Core and ' + NAME + ' are not of the same version.</p><div class="acts"><button class="b pri" data-core>Open Core</button><button class="b" data-look>Look again</button></div></section>';
    return "";
  }
  function offline() { return S.online ? "" : '<p class="note bad">You switched the internet off in Core. Nothing goes to Google until you switch it on there.</p>'; }
  function colab() {
    var s = service("colab"), d = job.done, can = S.online && s.rule !== "off" && !job.busy, h = "<section>" + offline();
    if (job.way) {
      h += '<ol class="way">' + WAY.map(function (w, i) { var x = job.way[i] || ["", ""]; return '<li class="' + x[0] + '"><i class="dot ' + (x[0] === "did" ? "ok" : x[0] === "bad" ? "bad" : x[0] === "now" ? "wait" : "") + '"></i>' + w + "<small>" + esc(x[1]) + "</small></li>"; }).join("") + "</ol>";
      if (d) h += d.why ? '<p class="note bad">' + esc(d.why) + "</p>" + (off(d.why) ? '<button class="b" data-open="api-colab">Switch it on at Google</button>' : "") : '<pre class="fill" tabindex="0" aria-label="Answer">' + esc([d.out, d.value, d.err, d.error].filter(Boolean).join("\n").trim() || "The program said nothing.") + "</pre>" + (d.cut ? '<p class="soft small">Google left out the middle of a very long answer.</p>' : "");
      if (d) h += '<div class="acts"><button class="b pri" data-again>New program</button>' + (job.runtime ? '<button class="b" data-stop>Stop the computer</button>' : "") + "</div>";
      if (d && job.runtime) h += '<p class="soft small">The computer at Google stays on for your next program. Stopping it deletes what is on it.</p>';
      return h + "</section>";
    }
    h += '<label style="flex:1;grid-template-rows:auto 1fr"><span>Your Python, run on a computer at Google</span><textarea class="code" id="code" spellcheck="false" autocapitalize="off" autocomplete="off">' + esc(job.code) + "</textarea></label>"
      + '<div class="pick" role="group" aria-label="Which computer"><button data-kind="cpu" aria-pressed="' + (job.kind === "cpu") + '">Processor</button><button data-kind="gpu" aria-pressed="' + (job.kind === "gpu") + '">Graphics card</button></div>';
    if (s.rule === "off") h += '<p class="note">Colab is off in Core. Switch it on there, under Apps, GleGoo.</p>';
    else if (!s.signed) return h + '<p class="soft small">' + (S.client ? "Sign in to Colab once, then it runs." : "Google needs to know you first. It takes a few minutes, once.") + '</p><button class="b pri wide" data-go="account" data-sub="google">Connect Google</button></section>';
    return h + '<button class="b pri wide" data-run' + (can ? "" : " disabled") + ">Run at Google</button></section>";
  }
  function row(x) { return '<button data-at="' + esc(x.id) + '" class="' + (x.signed && x.rule !== "off" ? "on" : "") + '"><b>' + esc(x.name) + "</b><span>" + esc(x.about) + "</span><i>" + (x.rule === "off" ? "Off in Core" : x.id === "meridian" ? "Offline" : x.open ? "No account" : x.signed ? "Signed in" : "") + "</i></button>"; }
  function inGroup(g) { var f = find.trim().toLowerCase(); return S.services.filter(function (x) { return x.group === g && x.id !== "colab" && (!f || (x.name + " " + x.about).toLowerCase().indexOf(f) >= 0); }); }
  function services() {
    if (at) return one();
    var g = group || "all"; if (g === "all") return all();
    return "<section>" + offline() + picks(g)
      + (g === "cloud" ? '<label class="find"><span>' + inGroup("cloud").length + ' services for programmers. They need a project at Google, and some cost money.</span><input id="find" value="' + esc(find) + '" placeholder="Find a service" autocomplete="off" autocapitalize="off"></label>' : "")
      + '<div class="rows" id="list">' + (g === "yours" ? row({ id: "meridian", name: "Meridian on this phone", about: "Your offline Fixer, Sandbox, Media, Android Lab, Translator and library.", signed: true, rule: S.meridian }) : "") + inGroup(g).map(row).join("") + "</div></section>";
  }
  /* every place Google has: it opens in the browser, or in Google's own app when the phone has it */
  function grid() {
    var f = find.trim().toLowerCase(), h = PARTS.map(function (p) {
      var l = (places || []).filter(function (x) { return x.group === p[0] && (!f || (x.name + " " + x.about).toLowerCase().indexOf(f) >= 0); });
      return l.length ? "<h2>" + p[1] + '</h2><div class="grid">' + l.map(function (x) { return '<button data-open="go-' + esc(x.id) + '" title="' + esc(x.about) + '"><u aria-hidden="true">' + esc(x.name.charAt(0)) + "</u><b>" + esc(x.name) + "</b><span>" + esc(x.about) + "</span></button>"; }).join("") + "</div>" : ""; }).join("");
    return h || '<p class="soft">' + (places ? "Google has nothing of that name here." : "") + "</p>";
  }
  function all() {
    return "<section>" + offline() + picks("all") + '<label class="find"><input id="find" value="' + esc(find) + '" placeholder="Find anything of Google" aria-label="Find anything of Google" autocomplete="off" autocapitalize="off"></label><div id="list">' + grid() + "</div></section>";
  }
  function picks(g) { return '<div class="pick" role="group" aria-label="Which services">' + GROUPS.map(function (x) { return '<button data-group="' + x[0] + '" aria-pressed="' + (x[0] === g) + '">' + x[1] + "</button>"; }).join("") + "</div>"; }
  function one() {
    var s = service(at), l = lists[at], h = "<section>" + offline();
    if (tool) return h + toolPage(l.tools.filter(function (t) { return t.name === tool; })[0]) + "</section>";
    h += '<p class="soft">' + esc(s.about) + "</p>";
    if (s.rule === "off") return h + '<p class="note">' + esc(s.name) + " is off in Core. Switch it on there, under Apps, GleGoo.</p></section>";
    if (!l) return h + '<p class="soft">Asking Google what ' + esc(s.name) + " can do.</p></section>";
    if (l.why) return h + '<p class="note bad">' + esc(l.why) + '</p><button class="b" data-list>Ask again</button></section>';
    return h + ["read", "change", "delete"].map(function (k) {
      var t = l.tools.filter(function (x) { return x.kind === k; });
      return t.length ? "<h2>" + KIND[k][0] + '</h2><div class="rows">' + t.map(function (x) { return '<button data-tool="' + esc(x.name) + '"><b>' + esc(x.title) + "</b><span>" + esc(x.about) + "</span></button>"; }).join("") + "</div>" : ""; }).join("") + "</section>";
  }
  function toolPage(t) {
    var h = "<h2>" + esc(t.title) + '</h2><p class="soft">' + esc(t.about) + "</p>";
    if (t.hard) return h + '<p class="note">This one needs a list or a table. Say it in your own words, and Gemini fills it in; you see it before it goes.</p><button class="b pri wide" data-words="' + esc(t.title) + '">Say it to Gemini</button>';
    var must = t.fields.filter(function (f) { return f.need; }), more = t.fields.filter(function (f) { return !f.need && !/token$/i.test(f.name); });
    /* what one writes comes first, a choice next, the ticks and the size of a page last */
    function late(f) { return /^(query|q|text|title|summary|subject|body|fulltext)/i.test(f.name) ? 0 : f.type === "string" && !f.of ? 1 : f.of ? 2 : f.type === "boolean" ? 3 : 4; }
    more.sort(function (a, b) { return late(a) - late(b); });
    function field(f) {
      var v = form[f.name] == null ? "" : form[f.name], w = f.name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase(); w = w.charAt(0).toUpperCase() + w.slice(1);
      if (f.type === "boolean") return '<label class="tick"><input type="checkbox" data-f="' + esc(f.name) + '"' + (v ? " checked" : "") + "><span>" + esc(w) + "</span></label>";
      if (f.of) return "<label><span>" + esc(w) + '</span><select data-f="' + esc(f.name) + '"><option value=""></option>' + f.of.filter(function (o) { return !/UNSPECIFIED/.test(o); }).map(function (o) { return "<option" + (o === v ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select></label>";
      return "<label><span>" + esc(w) + (f.about ? ". " + esc(f.about.replace(/^(Required|Optional)\.\s*/, "")) : "") + '</span><input data-f="' + esc(f.name) + '" value="' + esc(v) + '"' + (f.type === "string" ? "" : ' inputmode="numeric"') + ' autocomplete="off" autocapitalize="off"></label>';
    }
    h += must.map(field).join("") + (more.length ? "<details" + (must.length ? "" : " open") + '><summary class="soft">More to choose</summary><div style="display:grid;gap:12px;padding-top:12px">' + more.map(field).join("") + "</div></details>" : "");
    h += '<button class="b pri wide" data-do' + (out === "busy" || !S.online ? " disabled" : "") + ">" + (out === "busy" ? "Google is at it" : "Ask Google") + "</button>";
    if (out && out !== "busy") h += out.why ? '<p class="note' + (out.kept ? "" : " bad") + '">' + esc(out.why) + "</p>" + (out.signin ? '<button class="b" data-sign="' + esc(at) + '"' + (out.write ? " data-write" : "") + ">Sign in to " + esc(service(at).name) + "</button>" : off(out.why) ? '<button class="b" data-open="api-' + esc(at) + '">Switch it on at Google</button>' : "") : "<pre tabindex=\"0\">" + esc(pretty(out.text) || "Done.") + "</pre>";
    return h;
  }
  function pretty(t) { t = String(t || ""); if (/^\s*[\[{]/.test(t)) try { return JSON.stringify(JSON.parse(t), null, 1).replace(/^\s*[\[\]{}],?$\n?/gm, "").replace(/\\n/g, "\n"); } catch (e) { /* not whole JSON: as it came */ } return t; }
  /* Google says so when a service is not switched on for the owner's project */
  function off(w) { return /SERVICE_DISABLED|has not been used in project|is disabled|not enabled/i.test(String(w || "")); }
  function account() {
    if (sub === "google") return google(); if (sub === "seen") return seen();
    var g = service("gemini") || {}, n = S.services.filter(function (x) { return x.signed && !x.open && x.id !== "gemini"; }).length, h = "<section>" + offline();
    h += '<div class="rows"><div class="' + (S.key ? "on" : "") + '"><b>Gemini</b><span>' + (g.rule === "off" ? "Off in Core." : S.key ? "Your key is kept on this phone, encrypted." : "A key of your own, free at Google AI Studio.") + "</span><i>" + (S.key ? "Ready" : "") + "</i></div></div>"
      + (S.key ? model() + '<div class="acts"><button class="b" data-open="pay">Use and cost</button><button class="b" data-keydrop>Remove the key</button></div>' : '<div class="acts"><button class="b" data-open="key">1. Get a key</button><button class="b pri" data-key>2. Add it</button></div>')
      + '<div class="part"></div><div class="rows"><button data-sub="google" class="' + (S.signed ? "on" : "") + '"><b>Your Google account</b><span>' + (S.signed ? n + (n === 1 ? " service is" : " services are") + " connected." : "For Drive, Gmail, Calendar, Colab and the others.") + "</span><i>" + (S.signed ? "Signed in" : "Connect") + '</i></button><button data-keeping class="' + (keeps() ? "on" : "") + '" aria-pressed="' + keeps() + '"><b>Keep it in Meridian</b><span>What you do here stays on the phone for Fixer, Chat and the others, without the internet. What comes from your mail and files is kept apart, where no model looks.</span><i>' + (keeps() ? "On" : "Off") + '</i></button><button data-sub="seen"><b>What left the phone</b><span>Each question to Google, when, and how much.</span><i>' + (S.seen || []).length + "</i></button></div>";
    return h + "</section>";
  }
  function model() {
    var l = W.GleGooAsk.models(), k = l && l.kinds && l.kinds.ask || []; if (!k.length) return "";
    return '<label><span>The model that answers</span><select id="model">' + k.slice().sort(function (a, b) { return a < b ? 1 : -1; }).map(function (m) { return "<option" + (m === W.GleGooAsk.model() ? " selected" : "") + ">" + esc(m) + "</option>"; }).join("") + "</select></label>";
  }
  function google() {
    var h = "<section>" + offline();
    if (!S.client) return h + '<h2>Connect Google, once</h2><p class="soft">Google gives you a file of your own, and only it opens this door. No password comes through ' + NAME + '.</p><div class="rows">'
      + [["project", "1. Make a project", "At Google, in your browser. Any name will do."], ["colabapi", "2. Switch on Colab for it", "Press Enable on the page that opens."], ["consent", "3. Say who uses it", "Choose External, and add your own address as a test user."], ["client", "4. Make the file", "Type: Desktop app. Tick “AI-powered agent” if it is there. Then download the JSON."]].map(function (x) { return '<button data-open="' + x[0] + '"><b>' + x[1] + "</b><span>" + x[2] + "</span><i>Open</i></button>"; }).join("")
      + '</div><button class="b pri wide" data-pick>5. Add the file</button></section>';
    h += '<p class="soft">Your project at Google: <b>' + esc(S.project || "without a name") + '</b></p><div class="rows">' + S.services.filter(function (x) { return x.rule !== "off" && !x.open && x.id !== "gemini" && (x.group === "yours" || x.signed); }).map(function (x) {
      return '<button data-sign="' + esc(x.id) + '" class="' + (x.signed ? "on" : "") + '"><b>' + esc(x.name) + "</b><span>" + esc(x.about) + "</span><i>" + (busy === x.id ? "In your browser" : x.signed ? "Signed in" : "Sign in") + "</i></button>"; }).join("") + "</div>";
    return h + '<div class="acts">' + (S.signed ? '<button class="b" data-signout>Sign out of Google</button>' : "") + '<button class="b" data-forget>Remove the file</button></div></section>';
  }
  function seen() {
    var l = S.seen || [];
    if (!l.length) return '<section><h2>Nothing has left the phone</h2><p class="soft">Each question to Google will stand here: which one, when, how much went out and came back. Never the text itself.</p></section>';
    return '<section><div class="rows">' + l.map(function (x) {
      var s = service(x.service); return '<div class="' + (x.end === "sent" ? "on" : "") + '"><b>' + esc((s ? s.name : "Google") + ": " + String(x.tool).replace(/_/g, " ")) + "</b><span>" + (x.end === "sent" ? esc(size(x.out)) + " out, " + esc(size(x.in)) + " back" : x.end === "refused" ? "Not sent" : "It did not go through") + "</span><i>" + esc(clock(x.at)) + "</i></div>"; }).join("") + "</div></section>";
  }
  var busy = "";
  function draw() {
    if (!D) return;
    var r = ready(), deep = place === "services" && at || place === "account" && sub, s = place === "services" && at && service(at), main = D.getElementById("page"), keep = main.scrollTop, same = main.__of === place + at + tool + sub + group;
    D.getElementById("head").innerHTML = (deep ? '<button class="back" data-up aria-label="Back">‹</button>' : "") + "<h1>" + esc(s ? s.name : deep ? sub === "seen" ? "What left the phone" : "Google account" : NAME) + '</h1><div class="say" role="status"><i class="dot ' + r[0] + '"></i>' + r[1] + "</div>";
    D.getElementById("nav").innerHTML = nav();
    main.innerHTML = (note ? '<section style="flex:none;padding-bottom:0"><p class="note" role="alert">' + esc(note) + "</p></section>" : "") + (stop() || { ask: W.GleGooAsk.page, make: W.GleGooMake.page, colab: colab, services: services, account: account }[place](S));
    main.scrollTop = same ? keep : 0; main.__of = place + at + tool + sub + group; if (place === "ask") W.GleGooAsk.drawn(D);
  }
  async function look() { var v = await host("state"); if (v && !v.why) S = v; else if (v) note = v.why; draw(); }
  async function list() { var id = at; lists[id] = null; draw(); var v = await host("tools", { service: id }); lists[id] = v; draw(); }

  async function run() {
    var code = job.code; if (!code.trim()) { note = "Write a program first."; draw(); return; }
    var s = service("colab"), text = code + (code.slice(-1) === "\n" ? "" : "\n");
    if (!await sheet({ title: "Run this program at Google?", name: s.name, host: "colaboratory.googleapis.com", does: "starts a computer there if none of yours runs, and runs the program on it", size: new Blob([text]).size, text: text })) return;
    job.way = []; job.done = null; job.busy = true; note = ""; draw();
    var d = await W.GleGooColab.run({ code: text, kind: job.kind, id: uuid, ask: function (t, a) { return host("call", { service: "colab", tool: t, args: a, owner: true }); }, step: function (i, st, w) { job.way[i] = [st, w]; draw(); } });
    if (!d.why && keeps()) host("keep", { title: "Colab: " + (code.trim().split("\n")[0] || "a program"), text: code + "\n\n" + [d.out, d.value, d.err, d.error].filter(Boolean).join("\n"), from: "Colab", mine: false });
    job.busy = false; job.done = d; job.runtime = d.runtime || job.runtime; look();
  }
  function value(f, v) { return f.type === "string" ? String(v) : Number(String(v).replace(",", ".")); }
  async function doTool() {
    var t = lists[at].tools.filter(function (x) { return x.name === tool; })[0], a = {}, miss = "";
    t.fields.forEach(function (f) { var v = form[f.name]; if (f.type === "boolean") { if (v) a[f.name] = true; return; } if (v == null || String(v).trim() === "") { if (f.need) miss = miss || f.name; return; } v = value(f, v); if (v !== v) miss = miss || f.name; else a[f.name] = v; });
    if (miss) { out = { why: "Fill in “" + miss.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() + "” first.", kept: true }; draw(); return; }
    out = "busy"; draw(); var id = at, nm = tool, r = await ask(id, nm, a); if (at === id && tool === nm) out = r; look();
  }
  async function signIn(id, write) { busy = id; note = ""; draw(); var v = await host("signin", { service: id, write: !!write }); busy = ""; if (v.why) note = v.why; else { S = v; out = null; } draw(); }
  function up() { if (yes) { yes(false); return true; } if (tool) { tool = ""; out = null; form = {}; draw(); return true; } if (at) { at = ""; draw(); return true; } if (sub) { sub = ""; note = ""; draw(); return true; } if (place !== "ask") { place = "ask"; note = ""; draw(); return true; } return false; }
  /* a fault of this page is kept in Download with its line, and the repair loop begins there */
  function fell(m, st) { var t = String(m || "").slice(0, 300) + "\n" + String(st || "").slice(0, 3000); if (W.GleGooHost && W.GleGooHost.fault) W.GleGooHost.fault(t); note = "GleGoo made a mistake on this page."; draw(); }
  if (W.addEventListener) {
    W.addEventListener("error", function (e) { fell(e.message, e.error && e.error.stack || e.filename + ":" + e.lineno); });
    W.addEventListener("unhandledrejection", function (e) { var r = e.reason; fell("A promise failed: " + (r && r.message || r), r && r.stack); });
  }
  W.GleGooBackKey = up; W.GleGooShown = function () { if (!job.busy && !W.GleGooAsk.busy()) look(); };
  /* what Ask and Make need from here */
  W.GleGooPage = { keeps: keeps, esc: esc, size: size, host: host, sheet: sheet, service: service, kinds: KIND, state: function () { return S; }, draw: draw, look: look, pretty: pretty, go: function (p, s) { place = p; sub = s || ""; at = tool = note = ""; draw(); }, say: function (w) { note = w; draw(); } };
  W.GleGooShared = async function () { var v = await host("shared"); if (v.file || v.text || v.why) { place = "ask"; note = v.why || ""; W.GleGooAsk.take(v); draw(); } };

  async function click(e) {
    var b = e.target.closest ? e.target.closest("button") : null; if (!b) return;
    function has(x) { return b.hasAttribute("data-" + x); } function of(x) { return b.getAttribute("data-" + x); }
    if (has("yes")) yes(true); else if (has("no")) yes(false);
    else if (has("go")) { place = of("go"); if (has("all")) group = "all"; sub = of("sub") || ""; at = tool = note = ""; out = null; draw(); D.getElementById("page").focus(); if (place === "ask" || place === "account" && S && S.key) W.GleGooAsk.ready(); }
    else if (await W.GleGooAsk.click(has, of) || await W.GleGooMake.click(has, of)) return;
    else if (has("sub")) { sub = of("sub"); note = ""; draw(); } else if (has("group")) { group = of("group"); find = ""; draw(); }
    else if (has("words")) { W.GleGooAsk.take({ text: "In " + service(at).name + ", “" + of("words") + "”: ", mine: true }); place = "ask"; at = tool = ""; draw(); D.getElementById("say").focus(); }
    else if (has("key")) { var kk = await host("key.add"); note = kk.why || ""; if (!kk.why) { S = kk; if (S.key) await W.GleGooAsk.ready(true); } draw(); }
    else if (has("keydrop")) { var kd = await host("key.drop"); note = kd.why || ""; if (!kd.why) { S = kd; W.GleGooAsk.forget(); } draw(); }
    else if (has("keeping")) { try { W.localStorage.setItem("glegoo.keep", keeps() ? "no" : "yes"); } catch (x) { note = "This could not be saved."; } draw(); }
    else if (has("up")) up();
    else if (has("look")) look(); else if (has("core")) { if (!W.GleGooHost.core()) { note = "Meridian Core is not on this phone."; draw(); } }
    else if (has("kind")) { job.kind = of("kind"); draw(); } else if (has("run")) run();
    else if (has("again")) { job.way = null; job.done = null; draw(); }
    else if (has("stop")) { var r = await ask("colab", "delete_runtime", { name: job.runtime }); if (r.kept) return; note = r.why ? r.why : "The computer at Google is stopped."; if (!r.why) { job.runtime = ""; job.way = null; job.done = null; } look(); }
    else if (has("at")) { at = of("at"); tool = ""; draw(); if (!lists[at] || lists[at].why) { if (service(at).rule !== "off" && S.online) list(); } }
    else if (has("list")) list(); else if (has("tool")) { tool = of("tool"); form = {}; out = null; draw(); } else if (has("do")) doTool();
    else if (has("open")) { if (!W.GleGooHost.open(of("open"))) { note = "No browser opened."; draw(); } }
    else if (has("pick")) { var p = await host("client.pick"); note = p.why || ""; if (!p.why) S = p; draw(); }
    else if (has("sign")) signIn(of("sign"), has("write"));
    else if (has("signout") || has("forget")) { var o = await host(has("signout") ? "signout" : "client.forget"); note = o.why || ""; if (!o.why) S = o; else return look(); draw(); }
  }
  function typed(e) { var t = e.target; if (W.GleGooAsk.typed(t) || W.GleGooMake.typed(t)) return; if (t.id === "find") { find = t.value; D.getElementById("list").innerHTML = group === "cloud" ? inGroup("cloud").map(row).join("") : grid(); } else if (t.id === "code") { job.code = t.value; try { W.localStorage.setItem("glegoo.code", t.value); } catch (x) { /* a full or closed store: the program stays on the page */ } } else if (t.hasAttribute && t.hasAttribute("data-f")) form[t.getAttribute("data-f")] = t.type === "checkbox" ? t.checked : t.value; }
  if (D) {
    try { job.code = W.localStorage.getItem("glegoo.code") || FIRST; } catch (x) { job.code = FIRST; }
    D.addEventListener("click", click); D.addEventListener("input", typed); D.addEventListener("change", typed); W.setTimeout(function () { draw(); host("places").then(function (v) { places = v.places || []; if (place === "services") draw(); }); look().then(function () { if (S && S.key) W.GleGooAsk.ready(); W.GleGooShared(); }); }, 0);
  }
})(window);
