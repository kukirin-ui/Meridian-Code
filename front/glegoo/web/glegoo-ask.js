/* GLEGOO_ASK  glegoo-ask.js: a talk with Gemini. The owner writes, lays a file beside it, and says what Gemini may use: Google Search, Maps,
   web pages, running code, and his own Google services. Gemini opens a service by itself; each change is shown whole before it leaves.
   What Gemini writes is shown as text, never as a page; Google's own search words stand in a closed frame, as Google asks. */
(function (W) {
  "use strict";
  var P = function () { return W.GleGooPage; }, talk = [], text = "", files = [], written = "", aloud = -1, busy = false, halt = false, list = null, chosen = "", opened = {}, own = false, asked = "";   /* own: this talk has read something of the owner's own */
  var OPEN_TO_ALL = { maps: 1, colab: 1, meridian: 1 };
  var on = { search: false, maps: false, pages: true, code: true, mine: true };
  var USE = [["mine", "My Google"], ["pages", "Pages"], ["code", "Code"], ["search", "Search"], ["maps", "Maps"]];
  var TRY = ["What is on my calendar this week?", "Find the newest file on my Drive and sum it up.", "Draft a polite reply to my last unread mail.", "Plot a sine wave and explain it."];
  function esc(t) { return P().esc(t); }

  /* the few signs of writing Gemini uses, over text that was made safe first */
  function marks(t) {
    var keep = [], h = esc(t).replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, function (m, c) { keep.push("<pre>" + c.replace(/\n$/, "") + "</pre>"); return "\u0001" + (keep.length - 1) + "\u0001"; });
    h = h.split(/\n{2,}/).map(function (b) {
      if (/^\u0001\d+\u0001$/.test(b.trim())) return b.trim();
      return b.split("\n").reduce(function (o, l) {
        var x;
        if ((x = /^#{1,6}\s+(.*)$/.exec(l))) { o.push("<h3>" + x[1] + "</h3>"); return o; }
        if ((x = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(l))) { o.push('<div class="li"><span>' + (x[1] ? x[1] + "." : "•") + "</span><div>" + x[2] + "</div></div>"); return o; }
        if (l.trim()) { if (o.length && /^<p>/.test(o[o.length - 1])) o[o.length - 1] = o[o.length - 1].replace(/<\/p>$/, "<br>" + l + "</p>"); else o.push("<p>" + l + "</p>"); }
        return o; }, []).join(""); }).join("");
    return h.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/(?:<p>)?\u0001(\d+)\u0001(?:<\/p>)?/g, function (m, i) { return keep[i]; });
  }
  /* an answer as it is read out: without the signs of writing, without program text and addresses */
  function spoken(t) {
    return String(t).replace(/```[\s\S]*?(```|$)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, " ").replace(/^\s*(#{1,6}|[-*•]|\d+[.)])\s+/gm, "").replace(/[*_`|]/g, "").replace(/[ \t]+/g, " ").trim().slice(0, 4000);
  }
  function made(x) {
    if (x.why) return '<p class="note bad">' + esc(x.why) + "</p>";
    var d = x.data ? "data:" + esc(x.mime) + ";base64," + x.data : "";
    return '<div class="made">' + (x.type === "image" && d ? '<img alt="What Gemini made" src="' + d + '">' : x.type === "audio" && d ? '<audio controls src="' + d + '"></audio>' : "")
      + '<div class="acts"><button class="b" data-save="' + esc(x.id) + '">' + (x.type === "video" ? "Save and watch" : "Save to Downloads") + '</button></div><p class="soft small">' + esc(P().size(x.size)) + "</p></div>";
  }
  function one(x, i) {
    if (x.me != null) return '<div class="me">' + x.files.map(function (f) { return '<small>' + esc(f) + "</small>"; }).join("") + esc(x.me) + "</div>";
    if (x.step) return '<div class="step"><i class="dot ' + (x.end === "did" ? "ok" : x.end === "bad" ? "bad" : "wait") + '"></i><span>' + esc(x.step) + "</span></div>" + (x.sign ? '<button class="b" data-sign="' + esc(x.sign) + '"' + (x.write ? " data-write" : "") + ">Sign in to " + esc(x.name) + "</button>" : "");
    if (x.bad) return '<p class="note bad">' + esc(x.bad) + "</p>" + (i === talk.length - 1 ? '<div class="acts">' + (x.key ? '<button class="b" data-go="account">Your key</button>' : "") + '<button class="b" data-retry>Try again</button></div>' : "");
    if (x.kind === "text") return '<div class="it">' + marks(x.text) + '</div><div class="from">' + (x.from || []).map(function (f) { var h = ""; try { h = new URL(f.url).hostname.replace(/^www\./, ""); } catch (e) { h = "source"; } return '<button data-source="' + esc(f.url) + '">' + esc(f.title || h) + (f.maps ? " · Google Maps" : "") + "</button>"; }).join("") + '<button data-aloud="' + i + '">' + (aloud === i ? "Stop reading" : "Read aloud") + "</button>" + (x.kept ? "<span>Kept in Meridian, also offline</span>" : "") + "</div>";
    if (x.kind === "looked") return '<div class="step"><i class="dot ok"></i><span>Searched Google: ' + esc(x.text) + "</span></div>";
    if (x.kind === "suggest") return '<iframe class="sug" title="Google Search" sandbox="allow-top-navigation-by-user-activation" srcdoc="' + esc('<base target="_top">' + x.html) + '"></iframe>';
    if (x.kind === "code") return "<details><summary class=\"soft\">The code it ran</summary><pre>" + esc(x.code) + "</pre></details>";
    if (x.kind === "ran") return "<pre>" + esc(x.text) + "</pre>";
    if (x.kind === "made") return made(x);
    return "";
  }
  function page(S) {
    var g = P().service("gemini") || {};
    if (g.rule === "off") return '<section><p class="note">Gemini is off in Core. Switch it on there, under Apps, GleGoo.</p></section>';
    if (!S.key) return '<section><h2>Talk with Gemini</h2><p class="soft">It answers, reads your pictures and files, runs code, and works with your Google if you let it. It needs a key of your own. Google gives one free of charge.</p><div class="acts"><button class="b" data-open="key">1. Get a key</button><button class="b pri" data-key>2. Add it</button></div><p class="soft small">The key goes into a window of Android, is kept encrypted on this phone, and goes only to Google.</p></section>';
    var h = '<section class="talk"><div id="flow">' + (talk.length ? talk.map(one).join("") + (busy ? '<div class="it" id="live">' + marks(written) + '</div><div class="step four" role="status"><i></i><i></i><i></i><i></i><span>Gemini is at it</span></div>' : "") : '<div class="try"><h2 class="hello">What would you like from Google?</h2>' + TRY.map(function (t) { return '<button data-try="' + esc(t) + '">' + esc(t) + "</button>"; }).join("") + '<button data-go="services" data-all><b>Everything Google has</b></button></div>') + "</div>";
    h += '<div class="write"><div class="use" role="group" aria-label="What Gemini may use">' + USE.map(function (u) { return '<button data-use="' + u[0] + '" aria-pressed="' + on[u[0]] + '">' + u[1] + "</button>"; }).join("") + "</div>"
      + (on.search || on.maps ? '<p class="soft small">Search and Maps work only when your project at Google has a payment method.</p>' : "")
      + (files.length ? '<div class="from">' + files.map(function (f) { return '<button data-lay="' + esc(f.id) + '" aria-label="Take away ' + esc(f.name) + '">' + esc(f.name) + " ✕</button>"; }).join("") + "</div>" : "")
      + '<div class="line"><button class="ic" data-file aria-label="Add a picture or a file">＋</button><textarea id="say" rows="1" placeholder="Ask Gemini">' + esc(text) + "</textarea>"
      + (busy ? '<button class="ic pri" data-halt aria-label="Stop">■</button>' : '<button class="ic pri" data-send aria-label="Send">↑</button>') + "</div>"
      + (talk.length && !busy ? '<button class="lk" data-fresh>New talk</button>' : "") + "</div></section>";
    return h;
  }
  function drawn(D) { var f = D.getElementById("flow"); if (f) f.scrollTop = f.scrollHeight; grow(D.getElementById("say")); }
  function grow(t) { if (!t || !t.style) return; t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 140) + "px"; }

  async function ready(force) {
    if (list && !force) return; var v = await P().host("models"); if (v.why || !v.kinds || !v.first) { P().say(v.why || "Google gave no list of models."); return; }
    list = v; if (!chosen || v.kinds.ask.indexOf(chosen) < 0) chosen = v.first.ask || ""; P().draw();
  }
  function plain(a) { var k = Object.keys(a || {}); return k.length ? k.map(function (x) { return x + ": " + (typeof a[x] === "string" ? a[x] : JSON.stringify(a[x], null, 1)); }).join("\n") : "Nothing of yours: only the question itself."; }

  /* one wish of Gemini: a service opened, or a tool of it used. What is said back is always the truth, also when the owner said no */
  async function wish(c) {
    var v, s, step = { step: "", end: "" }; talk.push(step);
    function end(how, t, fault) { step.end = how; P().draw(); return { id: c.id, text: t, fault: !!fault }; }
    if (c.name === "open_service") {
      s = P().service(c.args.service) || { name: String(c.args.service) }; step.step = "Opens " + s.name; P().draw();
      v = await P().host("talk.open", { service: c.args.service });
      if (v.ask) {
        var go = opened[s.id] || await P().sheet({ title: "Let Gemini use " + s.name + "?", name: "Gemini", host: "generativelanguage.googleapis.com", does: "reads what " + s.name + " answers, in this talk only", text: "Every request to " + s.name + " is still shown to you, unless you set “Read freely” for it in Core. A change is always shown.", yes: "Allow", no: "Not now" });
        if (!go) return end("bad", "The owner does not want you to use this service now.", true);
        opened[s.id] = true; v = await P().host("talk.open", { service: c.args.service, owner: true });
      }
      if (!v.why && !OPEN_TO_ALL[s.id] && s.group !== "make") own = true;
      return v.why ? end("bad", v.why, true) : end("did", v.text);
    }
    var name = c.name.replace(/__/, ": ").replace(/_/g, " "); step.step = name.charAt(0).toUpperCase() + name.slice(1); P().draw();
    v = await P().host("talk.call", { name: c.name, args: c.args });
    if (v.ask) {
      s = P().service(v.service) || { name: v.service }; step.step = s.name + ": " + v.title; P().draw();
      if (!await P().sheet({ title: v.title, name: s.name, host: v.host, does: P().kinds[v.kind][1] + (s.group === "cloud" && v.kind !== "read" ? ". Google may charge money for it" : ""), size: v.size, text: plain(c.args) })) { step.step += ". You said no"; return end("bad", "The owner said no to this. Nothing was sent.", true); }
      v = await P().host("talk.call", { name: c.name, args: c.args, owner: true });
    }
    if (v.signin) { var id = c.name.split("__")[0]; s = P().service(id) || { name: id }; step.sign = id; step.name = s.name; step.write = !!v.write; return end("bad", "The owner has to sign in to " + s.name + (v.write ? " once more, for changes" : "") + ". A button for it stands on his screen; ask him to tap it and then to say go on.", true); }
    if (v.made) talk.push(v.made);
    return v.why ? end("bad", v.why, true) : end("did", v.text || JSON.stringify(v.data || {}) || "Done.");
  }
  async function go(r) {
    for (var i = 0; i < 30; i++) {
      written = "";
      if (r.stopped) { talk.push({ step: "Stopped by you", end: "bad" }); break; }
      if (r.show) r.show.forEach(function (x) { talk.push(x); });
      if (r.why) { talk.push({ bad: r.why, key: r.key }); break; }
      if (!r.calls || !r.calls.length) { if (!r.show || !r.show.length) talk.push({ bad: "Gemini said nothing." }); break; }
      var back = []; for (var k = 0; k < r.calls.length && !halt; k++) back.push(await wish(r.calls[k]));
      if (halt) { talk.push({ step: "Stopped by you", end: "bad" }); break; }
      P().draw(); r = await P().host("talk.more", { results: back });
      if (halt) { talk.push({ step: "Stopped by you", end: "bad" }); break; }
    }
    if (i === 30) talk.push({ bad: "Gemini took thirty steps and did not finish. Say what it should do next." });
    busy = false; stay(); P().look();
  }
  /* the answer stays on the phone: Core keeps it, and the offline apps have it (core/google) */
  async function stay() {
    var words = [], i = talk.length - 1; while (i >= 0 && talk[i].me == null) { if (talk[i].kind === "text") words.unshift(talk[i].text); i--; }
    if (!words.length || !P().keeps()) return; var last = talk.filter(function (x) { return x.kind === "text"; }).pop(), v = await P().host("keep", { title: asked, text: (asked ? asked + "\n\n" : "") + words.join("\n\n"), from: "Gemini", mine: own || i >= 0 && talk[i].files.length > 0 });
    if (v.kept === true) last.kept = true; P().draw();
  }
  async function send() {
    var t = text.trim(); if (busy || !t && !files.length) return;
    if (!list) await ready(); if (!chosen) { P().say("Google did not name a model. Try again."); return; }
    asked = t; talk.push({ me: t, files: files.map(function (f) { return f.name; }) }); busy = true; halt = false; var f = files.map(function (x) { return x.id; }); text = ""; files = []; P().draw();
    go(await P().host("talk.say", { text: t, files: f, model: chosen, "with": Object.keys(on).filter(function (k) { return on[k] && k !== "mine"; }), mine: on.mine }));
  }
  async function click(has, of) {
    if (has("send")) { send(); return true; }
    if (has("halt")) { halt = true; if (W.GleGooHost.hush) W.GleGooHost.hush(); if (talk.length) P().draw(); return true; }
    if (has("retry")) { talk.pop(); busy = true; halt = false; P().draw(); go(await P().host("talk.more", {})); return true; }
    if (has("aloud")) { var at = Number(of("aloud")), off = aloud === at, x = talk[at]; aloud = off ? -1 : at; P().draw(); var w = await P().host("voice", { text: off || !x ? "" : spoken(x.text) }); if (w.why) { aloud = -1; P().say(w.why); } return true; }
    if (has("use")) { on[of("use")] = !on[of("use")]; P().draw(); return true; }
    if (has("try")) { text = of("try"); P().draw(); return true; }
    if (has("file")) { var v = await P().host("file.pick"); if (v.file) files.push(v.file); P().say(v.why || ""); return true; }
    if (has("lay")) { files = files.filter(function (f) { return f.id !== of("lay"); }); P().host("file.drop", { id: of("lay") }); P().draw(); return true; }
    if (has("fresh")) { if (aloud >= 0) P().host("voice", { text: "" }); aloud = -1; talk = []; opened = {}; own = false; await P().host("talk.new"); P().draw(); return true; }
    if (has("source")) { if (!W.GleGooHost.source(of("source"))) P().say("No browser opened."); return true; }
    if (has("save")) { var s = await P().host("made.save", { id: of("save") }); if (!s.why) W.GleGooHost.show(of("save")); P().say(s.why || "Saved: " + s.saved); return true; }
    return false;
  }
  /* what Gemini has written so far, while it writes: only its own place on the page is drawn anew, so that the field and the keyboard stay */
  W.GleGooLive = function (t) {
    if (!busy || halt) return; written = String(t); var D = W.document, l = D.getElementById("live"), f = D.getElementById("flow"); if (!l) return;
    var low = f && f.scrollHeight - f.scrollTop - f.clientHeight < 80; l.innerHTML = marks(written); if (low) f.scrollTop = f.scrollHeight;
  };
  function typed(t) { if (t.id === "say") { text = t.value; grow(t); return true; } if (t.id === "model") { chosen = t.value; try { W.localStorage.setItem("glegoo.model", chosen); } catch (e) { /* a closed store: chosen for now */ } return true; } return false; }
  try { chosen = W.localStorage.getItem("glegoo.model") || ""; } catch (e) { chosen = ""; }
  W.GleGooAsk = { page: page, drawn: drawn, click: click, typed: typed, ready: ready, marks: marks, spoken: spoken, made: made, busy: function () { return busy; }, models: function () { return list; }, model: function () { return chosen; },
    forget: function () { list = null; talk = []; opened = {}; }, take: function (v) { if (v.file) files.push(v.file); if (v.text) text = v.text; if (v.mine) on.mine = true; } };
})(typeof window === "undefined" ? globalThis : window);
