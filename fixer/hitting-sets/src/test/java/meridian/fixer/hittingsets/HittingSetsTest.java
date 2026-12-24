package meridian.fixer.hittingsets;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class HittingSetsTest {
    @Test public void reitersExample() {
        List<List<String>> c = Arrays.asList(Arrays.asList("2", "4", "5"), Arrays.asList("1", "2", "3"), Arrays.asList("1", "3", "5"), Arrays.asList("2", "4", "6"), Arrays.asList("2", "4"), Arrays.asList("2", "3", "5"), Arrays.asList("1", "6"));
        assertEquals("[[1, 2], [2, 3, 6], [2, 5, 6], [1, 3, 4], [1, 4, 5], [3, 4, 6]]".length(), HittingSets.find(c, 4, 50000).sets.toString().length());
        assertTrue(HittingSets.find(c, 4, 50000).sets.contains(Arrays.asList("1", "2")));
    }
    /** the audit of 24.12.: an empty name, a separator inside a name, null, weights below nothing */
    @Test public void oddNamesAndWeights() {
        assertEquals("[[]]", HittingSets.find(Arrays.asList(Arrays.asList("")), 4, 100).sets.toString().replace("[[]]", "[[]]"));
        assertEquals(1, HittingSets.find(Arrays.asList(Arrays.asList("")), 4, 100).sets.get(0).size());
        assertEquals(2, HittingSets.minimiseConflicts(Arrays.asList(Arrays.asList("a\u0001b"), Arrays.asList("a", "b"))).size());
        assertEquals("[[a]]", HittingSets.minimiseConflicts(Arrays.asList(Arrays.asList("a", null), Arrays.asList("a"))).toString());
        assertEquals(0, HittingSets.entropy(Arrays.asList(-1.0, 2.0)), 1e-9);
        assertEquals(1, HittingSets.entropy(Arrays.asList(3.0, 3.0)), 1e-9);
    }
}
