package meridian.library.mind;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.Test;

import meridian.library.testdb.PyDb;

/** The Mind's upkeep: immune quarantine and release, the environment's scope, near duplicates merged, failing cards retired. */
public class MindCareTest {
    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    @SuppressWarnings("unchecked")
    @Test public void immuneScopeMergeRetire() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1_000_000), n = new AtomicLong();
            String[] env = { "sdk=36;dev=A;core=1" };
            List<String> ledger = new ArrayList<>();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.format("%013d", n.incrementAndGet()) + "0000000000000000000").here(() -> env[0]).ledger((e, a, s, d, r) -> ledger.add(e + " " + d));
            String id = (String) mind.put(m("kind", "card", "id", "gradle-heap", "title", "Gradle heap on the phone", "body", "set org.gradle.jvmargs to 1g when the daemon dies"), "chat").get("id");
            /* a success with evidence in real use: VERIFIED, earned here */
            mind.outcome(m("action", "use", "card", id, "reward", 1.0, "evidence", "build passed"), "gaming");
            Map<String, Object> h = ((List<Map<String, Object>>) mind.query(m("q", "gradle daemon")).get("hits")).get(0);
            assertEquals("VERIFIED", h.get("trust")); assertEquals("", h.get("scope"));
            mind.immune();                                  /* records the environment */
            env[0] = "sdk=37;dev=A;core=1";                 /* an Android update */
            h = ((List<Map<String, Object>>) mind.query(m("q", "gradle daemon")).get("hits")).get(0);
            assertEquals("INFERRED", h.get("trust")); assertEquals("VERIFIED", h.get("stored"));
            mind.immune();
            assertTrue(ledger.toString(), ledger.contains("immune.environment sdk=36;dev=A;core=1 -> sdk=37;dev=A;core=1"));
            /* used and failing: quarantined, out of advice, back on request; recovers and is released */
            for (int i = 0; i < 6; i++) mind.outcome(m("action", "use", "card", id, "reward", 0.0), "chat");
            assertEquals(1, mind.immune());
            assertEquals(0, ((List<Object>) mind.query(m("q", "gradle daemon")).get("hits")).size());
            assertEquals(1, ((List<Object>) mind.query(m("q", "gradle daemon", "quarantined", true)).get("hits")).size());
            assertEquals(0, mind.mirrorCards(10).size());
            for (int i = 0; i < 30; i++) mind.outcome(m("action", "use", "card", id, "reward", 1.0), "chat");
            assertEquals(1, mind.immune());
            assertEquals(1, mind.mirrorCards(10).size());
            /* failing for good: retired, restorable */
            for (int i = 0; i < 200; i++) mind.outcome(m("action", "use", "card", id, "reward", 0.0), "chat");
            assertEquals(1L, mind.look().get("failing"));
            assertEquals(1, mind.retireFailing());
            assertEquals(1L, ((Number) mind.stats().get("retired")).longValue());
            mind.optimize(); mind.vacuum();
            assertEquals(0, mind.purgeRetired());
            t.addAndGet(91 * Mind.DAY);
            assertEquals(1, mind.purgeRetired());
            assertTrue(mind.rollup() > 0);
        }
    }

    @Test public void nearDuplicatesMergeIntoTheStrongerCard() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000), n = new AtomicLong();
            Mind mind = new Mind(db, t::incrementAndGet, () -> String.format("%013d", n.incrementAndGet()) + "0000000000000000000");
            db.exec("INSERT INTO doc (id, kind, title, body, trust, app, hash, sim, hits, at) VALUES ('a-card','card','x','x','SOURCE','chat','h1',5,2,1)");
            db.exec("INSERT INTO doc (id, kind, title, body, trust, app, hash, sim, hits, at) VALUES ('b-card','card','y','y','OBSERVED','chat','h2',7,1,2)");
            assertEquals(1, mind.merge());
            List<Map<String, Object>> left = db.rows("SELECT id, hits FROM doc");
            assertEquals(1, left.size()); assertEquals("b-card", left.get(0).get("id")); assertEquals(3L, ((Number) left.get(0).get("hits")).longValue());
        }
    }
}
