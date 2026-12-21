/* Aurora's Voice studio (3.0.00): her voice, made the way the Theme Studio makes the look. Opens from Core's Settings and
   from the Command deck in every app (MeridianVoiceStudio.open()). One engine does it all: Aurora's, inside Meridian Core
   (Auralis: Kokoro through sherpa-onnx); nothing leaves the phone, nothing runs in Termux.
     Voice   her voice from shares of Kokoro's voices (Aurora is Aoede 60 % with Isabella 40 %) and her speed; a test
             sentence; Save makes it hers in every app
     Better  A or B: two versions of her, you pick the one you like; the next pair starts from your choice and the steps
             get smaller, so she settles where you like her. The model does not change: her sound does, by your choices
     Words   how she says words: say the word and she finds how you say it (her closest versions, played; you pick, and move
             the stress by ear), or write how it sounds; play, keep, remove */
(function () {
  "use strict";
  var W = window, D = document;
  var esc = function (t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var AURORA = { blend: { af_aoede: 0.6, bf_isabella: 0.4 }, speed: 1 };
  var FEMALE = ["af_aoede", "af_bella", "af_heart", "af_kore", "af_sarah", "af_nicole", "af_nova", "af_sky", "af_alloy", "af_jessica", "af_river",
    "bf_isabella", "bf_emma", "bf_alice", "bf_lily"];
  var MORE = ["am_adam", "am_michael", "am_eric", "am_liam", "am_onyx", "bm_george", "bm_lewis", "bm_daniel", "bm_fable"];
  var NAME = function (k) { var p = k.split("_"); return p[1].charAt(0).toUpperCase() + p[1].slice(1) + (p[0][0] === "b" ? " (British)" : "") + (p[0][1] === "m" ? " · male" : ""); };
  var PRESETS = [["Aurora", AURORA.blend], ["Bella", { af_bella: 1 }], ["Aoede", { af_aoede: 1 }], ["Kore", { af_kore: 1 }], ["Sarah", { af_sarah: 1 }],
    ["Isabella", { bf_isabella: 1 }], ["Lily", { bf_lily: 1 }], ["Kore + Lily", { af_kore: 0.5, bf_lily: 0.5 }], ["Sarah + Nicole", { af_sarah: 0.5, af_nicole: 0.5 }]];
  /* 3.0.10: she greets you by the name you give her (Core data auralis/name, shared with every app), "there" until then */
  /* 3.0.12: Aurora's first meeting, in whichever app opens first: on unless turned off here (Core data aurora/intro) */
  function introOn() { try { return String((W.MeridianData && W.MeridianData.get("aurora", "intro")) || "") !== "off"; } catch (e) { return true; } }
  function myName() { try { return String((W.MeridianData && W.MeridianData.get("auralis", "name")) || "").trim(); } catch (e) { return ""; } }
  function hello() { var n = myName(); return "Hello " + (n || "there") + "."; }
  function line() { return hello() + " I'm Aurora. The fixer passed twenty-four of twenty-five cases, and three new items wait in the Radar."; }
  var S = { tab: "voice", conf: null, draft: null, saved: null, test: null, words: {}, ab: null, round: 0, learn: null, busy: "", el: null };

  function json(t) { try { return JSON.parse(t); } catch (e) { return null; } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function norm(b) { var t = 0, o = {}; Object.keys(b).forEach(function (k) { if (b[k] > 0.02) t += b[k]; }); Object.keys(b).forEach(function (k) { if (b[k] > 0.02) o[k] = Math.round(b[k] / t * 100) / 100; }); return o; }
  /* her voice and words live in Core (auralis/voice, auralis/words); Core's engine speaks them */
  function get(k) { try { return json((W.MeridianData && MeridianData.get("auralis", k)) || "null"); } catch (e) { return null; } }
  function voiceReady() { var m = S.ear && S.ear.models && S.ear.models.voice; return !!(m && m.ready); }
  function play(look, text) {
    var r = ears("preview", { text: text || (S.test == null ? line() : S.test), blend: (look || S.draft || AURORA).blend, speed: (look || S.draft || AURORA).speed || 1 });
    if (r && !r.ok) toast(r.why || "She could not speak.");
  }
  function load() {
    var c = get("voice"); S.saved = c && c.blend ? Object.assign(clone(AURORA), c) : clone(AURORA); if (!S.draft) S.draft = clone(S.saved);
    S.words = get("words") || {};
    try { var r = JSON.parse(W.MeridianData.get("voice", "studio") || "{}"); S.round = r.round || 0; } catch (e) { }
  }
  function coreSync(what, val) {
    try { if (W.MeridianData && MeridianData.put) MeridianData.put("auralis", what, JSON.stringify(val)); } catch (e) { }
    ears("voicechanged");
  }
  function setWord(w, v) { var m = get("words") || {}; if (v) m[w] = v; else delete m[w]; coreSync("words", m); S.words = m; }
  /* the change log: every change to her voice or her words, with what it was before, so any can be undone (kept in Core) */
  function changes() { try { return JSON.parse((W.MeridianData && MeridianData.get("voice", "changes")) || "[]") || []; } catch (e) { return []; } }
  function logChange(kind, what, before, after) {
    var l = changes(); l.push({ at: Date.now(), kind: kind, what: what, before: before === undefined ? null : before, after: after === undefined ? null : after });
    try { MeridianData.put("voice", "changes", JSON.stringify(l.slice(-30))); } catch (e) { }
  }
  function undo(i) {
    var l = changes(), c = l[i]; if (!c) return;
    var done = function () { l.splice(i, 1); try { MeridianData.put("voice", "changes", JSON.stringify(l)); } catch (e) { } toast("Undone: " + c.what); paint(); };
    if (c.kind === "voice") { var back = c.before || clone(AURORA); S.saved = clone(back); S.draft = clone(back); coreSync("voice", { blend: back.blend, speed: back.speed || 1 }); return done(); }
    if (c.kind === "word") { setWord(c.what, c.before); done(); }
  }
  function changesHtml() {
    var l = changes(); if (!l.length) return "";
    return '<p class="vs-sub">Changes</p><div class="vs-led">' + l.map(function (c, i) { return [c, i]; }).reverse().slice(0, 10).map(function (x) {
      var c = x[0], t = new Date(c.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
      var what = c.kind === "voice" ? "her voice: " + Object.keys((c.after || {}).blend || {}).map(NAME).join(" + ") : c.after ? "\u201c" + c.what + "\u201d said " + c.after : "\u201c" + c.what + "\u201d forgotten";
      return '<div><small>' + esc(t) + '</small> ' + esc(what) + ' <button type="button" data-vs-undo="' + x[1] + '">Undo</button></div>';
    }).join("") + '</div>';
  }
  function save(c) {
    logChange("voice", "her voice", S.saved ? clone(S.saved) : null, clone(c)); S.saved = clone(c);
    coreSync("voice", { blend: c.blend, speed: c.speed || 1 }); toast("Saved: this is Aurora now, in every app."); paint();
  }
  function toast(t) { S.msg = t; paint(); clearTimeout(S.mt); S.mt = setTimeout(function () { S.msg = ""; paint(); }, 3500); }

  /* ---- Ears (Auralis, in Core): how Aurora hears you. Core's page changes it; the apps show it. Nothing heard is kept, only measures. */
  var REASON = { TOO_SHORT: "too short", LOW_SNR: "too quiet for the room", CLIPPED: "too loud (distorted)", LOW_VOICED_RATIO: "little voice in it", PITCH_UNSTABLE: "pitch jumped", ECHO_CONTAMINATED: "Aurora was speaking", ROUTE_CHANGED: "the microphone changed" };
  var FEAT = { PITCH_ST: ["Pitch", " st"], PITCH_RANGE_ST: ["Pitch range", " st"], LEVEL_DB: ["Loudness", " dB"], SNR_DB: ["Above the room", " dB"], RATE: ["Pace", " syl/s"], PAUSE_P85_MS: ["Pauses (long)", " ms"], CENTROID_HZ: ["Brightness", " Hz"] };
  function core() { return !!(W.MeridianCore && typeof W.MeridianCore.call === "function"); }
  function ears(op, args) {
    var j = args ? JSON.stringify(args) : "{}";
    try { if (core()) return json(W.MeridianCore.call("aurora", JSON.stringify({ op: op, args: args || {} }))) || { ok: false }; if (W.MeridianData && MeridianData.auralis) return json(MeridianData.auralis(op, j)) || { ok: false, why: "Meridian Core did not answer." }; } catch (e) { }
    return { ok: false, why: "Meridian Core is needed for Aurora's voice." };
  }
  function earsRead() {
    try { S.heard = json(W.MeridianData && W.MeridianData.get("auralis", "heard")); } catch (x) { S.heard = null; }
    if (core()) { S.ear = ears("state"); if (S.tab === "ears" && !S.earsInfo) { var p = ears("profile"), q = ears("proposals"), l = ears("ledger", { last: 20 }); S.earsInfo = { p: p.profile, revs: p.revisions || [], props: q.proposals || [], led: l.ledger || [] }; } }
    else { S.ear = ears("state"); if (!S.ear || S.ear.ok === false) { try { S.ear = json(W.MeridianData && W.MeridianData.get("auralis", "state")); } catch (e) { S.ear = null; } } }
  }
  function earsTick() { if (S.et && S.et.stop) S.et.stop(); S.et = 0; if (S.tab !== "ears" || !S.el || !W.MeridianClock || !W.MeridianClock.every) return; S.et = W.MeridianClock.every(1, function () { if (S.tab !== "ears" || !S.el) { S.et.stop(); return; } earsRead(); paint(); }, { name: "voice.ears" }); }
  function earsBody() {
    var e = S.ear || {}, h = "", I = S.earsInfo;
    h += '<p class="vs-note">' + (e.on ? (e.hearing ? "Hearing you now." : "Listening.") + " Android shows the microphone dot all this time." : "Not listening. The microphone is free.") + '</p>';
    if (core()) h += '<div class="vs-row">' + (e.on ? '<button type="button" class="vs-go2" data-vs-ear="stop">Stop listening</button>' : '<button type="button" class="vs-go2" data-vs-ear="start">Start listening</button>') + '<button type="button" data-vs-ear="learning">' + (e.learning === false ? "Learning: off" : "Learning: on") + '</button></div>';
    if (e.on) {
      var lv = Math.max(0, Math.min(100, ((e.level || -90) + 70) * 1.6)), fl = Math.max(0, Math.min(100, ((e.floor || -90) + 70) * 1.6));
      h += '<div class="vs-meter"><i style="width:' + lv.toFixed(0) + '%"></i><b style="left:' + fl.toFixed(0) + '%"></b></div>';
      /* 3.0.10: the microphone check: what the microphone itself gives, before Core's gain. Speech near the phone is about
         -45 to -20 dB; under -60 dB while you speak, Android gives Core (almost) silence. */
      if (e.micPeak3s != null) {
        var pk = Math.round(e.micPeak3s), wk0 = 0; try { wk0 = Number(W.MeridianData && W.MeridianData.get("auralis", "wake")) || 0; } catch (x) { }
        h += '<p class="vs-sub">Microphone check</p><p class="vs-note small">Speak now. Loudest in the last 3 s: <b>' + pk + ' dB</b>'
          + (e.gainDb > 0.5 ? ' (Core raises it by ' + Math.round(e.gainDb) + ' dB)' : '') + '. '
          + (pk > -50 ? "The microphone hears you." : pk > -65 ? "Quiet: speak closer to the phone." : "Almost silence: another app may hold the microphone (another voice assistant's wake word), or Android keeps Core's microphone quiet.")
          + '<br>Her name: ' + (wk0 && wk0 >= (e.since || 0) ? "last heard " + Math.max(0, Math.round((Date.now() - wk0) / 1000)) + " s ago" : "not heard since listening started") + '.'
          + (S.heard && S.heard.text ? "" : " She has not understood a sentence yet.") + '</p>';
      }
      h += '<p class="vs-note small">Room ' + Math.round(e.floor) + ' dB · you ' + Math.round(e.level) + ' dB · a turn ends after ' + e.endSilenceMs + ' ms of quiet · echo canceller ' + (e.echoCanceller ? "on" : "not on this phone") + '</p>';
    }
    var md = (e.models || {}).ears, er = e.ears || {};
    if (md) {
      h += '<p class="vs-sub">Understanding what you say</p>';
      if (md.busy) h += '<div class="vs-meter"><i style="width:' + Math.round((md.progress || 0) * 100) + '%"></i></div><p class="vs-note small">Downloading, ' + Math.round((md.progress || 0) * 100) + '% of about ' + md.mb + ' MB. Only while Core\'s internet is on.</p>';
      else if (!md.ready) h += '<p class="vs-note small">Core\'s setup brings it by itself (about ' + md.mb + ' MB, once; Settings › Meridian setup). Then it works with the internet off, and nothing you say leaves the phone.</p>'
        + (core() ? '<div class="vs-row"><button type="button" class="vs-go2" data-vs-model="download">Download</button></div>' : "");
      else h += '<p class="vs-note small">' + ({ ready: "On the phone and ready.", loading: "Loading…", failed: "Could not start: " + esc(er.why || "unknown"), missing: "Files missing." }[er.status] || "On the phone. It starts when listening starts.") + '</p>'
        + (core() ? '<div class="vs-row"><button type="button" class="vs-x2" data-vs-model="unmodel">' + (S.unAsk ? "Tap again to remove it" : "Remove it (" + md.mb + " MB)") + '</button></div>' : "");
      if ((e.models || {}).last) h += '<p class="vs-note small">' + esc(e.models.last) + '</p>';
    }
    var mw = (e.models || {}).wake, wk = e.wake || {};
    if (mw) {
      h += '<p class="vs-sub">Her name wakes her</p>';
      if (mw.busy) h += '<div class="vs-meter"><i style="width:' + Math.round((mw.progress || 0) * 100) + '%"></i></div>';
      else if (!mw.ready) h += '<p class="vs-note small">Say "Aurora" and the next sentence is for her. Core\'s setup brings it by itself (about ' + mw.mb + ' MB). Until then, start a sentence with "Aurora", or hold to talk.</p>'
        + (core() ? '<div class="vs-row"><button type="button" class="vs-go2" data-vs-wmodel="download">Download</button></div>' : "");
      else h += '<p class="vs-note small">Only what you say to her runs: a sentence with her name, the one right after her name, or one said while holding the button. Everything else heard is dropped, text and all.</p>'
        + (core() ? '<div class="vs-row"><button type="button" data-vs-wake="on">' + (wk.on === false ? "Wake word: off" : "Wake word: on") + '</button><button type="button" data-vs-wake="high">' + (wk.high ? "Sensitivity: high (may wake by mistake)" : "Sensitivity: normal") + '</button></div>' : "");
    }
    if (e.on) h += '<div class="vs-row"><button type="button" class="vs-go2 vs-ptt" data-vs-ptt="1">Hold to talk</button></div>';
    var mv = (e.models || {}).voice, vs = e.voice || {};
    if (mv) {
      h += '<p class="vs-sub">Her voice in Core</p>';
      if (mv.busy) h += '<div class="vs-meter"><i style="width:' + Math.round((mv.progress || 0) * 100) + '%"></i></div><p class="vs-note small">Downloading, ' + Math.round((mv.progress || 0) * 100) + '% of about ' + mv.mb + ' MB.</p>';
      else if (!mv.ready) h += '<p class="vs-note small">Core\'s setup brings her voice by itself (about ' + mv.mb + ' MB, once; Settings › Meridian setup).</p>'
        + (core() ? '<div class="vs-row"><button type="button" class="vs-go2" data-vs-vmodel="download">Download her voice</button></div>' : "");
      else h += '<p class="vs-note small">' + (vs.speaking ? "Speaking now." : "On the phone: she speaks from Core.") + (vs.why ? " Last problem: " + esc(vs.why) : "") + '</p>'
        + '<div class="vs-row"><button type="button" data-vs-hear="1">Hear her</button>' + (core() ? '<button type="button" data-vs-barge="1">' + (vs.bargeIn === false ? "Speaking over her: ignored" : "Speaking over her: stops her") + '</button><button type="button" class="vs-x2" data-vs-vmodel="unmodel">' + (S.unAskV ? "Tap again to remove" : "Remove (" + mv.mb + " MB)") + '</button>' : "") + '</div>'
        + (e.echoCanceller === false ? '<p class="vs-note small">This phone has no echo canceller for apps, so speaking over her does not stop her.</p>' : "");
    }
    var hd = S.heard;
    if (hd && hd.text) h += '<p class="vs-sub">She heard</p><p class="vs-note">' + (hd.final ? "" : "… ") + esc(hd.text) + '</p>';
    var t = e.lastTurn;
    if (t) h += '<p class="vs-sub">Last thing you said</p><p class="vs-note small">' + (t.ms / 1000).toFixed(1) + ' s · ' + (t.decision === "ACCEPT" ? "learned from" : t.decision === "HOLD" ? "kept aside" : "not used") + (t.reasons && t.reasons.length ? ": " + t.reasons.map(function (r) { return REASON[r] || r; }).join(", ") : "") + '</p>';
    if (!core()) return h + '<p class="vs-note small">Starting, stopping and what she learned are in Meridian Core.</p>';
    if (!I) return h;
    var id = (I.p && I.p.identity) || {}, ks = Object.keys(id);
    h += '<p class="vs-sub">Your voice, as she knows it (revision ' + (I.p ? I.p.revision : 0) + ')</p>';
    h += ks.length ? '<div class="vs-words">' + ks.map(function (k) { var f = FEAT[k] || [k, ""], v = id[k]; return '<div><b>' + esc(f[0]) + '</b><span>' + (Math.round(v.median * 10) / 10) + f[1] + ' · sure ' + Math.round((v.conf || 0) * 100) + '%</span></div>'; }).join("") + '</div>'
      : '<p class="vs-note small">Nothing yet: she learns after three sittings with enough of your voice.</p>';
    if (I.props.length) h += '<p class="vs-sub">She suggests</p>' + I.props.map(function (q) { return '<div class="vs-row"><span class="vs-note small">' + esc(q.why) + '</span><button type="button" class="vs-go2" data-vs-approve="' + esc(q.key) + '" data-vs-val="' + q.value + '">Use ' + esc(q.key === "endSilenceMs" ? q.value + " ms" : q.value + " dB") + '</button></div>'; }).join("");
    if (I.revs.length) h += '<p class="vs-sub">Go back to</p><div class="vs-pre">' + I.revs.slice(-6).reverse().map(function (r) { return '<button type="button" data-vs-rev="' + r + '">Revision ' + r + '</button>'; }).join("") + '</div>';
    h += '<div class="vs-row"><button type="button" class="vs-x2" data-vs-reset="1">' + (S.resetAsk ? "Tap again: forget all she learned" : "Forget all she learned") + '</button></div>';
    if (I.led.length) h += '<p class="vs-sub">What happened</p><div class="vs-led">' + I.led.slice().reverse().map(function (x) { return '<div><small>' + new Date(x.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + '</small> ' + esc(x.type.toLowerCase().replace(/_/g, " ")) + ' · ' + esc(x.detail) + '</div>'; }).join("") + '</div>';
    return h;
  }
  function earsDo(op, args) { var r = ears(op, args); S.earsInfo = null; earsRead(); if (r && !r.ok) toast(r.why === "permission" ? "Allow the microphone, then tap Start again." : (r.why || "That did not work.")); paint(); }

  /* ---- Better: a neighbour of the current voice. Early rounds move far, later rounds close (she settles) */
  var neighbour = function (c) {
    var b = clone(c.blend), step = Math.max(0.06, 0.3 / Math.sqrt(1 + S.round)), keys = Object.keys(b), r = Math.random();
    if (r < 0.45 && keys.length) { var k = keys[Math.floor(Math.random() * keys.length)]; b[k] = Math.max(0, b[k] + (Math.random() < 0.5 ? -1 : 1) * step); }
    else if (r < 0.8 || keys.length < 2) { var n = FEMALE[Math.floor(Math.random() * FEMALE.length)]; b[n] = (b[n] || 0) + step; }
    else { var d = keys[Math.floor(Math.random() * keys.length)]; b[d] = Math.max(0, b[d] - step * 1.5); }
    var o = clone(c); o.blend = norm(b);
    if (Math.random() < 0.3) o.speed = Math.round(Math.max(0.8, Math.min(1.25, (c.speed || 1) + (Math.random() - 0.5) * step)) * 100) / 100;
    return o;
  };
  /* B must really differ from A (one voice alone, scaled, is the same voice): try again, else add a voice */
  var neighbour1 = neighbour;
  neighbour = function (c) {
    for (var i = 0; i < 6; i++) { var o = neighbour1(c); if (JSON.stringify(o.blend) !== JSON.stringify(norm(c.blend)) || o.speed !== c.speed) return o; }
    var o2 = clone(c), n = FEMALE.filter(function (x) { return !(x in o2.blend); })[Math.floor(Math.random() * 5)]; o2.blend[n] = 0.15; o2.blend = norm(o2.blend); return o2;
  };
  function newPair() { S.ab = { a: clone(S.saved || AURORA), b: neighbour(S.saved || AURORA) }; }

  /* ---- Words: the stress on each syllable of a pronunciation */
  var VOW = "ɑæaʌɛeəɪiɔoʊuɜɚᵻɐ";
  function stresses(ph) {
    var bare = ph.replace(/[ˈˌ]/g, ""), out = [], starts = [];
    for (var i = 0; i < bare.length; i++) if (VOW.indexOf(bare[i]) >= 0 && (i === 0 || (VOW + "ː").indexOf(bare[i - 1]) < 0)) starts.push(i);
    starts.slice(0, 4).forEach(function (k) { var on = k; if (on > 0 && (VOW + "ː ").indexOf(bare[on - 1]) < 0) on--; out.push(bare.slice(0, on) + "ˈ" + bare.slice(on)); });
    return out;
  }
  /* how: sounds "/ˈalen/" (from learning), or a spelling "Ah-len" (its words' sounds, from her word list) */
  function keepWord(w, how) {
    w = String(w).trim().toLowerCase(); var before = (get("words") || {})[w] || null, ipa = how;
    if (how.charAt(0) !== "/") { var r = ears("soundsof", { how: how }); if (!r || !r.ok) return toast("Not kept: " + ((r && r.why) || "no sounds found for that")); ipa = "/" + r.ipa + "/"; }
    var k = ears("keep", { word: w, ipa: ipa.replace(/\//g, "") }); if (!k || !k.ok) return toast("Not kept: " + ((k && k.why) || "Core did not answer"));
    S.words = get("words") || {}; if (before !== ipa) logChange("word", w, before, ipa); toast(w + ": kept. She says it this way everywhere."); paint();
  }

  /* ---- the page */
  function mixer() {
    var b = S.draft.blend, rows = Object.keys(b).map(function (k) {
      return '<div class="vs-mix"><select data-vs-voice="' + k + '">' + FEMALE.concat(MORE).map(function (x) { return '<option value="' + x + '"' + (x === k ? " selected" : "") + '>' + esc(NAME(x)) + '</option>'; }).join("") + '</select>'
        + '<input type="range" min="0" max="100" value="' + Math.round(b[k] * 100) + '" data-vs-share="' + k + '" aria-label="Share of ' + esc(NAME(k)) + '"><b>' + Math.round(b[k] * 100) + '%</b>'
        + (Object.keys(b).length > 1 ? '<button type="button" class="vs-x" data-vs-drop="' + k + '" aria-label="Remove">×</button>' : '') + '</div>';
    }).join("");
    return rows + (Object.keys(b).length < 4 ? '<button type="button" class="vs-ghost" data-vs-add="1">+ Add a voice to the mix</button>' : '');
  }
  function slider(k, label, min, max, step, unit, val) {
    return '<label class="vs-sl"><span>' + label + '</span><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" data-vs-set="' + k + '"><b>' + val + unit + '</b></label>';
  }
  function body() {
    var h = "", d = S.draft;
    if (S.tab === "ears") return earsBody();
    if (S.tab === "voice") h += '<p class="vs-sub">Meeting Aurora</p><div class="vs-row"><button type="button" data-vs-intro="1">' + (introOn() ? "First meeting: on" : "First meeting: off") + '</button></div>'
      + '<p class="vs-note small">On: the first time you open a Meridian app, she introduces herself and asks what to call you.</p>';
    if (!voiceReady()) return h + '<p class="vs-note">' + (S.ear ? "Her voice is still coming to the phone (Core fetches it once, on its own). It is ready in a few minutes." : "Aurora's voice is in Meridian Core: install or open Core.") + '</p>';
    if (!d) return h + '<p class="vs-note">Asking Aurora for her voice…</p>';
    if (S.tab === "voice") {
      h += '<p class="vs-sub">Start from</p><div class="vs-pre">' + PRESETS.map(function (p, i) { return '<button type="button" data-vs-pre="' + i + '">' + esc(p[0]) + '</button>'; }).join("") + '</div>';
      h += '<p class="vs-sub">Her voice: a mix of voices</p>' + mixer();
      h += slider("speed", "Speed", 0.7, 1.4, 0.05, "×", d.speed || 1);
      h += '<p class="vs-sub">What she calls you</p><div class="vs-row"><input class="vs-name" placeholder="Your name (she says “there” until you set one)" value="' + esc(myName()) + '"><button type="button" data-vs-name="1">Save</button></div>';
      h += '<p class="vs-sub">Test sentence</p><textarea class="vs-test" rows="3">' + esc(S.test == null ? line() : S.test) + '</textarea>';
      h += '<div class="vs-row"><button type="button" class="vs-go" data-vs-play="1">▶ Play</button><button type="button" class="vs-go2" data-vs-save="1">Save as Aurora</button><button type="button" class="vs-ghost" data-vs-reset="1">Aurora as she was made</button></div>';
    } else if (S.tab === "better") {
      if (!S.ab) newPair();
      h += '<p class="vs-note">Two versions of her. Play both, pick the one you like. The next pair starts from your choice and the changes get smaller, so she settles where you like her' + (S.round ? ' (round ' + (S.round + 1) + ')' : '') + '.</p>';
      h += '<div class="vs-ab"><div><b>A</b><small>as she is</small><button type="button" data-vs-ab-play="a">▶ Play A</button><button type="button" class="vs-go" data-vs-ab-pick="a">A is better</button></div>'
        + '<div><b>B</b><small>a little different</small><button type="button" data-vs-ab-play="b">▶ Play B</button><button type="button" class="vs-go" data-vs-ab-pick="b">B is better</button></div></div>';
      h += '<div class="vs-row"><button type="button" class="vs-ghost" data-vs-ab-new="1">Another B</button></div>';
      h += '<p class="vs-note small">B now: ' + esc(Object.keys(S.ab.b.blend).map(function (k) { return NAME(k) + " " + Math.round(S.ab.b.blend[k] * 100) + "%"; }).join(" · ")) + '</p>';
    } else {
      var L = S.learn;
      h += '<p class="vs-sub">Teach her a word</p><div class="vs-row"><input class="vs-word" placeholder="A word, e.g. Alen" value="' + esc(L ? L.word : S.typed || "") + '">'
        + (S.busy === "rec" ? '<button type="button" class="vs-go rec" data-vs-rec-stop="1">Stop</button>' : '<button type="button" class="vs-go" data-vs-rec="1">' + (S.busy === "learn" ? "Finding how…" : "🎙 Say it") + '</button>') + '</div>'
        + (S.busy === "rec" ? '<p class="vs-note">Say the word now. Stop ends it; after 12 s she stops by herself.</p>' : '');
      h += '<p class="vs-note small">Tap, then say the word once, the way it should sound. She tries every way it could be said and offers the three closest; you pick by ear. The recording is used once and never kept.</p>';
      if (L && L.options) {
        h += '<div class="vs-opts">' + L.options.map(function (o, i) { return '<div class="vs-opt' + (L.pick === i ? " on" : "") + '"><button type="button" data-vs-o-play="' + i + '">▶</button><span>' + esc(o.ipa) + '<small>' + esc(o.how) + '</small></span><button type="button" data-vs-o-pick="' + i + '">This one</button></div>'; }).join("") + '</div>';
        if (L.pick != null) {
          var st = L.options[L.pick].stress || [];
          if (st.length > 1) h += '<p class="vs-sub">The stress</p><div class="vs-pre">' + st.map(function (x, i) { return '<button type="button" data-vs-st="' + i + '">' + (i + 1) + '. syllable ▶</button>'; }).join("") + '</div>';
          h += '<div class="vs-row"><button type="button" class="vs-go2" data-vs-keep="1">Keep: ' + esc(L.ipa || L.options[L.pick].ipa) + '</button></div>';
        }
      }
      h += '<p class="vs-sub">Or write how it sounds</p><div class="vs-row"><input class="vs-how" placeholder="Ah-len"><button type="button" data-vs-how-play="1">▶</button><button type="button" class="vs-go2" data-vs-how-keep="1">Keep</button></div>';
      var ws = Object.keys(S.words);
      h += '<p class="vs-sub">Words she knows (' + ws.length + ')</p>' + (ws.length ? '<div class="vs-words">' + ws.map(function (w) { return '<div><b>' + esc(w) + '</b><span>' + esc(S.words[w]) + '</span><button type="button" data-vs-w-play="' + esc(w) + '">▶</button><button type="button" class="vs-x" data-vs-w-del="' + esc(w) + '">×</button></div>'; }).join("") + '</div>' : '<p class="vs-note small">None of your own yet. Alen, Aurora, Termux and NullCloud she knows already.</p>');
    }
    if (S.tab === "voice" || S.tab === "words") h += changesHtml();
    return h;
  }
  function paint() {
    if (!S.el) return;
    S.el.querySelector(".vs-body").innerHTML = body();
    S.el.querySelectorAll("[data-vs-tab]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-vs-tab") === S.tab); });
    var m = S.el.querySelector(".vs-msg"); m.textContent = S.msg || ""; m.hidden = !S.msg;
  }
  function open() {
    if (S.el) return;
    style();
    var v = D.createElement("div"); v.className = "vs-view"; v.setAttribute("role", "dialog"); v.setAttribute("aria-label", "Voice studio");
    v.innerHTML = '<div class="vs-top"><div><b>Voice studio</b><small>Aurora · made on this phone</small></div><button type="button" class="vs-close">Close</button></div>'
      + '<div class="vs-tabs">' + [["voice", "Voice"], ["better", "Better"], ["words", "Words"], ["ears", "Ears"]].map(function (t) { return '<button type="button" data-vs-tab="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>'
      + '<div class="vs-body"></div><div class="vs-msg" hidden></div>';
    D.body.appendChild(v); S.el = v;
    earsRead(); load(); paint(); earsTick();
    v.addEventListener("click", click); v.addEventListener("input", input); v.addEventListener("change", input);
    /* hold to talk: what you say while holding is for her (Auralis's push to talk) */
    var held = false;
    v.addEventListener("pointerdown", function (e) { if (e.target.closest && e.target.closest("[data-vs-ptt]")) { held = true; ears("ptt", { down: true }); } });
    var up = function () { if (held) { held = false; ears("ptt", { down: false }); } };
    v.addEventListener("pointerup", up); v.addEventListener("pointercancel", up); v.addEventListener("pointerleave", up);
  }
  function close() { if (S.busy === "rec") try { ears("learnstop"); } catch (x) { } clearInterval(S.et); clearInterval(S.lt); S.earsInfo = null; S.resetAsk = false; if (S.el) { S.el.remove(); S.el = null; } S.draft = null; S.ab = null; S.learn = null; S.busy = ""; }
  function click(e) {
    var t = e.target.closest("button"); if (!t) return;
    var a = function (n) { return t.getAttribute(n); };
    if (t.classList.contains("vs-close")) return close();
    if (a("data-vs-tab")) { S.tab = a("data-vs-tab"); S.earsInfo = null; if (S.tab === "ears") earsRead(); paint(); return earsTick(); }
    if (a("data-vs-ear")) { var op = a("data-vs-ear"); return earsDo(op, op === "learning" ? { on: S.ear && S.ear.learning === false } : null); }
    if (a("data-vs-model")) { var mo = a("data-vs-model"); if (mo === "unmodel" && !S.unAsk) { S.unAsk = true; return paint(); } S.unAsk = false; return earsDo(mo, { id: "ears" }); }
    if (a("data-vs-undo") != null) return undo(+a("data-vs-undo"));
    if (a("data-vs-wmodel")) return earsDo("download", { id: "wake" });
    if (a("data-vs-wake")) { var wk = (S.ear && S.ear.wake) || {}; return earsDo("wake", a("data-vs-wake") === "on" ? { on: wk.on === false } : { high: !wk.high }); }
    if (a("data-vs-ptt")) return;
    if (a("data-vs-vmodel")) { var vm = a("data-vs-vmodel"); if (vm === "unmodel" && !S.unAskV) { S.unAskV = true; return paint(); } S.unAskV = false; return earsDo(vm, { id: "voice" }); }
    if (a("data-vs-hear")) { var r = ears("say", { text: hello() + " This is Aurora, speaking from Meridian Core." }); if (r && !r.ok) toast(r.why || "She could not speak."); return; }
    if (a("data-vs-barge")) return earsDo("bargein", { on: !(S.ear && S.ear.voice && S.ear.voice.bargeIn !== false) });
    if (a("data-vs-approve")) return earsDo("approve", { key: a("data-vs-approve"), value: +a("data-vs-val") });
    if (a("data-vs-rev")) return earsDo("rollback", { revision: +a("data-vs-rev") });
    if (a("data-vs-reset")) { if (!S.resetAsk) { S.resetAsk = true; return paint(); } S.resetAsk = false; return earsDo("reset"); }
    if (a("data-vs-pre") != null) { S.draft.blend = clone(PRESETS[+a("data-vs-pre")][1]); paint(); return play(); }
    if (a("data-vs-add")) { var n = FEMALE.filter(function (x) { return !(x in S.draft.blend); })[0]; S.draft.blend[n] = 0.2; S.draft.blend = norm(S.draft.blend); return paint(); }
    if (a("data-vs-drop")) { delete S.draft.blend[a("data-vs-drop")]; S.draft.blend = norm(S.draft.blend); return paint(); }
    if (a("data-vs-play")) return play();
    if (a("data-vs-save")) return save(S.draft);
    if (a("data-vs-reset")) { S.draft = clone(AURORA); paint(); return save(S.draft); }
    if (a("data-vs-ab-play")) return play(S.ab[a("data-vs-ab-play")]);
    if (a("data-vs-ab-new")) { S.ab.b = neighbour(S.ab.a); return paint(); }
    if (a("data-vs-ab-pick")) {
      var won = S.ab[a("data-vs-ab-pick")]; S.round++;
      try { W.MeridianData.put("voice", "studio", JSON.stringify({ round: S.round, at: Date.now() })); } catch (x) { }
      if (a("data-vs-ab-pick") === "b") { S.draft = clone(won); save(won); } else toast("She stays as she is. Next pair.");
      S.ab = { a: clone(won), b: neighbour(won) }; return paint();
    }
    if (a("data-vs-intro")) {
      var on = !introOn();
      try { W.MeridianData.put("aurora", "intro", on ? "on" : "off"); } catch (x) { return toast("Only with Meridian Core installed."); }
      toast(on ? "She introduces herself the first time you open an app." : "No first meeting: she waits until you call her."); return paint();
    }
    if (a("data-vs-name")) {
      var nm = (S.el.querySelector(".vs-name").value || "").trim().slice(0, 40);
      try { W.MeridianData.put("auralis", "name", nm); } catch (x) { return toast("Only with Meridian Core installed."); }
      S.test = null; toast(nm ? "She calls you " + nm + " now, in every app." : "She says “there” again."); return paint();
    }
    if (a("data-vs-rec-stop")) { if (S.lt && S.lt.stop) S.lt.stop(); S.lt = 0; ears("learnstop"); S.busy = ""; S.learn = S.learn && { word: S.learn.word }; return paint(); }   /* the word stays written */
    if (a("data-vs-rec")) {
      var w = (S.el.querySelector(".vs-word").value || "").trim();
      if (!w) return toast("Write the word first.");
      if (S.busy) return;
      if (S.ear && !S.ear.on && core()) { var st0 = ears("start"); if (st0 && !st0.ok) {
        /* 3.0.10: Android asks for the microphone; once you allow it, Say it goes on by itself with the same word */
        if (st0.why === "permission") { S.typed = w; S.afterMic = w; toast("Allow the microphone: then say the word."); return; }
        return toast(st0.why || "The microphone did not start."); } }
      var r0 = ears("learn", { word: w }); if (!r0 || !r0.ok) return toast("Not now: " + ((r0 && r0.why) || "Core did not answer"));
      S.busy = "rec"; S.learn = { word: w.toLowerCase() }; paint();
      var t0 = Date.now(); if (S.lt && S.lt.stop) S.lt.stop();
      S.lt = W.MeridianClock.every(1, function () {
        var L0 = get("learned"), fresh = L0 && L0.word === S.learn.word && L0.at >= t0 - 1000;
        /* 3.0.10: nothing heard in 12 s (before, a "listening" answer waited for ever, with no way out) */
        if ((!fresh || L0.state === "listening") && Date.now() - t0 > 12000) { S.lt.stop(); ears("learnstop"); S.busy = ""; S.learn = { word: S.learn.word }; toast("I did not hear the word. Open Ears and speak: the loudest level should go above -50 dB."); return paint(); }
        if (!fresh) return;
        if (L0.state === "working" && S.busy !== "learn") { S.busy = "learn"; paint(); }
        if (L0.state === "refused" || L0.state === "failed") { S.lt.stop(); S.busy = ""; toast("Not learned: " + L0.why); return paint(); }
        if (L0.state === "done") { S.lt.stop(); S.busy = ""; S.learn = { word: L0.word, options: L0.options, pick: 0, ipa: L0.options[0].ipa }; paint(); }
      }, { name: "voice.learn" });
      return;
    }
    if (a("data-vs-o-play") != null) return ears("learnplay", { id: S.learn.options[+a("data-vs-o-play")].id });
    if (a("data-vs-o-pick") != null) { S.learn.pick = +a("data-vs-o-pick"); var op0 = S.learn.options[S.learn.pick]; S.learn.ipa = op0.ipa; paint(); return ears("learnplay", { id: op0.id }); }
    if (a("data-vs-st") != null) { var sv = S.learn.options[S.learn.pick].stress[+a("data-vs-st")]; S.learn.ipa = sv.ipa; paint(); return ears("learnplay", { id: sv.id }); }
    if (a("data-vs-keep")) return keepWord(S.learn.word, "/" + S.learn.ipa + "/");
    if (a("data-vs-how-play")) { var w2 = S.el.querySelector(".vs-word").value.trim(), how = S.el.querySelector(".vs-how").value.trim(); if (how) play(null, how); return; }
    if (a("data-vs-how-keep")) { var w3 = S.el.querySelector(".vs-word").value.trim(), how2 = S.el.querySelector(".vs-how").value.trim(); if (!w3 || !how2) return toast("Write the word and how it sounds."); return keepWord(w3, how2); }
    if (a("data-vs-w-play")) return play(null, a("data-vs-w-play"));
    if (a("data-vs-w-del")) { var wd = a("data-vs-w-del"); var wb = S.words[wd] || null; setWord(wd, null); logChange("word", wd, wb, null); return paint(); }
  }
  /* back from Android's microphone question: Say it goes on with the word that was typed */
  function afterMic() {
    if (!S.afterMic || !S.el || S.tab !== "words") return;
    var w = S.afterMic; S.afterMic = null;
    setTimeout(function () { if (!S.el) return; var f = S.el.querySelector(".vs-word"), b = S.el.querySelector("[data-vs-rec]"); if (f && b) { f.value = w; b.click(); } }, 350);
  }
  W.addEventListener("focus", afterMic); D.addEventListener("visibilitychange", function () { if (!D.hidden) afterMic(); });
  function input(e) {
    var t = e.target, a = function (n) { return t.getAttribute(n); };
    if (t.classList.contains("vs-test")) { S.test = t.value; return; }
    if (t.classList.contains("vs-word")) { S.typed = t.value; return; }   /* kept through every redraw (the microphone question redraws) */
    if (a("data-vs-share")) { S.draft.blend[a("data-vs-share")] = +t.value / 100; if (e.type === "change") { S.draft.blend = norm(S.draft.blend); paint(); } else t.nextElementSibling.textContent = t.value + "%"; return; }
    if (a("data-vs-set")) { var k = a("data-vs-set"); S.draft[k] = +t.value; t.nextElementSibling.textContent = t.value + "×"; return; }
    if (a("data-vs-voice") && e.type === "change") { var old = a("data-vs-voice"), share = S.draft.blend[old]; delete S.draft.blend[old]; S.draft.blend[t.value] = (S.draft.blend[t.value] || 0) + share; S.draft.blend = norm(S.draft.blend); paint(); }
  }
  function style() {
    if (D.getElementById("vs-css")) return;
    var c = D.createElement("style"); c.id = "vs-css";
    c.textContent = '.vs-view{position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;background:radial-gradient(120% 80% at 80% -10%,rgba(199,125,255,.18),transparent 60%),radial-gradient(90% 70% at 0% 110%,rgba(90,184,255,.14),transparent 60%),#070a12;color:#eef2f7;font:15px/1.45 system-ui,sans-serif;padding:max(14px,env(safe-area-inset-top)) 14px max(14px,env(safe-area-inset-bottom))}'
      + '.vs-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}.vs-top b{display:block;font-size:20px;letter-spacing:-.01em}.vs-top small{opacity:.6}'
      + '.vs-view button{font:inherit;color:inherit;cursor:pointer}.vs-close{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:7px 14px}'
      + '.vs-meter{position:relative;height:10px;border-radius:6px;background:rgba(255,255,255,.07);margin:8px 0;overflow:hidden}.vs-meter i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#7b5cff,#c77dff);transition:width .3s}.vs-meter b{position:absolute;top:0;bottom:0;width:2px;background:#fff8}'
      + '.vs-led{max-height:180px;overflow:auto;font-size:12px;opacity:.85}.vs-led div{padding:3px 0;border-bottom:1px solid rgba(255,255,255,.05)}.vs-x2{color:#ff8a8a;border-color:rgba(255,138,138,.35)!important}'
      + '.vs-tabs{display:flex;gap:6px;margin-bottom:12px}.vs-tabs button{flex:1;padding:9px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);font-weight:600}.vs-tabs button.on{background:rgba(199,125,255,.22);border-color:#c77dff}'
      + '.vs-body{flex:1;overflow:auto;min-height:0;padding-bottom:20px}.vs-sub{margin:14px 2px 6px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;opacity:.55}.vs-note{opacity:.75;margin:6px 2px}.vs-note.small{font-size:12.5px;opacity:.6}'
      + '.vs-pre{display:flex;flex-wrap:wrap;gap:6px}.vs-pre button{padding:7px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05)}'
      + '.vs-mix{display:grid;grid-template-columns:1fr 1.1fr 44px 28px;align-items:center;gap:8px;margin:6px 0}.vs-mix select,.vs-word,.vs-how,.vs-test{background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);border-radius:12px;color:inherit;font:inherit;padding:8px 10px;width:100%;box-sizing:border-box}'
      + '.vs-mix b,.vs-sl b{font:600 12px ui-monospace,monospace;text-align:right;color:#d9b8ff}.vs-x{background:none;border:0;font-size:20px;opacity:.6}'
      + '.vs-sl{display:grid;grid-template-columns:1fr 1.4fr 70px;align-items:center;gap:8px;margin:10px 0}.vs-sl span{opacity:.8;font-size:13.5px}.vs-view input[type=range]{width:100%;accent-color:#c77dff}'
      + '.vs-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;align-items:center}.vs-row input{flex:1;min-width:140px}'
      + '.vs-go,.vs-go2,.vs-ghost,.vs-row>button,.vs-ab button,.vs-opt button,.vs-words button{padding:9px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06)}'
      + '.vs-view .vs-go{background:linear-gradient(135deg,#c77dff,#7c5cff);border:0;font-weight:700;color:#fff}.vs-view .vs-go.rec{background:#ff4d6d;animation:vsrec 1.2s infinite}.vs-view .vs-go2{background:rgba(61,220,151,.16);border-color:rgba(61,220,151,.5);color:#7ff0c0;font-weight:600}.vs-ghost{opacity:.8}'
      + '@keyframes vsrec{50%{box-shadow:0 0 0 8px rgba(255,77,109,.15)}}'
      + '.vs-ab{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}.vs-ab>div{display:grid;gap:8px;padding:14px;border-radius:20px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1)}.vs-ab b{font-size:28px}.vs-ab small{opacity:.6;margin-top:-6px}'
      + '.vs-opts,.vs-words{display:grid;gap:6px}.vs-opt,.vs-words>div{display:grid;grid-template-columns:auto 1fr auto auto;align-items:center;gap:8px;padding:8px 10px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}.vs-opt.on{border-color:#c77dff;background:rgba(199,125,255,.12)}'
      + '.vs-opt span{font:15px/1.3 system-ui}.vs-opt small{display:block;opacity:.55;font-size:11.5px}.vs-words span{opacity:.7;font-size:13px}'
      + '.vs-msg{position:absolute;left:14px;right:14px;bottom:max(16px,env(safe-area-inset-bottom));padding:10px 14px;border-radius:14px;background:rgba(20,24,36,.95);border:1px solid rgba(255,255,255,.12);text-align:center}';
    D.head.appendChild(c);
  }
  /* Core's Settings has the button (#vsopen); its page allows no inline handlers, so the studio listens for it */
  D.addEventListener("click", function (e) { if (e.target && e.target.closest && e.target.closest("#vsopen")) open(); });
  W.MeridianVoiceStudio = { open: open, close: close, stresses: stresses, _state: function () { return S; } };
})();
