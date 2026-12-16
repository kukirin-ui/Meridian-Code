package meridian.fixer.causes;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * A possible cause of a failure and how sure the fixer is of it.
 *   HIGH   only when a check confirmed it, or the program's own message names it outright (stated)
 *   MEDIUM the error points to it, but no check could confirm it
 *   LOW    a plausible alternative
 * A plausible explanation is never called a confirmed cause.
 */
public final class Cause {
    public enum Confidence { HIGH, MEDIUM, LOW }

    public final String id, family, text;
    public final boolean stated;
    /** checks that must have this result for HIGH to stand (id, expected PASS unless said otherwise) */
    public final List<Requirement> requires;
    /** checks whose PASS disproves this cause */
    public final List<String> contradicts;
    private Confidence confidence;
    private final List<String> evidence;

    public static final class Requirement {
        public final String checkId; public final meridian.fixer.checks.Check.Result expected;
        public Requirement(String checkId, meridian.fixer.checks.Check.Result expected) { this.checkId = checkId; this.expected = expected; }
        public static Requirement pass(String checkId) { return new Requirement(checkId, meridian.fixer.checks.Check.Result.PASS); }
    }

    public Cause(String id, String family, String text, Confidence confidence, boolean stated, List<String> evidence,
                 List<Requirement> requires, List<String> contradicts) {
        this.id = id; this.family = family; this.text = text; this.confidence = confidence; this.stated = stated;
        this.evidence = new ArrayList<>();
        if (evidence != null) for (String e : evidence) if (e != null && !e.isEmpty()) this.evidence.add(e);
        this.requires = requires == null ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(requires));
        this.contradicts = contradicts == null ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(contradicts));
    }

    public Confidence confidence() { return confidence; }
    /** a check proved it (HIGH and not only stated by the program) */
    public boolean confirmed() { return confidence == Confidence.HIGH && !stated; }
    public List<String> evidence() { return Collections.unmodifiableList(evidence); }

    void lower(String why) { confidence = Confidence.MEDIUM; evidence.add(why); }
}
