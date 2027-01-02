package com.meridian.core;

import android.content.Context;

import com.meridian.core.data.AskLine;
import com.meridian.core.engine.EngineApi;
import com.meridian.core.fixer.FixerEngine;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.bus.ports.AskDesk;
import meridian.core.secrets.SecretScan;
import meridian.kernel.json.Json;
import meridian.library.fixes.KeepRule;

/**
 * The asks Core answers for an app that lacks the engine (bus/ports AskDesk has the rules; conf/ports.json "asks" the list):
 *   knowledge.find     the library's part (the pack, searched as for the app's own model) and whole proven fixes and lessons
 *   knowledge.keep     Core's stores, by KeepRule and the stores' own rules, as the app that asks
 *   knowledge.outcome  how a job ended, or whether the cards of one prompt helped
 *   knowledge.google   lays something into GleGoo for the owner to send (core/google); nothing goes out from here
 *   repair.diagnose    a program and its error read by Core's Fixer engine; anything that has to run goes to Parallel
 * It joins parts of Core, so it stands with the composition root. Every store is reached as the asking app, never as Core.
 */
final class CoreAsks {
    private CoreAsks() { }

    static void install(final Context app) {
        AskDesk d = new AskDesk(new AskLine(app), android.os.SystemClock::elapsedRealtime, SecretScan::mask);
        d.local("knowledge.find", (in, who, stopped) -> find(app, in, who));
        d.local("knowledge.keep", (in, who, stopped) -> keep(app, in, who));
        d.local("knowledge.outcome", (in, who, stopped) -> outcome(app, in, who));
        d.local("knowledge.google", (in, who, stopped) -> com.meridian.core.google.GoogleDoor.ask(app, in));
        d.local("repair.diagnose", (in, who, stopped) -> FixerEngine.diagnose(in));
        d.host(new com.meridian.core.work.EngineHost(app));   /* an app that is closed: its engines start without its screen */
        AskLine.DESK = d;
    }

    /* the rooms of knowledge.find (library/pack meridian-knowledge.js ROOMS): how much a model of that size gets */
    private static Map<String, Object> find(Context c, Map<String, Object> in, String who) {
        String q = text(in.get("q")).trim(); List<Object> used = new ArrayList<>(), cards = new ArrayList<>(); String words = "", note = "";
        double b = in.get("modelB") instanceof Number ? ((Number) in.get("modelB")).doubleValue() : 0;
        String room = in.get("room") instanceof String ? (String) in.get("room") : b > 0 && b <= 8 ? "small" : "full";
        if (!q.isEmpty()) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("op", "formodel"); p.put("q", q); p.put("app", in.get("app") instanceof String ? in.get("app") : who); p.put("modelB", "tiny".equals(room) ? 1.0 : b);
            if (!"full".equals(room)) { p.put("k", 1.0); p.put("chars", "tiny".equals(room) ? 700.0 : 1800.0); }
            p.put("methods", in.get("methods") instanceof Boolean ? in.get("methods") : "full".equals(room));
            android.os.Bundle x = new android.os.Bundle(); x.putString("v", Json.json(p));
            Map<String, Object> r = map(Json.parse(EngineApi.handle("engine.pack", x).getString("v")));
            List<Object> ids = list(r.get("used")), st = list(r.get("statuses"));
            if (ids.isEmpty()) note = text(r.get("text"));
            else {
                words = text(r.get("text")); used.addAll(ids);
                for (int i = 0; i < ids.size(); i++) { Map<String, Object> k = new LinkedHashMap<>(); k.put("id", ids.get(i)); k.put("title", ids.get(i)); k.put("status", i < st.size() ? st.get(i) : ""); k.put("version", ""); k.put("from", "library"); cards.add(k); }
            }
        }
        Map<String, Object> pr = map(in.get("proven")), err = map(pr.get("error"));
        String sig = (text(err.get("signature")) + "\n" + text(err.get("text"))).trim();
        List<Object> fixes = shelf(c, who, pr, "fix", "cards", sig), lessons = shelf(c, who, pr, "lesson", "lessons", sig);
        Map<String, Object> out = new LinkedHashMap<>(), ev = new LinkedHashMap<>();
        ev.put("cards", "words"); ev.put("why", "found by Core, by its words");
        out.put("verdict", used.isEmpty() && fixes.isEmpty() && lessons.isEmpty() ? "nothing" : "found"); out.put("text", words); out.put("note", note); out.put("used", used); out.put("cards", cards);
        out.put("fixes", fixes); out.put("lessons", lessons); out.put("evidence", ev);
        return out;
    }
    private static List<Object> shelf(Context c, String who, Map<String, Object> proven, String kind, String count, String sig) {
        double n = proven.get(count) instanceof Number ? ((Number) proven.get(count)).doubleValue() : 0;
        if (n <= 0 || sig.isEmpty()) return new ArrayList<>();
        Map<String, Object> a = new LinkedHashMap<>(); a.put("q", sig.length() > 500 ? sig.substring(0, 500) : sig); a.put("lang", proven.get("lang")); a.put("limit", Math.min(20, n)); a.put("kind", kind);
        return list(call(c, who, "lib.search", a).get("cards"));
    }

    private static Map<String, Object> keep(Context c, Map<String, Object> in, String who) {
        String why = KeepRule.why(in);
        if (why != null) throw new IllegalArgumentException("Not kept: " + why + ".");
        String kind = KeepRule.kind(in); Map<String, Object> rec = new LinkedHashMap<>(map(in.get(kind)));
        if ("card".equals(kind)) throw new IllegalArgumentException("Not kept: learned cards are written by Chat, Parallel or NullCloud.");
        if ("lesson".equals(kind)) { rec.put("kind", "lesson"); rec.put("tier", "failed"); }
        if ("doc".equals(kind)) rec.put("kind", "doc");
        Map<String, Object> r = call(c, who, "fix".equals(kind) || "lesson".equals(kind) ? "lib.put" : "episode".equals(kind) ? "mind.episode" : "mind.put", rec);
        if (!Boolean.TRUE.equals(r.get("ok"))) throw new IllegalArgumentException("Not kept: " + (r.get("why") == null ? "Core gave no reason" : r.get("why")) + ".");
        boolean merged = Boolean.TRUE.equals(r.get("merged")) || r.get("dup") != null;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("verdict", merged ? "merged" : "kept"); out.put("id", text(r.get("id"))); out.put("merged", merged); out.put("trust", text(r.get("trust"))); out.put("evidence", text(in.get("evidence")));
        return out;
    }

    private static Map<String, Object> outcome(Context c, Map<String, Object> in, String who) {
        List<Object> cards = list(in.get("cards")); Map<String, Object> last = null;
        List<Map<String, Object>> tell = new ArrayList<>();
        if (cards.isEmpty()) tell.add(in);
        else {   /* the page's own rule (library/mind outcome): a pass counts for every card, a fail counts a little against it */
            boolean pass = in.get("reward") instanceof Number && ((Number) in.get("reward")).doubleValue() == 1;
            for (Object id : cards) {
                Map<String, Object> o = new LinkedHashMap<>(); o.put("action", (pass ? "card-proven:" : "card-tried:") + id); o.put("ctx", in.get("ctx")); o.put("reward", pass ? 1.0 : 0.4);
                if (pass) o.put("evidence", in.get("evidence")); o.put("card", String.valueOf(id)); o.put("scope", "sandbox"); tell.add(o);
            }
        }
        int told = 0;
        for (Map<String, Object> o : tell) { last = call(c, who, "mind.outcome", o); if (Boolean.TRUE.equals(last.get("ok"))) told++; }
        if (told == 0) throw new IllegalArgumentException("Not kept: " + (last == null || last.get("why") == null ? "Core gave no reason" : last.get("why")) + ".");
        Map<String, Object> out = new LinkedHashMap<>(); out.put("verdict", "kept"); out.put("told", (double) told); out.put("evidence", text(in.get("evidence"))); out.put("trust", text(last.get("trust")));
        return out;
    }

    /** one of the provider's own methods, as the asking app: the stores judge that app's right to write, not Core's */
    private static Map<String, Object> call(Context c, String who, String method, Map<String, Object> in) {
        String v = AskLine.as(c, who, method, Json.json(in));
        return v == null ? new LinkedHashMap<>() : map(Json.parse(v));
    }
    private static String text(Object o) { return o == null ? "" : String.valueOf(o); }
    @SuppressWarnings("unchecked") private static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<>(); }
    @SuppressWarnings("unchecked") private static List<Object> list(Object o) { return o instanceof List ? (List<Object>) o : new ArrayList<>(); }
}
