package meridian.library.index;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;
import meridian.library.words.Words;

/**
 * The library's index: per card and field the token counts and lengths, the document frequency of every token, the average
 * field lengths, the cards by id and by short id ("t16", "m07"), and a card id named in a question. Built once from the
 * cards it is given; an owner's edit builds a new one. From meridian-knowledge.js (F, ensure, idRef, card).
 */
public final class Index {
    /** the fields searched and their weights; asked: the verified questions a card answers */
    public static final String[] FIELDS = { "title", "problem", "symptoms", "asked", "body" };
    public static final double[] WEIGHTS = { 3, 2.2, 1.5, 0.6, 0.35 };

    /** one card in the index */
    public static final class Doc {
        public final int i;
        public final List<Map<String, Integer>> tf = new ArrayList<>();
        public final int[] len = new int[FIELDS.length];
        public final Set<String> head = new HashSet<>();
        Doc(int i) { this.i = i; }
    }

    public final List<Map<String, Object>> cards;
    public final List<Doc> docs = new ArrayList<>();
    public final Map<String, Integer> df = new HashMap<>();
    public final double[] avg = new double[FIELDS.length];
    private final Map<String, Map<String, Object>> byId = new HashMap<>(), shortId = new HashMap<>();
    private static final Pattern SHORT = Pattern.compile("^[a-z]+\\d+$"), REF = Pattern.compile("^[a-z]\\d{1,2}$"), NOT_ID = Pattern.compile("[^a-z0-9._-]+");

    public Index(List<Map<String, Object>> cards) {
        this.cards = Collections.unmodifiableList(new ArrayList<>(cards));
        for (int i = 0; i < this.cards.size(); i++) {
            Map<String, Object> c = this.cards.get(i);
            Doc d = new Doc(i);
            for (int f = 0; f < FIELDS.length; f++) {
                List<String> t = Words.toks(text(c.get(FIELDS[f])));
                d.len[f] = t.size(); avg[f] += t.size();
                Map<String, Integer> m = new LinkedHashMap<>();
                for (String w : t) m.merge(w, 1, Integer::sum);
                d.tf.add(m);
            }
            d.head.addAll(Words.toks(js(c.get("title")) + " " + js(c.get("problem"))));
            Set<String> seen = new HashSet<>();
            for (Map<String, Integer> m : d.tf) for (String w : m.keySet()) if (seen.add(w)) df.merge(w, 1, Integer::sum);
            docs.add(d);
            String id = Words.fold(text(c.get("id")));
            byId.put(id, c);
            String s = id.split("-", -1)[0];
            if ("fix".equals(c.get("kind")) && SHORT.matcher(s).matches() && !shortId.containsKey(s)) shortId.put(s, c);
        }
        for (int f = 0; f < FIELDS.length; f++) { double a = avg[f] / Math.max(1, docs.size()); avg[f] = a == 0 || Double.isNaN(a) ? 1 : a; }
    }

    public int n() { return docs.size(); }
    public int df(String w) { Integer v = df.get(w); return v == null ? 0 : v; }

    /** a card by its id, or null */
    public Map<String, Object> card(String id) { return byId.get(Words.fold(text(id))); }

    /** a card id in the question ("t16", "M07", "r19-confirm-...", "05.C.TERMUX"), or null */
    public Map<String, Object> idRef(String q) {
        for (String w : Js.re("\\s+").split(NOT_ID.matcher(Words.fold(q)).replaceAll(" "), -1)) {
            if (w.isEmpty()) continue;
            if (byId.containsKey(w)) return byId.get(w);
            if (REF.matcher(w).matches() && shortId.containsKey(w)) return shortId.get(w);
        }
        return null;
    }

    /** JavaScript's String(x || ""): a missing field is "" */
    public static String text(Object v) {
        if (v == null || Boolean.FALSE.equals(v)) return "";
        if (v instanceof String) return (String) v;
        if (v instanceof Double) { double d = (Double) v; if (d == 0 || Double.isNaN(d)) return ""; }
        return String.valueOf(v);
    }
    /** JavaScript's "" + x for a field that may be missing ("undefined") */
    public static String js(Object v) { return v == null ? "undefined" : v instanceof String ? (String) v : String.valueOf(v); }
}
