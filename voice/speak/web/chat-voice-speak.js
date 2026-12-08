/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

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
