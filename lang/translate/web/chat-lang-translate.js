/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function uiLang() { return "en"; }
function replyLang(text) {
  const t = String(text || "").replace(/```[\s\S]*?```|`[^`]*`/g, " ");
  if (/[čćšđžČĆŠĐŽ]/.test(t)) return "hr";
  const hr = (t.match(HR_WORDS_RX) || []).length + (t.match(/(^|[^\p{L}])[iu](?=$|[^\p{L}'’])/gu) || []).length, en = (t.match(EN_WORDS_RX) || []).length;
  return hr > en && hr >= 2 ? "hr" : "en";
}
function dictWord(text) {
  const t = String(text || "");
  const m = t.match(/\b(?:define|definition of|meaning of|what(?:'s| is) the meaning of|synonyms? (?:for|of)|antonyms? (?:for|of)|how (?:do you|to) spell|another word for|what does)\s+(?:the word\s+)?["'“]?([A-Za-z][A-Za-z'-]{1,30})["'”]?/i);
  return m ? m[1].toLowerCase() : "";
}
function dictLookup(word) {
  if (!X.dict || !word) return Promise.resolve(null);
  return termuxRun("command -v python3 >/dev/null 2>&1 || { echo NODICT; exit 0; }\nmkdir -p $HOME/.meridian\ncat > $HOME/.meridian/dict.py <<'MERIDIAN_PY'\n" + DICT_PY + "\nMERIDIAN_PY\npython3 $HOME/.meridian/dict.py " + sq(word), 120).then(function (r) {
    const o = String(r.out || ""); if (/NODICT/.test(o)) { X.dict = false; saveX(); return null; }
    if (/NOWORD/.test(o)) return { word: word, senses: [] };
    const w = (o.match(/WORD\|(.+)/) || [])[1] || word;
    const senses = o.split("\n").filter(function (l) { return l.indexOf("SENSE|") === 0; }).map(function (l) { const p = l.split("|"); return { pos: { n: "noun", v: "verb", a: "adjective", s: "adjective", r: "adverb" }[p[1]] || p[1], def: p[2], ex: p[3], syn: p[4] }; });
    return { word: w, senses: senses };
  });
}
function dictText(d) {
  if (!d) return "";
  if (!d.senses.length) return "Dictionary entry (Open English WordNet, offline): \"" + d.word + "\" is not in the dictionary. Say so, and check the spelling.";
  return "Dictionary entry (Open English WordNet, offline) for \"" + d.word + "\":\n" + d.senses.map(function (s, i) { return (i + 1) + ". (" + s.pos + ") " + s.def + (s.ex ? " Example: \"" + s.ex + "\"" : "") + (s.syn ? " Synonyms: " + s.syn : ""); }).join("\n");
}
