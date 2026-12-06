// found: clean-meridian@26d29d4 apps/chat/web/model-cards.js, whole file (lines 1-22)
/* Meridian Chat 3.0.00: what each model family's makers recommend, kept out of chat.js (which names no model). One entry per
   family, matched on the model's file or name; a family that is not listed gets nothing and llama-server's defaults run.
   Sampling per request (llama-server /v1/chat/completions: temperature, top_p, top_k, min_p, presence_penalty):
     Qwen3 / Qwen3.5 (model cards, "Best Practices"): non-thinking general tasks temperature 0.7, top_p 0.8, top_k 20, min_p 0,
     presence_penalty 1.5 (small Qwens repeat themselves without it); thinking for code temperature 0.6, top_p 0.95, top_k 20,
     min_p 0, presence_penalty 0.
   MeridianModelCards.sampling(fileOrName, think) -> {} or the values. */
(function (W) {
  "use strict";
  var CARDS = [
    { match: /qwen[\s_.-]*3/i,
      plain: { temperature: 0.7, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5 },
      think: { temperature: 0.6, top_p: 0.95, top_k: 20, min_p: 0, presence_penalty: 0 } }
  ];
  function sampling(id, think) {
    var s = String(id || "");
    for (var i = 0; i < CARDS.length; i++) if (CARDS[i].match.test(s)) return Object.assign({}, think ? CARDS[i].think : CARDS[i].plain);
    return {};
  }
  W.MeridianModelCards = { sampling: sampling };
})(window);
