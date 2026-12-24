package meridian.fixer.isisnot;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class ProblemAnalysisTest {
    private static ProblemAnalysis.Case c(String... kv) { Map<String, String> m = new HashMap<>(); for (int i = 0; i < kv.length; i += 2) m.put(kv[i], kv[i + 1]); return new ProblemAnalysis.Case(m); }
    private static ProblemAnalysis.Candidate cause(String name, String dim, String val) {
        return new ProblemAnalysis.Candidate() { public String name() { return name; } public boolean predictsFailure(ProblemAnalysis.Case x) { return val.equals(x.get(dim)); } };
    }
    @Test public void onlyTheDistinctionSurvives() {
        ProblemAnalysis pa = new ProblemAnalysis()
            .failed(c("model", "qwen-4b", "build", "vulkan", "port", "8081")).failed(c("model", "gemma", "build", "vulkan", "port", "8080"))
            .passed(c("model", "qwen-4b", "build", "cpu", "port", "8081")).passed(c("model", "gemma", "build", "cpu", "port", "8080"));
        assertEquals("[build=vulkan]", pa.distinctions().toString());
        assertEquals(Arrays.asList("the Vulkan build"), pa.mostProbable(Arrays.asList(cause("the model", "model", "qwen-4b"), cause("the Vulkan build", "build", "vulkan"), cause("the port", "port", "8081"))));
        ProblemAnalysis.Test t = pa.test(cause("the model", "model", "qwen-4b"));
        assertFalse(t.explainsAll);
        assertEquals(2, t.unexplained.size());
    }

    /** what is not known is no distinction, and with nothing to compare there is none (the audit of 24.12.) */
    @Test public void unknownIsNoDistinction() {
        assertEquals("[]", new ProblemAnalysis().failed(c("build", "vulkan")).distinctions().toString());
        assertEquals("[]", new ProblemAnalysis().failed(c("build", "vulkan")).passed(c("port", "1")).distinctions().toString());
        assertEquals("[]", new ProblemAnalysis().failed(null).passed(null).failed(new ProblemAnalysis.Case(null)).distinctions().toString());
        assertTrue(new ProblemAnalysis().mostProbable(null).isEmpty());
    }
}
