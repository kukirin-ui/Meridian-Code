package meridian.fixer.ddmin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Shrinks a failing input (lines of code, flags, configuration entries) to a 1-minimal one that still fails: removing
 * any single remaining entity makes the failure disappear. Zeller and Hildebrandt's ddmin, "Simplifying and Isolating
 * Failure-Inducing Input", IEEE TSE 28(2), 2002. https://www.st.cs.uni-saarland.de/papers/tse2002/tse2002.pdf
 *
 * The test is the owner's runner (a Sandbox run on the phone); this class only decides which subsets to try, and never
 * runs more than maxTests of them.
 */
public final class DeltaDebugging {
    private DeltaDebugging() { }

    public enum Outcome { FAIL, PASS, UNRESOLVED }

    public interface Test<T> { Outcome run(List<T> input); }

    public static final class Result<T> {
        public final List<T> minimal; public final int tests; public final boolean complete;
        Result(List<T> minimal, int tests, boolean complete) { this.minimal = minimal; this.tests = tests; this.complete = complete; }
    }

    public static <T> Result<T> minimize(List<T> failing, Test<T> test, int maxTests) {
        List<T> c = new ArrayList<>(failing);
        int n = 2, tests = 0;
        while (c.size() >= 2) {
            List<List<T>> parts = split(c, n);
            boolean reduced = false;
            /* 1. a part alone still fails: keep only that part */
            for (List<T> part : parts) {
                if (tests >= maxTests) return new Result<>(Collections.unmodifiableList(c), tests, false);
                tests++;
                if (test.run(part) == Outcome.FAIL) { c = part; n = 2; reduced = true; break; }
            }
            if (reduced) continue;
            /* 2. everything but one part still fails: drop that part */
            if (n > 2) {
                for (int i = 0; i < parts.size(); i++) {
                    List<T> complement = new ArrayList<>();
                    for (int j = 0; j < parts.size(); j++) if (j != i) complement.addAll(parts.get(j));
                    if (tests >= maxTests) return new Result<>(Collections.unmodifiableList(c), tests, false);
                    tests++;
                    if (test.run(complement) == Outcome.FAIL) { c = complement; n = Math.max(n - 1, 2); reduced = true; break; }
                }
            }
            if (reduced) continue;
            /* 3. finer: split into twice as many parts, until every part is one entity */
            if (n >= c.size()) break;
            n = Math.min(c.size(), 2 * n);
        }
        return new Result<>(Collections.unmodifiableList(c), tests, true);
    }

    static <T> List<List<T>> split(List<T> c, int n) {
        List<List<T>> parts = new ArrayList<>();
        int start = 0;
        for (int i = 0; i < n; i++) {
            int end = start + (c.size() - start) / (n - i);
            parts.add(new ArrayList<>(c.subList(start, end)));
            start = end;
        }
        return parts;
    }
}
