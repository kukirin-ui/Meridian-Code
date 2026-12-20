/* Chat's Self-Test checks (CLAUDE2-TASKS-8), through MeridianQA (front/shell meridian-qa.js). They ask the local model
   through Chat's own local path (coreAnswerOnce to 8080, Core picks and wakes the server), never an online seat, and they
   write nothing into the owner's chats.
   - chat.ask   ARG is "question|answer pattern" (the first | splits them; the pattern may hold more): the answer must match.
   - library.find  the Library's search (pickSkills over the built-in cards) finds a known card by its words, and the same
                   words typed with Croatian letters find it too (fold: č ć -> c, š -> s, ž -> z, đ -> d). */
(function (W) {
  "use strict";
  var Q = W.MeridianQA;
  if (!Q) return;

  Q.add("chat.ask", function (arg) {
    var i = String(arg || "").indexOf("|"), q = i > 0 ? arg.slice(0, i) : String(arg || ""), want = i > 0 ? arg.slice(i + 1) : "";
    if (typeof W.coreAnswerOnce !== "function") return { ok: false, said: "Chat's local answer path is not in this page" };
    var req = { baseUrl: "http://127.0.0.1:8080/v1", model: "local", noBackup: true, noThink: true,
      messages: [{ role: "system", content: "Answer in as few words as possible." }, { role: "user", content: q }] };
    var t0 = Date.now();
    return Promise.resolve(W.coreAnswerOnce(req, { name: "Self-Test" }, {}, null)).then(function (r) {
      var text = String(r && (r.text || r.content || r.reply) || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(), s = Math.round((Date.now() - t0) / 100) / 10;
      if (!r || !r.ok) {
        var why = String(r && (r.message || r.error) || "no answer");
        return /no model|missing|not installed|does not fit|no chat model/i.test(why) ? { blocked: true, said: why.slice(0, 200) + ". To unblock: add a chat model for 8080 in Core › Models." } : { ok: false, said: why.slice(0, 300) };
      }
      var good = want ? new RegExp(want, "i").test(text) : !!text;
      return { ok: good, said: "\"" + q + "\" answered \"" + text.slice(0, 120) + "\" in " + s + " s" + (good ? "" : ", which does not match " + want) };
    });
  }, { maxMs: 170000 });

  Q.add("library.find", function (arg) {
    if (typeof W.pickSkills !== "function" || !W.SKILL_CARDS) return { ok: false, said: "the Library's search or its built-in cards are not in this page" };
    var p = String(arg || "").split("|"), words = p[0], id = p[1], cro = p[2] || words;
    var a = W.pickSkills(words, 3), b = W.pickSkills(cro, 3);
    var title = W.SKILL_CARDS[id] ? W.SKILL_CARDS[id].title : "?";
    if (a.indexOf(id) < 0) return { ok: false, said: "\"" + words + "\" did not find " + id + " (" + title + "); it found " + (a.join(", ") || "nothing") };
    if (b.indexOf(id) < 0) return { ok: false, said: "the Croatian spelling \"" + cro + "\" did not find " + id + "; it found " + (b.join(", ") || "nothing") };
    return { ok: true, said: "\"" + words + "\" and \"" + cro + "\" both find " + id + " (" + title + ")" };
  });
})(window);
