package meridian.engine.proven;

import static org.junit.Assert.*;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import meridian.engine.portpreset.Preset;
import meridian.library.mind.BuildCard;
import meridian.library.mind.Mind;
import org.junit.Test;

public final class ProvenTest {
    static final Preset P8083 = Preset.read("ROLE='chat'\nPORT='8083'\nBUILD='gpu'\nMODEL='/data/data/com.termux/files/home/models/Qwen3.5-2B-Q4_K_M.gguf'\nCTX='4096'\nTHREADS='3'\nCORES='6-8'\nNGL='99'\nARGS='-np 1 --jinja'\nWAIT='120'\n");

    @Test public void candidatesSayWhereTheyCameFromAndAreFew() {
        List<Proven.Candidate> c = Proven.candidates(P8083, "THREADS=2 CORES=6-7", "Exynos 2600 SoC preset");
        assertEquals("the port's own preset", c.get(0).source); assertEquals(P8083.text(), c.get(0).preset.text());
        assertTrue(c.size() <= Proven.MAX_CANDIDATES && c.size() >= 4);
        for (Proven.Candidate x : c) { assertNull(x.preset.problem()); assertFalse(x.source.isEmpty()); }
        assertEquals("the same preset is tried once", c.size(), c.stream().map(x -> x.preset.text()).distinct().count());
        assertTrue(c.stream().anyMatch(x -> x.source.startsWith("measured: Exynos 2600") && "2".equals(x.preset.get("THREADS"))));
    }

    static BuildCard card(String threads, double tg, double pp, long rss, boolean ok) {
        BuildCard c = new BuildCard(); c.port = "8083"; c.role = "chat"; c.model = "Qwen3.5-2B-Q4_K_M.gguf"; c.modelBytes = 1_300_000_000L; c.build = "gpu b7400"; c.device = "S26";
        c.ctx = "4096"; c.threads = threads; c.cores = "6-8"; c.ngl = "99"; c.args = "-np 1 --jinja"; c.ok = ok; c.why = ok ? "" : "FAIL"; c.ppTps = tg * 10; c.tgTps = tg; c.rssMb = rss; c.fitNeedMb = 2000;
        if (!ok) { c.ppTps = 0; c.tgTps = 0; c.rssMb = 0; }
        c.ppTps = pp; return c;
    }

    @Test public void theBestAreTheFastestThatRanFromMind() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.valueOf(n.incrementAndGet()));
            card("2", 28.0, 380, 1800, true).write(mind, "core");
            card("3", 31.2, 410, 1900, true).write(mind, "core");
            card("4", 31.2, 400, 1850, true).write(mind, "core");
            BuildCard failed = card("5", 0, 0, 0, false); failed.write(mind, "core");
            mind.put(card("6", 99, 999, 100, true).put(), "core");      // put but never measured: SOURCE, not shown
            List<Proven.Ranked> best = Proven.best(mind, "8083", 3);
            assertEquals(3, best.size());
            assertEquals("3", best.get(0).card.threads); assertEquals("4", best.get(1).card.threads); assertEquals("2", best.get(2).card.threads);
            assertTrue(Proven.best(mind, "8080", 3).isEmpty());
            Map<String, String> ch = Proven.apply(P8083.with("THREADS", "4"), best.get(0).card);
            assertEquals(Map.of("THREADS", "3"), ch);
            assertTrue(Proven.apply(P8083, best.get(0).card).isEmpty());
            try { Proven.apply(P8083.with("MODEL", "/x/Other.gguf"), best.get(0).card); fail(); } catch (IllegalArgumentException expected) { }
        }
    }
}
