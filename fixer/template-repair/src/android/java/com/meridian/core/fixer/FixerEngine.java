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
 *   fixer.recordOutcome / fixer.calibration / fixer.importCalibration: the one model record (CoreModelRecord)
 * The Java is the same engine as the page's (fixer/template-repair's same-as-old tests hold them equal); a page that
 * cannot reach Core (an app on its own) keeps running its own copy, so every app still works without Core.
 */
public final class FixerEngine {
    private FixerEngine() { }

    public static void install(android.content.Context c) { CoreModelRecord.open(c); FixerApi.engine(FixerEngine::answer); }

    @SuppressWarnings("unchecked")
    static String answer(String method, String json) {
        /* structural retrieval over proven fixes runs in Meridian's Rust core (native/retrieval structural, held to the
           golden answers of the page's meridian-struct.js): the cards go once, each answer names a card by its place */
        if ("fixer.rankCards".equals(method)) return meridian.kernel.rust.RustCore.call("structRank", json == null ? "{}" : json);
        if ("fixer.topSimilar".equals(method)) return meridian.kernel.rust.RustCore.call("structTop", json == null ? "{}" : json);
        if ("fixer.mineTemplates".equals(method)) return meridian.kernel.rust.RustCore.call("structMine", json == null ? "{}" : json);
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
}
