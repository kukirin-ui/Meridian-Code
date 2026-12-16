package meridian.bus.ports;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.nio.charset.StandardCharsets;

import org.junit.Test;

import meridian.kernel.json.Json;
import meridian.library.testdb.PyDb;

/** One namespace store for the port database and the Mind's owned namespaces: the same answers, cursors and conflicts. */
public class NamespaceTest {
    @SuppressWarnings("unchecked")
    @Test public void putGetSincePutifClear() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(100);
            List<String> seen = new ArrayList<>();
            Namespace n = new Namespace(db, "data", t::incrementAndGet, (ns, v) -> v != null && v.contains("bad") ? "refused" : null, (ns, k, v) -> seen.add(k + "=" + v));
            assertEquals(true, n.call("put", "a", "x", "1", null).get("ok"));
            assertEquals("1", n.call("get", "a", "x", null, null).get("v"));
            assertEquals("refused", n.call("put", "a", "x", "bad", null).get("err"));
            assertEquals("1", n.call("get", "a", "x", null, null).get("v"));
            n.call("put", "a", "y", "2", null);
            Map<String, Object> s = (Map<String, Object>) Json.parse((String) n.call("since", "a", "", null, null).get("v"));
            assertEquals(2, ((List<Object>) s.get("rows")).size());
            String next = (String) s.get("next");
            n.call("put", "a", "z", "3", null);
            Map<String, Object> s2 = (Map<String, Object>) Json.parse((String) n.call("since", "a", next, null, null).get("v"));
            assertEquals(1, ((List<Object>) s2.get("rows")).size());
            Map<String, Object> c = n.call("putif", "a", "x", "9", "5");
            assertEquals(true, c.get("conflict")); assertEquals("1", c.get("v"));
            Map<String, Object> ok = n.call("putif", "a", "x", "9", (String) c.get("t"));
            assertEquals(true, ok.get("ok")); assertEquals("9", n.call("get", "a", "x", null, null).get("v"));
            assertEquals(true, n.call("putif", "a", "new", "1", "0").get("ok"));          /* no row: its time is 0 */
            n.call("clear", "a", null, null, null);
            assertNull(n.call("get", "a", "x", null, null).get("v"));
            assertTrue(seen.contains("x=null") && seen.contains("z=3"));
            assertEquals("method", n.call("nope", "a", null, null, null).get("err"));
        }
    }

    @SuppressWarnings("unchecked")
    @Test public void sinceBudgetUsesSerializedUtf8Bytes() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong tick = new AtomicLong(100);
            Namespace n = new Namespace(db, "data", tick::incrementAndGet, null, null);
            String escaped = "\\".repeat(60000);
            n.call("put", "logs", "a", escaped, null);
            n.call("put", "logs", "b", escaped, null);
            String payload = (String) n.call("since", "logs", "", null, null).get("v");
            Map<String, Object> page = (Map<String, Object>) Json.parse(payload);
            assertTrue(payload.getBytes(StandardCharsets.UTF_8).length <= Namespace.SINCE_BUDGET);
            assertEquals(1, ((List<Object>) page.get("rows")).size());
            assertEquals(true, page.get("more"));

            n.call("put", "large", "oversize", "\\".repeat(Namespace.SINCE_BUDGET / 2 + 100), null);
            String tooLarge = (String) n.call("since", "large", "", null, null).get("v");
            Map<String, Object> refused = (Map<String, Object>) Json.parse(tooLarge);
            assertEquals(0, ((List<Object>) refused.get("rows")).size());
            assertEquals(false, refused.get("more"));
            assertEquals("0|", refused.get("next"));  // do not silently advance past a row the caller could not receive
            assertTrue(String.valueOf(refused.get("err")).contains("use get for the individual row"));
            assertTrue(tooLarge.getBytes(StandardCharsets.UTF_8).length <= Namespace.SINCE_BUDGET);
        }
    }

    @SuppressWarnings("unchecked")
    @Test public void sincePreservesThe500RowPageBoundary() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong tick = new AtomicLong(100);
            Namespace n = new Namespace(db, "data", tick::incrementAndGet, null, null);
            for (int i = 0; i < Namespace.SINCE_ROWS; i++) n.call("put", "bulk", "k" + i, "v", null);
            String first = (String) n.call("since", "bulk", "", null, null).get("v");
            Map<String, Object> page = (Map<String, Object>) Json.parse(first);
            assertEquals(Namespace.SINCE_ROWS, ((List<Object>) page.get("rows")).size());
            assertEquals(false, page.get("more"));
            n.call("put", "bulk", "last", "v", null);
            String next = (String) n.call("since", "bulk", (String) page.get("next"), null, null).get("v");
            Map<String, Object> tail = (Map<String, Object>) Json.parse(next);
            assertEquals(1, ((List<Object>) tail.get("rows")).size());
            assertEquals(false, tail.get("more"));
        }
    }

    @Test public void addKeepsTheNewestAndReportsWhatItDrops() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(100);
            List<String> gone = new ArrayList<>();
            Namespace n = new Namespace(db, "kv", t::incrementAndGet, null, (ns, k, v) -> { if (v == null) gone.add(k); });
            for (int i = 0; i < Namespace.KEEP + 3; i++) n.call("add", "log", null, "e" + i, null);
            assertEquals(Namespace.KEEP, n.values("log").size());
            assertEquals(3, gone.size());
            assertTrue(!n.values("log").contains("e0") && n.values("log").contains("e" + (Namespace.KEEP + 2)));
        }
    }
}
