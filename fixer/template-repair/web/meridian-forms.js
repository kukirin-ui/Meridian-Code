/* MERIDIAN_FORMS  meridian-forms.js: faults that are seen from the form of the whole program, not from one line and not from the
   error text. One place fills a value and another place reads it: a queue nobody empties, one list put under every key, a file
   closed before its last use, a name given twice. Each rule says what has to stand in the program and what must not, and
   changes at most three lines. Like every candidate, a change counts only when the program then runs and prints what it should.
     find    the form, over the whole file; its groups are {1} {2} .., all of it is {0}
     error   the error's text must match; its groups are {s1} ..
     has, no what the file must have, must not have ({1} is the group's text)      after, before: the same, behind or in front of it
     other   a second form ({o1} ..), each place of it one try; differ: two groups that must not be the same; once: stands once
     equal   two groups that must be the same; loose: seen often in right programs too, so it is tried in turn with the patterns, not before them
     at, to  the place inside the file that changes (without at: the found form itself) and what stands there then ({a1} ..);
             inside: at is looked for in the found form only, and every place of it changes (all)
   MeridianRepair.forms(ctx) -> candidates. ctx as for first aid. Tried before it: there are few of them. */
(function (W) {
  "use strict";
  var R = W.MeridianRepair; if (!R || !R._kit) return;
  var K = R._kit, JS = "javascript typescript", CC = "c cpp", CURLY = "c cpp java javascript typescript go rust";

  var FORMS = [
    /* ---------- something closed before its last use ---------- */
    { id: "closed-early", l: "python", d: "`{2}` is closed before it is used for the last time", error: /closed/, find: /^([ \t]*)(\w+)\.close\(\)[ \t]*\n/, after: "\\b{2}\\b", to: "" },
    { id: "closed-early", l: "java " + JS, d: "`{2}` is closed before it is read", error: /closed|after end/i, find: /^([ \t]*)(\w+)\.(?:close|end)\(\);[ \t]*\n/, after: "\\b{2}\\.\\w+\\(", to: "" },
    { id: "closed-early", l: "ruby", d: "`{2}` is closed before it is used for the last time", error: /closed|not opened/, find: /^([ \t]*)(\w+)\.close[ \t]*\n/, after: "\\b{2}\\b", to: "" },
    { id: "closed-early", l: "go", d: "`{2}` is closed before it is read", error: /already closed|closed file/, find: /^([ \t]*)(\w+)\.Close\(\)[ \t]*\n/, after: "\\b{2}\\b", to: "{1}defer {2}.Close()\n" },
    /* ---------- a queue whose first entry is read and never taken out ---------- */
    { id: "never-taken-out", l: "python", d: "`{2}` is worked through and nothing is taken out of it", find: /((?:\b\w+\.)*)\b(\w+)\[0\]/, has: "\\bwhile\\b", no: "\\b{2}\\.(?:pop|popleft|remove|clear)\\b|\\bdel\\s+(?:\\w+\\.)*{2}\\b|\\b{2}\\s*=\\s*(?:\\w+\\.)*{2}\\[", to: "{1}{2}.pop(0)" },
    { id: "never-taken-out", l: JS, d: "`{2}` is worked through and nothing is taken out of it", find: /((?:\b\w+\.)*)\b(\w+)\[0\](!?)/, has: "\\bwhile\\b", no: "\\b{2}\\.(?:shift|pop|splice)\\b|\\b{2}\\s*=\\s*(?:\\w+\\.)*{2}\\.slice", to: "{1}{2}.shift(){3}" },
    { id: "never-taken-out", l: "java", d: "`{2}` is worked through and nothing is taken out of it", find: /((?:\b\w+\.)*)\b(\w+)\.get\(0\)/, has: "\\bwhile\\b", no: "\\b{2}\\.(?:remove|clear|poll|pop)\\w*\\(", to: "{1}{2}.remove(0)" },
    { id: "never-taken-out", l: "ruby", d: "`{2}` is worked through and nothing is taken out of it", find: /(@?)\b(\w+)(?:\[0\]|\.first\b)/, has: "\\b(?:while|until)\\b", no: "\\b{2}\\.(?:shift|pop|delete_at|clear)\\b", to: "{1}{2}.shift" },
    { id: "never-taken-out", l: "bash", d: "the first line of {2} is read and never taken out", find: /^([^\n#]*\bhead -n ?1 ("[^"\n]+")[^\n]*)$/, has: "\\bwhile \\[\\[? -s", no: "sed -i|tail -n \\+2", to: "{1}; sed -i '1d' {2}" },
    /* ---------- one list where each needs its own ---------- */
    { id: "one-for-all", l: "python", d: "every row is the same list", find: /\[(\[[^\[\]\n]*\](?:\s*\*\s*\w+)?)\]\s*\*\s*(\w+|\([^()\n]*\))/, to: "[{1} for _ in range({2})]" },
    { id: "one-for-all", l: JS, d: "every place holds the same object", find: /\b(?:new )?Array(?:<[^()\n]*>)?\(([^()\n]+)\)\.fill\((\[[^\[\]\n]*\]|new Array(?:<[^()\n]*>)?\([^()\n]*\)(?:\.fill\([^()\n]*\))?|new \w+(?:<[^()\n]*>)?\([^()\n]*\))\)/, to: "Array.from({ length: {1} }, () => {2})" },
    { id: "one-for-all", l: JS, d: "every place holds the same object", find: /\b(?:new )?Array(?:<[^()\n]*>)?\(([^()\n]+)\)\.fill\((\{[^{}\n]*\})\)/, to: "Array.from({ length: {1} }, () => ({2}))" },
    { id: "one-for-all", l: "ruby", d: "every place holds the same object", find: /\bArray\.new\(([^,()\n]+),\s*(\[[^\[\]\n]*\]|\{\}|""|Array\.new\([^()\n]*\)|Hash\.new(?:\([^()\n]*\))?|String\.new)\)/, to: "Array.new({1}) { {2} }" },
    { id: "one-for-all", l: JS, d: "`{1}` is put under every key: each key needs its own", find: /^[ \t]*(?:const|let|var)\s+(\w+)(?::[^=\n]+)?\s*=\s*\[\];?/, at: "(\\.set\\([^,\\n]+,\\s*|=\\s*){1}(\\s*[);])", to: "{a1}[]{a2}" },
    { id: "one-for-all", l: "python", d: "`{1}` is put under every key: each key needs its own", find: /^[ \t]*(\w+)(?::[^=\n]+)?\s*=\s*\[\][ \t]*$/, at: "(\\]\\s*=\\s*){1}(?=[ \\t]*$)", to: "{a1}[]" },
    { id: "one-for-all", l: "java", d: "`{1}` is put under every key: each key needs its own", find: /\bList<[^=;\n]*>\s+(\w+)\s*=\s*new ArrayList<[^>\n]*>\(\);/, at: "(=\\s*|\\.put\\([^,\\n]+,\\s*){1}(\\s*[;)])", to: "{a1}new ArrayList<>(){a2}" },
    /* ---------- the caller's own list is changed ---------- */
    { id: "callers-list", l: JS, d: "sorting changes the caller's `{1}`", find: /=\s*(\w+)\.(sort|reverse)\(/, has: "[(,]\\s*(?:readonly )?{1}\\s*[:,)]", to: "= {1}.slice().{2}(" },
    { id: "callers-list", l: "ruby", d: "`{2}` is the caller's own", find: /^([ \t]*\w+\s*=\s*)(\w+)[ \t]*$/, has: "def [^\\n]*[(, ]{2}\\b", to: "{1}{2}.dup" },
    { id: "callers-list", l: "python", d: "`{2}` is the caller's own", find: /^([ \t]+\w+\s*=\s*)(\w+)[ \t]*$/, has: "def [^\\n]*[(, ]{2}\\s*[:,)=]", no: "^{1}{2}\\.", to: ["{1}{2}.copy()"] },
    { id: "callers-list", l: "go", d: "the filter writes over the caller's `{2}`", find: /\b(\w+) := (\w+)\[:0\]/, other: "\\b{2}\\s+\\[\\]([\\w.*]+)", to: "{1} := make([]{o1}, 0, len({2}))" },
    { id: "callers-list", l: JS, d: "the copy shares its `{o1}` with the original", find: /((?:const|let) (\w+)(?::[^=\n]+)?\s*=\s*)\{ ?\.\.\.(\w+)((?:,[^{}\n]*)?) ?\}/, other: "\\b{2}\\.(\\w+)\\.(?:push|pop|splice|shift|unshift|sort|reverse)\\(", to: "{1}{ ...{3}{4}, {o1}: [...{3}.{o1}] }" },
    { id: "callers-list", l: JS, d: "the copy shares its `{o1}` with the original", find: /((?:const|let) (\w+)(?::[^=\n]+)?\s*=\s*)Object\.assign\(\{\}, (\w+)\)/, other: "\\b{2}\\.(\\w+)\\.(?:push|pop|splice|shift|unshift|sort|reverse)\\(", to: "{1}{ ...{3}, {o1}: [...{3}.{o1}] }" },
    /* ---------- a second variable with the name of the first ---------- */
    { id: "made-again", l: "go", d: "`{2} :=` makes a second `{2}`; the first one never changes", find: /^([ \t]+)(\w+) := ([^\n]*)$/, before: "^[ \\t]*(?:var {2}\\b|{2} :?= )", to: "{1}{2} = {3}" },
    { id: "made-again", l: CC + " java", d: "the loop makes a second `{2}`; the first one never changes", find: /^([ \t]+)(?:unsigned |signed )?(?:int|long|long long|double|float|short|char|size_t|std::size_t|u?int\d+_t|std::string|String|auto)\s+(\w+)\s*=\s*([^;\n]+);/, before: "^[ \\t]*[\\w:<> ]+\\s{2}\\s*=[^=;]*;", to: ["{1}{2} += {3};", "{1}{2} = {3};"] },
    { id: "made-again", l: JS, d: "the loop makes a second `{2}`; the first one never changes", find: /^([ \t]+)(?:let|const) (\w+)(?::[^=\n]+)? = ([^\n]*)$/, before: "^[ \\t]*(?:let|var) {2}\\b", to: ["{1}{2} = {3}", "{1}{2} += {3}"] },
    { id: "made-again", l: "rust", d: "`let` makes a second `{2}`; the first one never changes", find: /^([ \t]+)let (?:mut )?(\w+)(?:: \w+)? = ([^\n]*)$/, before: "^[ \\t]*let mut {2}\\b", to: "{1}{2} = {3}" },
    /* ---------- a name that is set and never used, beside one that is used and never set ---------- */
    { id: "set-under-another-name", l: "python", d: "`{2}` is set and never used, `{s1}` is used and never set", error: /has no attribute '(\w+)'/, find: /^([ \t]*self\.)(\w+)(\s*(?::[^=\n]+)?=(?!=))/, once: "\\.{2}\\b", to: "{1}{s1}{3}" },
    { id: "set-under-another-name", l: JS, d: "`{1}` is set and never used, `{o1}` is used and never set", find: /\bthis\.(\w+)(\s*=(?!=))/, once: "\\bthis\\.{1}\\b", other: "\\bthis\\.(\\w+)(?:\\s*(?:[-+*\\/]=|\\+\\+|--)|\\.\\w+\\(|\\[)", othersNo: "\\bthis\\.{o1}\\s*=(?!=)|^[ \\t]*(?:static |async |get )?{o1}\\s*\\(", to: "this.{o1}{2}" },
    { id: "set-under-another-name", l: "ruby", d: "`{1}` is set and never used, `{o1}` is used and never set", find: /@(\w+)(\s*=(?!=))/, once: "@{1}\\b", other: "@(\\w+)(?:\\s*(?:[-+*\\/]=|<<)|\\.\\w+|\\[)", othersNo: "@{o1}\\s*(?:\\|\\|)?=(?!=)", to: "@{o1}{2}" },
    { id: "brought-in-under-another-name", l: JS, d: "it is brought in as `{2}` and used as `{s1}`", error: /ReferenceError: (\w+) is not defined/, find: /^((?:const|let|var|import)\s+)(\w+)(\s*=\s*require\([^()\n]*\)|\s+from\s+["'])/, once: "\\b{2}\\b(?![\"'\\/])", to: "{1}{s1}{3}" },
    { id: "brought-in-under-another-name", l: "python", d: "it is brought in as `{2}` and used as `{s1}`", error: /name '(\w+)' is not defined/, find: /^((?:from [\w.]+ )?import [\w.]+ as )(\w+)/, once: "\\b{2}\\b", to: "{1}{s1}" },
    { id: "brought-in-under-another-name", l: "bash", d: "the file is written as `{o2}` and read as `{3}`", find: /^([ \t]*)(?:source|\.) ("?[^"\n]*?)([\w.\-]+)"?[ \t]*$/, other: "(>\\s*\"?[^\"\\n]*?)([\\w.\\-]+)(\"?\\s*<<)", differ: ["3", "o2"], othersNo: "(?:source|\\.) \"?[^\"\\n]*{o2}\"?[ \\t]*$", at: "{o1}{o2}{o3}", to: "{o1}{3}{o3}" },
    /* ---------- conditions ---------- */
    { id: "binds-tighter", l: CC, d: "`{4}` is worked out before `&`", find: /(\(|&&\s*|\|\|\s*|!|return\s+)(\w[\w.\->\[\]]*)\s*&\s*(\w[\w.\->\[\]]*|\([^()\n]*\))\s*([=!]=)/, to: "{1}({2} & {3}) {4}" },
    { id: "never-both", l: CURLY, d: "one value cannot be two things at once", find: /([\w.\[\]*]+) == ([^&|()\s]+)(?:\s*&&\s*\1 == [^&|()\s{]+)+/, inside: true, all: true, at: "&&", to: "||" },
    { id: "never-both", l: "python", d: "one value cannot be two things at once", find: /([\w.\[\]]+) == (\S+)(?: and \1 == [^\s:]+)+/, inside: true, all: true, at: " and ", to: " or " },
    { id: "never-both", l: CURLY, d: "one value is always different from one of the two", find: /([\w.\[\]*]+) !=(=?) ([^&|()\s]+)(?:\s*\|\|\s*\1 !=\2 [^&|()\s{]+)+/, inside: true, all: true, at: "\\|\\|", to: "&&" },
    { id: "never-both", l: "python", d: "one value is always different from one of the two", find: /([\w.\[\]]+) != (\S+)(?: or \1 != [^\s:]+)+/, inside: true, all: true, at: " or ", to: " and " },
    { id: "never-negative", l: "cpp c", d: "a difference of sizes is never below 0", find: /([\w.\->()\[\]:]+)\s-\s([\w.\->()\[\]:]+?)\s<\s0\b/, to: "{1} < {2}" },
    { id: "no-separator", l: "java " + JS, d: "a line without {o2} has to be left out as well", error: /OutOfBounds|out of range|undefined/i, find: /\bif \(([^\n]*?\b(\w+)\.[^\n]*)\)(\s*\{?\s*continue;)/, other: "\\b(\\w+)\\.indexOf\\((\"[^\"\\n]*\"|'[^'\\n]*')\\)", to: "if ({1} || {2}.indexOf({o2}) < 0){3}" },
    { id: "no-separator", l: "python", d: "a line without {o1} has to be left out as well", error: /substring not found|not enough values|list index out of range/, find: /\bif ([^\n]*):(\s*(?:\n\s*)?continue\b)/, other: "\\b(\\w+)\\.(?:index|split)\\((\"[^\"\\n]*\"|'[^'\\n]*')", to: "if {1} or {o2} not in {o1}:{2}" },
    { id: "zero-too", l: "ruby", d: "0 has to be left out like nil", find: /(return (?:nil|\w+) if (\w+)\.nil\?)(?! *\|\|)/, has: "\\/\\s*{2}\\b", to: "{1} || {2} == 0" },
    /* ---------- numbers, letters, keys ---------- */
    { id: "signed-letter", l: CC, d: "a `char` is never 0x80 or more here", find: /\b(?:signed )?char\s+(\w+)\s*=\s*([^;\n]+);/, has: "\\b{1}\\s*(?:>=?|==)\\s*(?:0[xX][89a-fA-F][0-9a-fA-F]|12[789]|1[3-9]\\d|2\\d\\d)", no: "unsigned char {1}\\b", to: "unsigned char {1} = (unsigned char){2};" },
    { id: "signed-letter", l: CC, d: "a `char` is never 0x80 or more here", find: /\b(?:signed )?char\s+(\w+)( : |;|,|\))/, has: "\\b{1}\\s*(?:>=?|==)\\s*(?:0[xX][89a-fA-F][0-9a-fA-F]|12[789]|1[3-9]\\d|2\\d\\d)", no: "unsigned char {1}\\b", to: "unsigned char {1}{2}" },
    { id: "numbers-as-text", l: "java", d: "as text, 9 is more than 23", find: /(\b\w+(?:\.\w+(?:\(\))?)*)\.compareTo\(([^()\n]+(?:\(\))?)\)\s*([<>]=?|==|!=)\s*0/, has: "Integer\\.parseInt\\(", to: "Integer.parseInt({1}) {3} Integer.parseInt({2})" },
    { id: "whole-number-average", l: "ruby", d: "a whole number divided by a whole number loses its rest", find: /(\.sum(?:\([^()\n]*\)|\s*\{[^{}\n]*\})?)\s*\/\s*/, no: "\\.to_f", to: "{1}.to_f / " },
    { id: "keys-are-not-text", l: "ruby", d: "the keys are symbols and are asked for as text", find: /\{\s*\w+: [^{}]+\}/, inside: true, all: true, at: "(\\w+): ", has: "\\.fetch\\(|\\w\\[\\w+\\]", to: "\"{a1}\" => " },
    { id: "wraps-around", l: "rust", d: "the sum is meant to start again at 0", error: /attempt to (?:add|multiply) with overflow/, find: /\b(\w+)\s*=\s*\1\s*\*\s*([^+;\n]+?)\s*\+\s*([^;\n]+);/, to: ["{1} = {1}.wrapping_mul({2}).wrapping_add({3});", "{1} = {1}.wrapping_mul({2}).wrapping_add(*{3});"] },
    { id: "wraps-around", l: "rust", d: "the sum is meant to start again at 0", error: /attempt to add with overflow/, find: /\b(\w+)\s*(?:=\s*\1\s*\+|\+=)\s*([^;\n]+);/, to: ["{1} = {1}.wrapping_add({2});", "{1} = {1}.wrapping_add(*{2});"] },
    { id: "null-too", l: JS, d: "a default stands in for undefined only, not for null", find: /\b(const|let) \{ (\w+) = ([^{}\n]+?) \}(?::[^=\n]+)? = ([\w.]+);/, to: "{1} {2} = {4}.{2} ?? {3};" },
    { id: "remembers-its-place", l: JS, d: "with `g`, `.test` goes on from where it stopped the last time", find: /(\/(?:[^\/\n\\]|\\.)+\/)([dimsuvy]*)[gy]([dimsuvy]*)(?=\s*[;,)\n])/, has: "\\.test\\(", no: "matchAll|\\.replace|\\.match\\(|lastIndex|\\.exec\\(", to: "{1}{2}{3}" },
    /* ---------- the result that nobody gets ---------- */
    { id: "result-dropped", l: JS, d: "the function gives nothing back", find: /(\.(?:filter|map|find|findIndex|findLast|some|every|flatMap)\(\s*(?:async\s*)?(?:\([^()\n]*\)|\w+)(?:\s*:\s*[^=\n]+?)?\s*=>\s*\{\s*)(?!return\b|const\b|let\b|if\b|for\b|switch\b|while\b|throw\b|\/\/)([^;{}]+;\s*\})/, to: "{1}return {2}" },
    { id: "result-dropped", l: "ruby", d: "`each` gives back the old list", find: /\.each(\s*(?:\{\s*\|[^|\n]*\|(?![^\n]*(?:puts|print|<<|\+=|push))[^\n]*\}|do\s*\|[^|\n]*\|))/, to: ".map{1}" },
    { id: "result-dropped", l: "ruby", d: "the sum so far is `{2}`, not `{1}`", find: /\.(?:reduce|inject)\((\w+)\)\s*(?:\{|do)\s*\|(\w+),[^|\n]*\|(?:[ \t]*\n[^\n]*|[^\n]*)/, inside: true, at: "(\\|[^|]*\\|[\\s\\S]*?)\\b{1}\\b", to: "{a1}{2}" },
    { id: "result-dropped", l: JS, d: "the promises are never waited for", find: /((?:return|=)\s+)([\w.]+\.map\((?:async\b[\s\S]*?\n\s*\}|async\b[^\n]*|(?:\([^()\n]*\)|\w+)\s*=>\s*[\w.]+\([^\n]*?\)|\w+)\))(?:\s+as unknown as [\w\[\]<>.]+)?;/, has: "\\basync\\b", no: "Promise\\.all", to: "{1}await Promise.all({2});" },
    { id: "not-found-is-0", l: "c cpp java go rust " + JS, d: "0 is a place; not found is -1", find: /^([ \t]*)return 0;?[ \t]*$/, has: "return (?:static_cast<int>\\(|\\(int\\)\\s*|int\\()?(?:i|idx|index|k|pos|mid)\\)?;?[\\s\\S]*(?:< 0|[=!]==? -1|>= 0)", to: "{1}return -1;" },
    { id: "not-found-is-0", l: "python", d: "0 is a place; not found is -1", find: /^([ \t]*)return 0[ \t]*$/, has: "return (?:i|idx|index|k|pos|mid)\\b[\\s\\S]*(?:< 0|[=!]= -1|>= 0)", to: "{1}return -1" },
    /* ---------- moving through a list ---------- */
    { id: "wrong-way", l: "rust", d: "moved from the left, every place gets the first value", find: /\bfor (\w+) in ([^{\n]*\.\.[^{\n]*?) \{/, has: "\\[{1} \\+ 1\\]\\s*=\\s*\\w+\\[{1}\\]", no: "\\.rev\\(\\)", to: "for {1} in ({2}).rev() {" },
    { id: "wrong-way", l: "python", d: "moved from the left, every place gets the first value", find: /\bfor (\w+) in (range\([^\n]*\)):/, has: "\\[{1} \\+ 1\\]\\s*=\\s*\\w+\\[{1}\\]", to: "for {1} in reversed({2}):" },
    { id: "wrong-way", l: "c cpp java " + JS, d: "moved from the left, every place gets the first value", find: /\bfor \(((?:\w+ )?)(\w+) = 0; \2 < ([^;\n]+?) - 1; (?:\2\+\+|\+\+\2)\)/, has: "\\[{2} \\+ 1\\]\\s*=\\s*\\w+\\[{2}\\]", to: "for ({1}{2} = {3} - 2; {2} >= 0; {2}--)" },
    { id: "wrong-rest", l: "go python", d: "`{2}` counts `{o1}`, not `{1}`", find: /\b(\w+)\[(\w+):\]/, other: "\\b{2}\\s*<\\s*len\\((\\w+)\\)", differ: ["1", "o1"], othersNo: "\\b{o1}\\[{2}:\\]", to: "{o1}[{2}:]" },
    { id: "wrong-rest", l: JS, d: "`{2}` counts `{o1}`, not `{1}`", find: /\b(\w+)\.slice\((\w+)\)/, other: "\\b{2}\\s*<\\s*(\\w+)\\.length", differ: ["1", "o1"], othersNo: "\\b{o1}\\.slice\\({2}\\)", to: "{o1}.slice({2})" },
    { id: "separator-stays", l: "rust", d: "the separator itself stays in the second part", find: /&(\w+)\[(\w+)\.\.\]/, has: "&{1}\\[\\.\\.{2}\\][\\s\\S]*|\\.find\\('", to: "&{1}[{2} + 1..]" },
    { id: "separator-stays", l: "python", d: "the separator itself stays in the second part", find: /\b(\w+)\[(\w+):\]/, has: "\\b{1}\\[:{2}\\]", no: "\\blen\\({1}\\)", to: "{1}[{2} + 1:]" },
    { id: "separator-twice", l: "cpp", d: "the separator stands before and behind", find: /(\w+(?:\s*<<\s*[^;<\n]+)+?)\s*<<\s*("[^"\n]*"|'[^'\n]*'|\w+)\s*;/, has: "if\\s*\\(\\s*\\w+\\s*(?:>|!=)\\s*0\\s*\\)\\s*\\{?\\s*\\w+\\s*<<\\s*{2}\\s*;", to: "{1};" },
    { id: "one-folder-up", l: "rust " + JS, d: "`..` goes one folder up, it is no folder", find: /(={2,3}\s*["']\.\.["']\)?\s*\{\s*)(\w+)\.push\([^()\n]*(?:\(\))?\)/, to: "{1}{2}.pop()" },
    { id: "one-folder-up", l: "python", d: "`..` goes one folder up, it is no folder", find: /(==\s*["']\.\.["']:\s*\n\s*)(\w+)\.append\([^()\n]*\)/, to: "{1}{2}.pop()" },
    { id: "borrowed-while-changed", l: "rust", d: "`{2}` changes while it is read: read a copy", error: /E0502|E0499/, find: /(for [^\n]*? in )(?:&(\w+)|(\w+)\.iter\(\)) \{/, to: "{1}{2}{3}.clone().iter() {" },
    /* ---------- C, C++, Go: only there ---------- */
    { id: "text-without-end", l: CC, d: "the copied text has no end", find: /^([ \t]*)(?:memcpy|strncpy)\((\w+),\s*[^,\n]+,\s*(\w+)\);/, has: "\\bchar\\s*\\*\\s*{2}\\b|\\bchar\\s+{2}\\s*\\[", no: "\\b{2}\\[[^\\]\\n]*\\]\\s*=\\s*(?:'\\\\0'|0)\\s*;", to: "{0}\n{1}{2}[{3}] = '\\0';" },
    { id: "only-the-base", l: "cpp", d: "by value, only the base part of the object arrives", find: /([(,]\s*)(?:const )?([A-Z]\w*)\s+(\w+)(?=\s*[,)])/, has: "(?:class|struct)\\s+{2}\\b[^;{]*\\{[\\s\\S]*?\\bvirtual\\b", to: ["{1}const {2}& {3}", "{1}{2}& {3}"] },
    { id: "only-the-base", l: "cpp", d: "without `virtual` the base's own `{3}` is called", find: /^([ \t]+)(?!virtual\b|explicit\b|return\b|static\b|else\b)([\w:<>]+(?:\s*[&*])?\s+(\w+)\([^()\n]*\)\s*(?:const\s*)?\{)/, has: "\\bvirtual\\s+~", after: "\\b{3}\\([^()\\n]*\\)\\s*(?:const\\s*)?(?:override\\s*)?\\{", no: "\\bvirtual\\s[^\\n]*\\b{3}\\(", to: "{1}virtual {2}" },
    { id: "looking-puts-in", l: "cpp", d: "asking for a key must not put it in", find: /\b(\w+)\.(?:insert\(\{\s*([^,{}\n]+),[^{}\n]*\}\)|emplace\(\s*([^,()\n]+),[^()\n]*\))\.first/, has: "==\\s*{1}\\.end\\(\\)", to: "{1}.find({2}{3})" },
    { id: "nobody-takes-it", l: "go", d: "`{o1}` has no room and nobody is taking from it yet", error: /all goroutines are asleep/, find: /^([ \t]+)(\w+\([^\n]*\))[ \t]*$/, other: "\\b(\\w+)\\s*:?=\\s*make\\(chan [^,\\n]*\\)[ \\t]*$", within: "\\b{o1}\\b", to: "{1}go {2}" },
    /* ---------- second table: what 300 faults from outside taught (each seen in one half of them, measured on the other) ---------- */
    { id: "bare-sort-objects", l: "typescript", d: "`.sort()` on `{2}[]` compares `[object Object]`; sort by `{o1}`", find: /\b(\w+)\s*:\s*([A-Z]\w*)\[\][\s\S]{0,160}?(?:(?:const|let|var)\s+(\w+)(?:\s*:\s*\2\[\])?\s*=\s*(?:\1\.slice\(\s*\)|\[\s*\.\.\.\1\s*\])[\s\S]{0,80}?\3\.sort\(\s*\)|\1\.sort\(\s*\))/, other: "\\b(?:type|interface)\\s+{2}\\s*(?:=\\s*)?\\{[^}]*\\b(\\w+)\\s*:\\s*number\\b", at: "\\b(\\w+)\\.sort\\(\\s*\\)", inside: true, to: "{a1}.sort((a, b) => a.{o1} - b.{o1})" },
    { id: "map-get-fresh-object", l: "javascript typescript", d: "`{1}.{2}({ ... })` builds a new object that can never match a Map key; use `{o1}`", find: /\b(\w+)\.(get|has|delete)\(\s*\{[^{}\n]*\}\s*\)/, has: "\\bMap\\b", other: "(?:const|let|var)\\s+(\\w+)\\s*=\\s*[^;\\n]*\\.find\\(", othersNo: "\\b{1}\\.(?:get|has|delete)\\(\\s*{o1}\\s*\\)", to: "{1}.{2}({o1})" },
    { id: "uncalled-row-helper", l: "java", d: "`{o1}` is defined to normalize split rows but never called", error: /ArrayIndexOutOfBoundsException/, find: /\b(\w+)\.add\(([^;\n]*\.split\([^)\n]*\))\)/, other: "\\bstatic\\s+String\\[\\]\\s+(\\w+)\\s*\\(\\s*String\\[\\]\\s+\\w+\\s*\\)", othersNo: "\\b{o1}\\s*\\((?!\\s*String\\[\\])", to: "{1}.add({o1}({2}))" },
    { id: "duplicate-low-byte-unpack", l: "c cpp", d: "the middle byte of `{2}` was masked with `& 0xFF` instead of `>> 8`", find: /^([ \t]*[^\n=]*=\s*[^\n;]*\(\s*(\w+)\s*>>\s*16\s*\)\s*&\s*0x[fF]{2}[^\n;]*;\n)([ \t]*([^\n=]+)=\s*[^\n;]*?)\b\2(\s*&\s*0x[fF]{2}[^\n;]*;\n[ \t]*([^\n=]+)=\s*[^\n;]*?\b\2\s*&\s*0x[fF]{2}[^\n;]*;)/, no: "\\b{2}\\s*>>\\s*8\\b", differ: ["4", "6"], to: "{1}{3}({2} >> 8){5}" },
    { id: "ruby-alias-mutated-with-self-interp", l: "ruby", d: "`{3} = {2}` aliases the caller's `{2}` and duplicates it before `<<`", find: /(def\s+\w+\([^)\n]*\b(\w+)\b[^)\n]*\)\s*\n(?:[ \t]*[^\n]*\n){0,2}[ \t]*)(\w+)(\s*=\s*\2[ \t]*\n[ \t]*\3\s*<<\s*"[^"\n]*#\{\2\}[^"\n]*")/, differ: ["2", "3"], at: "\\b{3}\\s*=\\s*{2}\\b", inside: true, to: '{3} = ""' },
    { id: "not-a-queue", l: "python", d: "a plain list has no `{s1}`: `{2}` has to be a deque", error: /'list' object has no attribute '(popleft|appendleft|rotate)'/, find: /^([ \t]*)(\w+)((?:\s*:[^=\n]+)?\s*=\s*)(\[[^\n]*\])[ \t]*$/, has: "\\b{2}\\.(?:popleft|appendleft|rotate)\\(", to: "{1}{2}{3}deque({4})" },
    { id: "day-month", l: "python ruby", d: "day and month stand the wrong way round in the format", error: /does not match format|invalid (?:date|strptime format)/, find: /%Y([-\/.])%d\1%m/, to: "%Y{1}%m{1}%d" },
    { id: "day-month", l: "python ruby", d: "day and month stand the wrong way round in the format", error: /does not match format|invalid (?:date|strptime format)/, find: /%m([-\/.])%d\1%Y/, to: "%d{1}%m{1}%Y" },
    { id: "day-month", l: "python ruby", d: "day and month stand the wrong way round in the format", error: /does not match format|invalid (?:date|strptime format)/, find: /%d([-\/.])%m\1%Y/, to: ["%m{1}%d{1}%Y", "%Y{1}%m{1}%d"] },
    { id: "still-text", l: "python", d: "a part of a line is text until it is made a number", error: /TypeError: (?:unsupported operand|can only concatenate|must be str|'[<>]=?' not supported)/, find: /^([ \t]*\w+\s*=\s*)(\w+\[\d+\](?:\.strip\(\))?)[ \t]*$/, to: ["{1}float({2})", "{1}int({2})"] },
    { id: "above-the-limit", l: "python", d: "it grows past `{o1}`", find: /^([ \t]*)((?:self\.)?\w+)\s*(?:=\s*\2\s*\+|\+=)\s*([^\n]+?)[ \t]*$/, other: "\\b((?:self\\.)?\\w*(?:cap|capacity|limit|burst|max_\\w+|maximum))\\b(?!\\s*\\()", differ: ["2", "o1"], othersNo: "min\\([^\\n]*{o1}", to: "{1}{2} = min({o1}, {2} + {3})" },
    { id: "above-the-limit", l: JS, d: "it grows past `{o1}`", find: /^([ \t]*)((?:this\.)?[\w.]+)\s*(?:=\s*\2\s*\+|\+=)\s*([^\n;]+?);?[ \t]*$/, other: "\\b((?:this\\.)?\\w*(?:cap|capacity|limit|burst|max[A-Z]\\w*|maximum))\\b(?!\\s*\\()", differ: ["2", "o1"], othersNo: "Math\\.min\\([^\\n]*{o1}", to: "{1}{2} = Math.min({o1}, {2} + {3});" },
    { id: "above-the-limit", l: "bash", d: "it is held above 0 and never below `{o1}`", find: /^([ \t]*)if \(\( (\w+) < 0 \)\); then \2=0; fi[ \t]*$/, other: "\\b(\\w*(?:cap|capacity|limit|burst|max\\w*))=", to: "{1}if (( {2} > {o1} )); then {2}=${o1}; fi" },
    { id: "shortest-not-longest", l: "python", d: "the shorter way is the better one", find: /(\w+) > (\w+)\.get\((\w+), -1\)/, to: "{1} < {2}.get({3}, float('inf'))" },
    { id: "taken-not-asked", l: "python bash ruby go rust c cpp java " + JS, d: "what goes is what was taken (`{o1}`), not `{2}`", find: /(-=\s*)(\w+)\b(?!\s*[.(\[])/, other: "\\b(\\w+)\\s*:?=\\s*[^\\n;]*\\b(?:min|Math\\.min|std::min)\\b", differ: ["2", "o1"], to: "{1}{o1}" },
    { id: "first-separator-only", l: "python", d: "only the first separator parts, the rest belongs to the value", find: /\.split\(((?:"[^"\n]+"|'[^'\n]+'))\)/, to: ".split({1}, 1)", loose: 1 },
    { id: "first-separator-only", l: "ruby java", d: "only the first separator parts, the rest belongs to the value", find: /\.split\(((?:"[^"\n]+"|'[^'\n]+'))\)/, to: ".split({1}, 2)", loose: 1 },
    { id: "first-separator-only", l: "go", d: "only the first separator parts, the rest belongs to the value", find: /strings\.Split\(([^,\n]+), ("[^"\n]+")\)/, to: "strings.SplitN({1}, {2}, 2)", loose: 1 },
    { id: "first-separator-only", l: "rust", d: "only the first separator parts, the rest belongs to the value", find: /\.split\(('[^'\n]+'|"[^"\n]+")\)/, to: ".splitn(2, {1})", loose: 1 },
    { id: "cut-not-rounded", l: "python", d: "`int` cuts off, it does not round", find: /\bint\(([^()\n]*[*\/][^()\n]*)\)/, to: "int(round({1}))", loose: 1 },
    { id: "cut-not-rounded", l: JS, d: "`floor` cuts off, it does not round", find: /\bMath\.(?:floor|trunc)\(/, to: "Math.round(", loose: 1 },
    { id: "cut-not-rounded", l: CC, d: "the cast cuts off, it does not round", find: /\((int|long|long long|int64_t)\)\s*\(((?:[^()\n]|\([^()\n]*\))+)\)/, to: "({1})({2} + 0.5)", loose: 1 },
    { id: "cut-not-rounded", l: "cpp", d: "the cast cuts off, it does not round", find: /\bstatic_cast<(int|long|long long|int64_t|std::int64_t)>\(((?:[^()\n]|\([^()\n]*\))+)\)/, to: "static_cast<{1}>({2} + 0.5)", loose: 1 },
    { id: "cut-not-rounded", l: "java", d: "the cast cuts off, it does not round", find: /\((int|long)\)\s*(\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)|\w+(?:\.\w+\(\))?)/, to: "({1}) Math.round({2})", loose: 1 },
    { id: "cut-not-rounded", l: "go", d: "the cast cuts off, it does not round", find: /\b(int|int64)\((\w[^()\n]*[*\/][^()\n]*)\)/, has: "\"math\"", to: "{1}(math.Round({2}))", loose: 1 },
    { id: "cut-not-rounded", l: "rust", d: "the cast cuts off, it does not round", find: /(\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)|\b\w+) as (i32|i64|u32|u64|usize)\b/, has: "\\bf(?:64|32)\\b", to: "{1}.round() as {2}", loose: 1 },
    { id: "cut-not-rounded", l: "ruby", d: "`to_i` cuts off, it does not round", find: /\)\.(?:to_i|floor|truncate)\b/, to: ").round", loose: 1 },
    { id: "rounds-up", l: CC + " java go", d: "a rest needs a whole one more", find: /\breturn (\w+) \/ (\w+)(;?)$/, to: "return ({1} + {2} - 1) / {2}{3}", loose: 1 },
    { id: "rounds-up", l: "python", d: "a rest needs a whole one more", find: /\breturn (\w+) \/\/ (\w+)$/, to: "return ({1} + {2} - 1) // {2}", loose: 1 },
    { id: "rounds-up", l: "rust", d: "a rest needs a whole one more", find: /^([ \t]*)(\w+) \/ (\w+)$/, to: "{1}({2} + {3} - 1) / {3}", loose: 1 },
    { id: "rounds-up", l: "bash", d: "a rest needs a whole one more", find: /\$\(\(\s*\$?(\w+)\s*\/\s*\$?(\w+)\s*\)\)/, to: "$(( ({1} + {2} - 1) / {2} ))", loose: 1 },
    { id: "rounds-up", l: "ruby", d: "a rest needs a whole one more", find: /^([ \t]*)(\w+) \/ (\w+)$/, to: "{1}({2} + {3} - 1) / {3}", loose: 1 },
    { id: "sorted-by-the-wrong-one", l: "python", d: "`{3}` counts before `{2}`", find: /(lambda [\w, ]+: \()(-?[\w.\[\]"']+), (-?[\w.\[\]"']+)(?=[,)])/, to: "{1}{3}, {2}", loose: 1 },
    { id: "sorted-by-the-wrong-one", l: "python", d: "`{3}` counts the other way round", find: /(key=lambda [\w, ]+: )()(\w[\w.\[\]"']*)(?=[),\n])/, to: "{1}-{3}", loose: 1 },
    { id: "sorted-by-the-wrong-one", l: "ruby", d: "`{3}` counts before `{2}`", find: /((?:sort_by|min_by|max_by)\s*(?:\{|do)\s*\|[^|\n]*\|\s*\[)([^,\[\]\n]+(?:\[[^\]\n]*\])?), ([^,\[\]\n]+(?:\[[^\]\n]*\])?)(?=[,\]])/, to: "{1}{3}, {2}", loose: 1 },
    { id: "other-end", l: "python", d: "the first one in goes out first", find: /\b((?:self\.)?\w+)\.pop\(\)/, has: "\\bwhile\\b", to: "{1}.pop(0)", loose: 1 },
    { id: "other-end", l: JS, d: "the first one in goes out first", find: /\b((?:this\.)?\w+)\.pop\(\)/, has: "\\bwhile\\b", to: "{1}.shift()", loose: 1 },
    { id: "other-end", l: JS, d: "the last one in goes out first", find: /\b((?:this\.)?\w+)\.shift\(\)/, has: "\\bwhile\\b", to: "{1}.pop()", loose: 1 },
    { id: "other-end", l: "ruby", d: "the first one in goes out first", find: /\b(\w+)\.pop\b(?!\()/, has: "\\b(?:while|until)\\b", to: "{1}.shift", loose: 1 },
    { id: "maybe-nothing", l: JS, d: "`{2}` may be missing: then there is nothing to go through", error: /Cannot read propert(?:y|ies) of (?:undefined|null) \(reading '(?:split|map|filter|slice|concat|join|sort|forEach|length)'\)/, find: /^([ \t]*(?:const|let|var) \w+(?::[^=\n]+)? = )(\w+(?:\[[^\]\n]+\]|\.\w+)+)\.(split|map|filter|slice|concat|sort)(\([^\n]*\));?[ \t]*$/, to: "{1}{2} ? {2}.{3}{4} : [];" },
    { id: "line-without-it", l: JS, d: "a line with fewer parts has to be left out", error: /Cannot read propert(?:y|ies) of undefined/, find: /\b((?:const|let|var) (\w+)(?::[^=\n]+)? = [^;\n]*\.split\([^()\n]*\);)/, has: "\\b(?:for|while)\\b", to: "{1} if ({2}.length < 2) continue;" },
    { id: "line-without-it", l: "java", d: "a line with fewer parts has to be left out", error: /ArrayIndexOutOfBounds/, find: /\b(String\[\] (\w+) = [^;\n]*\.split\([^()\n]*\);)/, has: "\\b(?:for|while)\\b", to: "{1} if ({2}.length < 2) continue;" },
    { id: "line-without-it", l: "python", d: "a line with fewer parts has to be left out", error: /list index out of range|not enough values/, find: /^([ \t]+)((\w+) = [^\n]*\.split\([^()\n]*\))[ \t]*$/, has: "\\b(?:for|while)\\b", to: ["{1}{2}\n{1}if len({3}) < 2:\n{1}    continue", "{1}{2}\n{1}if len({3}) < 3:\n{1}    continue"] },
    { id: "less-than-nothing", l: JS, d: "nothing can be repeated fewer than 0 times", error: /Invalid count value/, find: /\.repeat\(([^()\n]*-[^()\n]*)\)/, to: ".repeat(Math.max(0, {1}))" },
    { id: "less-than-nothing", l: "ruby", d: "nothing can be repeated fewer than 0 times", error: /argument must be non-negative|negative argument/, find: /\* \(([^()\n]*-[^()\n]*)\)/, to: "* [{1}, 0].max" },
    { id: "one-repeat-less", l: JS, d: "the first level is not moved in", find: /\.repeat\((\w+)\)/, to: [".repeat({1} - 1)", ".repeat({1} + 1)"], loose: 1 },
    { id: "one-repeat-less", l: "python ruby", d: "the first level is not moved in", find: /((?:"[ \-\t#*]+"|'[ \-\t#*]+') \* )(\w+(?:\[\w+\])?)(?=[ \t]*[\n)+,])/, to: ["{1}({2} - 1)", "{1}({2} + 1)"], loose: 1 },
    { id: "one-way-street", l: JS, d: "the way back is missing", find: /\b(\w+)\[(\w+)\]\.push\((\w+)\);?/, no: "\\b{1}\\[{3}\\]\\.push\\({2}\\)", to: "{0} {1}[{3}].push({2});", loose: 1 },
    { id: "one-way-street", l: JS + " java", d: "the way back is missing", find: /\b(\w+)\.get\((\w+)\)(!?)\.(push|add)\((\w+)\);/, no: "\\b{1}\\.get\\({5}\\)!?\\.{4}\\({2}\\)", to: "{0} {1}.get({5}){3}.{4}({2});", loose: 1 },
    { id: "one-way-street", l: "python", d: "the way back is missing", find: /^([ \t]*)(\w+)\[(\w+)\]\.(append|add)\((\w+)\)[ \t]*$/, no: "\\b{2}\\[{5}\\]\\.{4}\\({3}\\)", to: "{0}\n{1}{2}[{5}].{4}({3})", loose: 1 },
    { id: "one-way-street", l: "cpp", d: "the way back is missing", find: /\b(\w+)\[(\w+)\]\.(push_back|insert)\((\w+)\);/, no: "\\b{1}\\[{4}\\]\\.{3}\\({2}\\)", to: "{0} {1}[{4}].{3}({2});", loose: 1 },
    { id: "one-way-street", l: "ruby", d: "the way back is missing", find: /^([ \t]*)(\w+)\[(\w+)\] << (\w+)[ \t]*$/, no: "\\b{2}\\[{4}\\] << {3}\\b", to: "{0}\n{1}{2}[{4}] << {3}", loose: 1 },
    { id: "shares-the-inside", l: JS, d: "the copy shares what is inside `{2}`", find: /(Object\.assign\(\{[^{}\n]*\}, )(\w+)\)/, to: "{1}structuredClone({2}))", loose: 1 },
    { id: "shares-the-inside", l: JS, d: "the copy shares what is inside `{1}`", find: /\{ ?\.\.\.(\w+)(?= ?[,}])/, to: "{ ...structuredClone({1})", loose: 1 },
    { id: "shares-the-inside", l: JS, d: "the copy shares what is inside `{1}`", find: /(?<=[=(,:] ?|return )(?:\[\.\.\.(\w+)\]|(\w+)\.slice\(\))/, to: "structuredClone({1}{2})", loose: 1 },
    { id: "shares-the-inside", l: "python", d: "the copy shares what is inside `{2}{3}{4}`", find: /(= |return |\()(?:(\w+)\.copy\(\)|(?:dict|list)\((\w+)\)|(\w+)\[:\]|copy\.copy\((\w+)\))/, to: "{1}__import__('copy').deepcopy({2}{3}{4}{5})", loose: 1 },
    { id: "shares-the-inside", l: "ruby", d: "the copy shares what is inside `{1}`", find: /\b(\w+)\.(?:dup|clone)\b/, to: ["{1}.transform_values(&:dup)", "Marshal.load(Marshal.dump({1}))"], loose: 1 },
    { id: "same-but-for-the-case", l: JS, d: "as a key, `A` and `a` are the same", find: /^([ \t]*(?:const|let) \w*(?:[kK]ey|[nN]orm\w*|[iI]d) = )(\w+(?:\.\w+)*);?[ \t]*$/, to: ["{1}{2}.toLowerCase();", "{1}{2}.trim();", "{1}{2}.trim().toLowerCase();"], loose: 1 },
    { id: "same-but-for-the-case", l: "python", d: "as a key, `A` and `a` are the same", find: /^([ \t]*\w*(?:key|norm\w*|id) = )(\w+(?:\.\w+)*)[ \t]*$/, to: ["{1}{2}.lower()", "{1}{2}.strip()", "{1}{2}.strip().lower()"], loose: 1 },
    { id: "same-but-for-the-case", l: "ruby", d: "as a key, `A` and `a` are the same", find: /^([ \t]*\w*(?:key|norm\w*|id) = )(\w+(?:\.\w+)*)[ \t]*$/, to: ["{1}{2}.downcase", "{1}{2}.strip", "{1}{2}.strip.downcase"], loose: 1 },
    { id: "read-as-octal", l: "bash", d: "a number with a 0 in front is read as octal", error: /value too great for base/, find: /\$\(\(([^()\n]*)\)\)/, inside: true, at: "(^|[^\\w$#{])\\$?\\{?([a-zA-Z_]\\w*)\\}?", to: "{a1}10#${a2}" },
    { id: "local-outside", l: "bash", d: "`local` is for functions", error: /local: can only be used in a function/, find: /^([ \t]*)local (?=\w+=)/, to: "{1}" },
    { id: "set-for-good", l: "bash", d: "`{s1}` is changed later, so it cannot be readonly", error: /: (\w+): readonly variable/, find: /^([ \t]*)(?:readonly|declare -r|declare -ri|local -r) (\w+)(=[^\n]*)$/, within: "\\b{s1}=", to: "{1}{2}{3}" },
    { id: "lost-behind-the-pipe", l: "bash", d: "what the loop counts is lost: behind a pipe it runs in a shell of its own", find: /^([ \t]*)([^\n#]+?)[ \t]*\|[ \t]*(while [^\n]*)\n([\s\S]*?)^\1done[ \t]*$/, to: "{1}{3}\n{4}{1}done < <({2})" },
    { id: "parted-by-a-comma", l: "bash", d: "the fields are parted by a sign, not by spaces", find: /\bwhile (?:IFS= )?read -r (\w+ \w+[^;\n]*)/, no: "\\bIFS=['\"$]", to: ["while IFS=',' read -r {1}", "while IFS=':' read -r {1}", "while IFS='|' read -r {1}", "while IFS='=' read -r {1}"], loose: 1 },
    { id: "shortest-or-longest", l: "bash", d: "one sign more takes the longest match, not the shortest", find: /\$\{(\w+)(?:#(?!#)|%(?!%))/, inside: true, at: "([#%])", to: "{a1}{a1}", loose: 1 },
    { id: "shortest-or-longest", l: "bash", d: "one sign less takes the shortest match, not the longest", find: /\$\{(\w+)(##|%%)/, inside: true, at: "([#%])\\1", to: "{a1}", loose: 1 },
    { id: "sorted-as-text", l: "bash", d: "without -n 100 stands before 20", find: /\bsort(?=[ \t]*(?:$|\)|\|))/, to: ["sort -n", "sort | uniq", "sort -rn"], loose: 1 },
    { id: "counted-before-sorted", l: "bash", d: "`uniq` sees only neighbours: sort first", find: /(\|[ \t]*|^[ \t]*)uniq\b/, no: "\\bsort\\b[^\\n]*\\|[ \\t]*uniq\\b", to: "{1}sort | uniq" },
    { id: "maybe-nil", l: "ruby", d: "`{1}` may be nil", error: /undefined method [`'](\w+[?!]?)' for nil/, find: /(\w+(?:\[[^\[\]\n]+\])+|@?\w+(?:\.\w+)?)\.(\w+[?!]?)/, equal: ["2", "s1"], to: ["({1} || \"\").{2}", "({1} || []).{2}", "({1} || {}).{2}", "({1} || 0).{2}"] },
    { id: "divided-by-none", l: "ruby", d: "with {2} = 0 there is nothing to divide", error: /divided by 0/, find: /((?:\w+(?:\[[^\[\]\n]+\])+|@?\w+(?:\.\w+)*)) \/ ((?:\w+(?:\[[^\[\]\n]+\])+|@?\w+(?:\.\w+)*))/, to: "({2} == 0 ? 0 : {1} / {2})" },
    { id: "divided-by-none", l: "python", d: "with {2} = 0 there is nothing to divide", error: /ZeroDivisionError/, find: /((?:\w+(?:\[[^\[\]\n]+\])+|\w+(?:\.\w+)*(?:\([^()\n]*\))?)) (\/\/?|%) ((?:len\([^()\n]*\)|\w+(?:\[[^\[\]\n]+\])+|\w+(?:\.\w+)*))/, to: "({1} {2} {3} if {3} else 0)" },
    { id: "divided-by-none", l: CC + " java", d: "with {3} = 0 there is nothing to divide", error: /SIGFPE|signal 8|Floating point exception|\/ by zero|Arithmetic/i, find: /((?:\([\w ]+\)\s*)?\w[\w.\->\[\]]*(?:\(\))?) (\/|%) (\w[\w.\->\[\]]*(?:\(\))?)/, to: "({3} == 0 ? 0 : {1} {2} {3})" },
    { id: "divided-by-none", l: "go", d: "with {4} = 0 there is nothing to divide", error: /integer divide by zero/, find: /^([ \t]*)(\w+)( :?= |return )([^\n]*?) \/ (\w[\w.]*(?:\([^()\n]*\))?)[ \t]*$/, to: "{1}if {5} == 0 {\n{1}\tcontinue\n{1}}\n{0}" },
    { id: "divided-by-none", l: "go", d: "with {3} = 0 there is nothing to divide", error: /integer divide by zero/, find: /^([ \t]*)return ([^\n]*?) \/ (\w[\w.]*(?:\([^()\n]*\))?)[ \t]*$/, to: "{1}if {3} == 0 {\n{1}\treturn 0\n{1}}\n{0}" },
    { id: "divided-by-none", l: "rust", d: "with {3} = 0 there is nothing to divide", error: /attempt to (?:divide by zero|calculate the remainder)/, find: /(\w[\w.]*(?:\([^()\n]*\))?(?: as \w+)?) (\/|%) (\w[\w.]*(?:\([^()\n]*\))?(?: as \w+)?)/, to: "(if {3} == 0 { 0 } else { {1} {2} {3} })" },
    { id: "last-one-too", l: "ruby", d: "three dots leave the last one out", find: /(\w|\)|\()\.\.\.(?=[\w(])/, to: "{1}..", loose: 1 },
    { id: "last-one-too", l: "ruby", d: "two dots take the last one in", find: /(\w|\))\.\.(?=[\w(])(?!\.)/, to: "{1}...", loose: 1 },
    { id: "line-not-text", l: "ruby", d: "`^` and `$` stand for a line; the whole text is `\\A` to `\\z`", find: /\/\^((?:[^\/\n\\]|\\.)*)\$\//, to: "/\\A{1}\\z/", loose: 1 },
    { id: "binds-weaker-than-is", l: "ruby", d: "`=` is worked out before `and`", find: /^([ \t]*\w+ = [^\n]*?) (and|or|not) /, inside: true, at: " (?:(and)|(or)) ", to: [" && ", " || "] },
    { id: "summed-up-to", l: "c cpp java go python ruby " + JS, d: "the sum up to a place is one place further", find: /\b(\w+)\[(\w+)\] - \1\[(\w+)\]/, to: ["{1}[{2} + 1] - {1}[{3}]", "{1}[{2}] - {1}[{3} - 1]"], loose: 1 },
    { id: "given-by-value", l: "c", d: "the function wants the place of it, not its value", error: /passing argument \d+ of .(\w+). makes pointer from integer/, find: /^([ \t]*[^\n]*?\b)(\w+)\((\w+), (\w+), (\w+)\);/, equal: ["2", "s1"], to: ["{1}{2}({3}, &{4}, &{5});", "{1}{2}(&{3}, &{4}, {5});", "{1}{2}({3}, {4}, &{5});", "{1}{2}(&{3}, {4}, {5});"] },
    { id: "given-by-value", l: "c", d: "the function wants the place of it, not its value", error: /passing argument \d+ of .(\w+). makes pointer from integer/, find: /^([ \t]*[^\n]*?\b)(\w+)\((\w+), (\w+)\);/, equal: ["2", "s1"], to: ["{1}{2}(&{3}, &{4});", "{1}{2}({3}, &{4});", "{1}{2}(&{3}, {4});"] },
    { id: "zero-is-a-value", l: JS, d: "0 and \"\" are values too: only a missing one gets the default", find: /(= [\w.\[\]?()]+) \|\| (?=[\w"'(\[{])/, to: "{1} ?? ", loose: 1 },
    { id: "sorted-by-the-wrong-one", l: "typescript", d: "sorted by `{o1}`, not by `{2}`", find: /\b(\w)\.(\w+) - (\w)\.\2\b/, other: "\\b(\\w+)\\??:\\s*number", differ: ["2", "o1"], to: "{1}.{o1} - {3}.{o1}", loose: 1 },
    { id: "sorted-the-other-way", l: JS + " c cpp java", d: "sorted the other way round", find: /\b(\w+)((?:\.|->)\w+(?:\(\))?) - (\w+)\2(?![\w(])/, to: "{3}{2} - {1}{2}", loose: 1 },
    { id: "sorted-the-other-way", l: "rust", d: "sorted the other way round", find: /\b(\w+)((?:\.\w+)*)\.cmp\(&(\w+)\2\)/, to: "{3}{2}.cmp(&{1}{2})", loose: 1 },
    { id: "sorted-the-other-way", l: "java", d: "sorted the other way round", find: /\.compare\(([^,()\n]+(?:\(\))?), ([^,()\n]+(?:\(\))?)\)/, to: ".compare({2}, {1})", loose: 1 },
    { id: "sorted-the-other-way", l: JS, d: "sorted the other way round", find: /\b([\w.]+)\.localeCompare\(([\w.]+)\)/, to: "{2}.localeCompare({1})", loose: 1 },
    { id: "sorted-the-other-way", l: "ruby", d: "sorted the other way round", find: /([\w.\[\]:]+) <=> ([\w.\[\]:]+)/, to: "{2} <=> {1}", loose: 1 },
    { id: "sorted-the-other-way", l: "python", d: "sorted the other way round", find: /, reverse=True\)/, to: ")", loose: 1 },
    { id: "sorted-the-other-way", l: "python", d: "sorted the other way round", find: /(\bsorted\([^\n]*|\.sort\([^\n]*)\)$/, no: "reverse=True", to: ["{1}, reverse=True)"], loose: 1 },
    { id: "first-one-counts", l: CURLY.replace("rust", ""), d: "the first one that fits counts, not the last", find: /^([ \t]+\w+ = [^;=\n]+;)[ \t]*\n(?=[ \t]*\}[ \t]*\n[ \t]*\})/, has: "\\b(?:for|while)\\b", to: "{1} break;\n", loose: 1 },
    { id: "first-one-counts", l: "python", d: "the first one that fits counts, not the last", find: /^([ \t]+)if [^\n]*:\n([ \t]+)\w+ = [^\n=]+$/, has: "\\b(?:for|while)\\b", to: "{0}\n{2}break", loose: 1 },
    { id: "written-over", l: "go", d: "each new one is added, not put in the place of the others", find: /\b(\w+\[[^\]\n]+\]) = \[\][\w.*]+\{([^{}\n]+)\}/, to: "{1} = append({1}, {2})" },
    { id: "written-over", l: "python", d: "each new one is added, not put in the place of the others", find: /^([ \t]+)(\w+)\[([^\]\n]+)\] = \[([^\[\]\n]+)\][ \t]*$/, to: "{1}{2}.setdefault({3}, []).append({4})" },
    { id: "written-over", l: JS, d: "each new one is added, not put in the place of the others", find: /^([ \t]+)(\w+)\[([^\]\n]+)\] = \[([^\[\]\n]+)\];?[ \t]*$/, to: "{1}({2}[{3}] = {2}[{3}] || []).push({4});" },
    { id: "written-over", l: JS, d: "each new one is added, not put in the place of the others", find: /\b(\w+)\.set\(([^,\n]+), \[([^\[\]\n]+)\]\);?/, to: "{1}.set({2}, [...({1}.get({2}) || []), {3}]);" },
    { id: "written-over", l: "ruby", d: "each new one is added, not put in the place of the others", find: /^([ \t]+)(\w+)\[([^\]\n]+)\] = \[([^\[\]\n]+)\][ \t]*$/, to: "{1}({2}[{3}] ||= []) << {4}" },
    { id: "written-over", l: "java", d: "each new one is added, not put in the place of the others", find: /\b(\w+)\.put\(([^,\n]+), new ArrayList<>\((?:List|Arrays)\.(?:of|asList)\(([^()\n]+)\)\)\);/, to: "{1}.computeIfAbsent({2}, k -> new ArrayList<>()).add({3});" },
    { id: "counted-in-the-wrong-order", l: "all", d: "first divided, then taken away", find: /\(\(([\w.]+) - ([\w.$]+)\) \/ ([\w.$]+)\) \* ([\w.]+)/, to: ["{1} - ({2} / {3}) * {4}"] },
    { id: "counted-in-the-wrong-order", l: "all", d: "first divided, then taken away", find: /\(([\w.$]+) ([-+]) ([\w.$]+)\) ([*\/]) (?=[\w.$(])/, to: "{1} {2} {3} {4} ", loose: 1 },
    { id: "counted-in-the-wrong-order", l: "all", d: "`{1} {2} {3}` comes first", find: /\b([\w.$]+) ([-+]) \(([\w.$]+) \* ([^()\n]+)\)/, to: "(({1} {2} {3}) * {4})", loose: 1 },
    { id: "counted-in-the-wrong-order", l: "all", d: "`{1} {2} {3}` comes first", find: /(?<![\w.*\/)] ?|[*\/] )([\w.$]+) ([-+]) ([\w.$]+) ([*\/]) (?=[\w.$(])/, to: "({1} {2} {3}) {4} ", loose: 1 },
    { id: "rest-thrown-away", l: "c cpp java go rust ruby bash", d: "divided too early: the rest is lost before it is multiplied", find: /([\w.$]+) \* \(([\w.$]+) \/ ([\w.$]+)\)/, to: "({1} * {2}) / {3}" },
    { id: "rest-thrown-away", l: "c cpp java go rust ruby bash", d: "divided too early: the rest is lost before it is multiplied", find: /\(?([\w.$]+) \/ ([\w.$]+)\)? \* ([\w.$]+)/, to: "({1} * {3}) / {2}", loose: 1 },
    { id: "rest-thrown-away", l: "rust", d: "two whole numbers are divided before they become a fraction", find: /\(([\w.]+(?:\(\))?) \/ ([\w.]+(?:\(\))?)\) as (f64|f32)/, to: "({1} as {3} / {2} as {3})" },
    { id: "rest-thrown-away", l: "go", d: "two whole numbers are divided before they become a fraction", find: /float64\(([^()\n\/]+(?:\([^()\n]*\))?) ?\/ ?([^()\n\/]+(?:\([^()\n]*\))?)\)/, to: "float64({1}) / float64({2})" },
    { id: "rest-thrown-away", l: CC + " java", d: "two whole numbers are divided before they become a fraction", find: /\((double|float)\)\s*\(([^()\n\/]+(?:\(\))?) ?\/ ?([^()\n\/]+(?:\(\))?)\)/, to: "(({1}) {2} / {3})" },
    { id: "rest-thrown-away", l: "cpp", d: "two whole numbers are divided before they become a fraction", find: /static_cast<(double|float)>\(([^()\n\/]+(?:\(\))?) ?\/ ?([^()\n\/]+(?:\(\))?)\)/, to: "static_cast<{1}>({2}) / {3}" },
    { id: "callers-list", l: JS, d: "`{4}` is the caller's own", find: /^([ \t]*)(const|let) (\w+(?::[^=\n]+)?) = ([a-zA-Z_]\w*);[ \t]*$/, has: "[(,]\\s*(?:readonly )?{4}\\s*[:,)=]", no: "\\b{4}\\s*:\\s*(?:number|string|boolean)\\b|^\\d", to: "{1}{2} {3} = structuredClone({4});" },
    { id: "nothing-there", l: "cpp", d: "`{1}` may not have that key", error: /map::at|out_of_range/, find: /\b(\w+)\.at\(([^()\n]+)\)/, to: ["({1}.count({2}) ? {1}.at({2}) : -1)", "({1}.count({2}) ? {1}.at({2}) : 0)"] },
    { id: "looking-puts-in", l: "cpp", d: "asking for a key with [] puts it in", find: /\b(if \(!?\s*)(\w+)\[([^\]\n]+)\]/, has: "map<[^;\\n]*>&?\\s+{2}\\b", to: "{1}{2}.count({3}) && {2}[{3}]" },
    { id: "ask-it-by-its-door", l: "cpp", d: "`{s1}` is private: the class has a function for it", error: /[\w:]+::(\w+).? is private|.(\w+). is a private member/, find: /\.(\w+?)_\b(?!\w|\()/, has: "\\b{1}\\(\\) *(?:const)?", to: ".{1}()" },
    { id: "only-a-copy", l: "cpp", d: "the function changes a copy of `{3}`", find: /([(,]\s*)((?:std::)?(?:vector|map|unordered_map|set|unordered_set|string|deque|list|array)(?:<[^()&\n]*>)?|[A-Z]\w*) (\w+)(?=\s*[,)][^;\n]*(?:\{|$))/, to: "{1}{2}& {3}", loose: 1 },
    { id: "only-a-copy", l: "cpp", d: "the loop changes a copy of each `{1}`", find: /\bfor \((?:const )?auto (\w+) :/, to: "for (auto& {1} :", loose: 1 },
    { id: "only-a-copy", l: "go", d: "the method changes a copy of `{1}`", find: /^func \((\w+) ([A-Z]\w*|[a-z]\w*)\) /, has: "\\b{1}\\.\\w+(?:\\[[^\\]\\n]*\\])?\\s*(?:=(?!=)|\\+=|-=|\\+\\+|--)", to: "func ({1} *{2}) " },
    { id: "only-a-copy", l: "go", d: "the loop changes a copy of each `{2}`", find: /^([ \t]*)for _, (\w+) := range (\w+) \{[ \t]*$/, has: "\\b{2}\\.\\w+\\s*(?:=(?!=)|\\+=|-=|\\+\\+|--)", to: "{1}for i{2} := range {3} {\n{1}\t{2} := &{3}[i{2}]" },
    { id: "only-a-copy", l: "go", d: "every entry shares the same `{2}`", find: /\b(\w+ = append\(\w+, )(\w+)\)/, other: "\\b{2}\\s*:=\\s*(?:make\\()?(\\[\\][\\w.*]+)", to: "{1}append({o1}(nil), {2}...))" },
    { id: "below-nothing", l: "c cpp java rust", d: "below 0 there is nothing left", find: /\breturn (\w+(?:\.\w+)?) - (\w+(?:\.\w+)?);/, to: ["return {1} > {2} ? {1} - {2} : 0;", "return {2} > {1} ? {2} - {1} : 0;"], loose: 1 },
    { id: "wrong-way-round", l: "rust", d: "what is taken from what", find: /\b([\w.]+)\.(saturating_sub|wrapping_sub|checked_sub|abs_diff)\(([\w.]+)\)/, to: "{3}.{2}({1})" },
    { id: "starts-too-high", l: CC, d: "with only values below 0, 0 is never beaten", find: /\b(int|long) (\w*max\w*) = 0;/i, to: "{1} {2} = -2147483647 - 1;", loose: 1 },
    { id: "starts-too-high", l: "java", d: "with only values below 0, 0 is never beaten", find: /\b(int|long|double) (\w*max\w*) = 0;/i, to: "{1} {2} = Integer.MIN_VALUE;", loose: 1 },
    { id: "starts-too-high", l: JS, d: "with only values below 0, 0 is never beaten", find: /\blet (\w*max\w*|\w*best\w*|\w*peak\w*)((?::[^=\n]+)?) = 0;/i, to: "let {1}{2} = -Infinity;", loose: 1 },
    { id: "starts-too-high", l: "python", d: "with only values below 0, 0 is never beaten", find: /^([ \t]*\w*(?:max|best|peak)\w*) = 0$/, to: "{1} = float('-inf')", loose: 1 },
    { id: "starts-too-high", l: "go", d: "with only values below 0, 0 is never beaten", find: /\b(\w*(?:max|best|peak)\w*) := 0$/i, to: "{1} := -1 << 31", loose: 1 },
    { id: "starts-too-high", l: "rust", d: "with only values below 0, 0 is never beaten", find: /\blet mut (\w*(?:max|best|peak)\w*)(: (i32|i64))? = 0;/, to: "let mut {1}{2} = i32::MIN;", loose: 1 },
    { id: "starts-too-high", l: "bash", d: "with only values below 0, 0 is never beaten", find: /\b(\w*(?:max|best|peak)\w*)=0\b/, to: "{1}=-999999999", loose: 1 },
    { id: "starts-too-high", l: "ruby", d: "with only values below 0, 0 is never beaten", find: /^([ \t]*\w*(?:max|best|peak)\w*) = 0$/, to: "{1} = -Float::INFINITY", loose: 1 },
    { id: "starts-too-low", l: CC, d: "nothing is below 0: the smallest is never found", find: /\b(int|long) (\w*min\w*) = 0;/i, to: "{1} {2} = 2147483647;", loose: 1 },
    { id: "starts-too-low", l: "java", d: "nothing is below 0: the smallest is never found", find: /\b(int|long|double) (\w*min\w*) = 0;/i, to: "{1} {2} = Integer.MAX_VALUE;", loose: 1 },
    { id: "starts-too-low", l: JS, d: "nothing is below 0: the smallest is never found", find: /\blet (\w*min\w*)((?::[^=\n]+)?) = 0;/i, to: "let {1}{2} = Infinity;", loose: 1 },
    { id: "starts-too-low", l: "python", d: "nothing is below 0: the smallest is never found", find: /^([ \t]*\w*min\w*) = 0$/, to: "{1} = float('inf')", loose: 1 },
    { id: "never-made", l: "go", d: "the map `{1}` was never made", error: /assignment to entry in nil map/, find: /\bvar (\w+) (map\[[^\]\n]+\][\w.*\[\]]+)[ \t]*$/, to: "{1} := make({2})" },
    { id: "never-made", l: "go", d: "the map `{2}` was never made", error: /assignment to entry in nil map/, find: /^([ \t]*)(\w+(?:\.\w+)*)(\[[^\]\n]+\])(\[[^\]\n]+\])\s*(?:=|\+=|\+\+)/, other: "map\\[[^\\]\\n]+\\](map\\[[^\\]\\n]+\\][\\w.*]+)", to: "{1}if {2}{3} == nil { {2}{3} = make({o1}) }\n{0}" },
    { id: "ask-before", l: "go", d: "it may be of another type: ask with `ok`", error: /interface conversion/, find: /\bif (\w+) := ([\w.\[\]]+\.\([\w.*\[\]]+\)); [^{\n]+\{/, to: "if {1}, ok := {2}; ok {" },
    { id: "ask-before", l: "go", d: "it may be of another type: ask with `ok`", error: /interface conversion/, find: /^([ \t]*)(\w+) := ([\w.\[\]"]+\.\([\w.*\[\]]+\))[ \t]*$/, to: "{1}{2}, _ := {3}" },
    { id: "day-month", l: "go", d: "Go's layout is 2006-01-02: 01 is the month, 02 the day", error: /parsing time|month out of range|day out of range/, find: /2006([-\/.])02\1(?=01)01/, to: "2006{1}01{1}02" },
    { id: "day-month", l: "go", d: "Go's layout is 2006-01-02: 01 is the month, 02 the day", error: /parsing time|month out of range|day out of range/, find: /\b(0[12])([-\/.])(0[12])\2(2006)/, to: "{3}{2}{1}{2}{4}" },
    { id: "the-part-not-the-line", l: "go python java rust ruby", d: "the number is one part of the line, not all of it", error: /invalid (?:syntax|literal|digit|value)|NumberFormat/, find: /\b(Atoi|int|float|parseInt|parseLong|parseDouble|Integer|Float)\((\w+)(?=[),])/, other: "\\b(\\w+)\\s*:?=\\s*[^\\n]*(?:[sS]plit|Fields)", differ: ["2", "o1"], to: ["{1}({o1}[1]", "{1}({o1}[0]"] },
    { id: "unit-behind-the-number", l: "java", d: "there are letters behind the number", error: /NumberFormatException/, find: /\b(Integer\.parseInt|Long\.parseLong|Double\.parseDouble)\(([^()\n]+(?:\(\))?)\)/, to: "{1}({2}.replaceAll(\"[^0-9.\\\\-]\", \"\"))" },
    { id: "unit-behind-the-number", l: "rust", d: "there are letters behind the number", error: /ParseIntError|ParseFloatError|InvalidDigit/, find: /\.parse(::<\w+>)?\(\)/, to: ".trim_end_matches(|c: char| !c.is_ascii_digit()).parse{1}()" },
    { id: "unit-behind-the-number", l: "go", d: "there are letters behind the number", error: /invalid syntax/, find: /\bstrconv\.(Atoi|ParseFloat|ParseInt)\(([^(),\n]+(?:\([^()\n]*\))?)/, has: "\"strings\"", to: "strconv.{1}(strings.TrimRight({2}, \"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ% \")" },
    { id: "unit-behind-the-number", l: "python", d: "there are letters behind the number", error: /invalid literal for int|could not convert string to float/, find: /\b(int|float)\(([\w.\[\]]+(?:\.strip\(\))?)\)/, to: "{1}({2}.rstrip('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ% '))" },
    { id: "nothing-there", l: "rust", d: "it may not be there: then a value of its own", error: /unwrap\(\)` on a `None`/, find: /\*?([\w.]+\.get\([^()\n]*(?:\(\))?\))\.unwrap\(\)/, to: ["{1}.copied().unwrap_or(-1)", "{1}.copied().unwrap_or(0)", "{1}.cloned().unwrap_or_default()"] },
    { id: "nothing-there", l: "rust", d: "it may not be there: then a value of its own", error: /unwrap\(\)` on a(?:n `Err`| `None`)|expect/, find: /\.(?:unwrap\(\)|expect\([^()\n]*\))/, to: [".unwrap_or_default()", ".unwrap_or(0)", ".unwrap_or(-1)"] },
    { id: "only-the-first", l: "rust", d: "only the first place is replaced", find: /\.replacen\((.+?), 1\)/, to: ".replace({1})" },
    { id: "only-the-first", l: JS, d: "only the first place is replaced", find: /\.replace\((?=["'`\w])/, to: ".replaceAll(", loose: 1 },
    { id: "only-the-first", l: "ruby", d: "only the first place is replaced", find: /\.sub(!?)\(/, to: ".gsub{1}(" },
    { id: "only-the-first", l: "java", d: "only the first place is replaced", find: /\.replaceFirst\(/, to: ".replaceAll(" },
    { id: "only-the-first", l: "python", d: "only the first place is replaced", find: /(\.replace\([^()\n]*), 1\)/, to: "{1})" },
    { id: "only-the-first", l: "go", d: "only the first place is replaced", find: /(strings\.Replace\([^\n]*), 1\)/, to: "{1}, -1)" },
    { id: "only-the-first", l: "bash", d: "only the first place is replaced", find: /\$\{(\w+)\/(?![\/#%])/, to: "${{1}//", loose: 1 },
    { id: "maybe-null", l: "java", d: "`{3}` may be null", error: /NullPointerException/, find: /^([ \t]*)(String \w+) = (\w+)\.(\w+\(\));/, to: "{1}{2} = {3} == null ? \"\" : {3}.{4};" },
    { id: "borrowed-while-changed", l: "java", d: "`{2}` changes while it is gone through: go through a copy", error: /ConcurrentModification/, find: /\bfor \(([^:;()\n]+) : (\w+(?:\.\w+\(\))?)\)/, to: "for ({1} : new java.util.ArrayList<>({2}))" },
    { id: "borrowed-while-changed", l: "python", d: "`{2}` changes while it is gone through: go through a copy", find: /\bfor (\w+(?:, \w+)?) in (\w+(?:\.(?:items|keys|values)\(\))?):/, has: "\\b(?:\\w+\\.(?:remove|pop)\\(|del \\w+\\[)", to: "for {1} in list({2}):" },
    { id: "borrowed-while-changed", l: "ruby", d: "`{1}` changes while it is gone through: go through a copy", find: /\b(\w+)\.(each\w*)\b/, has: "\\b{1}\\.(?:delete|delete_at|shift|pop|push)\\b|\\b{1} <<", to: "{1}.dup.{2}" },
    { id: "too-small-for-it", l: "java cpp", d: "`{1}` grows past what an int can hold", find: /\bint (\w+) = 0;/, has: "\\b{1}\\s*(?:\\+=|\\*=|=\\s*{1}\\s*[*+])", to: "long {1} = 0;", loose: 1 },
    { id: "too-small-for-it", l: "java cpp c", d: "the product is worked out as int", find: /(= |return |\+= )(\w[\w.]*(?:\(\))?) \* (?=[\w(])/, has: "\\blong\\b", to: ["{1}1L * {2} * ", "{1}(long) {2} * "], loose: 1 },
    { id: "a-dot-is-any-letter", l: "java", d: "`split` and `replaceAll` take a pattern, and there {1} means something else", find: /\.(split|replaceAll|replaceFirst)\("([.|*+?^$()\[\]{}])"/, to: ".{1}(\"\\\\{2}\"" },
    { id: "is-not-that-type", l: "java", d: "a text is not cast into a number, it is read", error: /ClassCastException/, find: /\((Integer|Long|Double)\) (\w+(?:\.\w+\([^()\n]*\))?)/, to: ["{1}.valueOf({2}.toString())"] },
    { id: "is-not-that-type", l: "java", d: "a number is not cast into a text, it is written out", error: /ClassCastException/, find: /\(String\) (\w+(?:\.\w+\([^()\n]*\))?)/, to: "String.valueOf({1})" },
    { id: "never-gets-there", l: "c cpp java " + JS, d: "the condition keeps the last one out", find: /^([ \t]*)if (\((?:[^()\n]|\([^()\n]*\))*\)) (?:\{ ?)?((?!return\b|continue\b|break\b|throw\b)[a-zA-Z_$][^\n{}]*(?:\{[^{}\n]*\}[^{}\n]*)*;)(?: ?\})?[ \t]*$/, to: "{1}{3}", loose: 1 },
    { id: "never-gets-there", l: "go rust", d: "the condition keeps the last one out", find: /^([ \t]*)if ([^\n{;]+) \{ ((?!return\b|continue\b|break\b)[^\n{}]*(?:\{[^{}\n]*\}[^{}\n]*)*?) \}[ \t]*$/, to: "{1}{3}", loose: 1 },
    { id: "never-gets-there", l: "bash", d: "the condition keeps the last one out", find: /^([ \t]*)if (\(\([^\n]*?\)\)|\[\[?[^\n]*?\]\]?); then ((?!return\b|continue\b|break\b|exit\b)\S[^\n]*?); fi[ \t]*$/, to: "{1}{3}", loose: 1 },
    { id: "never-gets-there", l: "python", d: "the condition keeps it out", find: /^([ \t]*)if [^\n]*:\n[ \t]+((?!return\b|continue\b|break\b|raise\b)[^\n]+)$(?!\n[ \t]*el)/, to: "{1}{2}", loose: 1 },
    { id: "rounded-twice", l: JS, d: "`{1}` is rounded before the sum is worked out", find: /Math\.round\((\w+(?:\.\w+)?) \* (10+)\) \/ \2/, to: "{1}" },
    { id: "rounded-twice", l: "python", d: "`{1}` is rounded before the sum is worked out", find: /\bround\((\w+(?:\.\w+)?), \d\)(?= [*\/])/, to: "{1}" },
    { id: "counting-ends-it", l: "bash", d: "`(( {2} ))` says 1 when it was 0, and `set -e` ends the script there", find: /^([ \t]*)\(\(\s*(\w+(?:\+\+|--)|[^()\n]*[-+*\/]?=[^()\n]*)\s*\)\)[ \t]*$/, has: "\\bset -[a-z]*e", to: "{1}(( {2} )) || true" },
    { id: "nothing-found-ends-it", l: "bash", d: "nothing found is no failure", find: /^([ \t]*\w+="?\$\([^\n]*\bgrep\b[^\n]*?)(\)"?)[ \t]*$/, has: "\\bset -[a-z]*e", to: "{1} || true{2}" },
    { id: "one-too-early", l: "c cpp java go bash " + JS, d: "the last one is left out", find: /< ?(\$?[\w.\[\]{}#@()]*\w[\w.\[\]{}#@()]*) ?- ?1(?=\s*[;){])/, to: "<{1}", loose: 1 },
    { id: "no-end-to-it", l: CC, d: "a struct ends with `;`", error: /expected .;/, find: /^((?:struct|class|enum|union)\b[^;()\n]*\{[^}]*\n\})[ \t]*$/, to: "{1};" },
    { id: "not-that-many", l: "go", d: "there are fewer than {3}", error: /slice bounds out of range/, find: /\b(\w+)\[(\w*):(\w+)\]/, to: "{1}[{2}:min({3}, len({1}))]" },
    { id: "reads-the-number", l: JS, d: "read as a decimal number", find: /\bparseInt\(([^,()\n]+(?:\([^()\n]*\))?)(?:, (?:0|2|8|16))?\)/, to: "parseInt({1}, 10)", loose: 1 },
    { id: "reads-the-number", l: JS, d: "`map` hands `parseInt` the place as well", find: /\.map\(parseInt\)/, to: ".map((x) => parseInt(x, 10))" },
    { id: "every-one-and-any-case", l: JS, d: "without `g` only the first, without `i` only that case", find: /(\.(?:replace|match|matchAll)\(\/(?:[^\/\n\\]|\\.)+\/)([gim]*)(?=[,)])/, to: ["{1}g", "{1}gi", "{1}{2}i"], loose: 1 },
    { id: "every-one-and-any-case", l: JS + " ruby", d: "without `i` only that case", find: /(= \/(?:[^\/\n\\]|\\.)+\/)([gm]*)(?=[;\n])/, to: ["{1}{2}i", "{1}g{2}"], loose: 1 },
    { id: "every-one-and-any-case", l: "bash", d: "without -i only that case, without -w parts of words too", find: /\bgrep (?=[-"'$\w])/, to: ["grep -i ", "grep -w ", "grep -E ", "grep -F "], loose: 1 },
    { id: "the-pointer-not-the-list", l: "c", d: "inside a function `{1}` is a pointer: its size is not the list's", find: /\bsizeof\s*\(?(\w+)\)?\s*\/\s*sizeof\s*\(?(?:\*\1|\1\[0\]|\w+)\)?/, other: "\\b(?:int|size_t|unsigned)\\s+(n|len|count|size|length|num\\w*|\\w+_len|n_\\w+)\\b", to: "{o1}" },
    { id: "same-place-not-same-text", l: "c", d: "`==` compares the places, not the texts", find: /([\w.\->\[\]]+) (==|!=) ("[^"\n]*")/, to: "strcmp({1}, {3}) {2} 0" },
    { id: "same-place-not-same-text", l: "c cpp", d: "`strcmp` says 0 when they are the same", find: /(if \(|&& |\|\| |return )(!?)((?:strcmp|strncmp|strcasecmp)\([^()\n]*\))(?! *[=!<>])/, to: ["{1}{3} == 0", "{1}{3} != 0"] },
    { id: "same-place-not-same-text", l: "java", d: "`==` compares the places, not the texts", find: /([\w.]+(?:\(\))?(?:\[\w+\])?) (==|!=) ((?:"[^"\n]*")|\w+\.\w+\(\))/, to: ["{3}.equals({1})", "!{3}.equals({1})"] },
    { id: "frozen", l: "ruby", d: "the text is frozen: change a copy", error: /can't modify frozen/, find: /= ("[^"\n]*"|'[^'\n]*'|[A-Z][A-Z_]+)[ \t]*$/, to: "= {1}.dup" },
    { id: "wraps-around", l: "rust", d: "it grows past what the type can hold", error: /attempt to (?:add|multiply|subtract) with overflow/, find: /\b(\w+) \* (\w+)\b/, to: ["{1}.wrapping_mul({2})", "{1}.saturating_mul({2})"] },
    { id: "everything-else", l: "rust", d: "the case for everything else is missing", error: /non-exhaustive patterns/, find: /^([ \t]*)([^\n]*=> )([^\n]*?),?[ \t]*\n([ \t]*)\}/, to: "{1}{2}{3},\n{1}_ => {3},\n{4}}" }
  ];

  /* ---------- what a pattern cannot say: rules that read the program ---------- */
  function ind(t) { return /^[ \t]*/.exec(t)[0]; }
  var WHOLE = [
    /* a case that runs on into the next one */
    function (ctx, F, put) {
      if (!/^(?:c|cpp|java|javascript|typescript)$/.test(ctx.lang)) return;
      for (var i = 1; i < F.L.length; i++) {
        if (!/^\s*(?:case\b[^\n]*:|default\s*:)/.test(F.L[i]) || /->/.test(F.L[i])) continue;
        var j = i - 1; while (j > 0 && !F.L[j].trim()) j--;
        var t = F.L[j]; if (/^\s*(?:case\b.*:|default\s*:)\s*$|\bswitch\b.*\{\s*$|\b(?:break|return|continue|throw|goto|exit)\b/.test(t) || /fall\s*through/i.test(t)) continue;
        if (/^\s*\}\s*$/.test(t) && j > 0 && /\b(?:break|return|continue|throw)\b/.test(F.L[j - 1]) && ind(t).length <= ind(F.L[i]).length) continue;
        var oneLine = /^(\s*(?:case\b[^:]*(?:'[^']*')?[^:]*|default\s*):\s*)(\S.*)$/.exec(t);
        if (oneLine) put(0, "runs-on", "the case runs on into the next one", j + 1, 1, [t.replace(/\s*$/, "") + " break;"]);
        else put(0, "runs-on", "the case runs on into the next one", j + 2, 0, [(/^\s*\}/.test(t) && ind(t).length <= ind(F.L[i]).length ? ind(F.L[i]) + "    " : ind(t)) + "break;"]);
      }
    },
    /* a total that is shown for one group and never starts again at 0 for the next */
    function (ctx, F, put) {
      var L = F.L, sum = Object.create(null), l = ctx.lang, m;
      L.forEach(function (t, i) { if ((m = /^\s*(?:int|long|double|float|size_t|unsigned|let|var|let mut|auto|local)?\s*(\w+)(?:\s*:\s*\w+)?\s*:?=\s*(0(?:\.0+)?|""|''|\[\]|\{\})\s*;?\s*$/.exec(t))) (sum[m[1]] = sum[m[1]] || { zero: m[2], at: [] }).at.push(i); });
      Object.keys(sum).forEach(function (v) {
        if (sum[v].at.length !== 1) return; var e = K.esc(v), adds = new RegExp("(?:^|[^\\w.])\\$?" + e + "\\s*(?:\\+=|\\+\\+|<<|=\\s*\\$?\\(*\\s*\\$?" + e + "\\s*[+])|(?:\\+\\+|\\(\\(\\s*)" + e + "\\b"); if (!L.some(function (t) { return adds.test(t); })) return;
        var zeroAt = sum[v].at[0], zi = ind(L[zeroAt]).length, n = 0;
        for (var i = zeroAt + 1; i < L.length && n < 3; i++) {
          if (ind(L[i]).length <= zi || !new RegExp("\\b" + e + "\\b").test(L[i]) || adds.test(L[i]) || !/print|puts|echo|log|cout|push|append|add\(|write|\]\s*=|fmt\./i.test(L[i])) continue;
          n++; put(1, "starts-again", "`" + v + "` starts again at " + sum[v].zero + " for the next one", i + 2, 0, [ind(L[i]) + v + (l === "bash" ? "=" : " = ") + sum[v].zero + (/^(?:python|ruby|bash|go)$/.test(l) ? "" : ";")]);
        }
      });
    },
    /* too few arguments in a call: the one that is missing has the name the function gives it */
    function (ctx, F, put) {
      var m = /too few arguments to function .(\w+)|too few arguments (?:in call )?to .?(\w+)|missing \d+ required positional arguments?: '(\w+)'|not enough arguments in call to (\w+)|function .?(\w+).? takes \d+ arguments? but|arguments? (?:but|were)[\s\S]*?\bfn (\w+)\(/.exec(ctx.text || ""); if (!m) return;
      var f = m[1] || m[2] || m[4] || m[5] || m[6]; if (!f) return; var e = K.esc(f), def = null;
      F.L.forEach(function (t) { var d = new RegExp("(?:^|[\\s*&])" + e + "\\s*\\(([^()]*)\\)\\s*(?:const\\s*)?(?:\\{|->|\\w+ \\{|$)").exec(t); if (d && !def && !/^\s*return\b/.test(t)) def = d[1]; }); if (!def) return;
      var names = def.split(",").map(function (p) { p = p.trim().split(":")[0].trim(); var x = ctx.lang === "go" ? /^(\w+)/.exec(p) : /(\w+)\s*(?:\[\s*\])?$/.exec(p); return x ? x[1] : ""; });
      F.L.forEach(function (t, i) {
        var c = new RegExp("\\b" + e + "\\(([^()]*)\\)").exec(t); if (!c || t.indexOf(def) >= 0) return; var have = c[1].trim() ? c[1].split(",").map(function (x) { return x.trim(); }) : []; if (have.length !== names.length - 1) return;
        var head = -1; for (var h = i - 1; h >= 0; h--) if (F.L[h].trim() && ind(F.L[h]).length < ind(t).length && /\(.*\)/.test(F.L[h]) && !/^\s*(?:if|for|while|switch|else|\})/.test(F.L[h])) { head = h; break; }
        var own = []; (F.L.slice(Math.max(0, head), i).join("\n").replace(/^[^(]*\(/, "").match(/\b[a-z_]\w*\b/g) || []).forEach(function (x) { if (own.indexOf(x) < 0 && have.indexOf(x) < 0 && x !== f && !K.keyword(x, ctx.lang) && new RegExp("\\b" + x + "\\s*[,):;=]").test(F.L.slice(Math.max(0, head), i).join("\n"))) own.push(x); });
        var tries = []; names.forEach(function (n, k) { if (own.indexOf(n) >= 0) tries.unshift({ n: n, k: k }); }); own.slice(0, 4).forEach(function (n) { names.forEach(function (x, k) { if (n !== x) tries.push({ n: n, k: k }); }); });
        tries.slice(0, 10).forEach(function (o) { var a = have.slice(); a.splice(o.k, 0, o.n); put(0, "one-argument-short", "`" + f + "` also needs `" + o.n + "`", i + 1, 1, [t.slice(0, c.index) + f + "(" + a.join(", ") + ")" + t.slice(c.index + c[0].length)]); });
      });
    },
    /* a counter of open brackets that falls below 0: closed before it was opened */
    function (ctx, F, put) {
      F.L.forEach(function (t, i) {
        var m = /^(\s*)(.*?)\b(depth|level|open|balance|bal|cnt|count)\s*(?:--|-= ?1)\s*;?(\s*\}?)\s*$|^(\s*)(.*?)\(\(\s*(depth|level|open|balance|bal|cnt|count)\s*(?:--|-=1|-= 1)\s*\)\)\s*$/.exec(t); if (!m) return; var v = m[3] || m[7], w = m[1] != null ? m[1] : m[5];
        if (F.L.slice(i, i + 3).some(function (x) { return new RegExp("\\b" + v + "\\s*(?:<\\s*0|-lt 0)").test(x); })) return;
        var no = null; F.L.forEach(function (x) { var r = /\breturn (false|False|0|1|-1|"BAD"|nil)\b/.exec(x); if (r && !no) no = r[1]; }); no = no || ({ c: "0", python: "False", bash: "1" })[ctx.lang] || "false";
        var row = ctx.lang === "python" ? [w + "if " + v + " < 0:", w + "    return " + no] : ctx.lang === "ruby" ? [w + "return " + no + " if " + v + " < 0"] : ctx.lang === "bash" ? [w + "if (( " + v + " < 0 )); then return 1; fi"] : /^(?:rust|go)$/.test(ctx.lang) ? [w + "if " + v + " < 0 { return " + no + (ctx.lang === "rust" ? "; }" : " }")] : [w + "if (" + v + " < 0) return " + no + ";"];
        if (/\{|\bthen\b/.test(m[2] || m[6] || "") || /\}/.test(m[4] || "")) put(0, "closed-before-opened", "`" + v + "` may not fall below 0", i + 2, 0, row); else put(0, "closed-before-opened", "`" + v + "` may not fall below 0", i + 2, 0, row);
      });
    },
    /* the last group of a loop that writes a group when the next one begins */
    function (ctx, F, put) {
      var L = F.L;
      for (var i = 1; i < L.length; i++) {
        if (!/\b(?:push|push_str|push_back|append|add|WriteString|write|print|puts|echo|printf|println)\b|<<|\+=/.test(L[i]) || /^\s*(?:for|while|if)\b/.test(L[i])) continue;
        var w = ind(L[i]).length, reset = false; for (var j = i + 1; j < Math.min(L.length, i + 4) && L[j].trim() && ind(L[j]).length >= w; j++) if (/^\s*\$?\(*\w+\)*\s*=\s*(?:1|0|""|''|\[\]|\w+|vec!\[\]|String::new\(\)|new \w+[^;]*)\s*;?\s*$/.test(L[j])) reset = true; if (!reset) continue;
        var head = -1; for (var k = i - 1; k >= 0; k--) if (L[k].trim() && ind(L[k]).length < w && /^\s*(?:for|while|until|loop)\b|\beach\w*\b.*(?:do|\{)|\.forEach\(/.test(L[k])) { head = k; break; } if (head < 0) continue;
        var hw = ind(L[head]), end = L.length; for (k = head + 1; k < L.length; k++) if (L[k].trim() && ind(L[k]).length <= hw.length) { end = ctx.lang === "python" ? k : k + 1; break; }
        var row = hw + L[i].trim(); if (L.slice(end, end + 5).some(function (x) { return x.indexOf(L[i].trim()) >= 0; })) continue;
        put(0, "last-group-forgotten", "the last group is never written: no other one comes after it", end + 1, 0, [row]);
      }
    },
    /* a name that is not there, and one that shares a word with it */
    function (ctx, F, put) {
      var m = /(?:name '|ReferenceError: |cannot find symbol[\s\S]*?symbol:\s+variable |undefined local variable or method [`']|undefined: |cannot find value `|use of undeclared identifier '|was not declared in this scope[\s\S]{0,0}|Cannot find name ')(\w+)|['‘](\w+)['’] (?:undeclared|was not declared)/.exec(ctx.text || ""); var bad = m && (m[1] || m[2]); if (!bad) return;
      function parts(x) { return x.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split("_").filter(function (y) { return y.length > 2; }); }
      var mine = parts(bad), seen = Object.create(null), near = []; (F.L.join("\n").match(/\b[A-Za-z_]\w*\b/g) || []).forEach(function (x) { if (x === bad || seen[x] || K.keyword(x, ctx.lang)) return; seen[x] = 1; var p = parts(x), n = mine.filter(function (y) { return p.indexOf(y) >= 0; }).length; if (n) near.push({ x: x, n: n / Math.max(p.length, mine.length) }); });
      near.sort(function (a, b) { return b.n - a.n; });
      F.L.forEach(function (t, i) { if (!new RegExp("\\b" + bad + "\\b").test(t)) return; near.slice(0, 4).forEach(function (n) { put(0, "of-the-same-word", "`" + bad + "` is not there; `" + n.x + "` is", i + 1, 1, [t.replace(new RegExp("\\b" + bad + "\\b", "g"), n.x)]); }); });
    },
    /* the wrong one of two that belong together (text and number of the same thing) handed to a function */
    function (ctx, F, put) {
      if (!/cannot convert|incompatible type|mismatched types|no matching function|cannot use|unsupported operand/.test(ctx.text || "") || !ctx.first || ctx.first.file !== F.path) return; var i = ctx.first.line - 1, t = F.L[i]; if (!t) return;
      var all = Object.create(null); F.L.join("\n").replace(/\b[A-Za-z_]\w*\b/g, function (x) { all[x] = 1; return x; });
      (t.match(/\b[a-z]\w*\b/g) || []).forEach(function (x) { Object.keys(all).forEach(function (y) { if (y === x || !(y.indexOf(x) === 0 || x.indexOf(y) === 0) || Math.min(x.length, y.length) < 3 || Math.abs(x.length - y.length) > 6) return; put(0, "its-other-half", "`" + y + "`, not `" + x + "`", i + 1, 1, [t.replace(new RegExp("\\b" + x + "\\b"), y)]); }); });
    }
  ];

  function fill(t, v, esc) { return t.replace(/\{([aos]?\d)\}/g, function (all, k) { return v[k] == null ? "" : esc ? K.esc(String(v[k])) : String(v[k]); }); }
  function groups(v, m, pre) { for (var i = pre ? 1 : 0; i < m.length; i++) v[pre + i] = m[i] == null ? "" : m[i]; return v; }
  function rx(t, v, f) { return new RegExp(fill(t, v, true), "m" + (f || "")); }

  function forms(ctx) {
    var out = [], loose = [], text = String(ctx.text || "");
    ctx.prog.forEach(function (F) {
      var T = F.L.join("\n"), lines = F.L;
      function put(rule, v, from, len, now) {
        var N = (T.slice(0, from) + now + T.slice(from + len)).split("\n"), a = 0, b = lines.length, d = N.length;
        while (a < b && a < d && lines[a] === N[a]) a++;
        while (b > a && d > a && lines[b - 1] === N[d - 1]) { b--; d--; }
        if (a === b && a === d || b - a > 12) return;
        (rule.loose ? loose : out).push(K.cand("form:" + rule.id, fill(rule.d, v, false), F, a + 1, b - a, N.slice(a, d)));
      }
      FORMS.forEach(function (r) {
        if (r.l !== "all" && (" " + r.l + " ").indexOf(" " + ctx.lang + " ") < 0) return;
        var s = r.error ? r.error.exec(text) : null; if (r.error && !s) return;
        var re = new RegExp(r.find.source, "gm" + r.find.flags.replace(/[gm]/g, "")), m, n = 0;
        while ((m = re.exec(T)) && n < 12) {
          if (!m[0].length) { re.lastIndex++; continue; }
          var end = m.index + m[0].length, v0 = groups(s ? groups({}, s, "s") : {}, m, "");
          if (!r.inside) re.lastIndex = Math.max(m.index + 1, end - 1);   /* two forms may share a character */
          if (r.has && !rx(r.has, v0).test(T) || r.no && rx(r.no, v0).test(T) || r.after && !rx(r.after, v0).test(T.slice(end)) || r.before && !rx(r.before, v0).test(T.slice(0, m.index))) continue;
          if (r.once && (T.match(rx(r.once, v0, "g")) || []).length !== 1) continue;
          var tries = [v0];
          if (r.other) {
            tries = []; var ore = rx(r.other, v0, "g"), o, seen = Object.create(null);
            while ((o = ore.exec(T))) { if (!o[0].length) { ore.lastIndex++; continue; } var v = groups(Object.assign({}, v0), o, "o"), k = o.slice(1).join("\u0000"); if (seen[k]) continue; seen[k] = 1; if (!(r.othersNo && rx(r.othersNo, v).test(T))) tries.push(v); }
          }
          tries.forEach(function (v) {
            if (r.differ && v[r.differ[0]] === v[r.differ[1]] || r.equal && v[r.equal[0]] !== v[r.equal[1]] || r.within && !rx(r.within, v).test(m[0])) return;
            [].concat(r.to).forEach(function (to) {
              n++;
              if (!r.at) return put(r, v, m.index, m[0].length, fill(to, v, false));
              var are = rx(r.at, v, "g"), where = r.inside ? m[0] : T, a;
              if (r.all) return put(r, v, m.index, m[0].length, where.replace(are, function () { return fill(to, groups(Object.assign({}, v), [].slice.call(arguments, 0, -2), "a"), false); }));
              while ((a = are.exec(where))) { if (!a[0].length) { are.lastIndex++; continue; } put(r, v, (r.inside ? m.index : 0) + a.index, a[0].length, fill(to, groups(Object.assign({}, v), a, "a"), false)); }
            });
          });
        }
      });
    });
    WHOLE.forEach(function (f) { ctx.prog.forEach(function (F) { try { f(ctx, F, function (kind, id, desc, line, del, ins) { (kind ? loose : out).push(K.cand("form:" + id, desc, F, line, del, ins)); }); } catch (e) { /* one rule that does not fit this text says nothing about the others */ } }); });
    out = out.slice(0, 24); out.loose = loose.slice(0, 60);
    return out;
  }
  R.forms = forms; R.FORMS = FORMS;
  if (typeof module !== "undefined" && module.exports) module.exports = { forms: forms, FORMS: FORMS };
})(typeof window !== "undefined" ? window : globalThis);
