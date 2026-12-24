package meridian.fixer.isisnot;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * For a failure no family knows: Kepner-Tregoe Problem Analysis. The failing cases (IS) are set against similar cases that
 * did not fail (IS NOT) on the same dimensions (what, where, when, extent). A distinction is a value found only on the IS
 * side; a change is what changed near a distinction before the failure began. A possible cause must explain every IS and
 * every IS NOT; one that does not is dropped. Nothing here is a confirmed cause until it is verified.
 * https://kepner-tregoe.com/app/uploads/2021/09/Chapter-02_New-Rational-Manager.pdf
 */
public final class ProblemAnalysis {

    /** one observed case: its values per dimension (e.g. "tool" -> "cmake", "device" -> "S26", "build" -> "vulkan") */
    public static final class Case {
        public final Map<String, String> values;
        public Case(Map<String, String> values) { this.values = Collections.unmodifiableMap(values == null ? new LinkedHashMap<String, String>() : new LinkedHashMap<>(values)); }
        public String get(String dim) { return values.get(dim); }
    }

    /** a value seen in every failing case and in no passing one */
    public static final class Distinction {
        public final String dimension, value;
        Distinction(String dimension, String value) { this.dimension = dimension; this.value = value; }
        @Override public String toString() { return dimension + "=" + value; }
    }

    /** a possible cause as a test: does it predict failure for this case? */
    public interface Candidate { String name(); boolean predictsFailure(Case c); }

    public static final class Test {
        public final String cause; public final boolean explainsAll; public final List<String> unexplained;
        Test(String cause, boolean explainsAll, List<String> unexplained) { this.cause = cause; this.explainsAll = explainsAll; this.unexplained = unexplained; }
    }

    private final List<Case> is = new ArrayList<>(), isNot = new ArrayList<>();

    public ProblemAnalysis failed(Case c) { if (c != null) is.add(c); return this; }
    public ProblemAnalysis passed(Case c) { if (c != null) isNot.add(c); return this; }

    /**
     * Distinctions: values common to every IS case and absent from every IS NOT case. "It is different" is no
     * distinction; only a concrete value counts, so the search for changes has something to look at. With nothing that passed
     * there is nothing to compare with, and a passing case that does not say its value may have had the same one: neither makes a distinction.
     */
    public List<Distinction> distinctions() {
        List<Distinction> out = new ArrayList<>();
        if (is.isEmpty() || isNot.isEmpty()) return out;
        Set<String> dims = new LinkedHashSet<>();
        for (Case c : is) dims.addAll(c.values.keySet());
        for (String d : dims) {
            String v = is.get(0).get(d);
            if (v == null) continue;
            boolean allIs = true, noneNot = true;
            for (Case c : is) if (!v.equals(c.get(d))) { allIs = false; break; }
            for (Case c : isNot) if (c.get(d) == null || v.equals(c.get(d))) { noneNot = false; break; }
            if (allIs && noneNot) out.add(new Distinction(d, v));
        }
        return out;
    }

    /** a cause survives only if it predicts failure for every IS case and no failure for every IS NOT case */
    public Test test(Candidate cause) {
        List<String> miss = new ArrayList<>();
        for (int i = 0; i < is.size(); i++) if (!cause.predictsFailure(is.get(i))) miss.add("does not explain failing case " + (i + 1) + " " + is.get(i).values);
        for (int i = 0; i < isNot.size(); i++) if (cause.predictsFailure(isNot.get(i))) miss.add("would also fail passing case " + (i + 1) + " " + isNot.get(i).values);
        return new Test(cause.name(), miss.isEmpty(), Collections.unmodifiableList(miss));
    }

    /** the causes that explain everything, in the order given */
    public List<String> mostProbable(List<Candidate> candidates) {
        List<String> out = new ArrayList<>();
        if (candidates != null) for (Candidate c : candidates) if (c != null && test(c).explainsAll) out.add(c.name());
        return out;
    }
}
