/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* the built-in recipe pack (meridian-knowledge.js): its size for the drawer, and the offline library view. "Ask with this
   card" puts the card id in the message, and the id brings that card to the model with the question. */
function packCount() { try { return window.MeridianKnowledge ? window.MeridianKnowledge.stats().total : 0; } catch (e) { return 0; } }
function openPack(q) {
  const K = window.MeridianKnowledge; if (!K || !K.browse) { toast("The recipe pack is not loaded"); return; }
  K.browse({ app: "chat", query: q || "", copy: function (t) { MeridianPhone.clip(t); }, onAsk: function (text) {
    draft = text + "\n"; paint();
    const ta = document.getElementById("draft"); if (ta) { ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {} }
  } });
}
function learnedAll() { try { return window.MeridianLearn ? window.MeridianLearn.all() : []; } catch (e) { return []; } }
