package meridian.library.refresh;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.Test;

import meridian.core.secrets.SecretScan;
import meridian.library.mind.Mind;

/** On every update Core turns the release history and the manual into stable, deduplicated, secret-free context cards (the old RefreshTest). */
public class RefreshCardsTest {
    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }
    static Map<String, Object> rel(String v, String... notes) {
        List<Object> n = new ArrayList<>(); for (String t : notes) n.add(m("group", "", "text", t));
        return m("version", v, "date", "2026-11-30", "notes", n);
    }
    static List<Object> h(Object... r) { return new ArrayList<>(Arrays.asList(r)); }

    @Test public void dueOnlyWhenTheVersionChanged() {
        assertTrue(RefreshCards.due(-1, 135)); assertTrue(RefreshCards.due(134, 135));
        assertFalse(RefreshCards.due(135, 135)); assertFalse(RefreshCards.due(-1, 0));
    }

    @Test public void idsAreStableAndValid() {
        assertEquals("meridian-rel-3-0-1-4", RefreshCards.releaseId("3.0.1.4"));
        assertEquals(RefreshCards.releaseId("3.0.1.4"), RefreshCards.releaseId(" 3.0.1.4 "));
        assertNull(RefreshCards.releaseId(""));
        assertTrue(Mind.validId(RefreshCards.releaseId("2.6.58"))); assertTrue(Mind.validId(RefreshCards.NEWS));
    }

    @Test @SuppressWarnings("unchecked") public void theShippedHistoryBecomesOneCardPerReleaseAndWhatsNew() {
        List<Object> hist = RefreshCards.history();
        List<RefreshCards.Card> cs = RefreshCards.cards(hist, 3);
        Set<String> ids = new HashSet<>();
        for (RefreshCards.Card c : cs) {
            assertTrue("duplicate id " + c.id, ids.add(c.id)); assertTrue(c.id, Mind.validId(c.id));
            assertFalse(c.body.contains("**")); assertTrue(c.body.length() <= RefreshCards.MAX_BODY);
            assertTrue(c.id, SecretScan.scan(c.title + "\n" + c.body).isEmpty());
        }
        int withWords = 0;
        for (Object o : hist) { Map<String, Object> r = (Map<String, Object>) o; for (String k : new String[] { "notes", "site", "highlights", "commits" }) if (r.get(k) instanceof List && !((List<?>) r.get(k)).isEmpty()) { withWords++; break; } }
        assertTrue(withWords >= 60);
        assertEquals(withWords + 1, cs.size());
        RefreshCards.Card news = cs.get(cs.size() - 1);
        assertEquals(RefreshCards.NEWS, news.id);
        String newest = (String) ((Map<String, Object>) hist.get(0)).get("version");
        assertTrue(news.body.contains("Meridian Family " + newest));
    }

    @Test public void aChangedReleaseChangesOnlyItsFingerprint() {
        List<RefreshCards.Card> a = RefreshCards.cards(h(rel("3.0.1.5", "Aurora hears her name again."), rel("3.0.1.4", "Repro Lab.")), 3);
        List<RefreshCards.Card> b = RefreshCards.cards(h(rel("3.0.1.5", "Aurora hears her name again after every update."), rel("3.0.1.4", "Repro Lab.")), 3);
        assertNotEquals(RefreshCards.print(a.get(0)), RefreshCards.print(b.get(0)));
        assertEquals(RefreshCards.print(a.get(1)), RefreshCards.print(b.get(1)));
    }

    @Test public void duplicatesEmptyNewestAndGone() {
        List<RefreshCards.Card> cs = RefreshCards.cards(h(rel("3.0.1.4", "One."), rel("3.0.1.4", "Again."), rel("3.0.1.3"), m("notes", new ArrayList<>())), 3);
        assertEquals(2, cs.size()); assertTrue(cs.get(0).body.contains("One."));
        assertTrue(RefreshCards.cards(null, 3).isEmpty());
        String news = RefreshCards.cards(h(rel("4", "d."), rel("3", "c."), rel("2", "b."), rel("1", "a.")), 3).get(4).body;
        assertTrue(news.contains("Meridian Family 4") && news.contains("Meridian Family 2") && !news.contains("Meridian Family 1 ("));
        List<RefreshCards.Card> now = RefreshCards.cards(h(rel("3.0.1.4", "x.")), 3);
        assertEquals(Arrays.asList("meridian-rel-0-9"), RefreshCards.gone(new HashSet<>(Arrays.asList("meridian-rel-3-0-1-4", "meridian-rel-0-9", RefreshCards.NEWS)), now));
        assertEquals("Proven means proven. See docs.", RefreshCards.plain("**Proven means proven.**  See [docs](https://x)."));
        assertFalse(SecretScan.scan(RefreshCards.cards(h(rel("9.9", "token: ghp_" + "abcdefghijklmnopqrstuvwxyz0123")), 3).get(0).body).isEmpty());
    }

    @Test public void theShippedManualBecomesCardsAndBadEntriesAreNot() {
        Map<String, Object> doc = RefreshCards.manualDoc();
        List<RefreshCards.Card> cs = RefreshCards.manual(doc);
        assertEquals(((List<?>) doc.get("cards")).size(), cs.size()); assertTrue(cs.size() > 60);
        for (RefreshCards.Card c : cs) assertTrue(c.id, c.id.startsWith("meridian-man-") && Mind.validId(c.id) && SecretScan.scan(c.title + "\n" + c.body).isEmpty());
        List<Object> a = h(m("id", "meridian-man-x", "title", "X", "body", "Body."), m("id", "meridian-man-x", "title", "X again", "body", "Body."),
            m("id", "meridian-rel-9-9", "title", "Not the manual", "body", "Body."), m("id", "meridian-man-empty", "title", "Empty", "body", " "));
        assertEquals(1, RefreshCards.manual(m("cards", a)).size());
        assertTrue(RefreshCards.manual(null).isEmpty());
    }
}
