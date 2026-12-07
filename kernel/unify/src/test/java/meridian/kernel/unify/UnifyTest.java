package meridian.kernel.unify;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import meridian.kernel.text.Text;
import org.junit.Test;

/** the same cases as Core's KernelTest */
public class UnifyTest {
    /** two concrete fixes become one rule; the guard keeps it and refuses an over-general one */
    @Test public void twoFixesBecomeOneGuardedRule() {
        List<String> f1 = Text.tokens("pip install numpy --upgrade"), f2 = Text.tokens("pip install pandas --upgrade");
        List<String> rule = Unify.generalize(f1, f2);
        assertEquals(Arrays.asList("pip", "install", Unify.HOLE, "upgrade"), rule);
        assertNotNull(Unify.match(rule, Text.tokens("pip install scipy --upgrade")));
        assertNull(Unify.accept(rule, Arrays.asList(f1, f2), Collections.singletonList(Text.tokens("pip uninstall numpy")), 0.6));
        List<String> loose = Unify.generalize(Text.tokens("a b c"), Text.tokens("x y z"));
        assertTrue(Unify.accept(loose, Collections.emptyList(), Collections.emptyList(), 0.6) != null);
    }
}
