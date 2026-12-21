package meridian.library.modelcontext;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import meridian.library.search.Search;

/**
 * Does a question asked in a person's own words get the right card, and which bars fit this phone's models best?
 *
 * resources/find/questions.tsv: 75 cards drawn at random, each asked about in English and in Croatian, and 48 questions no
 * card answers, in two sets. "tune" was seen while the search was improved; "exam" was written before any result was seen.
 * Two numbers depend on the models the phone runs, so they are measured and not guessed: near (how alike a card found by
 * meaning has to be) and yes (how sure the reranker has to be). They are chosen on the tune set, and taken only when they are
 * better there by at least MARGIN points and not worse on the exam set; otherwise the defaults stay.
 *
 * Core runs it at rest (the Caretaker: charging and idle) when the models or the cards changed, and in the Self-Test.
 */
public final class FindTune {
    private FindTune() { }

    /** the two bars; of: what they were measured with (pack and models), "" for the defaults */
    public static final class Bars {
        public static final Bars DEFAULT = new Bars(0.55, 0.5, "");
        public final double near, yes; public final String of;
        public Bars(double near, double yes, String of) { this.near = near; this.yes = yes; this.of = of == null ? "" : of; }
    }

    /** the phone's search by meaning: what it answers for a question, given the cards the words found; an exception = no answer */
    public interface Meaning { List<Search.Hit> ask(String question, List<String> also) throws Exception; }

    static final class Case {
        String set, kind, card, q; List<Search.Hit> hits; double ms;
        /** the answers already worked out, by which cards pass the bars: most bars let the same cards through */
        final Map<String, List<String>> seen = new HashMap<>();
        List<String> used(ModelContext mc, Bars b) {
            StringBuilder key = new StringBuilder();
            if (hits != null) for (Search.Hit h : hits) key.append(!Double.isNaN(h.rerank) && h.rerank >= b.yes ? 'y' : h.cosine >= b.near ? 'n' : '-');
            return seen.computeIfAbsent(key.toString(), k -> mc.fused(q, 3, small(b), hits).used);
        }
    }
    static final class Tally { int n, right, wrong, near; }

    /** what one run found: the report in words, the bars to use, and the exam set's result */
    public static final class Result {
        public String report = ""; public Bars bars = Bars.DEFAULT;
        public int read, failed, examRight, examAsked, examWordsRight, falseCards;
        final Map<String, Tally> words = new TreeMap<>(), full = new TreeMap<>();
        int right(String set) { Tally t = words.get(set); return t == null ? 0 : t.right; }
    }

    /** a point is one more right card; a card where none fits costs two, a wrong one half (a wrong card misleads a small model) */
    static final double NONE_COST = 2, WRONG_COST = 0.5, MARGIN = 2;
    static final double[] NEAR = { 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8 }, YES = { 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95 };

    static List<Case> questions() {
        List<Case> l = new ArrayList<>();
        try (InputStream in = FindTune.class.getResourceAsStream("/find/questions.tsv")) {
            if (in == null) throw new IllegalStateException("find/questions.tsv is not in this build");
            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n")) {
                if (line.isEmpty() || line.charAt(0) == '#') continue;
                String[] x = line.split("\t"); Case c = new Case();
                c.set = x[0]; c.kind = x[1]; c.card = x[2]; c.q = x[3]; l.add(c);
            }
        } catch (IOException e) { throw new IllegalStateException(e); }
        return l;
    }

    /** as Chat asks for a model of up to 8B: one card of at most 1800 characters */
    static ModelContext.Options small(Bars b) {
        ModelContext.Options o = new ModelContext.Options(); o.app = "chat"; o.k = 1; o.chars = 1800; o.methods = false; o.brief = false; o.near = b.near; o.yes = b.yes;
        return o;
    }

    /** the cards the words found, for the reranker to read too: also below the words' own bar */
    public static List<String> also(Search search, String q, String app) {
        Search.Options w = new Search.Options().kinds("fix").k(15).minScore(3).minCover(0.2).app(app); w.rel = 0.1;
        List<String> l = new ArrayList<>(); for (Search.Hit h : search.search(q, w)) l.add(h.id());
        return l;
    }

    static void count(Map<String, Tally> t, Case c, List<String> used, List<String> near) {
        Tally a = t.computeIfAbsent(c.set + " " + c.kind, k -> new Tally()); a.n++;
        if (used.contains(c.card)) a.right++; else if (!used.isEmpty()) a.wrong++;
        if (near.contains(c.card)) a.near++;
    }
    static double points(Map<String, Tally> t, String set) {
        double p = 0;
        for (Map.Entry<String, Tally> e : t.entrySet()) if (e.getKey().startsWith(set + " ")) p += e.getKey().endsWith(" none") ? -NONE_COST * e.getValue().wrong : e.getValue().right - WRONG_COST * e.getValue().wrong;
        return p;
    }
    static Map<String, Tally> with(ModelContext mc, List<Case> cases, String set, Bars b) {
        Map<String, Tally> t = new TreeMap<>();
        for (Case c : cases) if (set == null || c.set.equals(set)) {
            List<String> near = new ArrayList<>(); if (c.hits != null) for (Search.Hit h : c.hits) near.add(h.id());
            count(t, c, c.used(mc, b), near);
        }
        return t;
    }

    /** the whole run; meaning null: words only (what a phone without the search servers has) */
    public static Result run(ModelContext mc, Search search, Meaning meaning, String of) {
        Result r = new Result(); List<Case> cases = questions(); String why = ""; boolean gone = false;
        for (Case c : cases) {
            List<String> near = new ArrayList<>();
            for (Search.Hit h : search.search(c.q, new Search.Options().kinds("fix").k(10).minScore(0.1).minCover(0.01))) near.add(h.id());
            count(r.words, c, mc.forModel(c.q, 3, small(Bars.DEFAULT)).used, near);
            if (meaning == null) continue;
            if (Thread.currentThread().isInterrupted()) { why = "stopped"; gone = true; break; }
            long t0 = System.nanoTime();
            try { c.hits = meaning.ask(c.q, also(search, c.q, "chat")); for (Search.Hit h : c.hits) if (!Double.isNaN(h.rerank)) { r.read++; break; } }
            catch (Exception e) { r.failed++; why = String.valueOf(e.getMessage()); if (r.failed >= 5 && r.failed * 2 > cases.indexOf(c)) { gone = true; break; } }
            c.ms = (System.nanoTime() - t0) / 1e6;
        }
        StringBuilder out = new StringBuilder("The right card for a model of up to 8B, one card (tune: seen while improving; exam: never tuned on)\n\n");
        table(out, "Words only", r.words);
        for (Map.Entry<String, Tally> e : r.words.entrySet()) if (e.getKey().startsWith("exam ")) if (e.getKey().endsWith("none")) r.falseCards += e.getValue().wrong; else { r.examRight += e.getValue().right; r.examAsked += e.getValue().n; }
        r.examWordsRight = r.examRight;
        if (meaning != null && (gone || r.failed * 4 > cases.size())) out.append(String.format(Locale.ROOT, "%nThe search by meaning did not answer (%d times, last: %s): nothing was tuned.%n", r.failed, why));
        else if (meaning != null) {
            Bars best = Bars.DEFAULT; double was = points(with(mc, cases, "tune", best), "tune"), top = was;
            for (double y : r.read > 0 ? YES : new double[0]) { Bars b = new Bars(best.near, y, of); double p = points(with(mc, cases, "tune", b), "tune"); if (p > top) { top = p; best = b; } }
            for (double n : NEAR) { Bars b = new Bars(n, best.yes, of); double p = points(with(mc, cases, "tune", b), "tune"); if (p > top) { top = p; best = b; } }
            double e0 = points(with(mc, cases, "exam", Bars.DEFAULT), "exam"), e1 = points(with(mc, cases, "exam", best), "exam");
            boolean take = top - was >= MARGIN && e1 >= e0;
            r.bars = take ? best : new Bars(Bars.DEFAULT.near, Bars.DEFAULT.yes, of);
            r.full.putAll(with(mc, cases, null, r.bars));
            r.examRight = 0; r.falseCards = 0;
            for (Map.Entry<String, Tally> e : r.full.entrySet()) if (e.getKey().startsWith("exam ")) if (e.getKey().endsWith("none")) r.falseCards += e.getValue().wrong; else r.examRight += e.getValue().right;
            table(out.append('\n'), "Words, meaning and the reranker", r.full);
            double[] ms = cases.stream().filter(c -> c.hits != null).mapToDouble(c -> c.ms).sorted().toArray();
            out.append(String.format(Locale.ROOT, "%n  the reranker read the cards for %d of %d questions; %d searches failed %s%n", r.read, cases.size(), r.failed, why));
            if (ms.length > 0) out.append(String.format(Locale.ROOT, "  time: half under %.0f ms, 95 %% under %.0f ms%n", ms[ms.length / 2], ms[ms.length * 95 / 100]));
            out.append(String.format(Locale.ROOT, "  bars: near %.2f, yes %.2f. The best found on the tune set was near %.2f, yes %.2f: %.1f points there (the defaults %.1f), %.1f on the exam (%.1f): %s%n",
                r.bars.near, r.bars.yes, best.near, best.yes, top, was, e1, e0, take ? "taken" : best == Bars.DEFAULT ? "the defaults are the best" : "not taken, the gain is too small or the exam is worse"));
        }
        r.report = out.toString();
        return r;
    }

    static void table(StringBuilder out, String title, Map<String, Tally> t) {
        out.append(title).append('\n');
        t.forEach((k, a) -> out.append(k.endsWith("none") ? String.format(Locale.ROOT, "  %-9s of %d questions no card answers, %d got a card%n", k, a.n, a.wrong)
            : String.format(Locale.ROOT, "  %-9s right card %d of %d (%d %%), a wrong one %d, none %d; in the first 10: %d%n", k, a.right, a.n, Math.round(100.0 * a.right / a.n), a.wrong, a.n - a.right - a.wrong, a.near)));
    }

    /** one card as the search server answers it; null when this build's pack does not have it */
    public static Search.Hit hit(Search search, String id, double cosine, double rerank) {
        Map<String, Object> card = search.index().card(id);
        if (card == null || !"fix".equals(card.get("kind")) || !(cosine <= 1.0001)) return null;
        Search.Hit h = new Search.Hit(card, Math.min(1, cosine), 1, cosine, false); h.cosine = Math.min(1, cosine); h.rerank = rerank;
        return h;
    }
}
