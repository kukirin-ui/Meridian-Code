package meridian.engine.proven;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.engine.portpreset.Preset;
import meridian.kernel.trust.Trust;
import meridian.library.mind.BuildCard;
import meridian.library.mind.Mind;

/**
 * A port's proven settings: what to try, which measured best, and the preset that would carry it. Keeps nothing of its
 * own: what was measured lives in Core's Mind as build cards (library/mind); a preset changes only when the owner
 * applies one (port-preset's set.sh with the lines apply() gives).
 *   candidates: the port's own preset first, then a few changes, each saying where it came from. Never more than eight:
 *               each is a real start on the phone, one at a time.
 *   best: the port's build cards that ran (OBSERVED or better), fastest writing first, then reading, then less RAM.
 */
public final class Proven {
    private Proven() { }

    public static final int MAX_CANDIDATES = 8;

    /** a preset to measure and why it is tried */
    public static final class Candidate {
        public final Preset preset; public final String source;
        Candidate(Preset preset, String source) { this.preset = preset; this.source = source; }
    }

    /**
     * What to measure for a port. measured: values a source measured on this kind of phone ("THREADS=3 CORES=6-8 NGL=99"
     * from the S26 SoC preset), may be empty. The same preset twice is tried once.
     */
    public static List<Candidate> candidates(Preset base, String measured, String measuredFrom) {
        List<Candidate> out = new ArrayList<>(); List<String> seen = new ArrayList<>();
        add(out, seen, base, "the port's own preset");
        if (measured != null && !measured.isBlank()) {
            Preset p = base;
            for (String kv : measured.trim().split("\\s+")) { String[] a = kv.split("=", 2); if (a.length == 2) p = p.with(a[0], a[1]); }
            add(out, seen, p, "measured: " + measuredFrom);
        }
        int t = num(base.get("THREADS"));
        if (t > 1) add(out, seen, base.with("THREADS", String.valueOf(t - 1)), "rule: one thread fewer (big.LITTLE: the slow cores hold the fast ones back)");
        add(out, seen, base.with("THREADS", String.valueOf(t + 1)), "rule: one thread more");
        if ("gpu".equals(base.get("BUILD"))) {
            if (!"99".equals(base.get("NGL"))) add(out, seen, base.with("NGL", "99"), "rule: every layer on the GPU");
            add(out, seen, base.with("NGL", "0"), "rule: the GPU build on the CPU alone, to see what the GPU gives");
        }
        int c = num(base.get("CTX"));
        if (c > 2048) add(out, seen, base.with("CTX", String.valueOf(c / 2)), "rule: half the context (less RAM, a faster start)");
        while (out.size() > MAX_CANDIDATES) out.remove(out.size() - 1);
        return out;
    }
    private static void add(List<Candidate> out, List<String> seen, Preset p, String why) { if (p.problem() == null && !seen.contains(p.text())) { seen.add(p.text()); out.add(new Candidate(p, why)); } }
    private static int num(String s) { try { return Integer.parseInt(s); } catch (NumberFormatException e) { return 0; } }

    /** a measured configuration and its trust */
    public static final class Ranked {
        public final BuildCard card; public final Trust trust; public final String id;
        Ranked(String id, BuildCard card, Trust trust) { this.id = id; this.card = card; this.trust = trust; }
    }

    /** the port's best measured configurations, at most n */
    public static List<Ranked> best(Mind mind, String port, int n) {
        List<Ranked> r = new ArrayList<>();
        for (Map<String, Object> row : mind.cards("build-" + port + "-")) {
            BuildCard c = BuildCard.of((String) row.get("body")); Trust t = Trust.of((String) row.get("trust"));
            if (c != null && c.ok && t.ordinal() >= Trust.OBSERVED.ordinal()) r.add(new Ranked((String) row.get("id"), c, t));
        }
        r.sort(Comparator.comparingDouble((Ranked x) -> -x.card.tgTps).thenComparingDouble(x -> -x.card.ppTps).thenComparingLong(x -> x.card.rssMb));
        return r.subList(0, Math.min(n, r.size()));
    }

    /** the KEY=value changes that turn the port's preset into this measured one (each one a set.sh call); empty: the same */
    public static Map<String, String> apply(Preset current, BuildCard c) {
        Map<String, String> ch = new LinkedHashMap<>();
        String[][] kv = { { "CTX", c.ctx }, { "THREADS", c.threads }, { "CORES", c.cores }, { "NGL", c.ngl }, { "ARGS", c.args } };
        for (String[] x : kv) if (!x[1].equals(current.get(x[0]))) ch.put(x[0], x[1]);
        if (!current.get("MODEL").endsWith("/" + c.model) && !current.get("MODEL").equals(c.model)) throw new IllegalArgumentException("that card was measured with another model (" + c.model + ")");
        return ch;
    }
}
