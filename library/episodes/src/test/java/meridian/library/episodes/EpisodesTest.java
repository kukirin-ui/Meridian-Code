package meridian.library.episodes;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import meridian.kernel.trust.Trust;
import org.junit.Test;

/** The old EpisodesTest, unchanged but for the names; and the old rules' own answers on random cases. */
public class EpisodesTest {
    @Test public void storeTrustAndSameness() {
        assertNull(Episodes.invalid("code-py", "fix this", "```python\nprint(1)\n```", 1));
        assertNull(Episodes.invalid("chat", "q", "a", Episodes.UNKNOWN));
        assertNotNull("slot must be a slot name", Episodes.invalid("Code PY", "q", "a", 1));
        assertNotNull("prompt is required", Episodes.invalid("chat", " ", "a", 1));
        assertNotNull("reply is required", Episodes.invalid("chat", "q", "", 1));
        assertNotNull("reward over 1", Episodes.invalid("chat", "q", "a", 1.5));
        assertNotNull("too large for one call", Episodes.invalid("chat", new String(new char[Episodes.TEXT_MAX + 1]).replace('\0', 'x'), "a", 1));
        assertEquals(Trust.VERIFIED, Episodes.trust(1, "sandbox:case-7 exit 0"));
        assertEquals(Trust.UNVERIFIED, Episodes.trust(0, "termux exit 1"));
        assertEquals(Trust.INFERRED, Episodes.trust(0.8, ""));
        assertEquals("blank evidence is no evidence", Trust.INFERRED, Episodes.trust(1, " "));
        assertEquals(Trust.INFERRED, Episodes.trust(1, null));
        assertEquals(Trust.UNVERIFIED, Episodes.trust(Episodes.UNKNOWN, ""));
        String a = Episodes.key("code-sh", "Make  the backup work", "```termux\nsh b.sh\n```");
        assertEquals(a, Episodes.key("code-sh", "make the backup work ", "```termux\nsh   b.sh\n```"));
        assertNotEquals(a, Episodes.key("fixer-shell", "make the backup work", "```termux\nsh b.sh\n```"));
        assertNotEquals(a, Episodes.key("code-sh", "make the backup work", "```termux\nsh c.sh\n```"));
        assertEquals(64, a.length());
    }

    @Test public void caretakerKeepsWhatWasLearned() {
        long day = Episodes.DAY;
        assertNull(Episodes.retireWhy(1, "VERIFIED", 3000 * day));
        assertNull(Episodes.retireWhy(0.8, "INFERRED", 3000 * day));
        assertNull(Episodes.retireWhy(Episodes.UNKNOWN, "UNVERIFIED", 89 * day));
        assertNotNull(Episodes.retireWhy(Episodes.UNKNOWN, "UNVERIFIED", 91 * day));
        assertNull(Episodes.retireWhy(0, "UNVERIFIED", 179 * day));
        assertNotNull(Episodes.retireWhy(0, "UNVERIFIED", 181 * day));
    }

    static double w(Object o) { return "NaN".equals(o) ? Double.NaN : (Double) o; }
    @SuppressWarnings("unchecked") static List<Map<String, Object>> rows(Map<String, Object> g, String k) { return (List<Map<String, Object>>) g.get(k); }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-episodes.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        for (Map<String, Object> c : rows(g, "invalid")) assertEquals(c.get("why"), Episodes.invalid((String) c.get("s"), (String) c.get("p"), (String) c.get("q"), w(c.get("w"))));
        for (Map<String, Object> c : rows(g, "trust")) assertEquals(c.get("t"), Episodes.trust(w(c.get("w")), (String) c.get("e")).name());
        for (Map<String, Object> c : rows(g, "retire")) assertEquals(c.get("why"), Episodes.retireWhy(w(c.get("w")), (String) c.get("t"), ((Double) c.get("age")).longValue()));
        for (Map<String, Object> c : rows(g, "key")) assertEquals(c.get("k"), Episodes.key((String) c.get("s"), (String) c.get("p"), (String) c.get("q")));
        assertEquals(2000, rows(g, "invalid").size());
    }
}
