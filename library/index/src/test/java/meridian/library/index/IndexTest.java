package meridian.library.index;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/** Count, average length, a card added, a card removed. */
public class IndexTest {
    static Map<String, Object> card(String id, String title, String problem) {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("id", id); c.put("kind", "fix"); c.put("title", title); c.put("problem", problem);
        return c;
    }

    @Test public void theCountIsTheCardsAndTheAverageIsTheirLength() {
        Index ix = new Index(Arrays.asList(card("t16-wifi", "cat dog", "slow radio")));
        assertEquals(1, ix.n());
        assertEquals(ix.docs.get(0).len[0], ix.avg[0], 0);
        assertTrue(ix.avg[0] >= 2);
        assertNotNull(ix.card("T16-wifi"));
        assertEquals("t16-wifi", ix.idRef("see t16 please").get("id"));
    }

    @Test public void aCardAddedRaisesTheCountAndACardRemovedLeavesTheIndex() {
        Map<String, Object> kept = card("t16-wifi", "cat dog", "slow radio");
        Map<String, Object> extra = card("m07-heat", "heat", "fan");
        Index one = new Index(Arrays.asList(kept));
        Index added = new Index(Arrays.asList(kept, extra));
        assertEquals(one.n() + 1, added.n());
        assertNotNull(added.card("m07-heat"));
        assertTrue(added.avg[0] < one.avg[0]);
        Index removed = new Index(Arrays.asList(extra));
        assertEquals(added.n() - 1, removed.n());
        assertNull(removed.card("t16-wifi"));
        assertNotNull(removed.card("m07-heat"));
    }
}
