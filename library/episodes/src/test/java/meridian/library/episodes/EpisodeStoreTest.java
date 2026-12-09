package meridian.library.episodes;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.Test;

import meridian.library.testdb.PyDb;

/** Episodes on a real SQLite with FTS5: stored once, the result given later by the app that stored it, found by meaning of words. */
public class EpisodeStoreTest {
    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    @SuppressWarnings("unchecked")
    @Test public void storeResultAndFind() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1), n = new AtomicLong();
            List<String> settled = new ArrayList<>();
            EpisodeStore s = new EpisodeStore(db, t::incrementAndGet, () -> String.format("%013d", n.incrementAndGet()) + "0000000000000000000", (id, slot, model, r, ev, tr, who) -> settled.add(id + " " + tr));
            Map<String, Object> a = s.episode(m("slot", "fix", "prompt", "NullPointerException in parse", "reply", "check for null first", "model", "qwen"), "parallel");
            assertEquals("UNVERIFIED", a.get("trust"));
            String id = (String) a.get("id");
            assertEquals("exact", s.episode(m("slot", "fix", "prompt", " nullpointerexception  in parse", "reply", "Check for null first"), "chat").get("dup"));
            try { s.episode(m("id", id, "reward", 1.0, "evidence", "tests pass"), "chat"); throw new AssertionError(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("own episodes")); }
            assertEquals("VERIFIED", s.episode(m("id", id, "reward", 1.0, "evidence", "tests pass"), "parallel").get("trust"));
            assertEquals(id + " VERIFIED", settled.get(settled.size() - 1));
            s.episode(m("slot", "fix", "prompt", "IndexOutOfBounds in loop", "reply", "use < not <="), "parallel");
            List<Map<String, Object>> rows = (List<Map<String, Object>>) s.episodes(m("q", "parse null pointer")).get("rows");
            assertEquals(id, rows.get(0).get("id"));
            Map<String, Object> page = s.episodes(m("since", 0.0, "limit", 1.0));
            assertEquals(1, ((List<Object>) page.get("rows")).size());
            assertEquals(Boolean.TRUE, page.get("more"));
            assertEquals(1, ((List<Object>) s.episodes(m("minTrust", "VERIFIED")).get("rows")).size());
        }
    }

    @Test public void oldOpenWorkIsRetiredVerifiedWorkStays() throws Exception {
        try (PyDb db = new PyDb()) {
            db.exec("CREATE TABLE IF NOT EXISTS retired (id TEXT PRIMARY KEY, kind TEXT NOT NULL, row TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)");
            AtomicLong t = new AtomicLong(1), n = new AtomicLong();
            EpisodeStore s = new EpisodeStore(db, t::incrementAndGet, () -> String.format("%013d", n.incrementAndGet()) + "0000000000000000000", (id, slot, model, r, ev, tr, who) -> { });
            String open = (String) s.episode(m("slot", "fix", "prompt", "an open task", "reply", "a try"), "parallel").get("id");
            String good = (String) s.episode(m("slot", "fix", "prompt", "a solved task", "reply", "the fix"), "parallel").get("id");
            s.episode(m("id", good, "reward", 1.0, "evidence", "tests pass"), "parallel");
            assertEquals(0, s.retireOld(null));
            t.addAndGet(91 * Episodes.DAY);
            assertEquals(1, s.oldOpen());
            List<String> gone = new ArrayList<>();
            assertEquals(1, s.retireOld((id, why) -> gone.add(id + " " + why)));
            assertEquals(open + " no result in 90 days", gone.get(0));
            assertEquals(1, db.rows("SELECT id FROM episode").size());
            assertEquals("episode", db.rows("SELECT kind FROM retired").get(0).get("kind"));
        }
    }
}
