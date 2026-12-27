/* Meridian's voice and ears in every app (3.0.00).
   One voice, one engine: Aurora lives in Meridian Core (Auralis: Kokoro, speech recognition and the wake word through
   sherpa-onnx, on the phone). Every app asks Core; nothing runs in Termux, nothing leaves the phone, no port is used.
   The one setting, "speak answers", is kept in Core (voice/prefs), so it is the same in all five apps.
     MeridianVoice.ready()          true when she can speak (her voice is on the phone, in Core)
     MeridianVoice.say(text)        speak (always, when asked directly); Core's answer { ok } or { ok:false, why }; stop()
     MeridianVoice.sayWhy()         a moment after say: why she is not speaking ("" when nothing went wrong)
     MeridianVoice.listen(cb)       first call: she listens (as while holding to talk) until you pause or call again; cb(text, err)
     MeridianVoice.resume()         3.0.15: her ears back on in an app when you had them on (Core's PendingIntent)
     MeridianVoice.why()            3.0.15: why her ears are off, in Core's words ("" when nothing is missing)
     MeridianVoice.speaks() / setSpeaks(on)   speak answers by themselves (Chat's answers, the morning brief) */
(function () {
  "use strict";
  var W = window, listening = false, waiting = false;

  /* plain words to say: no markdown, no code, no links */
  function plain(t) {
    return String(t || "").replace(/```[\s\S]*?```/g, " (code) ").replace(/`([^`]*)`/g, "$1").replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\[\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "a link").replace(/^#+\s*/gm, "").replace(/[*_>|~]/g, "")
      .replace(/^[^\S\n]*[-•][^\S\n]+/gm, "").replace(/\s+/g, " ").trim().slice(0, 1500);
  }
  /* Core's Auralis: on Core's own page MeridianCore directly, in the apps MeridianData (the family's provider) */
  function core(op, args) {
    var j = JSON.stringify(args || {}), r = "";
    try { if (W.MeridianCore && MeridianCore.call) r = MeridianCore.call("aurora", JSON.stringify({ op: op, args: args || {} })); else if (W.MeridianData && MeridianData.auralis) r = MeridianData.auralis(op, j); } catch (e) { r = ""; }
    try { return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }
  var cv = { at: 0, s: null };
  function state() { if (Date.now() - cv.at > 5000) cv = { at: Date.now(), s: core("state") }; return cv.s || {}; }
  function ready() { var s = state(); return !!(s.models && s.models.voice && s.models.voice.ready); }
  /* Core's answer comes back: { ok } or { ok:false, why } (her voice not on the phone, Core not answering: null) */
  function say(text) { var t = plain(text); return t ? core("say", { text: t }) : { ok: false, why: "nothing to say" }; }
  /* after a say: why she is not speaking ("" while she speaks or nothing went wrong). Core speaks on its own thread, so a
     failure there (her voice model, the audio) shows only in her state a moment later */
  function sayWhy() { cv.at = 0; var v = (state() || {}).voice || {}; return v.speaking ? "" : String(v.why || ""); }
  function stop() { core("hush"); }
  function heard() { try { return JSON.parse((W.MeridianData && MeridianData.get("auralis", "heard")) || "null"); } catch (e) { return null; } }

  /* the microphone (the Command deck's, Aurora's, Chat's): a tap starts listening, what you say is taken when you pause
     (Core's speech gate ends the turn) or when you tap again; at most 20 s. 3.0.15: before, only the second tap took the
     sentence: a tap, a sentence and a pause gave nothing, and the button showed no change, so the microphone looked dead.
     Her own voice is stopped first (while she speaks Core takes what it hears for her echo and drops it). Starting from an
     app: Core's PendingIntent when you had listening on (no screen), else Core's invisible start screen (it asks for the
     microphone the first time). Every outcome reaches cb: (text, null) heard; ("", why) not. */
  /* mine: the ears were off before this tap. A tap on the microphone is one sentence, so they go off again with it; what the
     owner started himself (Core, the Voice studio) stays on */
  var mine = false;
  function earsOff(late) {
    if (!mine) return; mine = false; core("stop"); cv.at = 0;
    if (late) setTimeout(function again(n) {   /* Android's question for the microphone may still be open: a yes to it now is not a yes to listening on */
      if (n > 60 || listening || waiting) return;
      cv.at = 0; if (state().on) { core("stop"); cv.at = 0; return; }
      setTimeout(again, 1000, n + 1);
    }, 1000, 0);
  }
  var since = 0, lcb = null, ltimer = 0, lpoll = 0, lmax = 0;
  function emit(st) { try { document.dispatchEvent(new CustomEvent("meridian-voice", { detail: { state: st } })); } catch (e) { } }
  function finish(text, err) {
    clearTimeout(ltimer); clearTimeout(lpoll); clearTimeout(lmax); listening = false; waiting = false; earsOff(false);
    var f = lcb; lcb = null; emit("idle"); if (f) f(text || "", err || null);
  }
  function startEars() {
    cv.at = 0; var s = state();   /* Core's state now (the microphone is a tap: one call to Core is fine) */
    if (s.on) return null;
    cv.at = 0;
    if (W.MeridianCore && MeridianCore.call) { var r = core("start"); return !r || !r.ok ? (r && r.why === "permission" ? "allow the microphone, then tap again" : (r && r.why) || "the microphone did not start") : null; }
    var done = false;
    try { if (s.wanted && W.MeridianData && MeridianData.auralisResume) { var x = JSON.parse(MeridianData.auralisResume() || "null"); done = !!(x && x.act === "START"); } } catch (e) { }
    if (!done) { if (W.MeridianData && MeridianData.auralisListen) MeridianData.auralisListen(); else return "Meridian Core is needed to listen"; }
    return null;
  }
  /* a final sentence Core wrote after you started: taken at once (with push to talk held it is said to her) */
  function poll() {
    if (!listening && !waiting) return;
    var h = heard();
    if (h && h.final && h.at >= since && (h.text || waiting)) { if (listening) core("ptt", { down: false }); return finish(h.addressed ? h.text : "", h.addressed || !waiting ? null : "nothing heard"); }
    if (waiting && Date.now() - since > lmaxAt) return finish("", "nothing heard");
    lpoll = setTimeout(poll, 250);
  }
  var lmaxAt = 0;
  function listen(cb) {
    if (!listening) {
      if (waiting) return "thinking";
      try { core("hush"); } catch (e) { }   /* her voice stops: what you say now is yours, not her echo */
      cv.at = 0; var was = state(); mine = !was.on && !was.wanted;
      var why = startEars();
      if (why) { mine = false; cb("", why); return "idle"; }
      listening = true; since = Date.now(); lcb = cb; lmaxAt = 0;
      /* hold to talk once Core's ears are on (just started, they need a moment; the first time Android asks for the microphone) */
      (function down(n) {
        if (!listening) return;
        var p = core("ptt", { down: true });
        if (p && p.ok) return;
        if (n >= 40) { core("ptt", { down: false }); earsOff(true); return finish("", "Core's ears did not start: open Meridian Core, allow the microphone and tap again"); }
        setTimeout(function () { down(n + 1); }, 250);
      })(0);
      lmax = setTimeout(function () { if (listening) release(); }, 20000);   /* at most 20 s, then as if you tapped */
      lpoll = setTimeout(poll, 250);
      emit("listening");
      return "listening";
    }
    /* the second tap: the sentence ends now; what was said goes to this tap's cb (the first one's is not called twice) */
    if (cb) lcb = cb;
    return release();
  }
  function release() {
    listening = false; waiting = true; clearTimeout(lmax); core("ptt", { down: false });
    lmaxAt = Date.now() - since + 15000;
    clearTimeout(lpoll); poll();
    if (waiting) emit("thinking");
    return waiting ? "thinking" : "idle";   /* the sentence was there already: cb has it, nothing is waiting */
  }
  /* 3.0.15: you had Aurora listening and Android ended it (an update, a restart): her ears come back when a family app is
     in front (Core's PendingIntent; Core itself does it in onResume). Asked at most every 30 s, only of Core's live state. */
  var resumedAt = 0;
  function resume() {
    if (W.MeridianCore || !W.MeridianData || !MeridianData.auralisResume || document.hidden) return null;
    if (Date.now() - resumedAt < 30000) return null; resumedAt = Date.now();
    cv.at = 0; var s = state();
    if (!s || s.on || !s.wanted) return null;
    try { var x = JSON.parse(MeridianData.auralisResume() || "null"); cv.at = 0; return x; } catch (e) { return null; }
  }
  function soon(f) { if (W.requestIdleCallback) requestIdleCallback(f, { timeout: 4000 }); else setTimeout(f, 1500); }
  if (document.readyState === "complete") soon(resume); else W.addEventListener("load", function () { soon(resume); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) soon(resume); });
  /* why her ears are off now, in one sentence (Core's), or "" */
  function why() { var s = state(); return (s && s.why) || ""; }

  function prefs() { try { return JSON.parse((W.MeridianData && MeridianData.get("voice", "prefs")) || "{}") || {}; } catch (e) { return {}; } }
  function speaks() { return !!prefs().speak; }
  function setSpeaks(on) { try { var p = prefs(); p.speak = !!on; MeridianData.put("voice", "prefs", JSON.stringify(p)); } catch (e) { } }

  W.MeridianVoice = { ready: ready, say: say, sayWhy: sayWhy, stop: stop, listen: listen, listening: function () { return listening; }, busy: function () { return listening || waiting; }, speaks: speaks, setSpeaks: setSpeaks, plain: plain,
    resume: resume, why: why };
})();
