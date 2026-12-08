/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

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
