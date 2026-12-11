/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 3.0.00: a question from any app's Deck ("Ask Chat"): asked here, in a new turn of the open chat, through Chat's own
   system (Router, Context Engine, cards, the model); left waiting while Chat is busy */
/* 3.0.00: Meridian's voice (shared/web/meridian-voice.js). With "Speak answers" on, an answer is read once it is
   finished (nothing streaming, Chat not busy). Only answers that come after this page opened, each once; status lines
   (in italics, like "Parallel · writing and testing it…") are not read. */
let spokeAt = Date.now();

function speakAnswers() {
  try {
    if (!window.MeridianVoice || live || busy || !MeridianVoice.ready() || !MeridianVoice.speaks()) return;
    const c = curChat(); if (!c || !c.messages || !c.messages.length) return;
    const m = c.messages[c.messages.length - 1];
    if (!m || m.role !== "assistant" || !(m.ts > spokeAt)) return;
    spokeAt = m.ts;
    const t = String(m.content || "");
    if (/^_[^_]+_\s*$/.test(t.trim())) return;
    MeridianVoice.say(t);
  } catch (e) { }
}
