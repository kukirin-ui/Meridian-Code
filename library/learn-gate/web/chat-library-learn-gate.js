/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* a LEARN_CARD block in a model's answer: saved through meridian-learn.js (close card improved, secrets and copies refused);
   a source counts as evidence only when the app read that page this turn (a search hit seen only as a snippet stays unverified) */

/* where learned cards are written: ~/meridian-library/learned through Chat's file bridge */
const LEARN_IO = { makeDir: function (d) { return MeridianPhone.makeDir(d); }, writeFile: function (f, t) { return MeridianPhone.writeFile(f, t); } };
MeridianPage.provide("learn.io", function () { return LEARN_IO; });   /* knowledge.keep writes the card's file through it (library/search) */

function learnFromReply(reply, ctx, model) {
  const ML = window.MeridianLearn; if (!ML || !ML.fromReply) return null;
  let r = null;
  try { r = ML.fromReply(reply, { app: "chat", model: model, io: LEARN_IO, injected: (ctx && ctx.used) || [], verified: ((ctx && ctx.sources) || []).filter(function (s) { return s && s.read; }).map(function (s) { return s.u; }) }); } catch (e) { return null; }
  const n = ML.note(r); if (n) toast(n);
  return r;
}
