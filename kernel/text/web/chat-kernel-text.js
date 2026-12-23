/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function uid(){ return "c"+Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function esc(s){ return String(s??"").replace(/[&<>"']/g, c=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
/* v23 router: every model has a level (1 tiny … 4 strongest). Each question gets a difficulty;
   the smallest switched-on model that is strong enough answers. A weak answer moves up a level. */
const GREET_RX = /^\s*(hi|hello|hey|yo|hej|bok|ćao|cao|zdravo|pozdrav|thanks|thank you|hvala|ok|okay|good (morning|evening|night)|dobro jutro|dobar dan|laku noć|kako si|how are you|what's up|sup)\b[\s!?.,]*$/i;

function sq(v) { return "'" + String(v).replace(/'/g, "'\\''") + "'"; }
/* words that say nothing about what a text is about */
const STOP = new Set("the and for with that this from what how why who are you your can could would should will about into have has had was were not but all any its our out use using just like make made get got does did done want need please give tell show also than then them they there their here when where which while more most some such very only over under after before again been being one two bila bile bili bilo bio dok gdje jesam jesi jos kada kakav kako kakva kakvo koja koje koji kojima koju malo mnogo nego nisu opet sam samo smo sta ste sto tko vec vrlo zato".split(" "));
/* small talk gets a direct answer: no search, no cards */
/* OPEN_RX: an opening hi / ok / thanks in front of the real message; GREET_RX (the mesh router's) is a whole-message greeting */
const OPEN_RX = /^(?:(?:hi|hello|hey|hiya|yo|ok|okay|so|well|thanks|thank you|thx|bok|hej|ej|hvala)\b[\s,!.:-]*)+/i;
const CHAT_RX = /^(how are you|how'?s it going|what'?s up|good (morning|night|evening|afternoon)|nice|cool|great|lol|kako si|kako ide|[sš]to ima|kaj ima|dobro jutro|dobar dan|laku no[ćc]|super|odli[čc]no)\b/i;
function smallTalk(text) {
  const t = String(text || "").trim(); if (t.length < 8 || GREET_RX.test(t)) return true;
  const rest = t.replace(OPEN_RX, "").trim();
  return rest.length < 4 || (CHAT_RX.test(rest) && rest.length < 40);
}
/* 3.0.00 the language of one message, the same rule as Core's LangText.looksCroatian: Croatian letters, or more Croatian
   words than English ones (at least 2); "i" and "u" count only in lower case, so English "I" is never Croatian */
const HR_WORDS_RX = /(^|[^\p{L}])(je|nije|ili|kako|što|sta|šta|može|moze|treba|kad|kada|samo|još|jos|ako|da|ne|na|za|sa|se|mi|ti|ovo|ono|imam|nemam|hoću|hocu|možeš|mozes|zašto|zasto|gdje|koji|koja|koje|daj|ajde|molim|hvala|kaj|sam|si|smo|ste|su|mogu|želim|zelim)(?=$|[^\p{L}])/giu;
const EN_WORDS_RX = /(^|[^\p{L}])(the|is|are|and|or|what|how|why|can|you|with|this|that|it|of|to|in|for|my|do|does|not|please|thanks|i|i'm|im|a|an|have|has|need|want|get|got|on|at|be|was|will|would|if|but|so|me|your|use|when|where|which|there|just|from|run|work|working|doesn't|don't|can't)(?=$|[^\p{L}'])/giu;
function replyLang(text) {
  const t = String(text || "").replace(/```[\s\S]*?```|`[^`]*`/g, " ");
  if (/[čćšđžČĆŠĐŽ]/.test(t)) return "hr";
  const hr = (t.match(HR_WORDS_RX) || []).length + (t.match(/(^|[^\p{L}])[iu](?=$|[^\p{L}'’])/gu) || []).length, en = (t.match(EN_WORDS_RX) || []).length;
  return hr > en && hr >= 2 ? "hr" : "en";
}
/* Croatian letters fold to their plain form first (č ć → c, š → s, ž → z, đ → d), so "računalo" and "racunalo" are one
   word; before, the letter itself was dropped and split the word in two (engineering/core-audit-completion) */
function fold(t) { var s = String(t || "").toLowerCase(); try { s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { } return s.replace(/đ/g, "d"); }
function toks(t) { return fold(t).replace(/[^a-z0-9+#\- ]+/g, " ").split(/\s+/).filter(function (w) { return w.length > 2 && !STOP.has(w); }).map(function (w) { return w.length > 5 ? w.replace(/(ing|ies|es|s)$/, "") : w; }); }
