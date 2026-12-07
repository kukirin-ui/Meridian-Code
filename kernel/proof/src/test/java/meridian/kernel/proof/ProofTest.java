package meridian.kernel.proof;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

/** the same cases as Core's KernelTest */
public class ProofTest {
    /** a consequential action needs all eight parts */
    @Test public void aTransactionNeedsAllEightParts() {
        Map<String, Object> p = new HashMap<>();
        p.put("intent", "clear Core's old temporary files"); p.put("justification", "storage"); p.put("evidence", Arrays.asList("12 MB older than 3 days"));
        p.put("preconditions", Arrays.asList("only Core's cache")); p.put("expected", "12 MB freed"); p.put("verification", "measure again");
        p.put("rollback", "none: temporary files"); p.put("uncertainty", "a file in use may come back");
        assertTrue(Proof.missing(p).isEmpty());
        p.put("evidence", Arrays.asList(" ")); p.remove("rollback");
        assertEquals(Arrays.asList("evidence", "rollback"), Proof.missing(p));
    }

    /** a fix becomes a recipe only with necessity, a negative check and the goal, all measured */
    @Test public void aRecipeIsProvenOnlyByAllThree() {
        assertTrue(new Recipe(Recipe.Mark.PASS, Recipe.Mark.PASS, Recipe.Mark.PASS).proven());
        Recipe p = new Recipe(Recipe.Mark.PASS, null, Recipe.Mark.FAIL);
        assertFalse(p.proven());
        assertEquals("not checked against cases that pass; the job no longer gets done", p.missing());
    }
}
