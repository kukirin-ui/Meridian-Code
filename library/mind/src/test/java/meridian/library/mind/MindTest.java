package meridian.library.mind;

import meridian.library.testdb.PyDb;
import static org.junit.Assert.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** Core's Mind on a real SQLite with FTS5; and the build card that bench results arrive as. */
public final class MindTest {
    PyDb db; Mind mind; final AtomicLong clock = new AtomicLong(1_765_000_000_000L), seq = new AtomicLong();

    @Before public void setUp() throws Exception { db = new PyDb(); mind = new Mind(db, clock::incrementAndGet, () -> String.format("%013d", seq.incrementAndGet())); }
    @After public void tearDown() { db.close(); }

    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    /** Core's Knowledge page lists what was learned, newest first, by kind and in pages, and exports all of it as Markdown */
    @Test public void whatWasLearnedIsListedNewestFirstAndExportedWhole() {
        mind.put(m("title", "Vulkan on Xclipse", "body", "all layers on the GPU, flash attention off"), "chat");
        mind.put(m("kind", "skill", "id", "pb-ram", "title", "Free RAM before a load", "body", "stop the cached apps first, then load"), "parallel");
        mind.put(m("title", "Termux storage", "body", "run termux-setup-storage once before reading Download"), "core");
        Map<String, Object> all = mind.learned("", 0, 50);
        List<?> rows = (List<?>) all.get("rows");
        assertEquals(3L, ((Number) all.get("total")).longValue());
        assertEquals("Termux storage", ((Map<?, ?>) rows.get(0)).get("title"));
        assertEquals("chat", ((Map<?, ?>) rows.get(2)).get("app"));
        assertFalse("the list carries no bodies", ((Map<?, ?>) rows.get(0)).containsKey("body"));
        Map<String, Object> skills = mind.learned("skill", 0, 50);
        assertEquals(1L, ((Number) skills.get("total")).longValue());
        assertEquals("pb-ram", ((Map<?, ?>) ((List<?>) skills.get("rows")).get(0)).get("id"));
        assertEquals(1, ((List<?>) mind.learned("", 2, 50).get("rows")).size());
        assertEquals(1, ((List<?>) mind.learned("", 0, 1).get("rows")).size());
        try { mind.learned("secret", 0, 50); fail(); } catch (IllegalArgumentException expected) { }
        String md = mind.learnedMarkdown("2026-12-21 04:30");
        assertTrue(md.startsWith("# What Meridian has learned"));
        assertTrue(md.contains("card 2, skill 1, ctx 0, doc 0"));
        assertTrue(md.contains("## Free RAM before a load") && md.contains("stop the cached apps first, then load"));
        assertTrue(md.indexOf("## Termux storage") < md.indexOf("## Vulkan on Xclipse"));
        assertTrue(md.contains("skill · UNVERIFIED · from parallel"));
    }

    @Test public void aWriterClaimsSourceAtMostOnlyCoreMore() {
        assertEquals("SOURCE", mind.put(m("title", "Vulkan on Xclipse", "body", "all layers on the GPU", "trust", "VERIFIED"), "chat").get("trust"));
        assertEquals("VERIFIED", mind.put(m("title", "Core's own", "body", "a proven fact by Core", "trust", "VERIFIED"), "core").get("trust"));
    }

    @Test public void theSameTextIsOneRecord() {
        String id = (String) mind.put(m("title", "llama.cpp threads", "body", "fewer threads with the GPU are faster on big.LITTLE phones"), "chat").get("id");
        Map<String, Object> again = mind.put(m("title", "llama.cpp threads", "body", "Fewer threads, with the GPU, are faster on big.LITTLE phones!"), "nullcloud");
        assertEquals(id, again.get("id")); assertEquals("exact", again.get("dup"));
    }

    @Test public void anAppsOwnIdChangesInPlaceAnotherAppsIsRefused() {
        assertEquals(false, mind.put(m("id", "my-note", "body", "first text here"), "chat").get("updated"));
        Map<String, Object> u = mind.put(m("id", "my-note", "body", "second text, changed"), "chat");
        assertEquals(true, u.get("updated"));
        assertEquals(false, mind.put(m("id", "my-note", "body", "taken over"), "nullcloud").get("ok"));
        try { mind.put(m("id", "X", "body", "bad id"), "chat"); fail(); } catch (IllegalArgumentException expected) { }
    }

    @Test public void queryFindsByWordsAndUseRaisesARecord() {
        String a = (String) mind.put(m("title", "MoE on a phone", "body", "map the file, experts on the CPU"), "chat").get("id");
        String b = (String) mind.put(m("title", "Why CPU experts", "body", "Qwen3 30B with MoE experts on the CPU left six gigabytes free while generating"), "nullcloud").get("id");
        List<?> hits = (List<?>) mind.query(m("q", "MoE experts CPU")).get("hits");
        assertEquals(2, hits.size());
        for (int i = 0; i < 6; i++) mind.outcome(m("action", "answer", "reward", 1.0, "card", b), "chat");
        assertEquals(b, ((Map<?, ?>) ((List<?>) mind.query(m("q", "MoE experts CPU")).get("hits")).get(0)).get("id"));
        assertNotEquals(a, b);
        assertTrue(((List<?>) mind.query(m("q", "")).get("hits")).isEmpty());
    }

    @Test public void retireKeepsTheRecordWholeAndNothingIsDeleted() {
        mind.put(m("id", "old-card", "body", "something no longer true"), "chat");
        assertEquals(true, mind.put(m("id", "old-card", "retire", true), "chat").get("retired"));
        assertTrue(((List<?>) mind.query(m("q", "longer true")).get("hits")).isEmpty());
        assertEquals(1L, ((Number) mind.stats().get("retired")).longValue());
    }

    @Test public void aLearnerReportsOnlyItsOwn() {
        try { mind.outcome(m("learner", "fixer", "action", "x", "reward", 1.0), "chat"); fail(); } catch (IllegalArgumentException expected) { }
        try { mind.outcome(m("action", "x", "reward", 2.0), "chat"); fail(); } catch (IllegalArgumentException expected) { }
    }

    /* ---------------------------------------------------------------- build results */

    static BuildCard run(String ngl) {
        BuildCard c = new BuildCard(); c.port = "8083"; c.role = "chat"; c.model = "Qwen3.5-2B-Q4_K_M.gguf"; c.modelBytes = 1_300_000_000L; c.build = "gpu b7400";
        c.device = "SM-S946B Exynos 2600 Android 16"; c.ctx = "4096"; c.threads = "3"; c.cores = "6-8"; c.ngl = ngl; c.args = "-np 1 --jinja";
        c.ok = true; c.ppTps = 410.5; c.tgTps = 31.2; c.rssMb = 1900; c.fitNeedMb = 2050; c.tempC = 41; return c;
    }

    @Test public void aBenchResultBecomesACardThatOnlyEvidenceRaises() {
        BuildCard c = run("99");
        List<Map<String, Object>> r = c.write(mind, "core");
        assertEquals(c.id(), r.get(0).get("id")); assertEquals("SOURCE", r.get(0).get("trust"));
        assertEquals("one bench on the phone: observed, not verified", "OBSERVED", r.get(1).get("trust"));
        Map<?, ?> hit = (Map<?, ?>) ((List<?>) mind.query(m("q", "8083 Qwen3.5 gpu")).get("hits")).get(0);
        assertEquals(c.id(), hit.get("id")); assertTrue(String.valueOf(hit.get("text")).contains("writing 31.2 t/s"));
        assertEquals("real use verifies", "VERIFIED", mind.outcome(m("learner", "core", "action", "use:8083", "reward", 1.0, "evidence", "answered 50 turns", "card", c.id()), "core").get("trust"));
    }

    @Test public void theSameConfigurationIsTheSameCardAChangedOneAnother() {
        BuildCard a = run("99"), again = run("99"), other = run("20");
        a.write(mind, "core"); again.tgTps = 33;
        assertEquals(a.id(), again.id());
        Map<String, Object> u = again.write(mind, "core").get(0);
        assertEquals(a.id(), u.get("id")); assertEquals(true, u.get("updated"));
        assertEquals("measured again: the newer numbers, the trust kept", "OBSERVED", u.get("trust"));
        assertTrue(String.valueOf(((Map<?, ?>) ((List<?>) mind.query(m("q", "8083 Qwen3.5")).get("hits")).get(0)).get("text")).contains("writing 33.0 t/s"));
        assertNotEquals(a.id(), other.id());
        BuildCard failed = run("99"); failed.ngl = "98"; failed.ok = false; failed.why = "FAIL 8083 (out of memory)";
        assertEquals("a configuration that failed on the phone is not trusted", "UNVERIFIED", failed.write(mind, "core").get(1).get("trust"));
    }

    @Test public void aBuildCardReadsBackAsItWasWrittenAndItsFamilyIsListed() {
        BuildCard c = run("99"); c.write(mind, "core"); run("20").write(mind, "core");
        BuildCard back = BuildCard.of((String) mind.put(c.put(), "core").get("id") == null ? null : (String) mind.cards("build-8083-").stream().filter(r -> c.id().equals(r.get("id"))).findFirst().get().get("body"));
        assertEquals(c.id(), back.id()); assertEquals(31.2, back.tgTps, 0); assertEquals(1900, back.rssMb); assertEquals(41, back.tempC, 0);
        assertEquals(2, mind.cards("build-8083-").size()); assertTrue(mind.cards("build-8080-").isEmpty());
        try { mind.cards("x'; --"); fail(); } catch (IllegalArgumentException expected) { }
    }

    @Test public void aBuildCardCarriesWhatItNeeds() {
        BuildCard c = run("99"); c.rssMb = 0;
        try { c.put(); fail("a success without its numbers"); } catch (IllegalArgumentException expected) { }
        c = run("99"); c.port = null;
        try { c.put(); fail("no port"); } catch (IllegalArgumentException expected) { }
    }

    @Test public void aPageReadsACardFamilyNewestFirstAndOnlyByItsStart() {
        run("99").write(mind, "core"); run("20").write(mind, "core");
        java.util.Map<String, Object> in = new java.util.HashMap<>(); in.put("prefix", "build-8083-"); in.put("limit", 1);
        java.util.Map<String, Object> r = mind.family(in);
        assertEquals(true, r.get("ok"));
        java.util.List<?> cards = (java.util.List<?>) r.get("cards");
        assertEquals("the limit holds", 1, cards.size());
        assertEquals("newest first", mind.cards("build-8083-").get(0).get("id"), ((java.util.Map<?, ?>) cards.get(0)).get("id"));
        assertTrue(((String) ((java.util.Map<?, ?>) cards.get(0)).get("body")).contains("Data: "));
        in.put("prefix", "x'; --");
        try { mind.family(in); fail(); } catch (IllegalArgumentException expected) { }
    }

    /** Core's page reads the playbooks Parallel keeps (kind skill, ids pb-): by kind and id start, never another kind */
    @Test public void aKindIsReadByItsIdStart() {
        mind.put(m("id", "pb-test-first-repair", "kind", "skill", "title", "Test-first repair", "body", "red, then green"), "parallel");
        mind.put(m("id", "pb-notes", "kind", "card", "title", "a card", "body", "not a skill"), "parallel");
        java.util.List<Map<String, Object>> s = mind.docs("skill", "pb-");
        assertEquals(1, s.size());
        assertEquals("pb-test-first-repair", s.get(0).get("id"));
        assertEquals("an app writes UNVERIFIED unless it says more", "UNVERIFIED", s.get(0).get("trust"));
        try { mind.docs("thing", "pb-"); fail(); } catch (IllegalArgumentException expected) { }
        Map<String, Object> t = mind.trusts();
        assertEquals(2L, ((Number) t.get("UNVERIFIED")).longValue());
    }

    /** what a model thinks of a record is no evidence: only what ran on this phone lifts it to what was seen */
    @Test public void anotherAppsWordWithoutEvidenceNeverMakesARecordObserved() {
        for (meridian.kernel.trust.Trust t : new meridian.kernel.trust.Trust[] { meridian.kernel.trust.Trust.INFERRED, meridian.kernel.trust.Trust.SOURCE })
            org.junit.Assert.assertEquals(t, Mind.afterOutcome(t, 1.0, false, "", true));
        org.junit.Assert.assertEquals(meridian.kernel.trust.Trust.INFERRED, Mind.afterOutcome(meridian.kernel.trust.Trust.UNVERIFIED, 0.9, false, "", true));
        org.junit.Assert.assertEquals(meridian.kernel.trust.Trust.OBSERVED, Mind.afterOutcome(meridian.kernel.trust.Trust.SOURCE, 0.8, true, "", true));
        org.junit.Assert.assertEquals("the Sandbox alone never verifies", meridian.kernel.trust.Trust.OBSERVED, Mind.afterOutcome(meridian.kernel.trust.Trust.SOURCE, 1.0, true, "sandbox", true));
    }
}
