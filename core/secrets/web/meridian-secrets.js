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
    ["telegram", "\\b[0-9]{8,10}:AA[A-Za-z0-9_-]{33}", "", "<SECRET>"],
    ["jwt", "\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}", "", "<SECRET>"],
    ["url-password", "\\b([a-z][a-z0-9+.-]{0,30}://)[^/\\s:@]{1,200}:[^/\\s@]{1,500}@", "i", "$1<SECRET>@"],
    ["authorization", "\\b(Authorization[\"']?\\s*[:=]\\s*[\"']?(Bearer|Basic|Token|Digest)\\s+)[^\"'\\s<]{4,}", "i", "$1<SECRET>"],
    ["auth-header", "\\b(Bearer|Basic|Token)\\s+([A-Za-z0-9._~+/=-]{5,}[0-9][A-Za-z0-9._~+/=-]*|[A-Za-z0-9._~+/=-]*[0-9][A-Za-z0-9._~+/=-]{5,}|[A-Za-z0-9._~+/=-]{20,})", "i", "$1 <SECRET>"],
    ["cookie", "\\b((Set-)?Cookie:[ \\t]*)[^\\s\"'][^\\r\\n\"']*", "i", "$1<SECRET>"],
    ["quoted", "\\b([A-Za-z0-9_]*(api[_-]?key|access[_-]?key|private[_-]?key|secret[_-]?key|encryption[_-]?key|token|secret|password|passwd|passphrase|_pwd|credential|auth))\\b([\"']?\\s*[:=]\\s*)(\"([^\"\\\\<]|\\\\.){6,}\"|'[^'<]{6,}')", "i", "$1$3\"<SECRET>\""],
    ["assignment", "\\b([A-Za-z0-9_]*(api[_-]?key|access[_-]?key|private[_-]?key|secret[_-]?key|encryption[_-]?key|token|secret|password|passwd|passphrase|_pwd|credential|auth))\\b([\"']?\\s*[:=]\\s*[\"']?)([^\"'\\s,;<]{6,})", "i", "$1$3<SECRET>"]
  ];
  var KEY_BEGIN = "-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----", KEY_END = "-----END [A-Z ]*PRIVATE KEY( BLOCK)?-----";
  /* a variable's or a field's name that says it holds a secret */
  var NAME = new RegExp("^(?!(OLD)?PWD$)(?!.*TOKENI[ZS])(?!.*(^|_)(MAX|MIN|N|NUM|INPUT|OUTPUT|TOTAL|NEW|COMPLETION|PROMPT|CACHED|REASONING)_?TOKENS)(.*(SECRET|PASSW|PASSPHRASE|CREDENTIAL|TOKEN).*|.*KEYS?|(.*[_-])?(KEYS?|PASS|PWD|AUTH(ORI[ZS]ATION|_?HEADER)?|COOKIES?|CREDS?|SESSION(_?ID|_?KEY)?|PRIVATE|HMAC|JWT|WEBHOOK)([_-].*)?)$", "i");
  /*SECRETS-END*/
  var KEY_RE = new RegExp(KEY_BEGIN + "[\\s\\S]*?(" + KEY_END + "|$)", "g");
  var COMPILED = RULES.map(function (r) { return { id: r[0], re: new RegExp(r[1], "g" + r[2]), rep: r[3] }; });

  function count(t) {
    var s = String(t == null ? "" : t), n = 0;
    s = s.replace(KEY_RE, function () { n++; return M.slice(0, -1) + " private key>"; });
    COMPILED.forEach(function (r) {
      r.re.lastIndex = 0;
      s = s.replace(r.re, function () {
        var a = arguments, whole = a[0];
        if (whole.indexOf(M) >= 0 && (r.id === "assignment" || r.id === "quoted") && a[4].indexOf(M) >= 0) return whole;
        n++;
        return r.rep.replace(/\$(\d)/g, function (_, d) { var v = a[Number(d)]; return v == null ? "" : v; });
      });
    });
    return { text: s, masked: n };
  }
  function mask(t) { return count(t).text; }
  function scan(t) {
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
