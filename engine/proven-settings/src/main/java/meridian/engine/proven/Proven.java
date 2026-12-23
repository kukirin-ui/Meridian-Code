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
 * A port's proven settings: which measured best, and the preset that would carry it. Keeps nothing of its
 * own: what was measured lives in Core's Mind as build cards (library/mind); a preset changes only when the owner
 * applies one (port-preset's set.sh with the lines apply() gives).
 *   what to measure is the optimizer's to say (native/tune; engine/bench-runner runs it).
 *   best: the port's build cards that ran (OBSERVED or better), fastest writing first, then reading, then less RAM.
 */
public final class Proven {
    private Proven() { }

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
            /* only what the serving path measured: llama-bench's kernel numbers are not comparable (BuildCard, C5) */
            if (c != null && c.ok && BuildCard.SERVER.equals(c.method) && t.ordinal() >= Trust.OBSERVED.ordinal()) r.add(new Ranked((String) row.get("id"), c, t));
        }
        r.sort(Comparator.comparingDouble((Ranked x) -> -x.card.tgTps).thenComparingDouble(x -> -x.card.ppTps).thenComparingLong(x -> x.card.rssMb));
        return r.subList(0, Math.min(n, r.size()));
    }

    /** the fastest card of a model with every layer on this phone's GPU, on any port: from the serving path when there is one,
     *  else Auto-tweak's; null when it was never measured here */
    public static BuildCard fastest(Mind mind, String model, String device) {
        BuildCard best = null;
        for (Map<String, Object> row : mind.cards("build-")) {
            BuildCard c = BuildCard.of((String) row.get("body"));
            if (c == null || !c.ok || !c.device.equals(device) || Trust.of((String) row.get("trust")).ordinal() < Trust.OBSERVED.ordinal()) continue;
            if (c.model.isEmpty() || !(model.equals(c.model) || model.endsWith("/" + c.model)) || !c.ngl.matches("[1-9]\\d*") || c.cores.isEmpty()) continue;
            boolean server = BuildCard.SERVER.equals(c.method), had = best != null && BuildCard.SERVER.equals(best.method);
            if (best == null || (server != had ? server : c.tgTps > best.tgTps)) best = c;
        }
        return best;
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
