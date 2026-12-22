package com.meridian.core.fixer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.fixer.localize.Localize;
import meridian.fixer.program.Program;
import meridian.fixer.sbfl.Sbfl;
import meridian.fixer.templates.Priors;
import meridian.fixer.templates.Templates;
import meridian.kernel.json.Json;

/**
 * The Fixer's tested engine, run by Core for every app (Parallel, Chat, the Lab) instead of each page's own copy:
 *   fixer.candidates {case, error, priors}            -> {ok, candidates: [{file, line, desc, pattern, files}]}
 *   fixer.localize   {lang, expect, error, files, coverage} -> {ok, ranked: [{file, line, w}]}
 *   fixer.rankCards / fixer.topSimilar {query, cards, n} -> {ok, ranked: [{i, score, shape, tfidf, bm25}]}   (Rust)
 *   fixer.mineTemplates {cards} -> {ok, templates: [{id, template, covered, confidence}]}               (Rust)
 *   fixer.candidates also asks the Rust core for rules mined from the case's proven cards (anti-unification, kernel/unify:
 *   unifyFix); each rewrite a rule makes goes first, the Sandbox judges it like any other candidate (Getafix's order)
 *   fixer.rules {cards, max} -> {ok, rules: [{lang, wrong, fixed, support, confidence ...}]}               (Rust)
 *   fixer.recordOutcome / fixer.calibration / fixer.importCalibration: the one model record (CoreModelRecord)
 * The Java is the same engine as the page's (fixer/template-repair's same-as-old tests hold them equal); a page that
 * cannot reach Core (an app on its own) keeps running its own copy, so every app still works without Core.
 */
public final class FixerEngine {
    private FixerEngine() { }

    public static void install(android.content.Context c) { CoreModelRecord.open(c); FixerApi.engine(FixerEngine::counted); INSTALLED = true; }

    /* what the Board's FixerProbe reads: counters since Core started, the last failure, whether Rust answers */
    private static volatile boolean INSTALLED;
    private static final java.util.concurrent.atomic.AtomicLong ASKED = new java.util.concurrent.atomic.AtomicLong(), RULES = new java.util.concurrent.atomic.AtomicLong();
    private static volatile String LAST_FAILURE;
    static boolean installed() { return INSTALLED; }
    static long asked() { return ASKED.get(); }
    static long ruleOffers() { return RULES.get(); }
    static String lastFailure() { return LAST_FAILURE; }
    /** null when the Rust core answers a small question, else why not */
    static String rustProblem() {
        try { String r = meridian.kernel.rust.RustCore.call("structSimilarity", "{\"a\":\"x\",\"b\":\"x\"}"); return r != null && r.contains("\"ok\":true") ? null : "an unexpected answer: " + r; }
        catch (Throwable t) { return t.getClass().getSimpleName() + (t.getMessage() == null ? "" : ": " + t.getMessage()); }
    }

    /** repair.diagnose for an app without the Repair engine (CoreAsks): this engine reads the error, nothing is run; null when
     *  it takes Parallel (Diagnosis says when) */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> diagnose(Map<String, Object> input) {
        return meridian.core.fixer.Diagnosis.of(input, c -> {
            Map<String, Object> q = new LinkedHashMap<>(); q.put("case", c); q.put("error", c.get("error"));
            Object r = Json.parse(counted("fixer.candidates", Json.json(q)));
            Object l = r instanceof Map ? ((Map<String, Object>) r).get("candidates") : null;
            return l instanceof List ? (List<Object>) l : new ArrayList<>();
        });
    }

    static String counted(String method, String json) {
        String r = answer(method, json);
        if (r != null) {
            ASKED.incrementAndGet();
            if (r.startsWith("{\"ok\":false")) LAST_FAILURE = method + ": " + (r.length() > 300 ? r.substring(0, 300) : r);
        }
        return r;
    }

    @SuppressWarnings("unchecked")
    static String answer(String method, String json) {
        /* structural retrieval over proven fixes runs in Meridian's Rust core (native/retrieval structural, held to the
           golden answers of the page's meridian-struct.js): the cards go once, each answer names a card by its place */
        if ("fixer.rankCards".equals(method)) return meridian.kernel.rust.RustCore.call("structRank", json == null ? "{}" : json);
        if ("fixer.topSimilar".equals(method)) return meridian.kernel.rust.RustCore.call("structTop", json == null ? "{}" : json);
        if ("fixer.mineTemplates".equals(method)) return meridian.kernel.rust.RustCore.call("structMine", json == null ? "{}" : json);
        if ("fixer.rules".equals(method)) return meridian.kernel.rust.RustCore.call("unifyRules", json == null ? "{}" : json);
        if (CoreModelRecord.handles(method)) {
            try { Object in = Json.parse(json == null || json.isEmpty() ? "{}" : json); return CoreModelRecord.answer(method, in instanceof Map ? (Map<String, Object>) in : new LinkedHashMap<>()); }
            catch (Throwable t) { Map<String, Object> e = new LinkedHashMap<>(); e.put("ok", false); e.put("why", "the model record failed: " + t.getClass().getSimpleName()); return Json.json(e); }
        }
        if (!"fixer.candidates".equals(method) && !"fixer.localize".equals(method)) return null;
        try {
            Object in = Json.parse(json == null || json.isEmpty() ? "{}" : json);
            Map<String, Object> a = in instanceof Map ? (Map<String, Object>) in : new LinkedHashMap<>();
            Map<String, Object> out = new LinkedHashMap<>();
            if ("fixer.candidates".equals(method)) {
                Map<String, Object> c = a.get("case") instanceof Map ? (Map<String, Object>) a.get("case") : new LinkedHashMap<>();
                Map<String, Object> err = a.get("error") instanceof Map ? (Map<String, Object>) a.get("error") : new LinkedHashMap<>();
                Priors pr = a.get("priors") instanceof Map ? new Priors((Map<String, Object>) a.get("priors")) : new Priors();
                List<Object> list = new ArrayList<>();
                for (Templates.Candidate k : Templates.candidates(c, err, pr)) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("file", k.file); m.put("line", k.line); m.put("desc", k.desc); m.put("pattern", k.pattern); m.put("files", k.files);
                    list.add(m);
                }
                List<Object> rules = ruleCandidates(c, list);
                RULES.addAndGet(rules.size());
                list.addAll(0, rules);
                out.put("ok", true); out.put("candidates", list);
            } else {
                List<Map<String, Object>> files = new ArrayList<>();
                if (a.get("files") instanceof List) for (Object o : (List<Object>) a.get("files")) if (o instanceof Map) files.add((Map<String, Object>) o);
                Map<String, Object> err = a.get("error") instanceof Map ? (Map<String, Object>) a.get("error") : new LinkedHashMap<>();
                Map<String, Object> cov = a.get("coverage") instanceof Map ? (Map<String, Object>) a.get("coverage") : null;
                List<Object> list = new ArrayList<>();
                for (Sbfl.Location l : Localize.localize(String.valueOf(a.getOrDefault("lang", "")), a.get("expect"), err, Program.of(files), cov)) {
                    Map<String, Object> m = new LinkedHashMap<>(); m.put("file", l.file); m.put("line", l.line); m.put("w", l.w); list.add(m);
                }
                out.put("ok", true); out.put("ranked", list);
            }
            return Json.json(out);
        } catch (Throwable t) {
            Map<String, Object> e = new LinkedHashMap<>(); e.put("ok", false); e.put("why", "the Fixer's engine failed: " + t.getClass().getSimpleName() + (t.getMessage() == null ? "" : ": " + t.getMessage()));
            return Json.json(e);
        }
    }

    /**
     * The rewrites of rules mined from the case's proven cards (Rust: learning::unify through unifyFix), as candidates
     * in the page's shape: {file, line, desc, pattern: "rule", files}. A rewrite another candidate already makes is left
     * out; at most 8; nothing when the case has no cards or the Rust core is not on this phone.
     */
    @SuppressWarnings("unchecked")
    static List<Object> ruleCandidates(Map<String, Object> c, List<Object> already) {
        List<Object> out = new ArrayList<>();
        if (!(c.get("cards") instanceof List) || ((List<Object>) c.get("cards")).isEmpty() || !(c.get("files") instanceof List)) return out;
        List<Map<String, Object>> prog = new ArrayList<>();
        for (Object o : (List<Object>) c.get("files")) if (o instanceof Map) {
            Map<String, Object> f = (Map<String, Object>) o; Map<String, Object> g = new LinkedHashMap<>();
            Object t = f.get("text") != null ? f.get("text") : f.get("broken");
            g.put("path", String.valueOf(f.get("path"))); g.put("text", t == null ? "" : String.valueOf(t)); prog.add(g);
        }
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("cards", c.get("cards")); req.put("lang", String.valueOf(c.getOrDefault("lang", ""))); req.put("files", prog); req.put("max", 8);
        Object ans;
        try { ans = Json.parse(meridian.kernel.rust.RustCore.call("unifyFix", Json.json(req))); } catch (Throwable t) { return out; }
        if (!(ans instanceof Map) || !Boolean.TRUE.equals(((Map<String, Object>) ans).get("ok")) || !(((Map<String, Object>) ans).get("edits") instanceof List)) return out;
        java.util.Set<String> seen = new java.util.HashSet<>();
        java.util.Set<String> failed = Templates.lessonKeys(c.get("lessons") instanceof List ? (List<Object>) c.get("lessons") : null, String.valueOf(c.getOrDefault("lang", "")));
        for (Object o : already) if (o instanceof Map) seen.add(textsKey(((Map<String, Object>) o).get("files")));
        for (Object o : (List<Object>) ((Map<String, Object>) ans).get("edits")) {
            if (!(o instanceof Map)) continue;
            Map<String, Object> e = (Map<String, Object>) o, rule = e.get("rule") instanceof Map ? (Map<String, Object>) e.get("rule") : new LinkedHashMap<>();
            String file = String.valueOf(e.get("file")); int line = ((Number) e.get("line")).intValue();
            String before = null;
            for (Map<String, Object> f : prog) if (file.equals(f.get("path"))) { String[] L = ((String) f.get("text")).split("\n", -1); if (line >= 1 && line <= L.length) before = L[line - 1]; }
            if (before == null || failed.contains(Templates.changeKey(before, String.valueOf(e.get("text"))))) continue;   /* Core: it failed before */
            List<Object> files = new ArrayList<>();
            for (Map<String, Object> f : prog) {
                Map<String, Object> g = new LinkedHashMap<>(); g.put("path", f.get("path"));
                String t = (String) f.get("text");
                if (file.equals(f.get("path"))) { String[] L = t.split("\n", -1); if (line >= 1 && line <= L.length) { L[line - 1] = String.valueOf(e.get("text")); t = String.join("\n", L); } }
                g.put("text", t); files.add(g);
            }
            if (!seen.add(textsKey(files))) continue;
            Object sup = rule.get("support");
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("file", file); m.put("line", line);
            m.put("desc", "a rule learned from " + (sup instanceof List ? ((List<Object>) sup).size() : 0) + " proven fixes (" + rule.get("wrong") + " -> " + rule.get("fixed") + ")");
            m.put("pattern", "rule"); m.put("files", files);
            out.add(m);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static String textsKey(Object files) {
        StringBuilder b = new StringBuilder();
        if (files instanceof List) for (Object f : (List<Object>) files) if (f instanceof Map) b.append(((Map<String, Object>) f).get("text")).append('\u0000');
        return b.toString();
    }
}
