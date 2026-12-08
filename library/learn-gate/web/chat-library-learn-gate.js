/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

/* a LEARN_CARD block in a model's answer: saved through meridian-learn.js (close card improved, secrets and copies refused);
   a source counts as evidence only when the app read that page this turn (a search hit seen only as a snippet stays unverified) */
function learnFromReply(reply, ctx, model) {
  const ML = window.MeridianLearn; if (!ML || !ML.fromReply) return null;
  let r = null;
  try { r = ML.fromReply(reply, { app: "chat", model: model, io: LEARN_IO, injected: (ctx && ctx.used) || [], verified: ((ctx && ctx.sources) || []).filter(function (s) { return s && s.read; }).map(function (s) { return s.u; }) }); } catch (e) { return null; }
  const n = ML.note(r); if (n) toast(n);
  return r;
}
