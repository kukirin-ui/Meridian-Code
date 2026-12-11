/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function uid(){ return "c"+Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function esc(s){ return String(s??"").replace(/[&<>"']/g, c=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
/* v23 router: every model has a level (1 tiny … 4 strongest). Each question gets a difficulty;
   the smallest switched-on model that is strong enough answers. A weak answer moves up a level. */
const GREET_RX = /^\s*(hi|hello|hey|yo|hej|bok|ćao|cao|zdravo|pozdrav|thanks|thank you|hvala|ok|okay|good (morning|evening|night)|dobro jutro|dobar dan|laku noć|kako si|how are you|what's up|sup)\b[\s!?.,]*$/i;

function sq(v) { return "'" + String(v).replace(/'/g, "'\\''") + "'"; }
