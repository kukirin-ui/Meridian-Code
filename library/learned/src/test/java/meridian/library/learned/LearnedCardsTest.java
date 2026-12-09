package meridian.library.learned;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.Test;

import meridian.library.mind.Mind;
import meridian.library.testdb.PyDb;

/** Learned cards in the Mind's database: the data API's answers, the secret and research gates, and Core's one search. */
public class LearnedCardsTest {
    static final String GH = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2";

    @Test public void storedGatedAndFound() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.format("%013d", n.incrementAndGet()) + "0000000000000000000");
            List<String> ledger = new ArrayList<>(); int[] changed = { 0 };
            LearnedCards l = new LearnedCards(db, t::incrementAndGet, (e, a, s, d, r) -> ledger.add(d + ": " + r), () -> changed[0]++);
            Map<String, Object> ok = l.store().call("put", "learned.c", "k1", "{\"title\":\"Gradle daemon out of memory\",\"intent\":\"build on the phone\",\"method\":\"set org.gradle.jvmargs to 1g\",\"tier\":\"verified\"}", null);
            assertEquals(true, ok.get("ok")); assertEquals(1, changed[0]);
            String err = (String) l.store().call("put", "learned.c", "k2", "{\"title\":\"x\",\"method\":\"use " + GH + "\"}", null).get("err");
            assertTrue(err, err.contains("secret") && !err.contains(GH));
            assertTrue(ledger.get(0).startsWith("held/rejected: secret in the card (github x1)"));
            assertTrue(((String) l.store().call("put", "learned.c", "k3", "{\"title\":\"A research card\",\"from\":\"nullcloud:learn\",\"intent\":\"what it is for\",\"context\":\"phone\",\"method\":\"a method long enough\",\"sources\":[\"https://a.example.org\"]}", null).get("err")).contains("two independent"));
            assertEquals("Core Learn Gate refused malformed candidate", l.store().call("put", "learned.c", "k4", "not json", null).get("err"));
            List<Map<String, Object>> h = l.hits(mind, "gradle memory", 10, null);
            assertEquals(1, h.size()); assertEquals("k1", h.get(0).get("id")); assertEquals("SOURCE", h.get(0).get("trust"));
            l.store().call("del", "learned.c", "k1", null, null);
            assertEquals(0, l.hits(mind, "gradle memory", 10, null).size());
            assertNull(l.store().call("get", "learned.c", "k1", null, null).get("v"));
        }
    }
}
