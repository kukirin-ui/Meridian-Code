/* Meridian Diagnostics: code check. Source code is not an error log, and it is not treated as one.
   When what the user pasted is source code, the engine:
     1. names the language (Python, JavaScript, C, C++, shell);
     2. writes the code to one temporary file in Termux (~/.meridian/check) and runs the real tools on it, each under a timeout:
        the interpreter's or compiler's own syntax check, compiler warnings, clang's static analyzer, a linter when one is installed;
     3. adds pattern findings: a short list of well-known mistakes that can be recognised in the text (a secret written into the
        code, SQL built from user input, forEach with an async callback, strcpy into a fixed buffer, a loop one past the end ...).
   Every finding says where it came from: TOOL (the tool's own message) or PATTERN (recognised in the text, not proven by a tool).
   Nothing here rewrites code and nothing claims the code is correct: tools and patterns find what they can find. Logic that
   only shows when the program runs is for the model step (it gets these findings as evidence) and for the user.
   Finding { line, sev ("error"|"warning"|"risk"), source ("tool:<name>"|"pattern"), title, detail, fix, code } */
(function (W) {
  "use strict";
  var D = W.MeridianDiag; if (!D) return;
  var q = D.util.q;
  var LANGS = {
    python: { name: "Python", ext: "py" }, javascript: { name: "JavaScript", ext: "js" }, cpp: { name: "C++", ext: "cpp" }, c: { name: "C", ext: "c" }, shell: { name: "Shell script", ext: "sh" },
    java: { name: "Java", ext: "java" }, kotlin: { name: "Kotlin", ext: "kt" }, json: { name: "JSON", ext: "json" }, yaml: { name: "YAML", ext: "yml" }, env: { name: ".env file", ext: "env" }, sql: { name: "SQL", ext: "sql" }, toml: { name: "TOML", ext: "toml" }
  };

  /* ---------- what was pasted: code, and in which language ---------- */
  /* code copied out of a chat or a web page often keeps its Markdown fence (```sql ... ```): the language is read from inside it,
     and the fence itself is reported as a finding, because a program fed the text as it is fails on it */
  var FENCE = /^\s*```[ \t]*([\w+#.-]*)[ \t]*\n([\s\S]*?)\n?\s*```\s*$/;
  var FENCE_LANG = { py: "python", python: "python", js: "javascript", javascript: "javascript", node: "javascript", c: "c", cpp: "cpp", "c++": "cpp", sh: "shell", bash: "shell", shell: "shell", json: "json", yaml: "yaml", yml: "yaml", env: "env", dotenv: "env", sql: "sql", toml: "toml", java: "java", kt: "kotlin", kotlin: "kotlin", kts: "kotlin" };
  function forLang(k) { return LANGS[k] ? { lang: k, name: LANGS[k].name, ext: LANGS[k].ext, score: 9, picked: true } : null; }
  function detect(text) {
    var fm = String(text || "").replace(/\r/g, "").match(FENCE);
    if (fm) { var inner = detect(fm[2]), tag = (fm[1] || "").toLowerCase(), hinted = FENCE_LANG[tag] || tag;
      if (hinted && (!inner || inner.lang !== hinted)) { var profile = LANGS[hinted] || null; inner = { lang: hinted, name: profile ? profile.name : hinted, ext: profile ? profile.ext : hinted, score: 9, picked: true }; }
      return inner; }
    var t = String(text || "").replace(/\r/g, ""), lines = t.split("\n").filter(function (l) { return l.trim(); });
    if (lines.length < 2 && t.length < 60 && !/[{};]\s*$/.test(t)) return null;
    if (/^Traceback \(most recent call last\)|^[^\S\n]*File "[^"\n]+", line \d+|\bexit \d+[^\S\n]*$|: command not found|^E: |fatal error:|^make(\[\d+\])?: \*\*\*|^\S+:\d+:\d+: (error|warning):/m.test(t)) return null;   /* an error log, not code */
    /* data and config first: they are recognised by their whole shape, not by keywords */
    var body = lines.filter(function (l) { return !/^\s*(#|\/\/|--)/.test(l); }), share = function (re) { return body.length ? body.filter(function (l) { return re.test(l); }).length / body.length : 0; };
    function as(k) { return { lang: k, name: LANGS[k].name, ext: LANGS[k].ext, score: 9 }; }
    var codey = /\b(function|const|let|var|def|class|import|#include|return|public|private|protected|static|package|interface|enum|extends|implements|fun|val|object|suspend|override)\b|=>/.test(t);
    /* TOML: [sections] or [[arrays]] with key = value lines, or key = "quoted" lines only */
    if (!codey && body.length >= 1 && (/^[^\S\n]*\[\[?[\w.\-" ]+\]\]?[^\S\n]*$/m.test(t) && share(/^\s*\[\[?[\w.\-" ]+\]\]?\s*$|^\s*[\w.\-"]+\s*=\s*\S/) >= 0.8 || share(/^\s*[\w.-]+\s*=\s*(?:"[^"\n]*"|'[^'\n]*'|\d[\d._]*|true|false|\[)/) >= 0.8 && share(/^\s*[A-Z_][A-Z0-9_]*\s*=/) < 0.6)) return as("toml");
    if (/^\s*[\[{]/.test(t) && /[\]}],?\s*$/.test(t) && /(?:"[\w$-]+"|'[\w$-]+'|(?<![\w$-])[\w$-]+)\s*:/.test(t) && !codey) return as("json");
    if (!/^#!/.test(t) && body.length >= 2 && share(/^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=\s*[^=]*$/) >= 0.75 && share(/^\s*(?:export\s+)?[A-Z_][A-Z0-9_]*\s*=/) >= 0.6 && !/\$\(|`|\bif \[|;\s*then\b|\bfi\b/.test(t) && !codey) return as("env");
    if (/^[^\S\n]*(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:TABLE|INDEX|VIEW)|ALTER\s+TABLE|DROP\s+(?:TABLE|INDEX|VIEW)|WITH\s+\w+\s+AS)\b/im.test(t) && !codey && !/[`$]\{|\bdb\.|\bexecute\(/.test(t) && share(/^[^\S\n]*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH|FROM|WHERE|SET|VALUES|JOIN|LEFT|RIGHT|INNER|ORDER|GROUP|HAVING|LIMIT|AND|OR|ON|\(|\)|[\w"`.]+\s+[\w()]+[, ]|\w+,?$)|^.*;[^\S\n]*$/i) >= 0.8) return as("sql");
    if (body.length >= 2 && !codey && !/[;{]\s*$/m.test(t) && share(/^\s*(?:-\s+)?["']?[\w.\/-](?:[\w .\/-]*[\w.\/-])?["']?\s*:(?:\s|$)|^\s*-\s+\S|^\s*---\s*$/) >= 0.7 && !/^[^\S\n]*(?:if|for|while|elif|else|try|except|with)\b.*:[^\S\n]*$/m.test(t)) return as("yaml");
    var s = { python: 0, javascript: 0, cpp: 0, c: 0, shell: 0, java: 0, kotlin: 0 };
    function add(k, re, w) { var m = t.match(re); if (m) s[k] += (w || 1) * Math.min(m.length, 4); }
    add("python", /^[^\S\n]*def \w+\(.*\):[^\S\n]*$/gm, 4); add("python", /^[^\S\n]*(?:from \S+ )?import [\w., ]+$/gm, 3); add("python", /^[^\S\n]*(?:if|for|while|elif|else|try|except|with|class)\b.*:[^\S\n]*(?:#.*)?$/gm, 2); add("python", /\bself\.|\bprint\(|\blen\(|\bNone\b|\bTrue\b|\bFalse\b|^[^\S\n]*#(?!include|!|define)/gm, 1);
    add("javascript", /\b(?:const|let|var)\s+[\w${}\[\], ]+\s*=/g, 3); add("javascript", /\bfunction\s*\w*\s*\(|=>\s*[{(]|\basync\s+(?:function|\()/g, 3); add("javascript", /\bawait\s|\bconsole\.\w+\(|\brequire\(|===|!==|`[^`]*\$\{/g, 2);
    add("cpp", /^[^\S\n]*#include[^\S\n]*<(?:iostream|string|vector|cstring|cstdio|cstdlib|map|memory|algorithm)>/gm, 5); add("cpp", /\bstd::|\bcout\b|\bnew\s+\w+\s*[\[(]|\bdelete\b|\btemplate\s*<|\bnamespace\b|::\w+\(/g, 3); add("cpp", /^[^\S\n]*(?:void|int|char|bool|double|float|auto|const)\b[^=;]*\([^)]*\)\s*\{/gm, 2);
    add("c", /^[^\S\n]*#include[^\S\n]*<(?:stdio|stdlib|string|unistd|stdint|math)\.h>/gm, 5); add("c", /\bprintf\(|\bmalloc\(|\bfree\(|\bstruct\s+\w+\s*\{/g, 2); add("c", /^[^\S\n]*(?:void|int|char|double|float|static|const)\b[^=;]*\([^)]*\)\s*\{/gm, 2);
    add("python", /^[^\S\n]*(?:def|class) \w+[^\n]*:[^\S\n]*\n[ \t]+\S/gm, 3); add("python", /^[^\S\n]+return\b/gm, 1);
    add("shell", /^[^\S\n]*(?:if|elif|while|until)[^\S\n]+(?:\[\[?|test\b|!|\w+\s)[^\n]*;[^\S\n]*then[^\S\n]*$|^[^\S\n]*then[^\S\n]*$/gm, 5); add("shell", /^[^\S\n]*for[^\S\n]+\w+[^\S\n]+in\b[^\n]*;[^\S\n]*do[^\S\n]*$|^[^\S\n]*(?:fi|done|esac)[^\S\n]*$/gm, 4);
    add("shell", /^#!.*\b(?:ba|z|da)?sh\b/gm, 6); add("shell", /^[^\S\n]*(?:if \[|fi\b|done\b|esac\b|then\b|for \w+ in )|\$\{?\w+\}?|\becho\b/gm, 1);
    if (s.cpp > 0) s.c = Math.max(0, s.c - 3);
    add("java", /^[^\S\n]*package[^\S\n]+[\w.]+[^\S\n]*;|^[^\S\n]*import[^\S\n]+(?:static[^\S\n]+)?[\w.*]+[^\S\n]*;|^[^\S\n]*(?:public[^\S\n]+)?class[^\S\n]+\w+|^[^\S\n]*public[^\S\n]+static[^\S\n]+void[^\S\n]+main[^\S\n]*\(/gm, 5);
    add("java", /\bSystem\.out\.|\bnew\s+[A-Z]\w*\s*\(|@Override|\bimplements\s+[A-Z]\w*/g, 3);
    add("kotlin", /^[^\S\n]*package[^\S\n]+[\w.]+|^[^\S\n]*import[^\S\n]+[\w.*]+|^[^\S\n]*(?:(?:data|sealed|enum|annotation)[^\S\n]+)?class[^\S\n]+\w+|^[^\S\n]*(?:suspend[^\S\n]+)?fun[^\S\n]+\w+[^\S\n]*\(/gm, 5);
    add("kotlin", /\b(?:val|var)\s+\w+\s*[:=]|\bprintln\(|\bobject\s*[:{]|\bwhen\s*\(/g, 3);
    var best = Object.keys(s).sort(function (a, b) { return s[b] - s[a]; })[0];
    if (s[best] < 5 && !(best === "javascript" && s[best] >= 3 && /;\s*$/.test(t))) return null;
    return { lang: best, name: LANGS[best].name, ext: LANGS[best].ext, score: s[best] };
  }

  /* ---------- the real tools ---------- */
  var C_LIBC_HEADERS = {
    printf: "stdio.h", fprintf: "stdio.h", sprintf: "stdio.h", snprintf: "stdio.h", scanf: "stdio.h", fscanf: "stdio.h", getchar: "stdio.h", puts: "stdio.h", putchar: "stdio.h",
    malloc: "stdlib.h", calloc: "stdlib.h", realloc: "stdlib.h", free: "stdlib.h", exit: "stdlib.h", abort: "stdlib.h", atoi: "stdlib.h", strtol: "stdlib.h",
    strlen: "string.h", strcpy: "string.h", strncpy: "string.h", strcmp: "string.h", strncmp: "string.h", strcat: "string.h", memcpy: "string.h", memset: "string.h", memmove: "string.h",
    sqrt: "math.h", pow: "math.h", sin: "math.h", cos: "math.h", tan: "math.h", floor: "math.h", ceil: "math.h"
  };
  function editDistance(a, b) {
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) { cur[0] = i; for (j = 1; j <= b.length; j++) cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur.slice(); }
    return prev[b.length];
  }
  function clangFindings(o) {
    var F = [], re = /^[^\s:]+:(\d+):(\d+): (warning|error): (.*?)(?: \[([^\]]+)\])?$/gm, m;
    while ((m = re.exec(o))) {
      var title = m[4].replace(/^\s+|\s+$/g, ""), fix = "", detail = m[5] ? "reported by " + m[5] : "", undeclared = title.match(/(?:call to undeclared function|implicit declaration of function|undeclared library function) ['"]([A-Za-z_]\w*)['"]/i);
      if (undeclared) {
        var name = undeclared[1], names = Object.keys(C_LIBC_HEADERS), near = names.filter(function (x) { return x !== name && editDistance(name, x) <= 2; });
        if (near.length === 1) {
          title = "Did you mean '" + near[0] + "'?";
          detail = "The compiler reports undeclared function '" + name + "'. The closest standard C library name is '" + near[0] + "'.";
          fix = "Line " + m[1] + ": replace " + name + " with " + near[0] + ".";
        } else if (C_LIBC_HEADERS[name]) {
          title = "The declaration for '" + name + "' is missing";
          detail = "Include <" + C_LIBC_HEADERS[name] + "> before calling this standard C library function.";
          fix = "Add #include <" + C_LIBC_HEADERS[name] + "> near the top of the file" + (name === "sqrt" || name === "pow" || name === "sin" || name === "cos" || name === "tan" || name === "floor" || name === "ceil" ? ", and link with -lm." : ".");
        }
      }
      F.push({ line: Number(m[1]), sev: m[3] === "error" ? "error" : "warning", title: title, detail: detail, fix: fix, confidence: undeclared && fix ? "high" : "" });
    }
    return F;
  }
  function toolsFor(lang, file) {
    var f = q(file), T = [];
    function tool(id, label, name, cmd, timeout, parse) { T.push({ id: id, label: label, tool: name, cmd: cmd, timeout: timeout, parse: parse }); }
    if (lang === "python") {
      tool("cc.py.have", "Python is installed", "python", "command -v python", 5, null);
      tool("cc.py.syntax", "Python can read the code (syntax)", "python", "python -m py_compile " + f, 10, function (o, rc) { if (rc === 0) return []; var m = String(o).match(/line (\d+)[\s\S]*?\n(\w*Error: [^\n]+)/); return [{ line: m ? Number(m[1]) : 0, sev: "error", title: m ? m[2] : String(o).trim().split("\n").pop(), detail: "Python stops here before running anything.", fix: "" }]; });
      tool("cc.py.flakes", "pyflakes finds no undefined or unused names", "pyflakes", "python -m pyflakes " + f, 10, function (o, rc) { if (/No module named pyflakes/.test(o)) return null; var F = [], re = /^[^\s:]+:(\d+):(?:\d+:?)? (.+)$/gm, m; while ((m = re.exec(o))) F.push({ line: Number(m[1]), sev: /undefined name|syntax/i.test(m[2]) ? "error" : "warning", title: m[2], detail: "", fix: "" }); return F; });
    } else if (lang === "javascript") {
      tool("cc.js.have", "Node.js is installed", "node", "command -v node", 5, null);
      tool("cc.js.syntax", "Node can read the code (syntax)", "node", "node --check " + f, 10, function (o, rc) { if (rc === 0) return []; var m = String(o).match(/:(\d+)\n[\s\S]*?\n(\w*Error: [^\n]+)/); return [{ line: m ? Number(m[1]) : 0, sev: "error", title: m ? m[2] : String(o).trim().split("\n")[0], detail: "Node stops here before running anything.", fix: "" }]; });
    } else if (lang === "cpp" || lang === "c") {
      var cc = lang === "cpp" ? "clang++ -std=c++17" : "clang -std=c11";
      tool("cc.c.have", "The clang compiler is installed", "clang", "command -v clang", 5, null);
      tool("cc.c.warn", "It compiles without errors or warnings", "clang", cc + " -fsyntax-only -Wall -Wextra " + f, 25, function (o) { return clangFindings(o); });
      tool("cc.c.analyze", "clang's static analyzer finds no leak or bad memory use", "clang analyzer", cc + " --analyze -Xclang -analyzer-output=text -Xclang -analyzer-checker=security.insecureAPI.strcpy -o /dev/null " + f, 40, function (o) { return clangFindings(o); });
    } else if (lang === "shell") {
      tool("cc.sh.syntax", "bash can read the script (syntax)", "bash", "bash -n " + f, 5, function (o, rc) { if (rc === 0) return []; var m = String(o).match(/line (\d+): (.+)/); return [{ line: m ? Number(m[1]) : 0, sev: "error", title: m ? m[2] : String(o).trim(), detail: "", fix: "" }]; });
      tool("cc.sh.lint", "shellcheck finds no mistakes", "shellcheck", "command -v shellcheck >/dev/null || { echo NOSHELLCHECK; exit 0; }; shellcheck -f gcc " + f, 10, function (o) { if (/NOSHELLCHECK/.test(o)) return null; return clangFindings(String(o).replace(/: note: /g, ": warning: ")); });
    } else if (lang === "yaml") {
      tool("cc.yml.parse", "PyYAML can read the file", "PyYAML", "command -v python >/dev/null || { echo NOPYYAML; exit 0; }; python -c 'import sys\ntry:\n    import yaml\nexcept ImportError:\n    print(\"NOPYYAML\"); sys.exit(0)\ntry:\n    list(yaml.safe_load_all(open(sys.argv[1])))\nexcept yaml.YAMLError as e:\n    m = getattr(e, \"problem_mark\", None)\n    print(\"YAMLERR:%d:%s\" % ((m.line + 1) if m else 0, (getattr(e, \"problem\", None) or str(e)).replace(chr(10), \" \"))); sys.exit(1)' " + f, 10,
        function (o) { if (/NOPYYAML/.test(o)) return null; var m = String(o).match(/YAMLERR:(\d+):(.*)/); return m ? [{ line: Number(m[1]), sev: "error", title: "YAML cannot be read: " + m[2].trim(), detail: "A program that loads this file stops here.", fix: "" }] : []; });
    } else if (lang === "toml") {
      tool("cc.toml.parse", "Python's TOML parser can read the file", "python", "command -v python >/dev/null || { echo NOTOML; exit 0; }; python -c 'import sys\ntry:\n    import tomllib\nexcept ImportError:\n    print(\"NOTOML\"); sys.exit(0)\ntry:\n    tomllib.load(open(sys.argv[1], \"rb\"))\nexcept tomllib.TOMLDecodeError as e:\n    print(\"TOMLERR:%s\" % str(e).replace(chr(10), \" \")); sys.exit(1)' " + f, 10,
        function (o) { if (/NOTOML/.test(o)) return null; var m = String(o).match(/TOMLERR:(.*)/); if (!m) return []; var ln = (m[1].match(/line (\d+)/) || [0, 0])[1]; return [{ line: Number(ln), sev: "error", title: "TOML cannot be read: " + m[1].replace(/(?<!\s)\s*\(at line \d+, column \d+\)/, "").trim(), detail: "A program that loads this file stops here.", fix: "" }]; });
    } else if (lang === "sql") {
      tool("cc.sql.syntax", "SQLite can read the statements (syntax only, by SQLite's rules)", "sqlite3", "command -v sqlite3 >/dev/null || { echo NOSQLITE; exit 0; }; sqlite3 :memory: \".read $__md_f\" 2>&1 | grep -iE 'syntax error|incomplete input|unrecognized token' ; true", 10,
        function (o) { if (/NOSQLITE/.test(o)) return null; var F = [], re = /^(?:[^\n]*?near line (\d+): )?(.*(?:syntax error|incomplete input|unrecognized token).*)/gim, m; while ((m = re.exec(o))) F.push({ line: Number(m[1] || 0), sev: "error", title: m[2].replace(/^(Parse error|Error):?\s*/i, "").trim(), detail: "Checked with SQLite. Syntax that only MySQL or PostgreSQL know can be reported here although it is right there.", fix: "" }); return F; });
    }
    return T;
  }

  /* ---------- pattern findings: recognised in the text, not proven ---------- */
  function lineOf(text, index) { return text.slice(0, index).split("\n").length; }
  function each(text, re, fn) { var m; re.lastIndex = 0; while ((m = re.exec(text))) { fn(m, lineOf(text, m.index)); if (!re.global) break; } }
  function patterns(lang, text) {
    var F = [];
    function add(line, sev, title, detail, fix) { F.push({ line: line, sev: sev, source: "pattern", title: title, detail: detail, fix: fix }); }
    if (FENCE.test(String(text).replace(/\r/g, ""))) add(1, "error", "The text is wrapped in a Markdown fence (```)", "Copied from a chat or a web page with its ``` lines. A program or database fed the text as it is fails on them.", "Remove the first and the last line (the ``` lines).");
    if (lang === "toml") {
      each(text, /^[^\S\n]*[\w.-]+[^\S\n]*=[^\S\n]*'[^'\n]*\\'/gm, function (m, ln) { add(ln, "error", "A backslash in a single-quoted TOML string", "Single quotes in TOML are literal: \\' is not an escape, so the string ends at the next quote.", "Use double quotes (\"I'm here\") or triple single quotes."); });
      each(text, /^[^\S\n]*[\w.-]+[^\S\n]*=[^\S\n]*[A-Za-z][\w ./-]*$/gm, function (m, ln) { if (/=\s*(?:true|false|inf|nan)\s*$/.test(m[0])) return; add(ln, "error", "A text value without quotes", "TOML needs quotes around text; only numbers, dates, true and false go without.", "Put the value in double quotes."); });
      var seenT = {}, sect = ""; String(text).split("\n").forEach(function (l, i) { var h = l.match(/^\s*\[([^\[\]]+)\]\s*$/); if (h) { sect = h[1].trim(); return; } var k = l.match(/^\s*([\w.-]+)\s*=/); if (!k) return; var key = sect + "." + k[1];
        if (seenT[key]) add(i + 1, "error", "'" + k[1] + "' is set twice" + (sect ? " in [" + sect + "]" : ""), "TOML does not allow the same key twice; the file is rejected (first one on line " + seenT[key] + ").", "Keep one."); else seenT[key] = i + 1; });
    }
    if (lang === "javascript") each(text, /\b\d+(?:_\d+)+\b/g, function (m, ln) { add(ln, "warning", "A number written with _ separators (" + m[0] + ")", "Older Node.js releases and older browsers cannot read this and stop with a SyntaxError.", "If the code must run on an old runtime, write " + m[0].replace(/_/g, "") + "."); });
    /* any language: a secret written into the code */
    each(text, /\b([A-Za-z_]*(?:SECRET|TOKEN|API_?KEY|PASSWORD|PASSWD|PRIVATE_KEY)[A-Za-z_]*)\s*[:=]\s*["'`]([^"'`\s]{8,})["'`]/gi, function (m, ln) {
      if (/^(?:process\.env|os\.environ|getenv|<|\$\{|your|xxx|changeme)/i.test(m[2])) return;
      add(ln, "risk", "A secret is written into the code (" + m[1] + ")", "Anyone who can read this file, its git history or a screenshot of it has the key.", "Read it from the environment (process.env." + m[1] + ", os.environ[\"" + m[1] + "\"]) and revoke the one that was in the code."); });
    if (lang === "javascript") {
      each(text, /\.forEach\(\s*async\b/g, function (m, ln) { add(ln, "error", "forEach does not wait for an async callback", "The function goes on (and returns) before the awaits inside the callback have finished, so results collected in it are still empty.", "Use  for (const x of list) { await ... }  or  await Promise.all(list.map(async x => ...))."); });
      each(text, /`[^`]*\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{[^}]+\}|(["'])\s*(?:SELECT|INSERT|UPDATE|DELETE)\b[^"'\n]*\1\s*\+\s*\w/gi, function (m, ln) { add(ln, "risk", "SQL is built from a value inside the string (SQL injection)", "If that value comes from a request, the sender can change the query: read other users' rows, or delete tables.", "Pass values as parameters:  db.execute(\"... WHERE user_id = ?\", [userId])."); });
      each(text, /\bres\.(?:json|send|render)\([^;]*\b\w*(?:SECRET|TOKEN|PASSWORD|API_?KEY)\w*/gi, function (m, ln) { add(ln, "risk", "A secret is sent back in the response", "Whoever calls this endpoint receives the key.", "Remove it from the response."); });
      each(text, /\b(?:const|let|var)\s+(\w+)\s*=\s*await\s+[\w.]+\.(?:find\w*|get\w*)\([^)]*\);\s*(?:if\s*\(\s*)?\1\.\w+/g, function (m, ln) { add(ln, "warning", "A looked-up value is used without checking that it exists", "If the lookup finds nothing, reading a property of it throws 'Cannot read properties of null'.", "Check it first:  if (!" + m[1] + ") continue;  or use optional chaining (" + m[1] + "?.x?.y)."); });
      each(text, /[^=!]==\s*(?:true|false|null)\b/g, function (m, ln) { add(ln, "warning", "Loose comparison (==)", "== converts types before comparing, which hides mistakes.", "Use === (or just the value itself for true/false)."); });
    }
    if (lang === "python") {
      each(text, /def \w+\([^)]*\b(\w+)\s*=\s*(?:\[\]|\{\}|set\(\)|list\(\)|dict\(\))/g, function (m, ln) { add(ln, "error", "A list or dict as a default argument ('" + m[1] + "')", "The default is created once and shared by every call, so data from one call shows up in the next.", "Use  " + m[1] + "=None  and inside:  if " + m[1] + " is None: " + m[1] + " = []."); });
      each(text, /range\(\s*len\((\w+)\)\s*\+\s*1\s*\)/g, function (m, ln) { add(ln, "error", "The loop goes one past the end of '" + m[1] + "'", "range(len(x) + 1) reaches index len(x), which does not exist: IndexError.", "Use  range(len(" + m[1] + "))  or loop over the items:  for item in " + m[1] + ":"); });
      each(text, /^[ \t]*(\w+)\s*=\s*open\(/gm, function (m, ln) { if (new RegExp("with\\s+open\\(|finally:[\\s\\S]*" + m[1] + "\\.close\\(").test(text)) return; add(ln, "warning", "A file is opened without 'with' ('" + m[1] + "')", "If an error happens before " + m[1] + ".close(), the file stays open (a resource leak).", "Use  with open(...) as " + m[1] + ":  so it always closes."); });
      each(text, /^[ \t]*except\s*:/gm, function (m, ln) { add(ln, "warning", "A bare 'except:' hides every error", "It also catches typos and Ctrl+C, so real bugs disappear silently.", "Catch the error you expect:  except ValueError:"); });
      each(text, /[=!]=\s*None\b/g, function (m, ln) { add(ln, "warning", "Comparison to None with ==", "", "Use  is None  /  is not None."); });
    }
    if (lang === "cpp" || lang === "c") {
      each(text, /\b(strcpy|strcat|sprintf|gets)\s*\(\s*(\w+)/g, function (m, ln) { var sz = (text.match(new RegExp("\\b" + m[2] + "\\s*\\[\\s*(\\d+)\\s*\\]")) || [])[1];
        add(ln, "risk", m[1] + " writes without a length limit" + (sz ? " into '" + m[2] + "' (" + sz + " bytes)" : ""), "Input longer than the buffer overwrites the memory after it (buffer overflow): a crash, or a way in for an attacker.", m[1] === "gets" ? "Use fgets(buf, sizeof buf, stdin)." : "Use snprintf(" + m[2] + ", sizeof " + m[2] + ", \"%s\", src), or std::string in C++."); });
      var sizes = {}; each(text, /\b(\w+)\s*(?:=\s*new\s+\w+\s*)?\[\s*(\d+)\s*\]\s*;/g, function (m) { sizes[m[1]] = Number(m[2]); });
      each(text, /for\s*\([^;]*;\s*(\w+)\s*<=\s*(\d+)\s*;[^)]*\)\s*\{?([^}]*)/g, function (m, ln) { var body = m[3], n = Number(m[2]); Object.keys(sizes).forEach(function (a) { if (sizes[a] === n && new RegExp("\\b" + a + "\\s*\\[\\s*" + m[1] + "\\s*\\]").test(body)) add(ln, "error", "The loop writes one past the end of '" + a + "'", "'" + a + "' has " + n + " elements (0 to " + (n - 1) + "), and the loop runs to " + n + ".", "Use  " + m[1] + " < " + n + "."); }); });
      each(text, /\b(\w+)\s*=\s*new\s+\w+\s*(\[)?/g, function (m, ln) { if (new RegExp("delete\\s*(?:\\[\\s*\\])?\\s*" + m[1] + "\\b|unique_ptr|shared_ptr|make_unique").test(text)) return; add(ln, "warning", "'" + m[1] + "' is allocated with new and never freed", "Every call leaks that memory.", m[2] ? "Use std::vector, or delete[] " + m[1] + " before returning." : "Use std::unique_ptr, or delete " + m[1] + "."); });
      each(text, /\b(\w+)\s*=\s*(?:\([^)]*\)\s*)?malloc\(/g, function (m, ln) { if (new RegExp("free\\(\\s*" + m[1] + "\\s*\\)").test(text)) return; add(ln, "warning", "'" + m[1] + "' is allocated with malloc and never freed", "Every call leaks that memory.", "Call free(" + m[1] + ") when it is no longer needed."); });
    }
    if (lang === "json") {
      /* the app's own JSON parser is a real tool, and needs no Termux */
      try { JSON.parse(text); } catch (e) { var msg = String(e && e.message || e), pm = msg.match(/position (\d+)/), lm = msg.match(/line (\d+)/), ln0 = lm ? Number(lm[1]) : pm ? lineOf(text, Number(pm[1])) : 0;
        F.push({ line: ln0, sev: "error", source: "tool:JSON parser (in the app)", title: "This is not valid JSON: " + msg.replace(/^JSON\.parse: /, "").replace(/ in JSON.*$/, "").slice(0, 90), detail: "A program that loads this file stops here.", fix: "" }); }
      if (F.length) {   /* the usual reasons, only when the parser refused the file */
      each(text, /,\s*\n?\s*[}\]]/g, function (m, ln) { add(ln, "error", "A comma before a closing bracket", "JSON does not allow a comma after the last item.", "Remove the last comma."); });
      each(text, /^[^\S\n]*(?:\/\/|\/\*|#)/gm, function (m, ln) { add(ln, "error", "A comment in JSON", "JSON has no comments; most programs refuse the file.", "Remove the comment, or keep notes in a \"_comment\" key."); });
      each(text, /(^|[{,\[]\s*)'[^'\n]*'\s*:|:\s*'[^'\n]*'/gm, function (m) { add(lineOf(text, m.index + m[0].length), "error", "Single quotes", "JSON accepts only double quotes for names and text.", "Use \"...\"."); });
      each(text, /(^|[{,]\s*)[A-Za-z_$][\w$]*\s*:/gm, function (m) { add(lineOf(text, m.index + m[0].length), "error", "A name without quotes", "In JSON every name is written in double quotes.", "Write \"name\": value."); });
      each(text, /:\s*(?:undefined|NaN|None|True|False)\b/g, function (m, ln) { add(ln, "error", "A value JSON does not have", "JSON knows true, false and null, written in small letters.", "Use true, false or null."); });
      }
    }
    if (lang === "yaml") {
      each(text, /^ *\t+/gm, function (m, ln) { add(ln, "error", "A tab is used for indentation", "YAML does not allow tabs before a name; the file fails to load.", "Replace the tab with spaces (2 per level)."); });
      each(text, /^[^\S\n]*(?:- )?[\w.-]+:[^\s\n\/]/gm, function (m, ln) { if (/:\/\//.test(m[0]) || /^\s*(?:- )?\d+:\d/.test(m[0])) return; add(ln, "error", "No space after the colon", "\"key:value\" is read as one text, not as a key with a value.", "Write \"key: value\"."); });
      each(text, /:\s+(?:yes|no|on|off|y|n)\s*$/gim, function (m, ln) { add(ln, "warning", "yes / no / on / off without quotes", "Many YAML readers turn these into true or false. A country code \"NO\" or a version \"on\" is lost that way.", "Put the value in quotes if you mean the word."); });
      each(text, /:\s+\d+\.\d+0\s*$|:\s+0\d+\s*$/gm, function (m, ln) { add(ln, "warning", "A number that may lose its form", "1.10 becomes 1.1 and 010 may be read as 8. Versions and codes change silently.", "Put versions, codes and phone numbers in quotes."); });
      var seenY = {}, indents = [];
      text.split("\n").forEach(function (l, i) { var m = l.match(/^( *)([\w.-]+):/); if (m && !m[1]) { if (seenY[m[2]]) add(i + 1, "error", "The key '" + m[2] + "' appears twice", "The second one replaces the first (it was on line " + seenY[m[2]] + "), without any message.", "Keep one, or merge them."); else seenY[m[2]] = i + 1; }
        var ind = l.match(/^( +)\S/); if (ind && !/^\s*#/.test(l)) indents.push([ind[1].length, i + 1]); });
      var step = indents.length ? Math.min.apply(null, indents.map(function (x) { return x[0]; })) : 0;
      if (step > 1) { var bad = indents.filter(function (x) { return x[0] % step; })[0]; if (bad) add(bad[1], "error", "Indentation does not match the rest of the file", "This line is indented by " + bad[0] + " spaces while the file uses steps of " + step + ". YAML reads structure from indentation.", "Indent by a multiple of " + step + " spaces."); }
    }
    if (lang === "env") {
      var seenE = {};
      text.split("\n").forEach(function (l, i) { var ln = i + 1; if (!l.trim() || /^\s*#/.test(l)) return;
        var m = l.match(/^\s*(export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)(\s*)=(\s*)(.*)$/);
        if (!m) { add(ln, "error", "Not a NAME=value line", "Programs that read .env files skip or reject this line.", "Write NAME=value, or start the line with # for a note."); return; }
        if (m[3] || m[4]) add(ln, "error", "Spaces around the = sign", "A shell reads \"NAME = value\" as a command called NAME; some .env readers keep the space as part of the value.", "Write NAME=value with no spaces.");
        if (/[.-]/.test(m[2])) add(ln, "warning", "A dot or dash in the name '" + m[2] + "'", "A shell cannot use such a name as a variable.", "Use letters, digits and _ only.");
        if (!/^["']/.test(m[5]) && /\s\S/.test(m[5].replace(/(?<!\s)\s+#.*$/, ""))) add(ln, "error", "A value with spaces and no quotes", "Only the first word is kept, or the rest is run as a command.", "Put the value in double quotes.");
        if (!/^["']/.test(m[5]) && /\S#/.test(m[5])) add(ln, "warning", "A # inside a value without quotes", "Some readers cut the value at the #.", "Put the value in quotes.");
        if (/^["'][^"']*$/.test(m[5])) add(ln, "error", "A quote that is never closed", "", "Close the quote at the end of the value.");
        if (seenE[m[2]]) add(ln, "warning", "'" + m[2] + "' is set twice", "The later line wins (first one is on line " + seenE[m[2]] + ").", "Keep one."); else seenE[m[2]] = ln; });
      if (/(?:SECRET|TOKEN|KEY|PASSWORD|PASSWD)[A-Z0-9_]*\s*=\s*\S/i.test(text)) add(0, "risk", "This file holds secrets", "That is what a .env file is for, as long as it never reaches git or a chat.", "Check that .env is listed in .gitignore:  grep -n '^\\.env' .gitignore");
    }
    if (lang === "sql") {
      each(text, /\b(DELETE\s+FROM|UPDATE)\s+[\w."`]+(?:\s+SET\s+[^;]*?)?\s*(?:;|$)/gi, function (m, ln) { if (/\bWHERE\b/i.test(m[0])) return; add(ln, "risk", m[1].toUpperCase().replace(/\s+/g, " ") + " without WHERE", "Every row of the table is changed or deleted.", "Add WHERE, and run it inside a transaction first: BEGIN; ... ; ROLLBACK;"); });
      each(text, /(?:=|<>|!=)\s*NULL\b/gi, function (m, ln) { add(ln, "error", "Comparison with NULL using = or <>", "It is never true, so the query quietly returns nothing.", "Use IS NULL or IS NOT NULL."); });
      each(text, /\bDROP\s+(?:TABLE|INDEX|VIEW)\s+(?!IF\s+EXISTS)/gi, function (m, ln) { add(ln, "warning", "DROP without IF EXISTS", "The script stops with an error when the object is not there, and DROP cannot be undone.", "Use DROP ... IF EXISTS, and make a backup first."); });
      each(text, /\bSELECT\s+\*/gi, function (m, ln) { add(ln, "warning", "SELECT *", "It reads every column, and breaks code that expects a fixed order when the table changes.", "Name the columns you need."); });
      each(text, /\bLIKE\s+'%[^']*'/gi, function (m, ln) { add(ln, "warning", "LIKE starting with %", "An index cannot be used, so the whole table is read.", "Fine on small tables; on large ones use full-text search."); });
      each(text, /\bNOT\s+IN\s*\(\s*SELECT\b/gi, function (m, ln) { add(ln, "warning", "NOT IN with a subquery", "If the subquery returns one NULL, the result is empty.", "Use NOT EXISTS."); });
    }
    if (lang === "shell") {
      each(text, /^#!\s*\/bin\/(?:ba)?sh\b|^#!\s*\/usr\/bin\/(?!env\b)\w+/gm, function (m, ln) { add(ln, "error", "The first line names a path that does not exist in Termux", "Termux has no /bin or /usr/bin; running ./script fails with \"bad interpreter\".", "Use  #!/usr/bin/env bash  and run  termux-fix-shebang script.sh , or start it with  bash script.sh ."); });
      each(text, /\bsudo\s+\w/g, function (m, ln) { add(ln, "error", "sudo", "Termux has no sudo; packages install without it, and system changes need root or Meridian Core.", "Remove sudo (pkg install ... works as is)."); });
      each(text, /\bapt(?:-get)?\s+(?:install|update|upgrade)\b(?![^\n]*-y)/g, function (m, ln) { add(ln, "warning", "apt without -y", "It stops to ask a question; started from an app, the script then waits for ever.", "Use  pkg install -y ...  in Termux."); });
      each(text, /(?:^|[\s"'=])\/(?:tmp|home\/\w+|usr\/local|etc)\//gm, function (m, ln) { add(ln, "warning", "A path that is different in Termux", "/tmp, /home, /usr/local and /etc are not writable or not there.", "Use $TMPDIR, $HOME and $PREFIX (for example $PREFIX/etc)."); });
      /* the block words: an if without its fi (or a loop without done) is the usual "unexpected end of file" */
      var bare = String(text).replace(/'[^'\n]*'|"(?:\\.|[^"\\\n])*"|#[^\n]*/g, "");
      [["if", "fi"], ["case", "esac"]].forEach(function (w) { var o = (bare.match(new RegExp("(?:^|[;\\s])" + w[0] + "\\s", "gm")) || []).length, c = (bare.match(new RegExp("(?:^|[;\\s])" + w[1] + "\\b", "gm")) || []).length;
        if (o > c) add(String(text).split("\n").length, "error", "'" + w[0] + "' without its '" + w[1] + "'", "The shell reaches the end of the script still inside the '" + w[0] + "' and stops: \"syntax error: unexpected end of file\".", "Close it with '" + w[1] + "' on its own line."); });
      var lo = (bare.match(/(?:^|[;\s])(?:for|while|until)\s[^\n]*(?:;\s*|\n\s*)do\b/gm) || []).length, ld = (bare.match(/(?:^|[;\s])done\b/gm) || []).length;
      if (lo > ld) add(String(text).split("\n").length, "error", "A loop without its 'done'", "The shell reaches the end of the script still inside the loop and stops.", "Close the loop with 'done'.");
      each(text, /\b(?:rm|mv|cp|cat|test|\[)\s+(?:-\w+\s+)*\$\{?\w+\}?(?=[\s;\]]|$)/gm, function (m, ln) { add(ln, "warning", "A variable without quotes", "A name with a space is split into two arguments; an empty one leaves the command with nothing to work on.", "Write \"$" + (m[0].match(/\$\{?(\w+)/) || [0, "VAR"])[1] + "\" in double quotes."); });
      each(text, /\[\s+\$\w+\s+(?:=|==|!=|-eq|-ne)\s/g, function (m, ln) { add(ln, "warning", "A variable without quotes inside [ ]", "If it is empty or has a space, the test fails with \"unary operator expected\".", "Write [ \"$var\" = ... ]."); });
      each(text, /\bfor\s+\w+\s+in\s+\$\(\s*ls\b/g, function (m, ln) { add(ln, "warning", "A loop over the output of ls", "File names with spaces are split into pieces.", "Use  for f in *; do ... done ."); });
      each(text, /\bcurl\s[^\n|]*\|\s*(?:ba)?sh\b/g, function (m, ln) { add(ln, "risk", "A download is run directly (curl | sh)", "Whatever the server sends is executed, unread.", "Download to a file, read it, then run it."); });
      each(text, /\brm\s+-[a-z]*r[a-z]*f?[a-z]*\s+(?:"?\$\{?\w+\}?"?\/|\/\s|\*)/g, function (m, ln) { add(ln, "risk", "rm -r on a path built from a variable (or on /)", "If the variable is empty, this deletes from the root of the path.", "Guard it:  [ -n \"$dir\" ] && rm -r -- \"$dir\"/sub"); });
      each(text, /\bcd\s+[^\n;&|]+\n(?!\s*\|\|)/g, function (m, ln) { if (/\|\||&&|set -e/.test(m[0] + text.slice(0, 200))) return; add(ln, "warning", "cd without a check", "If the folder does not exist, the commands after it run in the wrong place.", "Write  cd dir || exit 1."); });
    }
    /* each known mistake has its recipe card in the library (knowledge/pack/meridian-cards) */
    var CARD = [[/^A secret is written/, "k03-secret-written-into-code"], [/^forEach does not wait/, "k01-js-foreach-async-does-not-wait"], [/^SQL is built/, "k02-sql-built-from-input"],
      [/^A secret is sent back/, "k04-secret-sent-in-the-response"], [/^A looked-up value/, "k11-js-lookup-used-without-check"], [/^A list or dict as a default/, "k05-python-mutable-default-argument"],
      [/^The loop goes one past the end of/, "k06-python-loop-one-past-the-end"], [/^A file is opened/, "k07-python-open-without-with"], [/writes without a length limit/, "k08-c-strcpy-buffer-overflow"],
      [/never freed|allocated wit/, "k10-cpp-new-without-delete"]];
    F.forEach(function (f) { for (var i = 0; i < CARD.length; i++) if (CARD[i][0].test(f.title)) { f.card = CARD[i][1]; break; } if (!f.card && (lang === "cpp" || lang === "c") && /<=|one (element|past)/.test(f.title + " " + f.detail)) f.card = "k09-c-loop-one-past-the-end"; });
    F.sort(function (a, b) { return a.line - b.line; });
    return F;
  }

  /* ---------- one code check: the script, then the report built from what came back ---------- */
  function plan(snapId, det, text) {
    var file = "$HOME/.meridian/check/" + snapId + "." + det.ext, real = file, tag = "MD_CODE_" + Math.random().toString(36).slice(2, 10).toUpperCase();
    var tools = toolsFor(det.lang, "__MD_FILE__");
    var src = String(text).replace(/\r/g, ""), fm = src.match(FENCE); if (fm) src = fm[2];   /* the tools read the code without its ``` fence */
    var prelude = ["mkdir -p \"$HOME/.meridian/check\"", "export __md_f=\"" + real + "\"", "cat > \"$__md_f\" <<'" + tag + "'", src, tag].join("\n");
    tools.forEach(function (t) { t.cmd = t.cmd.split("'__MD_FILE__'").join("\"$__md_f\""); });
    return { file: file, tools: tools, prelude: prelude, total: 90 };
  }
  function report(det, text, tools, probe) {
    var S = probe ? probe.sections : {}, lines = String(text).replace(/\r/g, "").split("\n"), trail = [], F = [], have = true, missingTool = "", fenced = FENCE.test(lines.join("\n"));
    tools.forEach(function (t) {
      var r = S[t.id], row = { id: t.id, label: t.label, cmd: t.cmd, out: "", rc: null, result: "unknown", note: "" };
      if (!r) { row.note = probe ? "not run" : "Termux did not answer"; trail.push(row); return; }
      if (r.state !== "done") { row.note = r.state === "timeout" ? "timed out after " + t.timeout + " s" : "skipped, time limit reached"; trail.push(row); return; }
      row.out = r.out.replace(/(?<!\S)\S*\.meridian\/check\/[\w.-]+/g, "code"); row.rc = r.rc;
      if (!t.parse) { row.result = r.rc === 0 && r.out.trim() ? "pass" : "fail"; if (row.result === "fail") { have = false; missingTool = t.tool; row.note = "not installed"; } trail.push(row); return; }
      if (!have) { row.note = "needs " + missingTool; trail.push(row); return; }
      var fs = null; try { fs = t.parse(row.out, r.rc); } catch (e) { fs = null; }
      if (fs === null) { row.note = t.tool + " is not installed (optional)"; trail.push(row); return; }
      if (!fs.length && r.rc !== 0) { row.note = "the tool could not run: " + (row.out.trim().split("\n")[0] || "exit " + r.rc).slice(0, 80); trail.push(row); return; }   /* never a pass by silence */
      row.result = fs.length ? "fail" : "pass"; row.note = fs.length ? fs.length + (fs.length === 1 ? " finding" : " findings") : "";
      fs.forEach(function (x) { x.source = "tool:" + t.tool; if (fenced && x.line > 0) x.line += 1; F.push(x); });
      trail.push(row);
    });
    if (det.lang === "java" || det.lang === "kotlin" || !LANGS[det.lang]) trail.push({ id: "cc.language.generic", label: det.name + " compiler-backed checks", cmd: "", out: "", rc: null, result: "unknown", note: "language recognized; compiler and linter checks are not configured for this language yet" });
    var P = patterns(det.lang, String(text));
    if (det.lang === "json") trail.push({ id: "cc.json.parse", label: "The JSON parser (in the app) can read it", cmd: "", out: "", rc: null, note: "", result: P.some(function (p) { return /^tool:JSON/.test(p.source); }) ? "fail" : "pass" });
    /* a tool's finding on a line makes the pattern finding for the same line a duplicate only when they say the same thing */
    P.forEach(function (p) { F.push(p); });
    F.forEach(function (x) { x.code = x.line > 0 && lines[x.line - 1] != null ? (det.lang === "env" ? lines[x.line - 1].trim().replace(/=.*/, "=…") : D.redact(lines[x.line - 1].trim().slice(0, 160))) : "";   /* a key in the code is not repeated in the report or kept in history */ });
    var rank = { error: 0, risk: 1, warning: 2 }; F.sort(function (a, b) { return (rank[a.sev] - rank[b.sev]) || (a.line - b.line); });
    var seen = {}; F = F.filter(function (x) { var k = x.line + "|" + x.title; if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 20);
    /* a check that did not run is not a pass: the report says "not checked", never "nothing found", while one is missing */
    var unchecked = trail.filter(function (r) { return r.result !== "pass" && r.result !== "fail"; }).map(function (r) { return r.label + (r.note ? " (" + r.note + ")" : ""); });
    var optional = trail.filter(function (r) { return /is not installed \(optional\)/.test(r.note); }).map(function (r) { return String(r.note).split(" ")[0]; });
    return { lang: det.lang, name: det.name, trail: trail, findings: F, toolMissing: have ? "" : missingTool, optionalMissing: optional, unchecked: unchecked, lines: lines.length };
  }
  D.code = { LANGS: LANGS, detect: detect, forLang: forLang, plan: plan, report: report, patterns: patterns, toolsFor: toolsFor };
})(typeof window !== "undefined" ? window : globalThis);
