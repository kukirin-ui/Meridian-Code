/* GLEGOO_MAKE  glegoo-make.js: something new from Google: a picture, speech, music, a film, or a long piece of research.
   Which of them Google gives free of charge and which it charges for is said before the owner taps; Google's price list is one tap away. */
(function (W) {
  "use strict";
  var P = function () { return W.GleGooPage; }, kind = "picture", words = {}, files = [], how = { shape: "1:1", voice: "Kore", style: "" }, busy = "", got = {}, study = null, timer = 0;
  var KINDS = [["picture", "Picture"], ["speech", "Speech"], ["music", "Music"], ["film", "Film"], ["research", "Research"]];
  var SAY = { picture: ["What should the picture show?", "Paid at Google, a few cents each.", "Make the picture"], speech: ["What should be read out? Croatian works too.", "Google gives this free of charge, up to a limit.", "Read it out"],
    music: ["What should the song sound like?", "Paid at Google, some cents a song.", "Make the song"], film: ["What should happen in the film?", "Paid at Google, and the dearest of these. It takes minutes.", "Make the film"],
    research: ["What should Gemini find out? It reads many pages and writes a report with its sources.", "Paid at Google by how much it reads. It takes minutes, and you may leave the app.", "Start the research"] };
  var VOICES = ["Kore", "Puck", "Zephyr", "Fenrir", "Aoede", "Sulafat"], SHAPES = { picture: [["1:1", "Square"], ["9:16", "Tall"], ["16:9", "Wide"]], film: [["9:16", "Tall"], ["16:9", "Wide"]] };
  function esc(t) { return P().esc(t); }
  function page(S) {
    var g = P().service("gemini") || {}, s = SAY[kind], h = '<section><div class="pick five" role="group" aria-label="What to make">' + KINDS.map(function (k) { return '<button data-kindof="' + k[0] + '" aria-pressed="' + (k[0] === kind) + '">' + k[1] + "</button>"; }).join("") + "</div>";
    if (g.rule === "off") return h + '<p class="note">Gemini is off in Core. Switch it on there, under Apps, GleGoo.</p></section>';
    var r = kind === "research" ? study && study.show ? study : study && study.why ? study : null : got[kind];
    if (kind === "research" && study && !r) return h + '<h2>' + esc(study.words) + '</h2><div class="step"><i class="dot wait go"></i><span>Google is reading. Started ' + esc(study.at) + '.</span></div><p class="soft">You may leave the app; the report waits for you here.</p><button class="b" data-studydrop>Forget it</button></section>';
    if (r) {
      h += r.why ? '<p class="note bad">' + esc(r.why) + "</p>" + (/payment|billing/i.test(r.why) ? '<button class="b" data-open="pay">Payment at Google</button>' : "") : '<div class="fill it">' + r.show.map(function (x) { return x.kind === "made" ? W.GleGooAsk.made(x) : x.kind === "text" ? W.GleGooAsk.marks(x.text) + (x.from && x.from.length ? '<div class="from">' + x.from.map(function (f) { return '<button data-source="' + esc(f.url) + '">' + esc(f.title || "source") + "</button>"; }).join("") + "</div>" : "") : ""; }).join("") + "</div>";
      return h + '<button class="b pri wide" data-anew>Make another</button></section>';
    }
    h += '<label style="flex:1;grid-template-rows:auto 1fr"><span>' + s[0] + '</span><textarea class="code text" id="words">' + esc(words[kind] || "") + "</textarea></label>";
    if (SHAPES[kind]) h += '<div class="pick" role="group" aria-label="Shape">' + SHAPES[kind].map(function (x) { return '<button data-shape="' + x[0] + '" aria-pressed="' + (x[0] === how.shape) + '">' + x[1] + "</button>"; }).join("") + "</div>";
    if (kind === "speech") h += '<div class="two"><label><span>Voice</span><select id="voice">' + VOICES.map(function (v) { return "<option" + (v === how.voice ? " selected" : "") + ">" + v + "</option>"; }).join("") + '</select></label><label><span>How</span><input id="style" value="' + esc(how.style) + '" placeholder="calm, warm" autocomplete="off"></label></div>';
    if (kind === "picture" || kind === "film") h += files.length ? '<div class="from">' + files.map(function (f) { return '<button data-away="' + esc(f.id) + '">' + esc(f.name) + " ✕</button>"; }).join("") + "</div>" : '<button class="b" data-from>' + (kind === "picture" ? "Change a picture of mine" : "Begin with a picture of mine") + "</button>";
    h += '<p class="soft small">' + s[1] + "</p>";
    if (!S.key) return h + '<button class="b pri wide" data-go="account">Connect Gemini</button></section>';
    return h + '<button class="b pri wide" data-create' + (busy || !S.online ? " disabled" : "") + ">" + (busy === kind ? "Google is at it" : busy ? "One thing at a time" : s[2]) + "</button></section>";
  }
  function keep() { try { if (study && study.id && !study.show && !study.why) W.localStorage.setItem("glegoo.study", JSON.stringify({ id: study.id, words: study.words, at: study.at })); else W.localStorage.removeItem("glegoo.study"); } catch (e) { /* a closed store: the research is known while the page lives */ } }
  async function look() {
    if (!study || !study.id || study.show || study.why) return;
    var v = await P().host("research.look", { id: study.id });
    if (!study || v.why && /could not be reached|Try later/.test(v.why)) { timer = W.setTimeout(look, 30000); return; }
    if (v.why) study.why = v.why; else if (v.status === "completed") { study.show = v.show; var rep = (v.show || []).filter(function (x) { return x.kind === "text"; }).map(function (x) { return x.text; }).join("\n\n"); if (rep && P().keeps()) P().host("keep", { title: study.words, text: rep, from: "Research", mine: false }); } else { timer = W.setTimeout(look, 15000); return; }
    keep(); P().draw();
  }
  async function create() {
    var k = kind, t = (words[k] || "").trim(), v; if (!t || busy) { if (!t) P().say("Write something first."); return; }
    busy = k; P().say("");
    if (k === "research") { v = await P().host("research", { text: t }); study = { id: v.id, words: t.length > 120 ? t.slice(0, 120) + "…" : t, at: new Date().toTimeString().slice(0, 5), why: v.why || (v.id ? "" : "Google gave the research no number.") }; if (!study.why) delete study.why; busy = ""; keep(); P().draw(); W.clearTimeout(timer); timer = W.setTimeout(look, 15000); return; }
    await W.GleGooAsk.ready(); var l = W.GleGooAsk.models(), m = l && l.first[k];
    v = m ? await P().host("make", { kind: k, model: m, text: t, files: files.map(function (f) { return f.id; }), how: how }) : { why: "Google offers your key no model for this." };
    if (!v.why && !(v.show || []).some(function (x) { return x.kind === "made"; })) v = { why: (v.show && v.show[0] && v.show[0].text) || "Google made nothing this time." };
    got[k] = v; busy = ""; files = []; P().look();
  }
  async function click(has, of) {
    if (has("kindof")) { kind = of("kindof"); if (kind === "film" && how.shape === "1:1") how.shape = "9:16"; P().say(""); return true; }
    if (has("shape")) { how.shape = of("shape"); P().draw(); return true; }
    if (has("create")) { create(); return true; }
    if (has("anew")) { if (kind === "research") { study = null; keep(); } else delete got[kind]; P().draw(); return true; }
    if (has("studydrop")) { study = null; keep(); W.clearTimeout(timer); P().draw(); return true; }
    if (has("from")) { var v = await P().host("file.pick"); if (v.file) files = [v.file]; P().say(v.why || ""); return true; }
    if (has("away")) { files = []; P().draw(); return true; }
    return false;
  }
  function typed(t) { if (t.id === "words") words[kind] = t.value; else if (t.id === "voice") how.voice = t.value; else if (t.id === "style") how.style = t.value; else return false; return true; }
  try { study = JSON.parse(W.localStorage.getItem("glegoo.study") || "null"); } catch (e) { study = null; }
  if (study) timer = W.setTimeout(look, 3000);
  W.GleGooMake = { page: page, click: click, typed: typed };
})(typeof window === "undefined" ? globalThis : window);
