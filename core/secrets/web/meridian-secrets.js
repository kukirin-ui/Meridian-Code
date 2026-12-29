/* MERIDIAN_SECRETS  meridian-secrets.js (3.0.1.4, shared, pinned per app): the family's one secret sanitizer.

   Why one: Repro Lab, the training traces and Android Lab each had their own list, and the lists disagreed (one missed
   "sk-" keys, one missed "hf_" tokens, none masked a password inside a URL). A secret that one path masks and another
   keeps is a leak. Every path that keeps, shows, logs or sends text asks this file, in the browser and in Termux:
     mask(text)        the text with every secret replaced by <SECRET> (a private key block by <SECRET private key>)
     count(text)       { text, masked }: the same, with how many were replaced
     scan(text)        [{ rule, n }]: which kinds of secret a text holds and how many, never the values (for a warning)
     deep(value)       a copy of a JSON value: strings masked, and a key that names a secret (password, token...) masked whole
     secretName(name)  does an environment variable's or field's name say it holds a secret
     sed()             the same rules as a GNU sed -E script (one rule a line), so Termux masks output before it reaches a
                       disk log, a tee or the runner's answer: the raw text never lands anywhere
   The rules are prefix and shape rules adapted from gitleaks' default config (github.com/gitleaks/gitleaks,
   config/gitleaks.toml, MIT licence): GitHub, OpenAI/Anthropic style sk-, Hugging Face, AWS, Google, Slack, Groq,
   GitLab, npm, Stripe, Telegram, JWT, private keys, Bearer/Basic headers, cookies, user:password@ in URLs, and
   name = value assignments whose name says secret. Like gitleaks without entropy, it prefers masking too much to too
   little. Every rule's source is written in the part of regex syntax JavaScript and POSIX ERE share (\s is turned into
   [[:space:]] for sed), so the browser and Termux run the same rules. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("secrets", function () { return window.MeridianSecrets; });
(function (W) {
  "use strict";
  if (W.MeridianSecrets) return;
  /*SECRETS-BEGIN (tools/gen/gensecrets.py, do not edit)*/
  var M = "<SECRET>";
  /* id, source, JS flags ("i" for case-insensitive; "g" always added), replacement with $n groups */
  var RULES = [
    ["github", "\\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})", "", "<SECRET>"],
    ["sk-key", "\\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}", "", "<SECRET>"],
    ["stripe", "\\b[srp]k_(live|test|prod)_[A-Za-z0-9]{10,}", "", "<SECRET>"],
    ["huggingface", "\\bhf_[A-Za-z0-9]{20,}", "", "<SECRET>"],
    ["aws", "\\b(AKIA|ASIA|ABIA|ACCA|A3T[A-Z0-9])[A-Z0-9]{16}\\b", "", "<SECRET>"],
    ["google", "\\bAIza[0-9A-Za-z_-]{30,}", "", "<SECRET>"],
    ["slack", "\\bxox[abposr]-[A-Za-z0-9-]{10,}", "", "<SECRET>"],
    ["groq", "\\bgsk_[A-Za-z0-9]{20,}", "", "<SECRET>"],
    ["gitlab", "\\bglpat-[A-Za-z0-9_-]{20,}", "", "<SECRET>"],
    ["npm", "\\bnpm_[A-Za-z0-9]{36}", "", "<SECRET>"],
    ["telegram", "\\b(bot)?[0-9]{8,10}:AA[A-Za-z0-9_-]{33}", "", "$1<SECRET>"],
    ["jwt", "\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}", "", "<SECRET>"],
    ["url-password", "\\b([a-z][a-z0-9+.-]{0,30}://)[^/\\s:@]{0,200}:[^/\\s@]{1,500}@", "i", "$1<SECRET>@"],
    ["curl-user", "\\b(curl\\b[^\\r\\n|;]*\\s(-u|--user)[ =][\"']?[^\\s:\"']{1,200}:)[^\\s\"'<]{4,}", "", "$1<SECRET>"],
    ["password-flag", "(\\s--?(password|passwd|passphrase|api-key|token|secret)\\s+[\"']?)[^\"'\\s<-][^\"'\\s<]{5,}", "i", "$1<SECRET>"],
    ["authorization", "\\b(Authorization[\"']?\\s*[:=]\\s*[\"']?(Bearer|Basic|Token|Digest)\\s+)[^\"'\\s<]{4,}", "i", "$1<SECRET>"],
    ["auth-header", "\\b(Bearer|Basic|Token)\\s+([A-Za-z0-9._~+/=-]{5,}[0-9][A-Za-z0-9._~+/=-]*|[A-Za-z0-9._~+/=-]*[0-9][A-Za-z0-9._~+/=-]{5,}|[A-Za-z0-9._~+/=-]{20,})", "i", "$1 <SECRET>"],
    ["cookie", "\\b((Set-)?Cookie:[ \\t]*)[^\\s\"'<][^\\r\\n\"']*", "i", "$1<SECRET>"],
    ["quoted", "\\b([A-Za-z0-9_]*(api[_-]?key|access[_-]?key|private[_-]?key|secret[_-]?key|encryption[_-]?key|token|secret|password|passwd|passphrase|_pwd|credential|auth))\\b([\"']?\\s*[:=]\\s*)(\"([^\"\\\\<]|\\\\.){6,}\"|'[^'<]{6,}')", "i", "$1$3\"<SECRET>\""],
    ["assignment", "\\b([A-Za-z0-9_]*(api[_-]?key|access[_-]?key|private[_-]?key|secret[_-]?key|encryption[_-]?key|token|secret|password|passwd|passphrase|_pwd|credential|auth))\\b([\"']?\\s*[:=]\\s*[\"']?)([^\"'\\s,;<]{6,})", "i", "$1$3<SECRET>"]
  ];
  var KEY_BEGIN = "-----BEGIN[A-Z \\s]*PRIVATE KEY( BLOCK)?-----", KEY_END = "-----END [A-Z ]*PRIVATE KEY( BLOCK)?-----";
  /* a variable's or a field's name that says it holds a secret */
  var NAME = new RegExp("^(?!(OLD)?PWD$)(?!.*TOKENI[ZS])(?!.*(^|_)(MAX|MIN|N|NUM|INPUT|OUTPUT|TOTAL|NEW|COMPLETION|PROMPT|CACHED|REASONING)_?TOKENS)(.*(SECRET|PASSW|PASSPHRASE|CREDENTIAL|TOKEN).*|.*KEYS?|(.*[_-])?(KEYS?|PASS|PWD|AUTH(ORI[ZS]ATION|_?HEADER)?|COOKIES?|CREDS?|SESSION(_?ID|_?KEY)?|PRIVATE|HMAC|JWT|WEBHOOK)([_-].*)?)$", "i");
  /*SECRETS-END*/
  var KEY_RE = new RegExp(KEY_BEGIN + "[\\s\\S]*?(" + KEY_END + "|$)", "g");
  var COMPILED = RULES.map(function (r) { return { id: r[0], re: new RegExp(r[1], "g" + r[2]), rep: r[3] }; });

  /* Secrets the plain rules cannot see because their letters do not stand together: broken by the end of a line, glued from two
     strings in a program, with an invisible or a look-alike letter inside, or written as base64. The text is read as it would be
     put together, with the same rules; what comes back are places in the text as it stands (Core: Hidden.java, the same). */
  var LINE = /([A-Za-z0-9._-])((?:\\?\r?\n|\\r?\\n|[\u200b\u200c\u200d\u2060\ufeff\u00ad])+)(?=[A-Za-z0-9._-])/g, GLUE = /()(["']\s{0,8}\+\s{0,8}["'])/g;
  var B64 = /[A-Za-z0-9+/_-]{20,20000}={0,2}/g, LOOKS = "\u0430\u0435\u043e\u0440\u0441\u0445\u0443\u043a\u0456\u0455\u0458", LIKE = "aeopcxykisj";
  var SHAPES = RULES.map(function (r) { return r[0]; }).indexOf("url-password");
  function joined(s, br, named) {
    var out = [], cuts = [], at = [], b = "", from = 0, m, k;
    br.lastIndex = 0;
    while ((m = br.exec(s))) { var st = m.index + m[1].length; for (k = from; k < st; k++) at.push(k); b += s.slice(from, st); cuts.push([b.length, 0]); from = st + m[2].length; }
    var odd = !named && new RegExp("[" + LOOKS + "]").test(s);
    if (!cuts.length && !odd) return out;
    for (k = from; k < s.length; k++) at.push(k); b += s.slice(from);
    if (odd) b = b.replace(new RegExp("[" + LOOKS + "]", "g"), function (c, i) { cuts.push([i, 1]); return LIKE.charAt(LOOKS.indexOf(c)); });
    COMPILED.forEach(function (r, n) {
      var value = r.id === "quoted"; if (n >= SHAPES && !(named && value)) return;
      r.re.lastIndex = 0; var x;
      while ((x = r.re.exec(b))) {
        var e = x.index + x[0].length, a = value ? e - x[4].length : x.index;
        if (/[0-9]/.test(b.slice(a, e)) && crosses(r.re, b, cuts, a, e, named)) out.push([at[a], at[e - 1] + 1]);
        if (!x[0].length) r.re.lastIndex++;
      }
    });
    return out;
  }
  function inside(t, depth) {
    var p = t.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, ""), s; if (p.length % 4 === 1 || typeof W.atob !== "function") return false;
    try { s = W.atob(p); } catch (e) { return false; }
    if (/[^\x20-\x7e\n\r\t]/.test(s)) return false;
    return plain(s).length > 0 || depth < 2 && /^[A-Za-z0-9+/_-]{20,20000}={0,2}$/.test(s.trim()) && inside(s.trim(), depth + 1);
  }
  /* a token that is whole before the break ends there: the word on the next line is not part of it */
  function crosses(re, b, cuts, a, e, named) {
    for (var i = 0; i < cuts.length; i++) { var c = cuts[i][0]; if (cuts[i][1] ? c >= a && c < e : c > a && c < e) return named || cuts[i][1] === 1 || b.slice(a, c).search(new RegExp("^(?:" + re.source + ")", re.flags.replace("g", ""))) !== 0; }
    return false;
  }
  function coded(s) { var out = [], m; B64.lastIndex = 0; while ((m = B64.exec(s))) if (inside(m[0], 0)) { out.push([m.index, m.index + m[0].length]); } return out; }
  function cut(s, places) {
    if (!places.length) return s;
    places.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var b = "", at = 0; places.forEach(function (p) { if (p[0] >= at) b += s.slice(at, p[0]) + M; at = Math.max(at, p[1]); });
    return b + s.slice(at);
  }

  function count(t) {
    var s = String(t == null ? "" : t), n = 0, h;
    s = s.replace(KEY_RE, function () { n++; return M.slice(0, -1) + " private key>"; });
    h = joined(s, GLUE, true); n += h.length; s = cut(s, h);
    h = joined(s, LINE, false); n += h.length; s = cut(s, h);
    s = known(s, function () { n++; });
    h = coded(s); n += h.length;
    return { text: cut(s, h), masked: n };
  }
  function known(s, seen) {
    COMPILED.forEach(function (r) {
      r.re.lastIndex = 0;
      s = s.replace(r.re, function () {
        var a = arguments, whole = a[0];
        if (whole.indexOf(M) >= 0 && (r.id === "assignment" || r.id === "quoted") && a[4].indexOf(M) >= 0) return whole;
        if (seen) seen();
        return r.rep.replace(/\$(\d)/g, function (_, d) { var v = a[Number(d)]; return v == null ? "" : v; });
      });
    });
    return s;
  }
  function mask(t) { return count(t).text; }
  function scan(t) {
    var s = String(t == null ? "" : t), out = plain(s), left = s.replace(KEY_RE, M), n = joined(left, GLUE, true).length + joined(left, LINE, false).length + coded(known(left)).length;
    if (n) out.push({ rule: "hidden", n: n });
    return out;
  }
  /* what stands in the open */
  function plain(t) {
    var s = String(t == null ? "" : t), out = [], k = (s.match(KEY_RE) || []).length;
    if (k) out.push({ rule: "private-key", n: k });
    COMPILED.forEach(function (r) { r.re.lastIndex = 0; var m = s.match(r.re); if (m && m.length) out.push({ rule: r.id, n: m.length }); });
    return out;
  }
  function secretName(name) { return NAME.test(String(name || "")); }
  function deep(v) {
    if (typeof v === "string") return mask(v);
    if (Array.isArray(v)) return v.map(deep);
    if (v && typeof v === "object") {
      var o = {}; Object.keys(v).forEach(function (k) { o[k] = secretName(k) && typeof v[k] === "string" && v[k] ? M : deep(v[k]); }); return o;
    }
    return v;
  }
  /* JS source to POSIX ERE: \s outside brackets is [[:space:]], inside brackets [:space:]; $n is \n in the replacement */
  function ere(src) {
    var out = "", inB = false;
    for (var i = 0; i < src.length; i++) {
      var c = src.charAt(i);
      if (c === "\\" && i + 1 < src.length) {
        var d = src.charAt(i + 1); i++;
        if (d === "s") { out += inB ? "[:space:]" : "[[:space:]]"; continue; }
        out += "\\" + d; continue;
      }
      if (c === "[" && !inB) inB = true; else if (c === "]" && inB && src.charAt(i - 1) !== "[" && src.slice(i - 2, i) !== "[^") inB = false;
      out += c;
    }
    return out;
  }
  function sed() {
    var lines = ["/" + KEY_BEGIN + "/,/" + KEY_END + "/c\\", M.slice(0, -1) + " private key>"];
    RULES.forEach(function (r) { lines.push("s#" + ere(r[1]) + "#" + r[3].replace(/\$(\d)/g, "\\$1") + "#g" + (r[2] === "i" ? "I" : "")); });
    return lines.join("\n") + "\n";
  }
  W.MeridianSecrets = { mask: mask, count: count, scan: scan, deep: deep, secretName: secretName, sed: sed, rules: RULES.map(function (r) { return r[0]; }).concat(["private-key"]), MARK: M };
})(typeof window !== "undefined" ? window : globalThis);
