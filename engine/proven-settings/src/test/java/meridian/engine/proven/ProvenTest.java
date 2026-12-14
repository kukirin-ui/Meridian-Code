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

    static String table() throws Exception { return java.nio.file.Files.readString(java.nio.file.Paths.get("conf/baselines.json")); }

    @Test public void theModelIsRecognizedFirst() {
        Tune.Model m = Tune.recognize("/m/Qwen3.5-2B-Q4_K_M.gguf", null, 1_300_000_000L);
        assertEquals("qwen3.5-2b-q4_k_m", m.id);
        Tune.Model moe = Tune.recognize("/m/MiniCPM5-15B-A2.5B-Q4_K_M.gguf", null, 9_000_000_000L);
        assertTrue(moe.moe); assertEquals("minicpm5-15b-q4_k_m-moe", moe.id);
        assertEquals("q8_0", Tune.recognize("/m/Qwen3-Embedding-0.6B-Q8_0.gguf", null, 0).quant.toLowerCase());
    }

    @Test public void theStartIsWhatIsKnownMindFirstThenTheTableThenThePort() throws Exception {
        Tune.Model m = Tune.recognize(P8083.get("MODEL"), null, 1_300_000_000L);
        Tune.Start s = Tune.start(null, P8083, m, "S26", table());
        assertTrue(s.source, s.source.startsWith("the port's own preset"));                       // no row for qwen3.5-2b
        Tune.Model small = Tune.recognize("/m/Qwen3.5-0.8B-Q4_K_M.gguf", null, 0);
        s = Tune.start(null, P8083.with("MODEL", "/m/Qwen3.5-0.8B-Q4_K_M.gguf"), small, "S26", table());
        assertTrue(s.source, s.source.startsWith("table (0.8b)")); assertEquals("99", s.preset.get("NGL"));
        assertTrue(s.preset.get("ARGS"), s.preset.get("ARGS").endsWith("-fa on -ctk q8_0 -ctv q8_0"));
        assertEquals("the port's own model, port, build and cores stay", "6-8", s.preset.get("CORES"));
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.valueOf(n.incrementAndGet()));
            card("2", 33.0, 420, 1800, true).write(mind, "core");
            s = Tune.start(mind, P8083, m, "S26", table());
            assertTrue(s.source, s.source.startsWith("Mind: measured on this phone, 33.0")); assertEquals("2", s.preset.get("THREADS"));
            assertTrue("another phone's card is not this phone's start", Tune.start(mind, P8083, m, "Pixel 9", table()).source.startsWith("the port's own"));
        }
    }

    @Test public void theRingIsSmallAroundTheStart() throws Exception {
        Tune.Start s = Tune.start(null, P8083, Tune.recognize(P8083.get("MODEL"), null, 0), "S26", table());
        List<Proven.Candidate> r = Tune.ring(s, Tune.cores("6-8"));
        assertTrue(r.size() <= Tune.MAX_RING && r.size() >= 4);
        assertTrue(r.get(0).source.startsWith("start: ")); assertEquals(s.preset.text(), r.get(0).preset.text());
        for (Proven.Candidate x : r) assertNull(x.preset.problem());
        assertEquals(r.size(), r.stream().map(x -> x.preset.text()).distinct().count());
        assertTrue(r.stream().anyMatch(x -> x.preset.get("ARGS").contains("-ctk q4_0")));
        assertTrue("a CPU build never gets GPU layers", Tune.ring(new Tune.Start(Preset.read(P8083.text().replace("BUILD='gpu'", "BUILD='cpu'").replace("NGL='99'", "NGL='0'")), "x"), 2)
            .stream().allMatch(x -> "0".equals(x.preset.get("NGL"))));
        assertEquals(3, Tune.cores("6-8")); assertEquals(3, Tune.cores("0,2,4")); assertEquals(0, Tune.cores(""));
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
            try { Proven.apply(P8083.with("MODEL", "/x/Other.gguf"), best.get(0).card); fail(); } catch (IllegalArgumentException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        }
    }
}
