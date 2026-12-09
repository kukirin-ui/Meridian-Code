package meridian.library.mirror;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.Test;

/** A section is filled in order until the next row would not fit. */
public class BudgetTest {
    @Test public void fillsInOrderUpToTheBudget() {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 0; i < 5; i++) { Map<String, Object> r = new LinkedHashMap<>(); r.put("id", "a" + i); rows.add(r); }
        assertEquals("[]", Budget.fill(new ArrayList<>(), 100));
        assertEquals("[{\"id\":\"a0\"},{\"id\":\"a1\"}]", Budget.fill(rows, 2 + 2 * 12));
        assertEquals(5, Budget.fill(rows, 1000).split("\\},").length);
        assertEquals(1, Budget.rows(10));
    }
}
