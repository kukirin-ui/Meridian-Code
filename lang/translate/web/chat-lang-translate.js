/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- offline English dictionary (Open English WordNet through the Python package "wn" in Termux) ---------- */
const DICT_PY = [
  'import sys', 'try:', '    import wn', 'except Exception:', '    print("NODICT"); sys.exit(0)', 'w = sys.argv[1].strip().lower()', 'ws = None',
  'for lex in ("oewn:2024", "oewn:2023", "oewn"):', '    try:', '        ws = wn.Wordnet(lex); break', '    except Exception:', '        pass',
  'if ws is None:', '    print("NODICT"); sys.exit(0)',
  'cands = [w]', 'for suf, rep in (("ies", "y"), ("es", ""), ("s", ""), ("ing", ""), ("ing", "e"), ("ed", ""), ("ed", "e"), ("er", ""), ("est", "")):',
  '    if w.endswith(suf) and len(w) > len(suf) + 2: cands.append(w[: -len(suf)] + rep)',
  'seen = 0', 'for c in cands:', '    ss = ws.synsets(c)', '    if not ss: continue', '    print("WORD|" + c)',
  '    for s in ss[:6]:', '        lem = [x for x in s.lemmas() if x.lower() != c][:5]', '        ex = (s.examples() or [""])[0]',
  '        print("SENSE|" + s.pos + "|" + (s.definition() or "") + "|" + ex + "|" + ", ".join(lem))', '        seen += 1', '    break',
  'if not seen: print("NOWORD")'
].join("\n");

function dictWord(text) {
  const t = String(text || "");
  const m = t.match(/\b(?:define|definition of|meaning of|what(?:'s| is) the meaning of|synonyms? (?:for|of)|antonyms? (?:for|of)|how (?:do you|to) spell|another word for|what does)\s+(?:the word\s+)?["'“]?([A-Za-z][A-Za-z'-]{1,30})["'”]?/i);
  return m ? m[1].toLowerCase() : "";
}
function dictLookup(word) {
  if (!X.dict || !word) return Promise.resolve(null);
  return MeridianEngines.script("command -v python3 >/dev/null 2>&1 || { echo NODICT; exit 0; }\nmkdir -p $HOME/.meridian\ncat > $HOME/.meridian/dict.py <<'MERIDIAN_PY'\n" + DICT_PY + "\nMERIDIAN_PY\npython3 $HOME/.meridian/dict.py " + sq(word), 60, { from: "knowledge" }).then(function (r) {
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
MeridianPage.provide("knowledge.dictionary", function () { return function (text) { const w = X.dict ? dictWord(text) : ""; return w ? dictLookup(w).then(dictText) : Promise.resolve(""); }; });
