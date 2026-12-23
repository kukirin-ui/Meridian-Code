package meridian.engine.proven;

import meridian.library.testdb.PyDb;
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
            try { Proven.apply(P8083.with("MODEL", "/x/Other.gguf"), best.get(0).card); fail(); } catch (IllegalArgumentException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        }
    }

    @Test public void theFastestGpuCardOfAModelIsWhatTurboStartsFrom() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.valueOf(n.incrementAndGet()));
            String model = "/data/data/com.termux/files/home/models/Qwen3.5-2B-Q4_K_M.gguf";
            assertNull(Proven.fastest(mind, model, "S26"));
            BuildCard bench = card("4", 40.0, 900, 0, true); bench.port = "8080"; bench.method = BuildCard.LLAMA_BENCH; bench.rssMb = 0; bench.write(mind, "core");
            assertEquals("Auto-tweak's card is used when no server ran", "4", Proven.fastest(mind, model, "S26").threads);
            card("2", 33.0, 420, 1800, true).write(mind, "core");
            assertEquals("the serving path counts more than the kernels alone", "2", Proven.fastest(mind, model, "S26").threads);
            BuildCard cpu = card("6", 50.0, 90, 1800, true); cpu.ngl = "0"; cpu.write(mind, "core");
            assertEquals("Turbo runs on the GPU: a CPU card says nothing about it", "2", Proven.fastest(mind, model, "S26").threads);
            assertNull(Proven.fastest(mind, model, "Pixel 9")); assertNull(Proven.fastest(mind, "/m/Other.gguf", "S26"));
        }
    }
}
