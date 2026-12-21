package meridian.library.modelcontext;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.library.index.Index;
import meridian.library.pack.Pack;
import meridian.library.query.Query;
import meridian.library.search.Search;
import meridian.kernel.jscompat.Js;
import meridian.library.words.Words;

/**
 * What a model gets with a question: the agent layer, then 1 to 3 whole cards sized to the model, or NO CARD. Never the
 * whole library: a wrong card misleads a small model more than no card. From meridian-knowledge.js (compact, qaFor, icmText,
 * label, splitQuery, forModel, the fusion in forModelAsync, isTask), the same text to the byte.
 *   cards: under 4B one, under 9B two, else three; 3600 characters each; a too long card becomes its ICM form, then is cut at
 *   a line end with "(card cut here: ask for the rest)"
 *   a method card fills a free slot only for a 4B+ model, and only when it matches strongly (22 with a fix card, 12 without)
 *   a question in 2 or 3 parts searches each part; each part's best card first, the room shared, never grown
 *   a reranker that read the question with each card (both searches' cards) decides alone: its cards at "yes" or more, best
 *   first; when it finds none, the words decide as if there were no vectors. Without it, keyword and vector hits fuse by
 *   reciprocal rank: 1/(60 + keyword rank) + 1/(60 + vector rank)
 */
public final class ModelContext {
    public static final int CARD_CHARS = 3600;

    /** what forModel returns */
    public static final class Context {
        public final List<String> used = new ArrayList<>(), statuses = new ArrayList<>();
        public boolean noCard;
        public String helper = "", text = "";
    }

    /** the caller's choices; 0 or null takes the default */
    public static final class Options {
        public int k, chars;
        public double minScore, minCover;
        /** the bars for a card found by meaning (its cosine) and for the reranker's yes; measured on the phone (FindTune) */
        public double near = FindTune.Bars.DEFAULT.near, yes = FindTune.Bars.DEFAULT.yes;
        public String app, helper;
        public boolean methods = true, split = true, brief = true;
        public List<Search.Hit> hits;
    }

    private final Pack pack;
    private final Search search;
    public ModelContext(Pack pack, Search search) { this.pack = pack; this.search = search; }

    private static final Pattern FIX_DROP = Pattern.compile("^- \\*\\*(Sources|Fixed by|Used):"), FIX_KEEP = Pattern.compile("^- \\*\\*"),
        SECTION = Pattern.compile("\\n(?=## )"), METHOD_PART = Pattern.compile("^## (Question|Answer|How we know|Purpose|Application Method|Verification|Output Contract|Safety)"),
        BLANKS = Pattern.compile("\\n{3,}");

    /** the part of a card a model needs: what, steps, verify (Sources and Used stay in the file) */
    @SuppressWarnings("unchecked")
    public static String compact(Map<String, Object> c, int maxChars) {
        String b = Index.text(c.get("body"));
        if ("fix".equals(c.get("kind"))) {
            List<String> out = new ArrayList<>(); boolean skip = false;
            for (String l : b.split("\n", -1)) {
                if (FIX_DROP.matcher(l).find()) skip = true; else if (FIX_KEEP.matcher(l).find()) skip = false;
                if (!skip) out.add(l);
            }
            b = String.join("\n", out);
        } else {
            String[] parts = SECTION.split(b, -1); List<String> pick = new ArrayList<>();
            for (int i = 0; i < parts.length; i++) if (i == 0 || METHOD_PART.matcher(parts[i]).find()) pick.add(parts[i]);
            b = String.join("\n", pick);
        }
        b = Js.trim(BLANKS.matcher(b).replaceAll("\n\n"));
        Object io = c.get("icm");
        boolean hasMethod = io instanceof Map && truthy(((Map<String, Object>) io).get("method"));
        if (maxChars != 0 && b.length() > maxChars && hasMethod) b = icmText(c);
        if (maxChars != 0 && b.length() > maxChars) {
            int at = b.lastIndexOf("\n", maxChars - 40);
            b = b.substring(0, at > 0 ? at : maxChars - 40) + "\n(card cut here: ask for the rest)";
        }
        return b;
    }

    @SuppressWarnings("unchecked")
    public static String icmText(Map<String, Object> c) {
        Map<String, Object> i = c.get("icm") instanceof Map ? (Map<String, Object>) c.get("icm") : new LinkedHashMap<String, Object>();
        String intent = truthy(i.get("intent")) ? Index.js(i.get("intent")) : truthy(c.get("problem")) ? Index.js(c.get("problem")) : "";
        return "# " + Index.js(c.get("title")) + "\nIntent: " + intent + (truthy(i.get("context")) ? "\nContext: " + Index.js(i.get("context")) : "") + "\nMethod: " + Index.js(i.get("method"));
    }

    public static String label(Map<String, Object> c) {
        Object s = c.get("status");
        return "proven".equals(s) ? "PROVEN " + Index.js(c.get("cat")) : "verified".equals(s) ? "VERIFIED (source-checked)" : "inbox".equals(s) ? "INBOX (unreviewed)" : "APEX method";
    }

    /** the card's verified answers that fit the question best (n at most, within chars), or "" */
    @SuppressWarnings("unchecked")
    public static String qaFor(Map<String, Object> c, String query, int n, int chars) {
        if (!(c.get("qa") instanceof List) || ((List<Object>) c.get("qa")).isEmpty()) return "";
        Set<String> qw = new HashSet<>(Words.toks(query));
        List<Object[]> ranked = new ArrayList<>();
        for (Object o : (List<Object>) c.get("qa")) {
            Map<String, Object> x = (Map<String, Object>) o;
            List<String> t = Words.toks(Index.text(x.get("q")));
            int hit = 0; for (String w : t) if (qw.contains(w)) hit++;
            double s = t.isEmpty() ? 0 : (double) hit / t.size();
            if (s >= 0.34) ranked.add(new Object[] { x, s });
        }
        ranked.sort((a, b) -> Double.compare((Double) b[1], (Double) a[1]));
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < Math.min(n == 0 ? 1 : n, ranked.size()); i++) {
            Map<String, Object> x = (Map<String, Object>) ranked.get(i)[0];
            String t = "\nVerified answer (checked against its source):\nQ: " + Index.js(x.get("q")) + "\nA: " + Index.js(x.get("a")) + (truthy(x.get("src")) ? "\nSource: " + Index.js(x.get("src")) : "");
            if (chars == 0 || out.length() + t.length() <= chars) out.append(t);
        }
        return out.toString();
    }

    private static final Pattern PARTS = Pattern.compile(("\\n\\s*(?:\\d+[.)]|[-*•])\\s+|\\?\\s+(?=\\S)|;\\s+|[,.]?\\s+(?:and also|also|plus|i jo[šŠ]|tako[đĐ]er|isto tako)\\s+(?=\\w)")
        .replace("\\S", "[^" + Js.SPACE.substring(1)).replace("\\s", Js.SPACE), Pattern.CASE_INSENSITIVE);
    private static final Pattern LEAD = Pattern.compile("^\\s*(?:\\d+[.)]|[-*•])\\s+".replace("\\s", Js.SPACE));

    /** the parts of a question that asks two or three things; empty for one question */
    public List<String> splitQuery(String q) {
        String t = (q == null ? "" : q).replace("\r", "");
        List<String> bits = new ArrayList<>();
        for (String x : PARTS.split(t, -1)) {
            x = Js.trim(LEAD.matcher(x).replaceFirst(""));
            if (!x.isEmpty() && Query.groups(x, search.index()::df).size() >= 2) bits.add(x);
        }
        return bits.size() > 1 ? new ArrayList<>(bits.subList(0, Math.min(3, bits.size()))) : new ArrayList<String>();
    }

    /** text for a local model: prefix + 1..3 cards sized to the model (b = size in billions; 0 = unknown) */
    public Context forModel(String query, double b, Options o) {
        if (o == null) o = new Options();
        int planK = b != 0 && b < 4 ? 1 : b != 0 && b < 9 ? 2 : 3, planChars = CARD_CHARS;
        if (o.k != 0) planK = Math.min(3, o.k);
        if (o.chars != 0) planChars = Math.min(planChars, o.chars);
        double minScore = o.minScore != 0 ? o.minScore : 14, minCover = o.minCover != 0 ? o.minCover : 0.55;
        List<Search.Hit> hits = o.hits != null ? new ArrayList<>(o.hits) : search.search(query, new Search.Options().kinds("fix").k(planK).minScore(minScore).minCover(minCover).app(o.app).helper(o.helper));
        if (hits.size() < planK && (b == 0 || b >= 4) && o.methods)
            hits.addAll(search.search(query, new Search.Options().kinds("method").k(1).minScore(hits.isEmpty() ? 12 : 22).minCover(hits.isEmpty() ? 0.5 : 0.6).app(o.app).ids(false)));
        List<String> parts = o.split ? splitQuery(query) : new ArrayList<String>();
        if (parts.size() > 1) {
            Set<String> seen = new HashSet<>(); List<Search.Hit> merged = new ArrayList<>();
            for (String pq : parts) {
                List<Search.Hit> r = search.search(pq, new Search.Options().kinds("fix").k(1).minScore(minScore).minCover(minCover).app(o.app).helper(o.helper));
                if (!r.isEmpty() && seen.add(r.get(0).id())) merged.add(r.get(0));
            }
            for (Search.Hit h : hits) if (seen.add(h.id())) merged.add(h);
            if (merged.size() > 1) {
                int n = Math.min(3, Math.max(planK, Math.min(parts.size(), merged.size())));
                if (o.chars != 0) planChars = (int) Math.floor((double) o.chars / n);
                planK = n;
            }
            hits = merged;
        }
        if (hits.size() > planK) hits = new ArrayList<>(hits.subList(0, planK));
        String prefix = o.brief ? pack.prefixFor(o.app) : "";
        Context out = new Context();
        out.helper = !hits.isEmpty() && "fix".equals(hits.get(0).card.get("kind"))
            ? search.route(Index.js(hits.get(0).card.get("title")) + " " + Index.js(hits.get(0).card.get("problem")), o.app) : "";
        if (hits.isEmpty()) {
            out.noCard = true; out.helper = "";
            out.text = (prefix.isEmpty() ? "" : prefix + "\n\n") + "INDEX SEARCH: NO CARD in the library for this question. Answer from your own knowledge when it is code, maths, an explanation or a general fact. Only for a phone fix, command, flag or package you are not sure exists: say NO CARD and give the discovery step (command -v, --help, pkg search) instead of a guess.";
            return out;
        }
        StringBuilder txt = new StringBuilder(prefix + "\n\nINDEX SEARCH found " + hits.size() + " card" + (hits.size() > 1 ? "s" : "") + ". Name the card id you use.\n");
        for (Search.Hit h : hits) {
            String why = "";
            if (h.keyword != 0 || h.vector != 0) why = " via" + (h.keyword != 0 ? " keyword #" + h.keyword : "") + (h.vector != 0 ? " vector #" + h.vector : "");
            txt.append("\n--- CARD ").append(h.id()).append(" [").append(label(h.card)).append("]").append(why).append(" ---\n")
               .append(compact(h.card, planChars)).append(qaFor(h.card, query, 1, 1000)).append("\n");
        }
        for (Search.Hit h : hits) { out.used.add(h.id()); out.statuses.add(Index.js(h.card.get("status"))); }
        out.text = Js.trim(txt.toString());
        return out;
    }

    /**
     * Keyword hits (searched with k 10) and vector hits (cosine >= 0.55, best first) fused by reciprocal rank, different card
     * families preferred while the slots allow; then forModel with them. vector null = no answer in time: keyword only.
     */
    public Context fused(String query, double b, Options o, List<Search.Hit> vector) {
        if (o == null) o = new Options();
        if (vector == null) return forModel(query, b, o);
        List<Search.Hit> read = new ArrayList<>(); boolean any = false;
        for (Search.Hit h : vector) if (!Double.isNaN(h.rerank)) { any = true; if (h.rerank >= o.yes) read.add(h); }
        if (any && read.isEmpty()) return forModel(query, b, o);
        int planK = b != 0 && b < 4 ? 1 : b != 0 && b < 9 ? 2 : 3;
        if (o.k != 0) planK = Math.min(3, o.k);
        List<Search.Hit> kw = search.search(query, new Search.Options().kinds("fix").k(10).minScore(o.minScore != 0 ? o.minScore : 14).minCover(o.minCover != 0 ? o.minCover : 0.55).app(o.app).helper(o.helper));
        Map<String, Search.Hit> combined = new LinkedHashMap<>();
        for (int i = 0; i < kw.size(); i++) {
            Search.Hit h = kw.get(i), x = new Search.Hit(h.card, h.score, h.cover, 0, false);
            x.keyword = i + 1; combined.put(h.id(), x);
        }
        for (int i = 0; i < vector.size(); i++) {
            Search.Hit h = vector.get(i), x = combined.get(h.id());
            if (h.cosine < o.near) continue;
            if (x == null) { x = new Search.Hit(h.card, h.cosine, 1, 0, false); x.cosine = h.cosine; combined.put(h.id(), x); }
            x.vector = i + 1; x.cosine = h.cosine;
        }
        List<Search.Hit> list = new ArrayList<>(combined.values());
        for (Search.Hit h : list) h.rrf = (h.keyword != 0 ? 1.0 / (60 + h.keyword) : 0) + (h.vector != 0 ? 1.0 / (60 + h.vector) : 0);
        list.sort((x, y) -> Double.compare(y.rrf, x.rrf));
        if (any) { read.sort((x, y) -> Double.compare(y.rerank, x.rerank)); for (Search.Hit h : read) h.rrf = h.rerank; list = read; }
        List<Search.Hit> fused = new ArrayList<>(); Set<String> seenFam = new HashSet<>();
        for (int i = 0; i < list.size() && fused.size() < planK; i++) {
            Search.Hit h = list.get(i);
            String fam = Index.text(h.card.get("family"));
            if (!fam.isEmpty() && seenFam.contains(fam) && fused.size() + 1 < planK) continue;
            if (!fam.isEmpty()) seenFam.add(fam);
            h.rank = h.rrf; if (h.keyword == 0) h.score = h.cosine;
            fused.add(h);
        }
        Options p = copy(o); p.split = false; p.hits = fused;
        return forModel(query, b, p);
    }

    private static Options copy(Options o) {
        Options p = new Options();
        p.k = o.k; p.chars = o.chars; p.minScore = o.minScore; p.minCover = o.minCover; p.app = o.app; p.helper = o.helper; p.methods = o.methods; p.split = o.split; p.brief = o.brief; p.hits = o.hits; p.near = o.near; p.yes = o.yes;
        return p;
    }

    /* JavaScript's /i without /u never folds a non-ASCII letter into an ASCII one (no Kelvin sign for k): ASCII folding only */
    private static final int CI = Js.I;
    private static final Pattern CARD_WORD = Js.re("\\b(card|kartic|recipe|recept)\\w*", CI),
        HELLO = Js.re("^(hi|hello|hey|thanks|thank you|bok|hvala|ok|okay|pozdrav|cao|zdravo)\\b", CI),
        TASK = Js.re("\\b(error|fail|failed|fails|not working|doesn'?t work|crash|broken|stuck|slow|fix|install|build|compile|termux|adb|llama|gguf|vulkan|opencl|gpu|root|magisk|twrp|rom|flash|bootloop|fastboot|windows|bsod|driver|ssh|server|ollama|webui|pkg|apt|pip|npm|git|python|kernel|battery|overheat|hot|wifi|dns|vpn|permission|denied|how (do|can|to)|why does|command|script|apk|signing|theme|benchmark)\\b", CI),
        TASK2 = Js.re("\\b(stops?|stopped|missing|killed|kills|dies|died|lost|losing|drops?|dropped|vanish\\w*|won'?t|can'?t|cannot|isn'?t|no result|not (receiving|attaching|loading|starting|booting|showing)|exact (command|sequence|steps)|sequence of|walk me through|verify|check whether|udp|broadcast|multicast|sideload|lineage|maskrom|loader|lsposed|hooks?|xposed|bootloader|xbl|firmware|recovery|upgrade)\\b", CI),
        HR1 = Js.re("\\b(ne radi|ne pali|ne pokrece|ne ide|nije instaliran|kako (da|mogu|se|instal|pokren|popravi)|zasto (mi )?(ne|se|je)|popravi|instaliraj|pokreni)\\b"),
        HR2 = Js.re("\\b(gresk|greska|pogresk|srus|zapel|zaglav|instal|pregrij|grije|baterij|dozvol|upravljack|naredb|skript|paket|potpis|rutanj)\\w*");

    /** a task the cards are for (a fix, a command, a build), not small talk or a word question; English and Croatian */
    public boolean isTask(String q) {
        String t = Js.trim(q == null ? "" : q);
        if (CARD_WORD.matcher(t).find() && search.index().idRef(t) != null) return true;
        if (t.length() < 12) return false;
        if (HELLO.matcher(t).find() && t.length() < 40) return false;
        if (TASK.matcher(t).find() || TASK2.matcher(t).find()) return true;
        String f = Words.fold(t);
        Matcher m = HR1.matcher(f);
        return m.find() || HR2.matcher(f).find();
    }

    static boolean truthy(Object v) {
        if (v == null || Boolean.FALSE.equals(v)) return false;
        if (v instanceof String) return !((String) v).isEmpty();
        if (v instanceof Double) { double d = (Double) v; return d != 0 && !Double.isNaN(d); }
        return true;
    }
}
