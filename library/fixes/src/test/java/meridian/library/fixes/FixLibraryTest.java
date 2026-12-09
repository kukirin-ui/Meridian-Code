package meridian.library.fixes;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.Test;

import meridian.library.mind.Mind;
import meridian.library.testdb.PyDb;

/** The fix library on a real SQLite with FTS5: stored once, merged, contradictions settled, found by its error, linked to the Knowledge Tree. */
public class FixLibraryTest {
    static final String SIG = "python: RecursionError: maximum recursion depth exceeded";
    static String fix(String fixed, String tier, String source) {
        return "{\"kind\":\"fix\",\"tier\":\"" + tier + "\",\"lang\":\"python\",\"error\":{\"signature\":\"" + SIG + "\",\"text\":\"Traceback gcd\"},"
            + "\"wrong\":\"return gcd(a % b, b)\",\"fixed\":\"" + fixed + "\",\"file\":\"main.py\",\"line\":5,\"source\":\"" + source + "\"}";
    }
    static String lesson(String tried) {
        return "{\"kind\":\"lesson\",\"tier\":\"failed\",\"lang\":\"python\",\"error\":{\"signature\":\"" + SIG + "\",\"text\":\"Traceback gcd\"},"
            + "\"wrong\":\"return gcd(a % b, b)\",\"tried\":\"" + tried + "\",\"file\":\"main.py\",\"line\":5,\"outcome\":\"crash\",\"by\":\"helper:qwen\",\"view\":\"pdb at main.py:5\",\"source\":\"generator\"}";
    }
    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    @SuppressWarnings("unchecked")
    @Test public void storedOnceMergedFoundCounted() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000);
            FixLibrary lib = new FixLibrary(db, t::incrementAndGet);
            assertEquals(false, lib.put(fix("return gcd(b, a % b)", "proven", "generator"), "gaming", false, null).get("ok"));   /* gaming does not write */
            Map<String, Object> a = lib.put(fix("return gcd(b, a % b)", "proven", "generator"), "parallel", false, null);
            assertEquals(true, a.get("ok")); assertEquals(false, a.get("merged"));
            Map<String, Object> b = lib.put(fix("return gcd(b, a % b)\\n", "proven", "generator"), "chat", false, null);
            assertEquals(true, b.get("merged")); assertEquals(a.get("id"), b.get("id"));
            Map<String, Object> card = (Map<String, Object>) lib.get((String) a.get("id")).get("card");
            assertEquals(2.0, ((Number) card.get("count")).doubleValue(), 0);
            List<Object> found = (List<Object>) lib.search(m("q", "RecursionError recursion depth")).get("cards");
            assertEquals(1, found.size());
            assertEquals(a.get("id"), ((Map<String, Object>) found.get(0)).get("id"));
            assertEquals(1, ((List<Object>) lib.search(m()).get("cards")).size());   /* no words: the newest */
            assertEquals(0, ((List<Object>) lib.search(m("q", "recursion", "lang", "rust")).get("cards")).size());
            Map<String, Object> st = lib.stats();
            assertEquals(1.0, st.get("total")); assertEquals(1.0, ((Map<String, Object>) st.get("byLang")).get("python"));
        }
    }

    @Test public void aProvenFixRetiresTheLessonItContradictsAndRefusesItLater() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000);
            FixLibrary lib = new FixLibrary(db, t::incrementAndGet);
            assertEquals(true, lib.put(lesson("return gcd(b, a % b)"), "parallel", false, null).get("ok"));     /* said to fail ... */
            assertEquals(true, lib.put(lesson("return gcd(a // b, b)"), "parallel", false, null).get("ok"));    /* really fails */
            Map<String, Object> f = lib.put(fix("return gcd(b, a % b)", "proven", "generator"), "parallel", false, null);
            assertEquals(1.0, f.get("retired"));                                                                  /* ... but it fixed it */
            Map<String, Object> again = lib.put(lesson("return gcd(b, a % b)"), "parallel", false, null);
            assertEquals(false, again.get("ok")); assertTrue(String.valueOf(again.get("why")).contains("proven fix"));
            assertEquals(1.0, ((Map<?, ?>) lib.stats().get("byKind")).get("lesson"));
        }
    }

    @Test public void belowTheCapACriticalStorageWriteRemovesNothing() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000);
            FixLibrary lib = new FixLibrary(db, t::incrementAndGet);
            for (int i = 0; i < 3; i++) lib.put(lesson("return gcd(a, b + " + i + ")"), "parallel", false, null);
            assertEquals(3.0, ((Map<?, ?>) lib.stats().get("byKind")).get("lesson"));
            db.exec("UPDATE lib_cards SET count=1");
            /* trimming runs only under STORAGE_CRITICAL, and only past MAX_LESSONS */
            lib.put(lesson("return gcd(a, b + 9)"), "parallel", true, null);
            assertEquals(4.0, ((Map<?, ?>) lib.stats().get("byKind")).get("lesson"));
        }
    }

    @SuppressWarnings("unchecked")
    @Test public void aProvenFixIsWrittenToTheKnowledgeTreeOnceAndLinked() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.format("%013d", n.incrementAndGet()) + "0000000000000000000");
            FixLibrary lib = new FixLibrary(db, t::incrementAndGet);
            List<Map<String, Object>> asked = new ArrayList<>();
            FixLibrary.Knowledge k = in -> { asked.add(in); return mind.put(in, "core"); };
            Map<String, Object> a = lib.put(fix("return gcd(b, a % b)", "proven", "generator"), "parallel", false, k);
            Map<String, Object> kn = (Map<String, Object>) a.get("knowledge");
            assertEquals(true, kn.get("created"));
            assertEquals("OBSERVED", asked.get(0).get("trust"));                                  /* a sandbox pass is never phone-VERIFIED */
            Map<String, Object> card = (Map<String, Object>) lib.get((String) a.get("id")).get("card");
            assertFalse(String.valueOf(card.get("knowledgeId")).isEmpty());
            lib.put(fix("return gcd(b, a % b)", "proven", "generator"), "chat", false, k);
            assertEquals(asked.get(0).get("id"), asked.get(1).get("id"));                       /* the same card, not a second one */
            Map<String, Object> l = (Map<String, Object>) lib.put(lesson("return gcd(a // b, b)"), "parallel", false, k).get("knowledge");
            assertEquals(false, l.get("created"));                                                 /* a lesson is not knowledge */
            assertEquals(2, asked.size());
            /* Core's one search: the fix answers with the Mind's scale and the knowledge card's trust (other cards in the
               index, or bm25 gives a word found in most rows no weight) */
            for (int i = 0; i < 4; i++) lib.put(fix("x = " + i, "proven", "generator").replace(SIG, "python: NameError: name y" + i + " is not defined"), "parallel", false, null);
            List<Map<String, Object>> hits = lib.hits(mind, "RecursionError depth", 10, null);
            assertEquals(a.get("id"), hits.get(0).get("id"));
            assertEquals("OBSERVED", hits.get(0).get("trust"));
            assertTrue(String.valueOf(hits), ((Number) hits.get(0).get("score")).doubleValue() > 0);
            assertEquals(0, lib.hits(mind, "RecursionError depth", 10, Collections.singleton("doc")).size());
            assertEquals(1, lib.hits(mind, "RecursionError depth", 10, Collections.singleton("lesson")).size());
        }
    }
}
