package meridian.library.search;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.library.index.Index;
import org.junit.Test;

/**
 * The library search's own rules, each on a small library (the whole ranking is held to the old engine by
 * library/model-context's SameAsOldEngineTest, 1347 questions): a card named in the question comes first; trust
 * scales a score; fail closed (nothing weak gets in, a boost only reorders what passes); a card without the
 * question's rarest word counts half; route names a helper only from a strong fix card.
 */
public class SearchRulesTest {
    static Map<String, Object> card(String id, String kind, String status, String area, String title, String problem, String body) {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("id", id); c.put("kind", kind); c.put("status", status); c.put("area", area); c.put("title", title); c.put("problem", problem); c.put("body", body);
        return c;
    }
    static List<Map<String, Object>> library() {
        List<Map<String, Object>> l = new ArrayList<>();
        l.add(card("t16-termux-storage", "fix", "proven", "termux", "Termux storage permission denied", "termux-setup-storage fails with permission denied", "Grant storage in Android settings, then run termux-setup-storage again."));
        l.add(card("t17-termux-storage-copy", "fix", "inbox", "termux", "Termux storage permission denied", "termux-setup-storage fails with permission denied", "Grant storage in Android settings, then run termux-setup-storage again."));
        l.add(card("m05-vulkan-driver", "fix", "verified", "localai", "Vulkan driver missing for llama", "llama server cannot find the vulkan icd driver", "Install the vulkan loader package and point VK_ICD_FILENAMES at the driver json."));
        l.add(card("c01-python-venv", "fix", "proven", "coding", "Python venv activation", "venv activate script not found", "Create the venv with python -m venv and source bin/activate."));
        l.add(card("r01-reference-colors", "reference", "inbox", "reference", "Palette of colours", "named colours for themes", "A list of colours with hex values."));
        for (int i = 0; i < 12; i++) l.add(card("x" + i + "-filler", "fix", "inbox", "android", "Filler card number " + i, "unrelated words about gardens and rivers " + i, "Nothing about the questions asked here."));
        return l;
    }
    static Search search() { return new Search(new Index(library())); }

    @Test public void aCardNamedInTheQuestionComesFirst() {
        List<Search.Hit> r = search().search("what does m05 say", null);
        assertFalse(r.isEmpty());
        assertEquals("m05-vulkan-driver", r.get(0).id());
        assertTrue(r.get(0).ref);
        assertTrue("a short id names only a fix card", search().search("r01", null).stream().noneMatch(h -> h.ref));
    }

    @Test public void trustScalesTheScore() {
        List<Search.Hit> r = search().search("termux storage permission denied", new Search.Options().k(5));
        Search.Hit proven = null, inbox = null;
        for (Search.Hit h : r) { if (h.id().equals("t16-termux-storage")) proven = h; if (h.id().equals("t17-termux-storage-copy")) inbox = h; }
        assertNotNull(proven); assertNotNull(inbox);
        assertEquals("proven 1.25 against inbox 1", 1.25, proven.score / inbox.score, 1e-9);
        assertEquals("t16-termux-storage", r.get(0).id());
    }

    @Test public void failsClosed() {
        Search s = search();
        assertTrue("words the library does not know find nothing", s.search("zebra quokka marmalade", null).isEmpty());
        assertTrue("one weak shared word is not enough", s.search("gardens", new Search.Options().minScore(1000)).isEmpty());
        for (Search.Hit h : s.search("vulkan driver llama", new Search.Options().k(10))) assertTrue(h.score >= 6 && h.cover >= 0.34);
    }

    @Test public void theAppBoostOnlyReordersWhatPasses() {
        Search s = search();
        List<Search.Hit> plain = s.search("vulkan driver llama", new Search.Options().k(10)), gaming = s.search("vulkan driver llama", new Search.Options().k(10).app("gaming"));
        assertEquals("the same cards pass with or without the app", sorted(ids(plain)), sorted(ids(gaming)));
        for (Search.Hit h : gaming) assertTrue(h.rank >= h.score && h.rank <= h.score * 1.6 + 1e-9);
    }

    @Test public void aCardWithoutTheRarestWordCountsHalf() {
        /* three groups: "termux", "storage", "venv"; venv is the rarest; the termux cards do not have it */
        Search s = search(); Search.Options o = new Search.Options().k(10).minScore(0); o.rel = 0.001;
        double three = score(s.search("termux storage venv", o)), two = score(s.search("termux storage", o));
        /* cover 2 of 3 is 0.45 + 0.55 * 2/3; the missing rarest word halves the rest */
        assertEquals(two * (0.45 + 0.55 * 2 / 3) * 0.5, three, 1e-9);
    }
    static double score(List<Search.Hit> r) { for (Search.Hit h : r) if (h.id().equals("t16-termux-storage")) return h.score; throw new AssertionError("t16 is not in " + r); }

    @Test public void routeNamesAHelperOnlyFromAStrongFixCard() {
        Search s = search();
        assertEquals("termux", s.route("termux storage permission denied", null));
        assertEquals("", s.route("palette of colours", null));
        assertEquals("", s.route("zebra quokka", null));
    }

    static List<String> sorted(List<String> l) { List<String> o = new ArrayList<>(l); java.util.Collections.sort(o); return o; }
    static List<String> ids(List<Search.Hit> r) { List<String> o = new ArrayList<>(); for (Search.Hit h : r) o.add(h.id()); return o; }
}
