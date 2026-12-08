/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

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
