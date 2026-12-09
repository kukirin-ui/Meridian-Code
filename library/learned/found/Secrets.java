// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Secrets.java, whole file (lines 1-74)
package com.meridian.core.mind;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 3.0.15: Core's copy of the family's one secret sanitizer's rules (shared/web/meridian-secrets.js), so Core can refuse a
 * write that carries a secret even when the app that sent it did not mask it (an older pinned copy, a bug, a hostile app).
 * Pure (no Android). The rules are the same ids and the same sources as the JavaScript file (adapted there from gitleaks'
 * default config, MIT licence); SecretsTest reads meridian-secrets.js and fails when the two lists differ, so they cannot
 * drift apart. Core only scans (which kinds, how many); it never logs or returns a secret's value.
 */
public final class Secrets {
    private Secrets() { }

    /** id, source, flags ("i" or ""), exactly as in meridian-secrets.js RULES */
    static final String[][] RULES = {
        { "github", "\\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})", "" },
        { "sk-key", "\\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}", "" },
        { "stripe", "\\b[srp]k_(live|test|prod)_[A-Za-z0-9]{10,}", "" },
        { "huggingface", "\\bhf_[A-Za-z0-9]{20,}", "" },
        { "aws", "\\b(AKIA|ASIA|ABIA|ACCA|A3T[A-Z0-9])[A-Z0-9]{16}\\b", "" },
        { "google", "\\bAIza[0-9A-Za-z_-]{30,}", "" },
        { "slack", "\\bxox[abposr]-[A-Za-z0-9-]{10,}", "" },
        { "groq", "\\bgsk_[A-Za-z0-9]{20,}", "" },
        { "gitlab", "\\bglpat-[A-Za-z0-9_-]{20,}", "" },
        { "npm", "\\bnpm_[A-Za-z0-9]{36}", "" },
        { "telegram", "\\b[0-9]{8,10}:AA[A-Za-z0-9_-]{33}", "" },
        { "jwt", "\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}", "" },
        { "url-password", "([a-z][a-z0-9+.-]*://)[^/\\s:@]+:[^/\\s@]+@", "i" },
        { "auth-header", "\\b(Bearer|Basic|Token)\\s+[A-Za-z0-9._~+/=-]{6,}", "i" },
        { "cookie", "\\b((Set-)?Cookie:\\s*)[^\\s;]+", "i" },
        { "assignment", "\\b([A-Za-z0-9_]*(api[_-]?key|token|secret|password|passwd|credential|auth))\\b([\"']?\\s*[:=]\\s*[\"']?)([^\"'\\s,;<]{6,})", "i" },
    };
    static final Pattern KEY = Pattern.compile("-----BEGIN [A-Z ]*PRIVATE KEY-----");
    private static final Pattern[] COMPILED = new Pattern[RULES.length];
    static {
        for (int i = 0; i < RULES.length; i++)
            COMPILED[i] = Pattern.compile(RULES[i][1], "i".equals(RULES[i][2]) ? Pattern.CASE_INSENSITIVE : 0);
    }

    /** the kinds of secret in s as "rule xN", never the values; empty when there is none (a masked <SECRET> is none) */
    public static List<String> scan(String s) {
        List<String> out = new ArrayList<>();
        if (s == null || s.isEmpty()) return out;
        int k = count(KEY.matcher(s));
        if (k > 0) out.add("private-key x" + k);
        for (int i = 0; i < RULES.length; i++) {
            int n = count(COMPILED[i].matcher(s));
            if (n > 0) out.add(RULES[i][0] + " x" + n);
        }
        return out;
    }

    /** scan every string value of a JSON value (keys left out: a field named "token" is not a secret), depth-bounded */
    public static List<String> scanValues(Object json) { return scan(strings(json, new StringBuilder(), 0).toString()); }

    static StringBuilder strings(Object v, StringBuilder b, int depth) {
        if (depth > 6 || b.length() > 40000) return b;
        if (v instanceof String) b.append((String) v).append('\n');
        else if (v instanceof org.json.JSONObject) {
            org.json.JSONObject o = (org.json.JSONObject) v; java.util.Iterator<String> it = o.keys();
            while (it.hasNext()) strings(o.opt(it.next()), b, depth + 1);
        } else if (v instanceof org.json.JSONArray) {
            org.json.JSONArray a = (org.json.JSONArray) v; for (int i = 0; i < a.length(); i++) strings(a.opt(i), b, depth + 1);
        }
        return b;
    }

    private static int count(Matcher m) { int n = 0; while (m.find()) n++; return n; }
}
