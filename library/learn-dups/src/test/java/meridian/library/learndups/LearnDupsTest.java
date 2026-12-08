package meridian.library.learndups;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import org.junit.Test;

public class LearnDupsTest {
    static LearnDups.Card card(String id, String title, String intent) { LearnDups.Card c = new LearnDups.Card(); c.id = id; c.title = title; c.intent = intent; return c; }

    @Test public void lookAlikesAreCountedSameCardsAndMarkedPairsAreNot() {
        LearnDups.Card a = card("a", "Give Termux storage access", "allow shared storage in termux"), b = card("b", "termux storage access", "");
        LearnDups.Card c = card("c", "Build llama.cpp with cmake", "");
        assertEquals(1, LearnDups.count(List.of(a, b, c)));
        b.distinct.add("a");
        assertEquals("the owner said they differ", 0, LearnDups.count(List.of(a, b, c)));
        LearnDups.Card d = card("d", "x", ""); d.fp = LearnDups.fpOf(a);
        assertEquals("same fingerprint: the same card, not a look-alike", 0, LearnDups.count(List.of(a, d)));
        a.deleted = true;
        assertEquals(0, LearnDups.count(List.of(a, card("e", "termux storage access", ""))));
        assertEquals("stop words do not count, English and Croatian", List.of("termux", "storage"), LearnDups.words("How the termux storage, kako što"));
    }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-learn-dups.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        int i = 0;
        for (Object so : (List<Object>) g.get("sets")) {
            Map<String, Object> s = (Map<String, Object>) so; List<LearnDups.Card> cs = new ArrayList<>();
            for (Object co : (List<Object>) s.get("cards")) {
                Map<String, Object> m = (Map<String, Object>) co; LearnDups.Card c = card((String) m.get("id"), (String) m.get("title"), (String) m.get("intent"));
                c.fp = (String) m.get("fp"); c.deleted = (Boolean) m.get("deleted");
                for (Object k : (List<Object>) m.get("keys")) c.keys.add((String) k);
                for (Object k : (List<Object>) m.get("distinct")) c.distinct.add((String) k);
                assertEquals(m.get("tfp"), LearnDups.textFp(c.title, c.intent));
                assertEquals(m.get("words"), new ArrayList<Object>(LearnDups.words(c.title)));
                cs.add(c);
            }
            assertEquals("count " + i, ((Double) s.get("count")).intValue(), LearnDups.count(cs));
            List<Object> cov = (List<Object>) s.get("cover");
            for (int k = 0; k < cs.size(); k++) assertEquals((Double) cov.get(k), LearnDups.cover(cs.get(k), cs.get(0).title + " " + cs.get(0).intent), 0);
            i++;
        }
        assertEquals(400, i);
    }
}
