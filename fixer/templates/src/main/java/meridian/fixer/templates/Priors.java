package meridian.fixer.templates;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.kernel.jscompat.Js;
import meridian.kernel.json.Json;

/**
 * What the templates learned on this phone: per language and error class, for each pattern, a Beta(wins + 1, losses + 1)
 * estimate; a pattern is weighed by its posterior mean against the 0.5 prior (2 (wins + 1) / (runs + 2)), a progress run
 * counts half a win, and past 400 runs old evidence is halved so the ranking follows the cases of now. Proven cards from
 * Core seed it once each (a card this phone made itself is marked counted and never seeded). From meridian-repair.js
 * (priors, learnedWeight, learn, seedFromCards, counted, learned, patBase), the same numbers; stored as JSON by the owner.
 */
public final class Priors {
    final Map<String, Object> p;
    public Priors() { this(new LinkedHashMap<String, Object>()); }
    public Priors(Map<String, Object> state) { p = state; }
    @SuppressWarnings("unchecked")
    public static Priors fromJson(String json) {
        try { Object o = Json.parse(json == null || json.isEmpty() ? "{}" : json); return new Priors(o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<String, Object>()); }
        catch (IllegalArgumentException e) { return new Priors(); }
    }
    public synchronized String toJson() { return Json.json(p); }
    public Map<String, Object> state() { return p; }

    private static final Pattern BASE = Js.re("[+:(]");
    public static String patBase(Object pattern) { return Js.split(BASE, pattern == null ? "" : Js.string(pattern)).get(0); }

    /** a count kept as JSON: any number, 0 for what is none (a damaged store never throws) */
    static double num(Object st, int i) { Object v = st instanceof List && ((List<?>) st).size() > i ? ((List<?>) st).get(i) : null; double d = v instanceof Number ? ((Number) v).doubleValue() : 0; return d >= 0 && d < 1e9 ? d : 0; }
    @SuppressWarnings("unchecked")
    public synchronized double learnedWeight(String lang, String cls, String pattern) {
        Object m = p.get(lang + "|" + cls);
        Object st = m instanceof Map ? ((Map<String, Object>) m).get(patBase(pattern)) : null;
        if (!(st instanceof List)) return 1;
        return 2 * (num(st, 0) + 1) / (num(st, 1) + 2);
    }

    @SuppressWarnings("unchecked")
    public synchronized void learn(String lang, String cls, String pattern, double gain) {
        if (!(gain >= 0 && gain <= 1)) return;                 /* NaN too */
        String k = lang + "|" + cls;
        if (!(p.get(k) instanceof Map)) p.put(k, new LinkedHashMap<String, Object>());
        Map<String, Object> m = (Map<String, Object>) p.get(k);
        String b = patBase(pattern);
        if (!(m.get(b) instanceof List) || ((List<Object>) m.get(b)).size() != 2) { List<Object> z = new ArrayList<>(); z.add(0.0); z.add(0.0); m.put(b, z); }
        List<Object> st = (List<Object>) m.get(b);
        double won = num(st, 0) + gain, ran = num(st, 1) + 1;
        if (ran > 400) { won *= 0.5; ran *= 0.5; }
        st.set(0, won); st.set(1, ran);
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> done() { if (!(p.get("__cards") instanceof Map)) p.put("__cards", new LinkedHashMap<String, Object>()); return (Map<String, Object>) p.get("__cards"); }

    /** a card this phone made from its own runs: never seeded on top */
    public synchronized void counted(String id) { if (id == null || id.isEmpty()) return; done().put(id, 1.0); }

    /** each proven card a template made counts once as a win for its patterns in its error class */
    @SuppressWarnings("unchecked")
    public synchronized int seedFromCards(List<Object> cards) {
        Map<String, Object> done = done(); int n = 0;
        for (Object c0 : cards == null ? new ArrayList<Object>() : cards) {
            Map<String, Object> card = c0 instanceof Map ? (Map<String, Object>) c0 : null;
            Object tools = card == null ? null : card.get("tools");
            Object rep = tools instanceof Map ? ((Map<String, Object>) tools).get("repair") : null;
            String via = truthy(rep) ? Js.string(rep) : "";
            Object id = card == null ? null : card.get("id");
            if (!truthy(id) || truthy(done.get(Js.string(id))) || !via.startsWith("template:")) continue;
            done.put(Js.string(id), 1.0); n++;
            Object err = card.get("error");
            Object et = err instanceof Map ? ((Map<String, Object>) err).get("text") : null;
            Map<String, Object> e = new LinkedHashMap<>(); e.put("text", truthy(et) ? et : "");
            String cls = ErrorFacts.errClass(e);
            for (String pat : via.substring(9).split("\\+", -1)) learn(Js.string(card.get("lang")), cls, pat, 1);
        }
        List<String> ids = Js.keyOrder(new ArrayList<>(done.keySet()));
        if (ids.size() > 2000) for (String k : ids.subList(0, ids.size() - 2000)) done.remove(k);
        return n;
    }

    /** what the templates learned, best first: [lang, cls, pattern, wins, runs, rate] */
    @SuppressWarnings("unchecked")
    public synchronized List<Object[]> learned() {
        List<Object[]> out = new ArrayList<>();
        for (String k : Js.keyOrder(new ArrayList<>(p.keySet()))) {
            String[] a = k.split("\\|", -1); if (a.length != 2 || !(p.get(k) instanceof Map)) continue;
            Map<String, Object> m = (Map<String, Object>) p.get(k);
            for (String b : Js.keyOrder(new ArrayList<>(m.keySet()))) { Object st = m.get(b); double w = num(st, 0), r = num(st, 1); out.add(new Object[] { a[0], a[1], b, w, r, (w + 1) / (r + 2) }); }
        }
        out.sort((x, y) -> { double d = (Double) y[5] - (Double) x[5]; if (d != 0) return d < 0 ? -1 : 1; double e = (Double) y[4] - (Double) x[4]; return e == 0 ? 0 : e < 0 ? -1 : 1; });
        return out;
    }

    static boolean truthy(Object v) { return v != null && !Boolean.FALSE.equals(v) && !"".equals(v) && !(v instanceof Number && (((Number) v).doubleValue() == 0 || Double.isNaN(((Number) v).doubleValue()))); }
}
